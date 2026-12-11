// Italian guides (Sky, Mediaset, Rai) write accents as apostrophes ("e'", "citta'",
// "piu'", "papa'", "Cafe'") and some repeat the title as description. A final vowel + ' becomes accented, except
// short cut words ("po'", "Ma'", "da'", "ne'", "sta'") and words inside 'single quotes' (there ' closes the quote).
const { genereSky, categoria, showSky } = require('./generi')
const { primaTv, senzaData, senzaCodici, stagionePuntata, nomeInTrama, nomePuntata, numeri, annoInCoda } = require('./pulizia')

const PAROLE = {
  e: 'è', piu: 'più', puo: 'può', gia: 'già', giu: 'giù', cio: 'ciò', cosi: 'così', pero: 'però', percio: 'perciò',
  perche: 'perché', poiche: 'poiché', finche: 'finché', benche: 'benché', affinche: 'affinché', nonche: 'nonché', sicche: 'sicché',
  lunedi: 'lunedì', martedi: 'martedì', mercoledi: 'mercoledì', giovedi: 'giovedì', venerdi: 'venerdì',
  cioe: 'cioè', caffe: 'caffè', ahime: 'ahimè', gile: 'gilè', bebe: 'bebè', karate: 'karatè', pure: 'purè'   // the few -è words
}
const TRONCHE = new Set(['sta', 'pie'])   // cut words of 3+ letters: the apostrophe is not an accent
const PAROLA = /(?<!\p{L})(\p{L}+)'(?=$|[\s.,;:!?)»"…-])/gu   // also after an elision: c'e', dell'Unita'
const APRE = /(^|[\s(«"])'(?=\p{L})/gu   // an opening single quote

function maiuscole(modello, parola) {
  if (modello.length > 1 && modello === modello.toUpperCase()) return parola.toUpperCase()
  return modello[0] === modello[0].toUpperCase() ? parola[0].toUpperCase() + parola.slice(1) : parola
}

function accenti(testo) {
  if (!testo || !testo.includes("'")) return testo
  // 'quoted words': from an opening quote to the first word + ' that is not a known accent ("'Tutto cio' che piace'")
  const citate = [], parole = [...testo.matchAll(PAROLA)]
  for (const m of testo.matchAll(APRE)) {
    const a = m.index + m[1].length
    const fine = parole.find(w => w.index > a && !PAROLE[w[1].toLowerCase()])
    if (fine) citate.push([a, fine.index])
  }
  return testo.replace(PAROLA, (tutto, w, pos) => {
    const p = w.toLowerCase()
    if (PAROLE[p]) return maiuscole(w, PAROLE[p])
    if (citate.some(([a, b]) => pos > a && pos <= b)) return tutto
    if (p.length < 3 || TRONCHE.has(p) || !/[aeiou]$/.test(p)) return tutto
    // other -e words are names and -ché/-tré: José, André, Café, anziché, trentatré
    const v = w.slice(-1), accento = { a: 'à', e: 'é', i: 'ì', o: 'ò', u: 'ù' }[v.toLowerCase()]
    return w.slice(0, -1) + (v === v.toLowerCase() ? accento : accento.toUpperCase())   // papa' -> papà
  })
}

function italiano(programma) {
  const it = x => !x.lang || x.lang === 'it'
  for (const campo of ['titles', 'subTitles', 'descriptions']) {
    for (const x of programma[campo] || []) if (it(x)) x.value = accenti(x.value)
  }
  const titolo = (programma.titles || []).map(x => x.value.trim())
  if (programma.descriptions) programma.descriptions = programma.descriptions.filter(x => !it(x) || !titolo.includes(x.value.trim()))
  return programma
}

// A short "Anteprima" (preview, up to 10 minutes) right before the real show becomes part of it: the show starts
// earlier and the preview row disappears ("Tg4 - Diario del giorno (Anteprima)" 15:26 + "Diario del giorno" 15:33
// -> "Diario del giorno" 15:26). Long previews (pre-match shows) and previews with nothing right after stay.
const ANTEPRIMA = /\b(anteprima|anticipazione)\b/i   // "Diario del giorno - Anteprima", "Sport mediaset - anticipazione"
function anteprime(programmi) {
  const lista = [...programmi].sort((a, b) => a.start - b.start)
  return lista.filter((p, k) => {
    const dopo = lista[k + 1], titolo = (p.titles || [])[0]
    if (!dopo || !titolo || !ANTEPRIMA.test(titolo.value) || p.stop - p.start > 10 * 60000) return true
    if (dopo.channel !== p.channel || Math.abs(dopo.start - p.stop) > 60000) return true
    dopo.start = p.start
    return false
  })
}

// "Puntata del 06/12/2026" on a show aired on 12/12 = a repeat: the date (XMLTV <previously-shown start="20261206"/>)
// tells which episode it is. The same day or the night after (Porta a Porta at 00:00 with yesterday's date) is not
// a repeat
const DATA = /(\d{1,2})\/(\d{1,2})\/(\d{2,4})/
function replica(testo, inizio) {
  const m = DATA.exec(testo || '')
  if (!m) return null
  const a = +m[3] < 100 ? 2000 + +m[3] : +m[3], giorno = Date.UTC(a, m[2] - 1, m[1])
  return inizio - giorno > 1.5 * 86400000 ? { start: `${a}${m[2].padStart(2, '0')}${m[1].padStart(2, '0')}` } : null
}

// sky.com, Italian channels: "1^TV" at the end of the title = first broadcast; " (Diretta)" dropped;
// a long title cut with "..." goes on at the start of the synopsis ("Italia per due: Consigli..." + "... disordinati di
// viaggio. S1 Ep15 ...") and is sewn back; season/episode missing in the fields are read from the start of the synopsis
// ("S9 Ep12 ...", "Ep. 4 - ..."), which is then dropped there. A year is not a season. Genre code 3 = film, unless it has an episode number (a series filed as film).
// Series: genre 1 (entertainment) sub-genre 1 ("Fiction" on guidatv.sky.it) or 5 (soaps: Beautiful, La promessa), or a
// "film" with an episode number; an episode number is required (the specials of a series have the same code).
function skyIt(e) {
  let [titolo, prima] = primaTv((e.t || '').trim()), trama = (e.sy || '').trim()
  titolo = titolo.replace(/\s*\(diretta\)\s*$/i, '')
  if (/\.\.\.$/.test(titolo) && trama.startsWith('...')) {   // "... disordinati di viaggio. S1 Ep15 Torino"
    const m = /^\.\.\.\s*(.*?)(?:\.\s+|\.?$)([\s\S]*)$/.exec(trama)
    titolo = `${titolo.slice(0, -3).trim()} ${m[1].trim()}`
    trama = m[2].trim()
  }
  let season = e.seasonnumber || null, episode = e.episodenumber || null
  const nome = nomeInTrama(trama)
  const se = stagionePuntata(trama)
  season = season || se[0]; episode = episode || se[1]; trama = se[2]
  // or the cut title ("Bande criminali - Le cronache...") goes on after season, episode and the episode name: "S1 Ep2 La famiglia Gambino - ...oscure: Quando..." or "...Hollywood. Matthew..."; the episode name stays
  const resto = /\.\.\.$/.test(titolo) && /^(.{0,80}? - )?\.\.\.\s*(.*?)(?::\s+|\.\s+|\.?$)([\s\S]*)$/.exec(trama)
  if (resto) {
    titolo = `${titolo.slice(0, -3).trim()} ${resto[2].trim()}`
    trama = `${resto[1] || ''}${resto[3].trim()}`.trim()
  }
  const puntata = /^Puntata del \d{1,2}\/\d{1,2}\/\d{2,4}\s*-\s*/i.exec(trama)   // La7, after "S2026 Ep344"
  if (puntata) trama = trama.slice(puntata[0].length)
  if (nome && trama.startsWith(nome)) trama = trama.slice(nome.length).replace(/^\s*-\s*/, '')   // the episode name has its own field
  ;[season, episode] = numeri(season, episode)
  const previouslyShown = (puntata && replica(puntata[0], e.st * 1000)) || undefined
  // no year field at Sky: Sky Cinema Uno ends the synopsis of its films with country and year, "(USA/AUS 2017)"; the
  // year leaves the text (the country stays)
  let anno
  ;[trama, anno] = annoInCoda(trama)
  titolo = pulisciTitolo(titolo)
  return { title: titolo, sub_title: (nome && nomePuntata(nome, titolo)) || undefined, description: trama || null, season, episode, previouslyShown, premiere: prima ? 'Prima TV' : undefined, category: skyCategory(e, episode), date: anno ? `${anno}-01-01` : undefined }
}

function skyCategory(e, episode) {
  if (e.eg === 3 && !episode) return categoria('Film', genereSky(e.esg))
  if (episode && (e.eg === 3 || (e.eg === 1 && (e.esg === 1 || e.esg === 5)))) return 'Serie TV'
  if (showSky(e.eg, e.esg)) return 'Show'
}

// The cleaning of a title, the same for every source: dates, season/episode codes, stray dashes, all capitals
const pulisciTitolo = t => fixCaps(senzaCodici(senzaData(t)))

// titles written ALL IN CAPITALS ("THE BIG BANG THEORY") -> "The Big Bang Theory"; words with digits ("TG2") and
// short one-word titles (acronyms: "NCIS", "CSI"; not "TELEGIORNALE") are kept
function fixCaps(title) {
  if (title !== title.toUpperCase() || !/[A-Z]{4}/.test(title) || /^\S{1,5}$/.test(title.trim())) return title
  return title
    .split(' ')
    .map((w, i) => {
      if (/\d/.test(w)) return w
      w = w.toLowerCase()
      return i && w.length < 3 ? w : w.charAt(0).toUpperCase() + w.slice(1)
    })
    .join(' ')
}

module.exports = { italiano, accenti, anteprime, skyIt, skyCategory, fixCaps, pulisciTitolo, replica }
