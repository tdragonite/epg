// Our fork only: a picture from superguidatv.it for an Italian programme that has none at its own source (Sky has no
// picture for many Discovery shows, Mediaset for a few). The channel's day page gives the programme's page, which has
// the picture (og:image). Every answer, found or not, is kept in temp/ for the next runs: a programme page is ~370 KB,
// and the same programmes come back at every run. A "not found" is asked again after a day.
const axios = require('axios')
const cheerio = require('cheerio')
const dayjs = require('dayjs')
const fs = require('fs')
const path = require('path')
const utc = require('dayjs/plugin/utc')
const timezone = require('dayjs/plugin/timezone')

dayjs.extend(utc)
dayjs.extend(timezone)

const SITE = 'https://www.superguidatv.it'
const CHANNELS_FILE = path.join(__dirname, '../../sites/superguidatv.it/superguidatv.it.channels.xml')
const MEMO_FILE = path.join(__dirname, '../../temp/superguida-images.json')
const DAY = 24 * 3600 * 1000
const { url: dayUrl } = require('../../sites/superguidatv.it/superguidatv.it.config.js')

let siteIds = null
let memo = null
const days = new Map()

// "Nove.it@SD" -> "nove/238": the same channel id, whatever the quality suffix
function siteId(xmltvId) {
  if (!siteIds) {
    siteIds = new Map()
    for (const m of fs.readFileSync(CHANNELS_FILE, 'utf8').matchAll(/<channel\b[^>]*\bsite_id="([^"]+)"[^>]*\bxmltv_id="([^"]+)"/g))
      siteIds.set(m[2].split('@')[0], m[1])
  }
  return siteIds.get(String(xmltvId || '').split('@')[0])
}

function loadMemo() {
  if (memo) return memo
  memo = {}
  try {
    const old = JSON.parse(fs.readFileSync(MEMO_FILE, 'utf8'))
    for (const [k, v] of Object.entries(old)) if (Date.now() - v.at < 5 * DAY) memo[k] = v   // past programmes go
  } catch {
    // first run, or an unreadable file: start again
  }
  return memo
}

function saveMemo() {
  try {
    fs.mkdirSync(path.dirname(MEMO_FILE), { recursive: true })
    fs.writeFileSync(MEMO_FILE + '.tmp', JSON.stringify(memo))
    fs.renameSync(MEMO_FILE + '.tmp', MEMO_FILE)
  } catch {
    // a read-only folder: no memory, pictures still work
  }
}

const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')

// the programmes of one channel's day page: [{ time: 'HH:mm', title, page }]
function dayItems(url) {
  if (!days.has(url))
    days.set(url, axios.get(url, { timeout: 15000 }).then(r => {
      const $ = cheerio.load(r.data)
      return $('span[data-slug][data-id]').toArray().map(el => {
        const s = $(el)
        return {
          time: s.find('p').eq(0).text().trim(),
          title: s.find('p').eq(1).text().replace(/\s*\(St\.[^)]*\)\s*$/, '').trim(),
          page: `${SITE}${s.attr('data-base') || '/dettaglio-programma'}/${s.attr('data-slug')}/${s.attr('data-id')}/`
        }
      })
    }).catch(() => []))
  return days.get(url)
}

// the item of the day page for a programme: same title within 15 minutes (the two guides differ by a few minutes),
// otherwise the one starting at the same minute
function pick(items, local, title) {
  const near = items.filter(i => /^\d{2}:\d{2}$/.test(i.time)).map(i => {
    const [h, m] = i.time.split(':').map(Number)
    const d = (((h * 60 + m - (local.hour() * 60 + local.minute())) % 1440) + 1440) % 1440
    return { ...i, d: Math.min(d, 1440 - d) }   // 23:58 and 00:05 are 7 minutes apart
  }).filter(i => i.d <= 15).sort((a, b) => a.d - b.d)
  const t = norm(title)
  return near.find(i => norm(i.title).startsWith(t) || t.startsWith(norm(i.title))) || near.find(i => i.d === 0) || null
}

async function image({ xmltvId, start, title }) {
  const sid = siteId(xmltvId)
  if (!sid || !start || !title) return null
  const m = loadMemo()
  const key = `${sid}|${dayjs(start).valueOf()}`
  if (m[key] && (m[key].url || Date.now() - m[key].at < DAY)) return m[key].url

  const local = dayjs(start).tz('Europe/Rome')
  const url = dayUrl({ channel: { site_id: sid }, date: dayjs.utc(local.format('YYYY-MM-DD')) })
  if (url.includes('/undefined/')) return null   // the site shows yesterday to the day after tomorrow only
  const item = pick(await dayItems(url), local, title)
  let found = null
  if (item) {
    try {
      const r = await axios.get(item.page, { timeout: 15000 })
      const og = cheerio.load(r.data)('meta[property="og:image"]').attr('content') || ''
      if (/^https:\/\/api\.superguidatv\.it\/v1\/(programs|series|movies)\//.test(og)) found = og.replace(/width=\d+/, 'width=1280')
    } catch {
      return null   // the site did not answer: nothing written, asked again next time
    }
  }
  m[key] = { url: found, at: Date.now() }
  saveMemo()
  return found
}

module.exports = { image, pick }
