// Act when the pessimistic end of the interval is inside the time needed for parts + crew + buffer.
const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

export function decide({ rulLower, leadTimePartsCycles, leadTimeCrewCycles, safetyBufferCycles } = {}) {
  const inputs = { rulLower, leadTimePartsCycles, leadTimeCrewCycles, safetyBufferCycles };
  for (const [name, v] of Object.entries(inputs)) {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${name} missing or not a finite number: ${v}`);
  }
  const need = leadTimePartsCycles + leadTimeCrewCycles + safetyBufferCycles;
  const act = rulLower <= need;
  const margin = rulLower - need;
  const parts = `(parts ${fmt(leadTimePartsCycles)} + crew ${fmt(leadTimeCrewCycles)} + buffer ${fmt(safetyBufferCycles)})`;
  const reason = act
    ? `inspect: lower bound ${fmt(rulLower)} cycles <= ${fmt(need)} needed ${parts}`
    : `wait: lower bound ${fmt(rulLower)} cycles > ${fmt(need)} needed ${parts}`;
  return { act, need, margin, reason };
}
