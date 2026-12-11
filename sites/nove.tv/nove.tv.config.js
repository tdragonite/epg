const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const timezone = require('dayjs/plugin/timezone')
dayjs.extend(utc)
dayjs.extend(timezone)

// the API labels Italian times as UTC ("00:25+00:00" is shown on the site as 00:25)
const parseTime = value => dayjs.tz(String(value).slice(0, 19), 'Europe/Rome')

// Nove's own TV guide (the one behind nove.tv/guida-tv): one response holds 7 days, with season, episode
// and "1^TV" on first broadcasts. Each grabbed day keeps only the programmes starting that (UTC) day. (our fork only)
module.exports = {
  site: 'nove.tv',
  days: 3,
  request: {
    cache: { ttl: 60 * 60 * 1000, vary: false }, // the same response serves every day of a grab: download it once
    headers: { 'User-Agent': 'Mozilla/5.0' } // the API answers 403 to the default user agent
  },
  url: 'https://public.aurora.enhanced.live/site/page/guida-tv/?include=default&filter[environment]=nove&v=2',
  parser({ content, date }) {
    let data
    try {
      data = JSON.parse(content)
    } catch {
      return []
    }
    const day = date.format('YYYY-MM-DD')
    const programs = []
    for (const block of data.blocks || []) {
      for (const channel of block.channels || []) {
        for (const d of channel.days || []) {
          for (const item of d.programs || []) {
            const start = parseTime(item.start_dt)
            if (!item.show_name || start.utc().format('YYYY-MM-DD') !== day) continue
            const premiere = /\s*-\s*1\^\s*TV\s*$/i
            programs.push({
              title: item.show_name.replace(premiere, '').trim(),
              sub_title: /^St\.\s*\d*\s*Ep\.\s*\d*$/.test(item.title || '') ? null : item.title || null,
              description: item.description || null,
              season: item.season || null,
              episode: item.episode || null,
              premiere: premiere.test(item.show_name) ? 'Prima TV' : undefined,
              start,
              stop: parseTime(item.end_dt)
            })
          }
        }
      }
    }
    return programs
  },
  channels() {
    return [{ lang: 'it', site_id: 'nove', name: 'Nove', xmltv_id: 'Nove.it@SD' }]
  }
}
