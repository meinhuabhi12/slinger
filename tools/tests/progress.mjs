// gameplay 60: local progression + Locker (headless, no server). node tools/tests/progress.mjs   (DIST=dist dir)
// XP lines and the first-match-of-the-day bonus, the level curve (300 + 60 x level), level unlocks, challenges ->
// titles, equip rules (locked items refused), skins/wraps/gold veins reach the hands, save + reload, a tampered save
// is cleaned, level 40 cap, scoreboard level/title rows, name tags build, and no XP in the practice range.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const root = process.env.DIST || path.resolve('dist');
const PORT = +(process.env.PORT || 8774);
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0] === '/' ? 'slinger.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(d); }); }).listen(PORT);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.addInitScript(() => { if (!sessionStorage.getItem('t60')) { sessionStorage.setItem('t60', '1'); localStorage.removeItem('slinger_progress'); } localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })); });
const boot = async () => { await page.goto(`http://localhost:${PORT}/?online=0`); await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 }); };
await boot();
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
const ev = (f, a) => page.evaluate(f, a);
const need = (l) => 300 + 60 * l;
const SUM = { won: false, draw: false, rules: 'lastdose', mode: '3v3', k: 0, a: 0, d: 1, serums: 0, treeS: 0, heads: 0, hsBest: 0, longK: 0, sweeps: 0, lastBreath: 0, ghost: 0, comeback: false };
// award through the real client path (Pvp.onSum) with a stand-in match
const award = (s) => ev((s) => { const S = window.__slinger, G = S.G; G.pvp = { on: true, me: 1, players: [] }; S.Pvp.onSum(s); const X = G.pvp.xp; G.pvp = null; return X; }, { ...SUM, ...s });

const L0 = await ev(() => { const L = window.__slinger.G.locker; const c = L.catalog(); return { level: L.level, xp: L.xp, need: L.need, title: L.title, n: { skins: c.skins.length, wraps: c.wraps.length, titles: c.titles.length, blooms: c.blooms.length, looks: c.looks.length }, ch: L.challenges().length, owned: c.skins.filter((x) => x.owned).length }; });
ok(L0.level === 1 && L0.xp === 0 && L0.need === need(1) && L0.title === 'Recruit', 'fresh profile: level 1, 0 XP, Recruit', L0);
ok(L0.n.skins === 10 && L0.n.wraps === 7 && L0.n.titles === 19 && L0.n.blooms === 5 && L0.n.looks === 8 && L0.ch === 10 && L0.owned === 0, 'catalog: 10 skins, 7 wraps, 9 level + 10 challenge titles, 5 blooms, 8 looks, 10 challenges', L0);
ok(await ev(() => window.__slinger.G.locker.equip('skin', 'ember_blue') === false && window.__slinger.G.locker.equip('title', 'karma_master') === false), 'locked items cannot be equipped');

// loss: 75 + first match of the day 100
const x1 = await award({ k: 2, a: 1, serums: 1, treeS: 25 });
ok(x1 && x1.gain === 75 + 30 + 5 + 5 + 10 + 100 && x1.lines.some((l) => l.id === 'daily') && x1.level === 1 && x1.xp === 225 && x1.need === need(1) && !x1.levelUp, 'loss: 75 + 2 kills + assist + serum + 25 s Tree (10) + first today (100)', x1);
const x2 = await award({ won: true });
ok(x2.gain === 150 && !x2.lines.some((l) => l.id === 'daily') && x2.levelUp && x2.level === 2 && x2.xp === 225 + 150 - need(1) && x2.unlocks.some((u) => u.kind === 'skin' && u.id === 'ember_blue'), 'win: 150, no second daily bonus, level 2 unlocks Blue Flame', { gain: x2.gain, level: x2.level, xp: x2.xp, unlocks: x2.unlocks });
ok(x2.from.level === 1 && x2.from.xp === 225, 'xp.from has the bar before the match', x2.from);

