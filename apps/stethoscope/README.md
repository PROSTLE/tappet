# Stethoscope (Day 2, 1 Dec)

Phone app. Place the phone on a running machine at a marked spot. Learn normal (fit 60 s, calibrate 120 s), then a 60 s listen on later rounds says "same as normal" or "changed since <date>". Shows false alarms so far against the number expected.

- Input: `devicemotion` (x, y, z) + Web Audio `AnalyserNode` FFT; 1 s windows; RMS, peak, crest factor, 6 log-spaced band energies.
- Core path: `learnNormal` → `score` → `onset`. No remaining-life model (no failure history on a phone).
- Must show the **measured** motion event rate and `minP` ("can't alarm below p = … until more history").
- iOS: "Start listening" button calls `DeviceMotionEvent.requestPermission()`; HTTPS hosting required.
- Gate: detects a coin taped to a fan blade.
