// Claims for the live-sensor path (.kiro/specs/stethoscope, Requirement 2) and the decide reason string.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import * as core from '../core/index.mjs';

const sample = fc.double({ min: -50, max: 50, noNaN: true, noDefaultInfinity: true });

test('for any window of identical samples, rms, peak and crest are all 0', () => {
  fc.assert(fc.property(sample, fc.integer({ min: 1, max: 200 }), (v, n) => {
    assert.deepEqual(core.windowFeatures(Array(n).fill(v), { decimals: 4 }), [0, 0, 0]);
  }));
});

test('for any window, peak >= rms >= 0 and crest >= 1 when rms > 0', () => {
  fc.assert(fc.property(fc.array(sample, { minLength: 1, maxLength: 200 }), (xs) => {
    const [rms, peak, crest] = core.windowFeatures(xs, { decimals: 4 });
    assert.ok(rms >= 0 && peak >= rms - 1e-12, `rms=${rms} peak=${peak}`);
    if (rms > 0) assert.ok(crest >= 1 - 1e-12, `crest=${crest}`);
  }));
});

test('for any window, adding a constant offset (gravity) does not change the features', () => {
  fc.assert(fc.property(fc.array(fc.integer({ min: -5000, max: 5000 }), { minLength: 1, maxLength: 100 }), fc.integer({ min: -100000, max: 100000 }), (qs, off) => {
    const xs = qs.map((q) => q / 1e4), ys = qs.map((q) => (q + off) / 1e4);
    const a = core.windowFeatures(xs, { decimals: 4 }), b = core.windowFeatures(ys, { decimals: 4 });
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(a[i] - b[i]) < 1e-9, `feature ${i}: ${a[i]} vs ${b[i]}`);
  }));
});

test('windowFeatures refuses empty and non-finite windows', () => {
  assert.throws(() => core.windowFeatures([], { decimals: 4 }));
  assert.throws(() => core.windowFeatures([1, NaN, 2], { decimals: 4 }));
  assert.throws(() => core.windowFeatures([1, Infinity], { decimals: 4 }));
});

test('logBands covers [fMin, fMax] with contiguous, increasing bands', () => {
  fc.assert(fc.property(fc.integer({ min: 1, max: 12 }), fc.double({ min: 1, max: 500, noNaN: true }), fc.double({ min: 2, max: 50, noNaN: true }), (n, fMin, ratio) => {
    const b = core.logBands(n, fMin, fMin * ratio);
    assert.equal(b.length, n);
    assert.equal(b[0][0], fMin);
    assert.equal(b[n - 1][1], fMin * ratio);
    for (let i = 0; i < n; i++) assert.ok(b[i][1] > b[i][0]);
    for (let i = 1; i < n; i++) assert.ok(Math.abs(b[i][0] - b[i - 1][1]) < 1e-9 * b[i][0]);
  }));
});

test('bandEnergies: a flat spectrum puts more energy in wider bands, and silence returns the floor', () => {
  const fftSize = 2048, sampleRate = 16000, bins = fftSize / 2;
  const bands = core.logBands(6, 50, 8000);
  const flat = new Float32Array(bins).fill(-60);
  const e = core.bandEnergies(flat, { bands, sampleRate, fftSize, floorDb: -200 });
  for (let i = 1; i < e.length; i++) assert.ok(e[i] > e[i - 1], `band ${i} not above band ${i - 1}`);
  const silent = new Float32Array(bins).fill(-Infinity);
  assert.deepEqual(core.bandEnergies(silent, { bands, sampleRate, fftSize, floorDb: -200 }), Array(6).fill(-200));
  assert.throws(() => core.bandEnergies(flat, { bands: [[10, 11]], sampleRate, fftSize, floorDb: -200 }), /no bins/);
});

test('a window equal to the fit center scores z = 0 and p = 1', () => {
  const fit = [[1, 10], [3, 14], [2, 12]], cal = [[2, 13], [1, 11], [3, 12]];
  const n = core.learnNormal(fit, cal);
  assert.deepEqual(core.score(n, n.center), { p: 1, z: 0 });
  assert.throws(() => core.learnNormal(fit, [[1]]));
  assert.throws(() => core.learnNormal([], cal));
});

test('decide: every number in the reason string is an input, need or the rounded lower bound', () => {
  fc.assert(fc.property(fc.integer({ min: 0, max: 300 }), fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 50 }), fc.integer({ min: 0, max: 50 }), (lo, a, b, c) => {
    const r = core.decide({ rulLower: lo, leadTimePartsCycles: a, leadTimeCrewCycles: b, safetyBufferCycles: c });
    const allowed = new Set([lo, a, b, c, a + b + c].map(String));
    for (const n of r.reason.match(/-?\d+(\.\d+)?/g)) assert.ok(allowed.has(n), `unexpected number ${n} in "${r.reason}"`);
  }));
});
