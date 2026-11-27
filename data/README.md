# Data

Nothing raw is committed. `npm run oracle` (runs `reference/run_all.sh`) downloads NASA C-MAPSS FD001 from the public mirror `github.com/hankroark/Turbofan-Engine-Degradation` and checks SHA-256 before use:

| File | SHA-256 |
|---|---|
| train_FD001.txt | 963b5e22825b34d8b21c69e1aeb4af3e647050eb672ee8834ba4b5d91d2de0f8 |
| test_FD001.txt | 3cda7109ce17bafb5443f2ac926cfcf88154b941b8c4cf95eb55d1ddd6f52851 |
| RUL_FD001.txt | a19c8ec94931949d0485bdc35118206e9c81c4547b422efb9cf86f4ceddbceca |

C-MAPSS is **simulated** (NASA's Commercial Modular Aero-Propulsion System Simulation). Call it a simulated benchmark everywhere it appears.

Requirements for the oracle: Python 3 with numpy, pandas, lightgbm; Node 20+. On Windows, run it from Git Bash; if `python3` is missing, run the steps in `run_all.sh` with `python`.
