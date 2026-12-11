const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')

dayjs.extend(utc)

const { fixCaps } = require('../../scripts/core/italiano')
const { genere, categoria } = require('../../scripts/core/generi')
const { skySeries } = require('../../scripts/core/skyguide')

// films: editorialType "Movie" (2 in 3) or a synopsis starting "[Azione] - ..." (all); the "[Azione] - " leaves the
// synopsis and is the genre when the card of the programme has none (our fork only)
const GENERE = /^\[([^\]]+)\]\s*-\s*/
const isFilm = l => GENERE.test(l.description || '') || l.editorialType === 'Movie'
// the synopsis of a film ends with director, country and year, "Regia di Steno; ITA 1967": the year when the card has
// none; it leaves the text, the country stays ("Regia di Steno; ITA") (our fork only)
const CODA = /;\s*([A-Z]{2,}(?:\/[A-Z]{2,})*)\s+((?:19|20)\d\d)\s*$/
// live matches: "Juventus - Sassuolo" with the short description "Coppa Italia - Ottavi" (the "Coppa italia live"
// studio around it is not a match); category "Sport/Calcio" and the competition, as Sky (our fork only)
const PARTITA = /^(Coppa Italia|Supercoppa[\w ]*)\b/i
function match(l) {
  const m = PARTITA.exec(l.shortDescription || '')
  return m && / - /.test(l.title) ? m[1] : null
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
    cache: { ttl: 60 * 60 * 1000, vary: false }   // Vary would change the cache key after the first answer: two downloads
  },
  url({ date }) {
    const start = dayjs.utc(date).startOf('d')
    const variables = JSON.stringify({ s: start.toISOString(), e: start.add(1, 'd').toISOString() })
    return `https://frontier.api-graph.mediaset.it/?query=${encodeURIComponent(QUERY)}&variables=${encodeURIComponent(variables)}`
  },
  async parser({ content, channel, date, config }) {
    const stations = findStations(JSON.parse(content))
    const station = stations.find(s => s.callSign === channel.site_id)
    if (!station) return []
    const feeds = await getFeed((config && config.channels) || [channel.site_id], date)
    const feed = feeds.get(channel.site_id) || new Map()
    // the films and series of every channel of the day: one request for their cards, shared by every channel
    const cards = await getCards(date, stations.flatMap(s => (s.listings || [])
      .filter(l => l.guid && !match(l) && (isFilm(l) || ((feeds.get(s.callSign) || new Map()).get(l.guid) || {}).serie)).map(l => l.guid)))

    return Promise.all((station.listings || [])
      .filter(l => l.title && l.startTime && l.endTime)
      .map(async l => {
        const comp = match(l)
        const f = (l.guid && feed.get(l.guid)) || {}, c = (l.guid && cards.get(l.guid)) || {}
        const film = !comp && isFilm(l)
        // the typology of the feed first; only when the feed says nothing, the Sky guide of the same channel (our fork only)
        const serie = !comp && !film && (f.tipo ? f.serie : !!(await skySeries(channel.xmltv_id, dayjs.utc(l.startTime), l.title)))
        let description = (l.description || '').replace(AGE_NOTE, ' ').trim()
        const g = GENERE.exec(description)
        if (g) description = description.slice(g[0].length)
        const coda = film ? CODA.exec(description) : null
        if (coda) description = `${description.slice(0, coda.index)}; ${coda[1]}`
        // a field first (the card), the text only when there is none (our fork only)
        const year = c.year || (film && coda ? coda[2] : serie ? f.anno : undefined)
        const short = l.shortDescription || ''   // "S5 Ep2", "S4 Ep9 La morte ci separa"
        const season = c.season || (short.match(/\bS(\d+)\b/) || [])[1] || null
        const episode = c.episode || (short.match(/\bEp(\d+)\b/) || [])[1] || null
        return {
          title: cleanTitle(l.title.replace(/\s*[-–]?\s*Prima ?Tv\b/i, '').replace(/\s*\(it\d\)$/i, '')),
          premiere: /Prima ?Tv\b/i.test(l.title) ? 'Prima TV' : undefined,   // "Beautiful - PrimaTv"
          category: comp ? ['Sport/Calcio', comp] : film ? categoria('Film', genere(c.genere || (g && g[1])))
            : serie ? categoria('Serie TV', genere(f.genere)) : undefined,
          date: (film || serie) && year ? dayjs.utc(`${year}-01-01`) : undefined,   // year of production
          keywords: comp ? ['live'] : undefined,
          description: description || null,
          season: episode && !season ? '0' : season,
          episode,
          start: dayjs.utc(l.startTime),
          stop: dayjs.utc(l.endTime),
          image: f.image || null
        }
      }))
  }
}

// Our fork: the GraphQL guide has no pictures nor typology; the public listings feed of the same channel has one picture
// per programme (a still, 16:9) and its card: typology (tag "Serie TV", "Fiction" = a series, soaps too), main genre,
// and "60' - USA 2013, Drammatico - ..." with the year of production. One request per day for every channel grabbed (the feed takes a list), matched on the programme code
// (guid: the same in the guide and in the feed), not on the start time, which the two sources may round differently.
// If it fails, the guide goes on without. The whole feed (no fields chosen): the text of the card, where the year of a
// series is when its card in the programmes feed has none, cannot be asked alone.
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
          if (p.guid) cards.set(p.guid, { image: key ? t[key].url : null, tipo: tag('typology'), serie: ['Serie TV', 'Fiction'].includes(tag('typology')),
            genere: tag('primaryGenre') || null, anno: anno ? +anno[1] : undefined })
        }
        byChannel.set(e.guid, cards)
      }
      return byChannel
    }, () => new Map()))   // no pictures nor cards this time
  return feedRequests.get(url)
}

// Our fork: the cards of the films and series in the programmes feed (the same platform) have the clean fields: year
// of production, season and episode, main genre. About 4 programmes in 10 have one; for the others the text above.
// Only the fields used, up to 200 programmes per request (one a day, as a rule). If it fails: just the text.
const PROGRAMS = 'https://feed.entertainment.tv.theplatform.eu/f/PR1GhC/mediaset-prod-all-programs-v2'
const cardRequests = new Map()   // day -> Promise of Map(programme guid -> { year, season, episode, genere })
function getCards(date, guids) {
  if (!date || !guids.length) return Promise.resolve(new Map())
  const key = dayjs.utc(date).format('YYYYMMDD')
  if (!cardRequests.has(key)) {
    const list = [...new Set(guids)].sort(), parts = []
    for (let i = 0; i < list.length; i += 200) parts.push(list.slice(i, i + 200))
    const num = n => (n ? String(n) : null)
    cardRequests.set(key, Promise.all(parts.map(p => axios.get(`${PROGRAMS}?fields=guid,year,tvSeasonNumber,tvSeasonEpisodeNumber,tags&range=1-200&byGuid=${p.map(encodeURIComponent).join('%7C')}`,
      { timeout: 15000 }).then(({ data }) => (data && data.entries) || [], () => [])))
      .then(all => new Map(all.flat().map(c => [c.guid, { year: /^(19|20)\d\d$/.test(c.year) ? String(c.year) : undefined,
        season: num(c.tvSeasonNumber), episode: num(c.tvSeasonEpisodeNumber), genere: ((c.tags || []).find(t => t.scheme === 'primaryGenre') || {}).title }]))))
  }
  return cardRequests.get(key)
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
