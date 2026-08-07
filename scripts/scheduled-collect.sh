#!/usr/bin/env bash
#
# scripts/scheduled-collect.sh — Automated Stockbit data collection
#
# Runs the full 5-phase collection pipeline:
#   1. Reference (brokers + stock universe)
#   2. OHLCV (all stocks + IHSG)
#   3. Broker Flow (all active brokers)
#   4. Fundamental (all stocks)
#   5. Trade Flow (top 300 stocks)
#
# Designed for cron — logs everything to logs/collected-YYYY-MM-DD.log
#
# Usage:
#   ./scripts/scheduled-collect.sh              # normal run
#   ./scripts/scheduled-collect.sh --dry-run    # show what would be done
#   ./scripts/scheduled-collect.sh --phase 3    # start from phase 3
#   ./scripts/scheduled-collect.sh --status     # show last run status
#
set -euo pipefail

# ── Paths ───────────────────────────────────────────────
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

LOG_DIR="$PROJECT_ROOT/logs"
mkdir -p "$LOG_DIR"

TODAY=$(date +%Y-%m-%d)
NOW=$(date +%Y-%m-%dT%H:%M:%S%z)
LOG_FILE="$LOG_DIR/collected-${TODAY}.log"
STATUS_FILE="$LOG_DIR/.last-collect-status"

# ── Config ──────────────────────────────────────────────
# Next.js app must be running on this port
APP_PORT="${NEXT_PORT:-1314}"
APP_URL="http://localhost:${APP_PORT}"

# Read SB_TOKEN from .env
if [ -f "$PROJECT_ROOT/.env" ]; then
  SB_TOKEN=$(grep -E '^SB_TOKEN=' "$PROJECT_ROOT/.env" | cut -d'=' -f2- | tr -d '"' | tr -d "'")
fi

if [ -z "${SB_TOKEN:-}" ]; then
  echo "ERROR: SB_TOKEN not found in .env"
  exit 1
fi

# ── CLI args ────────────────────────────────────────────
DRY_RUN=false
START_PHASE=1
SHOW_STATUS=false

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)   DRY_RUN=true; shift ;;
    --phase)     START_PHASE="$2"; shift 2 ;;
    --status)    SHOW_STATUS=true; shift ;;
    --help|-h)
      echo "Usage: $0 [--dry-run] [--phase N] [--status]"
      echo "  --dry-run    Show plan without executing"
      echo "  --phase N    Start from phase N (1-5)"
      echo "  --status     Show last run status"
      exit 0
      ;;
    *) echo "Unknown option: $1"; exit 1 ;;
  esac
done

# ── Status display ──────────────────────────────────────
if $SHOW_STATUS; then
  if [ -f "$STATUS_FILE" ]; then
    cat "$STATUS_FILE"
  else
    echo "No previous run found."
  fi
  exit 0
fi

# ── Logging helpers ─────────────────────────────────────
log() {
  local msg="[$(date '+%Y-%m-%d %H:%M:%S')] $*"
  echo "$msg" >> "$LOG_FILE"
  echo "$msg" >&2
}

log_phase() {
  local phase_num="$1" phase_name="$2"
  echo "" >> "$LOG_FILE"
  echo "" >&2
  log "═══════════════════════════════════════════════════════════"
  log "  PHASE ${phase_num}: ${phase_name}"
  log "═══════════════════════════════════════════════════════════"
}

log_progress() {
  local current="$1" total="$2" label="$3"
  if [ "$total" -gt 0 ]; then
    local pct=$(( current * 100 / total ))
    log "  [${pct}%] ${label} (${current}/${total})"
  fi
}

save_status() {
  local phase="$1" status="$2" message="$3"
  cat > "$STATUS_FILE" <<EOF
Last run: ${NOW}
Phase: ${phase}
Status: ${status}
Message: ${message}
Log: ${LOG_FILE}
EOF
}

# ── HTTP helpers ────────────────────────────────────────
# Check if Next.js app is running
check_app() {
  if ! curl -sf "http://localhost:${APP_PORT}" > /dev/null 2>&1; then
    log "ERROR: Next.js app not reachable at ${APP_URL}"
    log "Start it with: npm run dev"
    return 1
  fi
  log "Next.js app is running at ${APP_URL}"
  return 0
}

