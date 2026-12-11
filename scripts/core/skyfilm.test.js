const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
dayjs.extend(utc)
const { skyFilm } = require('./skyfilm')

jest.mock('axios')
const at = t => dayjs.utc(t).unix()
axios.get.mockResolvedValue({ data: { schedule: [{ sid: 9008, events: [
  { t: 'The painter', st: at('2026-12-11T20:25:00Z'), eg: 3, esg: 14 },
  { t: 'Fuga in Normandia', st: at('2026-12-11T23:00:00Z'), eg: 3, esg: 1 },
  { t: 'Seal Team', st: at('2026-12-12T01:00:00Z'), eg: 3, esg: 4, episodenumber: 9 }] }] } })

it('says film only with the same channel, about the same time and the same title (our fork only)', async () => {
  const ask = (id, t, title) => skyFilm(id, dayjs.utc(t), title)
  expect(await ask('Rai4.it@SD', '2026-12-11T20:20:00Z', 'The Painter')).toEqual(['Film', 'Thriller'])   // 5 minutes off
  expect(await ask('Rai4.it@SD', '2026-12-11T23:00:00Z', 'La Stranezza')).toBe(undefined)            // another film there
  expect(await ask('Rai4.it@SD', '2026-12-12T01:00:00Z', 'Seal Team')).toBe(undefined)               // has an episode
  expect(await ask('Rai1.it@SD', '2026-12-11T20:25:00Z', 'The painter')).toBe(undefined)             // another channel
  expect(await ask('Canale5.it@SD', '2026-12-11T20:25:00Z', 'The painter')).toBe(undefined)          // not a Sky channel here
})
