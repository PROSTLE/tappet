# core/

Empty on purpose until Day 1 (28 Nov). Kiro builds it from `.kiro/specs/core-features`, `core-scoring` and `core-decide`, under `.kiro/steering/numerics.md`.

Done means `npm test` is green: zero feature difference against the Python oracle, and every property in `tests/properties.test.mjs` passes. Log each failure fast-check finds in `KIRO_USAGE.md`.

Public API (the only thing apps may import, from `core/index.mjs`):
`quantize`, `buildFeatures`, `predictLife`, `conformalQ`, `learnNormal`, `score`, `onset`, `decide`.