# Validate SB token
validate_token() {
  log "Validating Stockbit token..."
  local resp
  resp=$(curl -sf "https://exodus.stockbit.com/auth/websocket/key" \
    -H "Authorization: Bearer ${SB_TOKEN}" \
    -H "Referer: https://stockbit.com/" \
    -H "User-Agent: Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36" \
    --max-time 15 2>/dev/null) || true

  if echo "$resp" | grep -qi "unauthorized\|invalid\|error"; then
    log "ERROR: Stockbit token is invalid or expired"
    return 1
  fi
  log "Stockbit token is valid"
  return 0
}

# Get latest date from DB via the API
get_latest_date() {
  log "Fetching latest OHLCV date from database..."
  local resp
  resp=$(curl -sf "${APP_URL}/api/collectors/latest-ohlcv-date" --max-time 15) || {
    log "ERROR: Failed to fetch latest date"
    return 1
  }

  local max_date
  max_date=$(echo "$resp" | python3 -c "import sys,json; print(json.load(sys.stdin).get('maxDate') or '')" 2>/dev/null) || true

  if [ -z "$max_date" ]; then
    log "WARNING: No existing OHLCV data found. Using 30 days ago as start."
    max_date=$(date -d "30 days ago" +%Y-%m-%d 2>/dev/null || date -v-30d +%Y-%m-%d 2>/dev/null)
  fi

  echo "$max_date"
}

# Get all stock symbols from DB via the API
get_all_symbols() {
  log "Fetching universe of stock symbols..."
  local resp
  resp=$(curl -sf "${APP_URL}/api/reference/stocks?limit=3000" --max-time 30) || {
    log "ERROR: Failed to fetch stock universe"
    return 1
  }

  echo "$resp" | python3 -c "
import sys, json
data = json.load(sys.stdin)
symbols = [s['symbol'] for s in data.get('stocks', [])]
print(' '.join(symbols))
" 2>/dev/null
}

# Get top N stock symbols by value
get_top_symbols() {
  local from="$1" to="$2" limit="${3:-300}"
  log "Fetching top ${limit} symbols by trading value..."
  local resp
  resp=$(curl -sf "${APP_URL}/api/reference/stocks?mode=top&limit=${limit}&from=${from}&to=${to}" --max-time 30) || {
    log "ERROR: Failed to fetch top symbols"
    return 1
  }

  echo "$resp" | python3 -c "
import sys, json
data = json.load(sys.stdin)
symbols = [s['symbol'] for s in data.get('stocks', [])]
print(' '.join(symbols))
" 2>/dev/null
}

