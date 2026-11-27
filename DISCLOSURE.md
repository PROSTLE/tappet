# Disclosure of pre-existing work

Kiroween rules: standard frameworks, libraries and starter templates are fine; **any other pre-existing code or work must be disclosed**. Here is all of it.

| What | Where | Created | Role in this project |
|---|---|---|---|
| Tappet reference kit: Python oracle (`ref_pipeline.py`, `export_compact.py`), JS prototypes (`features.mjs`, `predict.mjs`, `decide.mjs`, `causes.mjs`, `numbers_guard.mjs`), checks (`parity*.mjs`, `anti_fake.mjs`, `no_fakes.sh`), `run_all.sh` | `reference/` (unchanged copies, except the new `scripts/make_fixtures.mjs`) | 14 Nov 2026, after the submission period opened on 30 Oct 2026 | **Test oracle only.** The shipped engine in `core/` is written during the hackathon through Kiro specs and must match the oracle bit for bit. `scripts/no_fakes.sh` is copied from the kit. |
| Oracle-side additions written on 27 Nov 2026 with Claude Code, outside Kiro: `reference/scripts/policy_curve.py` (policy trade-off sweep; asserts its defaults reproduce `metrics.json`), `reference/scripts/export_engine_life.py` (raw test-engine readings for the Engine Life replay), `tools/sensor-probe/` (measures a phone's motion and audio rates), `site/index.html` (landing page), `.github/workflows/pages.yml` (hosting) | `reference/`, `tools/`, `site/`, `.github/` | 27 Nov 2026, during the period | Data, measurement and hosting only. Nothing in `core/` or `apps/` (the engine and the two apps) is written outside Kiro; see `KIRO_USAGE.md`. |
| NASA C-MAPSS FD001 turbofan data (simulated) | downloaded by `reference/run_all.sh`; not committed | NASA, public | Benchmark for the Engine Life app. |
| fast-check | `devDependencies` | open source library | Property-based tests. |

The committed fixtures in `reference/fixtures/` are generated from the oracle's output by `npm run fixtures` and are reproducible with `npm run oracle`.

If this engine is reused in another hackathon (planned: Atlassian Codegeist 2026), it will be disclosed there too.
