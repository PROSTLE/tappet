// Conformal scoring for a machine with no failure history: learn its normal, then give each new window a p-value.
// Under exchangeability P(p <= a) <= a, so a threshold on p is a stated false-alarm rate per window.

function finiteArray(a, what) {
  if (!Array.isArray(a) || a.length === 0) throw new Error(`${what} is empty`);
  for (let i = 0; i < a.length; i++) {
    if (typeof a[i] !== 'number' || !Number.isFinite(a[i])) throw new Error(`${what}[${i}] is not a finite number`);
  }
}

// Split-conformal quantile: the ceil((n+1)(1-alpha))-th smallest score, Infinity if that rank exceeds n.
export function conformalQ(scores, alpha) {
  finiteArray(scores, 'scores');
  if (!(alpha > 0 && alpha < 1)) throw new Error(`alpha must be in (0, 1): ${alpha}`);
  const s = [...scores].sort((a, b) => a - b), n = s.length;
  const k = Math.ceil((n + 1) * (1 - alpha));
  return k > n ? Infinity : s[k - 1];
}

// Scale floor relative to the feature's size, so a constant feature never divides by zero.
export const SCALE_FLOOR = 1e-6;

function nonconformity(normal, x) {
  if (!Array.isArray(x) || x.length !== normal.center.length) throw new Error(`expected ${normal.center.length} features, got ${x && x.length}`);
  let z = 0;
  for (let j = 0; j < x.length; j++) {
    if (typeof x[j] !== 'number' || !Number.isFinite(x[j])) throw new Error(`feature ${j} is not a finite number`);
    const d = Math.abs(x[j] - normal.center[j]) / normal.scale[j];
    if (d > z) z = d;
  }
  return z;
}

// fit: windows that set each feature's center and scale. cal: separate windows whose scores calibrate the p-values.
export function learnNormal(fit, cal) {
  if (!Array.isArray(fit) || fit.length === 0) throw new Error('fit windows are empty');
  if (!Array.isArray(cal) || cal.length === 0) throw new Error('calibration windows are empty');
  const F = fit[0].length;
  for (const w of [...fit, ...cal]) {
    if (!Array.isArray(w) || w.length !== F) throw new Error('windows have different feature counts');
    finiteArray(w, 'window');
  }
  const center = new Array(F).fill(0), scale = new Array(F).fill(0);
  for (const w of fit) for (let j = 0; j < F; j++) center[j] += w[j];
  for (let j = 0; j < F; j++) center[j] /= fit.length;
  for (const w of fit) for (let j = 0; j < F; j++) scale[j] += (w[j] - center[j]) ** 2;
  for (let j = 0; j < F; j++) scale[j] = Math.max(Math.sqrt(scale[j] / fit.length), SCALE_FLOOR * Math.max(1, Math.abs(center[j])));
  const normal = { center, scale, calScores: [], minP: 1 / (cal.length + 1) };
  normal.calScores = cal.map((w) => nonconformity(normal, w)).sort((a, b) => a - b);
  return normal;
}

// p = (1 + #{cal scores >= z}) / (n + 1), always in [1/(n+1), 1].
export function score(normal, x) {
  if (!normal || !Array.isArray(normal.calScores) || normal.calScores.length === 0) throw new Error('normal model is missing');
  const z = nonconformity(normal, x), cal = normal.calScores, n = cal.length;
  let lo = 0, hi = n; // first index with cal[i] >= z (cal is sorted ascending)
  while (lo < hi) { const mid = (lo + hi) >> 1; if (cal[mid] >= z) hi = mid; else lo = mid + 1; }
  return { p: (1 + (n - lo)) / (n + 1), z };
}
