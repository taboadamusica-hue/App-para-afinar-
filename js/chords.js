// Reconocimiento de acordes, tonalidad y tempo. Funciones puras (sin DOM).
//
// Método: cromagrama (energía de las 12 notas) → comparación con plantillas de acordes
// (incluyendo armónicos) + bajo → suavizado temporal con Viterbi. Tonalidad con perfiles
// de Krumhansl-Schmuckler. Tempo por autocorrelación de la envolvente de ataques.
import { magnitudeSpectrum } from './fft.js?v=21';

/**
 * Parámetros del reconocimiento, en dos perfiles (ver bench/):
 *  - band: grabaciones con bajista. Ajustado con canciones reales con banda: el bajo y los riffs
 *    ayudan a encontrar la raíz (Do con una melodía en La sigue siendo Do).
 *  - solo: guitarra o piano solos, sin bajo. Ajustado con GuitarSet (360 grabaciones anotadas):
 *    aquí la nota más grave a menudo no es la raíz, así que el bajo apenas pesa.
 * analyzeSong mide cuánta energía hay por debajo de 78 Hz (donde no llega una guitarra) y mezcla
 * los dos perfiles. PARAMS son los valores en uso (los modos en vivo usan el perfil «band»).
 */
export const PROFILES = {
  band: {
    bassBase: 0.08,      // peso mínimo del bajo en la puntuación
    bassConc: 0.2,       // peso extra del bajo cuando una nota domina el grave
    bassChordTone: 0.5,  // fracción del refuerzo si el bajo es otra nota del acorde (inversión)
    keyBonus: 0.045,     // empujón a los acordes de la tonalidad
    switchPenalty: 0.4,  // coste de cambiar de acorde (canciones)
    riffCtx: 1.2,        // segundos a cada lado para decidir la raíz de un riff
    riffBonus: 2.5,      // fuerza de la raíz del riff en el bajo
    lowVoteExp: 4,       // cuánto más votan las notas más graves
    simplifyMargin: 0.025, // margen para quedarse con la triada frente a la cuatriada
    minSegBeats: 1.1,    // duración mínima de un acorde, en pulsos
  },
  solo: {
    bassBase: 0.05, bassConc: 0, bassChordTone: 0, keyBonus: 0.045, switchPenalty: 0.2,
    riffCtx: 1.2, riffBonus: 0, lowVoteExp: 4, simplifyMargin: 0.025, minSegBeats: 1.1,
  },
};
export const PARAMS = { ...PROFILES.band };

/** Fracción de la energía espectral por debajo de 78 Hz (una guitarra no baja de ~82 Hz; un bajo sí). */
export function deepBassShare(peaksPerFrame) {
  let deep = 0, all = 0;
  for (const pk of peaksPerFrame) for (const p of pk) { all += p.m; if (p.f < 78) deep += p.m; }
  return all ? deep / all : 0;
}
/** 0 = sin bajo (perfil solo) … 1 = con bajista (perfil band). GuitarSet ≤ 1,2 %; canciones con banda ≥ 6 %. */
export const bandMix = (share) => Math.min(1, Math.max(0, (share - 0.015) / 0.025));

export const CHORD_TYPES = {
  maj: { iv: [0, 4, 7], suffix: { latin: '', english: '' }, cost: 0 },
  min: { iv: [0, 3, 7], suffix: { latin: 'm', english: 'm' }, cost: 0 },
  '7': { iv: [0, 4, 7, 10], suffix: { latin: '7', english: '7' }, cost: 0.015 },
  m7: { iv: [0, 3, 7, 10], suffix: { latin: 'm7', english: 'm7' }, cost: 0.015 },
  maj7: { iv: [0, 4, 7, 11], suffix: { latin: 'maj7', english: 'maj7' }, cost: 0.015 },
  sus4: { iv: [0, 5, 7], suffix: { latin: 'sus4', english: 'sus4' }, cost: 0.05 },
  sus2: { iv: [0, 2, 7], suffix: { latin: 'sus2', english: 'sus2' }, cost: 0.05 },
  dim: { iv: [0, 3, 6], suffix: { latin: 'dim', english: 'dim' }, cost: 0.03 },
  dim7: { iv: [0, 3, 6, 9], suffix: { latin: 'dim7', english: 'dim7' }, cost: 0.015 },
  m7b5: { iv: [0, 3, 6, 10], suffix: { latin: 'm7♭5', english: 'm7♭5' }, cost: 0.025 },
  aug: { iv: [0, 4, 8], suffix: { latin: 'aug', english: 'aug' }, cost: 0.06 },
  // acordes típicos de riffs: quinta (power chord, sin tercera) y sexta (Do-Mi-Sol-La)
  '5': { iv: [0, 7], suffix: { latin: '5', english: '5' }, cost: 0.05 },
  '6': { iv: [0, 4, 7, 9], suffix: { latin: '6', english: '6' }, cost: 0.02 },
};
const ROOTS = {
  latin: ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si'],
  english: ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'],
};

/** Nombre de un acorde {root, type}; null → "N.C." (sin acorde). */
export function chordName(ch, notation = 'latin', shift = 0) {
  if (!ch) return 'N.C.';
  return ROOTS[notation][(((ch.root + shift) % 12) + 12) % 12] + CHORD_TYPES[ch.type].suffix[notation];
}
export const keyName = (k, notation = 'latin', shift = 0) =>
  `${ROOTS[notation][(((k.root + shift) % 12) + 12) % 12]} ${k.mode === 'major' ? (notation === 'latin' ? 'mayor' : 'major') : (notation === 'latin' ? 'menor' : 'minor')}`;
