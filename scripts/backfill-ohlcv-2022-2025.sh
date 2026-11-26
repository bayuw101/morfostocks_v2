#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export FROM="2022-01-04"
export TO="2025-07-31"
exec "$ROOT/scripts/backfill-ohlcv-2015-2022.sh"
