// node tools/replay-eval/sweep.mjs <eval.json> <variant> <k> <hFrom> <hTo>
// Re-runs the core's own CUSUM (onset) over the stored per-second surprise of every listen, for a range of h.
import fs from 'node:fs';
import { onset } from '../../core/index.mjs';
const [file, variant = 'full', k = '2', h0 = '6', h1 = '30'] = process.argv.slice(2);
const d = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^﻿/, ''));
const rows = [];
for (let h = +h0; h <= +h1; h++) {
  let nL = 0, nC = 0, fL = 0, fC = 0, fT = [], mBefore = 0, mDet = 0, mL = 0, mT = [];
  for (const m of Object.values(d.machines)) {
    const r = m.raw[variant];
    for (const s of r.normal) { nL++; if (onset(s, { k: +k, h }).alarmIndex !== null) nC++; }
    for (const s of r.fault) { fL++; const a = onset(s, { k: +k, h }).alarmIndex; if (a !== null) { fC++; fT.push(a + 1); } }
    for (const x of r.mixed) { mL++; const a = onset(x.surprise, { k: +k, h }).alarmIndex; if (a !== null && a < x.faultStart) mBefore++; else if (a !== null) { mDet++; mT.push(a + 1 - x.faultStart); } }
  }
  const med = (a) => (a.length ? [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) / 2)] : null);
  rows.push({ h, normalChanged: `${nC}/${nL}`, faultCaught: `${fC}/${fL}`, faultMedianS: med(fT), faultMaxS: fT.length ? Math.max(...fT) : null, mixedFalseBeforeFault: `${mBefore}/${mL}`, mixedCaught: `${mDet}/${mL}`, mixedMedianSAfterFault: med(mT), mixedMaxS: mT.length ? Math.max(...mT) : null });
}
console.table(rows);