// Armadura: sostenidos (+) o bemoles (−) de cada tonalidad mayor por su tónica (círculo de quintas)
const MAJOR_SIG = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 };
const SHARP_ORDER = { latin: ['Fa#', 'Do#', 'Sol#', 'Re#', 'La#', 'Mi#', 'Si#'], english: ['F#', 'C#', 'G#', 'D#', 'A#', 'E#', 'B#'] };
const FLAT_ORDER = { latin: ['Sib', 'Mib', 'Lab', 'Reb', 'Solb', 'Dob', 'Fab'], english: ['Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Cb', 'Fb'] };
/**
 * Armadura de una tonalidad {root, mode} (con transposición opcional).
 * @returns {{count:number, accidental:'#'|'b'|null, notes:string[], relative:{root,mode}, tonic:{root,type}}}
 */
export function keySignature(key, notation = 'latin', shift = 0) {
  const root = (((key.root + shift) % 12) + 12) % 12;
  const majorRoot = key.mode === 'major' ? root : (root + 3) % 12; // la menor comparte armadura con su relativa mayor
  const n = MAJOR_SIG[majorRoot];
  const notes = n > 0 ? SHARP_ORDER[notation].slice(0, n) : n < 0 ? FLAT_ORDER[notation].slice(0, -n) : [];
  return {
    count: Math.abs(n), accidental: n > 0 ? '#' : n < 0 ? 'b' : null, notes,
    relative: key.mode === 'major' ? { root: (root + 9) % 12, mode: 'minor' } : { root: (root + 3) % 12, mode: 'major' },
    tonic: { root, type: key.mode === 'major' ? 'maj' : 'min' },
  };
}

/** Acordes que más suenan: [{chord, seconds, share}] ordenado, agrupando matices (Do7 cuenta como Do). */
export function chordShare(segs) {
  const tally = new Map();
  let total = 0;
  for (const sg of segs) {
    if (!sg.chord) continue;
    const d = sg.end - sg.start;
    const fam = { root: sg.chord.root, type: FAMILY[sg.chord.type] === 'm' ? 'min' : FAMILY[sg.chord.type] === 'd' ? 'dim' : FAMILY[sg.chord.type] === 'A' ? 'aug' : 'maj' };
    const k = `${fam.root}:${fam.type}`;
    tally.set(k, { chord: fam, seconds: (tally.get(k)?.seconds || 0) + d });
    total += d;
  }
  return [...tally.values()].map((x) => ({ ...x, share: total ? x.seconds / total : 0 })).sort((a, b) => b.seconds - a.seconds);
}

export const chordNotes = (ch) => CHORD_TYPES[ch.type].iv.map((i) => (ch.root + i) % 12);

// Plantillas: cada nota del acorde aporta también su 3er y 5º armónico (quinta y tercera arriba)
const TEMPLATES = [];
for (let root = 0; root < 12; root++) {
  for (const [type, def] of Object.entries(CHORD_TYPES)) {
    const v = new Float64Array(12);
    for (const iv of def.iv) {
      const pc = (root + iv) % 12;
      v[pc] += 1;
      v[(pc + 7) % 12] += 0.2;
      v[(pc + 4) % 12] += 0.1;
    }
    const n = Math.hypot(...v);
    TEMPLATES.push({ root, type, v: v.map((x) => x / n), cost: def.cost });
  }
}
export const N_STATES = TEMPLATES.length + 1; // + "sin acorde"

/**
 * Picos espectrales entre 50 Hz y 2,2 kHz con su frecuencia afinada por interpolación
 * parabólica (en los graves un bin mide casi un semitono: sin esto el bajo se confunde).
 */
export function spectralPeaks(mags, sampleRate, fftSize) {
  const binHz = sampleRate / fftSize;
  const k0 = Math.max(2, Math.floor(50 / binHz)), k1 = Math.min(mags.length - 2, Math.ceil(2200 / binHz));
  let max = 0;
  for (let k = k0; k <= k1; k++) if (mags[k] > max) max = mags[k];
  const floor = max * 0.02, peaks = [];
  for (let k = k0; k <= k1; k++) {
    const m = mags[k];
    if (m < floor || m <= mags[k - 1] || m < mags[k + 1]) continue;
    const a = Math.log(mags[k - 1] + 1e-12), b = Math.log(m + 1e-12), c = Math.log(mags[k + 1] + 1e-12);
    const den = a - 2 * b + c;
    const off = den < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den)) : 0;
    peaks.push({ f: (k + off) * binHz, m });
  }
  return peaks;
}

/** Desviación de afinación (en cents, −50..50) de un conjunto de picos: media circular ponderada. */
export function tuningOf(peaks, acc = { x: 0, y: 0 }) {
  for (const { f, m } of peaks) {
    const midi = 69 + 12 * Math.log2(f / 440);
    const ang = 2 * Math.PI * (midi - Math.round(midi));
    acc.x += m * Math.cos(ang);
    acc.y += m * Math.sin(ang);
  }
  return acc;
}
export const tuningCents = (acc) => (acc.x || acc.y ? (Math.atan2(acc.y, acc.x) / (2 * Math.PI)) * 100 : 0);

