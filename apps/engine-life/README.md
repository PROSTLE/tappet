# Engine Life (Day 3, 2 Dec)

Browser app. Replays NASA C-MAPSS FD001 engines (simulated benchmark) through the same core.

- Core path: `buildFeatures` → `predictLife` → `decide`, plus `onset` for the alarm.
- Shows the 90% interval against true remaining life, the alarm onset, and the **full policy trade-off** (late vs wasted life), never a single point.
- Numbers from the oracle (`reference/fixtures/metrics.json`, lead time 20 cycles, 100 held-out engines): lower-bound policy late 5/100, mean waste 11.5; point estimate late 50/100, waste 5.8; fixed interval late 1/100, waste 74.0; one-sensor threshold late 0/100, waste 52.5.
