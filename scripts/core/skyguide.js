// "is this a film? a series?" asked to the Sky guide, for a source that does not say it: RaiPlay leaves
// about 4 films in 10 with no typology (the ones out of its catalogue), the Mediaset feed many series (no typology, no
// card). The Sky guide of the same channel files them (genre codes, read by skyCategory). Asked only for a programme
// that needs it: no request at all if none does. One request per day and per source (Sky takes up to ~12 channels at a
// time); if Sky does not answer, the answer is just "don't know". Only the category: titles, times and synopses stay
// the source's own.
const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const customParseFormat = require('dayjs/plugin/customParseFormat')
dayjs.extend(utc)
dayjs.extend(customParseFormat)
const { skyCategory } = require('./italiano')
const { plain } = require('./pulizia')

const HAWK = 'https://awk.epgsky.com/hawk/linear/schedule/'
// xmltv_id (without the quality suffix) -> Sky service id (sky.com.channels.xml, territory IT), by source
const GROUPS = {
  rai: { 'Rai1.it': 899, 'Rai2.it': 898, 'Rai3.it': 897, 'Rai4.it': 9008, 'Rai5.it': 9019, 'RaiMovie.it': 9018 },
  mediaset: { 'Rete4.it': 5464, 'Canale5.it': 5435, 'Italia1.it': 5459, '20.it': 5458, 'Iris.it': 5436, '27Twentyseven.it': 5453,
    'La5.it': 5437, 'TopCrime.it': 5445, 'Italia2.it': 5444 }
}

// a Sky day is the Italian day (from about midnight in Rome): one file has every programme starting that day.
// shortcut: a programme Sky starts just before midnight and the source just after is looked for in the next file, missed
const romeDay = start => start.toDate().toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' }).replace(/-/g, '')

const files = new Map()   // group + YYYYMMDD -> Promise of { sid: [events] }
function day(group, key) {
  if (!files.has(group + key))
    files.set(group + key, axios.get(`${HAWK}${key}/${Object.values(GROUPS[group]).join(',')}`, { headers: { 'X-SkyOTT-Territory': 'IT' }, timeout: 15000 })
      .then(({ data }) => {
        const out = {}
        for (const s of (data && data.schedule) || []) out[s.sid] = s.events || []
        return out
      }, () => ({})))
  return files.get(group + key)
}


// same channel and the same title (first 8 letters), the nearest within 3 hours: Sky's schedule may be the source's moved
// by half an hour or more (Twentyseven on 13-12-2026, 40 minutes); the category is the title's, not the time's ->
// the Sky category: 'Film', ['Film', genre], 'Serie TV' or undefined
async function skyGuide(xmltvId, start, title) {
  const id = String(xmltvId || '').split('@')[0]
  const group = Object.keys(GROUPS).find(g => GROUPS[g][id])
  const a = plain(title)
  if (!group || !start || a.length < 4) return undefined
  const sid = GROUPS[group][id]
  const gap = e => Math.abs(e.st - start.unix())
  const e = ((await day(group, romeDay(start)))[sid] || []).filter(e => gap(e) <= 3 * 3600 && plain(e.t).slice(0, 8) === a.slice(0, 8))
    .sort((x, y) => gap(x) - gap(y))[0]
  return e ? skyCategory(await codici(group, e, romeDay(start)), e.episodenumber) : undefined
}

// When Sky reloads a schedule its events may come back for a while with no genre codes (eg 0; seen on 11-12-2026: same
// programmes, times moved by seconds), the rest stays: then the codes of another programme of the same series
// (seriesuuid), in the days already asked or, if none has it, the day before (one more request)
async function codici(group, e, key) {
  if (e.eg || !e.seriesuuid) return e
  const prima = romeDay(dayjs.utc(key, 'YYYYMMDD').subtract(1, 'd').add(12, 'h'))
  for (const extra of [null, prima]) {
    if (extra) day(group, extra)
    for (const [k, file] of files) {
      if (!k.startsWith(group)) continue
      for (const events of Object.values(await file)) {
        const o = events.find(x => x.eg && x.seriesuuid === e.seriesuuid)
        if (o) return { ...e, eg: o.eg, esg: o.esg }
      }
    }
  }
  return e
}

const kind = (c, k) => ([].concat(c || [])[0] === k ? c : undefined)
const skyFilm = async (...a) => kind(await skyGuide(...a), 'Film')
const skySeries = async (...a) => kind(await skyGuide(...a), 'Serie TV')

module.exports = { skyFilm, skySeries }