/** Cromagrama a partir de picos, corrigiendo la afinación (cents) de la grabación. */
// Peso por registro: el subgrave (<70 Hz) es más retumbe que nota, y lo muy agudo
// (>1400 Hz) suele ser brillo o melodía, que no deben decidir el acorde.
const bandWeight = (f) => (f < 70 ? 0.4 : f > 1400 ? 0.7 : 1);

export function chromaFromPeaks(peaks, tuning = 0) {
  const chroma = new Float64Array(12), bass = new Float64Array(12);
  let energy = 0, maxM = 0;
  for (const { m } of peaks) if (m > maxM) maxM = m;
  // nota más grave con cierta presencia: en arpegios y sin bajo suele ser la raíz
  // Una nota real trae armónicos (2f o 3f); los picos sueltos de los cortes entre notas, no.
  // Y un fundamental real no es mucho más débil que su armónico: si lo es, es un pico fantasma
  // una octava por debajo de una nota real (error de octava).
  const realNote = (f0, m0) => peaks.some(({ f, m }) => m >= 0.02 * maxM && m0 >= 0.3 * m
    && (Math.abs(f / (2 * f0) - 1) < 0.03 || Math.abs(f / (3 * f0) - 1) < 0.03));
  let fLow = Infinity;
  // por debajo de 60 Hz la resolución no da y aparecen golpes de ataque: las notas más graves
  // del bajo se reconocen igualmente por su octava (misma nota)
  for (const { f, m } of peaks) if (f >= 60 && m >= 0.05 * maxM && f < fLow && realNote(f, m)) fLow = f;
  for (const { f, m } of peaks) {
    const midi = 69 + 12 * Math.log2(f / 440) - tuning / 100;
    const pc = ((Math.round(midi) % 12) + 12) % 12;
    const w = Math.sqrt(m);
    energy += m * m;
    if (f < 1800) chroma[pc] += w * bandWeight(f);
    // la nota más grave cuenta doble; el resto del grave, algo menos
    if (fLow < 600 && f <= fLow * 1.12) bass[pc] += 2 * w;
    else if (f < 260) bass[pc] += 0.6 * w;
  }
  const lowPc = fLow < 600 ? ((Math.round(69 + 12 * Math.log2(fLow / 440) - tuning / 100) % 12) + 12) % 12 : -1;
  return { chroma, bass, energy, lowF: fLow < 600 ? fLow : Infinity, lowPc };
}

/** Cromagrama de un espectro de magnitudes lineales. Devuelve {chroma, bass, energy, peaks}. */
export function chromaFromMagnitudes(mags, sampleRate, fftSize, tuning = 0) {
  const peaks = spectralPeaks(mags, sampleRate, fftSize);
  return { ...chromaFromPeaks(peaks, tuning), peaks };
}

/** Cromagrama desde dB (AnalyserNode.getFloatFrequencyData). */
export function chromaFromDb(db, sampleRate, tuning = 0) {
  const mags = new Float32Array(db.length);
  for (let i = 0; i < db.length; i++) mags[i] = Math.pow(10, db[i] / 20);
  return chromaFromMagnitudes(mags, sampleRate, db.length * 2, tuning);
}

const norm = (v) => { const n = Math.hypot(...v); return n > 0 ? v.map((x) => x / n) : v; };

// Acordes propios de cada tonalidad (grado → tipos que encajan)
const DIATONIC = {
  major: { 0: ['maj', 'maj7', 'sus2', 'sus4', '5', '6', '7'], 2: ['min', 'm7', '5'], 4: ['min', 'm7', '5'], 5: ['maj', 'maj7', 'sus2', '5', '6', '7'], 7: ['maj', '7', 'sus4', '5', '6'], 9: ['min', 'm7', '5'], 11: ['dim', 'm7b5', 'dim7'] },
  minor: { 0: ['min', 'm7', '5'], 2: ['dim', 'm7b5'], 3: ['maj', 'maj7', '5'], 5: ['min', 'm7', '5'], 7: ['min', 'maj', '7', '5'], 8: ['maj', 'maj7', '5'], 10: ['maj', '7', '5'], 11: ['dim', 'dim7'] },
};
/** ¿El acorde pertenece a la tonalidad {root, mode}? */
export function inKey(ch, key) {
  if (!ch || !key) return false;
  const degree = (ch.root - key.root + 12) % 12;
  return !!DIATONIC[key.mode]?.[degree]?.includes(ch.type);
}

/**
 * Puntuaciones de todos los acordes para un frame (coseno + refuerzo del bajo).
 * Con `key`, los acordes de la tonalidad reciben un pequeño empujón (como un músico de oído).
 */
export function chordScores({ chroma, bass }, key = null, keyBonus = PARAMS.keyBonus) {
  const c = norm(chroma), b = norm(bass);
  const bSum = b.reduce((s, x) => s + x, 0);
  // Peso del bajo según lo claro que suene: si una nota domina el grave, decide la raíz.
  // Así un La cantado sobre un Do (La-Do-Mi-Sol, idéntico a Lam7) no gana al Do si el bajo hace Do.
  const conc = bSum > 0 ? Math.max(...b) / bSum : 0;
  const bassW = PARAMS.bassBase + PARAMS.bassConc * conc;
  return TEMPLATES.map((t) => {
    let s = 0;
    for (let i = 0; i < 12; i++) s += c[i] * t.v[i];
    // El bajo refuerza la raíz y, a medias, cualquier otra nota del acorde (inversiones):
    // un Fa con Do en el bajo (Fa/Do) puede ganar a Do si arriba suena Fa-La-Do.
    let bassBoost = 0;
    if (bSum > 0) {
      bassBoost = b[t.root];
      for (const iv of CHORD_TYPES[t.type].iv) if (iv !== 0) bassBoost += PARAMS.bassChordTone * b[(t.root + iv) % 12];
      bassBoost *= bassW;
    }
    // Los disminuidos son cromáticos de paso (llevan a un acorde medio tono arriba):
    // reciben medio empujón aunque no sean de la tonalidad, para no perder siempre.
    const keyBoost = !key ? 0 : inKey(t, key) ? keyBonus : t.type === 'dim7' || t.type === 'dim' ? keyBonus * 0.6 : 0;
    return s + bassBoost + keyBoost - t.cost;
  });
}

