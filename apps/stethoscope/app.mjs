// Stethoscope UI: phone sensors -> 1 s windows -> core (via listen.mjs) -> verdict. Nothing shown is assumed.
import { logBands } from '../../core/index.mjs';
import { MODES, windowVector, learn, judge } from './listen.mjs';

const $ = (id) => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
let cfg, store;
let consumer = null;   // receives each finished window vector while learning or listening
let current = null;    // record for the current machine + spot
const sensors = { source: 'sensors', recording: null, started: false, mode: null, motionTimes: [], buf: { x: [], y: [], z: [] }, spectra: [], analyser: null, audio: null, dropped: 0, ticks: 0, windowsSeen: 0, everMotion: false, lowRateWarned: false };
let pendingPhoto = null; // photo of the spot chosen before 'Learn normal'

// ---------- storage: IndexedDB, or memory with a visible warning ----------
async function openStore() {
  if (!('indexedDB' in window)) throw new Error('IndexedDB is not available in this browser');
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('tappet-stethoscope', 1);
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
  return { get: (k) => tx('readonly', (s) => s.get(k)), put: (v) => tx('readwrite', (s) => s.put(v)), all: () => tx('readonly', (s) => s.getAll()) };
}
function memoryStore() {
  const m = new Map();
  return { get: async (k) => m.get(k), put: async (v) => { m.set(v.key, v); }, all: async () => [...m.values()] };
}

// ---------- sensors ----------
function onMotion(e) {
  const a = e.accelerationIncludingGravity;
  if (!a || a.x === null || a.y === null || a.z === null) return;
  sensors.motionTimes.push(performance.now());
  sensors.everMotion = true;
  sensors.buf.x.push(a.x); sensors.buf.y.push(a.y); sensors.buf.z.push(a.z);
}

function measuredMotionHz() {
  const now = performance.now();
  sensors.motionTimes = sensors.motionTimes.filter((t) => now - t <= 5000);
  const t = sensors.motionTimes;
  return t.length >= 2 ? (t.length - 1) / ((t[t.length - 1] - t[0]) / 1000) : null;
}

function setMode(mode, why) {
  sensors.mode = mode;
  $('mode').textContent = MODES[mode];
  if (why) addNote(why);
  refreshButtons();
}

function addNote(text, cls) {
  const p = document.createElement('span');
  p.textContent = text + ' ';
  if (cls) p.className = cls;
  $('sensorNote').append(p);
}

async function start() {
  $('start').disabled = true;
  let motionOk = false, audioOk = false;
  try {
    if (typeof DeviceMotionEvent === 'undefined') throw new Error('this browser has no motion sensor API');
    const perm = typeof DeviceMotionEvent.requestPermission === 'function' ? await DeviceMotionEvent.requestPermission() : 'granted';
    if (perm !== 'granted') throw new Error(`permission ${perm}`);
    window.addEventListener('devicemotion', onMotion);
    motionOk = true;
  } catch (e) { addNote(`Accelerometer off: ${e.message}.`, 'warn'); }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    const trackRate = stream.getAudioTracks()[0].getSettings().sampleRate;
    let ctx;
    try { ctx = trackRate ? new AudioContext({ sampleRate: trackRate }) : new AudioContext(); }
    catch (e) { addNote(`The browser refused a ${trackRate} Hz audio context (${e.message}), so it uses its default rate.`, 'warn'); ctx = new AudioContext(); }
    await ctx.resume();
    const an = ctx.createAnalyser();
    an.fftSize = cfg.audio.fftSize;
    an.smoothingTimeConstant = 0;
    ctx.createMediaStreamSource(stream).connect(an);
    sensors.analyser = an;
    sensors.audio = { sampleRate: ctx.sampleRate, trackRate, bands: logBands(cfg.audio.bands, cfg.audio.minHz, ctx.sampleRate / 2) };
    $('audioHz').textContent = `${trackRate ? trackRate : '?'} / ${ctx.sampleRate} Hz`;
    if (trackRate && ctx.sampleRate !== trackRate) addNote(`Audio is processed at ${ctx.sampleRate} Hz, so sound above ${ctx.sampleRate / 2} Hz is not seen.`, 'warn');
    audioOk = true;
  } catch (e) { addNote(`Microphone off: ${e.message}.`, 'warn'); }

  if (!motionOk && !audioOk) {
    addNote('No sensor is available, so nothing can be measured.', 'err');
    $('start').disabled = false;
    return;
  }
  setMode(motionOk && audioOk ? 'both' : motionOk ? 'motion' : 'audio');
  sensors.started = true;
  $('start').textContent = 'Listening to sensors';
  keepAwake();
  startTicking();
}

