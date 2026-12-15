// gameplay 61: spectating in the browser. NODE_PATH=<ws> node tools/tests/spectate.mjs   (serves dist via own server :8799)
// 1. 2v2 (browser + 3 ws bots): the browser player is killed -> kill cam, then a follow cam on the living teammate,
//    enemy outlines hidden while spectating, back to normal at the next spawn.
// 2. private auto room with 5 (browser joins last -> bench): follow anyone (4 targets), LMB cycles, V = free cam that
//    flies with WASD.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const WS = require(path.join(process.env.NODE_PATH || '/tmp/wsdeps/node_modules', 'ws'));
const rq = createRequire(import.meta.url);
const { MAPS, _test } = rq(path.resolve('server/pvp.js'));
const PORT = 8799, MAP = 'glasswater';
const srv = spawn('node', ['index.js'], { cwd: path.resolve('server'), env: { ...process.env, PORT, COUNTDOWN_S: '0.5', MMR_FILE: 'off', PVP_PICK_S: '3', PVP_NO_MOVECHECK: '1', PVP_ANY_MAP: '1' }, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
const clear = (() => { const M = MAPS[MAP]; for (let x = -24; x <= 24; x++) for (let z = -24; z <= 24; z++) { const d = [1, 0, 0]; if (Math.hypot(x, z) < 12) continue;
  if (_test.rayWorld([x, 1.68, z], d, 12, [], M) >= 11.9 && _test.rayWorld([x, 1.68, z + 5], [0, 0, 1], 6, [], M) >= 5.9 && _test.rayWorld([x, 1.68, z], [0, 0, 1], 5, [], M) >= 4.9) return { x, z }; } return null; })();
const bots = [];
const mk = (msg, i) => new Promise((res) => {
  const w = new WS(`ws://localhost:${PORT}/ws`), b = { w, i, s: null, pos: { x: 30 + i, z: 30 }, msgs: [] };
  w.on('message', (d) => { const m = JSON.parse(d); b.msgs.push(m); if (m.t === 'welcome') { b.id = m.id; b.team = m.team; b.room = m.room; } if (m.t === 'start') b.team = m.teams?.[b.id] ?? b.team; if (m.t === 'pvp') b.s = m.s; });
  w.on('open', () => { w.send(JSON.stringify({ name: 'Bot' + i, key: 'sp' + i + Math.random(), ...msg })); bots.push(b); res(b); });
});
const send = (b, m) => b.w.readyState === 1 && b.w.send(JSON.stringify(m));
const pump = setInterval(() => { for (const b of bots) send(b, { t: 'state', s: { x: b.pos.x, y: 0, z: b.pos.z, yaw: 0, alive: true, hp: 150, max: 150, theme: 'warden', bound: true, lvl: MAP } }); }, 100);
const waitFor = async (f, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f()) return true; await sleep(100); } return false; };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errs = [];
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.addInitScript(() => { localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })); localStorage.setItem('netName', 'Viv'); });
await page.goto(`http://localhost:${PORT}/`);
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
const ev = (f, a) => page.evaluate(f, a);
const pw = (f, a, t = 90000) => page.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
await pw(() => window.__slinger.G.lobbyApi?.online === true);
try {
  // ---------- 1. dead -> follow a teammate ----------
  const code = 'SP' + Math.floor(Math.random() * 900 + 100);
  for (let i = 0; i < 3; i++) await mk({ t: 'join', room: code, pvp: '2v2', map: MAP }, i);
  await ev((c) => window.__slinger.G.lobbyApi.join(c), code);
  ok(await pw(() => window.__slinger.G.pvp?.phase === 'pick'), 'browser joined the 2v2 and is picking');
  for (const b of bots) send(b, { t: 'pick', theme: 'warden' });
  await ev(() => window.__slinger.G.pvp.onLock('mender'));
  const me = await ev(() => ({ id: window.__slinger.G.pvp.me, team: window.__slinger.G.pvp.myTeam }));
  const mate = bots.find((b) => b.team === me.team), foe = bots.find((b) => b.team && b.team !== me.team);
  ok(mate && foe, 'teams', { me, bots: bots.map((b) => [b.id, b.team]) });
  ok(await pw(() => { const S = window.__slinger; return S.Pvp.srvPhase === 'live' && S.G.player.alive; }, null, 120000), 'round live');
  await sleep(2400);
  mate.pos = { x: clear.x, z: clear.z + 5 }; /* open space behind (+z) for the follow cam */ foe.pos = { x: clear.x + 10, z: clear.z };
  await ev((c) => { const P = window.__slinger.G.player; P.pos.set(c.x, 0, c.z); P.vel.set(0, 0, 0); }, clear);
  await sleep(1200);
  for (let k = 0; k < 40; k++) {
    const st = await ev(() => ({ alive: window.__slinger.G.player.alive, x: window.__slinger.G.player.pos.x, z: window.__slinger.G.player.pos.z }));
    if (!st.alive) break;
    const o = [foe.pos.x, 1.68, foe.pos.z], t = [st.x, 1.2, st.z], d = t.map((v, i) => v - o[i]), L = Math.hypot(...d);
    send(foe, { t: 'shot', at: Date.now() - 40, o, d: d.map((v) => v / L) }); await sleep(400);
  }
  ok(await pw(() => !window.__slinger.G.player.alive, null, 10000), 'browser player killed');
  const kc = await ev(() => ({ spec: window.__slinger.G.pvp.spec || null }));
  ok(!kc.spec, 'kill cam first (no spectate in the first seconds)', kc);
  ok(await pw((id) => window.__slinger.G.pvp.spec?.on && window.__slinger.G.pvp.spec.id === id, mate.id, 30000), 'then follow cam on my living teammate');
  await sleep(1500);
  const fc = await ev((id) => { const S = window.__slinger, G = S.G, p = S.Net.peers.get(id), c = G.camera.position;
    const foes = [...S.Net.peers.values()].filter((q) => q.foe && q.avatar);
    return { mode: G.pvp.spec.mode, count: G.pvp.spec.count, canFree: G.pvp.spec.canFree, d: +Math.hypot(c.x - p.x, c.z - p.z).toFixed(2), h: +(c.y - p.y).toFixed(2), rims: foes.map((q) => q.avatar.getObjectByName('rim')?.visible) }; }, mate.id);
  ok(fc.mode === 'follow' && fc.count === 1 && fc.canFree === false, 'follow mode, 1 teammate, no free cam while dead', fc);
  ok(fc.d > 1.5 && fc.d < 4.5 && fc.h > 1 && fc.h < 3, 'camera sits behind and above the teammate', fc);
  ok(fc.rims.length > 0 && fc.rims.every((v) => v === false), 'enemy outlines hidden while spectating', fc.rims);
  await ev(() => { window.__slinger.Input.keys.add('KeyV'); window.__slinger.Input.pressed.add('KeyV'); });
  await sleep(1500); await ev(() => window.__slinger.Input.keys.delete('KeyV'));
  ok(await ev(() => window.__slinger.G.pvp.spec?.mode === 'follow'), 'V does nothing for the dead (no free cam scouting)');
  // the foe takes my teammate too: the round ends; the next spawn ends spectating and the outlines come back
  for (let k = 0; k < 40 && foe.s?.players.find((p) => p.id === mate.id)?.alive; k++) { const o = [foe.pos.x, 1.68, foe.pos.z], t = [mate.pos.x, 1.2, mate.pos.z], d = t.map((v, i) => v - o[i]), L = Math.hypot(...d); send(foe, { t: 'shot', at: Date.now() - 40, o, d: d.map((v) => v / L) }); await sleep(400); }
  ok(await pw(() => { const S = window.__slinger; return S.G.player.alive && !S.G.pvp.spec; }, null, 90000), 'next spawn: spectating ends');
  await sleep(1500);
  const back = await ev(() => [...window.__slinger.Net.peers.values()].filter((q) => q.foe && q.avatar).map((q) => q.avatar.getObjectByName('rim')?.visible));
  ok(back.length && back.every((v) => v === true), 'enemy outlines back when alive', back);
  await ev(() => window.__slinger.G.pvp.onLeave());
  for (const b of bots.splice(0)) b.w.close();
  await sleep(1000);

  // ---------- 2. bench: follow anyone, cycle, free cam ----------
  const h = await mk({ t: 'join', create: true, auto: true, map: MAP }, 10);
  await waitFor(() => h.room);
  for (let i = 11; i < 14; i++) await mk({ t: 'join', room: h.room }, i);
  await ev((c) => window.__slinger.G.lobbyApi.join(c), h.room);
  ok(await pw(() => window.__slinger.G.lobby?.slots?.length === 5, null, 30000), 'browser joined the private room (5 players)');
  send(h, { t: 'start' });
  ok(await pw(() => window.__slinger.G.pvp?.benched === true, null, 60000), 'browser (last in) sits on the bench');
  for (const b of bots) send(b, { t: 'pick', theme: 'warden' });
  ok(await pw(() => window.__slinger.Pvp.srvPhase === 'live', null, 120000), 'round live');
  bots.forEach((b, i) => { b.pos = { x: clear.x + i * 2, z: clear.z }; });
  ok(await pw(() => window.__slinger.G.pvp.spec?.on && window.__slinger.G.pvp.spec.count === 4, null, 30000), 'bench follows anyone: 4 players to watch');
  const id0 = await ev(() => window.__slinger.G.pvp.spec.id);
  await ev(() => { window.__slinger.Input.leftPressed = true; });
  await pw((id0) => window.__slinger.G.pvp.spec.id !== id0, id0, 10000);
  const id1 = await ev(() => window.__slinger.G.pvp.spec.id);
  ok(id1 !== id0, 'LMB switches to the next player', { id0, id1 });
  await ev(() => { window.__slinger.Input.pressed.add('KeyV'); });
  ok(await pw(() => window.__slinger.G.pvp.spec?.mode === 'free', null, 10000), 'V: free cam on the bench');
  const c0 = await ev(() => window.__slinger.G.camera.position.toArray());
  await ev(() => window.__slinger.Input.keys.add('KeyW')); await sleep(2500); await ev(() => window.__slinger.Input.keys.delete('KeyW'));
  const c1 = await ev(() => window.__slinger.G.camera.position.toArray());
  const moved = Math.hypot(c1[0] - c0[0], c1[1] - c0[1], c1[2] - c0[2]);
  ok(moved > 1, 'free cam flies with WASD', { moved: +moved.toFixed(2) });
  const rims = await ev(() => [...window.__slinger.Net.peers.values()].filter((q) => q.foe && q.avatar).map((q) => q.avatar.getObjectByName('rim')?.visible));
  ok(rims.every((v) => v === false), 'no outlines from the bench either', rims);
} catch (e) { ok(false, 'exception ' + e.message); }
ok(!errs.length, 'no page errors', errs.slice(0, 4));
clearInterval(pump); for (const b of bots) b.w.close(); await browser.close(); srv.kill();
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
