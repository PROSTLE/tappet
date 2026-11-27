// node reference/scripts/make_fixtures.mjs <data_dir> <out_dir> <fixtures_dir>
// Slices the Python oracle's output (out/parity.json) into small committed fixtures so CI can check
// JS/Python parity without Python, LightGBM or the raw NASA files. Nothing here is computed in JS:
// every expected value is copied verbatim from the oracle's output.
import { readFileSync, writeFileSync } from 'node:fs';

const [data, out, fx] = process.argv.slice(2);
if (!data || !out || !fx) throw new Error('usage: make_fixtures.mjs <data_dir> <out_dir> <fixtures_dir>');
const model = JSON.parse(readFileSync(`${out}/model.compact.json`, 'utf8'));
const ref = JSON.parse(readFileSync(`${out}/parity.json`, 'utf8'));
const lines = readFileSync(`${data}/test_FD001.txt`, 'utf8').split('\n').filter((l) => l.trim());

const KEEP_UNITS = new Set([1, 2, 3, 31, 100]); // short, medium and long histories
const units = {};
lines.forEach((line, i) => {
  const c = line.trim().split(/\s+/).map(Number);
  if (!KEEP_UNITS.has(c[0])) return;
  const u = (units[c[0]] ??= { unit: c[0], rows: [], expected: [] });
  u.rows.push({ cycle: c[1], values: model.sensor_columns.map((k) => c[k]) });
  u.expected.push({ features: ref.X[i], mean: ref.mean[i], q_lo: ref.q_lo[i], q_hi: ref.q_hi[i] });
});
if (ref.X.length !== lines.length) throw new Error(`oracle rows ${ref.X.length} != data rows ${lines.length}`);

writeFileSync(`${fx}/parity_units.json`, JSON.stringify({
  source: 'reference/scripts/ref_pipeline.py on NASA C-MAPSS FD001 test set (simulated benchmark)',
  data_sha256_16: model.data_sha256_16, window: model.window, decimals: model.decimals, cqr_Q: model.cqr_Q,
  units: Object.values(units),
}));

// Oracle test vectors printed by ref_pipeline.py section D (copied, not recomputed).
writeFileSync(`${fx}/vectors.json`, JSON.stringify({
  cusum: { z: [0.0, 0.2, -0.1, 0.3, 1.2, 1.5, 0.9, 2.1, 1.8, 2.5], k: 0.5, h: 4,
    expected: { alarmIndex: 8, onsetIndex: 4, S: [0, 0, 0, 0, 0.7, 1.7, 2.1, 3.7, 5] } },
  conformal_q: [
    { scores: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], alpha: 0.1, expected: 10 },
    { scores: [1, 2, 3, 4, 5, 6, 7, 8, 9], alpha: 0.1, expected: 9 },
  ],
  decide: [
    { input: { rulLower: 30, leadTimePartsCycles: 20, leadTimeCrewCycles: 5, safetyBufferCycles: 5 }, act: true },
    { input: { rulLower: 30.5, leadTimePartsCycles: 20, leadTimeCrewCycles: 5, safetyBufferCycles: 5 }, act: false },
  ],
}, null, 1));
console.log('fixtures written for units', [...KEEP_UNITS].join(','),
  'rows', Object.values(units).reduce((n, u) => n + u.rows.length, 0));