# ── SSE Stream Parser ───────────────────────────────────
# Calls a POST endpoint and parses SSE stream events
# Logs progress in real-time, returns the final "done" event JSON
call_stream_endpoint() {
  local endpoint="$1" body="$2" phase_label="$3"
  local tmpfile
  tmpfile=$(mktemp)

  log "  Calling ${endpoint}..."
  log "  Body preview: $(echo "$body" | python3 -c "import sys,json; d=json.load(sys.stdin); print(json.dumps({k: (v if not isinstance(v,list) or len(v)<5 else f'[{len(v)} items]') for k,v in d.items()}))" 2>/dev/null)"

  local raw_file
  raw_file=$(mktemp)

  # Stream curl output to a file, then process line-by-line
  curl -sf -X POST "${APP_URL}${endpoint}" \
    -H "Content-Type: application/json" \
    -H "Authorization: Bearer ${SB_TOKEN}" \
    -d "$body" \
    --max-time 25200 \
    --no-buffer \
    2>/dev/null > "$raw_file" || true

  # Process the captured SSE stream
  while IFS= read -r line; do
    [[ -z "$line" || "$line" == event:* ]] && continue

    if [[ "$line" == data:* ]]; then
      local json_data="${line#data: }"
      echo "$json_data" >> "$tmpfile"

      local event_type
      event_type=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('type',''))" 2>/dev/null) || continue

      case "$event_type" in
        batch_start)
          local total
          total=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('total',0))" 2>/dev/null) || continue
          log "  ${phase_label}: Starting batch of ${total} items"
          ;;
        symbol_start|broker_start)
          local current total_s symbol
          current=$(echo "$json_data" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('current',0))" 2>/dev/null) || continue
          total_s=$(echo "$json_data" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('total',0))" 2>/dev/null) || continue
          symbol=$(echo "$json_data" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('symbol') or d.get('brokerCode',''))" 2>/dev/null) || continue
          log_progress "$current" "$total_s" "${phase_label}: ${symbol}"
          ;;
        symbol_done|broker_done)
          local sym
          sym=$(echo "$json_data" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('symbol') or d.get('brokerCode',''))" 2>/dev/null) || continue
          local skipped
          skipped=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('skipped',False))" 2>/dev/null) || skipped="False"
          if [ "$skipped" = "True" ]; then
            log "    ✓ ${sym} (skipped — already imported)"
          else
            log "    ✓ ${sym} (done)"
          fi
          ;;
        symbol_error|broker_error)
          local sym_err err_msg
          sym_err=$(echo "$json_data" | python3 -c "import sys,json; d=json.load(sys.stdin); print(d.get('symbol') or d.get('brokerCode',''))" 2>/dev/null) || sym_err="?"
          err_msg=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error','unknown'))" 2>/dev/null) || err_msg="unknown"
          log "    ✗ ${sym_err}: ${err_msg}"
          ;;
        stock_info_progress)
          local ci ti si
          ci=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('current',0))" 2>/dev/null) || continue
          ti=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('total',0))" 2>/dev/null) || continue
          si=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('symbol',''))" 2>/dev/null) || continue
          log_progress "$ci" "$ti" "Stock info: ${si}"
          ;;
        broker_activity_start)
          local ba_bi ba_cu ba_to
          ba_bi=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('brokerCode',''))" 2>/dev/null) || continue
          ba_cu=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('current',0))" 2>/dev/null) || continue
          ba_to=$(echo "$json_data" | python3 -c "import sys,json; print(json.load(sys.stdin).get('total',0))" 2>/dev/null) || continue
          log_progress "$ba_cu" "$ba_to" "Broker activity: ${ba_bi}"
          ;;
        done)
          log "  ${phase_label}: COMPLETED"
          ;;
      esac
    fi
  done < "$raw_file"

  rm -f "$raw_file"

  # The last "done" event in tmpfile is our final result
  if [ -s "$tmpfile" ]; then
    local final_event
    final_event=$(tail -1 "$tmpfile")
    rm -f "$tmpfile"
    echo "$final_event"
    return 0
  fi

  rm -f "$tmpfile"
  return 1
}

# ── Phase Executors ─────────────────────────────────────

phase_reference() {
  local from="$1" to="$2"
  log_phase 1 "REFERENCE (Brokers + Stock Universe)"

  local body
  body=$(python3 -c "
import json
print(json.dumps({
    'from': '${from}',
    'to': '${to}',
    'brokerLimit': 10
}))
")

  local result
  result=$(call_stream_endpoint "/api/collectors/reference/stream" "$body" "Reference") || {
    log "  ERROR: Reference phase failed (stream error)"
    return 1
  }

  local ok
  ok=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('ok', False))" 2>/dev/null) || ok="False"
  if [ "$ok" = "True" ]; then
    local stock_count broker_count
    stock_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('stockCount', 0))" 2>/dev/null) || stock_count=0
    broker_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('brokerCount', 0))" 2>/dev/null) || broker_count=0
    log "  Reference complete: ${stock_count} stocks, ${broker_count} brokers"
    return 0
  else
    local error_msg
    error_msg=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('error', 'unknown'))" 2>/dev/null) || error_msg="unknown"
    log "  ERROR: Reference failed — ${error_msg}"
    return 1
  fi
}

phase_ohlc() {
  local symbols_csv="$1" from="$2" to="$3"
  log_phase 2 "OHLCV (All Stocks + IHSG)"

  # Build JSON array of symbols
  local symbols_json
  symbols_json=$(echo "$symbols_csv" | python3 -c "
import sys, json
symbols = sys.stdin.read().strip().split()
print(json.dumps(symbols))
" 2>/dev/null) || {
    log "  ERROR: Failed to build symbols JSON"
    return 1
  }

  local body
  body=$(python3 -c "
import json
print(json.dumps({
    'symbols': json.loads('${symbols_json}'),
    'from': '${from}',
    'to': '${to}'
}))
")

  local result
  result=$(call_stream_endpoint "/api/collectors/ohlc/stream" "$body" "OHLCV") || {
    log "  ERROR: OHLCV phase failed (stream error)"
    return 1
  }

  local success_count error_count skipped_count
  success_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('successCount', 0))" 2>/dev/null) || success_count=0
  error_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('errorCount', 0))" 2>/dev/null) || error_count=0
  skipped_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('skippedCount', 0))" 2>/dev/null) || skipped_count=0
  log "  OHLCV complete: ${success_count} success, ${skipped_count} skipped, ${error_count} errors"

  if [ "$error_count" -gt 0 ]; then
    return 1
  fi
  return 0
}

