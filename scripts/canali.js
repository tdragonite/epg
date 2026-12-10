// Our fork only: rewrites sites/<site>/<site>.channels.xml from the site's own channels() list.
// Use: npm run canali -- sky.com
const fs = require('fs')
const path = require('path')

const site = process.argv[2]
const dir = path.join(__dirname, '..', 'sites', site || '')
if (!site || !fs.existsSync(path.join(dir, `${site}.config.js`))) {
  console.error('Uso: npm run canali -- <sito>   (siti: ' + fs.readdirSync(path.join(__dirname, '..', 'sites')).join(', ') + ')')
  process.exit(1)
}

const xml = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').trim()

Promise.resolve(require(path.join(dir, `${site}.config.js`)).channels())
  .then(list => {
    if (!list || !list.length) throw new Error('nessun canale: elenco lasciato com\'era')
    const righe = list.map(c => `  <channel site="${site}" site_id="${xml(c.site_id)}" lang="${xml(c.lang)}" xmltv_id="${xml(c.xmltv_id)}">${xml(c.name)}</channel>`)
    fs.writeFileSync(path.join(dir, `${site}.channels.xml`), `<?xml version="1.0" encoding="UTF-8"?>\r\n<channels>\r\n${righe.join('\r\n')}\r\n</channels>\r\n`)
    console.log(`${site}: ${list.length} canali`)
  })
  .catch(e => { console.error(e.message); process.exit(1) })
