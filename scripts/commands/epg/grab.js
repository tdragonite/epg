// The grab: reads the channels, asks each site for each day, cleans the Italian programmes and writes the XMLTV guide.
// Plain JavaScript (was TypeScript, run through a translator at every start: ~80 MB of memory for nothing).
const { Logger, Timer, Collection, Template } = require('@freearhey/core')
const { EPGGrabber, EPGGrabberMock, Channel: GrabberChannel, Program } = require('epg-grabber')
const { italiano, anteprime } = require('../../core/italiano')   // accents and descriptions of Italian guides
const { SocksProxyAgent } = require('socks-proxy-agent')
const pLimit = require('p-limit').default
const { Storage } = require('@freearhey/storage-js')
const { CurlGenerator } = require('curl-generator')
const { Option, program } = require('commander')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const merge = require('lodash.merge')
const path = require('node:path')
const pako = require('pako')

dayjs.extend(utc)

const SITES_DIR = process.env.SITES_DIR || './sites'
const DEFAULTS = {
  output: 'guide.xml',
  days: 1,
  delay: 0,
  maxConnections: 1,
  curl: false,
  gzip: false,
  json: false,
  debug: false,
  request: { maxContentLength: 5242880, timeout: 30000, withCredentials: true, jar: null }
}

class Channel extends GrabberChannel {
  getConfigPath() {
    return path.resolve(SITES_DIR, `${this.site}/${this.site}.config.js`)
  }
}

const parseNumber = value => parseInt(value)
const parseList = value => value.split(',')
function parseBoolean(value) {
  if (value === undefined) return true
  if (typeof value === 'boolean') return value
  return typeof value === 'string' && value.toLowerCase() === 'true'
}
function parseBooleanOrString(value) {
  if (value === undefined) return true
  if (typeof value === 'string' && value.toLowerCase() === 'true') return true
  if (typeof value === 'string' && value.toLowerCase() === 'false') return false
  return value
}
function parseProxy(string) {
  const parsed = new URL(string)
  const proxy = { protocol: parsed.protocol.replace(':', ''), host: parsed.hostname, port: parsed.port ? parseInt(parsed.port) : 8080 }
  if (parsed.username || parsed.password) proxy.auth = { username: parsed.username, password: parsed.password }
  return proxy
}

program
  .addOption(new Option('-s, --sites <names>', 'A comma-separated list of the sites to parse').argParser(parseList))
  .addOption(new Option('-c, --channels <path>', 'Path to *.channels.xml file (required if the "--sites" attribute is not specified)'))
  .addOption(new Option('-o, --output <path>', 'Path to output file'))
  .addOption(new Option('-l, --lang <codes>', 'Filter channels by languages (ISO 639-1 codes)'))
  .addOption(new Option('-t, --timeout <milliseconds>', 'Override the default timeout for each request').env('TIMEOUT').argParser(parseNumber))
  .addOption(new Option('-d, --delay <milliseconds>', 'Override the default delay between request').env('DELAY').argParser(parseNumber))
  .addOption(new Option('-x, --proxy <url>', 'Use the specified proxy').env('PROXY'))
  .addOption(new Option('--days <days>', 'Override the number of days for which the program will be loaded (defaults to the value from the site config)').argParser(parseNumber).env('DAYS'))
  .addOption(new Option('--maxConnections <number>', 'Limit on the number of concurrent requests').argParser(parseNumber).env('MAX_CONNECTIONS'))
  .addOption(new Option('--gzip [path]', 'Create a compressed version of the guide as well').argParser(parseBooleanOrString).env('GZIP'))
  .addOption(new Option('--json [path]', 'Create a JSON version of the guide as well').argParser(parseBooleanOrString).env('JSON'))
  .addOption(new Option('--curl', 'Display each request as CURL').argParser(parseBoolean).env('CURL'))
  .addOption(new Option('--debug', 'Enable debug mode').argParser(parseBoolean).env('DEBUG'))
  .parse()

const options = program.opts()
const currDate = () => dayjs.utc(process.env.CURR_DATE || new Date().toISOString())

function getCircularReplacer() {
  const seen = new WeakSet()
  return (key, value) => {
    if (typeof value === 'object' && value !== null) {
      if (seen.has(value)) return '[Circular]'
      seen.add(value)
    }
    return value
  }
}

// writes one guide file (and the .gz / .json copies when asked)
async function save({ filepath, gzip, json, channels, programs, logger }) {
  const storage = new Storage()
  const xmltv = EPGGrabber.generateXMLTV(channels.all(), programs.all(), { date: currDate().format('YYYYMMDD') })
  logger.info(`  saving to "${filepath}"...`)
  await storage.save(filepath, xmltv)
  if (gzip) {
    const gzFilepath = typeof gzip === 'string' ? gzip : `${filepath}.gz`
    logger.info(`  saving to "${gzFilepath}"...`)
    await storage.save(gzFilepath, pako.gzip(xmltv))
  }
  if (json) {
    const jsonFilepath = typeof json === 'string' ? json : path.join(path.dirname(filepath), `${path.basename(filepath).split('.')[0]}.json`)
    const data = JSON.stringify({ date: currDate().format('YYYYMMDD'), channels: channels.map(c => c.toObject()).all(), programs: programs.map(p => p.toObject()).all() })
    logger.info(`  saving to "${jsonFilepath}"...`)
    await storage.save(jsonFilepath, data)
  }
}

