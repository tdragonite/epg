const { parser, url } = require('./raiplay.it.config.js')
const { skyFilm } = require('../../scripts/core/skyguide')
const axios = require('axios')
const fs = require('fs')
const path = require('path')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const customParseFormat = require('dayjs/plugin/customParseFormat')
dayjs.extend(customParseFormat)
dayjs.extend(utc)

jest.mock('axios')
axios.get.mockImplementation(u => u.endsWith('/programmi/info/predator2.json') ? Promise.resolve({ data: { details: [{ type: 'label', key: 'year', value: '1990' }, { type: 'label', key: 'country', value: 'USA' }] } }) : Promise.reject(new Error('offline')))
jest.mock('../../scripts/core/skyguide', () => ({ skyFilm: jest.fn(async (id, start, title) => (title === 'The painter' ? ['Film', 'Thriller'] : undefined)) }))

const date = dayjs.utc('2022-05-03', 'YYYY-MM-DD')
const channel = {
  site_id: 'rai-2',
  xmltv_id: 'Rai2.it'
}

it('can generate valid url', () => {
  expect(url({ channel, date })).toBe('https://www.raiplay.it/palinsesto/app/rai-2/03-05-2022.json')
})

it('can parse response', async () => {
  const content = fs.readFileSync(path.resolve(__dirname, '__data__/content.json'))
  const result = (await parser({ content, date })).map(p => {
    p.start = p.start.toJSON()
    p.stop = p.stop.toJSON()

    return p
  })

  expect(result).toMatchObject([
    {
      start: '2022-05-03T17:40:00.000Z',
      stop: '2022-05-03T18:30:00.000Z',
      title: 'The Good Doctor',
      description:
        "Shaun affronta il suo primo intervento. Il caso si rivela complicato e, nonostante Shaun abbia un'idea geniale, sarà Andrews a portare a termine l'operazione.",
      season: '3',
      episode: '5',
      sub_title: 'La prima volta',
      image: 'https://www.raiplay.it/dl/img/2020/03/09/1583748471860_dddddd.jpg',
      url: 'https://www.raiplay.it/dirette/rai2/The-Good-Doctor-S3E5---La-prima-volta-2f81030d-803b-456a-9ea5-40233234fd9d.html'
    }
  ])
})

it('can handle empty guide', async () => {
  const result = await parser({
    content: fs.readFileSync(path.resolve(__dirname, '__data__/no_content.json'))
  })
  expect(result).toMatchObject([])
})

it('cleans episode codes from titles', async () => {
  const ev = (name, extra) => ({ name, hour: '20:45', duration_in_minutes: '30 min', ...extra })
  const content = JSON.stringify({ events: [
    ev('Un posto al sole - Puntata del 10/12/2026 EP7089', { season: '30', episode: '7089' }),
    ev('La Grande Vallata - Tre squaw in pericolo Episodio 62'),
    ev("Ordine e Disordine - E1 - L'energia"),
    ev('Evolution - Il viaggio di Darwin Puntata'),
    ev('Green Lovers - st3 - Episodio 7'),
    ev("Private Eyes: West Coast S1E5 - Episodio 5 Lunghezze d'onda"),
    ev('Casa Sapiens. Quel che resta del ghiaccio ep.3'),
    ev('Habitat del 12/12/2026 - Val di Fassa')
  ] })
  const r = await parser({ content, date })
  expect(r.map(p => p.title)).toEqual(['Un posto al sole', 'La Grande Vallata - Tre squaw in pericolo', "Ordine e Disordine - L'energia", 'Evolution - Il viaggio di Darwin',
    'Green Lovers', "Private Eyes: West Coast - Lunghezze d'onda", 'Casa Sapiens. Quel che resta del ghiaccio', 'Habitat - Val di Fassa'])
  expect([r[0].season, r[0].episode]).toEqual(['30', '7089'])
})

