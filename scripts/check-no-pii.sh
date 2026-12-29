#!/usr/bin/env bash
# Keep the same entry point for Husky, CI and manual scans.
set -eu
cd "$(dirname "$0")/.."
exec node scripts/check-no-pii.cjs "$@"
