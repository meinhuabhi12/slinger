# Slinger main build changelog
Newest first. Every thread's finished work is merged here; the current build is always
/mnt/project-files/main/slinger.html and /mnt/project-files/main/slinger-source.zip.

## 2026-12-17 · main-089
- Blender maps only: the seven hand-coded maps (Crucible, Vault, Foundry, Cistern, Cinderworks, Glasswater, Rime) and tools/maps/gen.py
  are gone; the Crucible (Lava) stays. Maps screen is grouped Duel 1v1 / Last Dose 3v3 / 5v5. Defaults now: title backdrops are the
  Blender maps, practice range = Reliquary Bridge, fallback map = Crucible (Lava).
- Bright fantasy skies per map (no stars, soft fog), bloom threshold up (blinding glow fixed), map lights 16 -> 7, glow capped,
  metals matte, glass is a cheap alpha pane. Map palettes lightened to the reference art (slate floors, ivory, brass, teal water).
  Server changed (map list). Old tests in tools/tests still name the removed maps as defaults.

## 2026-12-17 · main-088
- Eight Blender maps playable (tools/blender/export_map.py turns each script into server/maps/<id>.json + src/levels/glb/<id>.js):
  1v1 Reliquary Bridge, Cryo-Spire Deck; 3v3 Halcyon Atrium, The Sluiceway, Aegis Kiln; 5v5 Sanctum Concourse, Ossuary Spire,
  Helios Relay. Collision = box parts + 0.25 m voxel boxes (point-symmetric); visuals = gzip+base64 glb (+~430 KB). Sluiceway,
  Ossuary Spire and Helios Relay got a tall spawn screen (spawn sightlines 6/14/12 -> 0). check.py knows raised spawns and `sightAllow`.
  Server changed (new maps): the laptop needs the new server files.

## 2026-12-14 · main-087
- Gameplay 68b-telemetry-test (tools/tests/telemetry.mjs only): 6 min default run, needs 1+ Last Dose row, Tree-claim check only
  with 3+ Last Dose rows. Test-only; game and server identical to main-086 (preview not republished).

## 2026-12-14 · main-086
- Gameplay 68-playtest-telemetry (new server/telemetry.js; server/index.js, pvp.js, package.json; release.sh ships telemetry.js and
  keeps matches.csv out of the source zip; README-SERVER.md; new tools/tests/telemetry.mjs): the host writes one row per round to
  server/matches.csv on the laptop (TELEMETRY=off disables it); `npm run report` prints the summary. Client unchanged.
  **Server changed: hosts need the new zip.**
- UI 39-ring-claim-hud (src/ui/pvp.js, src/ui/karma.js): duel ring timer chip, "Claim the Tree: +1 ult" chip + pulsing minimap ring,
  "Caught by the ring" recap and ring kill-feed line.
- Tested: telemetry (rerun alone; first run under load got too few Last Dose rows), duel-ring, tree-claim, lastdose, polish PASS;
  esbuild no warnings; rc smoke + perf + soak.

## 2026-12-14 · main-085
- Gameplay 66-duel-ring + 67-tree-claim (server/pvp.js, pvp-tuning.json, src/pvp/pvp.js, src/pvp/range.js, new src/pvp/ring.js,
  src/engine/audio.js; tests pvp-bot.mjs, new duel-ring.mjs, tree-claim.mjs): Duel gets a closing ring late in the round so
  stalled 1v1s resolve (bot duels ending on the timer 71% -> 0%); Last Dose adds an early Tree claim at the central sapling.
  **Server changed: hosts need the new zip.**
- Tested: duel-ring, tree-claim, lastdose, polish, range PASS; esbuild no warnings; rc smoke + perf + soak.

## 2026-12-14 · main-084
- Gameplay 65b-net-smooth (server/index.js, pvp-tuning.json, src/net/net.js, src/pvp/pvp.js, new tools/tests/net-smooth.mjs):
  remote players are drawn from a timestamped 100 ms interpolation buffer, and viewTime() matches it; the server stamps
  every snap and sends each player's position age; rewindCapMs 200 -> 350. At 150 ms ping, the gap between the drawn
  enemy and the server hitbox goes 0.58 -> 0.01 m median (0.98 -> 0.03 m p95). +1.3 KB/s per client in 5v5.
  **Server changed: hosts need the new zip.**
- Tested: net-smooth (gap median 0.02 m), polish, lastdose, spectate, queue, rejoin PASS; rc smoke + perf + soak.

## 2026-12-14 · main-083
- Gameplay 64b-foundry-sun (arenas.js, map-fairness.mjs MAPS filter): Foundry's sun stands higher (69 degrees, was 52), with the
  same colour and strength; side contrast 0.62 -> 0.87.
- Tested: rc smoke + perf.

## 2026-12-14 · main-082
- Gameplay 64-map-fairness (src/levels/arenas.js fairEnv(); tools/tests/pvp-bot.mjs side-bias fixes; new
  map-fairness.mjs + map-fairness-px.py): each map's sun now shines across the spawn axis (same height, colour and
  strength; Cistern skipped), so neither side looks into the light. Table in release/BALANCE.md. Server unchanged.
- Tested: range PASS; rc smoke (7 arenas) + perf + soak.

## 2026-12-14 · main-081
- Gameplay 65-audio-cues (audio.js, ctx.js, main.js, player.js, pvp.js, new src/pvp/sounds.js, tools/tests/audio-cues.mjs):
  positional footsteps for other players (sprint ~25-30 m, run ~20 m, walk ~10 m; new quiet walk = hold C in PvP), volume
  from G.settings.footsteps, wall muffling and duller sounds behind you, element cast tells (~25 m), serum inject and Tree
  capture stings, low-Life heartbeat; the listener follows the camera (spectate panning); Storm primary shots had no sound.
  Server unchanged.
- UI 38-quiet-walk-key (index.html, lobby.js): C (quiet walk) in Controls and on the first-match card's Move tile.
- Tested: audio-cues, polish, spectate, ctl-touch PASS; rc smoke + perf.

