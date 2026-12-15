#!/bin/bash
# Release candidate: copy the newest main build into /mnt/project-files/release/ and append a smoke run.
# Run after tools/release.sh.  Usage: tools/rc.sh main-NNN
set -e
cd "$(dirname "$0")/.."
R=/mnt/project-files/release
mkdir -p "$R/store-art"
cp dist/slinger.html "$R/slinger.html"
cp /mnt/project-files/main/slinger-server.zip "$R/slinger-server.zip"
cp tools/release-kit/README-SERVER.md "$R/README-SERVER.md"
cp -r /mnt/project-files/director/store-art/v3/. "$R/store-art/" 2>/dev/null || true
SMOKE_OUT="$R/SMOKE.md" node tools/smoke.mjs dist "${1:-main}" | tail -12
PERF_AFTER_SMOKE=1 PERF_DIR="$R" node tools/perf.mjs dist "${1:-main}" | sed -n "/^## /,/^Page errors/p" | grep "⚠\|Worse\|##" || true
# optional 8-minute soak (gameplay 44): RC_SOAK=1 tools/rc.sh main-NNN -> release/SOAK.md
if [ -n "$RC_SOAK" ]; then OUT="$R/SOAK.md" node tools/tests/soak.mjs dist | tail -3 || true; fi
echo "$1" > "$R/VERSION"
echo rc-done
