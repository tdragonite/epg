// Our fork only: one list of genres for every source, so a film or a series reads the same whatever guide it comes
// from. Each source passes its own name (RaiPlay "AzioneAvventura", "GialloandCrime"; Mediaset "Crime", "Sit-Com",
// "Fantastico/Favolistico"; the RaiPlay programme page "Azione & Avventura") or its code (Sky): out comes one of GENERI,
// or null (a genre that is not one: "PerfamiglieRagazzi", "Religione"). The first word that is a genre wins.
const GENERI = ['Azione', 'Avventura', 'Animazione', 'Biografico', 'Commedia', 'Documentario', 'Drammatico', 'Fantascienza',
  'Fantastico', 'Giallo', 'Guerra', 'Horror', 'Musicale', 'Poliziesco', 'Sentimentale', 'Soap opera', 'Storico', 'Thriller', 'Western']
const ALIAS = { crime: 'Giallo', mistery: 'Giallo', mystery: 'Giallo', noir: 'Giallo', romantico: 'Sentimentale', sitcom: 'Commedia',
  brillante: 'Commedia', comico: 'Commedia', anime: 'Animazione', cartoni: 'Animazione', spionaggio: 'Thriller', biografia: 'Biografico',
  soap: 'Soap opera', musical: 'Musicale', bellico: 'Guerra', scifi: 'Fantascienza' }
const chiave = s => s.normalize('NFD').toLowerCase().replace(/[^a-z]/g, '')
const NOMI = Object.fromEntries([...GENERI.map(g => [chiave(g), g]), ...Object.entries(ALIAS)])

// Sky film sub-genre codes (esg when eg = 3). Sky does not publish the table: read by comparing the same films with the
// genre in words given by guidatv.sky.it (3 days, 32 channels); only codes that matched clearly
const SKY = { 1: 'Drammatico', 2: 'Commedia', 3: 'Sentimentale', 4: 'Azione', 5: 'Fantascienza', 7: 'Commedia', 8: 'Fantastico', 9: 'Avventura',
  10: 'Poliziesco', 12: 'Horror', 13: 'Animazione', 14: 'Thriller', 17: 'Biografico' }

function genere(nome) {
  const s = String(nome || '')
  if (NOMI[chiave(s)]) return NOMI[chiave(s)]
  // words: "Azione & Avventura", "Fantastico/Favolistico", "GialloandCrime", "AzioneAvventura", "FantascienzaSci-Fi"
  const parole = s.split(/[\s/&,-]+|(?<=\p{Ll})(?=\p{Lu})|(?<=\p{Ll})and(?=\p{Lu})/u)
  for (const p of parole) if (NOMI[chiave(p)]) return NOMI[chiave(p)]
  return null
}
const genereSky = codice => SKY[codice] || null
// <category>: "Film" or "Serie TV", with the genre as a second one when there is one
const categoria = (tipo, g) => (g ? [tipo, g] : tipo)

module.exports = { GENERI, genere, genereSky, categoria }
