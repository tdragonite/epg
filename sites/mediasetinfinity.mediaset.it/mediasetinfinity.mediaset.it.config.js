const axios = require('axios')
const fs = require('fs')
const path = require('path')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')

dayjs.extend(utc)

const { pulisciTitolo } = require('../../scripts/core/italiano')
const { primaTv, stagionePuntata, nomePuntata, numeri, annoInCoda, sport } = require('../../scripts/core/pulizia')
const { genere, categoria, show } = require('../../scripts/core/generi')
const { skySeries } = require('../../scripts/core/skyguide')

// films: the type of the programme card ("movie", 3 in 4) or a synopsis starting "[Azione] - ..." (all); the
// "[Azione] - " leaves the synopsis and is the genre when the card of the programme has none
const GENERE = /^\[([^\]]+)\]\s*-\s*/
const isFilm = l => l.movie || GENERE.test(l.description)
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
// genre, type (film) and its season. Only the fields used are asked (1.4 MB a day instead of 2.8; the synopsis of the
// listing is asked as "listings.$description"). The GraphQL guide of the site has the same listings but no typology,
// type nor season (the site shows year and genre only on the page of each series, one request per series): not used.
const FEED = 'https://feed.entertainment.tv.theplatform.eu/f/PR1GhC/mediaset-prod-all-listings-v2'
const FIELDS = ['guid', 'listings.startTime', 'listings.endTime', 'listings.$description', 'listings.mediasetlisting$epgTitle',
  'listings.mediasetlisting$shortDescription', 'listings.program.guid', 'listings.program.title', 'listings.program.programType',
  'listings.program.tags', 'listings.program.thumbnails', 'listings.program.tvSeasonId'].map(encodeURIComponent).join(',')
const SERIE = ['Serie TV', 'Fiction']   // "Cartoni" is not a series in the guide
// only the still: the horizontal cover often has the title printed on it (and sometimes is not even this episode's)
const IMAGE_KEYS = ['image_keyframe_poster-1280x720', 'image_keyframe_poster']