// grind to level 6: unlocks at 3 (wrap), 4 (title), 5 (bloom), 6 (skin)
const seen = [];
for (let i = 0; i < 12; i++) { const x = await award({ won: true, k: 5 }); seen.push(...x.unlocks.map((u) => u.kind + ':' + u.id)); }
const st = await ev(() => { const L = window.__slinger.G.locker; return { level: L.level, xp: L.xp, total: L.total }; });
let sumNeed = 0; for (let l = 1; l < st.level; l++) sumNeed += need(l);
ok(st.total === sumNeed + st.xp, 'total XP = all levels climbed + XP into this level', st);
ok(st.level >= 6 && ['wrap:ember_weave', 'title:spellweaver', 'bloom:ember', 'skin:storm_violet'].every((k) => seen.includes(k)), 'levels 3-6 unlock Ember Weave, Spell-Weaver, Ember Bloom, Violet Storm', { level: st.level, seen });

// equip -> the game: skin on my hands, wrap on my bracers, title in my net profile
const eq = await ev(() => {
  const S = window.__slinger, L = S.G.locker, H = S.G.hands;
  const r = { skin: L.equip('skin', 'ember_blue'), wrap: L.equip('wrap', 'ember_weave'), title: L.equip('title', 'spellweaver'), bloom: L.equip('bloom', 'ember'), look: L.equip('look', 'sable') };
  H.setElement('ember', true);
  r.hand = H.color.toArray().map((v) => +v.toFixed(2)); r.bracer = H.wrap.bracer.color.getHex(); r.prof = L.netProfile(); r.titleName = L.title; r.bloomHdr = L.bloomHdr();
  return r;
});
ok(eq.skin && eq.wrap && eq.title && eq.bloom && eq.look, 'owned items equip', eq);
ok(eq.hand[2] > eq.hand[0] && eq.bracer === 0x7a3a1a, 'Blue Flame turns my Ember hands blue; Ember Weave recolours the bracers', { hand: eq.hand, bracer: eq.bracer.toString(16) });
ok(eq.prof.xl >= 6 && eq.prof.ti === 'spellweaver' && eq.prof.lk === 'sable' && eq.prof.gv === 0 && eq.titleName === 'Spell-Weaver' && eq.bloomHdr, 'net profile: level, title, look', eq.prof);

// challenges -> titles
const xc = await award({ won: true, hsBest: 3, longK: 1, treeS: 61 });
ok(['sharp', 'longshot', 'rootbound'].every((id) => xc.challenges.some((c) => c.id === id)) && xc.unlocks.some((u) => u.id === 'c_sharp'), 'challenges complete: Sharpshooter, Long Shot, Rootbound', xc.challenges);
ok(await ev(() => window.__slinger.G.locker.equip('title', 'c_sharp') && window.__slinger.G.locker.title === 'Sharpshooter'), 'a challenge title can be equipped');
const xc2 = await award({ won: true, hsBest: 3 });
ok(!xc2.challenges.length, 'a challenge completes only once');
for (let i = 0; i < 5; i++) await award({ won: true, rules: 'duel', mode: '1v1' });
const ch = await ev(() => window.__slinger.G.locker.challenges());
ok(ch.find((c) => c.id === 'duelist').done && ch.find((c) => c.id === 'regular').cur === 21 && !ch.find((c) => c.id === 'regular').done && ch.find((c) => c.id === 'hoarder').cur === 1, 'running totals: Duelist after 5 Duel wins, Lab Regular 21/25, best serums 1/5', ch.map((c) => `${c.id}:${c.cur}/${c.goal}${c.done ? '!' : ''}`));
const fr = await ev(() => { const L = window.__slinger.G.locker, f = L.fresh(); L.seen(f.slice(0, 2)); return { n: f.length, after: L.fresh().length }; });
ok(fr.n > 4 && fr.after === fr.n - 2, '"new" unlock markers: fresh() / seen()', fr);

// no XP in the range
const rg = await ev(() => { const S = window.__slinger, G = S.G, t = G.locker.total; G.range = {}; G.pvp = { on: true, me: 1, players: [] }; S.Pvp.onSum({ won: true, k: 9 }); const x = G.pvp.xp; G.range = null; G.pvp = null; return { x: x || null, same: G.locker.total === t }; });
ok(!rg.x && rg.same, 'no XP from the practice range', rg);

