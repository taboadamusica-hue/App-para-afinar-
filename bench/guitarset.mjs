// Evaluación (y ajuste) del reconocimiento con GuitarSet (CC BY 4.0, Xi et al., ISMIR 2018):
// 360 grabaciones reales de guitarra con acordes, tonalidad y tempo anotados.
// https://zenodo.org/records/3371780
//
//   node bench/guitarset.mjs <carpeta_jams> <carpeta_audio_mic> [--tune] [--solo]
//
// Se evalúan las partes de acompañamiento («comp»). Se ajusta con los guitarristas 00–03 y se
// comprueba con 04–05 (que el motor no haya «memorizado» las canciones del ajuste).
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { songFeatures, chordsFromFeatures, PROFILES } from '../js/chords.js';
const PARAMS = PROFILES.solo; // GuitarSet no tiene bajista: se ajusta el perfil «solo»

const [jamsDir, audioDir] = process.argv.slice(2);
const TUNE = process.argv.includes('--tune');
const pArg = process.argv.find((a) => a.startsWith('--params='));
if (pArg) Object.assign(PARAMS, JSON.parse(pArg.slice(9)));
// --fix=a,b: parámetros que no se tocan (p. ej. los del bajo, que GuitarSet —solo guitarra— no puede juzgar)
const FIXED = new Set((process.argv.find((a) => a.startsWith('--fix='))?.slice(6) || '').split(',').filter(Boolean));
const SR = 24000;
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const pc = (s) => { let r = NAMES[s[0]]; for (const ch of s.slice(1)) r += ch === '#' ? 1 : ch === 'b' ? -1 : 0; return ((r % 12) + 12) % 12; };

// Acorde Harte («A#:min7/b3») → {root, fam}; fam null = sin tercera (power chord, sus): solo cuenta la raíz
function harte(v) {
  if (v === 'N' || v === 'X') return null;
  const [r, rest = 'maj'] = v.split(':');
  const q = rest.split('/')[0].replace(/\(.*\)$/, '') || 'maj';
  let fam = null;
  if (/^(maj|7|9|11|13|aug|maj6|maj7|maj9)/.test(q)) fam = q.startsWith('aug') ? 'A' : 'M';
  if (/^(min|m)/.test(q) && !q.startsWith('maj')) fam = 'm';
  if (/^(dim|hdim)/.test(q)) fam = 'd';
  if (rest.startsWith('(') ) fam = /3/.test(rest) && !/b3/.test(rest) ? 'M' : null; // «(1,5)» = quinta
  if (/^sus/.test(q)) fam = null;
  return { root: pc(r), fam };
}
const FAM = { maj: 'M', '7': 'M', maj7: 'M', '6': 'M', '5': 'M', sus2: 'M', sus4: 'M', aug: 'A', min: 'm', m7: 'm', dim: 'd', dim7: 'd', m7b5: 'd' };

// Cargar canciones (solo «comp»)
const songs = [];
for (const f of readdirSync(jamsDir).filter((n) => n.endsWith('_comp.jams')).sort()) {
  const j = JSON.parse(readFileSync(`${jamsDir}/${f}`, 'utf8'));
  const chordAnns = j.annotations.filter((a) => a.namespace === 'chord');
  const ref = chordAnns[0].data.map((d) => ({ start: d.time, end: d.time + d.duration, chord: harte(d.value) }));
  const tempo = j.annotations.find((a) => a.namespace === 'tempo')?.data[0]?.value;
  const keyTxt = j.annotations.find((a) => a.namespace === 'key_mode')?.data[0]?.value; // «Eb:major»
  const [kr, km] = (keyTxt || ':').split(':');
  songs.push({ id: f.replace('_comp.jams', ''), player: f.slice(0, 2), ref, tempo, key: kr ? { root: pc(kr), mode: km } : null });
}
// Rasgos espectrales (lo caro), una sola vez
process.stderr.write(`Analizando ${songs.length} grabaciones…\n`);
for (const s of songs) {
  const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', `${audioDir}/${s.id}_comp_mic.wav`, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  s.feat = await songFeatures(new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4), SR);
}

const at = (segs, t) => segs.find((x) => t >= x.start && t < x.end)?.chord;
function evaluate(set) {
  let n = 0, nRoot = 0, root = 0, majmin = 0, keyOk = 0, tempoOk = 0;
  for (const s of set) {
    const r = chordsFromFeatures(s.feat);
    for (let t = 0; t < s.feat.duration; t += 0.1) {
      const ref = at(s.ref, t);
      if (ref === undefined || ref === null) continue;
      const est = at(r.chords, t);
      nRoot++;
      if (est && est.root === ref.root) root++;
      if (ref.fam) { n++; if (est && est.root === ref.root && FAM[est.type] === ref.fam) majmin++; }
    }
    if (s.key && r.key && r.key.root === s.key.root && r.key.mode === s.key.mode) keyOk++;
    if (s.tempo && r.bpm) {
      const ratio = r.bpm / s.tempo;
      if ([1].some((m) => Math.abs(ratio / m - 1) < 0.04)) tempoOk++;
    }
  }
  return { root: root / nRoot, majmin: majmin / n, key: keyOk / set.length, tempo: tempoOk / set.length };
}
const fmtR = (r) => `raíz ${(r.root * 100).toFixed(1)}%  mayor/menor ${(r.majmin * 100).toFixed(1)}%  tonalidad ${(r.key * 100).toFixed(0)}%  tempo ${(r.tempo * 100).toFixed(0)}%`;
const train = songs.filter((s) => +s.player <= 3), test = songs.filter((s) => +s.player >= 4);

console.log('Actual  · ajuste:', fmtR(evaluate(train)));
console.log('Actual  · prueba:', fmtR(evaluate(test)));

if (TUNE) {
  // Búsqueda por coordenadas: prueba cada parámetro con varios valores y se queda el mejor (mayor/menor)
  const GRID = {
    bassBase: [0.02, 0.05, 0.08, 0.12, 0.16], bassConc: [0, 0.1, 0.2, 0.3, 0.4], bassChordTone: [0, 0.25, 0.5, 0.75],
    keyBonus: [0, 0.02, 0.045, 0.07, 0.1], switchPenalty: [0.2, 0.3, 0.4, 0.6, 0.8, 1.1], riffCtx: [0.6, 1.2, 1.8, 2.5],
    riffBonus: [0, 1, 2.5, 4], lowVoteExp: [1, 2, 4, 6], simplifyMargin: [0, 0.025, 0.05], minSegBeats: [0.5, 1.1, 2],
  };
  let best = evaluate(train).majmin;
  for (let round = 1; round <= 2; round++) {
    for (const [k, vals] of Object.entries(GRID)) {
      if (FIXED.has(k)) continue;
      const keep = PARAMS[k];
      let bestV = keep;
      for (const v of vals) {
        if (v === keep) continue;
        PARAMS[k] = v;
        const m = evaluate(train).majmin;
        if (m > best + 0.001) { best = m; bestV = v; }
      }
      PARAMS[k] = bestV;
      if (bestV !== keep) process.stderr.write(`  ronda ${round}: ${k} ${keep} → ${bestV} (${(best * 100).toFixed(1)}%)\n`);
    }
  }
  console.log('\nParámetros ajustados:', JSON.stringify(PARAMS));
  console.log('Ajustado · ajuste:', fmtR(evaluate(train)));
  console.log('Ajustado · prueba:', fmtR(evaluate(test)));
}
