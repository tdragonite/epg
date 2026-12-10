const { parser, url } = require('./superguidatv.it.config.js')
const fs = require('fs')
const path = require('path')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const timezone = require('dayjs/plugin/timezone')
const customParseFormat = require('dayjs/plugin/customParseFormat')
dayjs.extend(customParseFormat)
dayjs.extend(utc)
dayjs.extend(timezone)

// today in Italy, as the site counts it (after midnight the UTC day is still the previous one)
const today = () => dayjs.utc(dayjs().tz('Europe/Rome').format('YYYY-MM-DD'))

const date = dayjs.utc('2023-01-11', 'YYYY-MM-DD').startOf('d')
const channel = {
  site_id: 'virgin-radio/461',
  xmltv_id: 'VirginRadioTV.it'
}

it('can generate valid url', () => {
  expect(url({ channel, date: today() })).toBe(
    'https://www.superguidatv.it/programmazione-canale/oggi/guida-programmi-tv-virgin-radio/461/'
  )
})

it('can generate valid url for tomorrow', () => {
  expect(url({ channel, date: today().add(1, 'd') })).toBe(
    'https://www.superguidatv.it/programmazione-canale/domani/guida-programmi-tv-virgin-radio/461/'
  )
})

it('can generate valid url for after tomorrow', () => {
  expect(url({ channel, date: today().add(2, 'd') })).toBe(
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
