// node parity.mjs <out_dir>  -> exits 1 if JavaScript and Python disagree
import { readFileSync } from 'node:fs';
import { predictOne, predictRul } from './predict.mjs';
const out = process.argv[2];
const model = JSON.parse(readFileSync(`${out}/model.compact.json`, 'utf8'));
const ref = JSON.parse(readFileSync(`${out}/parity.json`, 'utf8'));
let worst = 0;
for (const name of ['mean', 'q_lo', 'q_hi']) {
  let max = 0;
  for (let i = 0; i < ref.X.length; i++) max = Math.max(max, Math.abs(predictOne(model.models[name], ref.X[i]) - ref[name][i]));
  console.log(name, 'rows', ref.X.length, 'max abs diff', max.toExponential(3));
  worst = Math.max(worst, max);
}
console.log('example', predictRul(model, ref.X[ref.X.length - 1]));
let threw = false;
try { predictRul(model, ref.X[0].map((v, i) => (i === 3 ? NaN : v))); } catch { threw = true; }
console.log('NaN input rejected:', threw);
if (worst > 1e-6 || !threw) { console.error('PARITY FAILED'); process.exit(1); }
console.log('PARITY OK');
