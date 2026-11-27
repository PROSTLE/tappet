// CUSUM onset + maintenance decision rule. Pure functions, no I/O.
export function cusum(z, k, h) {
  let s = 0, start = 0; const path = [];
  for (let i = 0; i < z.length; i++) {
    if (typeof z[i] !== 'number' || Number.isNaN(z[i])) throw new Error(`z[${i}] is not a number`);
    if (s === 0) start = i;
    s = Math.max(0, s + (z[i] - k)); path.push(Math.round(s * 1e4) / 1e4);
    if (s > h) return { alarmIndex: i, onsetIndex: start, S: path };
  }
  return { alarmIndex: null, onsetIndex: null, S: path };
}
// Act when the pessimistic end of the interval is inside the time needed to get parts + crew + buffer.
// All inputs must come from stored data (prediction row, Assets attributes, settings); nothing is defaulted.
export function decide({ rulLower, leadTimePartsCycles, leadTimeCrewCycles, safetyBufferCycles }) {
  for (const [k, v] of Object.entries({ rulLower, leadTimePartsCycles, leadTimeCrewCycles, safetyBufferCycles }))
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${k} missing or not a number: ${v}`);
  const need = leadTimePartsCycles + leadTimeCrewCycles + safetyBufferCycles;
  return { act: rulLower <= need, need, margin: rulLower - need };
}
