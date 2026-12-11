const { parser, url } = require('./raiplay.it.config.js')
const fs = require('fs')
const path = require('path')
const dayjs = require('dayjs')
const utc = require('dayjs/plugin/utc')
const customParseFormat = require('dayjs/plugin/customParseFormat')
dayjs.extend(customParseFormat)
dayjs.extend(utc)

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
      title: 'The Good Doctor - La prima volta',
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

it('cleans episode codes from titles (our fork only)', async () => {
  const ev = (name, extra) => ({ name, hour: '20:45', duration_in_minutes: '30 min', ...extra })
  const content = JSON.stringify({ events: [
    ev('Un posto al sole - Puntata del 10/12/2026 EP7089', { season: '30', episode: '7089' }),
    ev('La Grande Vallata - Tre squaw in pericolo Episodio 62'),
    ev("Ordine e Disordine - E1 - L'energia"),
    ev('Evolution - Il viaggio di Darwin Puntata')
  ] })
  const r = await parser({ content, date })
  expect(r.map(p => p.title)).toEqual(['Un posto al sole', 'La Grande Vallata - Tre squaw in pericolo', "Ordine e Disordine - L'energia", 'Evolution - Il viaggio di Darwin'])
  expect([r[0].season, r[0].episode]).toEqual(['30', '7089'])
})

it('marks films from their typology (our fork only)', async () => {
  const ev = (name, typology, min = 100, genre) => ({ name, hour: '21:20', duration_in_minutes: `${min} min`, dfp: typology ? { escaped_typology_name: typology, escaped_genre_name: genre } : undefined })
  const content = JSON.stringify({ events: [ev('Fuga in Normandia', 'Film'), ev('Blue Bloods', 'SerieTV'), ev('The painter', undefined, 60), ev('Stanlio e Ollio', 'Film', 20),
    ev('Predator 2', 'Film', 100, 'FantascienzaSci-Fi'), ev('Molly', 'Film', 100, 'Drammatico'), ev('Knives Out', 'Film', 100, 'GialloandThriller'), ev('Belle', 'Film', 100, 'PerfamiglieRagazzi')] })
  expect((await parser({ content, date })).map(p => p.category)).toEqual(['Film', undefined, undefined, undefined, ['Film', 'Fantascienza'], ['Film', 'Drammatico'], ['Film', 'Giallo'], 'Film'])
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

it('takes a long programme with no typology, season or episode as a film, not on Rai 5 (our fork only)', async () => {
  const ev = (name, min, extra = {}) => ({ name, hour: '21:10', duration_in_minutes: `${min} min`, dfp: { escaped_name: 'x' }, ...extra })
  const content = JSON.stringify({ events: [ev('The Wolf of Wall Street', 185), ev('Seal Team S6E9', 79, { season: '6', episode: '9' }), ev('Oltre le vette', 60)] })
  expect((await parser({ content, date, channel: { site_id: 'rai-movie' } })).map(p => p.category)).toEqual(['Film', undefined, undefined])
  expect((await parser({ content, date, channel: { site_id: 'rai-5' } })).map(p => p.category)).toEqual([undefined, undefined, undefined])
})
