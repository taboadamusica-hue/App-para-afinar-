import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSong, bestChord, chromaFromMagnitudes, chordName, detectKey, estimateTempo, chordNotes } from '../js/chords.js';
import { magnitudeSpectrum } from '../js/fft.js';

const SR = 22050;
const mf = (m) => 440 * 2 ** ((m - 69) / 12);
/** Acorde sintético tipo piano: notas con armónicos y decaimiento; ataque cada pulso. */
function render(prog, bpm = 100, beatsPer = 4, bassOct = true) {
  const beat = 60 / bpm, out = new Float32Array(Math.ceil(prog.length * beatsPer * beat * SR));
  prog.forEach((notes, ci) => {
    for (let b = 0; b < beatsPer; b++) {
      const t0 = (ci * beatsPer + b) * beat, n0 = Math.floor(t0 * SR), len = Math.floor(beat * SR);
      const all = bassOct ? [...notes, notes[0] - 12] : notes;
      for (const m of all) {
        const f = mf(m);
        for (let i = 0; i < len && n0 + i < out.length; i++) {
          const t = i / SR, env = Math.exp(-3 * t) * Math.min(1, i / 60);
          out[n0 + i] += 0.08 * env * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t) + 0.2 * Math.sin(6 * Math.PI * f * t));
        }
      }
    }
  });
  return out;
}

test('FFT: pico en la frecuencia correcta', () => {
  const n = 4096, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.sin((2 * Math.PI * 440 * i) / SR);
  const m = magnitudeSpectrum(x, 0, n);
  let k = 0;
  for (let i = 1; i < m.length; i++) if (m[i] > m[k]) k = i;
  assert.ok(Math.abs(k * SR / n - 440) < SR / n);
});

test('reconoce triadas mayores, menores y séptimas en un frame', () => {
  const cases = [[[60, 64, 67], 'Do'], [[57, 60, 64], 'Lam'], [[55, 59, 62, 65], 'Sol7'], [[62, 65, 69], 'Rem'], [[65, 69, 72, 76], 'Famaj7']];
  for (const [notes, name] of cases) {
    const x = render([notes], 120, 1);
    const fr = chromaFromMagnitudes(magnitudeSpectrum(x, 1000, 4096), SR, 4096);
    assert.equal(chordName(bestChord(fr)), name);
  }
});

test('progresión Do–Lam–Fa–Sol: acordes, tonalidad y tempo', async () => {
  const prog = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
  const x = render([...prog, ...prog], 100, 4);
  const r = await analyzeSong(x, SR);
  const names = r.chords.filter((c) => c.chord && c.end - c.start > 1).map((c) => chordName(c.chord));
  assert.deepEqual(names, ['Do', 'Lam', 'Fa', 'Sol', 'Do', 'Lam', 'Fa', 'Sol']);
  assert.equal(r.key.root, 0);
  assert.equal(r.key.mode, 'major');
  assert.ok(Math.abs(r.bpm - 100) <= 2 || Math.abs(r.bpm - 200) <= 3 || Math.abs(r.bpm - 50) <= 2, String(r.bpm));
  // cambios cerca de los compases (cada 2.4 s)
  const lam = r.chords.find((c) => chordName(c.chord) === 'Lam');
  assert.ok(Math.abs(lam.start - 2.4) < 0.3, String(lam.start));
});

test('nombres, transposición y notas', () => {
  assert.equal(chordName({ root: 9, type: 'min' }, 'english'), 'Am');
  assert.equal(chordName({ root: 9, type: 'min' }, 'latin', 3), 'Dom');
  assert.equal(chordName(null), 'N.C.');
  assert.deepEqual(chordNotes({ root: 7, type: '7' }), [7, 11, 2, 5]);
  assert.equal(detectKey([1, 0, 0.6, 0, 0.8, 0.7, 0, 0.9, 0, 0.6, 0, 0.5]).root, 0);
  assert.equal(estimateTempo([1, 2], 0.01), null);
});

