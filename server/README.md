# Slinger PvP server (run it on your own computer)

1. Install Node.js 18 or newer from https://nodejs.org (the LTS button).
2. Open a terminal in this `server` folder and run:
   ```
   npm install
   npm start
   ```
3. The terminal prints the links. Open the "On this computer" link yourself, and send the
   "Friends on your Wi-Fi" link to friends on the same network. Ways to get a room:
   - **Play** on the title (or `?quick=1&pvp=3v3`) quick-matches into a public room of that mode.
   - `?create=1&pvp=1v1` makes a private room with a fresh 4-letter code.
   - `?room=ABCD` joins the room with that code (it keeps the room's own mode).
   Add `&name=You` to set your name (it is remembered).
4. A match starts when both teams are full. After it, the group stays in the room for a rematch on the next map.

Notes
- Friends must be on the same Wi-Fi/LAN for now. Your computer's firewall may ask to allow
  Node.js: allow it on private networks.
- The server serves `public/slinger.html` (or `../dist/slinger.html` from a source build).
- Story mode and co-op were removed in main-063 (archived in main-062).

## PvP (v1)
Open `http://localhost:8787/?pvp=1v1&room=CODE&name=X` on two machines (same CODE). The match starts when both sides are full.
Server-authoritative hits: the client sends the ray plus its view time, and the server rewinds every player up to 200 ms, tests head/body/leg hitboxes, and blocks shots through walls from `maps/crucible.json`. Numbers are in `pvp-tuning.json` (the client imports the same file).
Rounds: 15 s role pick, 3 s freeze, 100 s live, elimination win. 1v1 is first to 5, 3v3 first to 7, sides swap at half. A player who leaves forfeits.

### PvP v2 (gameplay 28)
- Picks: the server enforces the team role limit (1v1 any, 3v3 one of each, 5v5 two of each), hides enemy picks until the round starts, and picks a random allowed role at timeout.
- Q/F skills are tested and applied by the server, with no stuns (control is slows):
  - Flame Dash leaves a burning trail.
  - Static Beacon reveals enemies within 14 m for 8 s, and they take +15% damage.
  - Ice Wall blocks shots for 6 s.
  - Mender's Q is a heal pulse.
  - Inferno, Tempest, Whiteout and Rainfall are the ultimates.
- Ultimates charge 1 point per kill and 1 per round. They cost 4 in 1v1, 5 in 3v3 and 6 in 5v5.
- Movement check: a reported position faster than sprint×1.3 (plus the dash), outside the arena, or off the spawn during the freeze is refused, and the client snaps back (`pvfix`).
- Rematch: when every player presses Rematch on the match screen, a new match starts in the same room.
- Test: `PVP_PICK_S=60 node index.js`, then `node tools/tests/pvp-3v3.mjs` (6 headless clients).

### PvP maps (gameplay 30)
- There are four maps in `maps/`, made by `tools/maps/gen.py` and checked by `tools/maps/check.py`. Every map is point-symmetric, all spawns are reachable, and no spawn can see an enemy spawn.
  - The Crucible: 1v1 and 3v3.
  - The Cistern: 1v1 and 3v3.
  - The Vault: 3v3 and 5v5.
  - The Foundry: 3v3 and 5v5.
- Each room shuffles the maps for its mode and plays the next one on every rematch. `?map=ID` on the first join or create puts that map first.
- Test-only environment flags:
  - `PVP_PICK_S=60` gives a longer pick phase.
  - `PVP_ANY_MAP=1` allows any map in any mode.
  - `PVP_NO_MOVECHECK=1` lets scripts place players.
- Tests: `tools/tests/pvp-maps.mjs` (a duel on every map) and `tools/tests/pvp-3v3.mjs`.

### Matchmaking (gameplay 58)
- On boot the page sends `hello` (no room) and keeps the socket for the menus. The page this server serves is marked
  (`window.SLINGER_SERVER`), so the same file opened elsewhere stays offline.
- Quick queue (`queue` / `unqueue`): one FIFO queue; the forming match follows the LAN size table (mm.js `modeFor`):
  2 = 1v1, 3 = Duel rotation (winner stays, first to 5 duel wins), 4-5 = Last Dose 2v2 (Tide x0.8), 6-9 = 3v3, 10 = 5v5.
  When arrivals upgrade the forming size, everyone waiting gets `qup` {from, to, added}. Then a ready check (`READY_S`,
  default 10 s); no-shows are dropped, the rest go back to the front of the queue if too few remain.
- Extras sit on the bench and rotate in each round (the longest-sitting player swaps with the one who played longest).
  A leaver's seat goes to the bench before anyone forfeits.
- Teams: mm.js `balance` keeps parties on one team and splits by rating (Elo, per name, `mmr.json`; `MMR_FILE=off`).
- Parties (`party` {op: create|join|leave}): up to 5, `?party=CODE` links, only the leader queues, the leader's
  private room brings the party along.
- Auto rooms (`join` {create, auto}): the host's `settings` {mode, map, rounds, karmaSpeed, tide, listed} and `start`
  (countdown `COUNTDOWN_S`). Fixed rooms (`?pvp=MODE&room=CODE`) still start when full.
- `requeue` after a match (refused while it is live), `leaveRoom` keeps the socket. `qinfo` every 2 s to everyone
  (queue size, forming mode, room list); `/rooms` lists the same over HTTP. Each player gets `lobby` {l} when their view changes.
- Tests: `tools/tests/queue.mjs` (server only), `tools/tests/lobby.mjs` (two browsers + the UI contract).

## Bots
Bots (server/bots.js) fill empty seats: a lone queued player gets a Duel vs a bot, odd headcounts (3, 5, 7, 9) are topped up
so nobody sits out, and the Modes page has **PLAY VS BOTS** (1v1 / 3v3 / 5v5, starts at once). Bot matches do not change
ratings. `BOTS=off` disables them; `BOT_AIM` (rad, default 0.05) and `BOT_REACT` (s, default 0.35) set the difficulty.
Test: `node tools/tests/bots.mjs` (needs `cd server && npm install`).
