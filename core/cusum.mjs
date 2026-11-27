// One-sided CUSUM: needs a sustained change, not one spike. Onset is where S last left 0 before the alarm.
export function onset(z, { k, h } = {}) {
  if (!Array.isArray(z)) throw new Error('z must be an array');
  if (typeof k !== 'number' || !Number.isFinite(k)) throw new Error(`k missing or not a number: ${k}`);
  if (typeof h !== 'number' || !Number.isFinite(h) || h <= 0) throw new Error(`h missing or not positive: ${h}`);
  let s = 0, start = 0;
  const S = [];
  for (let i = 0; i < z.length; i++) {
    if (typeof z[i] !== 'number' || !Number.isFinite(z[i])) throw new Error(`z[${i}] is not a finite number`);
    if (s === 0) start = i;
    s = Math.max(0, s + (z[i] - k));
    S.push(Math.round(s * 1e4) / 1e4);
    if (s > h) return { alarmIndex: i, onsetIndex: start, S };
  }
  return { alarmIndex: null, onsetIndex: null, S };
}
