// Pone el mismo número de versión en todo lo que el navegador guarda en caché, para que
// una actualización nunca mezcle HTML nuevo con CSS o JavaScript viejos:
//   styles.css?v=N y js/app.js?v=N en las páginas, todos los import './x.js?v=N'
//   y la caché del service worker (musicman-vN).
// Uso: node scripts/version.mjs        → sube la versión en 1
//      node scripts/version.mjs 42     → fija la versión 42
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';

const sw = readFileSync('sw.js', 'utf8');
const current = +(/musicman-v(\d+)/.exec(sw)?.[1] ?? 0);
const v = process.argv[2] ? +process.argv[2] : current + 1;
const q = `?v=${v}`;

const edit = (file, fn) => { const s = readFileSync(file, 'utf8'); const out = fn(s); if (out !== s) writeFileSync(file, out); };

for (const page of ['index.html', 'privacy.html', 'support.html', 'licenses.html']) {
  edit(page, (s) => s.replace(/(href="styles\.css)(\?v=\d+)?"/g, `$1${q}"`).replace(/(src="js\/app\.js)(\?v=\d+)?"/g, `$1${q}"`));
}
for (const f of readdirSync('js').filter((n) => n.endsWith('.js'))) {
  edit(`js/${f}`, (s) => s.replace(/(from '\.\/[\w-]+\.js)(\?v=\d+)?'/g, `$1${q}'`));
}
edit('sw.js', (s) => s
  .replace(/musicman-v\d+/, `musicman-v${v}`)
  .replace(/'((?:js\/[\w-]+\.js)|styles\.css)(\?v=\d+)?'/g, `'$1${q}'`));
console.log(`Versión ${v}`);
