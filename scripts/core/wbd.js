// Our fork only: the picture of a show of the Italian Warner Bros. Discovery channels, for any source that has none
// (Sky has no picture for many of their shows). It comes from Aurora, the data service behind the channels' sites
// (nove.tv, realtime.it, dmax.it...): the "programmi" page of each site lists every show with its cover (the clean key
// art, no title printed on it), and the sites' image service serves it at the size asked. One request per site per
// run (~100 KB), only when a picture is missing. A channel is one line of SITES.
const axios = require('axios')

const AURORA = 'https://public.aurora.enhanced.live/site/page/'
const IMAGES = 'https://d2v9mhsiek5lbq.cloudfront.net/'   // the sites' image service: {bucket, key, edits} in base64
// xmltv_id (without the quality suffix) -> [Aurora environment, page of the shows]: every Warner Bros. Discovery Italian
// channel with show pages on Aurora (December 2026). Not here: K2, Frisbee (their sites lead to discovery+), Cartoon
// Network, Boomerang (YouTube), CNN International, Eurosport (no show pages)
const SITES = {
  'Nove.it': ['nove', 'programmi-nove'],
  'RealTime.it': ['realtime', 'programmi-real-time'],
  'DMAX.it': ['dmaxit', 'programmi-dmax'],
  'Giallo.it': ['giallo', 'programmi'],
  'FoodNetwork.it': ['foodnetwork', 'programmi-food-network'],
  'HGTV.it': ['hgtvit', 'programmi-hgtv'],
  'DiscoveryChannel.it': ['discoverychannelit', 'programmi'],
  'DiscoveryTurbo.it': ['motortrend', 'programmi'],   // the former Motor Trend (Sky's name): same site
  'MotorTrend.it': ['motortrend', 'programmi']   // its name on digital terrestrial guides
}

const shows = new Map()

const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')
const head = t => norm(String(t || '').split(':')[0])   // "Fratelli di Crozza: tutte le puntate" -> "fratellidicrozza"
const slug = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// the address of a cover through the image service, 1280x720
function coverUrl(media) {
  const m = /^https:\/\/s3\.[^/]+\.amazonaws\.com\/([^/]+)\/(.+)$/.exec((media && media.url) || '')
  if (!m) return null
  const edits = { bucket: m[1], key: m[2], edits: { resize: { fit: 'cover', width: 1280, height: 720 }, jpeg: { quality: 80 } } }
  return IMAGES + Buffer.from(JSON.stringify(edits)).toString('base64')
}

// the shows of a site with their cover: [{ title, slug, cover }]; null if the site did not answer
function siteShows([env, page]) {
  const key = `${env}/${page}`
  if (!shows.has(key))
    shows.set(key, axios.get(`${AURORA}${page}/?include=default&filter%5Benvironment%5D=${env}&v=2`, { timeout: 60000 })
      .then(r => ((r.data && r.data.blocks) || []).flatMap(b => b.items || [])
        .filter(i => i && i.type === 'showpage')
        // "default" is the clean landscape cover; "preview" is the portrait poster with the title on it: never that
        .map(i => ({ title: i.title, slug: i.slug, cover: coverUrl(((i.metaMedia || []).find(m => m.role === 'default') || {}).media) }))
        .filter(i => i.cover))
      .catch(() => null))
  return shows.get(key)
}

// the show of a title: the same title, the same title before a colon, the address made from the title
function match(list, title) {
  const n = norm(title), h = head(title), s = slug(title)
  return list.find(i => norm(i.title) === n) || list.find(i => head(i.title) === h) || list.find(i => i.slug === s) || null
}

// the cover of a show of a Warner Bros. Discovery channel, or null
async function image({ xmltvId, title }) {
  const site = SITES[String(xmltvId || '').split('@')[0]]
  if (!site || !title) return null
  const list = await siteShows(site)
  const show = list && match(list, title)
  return show ? show.cover : null
}

module.exports = { image, match }
