# Requirements: laptop-fan

## Introduction

A browser app that monitors a laptop cooling fan using the built-in microphone only (no motion sensor). The microphone is placed near the fan vent. The app learns normal fan noise in one to three minutes, then a 30-second listen on later rounds says "same as normal" or "changed since &lt;date&gt;", with a stated false-alarm rate. Folder: `apps/laptop-fan/` (`index.html`, `app.mjs`, `listen.mjs`, `config.json`, `README.md`). Steering: `apps.md`.

It uses only the anomaly path of the core: `bandEnergies` → `learnNormal` → `score` → `onset`. There is no motion sensor and no remaining-life model.

---

## Requirements

### Requirement 1: Microphone start

**User story:** As a laptop owner, I want one click to start listening, so the app works on any desktop or laptop browser with a microphone.

#### Acceptance criteria

1. WHEN the user clicks "Start listening" THE SYSTEM SHALL request microphone permission via `navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })`.
2. IF the permission is denied or the microphone is unavailable THE SYSTEM SHALL display the error message and leave the button re-enabled, never proceeding silently.
3. THE SYSTEM SHALL create the `AudioContext` with the microphone track's `sampleRate` where the browser permits it, read back `ctx.sampleRate`, and derive the Nyquist (`ctx.sampleRate / 2`) and all band edges from that value at runtime.
4. THE SYSTEM SHALL display the measured audio rate (track rate and processing rate) on screen, not an assumed value.
5. THE SYSTEM SHALL set `AnalyserNode.smoothingTimeConstant = 0` so each snapshot is independent.

### Requirement 2: Window features

**User story:** As a developer, I want each 1-second window reduced to a fixed-length feature vector using only core functions, so the calculation is tested and reproducible.

#### Acceptance criteria

1. THE SYSTEM SHALL collect `config.json audio.snapshotsPerWindow` FFT snapshots per 1-second window using a repeating interval of `(1000 × windowSeconds) / snapshotsPerWindow` ms.
2. THE SYSTEM SHALL call `bandEnergies` from `core/index.mjs` on each snapshot with `bands`, `sampleRate`, `fftSize`, and `floorDb` all sourced from config or derived from the live `AudioContext`, never from a literal in code.
3. THE SYSTEM SHALL compute the feature vector as the per-band mean energy across the snapshots in the window.
4. THE SYSTEM SHALL compute log-spaced band edges by calling `logBands(cfg.audio.bands, cfg.audio.minHz, ctx.sampleRate / 2)` from `core/index.mjs`, where `ctx.sampleRate` is the value read back from the live context.
5. WHEN a window contains no snapshots THE SYSTEM SHALL return `null` and increment the dropped-window counter, never fill in a default vector.

### Requirement 3: Learn normal

**User story:** As a laptop owner, I want the app to learn what my fan sounds like when healthy, so it has a baseline to compare against.

#### Acceptance criteria

1. WHEN the user clicks "Learn normal" THE SYSTEM SHALL collect `config.json learn.fitSeconds` of 1-second windows as the fit set and `config.json learn.calSeconds` as the calibration set, passing both to `learnNormal` from `core/index.mjs`.
2. IF the "Quick learn" checkbox is ticked THE SYSTEM SHALL use `config.json quickLearn.fitSeconds` and `config.json quickLearn.calSeconds` instead.
3. THE SYSTEM SHALL show a progress bar and a phase label ("learning the center: N of M s" then "calibrating the false-alarm rate: N of M s") during learning.
4. THE SYSTEM SHALL display `minP` from the returned normal model as "can't alarm below p = &lt;minP&gt; (1/N) until more history", where N is derived from the calibration size.
5. THE SYSTEM SHALL store the learned normal model, the date learned, and the machine and spot name in IndexedDB, falling back to an in-memory store with a visible warning if IndexedDB is unavailable.

### Requirement 4: Listen and verdict

**User story:** As a laptop owner, I want a 30-second listen to tell me whether the fan has changed from its normal, with an honest false-alarm count.

#### Acceptance criteria

1. WHEN the user clicks "Listen" THE SYSTEM SHALL score each 1-second window by calling `score(normal, x)` from `core/index.mjs` and run `onset` with `k` and `h` from `config.json cusum`.
2. THE SYSTEM SHALL update the verdict, progress bar, and chart live as each window completes, without waiting for the full 30 seconds.
3. IF `onset` returns a non-null `alarmIndex` THE SYSTEM SHALL display "Changed" and state the onset second and alarm second; otherwise THE SYSTEM SHALL display "Same as normal".
4. THE SYSTEM SHALL display `flagged` (windows with p ≤ α) and `expectedFlagged` (α × total windows) so the user can see whether the false-alarm promise holds.
5. THE SYSTEM SHALL draw a chart showing surprise (−ln p) per second as bars, the CUSUM accumulator as a line, and the alarm threshold h as a dashed line, with all threshold values read from config.
6. Every number shown to the user SHALL come from a core function call result, never from a numeric literal assigned directly to a displayed value.

### Requirement 5: False-alarm tracking

**User story:** As a laptop owner, I want to know whether the stated false-alarm rate actually holds on my machine, so I can trust or distrust the verdict.

#### Acceptance criteria

1. WHEN the user ticks "I know this machine is running normally" before a listen THE SYSTEM SHALL mark that listen as a known-normal listen and include it in the false-alarm summary.
2. THE SYSTEM SHALL display the count of known-normal listens that said "changed" (false alarms), the total seconds flagged at p ≤ α across all known-normal listens, and the expected count from `config.json alpha`.
3. IF the observed false-alarm count is higher than expected THE SYSTEM SHALL surface this discrepancy in the UI note text; it SHALL NOT hide it.

### Requirement 6: Config completeness

**User story:** As a developer extending the app, I want every tunable number in `config.json`, so changing a parameter never requires editing code.

#### Acceptance criteria

1. `config.json` SHALL contain: `windowSeconds`, `decimals`, `learn.fitSeconds`, `learn.calSeconds`, `quickLearn.fitSeconds`, `quickLearn.calSeconds`, `listenSeconds`, `alpha`, `cusum.k`, `cusum.h`, `audio.fftSize`, `audio.bands`, `audio.minHz`, `audio.snapshotsPerWindow`, `audio.floorDb`.
2. THE SYSTEM SHALL contain no numeric literals in `app.mjs` or `listen.mjs` that duplicate values present in `config.json`.
3. THE SYSTEM SHALL import only from `../../core/index.mjs`; it SHALL NOT import from any `core/*.mjs` file directly.
