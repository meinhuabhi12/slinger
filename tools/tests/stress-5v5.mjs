// gameplay 62: 5v5 Last Dose stress test. NODE_PATH=<ws> node tools/tests/stress-5v5.mjs [map=cinderworks] [secs=15]
// Own server :8801 (NET_STATS=1). 9 scripted ws players fight for real (move, shoot each other, Q/F skills, serums,
// die, rounds turn over) and 1 headless browser watches the fight from its spawn. Measures, at Medium then Low:
//   client: CPU frame time (game loop), split into update / render submit, Net.updateAvatars, Pvp.update, fx, plus
//   draw calls / triangles at 1280x720 facing the fight, remote avatars, live particles;
//   server: CPU %, bytes down per client, snapshot size and rate (from /netstats).
// Writes release/STRESS_5V5.md (and .json) in the work tree; PERF_DIR=<dir> appends a section to <dir>/PERF.md.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path'; import fs from 'fs';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const WS = require(path.join(process.env.NODE_PATH || '/tmp/wsdeps/node_modules', 'ws'));
const MAP = process.argv[2] || 'cinderworks', SECS = +(process.argv[3] || 15), PORT = 8801, LABEL = process.env.LABEL || 'build';
const srv = spawn('node', ['index.js'], { cwd: path.resolve('server'), env: { ...process.env, PORT, NET_STATS: '1', MMR_FILE: 'off', PVP_PICK_S: '4', PVP_NO_MOVECHECK: '1', PVP_ANY_MAP: '1', PVP_TUNE: JSON.stringify({ lastdose: { hp: 20000 } }) }, stdio: 'ignore' }); // nobody dies: the fight never stalls
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
const TUNE = JSON.parse(fs.readFileSync('server/pvp-tuning.json'));
const THEMES = ['vanguard', 'conductor', 'warden', 'mender'];
const room = 'ST' + Math.floor(Math.random() * 900 + 100);
const bots = [];
const STAT = { hits: 0, kills: 0, zero: 0, fx: {}, shots: 0 };
let browserId = null;
const mk = (i) => new Promise((res) => {
  const w = new WS(`ws://localhost:${PORT}/ws`), b = { w, i, s: null, x: 0, z: 0, yaw: 0, alive: true, t: Math.random() * 10, theme: THEMES[i % 4], hp: 150, last: {}, fullT: 0, home: null };
  w.on('message', (d) => { const m = JSON.parse(d);
    if (m.t === 'welcome') { b.id = m.id; b.team = m.team; }
    if (m.t === 'start') b.team = m.teams?.[b.id] ?? b.team;
    if (m.t === 'pvp') { b.s = m.s; const me = m.s.players.find((p) => p.id === b.id); if (me) { b.alive = me.alive; b.hp = me.hp; b.team = me.team; } }
    if (m.t === 'pvh' && b.i === 0) { STAT.hits++; if (m.kill) STAT.kills++; if (m.dmg === 0) STAT.zero++; }
    if (m.t === 'pvfx' && b.i === 0) STAT.fx[m.a] = (STAT.fx[m.a] || 0) + 1;
    if (m.t === 'pvspawn') { b.x = m.x; b.z = m.z; b.home = { x: m.x, z: m.z }; b.alive = true; } });
  w.on('open', () => { w.send(JSON.stringify({ t: 'join', room, name: 'S' + i, pvp: '5v5', map: MAP, key: 'st' + i + Math.random() })); bots.push(b); res(b); });
});
const send = (b, m) => b.w.readyState === 1 && b.w.send(JSON.stringify(m));
for (let i = 0; i < 9; i++) await mk(i);
// scripted players: drift toward the middle in a weave, shoot the nearest enemy bot (not the watcher), Q every ~7 s,
// F when charged, a serum when Mana Deviation is high. Client-like state: 15 Hz deltas + 1 s keyframe.
const DT = 1 / 15;
const tick = setInterval(() => {
  const now = Date.now();
  for (const b of bots) {
    if (!b.s || !b.home) continue;
    const live = b.s.phase === 'live';
    b.t += DT;
    if (live && b.alive) {
      const tx = b.home.x * 0.25 + Math.sin(b.t * 0.7 + b.i) * 6, tz = b.home.z * 0.25 + Math.cos(b.t * 0.5 + b.i * 2) * 6;
      const dx = tx - b.x, dz = tz - b.z, L = Math.hypot(dx, dz) || 1, sp = Math.min(L, 5 * DT);
      b.x += dx / L * sp; b.z += dz / L * sp; b.yaw = Math.atan2(-dx, -dz);
      // fire at the nearest living enemy bot
      const foes = bots.filter((q) => q !== b && q.team && q.team !== b.team && q.alive && q.home);
      const f = foes.sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
      if (f && (b.shotT = (b.shotT || 0) - DT) <= 0) {
        b.shotT = (TUNE.lmb[b.theme]?.rate || 0.2) * 1.5;
        const o = [b.x, 1.68, b.z], t = [f.x + (Math.random() - 0.5) * 1.2, 1.3 + Math.random() * 0.4, f.z + (Math.random() - 0.5) * 1.2], d = t.map((v, k) => v - o[k]), n = Math.hypot(...d);
        STAT.shots++; send(b, { t: 'shot', at: now - 50, o, d: d.map((v) => +(v / n).toFixed(4)) });
        b.yaw = Math.atan2(-d[0], -d[2]);
        if (Math.random() < 0.05) send(b, { t: 'blast', at: now - 50, o, d: d.map((v) => +(v / n).toFixed(4)) });
      }
      if ((b.qT = (b.qT ?? Math.random() * 7) - DT) <= 0) { b.qT = 7 + Math.random() * 3; send(b, { t: 'skill', slot: 'q', at: now - 50, o: [b.x, 1.68, b.z], d: [-Math.sin(b.yaw), 0, -Math.cos(b.yaw)], yaw: b.yaw }); }
      const me = b.s.me; if (me && me.ult >= b.s.ultCost && Math.random() < 0.05) send(b, { t: 'skill', slot: 'f', at: now - 50, o: [b.x, 1.68, b.z], d: [-Math.sin(b.yaw), 0, -Math.cos(b.yaw)], yaw: b.yaw });
      if (b.s.karma > 75 && b.s.serums > 0 && Math.random() < 0.05) send(b, { t: 'inject' });
    }
    const s = { x: +b.x.toFixed(2), y: 0, z: +b.z.toFixed(2), yaw: +b.yaw.toFixed(3), theme: b.theme, bound: true, hp: b.hp, max: 150, downed: false, alive: b.alive, bleed: 0, sh: 0, lvl: MAP, bench: false, xl: 5 + b.i, ti: 'pod', lk: null, gv: 0 };
    let out = s; b.fullT -= DT;
    if (b.fullT > 0) { out = {}; for (const k in s) if (s[k] !== b.last[k]) out[k] = s[k]; } else b.fullT = 1;
    b.last = s; if (Object.keys(out).length) send(b, { t: 'state', s: out });
  }
}, 1000 / 15);
await sleep(500);
for (const b of bots) send(b, { t: 'pick', theme: b.theme });

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && !/WebSocket|favicon/.test(m.text())) errs.push(m.text().slice(0, 200)); });
await page.addInitScript(() => { localStorage.setItem('slinger_settings', JSON.stringify({ quality: 'medium', autoQ: false })); localStorage.setItem('netName', 'Watcher'); });
await page.goto(`http://localhost:${PORT}/`);
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 240000 });
await page.waitForFunction(() => window.__slinger.G.lobbyApi?.online === true, null, { timeout: 30000 });
await page.evaluate((c) => window.__slinger.G.lobbyApi.join(c), room);
await page.waitForFunction(() => window.__slinger.G.pvp?.phase === 'pick', null, { timeout: 120000 });
browserId = await page.evaluate(() => { window.__slinger.G.pvp.onLock('mender'); return window.__slinger.G.pvp.me; });
await page.waitForFunction(() => window.__slinger.Pvp.srvPhase === 'live', null, { timeout: 180000 });
await page.evaluate(() => { const G = window.__slinger.G; G.player.damage = () => {}; });
const face = () => page.evaluate(() => { const P = window.__slinger.G.player; P.yaw = Math.atan2(P.pos.x, P.pos.z); P.pitch = -0.08; });
const ensureLive = async () => { await page.waitForFunction(() => { const S = window.__slinger; return S.Pvp.srvPhase === 'live' || S.Pvp.srvPhase === 'freeze'; }, null, { timeout: 120000 }); };

