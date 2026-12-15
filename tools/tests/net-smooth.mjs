// gameplay 65b: how far is the enemy I SEE from the hitbox the server tests my shot against?
// NODE_PATH=<ws> node tools/tests/net-smooth.mjs   (own server :8804; env LAT one-way ms (75), JIT +/- ms (25), SECS (40))
// A 1v1 against one ws bot whose position is a known function of time (sprint circles, then hard ADAD strafes). The page's
// WebSocket is wrapped to add LAT +/- JIT each way (order kept, like TCP); the bot's own sends get 30 +/- 15 ms.
// Every frame the page records what it draws for the bot and the shot time it would send (Pvp.viewTime()). The server's
// rewind is rebuilt here exactly (history at its receive times, clamped to rewindCapMs before the shot arrives), so
// gap = |drawn - hitbox|. Also reports how far the drawn path strays from the true path (smoothness) and frame-to-frame jumps.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
import fs from 'fs';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const WS = require(path.join(process.env.NODE_PATH || '/tmp/wsdeps/node_modules', 'ws'));
const TUNE = JSON.parse(fs.readFileSync(path.resolve('server/pvp-tuning.json')));
const PORT = +(process.env.PORT || 8804), LAT = +(process.env.LAT ?? 75), JIT = +(process.env.JIT ?? 25), SECS = +(process.env.SECS || 40), MAP = 'glasswater';
const srv = spawn('node', ['index.js'], { cwd: path.resolve('server'), env: { ...process.env, PORT, COUNTDOWN_S: '0.5', MMR_FILE: 'off', PVP_PICK_S: '3', PVP_NO_MOVECHECK: '1', PVP_ANY_MAP: '1', PVP_TUNE: JSON.stringify({ roundS: 900, ...(process.env.CAP ? { rewindCapMs: +process.env.CAP } : {}) }) }, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
// the bot's true path: 0-50%: sprint circle r 6 at 9.2 m/s; 50-100%: ADAD strafe 6.2 m/s, reversing every 0.45 s
const C = { x: 0, z: 14 };
let T0 = 0;
const truth = (t) => {
  const s = (t - T0) / 1000, half = SECS / 2;
  if (s < half) { const w = 9.2 / 6, a = s * w; return { x: C.x + Math.cos(a) * 6, z: C.z + Math.sin(a) * 6 }; }
  const u = s - half, per = 0.45, k = Math.floor(u / per), f = u - k * per, dir = k % 2 ? -1 : 1, L = 6.2 * per;
  return { x: C.x - L / 2 + (dir > 0 ? f * 6.2 : L - f * 6.2), z: C.z + 6 };
};
const hist = []; // server receive time (≈ our send time, same machine) -> position the bot sent
const hitbox = (t) => { if (!hist.length) return null; if (t <= hist[0].t) return hist[0];
  for (let i = hist.length - 1; i > 0; i--) if (hist[i - 1].t <= t) { const a = hist[i - 1], b = hist[i], k = (t - a.t) / Math.max(1, b.t - a.t); return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }; }
  return hist[hist.length - 1]; };

const bots = [];
const mk = (msg, i) => new Promise((res) => {
  const w = new WS(`ws://localhost:${PORT}/ws`), b = { w, i, msgs: [], q: [], last: 0, pos: { x: 20, z: 20 } };
  w.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'welcome') { b.id = m.id; b.team = m.team; } if (m.t === 'pvp') b.s = m.s; });
  w.on('open', () => { w.send(JSON.stringify({ name: 'Mover', key: 'ns' + i + Math.random(), ...msg })); bots.push(b); res(b); });
});
const raw = (b, m) => b.w.readyState === 1 && b.w.send(JSON.stringify(m));
let moving = false;
// 20 Hz states with 30 +/- 15 ms send jitter, order kept
setInterval(() => { for (const b of bots) {
  const now = Date.now(), p = moving ? truth(now) : b.pos;
  const due = Math.max(b.last, now + 30 + (Math.random() * 2 - 1) * 15); b.last = due;
  setTimeout(() => { const t = Date.now(); if (moving) hist.push({ t, x: p.x, z: p.z }); raw(b, { t: 'state', s: { x: +p.x.toFixed(2), y: 0, z: +p.z.toFixed(2), yaw: 0, alive: true, hp: 100, max: 100, theme: 'warden', bound: true, lvl: MAP } }); }, due - now);
} }, 50);

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
const page = await browser.newPage({ viewport: { width: 200, height: 112 } });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.addInitScript(([LAT, JIT]) => {
  localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })); localStorage.setItem('netName', 'Eye');
  const N = window.WebSocket; let inLast = 0, outLast = 0; const d = () => LAT + (Math.random() * 2 - 1) * JIT;
  window.WebSocket = class extends N {
    constructor(...a) { super(...a); const add = this.addEventListener.bind(this);
      this.addEventListener = (type, fn, o) => add(type, type === 'message' ? (e) => { const now = performance.now(), due = Math.max(inLast, now + d()); inLast = due; setTimeout(() => fn.call(this, e), due - now); } : fn, o);
      let om = null; Object.defineProperty(this, 'onmessage', { get: () => om, set: (fn) => { om = fn; } });
      add('message', (e) => { if (!om) return; const now = performance.now(), due = Math.max(inLast, now + d()); inLast = due; setTimeout(() => om.call(this, e), due - now); }); }
    send(x) { const now = performance.now(), due = Math.max(outLast, now + d()); outLast = due; setTimeout(() => { if (this.readyState === 1) super.send(x); }, due - now); }
  };
  window.WebSocket.OPEN = 1;
}, [LAT, JIT]);
await page.goto(`http://localhost:${PORT}/`);
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
const ev = (f, a) => page.evaluate(f, a);
const pw = (f, a, t = 90000) => page.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
await pw(() => window.__slinger.G.lobbyApi?.online === true);
let res = null;
try {
  const code = 'NS' + Math.floor(Math.random() * 900 + 100);
  const bot = await mk({ t: 'join', room: code, pvp: '1v1', map: MAP }, 0);
  await ev((c) => window.__slinger.G.lobbyApi.join(c), code);
  ok(await pw(() => window.__slinger.G.pvp?.phase === 'pick'), 'joined the duel');
  raw(bot, { t: 'pick', theme: 'warden' }); await ev(() => window.__slinger.G.pvp.onLock('warden'));
  ok(await pw(() => { const S = window.__slinger; return S.Pvp.srvPhase === 'live' && S.G.player.alive; }, null, 120000), 'round live');
  await sleep(2500);
  T0 = Date.now(); moving = true; await sleep(1500);
  // record in the page each frame: drawn position, the shot time it would send, wall clock
  await ev((id) => { const S = window.__slinger; S.__ns = []; const f = () => { const p = S.Net.peers.get(id); if (p) S.__ns.push([Date.now(), S.Pvp.viewTime(), p.x, p.z, S.G.time]); if (S.__ns) S.__nsR = requestAnimationFrame(f); }; f(); }, bot.id);
  await sleep(SECS * 1000 - 1500);
  const rec = await ev(() => { const S = window.__slinger, r = S.__ns; S.__ns = null; return r; });
  moving = false;
  const cap = +(process.env.CAP || TUNE.rewindCapMs);
  const gaps = [], strays = [], jumps = []; let prev = null;
  for (const [real, vt, x, z, gt] of rec) {
    if (real - T0 < 3000 || Math.abs(real - T0 - SECS * 500) < 1500) continue; // skip the start and the path switch (a real jump)
    const arrive = real + LAT, at = Math.max(arrive - cap, Math.min(arrive, vt)), hb = hitbox(at);
    if (hb) gaps.push(Math.hypot(x - hb.x, z - hb.z));
    // smoothness: distance from the true path at the best-matching time in the last 400 ms
    let best = 1e9; for (let t = real - 400; t <= real; t += 5) { const q = truth(t); best = Math.min(best, Math.hypot(q.x - x, q.z - z)); } strays.push(best);
    if (prev) { const dt = gt - prev[2]; if (dt > 0) jumps.push(Math.hypot(x - prev[0], z - prev[1]) / dt); }
    prev = [x, z, gt];
  }
  const q = (a, p) => { const s = [...a].sort((u, v) => u - v); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(3); };
  const fps = rec.length / ((rec[rec.length - 1][0] - rec[0][0]) / 1000);
  res = { lat: LAT, jit: JIT, cap, frames: rec.length, fps: +fps.toFixed(1), gap: { med: q(gaps, 0.5), p95: q(gaps, 0.95), max: q(gaps, 1), over1m: +(gaps.filter((g) => g > 1).length / gaps.length).toFixed(3) }, stray: { med: q(strays, 0.5), p95: q(strays, 0.95), max: q(strays, 1) }, speed: { p95: q(jumps, 0.95), max: q(jumps, 1) } };
  console.log(JSON.stringify(res));
  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
} catch (e) { ok(false, 'exception ' + e.message); }
for (const b of bots) b.w.close();
await browser.close(); srv.kill();
if (process.env.OUT && res) fs.writeFileSync(process.env.OUT, JSON.stringify(res));
console.log(fails ? `${fails} FAILED` : 'DONE');
process.exit(fails ? 1 : 0);
