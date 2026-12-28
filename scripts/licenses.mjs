// Genera licenses.html («Licencias y créditos») con los avisos de todo lo que va dentro de la app:
// las dependencias de package.json (texto de su LICENSE) y la tipografía (fonts/OFL.txt).
// Uso: node scripts/licenses.mjs   (lo ejecuta también build:web)
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';

// Une las líneas cortadas de cada párrafo (los textos de licencia vienen a 70–80 columnas)
const reflow = (t) => t.split(/\n\s*\n/).map((par) => (/^\s*[-*•]|^-{3,}/m.test(par) ? par : par.replace(/\s*\n\s*/g, ' '))).join('\n\n');
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
const css = /styles\.css\?v=\d+/.exec(readFileSync('index.html', 'utf8'))?.[0] ?? 'styles.css';

// Dependencias que se empaquetan (no las de desarrollo), agrupadas por texto de licencia idéntico
const groups = new Map();
for (const name of Object.keys(pkg.dependencies || {}).sort()) {
  const dir = `node_modules/${name}`;
  const meta = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8'));
  const lic = readdirSync(dir).find((f) => /^licen[cs]e/i.test(f));
  if (!lic) throw new Error(`${name} no trae archivo de licencia`);
  const text = readFileSync(`${dir}/${lic}`, 'utf8').trim();
  if (!groups.has(text)) groups.set(text, { license: meta.license, items: [] });
  groups.get(text).items.push(`${name} ${meta.version}`);
}
if (!existsSync('fonts/OFL.txt')) throw new Error('Falta fonts/OFL.txt');
const ofl = readFileSync('fonts/OFL.txt', 'utf8').trim();

const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="color-scheme" content="dark" />
  <title>Licencias y créditos · MUSIC MAN</title>
  <link rel="icon" href="icons/favicon-ondam.svg" type="image/svg+xml" />
  <link rel="icon" href="icons/ondam-32.png" type="image/png" sizes="32x32" />
  <link rel="stylesheet" href="${css}" />
  <style>
    .doc { max-width: 640px; margin: 0 auto; padding: calc(24px + env(safe-area-inset-top)) var(--gutter) 48px; line-height: 1.6; }
    .doc h1 { font-size: 30px; font-weight: 900; letter-spacing: -0.03em; margin-bottom: 4px; }
    .doc h2 { font-size: 19px; margin: 28px 0 8px; }
    .doc p, .doc li { color: #d4d4d8; }
    .doc ul { padding-left: 20px; }
    .doc .back { display: inline-block; margin-bottom: 18px; }
    .doc details { background: var(--surface); border-radius: var(--radius); padding: 10px 14px; margin-top: 8px; }
    .doc summary { cursor: pointer; font-weight: 700; }
    .doc pre { white-space: pre-wrap; word-break: break-word; font-size: 12px; line-height: 1.45; color: #a1a1aa; margin: 10px 0 0; }
  </style>
</head>
<body style="padding-bottom:0">
  <main class="doc">
    <a class="link back" href="index.html">← Volver a MUSIC MAN</a>
    <h1>Licencias y créditos</h1>
    <p class="muted">MUSIC MAN ${esc(pkg.version)}. Gracias a los proyectos de código abierto que la hacen posible.</p>

    <h2>Componentes incluidos</h2>
${[...groups.entries()].map(([text, g]) => `    <details><summary>${g.items.map(esc).join(', ')} · ${esc(g.license)}</summary><pre>${esc(reflow(text))}</pre></details>`).join('\n')}
    <details><summary>Tipografía Figtree · SIL Open Font License 1.1</summary><pre>${esc(reflow(ofl))}</pre></details>

    <h2>Datos de referencia</h2>
    <p>El reconocimiento de acordes y de tempo se ha ajustado y medido con
      <a class="link" href="https://zenodo.org/records/3371780">GuitarSet</a>
      (Q. Xi, R. M. Bittner, J. Pauwels, X. Ye y J. P. Bello, «GuitarSet: A Dataset for Guitar Transcription», ISMIR 2018),
      publicado con licencia <a class="link" href="https://creativecommons.org/licenses/by/4.0/deed.es">CC BY 4.0</a>.
      La app no incluye sus grabaciones.</p>

    <h2>Métodos</h2>
    <p>La detección de tono usa el algoritmo YIN (A. de Cheveigné y H. Kawahara, 2002) y la tonalidad, los perfiles de
      C. L. Krumhansl. Ambos están implementados desde cero en la app.</p>
  </main>
</body>
</html>
`;
writeFileSync('licenses.html', html);
console.log(`licenses.html: ${[...groups.values()].reduce((a, g) => a + g.items.length, 0)} componentes + Figtree`);
