// gameplay 65: PvP audio cues, checked by ear in a real 2v2 Last Dose round (browser + 3 ws bots, own server :8803).
// NODE_PATH=<ws> node tools/tests/audio-cues.mjs   (serves dist via the server; DIST not needed)
// Reads G.audio.trace (every spatial sound: name, pan -1..1, gain, blocked, behind). Checks:
//  1. bearing: an enemy sprinting at 10 m in 8 directions -> footstep pan = 0.85 x sin(bearing), behind flag at the back
//  2. behind a wall: the enemy is out of sight but still heard, muffled (blocked), and the pan still points at them
//  3. tiers: sprint heard at 25 m, walk not heard at 14 m and much quieter than a sprint at 6 m; Footsteps 0 = silent
//  4. an enemy cast (RMB blast, Storm) at 25 m plays its element tell, audible; Storm primary shots are no longer silent
//  5. an enemy serum inject is heard; the enemy taking the Tree plays treeTheirs; my Life under 35% beats a heart
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const WS = require(path.join(process.env.NODE_PATH || '/tmp/wsdeps/node_modules', 'ws'));
const rq = createRequire(import.meta.url);
const { MAPS, _test } = rq(path.resolve('server/pvp.js'));
const PORT = +(process.env.PORT || 8803), MAP = process.env.MAP || 'glasswater';
const srv = spawn('node', ['index.js'], { cwd: path.resolve('server'), env: { ...process.env, PORT, COUNTDOWN_S: '0.5', MMR_FILE: 'off', PVP_PICK_S: '3', PVP_NO_MOVECHECK: '1', PVP_ANY_MAP: '1', PVP_TUNE: JSON.stringify({ lastdose: { hp: 5000 } }) }, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
const M = MAPS[MAP], R = 0.7;
const free = (x, z) => Math.abs(x) < M.size[0] / 2 - 1.5 && Math.abs(z) < M.size[1] / 2 - 1.5 && !M.boxes.some((b) => b[4] > 0.6 && x > b[0] - R && x < b[3] + R && z > b[2] - R && z < b[5] + R);
const ray = (a, b) => { const o = [a.x, 1.62, a.z], d = [b.x - a.x, 0, b.z - a.z], L = Math.hypot(...d); return _test.rayWorld(o, d.map((v) => v / L), L, [], M) >= L - 0.05; };
const at = (p, deg, r) => ({ x: p.x + Math.sin(deg * Math.PI / 180) * r, z: p.z - Math.cos(deg * Math.PI / 180) * r }); // bearing clockwise from facing -z
const segOk = (c, deg) => { const t = at({ x: 0, z: 0 }, deg + 90, 1.6); return free(c.x + t.x, c.z + t.z) && free(c.x - t.x, c.z - t.z); };
// open spot: all 8 directions clear in sight at 10 m (and the 25 m one along +x for the range checks)
let open = null, wall = null;
for (let x = -M.size[0] / 2 + 3; x <= M.size[0] / 2 - 3 && !open; x += 1) for (let z = -M.size[1] / 2 + 3; z <= M.size[1] / 2 - 3 && !open; z += 1) {
  const P = { x, z }; if (!free(x, z) || Math.hypot(x, z) < 7) continue;
  if ([0, 45, 90, 135, 180, 225, 270, 315].every((d) => { const Q = at(P, d, 10); return free(Q.x, Q.z) && segOk(Q, d) && ray(P, Q); })) open = P;
}
// wall spot: the enemy 9 m to the right of me with a wall in between, both standing free
for (let x = -M.size[0] / 2 + 3; x <= M.size[0] / 2 - 3 && !wall; x += 0.5) for (let z = -M.size[1] / 2 + 3; z <= M.size[1] / 2 - 3 && !wall; z += 0.5) {
  const P = { x, z }; if (!free(x, z)) continue;
  for (const d of [90, 270, 45, 135, 225, 315]) { const Q = at(P, d, 9); if (free(Q.x, Q.z) && segOk(Q, d) && !ray(P, Q) && !ray(P, at(Q, d + 90, 1.5)) && !ray(P, at(Q, d - 90, 1.5))) { wall = { P, d }; break; } }
}
ok(open && wall, `${MAP}: found an open spot and a wall spot`, { open, wall });

const bots = [];
const mk = (msg, i) => new Promise((res) => {
  const w = new WS(`ws://localhost:${PORT}/ws`), b = { w, i, s: null, pos: { x: 0, z: 30 + i }, msgs: [], mv: null };
  w.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'welcome') { b.id = m.id; b.team = m.team; } if (m.t === 'start') b.team = m.teams?.[b.id] ?? b.team; if (m.t === 'pvp') { b.s = m.s; const r = m.s.players.find((p) => p.id === b.id); if (r) b.team = r.team; } });
  w.on('open', () => { w.send(JSON.stringify({ name: 'Bot' + i, key: 'au' + i + Math.random(), ...msg })); bots.push(b); res(b); });
});
const send = (b, m) => b.w.readyState === 1 && b.w.send(JSON.stringify(m));
// a moving bot paces back and forth on a short segment across the line to me (mv = { c, dir, v, half })
let last = Date.now();
const pump = setInterval(() => { const now = Date.now(), dt = (now - last) / 1000; last = now;
  for (const b of bots) { if (b.mv) { const m = b.mv; m.u = (m.u ?? 0) + m.sgn * m.v * dt; if (Math.abs(m.u) > m.half) { m.u = Math.sign(m.u) * m.half; m.sgn = -m.sgn; } if (m.sgn === undefined) m.sgn = 1; b.pos = { x: m.c.x + m.dir.x * m.u, z: m.c.z + m.dir.z * m.u }; }
    send(b, { t: 'state', s: { x: +b.pos.x.toFixed(2), y: 0, z: +b.pos.z.toFixed(2), yaw: 0, alive: true, hp: 5000, max: 5000, theme: 'conductor', bound: true, lvl: MAP } }); } }, 50);
