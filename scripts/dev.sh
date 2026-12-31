#!/usr/bin/env bash
# Runs the stack natively (no API/web containers): Postgres comes from Docker
# Compose, the Go API is built and started locally, and Bun serves the Hono app
# with a watching client build.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

API_PORT="${API_PORT:-8080}"
WEB_PORT="${WEB_PORT:-3000}"
DB_PORT="${DB_PORT:-55432}"
POSTGRES_USER="${POSTGRES_USER:-portsim}"
POSTGRES_PASSWORD="${POSTGRES_PASSWORD:-portsim}"
POSTGRES_DB="${POSTGRES_DB:-portsim}"
DATABASE_URL="${DATABASE_URL:-postgres://${POSTGRES_USER}:${POSTGRES_PASSWORD}@localhost:${DB_PORT}/${POSTGRES_DB}?sslmode=disable}"

for port in "$API_PORT" "$WEB_PORT"; do
  if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "Port $port is already in use. Stop the running stack first (for example: make docker-down)." >&2
    exit 1
  fi
done

echo "Starting Postgres container..."
docker compose up -d db >/dev/null

ready=0
for _ in $(seq 1 40); do
  if docker compose exec -T db sh -c 'pg_isready -U "$POSTGRES_USER" -d "$POSTGRES_DB"' >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
if [ "$ready" -ne 1 ]; then
  echo "Postgres did not become ready. Check 'docker compose logs db'." >&2
  exit 1
fi

TMP_DIR="$ROOT/.tmp"
BIN="$TMP_DIR/portsim-api"
PIDS_FILE="$TMP_DIR/dev-pids"
mkdir -p "$TMP_DIR"
rm -f "$PIDS_FILE"
echo "Building Go API..."
(cd services/api && go build -o "$BIN" ./cmd/api)

API_PID=""
BUILD_PID=""
WEB_PID=""

cleanup() {
  trap - INT TERM EXIT
  for pid in "$WEB_PID" "$BUILD_PID" "$API_PID"; do
    if [ -n "$pid" ]; then kill "$pid" >/dev/null 2>&1 || true; fi
  done
  rm -f "$PIDS_FILE"
  wait >/dev/null 2>&1 || true
}
trap cleanup INT TERM EXIT

echo "Starting API on :$API_PORT (first start seeds demo data)..."
DATABASE_URL="$DATABASE_URL" PORT="$API_PORT" SEED_DEMO="${SEED_DEMO:-true}" "$BIN" &
API_PID=$!
printf '%s\n' "$API_PID" >> "$PIDS_FILE"

healthy=0
for _ in $(seq 1 300); do
  if curl -fsS "http://localhost:${API_PORT}/health" >/dev/null 2>&1; then
    healthy=1
    break
  fi
  if ! kill -0 "$API_PID" >/dev/null 2>&1; then
    echo "The API process exited during startup." >&2
    wait "$API_PID" || true
    exit 1
  fi
  sleep 1
done
if [ "$healthy" -ne 1 ]; then
  echo "The API did not become healthy within 5 minutes. Check its log output above." >&2
  exit 1
fi

echo "Building web client..."
(cd apps/web && bun run build >/dev/null)
(cd apps/web && exec bun run build:watch) &
BUILD_PID=$!
printf '%s\n' "$BUILD_PID" >> "$PIDS_FILE"

echo "Starting Hono server on :${WEB_PORT}..."
(cd apps/web && API_URL="http://localhost:${API_PORT}" PORT="$WEB_PORT" exec bun server/index.ts) &
WEB_PID=$!
printf '%s\n' "$WEB_PID" >> "$PIDS_FILE"

echo
echo "  Portsim (native dev) -> http://localhost:${WEB_PORT}"
echo "  API                   -> http://localhost:${API_PORT}"
echo "  Web client changes rebuild automatically; refresh the browser to see them."
echo "  Press Ctrl+C to stop."
echo

wait "$WEB_PID"
