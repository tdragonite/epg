const { plain, primaTv, trattini, nomeInTrama, nomePuntata } = require('./pulizia')

it('compares titles without case, accents and punctuation', () => {
  expect(plain('El Niño')).toBe(plain("El Nin'o"))
  expect(plain(null)).toBe('')
})

it('takes the first broadcast mark off the title, in every way the sources write it', () => {
  expect(['Italia per due - 1^TV', 'Cortesie per gli ospiti 1^ TV', 'Beautiful - PrimaTv', 'Habitat Prima Visione RAI', 'Blue Bloods'].map(primaTv))
    .toEqual([['Italia per due', true], ['Cortesie per gli ospiti', true], ['Beautiful', true], ['Habitat', true], ['Blue Bloods', false]])
})

it('tidies dashes left by the cleaning', () => {
  expect([trattini('A - - B'), trattini('Il Gattopardo -'), trattini('1966–2066')]).toEqual(['A - B', 'Il Gattopardo', '1966–2066'])
})

it('finds the episode name: after season and episode, before the synopsis; not a date, a number or the title', () => {
  expect([nomeInTrama('S1 Ep2 Gli anni della follia - Tra i movimenti'), nomeInTrama('S1 Ep2 - Un viaggio'), nomeInTrama('Una trama - con trattino'), nomeInTrama('S2 Ep5 Torna la serie')])
    .toEqual(['Gli anni della follia', null, null, null])
  expect([nomePuntata('Amnesia', 'Elementary'), nomePuntata('Puntata del 10/12/2026', 'X'), nomePuntata('Episodio 69', 'X'), nomePuntata('Galapagos - 03/09/2024', 'X'), nomePuntata('Free State of Jones', 'Free State of Jones'), nomePuntata('', 'X')])
    .toEqual(['Amnesia', null, null, 'Galapagos', null, null])
})
