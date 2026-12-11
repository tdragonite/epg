// Text cleaning shared by all the scrapers: one place, not a copy in each site.

// Text for comparing two titles: no case, accents, spaces or punctuation ("El Niño" = "El Nin'o" = "elnino")
const plain = t => String(t || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g, '')

// First broadcast written at the end of the title: Sky and Nove "- 1^TV", Mediaset "- PrimaTv", Rai "Prima Visione
// RAI". Gives the title without it and whether it was there
const PRIMA = /\s*[-–]?\s*(?:1\^\s*TV|Prima ?Tv|Prima Visione(?: RAI| Assoluta)?)\s*$/i
const primaTv = titolo => [String(titolo || '').replace(PRIMA, ''), PRIMA.test(titolo || '')]

// Dashes left by the cleaning: "A - - B" -> "A - B", "A -" -> "A"
const trattini = titolo => titolo.replace(/(\s*[-–]\s*){2,}/g, ' - ').replace(/\s+[-–]\s*$/, '').trim()

module.exports = { plain, primaTv, trattini }
