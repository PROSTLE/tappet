// Engine Life UI. Every number on screen comes from a core call (via fleet.mjs) or a committed data file.
import { replay, fleetAtLast, bestWithin } from './fleet.mjs';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
};
const f1 = (v) => v.toFixed(1);
const stat = (label, value) => `<div class="stat"><b>${value}</b><span>${label}</span></div>`;

async function load(url, name) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name} (${url}): HTTP ${res.status}`);
  return res.json();
}

function niceTicks(max, count) {
  const raw = max / count, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  return Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
}

// A plot frame with linear or sqrt x, linear y, grid and tick labels. Returns scale functions.
function frame(svg, { W, H, xMax, yMax, xLabel, yLabel, xTicks, sqrtX }) {
  svg.replaceChildren();
  const m = { l: 48, r: 14, t: 12, b: 38 };
  const fx = sqrtX ? Math.sqrt : (v) => v;
  const x = (v) => m.l + (fx(v) / fx(xMax)) * (W - m.l - m.r);
  const y = (v) => H - m.b - (v / yMax) * (H - m.t - m.b);
  for (const t of niceTicks(yMax, 5)) {
    svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), stroke: 'var(--grid)' }));
    svg.append(el('text', { x: m.l - 6, y: y(t) + 4, 'text-anchor': 'end' }, String(t)));
  }
  for (const t of xTicks || niceTicks(xMax, 8)) {
    svg.append(el('line', { x1: x(t), x2: x(t), y1: m.t, y2: H - m.b, stroke: 'var(--grid)' }));
    svg.append(el('text', { x: x(t), y: H - m.b + 15, 'text-anchor': 'middle' }, String(t)));
  }
  svg.append(el('text', { x: (m.l + W - m.r) / 2, y: H - 4, 'text-anchor': 'middle' }, xLabel));
  svg.append(el('text', { x: 12, y: (m.t + H - m.b) / 2, 'text-anchor': 'middle', transform: `rotate(-90 12 ${(m.t + H - m.b) / 2})` }, yLabel));
  return { x, y, m };
}

const path = (pts) => pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join('');

function drawReplay(r, scrubIndex) {
  const svg = $('replayChart'), s = r.steps;
  const yMax = Math.ceil(Math.max(...s.map((p) => Math.max(p.upper, p.truth)), s[0].need) / 25) * 25 + 5;
  const { x, y } = frame(svg, { W: 900, H: 320, xMax: s[s.length - 1].cycle, yMax, xLabel: 'cycle', yLabel: 'cycles of life left' });
  const band = [...s.map((p) => [x(p.cycle), y(Math.max(0, p.lower))]), ...[...s].reverse().map((p) => [x(p.cycle), y(p.upper)])];
  svg.append(el('path', { d: path(band) + 'Z', fill: 'var(--band)', stroke: 'none' }));
  svg.append(el('line', { x1: x(s[0].cycle), x2: x(s[s.length - 1].cycle), y1: y(s[0].need), y2: y(s[0].need), stroke: 'var(--muted)', 'stroke-dasharray': '4 4' }));
  svg.append(el('path', { d: path(s.map((p) => [x(p.cycle), y(p.truth)])), fill: 'none', stroke: 'var(--truth)', 'stroke-width': 2, 'stroke-dasharray': '6 3' }));
  svg.append(el('path', { d: path(s.map((p) => [x(p.cycle), y(p.point)])), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }));
  if (r.firstAct) {
    const fx = x(r.firstAct.cycle);
    svg.append(el('line', { x1: fx, x2: fx, y1: y(yMax), y2: y(0), stroke: 'var(--accent)', 'stroke-width': 1.5 }));
    const nearRight = fx > 900 * 0.7;
    svg.append(el('text', { x: nearRight ? fx - 4 : fx + 4, y: y(yMax) + 12, fill: 'var(--accent)', 'text-anchor': nearRight ? 'end' : 'start' }, `inspect from cycle ${r.firstAct.cycle}`));
  }
  const p = s[scrubIndex];
  svg.append(el('line', { x1: x(p.cycle), x2: x(p.cycle), y1: y(yMax), y2: y(0), stroke: 'var(--fg)', 'stroke-opacity': 0.35 }));
  svg.append(el('circle', { cx: x(p.cycle), cy: y(p.point), r: 4, fill: 'var(--accent)' }));
}

function showStep(r, i) {
  const p = r.steps[i];
  $('replayStats').innerHTML = stat('cycle', p.cycle) + stat('point estimate', f1(p.point)) +
    stat('90% interval', `${f1(p.lower)} – ${f1(p.upper)}`) + stat('true remaining life', p.truth);
  $('reason').textContent = p.reason;
  $('reason').classList.toggle('act', p.act);
  drawReplay(r, i);
}

function drawFleet(fl, cap, oracle) {
  for (const k of ['coverage_cqr', 'width_cqr', 'rmse']) {
    if (typeof oracle[k] !== 'number' || !Number.isFinite(oracle[k])) throw new Error(`oracle metrics missing ${k}`);
  }
  $('fleetStats').innerHTML = stat(`engines with truth inside the 90% interval (${fl.rows.filter((r) => r.inside).length} of ${fl.n}); Python reference ${oracle.coverage_cqr.toFixed(3)}`, fl.coverage.toFixed(3)) +
    stat(`mean interval width (cycles); Python reference ${f1(oracle.width_cqr)}`, f1(fl.meanWidth)) +
    stat(`RMSE of the point estimate (cycles); Python reference ${oracle.rmse.toFixed(2)}`, fl.rmse.toFixed(2));
  const svg = $('fleetChart');
  const yMax = Math.ceil(Math.max(...fl.rows.map((r) => r.upper)) / 25) * 25;
  const { x, y } = frame(svg, { W: 900, H: 300, xMax: cap, yMax, xLabel: `true remaining life (capped at ${cap})`, yLabel: 'predicted' });
  svg.append(el('line', { x1: x(0), y1: y(0), x2: x(Math.min(cap, yMax)), y2: y(Math.min(cap, yMax)), stroke: 'var(--muted)', 'stroke-dasharray': '4 4' }));
  for (const r of fl.rows) {
    const c = r.inside ? 'var(--ok)' : 'var(--bad)';
    svg.append(el('line', { x1: x(r.truth), x2: x(r.truth), y1: y(Math.max(0, r.lower)), y2: y(r.upper), stroke: c, 'stroke-opacity': 0.55, 'stroke-width': 2 }));
    const dot = el('circle', { cx: x(r.truth), cy: y(r.point), r: 3, fill: c });
    dot.append(el('title', {}, `engine ${r.unit}: truth ${r.truth}, predicted ${f1(r.point)} (${f1(r.lower)} – ${f1(r.upper)})`));
    svg.append(dot);
  }
}

function drawPolicy(curve, labels, colors) {
  const svg = $('policyChart');
  const all = Object.values(curve).flat().filter((r) => r.mean_wasted !== null);
  const yMax = Math.ceil(Math.max(...all.map((r) => r.mean_wasted)) / 20) * 20;
  const { x, y } = frame(svg, { W: 900, H: 320, xMax: 100, yMax, sqrtX: true, xTicks: [0, 1, 5, 10, 25, 50, 100], xLabel: 'late engines out of 100 (square-root scale)', yLabel: 'mean wasted cycles' });
  $('policyLegend').replaceChildren();
  Object.entries(curve).forEach(([policy, rows], i) => {
    const pts = rows.filter((r) => r.mean_wasted !== null).map((r) => [x(r.late), y(r.mean_wasted)]);
    svg.append(el('path', { d: path(pts), fill: 'none', stroke: colors[i], 'stroke-width': 2 }));
    for (const [px, py] of pts) svg.append(el('circle', { cx: px, cy: py, r: 2.6, fill: colors[i] }));
    const span = document.createElement('span');
    span.innerHTML = `<i style="background:${colors[i]}"></i>${labels[policy]}`;
    $('policyLegend').append(span);
  });
}

function fillPolicyTable(curve, labels, limit) {
  const best = bestWithin(curve, limit);
  $('policyTable').innerHTML = Object.entries(best).map(([policy, b]) => b
    ? `<tr><td>${labels[policy]}</td><td><b>${f1(b.mean_wasted)}</b> cycles</td><td>${b.late} of ${b.units}</td><td>${b.setting[0]} ${b.setting[1]}</td></tr>`
    : `<tr><td>${labels[policy]}</td><td colspan="3">no setting stays within ${limit} late</td></tr>`).join('');
}

async function main() {
  const cfg = await load('./config.json', 'config');
  const [model, metrics, engines, policy] = await Promise.all([
    load(cfg.files.model, 'model'), load(cfg.files.metrics, 'oracle metrics'),
    load(cfg.files.engines, 'engine data'), load(cfg.files.policyCurve, 'policy curve'),
  ]);
  $('dataLabel').textContent = cfg.dataLabel;
  $('leadCycles').textContent = policy.lead_cycles;

  for (const u of engines.units) $('unit').append(new Option(`engine ${u.unit} (${u.cycles.length} cycles)`, u.unit));
  $('unit').value = cfg.defaultUnit;
  $('parts').value = cfg.leadTimes.partsCycles;
  $('crew').value = cfg.leadTimes.crewCycles;
  $('buffer').value = cfg.leadTimes.bufferCycles;

  let current;
  const rerun = () => {
    const unit = engines.units.find((u) => u.unit === Number($('unit').value));
    const lead = { leadTimePartsCycles: Number($('parts').value), leadTimeCrewCycles: Number($('crew').value), safetyBufferCycles: Number($('buffer').value) };
    current = replay(model, unit, lead);
    const n = current.steps.length;
    $('scrub').max = n - 1;
    const start = current.firstAct ? current.steps.indexOf(current.firstAct) : n - 1;
    $('scrub').value = start;
    $('firstAct').textContent = current.firstAct
      ? `First "inspect" at cycle ${current.firstAct.cycle}, when the engine truly had ${current.firstAct.truth} cycles left (${current.firstAct.need} needed).`
      : `No "inspect" by the last recorded cycle (${current.steps[n - 1].cycle}); the record stops before failure.`;
    showStep(current, start);
  };
  for (const id of ['unit', 'parts', 'crew', 'buffer']) $(id).addEventListener('change', rerun);
  $('scrub').addEventListener('input', () => showStep(current, Number($('scrub').value)));
  rerun();

  drawFleet(fleetAtLast(model, engines), model.cap, metrics);

  const css = getComputedStyle(document.documentElement);
  const colors = ['--s1', '--s2', '--s3', '--s4'].map((v) => css.getPropertyValue(v).trim());
  drawPolicy(policy.curve, cfg.policyLabels, colors);
  for (const l of cfg.lateLimits) $('lateLimit').append(new Option(String(l), l));
  $('lateLimit').addEventListener('change', () => fillPolicyTable(policy.curve, cfg.policyLabels, Number($('lateLimit').value)));
  fillPolicyTable(policy.curve, cfg.policyLabels, cfg.lateLimits[0]);
}

main().catch((e) => {
  const box = $('loadError');
  box.hidden = false;
  box.textContent = `Could not start: ${e.message}. Nothing below is shown, because it would not be real.`;
  for (const s of document.querySelectorAll('section:not(#loadError)')) s.hidden = true;
});
