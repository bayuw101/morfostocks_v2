#!/usr/bin/env bash
#
# scripts/cron-collect.sh — Cron wrapper for scheduled-collect.sh
#
# Handles:
#   - Starting Next.js dev server if not running
#   - Ensuring Docker infra is up
#   - Running the collection
#   - Stopping dev server if we started it
#
# Crontab example (run daily at 18:30 WIB = 11:30 UTC):
#   30 11 * * 1-5 /home/bayw/Documents/Morfosis/morfostocks/scripts/cron-collect.sh
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_ROOT"

LOG_DIR="$PROJECT_ROOT/logs"
mkdir -p "$LOG_DIR"
CRON_LOG="$LOG_DIR/cron-wrapper-$(date +%Y-%m-%d).log"

log() {
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$CRON_LOG"
  echo "$*"
}

# ── Track what we started ───────────────────────────────
STARTED_DOCKER=false
STARTED_APP=false

cleanup() {
  if $STARTED_APP; then
    log "Stopping Next.js dev server we started..."
    # Find and kill the dev server process
    local pid
    pid=$(lsof -ti:1314 2>/dev/null) || true
    if [ -n "$pid" ]; then
      kill "$pid" 2>/dev/null || true
      sleep 2
      kill -9 "$pid" 2>/dev/null || true
    fi
    log "Dev server stopped"
  fi
  # Don't stop Docker — it should stay running for other things
}

trap cleanup EXIT

# ── Ensure Docker infra is running ──────────────────────
if ! docker ps --format '{{.Names}}' 2>/dev/null | grep -q "morfostocks-v2-postgres"; then
  log "Starting Docker infrastructure..."
  docker compose -f docker-compose.yml up -d 2>/dev/null
  STARTED_DOCKER=true
  log "Waiting 15s for services to be ready..."
  sleep 15
else
  log "Docker infrastructure already running"
fi

# ── Ensure Next.js app is running ───────────────────────
if ! curl -sf "http://localhost:1314" > /dev/null 2>&1; then
  log "Starting Next.js dev server..."
  nohup npm run dev > "$LOG_DIR/dev-server-$(date +%Y-%m-%d).log" 2>&1 &
  STARTED_APP=true
  log "Waiting 30s for dev server to be ready..."
  sleep 30

  # Verify it's up
  if ! curl -sf "http://localhost:1314" > /dev/null 2>&1; then
    log "ERROR: Failed to start Next.js dev server"
    exit 1
  fi
  log "Dev server is ready"
else
  log "Next.js app already running"
fi

# ── Run the collection ──────────────────────────────────
log "Starting scheduled collection..."
"$SCRIPT_DIR/scheduled-collect.sh" 2>&1 | tee -a "$CRON_LOG"
exit_code=${PIPESTATUS[0]}

if [ "$exit_code" -eq 0 ]; then
  log "Collection completed successfully"
else
  log "Collection finished with exit code ${exit_code}"
fi

exit "$exit_code"
