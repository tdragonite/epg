const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')

dayjs.extend(utc)

const { fixCaps } = require('../../scripts/core/italiano')
const { genere, categoria } = require('../../scripts/core/generi')
const { skySeries } = require('../../scripts/core/skyguide')

// films: the type of the programme card ("movie", 3 in 4) or a synopsis starting "[Azione] - ..." (all); the
// "[Azione] - " leaves the synopsis and is the genre when the card of the programme has none
const GENERE = /^\[([^\]]+)\]\s*-\s*/
const isFilm = l => l.p.programType === 'movie' || l.p['mediasetprogram$subType'] === 'Movie' || GENERE.test(l.description)
// the synopsis of a film ends with director, country and year, "Regia di Steno; ITA 1967": the year when the card has
// none; it leaves the text, the country stays ("Regia di Steno; ITA")
const CODA = /;\s*([A-Z]{2,}(?:\/[A-Z]{2,})*)\s+((?:19|20)\d\d)\s*$/
// live matches: "Juventus - Sassuolo" with the short description "Coppa Italia - Ottavi" (the "Coppa italia live"
// studio around it is not a match); category "Sport/Calcio" and the competition, as Sky
const PARTITA = /^(Coppa Italia|Supercoppa[\w ]*)\b/i
function match(l) {
  const m = PARTITA.exec(l.shortDescription)
  return m && / - /.test(l.title) ? m[1] : null
}

// The guide is the public listings feed of the Mediaset platform: one request = 24 hours of every channel grabbed (it
// takes a list of channels; the same address for all, cached), with times, titles, synopses, season/episode and, per
// programme, its card: a picture (a still, 16:9), typology (tag "Serie TV", "Fiction" = a series, soaps too), main
// genre, type (film) and "60' - USA 2013, Drammatico - ..." with the year. The GraphQL guide of the site gave the same
// listings (checked one by one: titles, synopses, codes), without pictures nor typology: no longer asked.
const FEED = 'https://feed.entertainment.tv.theplatform.eu/f/PR1GhC/mediaset-prod-all-listings-v2'
// only the still: the horizontal cover often has the title printed on it (and sometimes is not even this episode's)
const IMAGE_KEYS = ['image_keyframe_poster-1280x720', 'image_keyframe_poster']
const ANNO = /^\d+' - [^,]*?\b((?:19|20)\d\d),/   // "60' - ITALIA/GRAN BRETAGNA 2025, Drammatico - ..."

// a listing of the feed, in the shape the parser uses
function listing(l) {
  const p = l.program || {}, t = p.thumbnails || {}
  const tag = s => ((p.tags || []).find(x => x.scheme === s) || {}).title
  const key = IMAGE_KEYS.find(k => t[k] && t[k].url)
  const anno = ANNO.exec(p['mediasetprogram$longDescriptionUI'] || '')
  return { p, guid: p.guid, title: l['mediasetlisting$epgTitle'] || p.title || '', description: l.description || '',
    shortDescription: l['mediasetlisting$shortDescription'] || '', start: l.startTime, end: l.endTime,
    image: key ? t[key].url : null, tipo: tag('typology'), serie: ['Serie TV', 'Fiction'].includes(tag('typology')),
    genere: tag('primaryGenre') || null, anno: anno ? anno[1] : undefined }
}

// age notes in capitals inside the synopsis: "VISIONE ADATTA A TUTTI.", "VISIONE CONSIGLIATA AL SOLO PUBBLICO ADULTO.",
// "PUÒ NUOCERE AI MINORI.", "VIETATO AI MINORI DI 14 ANNI."
const AGE_NOTE = /\s*\b(?:VISIONE (?:ADATTA|CONSIGLIATA)|PU[OÒ]'? NUOCERE|VIETATO AI MINORI)[A-ZÀ-Ù0-9 ']*\.?/g

