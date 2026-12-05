#!/usr/bin/env bash
# Builds the native messaging host.
#   ./build.sh          -> dist/aral-vpn-host.exe (Windows amd64)
#   ./build.sh linux    -> dist/aral-vpn-host (local testing)
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p dist

if [ "${1:-windows}" = "linux" ]; then
  go build -trimpath -ldflags "-s -w" -o dist/aral-vpn-host .
  echo "built native-host/dist/aral-vpn-host"
else
  GOOS=windows GOARCH=amd64 go build -trimpath -ldflags "-s -w -H windowsgui" -o dist/aral-vpn-host.exe .
  echo "built native-host/dist/aral-vpn-host.exe"
fi
