const { parser, url, request } = require('./mediasetinfinity.mediaset.it.config.js')
const axios = require('axios')
const fs = require('fs')
const path = require('path')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
dayjs.extend(utc)

jest.mock('axios')
jest.mock('../../scripts/core/skyguide', () => ({ skySeries: jest.fn(async (id, start, title) => (title === 'Chicago Fire' ? 'Serie TV' : undefined)) }))
axios.get.mockImplementation(u => u.includes('all-programs') && u.includes('F9990001')
  ? Promise.resolve({ data: { entries: [{ guid: 'F9990001', year: 1999, tvSeasonNumber: 2, tvSeasonEpisodeNumber: 7, tags: [{ scheme: 'primaryGenre', title: 'Crime' }] }] } })
  : u.includes('byCallSign=C5')
  ? Promise.resolve({ data: { entries: [{ guid: 'C5', listings: [{ startTime: Date.parse('2026-12-10T20:22:00.000Z'), program: { guid: 'F3141234', 'mediasetprogram$longDescriptionUI': "45' - TURCHIA 2023, Drammatico - Omer...",
      tags: [{ scheme: 'typology', title: 'Serie TV' }, { scheme: 'primaryGenre', title: 'Drammatico' }], thumbnails: {
      'image_keyframe_poster-240x135': { url: 'https://example.com/small.jpg' }, 'image_keyframe_poster-1280x720': { url: 'https://example.com/big.jpg' } } } }] }] } })
  : Promise.reject(new Error('offline')))

const date = dayjs.utc('2026-12-10', 'YYYY-MM-DD').startOf('d')
const channel = { site_id: 'C5', xmltv_id: 'Canale5.it@SD' }
const content = fs.readFileSync(path.resolve(__dirname, '__data__/content.json'), 'utf8')

it('asks 24 hours of all channels, the same address for every channel of a day', () => {
  const u = url({ channel, date })
  expect(u).toBe(url({ channel: { site_id: 'I1' }, date }))
  expect(decodeURIComponent(u)).toContain('{"s":"2026-12-10T00:00:00.000Z","e":"2026-12-11T00:00:00.000Z"}')
  expect(request.headers).toEqual({ 'x-m-platform': 'WEB', 'x-m-property': 'MPLAY' })
})

it('can parse response', async () => {
  const r = (await parser({ content, channel, date })).map(p => ({ ...p, start: p.start.toJSON(), stop: p.stop.toJSON() }))
  expect(r.map(p => [p.title, p.season, p.episode, p.premiere])).toEqual([
    ['Tg5', null, null, undefined],
    ['Tutto per la mia famiglia', '2', '119', 'Prima TV'],
    ['Forum', null, null, undefined]
  ])
  expect(r[1]).toMatchObject({ description: 'Omer e Ogulcan affrontano una dura giornata.', start: '2026-12-10T20:21:00.000Z', stop: '2026-12-10T21:14:00.000Z' })
  expect((await parser({ content, channel: { site_id: 'LB' }, date })).map(p => [p.title, p.season, p.episode])).toEqual([['The Big Bang Theory', '2', '17'], ['Drive up', null, null]])
})

it('drops the age notes from the synopsis', async () => {
  const one = async d => (await parser({ content: JSON.stringify({ data: { x: [{ callSign: 'C5', listings: [{ title: 'Film', description: d, startTime: '2026-12-10T20:00:00.000Z', endTime: '2026-12-10T22:00:00.000Z' }] }] } }), channel }))[0].description
  expect(await one('[Azione] - Una squadra in missione. Regia di W. Eubank; USA 2024 PUÒ NUOCERE AI MINORI.')).toBe('Una squadra in missione. Regia di W. Eubank; USA')
  expect(await one('Trama. VISIONE CONSIGLIATA AL SOLO PUBBLICO ADULTO. VIETATO AI MINORI DI 14 ANNI.')).toBe('Trama.')
  expect(await one('VISIONE ADATTA A TUTTI.')).toBe(null)
})

