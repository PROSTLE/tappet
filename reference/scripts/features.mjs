// Same steps as features() in ref_pipeline.py. Integer sums are exact below 2^53, and each feature ends in
// one or two IEEE divisions, so the result is bit-identical to the Python version (checked by parity_e2e.mjs).
export function quantize(v, scale) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`reading is not a finite number: ${v}`);
  return Math.floor(v * scale + 0.5);
}

// rows: [{ cycle: integer, values: number[] }] for ONE asset, oldest first. Returns 3 features per sensor.
export function buildFeatures(rows, window, decimals) {
  if (!Number.isInteger(window) || window < 1) throw new Error('window must be a positive integer');
  if (!Number.isInteger(decimals) || decimals < 0) throw new Error('decimals must be a non-negative integer');
  if (rows.length === 0) throw new Error('no readings');
  const scale = 10 ** decimals;
  const w = rows.slice(Math.max(0, rows.length - window));
  const m = w.length, last = w[m - 1], S = last.values.length;
  for (const r of w) {
    if (!Number.isInteger(r.cycle)) throw new Error(`cycle must be an integer: ${r.cycle}`);
    if (r.values.length !== S) throw new Error('rows have different sensor counts');
  }
  const x = w.map((r) => r.cycle - last.cycle);
  let sx = 0, sxx = 0;
  for (const v of x) { sx += v; sxx += v * v; }
  const den = m * sxx - sx * sx;
  const out = new Array(3 * S);
  for (let s = 0; s < S; s++) {
    let sy = 0, sxy = 0;
    for (let i = 0; i < m; i++) { const q = quantize(w[i].values[s], scale); sy += q; sxy += x[i] * q; }
    const num = m * sxy - sx * sy;
    if (Math.abs(num) >= 2 ** 53 || Math.abs(sy) >= 2 ** 53 || den >= 2 ** 53) throw new Error('integer range exceeded');
    out[3 * s] = quantize(last.values[s], scale) / scale;
    out[3 * s + 1] = (sy / m) / scale;
    out[3 * s + 2] = m >= 2 ? (num / den) / scale : 0;
  }
  return out;
}
