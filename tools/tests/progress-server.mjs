// gameplay 60: the end-of-match summary (pvsum) the client turns into local XP. 4 ws bots in a 2v2 Last Dose room,
// 2 rounds to win (PVP_TUNE), own server :8798.   NODE_PATH=<ws> node tools/tests/progress-server.mjs
// Round 1: a0 headshots b0 from 31 m and then b1 (Long Shot, Sharpshooter, Clean Sweep) while a1 holds the Tree.
// Round 2: a0 lets Mana Deviation pass 90, cleanses in the Tree, a1 kills both (Last Breath). B never shoots (Ghost for A).
// Also: a match that ends in the pick phase sends no summary.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
const require = createRequire(import.meta.url);
const WS = require(process.env.NODE_PATH ? path.join(process.env.NODE_PATH, 'ws') : 'ws');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const { MAPS, _test } = require(path.join(root, 'server/pvp.js'));
const PORT = 8798, SPEED = 8;
let fails = 0; const ok = (c, m, info) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m + (info !== undefined ? ' ' + JSON.stringify(info) : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn('node', ['index.js'], { cwd: path.join(root, 'server'), env: { ...process.env, PORT: String(PORT), PVP_PICK_S: '2', PVP_LD_SPEED: String(SPEED), PVP_NO_MOVECHECK: '1', PVP_ANY_MAP: '1', MMR_FILE: 'off', PVP_TUNE: JSON.stringify({ rounds: { '2v2': 2 }, lastdose: { tideStartS: 300, tideEndS: 320, fullTideS: 330 } }) }, stdio: 'ignore' });
await sleep(800);
const MAP = 'glasswater';
const mk = (room, i, mode, list) => new Promise((res) => {
  const w = new WS(`ws://localhost:${PORT}/ws`), b = { w, i, s: null, pos: { x: 0, z: 0 }, msgs: [] };
  w.on('message', (d) => { const m = JSON.parse(d); b.msgs.push(m); if (m.t === 'welcome') { b.id = m.id; b.team = m.team; } if (m.t === 'pvp') b.s = m.s; if (m.t === 'pvspawn') b.pos = { x: m.x, z: m.z }; });
  w.on('open', () => { w.send(JSON.stringify({ t: 'join', room, name: 'P' + i, pvp: mode, map: MAP, key: room + i })); list.push(b); res(b); });
});
const send = (b, m) => b.w.readyState === 1 && b.w.send(JSON.stringify(m));
const waitFor = async (f, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(30); } return false; };
const row = (b, id) => b.s?.players.find((p) => p.id === id);
const head = (from, to) => { const o = [from.pos.x, 1.68, from.pos.z], t = [to.pos.x, 1.6, to.pos.z], d = t.map((v, i) => v - o[i]), L = Math.hypot(...d); send(from, { t: 'shot', at: Date.now() - 40, o, d: d.map((v) => v / L) }); };
const kill = async (from, to) => { for (let k = 0; k < 30 && row(from, to.id)?.alive; k++) { head(from, to); await sleep(380); } return !row(from, to.id)?.alive; };
// a clear 31 m line on the map (server's own ray test), away from the centre Tree
const clear = (() => { const M = MAPS[MAP]; for (let x = -24; x <= 24; x++) for (let z = -24; z <= 24; z++) for (const a of [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4]) {
  const d = [Math.cos(a), 0, Math.sin(a)]; if (Math.hypot(x, z) < 12) continue;
  if (_test.rayWorld([x, 1.68, z], d, 31.5, [], M) >= 31.4) return { a: { x, z }, b: { x: +(x + d[0] * 31).toFixed(2), z: +(z + d[2] * 31).toFixed(2) } }; } return null; })();
ok(!!clear, 'found a clear 31 m line', clear);

// --- forfeit in the pick phase: no summary ---
{ const L = []; const room = 'PF' + Math.floor(Math.random() * 900 + 100);
  const p0 = await mk(room, 0, '1v1', L), p1 = await mk(room, 1, '1v1', L);
  await waitFor(() => p0.s && p1.s, 5000); p1.w.close(); await sleep(1200);
  ok(!p0.msgs.some((m) => m.t === 'pvsum'), 'a match that ends in the pick phase sends no summary'); p0.w.close(); }

