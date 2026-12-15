# Slinger

First-person PvP "spell-slinger" game that runs in the browser: Duel (1v1) and Last Dose (3v3 / 5v5) on 7 arenas.
**Since main-063 (2026-12-14) Slinger is PvP only**: story mode, campaign and online co-op were removed (archived
in `/mnt/project-files/archive/main-062-story/`). `GAME_SCRIPT.md` is now lore and flavour (characters, world,
art direction), not a level script. PvP rules: `server/pvp.js`, `src/pvp/`, `PVP_UI.md`, `KARMA_UI.md`.

## Stack
- Vanilla JavaScript ES modules + **Three.js**, bundled with **esbuild** into one IIFE (`dist/game.js`).
- No external assets: geometry, textures and audio are all generated in code.
- All CSS and DOM live in `index.html`.

## Setup and build
Current progress and the next tasks are in **`NEXT_STEPS.md`**.
```bash
npm install
```
```bash
npx esbuild src/main.js --bundle --format=iife --minify --outfile=dist/game.js && cp index.html dist/index.html
```
Run this after every change. The build passing is the minimum bar; it does not prove the game runs.

## Layout
- `src/main.js`: game loop and states (loading / menu / playing / paused); title backdrop is an arena (`?backdrop=ID`)
- `src/engine/`: renderer + post-processing grade shader, input, procedural audio, materials, textures, particles, lights, fx
- `src/player/`: `player.js` (movement/health), `hands.js` (first-person arms), `spells.js` (casting), `elements.js`
- `src/player/avatar.js`: remote player bodies (the five characters as cosmetic avatars); `characters.js` names by room slot
- `src/pvp/`: `pvp.js` (client match, server-tested shots), `lastdose.js` (karma/serum mode)
- `src/net/net.js`: rooms, quick match, rejoin, state relay
- `src/enemies/enemies.js`: an empty stub (PvP has no AI enemies; kept so engine hooks like `G.enemies.list` stay valid)
- `src/levels/`: `arenas.js` (the 7 PvP maps), `common.js`
- `src/game/`: `director.js` (slim arena director: objective line, subtitles), `ctx.js`
- `src/ui/`: `hud.js`, `menus.js`, `pvp.js`, `karma.js`, `minimap.js`, `menufx.js`, `touchskin.js`, `portal.js`
- `server/`: Node + ws PvP server (`index.js` rooms, `pvp.js` authoritative rules + hit tests)

## Canon rules (never contradict the design bible)
- Players fight with their **bare hands and the SLINGER gauntlets**. **No guns**, ever.
- **Four roles, picked each match:** **Ember** (Vanguard), **Storm** (Conductor), **Frost** (Warden), **Tide** (Mender). Roles and skills live in `src/player/themes.js`; PvP numbers in `server/pvp-tuning.json`.
- **Online only:** server in `server/` (run `npm install && npm start`); Play on the title quick-matches; `?pvp=1v1&room=CODE&name=You` joins a room.
- Characters (Kael, Sable, Oren, Nadia, Wren) are cosmetic avatars with names; their backstory is flavour in `GAME_SCRIPT.md`.

## Art direction
**"Illuminated reliquary"**: soot black, bone ivory (`--bone #e8dcc0`), ember orange accent (`--el`, element-tinted in play).
Fonts are Cinzel (titles) and Rajdhani (UI). The HUD is **holographic and gauntlet-projected**: corner
brackets, scanlines, element-tinted glow, and the centre of the screen kept clear for aiming.

## Colour reference
| Element | CSS tint (`--el`) | | Speaker | Subtitle colour |
|---|---|---|---|---|
| Ember | `#ff7a2a` | | Kael | `#ffb070` |
| Storm | `#6aa8ff` | | Sable | `#b8a8ff` |
| Frost | `#8ef0ff` | | VESTA | `#8fd8ff` |
| | | | Oren | `#9ff0c8` |
| | | | Tink | `#ffc24a` |
| | | | Mira | `#ff9ec4` |
| | | | Patient Zero | `#e070ff` |

Element tints are defined in `src/player/elements.js` (`css`); speaker colours are in `index.html` (`#subtitle[data-who=…]`).
