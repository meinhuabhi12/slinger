# PvP menus, queue, lobby and practice range: UI contract (UI 24)

This adds to PVP_UI.md. The UI stays a pure view: it reads these objects every frame and calls their hooks. Gameplay 57 (range) and 58 (matchmaking) own the data. Anything marked *optional* can be left out, and the UI then hides that piece.

## 1. Title menu (UI owns)
PLAY (one click = quick match, `G.lobby.quick()`), and a row beside it: Private room · 1v1 · 3v3 · 5v5 · Practice Range. Settings and Controls stay as they are.
- The backdrop is a slow camera flythrough of a PvP arena. The UI loads it by calling `game.loadBackdrop(mapId)` if gameplay provides it; otherwise it calls `loadLevel(ARENAS[mapId])` itself, with no `G.pvp` set. **Ask:** arenas must load with no match running and no player spawned. Please keep that path working, and say if it can't.

## 2. `G.lobby` (gameplay 58 owns it; `null` = not in queue or room)
```js
G.lobby = {
  state: 'queue' | 'room' | 'ready' | 'starting',
  // queue  = searching for a match          room  = in a private or formed room, waiting
  // ready  = a ready check is open           starting = countdown into the pick phase
  mode: '1v1' | '3v3' | '5v5' | 'quick',  // 'quick' while the matchmaker can still grow 1v1 -> 3v3 -> 5v5
  private: false,
  room: 'ABCD',                 // room code, when there is one
  inviteUrl: 'http://192.168.1.4:8787/?room=ABCD',  // the UI draws the link and a QR code from it
  queue: { inQueue: 5, elapsed: 12.4, estimate: 20 },  // players searching for this mode right now; seconds; estimate optional
  size: 6,                      // seats for the current mode (2 / 6 / 10)
  minToStart: 2,                // optional: seats needed before the host can start
  slots: [{ id, name, team: 'A' | 'B' | null, ready: false, host: false, ping: 38 }],  // ping optional
  me: 'p0',
  readyCheck: { timeLeft: 10, total: 10 },   // set while state === 'ready'
  countdown: 3.0,               // set while state === 'starting'
  maps: [{ id: 'vault', name: 'The Vault', votes: 2 }],  // optional: map vote; leave it out to show rotation
  myVote: 'vault', voteTimeLeft: 8,
  nextMap: 'foundry',           // rotation: shown when maps is absent
  rooms: [{ room: 'ABCD', mode: '3v3', count: 4, cap: 6, host: 'Kael' }],  // optional: LAN room list
  // hooks the UI calls:
  cancel() {},   // quick() / queue(mode) / create(mode) / join(code) live on G.lobbyApi, since G.lobby.queue is the data above
  create(mode) {}, join(room) {}, leave() {},
  ready(on) {}, vote(mapId) {}, switchTeam() {}, start() {},  // start = host only
};
```
- The UI never changes `G.lobby` itself. Calling a hook should update it (or set it) within a frame or two.
- Rematch / back to queue at the end of the match: `G.pvp.onRematch()`, `G.pvp.onQueue()` (new), and `G.pvp.onLeave()`.

## 3. Pick screen (agent select)
This uses the existing `G.pvp` pick fields. Role text and skill names come from themes.js (`THEMES`). Nothing new is needed unless gameplay wants per-skill preview clips. *Optional:* `THEMES[id].skills[slot].desc` (one line) and `.stats` ({dmg, cd}), shown on hover.

## 4. Practice range: `G.range` (gameplay 57 owns it; `null` = not in the range)
```js
G.range = {
  theme: 'vanguard',
  dps: 0, dpsPeak: 0,           // rolling 3 s DPS and the best so far
  dmg: 0, shots: 0, hits: 0, heads: 0,  // since the last reset; the UI derives accuracy and headshot %
  lastHit: { dmg, head, dist },  // optional: drives a floating number at the dummy
  targets: { mode: 'static' | 'moving' | 'strafe' },  // optional
  onReset() {}, onTheme(id) {}, onTargets(mode) {}, onExit() {},
};
```
- G.pvpUI.hit() still draws hit markers in the range.

## 5. First-time controls overlay (UI owns)
It shows once on the first match or range visit (`localStorage slinger_seenControls`). It shows keys on desktop and the touch button map on touch. It closes on any key, or by tapping.

## Demo
`?lobbydemo=queue|room|ready` and `?rangedemo=1` will run local mocks for screenshots, like `?pvpdemo`.

## Agreed additions (gameplay, 2026-12-14)
- `G.range.drill = { step 0-5, text, progress 0-1, done }`: the 90 s first-time drill (LMB, RMB, Q, F, then karma/serum at a small Tree). When done, the UI shows "Ready. Play now?", which calls `G.lobby.quick()`.
- `G.range.ttk = { last, best }`; `G.range.cooldowns: 'fast'|'real'` with `onCooldowns(mode)`; `G.range.queued` is true while queued from the range.
- `G.lobby.mode` also takes '2v2' and 'duelrot' (3 players = winner-stays Duel; 4 = 2v2; extras rotate). `G.lobby.bench = [ids]` lists who sits out this round.
- Host room settings: `G.lobby.settings = { mode: 'auto'|'1v1'|'2v2'|'3v3'|'5v5', map, rounds 3-7, karmaSpeed 0.5-1.5, tide, uneven: 'rotation'|'3v2' }`, set with the hook `setSettings(obj)`.
- The ready check lasts 10 s when a match forms. `G.pvp.queue = { inQueue }` is set during a match.
- `game.loadBackdrop(mapId)` (gameplay 57) loads an arena with no G.pvp and no player.

## As built in UI 24 (src/ui/lobby.js, src/ui/range.js, src/util/qr.js)
- **Queue entry lives on `G.lobbyApi`**, because `G.lobby` is null outside a queue or room: `{ quick(), queue(mode), create(mode), join(code), online }`. Set `online: false` when the socket is down, and the title's PLAY turns into Practice (offline). Without G.lobbyApi, the UI falls back to G.net quick join and draws the lobby from `G.net.roster`, so main-063 behaviour keeps working.
- Title: PLAY = `G.lobbyApi.quick()`, or `queue(mode)` if a Duel/Team/Battle chip is on. Private opens the room panel (create/join by code).
- Lobby screen: shown while `G.lobby.state` is room / ready / starting and no match or range is running. The queue pill shows over the title and the range while state is 'queue'. The ready check uses `ready(true)` from Accept.
- Practice: `G.game.enterRange()`. The drill's "Ready. Play now?" button (or Enter) calls `G.lobbyApi.quick()`; with no API it exits to the title.
- Match end: Back to queue appears when `G.pvp.onQueue` is a function. Optional `G.pvp.xp = { level, xp, need, gain, levelUp }` draws the XP bar (gameplay 60).
- `body.rng` (range on) hides the PvP score bar and kill feed.
- First-time controls overlay: once per browser (`saveData('seenControls')`), on the first live round or range visit.
- Demos: `?lobbydemo=queue|room|ready`, `?rangedemo=1` (with G.rangeUI.demo()), `?pvpdemo=3v3`.
