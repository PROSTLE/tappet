# Tappet: the machine knocks before it dies

A dependency-free skeleton that learns what "normal" looks like for one machine, alarms at a **stated false-alarm rate** when it changes, and turns that into a decision ("inspect within N cycles"). Kiroween 2026 · **Skeleton Crew**.

```
readings → quantise → bit-exact features → score
                                              ├─ anomaly p-value (learned normal, conformal)
                                              └─ remaining life + 90% interval (when run-to-failure history exists)
        → change-point onset (CUSUM) → decision rule → alarm / work order
```

| App | Folder | Input | Core path | User |
|---|---|---|---|---|
| Stethoscope | `apps/stethoscope/` | live phone accelerometer + microphone | `learnNormal` → `score` → `onset` | technician on rounds |
| Engine Life | `apps/engine-life/` | NASA C-MAPSS FD001 (simulated) | `buildFeatures` → `predictLife` → `decide` | fleet planner |

A new sensor setup means a new `config.json` and app folder, not new engine code. The `new-app` custom agent scaffolds one from a config.

## Live

- https://prostle.github.io/tappet/ (landing page)
- Stethoscope: https://prostle.github.io/tappet/apps/stethoscope/ (phone; tap Start listening)
- Engine Life: https://prostle.github.io/tappet/apps/engine-life/

## Run

```bash
npm ci
npm test            # 29 tests: parity with the Python oracle, property tests, app calculations
npm run no-fakes    # blocks Math.random, hard-coded outputs, mock data, empty catches
npm run oracle      # optional: re-run the Python oracle from raw NASA data (needs numpy, pandas, lightgbm)
```

## Reference numbers (oracle, reproducible with `npm run oracle`)

| Metric | Value |
|---|---|
| RMSE on the FD001 test set (last cycle, labels capped at 125) | 15.52 |
| 90% CQR interval coverage / mean width | 0.890 / 47.4 cycles |
| Policy at 20-cycle lead time, 100 held-out engines: late / mean wasted life | lower bound 5 / 11.5 · point 50 / 5.8 · fixed 1 / 74.0 · one-sensor threshold 0 / 52.5 |

Full curve (`reference/fixtures/policy_curve.json`, each policy's setting swept on the same 100 engines, so every best point is optimistic alike): **at 0 late engines**, the lower bound wastes **19.1** cycles (margin 6), the point estimate 24.4, the one-sensor threshold 52.5, the fixed interval 93.1.

The policy result is a **trade-off**, not a win: the lower-bound policy wastes far less life than a fixed interval or a one-sensor threshold, but it is late more often than the threshold. The Engine Life app shows the whole curve.

## Kiro

See `KIRO_USAGE.md` and `/.kiro`: specs with EARS requirements, property-based tests, steering (`numerics.md` always on), save hooks that run parity and no-fakes checks, a `new-app` scaffolding agent, and a `reviewer` agent run by `kiro-cli` in CI.

## Disclosure

The Python oracle in `reference/` was written on 14 Nov 2026 (after the period opened) and is used only as a test oracle. See `DISCLOSURE.md`.

MIT licence.
