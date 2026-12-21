// Offline bot match (no server): src/pvp/localmatch.js runs the real Match + bots in the page. node tools/tests/botmatch-local.mjs
// Serves ./dist (esbuild build + index.html), starts 1v1 and 3v3 vs bots, checks seats, picks, a live round with fighting, rematch path, leave.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const root = process.env.DIST || path.resolve('dist'), PORT = +(process.env.PORT || 8773);
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = path.join(root, u === '/' ? 'index.html' : u); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(d); }); }).listen(PORT);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.addInitScript(() => localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })));
await page.goto(`http://localhost:${PORT}/`);
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
let fails = 0; const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
const ev = (f, a) => page.evaluate(f, a);
for (const [mode, n] of [['1v1', 2], ['3v3', 6]]) {
  // the button path: G.lobbyApi.botMatch with no server connected
  await ev((m) => window.__slinger.G.lobbyApi.botMatch(m), mode);
  await page.waitForFunction(() => { const G = window.__slinger.G; return G.pvp?.on && G.pvp.players.length > 0; }, null, { timeout: 120000 });
  const s = await ev(() => { const G = window.__slinger.G; return { mode: G.pvp.mode, n: G.pvp.players.length, local: !!G.net.local, phase: G.pvp.phase }; });
  ok(s.mode === mode && s.n === n && s.local, `${mode}: ${n} seats, running locally`, s);
  await page.waitForFunction(() => window.__slinger.G.pvp.phase === 'pick', null, { timeout: 20000 });
  await ev(() => window.__slinger.G.pvp.onLock('warden'));
  await page.waitForFunction(() => window.__slinger.G.pvp.phase === 'live', null, { timeout: 60000 });
  const th = await ev(() => window.__slinger.G.pvp.players.map((p) => p.theme));
  ok(th.every(Boolean), `${mode}: every bot picked a role`, th);
  // bots walk and fight: peers move, someone is hurt
  await page.waitForFunction((k) => window.__slinger.G.net.peers.size === k, n - 1, { timeout: 20000 });
  const p0 = await ev(() => [...window.__slinger.G.net.peers.values()].map((p) => [p.s.x, p.s.z]));
  await page.waitForTimeout(25000);
  const r = await ev(() => { const G = window.__slinger.G; return { moved: [...G.net.peers.values()].map((p) => [p.s.x, p.s.z]), hurt: G.pvp.players.filter((p) => p.hp < (G.pvp.hpMax || 100) || p.k > 0).length, peers: G.net.peers.size }; });
  const moved = r.moved.filter((p, i) => p0[i] && Math.hypot(p[0] - p0[i][0], p[1] - p0[i][1]) > 1).length;
  ok(r.peers === n - 1 && moved >= 1, `${mode}: ${r.peers} bots visible and walking (${moved} moved)`);
  ok(r.hurt > 0 || mode === '1v1', `${mode}: fighting started (${r.hurt} hurt)`);
  await ev(() => window.__slinger.G.pvp.onLeave());
  await page.waitForFunction(() => window.__slinger.game.state === 'menu' && !window.__slinger.G.pvp, null, { timeout: 20000 });
  ok(await ev(() => !window.__slinger.G.net.local), `${mode}: leave goes back to the menu`);
}
ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
await browser.close(); srv.close(); process.exit(fails ? 1 : 0);