it('marks films', async () => {
  const one = async (d, t) => (await parser({ content: JSON.stringify({ data: { x: [{ callSign: 'C5', listings: [{ title: 'X', description: d, editorialType: t, startTime: '2026-12-10T20:00:00.000Z', endTime: '2026-12-10T22:00:00.000Z' }] }] } }), channel }))[0].category
  expect(await Promise.all([one('[Azione] - Una squadra.', null), one('Trama.', 'Movie'), one('Trama.', 'Full Episode')])).toEqual([['Film', 'Azione'], 'Film', undefined])
})

it('takes year, season and genre of a film from the clean fields of its card first, from the synopsis only without one (our fork only)', async () => {
  const film = (guid, d) => ({ title: 'X', guid, description: d, startTime: '2026-12-11T20:00:00.000Z', endTime: '2026-12-11T22:00:00.000Z' })
  const r = await parser({ content: JSON.stringify({ data: { x: [{ callSign: 'C5', listings: [film('F9990001', '[Azione] - Trama. Regia di X; USA 2024'), film('F9990002', '[Sit-Com] - Trama. Regia di Y; ITA 1967')] }] } }), channel, date: dayjs.utc('2026-12-11') })
  expect(r.map(p => [p.category, p.date.year(), p.season, p.episode, p.description])).toEqual([
    [['Film', 'Giallo'], 1999, '2', '7', 'Trama. Regia di X; USA'], [['Film', 'Commedia'], 1967, null, null, 'Trama. Regia di Y; ITA']])
})

it('asks the Sky guide only for the programmes the feed gives no typology (our fork only)', async () => {
  const { skySeries } = require('../../scripts/core/skyguide')
  skySeries.mockClear()
  const one = (title, guid) => ({ title, guid, startTime: '2026-12-10T20:22:00.000Z', endTime: '2026-12-10T21:22:00.000Z' })
  const r = await parser({ content: JSON.stringify({ data: { x: [{ callSign: 'C5', listings: [one('Chicago Fire', 'F0000009'), one('Tg5', 'F0000008'), one('Omer', 'F3141234')] }] } }), channel, date })
  expect(r.map(p => p.category)).toEqual(['Serie TV', undefined, ['Serie TV', 'Drammatico']])
  expect(skySeries).toHaveBeenCalledTimes(2)   // not for Omer: the feed says Serie TV
})

it('can handle empty guide', async () => {
  expect(await parser({ content: '{"data":{"getEpgPageV2":null}}', channel })).toEqual([])
  expect(await parser({ content, channel: { site_id: 'XX' } })).toEqual([])
})

it('takes the big still of each programme from the listings feed, matched on the guid, not the time; without it, no picture', async () => {
  const r = await parser({ content, channel, date })
  expect([r[1].category, r[1].date.year(), r[0].category, r[0].date]).toEqual([['Serie TV', 'Drammatico'], 2023, undefined, undefined])   // a series from the card of the feed
  expect(r.map(p => p.image)).toEqual([null, 'https://example.com/big.jpg', null])
  expect((await parser({ content, channel: { site_id: 'LB' }, date })).map(p => p.image)).toEqual([null, null])
})

it('reads the live matches of the Coppa Italia, not the studio around them', async () => {
  const l = (title, shortDescription) => ({ title, shortDescription, editorialType: 'Full Episode', startTime: '2026-12-03T19:49:00.000Z', endTime: '2026-12-03T21:57:00.000Z' })
  const r = await parser({ content: JSON.stringify({ data: { x: [{ callSign: 'C5', listings: [l('Juventus - Sassuolo', 'Coppa Italia - Ottavi'), l('Coppa italia live-', '')] }] } }), channel })
  expect(r.map(p => [p.title, p.category, p.keywords])).toEqual([['Juventus - Sassuolo', ['Sport/Calcio', 'Coppa Italia'], ['live']], ['Coppa italia live-', undefined, undefined]])
})
