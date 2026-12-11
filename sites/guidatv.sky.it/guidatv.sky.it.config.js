const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const timezone = require('dayjs/plugin/timezone')
const axios = require('axios')

dayjs.extend(utc)
dayjs.extend(timezone)

module.exports = {
  site: 'guidatv.sky.it',
  days: 2,
  // our fork only: one request per day for every channel grabbed (the API takes a list), shared through the cache;
  // shortcut: pageSize 999 holds ~40 channels of a day, split the list if many more are grabbed
  // vary: false, our fork only: with the Vary header of the answer the cache key changes after the first answer and every
  // address was downloaded twice; the address says everything here
  request: { cache: { ttl: 60 * 60 * 1000, vary: false } },
  url: function ({ date, channel, config }) {
    const [env, id] = channel.site_id.split('#')
    const ids = ((config && config.channels) || [channel.site_id]).filter(s => s.startsWith(env + '#')).map(s => s.split('#')[1])
    return `https://apid.sky.it/gtv/v1/events?from=${date.format('YYYY-MM-DD')}T00:00:00Z&to=${date
      .add(1, 'd')
      .format('YYYY-MM-DD')}T00:00:00Z&pageSize=999&pageNum=0&env=${env}&channels=${ids.includes(id) ? ids.join(',') : id}`
  },
  parser: function ({ content, channel }) {
    const programs = []
    const data = JSON.parse(content)
    const id = channel && channel.site_id.split('#')[1]
    const items = (data.events || []).filter(item => !id || !item.channel || String(item.channel.id) === id)
    items.forEach(item => {
      if (!item.content) return   // our fork only: a broken event is skipped, the others stay
      const title = parseTitle(item)
      if (isFiller(item, title)) return
      const start = parseKickoff(item) || parseStart(item)
      const competition = parseCompetition(item, title)
      programs.push({
        title,
        description: item.eventSynopsis,
        category: competition ? [parseCategory(item), competition] : parseCategory(item),
        season: parseSeason(item),
        episode: parseEpisode(item),
        start,
        stop: parseSlotStop(item, start),
        url: parseURL(item),
        image: parseImage(item),
        keywords: parseKeywords(item, title),
        video: parseVideo(item),
        // first broadcast: Sky writes "1^TV" only in the full event title, the primeVision field is always false (our fork only)
        premiere: /1\^\s*TV/i.test(item.epgEventTitle || '') ? 'Prima TV' : undefined
      })
    })

    return programs
  },
  async channels() {
    const res = await axios.get('https://apid.sky.it/gtv/v1/channels?env=DTH')
    const list = res.data?.channels || []
    const channels = list.map(ch => {
      const num = (ch.number >= 251 && ch.number <= 259) ? ch.number : ''
      const hd = /\bHD\b/i.test(ch.name)
      const plus = ch.name.match(/\+(1|24)\b/)?.[1]
      const feeds = (hd ? '@HD' : '') + (plus ? (plus === '1' ? '@Plus1' : '@Plus24') : '')

      return {
        lang: 'it',
        site_id: `DTH#${ch.id}`,
        name: ch.name,
        xmltv_id: ch.name.replace(/ |HD|\+1|\+24/g, '') + num + '.it' + feeds, 
      }
    })
    return channels
  }
}