const bots = [], room = 'PG' + Math.floor(Math.random() * 900 + 100);
for (let i = 0; i < 4; i++) await mk(room, i, '2v2', bots);
const pump = setInterval(() => { for (const b of bots) send(b, { t: 'state', s: { x: b.pos.x, y: 0, z: b.pos.z, yaw: 0 } }); }, 66);
await waitFor(() => bots.every((b) => b.s));
for (const b of bots) send(b, { t: 'pick', theme: 'warden' });
const A = () => bots.filter((b) => b.team === 'A'), B = () => bots.filter((b) => b.team === 'B');
await waitFor(() => bots.every((b) => b.s?.phase === 'freeze'), 20000);
let [a0, a1] = A(), [b0, b1] = B();
const tree = a0.s.tree;
ok(!!tree, 'Last Dose room has the Tree', tree);
// round 1
const place1 = () => { a0.pos = { ...clear.a }; b0.pos = { ...clear.b }; b1.pos = { x: clear.a.x + (clear.b.x - clear.a.x) * 0.3, z: clear.a.z + (clear.b.z - clear.a.z) * 0.3 }; a1.pos = { x: tree.x, z: tree.z }; };
place1();
await waitFor(() => a0.s?.phase === 'live', 10000); await sleep(2300); // spawn protection
ok(await kill(a0, b0), 'round 1: a0 headshots b0 from 31 m');
ok(await kill(a0, b1), 'round 1: a0 takes b1 too');
// round 2: a0 waits in the open until Mana Deviation >= 90, then cleanses in the Tree; a1 kills both
await waitFor(() => a0.s?.round === 2 && a0.s.phase === 'freeze', 20000);
[a0, a1] = A(); [b0, b1] = B();
a0.pos = { ...clear.a }; a1.pos = { x: tree.x, z: tree.z }; b0.pos = { ...clear.b }; b1.pos = { x: clear.a.x + (clear.b.x - clear.a.x) * 0.3, z: clear.a.z + (clear.b.z - clear.a.z) * 0.3 };
await waitFor(() => a0.s?.phase === 'live', 10000);
// B injects both serums so they don't turn before a1 gets to them; a1 waits in the Tree (cleansed)
await sleep(9000); send(b0, { t: 'inject' }); send(b1, { t: 'inject' }); await sleep(1800); send(b0, { t: 'inject' }); send(b1, { t: 'inject' });
await waitFor(() => (a0.s.karma ?? 0) >= 90, 30000);
const k90 = a0.s.karma; a0.pos = { x: tree.x, z: tree.z }; a1.pos = { ...clear.a }; await sleep(400); const kin = a0.s.karma;
await sleep(600);
ok(k90 >= 90 && k90 < 100 && a0.s.karma < kin, 'round 2: a0 reached 90 Mana Deviation and is cleansing in the Tree', { k90, now: a0.s.karma });
await kill(a1, b1); await kill(a1, b0);
const got = await waitFor(() => bots.every((b) => b.msgs.some((m) => m.t === 'pvsum')), 8000);
ok(got, 'every player gets a summary when the match ends');
const S = (b) => b.msgs.find((m) => m.t === 'pvsum') || {};
const s0 = S(a0), s1 = S(a1), sb = S(b0);
console.log('a0', JSON.stringify(s0)); console.log('a1', JSON.stringify(s1)); console.log('b0', JSON.stringify(sb));
ok(s0.won === true && s1.won === true && sb.won === false && S(b1).won === false, 'won / lost per team');
ok(s0.rounds === 2 && s0.played === 2 && s0.roundsWon === 2 && s0.rules === 'lastdose' && s0.mode === '2v2', 'rounds, played, rules, mode');
ok(s0.k === 2 && s1.k === 2 && sb.d === 2 && s0.a + s1.a >= 0, 'kills and deaths', { a0: s0.k, a1: s1.k, b0d: sb.d });
ok(s0.longK >= 1, 'Long Shot: a 31 m kill counts', s0.longK);
ok(s0.hsBest >= 3 && s0.heads >= s0.hsBest, 'Sharpshooter: 3+ headshots in one round', { hsBest: s0.hsBest, heads: s0.heads });
ok(s0.sweeps === 1 && s1.sweeps === 1 && sb.sweeps === 0, 'Clean Sweep: whole enemy team in one round', { a0: s0.sweeps, a1: s1.sweeps });
ok(s1.treeS >= 10, 'Tree hold seconds counted (game clock)', s1.treeS);
ok(s0.lastBreath === 1 && s1.lastBreath === 0, 'Last Breath: won a round after 90+ Mana Deviation', { a0: s0.lastBreath, a1: s1.lastBreath });
ok(s0.ghost === 2 && s1.ghost === 2 && sb.ghost === 0, 'Ghost: won untouched and alive', { a0: s0.ghost, a1: s1.ghost });
ok(s0.comeback === false && typeof s0.mvp === 'boolean' && (s0.mvp || s1.mvp), 'comeback false, one MVP on the winning side');
ok(!bots.some((b) => b.msgs.filter((m) => m.t === 'pvsum').length > 1), 'exactly one summary each');
clearInterval(pump); for (const b of bots) b.w.close(); srv.kill();
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
