const { italiano, accenti, anteprime, skyIt, replica, pulisciTitolo } = require('./italiano')

it('turns apostrophes into accents only where it is sure', () => {
  expect(accenti("Ok il prezzo e' giusto!")).toBe('Ok il prezzo è giusto!')
  expect(accenti("E' la citta' piu' bella, poiche' lui potra' andarci lunedi'.")).toBe('È la città più bella, poiché lui potrà andarci lunedì.')
  expect(accenti("NCIS - Unita' Anticrimine")).toBe('NCIS - Unità Anticrimine')
  expect(accenti("ATTUALITA'")).toBe('ATTUALITÀ')
  expect(accenti("Un po' di tutto, da' retta a Bella Ma'")).toBe("Un po' di tutto, da' retta a Bella Ma'")
  expect(accenti("Con 'la sua amica' e l'altra")).toBe("Con 'la sua amica' e l'altra")
  expect(accenti("Ospite 'Gene' e 'la realta'")).toBe("Ospite 'Gene' e 'la realta'")
  expect(accenti("dell'auto")).toBe("dell'auto")
  expect(accenti("C'e' tensione dell'Unita' per un'attivita'")).toBe("C'è tensione dell'Unità per un'attività")

  expect(accenti("Belli di papa', Camera Cafe', BellaMa', Tagada' e il caffe'")).toBe('Belli di papà, Camera Café, BellaMà, Tagadà e il caffè')
  expect(accenti("anziche' trentatre', Jose' e Andre', cioe' un caffe'")).toBe('anziché trentatré, José e André, cioè un caffè')
  expect(accenti("Amarsi un po', fa' e sta' attento")).toBe("Amarsi un po', fa' e sta' attento")
  expect(accenti("di attualita' e interviste 'Tagada', a cura")).toBe("di attualità e interviste 'Tagada', a cura")   // only the quote is kept
  expect(accenti("Da 'L'amica geniale' alla verita'")).toBe("Da 'L'amica geniale' alla verità")
  expect(accenti("Salute di 'Like - Tutto cio' che piace'.")).toBe("Salute di 'Like - Tutto ciò che piace'.")
})

it('tells a repeat from its date', () => {
  expect(replica('Report - Puntata del 06/12/2026', Date.UTC(2026, 11, 12, 15, 40))).toEqual({ start: '20261206' })
  expect(replica('Porta a Porta - Puntata del 09/12/2026', Date.UTC(2026, 11, 9, 23))).toBe(null)   // 00:00 in Rome
  expect(replica('Tg1', Date.UTC(2026, 11, 9))).toBe(null)
})

it('drops a description equal to the title', () => {
  const p = italiano({ titles: [{ value: 'GP Abu Dhabi', lang: 'it' }], descriptions: [{ value: 'GP Abu Dhabi ', lang: 'it' }] })
  expect(p.descriptions).toEqual([])
  const q = italiano({ titles: [{ value: 'Tg5', lang: 'it' }], descriptions: [{ value: "Notizie, cio' che conta", lang: 'it' }] })
  expect(q.descriptions[0].value).toBe('Notizie, ciò che conta')
})

it('joins a short preview to the show right after it', () => {
  const m = 60000, p = (t, a, b, ch = 'Rete4.it') => ({ channel: ch, titles: [{ value: t, lang: 'it' }], start: a * m, stop: b * m })
  const r = anteprime([p('Diario del giorno', 33, 60), p('Tg4 - Diario del giorno (Anteprima)', 26, 33), p('Tg4', 60, 90)])
  expect(r.map(x => [x.titles[0].value, x.start / m])).toEqual([['Diario del giorno', 26], ['Tg4', 60]])
  expect(anteprime([p('Champions League Anteprima', 0, 45), p('Inter - Milan', 45, 150)]).length).toBe(2)   // long: a real show
  expect(anteprime([p('Foodish - Anteprima', 0, 5)]).length).toBe(1)                                         // nothing after it
  expect(anteprime([p('Foodish - Anteprima', 0, 5), p('Foodish', 20, 50)]).length).toBe(2)                  // not right after
  expect(anteprime([p('Sport mediaset - anticipazione', 0, 2), p('Sport mediaset', 2, 30)]).map(x => x.start / m)).toEqual([0])
})