it('reads "Prima Visione" as a first broadcast and drops it from the synopsis', async () => {
  const ev = (name, description) => ({ name, description, hour: '19:45', duration_in_minutes: '45 min' })
  const r = await parser({ content: JSON.stringify({ events: [ev('Private Eyes: West Coast S1E5', 'Prima Visione Assoluta. Dopo essersi trasferiti.'),
    ev('Evolution - Il viaggio di Darwin Puntata', 'Evolution Puntata 58 Prima Visione RAI - RUBRICA - In questa puntata.'), ev('Tg', 'Notizie.')] }), date })
  expect(r.map(p => [p.premiere, p.description])).toEqual([['Prima TV', 'Dopo essersi trasferiti.'], ['Prima TV', 'In questa puntata.'], [undefined, 'Notizie.']])
})

it('marks films from their typology', async () => {
  const ev = (name, typology, min = 100, genre) => ({ name, hour: '21:20', duration_in_minutes: `${min} min`, dfp: typology ? { escaped_typology_name: typology, escaped_genre_name: genre } : undefined })
  const content = JSON.stringify({ events: [ev('Fuga in Normandia', 'Film'), ev('Blue Bloods', 'SerieTV'), ev('The painter'), ev('Stanlio e Ollio', 'Film', 20),
    ev('Predator 2', 'Film', 100, 'FantascienzaSci-Fi'), ev('Molly', 'Film', 100, 'Drammatico'), ev('Knives Out', 'Film', 100, 'GialloandThriller'), ev('Belle', 'Film', 100, 'PerfamiglieRagazzi')] })
  expect((await parser({ content, date })).map(p => p.category)).toEqual(['Film', 'Serie TV', ['Film', 'Thriller'], undefined, ['Film', 'Fantascienza'], ['Film', 'Drammatico'], ['Film', 'Giallo'], 'Film'])
})

it('takes the year of a film or a series from the year of the info card of its programme, one request per card', async () => {
  axios.get.mockClear()
  const ev = (name, path) => ({ name, hour: '21:20', duration_in_minutes: '100 min', dfp: { escaped_typology_name: 'Film' }, program: path ? { info_url: path } : undefined })
  const content = JSON.stringify({ events: [ev('Predator 2', '/programmi/info/predator2.json'), ev('Predator 2', '/programmi/info/predator2.json'), ev('Fuori catalogo'),
    { ...ev('Predator S1E2', '/programmi/info/predator2.json'), dfp: { escaped_typology_name: 'SerieTV' } }] })
  const r = await parser({ content, date })
  expect(r.map(p => p.date)).toEqual(['1990-01-01', '1990-01-01', undefined, '1990-01-01'])
  expect(axios.get).toHaveBeenCalledTimes(1)
})

it('marks series, also the ones with no typology but season and episode in the name', async () => {
  const ev = (name, typology, genre) => ({ name, hour: '21:20', duration_in_minutes: '50 min', dfp: typology ? { escaped_typology_name: typology, escaped_genre_name: genre } : undefined })
  const content = JSON.stringify({ events: [ev('Doc', 'Fiction', 'Drammatico'), ev('F.B.I. S8E1 - Sovversione'), ev('Ballando con le stelle', 'ProgrammiTv'), ev('Paradisi da salvare - S1E11', 'Documentari')] })
  expect((await parser({ content, date })).map(p => p.category)).toEqual([['Serie TV', 'Drammatico'], 'Serie TV', undefined, undefined])
})

it('asks the Sky guide only for long programmes with no typology, season or episode', async () => {
  skyFilm.mockClear()
  const ev = (name, min, extra) => ({ name, hour: '21:20', duration_in_minutes: `${min} min`, ...extra })
  const content = JSON.stringify({ events: [ev('The painter', 103), ev('Tg', 30), ev('Fuga', 100, { dfp: { escaped_typology_name: 'Film' } }), ev('Report', 90, { dfp: { escaped_typology_name: 'ProgrammiTv' } })] })
  const r = await parser({ content, date, channel: { site_id: 'rai-4', xmltv_id: 'Rai4.it@SD' } })
  expect(r.map(p => p.category)).toEqual([['Film', 'Thriller'], undefined, 'Film', undefined])
  expect(skyFilm.mock.calls.map(c => [c[0], c[2]])).toEqual([['Rai4.it@SD', 'The painter']])
})

