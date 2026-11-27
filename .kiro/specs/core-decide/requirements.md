# Requirements Document

## Introduction

Turn a remaining-life interval into an auditable maintenance decision: act when the pessimistic end of the interval falls inside the time needed to get parts, a crew and a safety buffer. Oracle vectors are in `reference/fixtures/vectors.json` under the `decide` key.

Public API (exported from `core/index.mjs`): `decide({ rulLower, leadTimePartsCycles, leadTimeCrewCycles, safetyBufferCycles })`.

## Glossary

- **Decide**: the pure function `decide(input)` exported from `core/decide.mjs`.
- **rulLower**: the pessimistic (lower) bound of the remaining-useful-life interval, in cycles. May be a non-integer.
- **leadTimePartsCycles**: cycles required to procure replacement parts.
- **leadTimeCrewCycles**: cycles required to assemble a maintenance crew.
- **safetyBufferCycles**: additional buffer cycles added to the lead time.
- **need**: the total lead time, `leadTimePartsCycles + leadTimeCrewCycles + safetyBufferCycles`.
- **act**: boolean; `true` means schedule maintenance now.
- **margin**: `rulLower - need`; negative when acting is required.
- **Oracle vector**: a row in `reference/fixtures/vectors.json` whose expected output was computed by the Python reference pipeline.

## Requirements

### Requirement 1: Decision rule

**User Story:** As a maintenance planner, I want the rule to be one line I can audit, so that I trust it more than a black box.

#### Acceptance Criteria

1. WHEN `decide(input)` is called, THE Decide function SHALL return an object `{ act, need, margin, reason }` where `need = leadTimePartsCycles + leadTimeCrewCycles + safetyBufferCycles`, `act = rulLower <= need`, and `margin = rulLower - need`.
2. THE Decide function SHALL treat the boundary as inclusive: WHEN `rulLower === need`, THE Decide function SHALL set `act` to `true`.
3. WHEN given any oracle vector from `reference/fixtures/vectors.json` (`decide` key), THE Decide function SHALL return the `act` value specified in that vector.
4. WHEN any input field is missing or is not a finite number, THE Decide function SHALL throw an `Error` whose message names the offending field. No input field SHALL ever receive a default value.

### Requirement 2: Reason string format

**User Story:** As a maintenance planner, I want a human-readable explanation of every decision, so that I can record the rationale in a work order without manual calculation.

#### Acceptance Criteria

1. THE Decide function SHALL include a `reason` string in every returned object.
2. THE Decide function SHALL build `reason` using only the values of `rulLower`, `leadTimePartsCycles`, `leadTimeCrewCycles`, `safetyBufferCycles`, and the computed `need`. No numeric literal other than these five values SHALL appear in `reason`.
3. WHEN `act` is `true`, THE Decide function SHALL begin `reason` with `"inspect: "`.
4. WHEN `act` is `false`, THE Decide function SHALL begin `reason` with `"wait: "`.
5. THE Decide function SHALL format non-integer numeric values in `reason` to one decimal place and integer values without a decimal point.

### Requirement 3: Correctness properties

**User Story:** As a core library maintainer, I want machine-checked invariants for `decide`, so that future changes cannot silently break the decision logic.

#### Acceptance Criteria

1. FOR ALL finite, non-negative values of `rulLower`, `leadTimePartsCycles`, `leadTimeCrewCycles`, and `safetyBufferCycles`, THE Decide function SHALL return `act = true` when `rulLower <= need` and `act = false` when `rulLower > need` (decision rule holds for every input, not just oracle vectors).
2. FOR ALL finite, non-negative values of `rulLower` and a fixed `leadTimePartsCycles`, `leadTimeCrewCycles`, `safetyBufferCycles`, WHEN `decide` returns `act = false` for a given `rulLower`, THE Decide function SHALL also return `act = false` for every value greater than `rulLower` (monotonicity: raising `rulLower` never flips `act` from `false` to `true`).
3. FOR ALL valid inputs, every number that appears in `reason` SHALL be one of `rulLower`, `leadTimePartsCycles`, `leadTimeCrewCycles`, `safetyBufferCycles`, or `need` (no fabricated numbers in the reason string).
