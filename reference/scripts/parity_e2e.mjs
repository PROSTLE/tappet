// node parity_e2e.mjs <data_dir> <out_dir>
// Raw readings -> JavaScript features -> JavaScript trees, compared with the Python pipeline row by row.
import { readFileSync } from 'node:fs';
import { buildFeatures } from './features.mjs';
import { predictRul } from './predict.mjs';
const [data, out] = process.argv.slice(2);
const model = JSON.parse(readFileSync(`${out}/model.compact.json`, 'utf8'));
const ref = JSON.parse(readFileSync(`${out}/parity.json`, 'utf8'));
const lines = readFileSync(`${data}/test_FD001.txt`, 'utf8').split('\n').filter((l) => l.trim());
let unit = null, rows = [], i = 0, maxF = 0, maxP = 0, over = 0;
for (const line of lines) {
  const c = line.trim().split(/\s+/).map(Number);
  if (c[0] !== unit) { unit = c[0]; rows = []; }
  rows.push({ cycle: c[1], values: model.sensor_columns.map((k) => c[k]) });
  const f = buildFeatures(rows, model.window, model.decimals);
  for (let j = 0; j < f.length; j++) maxF = Math.max(maxF, Math.abs(f[j] - ref.X[i][j]));
  const p = predictRul(model, f);
  const d = Math.max(Math.abs(p.point - ref.mean[i]), Math.abs(p.lower + model.cqr_Q - ref.q_lo[i]), Math.abs(p.upper - model.cqr_Q - ref.q_hi[i]));
  if (d > 1e-6) over++;
  maxP = Math.max(maxP, d);
  i++;
}
console.log('rows', i, 'max feature diff', maxF.toExponential(3), 'max prediction diff', maxP.toExponential(3), 'rows over 1e-6:', over);
if (i !== ref.X.length || maxF !== 0 || over > 0) { console.error('END-TO-END PARITY FAILED'); process.exit(1); }
console.log('END-TO-END PARITY OK');
