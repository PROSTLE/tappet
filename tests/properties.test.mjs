// Property-based tests (fast-check) for the claims in .kiro/specs/*/requirements.md.
// Each test name quotes the property it proves. Count every failure fast-check finds in KIRO_USAGE.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import * as core from '../core/index.mjs';

const finite = fc.double({ min: -1e4, max: 1e4, noNaN: true, noDefaultInfinity: true });
const rowsArb = (S) => fc.array(fc.array(finite, { minLength: S, maxLength: S }), { minLength: 1, maxLength: 40 })
  .map((vals) => vals.map((values, i) => ({ cycle: i + 1, values })));

test('for any finite v and d in 0..6, quantize returns an integer', () => {
  fc.assert(fc.property(finite, fc.integer({ min: 0, max: 6 }), (v, d) => Number.isInteger(core.quantize(v, d))));
});

test('for any rows, only the last W rows matter', () => {
  fc.assert(fc.property(rowsArb(3), fc.integer({ min: 1, max: 25 }), (rows, W) => {
    assert.deepEqual(core.buildFeatures(rows, W, 4), core.buildFeatures(rows.slice(-W), W, 4));
  }));
});

test('for any constant window, the slope is exactly 0', () => {
  fc.assert(fc.property(finite, fc.integer({ min: 1, max: 30 }), (v, n) => {
    const rows = Array.from({ length: n }, (_, i) => ({ cycle: i + 1, values: [v] }));
    assert.equal(core.buildFeatures(rows, 20, 4)[2], 0);
  }));
});

const windowsArb = (F) => fc.array(fc.array(finite, { minLength: F, maxLength: F }), { minLength: 2, maxLength: 60 });

test('for any normal model and window, p is in [1/(n+1), 1]', () => {
  fc.assert(fc.property(windowsArb(4), windowsArb(4), fc.array(finite, { minLength: 4, maxLength: 4 }), (fit, cal, x) => {
    const normal = core.learnNormal(fit, cal);
    const { p } = core.score(normal, x);
    assert.ok(p >= 1 / (cal.length + 1) - 1e-15 && p <= 1, `p=${p}`);
    assert.equal(normal.minP, 1 / (cal.length + 1));
  }));
});

test('for any two windows, a larger z never gets a larger p', () => {
  fc.assert(fc.property(windowsArb(3), windowsArb(3), fc.array(finite, { minLength: 3, maxLength: 3 }),
    fc.array(finite, { minLength: 3, maxLength: 3 }), (fit, cal, a, b) => {
      const n = core.learnNormal(fit, cal); const sa = core.score(n, a), sb = core.score(n, b);
      if (sa.z <= sb.z) assert.ok(sa.p >= sb.p); else assert.ok(sb.p >= sa.p);
    }));
});

test('for any sequence that alarms, onset <= alarm', () => {
  fc.assert(fc.property(fc.array(fc.double({ min: -3, max: 6, noNaN: true }), { maxLength: 200 }), (z) => {
    const r = core.onset(z, { k: 0.5, h: 4 });
    if (r.alarmIndex !== null) assert.ok(r.onsetIndex <= r.alarmIndex);
  }));
});

test('for any sequence with every z <= k, CUSUM never alarms', () => {
  fc.assert(fc.property(fc.array(fc.double({ min: -5, max: 0.5, noNaN: true }), { maxLength: 200 }), (z) => {
    assert.equal(core.onset(z, { k: 0.5, h: 4 }).alarmIndex, null);
  }));
});

test('for any inputs, raising rulLower never turns act from false to true', () => {
  const pos = fc.double({ min: 0, max: 500, noNaN: true });
  fc.assert(fc.property(pos, pos, pos, pos, pos, (lo, extra, parts, crew, buf) => {
    const base = { leadTimePartsCycles: parts, leadTimeCrewCycles: crew, safetyBufferCycles: buf };
    const a = core.decide({ rulLower: lo, ...base }), b = core.decide({ rulLower: lo + extra, ...base });
    if (!a.act) assert.equal(b.act, false);
  }));
});
