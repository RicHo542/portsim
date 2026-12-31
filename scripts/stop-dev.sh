#!/usr/bin/env bash
# Stops the native dev stack started by `make dev` / scripts/dev.sh:
# API binary, web build watcher, Hono server and the Compose Postgres service.
# Also finds leftover/orphaned dev processes that belong to this checkout.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

PIDS_FILE="$ROOT/.tmp/dev-pids"
SEEN_PIDS=""

cwd_of() {
  local pid="$1"
  if [ -L "/proc/${pid}/cwd" ]; then
    readlink "/proc/${pid}/cwd" 2>/dev/null || true
  else
    lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -n 1
  fi
}

is_dev_process() {
  local pid="$1" cmd cwd
  cmd="$(ps -o command= -p "$pid" 2>/dev/null | sed 's/^ *//')"
  [ -n "$cmd" ] || return 1
  cwd="$(cwd_of "$pid")"
  case "$cwd" in
    "$ROOT" | "$ROOT"/*) ;;
    *) return 1 ;;
  esac
  case "$cmd" in
    *"scripts/dev.sh"* | *".tmp/portsim-api"* | *"bun server/index.ts"* | *"bun run build.ts --watch"* | *"bun run build:watch"*)
      return 0
      ;;
  esac
  return 1
}

add_pid() {
  local pid="$1"
  case "$pid" in '' | *[!0-9]*) return 0 ;; esac
  case " $SEEN_PIDS " in *" $pid "*) return 0 ;; esac
  SEEN_PIDS="$SEEN_PIDS $pid"
}

add_descendants() {
  local parent="$1" child
  for child in $(pgrep -P "$parent" 2>/dev/null || true); do
    add_pid "$child"
    add_descendants "$child"
  done
}

# Prefer the PIDs recorded by dev.sh (validated so stale/reused PIDs are ignored).
if [ -f "$PIDS_FILE" ]; then
  while IFS= read -r pid; do
    pid="$(printf '%s' "$pid" | tr -d '[:space:]')"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null && is_dev_process "$pid"; then
      add_pid "$pid"
      add_descendants "$pid"
    fi
  done < "$PIDS_FILE"
fi

# Discover any leftovers (including orphans from older runs).
while IFS= read -r line; do
  line="$(printf '%s' "$line" | sed 's/^ *//')"
  pid="${line%%[[:space:]]*}"
  [ -n "$pid" ] || continue
  [ "$pid" = "$$" ] && continue
  if is_dev_process "$pid"; then
    add_pid "$pid"
    add_descendants "$pid"
  fi
done < <(ps -eo pid=,command=)

if [ -n "${SEEN_PIDS// /}" ]; then
  echo "Stopping native dev processes:"
  for pid in $SEEN_PIDS; do
    cmd="$(ps -o command= -p "$pid" 2>/dev/null | sed 's/^ *//' || true)"
    [ -n "$cmd" ] || continue
    echo "  $pid  $cmd"
    kill -TERM "$pid" >/dev/null 2>&1 || true
  done
  # Give processes a moment to exit gracefully, then force any stragglers.
  for _ in $(seq 1 25); do
    remaining=""
    for pid in $SEEN_PIDS; do
      if kill -0 "$pid" 2>/dev/null; then remaining="$remaining $pid"; fi
    done
    [ -n "${remaining// /}" ] || break
    sleep 0.2
  done
  for pid in $SEEN_PIDS; do
    if kill -0 "$pid" 2>/dev/null; then
      kill -KILL "$pid" >/dev/null 2>&1 || true
    fi
  done
  echo "Native dev processes stopped."
else
  echo "No native dev processes found for this checkout."
fi

rm -f "$PIDS_FILE"

if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  if docker compose ps --status running --services 2>/dev/null | grep -qx 'db'; then
    docker compose stop db >/dev/null
    echo "Stopped Postgres container (data volume kept)."
  else
    echo "Postgres container is not running."
  fi
else
  echo "Docker is not available; skipped stopping the Postgres container."
fi
