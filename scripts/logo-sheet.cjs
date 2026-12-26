const { chromium } = require('playwright');
const fs = require('fs');
const dir = process.argv[2], out = process.argv[3];
const items = [
  ['entona', 'Entona', 'Afinador, canto y acordes', 'La curva de tu voz que se asienta en la nota justa.'],
  ['tonica', 'Tónica', 'Afinador, canto y acordes', 'La aguja del afinador clavada en el centro.'],
  ['diapason', 'Diapasón', 'Afinador, canto y acordes', 'El objeto clásico para afinar, con su sonido.'],
  ['ensayo', 'Ensayo', 'Tu sala de práctica', 'Repetir y darle al play: la práctica de cada día.'],
  ['vibrato', 'Vibrato', 'Afinador, canto y acordes', 'Una onda: voz, cuerda y sonido en un gesto.'],
  ['semitono', 'Semitono', 'Afinador, canto y acordes', 'Dos teclas vecinas: la distancia más fina.'],
];
const svg = (f) => fs.readFileSync(`${dir}/${f}.svg`, 'utf8').replace('<svg ', '<svg width="100%" height="100%" ');
const cards = items.map(([f, name, sub, idea]) => `
  <div class="card">
    <div class="big">${svg(f)}</div>
    <div class="row"><div class="small">${svg(f)}</div><div class="home">${name}</div></div>
    <h2>${name}</h2><p class="sub">${sub}</p><p class="idea">${idea}</p>
  </div>`).join('');
const html = `<html><head><style>
  @font-face { font-family: F; src: url(file://${process.cwd()}/../../fonts/figtree-latin.woff2); font-weight: 400 900; }
  body { margin: 0; background: #e9e9ee; font-family: F, system-ui; padding: 40px; width: 1520px; }
  .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 32px; }
  .card { background: #fff; border-radius: 28px; padding: 32px; }
  .big { width: 220px; height: 220px; border-radius: 50px; overflow: hidden; box-shadow: 0 8px 24px rgba(0,0,0,.15); }
  .row { display: flex; align-items: center; gap: 14px; margin-top: 22px; background: #2b2d42; background-image: linear-gradient(135deg,#3a3f6b,#1f2233); border-radius: 16px; padding: 14px 18px; }
  .small { width: 60px; height: 60px; border-radius: 14px; overflow: hidden; flex: none; }
  .home { color: #fff; font-size: 15px; font-weight: 600; }
  h2 { font-size: 34px; font-weight: 900; letter-spacing: -0.03em; margin: 22px 0 2px; color: #111; }
  .sub { margin: 0; color: #555; font-weight: 600; font-size: 17px; }
  .idea { margin: 10px 0 0; color: #333; font-size: 16px; line-height: 1.4; }
</style></head><body><div class="grid">${cards}</div></body></html>`;
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
  await p.setContent(html); await p.waitForTimeout(300);
  await p.screenshot({ path: out, fullPage: true }); await b.close();
})();