async function main() {
  if (!Array.isArray(options.sites) && typeof options.channels !== 'string')
    throw new Error('One of the arguments must be presented: `--sites` or `--channels`')

  const logger = new Logger({ level: options.debug ? 4 : 3 })   // 3 info, 4 debug
  logger.info('starting...')

  const globalConfig = {}
  if (typeof options.timeout === 'number') merge(globalConfig, { request: { timeout: options.timeout } })
  if (options.proxy !== undefined) {
    const proxy = parseProxy(options.proxy)
    if (['socks', 'socks5', 'socks5h', 'socks4', 'socks4a'].includes(String(proxy.protocol))) {
      const agent = new SocksProxyAgent(options.proxy)
      merge(globalConfig, { request: { httpAgent: agent, httpsAgent: agent } })
    } else {
      merge(globalConfig, { request: { proxy } })
    }
  }
  for (const k of ['output', 'days', 'delay', 'maxConnections', 'curl', 'debug']) if (options[k] !== undefined) globalConfig[k] = options[k]
  for (const k of ['gzip', 'json']) if (typeof options[k] === 'boolean' || typeof options[k] === 'string') globalConfig[k] = options[k]

  logger.debug(`config: ${JSON.stringify(globalConfig, getCircularReplacer(), 2)}`)

  const grabber = process.env.NODE_ENV === 'test' ? new EPGGrabberMock(globalConfig) : new EPGGrabber(globalConfig)

  grabber.client.instance.interceptors.request.use(
    request => {
      logger.debug(`request: ${JSON.stringify(request, getCircularReplacer(), 2)}`)
      if (globalConfig.curl || DEFAULTS.curl) {
        const headers = request.headers ? request.headers.toJSON() : undefined
        console.log(CurlGenerator({ url: request.url || '', method: request.method || 'GET', headers, body: request.data || undefined }))
      }
      return request
    },
    error => Promise.reject(error)
  )

  logger.info('loading channels...')
  const storage = new Storage()
  let files = []
  if (Array.isArray(options.sites)) {
    for (const site of options.sites) files.push(...(await storage.list(path.join(SITES_DIR, site, '*.channels.xml').replace(/\\/g, '/'))))
  } else {
    files = await storage.list(options.channels)
  }

  let channelsFromXML = new Collection()
  for (const filepath of files) {
    const parsed = EPGGrabber.parseChannelsXML(await storage.load(filepath))
    channelsFromXML.concat(new Collection(parsed).map(channel => new Channel(channel.toObject())))
  }
  if (typeof options.lang === 'string') channelsFromXML = channelsFromXML.filter(channel => (channel.lang ? options.lang.includes(channel.lang) : false))

  logger.info(`found ${channelsFromXML.count()} channel(s)`)
  logger.info('creating queue...')
  const queue = []
  let index = 0
  for (const channel of channelsFromXML.all()) {
    channel.index = index++
    if (!channel.site || !channel.site_id || !channel.name) continue
    const config = merge({}, DEFAULTS, require(path.resolve(channel.getConfigPath())))
    // the site ids grabbed from the same site, so a site can ask for many channels in one request
    config.channels = channelsFromXML.all().filter(c => c.site === channel.site).map(c => c.site_id)
    if (!channel.xmltv_id) channel.xmltv_id = channel.site_id
    const days = globalConfig.days || config.days
    for (let day = 0; day < days; day++) queue.push({ channel, date: currDate().add(day, 'd'), config: { ...config } })
  }

  const limit = pLimit(globalConfig.maxConnections || DEFAULTS.maxConnections)
  const channels = new Collection()
  const programs = new Collection()
  let i = 1
  const total = queue.length

  logger.info('run:')
  const timer = new Timer()
  timer.start()

  await Promise.all(queue.map(({ channel, config, date }) =>
    limit(async () => {
      if (!channel.logo && config.logo) channel.logo = await grabber.loadLogo(channel, date)   // no iptv-org database, so no logo from there
      channels.add(channel)
      const channelPrograms = await grabber.grab(channel, date, config, (context, error) => {
        logger.info(`  [${i}/${total}] ${context.channel.site} (${context.channel.lang}) - ${context.channel.xmltv_id} - ${context.date.format('MMM D, YYYY')} (${context.programs.length} programs)`)
        if (i < total) i++
        if (error) logger.info(`    ERR: ${error.message}`)
      })
      // Italian accents, then short previews joined to the show
      programs.concat(new Collection(anteprime(channelPrograms.map(p => italiano(p.toObject()))).map(object => new Program(object))))
    })
  ))

  const pathTemplate = new Template(globalConfig.output || DEFAULTS.output)
  const channelsGroupedByKey = channels
    .uniqBy(channel => `${channel.xmltv_id}:${channel.site}:${channel.lang}`)
    .groupBy(channel => pathTemplate.format({ lang: channel.lang || 'en', site: channel.site || '' }))
  const programsGroupedByKey = programs
    .sortBy([p => p.channel, p => p.start])
    .groupBy(p => pathTemplate.format({ lang: (p.titles && p.titles.length && p.titles[0].lang) || 'en', site: p.site || '' }))

  for (const groupKey of channelsGroupedByKey.keys()) {
    await save({ filepath: groupKey, gzip: globalConfig.gzip || DEFAULTS.gzip, json: globalConfig.json || DEFAULTS.json,
      channels: new Collection(channelsGroupedByKey.get(groupKey)), programs: new Collection(programsGroupedByKey.get(groupKey)), logger })
  }

  logger.success(`  done in ${timer.format('HH[h] mm[m] ss[s]')}`)
}

main()
