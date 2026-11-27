#!/usr/bin/env bash
# Fails if app source contains patterns that usually mean faked behaviour. Run in CI and before every commit.
# Usage: scripts/no_fakes.sh src
set -u; dir="${1:-src}"; bad=0
check() { if grep -rnE --include='*.js' --include='*.mjs' --include='*.ts' --include='*.tsx' --include='*.jsx' "$1" "$dir"; then echo "^^ $2"; bad=1; fi; }
check 'Math\.random'                         'randomness in app code (scores must be computed)'
check '(confidence|probability|rul|risk)[A-Za-z_]*\s*[:=]\s*-?[0-9]' 'numeric literal assigned to a model output'
check '\b(mock|fake|dummy|stub|lorem)\b'   'mock/fake/dummy data in shipped code'
check 'catch\s*\([^)]*\)\s*\{\s*\}'          'empty catch (silent fallback)'
check 'catch\s*\{\s*\}'                       'empty catch (silent fallback)'
check '\|\|\s*\[\]\s*;?\s*//\s*fallback'     'silent fallback to empty data'
check 'TODO.*(real|fake|hardcode)'           'unfinished real implementation'
exit $bad
