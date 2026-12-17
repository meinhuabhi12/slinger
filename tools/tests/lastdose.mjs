// gameplay 49: Last Dose rules, server side, with 6 ws bots in a 3v3 room on glasswater. Starts its own server:
//   NODE_PATH=<folder with ws> node tools/tests/lastdose.mjs      (port 8789, PVP_LD_SPEED=6)
// Checks: idle hiders turn about 2:00-2:30 and an all-turn is a draw; a kill drops serums that an enemy and an ally can
// take (cap 3); the killer's Mana Deviation freezes (6 s immunity); inject -45; the Tree cleanses one team, not when contested;
// first to 3 with sides swapped after round 2.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
const require = createRequire(import.meta.url);
const WS = require(process.env.NODE_PATH ? path.join(process.env.NODE_PATH, 'ws') : 'ws');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const SPEED = 6, PORT = 8789;
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log(c ? 'OK  ' : 'FAIL', m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn('node', ['index.js'], { cwd: path.join(root, 'server'), env: { ...process.env, PORT: String(PORT), PVP_PICK_S: '2', PVP_LD_SPEED: String(SPEED), PVP_NO_MOVECHECK: '1', PVP_ANY_MAP: '1' }, stdio: ['ignore', 'ignore', 'inherit'] });
await sleep(800);
const room = 'LD' + Math.floor(Math.random() * 900 + 100);
const bots = [];
const mk = (i) => new Promise((res) => {
  const w = new WS(`ws://localhost:${PORT}/ws`), b = { w, i, s: null, pos: { x: 0, y: 0, z: 0 }, msgs: [], hist: [] };
  w.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'welcome') { b.id = m.id; b.team = m.team; } if (m.t === 'pvp') { b.s = m.s; b.hist.push(m.s); } if (m.t === 'pvspawn') { b.pos = { x: m.x, y: 0, z: m.z }; b.spawn = { ...b.pos }; } if (m.t === 'pvturn' || m.t === 'pvh') b.msgs.push(m); });
  w.on('open', () => { w.send(JSON.stringify({ t: 'join', room, name: 'B' + i, pvp: '3v3', map: 'glasswater', key: 'k' + i })); res(b); });
});
for (let i = 0; i < 6; i++) bots.push(await mk(i));
const send = (b, m) => b.w.readyState === 1 && b.w.send(JSON.stringify(m));
// every bot reports its position 15x/s like a client
const pump = setInterval(() => { for (const b of bots) send(b, { t: 'state', s: { x: b.pos.x, y: 0, z: b.pos.z, yaw: 0 } }); }, 66);
const waitFor = async (f, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(50); } return false; };
const A = () => bots.filter((b) => b.team === 'A'), B = () => bots.filter((b) => b.team === 'B');
const me = (b) => b.s; const row = (b, id) => b.s.players.find((p) => p.id === id);
const live = () => waitFor(() => bots.every((b) => b.s?.phase === 'live'), 20000);
const shootDead = async (from, to) => { // stand 3 m apart in the open and fire until the server says dead
  for (let k = 0; k < 40 && row(from, to.id)?.alive; k++) {
    const o = [from.pos.x, 1.68, from.pos.z], t = [to.pos.x, 1.2, to.pos.z], d = t.map((v, i) => v - o[i]), L = Math.hypot(...d);
    send(from, { t: 'shot', at: Date.now() - 50, o, d: d.map((v) => v / L) }); await sleep(170);
  }
  await sleep(150);
  return !row(from, to.id)?.alive;
};
await waitFor(() => bots.every((b) => b.s));
for (const b of bots) send(b, { t: 'pick', theme: ['vanguard', 'conductor', 'mender'][b.i % 3] });

// ---- round 1: nobody fights; everyone hides at their spawn ----
await live();
ok(bots[0].s.rules === 'lastdose' && bots[0].s.serums === 2 && bots[0].s.karma === 0, 'rules lastdose, 2 serums, Mana Deviation 0 at the start');
ok(row(A()[0], B()[0].id).karma === null && row(A()[0], A()[1].id).karma != null, 'enemy Mana Deviation and serums are hidden, teammates\' shown');
const t0 = Date.now();
await waitFor(() => bots.some((b) => b.msgs.some((m) => m.t === 'pvturn')), 30000);
const turnAt = ((Date.now() - t0) / 1000) * SPEED;
ok(turnAt > 55 && turnAt < 100, `idle hider is drained to death at ${Math.round(turnAt)} s of round time (target 60-90 s)`);
await waitFor(() => bots[0].s.phase !== 'live', 5000);
ok(bots[0].s.lastRound?.why === 'draw' && bots[0].s.score.A === 0 && bots[0].s.score.B === 0, `everyone drained in the same tick: draw, no point (${JSON.stringify(bots[0].s.lastRound)})`);

