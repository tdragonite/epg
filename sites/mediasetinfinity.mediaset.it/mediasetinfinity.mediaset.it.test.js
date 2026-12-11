const fs = require('fs')
const path = require('path')
const os = require('os')
process.env.MEDIASET_MEMORIA = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mediaset-')), 'memoria.json')
const { parser, url } = require('./mediasetinfinity.mediaset.it.config.js')
const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
dayjs.extend(utc)

jest.mock('axios')
jest.mock('../../scripts/core/skyguide', () => ({ skySeries: jest.fn(async (id, start, title) => (title === 'Chicago Fire' ? 'Serie TV' : undefined)) }))
// seasons: 555 (2023, a series), 777 (2010, typology "Serie TV" while its episodes have none)
const SEASONS = [{ id: 'x/TvSeason/555', startYear: 2023, 'mediasettvseason$typology': 'Serie TV' }, { id: 'x/TvSeason/777', startYear: 2010, 'mediasettvseason$typology': 'Serie TV' }]
axios.get.mockImplementation(u => u.includes('all-programs') && u.includes('F9990001')
  ? Promise.resolve({ data: { entries: [{ guid: 'F9990001', year: 1999, tvSeasonNumber: 2, tvSeasonEpisodeNumber: 7, tags: [{ scheme: 'primaryGenre', title: 'Crime' }] }] } })
  : u.includes('tv-seasons') ? Promise.resolve({ data: { entries: SEASONS.filter(s => u.includes(s.id.split('/').pop())) } })
    : Promise.reject(new Error('offline')))

const date = dayjs.utc('2026-12-10', 'YYYY-MM-DD').startOf('d')
const channel = { site_id: 'C5', xmltv_id: 'Canale5.it@SD' }
const content = fs.readFileSync(path.resolve(__dirname, '__data__/content.json'), 'utf8')
// a feed with one channel, C5; a listing: title, synopsis, short description, card
const feed = listings => JSON.stringify({ entries: [{ guid: 'C5', listings }] })
const at = '2026-12-10T20:00:00.000Z'
const one = (title, description = '', program = {}, shortDescription = '') => ({ 'mediasetlisting$epgTitle': title, description, 'mediasetlisting$shortDescription': shortDescription,
  startTime: Date.parse(at), endTime: Date.parse(at) + 3600000, program })

it('asks 24 hours of every channel grabbed, the same address for every channel of a day', () => {
  const config = { channels: ['C5', 'I1'] }
  const u = url({ channel, date, config })
  expect(u).toBe(url({ channel: { site_id: 'I1' }, date, config }))
  expect(u).toBe(`https://feed.entertainment.tv.theplatform.eu/f/PR1GhC/mediaset-prod-all-listings-v2?byCallSign=C5%7CI1&byListingTime=${date.valueOf()}~${date.add(1, 'd').valueOf()}`
    + '&fields=guid,listings.startTime,listings.endTime,listings.%24description,listings.mediasetlisting%24epgTitle,listings.mediasetlisting%24shortDescription,'
    + 'listings.program.guid,listings.program.title,listings.program.programType,listings.program.tags,listings.program.thumbnails,listings.program.tvSeasonId')
})

it('can parse response', async () => {
  const r = (await parser({ content, channel, date })).map(p => ({ ...p, start: p.start.toJSON(), stop: p.stop.toJSON() }))
  expect(r.map(p => [p.title, p.season, p.episode, p.premiere])).toEqual([
    ['Tg5', null, null, undefined],
    ['Tutto per la mia famiglia', '2', '119', 'Prima TV'],
    ['Forum', null, null, undefined]
  ])
  expect(r[1]).toMatchObject({ description: 'Omer e Ogulcan affrontano una dura giornata.', start: '2026-12-10T20:21:00.000Z', stop: '2026-12-10T21:14:00.000Z' })
  expect((await parser({ content, channel: { site_id: 'LB' }, date })).map(p => [p.title, p.season, p.episode, p.sub_title])).toEqual([['The Big Bang Theory', '2', '17', 'Il binario'], ['Drive up', null, null, undefined]])
})

it('drops the age notes from the synopsis', async () => {
  const d = async s => (await parser({ content: feed([one('Film', s)]), channel, date }))[0].description
  expect(await d('[Azione] - Una squadra in missione. Regia di W. Eubank; USA 2024 PUÒ NUOCERE AI MINORI.')).toBe('Una squadra in missione. Regia di W. Eubank; USA')
  expect(await d('Trama. VISIONE CONSIGLIATA AL SOLO PUBBLICO ADULTO. VIETATO AI MINORI DI 14 ANNI.')).toBe('Trama.')
  expect(await d('VISIONE ADATTA A TUTTI.')).toBe(null)
})

