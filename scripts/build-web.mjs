// Copia la app web (solo los archivos que se sirven) a www/, que es lo que
// Capacitor empaqueta dentro de la app de iOS.
import { cpSync, rmSync, mkdirSync, existsSync } from 'node:fs';

const OUT = 'www';
const FILES = ['index.html', 'styles.css', 'manifest.webmanifest', 'sw.js', 'privacy.html', 'support.html', 'licenses.html'];
const DIRS = ['js', 'fonts', 'icons'];

await import('./licenses.mjs'); // regenera licenses.html con las dependencias actuales
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);
for (const f of FILES) if (existsSync(f)) cpSync(f, `${OUT}/${f}`);
for (const d of DIRS) cpSync(d, `${OUT}/${d}`, { recursive: true });
console.log(`App web copiada a ${OUT}/`);
