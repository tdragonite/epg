const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const timezone = require('dayjs/plugin/timezone')
const customParseFormat = require('dayjs/plugin/customParseFormat')
const { fixCaps, replica } = require('../../scripts/core/italiano')
const { primaTv, trattini, numeri, nomePuntata } = require('../../scripts/core/pulizia')
const { genere, categoria, show } = require('../../scripts/core/generi')
const { skyFilm } = require('../../scripts/core/skyguide')   // films RaiPlay does not mark

dayjs.extend(utc)
dayjs.extend(customParseFormat)
dayjs.extend(timezone)

module.exports = {
  site: 'raiplay.it',
  days: 2,
  url: function ({ date, channel }) {
    return `https://www.raiplay.it/palinsesto/app/${channel.site_id}/${date.format(
      'DD-MM-YYYY'
    )}.json`
  },
  async parser({ content, date, channel }) {
    const programs = []
    const data = JSON.parse(content)
    if (!data.events) return programs

    for (const item of data.events) {
      if (!item.name || !item.hour || !item.duration_in_minutes) continue
      const start = parseStart(item, date)
      const duration = parseInt(item.duration_in_minutes)
      const stop = start.add(duration, 'm')
      // Rai 5 cuts some names at 40 characters ("Maps Musica, Arte, Poesia, Spettacolo RE") and writes them whole at the
      // start of the description: then the programme name is used
      const cut = item.name.length === 40 && (item.description || '').startsWith(item.name) && item.program && item.program.name
      const name = cut ? item.program.name : item.name
      // "Prima Visione RAI" at the end of the title, or only in the description (Rai 4, Rai 5): then a name cut at
      // 40 characters may end with "Prima"
      const [title, prima] = primaTv(name)
      const premiere = prima || /Prima Visione/i.test(item.description || '')
      const sport = parseSport(item)
      const previouslyShown = replica(name, start.valueOf())   // the date leaves the title: on a repeat it stays here
      // RaiPlay does not mark first broadcasts of series: the first episode in prime time (20:30-23:00) is taken as one
      const hm = start.format('HH:mm')
      const episode = parseEpisode(item)
      const firstEpisode = episode === '1' && hm >= '20:30' && hm < '23:00' && !previouslyShown

      const nome = !sport && nomePuntata(item.episode_title, item.program && item.program.name)
      programs.push({
        title: sport ? sport.title : senzaNome(cleanTitle(premiere ? title.replace(/\s+Prima$/, '') : title), nome),
        premiere: premiere || firstEpisode ? 'Prima TV' : undefined,
        description: cleanDescription(item),
        previouslyShown,
        season: parseSeason(item),
        episode,
        sub_title: nome || null,
        category: sport ? sport.category : isFilm(item) ? filmCategory(item) : isSeries(item) ? seriesCategory(item) : show(item.dfp && item.dfp.escaped_genre_name) ? 'Show' : unmarked(item) ? await skyFilm(channel && channel.xmltv_id, start, name) : undefined,
        date: !sport && (isFilm(item) || isSeries(item)) ? await pageYear(item) : undefined,
        keywords: sport && !previouslyShown ? ['live'] : undefined,
        url: parseURL(item),
        start,
        stop,
        image: parseImage(item)
      })
    }

    return programs
  }
}

// the typology of the programme ("Film", "SerieTV", "ProgrammiTv"...) is in the dfp field, the same as on the programme
// page; about 6 films in 10 have one. Short films (under an hour) are not marked
function isFilm(item) {
  return parseInt(item.duration_in_minutes) >= 60 && (item.dfp && item.dfp.escaped_typology_name) === 'Film'
}

// the genre of a film or a series: the dfp field ("AzioneAvventura", "GialloandCrime"), read by the common list of
// scripts/core/generi.js
const genreOf = item => genere(item.dfp && item.dfp.escaped_genre_name)
const filmCategory = item => categoria('Film', genreOf(item))

// the year of a film or a series: the "year" of the info card of its programme (/programmi/info/....json, 1 KB; the
// programme page has it too, 6 KB), the only place RaiPlay gives it. One request per programme, remembered for the
// whole run and shared by films and series; programmes out of the RaiPlay catalogue have no card
const years = new Map()   // card -> Promise of 'YYYY-01-01' or undefined
function pageYear(item) {
  const card = item.program && item.program.info_url
  if (!card) return undefined
  if (!years.has(card))
    years.set(card, axios.get(`https://www.raiplay.it${card}`, { timeout: 15000 }).then(({ data }) => {
      const y = String(((data && data.details) || []).find(d => d.key === 'year')?.value || '')
      return /^(19|20)\d\d$/.test(y) ? `${y}-01-01` : undefined
    }, () => undefined))
  return years.get(card)
}

// the episode name leaves the title, as on the other channels: "Skam Italia - Una scelta stupida", "Fire Country Troppe
// incognite" (S2E4 already gone) -> "Skam Italia", "Fire Country"
function senzaNome(titolo, nome) {
  if (!nome) return titolo
  const i = titolo.toLowerCase().lastIndexOf(nome.toLowerCase())
  const prima = i > 0 ? titolo.slice(0, i) : ''
  return i > 0 && i + nome.length === titolo.length && /\s$/.test(prima) ? trattini(prima).replace(/(?<!\.)[.,:;]$/, '') : titolo   // "Passepartout: X", "Camargue, x"
}