// ---- round 2: fights, serums, immunity, inject, the Tree ----
await live();
const [a0, a1, a2] = A(), [b0, b1, b2] = B();
// a0 vs b0 duel at the left of centre (outside the Tree ring), others stand aside
a0.pos = { x: -14, y: 0, z: 0 }; b0.pos = { x: -11, y: 0, z: 0 }; a1.pos = { x: -14, y: 0, z: 8 }; b1.pos = { x: 14, y: 0, z: 8 }; a2.pos = { x: -14, y: 0, z: -8 }; b2.pos = { x: 14, y: 0, z: -8 };
await sleep(600);
b0.hist = [];
ok(await shootDead(b0, a0), 'b0 kills a0');
await sleep(200);
const kBefore = Math.max(...b0.hist.map((x) => x.karma ?? 0)), st = b0.s, atKill = b0.hist.find((s) => !s.players.find((p) => p.id === a0.id)?.alive) || st;
ok(atKill.immuneT > 0 && atKill.karmaRate <= 0, `killer immune (${atKill.immuneT} of ${atKill.immuneMax}s at x${SPEED} speed), Mana Deviation frozen (rate ${atKill.karmaRate})`);
ok(st.karma <= kBefore * 0.5 + 2 && st.players.find((p) => p.id === b0.id).hp >= 100, `kill rejuvenates: Mana Deviation ${Math.round(kBefore)} -> ${Math.round(st.karma)}, Life ${st.players.find((p) => p.id === b0.id).hp}`);
ok(st.vials.length === 2, `victim's 2 serums dropped as vials (${st.vials.length})`);
// enemy b0 walks onto the vials: takes one (2 -> 3, cap), one stays
b0.pos = { x: st.vials[0].x, y: 0, z: st.vials[0].z }; await sleep(500);
ok(b0.s.serums === 3 && b0.s.vials.length === 1, `enemy takes a vial up to the cap of 3 (serums ${b0.s.serums}, ${b0.s.vials.length} left)`);
// ally a1 takes the other one (one vial at a time from the right spot)
const v = a1.s.vials[0]; a1.pos = { x: v.x, y: 0, z: v.z }; b0.pos = { x: -11, y: 0, z: 4 }; await sleep(500);
ok(a1.s.serums === 3 && a1.s.vials.length === 0, `the victim's teammate takes the last vial (serums ${a1.s.serums})`);
// inject: Mana Deviation -45
await waitFor(() => a2.s.karma > 50, 10000);
const kb = a2.s.karma; send(a2, { t: 'inject' }); await sleep(400);
ok(a2.s.injectT > 0, `inject started (${a2.s.injectT}s, hands busy)`);
await sleep(1100);
ok(a2.s.serums === 1 && a2.s.karma < kb - 30, `inject done: serums 2 -> ${a2.s.serums}, Mana Deviation ${Math.round(kb)} -> ${Math.round(a2.s.karma)}`);
// the Tree: a1 alone inside cleanses; b1 joins -> contested, no cleanse
a1.pos = { x: 1, y: 0, z: 1 }; await sleep(500);
ok(a1.s.tree.holder === 'A' && a1.s.karmaRate < 0, `one team in the Tree: held by A, Mana Deviation ${a1.s.karmaRate}/s`);
b1.pos = { x: -1, y: 0, z: -1 }; await sleep(500);
ok(a1.s.tree.holder === 'contested' && a1.s.karmaRate > 0, `both teams in: contested, no cleanse (rate ${a1.s.karmaRate})`);
// finish the round: B kills everyone left on A
for (const a of A().filter((x) => row(b0, x.id)?.alive)) { b0.pos = { x: a.pos.x + 3, y: 0, z: a.pos.z }; await sleep(300); await shootDead(b0, a); }
await waitFor(() => b0.s.phase !== 'live', 8000);
ok(b0.s.score.B === 1, `B wins round 2 by elimination (score ${JSON.stringify(b0.s.score)})`);

// ---- rounds 3+4: B wins two more; sides swap after round 2; first to 3 ----
const quickRound = async () => {
  await live(); await sleep(400);
  for (const [i, a] of A().entries()) { a.pos = { x: -14, y: 0, z: -10 + i * 10 }; }
  await sleep(400);
  for (const a of A()) { b0.pos = { x: a.pos.x + 3, y: 0, z: a.pos.z }; await sleep(300); await shootDead(b0, a); }
  await waitFor(() => b0.s.phase !== 'live', 8000);
};
await quickRound();
ok(b0.s.swapped === true && b0.s.round === 3, `sides swapped for round 3 (halftime after 2 rounds)`);
ok(b0.s.score.B === 2, `score B ${b0.s.score.B}`);
await quickRound();
ok(b0.s.phase === 'over' && b0.s.winner === 'B' && b0.s.score.B === 3, `first to 3 wins the match (${b0.s.phase}, ${b0.s.winner}, ${JSON.stringify(b0.s.score)})`);
ok(Array.isArray(b0.s.stats) && b0.s.mvp === b0.id && b0.s.stats.find((r) => r.id === a1.id)?.serumsTaken === 1, `stats + MVP (mvp ${b0.s.mvp}, b0 kills ${b0.s.stats.find((r) => r.id === b0.id)?.k})`);
clearInterval(pump); for (const b of bots) b.w.close(); srv.kill();
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