it('cleans sky.com events of Italian channels', () => {
  const st = Date.UTC(2026, 11, 10, 19) / 1000   // 10/12/2026 20:00 in Rome
  expect(skyIt({ t: 'Tg La7', st, sy: 'S2026 Ep344 Puntata del 10/12/2026 - Le notizie del giorno.' })).toMatchObject({ description: 'Le notizie del giorno.', sub_title: undefined })
  expect(skyIt({ t: 'Otto e mezzo', st, sy: 'Puntata del 3/12/2026 - Ospiti.' })).toMatchObject({ description: 'Ospiti.', previouslyShown: { start: '20261203' } })
  expect(skyIt({ t: 'Bad Boys', eg: 3, esg: 4, sy: 'Due agenti a Miami. (USA/AUS 2017)' }))
    .toMatchObject({ description: 'Due agenti a Miami. (USA/AUS)', date: '2017-01-01', category: ['Film', 'Azione'] })
  expect(skyIt({ t: 'Bande criminali - Le cronache...', sy: 'S1 Ep2 La famiglia Gambino - ...oscure: Quando John Gotti si stanca.' }))
    .toMatchObject({ title: 'Bande criminali - Le cronache oscure', sub_title: 'La famiglia Gambino', description: 'Quando John Gotti si stanca.', season: '1', episode: '2' })
  expect(skyIt({ t: 'Matthew Perry:Tragedia a...', sy: 'S1 Ep1 - ...Hollywood: Matthew Perry viene trovato.' }))
    .toMatchObject({ title: 'Matthew Perry:Tragedia a Hollywood', description: 'Matthew Perry viene trovato.' })
  expect(skyIt({ t: 'Il Delitto Mattei', sy: 'Ep2 - Scritta da Didi Gnocchi' })).toMatchObject({ description: 'Scritta da Didi Gnocchi', episode: '2' })
  expect(skyIt({ t: 'Cortesie per gli ospiti - 1^TV', sy: 'S23 Ep19 Sofia e Laura vs Alessandro - La tradizione' }))
    .toEqual({ title: 'Cortesie per gli ospiti', sub_title: 'Sofia e Laura vs Alessandro', description: 'La tradizione', season: '23', episode: '19', premiere: 'Prima TV' })
  expect(skyIt({ t: 'Italia per due: Consigli... 1^TV', sy: '... disordinati di viaggio. S1 Ep15 Torino - Benedetta e Fabio' }))
    .toEqual({ title: 'Italia per due: Consigli disordinati di viaggio', sub_title: 'Torino', description: 'Benedetta e Fabio', season: '1', episode: '15', premiere: 'Prima TV' })
  expect(skyIt({ t: 'TG24 Buongiorno (Diretta)', sy: 'Le notizie' }).title).toBe('TG24 Buongiorno')
  const g = skyIt({ t: "L'investigatore Wolfe", sy: 'S1 Ep10 Dipendenze - Julie', seasonnumber: 1, episodenumber: 8 })
  expect([g.season, g.episode, g.sub_title, g.description]).toEqual([1, 8, 'Dipendenze', 'Julie'])   // the fields win over the text
  expect(skyIt({ t: 'Per un pugno di Giada', sy: 'Ep. 4 - Una squadra' })).toMatchObject({ season: null, episode: '4', description: 'Una squadra' })
  expect(skyIt({ t: 'Gara', sy: 'Diretta', seasonnumber: 2026, episodenumber: 46 })).toMatchObject({ season: null, episode: 46 })
  expect([skyIt({ t: 'The painter', eg: 3 }).category, skyIt({ t: 'Tg', eg: 5 }).category]).toEqual(['Film', undefined])
  // series: "Fiction" (1/1) or a film with an episode number; a special of a series (no episode) is not one
  expect([{ eg: 1, esg: 1, episodenumber: 3 }, { eg: 3, esg: 10, episodenumber: 2 }, { eg: 1, esg: 1 }, { eg: 1, esg: 3, episodenumber: 5 }]
    .map(e => skyIt({ t: 'X', ...e }).category)).toEqual(['Serie TV', 'Serie TV', undefined, 'Show'])   // 1/3: a show, not a series
})

it('cleans every title the same way: dates, season/episode codes, capitals; not the acronyms', () => {
  expect(['Porta a Porta - Puntata del 09/12/2026', 'Habitat del 12/12/2026 - Val di Fassa', 'Un posto al sole EP7089', 'THE BIG BANG THEORY', 'NCIS', 'TELEGIORNALE', 'Mai Molar - Stag. 2026 Ep. 5'].map(pulisciTitolo))
    .toEqual(['Porta a Porta', 'Habitat - Val di Fassa', 'Un posto al sole', 'The Big Bang Theory', 'NCIS', 'Telegiornale', 'Mai Molar - Stag. 2026'])
})
