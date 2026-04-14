#!/usr/bin/env sh
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

sh "$SCRIPT_DIR/bootstrap-postgres.sh"
sh "$SCRIPT_DIR/bootstrap-clickhouse.sh"

echo "Platform bootstrap complete."
