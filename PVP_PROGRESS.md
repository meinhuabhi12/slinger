# PvP progression and Locker contract (gameplay 60)

Everything here is local to the player's browser (saveData key `slinger_progress`). Nothing is server-side or paid,
and every unlock is cosmetic. Gameplay owns `src/pvp/progress.js`. UI draws the screens from what is described below.

## XP and levels
- Per match: win 150, loss or draw 75, kill 15, assist 5, serum picked up 5, every 10 s holding the Tree 5,
  first match of the day +100 (local date).
- Levels go from 1 to 40. The XP from level L to L+1 is `300 + 60 x L`. Level 40 is the cap, and its bar stays full.
- Only finished matches count, and only if you played at least one round. A match that ends in the pick phase gives
  nothing, and the practice range gives no XP.
- The server sends each player a `pvsum` when the match ends. The client turns it into XP (`Pvp.onSum` ->
  `Locker.award`).

## G.pvp.xp (match card)
G.pvp.xp is set when the summary arrives, which is just before the server's `over` state. It holds:
`{ level, xp, need, gain, levelUp, from: { level, xp }, lines: [{ id, label, xp }], unlocks: [{ kind, id, name }],
challenges: [{ id, name, title }], max }`
- `lines` is the breakdown: result, kills, assists, serums, tree, daily. Lines worth 0 are left out.
- `unlocks` lists what this match unlocked, both levels and challenge titles. `kind` is skin, wrap, title, bloom or veins.
- `from` is the bar before the match. Use it to animate a level-up across levels.

## G.locker (Locker screen)
Read-only properties:
- `level`, `xp`, `need`, `max`, `total`
- `title` (display text) and `titleId`
- `equipped`: `{ skin: { ember: id, ... }, wrap, title, bloom, look, veins }`
- `stats`: `{ matches, wins, duelWins, total }`
- `version`: goes up on every change, so the UI can poll it

Methods:
- `catalog()` returns `{ skins, wraps, titles, blooms, looks, veins }`. Each item is
  `{ kind, id, name, level, owned, equipped, unlock: 'Level 6' | 'Challenge: Ghost' | 'Free', css? }`.
  Skins also carry `element`. Titles carry `gold` (only "Slinger") or `challenge`.
- `challenges()` returns `[{ id, name, desc, title, goal, cur, done }]`.
- `equip(kind, id, element?)` returns true, or false if the item is locked.
  - `kind` is skin, wrap, title, bloom, look or veins.
  - `id` null goes back to the default. For skins, also pass the element: `equip('skin', null, 'ember')`.
  - For veins, pass true or false.
- `fresh()` returns unlock keys the player has not seen yet (`'skin:ember_blue'`, `'title:c_ghost'`), for "new" dots.
  `seen(keys?)` marks them as seen.
- `netProfile()` returns `{ xl, ti, lk, gv }`. It is sent in my state, so other players see my level, title, look and
  gold veins.

## What each unlock does in game
- **Element skins** (levels 2, 6, 10 ... 38): recolour MY hands, my own shots and tracers, and my flashes. Other players
  always see the standard element colours, so enemy fire stays readable.
- **Hand wraps** (levels 3, 7 ... 39): first-person bracer, ring and sleeve materials.
- **Titles** (levels 4, 8 ... 40, plus 10 challenge titles): shown on the scoreboard (`G.pvp.players[].title`) and
  under teammates' name tags. "Slinger" at level 40 is gold.
- **Bloom** (levels 5, 15, 25, 35): the colour of the ring when I spawn.
- **Gold veins** (level 40): my veins glow gold, and other players see a gold accent stripe on my avatar.
- **Looks**: Kael, Sable, Oren, Nadia, Wren. All five are free. Others see the body I pick. With none picked, it is my
  room slot's character, as before.

## Scoreboard
`G.pvp.players[]` rows now carry `lvl` (1-40 or null) and `title` (display text or null). Peer data is checked: the
level is clamped, and unknown title ids are dropped. Teammates' name tags read "12 · Name · Role", with the title on a
second line. Enemies still get no tag.

## Challenges (each gives a title)
| id | Challenge | Title |
|---|---|---|
| lastbreath | Win a round after reaching 90% Karma | Last Breath |
| sharp | 3 headshots in one round | Sharpshooter |
| rootbound | Hold the Tree for 60 s in one match | Rootbound |
| sweep | Take down the whole enemy team in one round (2+ enemies) | Clean Sweep |
| hoarder | Pick up 5 serums in one match | Vial Hoarder |
| ghost | Win a round without taking any damage (alive at the end) | Ghost |
| comeback | Win a match after being 0-2 down | Never Turned |
| longshot | Take someone down from 30 m or more | Long Shot |
| duelist | Win 5 Duel matches (running total) | Duelist |
| regular | Finish 25 matches (running total) | Lab Regular |