// some shows come only as "Ep.01": the show name is in the event url (/programmi-tv/<type>/<show-name>/...)
// "Diretta Gol Ucl 09/12/2026" -> "Diretta Gol Champions League" (our fork only)
function parseTitle(item) {
  let title = (item.eventTitle || '')
    .replace(/\s*\d{1,2}\/\d{1,2}\/\d{4}/, '')
    .replace(/\bUcl\b/, 'Champions League')
    .replace('Uel/ Uecl', 'Europa e Conference League')
    .trim()
  // live matches are "Home - Away"; Sky sometimes writes "Hertha BSC vs. SV Darmstadt 98" (our fork only)
  if (item.programHighlights === 'L') title = title.replace(/\s+vs\.?\s+/i, ' - ')
  // DAZN puts the competition and the year first ("Serie A F 2026 Milan - Fiorentina"): only the match (our fork only)
  if (item.programHighlights === 'L') title = title.replace(/^.+?\s20\d{2}\s+(?=\S.*\s-\s)/, '')
  const ep = /^Ep\.?\s*(\d+)$/.exec(title)
  const slug = /\/programmi-tv\/[^/]+\/([^/]+)\//.exec(item.content.url || '')
  if (slug) {
    const name = slug[1].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    const norm = t => t.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (ep) title = name // the episode number is already in the episode field
    // an episode whose title is only the episode name ("Pisa" of 4 Ristoranti): put the show name first (our fork only)
    else if (title && /\/stagione-\d+\/episodio-\d+\//.test(item.content.url) && !norm(title).includes(norm(name))) title = `${name} · ${title}`
  }

  return title
}

// live "programmes" that are not events (only a date -> empty title, "Ep. N" with no name, "no event"): dropped (our fork only)
function isFiller(item, title) {
  return (
    item.programHighlights === 'L' && (title === '' || /^(Ep\.?\s*\d+.*|.*nessun evento.*)$/i.test(title))
  )
}

// Sky writes the kick-off in the text ("Calcio d'inizio ore 21:00", basketball "Dalle ore 19:00"):
// for live events the programme starts then, not when the channel slot opens (our fork only)
function parseKickoff(item) {
  if (item.programHighlights !== 'L' || !item.starttime) return null
  const m = /(?:ore|Dalle) (\d{1,2})[:.](\d{2})/.exec(item.eventSynopsis || '')
  if (!m) return null
  const start = dayjs(item.starttime)
  const kickoff = start.tz('Europe/Rome').hour(+m[1]).minute(+m[2]).second(0).millisecond(0)

  const end = item.endtime ? dayjs(item.endtime) : start.add(6, 'h')   // "Dalle 20:55" in the slot that ENDS at 20:55 is the next show's text: ignored

  return !kickoff.isBefore(start) && kickoff.isBefore(end) && !kickoff.isAfter(start.add(6, 'h')) ? kickoff : null
}

// the reserved slots Sky Sport 251-259 last 4-5 hours: a match ends 2h15 after the kick-off (our fork only)
function parseSlotStop(item, start) {
  const stop = parseStop(item)
  const n = item.channel && item.channel.number
  if (item.programHighlights !== 'L' || !(n >= 251 && n <= 259) || !stop || !start) return stop
  const cap = start.add(8100, 's')

  return cap.isBefore(stop) ? cap : stop
}

// live matches ("Home - Away"): the competition as a second category (our fork only). Sky writes it in the
// synopsis ("Cod. 423740 - UEFA Europa League - 6a giornata") or in the url ("/sport/serie-c/...")
function parseCompetition(item, title) {
  if (item.programHighlights !== 'L' || !title.includes(' - ')) return null
  const cod = /^Cod\. \d+ - (.+?) - /.exec(item.eventSynopsis || '')
  if (cod) return cod[1].trim()
  const slug = /^\/sport\/([a-z0-9-]+)\//.exec(item.content.url || '')
  if (!slug) return null
  return slug[1].replace(/-f$/, '-femminile').split('-')
    .map(w => (/^(uefa|nba|[a-z]\d*)$/.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' ')   // "uefa-europa-league" -> "UEFA Europa League"
}

function parseCategory(item) {
  let category = item.content.genre?.name || null
  const subcategory = item.content.subgenre?.name || null
  if (category && subcategory) {
    category += `/${subcategory}`
  }
  return category
}

function parseStart(item) {
  return item.starttime ? dayjs(item.starttime) : null
}

function parseStop(item) {
  return item.endtime ? dayjs(item.endtime) : null
}

function parseURL(item) {
  return item.content.url ? `https://guidatv.sky.it${item.content.url}` : null
}

function parseImage(item) {
  const cover = item.content.imagesMap ? item.content.imagesMap.find(i => i.key === 'cover') : null

  return cover && cover.img && cover.img.url ? `https://guidatv.sky.it${cover.img.url}` : null
}

function parseSeason(item) {
  if (!item.content.seasonNumber) return null
  if (String(item.content.seasonNumber).length > 2) return null
  return item.content.seasonNumber
}

function parseEpisode(item) {
  if (!item.content.episodeNumber) return null
  if (String(item.content.episodeNumber).length > 3) return null
  return item.content.episodeNumber
}

// Sky marks live events with programHighlights = 'L'; its football studio shows get the same flag and the same
// fields as the matches, so they are told apart by name (our fork only)
const STUDIO = /^(Anteprima )?Sky (Calcio|Saturday Night|Sunday Football)\b/i
function parseKeywords(item, title) {
  return item.programHighlights === 'L' && !STUDIO.test(title) ? ['live'] : []
}

// the event is also broadcast in 4K (it is on the Sky Sport 4K channel at the same time)
function parseVideo(item) {
  const uhd = (item.resolutions || []).some(r => r.resolutionType === 'resolution4k' && r.value)

  return uhd ? { quality: 'UHD' } : null
}
