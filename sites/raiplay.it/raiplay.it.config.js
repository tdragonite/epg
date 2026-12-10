const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const timezone = require('dayjs/plugin/timezone')
const customParseFormat = require('dayjs/plugin/customParseFormat')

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
  async parser({ content, date }) {
    const programs = []
    const data = JSON.parse(content)
    if (!data.events) return programs

    for (const item of data.events) {
      if (!item.name || !item.hour || !item.duration_in_minutes) continue
      const start = parseStart(item, date)
      const duration = parseInt(item.duration_in_minutes)
      const stop = start.add(duration, 'm')
      const name = item.name || item.program.name
      // "Prima Visione RAI" (only Rai 5 writes it, at the end of the title or in the description) (our fork only)
      const premiere = /Prima Visione/i.test(name + ' ' + (item.description || ''))

      programs.push({
        title: cleanTitle(premiere ? name.replace(/\s*Prima( Visione( RAI)?)?\s*$/i, '') : name),
        premiere: premiere ? 'Prima TV' : undefined,
        description: item.description,
        season: parseSeason(item),
        episode: parseEpisode(item),
        sub_title: item['episode_title'] || null,
        category: duration >= 60 && (await typology(item)) === 'Film' ? 'Film' : undefined,
        url: parseURL(item),
        start,
        stop,
        image: parseImage(item)
      })
    }

    return programs
  }
}

// typology of the programme ("Film", "Serie TV", "Programmi Tv"...) from its RaiPlay page; about 6 films in 10 have one
// (our fork only). Asked once per programme per run.
const typologies = new Map()
function typology(item) {
  const page = item.program && item.program.path_id
  if (!page) return null
  if (!typologies.has(page))
    typologies.set(page, axios.get(`https://www.raiplay.it${page}`, { timeout: 15000 })
      .then(r => (r.data && r.data.program_info && r.data.program_info.typology) || null)
      .catch(() => null))
  return typologies.get(page)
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

function parseSeason(item) {
  if (!item.season) return null
  if (String(item.season).length > 2) return null
  return item.season
}

function parseEpisode(item) {
  if (!item.episode) return null
  if (String(item.episode).length > 4) return null // "Un posto al sole" is past episode 7000
  return item.episode
}

// "Porta a Porta - Puntata del 09/12/2026", "Una piccola formalità - S1E3 - Scegli il tuo gusto", "Passaggi del 11/12/2026":
// keep only the name (season and episode stay in their own fields) (our fork only)
function cleanTitle(title) {
  return fixCaps(
    title
      .trim()
      .replace(/\s*[-–]?\s*Puntata del \d{1,2}\/\d{1,2}\/\d{2,4}/i, '')
      .replace(/\s+S\d+E\d+\b/, '')
      .replace(/\s+(?:EP|Episodio\s)\d+$/i, '') // "Un posto al sole EP7089", "... Episodio 62"
      .replace(/\s*[-–]\s*E\d+(?=\s*[-–]|$)/, '') // "Ordine e Disordine - E1 - L'energia"
      .replace(/\s+Puntata$/i, '')
      .replace(/\s*(?:[-–]\s*|\bdel\s+)?\d{1,2}\/\d{1,2}\/\d{2,4}$/i, '')
      .replace(/(\s*[-–]\s*){2,}/g, ' - ')
      .replace(/\s+[-–]\s*$/, '')
      .trim()
  )
}

// titles written ALL IN CAPITALS ("THE BIG BANG THEORY") -> "The Big Bang Theory"; words with digits ("TG2") are kept (our fork only)
function fixCaps(title) {
  if (title !== title.toUpperCase() || !/[A-Z]{4}/.test(title)) return title
  return title
    .split(' ')
    .map((w, i) => {
      if (/\d/.test(w)) return w
      w = w.toLowerCase()
      return i && w.length < 3 ? w : w.charAt(0).toUpperCase() + w.slice(1)
    })
    .join(' ')
}
