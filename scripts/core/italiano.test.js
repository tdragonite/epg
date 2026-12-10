const { italiano, accenti, anteprime } = require('./italiano')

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
})
