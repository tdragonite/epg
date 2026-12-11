const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')

dayjs.extend(utc)

const { fixCaps } = require('../../scripts/core/italiano')

// films: editorialType "Movie" (2 in 3) or a synopsis starting "[Azione] - ..." (all): category "Film" and the genre
// ("Azione"), taken off the synopsis (our fork only)
const GENERE = /^\[([^\]]+)\]\s*-\s*/
// live matches: "Juventus - Sassuolo" with the short description "Coppa Italia - Ottavi" (the "Coppa italia live"
// studio around it is not a match); category "Sport/Calcio" and the competition, as Sky (our fork only)
const PARTITA = /^(Coppa Italia|Supercoppa[\w ]*)\b/i
function match(l) {
  const m = PARTITA.exec(l.shortDescription || '')
  return m && / - /.test(l.title) ? m[1] : null
}

function category(l, comp) {
  if (comp) return ['Sport/Calcio', comp]
  const g = GENERE.exec(l.description || '')
  if (!g && l.editorialType !== 'Movie') return undefined
  return g ? ['Film', g[1].trim()] : 'Film'
}

// Our fork: the guide of mediasetinfinity.mediaset.it now runs on its GraphQL API (the old allListingFeedEpg v2.0
// gave the same data, but the site no longer uses it). We send our own query, not the site's persisted hash, so it
// does not break when the site is updated. One request = 24 hours of all Mediaset channels: the response is cached
// and shared by every channel of the same day. Range: 2 days back, 6 ahead.
const QUERY = `query Guida($s: String!, $e: String!) { getEpgPageV2(startISODateTime: $s, endISODateTime: $e) {
  areaContainersConnection { areaContainers { ... on AreaContainer { areas { sections { ... on Section { collections {
  ... on Collection { itemsConnection { items { ... on StationItem { callSign listings {
  title shortDescription description editorialType startTime endTime guid } } } } } } } } } } } } } }`.replace(/\s+/g, ' ')

// age notes in capitals inside the synopsis: "VISIONE ADATTA A TUTTI.", "VISIONE CONSIGLIATA AL SOLO PUBBLICO ADULTO.",
// "PUÒ NUOCERE AI MINORI.", "VIETATO AI MINORI DI 14 ANNI."
const AGE_NOTE = /\s*\b(?:VISIONE (?:ADATTA|CONSIGLIATA)|PU[OÒ]'? NUOCERE|VIETATO AI MINORI)[A-ZÀ-Ù0-9 ']*\.?/g

module.exports = {
  site: 'mediasetinfinity.mediaset.it',
  days: 2,
  request: {
    headers: { 'x-m-platform': 'WEB', 'x-m-property': 'MPLAY' },
    cache: { ttl: 60 * 60 * 1000 }
  },
  url({ date }) {
    const start = dayjs.utc(date).startOf('d')
    const variables = JSON.stringify({ s: start.toISOString(), e: start.add(1, 'd').toISOString() })
    return `https://frontier.api-graph.mediaset.it/?query=${encodeURIComponent(QUERY)}&variables=${encodeURIComponent(variables)}`
  },
  async parser({ content, channel, date, config }) {
    const station = findStations(JSON.parse(content)).find(s => s.callSign === channel.site_id)
    if (!station) return []
    const feed = (await getFeed((config && config.channels) || [channel.site_id], date)).get(channel.site_id) || new Map()

    return (station.listings || [])
      .filter(l => l.title && l.startTime && l.endTime)
      .map(l => {
        const short = l.shortDescription || ''   // "S5 Ep2", "S4 Ep9 La morte ci separa"
        const season = (short.match(/\bS(\d+)\b/) || [])[1] || null
        const episode = (short.match(/\bEp(\d+)\b/) || [])[1] || null
        const comp = match(l)
        const f = (l.guid && feed.get(l.guid)) || {}
        const own = category(l, comp)   // films and matches: from the guide itself
        const serie = !own && f.serie
        return {
          title: cleanTitle(l.title.replace(/\s*[-–]?\s*Prima ?Tv\b/i, '').replace(/\s*\(it\d\)$/i, '')),
          premiere: /Prima ?Tv\b/i.test(l.title) ? 'Prima TV' : undefined,   // "Beautiful - PrimaTv"
          category: own || (serie ? (f.genere ? ['Serie TV', f.genere] : 'Serie TV') : undefined),
          date: serie && f.anno ? dayjs.utc(`${f.anno}-01-01`) : undefined,   // year of the series (films have it in the synopsis)
          keywords: comp ? ['live'] : undefined,
          description: (l.description || '').replace(AGE_NOTE, ' ').replace(GENERE, '').trim() || null,   // the genre goes in category
          season: episode && !season ? '0' : season,
          episode,
          start: dayjs.utc(l.startTime),
          stop: dayjs.utc(l.endTime),
          image: f.image || null
        }
      })
  }
}