// series: typology "SerieTV" or "Fiction" (soaps too); the series bought from abroad often have no typology at all
// (Rai 4: "F.B.I. S8E1 - Sovversione") but have season and episode in their fields (a season of 1-2 digits: not
// "2026/27" of the talk shows), or only in the name when the season field is empty ("La caccia - S1E3")
const SXE = /\bS\d+E\d+/i
function isSeries(item) {
  const typology = item.dfp && item.dfp.escaped_typology_name
  if (typology) return typology === 'SerieTV' || typology === 'Fiction'
  return (/^\d{1,2}$/.test(item.season || '') && !!item.episode) || (!item.season && SXE.test(item.name))
}
const seriesCategory = item => categoria('Serie TV', genreOf(item))

// an hour or more with no typology, season or episode: maybe a film out of the RaiPlay catalogue, asked to the Sky
// guide (scripts/core/skyguide.js) only for these
function unmarked(item) {
  return !(item.dfp && item.dfp.escaped_typology_name) && parseInt(item.duration_in_minutes) >= 60 && !item.season && !item.episode
}

// sports events: RaiPlay typology "Sport", not the TG Sport (genre "Sportivo") nor a draw. "Calcio: Mondiali U17 2026 -
// Semifinale: Italia - Francia" -> title "Italia - Francia", categories "Sport/Calcio" and the competition from the
// programme ("Mondiali Under 17"); live unless it is a repeat
function parseSport(item) {
  const dfp = item.dfp || {}
  if (dfp.escaped_typology_name !== 'Sport' || dfp.escaped_genre_name === 'Sportivo' || /sorteggio/i.test(item.name)) return null
  const ep = (item.episode_title || '').trim()
  const title = ep.includes(' - ') && ep.includes(': ') ? ep.slice(ep.indexOf(': ') + 2) : ep || cleanTitle(item.name)
  const competition = ((item.program && item.program.name) || '').replace(/^Calcio:\s*/, '')
  const category = `Sport/${dfp.escaped_genre_name || 'Sport'}`
  return { title, category: competition ? [category, competition] : category }
}

function parseStart(item, date) {
  return dayjs.tz(`${date.format('YYYY-MM-DD')} ${item.hour}`, 'YYYY-MM-DD HH:mm', 'Europe/Rome')
}

function parseImage(item) {
  let cover = null
  if (item.image) {
    cover = `https://www.raiplay.it${item.image}`
  }
  return cover
}

function parseURL(item) {
  let url = null
  if (item.weblink) {
    url = `https://www.raiplay.it${item.weblink}`
  }
  if (item.event_weblink) {
    url = `https://www.raiplay.it${item.event_weblink}`
  }
  return url
}

const parseSeason = item => numeri(item.season, null)[0] || null
const parseEpisode = item => numeri(null, item.episode)[1] || null

// Rai 5 starts some descriptions with the title, "Prima Visione RAI" and the genre in capitals ("... Puntata 58 Prima
// Visione RAI - RUBRICA - In questa puntata..."): only the text after them stays; Rai 4 starts with "Prima Visione
// Assoluta.": dropped too (the premiere is in its own field). A description equal to the full name
// (title, S1E1 and episode name) is not a description
function cleanDescription(item) {
  const text = (item.description || '').trim()
  if (!text || text === item.name.trim()) return null
  return text.replace(/^.*?Prima Visione RAI\s*-\s*/i, '').replace(/^Prima Visione( Assoluta)?\s*[.:-]\s*/i, '').replace(/^\p{Lu}[\p{Lu} ]+\s-\s+/u, '') || null
}

// "Porta a Porta - Puntata del 09/12/2026", "Una piccola formalità - S1E3 - Scegli il tuo gusto", "Passaggi del 11/12/2026":
// keep only the name (season and episode stay in their own fields)
function cleanTitle(title) {
  return fixCaps(trattini(
    title
      .trim()
      .replace(/\s*[-–]?\s*Puntata del \d{1,2}\/\d{1,2}\/\d{2,4}/i, '')
      .replace(/\s+del \d{1,2}\/\d{1,2}\/\d{2,4}(?=\s*[-–])/i, '') // "Habitat del 12/12/2026 - Val di Fassa"
      .replace(/\s+(?:S\d+E\d+[ab]?|Ep\d+)\b/, '') // "S14E1a", "70 x 70 - Vol. 2 Ep14 – Rischiatutto"
      .replace(/\s*[-–]\s*st\.?\s?\d+(?=\s*[-–]|$)/i, '') // "Green Lovers - st3 - Episodio 7"
      .replace(/([-–]\s*)Episodio\s+\d+\s+(?=\S)/i, '$1') // "Private Eyes - Episodio 5 Lunghezze d'onda"
      .replace(/\s+(?:EP|Episodio\s|ep\.\s?)\d+$/i, '') // "Un posto al sole EP7089", "... Episodio 62", "... ghiaccio ep.3"
      .replace(/\s*[-–]\s*E\d+(?=\s*[-–]|$)/, '') // "Ordine e Disordine - E1 - L'energia"
      .replace(/\s+Puntata$/i, '')
      .replace(/\s*(?:[-–]\s*|\bdel\s+)?\d{1,2}\/\d{1,2}\/\d{2,4}$/i, '')
  ))
}
