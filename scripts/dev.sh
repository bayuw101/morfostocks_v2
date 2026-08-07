#!/usr/bin/env bash
#
# scripts/dev.sh — Start platform services + Next.js dev server
#
# Usage:
#   ./scripts/dev.sh              # start infra + dev server
#   ./scripts/dev.sh --infra-only # start infra only (no Next.js)
#   ./scripts/dev.sh --no-infra   # start Next.js only (infra must be running)
#   ./scripts/dev.sh --stop       # stop all platform services
#   ./scripts/dev.sh --status     # check service health
#
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_ROOT"

# ── Colors ──────────────────────────────────────────────
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[0;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m'

info()  { echo -e "${CYAN}▸${NC} $*"; }
ok()    { echo -e "${GREEN}✓${NC} $*"; }
warn()  { echo -e "${YELLOW}⚠${NC} $*"; }
fail()  { echo -e "${RED}✗${NC} $*"; }

# ── Docker Compose helper ───────────────────────────────
dc() { docker compose -f docker-compose.yml "$@"; }

# ── Commands ────────────────────────────────────────────

cmd_stop() {
  info "Stopping platform services..."
  dc down --remove-orphans 2>/dev/null && ok "Services stopped" || warn "Nothing to stop"
}

cmd_status() {
  echo ""
  info "Service health:"
  dc ps --format "table {{.Name}}\t{{.Status}}\t{{.Ports}}" 2>/dev/null || warn "Could not reach Docker"
  echo ""
}

wait_for_service() {
  local name="$1" port="$2" max_wait="${3:-60}"
  local elapsed=0
  while ! nc -z localhost "$port" 2>/dev/null; do
    sleep 1
    elapsed=$((elapsed + 1))
    if [ "$elapsed" -ge "$max_wait" ]; then
      fail "$name not ready after ${max_wait}s"
      return 1
    fi
  done
  ok "$name ready (port $port)"
}

cmd_start_infra() {
  info "Starting platform services..."
  dc up -d --remove-orphans

  echo ""
  info "Waiting for services to be healthy..."

  # Postgres (5433 from .env)
  local pg_port="${POSTGRES_PORT:-5433}"
  wait_for_service "Postgres" "$pg_port" 60

  # ClickHouse (8123)
  local ch_port="${CLICKHOUSE_HTTP_PORT:-8123}"
  wait_for_service "ClickHouse" "$ch_port" 60

  # Redis (6380 from .env)
  local redis_port="${REDIS_PORT:-6380}"
  wait_for_service "Redis" "$redis_port" 30

  echo ""
  ok "All platform services are running"
}

cmd_start_dev() {
  # Check node version
  local node_version
  node_version=$(node -v 2>/dev/null | sed 's/v//' | cut -d. -f1)
  if [ -n "$node_version" ] && [ "$node_version" -lt 22 ]; then
    warn "Node $node_version detected — project requires >= 22"
  fi

  # Check node_modules
  if [ ! -d "node_modules" ]; then
    warn "node_modules not found — running npm install..."
    npm install
  fi

  echo ""
  info "Starting Next.js dev server on port 1314..."
  echo -e "${BOLD}  → http://localhost:1314${NC}"
  echo ""
  npm run dev
}

cmd_start_all() {
  cmd_start_infra
  echo ""
  cmd_start_dev
}

# ── Main ────────────────────────────────────────────────

case "${1:-}" in
  --stop|-s)       cmd_stop ;;
  --status|-t)     cmd_status ;;
  --infra-only|-i) cmd_start_infra ;;
  --no-infra|-n)   cmd_start_dev ;;
  --help|-h)
    echo "Usage: $0 [option]"
    echo ""
    echo "Options:"
    echo "  (none)        Start infra + dev server"
    echo "  --infra-only  Start Docker services only"
    echo "  --no-infra    Start Next.js only (infra must be up)"
    echo "  --stop        Stop all platform services"
    echo "  --status      Show service health"
    echo "  --help        Show this help"
    ;;
  *)  cmd_start_all ;;
esac