it('marks films: the type of the card first, the "[Genere] -" of the synopsis otherwise', async () => {
  const c = async (s, p) => (await parser({ content: feed([one('X', s, p)]), channel, date }))[0].category
  expect(await Promise.all([c('[Azione] - Una squadra.'), c('Trama.', { programType: 'movie' }), c('Trama.', { programType: 'episode', tags: [{ scheme: 'typology', title: 'Informazione' }] })]))
    .toEqual([['Film', 'Azione'], 'Film', undefined])
})

it('takes year, season and genre of a film from the clean fields of its card first, from the synopsis only without one', async () => {
  const r = await parser({ content: feed([one('X', '[Azione] - Trama. Regia di X; USA 2024', { guid: 'F9990001' }), one('Y', '[Sit-Com] - Trama. Regia di Y; ITA 1967', { guid: 'F9990002' })]), channel, date })
  expect(r.map(p => [p.category, p.date.year(), p.season, p.episode, p.description])).toEqual([
    [['Film', 'Giallo'], 1999, '2', '7', 'Trama. Regia di X; USA'], [['Film', 'Commedia'], 1967, null, null, 'Trama. Regia di Y; ITA']])
})

it('asks the Sky guide only for the programmes the feed gives no typology', async () => {
  const { skySeries } = require('../../scripts/core/skyguide')
  skySeries.mockClear()
  const serie = { guid: 'F3', tags: [{ scheme: 'typology', title: 'Serie TV' }, { scheme: 'primaryGenre', title: 'Drammatico' }] }
  const r = await parser({ content: feed([one('Chicago Fire', '', { guid: 'F1' }), one('Tg5', '', { guid: 'F2' }), one('Omer', '', serie)]), channel, date })
  expect(r.map(p => p.category)).toEqual(['Serie TV', undefined, ['Serie TV', 'Drammatico']])
  expect(skySeries).toHaveBeenCalledTimes(2)   // not for Omer: the feed says Serie TV
})

it('can handle empty guide', async () => {
  expect(await parser({ content: '{"entries":[]}', channel, date })).toEqual([])
  expect(await parser({ content, channel: { site_id: 'XX' }, date })).toEqual([])
})

it('takes the big still and the series of the card; without them, no picture', async () => {
  const r = await parser({ content, channel, date })
  expect([r[1].category, r[1].date.year(), r[0].category, r[0].date]).toEqual([['Serie TV', 'Drammatico'], 2023, undefined, undefined])
  expect(r.map(p => p.image)).toEqual([null, 'https://example.com/big.jpg', null])
})

it('reads the live matches of the Coppa Italia, not the studio around them', async () => {
  const r = await parser({ content: feed([one('Juventus - Sassuolo', '', {}, 'Coppa Italia - Ottavi'), one('Coppa italia live-')]), channel, date })
  expect(r.map(p => [p.title, p.category, p.keywords])).toEqual([['Juventus - Sassuolo', ['Sport/Calcio', 'Coppa Italia'], ['live']], ['Coppa italia live-', undefined, undefined]])
})

it('takes the typology from the season, or from another episode of the same TV season, before asking Sky', async () => {
  const { skySeries } = require('../../scripts/core/skyguide')
  skySeries.mockClear()
  const r = await parser({ content: feed([
    one('Monk', '', { guid: 'F3000001010001', tvSeasonId: 'x/TvSeason/777' }),   // empty card, its season says Serie TV
    one('Cold Case', '', { guid: 'F3000002010016', tags: [{ scheme: 'typology', title: 'Serie TV' }] }),
    one('Cold Case', '', { guid: 'F3000002010017' }),   // empty card, the episode before says Serie TV
    one('Tg4', '', { guid: 'F3000003010001' })   // nobody knows: Sky
  ]), channel, date })
  expect(r.map(p => [p.category, p.date && p.date.year()])).toEqual([['Serie TV', 2010], ['Serie TV', undefined], ['Serie TV', undefined], [undefined, undefined]])
  expect(skySeries).toHaveBeenCalledTimes(1)
  expect(JSON.parse(fs.readFileSync(process.env.MEDIASET_MEMORIA, 'utf8'))).toMatchObject({ F3000001: ['Serie TV', expect.any(Number)], F3000002: ['Serie TV', expect.any(Number)] })
})
