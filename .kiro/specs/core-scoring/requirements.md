# Requirements: core-scoring

## Introduction

Learn what "normal" looks like for one machine with no failure history, score new windows with a conformal p-value (a stated false-alarm rate), and find the onset of a sustained change with CUSUM. This is the path the phone app (Stethoscope) uses. Oracle vectors: `reference/fixtures/vectors.json` (`cusum`, `conformal_q`).

Public API (exported from `core/index.mjs`): `conformalQ(scores, alpha)`, `learnNormal(fitWindows, calWindows)`, `score(normal, features)`, `onset(z, { k, h })`.

## Requirements

### Requirement 1: Conformal quantile

#### Acceptance criteria
1. WHEN `conformalQ(scores, alpha)` is called THE SYSTEM SHALL return the `ceil((n+1)(1-alpha))`-th smallest score, or `Infinity` when that rank exceeds n.
2. For every entry in `vectors.json.conformal_q`, THE SYSTEM SHALL return `expected` exactly.

### Requirement 2: Learn normal

**User story:** As a technician, I want the app to learn this machine's normal in about 3 minutes (fit 60 s, calibrate 120 s), so that later rounds can say "same" or "changed".

#### Acceptance criteria
1. WHEN `learnNormal(fit, cal)` is called with feature windows THE SYSTEM SHALL compute a per-feature center and scale from `fit` only, and nonconformity scores for every `cal` window.
2. THE SYSTEM SHALL define the nonconformity score of a window as the maximum over features of `|x - center| / scale`, with `scale` floored at a stated positive minimum so a constant feature never divides by zero.
3. THE SYSTEM SHALL return `minP = 1 / (n + 1)` where n is the number of calibration windows, so the app can state the strictest alarm level reachable.
4. WHEN `fit` or `cal` is empty or windows have different lengths THE SYSTEM SHALL throw.

### Requirement 3: Score

#### Acceptance criteria
1. WHEN `score(normal, x)` is called THE SYSTEM SHALL return `{ p, z }` with `z` the nonconformity score of x and `p = (1 + #{cal scores >= z}) / (n + 1)`.
2. For any normal model and any window, THE SYSTEM SHALL return `p` in `[1/(n+1), 1]`.
3. For any normal model, a window equal to the fit center SHALL score `z = 0` and `p = 1`.
4. For any two windows with `z1 <= z2`, THE SYSTEM SHALL return `p1 >= p2` (monotone).

### Requirement 4: CUSUM onset

#### Acceptance criteria
1. WHEN `onset(z, { k, h })` is called THE SYSTEM SHALL run `S = max(0, S + z_i - k)`, record the index where S last left 0 as the onset, and return `{ alarmIndex, onsetIndex, S }` at the first `S > h`, or nulls if no alarm.
2. THE SYSTEM SHALL return exactly `vectors.json.cusum.expected` for the oracle vector (path rounded to 4 decimals).
3. For any sequence that alarms, THE SYSTEM SHALL return `onsetIndex <= alarmIndex`.
4. For any sequence with every `z_i <= k`, THE SYSTEM SHALL never alarm.
5. WHEN any `z_i` is not a finite number THE SYSTEM SHALL throw.