// Our fork: the GraphQL guide has no pictures nor typology; the public listings feed of the same channel has one picture
// per programme (a still, 16:9) and its card: typology (tag "Serie TV", "Fiction" = a series, soaps too), main genre,
// and "60' - USA 2013, Drammatico - ..." with the year of production. One request per day for every channel grabbed (the feed takes a list), matched on the programme code
// (guid: the same in the guide and in the feed), not on the start time, which the two sources may round differently.
// If it fails, the guide goes on without.
const FEED = 'https://feed.entertainment.tv.theplatform.eu/f/PR1GhC/mediaset-prod-all-listings-v2'
// only the still: the horizontal cover often has the title printed on it (and sometimes is not even this episode's)
const IMAGE_KEYS = ['image_keyframe_poster-1280x720', 'image_keyframe_poster']
const feedRequests = new Map()   // callSigns and day -> Promise of Map(callSign -> Map(programme guid -> { image, serie, genere, anno }))
const ANNO = /^\d+' - [^,]*?\b((?:19|20)\d\d),/   // "60' - ITALIA/GRAN BRETAGNA 2025, Drammatico - ..."
function getFeed(callSigns, date) {
  if (!date) return Promise.resolve(new Map())
  const start = dayjs.utc(date).startOf('d')
  const url = `${FEED}?byCallSign=${callSigns.map(encodeURIComponent).join('%7C')}&byListingTime=${start.valueOf()}~${start.add(1, 'd').valueOf()}`
  if (!feedRequests.has(url))
    feedRequests.set(url, axios.get(url, { timeout: 15000 }).then(({ data }) => {
      const byChannel = new Map()
      for (const e of (data && data.entries) || []) {
        const cards = new Map()
        for (const l of e.listings || []) {
          const p = l.program || {}, t = p.thumbnails || {}
          const key = IMAGE_KEYS.find(k => t[k] && t[k].url)
          const tag = s => ((p.tags || []).find(x => x.scheme === s) || {}).title
          const anno = ANNO.exec(p['mediasetprogram$longDescriptionUI'] || '')
          if (p.guid) cards.set(p.guid, { image: key ? t[key].url : null, serie: ['Serie TV', 'Fiction'].includes(tag('typology')),
            genere: tag('primaryGenre') || null, anno: anno ? +anno[1] : undefined })
        }
        byChannel.set(e.guid, cards)
      }
      return byChannel
    }, () => new Map()))   // no pictures nor cards this time
  return feedRequests.get(url)
}

// the channels sit deep inside the page structure: take every object that has callSign and listings
function findStations(o, out = []) {
  if (Array.isArray(o)) o.forEach(v => findStations(v, out))
  else if (o && typeof o === 'object') {
    if (o.callSign && Array.isArray(o.listings)) out.push(o)
    else Object.values(o).forEach(v => findStations(v, out))
  }
  return out
}

// "Forum -" -> "Forum", "THE BIG BANG THEORY" -> "The Big Bang Theory"
function cleanTitle(title) {
  return fixCaps(title.replace(/\s+[-–]\s*$/, '').trim())
}
