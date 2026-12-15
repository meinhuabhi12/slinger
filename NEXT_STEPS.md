# Slinger: where we are

Read `CLAUDE.md` first. Slinger is PvP only since main-063 (2026-12-14). The story-era handoff notes are in the
main-062 archive (`/mnt/project-files/archive/main-062-story/`).

## Build
```bash
npm install
npx esbuild src/main.js --bundle --format=iife --minify --outfile=dist/game.js && cp index.html dist/index.html
```
Release: `tools/release.sh` then `tools/rc.sh main-NNN` (smoke + perf; `RC_SOAK=1` adds the arena soak).

## Queue (director, 2026-12-14)
- Gameplay 57 practice range, 58 matchmaking (quick match per mode, LAN room list, party links, rematch, auto-balance),
  59 PvP polish (spawn protection, death recap, ult economy, Last Dose balance bot).
- UI 24: title and Play menus rebuilt for PvP (`ui/24-pvp-menus/PVP_UI_LOBBY.md`).

## Tests
- `tools/smoke.mjs`: title, Play panel, each arena (local mock match).
- Server-backed: `tools/tests/pvp-3v3.mjs`, `pvp-maps.mjs`, `lastdose.mjs`, `rejoin.mjs`, `net-budget.mjs`, `server-soak.mjs`.
- Headless WebGL runs at ~2 fps in SwiftShader: wait on `G.time`, not wall time.