it('reads sports events as live, with the match as title and the competition', async () => {
  const ev = (name, episode_title, program, typology, genre) => ({ name, episode_title, hour: '15:50', duration_in_minutes: '130 min',
    program: { name: program }, dfp: { escaped_typology_name: typology, escaped_genre_name: genre } })
  const content = JSON.stringify({ events: [
    ev('Calcio: Mondiali U17 2026 - Semifinale: Italia - Francia', 'Semifinale: Italia - Francia', 'Calcio: Mondiali Under 17', 'Sport', 'Calcio'),
    ev('Sci Alpino: Coppa del Mondo femminile 2026-2027 - Beaver Creek: Discesa', 'Beaver Creek: Discesa femminile', 'Sci Alpino: Coppa del Mondo femminile', 'Sport', 'Scialpino'),
    ev('TG Sport', '', 'Tg Sport', 'Sport', 'Sportivo'),
    ev('Domenica Sportiva - Puntata del 13/12/2026', 'Puntata del 13/12/2026', 'La Domenica Sportiva', 'ProgrammiTv', 'sport')
  ] })
  const r = await parser({ content, date: dayjs.utc('2026-12-10', 'YYYY-MM-DD') })
  expect(r.map(p => [p.title, p.category, p.keywords])).toEqual([
    ['Italia - Francia', ['Sport/Calcio', 'Mondiali Under 17'], ['live']],
    ['Beaver Creek: Discesa femminile', ['Sport/Scialpino', 'Sci Alpino: Coppa del Mondo femminile'], ['live']],
    ['TG Sport', undefined, undefined],
    ['Domenica Sportiva', undefined, undefined]
  ])
})

it('takes the first episode of a series in prime time as a first broadcast, not the repeats at night', async () => {
  const ev = (hour, episode) => ({ name: 'F.B.I. S8E' + episode + ' - Sovversione', season: '8', episode, hour, duration_in_minutes: '50 min' })
  const content = JSON.stringify({ events: [ev('02:30', '1'), ev('21:20', '1'), ev('22:10', '2')] })
  const r = await parser({ content, date: dayjs.utc('2026-12-12', 'YYYY-MM-DD') })
  expect(r.map(p => p.premiere)).toEqual([undefined, 'Prima TV', undefined])
})

it('takes the episode name out of the title, as on the other channels; not a date or a number', async () => {
  const ev = (name, episode_title, season = '', episode = '') => ({ name, episode_title, season, episode, hour: '21:20', duration_in_minutes: '50 min', program: { name: name.split(' ')[0] } })
  const content = JSON.stringify({ events: [ev('Skam Italia S1E11 - Una scelta stupida', 'Una scelta stupida', '1', '11'), ev('Porta a Porta - Puntata del 10/12/2026', 'Puntata del 10/12/2026', '2026/27', '23'),
    ev('Fire Country S2E4 Troppe incognite', 'Troppe incognite', '2', '4'), ev('Passepartout: Dialoghi con il sacro', 'Dialoghi con il sacro'), ev('Un giorno per... Gli oceani', 'Gli oceani')] })
  expect((await parser({ content, date })).map(p => [p.title, p.sub_title, p.category])).toEqual([
    ['Skam Italia', 'Una scelta stupida', 'Serie TV'], ['Porta a Porta', null, undefined], ['Fire Country', 'Troppe incognite', 'Serie TV'], ['Passepartout', 'Dialoghi con il sacro', undefined], ['Un giorno per...', 'Gli oceani', undefined]])
})