// scoreboard rows + name tag (fake peer)
const sb = await ev(() => {
  const S = window.__slinger, G = S.G, N = S.Net;
  G.pvp = { on: true, me: 1, myTeam: 'A', players: [], feed: [], score: { A: 0, B: 0 } };
  N.peers.set(2, { id: 2, name: 'Mate', slot: 1, x: 0, y: 0, z: 0, yaw: 0, s: { theme: 'warden', xl: 12, ti: 'karma_master', lk: 'nadia', gv: 0 } });
  N.peers.set(3, { id: 3, name: 'Hax', slot: 2, x: 0, y: 0, z: 0, yaw: 0, s: { xl: 999, ti: '<b>owned</b>' } });
  S.Pvp.onState({ phase: 'live', t: 60, round: 1, win: 3, score: { A: 0, B: 0 }, players: [{ id: 1, name: 'Me', team: 'A' }, { id: 2, name: 'Mate', team: 'A' }, { id: 3, name: 'Hax', team: 'B' }] });
  const rows = G.pvp.players.map((p) => ({ id: p.id, lvl: p.lvl, title: p.title }));
  let tag = null; try { N.buildAvatar(N.peers.get(2)); tag = N.peers.get(2).avatarProf; N.peers.get(2).avatar?.parent?.remove(N.peers.get(2).avatar); } catch (e) { tag = 'ERR ' + e.message; }
  N.peers.delete(2); N.peers.delete(3); G.pvp = null;
  return { rows, tag };
});
const me = sb.rows.find((r) => r.id === 1), mate = sb.rows.find((r) => r.id === 2), hax = sb.rows.find((r) => r.id === 3);
ok(me.lvl >= 6 && me.title === 'Sharpshooter' && mate.lvl === 12 && mate.title === 'Deviation Master', 'scoreboard rows carry level + title (mine and a teammate\'s)', sb.rows);
ok(hax.lvl === 40 && hax.title === null, 'bad peer data: level clamped, unknown title dropped', hax);
ok(sb.tag?.startsWith('12|karma_master|nadia|0|'), 'teammate name tag builds with level, title and look', sb.tag);

// save + reload
const before = await ev(() => ({ level: window.__slinger.G.locker.level, xp: window.__slinger.G.locker.xp, eq: window.__slinger.G.locker.equipped }));
await boot();
const after = await ev(() => ({ level: window.__slinger.G.locker.level, xp: window.__slinger.G.locker.xp, eq: window.__slinger.G.locker.equipped }));
ok(JSON.stringify(before) === JSON.stringify(after), 'progress survives a reload', after);

// tampered save: level 3 with a level-40 title and someone else's skin
await ev(() => localStorage.setItem('slinger_progress', JSON.stringify({ v: 1, level: 3, xp: 99999, eq: { title: 'karma_master', skin: { ember: 'storm_gold', storm: 'ember_blue' }, wrap: 'obsidian_bands', veins: true } })));
await boot();
const tp = await ev(() => { const L = window.__slinger.G.locker; return { level: L.level, xp: L.xp, eq: L.equipped }; });
ok(tp.level === 3 && tp.xp <= need(3) && tp.eq.title === 'recruit' && !Object.keys(tp.eq.skin).length && tp.eq.wrap === null && tp.eq.veins === false, 'tampered save is clamped and cleaned', tp);

// level 40: cap, gold veins, Slinger title
await ev((n) => localStorage.setItem('slinger_progress', JSON.stringify({ v: 1, level: 39, xp: n - 10 })), need(39));
await boot();
const x40 = await award({ won: true });
const m40 = await ev(() => { const L = window.__slinger.G.locker, H = window.__slinger.G.hands; const r = { veins: L.equip('veins', 'gold'), title: L.equip('title', 'patient_zero'), max: L.max, level: L.level, gold: H.goldVeins }; return r; });
ok(x40.level === 40 && x40.max && x40.xp === x40.need && x40.unlocks.some((u) => u.kind === 'veins') && x40.unlocks.some((u) => u.id === 'patient_zero'), 'level 40: capped, full bar, Slinger + Gold Veins unlocked', { level: x40.level, xp: x40.xp, unlocks: x40.unlocks });
ok(m40.veins && m40.title && m40.gold && m40.max, 'gold veins + Slinger title equip, veins reach the hands', m40);
const x41 = await award({ won: true });
ok(x41.level === 40 && x41.gain === 150 && !x41.levelUp, 'XP past 40 does not overflow', { level: x41.level, gain: x41.gain });

ok(!errs.length, 'no page errors', errs.slice(0, 5));
await browser.close(); srv.close();
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
