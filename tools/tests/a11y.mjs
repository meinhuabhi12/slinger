// gameplay 63: accessibility settings (headless, no server). node tools/tests/a11y.mjs   (DIST=dist dir)
// Colour-blind team colours: G.teamColors + CSS variables, enemy outlines recolour live (default keeps the map's own
// outline tint), teammate tags use the ally colour, and the Tree ring uses the enemy colour; vertical sensitivity
// ratio and invert Y scale the pitch.
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/'); const { chromium } = require('playwright');
const root = process.env.DIST || path.resolve('dist'), PORT = +(process.env.PORT || 8776);
const srv = http.createServer((q, r) => { fs.readFile(path.join(root, 'slinger.html'), (e, d) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(d); }); }).listen(PORT);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
await page.addInitScript(() => localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })));
await page.goto(`http://localhost:${PORT}/?online=0`);
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
let fails = 0; const ok = (c, n, i) => { console.log((c ? 'OK   ' : 'FAIL ') + n + (i !== undefined ? ' ' + JSON.stringify(i) : '')); if (!c) fails++; };
const ev = (f, a) => page.evaluate(f, a);
await ev(async () => { const S = window.__slinger, G = S.G;
  G.pvp = { on: true, mode: '3v3', phase: 'live', map: 'cinderworks', mapId: 'cinderworks', myTeam: 'A', me: 'me', players: [{ id: 'me', team: 'A' }, { id: 7, team: 'B' }, { id: 9, team: 'A' }], revealed: [], score: { A: 0, B: 0 }, feed: [] };
  await S.game.enterPvp('cinderworks'); G.player.damage = () => {};
  const mk = (id, x, z) => S.Net.peers.set(id, { id, name: 'F' + id, slot: id, x, y: 0, z, yaw: 0, s: { x, y: 0, z, yaw: 0, theme: 'warden', alive: true, lvl: G.level.id, hp: 150, max: 150 } });
  mk(7, 2, 2); mk(9, -2, 2); window.__iv = setInterval(() => S.Net.updateAvatars(0.05), 50); });
await page.waitForTimeout(2500);
const look = () => ev(() => { const S = window.__slinger, G = S.G, rim = S.Net.peers.get(7).avatar.getObjectByName('rim');
  return { mode: G.teamColors?.mode, foe: G.teamColors?.foe, ally: G.teamColors?.ally, cssFoe: document.documentElement.style.getPropertyValue('--team-foe'), cssAlly: document.documentElement.style.getPropertyValue('--team-ally'),
    col: rim?.userData.col.getHex(), mapFoe: G.level.env.foeOutline ?? null }; });
const d = await look();
ok(d.mode === 'default' && d.ally === '#5ab8ff' && d.cssFoe === '#ff3b3b' && d.cssAlly === '#5ab8ff', 'default: blue / red, CSS variables set', d);
ok(d.mapFoe != null && d.col === d.mapFoe, 'default keeps the map\'s own enemy outline tint (#42)', d);
const set = async (m) => { await ev((m) => { window.__slinger.G.settings.teamColors = m; }, m); await page.waitForTimeout(800); return look(); };
const o = await set('orange');
ok(o.mode === 'orange' && o.foe === '#ff8a1a' && o.cssFoe === '#ff8a1a' && o.col === 0xff8a1a, 'blue / orange: G.teamColors, CSS and the live enemy outline', o);
const y = await set('yellow');
ok(y.foe === '#ffd21a' && y.col === 0xffd21a && y.ally === '#4a9cff', 'blue / yellow applies the same way', y);
const bad = await set('nope');
ok(bad.mode === 'default', 'unknown setting falls back to default', bad.mode);
// sensitivity: same dy, ratio 0.5 halves the pitch change; invert Y flips it
const pitch = (sy, inv) => ev(([sy, inv]) => { const S = window.__slinger, G = S.G, P = G.player; G.settings.sensY = sy; G.settings.invertY = inv; P.pitch = 0; S.Input.dy = 100; S.Input.dx = 0; const cine = G.cine; G.cine = null; P.update(0); G.cine = cine; S.Input.dy = 0; return +P.pitch.toFixed(4); }, [sy, inv]);
const p1 = await pitch(1, false), p05 = await pitch(0.5, false), pinv = await pitch(1, true);
ok(p1 < 0 && Math.abs(p05 - p1 / 2) < 1e-3 && Math.abs(pinv + p1) < 1e-3, 'vertical sensitivity ratio scales pitch; invert Y flips it', { p1, p05, pinv });
ok(!errs.length, 'no page or console errors', errs.slice(0, 4));
await b.close(); srv.close();
console.log(fails ? `FAIL (${fails})` : 'PASS'); process.exit(fails ? 1 : 0);
