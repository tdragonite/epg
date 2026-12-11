// Our fork only: "is this a film?" asked to the Sky guide, for a source that does not say it. RaiPlay leaves about 4
// films in 10 with no typology (the ones out of its catalogue); the Sky guide of the same channel files them as films
// (genre code 3). Asked only for a programme that needs it: no request at all if none does. One request per day for
// all the channels of CHANNELS; if Sky does not answer, the answer is just "don't know". Only says "film" (and the
// genre): titles, times and synopses stay the source's own.
const axios = require('axios')
const { FILM_GENRES } = require('./italiano')

const HAWK = 'https://awk.epgsky.com/hawk/linear/schedule/'
// xmltv_id (without the quality suffix) -> Sky service id (sky.com.channels.xml, territory IT)
const CHANNELS = { 'Rai1.it': 899, 'Rai2.it': 898, 'Rai3.it': 897, 'Rai4.it': 9008, 'Rai5.it': 9019, 'RaiMovie.it': 9018 }

const days = new Map()   // YYYYMMDD -> Promise of { sid: [events] }
function day(d) {
  const key = d.format('YYYYMMDD')
  if (!days.has(key))
    days.set(key, axios.get(`${HAWK}${key}/${Object.values(CHANNELS).join(',')}`, { headers: { 'X-SkyOTT-Territory': 'IT' }, timeout: 15000 })
      .then(({ data }) => {
        const out = {}
        for (const s of (data && data.schedule) || []) out[s.sid] = s.events || []
        return out
      }, () => ({})))
  return days.get(key)
}

const plain = t => String(t || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '')   // "El Niño" = "El Nin'o"

// same channel, start within 15 minutes and the same title (first 8 letters: a change of schedule moves things), a
// film without episode number. -> 'Film', ['Film', genre] or undefined
async function skyFilm(xmltvId, start, title) {
  const sid = CHANNELS[String(xmltvId || '').split('@')[0]]
  const a = plain(title)
  if (!sid || !start || a.length < 4) return undefined
  const all = await Promise.all([day(start.subtract(1, 'd')), day(start)])   // a Sky day may start before ours
  const e = all.flatMap(d => d[sid] || []).find(e => Math.abs(e.st - start.unix()) <= 900 && e.eg === 3 && !e.episodenumber &&
    plain(e.t).slice(0, 8) === a.slice(0, 8))
  if (!e) return undefined
  return FILM_GENRES[e.esg] ? ['Film', FILM_GENRES[e.esg]] : 'Film'
}

module.exports = { skyFilm }