/** Mejor acorde de un frame (para el modo en vivo). */
export function bestChord(frame, key = null) {
  const sc = chordScores(frame, key);
  let k = 0;
  for (let i = 1; i < sc.length; i++) if (sc[i] > sc[k]) k = i;
  return { root: TEMPLATES[k].root, type: TEMPLATES[k].type, score: sc[k], scores: sc };
}

const TYPE_ORDER = Object.keys(CHORD_TYPES); // ojo: JS pone '7' (clave numérica) la primera
/** Posición de {root, type} en el vector de puntuaciones de chordScores. */
export const templateIndex = (root, type) => root * TYPE_ORDER.length + TYPE_ORDER.indexOf(type);

/**
 * Seguidor de acordes en vivo (Viterbi «en línea»): acumula evidencia y solo cambia de acorde
 * cuando el nuevo gana con claridad durante un rato; un cambio muy claro pasa enseguida.
 * Además, cada acorde se mantiene al menos `minHold` segundos.
 */
export class ChordTracker {
  constructor({ sharpness = 40, switchCost = 9, minHold = 0.6, decide = 0.6 } = {}) {
    // decide: ventaja acumulada (fracción de switchCost) que necesita un acorde para desbancar al actual
    Object.assign(this, { sharpness, switchCost, minHold, decide });
    this.reset();
  }
  reset() { this.alpha = null; this.current = null; this.since = -Infinity; this.start = null; }
  /** scores: puntuaciones de chordScores. Devuelve {chord, changed, runnerUp, margin}. */
  update(scores, t) {
    const n = scores.length;
    if (!this.alpha) this.alpha = new Float64Array(n);
    let bestPrev = 0;
    for (let i = 1; i < n; i++) if (this.alpha[i] > this.alpha[bestPrev]) bestPrev = i;
    const jump = this.alpha[bestPrev] - this.switchCost;
    let top = 0, second = -1;
    for (let i = 0; i < n; i++) {
      this.alpha[i] = Math.max(this.alpha[i], jump) + this.sharpness * scores[i];
    }
    for (let i = 1; i < n; i++) if (this.alpha[i] > this.alpha[top]) top = i;
    for (let i = 0; i < n; i++) if (i !== top && (second < 0 || this.alpha[i] > this.alpha[second])) second = i;
    const mx = this.alpha[top];
    for (let i = 0; i < n; i++) this.alpha[i] = Math.max(this.alpha[i] - mx, -60); // normalizar
    let changed = false;
    if (this.start === null) this.start = t;
    const tpl0 = (i) => ({ root: TEMPLATES[i].root, type: TEMPLATES[i].type });
    // al empezar, esperar un poco de evidencia antes de mostrar el primer acorde
    if (this.current === null && t - this.start < this.minHold * 0.6) {
      return { chord: null, changed: false, runnerUp: tpl0(second), margin: 0 };
    }
    const lead = this.current === null ? Infinity : this.alpha[top] - this.alpha[this.current];
    if (this.current === null || (top !== this.current && t - this.since >= this.minHold && lead >= this.decide * this.switchCost)) {
      changed = this.current !== top;
      this.current = top;
      this.since = t;
    }
    const tpl = (i) => ({ root: TEMPLATES[i].root, type: TEMPLATES[i].type });
    const rival = top === this.current ? second : top;
    return { chord: tpl(this.current), changed, runnerUp: tpl(rival), margin: (this.alpha[this.current] - this.alpha[rival]) / this.sharpness };
  }
}
const SIMPLER = { '7': 'maj', maj7: 'maj', m7: 'min', '6': 'maj', '5': 'maj' };
/**
 * Si el mejor acorde es una cuatriada y su triada puntúa casi igual, devuelve la triada.
 * Evita «séptimas fantasma» en los cambios de acorde, cuando aún suena el anterior.
 */
export function preferSimple(best, margin = 0.03) {
  const simple = SIMPLER[best.type];
  if (!simple || !best.scores) return best;
  const sc = best.scores[best.root * TYPE_ORDER.length + TYPE_ORDER.indexOf(simple)];
  return sc >= best.score - margin ? { ...best, type: simple, score: sc } : best;
}

/**
 * Secuencia de acordes suavizada con Viterbi.
 * @param frames [{chroma,bass,energy}]  @param hop segundos por frame
 * @returns [{start,end,chord:{root,type}|null}]
 */
