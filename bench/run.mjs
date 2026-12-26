// Prueba de precisión: analiza cada audio de bench/audio/ (MP3/M4A/WAV, se convierten con ffmpeg)
// y, si existe su hoja correcta en bench/annotations/<nombre>.txt, mide el acierto.
// Siempre deja el resultado del motor en bench/drafts/<nombre>.txt (borrador para corregir).
// Uso: node bench/run.mjs [filtro]
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { analyzeSong, keyName } from '../js/chords.js';
import { parseSheet, writeSheet } from './chordtext.mjs';
import { score } from './score.mjs';

const SR = 24000; // como la app con audio de 48 kHz
const filter = process.argv[2]?.toLowerCase();
mkdirSync('bench/drafts', { recursive: true });
const files = readdirSync('bench/audio').filter((f) => /\.(mp3|m4a|wav|aac|flac|ogg)$/i.test(f) && (!filter || f.toLowerCase().includes(filter)));
const rows = [];
for (const f of files) {
  const name = f.replace(/\.[^.]+$/, '');
  const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', `bench/audio/${f}`, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 });
  const x = new Float32Array(pcm.buffer, pcm.byteOffset, pcm.length / 4);
  const t0 = Date.now();
  const r = await analyzeSong(x, SR);
  const secs = (Date.now() - t0) / 1000;
  writeFileSync(`bench/drafts/${name}.txt`, writeSheet(r.chords, [name, `Tonalidad estimada: ${keyName(r.key)} · ${r.bpm ?? '?'} BPM · afinación ${r.tuning} cents`]));
  const ann = `bench/annotations/${name}.txt`;
  const sc = existsSync(ann) ? score(parseSheet(readFileSync(ann, 'utf8'), r.duration), r.chords, r.duration) : null;
  rows.push({ name, key: keyName(r.key), bpm: r.bpm, secs, sc });
  console.log(`${name.slice(0, 48).padEnd(48)} ${keyName(r.key).padEnd(12)} ${String(r.bpm).padStart(4)} BPM  ${secs.toFixed(1)} s` + (sc ? `  raíz ${(sc.root * 100).toFixed(0)}%  mayor/menor ${(sc.majmin * 100).toFixed(0)}%  exacto ${(sc.exact * 100).toFixed(0)}%` : '  (sin hoja correcta)'));
}
const scored = rows.filter((r) => r.sc);
if (scored.length) {
  const w = scored.reduce((a, r) => a + r.sc.seconds, 0), avg = (k) => scored.reduce((a, r) => a + r.sc[k] * r.sc.seconds, 0) / w;
  console.log(`\nMEDIA (${scored.length} canciones): raíz ${(avg('root') * 100).toFixed(1)}%  mayor/menor ${(avg('majmin') * 100).toFixed(1)}%  exacto ${(avg('exact') * 100).toFixed(1)}%`);
}
