# Karma / Last Dose HUD (src/ui/karma.js, UI 22)

One HUD serves PvP "Last Dose" and the story campaign. It turns on by itself when it finds data, and stays off otherwise.

## PvP (on when `G.pvp.rules === 'lastdose'`)
Reads the fields in PVP_UI.md, section "Last Dose": karma, karmaRate, serums, serumMax, immuneT, injectT, injectMax (default 1.2),
inTide, turned, tide {r, next, nextR, t}, tree {x, z, r, holder: null|'A'|'B'|'contested'}, vials [{id,x,y,z}],
players[].karma/serums/turned, stats [{id,name,team,k,a,d,serumsTaken,turned,dmg}], mvp.
- `G.pvpUI.turn()` plays the purple collapse when I turn (call once). `turned: true` then shows "Turned · Spectating".
- Touch G button calls `G.pvp.onInject()`.
- Feed rows with `cause: 'turned'` (or no killer) read "<victim> turned".
- Tab board and round/match cards switch to K / A / D / Serums / Turned / Dmg + MVP badge when `stats` is present.
- `roundReason: 'draw'` is supported.
- Minimap is shown in Last Dose (top-left): tide ring (outside shaded), dashed next ring, tree icon tinted by holder, vials.

## Story mode (gameplay 50): on when `G.player.karma != null` while playing
Set on G.player: karma (0-100), karmaRate (per s, negative = cleansing), serums, serumMax (2), immuneT, injectT, injectMax, inHazard (bool, shows the tide chip/edge).
Injecting: touch G calls `G.player.onInject()` (or `G.spells.inject()` if that exists).
Set on G.level: `saplings: [{x, z, r, awake}]` and `vials: [{id, x, y, z}]`.
- Near a sapling with awake=false: "Dormant sapling · Hold E to wake the tree" (with locked=true: "Dormant sapling · Not ready to wake yet"; level code wakes it). Please use the same text for the D.interact prompt.
- Inside an awake sapling: "Safe zone · Karma cleansing · checkpoint". Saplings show on the minimap and compass.

## Hooks for other code
- `G.mapOverlay(ctx, toMap, scale, R, u)`: minimap.js calls it every redraw (karma.js owns it).
- `G.karmaUI.turn()`: the same as G.pvpUI.turn().

## Demo
`index.html?pvpdemo=3v3&ld=1` (add `&ldk=85`, `&ldi=3` for immunity, `&ldj=0.6` for injecting, `&ldtide=1`).