async function measure(q) {
  await page.evaluate((q) => window.__slinger.AutoQ.manual(q), q);
  await ensureLive(); await face(); await sleep(2500);
  const render = await page.evaluate(async () => {
    const { G } = window.__slinger, info = G.renderer.r.info; info.autoReset = false; info.reset();
    await new Promise((ok) => requestAnimationFrame(ok)); const r = { calls: info.render.calls, tris: info.render.triangles }; info.autoReset = true;
    const peers = [...window.__slinger.Net.peers.values()];
    r.avatars = peers.filter((p) => p.avatar?.visible).length; r.peers = peers.length;
    r.parts = G.fx?.add?.count ?? G.fx?.add?.alive ?? null; return r;
  });
  await page.setViewportSize({ width: 160, height: 90 }); await sleep(1200);
  await fetch(`http://localhost:${PORT}/netstats?reset=1`);
  await ensureLive(); await face();
  const fr = await page.evaluate(async (S) => {
    const W = window.__slinger, G = W.G, T = {}, wrap = (o, k, name) => { const f = o[k]; T[name] = []; o[k] = function (...a) { const t = performance.now(); const r = f.apply(this, a); T[name].push(performance.now() - t); return r; }; return () => { o[k] = f; }; };
    const un = [wrap(W.game, 'loop', 'loop'), wrap(W.game, 'update', 'update'), wrap(W.Net, 'updateAvatars', 'avatars'), wrap(W.Pvp, 'update', 'pvp'), wrap(G.fx, 'update', 'fx')];
    const ph = []; const t0 = performance.now();
    while (performance.now() - t0 < S * 1000) { ph.push(W.Pvp.srvPhase); await new Promise((r) => setTimeout(r, 500)); }
    un.forEach((u) => u());
    const st = (a) => { a = a.slice(1); const s = a.slice().sort((x, y) => x - y), avg = a.reduce((x, y) => x + y, 0) / (a.length || 1); return { n: a.length, avg: +avg.toFixed(2), p95: +(s[Math.floor(s.length * 0.95)] || 0).toFixed(2), max: +(s[s.length - 1] || 0).toFixed(1) }; };
    const out = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, st(v)]));
    out.render = { avg: +(out.loop.avg - out.update.avg).toFixed(2) };
    out.livePct = Math.round(ph.filter((p) => p === 'live').length / (ph.length || 1) * 100);
    out.heapMB = Math.round(performance.memory?.usedJSHeapSize / 1048576 || 0);
    return out;
  }, SECS);
  const ns = await (await fetch(`http://localhost:${PORT}/netstats`)).json();
  await page.setViewportSize({ width: 1280, height: 720 }); await sleep(800);
  const me = ns.players[browserId] || {}, all = Object.values(ns.players);
  const net = { cpuPct: ns.cpuPct, downKBs: +((me.downBps || 0) / 1024).toFixed(1), maxDownKBs: +(Math.max(...all.map((p) => p.downBps || 0)) / 1024).toFixed(1), totalDownKBs: +(all.reduce((s, p) => s + (p.downBps || 0), 0) / 1024).toFixed(1), byType: me.byType || {} };
  return { q, render, frame: fr, net };
}
const res = [];
for (const q of ['medium', 'low']) { const r = await measure(q); res.push(r); console.log(q, JSON.stringify(r)); }
console.log('fight', JSON.stringify(STAT));
clearInterval(tick); for (const b of bots) b.w.close(); await browser.close(); srv.kill();

