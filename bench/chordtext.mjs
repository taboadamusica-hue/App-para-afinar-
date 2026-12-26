// Lectura y escritura de hojas de acordes en texto:  «0:08 Rem» o «1:02.5 Sol7», una por línea.
// Admite notación latina (Do, Re#, Mib…) e inglesa (C, D#, Eb…). «N» o «-» = sin acorde.
import { CHORD_TYPES, chordName } from '../js/chords.js';

const LATIN = { do: 0, re: 2, mi: 4, fa: 5, sol: 7, la: 9, si: 11 };
const ENGLISH = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const SUFFIX = new Map(Object.entries(CHORD_TYPES).flatMap(([t, d]) => [[d.suffix.latin.toLowerCase(), t], [d.suffix.english.toLowerCase(), t]]));
SUFFIX.set('min', 'min'); SUFFIX.set('-', 'min'); SUFFIX.set('m7b5', 'm7b5'); SUFFIX.set('ø', 'm7b5'); SUFFIX.set('°', 'dim'); SUFFIX.set('°7', 'dim7'); SUFFIX.set('maj', 'maj'); SUFFIX.set('', 'maj');

export function parseChord(txt) {
  const s = txt.trim();
  if (!s || /^(n|n\.c\.?|-|x)$/i.test(s)) return null;
  const m = /^(do|re|mi|fa|sol|la|si|[a-g])([#b♯♭]?)(.*)$/i.exec(s);
  if (!m) throw new Error(`No entiendo el acorde «${txt}»`);
  const base = m[1].toLowerCase();
  let root = (base.length > 1 ? LATIN[base] : ENGLISH[base]);
  if (m[2] === '#' || m[2] === '♯') root++;
  if (m[2] === 'b' || m[2] === '♭') root--;
  const suf = m[3].replace(/\/.*$/, '').replace('♭', 'b').toLowerCase(); // «Do/Mi» → Do
  const type = SUFFIX.get(suf);
  if (!type) throw new Error(`No entiendo el tipo de acorde «${txt}»`);
  return { root: ((root % 12) + 12) % 12, type };
}

const toSec = (t) => { const [m, s] = t.split(':'); return +m * 60 + +s; };
export const fmtTime = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

/** Texto → [{start, end, chord}] (el último acorde dura hasta `duration`). */
export function parseSheet(text, duration) {
  const rows = [];
  for (const line of text.split('\n')) {
    const l = line.replace(/#.*$/, '').trim();
    if (!l) continue;
    const m = /^(\d+:\d+(?:\.\d+)?)\s+(.+)$/.exec(l);
    if (!m) throw new Error(`Línea no válida: «${line}»`);
    rows.push({ start: toSec(m[1]), chord: parseChord(m[2]) });
  }
  return rows.map((r, i) => ({ ...r, end: rows[i + 1]?.start ?? duration }));
}

export function writeSheet(segs, header = []) {
  return [...header.map((h) => `# ${h}`), ...segs.map((s) => `${fmtTime(s.start)}  ${s.chord ? chordName(s.chord) : 'N'}`)].join('\n') + '\n';
}
