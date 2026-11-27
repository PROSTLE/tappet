#!/usr/bin/env bash
# Reproduces every number in the build guide. Needs: python3 with numpy pandas lightgbm, node >= 20.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p data/cmapss out
base=https://raw.githubusercontent.com/hankroark/Turbofan-Engine-Degradation/master/CMAPSSData
for f in train_FD001.txt test_FD001.txt RUL_FD001.txt; do [ -f data/cmapss/$f ] || curl -fsSL "$base/$f" -o data/cmapss/$f; done
sha256sum -c - <<'H'
963b5e22825b34d8b21c69e1aeb4af3e647050eb672ee8834ba4b5d91d2de0f8  data/cmapss/train_FD001.txt
3cda7109ce17bafb5443f2ac926cfcf88154b941b8c4cf95eb55d1ddd6f52851  data/cmapss/test_FD001.txt
a19c8ec94931949d0485bdc35118206e9c81c4547b422efb9cf86f4ceddbceca  data/cmapss/RUL_FD001.txt
H
python3 -I scripts/ref_pipeline.py data/cmapss out
python3 -I scripts/export_compact.py out
node scripts/parity.mjs out
node scripts/parity_e2e.mjs data/cmapss out
node scripts/anti_fake.mjs data/cmapss out
python3 -I scripts/policy_curve.py data/cmapss out
python3 -I scripts/export_engine_life.py data/cmapss out/model.compact.json ../apps/engine-life/data/fd001_test.json
cp out/policy_curve.json fixtures/policy_curve.json
cp out/policy_curve.json ../apps/engine-life/data/policy_curve.json