test('posiciones de guitarra: abiertos y cejillas correctos', async () => {
  const { guitarVoicing } = await import('../js/chordshapes.js');
  const STD = [40, 45, 50, 55, 59, 64];
  const pcs = (v) => new Set(v.frets.map((f, i) => (f < 0 ? null : (STD[i] + f) % 12)).filter((x) => x !== null));
  const types = { maj: [0, 4, 7], min: [0, 3, 7], '7': [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], dim: [0, 3, 6], dim7: [0, 3, 6, 9], m7b5: [0, 3, 6, 10], aug: [0, 4, 8] };
  for (let root = 0; root < 12; root++) {
    for (const [type, iv] of Object.entries(types)) {
      const v = guitarVoicing({ root, type });
      const want = new Set(iv.map((i) => (root + i) % 12));
      const got = pcs(v);
      for (const pc of got) assert.ok(want.has(pc), `${root} ${type}: nota ${pc} fuera del acorde (${v.frets})`);
      assert.ok(got.has(root), `${root} ${type}: falta la raíz`);
      assert.ok(got.size >= Math.min(3, want.size), `${root} ${type}: pocas notas (${v.frets})`);
      assert.ok(Math.max(...v.frets) <= 15);
    }
  }
  assert.deepEqual(guitarVoicing({ root: 5, type: 'maj' }).frets, [1, 3, 3, 2, 1, 1]); // Fa con cejilla
  assert.deepEqual(guitarVoicing({ root: 0, type: 'maj' }).frets, [-1, 3, 2, 0, 1, 0]); // Do abierto
});

test('acordes de la tonalidad y empujón en casos dudosos', async () => {
  const { inKey, bestChord } = await import('../js/chords.js');
  const C = { root: 0, mode: 'major' }, Am = { root: 9, mode: 'minor' };
  assert.ok(inKey({ root: 9, type: 'min' }, C));     // Lam en Do
  assert.ok(inKey({ root: 7, type: '7' }, C));       // Sol7 en Do
  assert.ok(!inKey({ root: 3, type: 'maj' }, C));    // Mib no está en Do
  assert.ok(inKey({ root: 4, type: 'maj' }, Am));    // Mi mayor (dominante) en Lam
  // Croma ambiguo entre Lam (La-Do-Mi) y Do (Do-Mi-Sol): La y Sol con el mismo peso
  const chroma = new Float64Array(12); chroma[0] = 1; chroma[4] = 1; chroma[9] = 0.62; chroma[7] = 0.6;
  const frame = { chroma, bass: new Float64Array(12) };
  const inAm = bestChord(frame, Am), inC = bestChord(frame, C);
  assert.ok([0, 9].includes(inAm.root) && [0, 9].includes(inC.root));
  // con la tonalidad nunca elige un acorde fuera de ella cuando hay uno dentro igual de bueno
  assert.ok(inKey(inAm, Am) && inKey(inC, C));
});

test('preferSimple: triada cuando la séptima apenas suma, séptima cuando es clara', async () => {
  const { bestChord, preferSimple, chordName } = await import('../js/chords.js');
  const mk = (w) => { const c = new Float64Array(12); for (const [i, v] of Object.entries(w)) c[i] = v; return { chroma: c, bass: new Float64Array(12) }; };
  // Lam con un resto débil de Sol (del acorde anterior)
  assert.equal(chordName(preferSimple(bestChord(mk({ 9: 1, 0: 1, 4: 1, 7: 0.35 })))), 'Lam');
  // Sol7 claro: la séptima (Fa) suena con fuerza
  assert.equal(chordName(preferSimple(bestChord(mk({ 7: 1, 11: 1, 2: 1, 5: 0.95 })))), 'Sol7');
  assert.equal(chordName(preferSimple(bestChord(mk({ 7: 1, 11: 1, 2: 1, 5: 0.95 })), 0.05)), 'Sol7'); // también con el margen de «Escuchar»
});