const startTicking = () => setInterval(tick, (1000 * cfg.windowSeconds) / cfg.audio.snapshotsPerWindow);

// ---------- a real recording instead of sensors (for judges and anyone without a machine at hand) ----------
// The recording is played into the same AnalyserNode the microphone uses, so windowVector, learn and judge are unchanged.
async function fetchOk(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r; }

async function startRecording() {
  $('start').disabled = true; $('startRec').disabled = true;
  try {
    const man = await (await fetchOk('./samples/manifest.json')).json();
    let ctx;
    try { ctx = new AudioContext({ sampleRate: man.sampleRate }); }
    catch (e) { addNote(`The browser refused a ${man.sampleRate} Hz audio context (${e.message}), so it resamples the recording.`, 'warn'); ctx = new AudioContext(); }
    await ctx.resume();
    const an = ctx.createAnalyser();
    an.fftSize = cfg.audio.fftSize;
    an.smoothingTimeConstant = 0;
    const speaker = ctx.createGain();
    speaker.gain.value = 0.5;
    speaker.connect(ctx.destination);
    const buffers = new Map();
    const rec = { ctx, an, speaker, man, buffers, src: null, track: null };
    rec.load = async (id) => {
      if (!buffers.has(id)) {
        const t = man.tracks.find((x) => x.id === id);
        if (!t) throw new Error(`no track ${id}`);
        buffers.set(id, await ctx.decodeAudioData(await (await fetchOk(`./samples/${t.file}`)).arrayBuffer()));
      }
      return buffers.get(id);
    };
    // Start a track from its beginning and begin a fresh window, so windows line up with the recording.
    rec.play = async (id) => {
      const buf = await rec.load(id);
      if (rec.src) rec.src.stop();
      rec.src = ctx.createBufferSource();
      rec.src.buffer = buf;
      rec.src.loop = true;
      rec.src.connect(an); rec.src.connect(speaker);
      rec.src.start();
      rec.track = id;
      sensors.spectra = []; sensors.ticks = 0;
      $('recTrack').value = id;
    };
    sensors.recording = rec;
    sensors.source = 'recording';
    sensors.analyser = an;
    sensors.audio = { sampleRate: ctx.sampleRate, trackRate: man.sampleRate, bands: logBands(cfg.audio.bands, cfg.audio.minHz, ctx.sampleRate / 2) };
    $('audioHz').textContent = `${man.sampleRate} (recording) / ${ctx.sampleRate} Hz`;
    $('recTrack').replaceChildren(...man.tracks.map((t) => new Option(t.label, t.id)));
    $('recNote').textContent = man.credit;
    $('recBox').hidden = false;
    await rec.play(man.tracks[0].id);
    setMode('audio', 'Using a real recording instead of the phone\'s sensors.');
    if (!$('machine').value.trim()) $('machine').value = man.machine;
    if (!$('spot').value.trim()) $('spot').value = man.spot;
    addNote(`Learn plays the first recording (${man.learnSeconds} s, the full learn). Then pick another recording and Listen.`);
    sensors.started = true;
    $('startRec').textContent = 'Playing a recording';
    startTicking();
    await loadMachine();
  } catch (e) {
    addNote(`Recording could not start: ${e.message}.`, 'err');
    $('start').disabled = false; $('startRec').disabled = false;
  }
}

async function onTrackChange() {
  const rec = sensors.recording;
  if (!rec) return;
  try { await rec.play($('recTrack').value); }
  catch (e) { addNote(`Could not play that recording: ${e.message}.`, 'err'); }
}