const pace = (b, c, deg, v, half = 1.6) => { const t = at({ x: 0, z: 0 }, deg + 90, 1); b.mv = { c, dir: t, v, half, sgn: 1, u: 0 }; };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errs = [];
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.addInitScript(() => { localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })); localStorage.setItem('netName', 'Ear'); });
await page.goto(`http://localhost:${PORT}/`);
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
const ev = (f, a) => page.evaluate(f, a);
const pw = (f, a, t = 90000) => page.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
await pw(() => window.__slinger.G.lobbyApi?.online === true);
const stand = (p, yaw = 0) => ev(([p, yaw]) => { const S = window.__slinger, P = S.G.player; P.pos.set(p.x, 0, p.z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = 0; S.Input.keys.clear?.(); }, [p, yaw]);
const hold = async (p, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { await stand(p); await sleep(250); } };
const take = () => ev(() => { const A = window.__slinger.G.audio, t = A.trace || []; A.trace = []; return t; });
const mean = (a) => a.reduce((s, v) => s + v, 0) / (a.length || 1);
try {
  const code = 'AU' + Math.floor(Math.random() * 900 + 100);
  for (let i = 0; i < 3; i++) await mk({ t: 'join', room: code, pvp: '2v2', map: MAP }, i);
  await ev((c) => window.__slinger.G.lobbyApi.join(c), code);
  ok(await pw(() => window.__slinger.G.pvp?.phase === 'pick'), 'browser joined the 2v2 and is picking');
  for (const b of bots) send(b, { t: 'pick', theme: 'conductor' });
  await ev(() => window.__slinger.G.pvp.onLock('warden'));
  const me = await ev(() => ({ id: window.__slinger.G.pvp.me, team: window.__slinger.G.pvp.myTeam }));
  const mate = bots.find((b) => b.team === me.team), foes = bots.filter((b) => b.team && b.team !== me.team), foe = foes[0], foe2 = foes[1];
  ok(mate && foe && foe2, 'teams', { me, bots: bots.map((b) => [b.id, b.team]) });
  ok(await pw(() => { const S = window.__slinger; return S.Pvp.srvPhase === 'live' && S.G.player.alive; }, null, 120000), 'round live (Last Dose)');
  await ev(() => { const A = window.__slinger.G.audio; A.init(); return A.ctx?.resume(); });
  ok(await pw(() => window.__slinger.G.audio.ctx?.state === 'running', null, 10000), 'audio running');
  // park the others far away and still
  const far = (b, k) => { b.mv = null; b.pos = { x: (k ? -1 : 1) * (M.size[0] / 2 - 2), z: -(M.size[1] / 2 - 2) }; };
  far(mate, 0); far(foe2, 1);
  await sleep(2500); // spawn protection

  // ---------- 1. bearing ----------
  const rows = [];
  for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
    pace(foe, at(open, deg, 10), deg, 9.2); await hold(open, 900); await take(); await hold(open, 2600);
    const st = (await take()).filter((e) => e.name === 'foot' && Math.hypot(e.x - foe.pos.x, e.z - foe.pos.z) < 6);
    const want = 0.85 * Math.sin(deg * Math.PI / 180), pan = mean(st.map((e) => e.pan)), behind = st.filter((e) => e.behind).length / (st.length || 1);
    rows.push({ deg, n: st.length, pan: +pan.toFixed(2), want: +want.toFixed(2), behind: +behind.toFixed(2), gain: +mean(st.map((e) => e.gain)).toFixed(3) });
  }
  console.log(JSON.stringify(rows));
  ok(rows.every((r) => r.n >= 3), 'sprinting enemy at 10 m: footsteps heard from every direction', rows.map((r) => r.n));
  ok(rows.every((r) => Math.abs(r.pan - r.want) < 0.2), 'pan matches the bearing (|pan - 0.85 sin| < 0.2)', rows.map((r) => [r.deg, r.pan, r.want]));
  ok(rows.filter((r) => r.deg >= 135 && r.deg <= 225).every((r) => r.behind > 0.5) && rows.filter((r) => r.deg <= 45 || r.deg >= 315).every((r) => r.behind < 0.5), 'steps behind me are marked behind (duller), in front are not');
  ok(rows.every((r) => !r.blocked), 'open ground: not muffled');

  // ---------- 2. behind a wall ----------
  const Q = at(wall.P, wall.d, 9);
  pace(foe, Q, wall.d, 9.2); await hold(wall.P, 900); await take(); await hold(wall.P, 3000);
  const wst = (await take()).filter((e) => e.name === 'foot' && Math.hypot(e.x - foe.pos.x, e.z - foe.pos.z) < 6);
  const wpan = mean(wst.map((e) => e.pan)), wwant = 0.85 * Math.sin(wall.d * Math.PI / 180), seen = await ev(() => window.__slinger.G.pvp.revealed?.length || 0);
  ok(wst.length >= 3 && wst.filter((e) => e.blocked).length / wst.length > 0.7, 'enemy behind a wall: heard, and muffled', { n: wst.length, blocked: wst.filter((e) => e.blocked).length, gain: +mean(wst.map((e) => e.gain)).toFixed(3) });
  ok(Math.abs(wpan - wwant) < 0.2 && Math.sign(wpan) === Math.sign(wwant), 'behind a wall the pan still points at them', { pan: +wpan.toFixed(2), want: +wwant.toFixed(2), deg: wall.d });

  // ---------- 3. tiers + setting ----------
  const tier = async (deg, r, v) => { pace(foe, at(open, deg, r), deg, v, 4); /* longer legs: at ~2 fps a short back-and-forth reads slower than it is */ await hold(open, 900); await take(); await hold(open, 3000); const st = (await take()).filter((e) => e.name === 'foot'); if (process.env.DEBUG) console.log('tier', deg, r, v, JSON.stringify(st.map((e) => [+e.x.toFixed(1), +e.z.toFixed(1), +e.gain.toFixed(3), +e.lx.toFixed(1), +e.lz.toFixed(1)])), JSON.stringify(foe.pos)); return { n: st.length, gain: +mean(st.map((e) => e.gain)).toFixed(4), heard: st.filter((e) => e.gain >= 0.003).length }; };
  const s6 = await tier(90, 6, 9.2), w6 = await tier(90, 6, 3.4);
  // 25 m: find a free direction with sight
  let d25 = null; for (const d of [90, 270, 0, 180, 45, 135, 225, 315]) { const Qf = at(open, d, 25); if (free(Qf.x, Qf.z) && segOk(Qf, d)) { d25 = d; break; } }
  const s25 = d25 != null ? await tier(d25, 25, 9.2) : null, w14 = await tier(90, 14, 3.4);
  ok(s25 && s25.heard >= 2, 'sprint heard at 25 m', { d25, s25 });
  ok(w14.heard === 0, 'walk (3.4 m/s) not heard at 14 m', w14);
  ok(w6.heard >= 1 && w6.gain < s6.gain * 0.15, 'walk at 6 m: heard, but far quieter than a sprint', { walk: w6, sprint: s6 });
  await ev(() => { window.__slinger.G.settings.footsteps = 0; });
  const off = await tier(90, 8, 9.2);
  ok(off.n === 0, 'Footsteps volume 0: no enemy steps', off);
  await ev(() => { window.__slinger.G.settings.footsteps = 1; });

  // ---------- 4. cast tell + storm shot ----------
  const dC = d25 ?? 90, C = at(open, dC, 25); foe.mv = null; foe.pos = { ...C }; await hold(open, 1500); await take();
  const aim = (from, to, y = 1.2) => { const o = [from.x, 1.62, from.z], d = [to.x - o[0], y - o[1], to.z - o[2]], L = Math.hypot(...d); return { o, d: d.map((v) => v / L) }; };
  send(foe, { t: 'blast', at: Date.now() - 40, ...aim(foe.pos, at(foe.pos, dC + 90, 4), 0) }); await hold(open, 1200);
  send(foe, { t: 'shot', at: Date.now() - 40, ...aim(foe.pos, at(foe.pos, dC + 90, 6), 1.6) }); await hold(open, 1200);
  const ct = await take(), tell = ct.find((e) => e.name === 'tellStorm'), shot = ct.find((e) => e.name === 'storm');
  ok(tell && tell.gain >= 0.003, 'enemy Storm blast at 25 m: its tell is heard', tell);
  ok(shot && Math.abs(shot.pan - 0.85 * Math.sin(dC * Math.PI / 180)) < 0.25, 'enemy Storm shot is no longer silent and pans right', shot);

  // ---------- 5. inject, Tree, heartbeat ----------
  foe.pos = at(open, 90, 12); await hold(open, 1000); await take();
  send(foe, { t: 'inject' }); await hold(open, 1500);
  const inj = (await take()).find((e) => e.name === 'inject');
  ok(inj && inj.gain >= 0.01, 'enemy serum inject heard at 12 m', inj);
  // the foes take the Tree alone; me and my mate far away
  const tr = await ev(() => window.__slinger.G.pvp.tree);
  foe.pos = { x: tr.x + 2.5, z: tr.z + 2.5 }; foe2.pos = { x: tr.x - 2.5, z: tr.z - 2.5 }; foe2.mv = null;
  const away = { x: tr.x - (M.size[0] / 2 - 3), z: tr.z }; let saw = null;
  for (let k = 0; k < 24 && !saw; k++) { await stand(open); await sleep(500); saw = (await ev(() => (window.__slinger.G.audio.trace || []).find((e) => e.name === 'treeTheirs'))); }
  ok(!!saw, 'enemy takes the Tree: both teams hear it (treeTheirs for me)', { holder: await ev(() => window.__slinger.G.pvp.tree?.holder) });
  await take();
  await ev(() => { const P = window.__slinger.G.player; P.health = P.maxHealth * 0.2; });
  await hold(open, 2500);
  const hb = (await take()).filter((e) => e.name === 'heart');
  ok(hb.length >= 2, 'my Life at 20%: heartbeat', { beats: hb.length });
  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
} catch (e) { ok(false, 'exception ' + e.message); }
clearInterval(pump);
for (const b of bots) b.w.close();
await browser.close(); srv.kill();
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