test('disminuidos: dim7 y m7♭5 en un frame; la raíz la decide el bajo', () => {
  const name = (notes, bass) => {
    const x = render([notes], 120, 1, false);
    if (bass) { const f = mf(bass); for (let i = 0; i < x.length; i++) x[i] += 0.12 * Math.exp(-2 * i / SR) * Math.sin(2 * Math.PI * f * i / SR); }
    return chordName(bestChord(chromaFromMagnitudes(magnitudeSpectrum(x, 1000, 4096), SR, 4096)));
  };
  assert.equal(name([59, 62, 65, 68], 47), 'Sidim7');   // Si-Re-Fa-Lab, bajo Si
  assert.equal(name([59, 62, 65, 68], 50), 'Redim7');   // mismo acorde simétrico, bajo Re
  assert.equal(name([59, 62, 65, 69], 47), 'Sim7♭5');   // Si-Re-Fa-La
  assert.equal(name([61, 64, 67], 49), 'Do#dim');       // tríada disminuida
});

test('progresión con disminuido de paso: Do – Do#dim7 – Rem – Sol7', async () => {
  const prog = [[60, 64, 67], [61, 64, 67, 70], [62, 65, 69], [55, 59, 62, 65]];
  const r = await analyzeSong(render([...prog, ...prog], 100, 4), SR);
  const names = r.chords.filter((c) => c.chord && c.end - c.start > 1).map((c) => chordName(c.chord));
  assert.deepEqual(names, ['Do', 'Do#dim7', 'Rem', 'Sol7', 'Do', 'Do#dim7', 'Rem', 'Sol7']);
  assert.equal(r.key.root, 0);
  assert.equal(r.key.mode, 'major');
});

test('tonalidad por acordes: progresiones mayores y menores', async () => {
  const { keyFromChords } = await import('../js/chords.js');
  const seg = (list) => list.map(([root, type], i) => ({ start: i * 2, end: i * 2 + 2, chord: { root, type } }));
  const k1 = keyFromChords(seg([[0, 'maj'], [1, 'dim7'], [2, 'min'], [7, '7'], [0, 'maj'], [1, 'dim7'], [2, 'min'], [7, '7'], [0, 'maj']]));
  assert.deepEqual([k1.root, k1.mode], [0, 'major']);                   // Do mayor
  const k2 = keyFromChords(seg([[9, 'min'], [5, 'maj'], [0, 'maj'], [4, '7'], [9, 'min'], [2, 'min'], [4, '7'], [9, 'min']]));
  assert.deepEqual([k2.root, k2.mode], [9, 'minor']);                   // La menor
});

test('grabación desafinada (+30 cents): detecta la afinación y acierta los acordes', async () => {
  const prog = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]].map((ch) => ch.map((m) => m + 0.3));
  const r = await analyzeSong(render([...prog, ...prog], 100, 4), SR);
  assert.ok(Math.abs(r.tuning - 30) <= 6, String(r.tuning));
  const names = r.chords.filter((c) => c.chord && c.end - c.start > 1).map((c) => chordName(c.chord));
  assert.deepEqual(names, ['Do', 'Lam', 'Fa', 'Sol', 'Do', 'Lam', 'Fa', 'Sol']);
});

test('seguidor en vivo: no parpadea con dudas y cambia rápido con un cambio claro', async () => {
  const { ChordTracker, N_STATES, templateIndex } = await import('../js/chords.js');
  const n = N_STATES - 1;
  const C = templateIndex(0, 'maj'), Am = templateIndex(9, 'min'), Am7 = templateIndex(9, 'm7'), F = templateIndex(5, 'maj');
  const tr = new ChordTracker({ minHold: 0.6 });
  const step = 0.12;
  let t = 0, changes = 0;
  const feed = (fn, secs) => { const out = []; for (let k = 0; k < secs / step; k++, t += step) { const sc = new Float64Array(n).fill(0.3); fn(sc, k); const r = tr.update(sc, t); if (r.changed) changes++; out.push(r); } return out; };
  feed((sc) => { sc[C] = 0.9; }, 2);
  // Lam y Lam7 alternando casi empatados: debe quedarse en uno sin ir y venir
  changes = 0;
  const amb = feed((sc, k) => { sc[Am] = k % 2 ? 0.86 : 0.84; sc[Am7] = k % 2 ? 0.84 : 0.86; }, 4);
  assert.ok(changes <= 1, `cambios: ${changes}`);
  assert.ok(amb.at(-1).runnerUp && Math.abs(amb.at(-1).margin) < 1);
  // cambio claro a Fa: debe llegar en menos de ~0,7 s
  const clear = feed((sc) => { sc[F] = 0.95; }, 2);
  const firstF = clear.findIndex((r) => r.chord.root === 5 && r.chord.type === 'maj');
  assert.ok(firstF >= 0 && firstF * step <= 0.7, `tardó ${firstF * step}s`);
});

