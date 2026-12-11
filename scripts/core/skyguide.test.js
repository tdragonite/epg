const axios = require('axios')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
dayjs.extend(utc)
const { skyFilm, skySeries } = require('./skyguide')

jest.mock('axios')
const at = t => dayjs.utc(t).unix()
axios.get.mockImplementation(url => Promise.resolve({ data: { schedule: url.includes('/20261212/899') ? [{ sid: 9008, events: [
  { t: 'The painter', st: at('2026-12-11T23:25:00Z'), eg: 3, esg: 14 }] }] : url.includes('/20261211/899') ? [{ sid: 9008, events: [
  { t: 'The painter', st: at('2026-12-11T20:25:00Z'), eg: 3, esg: 14 },
  { t: 'Fuga in Normandia', st: at('2026-12-11T22:00:00Z'), eg: 3, esg: 1 },
  { t: 'Seal Team', st: at('2026-12-11T22:50:00Z'), eg: 3, esg: 4, episodenumber: 9 }] }]
  : url.includes('/20261212/5464') ? [{ sid: 5459, events: [
    { t: 'Chicago Fire', st: at('2026-12-12T13:00:00Z'), eg: 0, esg: 0, episodenumber: 5, seriesuuid: 'cf' },
    { t: 'Verissimo', st: at('2026-12-12T15:00:00Z'), eg: 0, esg: 0, episodenumber: 9, seriesuuid: 'ver' }] }]
  : url.includes('/20261211/5464') ? [{ sid: 5459, events: [
    { t: 'Chicago Fire', st: at('2026-12-11T13:00:00Z'), eg: 1, esg: 1, episodenumber: 4, seriesuuid: 'cf' },
    { t: 'Tg5', st: at('2026-12-11T18:00:00Z'), eg: 5, esg: 0, episodenumber: 1 }] }, { sid: 5437, events: [
    { t: 'Terra Amara', st: at('2026-12-11T15:00:00Z'), eg: 1, esg: 5, episodenumber: 80 }] }] : [] } }))

it('says film only with the same channel, about the same time and the same title', async () => {
  const ask = (id, t, title) => skyFilm(id, dayjs.utc(t), title)
  expect(await ask('Rai4.it@SD', '2026-12-11T20:20:00Z', 'The Painter')).toEqual(['Film', 'Thriller'])   // 5 minutes off
  expect(await ask('Rai4.it@SD', '2026-12-11T22:00:00Z', 'La Stranezza')).toBe(undefined)            // another film there
  expect(await ask('Rai4.it@SD', '2026-12-11T22:50:00Z', 'Seal Team')).toBe(undefined)               // has an episode
  expect(await ask('Rai1.it@SD', '2026-12-11T20:25:00Z', 'The painter')).toBe(undefined)             // another channel
  expect(await ask('Rai4.it@SD', '2026-12-11T23:25:00Z', 'The painter')).toEqual(['Film', 'Thriller']) // 00:25 in Rome: next file
})

it('says series, soaps too, on the Mediaset channels; one request per Italian day and source', async () => {
  axios.get.mockClear()
  const ask = (id, t, title) => skySeries(id, dayjs.utc(t), title)
  expect(await Promise.all([ask('Italia1.it@SD', '2026-12-11T13:05:00Z', 'Chicago Fire'), ask('La5.it@SD', '2026-12-11T15:00:00Z', 'Terra amara'),
    ask('Italia1.it@SD', '2026-12-11T18:00:00Z', 'Tg5'), ask('Canale5.it@SD', '2026-12-11T20:25:00Z', 'Altro')])).toEqual(['Serie TV', 'Serie TV', undefined, undefined])
  expect(axios.get).toHaveBeenCalledTimes(1)
})

it('takes the codes of another episode of the same series when Sky lost them, from the days already asked', async () => {
  axios.get.mockClear()
  const ask = (t, title) => skySeries('Italia1.it@SD', dayjs.utc(t), title)
  expect(await ask('2026-12-12T13:00:00Z', 'Chicago Fire')).toBe('Serie TV')   // codes from 11-12
  expect(await ask('2026-12-12T15:00:00Z', 'Verissimo')).toBe(undefined)       // no coded episode anywhere
  expect(axios.get).toHaveBeenCalledTimes(1)                                    // only 12-12: 11-12 was already there
  axios.get.mockClear()
  expect(await ask('2026-12-13T13:00:00Z', 'Chicago Fire')).toBe(undefined)   // 13-12 is empty here; 12-12 already there, no new request
  expect(axios.get).toHaveBeenCalledTimes(1)
})
