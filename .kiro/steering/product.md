---
inclusion: manual
---

# Tappet: product context

**One line:** the machine knocks before it dies. Tappet learns what normal looks like for one machine, alarms at a stated false-alarm rate when it changes, and turns that into a decision.

**Skeleton:** one dependency-free core (`core/`) and apps that differ only in their config and UI.

| | Stethoscope (`apps/stethoscope`) | Engine Life (`apps/engine-life`) |
|---|---|---|
| Input | live phone accelerometer + microphone | recorded NASA C-MAPSS FD001 (simulated) |
| Model path | anomaly p-value + CUSUM onset | remaining-life trees + conformal interval + decide() |
| User | technician on a walk-round | fleet planner |
| Output | "same as normal" / "changed since <date>" | maintenance schedule and its trade-off curve |

**Honesty rules for anything user-facing:**
- Phones only see low-frequency change (imbalance, looseness). Never claim a diagnosis; claim "changed from this machine's normal".
- C-MAPSS is a simulated benchmark. Say so on screen.
- The policy result is a trade-off, not a win: with a 20-cycle lead time, the lower-bound policy is late on 5/100 held-out engines and wastes 11.5 cycles on average; a one-sensor threshold is late on 0/100 but wastes 52.5. Show the curve, never a single cherry-picked point.
- Pricing is a hypothesis to test with contractors, not data.
