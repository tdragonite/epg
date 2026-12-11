// Text cleaning shared by all the scrapers: one place, not a copy in each site.

// Text for comparing two titles: no case, accents, spaces or punctuation ("El Niño" = "El Nin'o" = "elnino")
const plain = t => String(t || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '')

// First broadcast written at the end of the title: Sky and Nove "- 1^TV", Mediaset "- PrimaTv", Rai "Prima Visione
// RAI". Gives the title without it and whether it was there
const PRIMA = /\s*[-–]?\s*(?:1\^\s*TV|Prima ?Tv|Prima Visione(?: RAI| Assoluta)?)\s*$/i
const primaTv = titolo => [String(titolo || '').replace(PRIMA, ''), PRIMA.test(titolo || '')]

// Dashes left by the cleaning: "A - - B" -> "A - B", "A -" -> "A"
const trattini = titolo => titolo.replace(/(\s*[-–]\s*){2,}/g, ' - ').replace(/\s+[-–]\s*$/, '').trim()

// A date in a title: "Porta a Porta - Puntata del 09/12/2026", "Habitat del 12/12/2026 - Val di Fassa", "Diretta Gol
// 09/12/2026", "Galapagos - 03/09/2024" (a repeat is told by its date before, with replica())
const DATA = /\s*(?:[-–]\s*)?(?:\bPuntata\s+)?(?:\bdel\s+)?\d{1,2}\/\d{1,2}\/\d{2,4}\b/gi
const senzaData = t => trattini(String(t || '').replace(DATA, ''))

// Season and episode codes left in a title (they have their own fields): "S14E1a", "Vol. 2 Ep14 – Rischiatutto",
// "Green Lovers - st3 - Episodio 7", "Private Eyes - Episodio 5 Lunghezze d'onda", "Un posto al sole EP7089",
// "... ghiaccio ep.3", "Ordine e Disordine - E1 - L'energia", "... Puntata"
const CODICI = [[/\s+(?:S\d+E\d+[ab]?|Ep\d+)\b/, ''], [/\s*[-–]\s*st\.?\s?\d+(?=\s*[-–]|$)/i, ''], [/([-–]\s*)Episodio\s+\d+\s+(?=\S)/i, '$1'],
  [/\s+(?:EP|Episodio\s|ep\.\s?)\d+$/i, ''], [/\s*[-–]\s*E\d+(?=\s*[-–]|$)/, ''], [/\s+Puntata$/i, '']]
const senzaCodici = t => trattini(CODICI.reduce((s, [re, con]) => s.replace(re, con), String(t || '')))

// Live sports: the sport and, when known, the competition ("Sport/Calcio", "UEFA Europa League"), the same for every source
const sport = (categoria, gara) => (gara ? [categoria, gara] : categoria)

// Season and episode at the start of a synopsis, written the same way by Sky and Mediaset: "S13 Ep2 I nemici...",
// "Ep. 10 - Seguiamo...". Gives season, episode and the text after them
const SXE = /^(?:S(\d+)\s*)?Ep\.?\s*(\d+)\b\s*-?\s*/
function stagionePuntata(testo) {
  const m = SXE.exec(testo || '')
  return m ? [m[1] || null, m[2], testo.slice(m[0].length)] : [null, null, testo]
}

// The episode name after season and episode, before " - " and the synopsis (Sky has no field for it): "S1 Ep2 Gli anni
// della follia - Tra i..." -> "Gli anni della follia"; "S1 Ep2 - Tra i..." has none
function nomeInTrama(testo) {
  const m = SXE.exec(testo || '')
  const n = m && !m[0].includes('-') && /^(.{1,80}?)\s+-\s+\S/.exec(testo.slice(m[0].length))
  return n ? n[1].trim() : null
}

// An episode name worth showing: not a date, "Puntata del ...", "Episodio 5", "Ep. 3" nor the title again. Gives it
// without a date at the end ("Galapagos - 03/09/2024") or null
function nomePuntata(nome, titolo) {
  const n = senzaData(nome)
  if (!n || /^(?:puntata\b|episodio\s*\d+$|ep\.?\s*\d+$|parte\s*\d+$|st\.?\s*\d+)/i.test(n) || plain(n) === plain(titolo)) return null
  return n
}

// numbers that are not a season or an episode: a year as season ("S2026 Ep344" of the La7 talk shows), long codes.
// Episodes up to 4 digits: "Un posto al sole" is past 7000
const numeri = (season, episode) => [season && String(season).length <= 2 ? season : null, episode && String(episode).length <= 4 ? episode : null]

// A film synopsis ending with country and year: Sky "... (USA/AUS 2017)", Mediaset "Regia di Steno; ITA 1967". Gives the
// text without the year (the country stays) and the year
const PAESE_ANNO = /([(;]\s*[A-Z]{2,}(?:\/[A-Z]{2,})*)\s+((?:19|20)\d\d)(\)?)\s*$/
function annoInCoda(testo) {
  const m = PAESE_ANNO.exec(testo || '')
  return m ? [testo.slice(0, m.index) + m[1] + m[3], m[2]] : [testo, undefined]
}

// Live matches: "Hertha BSC vs. SV Darmstadt", "Arsenal v Chelsea" -> "Home - Away"; a match ends 2h15 after the kick-off
const partita = titolo => titolo.replace(/\s+(?:vs\.?|v)\s+/i, ' - ')
const FINE_PARTITA = 8100

module.exports = { plain, primaTv, trattini, senzaData, senzaCodici, sport, stagionePuntata, nomeInTrama, nomePuntata, numeri, annoInCoda, partita, FINE_PARTITA }