test('templateIndex coincide con las plantillas', async () => {
  const { templateIndex, bestChord } = await import('../js/chords.js');
  const c = new Float64Array(12); c[0] = 1; c[4] = 1; c[7] = 1;
  const b = bestChord({ chroma: c, bass: new Float64Array(12) });
  assert.equal(b.scores.indexOf(Math.max(...b.scores)), templateIndex(0, 'maj'));
});

test('familias de acordes', async () => {
  const { sameFamily } = await import('../js/chords.js');
  assert.ok(sameFamily({ root: 9, type: 'min' }, { root: 9, type: 'm7' }));
  assert.ok(sameFamily({ root: 7, type: 'maj' }, { root: 7, type: '7' }));
  assert.ok(sameFamily({ root: 11, type: 'dim' }, { root: 11, type: 'dim7' }));
  assert.ok(!sameFamily({ root: 9, type: 'min' }, { root: 9, type: 'maj' }));
  assert.ok(!sameFamily({ root: 9, type: 'min' }, { root: 0, type: 'min' }));
});

test('tonalidad relativa: Do–Lam–Fa–Sol es Do mayor y Lam–Fa–Do–Sol es La menor', async () => {
  const { keyFromChords } = await import('../js/chords.js');
  const seg = (list) => list.map(([root, type], i) => ({ start: i * 2, end: i * 2 + 2, chord: { root, type } }));
  const a = keyFromChords(seg([[0, 'maj'], [9, 'min'], [5, 'maj'], [7, 'maj'], [0, 'maj'], [9, 'min'], [5, 'maj'], [7, 'maj']]));
  assert.deepEqual([a.root, a.mode], [0, 'major']);
  const b = keyFromChords(seg([[9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj'], [9, 'min'], [5, 'maj'], [0, 'maj'], [7, 'maj']]));
  assert.deepEqual([b.root, b.mode], [9, 'minor']);
});

test('arpegios sin bajo y melodía con notas de paso (un La sobre Do no es Lam)', async () => {
  const beat = 60 / 90, six = beat / 4;
  const bars = [
    { ch: [60, 64, 67], mel: [[76, 0, 1], [81, 1, 1.5], [79, 2.5, 1.5]] },
    { ch: [60, 64, 67], mel: [[81, 0, 2], [76, 2, 2]] },
    { ch: [57, 60, 64], mel: [[83, 0, 1], [81, 1, 2], [76, 3, 1]] },
    { ch: [57, 60, 64], mel: [[72, 0, 2], [76, 2, 2]] },
    { ch: [53, 57, 60], mel: [[79, 0, 1], [77, 1, 2], [81, 3, 1]] },
    { ch: [53, 57, 60], mel: [[76, 0, 2], [77, 2, 2]] },
    { ch: [55, 59, 62], mel: [[84, 0, 1.5], [83, 1.5, 1.5], [79, 3, 1]] },
    { ch: [55, 59, 62], mel: [[74, 0, 2], [79, 2, 2]] },
  ];
  const all = [...bars, ...bars];
  const out = new Float32Array(Math.ceil(all.length * 4 * beat * SR) + SR);
  const note = (m, t0, dur, amp) => {
    const f = mf(m), n0 = Math.floor(t0 * SR), len = Math.floor(dur * SR);
    for (let i = 0; i < len && n0 + i < out.length; i++) {
      const t = i / SR, env = Math.exp(-4 * t) * Math.min(1, i / 40);
      out[n0 + i] += amp * env * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t) + 0.2 * Math.sin(6 * Math.PI * f * t));
    }
  };
  all.forEach(({ ch, mel }, b) => {
    const t0 = b * 4 * beat, pat = [ch[0], ch[1], ch[2], ch[1]];
    for (let k = 0; k < 16; k++) note(pat[k % 4], t0 + k * six, six * 1.6, 0.07);
    mel.forEach(([m, p, d]) => note(m, t0 + p * beat, d * beat, 0.3)); // melodía más fuerte que el arpegio
  });
  const r = await analyzeSong(out, SR);
  const names = r.chords.filter((c) => c.chord && c.end - c.start > 1).map((c) => chordName(c.chord));
  assert.deepEqual(names, ['Do', 'Lam', 'Fa', 'Sol', 'Do', 'Lam', 'Fa', 'Sol']);
  assert.ok(r.chords.filter((c) => c.chord).length <= 9, 'sin cambios espurios');
});

test('Do con un La cantado encima sigue siendo Do (con y sin bajo)', async () => {
  const beat = 60 / 94;
  const GTR = { C: [48, 52, 55, 60, 64], Am: [45, 52, 57, 60, 64], G: [43, 47, 50, 55, 59, 67], Dm: [50, 57, 62, 65] };
  const BASS = { C: 36, Am: 33, G: 31, Dm: 38 };
  const song = [['C', [[69, 0, 3], [67, 3, 1]]], ['C', [[72, 0, 1], [69, 1, 3]]], ['Am', [[71, 0, 2], [69, 2, 2]]], ['Am', [[67, 0, 2], [64, 2, 2]]],
    ['Dm', [[69, 0, 2], [65, 2, 2]]], ['G', [[69, 0, 2], [67, 2, 2]]], ['C', [[69, 0, 4]]], ['C', [[67, 0, 2], [64, 2, 2]]]];
  for (const withBass of [true, false]) {
    const all = [...song, ...song];
    const out = new Float32Array(Math.ceil(all.length * 4 * beat * SR) + SR);
    const tone = (m, t0, dur, amp, dec, harm) => {
      const f = mf(m), n0 = Math.floor(t0 * SR), len = Math.floor(dur * SR);
      for (let i = 0; i < len && n0 + i < out.length; i++) {
        const t = i / SR, env = Math.exp(-dec * t) * Math.min(1, i / 60);
        let v = 0; harm.forEach((a, k) => { v += a * Math.sin(2 * Math.PI * f * (k + 1) * t); });
        out[n0 + i] += amp * env * v;
      }
    };
    all.forEach(([ch, voz], b) => {
      const t0 = b * 4 * beat;
      for (let k = 0; k < 8; k++) GTR[ch].forEach((m, j) => tone(m, t0 + k * beat / 2 + j * 0.008, beat / 2, 0.035, 3, [1, 0.5, 0.33, 0.25, 0.2]));
      if (withBass) for (let k = 0; k < 4; k++) tone(BASS[ch] + (k % 2 ? 12 : 0), t0 + k * beat, beat, 0.14, 2, [1, 0.6, 0.3]);
      voz.forEach(([m, p, d]) => tone(m, t0 + p * beat, d * beat, 0.2, 0.6, [1, 0.7, 0.5, 0.3, 0.2, 0.1]));
    });
    const r = await analyzeSong(out, SR);
    const names = r.chords.filter((c) => c.chord && c.end - c.start > 1.5).map((c) => chordName(c.chord).replace(/7$/, ''));
    assert.deepEqual(names, ['Do', 'Lam', 'Rem', 'Sol', 'Do', 'Lam', 'Rem', 'Sol', 'Do'], withBass ? 'con bajo' : 'sin bajo');
  }
});

test('riffs: la raíz que repite el riff manda (Do, no Lam7; Fa, no Rem7)', async () => {
  const e8 = 60 / 110 / 2;
  const RIFFS = {
    power: (r) => [[r, r + 7, r + 12], [r, r + 7, r + 12], [r + 12], [r + 9], [r, r + 7, r + 12], [r + 10], [r + 9], [r + 7]],
    walk: (r) => [[r], [r + 4], [r + 7], [r + 9], [r + 10], [r + 9], [r + 7], [r + 4]],
  };
  const roots = [36, 36, 41, 41, 43, 41, 36, 36]; // Do Do Fa Fa Sol Fa Do Do (graves)
  for (const kind of ['power', 'walk']) {
    const out = new Float32Array(Math.ceil(roots.length * 2 * 8 * e8 * SR) + SR);
    let t = 0;
    const tone = (m, t0, dur) => {
      const f = mf(m), n0 = Math.floor(t0 * SR), len = Math.floor(dur * SR);
      for (let i = 0; i < len && n0 + i < out.length; i++) {
        const tt = i / SR, env = Math.exp(-3 * tt) * Math.min(1, i / 40);
        let v = 0; [1, 0.7, 0.5, 0.35, 0.25, 0.15].forEach((a, k) => { v += a * Math.sin(2 * Math.PI * f * (k + 1) * tt); });
        out[n0 + i] += 0.12 * env * v;
      }
    };
    for (const r of roots) for (let bar = 0; bar < 2; bar++) for (const ns of RIFFS[kind](r)) { ns.forEach((m) => tone(m, t, e8 * 1.1)); t += e8; }
    const res = await analyzeSong(out.subarray(0, Math.floor((t + 0.3) * SR)), SR);
    const long = res.chords.filter((c) => c.chord && c.end - c.start > 2.5).map((c) => chordName(c.chord));
    for (const c of res.chords) {
      if (!c.chord || c.end - c.start < 1.5) continue;
      assert.ok(!['Lam', 'Lam7', 'Rem', 'Rem7'].includes(chordName(c.chord)), `${kind}: ${chordName(c.chord)} en ${c.start.toFixed(1)} s`);
    }
    assert.ok(long.includes('Do') && long.includes('Fa'), kind);
  }
});

test('armadura, acorde central y relativa', async () => {
  const { keySignature, chordName } = await import('../js/chords.js');
  const s = (root, mode, shift = 0) => keySignature({ root, mode }, 'latin', shift);
  assert.deepEqual([s(0, 'major').count, s(0, 'major').accidental], [0, null]);           // Do mayor
  assert.deepEqual(s(7, 'major').notes, ['Fa#']);                                         // Sol mayor
  assert.deepEqual(s(2, 'major').notes, ['Fa#', 'Do#']);                                  // Re mayor
  assert.deepEqual(s(5, 'major').notes, ['Sib']);                                         // Fa mayor
  assert.deepEqual(s(3, 'major').notes, ['Sib', 'Mib', 'Lab']);                           // Mib mayor
  assert.deepEqual(s(9, 'minor').notes, []);                                              // La menor = Do mayor
  assert.deepEqual(s(4, 'minor').notes, ['Fa#']);                                         // Mi menor = Sol mayor
  assert.deepEqual(s(2, 'minor').notes, ['Sib']);                                         // Re menor = Fa mayor
  assert.equal(chordName(s(0, 'major').tonic), 'Do');
  assert.equal(chordName(s(9, 'minor').tonic), 'Lam');
  assert.deepEqual(s(0, 'major').relative, { root: 9, mode: 'minor' });
  assert.deepEqual(s(0, 'major', 2).notes, ['Fa#', 'Do#']);                               // Do +2 = Re mayor
});

test('acordes principales: agrupa matices y ordena por tiempo', async () => {
  const { chordShare, chordName } = await import('../js/chords.js');
  const segs = [
    { start: 0, end: 6, chord: { root: 0, type: 'maj' } }, { start: 6, end: 8, chord: { root: 0, type: '7' } },
    { start: 8, end: 10, chord: { root: 5, type: 'maj' } }, { start: 10, end: 11, chord: null }, { start: 11, end: 12, chord: { root: 9, type: 'm7' } },
  ];
  const sh = chordShare(segs);
  assert.deepEqual(sh.map((x) => chordName(x.chord)), ['Do', 'Fa', 'Lam']);
  assert.ok(Math.abs(sh[0].share - 8 / 11) < 1e-9);
});
