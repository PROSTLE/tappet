// Laptop Fan UI: microphone -> 1 s windows -> core (via listen.mjs) -> verdict. Nothing shown is assumed.
import { logBands } from '../../core/index.mjs';
import { windowVector, learn, judge } from './listen.mjs';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';

let cfg;
let consumer = null;   // receives each finished window vector while learning or listening
let current = null;    // record for the current machine + spot

const sensors = {
  started: false,
  spectra: [],
  analyser: null,
  audioInfo: null,
  ticks: 0,
  windowsSeen: 0,
  dropped: 0,
};

// ---------- storage: IndexedDB, or memory with a visible warning ----------
async function openStore() {
  if (!('indexedDB' in window)) throw new Error('IndexedDB is not available in this browser');
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('tappet-laptop-fan', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('machines', { keyPath: 'key' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const tx = (mode, fn) => new Promise((res, rej) => {
    const t = db.transaction('machines', mode);
    const req = fn(t.objectStore('machines'));
    t.oncomplete = () => res(req.result);
    t.onerror = () => rej(t.error);
  });
  return {
    get: (k) => tx('readonly', (s) => s.get(k)),
    put: (v) => tx('readwrite', (s) => s.put(v)),
    all: () => tx('readonly', (s) => s.getAll()),
  };
}

function memoryStore() {
  const m = new Map();
  return {
    get: async (k) => m.get(k),
    put: async (v) => { m.set(v.key, v); },
    all: async () => [...m.values()],
  };
}

let store;

// ---------- audio ----------
function addNote(text, cls) {
  const p = document.createElement('span');
  p.textContent = text + ' ';
  if (cls) p.className = cls;
  $('sensorNote').append(p);
}

async function start() {
  $('start').disabled = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const trackRate = stream.getAudioTracks()[0].getSettings().sampleRate;
    let ctx;
    try {
      ctx = trackRate ? new AudioContext({ sampleRate: trackRate }) : new AudioContext();
    } catch (e) {
      addNote(`The browser refused a ${trackRate} Hz audio context (${e.message}), so it uses its default rate.`, 'warn');
      ctx = new AudioContext();
    }
    await ctx.resume();
    const an = ctx.createAnalyser();
    an.fftSize = cfg.audio.fftSize;
    an.smoothingTimeConstant = 0;
    ctx.createMediaStreamSource(stream).connect(an);
    sensors.analyser = an;
    // fMax is always ctx.sampleRate / 2 — the actual Nyquist of the context we got.
    const nyquist = ctx.sampleRate / 2;
    sensors.audioInfo = {
      sampleRate: ctx.sampleRate,
      trackRate,
      bands: logBands(cfg.audio.bands, cfg.audio.minHz, nyquist),
    };
    $('audioHz').textContent = `${trackRate ? trackRate : '?'} / ${ctx.sampleRate} Hz (Nyquist ${nyquist} Hz)`;
    if (trackRate && ctx.sampleRate !== trackRate) {
      addNote(`Audio is processed at ${ctx.sampleRate} Hz, so sound above ${nyquist} Hz is not seen.`, 'warn');
    }
  } catch (e) {
    addNote(`Microphone unavailable: ${e.message}.`, 'err');
    $('start').disabled = false;
    return;
  }

  sensors.started = true;
  $('start').textContent = 'Listening to microphone';
  setInterval(tick, (1000 * cfg.windowSeconds) / cfg.audio.snapshotsPerWindow);
  refreshButtons();
}

function tick() {
  if (sensors.analyser) {
    const s = new Float32Array(sensors.analyser.frequencyBinCount);
    sensors.analyser.getFloatFrequencyData(s);
    sensors.spectra.push(s);
  }
  sensors.ticks++;
  if (sensors.ticks % cfg.audio.snapshotsPerWindow === 0) closeWindow();
}

function closeWindow() {
  sensors.windowsSeen++;
  const v = windowVector(sensors.spectra, cfg, sensors.audioInfo);
  sensors.spectra = [];
  if (v === null) {
    sensors.dropped++;
    $('dropped').textContent = sensors.dropped;
    return;
  }
  if (consumer) consumer(v);
}

// ---------- machine records ----------
const keyOf = () => `${$('machine').value.trim()}|${$('spot').value.trim()}`;
const fmtDate = (iso) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

async function loadMachine() {
  const key = keyOf();
  current = key.startsWith('|') || key.endsWith('|') ? null : (await store.get(key)) || null;
  renderMachine();
}

function changedSince(listens) {
  let since = null;
  for (let i = listens.length - 1; i >= 0 && listens[i].changed; i--) since = listens[i].at;
  return since;
}

function renderMachine() {
  refreshButtons();
  if (!current) {
    $('learnedAt').textContent = 'not yet';
    $('minP').textContent = '—';
    $('status').textContent = '—';
    renderHistory([]);
    renderFalseAlarms([]);
    return;
  }
  const n = current.normal.calScores.length;
  $('learnedAt').textContent = fmtDate(current.learnedAt);
  $('minP').textContent = `can't alarm below p = ${current.normal.minP.toFixed(4)} (1/${n + 1}) until more history`;
  const since = changedSince(current.listens);
  const last = current.listens[current.listens.length - 1];
  $('status').textContent = since
    ? `changed since ${fmtDate(since)}`
    : last ? `same as normal (${fmtDate(last.at)})` : 'no listens yet';
  $('status').className = since ? 'err' : '';
  renderHistory(current.listens);
  renderFalseAlarms(current.listens);
}

function renderHistory(listens) {
  const ul = $('history');
  ul.replaceChildren();
  if (!listens.length) { ul.innerHTML = '<li class="note">No listens yet.</li>'; return; }
  for (const l of [...listens].reverse()) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="pill ${l.changed ? 'changed' : 'same'}">${l.changed ? 'changed' : 'same'}</span>${fmtDate(l.at)} · ${l.flagged} of ${l.windows} s at p ≤ ${cfg.alpha}${l.knownNormal ? ' · known normal' : ''}`;
    ul.append(li);
  }
}

function renderFalseAlarms(listens) {
  const known = listens.filter((l) => l.knownNormal);
  const W = known.reduce((s, l) => s + l.windows, 0);
  const F = known.reduce((s, l) => s + l.flagged, 0);
  const alarms = known.filter((l) => l.changed).length;
  $('faStats').innerHTML =
    `<dt>Known-normal listens</dt><dd>${known.length}</dd>` +
    `<dt>…that said "changed" (false alarms)</dt><dd>${alarms} of ${known.length}</dd>` +
    `<dt>Seconds at p ≤ ${cfg.alpha}</dt><dd>${F} of ${W}</dd>` +
    `<dt>Expected on a normal machine</dt><dd>about ${(cfg.alpha * W).toFixed(1)}</dd>`;
  $('faNote').textContent = known.length
    ? 'If the observed count is far above the expected one, the false-alarm promise does not hold on this machine: nearby noise, or the laptop moved. Say so; do not hide it.'
    : 'Tick "I know this machine is normal" before a listen to count it here.';
}

function refreshButtons() {
  const busy = consumer !== null;
  const named = !keyOf().startsWith('|') && !keyOf().endsWith('|');
  $('learn').disabled = !sensors.started || busy || !named;
  $('listen').disabled = !sensors.started || busy || !current;
}

// ---------- learn ----------
function startLearn() {
  const secs = $('quick').checked ? cfg.quickLearn : cfg.learn;
  const need = secs.fitSeconds + secs.calSeconds;
  const windows = [];
  const key = keyOf();
  const [machine, spot] = key.split('|');

  consumer = async (v) => {
    windows.push(v);
    const n = windows.length;
    $('learnBar').style.width = `${(100 * n) / need}%`;
    $('learnPhase').textContent = n <= secs.fitSeconds
      ? `learning the center: ${n} of ${secs.fitSeconds} s`
      : `calibrating the false-alarm rate: ${n - secs.fitSeconds} of ${secs.calSeconds} s`;
    if (n < need) return;
    consumer = null;
    const normal = learn(windows, cfg, secs);
    current = {
      key, machine, spot,
      normal,
      learnedAt: new Date().toISOString(),
      learnSeconds: secs,
      listens: [],
    };
    try {
      await store.put(current);
      $('learnPhase').textContent = 'Normal learned and saved.';
    } catch (e) {
      $('learnPhase').textContent = `Normal learned, but not saved: ${e.message}.`;
    }
    await refreshMachineList();
    renderMachine();
  };

  $('learnPhase').textContent = 'starting…';
  refreshButtons();
}

// ---------- listen ----------
function drawChart(r) {
  const svg = $('chart'), W = 600, H = 170, m = { l: 30, r: 8, t: 8, b: 22 };
  svg.replaceChildren();
  const el = (tag, a, text) => {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(a)) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const yMax = Math.max(cfg.cusum.h * 1.25, ...r.S, ...r.surprise);
  const x = (i) => m.l + (i / cfg.listenSeconds) * (W - m.l - m.r);
  const y = (v) => H - m.b - (v / yMax) * (H - m.t - m.b);
  for (let t = 0; t <= cfg.listenSeconds; t += 5) {
    svg.append(el('text', { x: x(t), y: H - 6, 'text-anchor': 'middle' }, `${t}s`));
  }
  svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), stroke: 'var(--line)' }));
  const bw = (W - m.l - m.r) / cfg.listenSeconds;
  r.surprise.forEach((s, i) => svg.append(el('rect', {
    x: x(i) + 1, y: y(s),
    width: Math.max(1, bw - 2), height: y(0) - y(s),
    fill: 'var(--bar)',
  })));
  svg.append(el('line', {
    x1: m.l, x2: W - m.r,
    y1: y(cfg.cusum.h), y2: y(cfg.cusum.h),
    stroke: 'var(--bad)', 'stroke-dasharray': '4 4',
  }));
  svg.append(el('text', { x: W - m.r, y: y(cfg.cusum.h) - 4, 'text-anchor': 'end' },
    `alarm level h = ${cfg.cusum.h}`));
  svg.append(el('path', {
    d: r.S.map((s, i) => `${i ? 'L' : 'M'}${(x(i) + bw / 2).toFixed(1)},${y(s).toFixed(1)}`).join(''),
    fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2,
  }));
  $('chartNote').textContent = `Bars: surprise per second, −ln p. Line: CUSUM, which adds up surprise above k = ${cfg.cusum.k} and says "changed" when it crosses h. One loud second is not enough; a sustained change is.`;
}

function showVerdict(r, live) {
  $('verdict').className = `verdict ${r.changed ? 'changed' : 'same'}`;
  $('verdict').textContent = r.changed ? 'Changed' : live ? 'Same so far' : 'Same as normal';
  const parts = [
    `${r.flagged} of ${r.windows} seconds had p ≤ ${cfg.alpha} (about ${r.expectedFlagged.toFixed(1)} expected on a normal machine).`,
  ];
  if (r.changed) {
    parts.unshift(`The change started around second ${r.onsetIndex + 1} and crossed the alarm level at second ${r.alarmIndex + 1}.`);
  }
  $('verdictNote').textContent = parts.join(' ');
  drawChart(r);
}

function startListen() {
  const windows = [];
  const knownNormal = $('knownNormal').checked;
  const rec = current;

  consumer = async (v) => {
    windows.push(v);
    const r = judge(rec.normal, windows, cfg);
    $('listenBar').style.width = `${(100 * windows.length) / cfg.listenSeconds}%`;
    $('listenPhase').textContent = `listening: ${windows.length} of ${cfg.listenSeconds} s`;
    showVerdict(r, windows.length < cfg.listenSeconds);
    if (windows.length < cfg.listenSeconds) return;
    consumer = null;
    rec.listens.push({
      at: new Date().toISOString(),
      changed: r.changed,
      onsetIndex: r.onsetIndex,
      alarmIndex: r.alarmIndex,
      flagged: r.flagged,
      windows: r.windows,
      knownNormal,
    });
    try {
      await store.put(rec);
      $('listenPhase').textContent = 'Listen saved.';
    } catch (e) {
      $('listenPhase').textContent = `Listen not saved: ${e.message}.`;
    }
    $('knownNormal').checked = false;
    renderMachine();
  };

  $('verdict').textContent = '';
  $('verdictNote').textContent = '';
  refreshButtons();
}

async function refreshMachineList() {
  const all = await store.all();
  $('machines').replaceChildren(
    ...[...new Set(all.map((r) => r.machine))].map((m) => new Option(m))
  );
}

async function main() {
  const res = await fetch('./config.json');
  if (!res.ok) throw new Error(`config.json: HTTP ${res.status}`);
  cfg = await res.json();

  $('learnText').textContent =
    `Keep the laptop running and the microphone unobstructed: ${cfg.learn.fitSeconds} s to learn its normal, then ${cfg.learn.calSeconds} s to calibrate the false-alarm rate.`;
  $('quickText').textContent =
    `Quick learn for demos: ${cfg.quickLearn.fitSeconds} s + ${cfg.quickLearn.calSeconds} s. Faster, but it can't alarm on a single second below p = 1/${cfg.quickLearn.calSeconds + 1}.`;
  $('listen').textContent = `Listen ${cfg.listenSeconds} s`;

  try {
    store = await openStore();
  } catch (e) {
    store = memoryStore();
    $('storeNote').textContent = `History is kept only until you close this page: ${e.message}.`;
    $('storeNote').className = 'note warn';
  }

  await refreshMachineList();

  $('start').addEventListener('click', start);
  $('learn').addEventListener('click', startLearn);
  $('listen').addEventListener('click', startListen);

  for (const id of ['machine', 'spot']) {
    $(id).addEventListener('change', loadMachine);
    $(id).addEventListener('input', refreshButtons);
  }

  renderMachine();
}

main().catch((e) => { addNote(`Could not start: ${e.message}`, 'err'); $('start').disabled = true; });
