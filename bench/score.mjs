// Precisión de una estimación frente a la hoja correcta, muestreando cada 0,1 s:
//  - raíz: aciertos de la nota del acorde (Do, Lam y Do7 tienen raíz Do, La, Do)
//  - mayor/menor: raíz + si es mayor o menor (estándar MIREX «majmin»; las variantes cuentan como su familia)
//  - exacto: el acorde tal cual (Do7 ≠ Do)
const FAM = { maj: 'M', '7': 'M', maj7: 'M', '6': 'M', '5': 'M', sus2: 'M', sus4: 'M', aug: 'M', min: 'm', m7: 'm', dim: 'd', dim7: 'd', m7b5: 'd' };
const at = (segs, t) => segs.find((s) => t >= s.start && t < s.end)?.chord ?? null;
export function score(ref, est, duration, step = 0.1) {
  let n = 0, root = 0, majmin = 0, exact = 0;
  for (let t = 0; t < duration; t += step) {
    const r = at(ref, t), e = at(est, t);
    if (!r) continue; // tramos sin acorde en la referencia no puntúan
    n++;
    if (e && e.root === r.root) {
      root++;
      if (FAM[e.type] === FAM[r.type] || (FAM[r.type] === 'M' && ['5', 'sus2', 'sus4'].includes(e.type))) majmin++;
      if (e.type === r.type) exact++;
    }
  }
  return n ? { root: root / n, majmin: majmin / n, exact: exact / n, seconds: n * step } : null;
}
