# Slinger server: how to run it

Slinger is an online PvP game, so every match needs this server: Duel (1v1) and Last Dose (3v3, 5v5).
**New in gameplay 58:** one quick-match queue, parties, auto-balanced teams and host room settings. If you have an older
`slinger-server` folder, replace it with this one (unzip, then `npm install` once).

## A. Play on your own laptop (Windows)

**First time only**
1. Install Node.js: go to nodejs.org, click the **LTS** download, install with the default options.
2. Unzip `slinger-server.zip` (right-click → Extract All).
3. Open the `slinger-server` folder, click the address bar, type `cmd`, press Enter.
4. In the black window type `npm install` and press Enter.

**Every time you play**
1. Open the folder, type `cmd` in the address bar, press Enter.
2. Type `npm start` and press Enter. If Windows Firewall asks, tick **Private networks** and click **Allow**.
3. Keep that window open. To stop the server, click it and press **Ctrl + C** (or close it).

The window prints the links to use:
- `On this computer: http://localhost:8787/` (for you)
- Under **Friends on your Wi-Fi**, links with your laptop's address (like `http://192.168.x.x:8787/`) for friends on the same Wi-Fi or phone hotspot:
  - The plain address opens the game. **Play** on the title puts you straight into a quick match.
  - `?quick=1&pvp=3v3` quick-matches into a public 3v3 room.
  - `?create=1&pvp=1v1` makes a new private 1v1 room. Share the 4-letter code it shows.

  If several addresses are listed, the first is usually your Wi-Fi. Try an "Other address" only if the first doesn't load.

The server is hardened for hosting on a laptop:
- Broken or spammy messages are dropped, and a client that floods is disconnected.
- A problem in one room is logged and never stops the other rooms.
- If you see `[error]` lines, you can keep playing. Please send them to us.

**After a session, send the `matches.csv` (in this folder) or the `npm run report` output.** The server adds one line per
round to `matches.csv`: map, mode, round length, first kill, how people died, themes, winner, ping. It stays on this computer
and is never sent anywhere. To turn it off, start with `set TELEMETRY=off` then `npm start` (Windows), or
`TELEMETRY=off npm start` (Mac/Linux).

## B. How friends join

Everyone opens the game from the server link (not from the artifact preview), then clicks **Play**:
- **Play = quick match.** Everyone who clicks Play waits in one queue, and the match grows with the crowd:
  2 players = Duel 1v1, 3 = Duel where the winner stays and the others take turns, 4-5 = Last Dose 2v2,
  6-9 = 3v3, 10 = 5v5. Players who don't fit sit out one round and rotate in. A short "Match found" check asks
  everyone to accept first (10 s). While you wait you can practise in the range; it closes when the match is found.
- **Teams are balanced automatically** (friends in a party always play on the same team).
- **Party:** make a party and send the party link; whoever opens it joins you, and the leader's Play queues everyone together.
- **Private room:** one player clicks **Create private room** and shares the 4-letter code or the invite link.
  The host can set the mode (auto, 1v1, 2v2, 3v3, 5v5), rounds, Karma speed and the Karma Tide, then presses **Start**.
- After a match, **Back to queue** puts you straight into the next search.

Direct link (replace the address and name): `http://ADDRESS:8787/?pvp=1v1&room=DUEL&name=YourName`

If a friend's page won't load: check they typed the address exactly (with `:8787`), set your network to
**Private** in Windows Settings → Network, and allow Node.js in the firewall. Some phone hotspots block
devices from seeing each other; Windows **Mobile hotspot** on your laptop avoids that.

## C. Hosting it on the internet (friends anywhere)

The server is a normal Node.js web app. It serves the game page and the multiplayer connection
(WebSocket at `/ws`) on one port, so any host that runs Node.js and allows WebSockets works.

What a host needs:
- **Start command:** `npm install` then `npm start` (or `node index.js`).
- **Port:** the server listens on the `PORT` environment variable (default 8787). Hosts such as Render,
  Railway and Fly.io set `PORT` for you; nothing to change.
- **HTTPS / WSS:** when the page is opened over `https://`, the game automatically connects with secure
  WebSockets (`wss://same-host/ws`). Hosts like Render give you HTTPS for free, so this just works.
- **Always on:** free plans often sleep when idle and take up to a minute to wake on the first visit.

Option 1, a Node host (simplest): create a new "Web Service", upload this folder (or push it to a GitHub
repo), set the start command to `npm start`, and open the URL the host gives you, e.g.
`https://slinger-yourname.onrender.com`. Share that link; everyone joins from anywhere.

Option 2, a small VPS (any Linux server): install Node.js, copy this folder, run `npm install`, then keep
`npm start` running with a process manager (for example `npx pm2 start index.js`). Open port 8787 in the
firewall, or put it behind a web server like Caddy or nginx with HTTPS on port 443 that forwards to 8787
(WebSocket forwarding must be enabled).

Option 3, keep it on your laptop: a tunnel tool such as Cloudflare Tunnel can give your running laptop
server a public https link. Your laptop must stay on.

## Settings (optional)
- `PORT=9000 npm start` changes the port.
- `READY_S=10` (match-found accept time), `COUNTDOWN_S=3` (room start countdown).
- Player ratings for team balance are kept in `mmr.json` next to `index.js` (delete it to reset; `MMR_FILE=off` keeps none).
- PvP numbers are in `pvp-tuning.json`; maps are in `maps/`.