phase_broker() {
  local from="$1" to="$2"
  log_phase 3 "BROKER FLOW (All Active Brokers)"

  local body
  body=$(python3 -c "
import json
print(json.dumps({
    'from': '${from}',
    'to': '${to}',
    'forceRewrite': False
}))
")

  local result
  result=$(call_stream_endpoint "/api/collectors/broker/stream" "$body" "Broker") || {
    log "  ERROR: Broker phase failed (stream error)"
    return 1
  }

  local success_count error_count skipped_count
  success_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('successCount', 0))" 2>/dev/null) || success_count=0
  error_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('errorCount', 0))" 2>/dev/null) || error_count=0
  skipped_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('skippedCount', 0))" 2>/dev/null) || skipped_count=0
  log "  Broker Flow complete: ${success_count} success, ${skipped_count} skipped, ${error_count} errors"

  if [ "$error_count" -gt 0 ]; then
    return 1
  fi
  return 0
}

phase_fundamental() {
  local symbols_csv="$1"
  log_phase 4 "FUNDAMENTAL (All Stocks)"

  local symbols_json
  symbols_json=$(echo "$symbols_csv" | python3 -c "
import sys, json
symbols = sys.stdin.read().strip().split()
print(json.dumps(symbols))
" 2>/dev/null) || {
    log "  ERROR: Failed to build symbols JSON"
    return 1
  }

  local body
  body=$(python3 -c "
import json
print(json.dumps({
    'symbols': json.loads('${symbols_json}')
}))
")

  local result
  result=$(call_stream_endpoint "/api/collectors/fundamental/stream" "$body" "Fundamental") || {
    log "  ERROR: Fundamental phase failed (stream error)"
    return 1
  }

  local success_count error_count skipped_count
  success_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('successCount', 0))" 2>/dev/null) || success_count=0
  error_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('errorCount', 0))" 2>/dev/null) || error_count=0
  skipped_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('skippedCount', 0))" 2>/dev/null) || skipped_count=0
  log "  Fundamental complete: ${success_count} success, ${skipped_count} skipped, ${error_count} errors"

  if [ "$error_count" -gt 0 ]; then
    return 1
  fi
  return 0
}

phase_trade_flow() {
  local symbols_csv="$1" from="$2" to="$3"
  log_phase 5 "TRADE FLOW (Top 300 Stocks)"

  local symbols_json
  symbols_json=$(echo "$symbols_csv" | python3 -c "
import sys, json
symbols = sys.stdin.read().strip().split()
print(json.dumps(symbols))
" 2>/dev/null) || {
    log "  ERROR: Failed to build symbols JSON"
    return 1
  }

  local body
  body=$(python3 -c "
import json
print(json.dumps({
    'symbols': json.loads('${symbols_json}'),
    'from': '${from}',
    'to': '${to}'
}))
")

  local result
  result=$(call_stream_endpoint "/api/collectors/trade-flow/stream" "$body" "TradeFlow") || {
    log "  ERROR: Trade Flow phase failed (stream error)"
    return 1
  }

  local success_count error_count skipped_count
  success_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('successCount', 0))" 2>/dev/null) || success_count=0
  error_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('errorCount', 0))" 2>/dev/null) || error_count=0
  skipped_count=$(echo "$result" | python3 -c "import sys,json; print(json.load(sys.stdin).get('skippedCount', 0))" 2>/dev/null) || skipped_count=0
  log "  Trade Flow complete: ${success_count} success, ${skipped_count} skipped, ${error_count} errors"

  if [ "$error_count" -gt 0 ]; then
    return 1
  fi
  return 0
}

# ── Main ────────────────────────────────────────────────

