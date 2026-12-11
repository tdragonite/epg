const cheerio = require('cheerio')
const { numeri } = require('../../scripts/core/pulizia')
const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const timezone = require('dayjs/plugin/timezone')
dayjs.extend(utc)
dayjs.extend(timezone)

module.exports = {
  site: 'superguidatv.it',
  days: 3,
  url({ channel, date }) {
    // the site says ieri/oggi/domani in Italian time: between midnight and 1-2 am the UTC day is still the previous one
    const today = dayjs.utc(dayjs().tz('Europe/Rome').format('YYYY-MM-DD'))
    let diff = dayjs.utc(date.format('YYYY-MM-DD')).diff(today, 'd') // the grabber passes the current time, not midnight
    let day = {
      '-1': 'ieri',
      0: 'oggi',
      1: 'domani',
      2: 'dopodomani'
    }

    return `https://www.superguidatv.it/programmazione-canale/${day[diff]}/guida-programmi-tv-${channel.site_id}/`
  },
  parser({ content, date }) {
    const programs = []
    const items = parseItems(content)
    items.forEach(item => {
      const $item = cheerio.load(item)
      const prev = programs[programs.length - 1]
      let start = parseStart($item, date)
      if (prev) {
        if (start < prev.start) {
          start = start.add(1, 'day')
          date = date.add(1, 'day')
        }
        prev.stop = start
      }
      const mins = parseDuration($item)
      const stop = start.add(mins || 30, 'minute') // the last program of the day has no next start: use the duration shown on the page
      programs.push({
        title: parseTitle($item),
        ...parseSeasonEpisode($item),
        category: parseCategory($item),
        start,
        stop
      })
    })

    return programs
  },
  async channels() {
    const providers = [
      '',
      'premium/',
      'sky-intrattenimento/',
      'sky-sport/',
      'sky-cinema/',
      'sky-doc-e-lifestyle/',
      'sky-news/',
      'sky-bambini/',
      'sky-musica/',
      'sky-primafila/',
      'dazn/',
      'rsi/'
    ]
    // a provider page that no longer exists must not break the others
    const promises = providers.map(p =>
      axios.get(`https://www.superguidatv.it/canali/${p}`).catch(() => ({ data: '' }))
    )

    const channels = []
    await Promise.all(promises)
      .then(responses => {
        responses.forEach(r => {
          const $ = cheerio.load(r.data)

          $('a[href*="/guida-programmi-tv-"]').each((i, link) => {
            let [, site_id] = $(link)
              .attr('href')
              .match(/guida-programmi-tv-(.*)\/$/) || [null, null]
            let name = $(link).find('img').attr('alt') || $(link).text()
            name = name.trim()

            if (site_id && !channels.some(c => c.site_id === site_id)) {
              channels.push({
                lang: 'it',
                site_id,
                name
              })
            }
          })
        })
      })
      .catch(console.log)

    return channels
  }
}

function parseStart($item, date) {
  const hours = $item('p.sgtv-w-20').first().text().trim()

  return dayjs.tz(`${date.format('YYYY-MM-DD')} ${hours}`, 'YYYY-MM-DD HH:mm', 'Europe/Rome').utc()
}

// "(St. 17 - Ep. 13)" -> season 17, episode 13; a year as season ("St. 2026" of the news) is not a season
function parseSeasonEpisode($item) {
  const m = /\((?:St\.|Stagione)\s*(\d+)\s*-\s*Ep\.\s*(\d+)\)/i.exec($item('p').eq(1).text())
  if (!m) return {}
  const [season, episode] = numeri(m[1], m[2])
  return season ? { season, episode } : {}
}

// "Piazzapulita (St. 17 - Ep. 13)" -> "Piazzapulita"
function parseTitle($item) {
  return $item('p').eq(1).text().replace(/\s*\((St\.|Stagione)[^)]*\)/i, '').trim()
}

function parseCategory($item) {
  const eventType = $item('p').eq(2).text().trim()
  const [, category] = eventType.match(/(^[^(]+)/) || [null, '']

  return category.trim()
}

function parseItems(content) {
  const $ = cheerio.load(content)

  return $('p.sgtv-w-20')
    .filter((i, el) => /^\d{2}:\d{2}$/.test($(el).text().trim()))
    .map((i, el) => $.html($(el).parent().parent()))
    .toArray()
}

function parseDuration($item) {
  const m = $item('p').eq(2).text().match(/\((\d+)'\)/)

  return m ? parseInt(m[1]) : 0
}

