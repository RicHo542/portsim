#!/bin/bash
# Double-click launcher for Portsim on macOS.
# Starts Docker Desktop if needed, builds images only when missing, then opens the app.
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
  fail "Docker is not installed or not available. Install Docker Desktop for Mac from https://www.docker.com/products/docker-desktop/ and try again."
fi

if ! docker compose version >/dev/null 2>&1; then
  fail "Docker Compose is not available. Open Docker Desktop once, make sure it is up to date, then try again."
fi

if ! docker info >/dev/null 2>&1; then
  if [ -d "/Applications/Docker.app" ]; then
    echo "Docker is not running yet. Starting Docker Desktop..."
    open -a Docker >/dev/null 2>&1 || true
  else
    fail "Docker Desktop is not running and /Applications/Docker.app was not found. Start Docker Desktop and try again."
  fi
  echo "Waiting for Docker to become ready..."
  waited=0
  while ! docker info >/dev/null 2>&1; do
    if [ "$waited" -ge 120 ]; then
      fail "Docker did not become ready within 2 minutes. Open Docker Desktop, wait until it says Running, then try again."
    fi
    sleep 2
    waited=$((waited + 2))
  done
  echo "Docker is ready."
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
open "$URL" >/dev/null 2>&1 || echo "Open $URL in your browser."
echo
echo "You can close this window. To stop Portsim later, run 'docker compose down' in this folder (your data is kept)."