let wakeLock = null;
async function keepAwake() {
  if (!('wakeLock' in navigator)) { addNote('This browser cannot keep the screen on; keep tapping it during long runs.', 'warn'); return; }
  try { wakeLock = await navigator.wakeLock.request('screen'); }
  catch (e) { addNote(`Screen may sleep: ${e.message}.`, 'warn'); }
}
document.addEventListener('visibilitychange', () => { if (sensors.started && document.visibilityState === 'visible' && (!wakeLock || wakeLock.released)) keepAwake(); });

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
  const hz = measuredMotionHz();
  $('motionHz').textContent = hz === null ? (sensors.mode === 'audio' ? 'off' : 'no events') : `${hz.toFixed(1)} Hz`;
  $('motionHz').className = hz !== null && hz < cfg.motion.minHz ? 'warn' : '';
  if (hz !== null && hz < cfg.motion.minHz && !sensors.lowRateWarned) {
    sensors.lowRateWarned = true;
    addNote(`Motion runs at ${hz.toFixed(1)} Hz, below ${cfg.motion.minHz} Hz, so the accelerometer only sees vibration below ${(hz / 2).toFixed(1)} Hz; faster changes come from the microphone.`, 'warn');
  }
  if (sensors.mode === 'both' && !sensors.everMotion && sensors.windowsSeen >= 3) {
    setMode('audio', 'Motion permission was given but no motion events arrived (no accelerometer?), so it switched to microphone only.');
  }
  const v = windowVector({ motion: sensors.buf, spectra: sensors.spectra }, sensors.mode, cfg, sensors.audio);
  sensors.buf = { x: [], y: [], z: [] };
  sensors.spectra = [];
  if (v === null) { sensors.dropped++; $('dropped').textContent = sensors.dropped; return; }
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
    $('learnedAt').textContent = 'not yet'; $('minP').textContent = '–'; $('status').textContent = '–';
    renderHistory([]); renderFalseAlarms([]);
    return;
  }
  const n = current.normal.calScores.length;
  $('learnedAt').textContent = `${fmtDate(current.learnedAt)} (${MODES[current.mode]})`;
  $('minP').textContent = `can't alarm below p = ${current.normal.minP.toFixed(4)} (1/${n + 1}) until more history`;
  const since = changedSince(current.listens);
  const last = current.listens[current.listens.length - 1];
  $('status').textContent = since ? `changed since ${fmtDate(since)}` : last ? `same as normal (${fmtDate(last.at)})` : 'no listens yet';
  $('status').className = since ? 'err' : '';
  renderHistory(current.listens);
  renderFalseAlarms(current.listens);
  showPhoto(current.spotPhoto || null);
}

function showPhoto(url) {
  $('spotImg').hidden = !url;
  if (url) $('spotImg').src = url; else $('spotImg').removeAttribute('src');
}

// Photo of the spot, shrunk so it fits in IndexedDB next to the model.
async function photoDataUrl(file) {
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, cfg.photo.maxPx / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', cfg.photo.jpegQuality);
}

async function onPhoto() {
  const file = $('spotPhoto').files[0];
  if (!file) return;
  let url;
  try { url = await photoDataUrl(file); }
  catch (e) { $('photoNote').textContent = `Photo not used: ${e.message}.`; $('photoNote').className = 'note warn'; return; }
  showPhoto(url);
  if (!current) { pendingPhoto = url; $('photoNote').textContent = 'Photo will be saved with the normal you learn next.'; $('photoNote').className = 'note'; return; }
  current.spotPhoto = url;
  try { await store.put(current); $('photoNote').textContent = 'Photo saved for this spot.'; $('photoNote').className = 'note'; }
  catch (e) { $('photoNote').textContent = `Photo not saved: ${e.message}.`; $('photoNote').className = 'note warn'; }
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
  const W = known.reduce((s, l) => s + l.windows, 0), F = known.reduce((s, l) => s + l.flagged, 0);
  const alarms = known.filter((l) => l.changed).length;
  $('faStats').innerHTML = `<dt>Known-normal listens</dt><dd>${known.length}</dd>` +
    `<dt>…that said "changed" (false alarms)</dt><dd>${alarms} of ${known.length}</dd>` +
    `<dt>Seconds at p ≤ ${cfg.alpha}</dt><dd>${F} of ${W}</dd>` +
    `<dt>Expected on a normal machine</dt><dd>about ${(cfg.alpha * W).toFixed(1)}</dd>`;
  $('faNote').textContent = known.length
    ? 'If the observed count is far above the expected one, the false-alarm promise does not hold on this machine: nearby noise, or the phone moved. Say so; do not hide it.'
    : 'Tick "I know this machine is normal" before a listen to count it here.';
}

