# Re-tuning the CUSUM alarm level on real recordings (written 2026-12-02T08:30Z, before any tuning-set result was seen)

## Why
The first real-data run (fans id_00 and id_02 of MIMII 6 dB, full 180 s learn, k = 2, h = 6) caught all 12 faulty
60 s listens in 3 s, but 7 of 20 normal 60 s listens also said "Changed". h = 6 came from a simulation with
independent windows; real 1 s windows of fan audio are correlated, so runs of surprising seconds are more common.
That result is kept as it was in `results/eval-test-before-retune.json`.

## Rule, fixed now
- Tuning set: MIMII 6 dB fans **id_04 and id_06**, same protocol as the test set (18 normal clips to learn,
  60 held-out normal clips = 10 listens, 36 abnormal clips = 6 listens, 6 mixed listens), full 180 s learn.
- Only h changes. k = 2, alpha = 0.05, the features and the learn lengths stay as they are.
- Choose the **smallest integer h from 6 to 30** with **at most 1 of the 20 tuning normal listens** saying "Changed".
- Then run the test set (id_00, id_02) once with that h and report it as it comes out, next to the h = 6 result.
  No further change after seeing the test result.

## Tuning result (2026-12-02T08:43Z, test set not yet run at the new h)
Sweep over the tuning fans id_04 + id_06 (`node tools/replay-eval/sweep.mjs results/eval-tune.json full 2 6 30`):
h = 6 → 9 of 20 normal listens said "Changed"; h = 16 → 2 of 20; **h = 18 → 1 of 20** (first h meeting the rule).
At h = 18 the tuning fans' faulty listens were all caught (12 of 12; median 9 s, worst 12 s), and every
"fault starts at 30 s" listen alarmed after the fault, never before it (12 of 12).
**Chosen: h = 18** for Stethoscope (`apps/stethoscope/config.json`). Laptop Fan (written by Kiro's agent) keeps its own config.
