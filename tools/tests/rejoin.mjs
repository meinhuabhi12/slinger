// gameplay 47: a dropped tab rejoins mid-match within 60 s and gets its seat, character, role and position back (PvP-only since main-063).
// Needs the server on :8787 started with a short pick phase:  PVP_PICK_S=6 PORT=8787 node server/index.js
// Part 0 starts its own server on :8788 (AWAY_S=3) to check that an unclaimed seat is freed.
// Usage: node tools/tests/rejoin.mjs [pvp|expiry|all]
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const which = process.argv[2] || 'all';
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'OK  ' : 'FAIL', m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');

// ---- part 0: seat expiry, with ws bots against a private server ----
if (which === 'all' || which === 'expiry') {
  const srv = spawn('node', ['index.js'], { cwd: path.join(root, 'server'), env: { ...process.env, PORT: '8788', AWAY_S: '3' }, stdio: 'ignore' });
  await sleep(800);
  const WS = require(process.env.NODE_PATH ? path.join(process.env.NODE_PATH, 'ws') : 'ws');
  const bot = (name, key) => new Promise((res) => { const w = new WS('ws://localhost:8788/ws'); w.last = null; w.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'room') w.last = m; if (m.t === 'welcome') w.welcome = m; }); w.on('open', () => { w.send(JSON.stringify({ t: 'join', room: 'EXPY', pvp: '1v1', name, key })); res(w); }); });
  const a = await bot('Ann', 'ka'), c = await bot('Cal', 'kc');
  await sleep(400);
  ok(a.last?.started && a.last.players.length === 2, 'expiry: 2 bots started a 1v1');
  c.close(); await sleep(400);
  ok(a.last.players.length === 2 && a.last.players.find((p) => p.name === 'Cal')?.away > 0, 'expiry: dropped player keeps the seat, marked away');
  const c2 = await bot('cal', 'other'); await sleep(400);
  ok(c2.welcome?.rejoin && c2.welcome.id === c.welcome.id && c2.welcome.slot === c.welcome.slot, 'expiry: same name (any case) rejoins the same id/slot');
  ok(!a.last.players.find((p) => p.name === 'Cal')?.away, 'expiry: back, no longer away');
  c2.close(); await sleep(3600);
  ok(a.last.players.length === 1, 'expiry: seat freed after AWAY_S');
  const d = await bot('Dee', 'kd'); await sleep(300);
  ok(!d.welcome, 'expiry: a stranger still cannot join mid-run');
  a.close(); d.close(); srv.kill();
}

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errs = [];
const open = async (url, tag) => {
  const p = await browser.newPage({ viewport: { width: 400, height: 225 } }); // a new context: no localStorage from before
  p.on('pageerror', (e) => errs.push(tag + ' ' + e.message));
  await p.addInitScript(() => localStorage.setItem('slinger_settings', JSON.stringify({ quality: 'low' })));
  await p.goto(url); await p.waitForFunction(() => window.__slinger?.game.state === 'menu' || window.__slinger?.game.state === 'intro' || window.__slinger?.G?.pvp, null, { timeout: 150000 });
  return p;
};
const waitG = (p, s) => p.evaluate(async (s) => { const G = window.__slinger.G, t0 = G.time; while (G.time < t0 + s) await new Promise((r) => setTimeout(r, 100)); }, s);

// ---- part 2: PvP 1v1, a player drops mid-round and comes back ----
if (which === 'all' || which === 'pvp') {
  const room = 'V' + Math.floor(Math.random() * 900 + 100);
  const a = await open(`http://localhost:8787/?pvp=1v1&room=${room}&name=Ana`, 'a'), b = await open(`http://localhost:8787/?pvp=1v1&room=${room}&name=Bo`, 'b');
  for (const p of [a, b]) await p.waitForFunction(() => window.__slinger.G.pvp?.phase === 'live' && window.__slinger.G.pvp.freeze === 0, null, { timeout: 150000 });
  await b.evaluate(() => { const { G } = window.__slinger; G.player.pos.x += 1.5; });
  await waitG(b, 1);
  const pv = (p) => p.evaluate(() => { const { G, Net } = window.__slinger; return { on: !!G.pvp?.on, phase: G.pvp?.phase, winner: G.pvp?.winner, me: Net.id, hp: Math.round(G.player.health), pos: [G.player.pos.x, G.player.pos.z].map((v) => +v.toFixed(1)), away: Net.awayList(), theme: G.spells.theme?.id, state: G.game.state }; });
  const b0 = await pv(b); console.log('pvp before', JSON.stringify(b0));
  await b.close();
  await waitG(a, 2);
  const a1 = await pv(a); console.log('pvp dropped', JSON.stringify(a1));
  ok(a1.away.length === 1 && !a1.winner, 'pvp: no forfeit while the seat is held');
  const b2p = await open(`http://localhost:8787/?pvp=1v1&room=${room}&name=Bo`, 'b2');
  try { await b2p.waitForFunction(() => window.__slinger.G.pvp?.on && window.__slinger.game.state === 'playing', null, { timeout: 90000 }); }
  catch (e) { console.log('pvp rejoin stuck', JSON.stringify(await b2p.evaluate(() => { const { G, Net } = window.__slinger; return { st: window.__slinger.game.state, pvp: G.pvp && { on: G.pvp.on, phase: G.pvp.phase }, net: { id: Net.id, pvp: Net.pvp, started: Net.started, err: Net.error, ready: Net.ready } }; })), errs); }
  await waitG(b2p, 1.5);
  const b2 = await pv(b2p), a2 = await pv(a); console.log('pvp back', JSON.stringify(b2), JSON.stringify(a2));
  ok(b2.me === b0.me && b2.phase === 'live', 'pvp: same player, back in the live round');
  ok(Math.hypot(b2.pos[0] - b0.pos[0], b2.pos[1] - b0.pos[1]) < 2.5, `pvp: body where it stood (${b2.pos} vs ${b0.pos})`);
  ok(b2.theme === b0.theme, `pvp: same role (${b2.theme})`);
  ok(a2.away.length === 0 && !a2.winner, 'pvp: match goes on');
  await a.close(); await b2p.close();
}
console.log(errs.slice(0, 10).join('\n') || 'no page errors');
console.log(fails ? `FAIL (${fails})` : 'PASS');
await browser.close();
process.exit(fails ? 1 : 0);
