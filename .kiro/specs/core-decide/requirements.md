# Requirements: core-decide

## Introduction

Turn a remaining-life interval into an auditable maintenance decision: act when the pessimistic end of the interval falls inside the time needed to get parts, a crew and a safety buffer. Oracle vectors: `reference/fixtures/vectors.json.decide`.

Public API (exported from `core/index.mjs`): `decide({ rulLower, leadTimePartsCycles, leadTimeCrewCycles, safetyBufferCycles })`.

## Requirements

### Requirement 1: Decision rule

**User story:** As a maintenance planner, I want the rule to be one line I can audit, so that I trust it more than a black box.

#### Acceptance criteria
1. WHEN `decide(input)` is called THE SYSTEM SHALL return `{ act, need, margin, reason }` where `need = parts + crew + buffer`, `act = rulLower <= need`, `margin = rulLower - need`.
2. THE SYSTEM SHALL treat the boundary as inclusive (`rulLower === need` acts).
3. For every entry in `vectors.json.decide`, THE SYSTEM SHALL return the expected `act`.
4. THE SYSTEM SHALL build `reason` only from the input numbers and the computed `need` and `margin` (no other numbers), e.g. "inspect: lower bound 28.4 cycles <= 30 needed (parts 20 + crew 5 + buffer 5)".
5. WHEN any input is missing or not a finite number THE SYSTEM SHALL throw, naming the input. No input is ever defaulted.
6. For any inputs, increasing `rulLower` SHALL never turn `act` from false to true (monotone).
