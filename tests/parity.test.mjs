// Claims proven here: the JavaScript core reproduces the Python oracle exactly.
// Expected values come from reference/fixtures/*.json, written by reference/scripts/make_fixtures.mjs
// from the oracle's output. Nothing in this file computes an expected value.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as core from '../core/index.mjs';

const fx = (n) => JSON.parse(readFileSync(new URL(`../reference/fixtures/${n}`, import.meta.url), 'utf8'));
const parity = fx('parity_units.json');
const vectors = fx('vectors.json');
const model = fx('model.compact.json');

test('features: JS equals Python with zero difference on every fixture row', () => {
  let rows = 0;
  for (const u of parity.units) {
    for (let i = 0; i < u.rows.length; i++) {
      const f = core.buildFeatures(u.rows.slice(0, i + 1), parity.window, parity.decimals);
      assert.deepEqual(f, u.expected[i].features, `unit ${u.unit} row ${i}`);
      rows++;
    }
  }
  assert.ok(rows >= 500, `only ${rows} rows checked`);
});

test('predictLife: trees match the oracle within 1e-9 and the interval is ordered', () => {
  for (const u of parity.units) {
    for (let i = 0; i < u.rows.length; i += 7) {
      const e = u.expected[i];
      const p = core.predictLife(model, e.features);
      assert.ok(Math.abs(p.point - e.mean) < 1e-9, `point unit ${u.unit} row ${i}`);
      assert.ok(Math.abs(p.lower + model.cqr_Q - e.q_lo) < 1e-9, `lower unit ${u.unit} row ${i}`);
      assert.ok(Math.abs(p.upper - model.cqr_Q - e.q_hi) < 1e-9, `upper unit ${u.unit} row ${i}`);
      assert.ok(p.lower <= p.upper);
    }
  }
});

test('onset: CUSUM matches the oracle test vector exactly', () => {
  const { z, k, h, expected } = vectors.cusum;
  assert.deepEqual(core.onset(z, { k, h }), expected);
});

test('conformalQ: matches the oracle vectors exactly', () => {
  for (const v of vectors.conformal_q) assert.equal(core.conformalQ(v.scores, v.alpha), v.expected);
});

test('decide: boundary is inclusive and matches the oracle vectors', () => {
  for (const v of vectors.decide) assert.equal(core.decide(v.input).act, v.act);
});

test('refuses bad input instead of filling it in', () => {
  const row = parity.units[0].expected[0].features;
  assert.throws(() => core.quantize(NaN, 4));
  assert.throws(() => core.predictLife(model, row.slice(1)));
  assert.throws(() => core.predictLife(model, row.map((v, i) => (i === 3 ? NaN : v))));
  assert.throws(() => core.predictLife({ ...model, models: undefined }, row));
  assert.throws(() => core.decide({ rulLower: 30, leadTimePartsCycles: undefined, leadTimeCrewCycles: 5, safetyBufferCycles: 5 }));
  assert.throws(() => core.onset([0, NaN, 1], { k: 0.5, h: 4 }));
});
