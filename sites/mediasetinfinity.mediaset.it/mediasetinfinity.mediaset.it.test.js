const { parser, url, request } = require('./mediasetinfinity.mediaset.it.config.js')
const fs = require('fs')
const path = require('path')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
dayjs.extend(utc)

const date = dayjs.utc('2026-12-10', 'YYYY-MM-DD').startOf('d')
const channel = { site_id: 'C5', xmltv_id: 'Canale5.it@SD' }
const content = fs.readFileSync(path.resolve(__dirname, '__data__/content.json'), 'utf8')

it('asks 24 hours of all channels, the same address for every channel of a day', () => {
  const u = url({ channel, date })
  expect(u).toBe(url({ channel: { site_id: 'I1' }, date }))
  expect(decodeURIComponent(u)).toContain('{"s":"2026-12-10T00:00:00.000Z","e":"2026-12-11T00:00:00.000Z"}')
  expect(request.headers).toEqual({ 'x-m-platform': 'WEB', 'x-m-property': 'MPLAY' })
})

it('can parse response', () => {
  const r = parser({ content, channel }).map(p => ({ ...p, start: p.start.toJSON(), stop: p.stop.toJSON() }))
  expect(r.map(p => [p.title, p.season, p.episode, p.premiere])).toEqual([
    ['Tg5', null, null, undefined],
    ['Tutto per la mia famiglia', '2', '119', 'Prima TV'],
    ['Forum', null, null, undefined]
  ])
  expect(r[1]).toMatchObject({ description: 'Omer e Ogulcan affrontano una dura giornata.', start: '2026-12-10T20:21:00.000Z', stop: '2026-12-10T21:14:00.000Z' })
  expect(parser({ content, channel: { site_id: 'LB' } }).map(p => [p.title, p.season, p.episode])).toEqual([['The Big Bang Theory', '2', '17'], ['Drive up', null, null]])
})

it('can handle empty guide', () => {
  expect(parser({ content: '{"data":{"getEpgPageV2":null}}', channel })).toEqual([])
  expect(parser({ content, channel: { site_id: 'XX' } })).toEqual([])
})
