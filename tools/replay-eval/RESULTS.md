# Stethoscope on real machine recordings

**Data.** MIMII (Purohit et al., 2019, Hitachi; CC BY-SA 4.0, https://zenodo.org/records/3384388), `6_dB_fan`:
real recordings of industrial fans with real factory noise mixed in at +6 dB. "Abnormal" clips are real faulty
fans recorded by the dataset's authors. Channel 0 of 8, 16 kHz, 10 s clips, taken in sorted file order.
Not committed except the demo tracks in `apps/stethoscope/samples/` (see `manifest.json` there).

**Path.** `index.html` + `eval.mjs` play the clips through the browser's own `AnalyserNode` (FFT 2048, smoothing 0,
8 snapshots per 1 s window), then the app's own `windowVector`, `learn` and `judge` from `apps/stethoscope/listen.mjs`,
with `apps/stethoscope/config.json` (microphone-only mode). Run in headless Chrome:
`node tools/replay-eval/run.mjs <mimiiDir> id_00,id_02`, then `sweep.mjs` re-runs the core's `onset` for other h.

**Protocol per fan.** Learn on normal clips 1–18 (180 s: 60 s fit + 120 s calibrate). Ten 60 s listens on normal
clips 19–78 (never learned from). Six 60 s listens on abnormal clips 1–36. Six "fault starts at 30 s" listens
(30 s held-out normal, then 30 s abnormal).

## 1. First run, h = 6 (test fans id_00 + id_02) — `results/eval-test-h6.json`
| | |
|---|---|
| Faulty listens → "Changed" | **12 of 12**, at 3 s |
| Normal listens → "Changed" (false alarm) | **7 of 20** |

h = 6 came from a simulation that assumed independent 1 s windows. Real fan audio is correlated from second to
second, so the false-alarm rate per listen was far above the 0.4 % the simulation promised.

## 2. Re-tune on two other fans (id_04 + id_06) — `results/eval-tune.json`, rule fixed first in `RETUNE.md`
Smallest h with at most 1 of 20 normal listens alarming: **h = 18** (h = 6 gave 9 of 20 on these fans).

## 3. Test fans again, h = 18, run once — `results/eval-test-h18.json`
| | id_00 | id_02 | total |
|---|---|---|---|
| Faulty listens → "Changed" | 6 of 6, at 7 s | 6 of 6, at 7 s | **12 of 12, at 7 s** |
| Normal listens → "Changed" (false alarm) | 2 of 10 | 0 of 10 | **2 of 20** |
| Fault starting at 30 s → "Changed" after it | 5 of 6, 7 s after | 6 of 6, 6–7 s after | **11 of 12** |
| … alarm during the normal half instead | 1 of 6 | 0 of 6 | 1 of 12 |
| Normal seconds with p ≤ 0.05 (promise: 5 %) | **9.3 %** | 3.7 % | |

**What this says, plainly.**
- Real faults were caught every time, within 7 s.
- The re-tune cut false alarms from 7 of 20 to 2 of 20 listens; the tuning target was 1 of 20, so the test set did
  a little worse than the tuning set.
- On fan id_00 the per-second promise did not hold: 9.3 % of normal seconds fell below p = 0.05, not 5 %. Its sound
  drifts between recordings more than 3 minutes of learning captures. The app shows this kind of gap on its
  "Is the false-alarm promise kept?" card instead of hiding it.
- Quick learn (60 s) at h = 18: faults 12 of 12 (11–27 s), false alarms 2 of 20, but 21 % of id_00's normal seconds
  flagged. Use the full learn.
- 4 fans, 1 dataset, 1 noise level. This is evidence that the pipeline works on real machine sound, not a field trial.
