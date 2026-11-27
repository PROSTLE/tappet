// Causal per-sensor features over the last W rows: [last, mean, least-squares slope].
// Same steps as features() in reference/scripts/ref_pipeline.py: exact integer sums below 2^53,
// then one or two IEEE divisions per feature, so the output is bit-identical to the oracle.
import { quantize } from './quantize.mjs';

const LIMIT = 2 ** 53;

export function buildFeatures(rows, window, decimals) {
  if (!Array.isArray(rows) || rows.length === 0) throw new Error('no readings');
  if (!Number.isInteger(window) || window < 1) throw new Error(`window must be a positive integer: ${window}`);
  if (!Number.isInteger(decimals) || decimals < 0) throw new Error(`decimals must be a non-negative integer: ${decimals}`);
  const scale = 10 ** decimals;
  const w = rows.slice(Math.max(0, rows.length - window));
  const m = w.length, last = w[m - 1], S = last.values.length;
  for (const r of w) {
    if (!Number.isInteger(r.cycle)) throw new Error(`cycle must be an integer: ${r.cycle}`);
    if (!Array.isArray(r.values) || r.values.length !== S) throw new Error('rows have different sensor counts');
  }
  const x = w.map((r) => r.cycle - last.cycle);
  let sx = 0, sxx = 0;
  for (const v of x) { sx += v; sxx += v * v; }
  if (Math.abs(sx) >= LIMIT || sxx >= LIMIT) throw new Error('integer range exceeded');
  const den = m * sxx - sx * sx;
  if (den >= LIMIT) throw new Error('integer range exceeded');
  const out = new Array(3 * S);
  for (let s = 0; s < S; s++) {
    let sy = 0, sxy = 0;
    for (let i = 0; i < m; i++) { const q = quantize(w[i].values[s], decimals); sy += q; sxy += x[i] * q; }
    if (Math.abs(sy) >= LIMIT || Math.abs(sxy) >= LIMIT) throw new Error('integer range exceeded');
    const num = m * sxy - sx * sy;
    if (Math.abs(num) >= LIMIT) throw new Error('integer range exceeded');
    out[3 * s] = quantize(last.values[s], decimals) / scale;
    out[3 * s + 1] = (sy / m) / scale;
    out[3 * s + 2] = m >= 2 ? (num / den) / scale : 0;
  }
  return out;
}
