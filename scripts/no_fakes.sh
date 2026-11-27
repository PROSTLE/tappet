#!/usr/bin/env bash
# Kept for old instructions; the check itself lives in scripts/no_fakes.mjs (runs on Windows PowerShell too).
# Usage: scripts/no_fakes.sh <dir> [dir...]
exec node "$(dirname "$0")/no_fakes.mjs" "${@:-src}"
