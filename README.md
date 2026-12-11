# EPG Italia

Scraper dei palinsesti TV italiani: scarica la guida dei programmi e la salva in formato XMLTV.

È un fork di [iptv-org/epg](https://github.com/iptv-org/epg), **ridotto a pochi siti italiani** e corretto per i dati
italiani. Gli aggiornamenti dell'originale non arrivano da soli: gli scraper sono mantenuti qui.

## Siti

| Sito | Canali |
|---|---|
| `raiplay.it` | canali Rai |
| `mediasetinfinity.mediaset.it` | canali Mediaset |
| `sky.com` | canali Sky (Italia, Regno Unito, Germania) |
| `guidatv.sky.it` | canali Sky Italia |

## Cosa aggiunge all'originale

Titoli, orari, stagione e puntata, prima TV (`<premiere>`), film (`<category>Film</category>`) e trame puliti per
l'italiano. Le regole comuni stanno in `scripts/core/`: `italiano.js` (accenti al posto degli apostrofi, anteprime unite
al programma, trame uguali al titolo scartate), `pulizia.js` (prima TV, stagione e puntata, anno, partite), `generi.js`
(generi, film, serie, show).

## Uso

Serve [Node.js](https://nodejs.org). Nella cartella:

```sh
npm install              # per far solo girare la grab: npm ci --omit=dev
npm run grab -- --channels=canali.xml --output=guida.xml --days=3 --maxConnections=4
```

`canali.xml` è l'elenco dei canali da scaricare: per ogni sito ce n'è uno completo in `sites/<sito>/<sito>.channels.xml`.
Esempio per i canali Rai:

```sh
npm run grab -- --channels=sites/raiplay.it/raiplay.it.channels.xml --output=rai.xml --days=3
```

## Aggiornare l'elenco dei canali di un sito

Quando un sito cambia i suoi canali (nomi o numeri nuovi), si rifà l'elenco completo dal sito stesso:

```sh
npm run canali -- sky.com
```

Riscrive `sites/sky.com/sky.com.channels.xml`; se il sito non risponde, l'elenco resta com'era.

## Prove

```sh
npm test                                   # tutte
npx jest sites/raiplay.it                  # un sito solo
```

Ogni sito ha le sue prove in `sites/<sito>/<sito>.test.js`, con risposte vere salvate in `__data__/`.

## Licenza

[Unlicense](LICENSE), come l'originale.
