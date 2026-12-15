# Slinger

First-person PvP "spell-slinger" browser game (Duel 1v1 and Last Dose 3v3 / 5v5). Vanilla JS + Three.js, bundled with esbuild. All assets are generated in code.

## Build the client
```bash
npm install
npx esbuild src/main.js --bundle --format=iife --minify --outfile=dist/game.js && cp index.html dist/index.html
```
Open `dist/index.html` in a browser.

## Multiplayer server
The Node + ws PvP server is in [`server/`](server/) (also shipped separately as `slinger-server.zip`). See `server/START-HERE.md`.
```bash
cd server
npm install
npm start
```

## More
- `CLAUDE.md`: project layout, canon rules, art direction
- `NEXT_STEPS.md`: current tasks
- `CHANGELOG.md`: build history (this commit = main-087)
