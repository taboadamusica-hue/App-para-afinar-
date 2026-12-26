import test from 'node:test';
import assert from 'node:assert/strict';
import { parseChord, parseSheet, writeSheet } from '../bench/chordtext.mjs';
import { score } from '../bench/score.mjs';

test('lee acordes en notación latina e inglesa', () => {
  const c = (s) => parseChord(s);
  assert.deepEqual(c('Do'), { root: 0, type: 'maj' });
  assert.deepEqual(c('Lam'), { root: 9, type: 'min' });
  assert.deepEqual(c('Sol7'), { root: 7, type: '7' });
  assert.deepEqual(c('Fa#m7'), { root: 6, type: 'm7' });
  assert.deepEqual(c('Mibmaj7'), { root: 3, type: 'maj7' });
  assert.deepEqual(c('Sim7♭5'), { root: 11, type: 'm7b5' });
  assert.deepEqual(c('Bb'), { root: 10, type: 'maj' });
  assert.deepEqual(c('C#m'), { root: 1, type: 'min' });
  assert.deepEqual(c('Do/Mi'), { root: 0, type: 'maj' });
  assert.equal(c('N'), null);
  assert.throws(() => c('Xyz'));
});

test('hoja de acordes: ida y vuelta, y puntuación', () => {
  const ref = parseSheet('# prueba\n0:00 Do\n0:04 Lam\n0:08 Fa\n', 12);
  assert.deepEqual(ref.map((s) => [s.start, s.end]), [[0, 4], [4, 8], [8, 12]]);
  assert.equal(writeSheet(ref).trim().split('\n').length, 3);
  const est = parseSheet('0:00 Do7\n0:05 Lam\n0:08 Rem\n', 12); // 1 s tarde en Lam y Rem en vez de Fa
  const s = score(ref, est, 12);
  assert.ok(Math.abs(s.root - 7 / 12) < 0.02, String(s.root));
  assert.ok(Math.abs(s.majmin - 7 / 12) < 0.02);
  assert.ok(Math.abs(s.exact - 3 / 12) < 0.02);
});