## 2026-12-14 · main-080
- UI 37-ctl-touch-close (lobby.js, new tools/tests/ctl-touch.mjs; director #52): the first-time controls card closes on
  the first touch or pointer down, including a stick drag, and on touch the drag goes straight through to the controls.
- Tested: ctl-touch PASS, touch ALL OK, lobby PASS 2 of 2 on a quiet machine (one earlier run during other tests timed
  out in the private room steps, the known busy-machine flake); rc smoke + perf.

## 2026-12-14 · main-079
- Gameplay 63b-touch (tools/tests/touch.mjs only): touch input was fine. The test's first touches hit the first-match
  controls card, which only closes on a click, and the size check counted the SERUM button that 1v1 hides. touch.mjs
  now taps the card closed and reports ALL OK (the stick moves the player 11 m with sprint, plus look, two thumbs, fire,
  jump, Q and pause). No game code changed.

## 2026-12-14 · main-078
- UI 34-round-callouts (ui/pvp.js, lobby.js): announcer callouts ("One enemy left", "Team wiped", "Last one standing"),
  a round MVP flash on the round card, and HUD/lobby team colours that follow --team-ally / --team-foe (gameplay 63).
- Build fix: UI 34 added a second `call()` method to the PvP UI class, which replaced the hook caller. Role pick, lock-in,
  rematch, back to queue and leave would have shown an announcer banner instead of acting. The announcer is now `callout()`.
- UI 35-touch-audit (index.html, lobby.js, party.js, ui/pvp.js): CSS only; 44 px tap targets, fits short screens.
- UI 36-footsteps-volume (menus.js): Footsteps volume slider in Settings (G.settings.footsteps 0..1, for gameplay 65).
- Tested: polish, spectate, lobby, party-ui, sides-ui PASS; rc smoke + perf.

## 2026-12-14 · main-077
- Gameplay 62-5v5-stress (net.js, avatar.js, new tools/tests/stress-5v5.mjs): each remote player is merged into one mesh
  per material plus a shader-thickened enemy rim. 5v5 on cinderworks: draw calls 436 -> 202 (Medium), 255 -> 116 (Low,
  was over the 250 budget). This build: 227 Medium / 123 Low. Report in release/STRESS_5V5.md.
- Gameplay 63-accessibility (ctx.js, net.js, player.js, lastdose.js, new src/pvp/teamcolors.js, tools/tests/a11y.mjs):
  colour-blind team colours (G.settings.teamColors default/orange/yellow, live on outlines, tags and the Tree ring;
  CSS vars --team-ally/--team-foe) and a vertical sensitivity ratio (G.settings.sensY).
- UI 31-spectate-sides (lobby.js, ui/pvp.js, tools/tests/sides-ui.mjs): spectator bar from G.pvp.spec, private-room side
  picking, host Lock teams / Uneven teams toggles, "plays 3v2" label.
- UI 32-locked-skins (locker.js, director #51): locked skins show their real colour dimmed with a padlock and level, and
  a hand preview that glows in the hovered skin.
- UI 33-crosshair-settings (index.html, menus.js, hud.js, new src/ui/crosshair.js): crosshair editor with live preview,
  plus Settings rows for fine and vertical sensitivity and team colours.
- Build fix: director.hint (touch wording) restored; tools/tests/touch.mjs called it.
- Known: touch.mjs fails 6 of its checks in the PvP mock match (stick, look drag, button sizes, fire). It has not passed
  since main-063 turned it into a PvP test; sent to gameplay.
- Tested: stress-5v5, a11y, sides-ui, party-ui, spectate, lobby, progress, lastdose, range PASS; rc smoke + perf + soak.

## 2026-12-14 · main-076
- UI 30-party (index.html, menus.js, lobby.js, new src/ui/party.js, tools/tests/party-ui.mjs): party bar on the title,
  Party panel (make or join a party, code with QR and copy link, members and their status, leave); party members' PLAY
  says who they're waiting for. Client only.
- Tested: party-ui, lobby PASS; rc smoke + perf.

## 2026-12-14 · main-075
- Gameplay 61-spectate (server/index.js, mm.js; src/net/lobby.js, net.js, src/pvp/pvp.js; new src/pvp/spectate.js,
  tools/tests/spectate.mjs, teams.mjs): dead players follow a teammate; benched players follow anyone or use a free cam;
  no enemy outlines while spectating. Private rooms: pick a side, host team lock, uneven option (3v2 instead of a bench).
  **Server changed: hosts need the new zip.**
- Tested: spectate, teams, queue, lobby, polish PASS; rc smoke + perf + soak.

## 2026-12-14 · main-074
- UI 29-locker (index.html, menus.js, ui/pvp.js, new src/ui/locker.js): a Locker row on the title (level, title, a dot
  for new unlocks), the Locker screen on G.locker (skins, wraps, titles, avatar, bloom and veins, challenges), XP
  breakdown and unlocks on the match card, and level and title on scoreboards. Client only.
- Tested: progress, lobby PASS; rc smoke + perf.

## 2026-12-14 · main-073
- Gameplay 60-progression (new src/pvp/progress.js, PVP_PROGRESS.md UI contract, tools/tests/progress.mjs and
  progress-server.mjs; changed server/pvp.js, src/pvp/pvp.js, net.js, elements.js, hands.js, spells.js, characters.js):
  local XP and levels 1-40, cosmetic unlocks, 10 challenges, the Locker data layer (G.locker), and a server end-of-match
  summary ('pvsum'). Level and title show on scoreboard rows and teammates' name tags. **Server changed: hosts need the
  new zip.** The Locker / progression screens are UI's next step (contract in PVP_PROGRESS.md).
- Tested: progress, progress-server, polish, lobby, lastdose PASS; rc smoke + perf + soak.

## 2026-12-14 · main-072
- Gameplay 59b-ttk (server/pvp.js, pvp-tuning.json, src/pvp/pvp.js, tests): Last Dose Life 150 (longer time to kill),
  serums restore 30 Life, Match.hpMax, client maxHealth from the spawn; kill-cam yaw wrap; test-only PVP_TUNE / PVP_STATS
  env. PvP A/B table at the top of release/BALANCE.md (also gameplay/59b-ttk/BALANCE-PVP.md).
  **Server changed: hosts need the new zip.**
- Tested: polish, lastdose, lobby PASS; rc smoke + perf.

## 2026-12-14 · main-071
- Gameplay 59-pvp-polish (server/pvp.js, pvp-tuning.json; src/pvp/pvp.js, net.js, range.js; new tools/tests/polish.mjs,
  pvp-bot.mjs; lobby.mjs extended): 2 s spawn protection (attacking ends it), death recap + kill cam, protection
  bubble, ult cost 4 in 2v2/3v3 and 5 in 5v5, X leaves the queue in the range. UI 27's recap / protection UI is now live.
  Balance bot report in /mnt/project-files/gameplay/59-pvp-polish/balance/. **Server changed: hosts need the new zip.**
- Correction to main-067: gameplay 58 has no map vote (G.lobby.maps is null; the host picks a map or the room rotates).
- Tested: polish, lastdose, rejoin PASS; lobby.mjs PASS 2 of 3 (one run failed "kill cam turned to the killer" with yaw
  4.71 = -pi/2 + 2pi, an angle-wrap in the test); rc smoke + perf + soak.

## 2026-12-14 · main-070
- UI 28-stable-ready-check merged again (ui/lobby.js). The ready check and lobby are built once and patched in place, and
  Accept also fires on pointerdown (director #49). The Serum tile only shows in Last Dose (#50).
- On a quiet machine lobby.mjs passed 2 of 3 runs. The failed run had only "guest has no Start", which the test checks the
  moment the host sees 2 seats, before the guest's G.lobby has arrived. That is a race in the test, not in the UI.
  The earlier 5-check failures came from runs on a busy machine.
- Tested: lobby.mjs, rc smoke + perf.

## 2026-12-14 · main-069 (re-released)
- UI 28-stable-ready-check was merged and then **rolled back**. With it, tools/tests/lobby.mjs failed 2 of 2 runs at the
  private room steps (guest joined by code, guest has no Start, host settings reach the guest, host Start -> match, plus
  a TypeError reading 'target'). Without it, lobby.mjs passed 2 of 2. It went back to the UI thread. The main-069 files
  match main-068 code.

## 2026-12-14 · main-068
- UI 27-recap-protection (ui/pvp.js, ui/lobby.js): death recap card from G.pvp.recap (killer, role, skill, headshot,
  distance, their life left, damage log; "Turned" for Karma), "Spawn protection" chip from G.pvp.prot, pale "Protected"
  hit marker (G.pvpUI.hit({ prot: true })), "X to cancel" on the queue pill in the range. Inert until gameplay 59.
- Tested: rc smoke + perf.

## 2026-12-14 · main-067
- Gameplay 58-matchmaking (server index.js, pvp.js, pvp-tuning.json, new mm.js; src/net/net.js, new src/net/lobby.js;
  src/pvp/pvp.js, range.js; release.sh ships server/mm.js and skips server/mmr.json): one queue that grows matches with the
  player count (1v1 duel rotation, 2v2+ Last Dose), ready check, server-picked balanced teams, map vote, parties and
  invite links, rematch / back to queue, G.lobby + G.lobbyApi for the UI. The page auto-connects only when the Slinger
  server served it (window.SLINGER_SERVER) or with ?server=, so the preview stays offline with no socket errors.
  **Server changed: hosts need the new slinger-server.zip.**
- UI 26-lobby-live-fixes (index.html, lobby.js, hud.js): queue pill and ready check over the practice range (Enter
  accepts), two-column auto rooms, "Sits out" and "Grew to 2v2" states, "N searching" on the title, no Switch team when
  auto-balanced, and the dead co-op "You're down" overlay is removed.
- Tested: queue.mjs, lobby.mjs, range.mjs, lastdose, rejoin PASS; pvp-3v3 OK; rc smoke + perf + soak.

## 2026-12-14 · main-066
- UI 25-range-drill-card (lobby.js, range.js, PVP_UI_LOBBY.md): the first-time controls card waits until the range drill is
  done (director #48); the range panel shows the map name on its own line; the ?lobbydemo duplicate "queue" key is fixed
  (queue/quick hooks live on G.lobbyApi).
- Tested: range.mjs, rc smoke + perf.

## 2026-12-14 · main-065
- UI 24-pvp-menus (new src/ui/lobby.js, src/ui/range.js, src/util/qr.js, PVP_UI_LOBBY.md; changed index.html, menus.js,
  pvp.js, hud.js, main.js loadBackdrop, tools/smoke.mjs): PvP title with a big PLAY, mode chips and Practice; queue pill,
  lobby / ready check / map vote / host settings, invite QR, loading tips; agent-select pick screen; match card with MVP,
  XP bar and Back to queue; range HUD and drill card; PvP Controls copy. The title backdrop rotates Glasswater / Rime.
  The lobby UI reads G.lobby (contract in PVP_UI_LOBBY.md); gameplay 58 provides it.
- Known: esbuild warns about a duplicate "queue" key in the ?lobbydemo mock (demo only).
- Tested: range.mjs PASS, rc smoke + perf + soak.

## 2026-12-14 · main-064
- Gameplay 57-practice-range (new src/pvp/range.js, src/pvp/procshim.js, tools/tests/range.mjs; hooks in main.js, net.js, spells.js):
  a solo offline range on any of the 7 maps, running the real server Match in the page. 10 dummies (static, pack, strafers,
  peeker, jumper), headshot zones, damage numbers, DPS/TTK readouts (G.range), all 4 themes, practice cooldowns, and a
  first-visit drill that ends with Last Dose karma, inject and the Tree. game.enterRange(mapId, { theme, drill }),
  game.loadBackdrop(mapId).
- Build fix in range.js: dummy timers use real elapsed time, not a fixed 50 ms per tick (a busy main thread fires the
  timer late, so dummies took ~10x too long to stand up in headless runs). range.mjs now waits on game time.
- Tested: range.mjs PASS (2 of 3 runs; one run missed the first headshot, then passed twice), rc smoke + perf + soak.

## 2026-12-14 · main-063 · PvP only
NINJA's decision (via the director): drop story mode and online co-op; Slinger is now an online PvP game
(Duel 1v1, Last Dose 3v3 / 5v5, 7 arenas, 4 roles). main-062 is archived whole in /mnt/project-files/archive/main-062-story/.
- Removed (client):
  - the story levels (ch0-ch4, Lab 7, tree garden, pods), the wake/cinematic/memory/film-burn systems, drones,
    story karma and saplings, the campaign route, difficulty, intro cards and the death/complete/ending screens;
  - co-op: shared enemies (shared.js), leader/host sync, squad stats, revive relay, and the story dialogue lines;
  - enemy AI and models (enemies.js is now an empty stub, so engine hooks like G.enemies.list stay valid).
- Kept: engine, renderer/LOD/auto quality/warm-up, hands, roles and spells, PvP (pvp.js, lastdose.js, ui/pvp.js,
  ui/karma.js), the 7 arenas, rejoin, touch, settings, feel and audio.
- Characters (Kael, Sable, Oren, Nadia, Wren) stay as cosmetic avatars with names, by room slot (src/player/avatar.js).
- Title: Play / Settings / Controls over an arena backdrop. **Play quick-matches in one click** (last mode, 3v3 first) and
  opens the Play panel (mode tabs, private room, join by code). Menus were stripped, not restyled; UI 24 rebuilds them.
- Damage taken no longer scales with the old difficulty setting (everyone takes the same damage in PvP).
- Server: PvP rooms only. Quick match per mode (fullest public room of that mode in its lobby), a code join keeps the
  room's mode, no mode means 3v3, MIN_PLAYERS and the co-op relays are gone. Rooms number slots 0..9 (5v5 used to overflow
  the 5 pod slots). START-HERE.md and server/README.md rewritten. **Hosts need the new server zip.**
- Tools: smoke = title, Play panel, every arena, ?pvpdemo; perf = one row per arena; soak = every arena -> title.
  Story/co-op tests deleted (coop-*, story-karma-coop, karma-safety, balance-bot, memory-reload, theme-carry, turned-*,
  story screenshot scenarios). rejoin.mjs is PvP + seat expiry; net-budget.mjs and server-soak.mjs are PvP only.
- Fix: the Karma HUD no longer reads G.player before it exists (a ?pvp link could deliver match state during boot).
- Size: slinger.html 1.40 MB -> 1.05 MB (-25%); source zip and server zip smaller too.
- Title load (paired, 3 runs each): main-062 2.27 s avg -> main-063 0.92 s avg (-60%).
- Tested: smoke PASS (7 arenas), pvp-3v3, pvp-maps (7 maps, a round each), lastdose PASS, rejoin PASS, quick-match bot check.

## 2026-12-13 · main-062
- Gameplay 56-bot-person: person-like balance bot (tools/tests/balance-bot.mjs only).
- Gameplay 55-balance-2 (karma.js, ch1.js, ch2.js, ch3.js, enemies.js, balance-bot.mjs), the director's balance decisions:
  - Story base karma stops at 80, spikes are -20%, and base rates are flattened.
  - Level 4 gets a 5th step: "Guard the sapling while Oren grafts". It uses a locked sapling that hold-E can't wake.
  - Release/BALANCE.md has the after numbers. The server is unchanged.
- UI 23-locked-sapling (ui/karma.js, KARMA_UI.md): a locked sapling reads "Dormant sapling · Not ready to wake yet".
- Tested:
  - 4-loop soak PASS (Level 5 geometries move between 167 and 177 with no trend).
  - karma-safety PASS, story-karma-coop 3/3.
  - First-fight shader check in Level 4, smoke, rc.sh perf.

## 2026-12-13 · main-061
- Gameplay 54-balance-bot (karma.js, new tools/tests/balance-bot.mjs): story karma multiplier 0.5 to 0.4, and Level 4/5 base rate -15%. Report in release/BALANCE.md; the bigger proposals are not applied. The server is unchanged.
- Tested: karma-safety PASS, level replay check, smoke.

## 2026-12-13 · main-060
- Gameplay 53-server-hardening (server/index.js, server/pvp.js, START-HERE.md, new tools/tests/server-soak.mjs). Server only, no client change, same protocol.
  - Bad, binary and prototype-key packets are dropped.
  - Per-socket rate limit: flooders are kicked, and oversized frames close only that socket.
  - Per-message and per-tick try/catch: one "null" packet used to crash the whole server.
  - LAN join links are printed on start.
  - Gameplay's 30-minute server soak shows a flat heap and 0 errors.
- Tested with the packaged server: rejoin 21/21, lastdose 18/18, coop-shared, pvp-3v3. Garbage packets (null, non-JSON, __proto__, binary) leave the server up. Also smoke.

## 2026-12-13 · main-059
- Gameplay 51-reload-leak (warm.js, main.js, tools/tests/memory-reload.mjs):
  - The background shader warm-up queue kept old levels' meshes and samples alive when levels changed faster than it drained. Warm.clear() now runs at each level start and at PvP entry.
  - memory-reload over 5 cycles: Object3D is flat at about 1525 (it was 2141 to 3817), and heap goes 56.5 to 58.2 MB (it was 59.6 to 73.0).
- Gameplay 52-karma-safety (karma.js, new tools/tests/karma-safety.mjs):
  - Hit Karma drains from a one-hit queue at 6/s max.
  - No hit Karma while downed or injecting.
  - A 3 s grace after a revive.
- Build thread fix (karma.js): replaying a story level got stuck on the menu ("is not iterable", present since main-057).
  - Cause: Karma.start read level.saplings as authored spots, but that field holds the live sapling state mirrored for the HUD.
  - Authored spots now go in level.saplingSpots.
- Tested: soak 3 loops PASS (this caught the bug), karma-safety PASS, story-karma-coop 3/3, first-fight shader check (0 new), smoke, rc.sh perf.

## 2026-12-13 · main-058
- Gameplay 48-low-tier (new src/engine/lod.js, common.js, main.js, hands.js, pods.js, ch0.js, lastdose.js, karma.js, tools/perf.mjs): LOD and a draw budget for quality Low.
  - Every view is now within 250 calls and 300k triangles at Low. For example, Lab 7 goes from 647 to 232 calls and ch3 from 365k to 192k triangles.
  - Medium also has 25-60% fewer draw calls, and PvP goes from 119 to 47 calls.
  - Saplings are 37% lighter, and story saplings no longer spawn inside walls.
  - perf.mjs has a Low column (worst of 8 yaws) that flags anything over the budget.
- Tested: first-fight shader check (0 new), title shot, smoke, rc.sh perf.

## 2026-12-13 · main-057
- Gameplay 50-story-karma (new src/game/karma.js, director.js, main.js, player.js, enemies.js, shared.js, lastdose.js, new tools/tests/story-karma-coop.mjs):
  - The story campaign uses Karma and serums, and its Tree saplings are woken with "Hold E to wake the tree".
  - In co-op, being turned counts as downed, and a revive brings Karma back to 60.
  - This feeds UI 22's HUD (G.player.karma, G.level.saplings).
- PVP_UI.md's Last Dose section now points to KARMA_UI.md for the HUD side.
- Tested: story-karma-coop 3/3 (0 errors), coop-shared, smoke, rc.sh perf.

## 2026-12-13 · main-056
- Gameplay 49-last-dose (server/pvp.js, pvp-tuning.json, server/index.js, src/pvp/pvp.js, new src/pvp/lastdose.js, net.js, touch.js, PVP_UI.md, new tools/tests/lastdose.mjs):
  - 3v3 and 5v5 are now the Last Dose mode: the Tree objective, karma, serums and turned players, best of 3 rounds. 1v1 stays Duel.
  - **The server changed: hosts need the new main/slinger-server.zip.**
- UI 22-last-dose-hud (new src/ui/karma.js, KARMA_UI.md, hud.js, minimap.js, ui/pvp.js):
  - Karma and Serum rows, a Tree banner, a minimap overlay, turned pips and feed.
  - A Last Dose board with Serums, Turned, Dmg and MVP. It is inert outside Last Dose until story karma lands (gameplay 50).
- Tested with the packaged server:
  - lastdose 18/18 and rejoin 21/21.
  - pvp-3v3: shots, kill feed, dash, teleport refused, and the real Last Dose HUD renders with 0 page errors.
  - Also smoke and rc.sh perf.

## 2026-12-13 · main-055
- UI 21-lighting-l3-l5 (ch2.js, ch3.js, ch4.js), no new lights:
  - Level 3 has a cool-grey fill, lighter fog and thin emissive wall strips that trace every room.
  - Level 4's mushroom caps are softer and lit, with about 40% less glow.
  - Level 5 has a dusk orange sky, a blue-violet fill, and readable foe rims and eyes.
- Tested: first-fight shader check in Levels 3 and 5 (0 new programs), smoke, rc.sh perf.

## 2026-12-13 · main-054
- Gameplay 47-rejoin (server/index.js, server/pvp.js, net.js, shared.js, pvp.js, main.js, new tools/tests/rejoin.mjs): a dropped tab gets its seat back within 60 s, in co-op and PvP.
  - It comes back with the same character, role and position. Co-op hands the horde to a remaining player straight away.
  - PvP does not forfeit while the seat is held.
  - **Client and server ship together: hosts need the new main/slinger-server.zip.**
- UI 20-away-banner (hud.js, index.html): a top-centre "Sable reconnecting… 0:45" line for each away teammate. It hides during cinematics.
- Tested with the packaged server:
  - rejoin.mjs 21/21 (NODE_PATH for ws, server PVP_PICK_S=6) and coop-shared.
  - pvp-3v3: dash accepted, cheat teleport refused.
  - Also smoke and rc.sh perf.

## 2026-12-10 · main-053
- Gameplay 46b-fx-warm (warm.js): the warm-up also pre-compiles on-the-fly effect materials (eye glints, marks, halos, blast rings, bolts). With warm-up finished in Level 2, all 7 walking enemy types, brute included, now add 0 new shader programs on first spawn.
- Tested: first-fight shader check, smoke, rc.sh perf.

## 2026-12-10 · main-052
- Gameplay 45-net (net.js, shared.js, server/index.js, new tools/tests/net-budget.mjs): smaller snapshots. PvP 5v5 goes from 58.6 to 14.4 KB/s down per client (14.5 measured here). A co-op follower with a 70-foe horde goes from 41.4 to 17.9 KB/s at worst.
  **The snapshot format changed, so client and server must match: anyone hosting needs the new main/slinger-server.zip.**
- Gameplay 46-feel-3 (feel.js, audio.js, player.js, spells.js, enemies.js): Tide heal chime, Lance charge-ready tink, Beacon mark ping, frozen foes shatter on kill, Ember side kick.
- UI 19-charge-ready (hud.js, index.html): the crosshair and charge ring pulse for 0.32 s when the Lance charge is ready.
- Tested with the packaged server: coop-shared, PvP 3v3, a duel round on all 7 maps, net-budget pvp. Also smoke, first-fight shader check and rc.sh perf.

## 2026-12-10 · main-051
- Gameplay 44-soak (models.js, enemies.js, fx.js, new tools/tests/soak.mjs):
  - Per-foe merged enemy geometry is freed after the burn-away, and the enemy part cache resets per level.
  - The PvP Crucible holds 180 geometries, down from 239, and the count stays flat across loops.
  - Walking foes past 22 m drop their sun shadow.
- tools/rc.sh: optional soak run with RC_SOAK=1 (about 8 min, writes release/SOAK.md).
- Tested: soak 3 loops (no growth over 5% between loop 2 and 3, 0 page errors), first-fight shader check, smoke PASS, rc.sh perf (no regressions).

## 2026-12-10 · main-050
- Gameplay 43-feel-2 (feel.js, enemies.js, spells.js, player.js, shared.js):
  - Hit reaction tiers: heavy spells and 30+ headshots cancel an enemy's wind-up with a 0.35 s stagger, and light hits flinch less.
  - Co-op forwards the tier to the host.
  - Flame Dash FOV punch of +6°.
- UI 18-square-palette-shake (ch1.js, menus.js):
  - The Level 2 town square is modern: pavers, a dry fountain, a bus shelter, a FEMA checkpoint tent with sandbags, and a police car.
  - Tinted car glass, and smashed windows show empty frames.
  - ch1 flat colours are folded into one palette material (UI's numbers: 321 to 290 calls).
  - New Settings "Screen shake" slider (writes G.settings.shake).
- Tested: smoke, coop-shared (host mirror + host handover), first-fight shader check, rc.sh perf.

## 2026-12-10 · main-049
- Gameplay 42-foe-readability (arenas.js, net.js, enemies.js, common.js):
  - PvP enemy outline colour is set per map (pale yellow on Cinderworks, coral on Rime). It is HDR and thickens with distance.
  - Enemies get a faint body glow past 8 m, on cloned materials so teammates are unaffected.
  - PvE levels can retune the foe rim and eye glints with env.foeRim / env.foeEyes (Enemies.setEnv).
- Tested: first-fight shader check (0 new programs), smoke, PvP maps round, rc.sh perf.

## 2026-12-10 · main-048
- Gameplay 40-perf (builder.js, common.js, ch0.js, pods.js, models.js, enemies.js, props.js, player.js), no visual change:
  - Heavy batches are split into area cells, glow/transparent/small props no longer cast sun shadows, and ch0 sun casters are limited.
  - packModel merges enemy leaf meshes (a skeleton goes from ~40 to ~18 draw calls), pods are lower-poly, and the portcullis is one mesh.
  - Gameplay thread's numbers vs main-046: garden 388 to 188 calls / 483k to 234k tris, ch3 862k to 451k tris, ch4 634 to 458 calls.
- Gameplay 41-feel-1 (new src/player/feel.js, player.js, spells.js, audio.js, enemies.js, ctx.js):
  - Headshot tink and kill thump sounds.
  - New shake curve (trauma^1.5) with per-source caps and a 0.7 total cap, read from G.settings.shake. UI still needs to add the slider.
  - 50 ms kill hit-stop on the victim only, Ice Shards retune, Chain Arc cone 0.25.
- Build thread, load time: the lab's reflection map (PMREM fromScene plus 3 basic programs) is built after the title is up, via level.lateEnv. Title is 12% faster than main-047 in paired runs (2.06 to 1.80 s on a busy machine).
  - Warm-up samples enemies through packModel. With warm-up finished in Level 2, all 7 walking enemy types (brute included) now add 0 new shader programs on first spawn.
- tools/perf.mjs: load-phase changes measured right after the smoke test (rc.sh sets PERF_AFTER_SMOKE=1) or on a busy machine are marked ~ as noise instead of flagged.
- Tested: smoke PASS, first-fight shader check, rc.sh perf.

## 2026-12-10 · main-047
- UI 17-ch1-perf-trim (ch1.js): Level 2 uses fewer car paint and luggage materials and lower-poly tyres, sacks, bags and wheels, with the same look.
- Build thread, load time (director hotspot 3). Time to title on the perf machine went from 2.56 s to 1.61 s (3-run averages, same session):
  - Procedural textures are generated lazily. buildMaterials makes placeholders, the textures the title needs fill on demand and the rest fill one per task in the background (materials phase 640 to 3 ms).
  - Bloom is held off for the first title frame and its programs compile one per frame afterwards, then it fades in over 0.8 s.
  - New src/engine/warm.js compiles the rest of the scene, the hands and one sample of every enemy type, 3 materials per frame, after the title shows and after each level starts.
  - Fixed: warm-up compiles into the composer's linear render target. Before, compiling against the screen built sRGB plus tone-mapped variants the game never draws, so fights still compiled their real shaders.
  - First-fight check (Level 2, all 7 walking enemy types spawned one by one): 0 new shader programs for 6 types. The Brute adds 1. Before this fix, Wraith added 2 and effects added 1.
- Tested: tools/smoke.mjs PASS; tools/rc.sh perf.

## 2026-12-10 · main-046
- Gameplay 39-forge-pvp-maps (server/pvp.js, arenas.js, server/maps/cinderworks|glasswater|rime.json, tools/maps/gen.py + forge-pack.json,
  pvp-maps.mjs): NINJA's map pack as three PvP maps: Cinderworks (3v3/5v5), Glasswater Cloister (3v3/5v5), Rime Signal (1v1/3v3).
  7 PvP maps in total. arenas.js bundles ~44 KB of map JSON.
- Tested: packaged server, 1v1 duel scores a round on all 7 maps; tools/rc.sh smoke + perf.

## 2026-12-10 · main-045
- UI 16-suburb-apocalypse-perf (ch1.js, hud.js, minimap.js, menufx.js, index.html): Level 2 gets modern suburban houses (same footprints)
  and apocalypse dressing (cracked asphalt and weeds, 12 wrecked cars, a crashed smoking bus, barricades, boarded windows, debris,
  3 smoke columns, a HELP sign); the 2 opener Turned spawn alert. HUD/compass/waypoint write to the DOM only on change; minimap redraws
  at 15 Hz; menu ember canvas stops during gameplay; waypoint fades over the crosshair.
- Tested: tools/rc.sh smoke + perf (release/SMOKE.md, release/PERF.md).

## 2026-12-10 · main-044
- Gameplay 38-element-neutral-story (ch3.js, ch4.js, tools/tests/theme-carry.mjs): the Level 5 cure release is a squad moment, with every
  bonded player sending up a light column in their own element and neutral lines; the Level 4 hint ends "Any element works, just slower."
  The gameplay thread's theme-carry test (bonded role carries into Level 2, solo, reload + Continue, and 3-client co-op) is ALL OK.
- Build thread: load-phase performance marks in main.js (no behaviour change) and new tools/perf.mjs report (release/PERF.md).
- Tested: tools/smoke.mjs PASS (release/SMOKE.md).

## 2026-12-10 · main-043
- UI 15-pod-plates (ch0.js): squad pod plates (Kael's included) read "GRAFT: UNSET · STABLE", Mira's reads "GRAFT: UNSTABLE · MEDICAL HOLD";
  rejected pods keep their elements. All plates are larger and easier to read (768x150 auto-fit text, less tilt).
- New tools/smoke.mjs release smoke test (title -> Campaign -> Start -> Levels 1-5 -> PvP demo, page errors, external requests).
- Tested: tools/smoke.mjs PASS (see /mnt/project-files/release/SMOKE.md).

## 2026-12-10 · main-042
- GAME_SCRIPT.md made element-neutral (brainstorm request): grafts are blank and set at the first bond at the tree-of-life altar
  (replaces "only fire graft that held"); Kael and Sable lose "Fire/Storm graft"; Sable's "fire boy" is now "slinger"; Trial of Flame
  is now Trial of the Graft; the Prologue element column is "Theme chosen at the tree-of-life altar"; the Ch II/III STORM/FROST UNLOCKED
  banners are now per-chapter GAUNTLET UPGRADE beats; the cure is pushed into the clouds by the whole squad, every element at once;
  the Elements table lists each element as chosen at the altar. No code changes.

## 2026-12-09 · main-041
- Gameplay 37-garden-labels-hands-pace (ch0.js, hands.js; director #38): one non-stacking label per tree root matching its ring colour;
  neutral daylight fill on the bare hands in the garden; brisker intro walk (cinematic 31 s -> 26.6 s).
- Tested: Level 1 altar step and Mender bond with no page errors. The gameplay thread ran bonding and the altar step headless.

## 2026-12-09 · main-040
- Gameplay 36-tree-garden-hub (ch0.js), asked for by NINJA: the Tree now stands in its own round, domed garden east of the lab, joined
  by a passage through the lab's east corner; the auto-walk ends there (opening cinematic now 31 s). Director #37 polish: pale bark,
  element-coloured root veins, translucent teal-gold canopy, light motes.
- Tested: build loads, Level 1 altar step and Mender bond with no page errors; objective waypoint points east to the garden. The gameplay
  thread ran the walk-in, the passage on foot, bonding and the altar step headless.

## 2026-12-09 · main-039
- UI 14-ch1-school-town (ch1.js), asked for by NINJA: Level 2 Ashfall is now a flat school town with grid streets (the start is on a
  town street instead of a mountain point); a school campus in the east (brick school, schoolyard bell tower, basketball court, swing
  set, school bus, cars); sunny daylight with a blue horizon under a dark cloud deck, with only one small fire. Story steps, interact
  points and spawns unchanged.
- Tested: Level 2 combat, skill switch, Wrath, hit and low-health effects with no page errors; the UI thread checked bell ring and horde.

## 2026-12-09 · main-038
- Gameplay 35-tree-altar-calm-headache (ch0.js), both asked for by NINJA: the wake-scene head grab no longer shakes (no trauma jitter,
  slow wince; peak camera speed 94 -> 26 deg/s). The altar's 4 glass cradles are now a glowing tree of life (twisted trunk, teal base,
  green canopy) with 4 roots at the old cradle spots; bonding sends the role colour up into the canopy, and the tree flares when the
  vault opens. Auto-walk, lobby and HUD card unchanged.
- Tested: altar bond as Mender at a root; objective reads "hold E at a glowing root of the Tree"; no page errors.

## 2026-12-09 · main-037
- Build thread, per NINJA's request (index.html, menus.js, ch0-ch4.js labels): the title menu is down to Campaign, Play online,
  Settings and Controls (Continue, New Campaign and Chapters removed). Campaign opens a level route: Level 1 Awakening, Level 2
  Ashfall, Level 3 The Ossuary, Level 4 Rotwood, Level 5 Patient Zero. Cleared levels show a tick, the next level pulses as Ready,
  later ones are locked until the one before is cleared; cleared levels can be replayed. "Chapter" labels in the game now read
  "Level N" (loading, intro card, location card, pause, complete screen).
- Tested: fresh save shows only Level 1 open with "Start"; a save at level 3 shows 1-2 cleared, 3 Ready, 4-5 locked; locked levels
  can't be started; Play starts the selected level; Level 3 complete screen reads "Level 3 complete", Continue "Level 4 — Rotwood".

## 2026-12-09 · main-036
- Gameplay 34-touch-hints (touch.js, director.js, tools/tests/touch.mjs): on touch devices the hints use touch wording ("Left thumb
  move · drag to look · FIRE…") instead of WASD/Mouse/Shift/Space; the lobby hint no longer mentions the C key.
- Tested: touch.mjs ALL OK against the packaged server; desktop Chapter I combat with no page errors.

## 2026-12-09 · main-035
- UI 13-touch-skin (new src/ui/touchskin.js; hud.js, menus.js): styled touch controls and a Touch sensitivity slider in Settings,
  all scoped to body.touch / #touchUI. Desktop unchanged.
- Tested: touch.mjs ALL OK against the packaged server; desktop Chapter II play and complete screen with no page errors.

## 2026-12-09 · main-034
- Gameplay 33-touch-controls (new src/engine/touch.js; input.js, autoquality.js, player.js, main.js, ctx.js; tools/tests/touch.mjs):
  phone and tablet controls (left stick, push to the rim to sprint; drag to look; FIRE/RMB/Q/F/JUMP/E/pause buttons). On only for
  touch-only devices or ?touch=1; no pointer lock on touch; mobile starts at the lowest auto quality. Desktop unchanged.
- Tested: touch.mjs ALL OK on an emulated phone against the packaged server; desktop Chapter I combat with no page errors.

## 2026-12-09 · main-033
- Gameplay 32-pvp-readability (server/maps/*.json regenerated, arenas.js, net.js, tools/maps/gen.py + check.py): spawns face a lane
  with a 15 m view (enforced by check.py); near-zero PvP fog and brighter light on all maps; Foundry trim no longer blooms into haze;
  Cistern has brighter textured walls and more lights; enemy red rim grows with distance (#36).
- Tested: packaged server, 1v1 duel on all 4 maps loads the right map and scores a round. The gameplay thread also ran pvp-3v3.

## 2026-12-09 · main-032
- Gameplay 31-turned-look (models.js, enemies.js; tools/tests/turned-look.mjs, turned-meshes.mjs): the Turned no longer look like white
  mannequins (rim light faint up close, strong only at range); grey-green skin, sunken eyes, four ragged outfits, hunched lopsided stance,
  limping walk and size variety at about the same mesh count (23 per foe) (#35).
- Tested: solo Chapter I combat and effects, Chapter III (5 enemies) with no page errors.

## 2026-12-09 · main-031
- Gameplay 30-pvp-maps (new server/maps/vault.json, foundry.json, cistern.json, src/levels/arenas.js, tools/maps/gen.py + check.py,
  tools/tests/pvp-maps.mjs + pvp-spots.cjs; server/pvp.js, index.js, maps/crucible.json, README.md, main.js, net.js, pvp.js,
  pvp-3v3.mjs; removed src/levels/crucible.js): four PvP maps (The Crucible, The Vault, The Foundry, The Cistern). The server zip
  ships all 4.
- Tested on the packaged server: 3v3 on the Crucible (picks, 34 dmg body shot synced to 6 clients, Ice Wall blocks, beacon reveal
  with rim through walls, kill feed, PvP HUD); 1v1 duel on each of the 4 maps loads the right map and scores a round
  (PVP_ANY_MAP=1 test flags).

## 2026-12-09 · main-030
- UI 12-autoq-ult (index.html, menus.js, src/ui/pvp.js, PVP_UI.md): Settings gets an "Auto (Low/Medium/High)" quality button
  (G.autoQ.setAuto; a manual pick turns auto off); PvP ult meter bottom-centre with pips from G.pvp.ult/ultMax, glowing "Ult ready"
  in the element colour; story Wrath ring hidden in PvP.
- Tested: PvP UI demo and solo Chapter II play plus complete screen with no page errors.

## 2026-12-09 · main-029
- Gameplay 29-framerate-autoquality-memory (new src/engine/autoquality.js; player.js, spells.js, pvp.js, enemies.js, renderer.js,
  materials.js, common.js, ctx.js, main.js; tools/tests/framerate.mjs, memory-reload.mjs, autoquality.mjs): physics and fire rate
  identical at 30/60/144/240 Hz; auto quality (GPU probe at start plus a watchdog that steps down when frames average over 22 ms; on by
  default, a manual quality pick turns it off); level unload frees textures and materials so memory stays flat across chapter loads.
- Tested: altar bond as Mender; solo Chapters II and III play with no page errors (the headless browser drops to low quality, as expected).

## 2026-12-09 · main-028
- Gameplay 28-pvp-skills-contract (server/pvp.js, index.js, pvp-tuning.json, README.md; src/pvp/pvp.js, net.js, spells.js, main.js;
  tools/tests/pvp-3v3.mjs): G.pvp now matches PVP_UI.md exactly, so the PvP screens show real matches. Server-side pick rules, Q/F skills in
  PvP (no stuns), blue teammate tags, red enemy rim through walls when a beacon reveals them, server movement checks, rematch,
  game.startPvp(mode). 5v5 works on the Crucible.
- Tested: packaged slinger-server.zip with 6 headless clients (tools/tests/pvp-3v3.mjs): role picks sync, round goes live, body shot
  25 dmg synced to all 6 clients, kill feed and KDA synced, PvP HUD on. In this run Ice Wall count read 0 on all clients and the beacon
  revealed nobody, because the 15 s pick timer auto-picked roles. Re-run with PVP_PICK_S=60: Ice Wall on all 6 clients and blocks
  shots (66 -> 66); beacon reveals the enemy and the rim draws through walls.

## 2026-12-09 · main-027
- UI 11-pvp-polish (src/ui/pvp.js, PVP_UI.md): "taken" badge under the role title (#33); gold "Get ready" countdown while
  G.pvp.freeze > 0; body.pvp hides the story hit marker. Gameplay 28 will switch G.pvp to the PVP_UI.md contract (no adapter).
- Tested: PvP UI demo (3v3 pick) renders with no page errors.

## 2026-12-09 · main-026
- Gameplay 27-pvp-crucible-1v1 (new server/pvp.js, server/pvp-tuning.json, server/maps/crucible.json, src/pvp/pvp.js,
  src/levels/crucible.js; server/index.js, server/README.md, net.js, spells.js, main.js, tools/release.sh): server-authoritative PvP
  with 200 ms rewind and head/body/leg hitboxes, The Crucible map, round flow, private 1v1/3v3 rooms on the same Node server
  (?pvp=1v1). slinger-server.zip now ships pvp.js, pvp-tuning.json and maps/.
- UI 10-pvp-ui (new src/ui/pvp.js, PVP_UI.md; index.html, menus.js, hud.js, main.js): PvP role pick, scoreboard, kill feed, hit
  markers, round and match screens; Play online gets Story / 1v1 / 3v3 / 5v5 tabs. Demo with ?pvpdemo=3v3.
- Build-thread glue: main.js 3-way merged (startPvp + wantsCursor pause guard); net.join accepts the menu's { mode } as { pvp }.
- KNOWN GAP: the UI's G.pvp contract (phase pick/live/round/match, timeLeft, me, target, onLock hooks) differs from what
  src/pvp/pvp.js writes (phase wait/pick/freeze/live/end/over, t, myId, win, Pvp.pick). Real PvP matches will show the overlay
  wrongly until an adapter lands. Story mode is unaffected.
- Tested: menu loads; solo Chapter II play and complete screen with no page errors; PvP UI demo (3v3 pick) renders with no errors;
  packaged server starts with PvP loaded. No real PvP match was played here.

## 2026-12-09 · main-025
- Gameplay 26-element-hit-fx (enemies.js): serum canisters and trial sigils burst, light up and sound in the bonded role's element
  (Ember, Storm, Frost or Tide) instead of always fire; ground fire only for Ember.
- Tested: altar bond as Mender with no page errors. The gameplay thread ran a headless check.

## 2026-12-09 · main-024
- UI 09-squad-stats (index.html, menus.js): the chapter complete screen shows a squad table (time, downs, revives, deaths, kills per
  player) from G.coopStats.rows in co-op; solo keeps the old stats.
- Gameplay 24-objective-audit (director.js, shared.js, ch1-ch4.js, tools/tests/coop-softlock.mjs): co-op softlock fixes (late joiners
  see the Chapter II portcullis and Chapter IV barrier open, teammates are pulled into the Patient Zero arena, old hearts and pylons
  clear after a wipe); waypoints on the last few enemies and "n left" objective text.
- Gameplay 25-neutral-lab-lines (ch0.js): Lab lines after bonding match the chosen role (Burn, Shock, Shatter or Break) instead of fire.
- Tested: solo Chapters II and III play; solo chapter complete screen renders with no page errors; altar bond as Mender. The gameplay
  thread tested 3 clients.

## 2026-12-09 · main-023
- Gameplay 23-squad-stats (player.js, net.js, director.js): at the end of a co-op chapter each player's time, downs, revives, deaths
  and kills are logged as "[squad stats]" and kept in G.coopStats (rows). No on-screen table yet (UI to read G.coopStats.rows).
- Tested: solo Chapter I combat and effects with no page errors. The gameplay thread tested 3 clients.

## 2026-12-09 · main-022
- Gameplay 22-squad-scaling (director.js, enemies.js, ch1.js): co-op difficulty scales with the number of players in the level
  (more enemies per wave, more enemy health, longer Chapter I bell horde). Solo is unchanged.
- Tested: solo Chapter I combat, skill switch, Wrath, hit and low-health effects with no page errors. The gameplay thread tested 3 clients.

## 2026-12-08 · main-021
- Gameplay 21-no-duplicate-crew (director.js, ch2.js, ch3.js, pods.js, characters.js, tools/tests/coop-crew.mjs): in co-op, a squad
  player who is Sable or Oren no longer gets an NPC copy; their pod is empty, their lines carry the player's name, and the NPC lightning
  and med drone switch off. Solo keeps the NPCs (#31).
- Tested: solo Chapter II ("Wake Pod 02 — Sable") and Chapter III ("Wake Pod 03 — Dr. Oren Hale", 5 enemies) play with no page errors.
  The gameplay thread tested 3 clients.

## 2026-12-08 · main-020
- UI 08-portal-adapter (new src/ui/portal.js; hud.js, menus.js): CrazyGames/Poki SDK adapter (loading/gameplay events, pause on
  ad break, mute on ads); does nothing when no portal SDK is present. Portal room sync is untested on a real portal.
- Gameplay 19-shared-ch2 (enemies.js, director.js, ch2.js, pods.js, shared.js, tools/tests/coop-ch2.mjs): co-op Chapter II shares
  one horde, brute boss health bar for the whole squad, synced enemy projectiles, shared pickups.
- Gameplay 20-shared-ch3-ch4 (enemies.js, ch3.js, ch4.js, shared.js, tools/tests/coop-ch34.mjs): co-op Chapters III and IV share
  hearts, pylons and Patient Zero. Co-op now shares enemies in every chapter.
- Tested: solo opening reaches "Bond your graft" with no enemies; Chapter II combat effects with no page errors; Chapter III
  "Wake Pod 03" (5 enemies) and Chapter IV "Storm the courtyard" (6 enemies) play. No server changes.

## 2026-12-08 · main-019
- UI 07-skill-icons (index.html, hud.js, new src/ui/icons.js): 16 inline-SVG skill icons (4 roles x LMB/RMB/Q/F) in the element tint;
  the WASD move hint fades after ~1.2 s of moving and is skipped once slinger_movedOnce is set (#29).
- Gameplay 18-ch1-readability (enemies.js, shared.js, ch1.js, drones.js, hands.js): distance-scaled enemy rim light, eye glints through
  fog, lighter Ch I fog; off-screen wind-ups show the damage-direction edge; gentler Ch I opening (2 slow walkers, then 2 more);
  gauntlet arms lower and wider; drones stay to the side while talking (#26-#30).
- Tested: solo Chapter I with Vanguard and Conductor icon skill bars, Wrath, hit and low-health effects, no page errors.

## 2026-12-08 · main-018
- Gameplay 17-q-hint (ch1.js): the Chapter I movement hint names the bonded role's Q skill instead of always "Q dash".
- Tested: build and load OK.

## 2026-12-08 · main-017
- Gameplay 16-shared-combat (new src/net/shared.js; net.js, enemies.js, director.js, ch1.js, main.js, server/index.js, tools/tests/):
  in co-op Chapter I the squad fights one shared horde (first arrival hosts enemies, teammates see synced copies and send hits to the
  host; server relays 't:w'); hit flinch; cool rim light on enemies; Chapter I hints name your own role's skills.
- slinger-server.zip rebuilt with the new server.
- Tested: solo Chapter I with Vanguard and Conductor skill bars, Wrath cast, hit and low-health effects, no page errors. The gameplay
  thread tested 3 clients. Note: the movement hint at the Chapter I start still says "Q dash" for every role.

## 2026-12-08 · main-016
- Gameplay 15-bond-hold-roles (ch0.js): bonding at a cradle takes a 1.5 s hold instead of 3 s (#25).
- Tested: one-line constant change; build and load OK. The gameplay thread tested all 4 roles.

## 2026-12-08 · main-015
- Gameplay 14-altar-polish (ch0.js, hands.js): bare hands lit at the altar (no longer dark red); auto-walk ends in front of each
  player's own cradle, facing it (#22); clearer cradles (pale metal, role-colour rings, floating role name); frosted tubes (#23);
  the shaft is a soft skylight instead of rust rock and orange light (#24).
- Tested: solo auto-walk ends facing the Warden cradle with the role card up, natural hand tone, no page errors.

## 2026-12-08 · main-014
- Gameplay 13-autoplay-to-altar (ch0.js, director.js, hands.js, net.js, server/index.js): after the wake-up the walk to the altar plays
  by itself (25 s, hold Space to skip), control starts at the altar; no element before the bond (bare hands, no casting); element and
  the character's memory arrive at the bond; in co-op the walk follows the server clock.
- UI 06-altar-flag (hud.js): atAltar() keys off level._altarLive (fallback ch0 step 1); step-0 lobby case removed.
- Tested: solo auto-walk (Tink at pod fourteen), control at the altar at ~26 s with "Bond your graft", Life-only HUD, not bound, no page errors.
  Note: the bare pre-bond hands read dark red in the altar lighting.

## 2026-12-08 · main-013
- UI 05-online-smallscreen-altar (index.html, hud.js, menus.js): "Play online" menu panel (name, Quick join, Create private room,
  join by code, Copy invite, Enter Lab 7, live room status; notes when there's no server); in-game squad waiting card; HUD scales
  down on small screens (800x450); inline SVG favicon; altar role card below the minimap; Life-only HUD until the graft is bonded.
- Tested: on the server, Play online > Create private room made room KGE6 with "1/3 in: Ninja"; solo altar shows Life only, then
  Mender bonding brings in mana, the Tide skill bar and the top-centre location card; no page errors.

## 2026-12-08 · main-012
- Gameplay 12-squad-characters (new src/player/characters.js, ch0.js, net.js, GAME_SCRIPT.md): each pod slot is a character
  (Kael, Sable, Oren, Nadia, Wren) with their own wake call, VESTA intro, Mira's-pod line and memory flash; VESTA and Tink use names.
- Also: index.html now carries a search description (for the preview artifact).
- Tested: solo short intro, "Follow VESTA", no enemies, no page errors. The gameplay thread tested 3 clients.

## 2026-12-08 · main-011
- Gameplay 11-wake-hands-fill (hands.js): during hand acts (wake-up, headache) the hands get a soft front fill, stronger rim and a
  minimum sky level, so they keep their skin tone against the light pillar (fixes the dark red hands noted in main-010).
- Tested: build + game loads to the title with no page errors; the gameplay thread checked the wake-up frame (wake_fill.png).

## 2026-12-08 · main-010
- Gameplay 10-arms-and-squad-sync (hands.js, ch0.js, net.js): arms lit like the scene, thin veins glow only when casting, smaller and
  lower idle pose (director #7); co-op walk-and-talk stays in sync (one driver, gates check the whole squad, late joiner's wake-up ~3 s) (#18).
- Tested: solo short intro, "Follow VESTA", no enemies, no page errors. Note: in the pod wake-up the backlit hands read dark red-brown.

## 2026-12-08 · main-009
- Gameplay 09-lobby-fill (ch0.js, net.js, server/index.js, server/README.md): 4-letter room codes, ?create=1 private rooms, ?quick=1
  public quick-join; strict 3-player gate kept, but players wake straight away and walk Lab 7 as a lobby (try roles, objective
  "Waiting for your squad 1/3: names", C copies the invite link); squad stays for the next run. Director #14: waypoint holds at Mira's pod.
- UI 04-playtest-round2 (index.html, hud.js, ch0.js; ch0 3-way merged onto 09): location card top-centre about 4 s after control
  returns, waypoint pushed below it; lab-side blast door is an ivory panel with gold strips.
- Tested: new server boots; a client joined room ABCD and woke into the lobby with "Waiting for your squad 1/3: Tester"; solo short
  intro, "Follow VESTA", no enemies, no page errors. The location card's timing could not be checked in the slow headless browser.

## 2026-12-08 · main-008
- Gameplay 08-director-fixes (ch0.js, enemies.js, models.js, fx.js, spells.js): 10.6 s wake-up (hands + headache kept), then a
  walk-and-talk story with waypoints (old long film via ?intro=long); vent step = 6 serum canisters that burst; Precision room lit amber
  with closer, bigger, glowing sigils; ash/ember dissolve replaces blood and gibs (PEGI 12).
- Tested: short wake-up with hands and headache, "Follow VESTA" objective after it, no enemies in the lab, no page errors.

## 2026-12-08 · main-007
- UI 03-playtest-fixes (index.html, hud.js, menus.js, ch0.js): fonts self-hosted (no outside requests); warm Lab 7 palette (ivory walls,
  gold accents, amber alarm, soft-blue vault lights, warm fog, bloom threshold 1.6; cyan tube fluid kept); hint stacks above subtitles;
  locked element slots hidden, F ring hidden until bonded; pause hides an empty Objective; New Campaign / chapters start straight away
  with the saved difficulty (now a Settings row); first click or key on the chapter card starts play.
- Tested: title screen, wake-up to "Where am I?" in the warm lab, altar + Mender skill bar, no page errors.

## 2026-12-08 · main-006
- Gameplay 07-coop-hud-hooks (net.js, player.js): revive progress over the network drives G.player.reviveT / G.player.reviver
  (cleared 0.4 s after release); ally proxies expose bleed and shieldV; old "You're down" hint removed.
- Tested: solo smoke (no enemies, altar objective, no page errors). The gameplay thread tested the 2-player revive.

## 2026-12-08 · main-005
- UI 02-coop-hud (hud.js, index.html): LMB/RMB/Q/F skill bar with Q cooldown sweep, RMB greyed when mana is short, F fills with Wrath
  (old Wrath ring hidden once bonded); shield overlay on Life; downed overlay with bleed-out ring and revive bar; teammate bars from
  G.allies with markers for downed teammates; role card at an altar cradle (4 skills, 0/2 taken, ready pips).
- Tested: altar objective, binding Mender shows the Tide skill bar, no page errors.
- Optional hooks still open for gameplay: G.player.reviveT / G.player.reviver, allies' bleed and shieldV; drop the "You're down" hint in player.js.

## 2026-12-08 · main-004
- Gameplay 06-coop-server: co-op v1. New src/net/net.js and server/ (Node + ws room server on the host's computer, serves slinger.html,
  rooms of 3-5, nothing starts until 3 join; join with ?room=CODE&name=X). Squad wakes in their own pods (cinematic shifted per slot),
  named teammate avatars, altar waits for everyone, heal/Tide Shield/revive across the network, hold E to revive a downed teammate.
  Solo play (no room param) unchanged. Each player still runs their own enemies/objectives (no shared enemies yet).
- Canon docs updated: four elements chosen at the altar, co-op notes (CLAUDE.md, GAME_SCRIPT.md, agent briefs).
- New release file: main/slinger-server.zip (server + public/slinger.html; `npm install` then `npm start`).
- Tested: server boots and serves the game; a client joined room T (MIN_PLAYERS=1), got slot 2 and woke in its squad pod; solo
  smoke test: no enemies, altar objective, no page errors.

## 2026-12-08 · main-003
- UI 01-lab-restyle (ch0.js): Lab 7 restyled to the reference images (white sci-fi panels, cyan standing cryo tubes, round central
  platform, ceiling pipes/cables, hex floor graphics), softer lighting. 3-way merged onto the main-002 safe-zone lab (kept no zombie models).
- Gameplay 05-team-roles (12 files, new src/player/themes.js): altar with four bonding cradles; roles Vanguard (Ember), Conductor (Storm),
  Warden (Frost), Mender (new Tide element); Q = role skill; downed state with 25 s bleed-out (only with teammates); fewer health drops;
  Ch II/III unlocks become gauntlet upgrades.
- Tested: wake-up and "Where am I?" in the restyled lab, no enemies after the opening, altar objective shows, binding Mender switches the HUD to Tide.
- Open: HUD Q/F cooldown icons, shield bar, downed overlay (UI thread). CLAUDE.md / GAME_SCRIPT.md still say "three elements only".

## 2026-12-08 · main-002
- Gameplay 04-safe-zone (ch0.js): Lab 7 is a full safe zone. No Turned anywhere in the prologue (empty tanks, no range ambush,
  no lift wave); the Trial of Endurance is now "ignite 12 sigils in 45 s" (waves of 3, timer restarts if too slow).
- Smoke-tested: after skipping the opening, no enemies; objective "Vent the fire (0/12)"; no page errors.

## 2026-12-08 · main-001
- Base: gameplay 03-merged (hexagon research lab + shield pod hall, 5-pod squad row, no mobs in Lab 7, `menuCam`)
  on top of the build thread's HUD/fx fixes, wake-up arms + headache cinematic, title screen, chapter card, film-burn memories.
- Removed stray `src/levels/ch0.js.orig`. Smoke-tested: title screen, wake-up, headache, "Where am I?".
