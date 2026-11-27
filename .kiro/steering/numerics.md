---
inclusion: always
---

# Numerics law for `core/`

The JavaScript core must produce **bit-identical** results to the Python oracle in `reference/scripts/ref_pipeline.py`. These rules exist to keep that true. Break one and the parity tests fail.

1. **Quantise first.** Every raw reading goes through `quantize(v, decimals) = Math.floor(v * 10**decimals + 0.5)` before any arithmetic. Never sum raw floats.
2. **Integer sums only.** Window sums (`sy`, `sxy`, `sx`, `sxx`) are sums of integers. Throw if any magnitude reaches `2**53`.
3. **At most two IEEE divisions per feature**, in the same order as the oracle: `(sy / m) / scale` and `(num / den) / scale`.
4. **Time is an integer offset** from the current cycle (`cycle - lastCycle`), never a float timestamp.
5. **No dependencies in `core/`.** Plain ES modules, no imports outside `core/`. It must run in a browser, Node 20+ and a Forge function.
6. **Refuse, never fill.** A missing, `NaN` or non-finite input throws an `Error` naming the input. No defaults, no silent fallbacks, no empty `catch`.
7. **No randomness, no clocks** in `core/`. Same input, same output.
8. **Never claim a number the code did not compute.** No literals assigned to model outputs (`npm run no-fakes` (scripts/no_fakes.mjs) enforces this).
9. When in doubt, read the oracle and match it line by line. The oracle wins every disagreement.
