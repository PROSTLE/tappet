# Requirements: core-features

## Introduction

Turn raw sensor readings into the exact features the Python oracle (`reference/scripts/ref_pipeline.py`, function `features`) produces, and walk the exported tree model to a remaining-life interval. The JavaScript must be bit-identical to the oracle so every number in the apps can be traced back to a reproducible reference run. Fixtures: `reference/fixtures/parity_units.json` and `reference/fixtures/model.compact.json`.

Public API (exported from `core/index.mjs`): `quantize(v, decimals)`, `buildFeatures(rows, window, decimals)`, `predictLife(model, features)`.

## Requirements

### Requirement 1: Quantisation

**User story:** As an engineer, I want every reading turned into an exact integer first, so that JavaScript and Python agree bit for bit.

#### Acceptance criteria
1. WHEN `quantize(v, d)` is called with a finite number THE SYSTEM SHALL return `Math.floor(v * 10**d + 0.5)`.
2. For any finite `v` and any integer `d` in 0..6, THE SYSTEM SHALL return an integer (`Number.isInteger`).
3. WHEN `v` is `NaN`, infinite or not a number THE SYSTEM SHALL throw an `Error` whose message contains the value.

### Requirement 2: Window features

**User story:** As an engineer, I want causal per-sensor features (last value, mean, least-squares slope) over the last W cycles, so that the model sees the same inputs it was trained on.

#### Acceptance criteria
1. WHEN `buildFeatures(rows, W, d)` is called THE SYSTEM SHALL return `3 × S` numbers ordered `[last, mean, slope]` per sensor, where S is the sensor count.
2. For any unit and cycle in `parity_units.json`, THE SYSTEM SHALL return features equal (`===`, zero difference) to `expected[i].features` for the rows up to and including that cycle.
3. For any rows and any W, THE SYSTEM SHALL return the same features for `rows` as for `rows.slice(-W)` (only the last W rows matter).
4. For any window whose readings for a sensor are all equal, THE SYSTEM SHALL return a slope of exactly `0` for that sensor.
5. WHEN only one row is in the window THE SYSTEM SHALL return slope `0` and mean equal to the last value.
6. WHEN rows have different sensor counts, a non-integer cycle, an empty list, or W < 1 THE SYSTEM SHALL throw.
7. WHEN any integer sum reaches `2**53` in magnitude THE SYSTEM SHALL throw instead of losing precision.

### Requirement 3: Remaining-life interval

**User story:** As a fleet planner, I want a point estimate and a calibrated 90% interval, so that I can plan against the pessimistic end.

#### Acceptance criteria
1. WHEN `predictLife(model, x)` is called THE SYSTEM SHALL return `{ point, lower, upper }` where `point` is the sum of the `mean` trees, `lower` is the `q_lo` trees minus `model.cqr_Q`, and `upper` is the `q_hi` trees plus `model.cqr_Q`.
2. For any row in `parity_units.json`, THE SYSTEM SHALL return `point`, `lower + cqr_Q` and `upper - cqr_Q` within `1e-9` of the oracle's `mean`, `q_lo` and `q_hi`.
3. WHEN the feature count differs from `model.feature_names.length`, a feature is `NaN`, or the model is missing THE SYSTEM SHALL throw.
4. For any row in the fixtures, THE SYSTEM SHALL return `lower <= upper`.
5. THE SYSTEM SHALL have no imports outside `core/` and no use of `Math.random` or `Date`.
