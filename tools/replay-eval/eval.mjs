// Replays real recordings through the browser's own AnalyserNode and the Stethoscope's own listen.mjs,
// with the app's config unchanged. Nothing here is tuned to the recordings; the protocol is fixed in PROTOCOL.
import { logBands } from '../../core/index.mjs';
import { windowVector, learn, judge } from '../../apps/stethoscope/listen.mjs';

export const PROTOCOL = {
  learnClips: 18,        // first 18 normal clips = 180 s = the app's full learn (60 s fit + 120 s calibrate)
  heldOutNormal: [18, 78], // the next 60 normal clips, never used for learning
  listenClips: 6,        // 6 clips x 10 s = one 60 s listen
  faultClips: 36,        // first 36 abnormal clips
  mixedNormalClips: 3,   // "fault appears mid-listen": 30 s held-out normal, then 30 s abnormal
};

async function decode(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  const ctx = new OfflineAudioContext(1, 1, 16000);
  return ctx.decodeAudioData(await r.arrayBuffer());
}

// Concatenate clips (all must share one sample rate) into one buffer.
function concat(buffers) {
  const sr = buffers[0].sampleRate;
  for (const b of buffers) if (b.sampleRate !== sr) throw new Error('clips have different sample rates');
  const len = buffers.reduce((s, b) => s + b.length, 0), out = new Float32Array(len);
  let o = 0; for (const b of buffers) { out.set(b.getChannelData(0), o); o += b.length; }
  return { sr, data: out };
}

// Exactly what the app does live: an AnalyserNode (smoothing 0, cfg fftSize) read cfg.audio.snapshotsPerWindow
// times per window; each window becomes one feature vector through the app's windowVector().
export async function windowsFor({ sr, data }, cfg) {
  const ctx = new OfflineAudioContext(1, data.length, sr);
  const buf = ctx.createBuffer(1, data.length, sr); buf.copyToChannel(data, 0);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const an = ctx.createAnalyser(); an.fftSize = cfg.audio.fftSize; an.smoothingTimeConstant = 0;
  src.connect(an); an.connect(ctx.destination);
  const audioInfo = { sampleRate: sr, bands: logBands(cfg.audio.bands, cfg.audio.minHz, sr / 2) };
  const per = cfg.audio.snapshotsPerWindow, dt = cfg.windowSeconds / per;
  // Snapshot i is taken one render quantum (128 frames) before i * dt, so the last one still lies inside the audio
  // (an offline context cannot suspend at its very end). Each snapshot still sees the latest fftSize samples.
  const nSnap = Math.floor(Math.round((data.length / sr) / dt * 1e6) / 1e6), q = 128 / sr, spectra = [];
  for (let i = 1; i <= nSnap; i++) {
    ctx.suspend(i * dt - q).then(() => { const s = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(s); spectra.push(s); ctx.resume(); });
  }
  src.start(0);
  await ctx.startRendering();
  const windows = [];
  for (let w = 0; w + per <= spectra.length; w += per) {
    const v = windowVector({ spectra: spectra.slice(w, w + per) }, 'audio', cfg, audioInfo);
    if (v === null) throw new Error('window produced no vector');
    windows.push(v);
  }
  return windows;
}

export async function evaluateMachine(base, cfg, list, P = PROTOCOL) {
  const load = (kind, names) => Promise.all(names.map((n) => decode(`${base}/${kind}/${n}`)));
  const normalNames = list.normal, faultNames = list.abnormal;
  if (normalNames.length < P.heldOutNormal[1]) throw new Error(`need ${P.heldOutNormal[1]} normal clips, have ${normalNames.length}`);
  if (faultNames.length < P.faultClips) throw new Error(`need ${P.faultClips} abnormal clips, have ${faultNames.length}`);
  const normal = await load('normal', normalNames.slice(0, P.heldOutNormal[1]));
  const fault = await load('abnormal', faultNames.slice(0, P.faultClips));
  const out = { learn: {}, results: {} };
  const learnWin = await windowsFor(concat(normal.slice(0, P.learnClips)), cfg);
  const variants = { full: cfg.learn, quick: cfg.quickLearn };
  const held = normal.slice(P.heldOutNormal[0], P.heldOutNormal[1]);
  const listens = (clips) => { const L = []; for (let i = 0; i + P.listenClips <= clips.length; i += P.listenClips) L.push(clips.slice(i, i + P.listenClips)); return L; };
  const normalListens = await Promise.all(listens(held).map((c) => windowsFor(concat(c), cfg)));
  const faultListens = await Promise.all(listens(fault).map((c) => windowsFor(concat(c), cfg)));
  const mixed = [];
  for (let i = 0; i < faultListens.length; i++) {
    const n = held.slice(i * P.mixedNormalClips, (i + 1) * P.mixedNormalClips), f = fault.slice(i * P.mixedNormalClips, (i + 1) * P.mixedNormalClips);
    mixed.push({ faultStart: Math.round(n.reduce((s, b) => s + b.duration, 0) / cfg.windowSeconds), windows: await windowsFor(concat([...n, ...f]), cfg) });
  }
  for (const [name, secs] of Object.entries(variants)) {
    if (learnWin.length < secs.fitSeconds + secs.calSeconds) throw new Error(`learn has ${learnWin.length} windows, ${name} needs ${secs.fitSeconds + secs.calSeconds}`);
    const model = learn(learnWin, cfg, secs);
    const jn = normalListens.map((w) => judge(model, w, cfg)), jf = faultListens.map((w) => judge(model, w, cfg));
    const jm = mixed.map((m) => ({ ...judge(model, m.windows, cfg), faultStart: m.faultStart }));
    const nW = jn.reduce((s, j) => s + j.windows, 0), nF = jn.reduce((s, j) => s + j.flagged, 0);
    out.raw ??= {};
    out.raw[name] = { normal: jn.map((j) => j.surprise), fault: jf.map((j) => j.surprise), mixed: jm.map((j) => ({ faultStart: j.faultStart, surprise: j.surprise })) };
    out.results[name] = {
      learnSeconds: secs.fitSeconds + secs.calSeconds, minP: model.minP,
      normalListens: jn.length, normalListensChanged: jn.filter((j) => j.changed).length,
      normalWindows: nW, normalWindowsFlagged: nF, normalWindowFlagRate: nF / nW, alpha: cfg.alpha,
      faultListens: jf.length, faultListensChanged: jf.filter((j) => j.changed).length,
      faultSecondsToChanged: jf.map((j) => (j.changed ? j.alarmIndex + 1 : null)),
      mixedListens: jm.length,
      mixedAlarmedBeforeFault: jm.filter((j) => j.changed && j.alarmIndex < j.faultStart).length,
      mixedDetected: jm.filter((j) => j.changed && j.alarmIndex >= j.faultStart).length,
      mixedSecondsAfterFault: jm.map((j) => (j.changed && j.alarmIndex >= j.faultStart ? j.alarmIndex + 1 - j.faultStart : null)),
    };
  }
  out.learn = { clips: P.learnClips, windows: learnWin.length };
  return out;
}