// a listing of the feed, in the shape the parser uses
function listing(l) {
  const p = l.program || {}, t = p.thumbnails || {}
  const tag = s => ((p.tags || []).find(x => x.scheme === s) || {}).title
  const key = IMAGE_KEYS.find(k => t[k] && t[k].url)
  return { movie: p.programType === 'movie', guid: p.guid, title: l['mediasetlisting$epgTitle'] || p.title || '', description: l.description || '',
    shortDescription: l['mediasetlisting$shortDescription'] || '', start: l.startTime, end: l.endTime,
    image: key ? t[key].url : null, tipo: tag('typology'), genere: tag('primaryGenre') || null,
    stagione: p.tvSeasonId ? p.tvSeasonId.split('/').pop() : null,
    codice: /^F\d{7}/.test(p.guid || '') ? p.guid.slice(0, 8) : null }   // "F0127172 01 0016 03": its TV season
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
    return `${FEED}?byCallSign=${callSigns.map(encodeURIComponent).join('%7C')}&byListingTime=${start.valueOf()}~${start.add(1, 'd').valueOf()}&fields=${FIELDS}`
  },
  async parser({ content, channel, date }) {
    const { all, cards } = await day(content, date)
    const station = all.find(s => s.callSign === channel.site_id)
    if (!station) return []

    return Promise.all(station.listings.map(async l => {
      const comp = match(l)
      const c = (l.guid && cards.get(l.guid)) || {}
      const film = !comp && isFilm(l)
      // the typology of Mediaset first (the programme, its season, another episode of its season); only when Mediaset
      // says nothing, the Sky guide of the same channel
      const serie = !comp && !film && (l.tipo ? SERIE.includes(l.tipo) : !!(await skySeries(channel.xmltv_id, dayjs.utc(l.start), l.title)))
      let description = l.description.replace(AGE_NOTE, ' ').trim()
      const g = GENERE.exec(description)
      if (g) description = description.slice(g[0].length)
      // a film synopsis ends with director, country and year ("Regia di Steno; ITA 1967"): the year when the card has none
      let coda
      if (film) [description, coda] = annoInCoda(description)
      // a field first (the card), the text only when there is none
      const year = c.year || (film ? coda : serie ? l.anno : undefined)   // series: the first year of its season
      const se = stagionePuntata(l.shortDescription)   // "S4 Ep9 La morte ci separa"
      const [season, episode] = numeri(c.season || se[0], c.episode || se[1])
      const [title, prima] = primaTv(l.title.replace(/\s*\(it\d\)$/i, ''))   // "Beautiful - PrimaTv"
      const nome = se[1] && !comp ? nomePuntata(se[2], title) : null   // "S4 Ep9 La morte ci separa": the episode name
      return {
        title: pulisciTitolo(title),
        sub_title: nome || undefined,
        premiere: prima ? 'Prima TV' : undefined,
        category: comp ? sport('Sport/Calcio', comp) : film ? categoria('Film', genere(c.genere || l.genere || (g && g[1])))
          : serie ? categoria('Serie TV', genere(l.genere)) : show(l.genere) ? 'Show' : undefined,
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
// The answer of a day (2.8 MB, every channel) is read once and kept only in the short form of listing(), not once per
// channel: 30 reads of the same text made Mediaset the heaviest source (312 MB alone, 11-12-2026)
const days = new Map()   // answer -> Promise of { all, cards }
function day(content, date) {
  if (!days.has(content)) days.set(content, (async () => {
    const data = JSON.parse(content)
    // what overlaps the day, as the site's guide: a programme across midnight comes in both days
    const of = e => (e.listings || []).map(listing).filter(l => l.title && l.start < l.end)
    const all = ((data && data.entries) || []).map(e => ({ callSign: e.guid, listings: of(e) }))
    const ls = all.flatMap(s => s.listings)
    // the seasons of the day: one request, the first year and the typology (also when the programme has none)
    const seasons = await getSeasons(ls.map(l => l.stagione).filter(Boolean))
    for (const l of ls) {
      const s = seasons.get(l.stagione) || {}
      l.anno = s.anno
      l.tipo = l.tipo || s.tipo
    }
    await impara(ls)
    // the films and series of every channel of the day: one request for their cards, shared by every channel
    const cards = await getCards(date, ls.filter(l => l.guid && !match(l) && (isFilm(l) || SERIE.includes(l.tipo))).map(l => l.guid))
    return { all, cards }
  })())
  return days.get(content)
}

// the seasons feed (the same platform): the first year of a season ("startYear", the "2024" of the site's page of the
// series) and its typology. Up to 100 seasons per request; if it fails, no year nor typology from it
const SEASONS = 'https://feed.entertainment.tv.theplatform.eu/f/PR1GhC/mediaset-prod-tv-seasons-v2'
const seasonRequests = new Map()
function getSeasons(ids) {
  const list = [...new Set(ids)].sort(), key = list.join('|')
  if (!list.length) return Promise.resolve(new Map())
  if (!seasonRequests.has(key)) {
    const parts = []
    for (let i = 0; i < list.length; i += 100) parts.push(list.slice(i, i + 100))
    seasonRequests.set(key, Promise.all(parts.map(p => axios.get(`${SEASONS}?fields=id,startYear,${encodeURIComponent('mediasettvseason$typology')}&byId=${p.join('%7C')}`,
      { timeout: 15000 }).then(({ data }) => (data && data.entries) || [], () => [])))
      .then(all => new Map(all.flat().map(s => [String(s.id).split('/').pop(), {
        anno: /^(19|20)\d\d$/.test(s.startYear) ? String(s.startYear) : undefined, tipo: s['mediasettvseason$typology'] || undefined }]))))
  }
  return seasonRequests.get(key)
}

// Many programmes only on TV have an empty card (no typology), but another episode of the same TV season (the first 8
// characters of the guid, "tvLinearSeasonId" in the full cards) often has it, today or in other weeks. A small memory
// keeps season code -> typology (temp/, 120 days); without it, it is first filled from the 14 days back the feed has
const MEMORIA = process.env.MEDIASET_MEMORIA || path.resolve(__dirname, '../../temp/mediaset-stagioni.json')
let memoria
function leggiMemoria() {
  if (!memoria) memoria = (async () => {
    try { return new Map(Object.entries(JSON.parse(fs.readFileSync(MEMORIA, 'utf8')))) } catch { /* none yet */ }
    const m = new Map(), oggi = dayjs.utc().startOf('d')
    for (let d = 1; d <= 14; d++) {
      const start = oggi.subtract(d, 'd')
      const data = await axios.get(`${FEED}?byListingTime=${start.valueOf()}~${start.add(1, 'd').valueOf()}&fields=${encodeURIComponent('listings.program.guid')},${encodeURIComponent('listings.program.tags')}`,
        { timeout: 30000 }).then(r => r.data, () => null)
      for (const e of (data && data.entries) || []) for (const l of e.listings || []) {
        const x = listing(l)
        if (x.codice && x.tipo) m.set(x.codice, [x.tipo, start.unix() / 86400])
      }
    }
    return m
  })()
  return memoria
}
async function impara(ls) {
  const m = await leggiMemoria(), oggi = Math.floor(Date.now() / 86400000)
  for (const l of ls) if (l.codice && l.tipo) m.set(l.codice, [l.tipo, oggi])
  for (const l of ls) if (l.codice && !l.tipo && m.has(l.codice)) l.tipo = m.get(l.codice)[0]
  for (const [k, [, giorno]] of m) if (oggi - giorno > 120) m.delete(k)
  try {
    fs.mkdirSync(path.dirname(MEMORIA), { recursive: true })
    fs.writeFileSync(MEMORIA, JSON.stringify(Object.fromEntries(m)))
  } catch { /* read-only: it works for this run */ }
}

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
