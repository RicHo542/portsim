#!/usr/bin/env bash
# Launcher for Portsim on Linux.
# Builds images only when missing, then opens the app.
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT" || exit 1

pause_on_error() {
  if [ -t 0 ] && [ -t 1 ]; then
    echo
    read -r -p "Press Return to close..." _
  fi
}

fail() {
  echo
  echo "ERROR: $*" >&2
  pause_on_error
  exit 1
}

echo "Portsim launcher"
echo "----------------"

if ! command -v docker >/dev/null 2>&1; then
  fail "Docker is not installed or not available. Install Docker Engine with the Compose plugin (https://docs.docker.com/engine/install/) and try again."
fi

if ! docker compose version >/dev/null 2>&1; then
  fail "Docker Compose is not available. Install the Docker Compose plugin and try again."
fi

if ! docker info >/dev/null 2>&1; then
  fail "The Docker daemon is not running or this user cannot access it. Start Docker (for example: sudo systemctl start docker), make sure your user is in the docker group, then try again."
fi

NEED_BUILD=0
if [ "${PORTSIM_REBUILD:-}" = "1" ] || [ "${1:-}" = "--rebuild" ]; then
  NEED_BUILD=1
else
  if ! docker image inspect portsim-api >/dev/null 2>&1; then NEED_BUILD=1; fi
  if ! docker image inspect portsim-web >/dev/null 2>&1; then NEED_BUILD=1; fi
fi

if [ "$NEED_BUILD" -eq 1 ]; then
  echo "Building Portsim images (the first start can take a few minutes)..."
  docker compose up -d --build || fail "Could not build or start Portsim. Run 'docker compose logs' in this folder for details."
else
  echo "Starting Portsim with the existing local images..."
  docker compose up -d || fail "Could not start Portsim. Run 'docker compose logs' in this folder for details."
fi

WEB_PORT="${WEB_PORT:-}"
if [ -z "$WEB_PORT" ] && [ -f ".env" ]; then
  WEB_PORT="$(grep -E '^WEB_PORT=' .env | tail -n 1 | cut -d= -f2- | tr -d '[:space:]"')"
fi
WEB_PORT="${WEB_PORT:-3000}"
URL="http://localhost:${WEB_PORT}"

echo "Waiting for $URL ..."
if command -v curl >/dev/null 2>&1; then
  waited=0
  ready=0
  while [ "$waited" -lt 180 ]; do
    if curl -fsS -o /dev/null "$URL" 2>/dev/null; then
      ready=1
      break
    fi
    sleep 1
    waited=$((waited + 1))
  done
  if [ "$ready" -ne 1 ]; then
    docker compose ps || true
    fail "Portsim did not become ready within 3 minutes. Check the container status above and run 'docker compose logs' in this folder for details."
  fi
else
  sleep 5
fi

echo "Portsim is ready: $URL"
if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL" >/dev/null 2>&1 &
else
  echo "Open $URL in your browser."
fi
echo
echo "To stop Portsim later, run 'docker compose down' in this folder (your data is kept)."
