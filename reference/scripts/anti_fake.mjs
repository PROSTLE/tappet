// node anti_fake.mjs <data_dir> <out_dir> -- tests that fail if any output is hard-coded or faked.
import { readFileSync } from 'node:fs';
import { buildFeatures } from './features.mjs';
import { predictRul } from './predict.mjs';
import { cusum, decide } from './decide.mjs';
const [data, out] = process.argv.slice(2);
const model = JSON.parse(readFileSync(`${out}/model.compact.json`, 'utf8'));
const lines = readFileSync(`${data}/test_FD001.txt`, 'utf8').split('\n').filter((l) => l.trim());
const rows = lines.map((l) => l.trim().split(/\s+/).map(Number)).filter((c) => c[0] === 1)
  .map((c) => ({ cycle: c[1], values: model.sensor_columns.map((k) => c[k]) }));
let fails = 0; const check = (name, ok) => { console.log(ok ? 'PASS' : 'FAIL', name); if (!ok) fails++; };
const f = buildFeatures(rows, model.window, model.decimals);
const p = predictRul(model, f);
// 1. output depends on input: drop the last 10 readings -> prediction must change
check('prediction changes when input changes', predictRul(model, buildFeatures(rows.slice(0, -10), model.window, model.decimals)).point !== p.point);
// 2. sensor order matters: reversing the sensor columns must change the prediction
check('prediction changes when sensors are shuffled', predictRul(model, buildFeatures(rows.map((r) => ({ cycle: r.cycle, values: [...r.values].reverse() })), model.window, model.decimals)).point !== p.point);
// 3. interval is ordered and the point estimate is inside it
check('lower <= point <= upper', p.lower <= p.point && p.point <= p.upper);
// 4. a missing reading is refused, not filled in
let threw = false; try { buildFeatures([...rows.slice(0, -1), { cycle: rows.at(-1).cycle, values: [NaN, ...rows.at(-1).values.slice(1)] }], model.window, model.decimals); } catch { threw = true; }
check('NaN reading is refused', threw);
// 5. wrong feature count is refused
threw = false; try { predictRul(model, f.slice(1)); } catch { threw = true; }
check('wrong feature count is refused', threw);
// 6. no model -> no prediction (empty tree list gives 0 and must not be mistaken for a result)
threw = false; try { predictRul({ ...model, models: undefined }, f); } catch { threw = true; }
check('missing model throws', threw);
// 7. CUSUM matches the Python test vector
const c = cusum([0.0, 0.2, -0.1, 0.3, 1.2, 1.5, 0.9, 2.1, 1.8, 2.5], 0.5, 4);
check('CUSUM alarm 8 onset 4', c.alarmIndex === 8 && c.onsetIndex === 4 && JSON.stringify(c.S) === JSON.stringify([0, 0, 0, 0, 0.7, 1.7, 2.1, 3.7, 5]));
// 8. decision rule: boundary is inclusive, missing lead time is refused
check('decide at boundary acts', decide({ rulLower: 30, leadTimePartsCycles: 20, leadTimeCrewCycles: 5, safetyBufferCycles: 5 }).act === true);
check('decide above boundary waits', decide({ rulLower: 30.5, leadTimePartsCycles: 20, leadTimeCrewCycles: 5, safetyBufferCycles: 5 }).act === false);
threw = false; try { decide({ rulLower: 30, leadTimePartsCycles: undefined, leadTimeCrewCycles: 5, safetyBufferCycles: 5 }); } catch { threw = true; }
check('decide refuses a missing lead time', threw);
console.log('unit 1 last cycle', rows.at(-1).cycle, 'prediction', JSON.stringify(p));
process.exit(fails ? 1 : 0);
