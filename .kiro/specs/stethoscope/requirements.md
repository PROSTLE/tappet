# Requirements: stethoscope

## Introduction

A phone app for a technician on rounds. The phone is placed on a running machine at a marked spot. The app learns that machine's normal in about 3 minutes, and on later rounds a 60-second listen says "same as normal" or "changed since <date>", with a stated false-alarm rate. Folder: `apps/stethoscope/` (`index.html`, `app.mjs`, `config.json`, `README.md`). Steering: `apps.md`.

It uses only the anomaly path of the core: `windowFeatures` → `learnNormal` → `score` → `onset`. There is no remaining-life model, because a phone has no failure history.

Before writing code, open `tools/sensor-probe/` on the target phones and copy the measured motion rate and audio sample rate into `config.json`.

### Measured on target phones (`tools/sensor-probe/results/`)

| Phone | Motion rate | Gap median / p95 / max | Audio: track / AudioContext |
|---|---|---|---|
| iPhone, iOS 27.0.1, Chrome for iOS (WebKit) | **59.9 Hz** | 17 / 18 / 38 ms | 44,100 Hz / **16,000 Hz** |
| Android | _not measured yet_ | | |

What this means for the design:
- Motion at 60 Hz sees vibration only below about **30 Hz** (Nyquist). A table fan at 1,200–1,400 rpm turns at 20–23 Hz, so a coin on a blade (imbalance at 1x running speed) is inside the visible range, but close to the edge. Higher-frequency signatures come from the microphone only.
- A default `AudioContext` on this iPhone ran at **16 kHz**, although the microphone track is 44.1 kHz, so the spectrum stops at 8 kHz. The app must request `new AudioContext({ sampleRate: <track sampleRate> })`, read back `ctx.sampleRate`, and compute band edges from the rate it actually got.
- iOS reports `DeviceMotionEvent.interval` in **seconds** (0.017), not milliseconds. Never use `interval`; measure the rate from event timestamps.

## Requirements

### Requirement 1: Sensor start

**User story:** As a technician, I want one tap to start listening, so that it works on both Android and iPhone.

#### Acceptance criteria
1. WHEN the user taps "Start listening" THE SYSTEM SHALL request motion permission with `DeviceMotionEvent.requestPermission()` where it exists, and microphone permission with `getUserMedia({ audio: true })`.
2. IF a permission is denied THE SYSTEM SHALL say which one, and SHALL continue in accelerometer-only or microphone-only mode, showing the mode on screen, instead of failing silently. (Changed 28 Nov after Kiro's reviewer flagged that the code switches instead of asking: one tap on rounds is the design; the mode is always visible and a normal learned in one mode is never used in another.)
3. WHILE listening THE SYSTEM SHALL show the **measured** motion event rate (events per second over the last 5 s) and the audio sample rate, not assumed values.
4. IF the measured motion rate is below `config.json` `motion.minHz` THE SYSTEM SHALL warn that only low-frequency changes are visible.
5. THE SYSTEM SHALL create the `AudioContext` with the microphone track's `sampleRate`, read back `ctx.sampleRate`, and derive every band edge from that value, never from a constant.
6. THE SYSTEM SHALL measure the motion rate from event timestamps and SHALL NOT use `DeviceMotionEvent.interval` (iOS reports it in seconds).

### Requirement 2: Window features (core-signal addition)

**User story:** As a developer of a new app, I want window features in the core, so that a new sensor app reuses them instead of copying them.

#### Acceptance criteria
1. THE SYSTEM SHALL add `windowFeatures(samples, { decimals })` to `core/index.mjs`, returning `[rms, peak, crest]` of the deviation from the window mean (so gravity and sensor offset drop out), quantised first (same rule as `quantize`).
2. THE SYSTEM SHALL add `logBands(n, fMin, fMax)` and `bandEnergies(spectrumDb, { bands, sampleRate, fftSize, floorDb })` to `core/index.mjs`. `bandEnergies` returns the energy of each band in dB, with band edges from config and `fMax` from the measured `ctx.sampleRate`.
3. For any window of identical samples, THE SYSTEM SHALL return `[0, 0, 0]`.
4. For any window, `peak >= rms >= 0`, and `crest >= 1` whenever `rms > 0`.
5. For any window, adding a constant offset SHALL NOT change the features.
6. WHEN a window is empty or holds a non-finite sample, or a band contains no FFT bins, THE SYSTEM SHALL throw.

### Requirement 3: Learn normal

#### Acceptance criteria
1. WHEN the user starts "Learn normal" for a machine and spot THE SYSTEM SHALL collect `config.json.fitSeconds` of 1-second windows for `learnNormal`'s fit set, then `config.json.calSeconds` for its calibration set.
2. THE SYSTEM SHALL show `minP` from `learnNormal` as "can't alarm below p = <minP> until more history".
3. THE SYSTEM SHALL store the normal model per machine **and** per spot in IndexedDB, with the date learned and an optional photo of the spot (shrunk to `photo.maxPx`), shown on later rounds so the phone goes back to the same place.

### Requirement 4: Listen and verdict

#### Acceptance criteria
1. WHEN the user starts a listen THE SYSTEM SHALL score each 1-second window with `score(normal, x)` and run `onset` on the z values with `k` and `h` from config.
2. IF `onset` alarms THE SYSTEM SHALL say "changed" and give the onset time; otherwise "same as normal".
3. THE SYSTEM SHALL show false alarms so far on known-normal listens against the number expected from `config.json.alpha`, so the false-alarm promise can be checked.
4. Every number on screen SHALL come from a core call made on that screen (no numeric literal shown as a result).

### Requirement 5: Gate (Day 2, 1 Dec, 23:00)

1. WITH a coin taped to one blade of a running fan, after learning normal without it, THE SYSTEM SHALL say "changed" in a 60-second listen.
2. WITH the fan unchanged and people talking nearby, THE SYSTEM SHALL say "same as normal"; if it does not, record that honestly and use accelerometer-only mode.