export function decodeChords(frames, hop, { switchPenalty = 0.9, sharpness = 14, silence = null, key = null, families = false } = {}) {
  if (!frames.length) return [];
  const energies = frames.map((f) => f.energy).sort((a, b) => a - b);
  const silenceThr = silence ?? Math.max(1e-9, energies[Math.floor(energies.length * 0.5)] * 0.02);
  // Con `families`, se decide primero el acorde (raíz + familia: Do, Do7, Do6… son «Do») y
  // después, con el tramo entero, el matiz. Así las variantes no compiten entre sí.
  const NS = families ? 12 * FAM_LIST.length : TEMPLATES.length;
  const S = NS + 1, NC = S - 1, T = frames.length;
  const back = new Uint16Array(T * S);
  let prev = new Float64Array(S);
  for (let t = 0; t < T; t++) {
    const quiet = frames[t].energy < silenceThr;
    const sc = quiet ? null : chordScores(frames[t], key);
    const emit = new Float64Array(S);
    if (families && !quiet) {
      emit.fill(-Infinity, 0, NS);
      for (let k = 0; k < TEMPLATES.length; k++) {
        const { root, type } = TEMPLATES[k];
        const st = familyState(root, type);
        if (sc[k] * sharpness > emit[st]) emit[st] = sc[k] * sharpness;
        // sin tercera (sus2, sus4, quinta) no es ni mayor ni menor: también vale para la familia menor
        if (NO_THIRD.has(type)) {
          const sm = root * FAM_LIST.length + 1;
          if (sc[k] * sharpness > emit[sm]) emit[sm] = sc[k] * sharpness;
        }
      }
    } else for (let s = 0; s < NS; s++) emit[s] = quiet ? -6 : sharpness * sc[s];
    emit[NC] = quiet ? 0 : sharpness * 0.55;
    if (t === 0) { prev = emit; continue; }
    // mejor estado anterior (para transiciones con cambio)
    let bestPrev = 0;
    for (let s = 1; s < S; s++) if (prev[s] > prev[bestPrev]) bestPrev = s;
    const cur = new Float64Array(S);
    for (let s = 0; s < S; s++) {
      const stay = prev[s], move = prev[bestPrev] - switchPenalty * sharpness * 0.4;
      if (stay >= move || bestPrev === s) { cur[s] = stay + emit[s]; back[t * S + s] = s; }
      else { cur[s] = move + emit[s]; back[t * S + s] = bestPrev; }
    }
    prev = cur;
  }
  let s = 0;
  for (let i = 1; i < S; i++) if (prev[i] > prev[s]) s = i;
  const path = new Uint16Array(T);
  for (let t = T - 1; t >= 0; t--) { path[t] = s; s = back[t * S + s]; }

  const segs = [];
  for (let t = 0; t < T; t++) {
    const st = path[t];
    const chord = st === NC ? null : families ? { root: Math.floor(st / FAM_LIST.length), fam: FAM_LIST[st % FAM_LIST.length] } : { root: TEMPLATES[st].root, type: TEMPLATES[st].type };
    const last = segs[segs.length - 1];
    const same = families ? (last && ((last.chord === null && chord === null) || (last.chord && chord && last.chord.root === chord.root && last.chord.fam === chord.fam))) : last && sameChord(last.chord, chord);
    if (same) { last.end = (t + 1) * hop; last.t1 = t + 1; }
    else segs.push({ start: t * hop, end: (t + 1) * hop, chord, t0: t, t1: t + 1 });
  }
  if (!families) return mergeShort(segs.map(({ t0, t1, ...sg }) => sg), 0.35);
  // matiz de cada tramo: el tipo de la familia que mejor encaja con todas sus notas
  return segs.map(({ t0, t1, ...sg }) => {
    if (!sg.chord) return sg;
    const chroma = new Float64Array(12), bass = new Float64Array(12);
    for (let t = t0; t < t1; t++) for (let k = 0; k < 12; k++) { chroma[k] += frames[t].chroma[k]; bass[k] += frames[t].bass[k]; }
    const sc = chordScores({ chroma, bass }, key);
    let bestType = null, bestSc = -Infinity;
    for (const type of TYPE_ORDER) {
      if (FAMILY[type] !== sg.chord.fam) continue;
      const v = sc[templateIndex(sg.chord.root, type)];
      if (v > bestSc) { bestSc = v; bestType = type; }
    }
    return { ...sg, chord: { root: sg.chord.root, type: bestType } };
  });
}

// Familias: mismo acorde con distinto «matiz» (séptima, suspensión…)
const FAMILY = { maj: 'M', '7': 'M', maj7: 'M', sus2: 'M', sus4: 'M', '5': 'M', '6': 'M', aug: 'A', min: 'm', m7: 'm', dim: 'd', dim7: 'd', m7b5: 'd' };
const FAM_LIST = ['M', 'm', 'd', 'A'];
const NO_THIRD = new Set(['sus2', 'sus4', '5']);
const familyState = (root, type) => root * FAM_LIST.length + FAM_LIST.indexOf(FAMILY[type]);
/** ¿Son el mismo acorde salvo el matiz? (Lam y Lam7, Sol y Sol7, Sidim y Sidim7…) */
export const sameFamily = (a, b) => !!a && !!b && a.root === b.root && FAMILY[a.type] === FAMILY[b.type];

export const sameChord = (a, b) => (a === null && b === null) || (a && b && a.root === b.root && a.type === b.type);

function mergeShort(segs, minDur) {
  const out = [];
  for (const s of segs) {
    const last = out[out.length - 1];
    if (last && (s.end - s.start < minDur || sameChord(last.chord, s.chord))) last.end = s.end;
    else out.push({ ...s });
  }
  return out;
}