main() {
  log "╔═══════════════════════════════════════════════════════════╗"
  log "║  MORFOSTOCKS — Scheduled Data Collection                ║"
  log "║  Started: ${NOW}                       ║"
  log "╚═══════════════════════════════════════════════════════════╝"
  log ""

  # Prerequisites
  check_app || exit 1
  validate_token || exit 1

  # Get latest date and build window
  local latest_date
  latest_date=$(get_latest_date)
  local today
  today=$(date +%Y-%m-%d)
  log "Sync window: ${latest_date} → ${today}"

  if [[ "$latest_date" > "$today" ]]; then
    log "Latest date (${latest_date}) is in the future. Nothing to do."
    save_status "none" "up-to-date" "Latest date is in the future"
    exit 0
  fi

  # Fetch universe
  local all_symbols
  all_symbols=$(get_all_symbols) || exit 1
  local symbol_count
  symbol_count=$(echo "$all_symbols" | wc -w)
  log "Universe: ${symbol_count} symbols"

  # Fetch top 300 for trade flow
  # Use latest_date for both from/to to ensure we hit actual trading days
  local top300_symbols
  top300_symbols=$(get_top_symbols "$latest_date" "$latest_date" 300) || {
    log "WARNING: Could not fetch top 300 symbols, using full universe"
    top300_symbols="$all_symbols"
  }
  local top300_count
  top300_count=$(echo "$top300_symbols" | wc -w)
  log "Top 300 for trade flow: ${top300_count} symbols"

  if $DRY_RUN; then
    log ""
    log "DRY RUN — Would execute:"
    log "  Phase 1: Reference (from=${latest_date}, to=${today}, brokerLimit=10)"
    log "  Phase 2: OHLCV (${symbol_count} symbols, from=${latest_date}, to=${today})"
    log "  Phase 3: Broker Flow (from=${latest_date}, to=${today})"
    log "  Phase 4: Fundamental (${symbol_count} symbols)"
    log "  Phase 5: Trade Flow (${top300_count} symbols, from=${latest_date}, to=${latest_date})"
    exit 0
  fi

  local start_time
  start_time=$(date +%s)
  local failed_phases=()

  # Phase 1: Reference
  if [ "$START_PHASE" -le 1 ]; then
    if ! phase_reference "$latest_date" "$today"; then
      failed_phases+=("1:Reference")
    fi
  else
    log "Skipping Phase 1 (starting from phase ${START_PHASE})"
  fi

  # Phase 2: OHLCV
  if [ "$START_PHASE" -le 2 ]; then
    if ! phase_ohlc "$all_symbols" "$latest_date" "$today"; then
      failed_phases+=("2:OHLCV")
    fi
  else
    log "Skipping Phase 2 (starting from phase ${START_PHASE})"
  fi

  # Phase 3: Broker Flow
  if [ "$START_PHASE" -le 3 ]; then
    if ! phase_broker "$latest_date" "$today"; then
      failed_phases+=("3:BrokerFlow")
    fi
  else
    log "Skipping Phase 3 (starting from phase ${START_PHASE})"
  fi

  # Phase 4: Fundamental
  if [ "$START_PHASE" -le 4 ]; then
    if ! phase_fundamental "$all_symbols"; then
      failed_phases+=("4:Fundamental")
    fi
  else
    log "Skipping Phase 4 (starting from phase ${START_PHASE})"
  fi

  # Phase 5: Trade Flow
  if [ "$START_PHASE" -le 5 ]; then
    if ! phase_trade_flow "$top300_symbols" "$latest_date" "$today"; then
      failed_phases+=("5:TradeFlow")
    fi
  else
    log "Skipping Phase 5 (starting from phase ${START_PHASE})"
  fi

  # Summary
  local end_time elapsed_min
  end_time=$(date +%s)
  elapsed_min=$(( (end_time - start_time) / 60 ))

  log ""
  log "╔═══════════════════════════════════════════════════════════╗"
  if [ ${#failed_phases[@]} -eq 0 ]; then
    log "║  ✅ ALL PHASES COMPLETED SUCCESSFULLY                   ║"
    save_status "all" "success" "All 5 phases completed in ${elapsed_min} minutes"
  else
    log "║  ⚠️  COMPLETED WITH FAILURES                            ║"
    log "║  Failed: ${failed_phases[*]}$(printf '%*s' $((39 - ${#failed_phases[*]})) '')║"
    save_status "${failed_phases[0]}" "partial" "Failed phases: ${failed_phases[*]} — ${elapsed_min} min"
  fi
  log "║  Duration: ${elapsed_min} minutes                                    ║"
  log "║  Log: ${LOG_FILE}"
  log "╚═══════════════════════════════════════════════════════════╝"

  if [ ${#failed_phases[@]} -gt 0 ]; then
    exit 1
  fi
}

main "$@"
