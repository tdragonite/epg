const { show, showSky, genere, genereSky, categoria } = require('./generi')

it('reads the genre names of every source into one list', () => {
  expect(['AzioneAvventura', 'GialloandCrime', 'FantascienzaSci-Fi', 'Azione & Avventura', 'Crime', 'Sit-Com', 'Soap opera',
    'Fantastico/Favolistico', 'Romantico', 'drammatico', 'PerfamiglieRagazzi', 'Religione', '', undefined].map(genere))
    .toEqual(['Azione', 'Giallo', 'Fantascienza', 'Azione', 'Giallo', 'Commedia', 'Soap opera', 'Fantastico', 'Sentimentale',
      'Drammatico', null, null, null, null])
  expect([genereSky(3), genereSky(10), genereSky(99)]).toEqual(['Sentimentale', 'Poliziesco', null])
  expect([categoria('Film', 'Commedia'), categoria('Serie TV', null)]).toEqual([['Film', 'Commedia'], 'Serie TV'])
})

it('tells variety, quiz, reality and talent shows from the genre of the source or the Sky codes', () => {
  expect(['varieta', 'giochiquiz', 'Varietà', 'Reality show', 'Talent show', 'talkshow', 'Talk Show', 'Intrattenimento', 'approfondimento', null].map(show))
    .toEqual([true, true, true, true, true, false, false, false, false, false])
  expect([showSky(1, 3), showSky(1, 19), showSky(1, 11), showSky(1, 15), showSky(4, 3)]).toEqual([true, true, false, false, false])
})