// Perfiles de Krumhansl-Kessler
const KK_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KK_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
function corr(a, b) {
  const ma = a.reduce((s, x) => s + x, 0) / 12, mb = b.reduce((s, x) => s + x, 0) / 12;
  let n = 0, da = 0, db = 0;
  for (let i = 0; i < 12; i++) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2; }
  return n / Math.sqrt(da * db || 1);
}
/** Tonalidad a partir de un cromagrama acumulado. */
export function detectKey(chroma) {
  let best = null;
  for (let r = 0; r < 12; r++) {
    for (const [mode, prof] of [['major', KK_MAJOR], ['minor', KK_MINOR]]) {
      const rot = Array.from({ length: 12 }, (_, i) => prof[(i - r + 12) % 12]);
      const c = corr(Array.from(chroma), rot);
      if (!best || c > best.score) best = { root: r, mode, score: c };
    }
  }
  return best;
}

/**
 * Afina la tonalidad con los acordes encontrados (como haría un músico): gana la tonalidad
 * en la que encaja más tiempo de acordes, con un extra para su acorde de tónica y para el
 * último acorde. El cromagrama solo desempata.
 * @param segs [{start,end,chord}]  @param chromaKey resultado de detectKey
 */
export function keyFromChords(segs, chromaKey = null) {
  const total = segs.reduce((t, s) => t + (s.chord ? s.end - s.start : 0), 0);
  if (total < 4) return chromaKey;
  const last = [...segs].reverse().find((s) => s.chord)?.chord;
  const first = segs.find((s) => s.chord)?.chord;
  let best = null;
  for (let root = 0; root < 12; root++) {
    for (const mode of ['major', 'minor']) {
      const k = { root, mode };
      const tonic = { root, type: mode === 'major' ? 'maj' : 'min' };
      let sc = 0;
      for (const s of segs) {
        if (!s.chord) continue;
        const d = s.end - s.start;
        if (inKey(s.chord, k)) sc += d;
        if (s.chord.root === root && (s.chord.type === tonic.type || (mode === 'major' ? ['maj7', 'sus2', 'sus4'] : ['m7']).includes(s.chord.type))) sc += 0.5 * d;
        // séptima de dominante (V7): apunta a su tónica, la pista más fuerte de la tonalidad
        if (s.chord.type === '7' && (s.chord.root - root + 12) % 12 === 7) sc += 0.5 * d;
      }
      sc /= total;
      if (last && last.root === root && inKey(last, k) && (last.type === tonic.type || last.type === 'maj7' || last.type === 'm7')) sc += 0.08;
      // las canciones suelen empezar en la tónica
      if (first && first.root === root && sameFamily(first, tonic)) sc += 0.08;
      if (chromaKey && chromaKey.root === root && chromaKey.mode === mode) sc += 0.05;
      if (!best || sc > best.score) best = { root, mode, score: sc };
    }
  }
  return best;
}

/** Tempo (BPM) y pulsos a partir de una envolvente de ataques muestreada cada `hop` s. */
export function estimateTempo(onset, hop) {
  const n = onset.length;
  if (n < 50) return null;
  const mean = onset.reduce((s, x) => s + x, 0) / n;
  const o = onset.map((x) => x - mean);
  // Autocorrelación de la envolvente de ataques hasta 4 pulsos de 60 BPM
  const maxLag = Math.min(n - 1, Math.ceil(4 / hop) + 2), acf = new Float64Array(maxLag + 1);
  for (let L = 1; L <= maxLag; L++) {
    let s = 0;
    for (let i = 0; i + L < n; i++) s += o[i] * o[i + L];
    acf[L] = s / (n - L);
  }
  const A = (lag) => { const f = Math.floor(lag), w = lag - f; return f + 1 <= maxLag ? acf[f] * (1 - w) + acf[f + 1] * w : 0; };
  const peak = (lag) => Math.max(A(lag - 1), A(lag), A(lag + 1));
  // Un pulso de verdad se repite a 1, 2, 3 y 4 pulsos y suele tener subdivisión a medio pulso;
  // así se evita confundirlo con 2/3 o 3/2 del tempo (ajustado con GuitarSet: 60 % → 77 % de tempos exactos).
  let best = null;
  for (let bpm = 60; bpm <= 200; bpm += 0.5) {
    const lag = 60 / bpm / hop;
    let s = peak(lag) + peak(2 * lag) + peak(3 * lag) + peak(4 * lag) + peak(lag / 2);
    s *= Math.exp(-0.5 * (Math.log2(bpm / 120) / 0.5) ** 2); // tempos habituales
    if (!best || s > best.s) best = { bpm, s };
  }
  // fase: desplazamiento que más energía de ataque recoge
  const period = 60 / best.bpm / hop;
  let bestPhase = 0, bestSum = -Infinity;
  for (let ph = 0; ph < period; ph += 0.5) {
    let sum = 0;
    for (let x = ph; x < n; x += period) sum += onset[Math.round(x)] || 0;
    if (sum > bestSum) { bestSum = sum; bestPhase = ph; }
  }
  const beats = [];
  for (let x = bestPhase; x < n; x += period) beats.push(x * hop);
  return { bpm: Math.round(best.bpm), beats };
}

