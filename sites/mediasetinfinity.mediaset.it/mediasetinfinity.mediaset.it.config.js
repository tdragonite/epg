const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')

dayjs.extend(utc)

// Our fork: the guide of mediasetinfinity.mediaset.it now runs on its GraphQL API (the old allListingFeedEpg v2.0
// gave the same data, but the site no longer uses it). We send our own query, not the site's persisted hash, so it
// does not break when the site is updated. One request = 24 hours of all Mediaset channels: the response is cached
// and shared by every channel of the same day. Range: 2 days back, 6 ahead.
const QUERY = `query Guida($s: String!, $e: String!) { getEpgPageV2(startISODateTime: $s, endISODateTime: $e) {
  areaContainersConnection { areaContainers { ... on AreaContainer { areas { sections { ... on Section { collections {
  ... on Collection { itemsConnection { items { ... on StationItem { callSign listings {
  title shortDescription description editorialType startTime endTime } } } } } } } } } } } } } }`.replace(/\s+/g, ' ')

// age notes in capitals inside the synopsis: "VISIONE ADATTA A TUTTI.", "VISIONE CONSIGLIATA AL SOLO PUBBLICO ADULTO.",
// "PUÒ NUOCERE AI MINORI.", "VIETATO AI MINORI DI 14 ANNI."
const AGE_NOTE = /\s*\b(?:VISIONE (?:ADATTA|CONSIGLIATA)|PU[OÒ]'? NUOCERE|VIETATO AI MINORI)[A-ZÀ-Ù0-9 ']*\.?/g

module.exports = {
  site: 'mediasetinfinity.mediaset.it',
  days: 2,
  request: {
    headers: { 'x-m-platform': 'WEB', 'x-m-property': 'MPLAY' },
    cache: { ttl: 60 * 60 * 1000 }
  },
  url({ date }) {
    const start = dayjs.utc(date).startOf('d')
    const variables = JSON.stringify({ s: start.toISOString(), e: start.add(1, 'd').toISOString() })
    return `https://frontier.api-graph.mediaset.it/?query=${encodeURIComponent(QUERY)}&variables=${encodeURIComponent(variables)}`
  },
  parser({ content, channel }) {
    const station = findStations(JSON.parse(content)).find(s => s.callSign === channel.site_id)
    if (!station) return []

    return (station.listings || [])
      .filter(l => l.title && l.startTime && l.endTime)
      .map(l => {
        const short = l.shortDescription || ''   // "S5 Ep2", "S4 Ep9 La morte ci separa"
        const season = (short.match(/\bS(\d+)\b/) || [])[1] || null
        const episode = (short.match(/\bEp(\d+)\b/) || [])[1] || null
        return {
          title: cleanTitle(l.title.replace(/\s*[-–]?\s*Prima ?Tv\b/i, '').replace(/\s*\(it\d\)$/i, '')),
          premiere: /Prima ?Tv\b/i.test(l.title) ? 'Prima TV' : undefined,   // "Beautiful - PrimaTv"
          category: l.editorialType === 'Movie' || /^\[[^\]]+\]\s*-/.test(l.description || '') ? 'Film' : undefined,   // films: "Movie" (2 in 3) or "[Azione] - ..." (all)
          description: (l.description || '').replace(AGE_NOTE, ' ').trim() || null,
          season: episode && !season ? '0' : season,
          episode,
          start: dayjs.utc(l.startTime),
          stop: dayjs.utc(l.endTime)
        }
      })
  }
}

// the channels sit deep inside the page structure: take every object that has callSign and listings
function findStations(o, out = []) {
  if (Array.isArray(o)) o.forEach(v => findStations(v, out))
  else if (o && typeof o === 'object') {
    if (o.callSign && Array.isArray(o.listings)) out.push(o)
    else Object.values(o).forEach(v => findStations(v, out))
  }
  return out
}

// "Forum -" -> "Forum", "THE BIG BANG THEORY" -> "The Big Bang Theory"
function cleanTitle(title) {
  return fixCaps(title.replace(/\s+[-–]\s*$/, '').trim())
}

// titles written ALL IN CAPITALS -> capitalised words; words with digits ("TG2") are kept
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
