// Engine Life calculations. Pure functions over the committed data; imports only the core public API.
import { buildFeatures, predictLife, decide } from '../../core/index.mjs';

const rowsOf = (unit) => unit.cycles.map((c, i) => ({ cycle: c, values: unit.values[i] }));

// True remaining life at each recorded cycle, capped like the training labels.
export function truthAt(unit, i, cap) {
  const last = unit.cycles[unit.cycles.length - 1];
  return Math.min(unit.rul_at_last + (last - unit.cycles[i]), cap);
}

// Replay one engine cycle by cycle through the core.
export function replay(model, unit, lead) {
  const rows = rowsOf(unit);
  const steps = rows.map((r, i) => {
    const life = predictLife(model, buildFeatures(rows.slice(0, i + 1), model.window, model.decimals));
    const d = decide({ rulLower: life.lower, ...lead });
    return { cycle: r.cycle, ...life, truth: truthAt(unit, i, model.cap), act: d.act, reason: d.reason, need: d.need };
  });
  const first = steps.find((s) => s.act) || null;
  return { steps, firstAct: first };
}

// Every engine at its last recorded cycle: interval vs true remaining life.
export function fleetAtLast(model, data) {
  const rows = data.units.map((u) => {
    const r = rowsOf(u);
    const life = predictLife(model, buildFeatures(r, model.window, model.decimals));
    const truth = truthAt(u, r.length - 1, model.cap);
    return { unit: u.unit, ...life, truth, inside: truth >= life.lower && truth <= life.upper };
  });
  const n = rows.length;
  const coverage = rows.filter((r) => r.inside).length / n;
  const meanWidth = rows.reduce((s, r) => s + (r.upper - r.lower), 0) / n;
  const rmse = Math.sqrt(rows.reduce((s, r) => s + (r.point - r.truth) ** 2, 0) / n);
  return { rows, coverage, meanWidth, rmse, n };
}

const settingOf = (row) => ('margin' in row ? ['margin', row.margin] : 'shift' in row ? ['shift', row.shift] : ['percentile', row.percentile]);

// Least mean wasted life each policy reaches with at most `lateLimit` late engines (null if none qualifies).
export function bestWithin(curve, lateLimit) {
  const out = {};
  for (const [policy, rows] of Object.entries(curve)) {
    const ok = rows.filter((r) => r.late <= lateLimit && r.mean_wasted !== null);
    const best = ok.length ? ok.reduce((a, b) => (b.mean_wasted < a.mean_wasted ? b : a)) : null;
    out[policy] = best && { ...best, setting: settingOf(best) };
  }
  return out;
}