/** Une los tramos más cortos que `minDur` al vecino más largo (y fusiona acordes iguales contiguos). */
export function mergeShortSegments(segs, minDur) {
  let out = segs.map((sg) => ({ ...sg }));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const sg = out[i];
      if (sg.end - sg.start >= minDur || out.length < 2) continue;
      const prev = out[i - 1], next = out[i + 1];
      const into = !prev ? next : !next ? prev : (prev.end - prev.start >= next.end - next.start ? prev : next);
      if (into === prev) prev.end = sg.end; else next.start = sg.start;
      out.splice(i, 1);
      changed = true;
      break;
    }
    // acordes iguales seguidos: uno solo
    for (let i = 1; i < out.length; i++) {
      if (sameChord(out[i - 1].chord, out[i].chord)) { out[i - 1].end = out[i].end; out.splice(i, 1); i--; changed = true; }
    }
  }
  return out;
}

/**
 * Revisa cada tramo entero: si es una cuatriada (7, maj7, m7) y su triada encaja casi igual
 * con todas las notas del tramo, se queda la triada. Una nota de la melodía que coincide con
 * la séptima (un Do cantado sobre Rem) no convierte el acorde en Rem7; una séptima que suena
 * en todo el acorde, sí.
 */
export function simplifySegments(segs, frames, hop, key = null, margin = PARAMS.simplifyMargin) {
  return segs.map((sg) => {
    if (!sg.chord || !SIMPLER[sg.chord.type]) return sg;
    const [agg] = groupFrames(frames, hop, [sg.start, sg.end]);
    const sc = chordScores(agg, key);
    let simple = SIMPLER[sg.chord.type];
    // una quinta (power chord) no dice si es mayor o menor: la que encaje en la tonalidad
    if (sg.chord.type === '5' && key && !inKey({ root: sg.chord.root, type: 'maj' }, key) && inKey({ root: sg.chord.root, type: 'min' }, key)) simple = 'min';
    if (sg.chord.type === '5' || sg.chord.type === '6') return { ...sg, chord: { ...sg.chord, type: simple } }; // en cancionero: Do
    const full = sc[templateIndex(sg.chord.root, sg.chord.type)], tri = sc[templateIndex(sg.chord.root, simple)];
    return tri >= full - margin ? { ...sg, chord: { ...sg.chord, type: simple } } : sg;
  });
}

/** Límites de los tramos de análisis: los pulsos (subdivididos si son lentos) o cada 0,5 s. */
export function beatBounds(beats, duration) {
  let b = beats && beats.length >= 4 ? [...beats] : null;
  if (b) {
    const period = b[1] - b[0];
    if (period > 0.9) { const half = []; for (const t of b) half.push(t, t + period / 2); b = half; } // tempos muy lentos
    while (b[0] - (b[1] - b[0]) > 0) b.unshift(b[0] - (b[1] - b[0]));
    b = [0, ...b.filter((t) => t > 0.05 && t < duration)];
  } else {
    b = [];
    for (let t = 0; t < duration; t += 0.5) b.push(t);
  }
  if (duration - b[b.length - 1] > 0.05) b.push(duration);
  return b;
}

/**
 * Suma los cromagramas de los tramos [bounds[i], bounds[i+1]) (frames separados `hop` s).
 * Además busca la nota más grave de cada tramo y la de su contexto (`ctx` tramos a cada lado):
 * en un riff de notas sueltas cada pulso tiene una nota grave distinta, pero el riff siempre
 * vuelve a la misma nota más grave, que es la raíz que oye un músico.
 */
export function groupFrames(frames, hop, bounds, ctxSeconds = PARAMS.riffCtx) {
  const out = [];
  for (let i = 0; i < bounds.length - 1; i++) {
    const chroma = new Float64Array(12), bass = new Float64Array(12);
    let energy = 0, n = 0;
    const lows = [];
    const f0 = Math.floor(bounds[i] / hop), f1 = Math.max(f0 + 1, Math.floor(bounds[i + 1] / hop));
    for (let f = f0; f < f1 && f < frames.length; f++) {
      const fr = frames[f];
      for (let k = 0; k < 12; k++) { chroma[k] += fr.chroma[k]; bass[k] += fr.bass[k]; }
      energy += fr.energy; n++;
      if (Number.isFinite(fr.lowF)) lows.push(fr);
    }
    // votos de este tramo para la raíz: cada instante vota por su nota más grave,
    // y las notas más graves votan con más fuerza
    const votes = new Float64Array(12);
    for (const fr of lows) votes[fr.lowPc] += (60 / fr.lowF) ** PARAMS.lowVoteExp;
    let lowPc = -1, best = 0;
    for (let k = 0; k < 12; k++) if (votes[k] > best) { best = votes[k]; lowPc = k; }
    out.push({ chroma, bass, energy: n ? energy / n : 0, votes, lowPc });
  }
  for (let i = 0; i < out.length; i++) {
    const mid = (bounds[i] + bounds[i + 1]) / 2;
    const tally = new Float64Array(12);
    for (let j = 0; j < out.length; j++) {
      const mj = (bounds[j] + bounds[j + 1]) / 2;
      if (Math.abs(mj - mid) > ctxSeconds) continue;
      // el tramo propio pesa algo más que los vecinos (evita arrastrar la raíz del acorde anterior)
      const w = j === i ? 1.5 : 1;
      for (let k = 0; k < 12; k++) tally[k] += w * out[j].votes[k];
    }
    let pc = -1, best = 0;
    for (let k = 0; k < 12; k++) if (tally[k] > best) { best = tally[k]; pc = k; }
    if (pc >= 0) {
      const g = out[i].bass, mx = Math.max(...g, 1e-9);
      g[pc] += PARAMS.riffBonus * mx;
    }
  }
  return out;
}

