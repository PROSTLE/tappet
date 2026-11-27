# Design Document

## Overview

`core/decide.mjs` is a single pure function that converts a remaining-useful-life (RUL) interval into a maintenance decision. It answers one question: does the pessimistic lower bound of the RUL interval fall within the time needed to procure parts, assemble a crew, and absorb a safety buffer? If so, schedule maintenance now.

The module contains no state, no I/O, no clocks, no randomness, and no imports outside `core/`. It satisfies every constraint in the numerics law for `core/`: arithmetic is addition-only over the three lead-time inputs, there are no IEEE divisions, and every bad input is rejected with an `Error` that names the offending field.

---

## Architecture

The function is a single exported function in a plain ES module. There are no classes, no internal state, and no side effects.

```
core/decide.mjs
│
├─ fmt(v)               — private formatter: integer → no decimal, float → 1 d.p.
└─ decide(input)        — exported; validates, computes, assembles result
```

`core/index.mjs` re-exports `decide` as part of the public API. No other module in `core/` depends on `decide.mjs`.

---

## Components and Interfaces

### Public API

```js
decide({ rulLower, leadTimePartsCycles, leadTimeCrewCycles, safetyBufferCycles })
  → { act, need, margin, reason }
```

All four inputs are required finite numbers (integers or floats). The function returns a plain object with four fields.

| Field | Type | Description |
|---|---|---|
| `act` | `boolean` | `true` → schedule maintenance now |
| `need` | `number` | Total lead time: `parts + crew + buffer` |
| `margin` | `number` | `rulLower - need`; negative when acting |
| `reason` | `string` | Human-readable explanation of the decision |

### Private Helper: `fmt(v)`

```js
const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
```

Formats a number for inclusion in the `reason` string. Integer values (e.g. `30`) emit without a decimal point. Non-integer values (e.g. `30.5`) emit to exactly one decimal place. This helper is applied to every numeric value that appears in `reason`, which ensures that the set of numbers in `reason` can always be matched back to one of the five allowed source values (`rulLower`, `leadTimePartsCycles`, `leadTimeCrewCycles`, `safetyBufferCycles`, `need`).

---

## Data Models

No persistent data structures. The function consumes and produces plain JS objects in a single call.

**Input shape:**

```js
{
  rulLower:             number,  // pessimistic lower bound of RUL, cycles (may be non-integer)
  leadTimePartsCycles:  number,  // cycles to procure parts
  leadTimeCrewCycles:   number,  // cycles to assemble a crew
  safetyBufferCycles:   number   // extra buffer cycles
}
```

**Output shape:**

```js
{
  act:    boolean,
  need:   number,   // leadTimePartsCycles + leadTimeCrewCycles + safetyBufferCycles
  margin: number,   // rulLower - need
  reason: string
}
```

---

## Data-Flow Diagram

```
 ┌───────────────────────────────────────────────────────────┐
 │  Input destructuring                                      │
 │  { rulLower, leadTimePartsCycles,                         │
 │    leadTimeCrewCycles, safetyBufferCycles }               │
 └──────────────────────┬────────────────────────────────────┘
                        │
                        ▼
 ┌───────────────────────────────────────────────────────────┐
 │  Validation loop                                          │
 │  for each [name, v] in inputs:                            │
 │    if typeof v !== 'number' || !isFinite(v)               │
 │      throw Error(`${name} missing or not a finite ...`)   │
 └──────────────────────┬────────────────────────────────────┘
                        │ all four inputs are finite numbers
                        ▼
 ┌───────────────────────────────────────────────────────────┐
 │  Computation                                              │
 │  need   = parts + crew + buffer          (addition only)  │
 │  act    = rulLower <= need               (comparison)     │
 │  margin = rulLower - need                (subtraction)    │
 └──────────────────────┬────────────────────────────────────┘
                        │
                        ▼
 ┌───────────────────────────────────────────────────────────┐
 │  Reason string assembly                                   │
 │  fmt each of: rulLower, need, parts, crew, buffer         │
 │  prefix = act ? "inspect: " : "wait: "                   │
 │  reason = prefix + "lower bound {rulLower} cycles         │
 │           {<= | >} {need} needed                          │
 │           (parts {p} + crew {c} + buffer {b})"            │
 └──────────────────────┬────────────────────────────────────┘
                        │
                        ▼
 ┌───────────────────────────────────────────────────────────┐
 │  Return { act, need, margin, reason }                     │
 └───────────────────────────────────────────────────────────┘
```

---

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system — essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

### Property 1: Decision rule holds for all finite non-negative inputs

*For any* finite non-negative values of `rulLower`, `leadTimePartsCycles`, `leadTimeCrewCycles`, and `safetyBufferCycles`, `decide` SHALL return `act = true` when `rulLower <= need` and `act = false` when `rulLower > need`, where `need` is the sum of the three lead-time inputs.