function refreshButtons() {
  const busy = consumer !== null, named = !keyOf().startsWith('|') && !keyOf().endsWith('|');
  $('learn').disabled = !sensors.started || busy || !named;
  const sameMode = current && current.mode === sensors.mode;
  $('listen').disabled = !sensors.started || busy || !current || !sameMode;
  $('recTrack').disabled = busy;
  if (current && sensors.started && !sameMode) $('listenPhase').textContent = `Normal was learned with ${MODES[current.mode]}; sensors now run ${MODES[sensors.mode]}. Learn again or fix permissions.`;
}

// ---------- learn ----------
async function startLearn() {
  if (sensors.recording) await sensors.recording.play(sensors.recording.man.tracks[0].id);
  const secs = $('quick').checked ? cfg.quickLearn : cfg.learn;
  const need = secs.fitSeconds + secs.calSeconds;
  const windows = [];
  const key = keyOf(), [machine, spot] = key.split('|');
  consumer = async (v) => {
    windows.push(v);
    const n = windows.length;
    $('learnBar').style.width = `${(100 * n) / need}%`;
    $('learnPhase').textContent = n <= secs.fitSeconds ? `learning the center: ${n} of ${secs.fitSeconds} s` : `calibrating the false-alarm rate: ${n - secs.fitSeconds} of ${secs.calSeconds} s`;
    if (n < need) return;
    consumer = null;
    const normal = learn(windows, cfg, secs);
    current = { key, machine, spot, mode: sensors.mode, normal, learnedAt: new Date().toISOString(), learnSeconds: secs, listens: [], spotPhoto: pendingPhoto ?? current?.spotPhoto ?? null };
    pendingPhoto = null;
    try { await store.put(current); $('learnPhase').textContent = 'Normal learned and saved on this phone.'; }
    catch (e) { $('learnPhase').textContent = `Normal learned, but not saved: ${e.message}.`; }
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
  const el = (tag, a, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; return e; };
  const yMax = Math.max(cfg.cusum.h * 1.25, ...r.S, ...r.surprise);
  const x = (i) => m.l + (i / cfg.listenSeconds) * (W - m.l - m.r), y = (v) => H - m.b - (v / yMax) * (H - m.t - m.b);
  for (let t = 0; t <= cfg.listenSeconds; t += 10) svg.append(el('text', { x: x(t), y: H - 6, 'text-anchor': 'middle' }, `${t}s`));
  svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(0), y2: y(0), stroke: 'var(--line)' }));
  const bw = (W - m.l - m.r) / cfg.listenSeconds;
  r.surprise.forEach((s, i) => svg.append(el('rect', { x: x(i) + 1, y: y(s), width: Math.max(1, bw - 2), height: y(0) - y(s), fill: 'var(--bar)' })));
  svg.append(el('line', { x1: m.l, x2: W - m.r, y1: y(cfg.cusum.h), y2: y(cfg.cusum.h), stroke: 'var(--bad)', 'stroke-dasharray': '4 4' }));
  svg.append(el('text', { x: W - m.r, y: y(cfg.cusum.h) - 4, 'text-anchor': 'end' }, `alarm level h = ${cfg.cusum.h}`));
  svg.append(el('path', { d: r.S.map((s, i) => `${i ? 'L' : 'M'}${(x(i) + bw / 2).toFixed(1)},${y(s).toFixed(1)}`).join(''), fill: 'none', stroke: 'var(--accent)', 'stroke-width': 2 }));
  $('chartNote').textContent = `Bars: surprise per second, −ln p. Line: CUSUM, which adds up surprise above k = ${cfg.cusum.k} and says "changed" when it crosses h. One loud second is not enough; a sustained change is.`;
}