/** Ajusta los cambios de acorde al pulso más cercano (si está a menos de un tercio de pulso). */
export function snapToBeats(segs, beats) {
  if (!beats || beats.length < 2) return segs;
  const period = beats[1] - beats[0];
  const snap = (t) => {
    let lo = 0, hi = beats.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (beats[mid] < t) lo = mid; else hi = mid; }
    const b = Math.abs(beats[lo] - t) < Math.abs(beats[hi] - t) ? beats[lo] : beats[hi];
    return Math.abs(b - t) < period / 3 ? b : t;
  };
  const out = segs.map((s, i) => ({ ...s, start: i === 0 ? s.start : snap(s.start) }));
  for (let i = 0; i < out.length - 1; i++) out[i].end = out[i + 1].start;
  return out.filter((s) => s.end - s.start > 0.05);
}

/**
 * Analiza un audio completo (mono). Asíncrono por tramos para no bloquear la interfaz.
 * @param {Float32Array} x  @param {number} sr
 * @param {(p:number)=>void} [onProgress]
 */
/** Versión del análisis de canciones: si sube, las canciones guardadas ofrecen volver a analizarse. */
export const ANALYSIS_VERSION = 6;

export async function analyzeSong(x, sr, onProgress = () => {}) {
  return chordsFromFeatures(await songFeatures(x, sr, onProgress));
}

/** Fase 1 (cara, una vez por canción): picos espectrales, afinación y envolvente de ataques. */
export async function songFeatures(x, sr, onProgress = () => {}) {
  const N = sr > 30000 ? 8192 : 4096, hop = N / 2;
  const total = Math.max(1, Math.floor((x.length - N) / hop));
  const mags = new Float32Array(N / 2);
  // envolvente de ataques (flujo de energía en tramos de 512 muestras)
  const oh = 512, onset = [];
  let prevE = 0;
  for (let i = 0; i + oh <= x.length; i += oh) {
    let e = 0;
    for (let j = 0; j < oh; j++) e += x[i + j] * x[i + j];
    const le = Math.log1p(1000 * e);
    onset.push(Math.max(0, le - prevE));
    prevE = le;
  }
  const peaksPerFrame = [];
  const tuneAcc = { x: 0, y: 0 };
  for (let f = 0; f < total; f++) {
    magnitudeSpectrum(x, f * hop, N, mags);
    const pk = spectralPeaks(mags, sr, N);
    peaksPerFrame.push(pk);
    tuningOf(pk, tuneAcc);
    if (f % 40 === 0) { onProgress((0.9 * f) / total); await new Promise((r) => setTimeout(r, 0)); }
  }
  onProgress(1);
  return { peaksPerFrame, tuning: tuningCents(tuneAcc), onset, onsetHop: oh / sr, hopS: hop / sr, duration: x.length / sr };
}

/** Fase 2 (barata, depende de PARAMS): de los rasgos a los acordes, la tonalidad y el tempo. */
export function chordsFromFeatures(feat) {
  const w = bandMix(deepBassShare(feat.peaksPerFrame));
  for (const k of Object.keys(PROFILES.band)) PARAMS[k] = PROFILES.solo[k] + w * (PROFILES.band[k] - PROFILES.solo[k]);
  try {
    return { ...decodeFeatures(feat), band: Math.round(w * 100) / 100 };
  } finally {
    Object.assign(PARAMS, PROFILES.band); // los modos en vivo siguen con el perfil de banda
  }
}

function decodeFeatures({ peaksPerFrame, tuning, onset, onsetHop, hopS, duration, noteFrames, noteHop }) {
  // noteFrames: cromas ya calculados por otro detector de notas (p. ej. una red neuronal), con su paso
  let frames = noteFrames;
  if (frames) hopS = noteHop;
  else frames = peaksPerFrame.map((pk) => chromaFromPeaks(pk, tuning));
  const keyChroma = new Float64Array(12);
  for (const fr of frames) for (let i = 0; i < 12; i++) keyChroma[i] += fr.chroma[i];
  const tempo = estimateTempo(onset, onsetHop);
  // Decidir por pulsos: se suman las notas de cada pulso (un arpegio cuenta como acorde,
  // una nota de paso pesa poco). Sin pulso fiable, ventanas de medio segundo.
  const bounds = beatBounds(tempo?.beats, duration);
  const beatFrames = groupFrames(frames, hopS, bounds);
  const decode = (key) => decodeChords(beatFrames, 1, { key, switchPenalty: PARAMS.switchPenalty, families: true })
    .map((sg) => ({ start: bounds[sg.start], end: bounds[Math.min(bounds.length - 1, sg.end)], chord: sg.chord }));
  // tonalidad por cromagrama → acordes → tonalidad afinada con los acordes → acordes otra vez
  let key = detectKey(keyChroma);
  let chords = decode(key);
  const refined = keyFromChords(chords, key);
  if (refined && (refined.root !== key.root || refined.mode !== key.mode)) {
    key = refined;
    chords = decode(key);
  }
  chords = simplifySegments(chords, frames, hopS, key);
  // un acorde de menos de un pulso entre dos cambios suele ser el roce de la transición
  const beatLen = tempo ? 60 / tempo.bpm : 0.5;
  chords = mergeShortSegments(chords, Math.max(0.6, beatLen * PARAMS.minSegBeats));
  return { version: ANALYSIS_VERSION, duration, chords, key, tuning: Math.round(tuning), bpm: tempo?.bpm ?? null, beats: tempo?.beats ?? [] };
}
