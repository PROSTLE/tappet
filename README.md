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
| Stethoscope | `apps/stethoscope/` | live phone accelerometer + microphone, or a bundled real fan recording | `learnNormal` → `score` → `onset` | technician on rounds |
| Engine Life | `apps/engine-life/` | NASA C-MAPSS FD001 (simulated) | `buildFeatures` → `predictLife` → `decide` | fleet planner |
| Laptop Fan | `apps/laptop-fan/` | laptop microphone | `bandEnergies` → `learnNormal` → `score` → `onset` | anyone; scaffolded by Kiro's `new-app` agent from one config |

A new sensor setup means a new `config.json` and app folder, not new engine code. The `new-app` custom agent scaffolds one from a config.

## Live

- https://prostle.github.io/tappet/ (landing page)
- Stethoscope: https://prostle.github.io/tappet/apps/stethoscope/ (phone: tap Start listening. No machine nearby: tap **Use a real recording**, Learn, then pick the faulty or a normal recording and Listen)
- Laptop Fan: https://prostle.github.io/tappet/apps/laptop-fan/
- Engine Life: https://prostle.github.io/tappet/apps/engine-life/

## Run

```bash
npm ci
npm test            # 38 tests: parity with the Python oracle, property tests, app calculations, bundled recordings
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

## Real machine recordings (MIMII fans, Hitachi)

Stethoscope's microphone path was run on real recordings of four industrial fans with real factory noise
(MIMII, CC BY-SA 4.0), through the browser's own `AnalyserNode` and the app's own code (`tools/replay-eval/`).

| Test fans id_00 + id_02, full 3-minute learn, h = 18 | Result |
|---|---|
| Faulty 60 s listens that said "Changed" | **12 of 12, at 7 s** |
| Normal 60 s listens, never learned from, that said "Changed" (false alarms) | **2 of 20** |
| Fault starting halfway through a listen, caught after it starts | 11 of 12, 6–7 s after |

The first run used h = 6 from a simulation and gave **7 of 20** false alarms: real seconds of fan sound are
correlated. h = 18 was then chosen on two *other* fans (id_04, id_06) with a rule written down first
(`tools/replay-eval/RETUNE.md`). On fan id_00, 9.3% of normal seconds fell below p = 0.05 instead of 5%, so the
per-second promise did not hold there. Everything, including what went wrong: `tools/replay-eval/RESULTS.md`.

## Kiro

See `KIRO_USAGE.md` and `/.kiro`: specs with EARS requirements, property-based tests, steering (`numerics.md` always on), save hooks that run parity and no-fakes checks, a `new-app` scaffolding agent, and a `reviewer` agent (run in the Kiro IDE; the `kiro-cli` CI job is wired but skips itself without a `KIRO_API_KEY`, which this account does not have).

## Disclosure

The Python oracle in `reference/` was written on 14 Nov 2026 (after the period opened) and is used only as a test oracle. The engine, the apps (except Laptop Fan) and the recording evaluation were written with Claude Code; Kiro's part is in `KIRO_USAGE.md`. See `DISCLOSURE.md`.

MIT licence.
