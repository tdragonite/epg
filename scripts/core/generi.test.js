const { genere, genereSky, categoria } = require('./generi')

it('reads the genre names of every source into one list (our fork only)', () => {
  expect(['AzioneAvventura', 'GialloandCrime', 'FantascienzaSci-Fi', 'Azione & Avventura', 'Crime', 'Sit-Com', 'Soap opera',
    'Fantastico/Favolistico', 'Romantico', 'drammatico', 'PerfamiglieRagazzi', 'Religione', '', undefined].map(genere))
    .toEqual(['Azione', 'Giallo', 'Fantascienza', 'Azione', 'Giallo', 'Commedia', 'Soap opera', 'Fantastico', 'Sentimentale',
      'Drammatico', null, null, null, null])
  expect([genereSky(3), genereSky(10), genereSky(99)]).toEqual(['Sentimentale', 'Poliziesco', null])
  expect([categoria('Film', 'Commedia'), categoria('Serie TV', null)]).toEqual([['Film', 'Commedia'], 'Serie TV'])
})