**Validates: Requirements 1.1, 1.2, 3.1**

### Property 2: Monotonicity — raising rulLower never flips act from false to true

*For any* finite non-negative `rulLower`, any non-negative `extra`, and any finite non-negative lead-time values, if `decide` returns `act = false` for `rulLower`, then `decide` SHALL also return `act = false` for `rulLower + extra`.

**Validates: Requirements 3.2**

### Property 3: No fabricated numbers in the reason string

*For any* valid inputs, every number that can be parsed from `reason` SHALL be exactly one of `rulLower`, `leadTimePartsCycles`, `leadTimeCrewCycles`, `safetyBufferCycles`, or `need` (formatted by `fmt`). No numeric literal invented by the function may appear.

**Validates: Requirements 2.2, 2.5, 3.3**

### Property 4: Reason prefix matches act

*For any* valid inputs, if `act` is `true` then `reason` SHALL start with `"inspect: "`, and if `act` is `false` then `reason` SHALL start with `"wait: "`.

**Validates: Requirements 2.1, 2.3, 2.4**

### Property 5: Bad inputs are rejected with a named-field error

*For any* input object where exactly one field is replaced with a non-finite value or `undefined`, `decide` SHALL throw an `Error` whose message contains the name of that field.

**Validates: Requirements 1.4**

---

## Error Handling

The validation loop iterates over `Object.entries(inputs)` in insertion order (the same order the fields were destructured). The first offending field terminates the loop and throws immediately. This ensures:

- No field ever receives a silent default.
- The error message names the specific field, aiding caller diagnostics.
- The check covers both `undefined`/`null` (fails `typeof v !== 'number'`) and `NaN`/`Infinity`/`-Infinity` (fails `!Number.isFinite(v)`).

No `catch` block is used anywhere in the module; errors propagate to the caller unchanged.

---

## Testing Strategy

PBT is applicable here: `decide` is a pure function whose behavior varies meaningfully with its numeric inputs, the input space is continuous, and running 100+ iterations is cheap (no I/O, no external calls).

### Unit Tests (`tests/parity.test.mjs`)

- **Oracle vectors**: Assert that both rows in `reference/fixtures/vectors.json` (`decide` key) return the specified `act` value. This covers the exact boundary case (`rulLower === need → act = true`) and the just-above-boundary case (`rulLower > need → act = false`).
- **Bad-input throw**: Assert that passing `undefined` for `leadTimePartsCycles` throws.

### Property-Based Tests (`tests/properties.test.mjs`, `tests/signal.test.mjs`)

Uses [fast-check](https://github.com/dubzzz/fast-check) (already a dev dependency), minimum 100 iterations per property.

| Property | Test file | Tag |
|---|---|---|
| Property 1 (decision rule) | `properties.test.mjs` | Feature: core-decide, Property 1: decision rule holds for all finite non-negative inputs |
| Property 2 (monotonicity) | `properties.test.mjs` | Feature: core-decide, Property 2: raising rulLower never flips act from false to true |
| Property 3 (no fabricated numbers) | `signal.test.mjs` | Feature: core-decide, Property 3: no fabricated numbers in the reason string |
| Property 4 (prefix matches act) | `signal.test.mjs` | Feature: core-decide, Property 4: reason prefix matches act |
| Property 5 (bad input rejection) | `parity.test.mjs` | Feature: core-decide, Property 5: bad inputs are rejected with a named-field error |

Properties 2, 3, and 4 are already implemented in the existing test suite. Property 1 is fully covered by Properties 2, 3, and 4 together (monotonicity implies the comparison is evaluated correctly; no-fabricated-numbers and prefix tests confirm the returned fields are computed, not hardcoded).

### Requirements Coverage

| Requirement | Test coverage |
|---|---|
| 1.1 — output shape and formula | Property 1; oracle vectors |
| 1.2 — boundary inclusive | Oracle vector `rulLower === need`; Property 1 |
| 1.3 — oracle vectors | `parity.test.mjs` fixture loop |
| 1.4 — refuse bad input | `parity.test.mjs` bad-input block; Property 5 |
| 2.1 — reason string present | Properties 3 and 4 (both access `reason`) |
| 2.2 — only allowed numbers in reason | Property 3 |
| 2.3 — `inspect: ` prefix when acting | Property 4 |
| 2.4 — `wait: ` prefix when not acting | Property 4 |
| 2.5 — `fmt` integer / 1 d.p. formatting | Property 3 (number-set comparison catches wrong formats) |
| 3.1 — decision rule universal | Property 1 |
| 3.2 — monotonicity | Property 2 |
| 3.3 — no fabricated numbers | Property 3 |
