# PvP UI hooks (ui/10-pvp-ui)

`src/ui/pvp.js` is a pure view. It reads `G.pvp` every frame, draws the PvP overlays, and calls hooks on that object. Netcode and rules own `G.pvp`. Set it to `null` to hide everything again.

Try it with `?pvpdemo=1v1`, `?pvpdemo=3v3` or `?pvpdemo=5v5`, or run `G.pvpUI.demo('3v3')` in the console. The demo is a local mock match: bots pick roles and trade kills on a timer. Real play doesn't use it.

## State contract: `G.pvp`
```js
G.pvp = {
  mode: '1v1' | '3v3' | '5v5',
  phase: 'pick' | 'live' | 'round' | 'match', // altar pick, round in play, end-of-round card, final screen
  map: 'The Vault',
  round: 1,            // current round, 1-based
  target: 7,           // rounds to win (defaults: 1v1 = 5, otherwise 7)
  timeLeft: 15,        // seconds left in the current phase: pick timer / round clock / countdown to next round
  pickTime: 15,        // full pick duration, used for the timer ring
  score: { A: 0, B: 0 },
  myTeam: 'A', me: 'p0',  // the local player; their team is always drawn on the left in blue
  players: [{ id, name, team: 'A'|'B', theme: null|'vanguard'|'conductor'|'warden'|'mender',
              locked: false, alive: true, k: 0, d: 0, a: 0 }],
  feed: [{ id, killer, victim, theme, slot: 'lmb'|'rmb'|'q'|'f', head: false }], // append only; each entry shows for 6 s
  roundWinner: 'A', roundReason: 'elim' | 'time',  // set for phase 'round'
  winner: 'A',                                    // set for phase 'match'
  ult: 0, ultMax: 5,   // optional: ult points; the bottom-centre meter shows one pip per point and glows when full
  freeze: 0,           // optional: seconds of pre-round lock while phase is 'live' (clock shows 'Get ready')
  // hooks the UI calls (all optional):
  onPick(themeId) {},  // the local player highlighted a role (not final)
  onLock(themeId) {},  // the local player locked in; send it to the server
  onRematch() {}, onLeave() {},  // buttons on the match screen
};
```
- **Team lock rules** (`themeLimit(mode)`): 1v1 allows any role, 3v3 allows one of each role per team, and 5v5 allows up to two of a role. Only **locked** teammates block a role. Enemy picks are never shown. The UI sets `me.locked` and `me.theme` locally for instant feedback. The server should still check the pick and overwrite `players` if it was invalid. When time runs out, the server should pick a random allowed role.
- **Pointer lock**: the `pick` and `match` phases release the mouse so the player can click. `G.pvpUI.wantsCursor` stops `main.js` from pausing when that happens. Locking in grabs the mouse back, because the click or Enter counts as a user gesture.
- `body.pvp` hides the story hit marker (`#hitmarker`, so use `G.pvpUI.hit`) and story-only HUD while `G.pvp` is set: objective, waypoint, location card, minimap, compass, squad bars, altar and wait cards, boss bar, subtitles and hints. Life, mana, skills and the crosshair stay.

## Game to UI calls
- `G.pvpUI.hit({ dmg, head, kill })`: call this **only on server confirmation**. It shows a white X for body hits, or a gold X with a diamond for headshots, plus a floating damage number and sound (`pvpHit` / `pvpHead` / `pvpKill`, registered on `G.audio`).
- `G.pvpUI.banner(title, sub)`: for one-off banners like "Sides swap". "Round N" and "Match point" banners play on their own when `phase` changes to `live`.
- Tab shows the live scoreboard.

## Menu
"Play online" gets a row of mode tabs: Story squad, Duel 1v1, Team 3v3 and Battle 5v5. The row only appears once `game.startPvp(mode)` exists, or with `?pvpdemo`. For PvP:
- Quick join is hidden, because v1 is private rooms only.
- `G.net.join({ create:true, name, mode })` and `G.net.join({ room, name, mode })` get the extra `mode` field.
- The room count shows N/2, N/6 or N/10.
- "Enter the arena" calls `game.startPvp(mode)`.

## Last Dose (3v3 / 5v5 objective mode, gameplay 49)

The HUD side (src/ui/karma.js, UI 22) is documented in KARMA_UI.md. It turns on when `G.pvp.rules === 'lastdose'` (PvP) or when `G.player.karma` is set (story, gameplay 50).

1v1 stays Duel. In 3v3 and 5v5, `G.pvp.rules === 'lastdose'` and these extra fields are set. All of them come from the server and are read-only for the UI.
```js
G.pvp = {
  ...,                       // everything above still applies
  rules: 'duel' | 'lastdose',
  target: 3,                 // rounds to win (Last Dose: 3 in both 3v3 and 5v5, sides swap after round 2)
  roundTime: 300,            // Last Dose round length cap (s); timeLeft counts it down while phase 'live'
  roundReason: 'elim' | 'time' | 'draw',  // 'draw' = the last players of both teams went down together, no point
  // ---- me ----
  karma: 0,                  // 0-100; at 100 I turn (out for the round)
  karmaRate: 0.5,            // my current Karma change per second (+ rising, - cleansing at the Tree, 0 while immune)
  serums: 2, serumMax: 3,    // serums I carry
  immuneT: 0,                // s of kill immunity left (Karma frozen, gold shimmer); 0 = none. immuneMax: 6
  injectT: 0,                // s of serum inject left (1.2 s total, injectMax), 0 = not injecting
  inTide: false,             // I'm standing in the Karma Tide (+5/s)
  turned: false,             // I turned this round (spectating); alive is false too
  // ---- world ----
  tide: { r: 999, next: 120, nextR: 999, t: 0 },
     // r: safe radius (m) around the map centre right now (999 = no tide yet). Outside r is tide.
     // next: s until the next ring move starts, nextR: the radius it moves to (telegraph 10 s before: show warning)
  tree: { x: 0, z: 0, r: 6, holder: null | 'A' | 'B' | 'contested' },
     // the sapling safe zone: cleanses Karma -3/s and heals +4/s only while ONE team alone is inside
  vials: [{ id, x, y, z }],  // dropped serums anyone can pick up (walk over them)
  players: [{ ..., karma, serums, turned }],  // karma/serums only for my team (enemies: null); turned for everyone
  // end of round / match
  stats: [{ id, name, team, k, a, d, serumsTaken, turned, dmg }],  // personal scoreboard; MVP = most k, ties by dmg
  mvp: 'p3',
};
```
**Game to UI calls (Last Dose)**
- `G.pvpUI.turn()`: I just turned (play the purple screen and collapse; the game plays the hand animation).
- `G.pvpUI.banner('Karma Tide', 'The safe ring shrinks in 10 s')`: the game calls this at each telegraph.
- `G.pvp.onInject()`: hook the UI may call from a touch serum button. Desktop is the G key, handled by the game.
- The feed gets `{ killer: null, victim, cause: 'turned' }` entries for turned players.
