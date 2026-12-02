# Stethoscope

Phone app. Place the phone on a running machine at a marked spot. Learn normal (fit 60 s, calibrate 120 s), then a 60 s listen on later rounds says "same as normal" or "changed since <date>". Shows false alarms so far against the number expected.

- Input: `devicemotion` (x, y, z) + Web Audio `AnalyserNode` FFT; 1 s windows; RMS, peak, crest factor, 6 log-spaced band energies.
- Core path: `learnNormal` → `score` → `onset`. No remaining-life model (no failure history on a phone).
- Must show the **measured** motion event rate and `minP` ("can't alarm below p = … until more history").
- iOS: "Start listening" button calls `DeviceMotionEvent.requestPermission()`; HTTPS hosting required.
- Gate: detects a coin taped to a fan blade.

## Files
- `index.html`, `app.mjs` (UI), `listen.mjs` (calculations, tested in `tests/apps.test.mjs`), `config.json` (every setting; CUSUM k = 2, h = 18 chosen on real fan recordings, see `tools/replay-eval/RESULTS.md`). "Use a real recording" plays the MIMII fan tracks in `samples/` into the same analyser the microphone uses.
- Checked 28 Nov in headless Chrome with a synthetic microphone: falls back to microphone-only when no accelerometer exists, quick learn, 60 s listen, save, false-alarm check. Not yet checked on a real phone and fan.
