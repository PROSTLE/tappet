// Stethoscope calculations: turn one second of sensor data into a feature vector, and judge a listen.
// Pure functions; imports only the core public API, so they run (and are tested) in Node too.
import { windowFeatures, bandEnergies, learnNormal, score, onset } from '../../core/index.mjs';

export const MODES = { both: 'accelerometer + microphone', motion: 'accelerometer only', audio: 'microphone only' };

// motion: { x: number[], y: number[], z: number[] } samples in this window.
// spectra: array of dB spectra (Float32Array) captured during this window. Returns null when the window
// does not have enough motion samples (the caller counts it as dropped, never fills it in).
export function windowVector({ motion, spectra }, mode, cfg, audioInfo) {
  const v = [];
  if (mode === 'both' || mode === 'motion') {
    if (!motion || motion.x.length < cfg.motion.minSamplesPerWindow) return null;
    for (const axis of ['x', 'y', 'z']) v.push(...windowFeatures(motion[axis], { decimals: cfg.decimals }));
  }
  if (mode === 'both' || mode === 'audio') {
    if (!spectra || spectra.length === 0) return null;
    const opts = { bands: audioInfo.bands, sampleRate: audioInfo.sampleRate, fftSize: cfg.audio.fftSize, floorDb: cfg.audio.floorDb };
    const per = spectra.map((s) => bandEnergies(s, opts));
    for (let b = 0; b < opts.bands.length; b++) v.push(per.reduce((sum, e) => sum + e[b], 0) / per.length);
  }
  return v;
}

export function learn(windows, cfg, seconds) {
  const fit = windows.slice(0, seconds.fitSeconds), cal = windows.slice(seconds.fitSeconds, seconds.fitSeconds + seconds.calSeconds);
  return learnNormal(fit, cal);
}

// Score every window of a listen, run CUSUM on surprise = -ln(p), and count windows flagged at p <= alpha.
export function judge(normal, windows, cfg) {
  const scored = windows.map((w) => score(normal, w));
  const surprise = scored.map((s) => -Math.log(s.p));
  const c = onset(surprise, { k: cfg.cusum.k, h: cfg.cusum.h });
  const flagged = scored.filter((s) => s.p <= cfg.alpha).length;
  return {
    p: scored.map((s) => s.p), surprise, S: c.S,
    changed: c.alarmIndex !== null, alarmIndex: c.alarmIndex, onsetIndex: c.onsetIndex,
    flagged, windows: windows.length, expectedFlagged: cfg.alpha * windows.length,
  };
}
