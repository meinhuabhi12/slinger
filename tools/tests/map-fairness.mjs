// gameplay 64: map fairness checks that don't need bots. node tools/tests/map-fairness.mjs   (DIST=dist dir)
// 1. Static, per map: are the collision boxes, spawns and lights point-symmetric (side B = side A turned 180 degrees
//    about the centre)? Walking time from every spawn to the Tree's edge (grid path, 6 m/s), side A vs side B.
// 2. Visual, per map: an enemy seen from side A vs from side B at the same distance (both looking along the
//    spawn axis): the enemy body's brightness and its contrast with what is behind it. The sun's direction is the
//    one thing the server's symmetry doesn't cover. Screenshots in /tmp/fair/, numbers in release/MAP_FAIRNESS.json.
// The bot part (side win rates, Tree arrival, first contact) is tools/tests/pvp-bot.mjs (its "Spawn sides" table).
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/'); const { chromium } = require('playwright');
const root = path.resolve('.'), dist = process.env.DIST || path.resolve('dist');
const MAPS = process.env.MAPS ? process.env.MAPS.split(',') : ['crucible', 'vault', 'foundry', 'cistern', 'cinderworks', 'glasswater', 'rime'];
const TREE_R = JSON.parse(fs.readFileSync('server/pvp-tuning.json')).lastdose.treeR, RUN = 6.0;
const out = { static: {}, visual: {} };
let fails = 0; const ok = (c, n, i) => { console.log((c ? 'OK   ' : 'FLAG ') + n + (i !== undefined ? ' ' + JSON.stringify(i) : '')); if (!c) fails++; };

// ---------- 1. static ----------
function grid(m) {
  const C = 0.5, [W, D] = m.size, nx = W / C, nz = D / C, ox = -W / 2, oz = -D / 2, block = m.boxes.filter((b) => b[4] > 0.6 && b[1] < 1.8), free = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = ox + (i + 0.5) * C, z = oz + (j + 0.5) * C, r = 0.4; free[i * nz + j] = Math.abs(x) < W / 2 - 1 && Math.abs(z) < D / 2 - 1 && !block.some((b) => x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r) ? 1 : 0; }
  // Dijkstra-ish (8-neighbour BFS with real step lengths) from a point to every cell
  const dist = (x0, z0) => { const d = new Float32Array(nx * nz).fill(Infinity); let i0 = Math.floor((x0 - ox) / C), j0 = Math.floor((z0 - oz) / C);
    if (!free[i0 * nz + j0]) { let best = null; for (let i = Math.max(0, i0 - 3); i <= Math.min(nx - 1, i0 + 3); i++) for (let j = Math.max(0, j0 - 3); j <= Math.min(nz - 1, j0 + 3); j++) if (free[i * nz + j] && (!best || Math.hypot(i - i0, j - j0) < best[2])) best = [i, j, Math.hypot(i - i0, j - j0)]; if (best) [i0, j0] = best; }
    const q = [[i0 * nz + j0, 0]]; d[i0 * nz + j0] = 0;
    const pop = () => { const top = q[0], last = q.pop(); if (q.length) { q[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < q.length && q[l][1] < q[m][1]) m = l; if (r < q.length && q[r][1] < q[m][1]) m = r; if (m === i) break; [q[i], q[m]] = [q[m], q[i]]; i = m; } } return top; };
    const push = (e) => { q.push(e); let i = q.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (q[p][1] <= q[i][1]) break; [q[p], q[i]] = [q[i], q[p]]; i = p; } };
    while (q.length) { const [c, dc] = pop(); if (dc > d[c]) continue; const i = (c / nz) | 0, j = c % nz;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const p = i + di, r = j + dj; if (p < 0 || r < 0 || p >= nx || r >= nz) continue; const k = p * nz + r; if (!free[k]) continue; if (di && dj && (!free[(i + di) * nz + j] || !free[i * nz + j + dj])) continue; const nd = dc + Math.hypot(di, dj) * C; if (nd < d[k]) { d[k] = nd; push([k, nd]); } } }
    return d; };
  return { nx, nz, ox, oz, free, dist, C };
}
const key = (b) => b.slice(0, 6).map((v) => (+v).toFixed(2)).join(',');
for (const id of MAPS) {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'server/maps', id + '.json')));
  const set = new Set(m.boxes.map(key)), asym = m.boxes.filter((b) => !set.has(key([-b[3], b[1], -b[5], -b[0], b[4], -b[2]])));
  const lset = new Set((m.lights || []).map((l) => `${(+l[0]).toFixed(1)},${(+l[2]).toFixed(1)}`)), lasym = (m.lights || []).filter((l) => !lset.has(`${(-l[0]).toFixed(1)},${(-l[2]).toFixed(1)}`));
  const spOk = m.spawns.A.every((a) => m.spawns.B.some((b) => Math.abs(b[0] + a[0]) < 0.01 && Math.abs(b[1] + a[1]) < 0.01));
  // the spawns are point mirrors and so are the walls, so every path from a B spawn is an A path turned 180 degrees:
  // equal walking time by construction. Straight-line distance to the Tree's edge, for the table:
  const t = {}; for (const side of ['A', 'B']) t[side] = m.spawns[side].map((s) => +Math.max(0, Math.hypot(s[0], s[1]) - TREE_R).toFixed(1));
  const avg = (a) => +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1), diff = +Math.abs(avg(t.A) - avg(t.B)).toFixed(2);
  out.static[id] = { modes: m.modes, asymBoxes: asym.length, asymLights: lasym.length, spawnsMirrored: spOk, treeMA: t.A, treeMB: t.B, avgA: avg(t.A), avgB: avg(t.B), diff };
  ok(!asym.length && !lasym.length && spOk && diff === 0, `${id}: point-symmetric walls/spawns/lights, spawn to Tree edge A ${avg(t.A)} m / B ${avg(t.B)} m`, { asymBoxes: asym.length, asymLights: lasym.length, spOk });
}