function showVerdict(r, live) {
  $('verdict').className = `verdict ${r.changed ? 'changed' : 'same'}`;
  $('verdict').textContent = r.changed ? 'Changed' : live ? 'Same so far' : 'Same as normal';
  const parts = [`${r.flagged} of ${r.windows} seconds had p ≤ ${cfg.alpha} (about ${r.expectedFlagged.toFixed(1)} expected on a normal machine).`];
  if (r.changed) parts.unshift(`The change started around second ${r.onsetIndex + 1} and crossed the alarm level at second ${r.alarmIndex + 1}.`);
  $('verdictNote').textContent = parts.join(' ');
  drawChart(r);
}

async function startListen() {
  if (sensors.recording) await sensors.recording.play($('recTrack').value);
  const windows = [], knownNormal = $('knownNormal').checked, rec = current;
  consumer = async (v) => {
    windows.push(v);
    const r = judge(rec.normal, windows, cfg);
    $('listenBar').style.width = `${(100 * windows.length) / cfg.listenSeconds}%`;
    $('listenPhase').textContent = `listening: ${windows.length} of ${cfg.listenSeconds} s`;
    showVerdict(r, windows.length < cfg.listenSeconds);
    if (windows.length < cfg.listenSeconds) return;
    consumer = null;
    rec.listens.push({ at: new Date().toISOString(), source: sensors.recording ? `recording:${sensors.recording.track}` : 'sensors', changed: r.changed, onsetIndex: r.onsetIndex, alarmIndex: r.alarmIndex, flagged: r.flagged, windows: r.windows, knownNormal });
    try { await store.put(rec); $('listenPhase').textContent = 'Listen saved.'; }
    catch (e) { $('listenPhase').textContent = `Listen not saved: ${e.message}.`; }
    $('knownNormal').checked = false;
    renderMachine();
  };
  $('verdict').textContent = ''; $('verdictNote').textContent = '';
  refreshButtons();
}

async function refreshMachineList() {
  const all = await store.all();
  $('machines').replaceChildren(...[...new Set(all.map((r) => r.machine))].map((m) => new Option(m)));
}

async function main() {
  const res = await fetch('./config.json');
  if (!res.ok) throw new Error(`config.json: HTTP ${res.status}`);
  cfg = await res.json();
  $('learnText').textContent = `Keep the machine running normally and the phone still on its spot: ${cfg.learn.fitSeconds} s to learn its normal, then ${cfg.learn.calSeconds} s to calibrate the false-alarm rate.`;
  $('quickText').textContent = `Quick learn for demos: ${cfg.quickLearn.fitSeconds} s + ${cfg.quickLearn.calSeconds} s. Faster, but it can't alarm on a single second below p = 1/${cfg.quickLearn.calSeconds + 1}.`;
  $('listen').textContent = `Listen ${cfg.listenSeconds} s`;
  try { store = await openStore(); }
  catch (e) { store = memoryStore(); $('storeNote').textContent = `History is kept only until you close this page: ${e.message}.`; $('storeNote').className = 'note warn'; }
  await refreshMachineList();
  $('start').addEventListener('click', start);
  $('startRec').addEventListener('click', startRecording);
  $('recTrack').addEventListener('change', onTrackChange);
  $('learn').addEventListener('click', startLearn);
  $('listen').addEventListener('click', startListen);
  $('spotPhoto').addEventListener('change', onPhoto);
  for (const id of ['machine', 'spot']) { $(id).addEventListener('change', loadMachine); $(id).addEventListener('input', refreshButtons); }
  renderMachine();
}

main().catch((e) => { addNote(`Could not start: ${e.message}`, 'err'); $('start').disabled = true; });
