const { parser, url } = require('./superguidatv.it.config.js')
const fs = require('fs')
const path = require('path')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const customParseFormat = require('dayjs/plugin/customParseFormat')
dayjs.extend(customParseFormat)
dayjs.extend(utc)

const date = dayjs.utc('2023-01-11', 'YYYY-MM-DD').startOf('d')
const channel = {
  site_id: 'virgin-radio/461',
  xmltv_id: 'VirginRadioTV.it'
}

it('can generate valid url', () => {
  expect(url({ channel, date: dayjs.utc().startOf('d') })).toBe(
    'https://www.superguidatv.it/programmazione-canale/oggi/guida-programmi-tv-virgin-radio/461/'
  )
})

it('can generate valid url for tomorrow', () => {
  expect(url({ channel, date: dayjs.utc().startOf('d').add(1, 'd') })).toBe(
    'https://www.superguidatv.it/programmazione-canale/domani/guida-programmi-tv-virgin-radio/461/'
  )
})

it('can generate valid url for after tomorrow', () => {
  expect(url({ channel, date: dayjs.utc().startOf('d').add(2, 'd') })).toBe(
    'https://www.superguidatv.it/programmazione-canale/dopodomani/guida-programmi-tv-virgin-radio/461/'
  )
})

it('can parse response', () => {
  const content = fs.readFileSync(path.resolve(__dirname, '__data__/content.html'), 'utf8')
  let results = parser({ content, date })
  results = results.map(p => {
    p.start = p.start.toJSON()
    p.stop = p.stop.toJSON()
    return p
  })

  expect(results[0]).toMatchObject({
    start: '2023-01-11T01:00:00.000Z',
    stop: '2023-01-11T05:00:00.000Z',
    title: 'All Nite Rock',
    category: 'Musica'
  })

  expect(results[13]).toMatchObject({
    start: '2023-01-12T05:00:00.000Z',
    stop: '2023-01-12T05:30:00.000Z',
    title: 'Free Rock',
    category: 'Musica'
  })
})

it('can handle empty guide', () => {
  const result = parser({
    date,
    content: fs.readFileSync(path.resolve(__dirname, '__data__/no_content.html'), 'utf8')
  })
  expect(result).toMatchObject([])
})

it('finds a programme of the day page for a picture: same title within 15 minutes, or the same minute', () => {
  const { pick } = require('../../scripts/core/superguida')
  const items = [
    { time: '20:30', title: 'Tg', page: 'a' },
    { time: '20:38', title: "Cash or Trash - Chi offre di piu'?", page: 'b' },
    { time: '23:55', title: 'Late show', page: 'c' },
    { time: '00:05', title: 'Comedy Match', page: 'd' }
  ]
  const at = hm => dayjs.utc(`2026-12-10 ${hm}`, 'YYYY-MM-DD HH:mm')
  expect(pick(items, at('20:35'), 'Cash or Trash - Chi offre di più?').page).toBe('b')
  expect(pick(items, at('20:30'), 'Altro titolo').page).toBe('a')
  expect(pick(items, at('23:58'), 'Comedy Match').page).toBe('d')
  expect(pick(items, at('22:00'), 'Cash or Trash')).toBe(null)
})