module.exports = {
  site: 'mediasetinfinity.mediaset.it',
  days: 2,
  request: {
    cache: { ttl: 60 * 60 * 1000, vary: false }   // Vary would change the cache key after the first answer: two downloads
  },
  url({ date, channel, config }) {
    const start = dayjs.utc(date).startOf('d')
    const callSigns = (config && config.channels) || [channel.site_id]
    return `${FEED}?byCallSign=${callSigns.map(encodeURIComponent).join('%7C')}&byListingTime=${start.valueOf()}~${start.add(1, 'd').valueOf()}`
  },
  async parser({ content, channel, date }) {
    const data = JSON.parse(content)
    // what overlaps the day, as the site's guide: a programme across midnight comes in both days
    const of = e => (e.listings || []).map(listing).filter(l => l.title && l.start < l.end)
    const all = ((data && data.entries) || []).map(e => ({ callSign: e.guid, listings: of(e) }))
    const station = all.find(s => s.callSign === channel.site_id)
    if (!station) return []
    // the films and series of every channel of the day: one request for their cards, shared by every channel
    const cards = await getCards(date, all.flatMap(s => s.listings.filter(l => l.guid && !match(l) && (isFilm(l) || l.serie)).map(l => l.guid)))

    return Promise.all(station.listings.map(async l => {
      const comp = match(l)
      const c = (l.guid && cards.get(l.guid)) || {}
      const film = !comp && isFilm(l)
      // the typology of the feed first; only when the feed says nothing, the Sky guide of the same channel
      const serie = !comp && !film && (l.tipo ? l.serie : !!(await skySeries(channel.xmltv_id, dayjs.utc(l.start), l.title)))
      let description = l.description.replace(AGE_NOTE, ' ').trim()
      const g = GENERE.exec(description)
      if (g) description = description.slice(g[0].length)
      const coda = film ? CODA.exec(description) : null
      if (coda) description = `${description.slice(0, coda.index)}; ${coda[1]}`
      // a field first (the card), the text only when there is none
      const year = c.year || (film && coda ? coda[2] : serie ? l.anno : undefined)
      const season = c.season || (l.shortDescription.match(/\bS(\d+)\b/) || [])[1] || null   // "S5 Ep2", "S4 Ep9 La morte ci separa"
      const episode = c.episode || (l.shortDescription.match(/\bEp(\d+)\b/) || [])[1] || null
      return {
        title: cleanTitle(l.title.replace(/\s*[-–]?\s*Prima ?Tv\b/i, '').replace(/\s*\(it\d\)$/i, '')),
        premiere: /Prima ?Tv\b/i.test(l.title) ? 'Prima TV' : undefined,   // "Beautiful - PrimaTv"
        category: comp ? ['Sport/Calcio', comp] : film ? categoria('Film', genere(c.genere || l.genere || (g && g[1])))
          : serie ? categoria('Serie TV', genere(l.genere)) : undefined,
        date: (film || serie) && year ? dayjs.utc(`${year}-01-01`) : undefined,   // year of production
        keywords: comp ? ['live'] : undefined,
        description: description || null,
        season: episode && !season ? '0' : season,
        episode,
        start: dayjs.utc(l.start),
        stop: dayjs.utc(l.end),
        image: l.image
      }
    }))
  }
}

// the cards of the films and series in the programmes feed (the same platform) have the clean fields: year
// of production, season and episode, main genre. About 4 programmes in 10 have one; for the others the text above.
// Only the fields used, up to 200 programmes per request (one a day, as a rule). If it fails: just the text.
const PROGRAMS = 'https://feed.entertainment.tv.theplatform.eu/f/PR1GhC/mediaset-prod-all-programs-v2'
const cardRequests = new Map()   // list of programmes -> Promise of Map(programme guid -> { year, season, episode, genere })
function getCards(date, guids) {
  if (!date || !guids.length) return Promise.resolve(new Map())
  const list = [...new Set(guids)].sort(), key = list.join('|')   // every channel of a day asks the same list: one request
  if (!cardRequests.has(key)) {
    const parts = []
    for (let i = 0; i < list.length; i += 200) parts.push(list.slice(i, i + 200))
    const num = n => (n ? String(n) : null)
    cardRequests.set(key, Promise.all(parts.map(p => axios.get(`${PROGRAMS}?fields=guid,year,tvSeasonNumber,tvSeasonEpisodeNumber,tags&range=1-200&byGuid=${p.map(encodeURIComponent).join('%7C')}`,
      { timeout: 15000 }).then(({ data }) => (data && data.entries) || [], () => [])))
      .then(all => new Map(all.flat().map(c => [c.guid, { year: /^(19|20)\d\d$/.test(c.year) ? String(c.year) : undefined,
        season: num(c.tvSeasonNumber), episode: num(c.tvSeasonEpisodeNumber), genere: ((c.tags || []).find(t => t.scheme === 'primaryGenre') || {}).title }]))))
  }
  return cardRequests.get(key)
}

// "Forum -" -> "Forum", "THE BIG BANG THEORY" -> "The Big Bang Theory"
function cleanTitle(title) {
  return fixCaps(title.replace(/\s+[-–]\s*$/, '').trim())
}
