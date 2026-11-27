// Claims about the two apps' calculation modules (apps/*/fleet.mjs, apps/*/listen.mjs), run in Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { replay, fleetAtLast, bestWithin } from '../apps/engine-life/fleet.mjs';
import { windowVector, learn, judge } from '../apps/stethoscope/listen.mjs';
import { logBands } from '../core/index.mjs';

const json = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const model = json('reference/fixtures/model.compact.json');
const metrics = json('reference/fixtures/metrics.json');
const engines = json('apps/engine-life/data/fd001_test.json');
const policy = json('apps/engine-life/data/policy_curve.json');

test('engine-life: fleet RMSE computed in the app equals the oracle RMSE', () => {
  const fl = fleetAtLast(model, engines);
  assert.equal(fl.n, 100);
  assert.ok(Math.abs(fl.rmse - metrics.rmse) < 1e-9, `app ${fl.rmse} vs oracle ${metrics.rmse}`);
  assert.ok(fl.coverage >= 0.85 && fl.coverage <= 0.95, `coverage ${fl.coverage} far from the nominal 0.90`);
  assert.ok(Math.abs(fl.coverage - metrics.coverage_cqr) < 1e-9, `app coverage ${fl.coverage} vs oracle ${metrics.coverage_cqr}`);
  assert.ok(Math.abs(fl.meanWidth - metrics.width_cqr) < 1e-6, `app width ${fl.meanWidth} vs oracle ${metrics.width_cqr}`);
});

test('engine-life: the data file and model agree on sensors', () => {
  assert.deepEqual(engines.sensors, model.sensors);
  for (const u of engines.units) for (const v of u.values) assert.equal(v.length, model.sensors.length);
});

test('engine-life: replay acts once the lower bound is inside the need, and truth only falls', () => {
  const lead = { leadTimePartsCycles: 10, leadTimeCrewCycles: 5, safetyBufferCycles: 5 };
  const unit = engines.units.find((u) => u.unit === 31);
  const r = replay(model, unit, lead);
  assert.equal(r.steps.length, unit.cycles.length);
  assert.ok(r.firstAct, 'engine 31 should reach an inspect decision');
  assert.ok(r.firstAct.lower <= r.firstAct.need);
  for (let i = 1; i < r.steps.length; i++) assert.ok(r.steps[i].truth <= r.steps[i - 1].truth);
});

test('engine-life: the trade-off table at the oracle lateness reproduces metrics.json', () => {
  const m = metrics.policy.tappet_lower_bound;
  const b = bestWithin(policy.curve, m.late).tappet_lower_bound;
  assert.equal(b.mean_wasted, m.mean_wasted);
  for (const [name, best] of Object.entries(bestWithin(policy.curve, 0))) {
    if (!best) continue;
    for (const row of policy.curve[name]) if (row.late === 0 && row.mean_wasted !== null) assert.ok(row.mean_wasted >= best.mean_wasted);
  }
});

// Deterministic synthetic fan: a 20 Hz vibration sampled at 60 Hz, plus repeatable noise (LCG, no randomness).
function makeFan(seed) {
  let s = seed >>> 0;
  const noise = () => { s = (1664525 * s + 1013904223) >>> 0; return s / 2 ** 32 - 0.5; };
  let t = 0;
  return (amp) => {
    const m = { x: [], y: [], z: [] };
    for (let i = 0; i < 60; i++, t++) {
      const w = Math.sin((2 * Math.PI * 20 * t) / 60 + 0.3);
      m.x.push(amp * w + 0.02 * noise()); m.y.push(0.5 * amp * w + 0.02 * noise()); m.z.push(9.81 + 0.3 * amp * w + 0.02 * noise());
    }
    return m;
  };
}
const cfg = json('apps/stethoscope/config.json');

test('stethoscope: a normal fan stays "same", and a coin on the blade (3x imbalance) says "changed" within 10 s', () => {
  const fan = makeFan(7);
  const train = Array.from({ length: 180 }, () => windowVector({ motion: fan(0.05) }, 'motion', cfg));
  const normal = learn(train, cfg, cfg.learn);
  assert.equal(normal.minP, 1 / 121);
  const same = judge(normal, Array.from({ length: 60 }, () => windowVector({ motion: fan(0.05) }, 'motion', cfg)), cfg);
  assert.equal(same.changed, false, `normal listen alarmed at ${same.alarmIndex}`);
  const coin = judge(normal, Array.from({ length: 60 }, () => windowVector({ motion: fan(0.15) }, 'motion', cfg)), cfg);
  assert.equal(coin.changed, true);
  assert.ok(coin.alarmIndex < 10, `alarm only at second ${coin.alarmIndex + 1}`);
  assert.ok(coin.onsetIndex <= coin.alarmIndex);
});

test('stethoscope: a window with too few motion samples is dropped, never filled in', () => {
  const short = { x: [0, 1], y: [0, 1], z: [9.8, 9.8] };
  assert.equal(windowVector({ motion: short }, 'motion', cfg), null);
});

test('stethoscope: microphone bands come from the measured sample rate', () => {
  const sampleRate = 16000, bins = cfg.audio.fftSize / 2;
  const audio = { sampleRate, bands: logBands(cfg.audio.bands, cfg.audio.minHz, sampleRate / 2) };
  const spectra = [new Float32Array(bins).fill(-70), new Float32Array(bins).fill(-50)];
  const v = windowVector({ spectra }, 'audio', cfg, audio);
  assert.equal(v.length, cfg.audio.bands);
  for (const e of v) assert.ok(Number.isFinite(e));
});
