# Implementation Plan: core-decide

## Overview

`core/decide.mjs` is already written and all existing tests pass. These tasks validate the
implementation against the design and close two test-coverage gaps:

- **R2.3 / R2.4** — the `"inspect: "` / `"wait: "` reason prefix is not yet covered by any
  property-based test (the existing `signal.test.mjs` test only checks that numbers in `reason`
  come from the allowed set; it does not assert on the prefix).
- **R2.5** — the integer-without-decimal / float-to-one-decimal formatting rule (`fmt`) has no
  dedicated test.

Tasks 1–2 add the missing tests first (PBT-first). Task 3 verifies the implementation against
every design section. Tasks 4–5 run the automated checks.

---

## Tasks

- [ ] 1. Add property-based test for reason-string prefix (Property 4)
  - In `tests/signal.test.mjs`, add a `fast-check` property that, for any finite non-negative
    `rulLower`, `leadTimePartsCycles`, `leadTimeCrewCycles`, and `safetyBufferCycles`, asserts:
    - when `act` is `true`, `reason` starts with `"inspect: "`
    - when `act` is `false`, `reason` starts with `"wait: "`
  - Use `fc.double({ min: 0, max: 500, noNaN: true, noDefaultInfinity: true })` for all four
    inputs to stay in the domain described by Requirements 2.3 and 2.4.
  - Tag the test: `Feature: core-decide, Property 4: reason prefix matches act`
  - _Requirements: 2.3, 2.4, 3.3_

  - [ ]* 1.1 Write the property test for the reason-string prefix
    - **Property 4: Reason prefix matches act**
    - **Validates: Requirements 2.1, 2.3, 2.4**

- [ ] 2. Add property-based test for `fmt` integer / 1-decimal formatting (Property 3 / R2.5)
  - In `tests/signal.test.mjs`, add a `fast-check` property that, for any valid inputs where
    `rulLower` is an integer and all lead-time fields are integers, every number token in `reason`
    contains no decimal point; and for any valid inputs where `rulLower` is a non-integer float,
    `rulLower` appears in `reason` formatted to exactly one decimal place.
  - Specifically generate two sub-cases:
    1. All inputs are non-negative integers (`fc.nat`) → all numeric tokens in `reason` match
       `/^\d+$/`.
    2. `rulLower` is `Math.round(x) + 0.5` for an `fc.nat` `x`, lead-times are integers →
       the first numeric token matching the rounded value ends with `.5`.
  - Tag the test: `Feature: core-decide, Property 3 (fmt): integer/decimal formatting in reason`
  - _Requirements: 2.5_

  - [ ]* 2.1 Write the property test for integer/decimal formatting
    - **Property 3 (fmt): integer/decimal formatting in reason**
    - **Validates: Requirements 2.5**

- [ ] 3. Checkpoint — run tests after adding new coverage
  - Ensure all tests pass, ask the user if questions arise.

- [ ] 4. Verify implementation against design
  - Read `core/decide.mjs` and compare it line by line against each section of the design
    document:
    - **Architecture** — confirm `fmt` is private and `decide` is the only export.
    - **Public API** — confirm the returned object has exactly `{ act, need, margin, reason }` with
      the correct formulas: `need = parts + crew + buffer`, `act = rulLower <= need`,
      `margin = rulLower - need`.
    - **`fmt` helper** — confirm it uses `Number.isInteger` to branch between `String(v)` and
      `v.toFixed(1)`.
    - **Validation loop** — confirm it iterates `Object.entries(inputs)`, throws on the first
      offending field, names the field in the message, and covers both non-number and non-finite
      cases.
    - **Reason string assembly** — confirm the prefix is `"inspect: "` / `"wait: "` and that only
      `fmt`-processed versions of the five allowed values appear.
    - **Numerics law** — confirm no imports outside `core/`, no clocks, no randomness, addition-
      only arithmetic (no divisions), and no literals assigned to output fields.
  - If any gap is found, record it as a comment in `tests/signal.test.mjs` and open a follow-up
    task; do **not** silently fix the implementation within this task.
  - _Requirements: 1.1, 1.2, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5_

- [ ] 5. Run full test suite (`npm test`)
  - Execute `npm test` (runs `node --test tests/*.test.mjs`).
  - All tests must pass with zero failures.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 2.1, 2.2, 2.3, 2.4, 2.5, 3.1, 3.2, 3.3_

- [ ] 6. Run no-fakes check (`npm run no-fakes`)
  - Execute `npm run no-fakes` (runs `scripts/no_fakes.mjs core apps`).
  - The check must exit with code 0.
  - _Requirements: 2.2, 3.3_ (no numeric literals fabricated in output fields)

- [ ] 7. Final checkpoint — confirm all checks pass
  - Ensure all tests pass and `no-fakes` exits clean, ask the user if questions arise.

---

## Notes

- Tasks marked with `*` are optional and can be skipped for a faster MVP.
- Tasks 1 and 2 add property-based tests that were identified as missing in the design's testing
  strategy table (Properties 3 and 4 were assigned to `signal.test.mjs` but are not yet present).
- Task 4 is a read-only audit; no implementation changes are made unless a gap is explicitly
  found and recorded.
- Checkpoints (tasks 3 and 7) exist to surface failures early before the final checks.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1"] },
    { "id": 1, "tasks": ["3"] },
    { "id": 2, "tasks": ["4"] },
    { "id": 3, "tasks": ["5", "6"] },
    { "id": 4, "tasks": ["7"] }
  ]
}
```
