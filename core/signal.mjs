// Window features for live sensors (phone accelerometer, microphone spectrum). Used by Stethoscope and any new sensor app.
import { quantize } from './quantize.mjs';

// One window of one axis -> [rms, peak, crest] of the deviation from the window mean,
// so gravity and sensor offset drop out. An all-equal window returns [0, 0, 0].
export function windowFeatures(samples, { decimals } = {}) {
  if (!Array.isArray(samples) && !ArrayBuffer.isView(samples)) throw new Error('samples must be an array');
  if (samples.length === 0) throw new Error('window is empty');
  const scale = 10 ** decimals, n = samples.length;
  const q = Array.from(samples, (v) => quantize(v, decimals));
  let sum = 0;
  for (const v of q) sum += v;
  if (Math.abs(sum) >= 2 ** 53) throw new Error('integer range exceeded');
  const mean = sum / n;
  let ss = 0, peak = 0;
  for (const v of q) { const d = Math.abs(v - mean); ss += d * d; if (d > peak) peak = d; }
  const rms = Math.sqrt(ss / n);
  return [rms / scale, peak / scale, rms > 0 ? peak / rms : 0];
}

// n log-spaced bands [lo, hi) in Hz between fMin and fMax.
export function logBands(n, fMin, fMax) {
  if (!Number.isInteger(n) || n < 1) throw new Error(`band count must be a positive integer: ${n}`);
  if (!(fMin > 0 && fMax > fMin)) throw new Error(`need 0 < fMin < fMax: ${fMin}, ${fMax}`);
  const r = Math.log(fMax / fMin) / n;
  return Array.from({ length: n }, (_, i) => [fMin * Math.exp(r * i), i === n - 1 ? fMax : fMin * Math.exp(r * (i + 1))]);
}

// spectrumDb: magnitude spectrum in dB (AnalyserNode.getFloatFrequencyData); bin i is at i * sampleRate / fftSize Hz.
// Returns the energy in each band in dB (10 * log10 of the summed power). A silent band returns floorDb.
export function bandEnergies(spectrumDb, { bands, sampleRate, fftSize, floorDb } = {}) {
  if (!spectrumDb || spectrumDb.length === 0) throw new Error('spectrum is empty');
  if (!Array.isArray(bands) || bands.length === 0) throw new Error('bands missing');
  if (!(sampleRate > 0) || !(fftSize > 0)) throw new Error(`sampleRate and fftSize required: ${sampleRate}, ${fftSize}`);
  if (typeof floorDb !== 'number' || !Number.isFinite(floorDb)) throw new Error(`floorDb required: ${floorDb}`);
  const hzPerBin = sampleRate / fftSize;
  return bands.map(([lo, hi], b) => {
    const i0 = Math.ceil(lo / hzPerBin), i1 = Math.min(spectrumDb.length, Math.ceil(hi / hzPerBin));
    if (i1 <= i0) throw new Error(`band ${b} (${lo}-${hi} Hz) has no bins at ${hzPerBin} Hz per bin`);
    let p = 0;
    for (let i = i0; i < i1; i++) {
      const db = spectrumDb[i];
      if (typeof db !== 'number' || Number.isNaN(db)) throw new Error(`spectrum bin ${i} is not a number`);
      if (db !== -Infinity) p += 10 ** (db / 10);
    }
    return p > 0 ? Math.max(floorDb, 10 * Math.log10(p)) : floorDb;
  });
}