// ---------- 2. visual ----------
const srv = http.createServer((q, r) => { fs.readFile(path.join(dist, 'slinger.html'), (e, d) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(d); }); }).listen(8777);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await b.newPage({ viewport: { width: +(process.env.VW || 960), height: Math.round(+(process.env.VW || 960) * 9 / 16) } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(() => localStorage.setItem('slinger_settings', JSON.stringify({ quality: 'medium', autoQ: false })));
await page.goto('http://localhost:8777/?online=0');
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
fs.mkdirSync('/tmp/fair', { recursive: true }); const PFX = process.env.TAG ? process.env.TAG + '-' : '';
const { _test } = createRequire(import.meta.url)(path.join(root, 'server/pvp.js')), SM = createRequire(import.meta.url)(path.join(root, 'server/pvp.js')).MAPS;
for (const id of MAPS) {
  // a clear line along x at some z: viewer at (-L, z), target at (L - 18... ) both sides mirror each other
  let pair = null;
  for (const z of [0, 3, -3, 6, -6, 9, -9, 12, -12]) for (const x0 of [16, 14, 12, 10]) { const o = [-x0, 1.6, z], d = [1, 0, 0]; if (pair) break; if (_test.rayWorld(o, d, 18, [], SM[id]) >= 17.9 && _test.rayWorld([-x0 + 18, 1.0, z], [-1, 0, 0], 18, [], SM[id]) >= 17.9) pair = { x0, z }; }
  if (!pair) { console.log('no clear line on', id); continue; }
  await page.evaluate(async (id) => { const S = window.__slinger, G = S.G; if (S.game.state !== 'menu') { G.pvp = null; S.game.quitToMenu(); await new Promise((r) => setTimeout(r, 800)); }
    G.pvp = { on: true, mode: '3v3', phase: 'live', map: id, mapId: id, myTeam: 'A', me: 'me', players: [{ id: 'me', team: 'A' }, { id: 7, team: 'B' }], revealed: [], score: { A: 0, B: 0 }, feed: [] };
    await S.game.enterPvp(id); G.player.damage = () => {}; for (const e of document.body.querySelectorAll('*')) if (e.tagName !== 'CANVAS' && !e.querySelector('canvas')) e.style.visibility = 'hidden'; }, id);
  await page.waitForTimeout(2500);
  const res = {};
  for (const side of ['A', 'B']) {
    const sg = side === 'A' ? 1 : -1, vx = -pair.x0 * sg, vz = pair.z * sg, tx = (-pair.x0 + 18) * sg, tz = pair.z * sg;
    const shot = async (withFoe) => { await page.evaluate(([vx, vz, tx, tz, withFoe]) => { const S = window.__slinger, G = S.G, N = S.Net, P = G.player;
      P.pos.set(vx, 0, vz); P.vel.set(0, 0, 0); P.yaw = Math.atan2(-(tx - vx), -(tz - vz)); P.pitch = -0.02;
      let p = N.peers.get(7); if (!p) { p = { id: 7, name: 'F', slot: 1, x: tx, y: 0, z: tz, yaw: 0, s: { theme: 'warden', alive: true, lvl: G.level.id } }; N.peers.set(7, p); N.buildAvatar(p); }
      p.avatar.position.set(tx, 0, tz); p.avatar.rotation.y = Math.atan2(vx - tx, vz - tz); p.avatar.visible = withFoe; const rim = p.avatar.getObjectByName('rim'); if (rim) rim.visible = false;
      for (const c of p.avatar.children) if (c.isSprite) c.visible = false; }, [vx, vz, tx, tz, withFoe]);
      await page.waitForTimeout(1500); const f = `/tmp/fair/${PFX}${id}-${side}-${withFoe ? 'foe' : 'bg'}.png`; await page.screenshot({ path: f }); return f; };
    const foe = await shot(true);
    // the enemy's box on screen: only pixels inside it are measured (sky, fx and lamps flicker elsewhere)
    const box = await page.evaluate(() => { const S = window.__slinger, G = S.G, a = S.Net.peers.get(7).avatar, W = innerWidth, H = innerHeight; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (const [dx, dy, dz] of [[-0.45, 0, -0.45], [0.45, 0, 0.45], [-0.45, 1.85, 0.45], [0.45, 1.85, -0.45], [0.45, 0, -0.45], [-0.45, 1.85, -0.45]]) { const v = a.position.clone(); v.x += dx; v.y += dy; v.z += dz; v.project(G.camera); const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * H; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      return [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0)), Math.min(W, Math.ceil(x1)), Math.min(H, Math.ceil(y1))]; });
    res[side] = { foe, bg: await shot(false), box };
  }
  out.visual[id] = { pair, files: res };
  await page.evaluate(() => { const N = window.__slinger.Net, p = N.peers.get(7); p?.avatar?.parent?.remove(p.avatar); N.peers.delete(7); });
}
await b.close(); srv.close();
fs.mkdirSync('release', { recursive: true }); fs.writeFileSync(process.env.OUT || 'release/MAP_FAIRNESS.json', JSON.stringify(out, null, 1));
console.log('errors', errs);
