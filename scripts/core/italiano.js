// Our fork only: Italian guides (Sky, Mediaset, Rai, SuperGuidaTV) write accents as apostrophes ("e'", "citta'",
// "piu'") and some repeat the title as description. Only clear cases are changed: "po'", "Ma'", "da'", "ne'"
// and words inside 'single quotes' stay as they are.
const PAROLE = {
  e: 'è', piu: 'più', puo: 'può', gia: 'già', giu: 'giù', cio: 'ciò', cosi: 'così', pero: 'però', percio: 'perciò',
  perche: 'perché', poiche: 'poiché', finche: 'finché', benche: 'benché', affinche: 'affinché', nonche: 'nonché', sicche: 'sicché',
  lunedi: 'lunedì', martedi: 'martedì', mercoledi: 'mercoledì', giovedi: 'giovedì', venerdi: 'venerdì'
}
const PAROLA = /(?<!\p{L})(\p{L}+)'(?=$|[\s.,;:!?)»"…-])/gu   // also after an elision: c'e', dell'Unita'
const VIRGOLETTE = /(^|[\s(«"])'\p{L}/u   // an opening single quote: then "xxxta'" may be the closing one

function maiuscole(modello, parola) {
  if (modello.length > 1 && modello === modello.toUpperCase()) return parola.toUpperCase()
  return modello[0] === modello[0].toUpperCase() ? parola[0].toUpperCase() + parola.slice(1) : parola
}

function accenti(testo) {
  if (!testo || !testo.includes("'")) return testo
  const virgolette = VIRGOLETTE.test(testo)
  return testo.replace(PAROLA, (tutto, w) => {
    const p = w.toLowerCase()
    if (PAROLE[p]) return maiuscole(w, PAROLE[p])
    // nouns in -tà (città, realtà) and futures in -rà / -rò (potrà, farò): never in quoted text
    if (virgolette || p.length < 4 || !/(ta|ra|ro)$/.test(p)) return tutto
    const accentata = w.slice(0, -1) + ({ a: 'à', o: 'ò', A: 'À', O: 'Ò' })[w.slice(-1)]
    return accentata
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
const ANTEPRIMA = /\banteprima\b/i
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

module.exports = { italiano, accenti, anteprime }
