#!/bin/bash
set -e

cd "$(dirname "$0")"

if ! command -v node &>/dev/null; then
  echo "Error: Node.js is not installed."
  echo "Install from https://nodejs.org"
  exit 1
fi

PORT=8765

# Kill existing process on the port
PID=$(lsof -ti:$PORT 2>/dev/null || true)
if [ -n "$PID" ]; then
  echo "Stopping existing server (PID: $PID)..."
  kill $PID 2>/dev/null || true
  sleep 0.5
fi

echo "Starting Voice to Claude server..."
echo ""
exec node server.mjs
