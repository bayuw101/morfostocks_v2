#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

APP_URL="${APP_URL:-http://localhost:${NEXT_PORT:-1314}}"
FROM="${FROM:-2015-01-01}"
TO="${TO:-2022-01-03}"
BATCH_SIZE="${BATCH_SIZE:-25}"
LOG_DIR="$ROOT/logs"
PROGRESS_FILE="$LOG_DIR/.ohlcv-backfill-2015-2022-progress"
ERROR_FILE="$LOG_DIR/ohlcv-backfill-2015-2022-errors.jsonl"
LOCK_FILE="$LOG_DIR/.ohlcv-backfill-2015-2022.lock"
mkdir -p "$LOG_DIR"

exec 9>"$LOCK_FILE"
flock -n 9 || { echo "Backfill is already running."; exit 1; }

SB_TOKEN="${SB_TOKEN:-}"
for env_file in .env.local .env; do
  if [[ -z "$SB_TOKEN" && -f "$env_file" ]]; then
    SB_TOKEN="$(grep -m1 -E '^SB_TOKEN=' "$env_file" | cut -d= -f2- | tr -d "\"'")"
  fi
done
[[ -n "$SB_TOKEN" ]] || { echo "SB_TOKEN is not configured."; exit 1; }

curl -fsS "$APP_URL/api/collectors/latest-ohlcv-date" >/dev/null || {
  echo "Next.js app is not reachable at $APP_URL. Start it first with: npm run dev"
  exit 1
}

mapfile -t SYMBOLS < <(
  curl -fsS "$APP_URL/api/reference/stocks?limit=3000" |
    python3 -c 'import json,sys; print(*[x["symbol"] for x in json.load(sys.stdin).get("stocks", [])], sep="\n")'
)
[[ ${#SYMBOLS[@]} -gt 0 ]] || { echo "No stock symbols returned."; exit 1; }

START_BATCH=0
[[ -f "$PROGRESS_FILE" ]] && START_BATCH="$(cat "$PROGRESS_FILE")"
TOTAL_BATCHES=$(( (${#SYMBOLS[@]} + BATCH_SIZE - 1) / BATCH_SIZE ))

echo "Backfilling ${#SYMBOLS[@]} symbols, $FROM through $TO, from batch $((START_BATCH + 1))/$TOTAL_BATCHES."

for ((batch=START_BATCH; batch<TOTAL_BATCHES; batch++)); do
  offset=$((batch * BATCH_SIZE))
  batch_symbols=("${SYMBOLS[@]:offset:BATCH_SIZE}")
  body="$(printf '%s\n' "${batch_symbols[@]}" | FROM="$FROM" TO="$TO" python3 -c 'import json,os,sys; print(json.dumps({"symbols":[x.strip() for x in sys.stdin if x.strip()],"from":os.environ["FROM"],"to":os.environ["TO"]}))')"

  echo "[$(date -Is)] batch $((batch + 1))/$TOTAL_BATCHES (${#batch_symbols[@]} symbols)"
  response="$(mktemp)"
  if ! curl -fsS --no-buffer --max-time 25200 -X POST "$APP_URL/api/collectors/ohlc/stream" \
    -H 'Content-Type: application/json' \
    -H "Authorization: Bearer $SB_TOKEN" \
    --data "$body" >"$response"; then
    rm -f "$response"
    echo "Batch $((batch + 1)) failed; rerun this script to resume."
    exit 1
  fi

  final="$(grep '^data: ' "$response" | sed 's/^data: //' | tail -1)"
  errors="$(printf '%s' "$final" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("errorCount", 1))')"
  if [[ "$errors" != "0" ]]; then
    printf '%s\n' "$final" >>"$ERROR_FILE"
    printf '%s' "$final" | python3 -c 'import json,sys; d=json.load(sys.stdin); print("Batch completed with {} errors:".format(d.get("errorCount", 1))); [print("  {} — {}".format(x.get("reason"), ",".join(x.get("sampleSymbols", [])))) for x in d.get("errorBreakdown", [])]'
  fi
  rm -f "$response"
  echo $((batch + 1)) >"$PROGRESS_FILE"
done

rm -f "$PROGRESS_FILE"
echo "[$(date -Is)] OHLCV backfill completed."
