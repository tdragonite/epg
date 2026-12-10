const { italiano, accenti } = require('./italiano')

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