const snap = (r) => r.net.byType.snap || r.net.byType.s || null;
const md = [`## ${new Date().toISOString().slice(0, 16).replace('T', ' ')}Z · ${LABEL} · 5v5 stress (gameplay 62)`, '',
  `tools/tests/stress-5v5.mjs: 5v5 Last Dose on ${MAP}, 9 scripted players fighting non-stop (shots, blasts, Q/F, serums; Life 20000 so nobody dies and the fight never stalls) + this headless client watching the fight from its spawn; ${SECS} s per quality. SwiftShader: compare runs, not devices.`, '',
  '| Quality | Draw calls | Triangles | Avatars shown | CPU frame avg / p95 ms | update / render ms | Net avatars ms | Pvp ms | fx ms | live % | Server CPU % | Down KB/s (me / max / all) | Snapshot B x /s |', '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
  ...res.map((r) => { const f = r.frame, s = snap(r); return `| ${r.q} | ${r.render.calls} | ${r.render.tris} | ${r.render.avatars}/${r.render.peers} | ${f.loop.avg} / ${f.loop.p95} | ${f.update.avg} / ${f.render.avg} | ${f.avatars.avg} | ${f.pvp.avg} | ${f.fx.avg} | ${f.livePct} | ${r.net.cpuPct} | ${r.net.downKBs} / ${r.net.maxDownKBs} / ${r.net.totalDownKBs} | ${s ? `${s.avgB} x ${s.perSec}` : '-'} |`; }),
  '', `Fight over the whole run: ${STAT.shots} shots sent, ${STAT.hits} hits, fx seen ${JSON.stringify(STAT.fx)}.`, '', `Page errors: ${errs.length}${errs.length ? ' (' + errs.slice(0, 3).join(' | ') + ')' : ''}`, ''].join('\n');
fs.mkdirSync('release', { recursive: true });
fs.writeFileSync(`release/STRESS_5V5${process.env.TAG ? '-' + process.env.TAG : ''}.md`, md);
fs.writeFileSync(`release/STRESS_5V5${process.env.TAG ? '-' + process.env.TAG : ''}.json`, JSON.stringify({ map: MAP, secs: SECS, res, errs }, null, 1));
if (process.env.PERF_DIR) fs.appendFileSync(path.join(process.env.PERF_DIR, 'PERF.md'), '\n' + md);
console.log(md);
process.exit(errs.length ? 1 : 0);
