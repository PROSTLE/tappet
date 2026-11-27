# Engine Life

Browser app. Replays NASA C-MAPSS FD001 engines (simulated benchmark) through the same core.

- Core path: `buildFeatures` → `predictLife` → `decide`, plus `onset` for the alarm.
- Shows the 90% interval against true remaining life, the alarm onset, and the **full policy trade-off** (late vs wasted life), never a single point.
- Numbers from the oracle (`reference/fixtures/metrics.json`, lead time 20 cycles, 100 held-out engines): lower-bound policy late 5/100, mean waste 11.5; point estimate late 50/100, waste 5.8; fixed interval late 1/100, waste 74.0; one-sensor threshold late 0/100, waste 52.5.
- Full curve in `data/policy_curve.json`. At 0 late engines: lower bound 19.1 wasted cycles (margin 6), point estimate 24.4 (margin 22), one-sensor threshold 52.5, fixed interval 93.1. At up to 1-2 late engines the point estimate with a margin is as good or slightly better (15.4 vs 16.9 at 1 late), so the interval's real win is at the strictest safety level. Say that on screen.
- Data: `data/fd001_test.json` (100 test engines, raw readings; features from it match the oracle on all 13,096 rows).

## Files
- `index.html`, `app.mjs` (UI), `fleet.mjs` (calculations, tested in `tests/apps.test.mjs`), `config.json`, `data/`.
- In the browser: coverage 0.890 (89 of 100), width 47.4, RMSE 15.52, equal to the oracle.
