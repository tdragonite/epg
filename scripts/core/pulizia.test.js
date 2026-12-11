const { plain, primaTv, trattini } = require('./pulizia')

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
