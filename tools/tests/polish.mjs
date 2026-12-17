// gameplay 59: spawn protection + death recap, server side, with 4 ws bots in a 2v2 Last Dose room (own server :8796).
//   NODE_PATH=<ws> node tools/tests/polish.mjs
// Checks: shots in the first 2 s of a round do nothing (the shooter hears prot); attacking ends your own protection;
// after 2 s damage lands; a kill sends the victim a recap (killer, Life left, slot/part, Mana Deviation, damage log);
// a Mana Deviation turn sends cause 'karma'.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
const require = createRequire(import.meta.url);
const WS = require(process.env.NODE_PATH ? path.join(process.env.NODE_PATH, 'ws') : 'ws');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const PORT = 8796, SPEED = 20;
let fails = 0; const ok = (c, m, info) => { if (!c) fails++; console.log((c ? 'OK   ' : 'FAIL ') + m + (info !== undefined ? ' ' + JSON.stringify(info) : '')); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn('node', ['index.js'], { cwd: path.join(root, 'server'), env: { ...process.env, PORT: String(PORT), PVP_PICK_S: '2', PVP_LD_SPEED: String(SPEED), PVP_NO_MOVECHECK: '1', PVP_ANY_MAP: '1', MMR_FILE: 'off' }, stdio: 'ignore' });
await sleep(800);
const room = 'PL' + Math.floor(Math.random() * 900 + 100);
const bots = [];
const mk = (i) => new Promise((res) => {
  const w = new WS(`ws://localhost:${PORT}/ws`), b = { w, i, s: null, pos: { x: 0, z: 0 }, msgs: [] };
  w.on('message', (d) => { const m = JSON.parse(d); b.msgs.push(m); if (m.t === 'welcome') { b.id = m.id; b.team = m.team; } if (m.t === 'pvp') b.s = m.s; if (m.t === 'pvspawn') b.pos = { x: m.x, z: m.z }; });
  w.on('open', () => { w.send(JSON.stringify({ t: 'join', room, name: 'P' + i, pvp: '2v2', map: 'glasswater', key: 'p' + i })); res(b); });
});
for (let i = 0; i < 4; i++) bots.push(await mk(i));
const send = (b, m) => b.w.readyState === 1 && b.w.send(JSON.stringify(m));
const pump = setInterval(() => { for (const b of bots) send(b, { t: 'state', s: { x: b.pos.x, y: 0, z: b.pos.z, yaw: 0 } }); }, 66);
const waitFor = async (f, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(30); } return false; };
const row = (b, id) => b.s?.players.find((p) => p.id === id);
const shot = (from, to) => { const o = [from.pos.x, 1.68, from.pos.z], t = [to.pos.x, 1.2, to.pos.z], d = t.map((v, i) => v - o[i]), L = Math.hypot(...d); send(from, { t: 'shot', at: Date.now() - 40, o, d: d.map((v) => v / L) }); };
await waitFor(() => bots.every((b) => b.s));
for (const b of bots) send(b, { t: 'pick', theme: b.i < 2 ? 'warden' : 'mender' });
const A = () => bots.filter((b) => b.team === 'A'), B = () => bots.filter((b) => b.team === 'B');
await waitFor(() => bots.every((b) => b.s?.phase === 'freeze'), 20000);
const [a0, a1] = A(), [b0, b1] = B();
// everyone in the open, a0 3 m from b0
a0.pos = { x: -14, z: 0 }; b0.pos = { x: -11, z: 0 }; a1.pos = { x: -14, z: 10 }; b1.pos = { x: 14, z: 10 };
await waitFor(() => a0.s?.phase === 'live', 10000);
const t0 = Date.now();
ok(row(a0, b0.id)?.prot === true && a0.s.me?.prot > 1, 'round start: everyone protected for 2 s', { rowProt: row(a0, b0.id)?.prot, myProt: a0.s.me?.prot });
await sleep(150); a0.msgs = [];
shot(a0, b0); await sleep(250);
const ph = a0.msgs.find((m) => m.t === 'pvh');
ok(ph?.prot === true && ph.dmg === 0 && row(a0, b0.id)?.hp === a0.s.hpMax, 'shot into a protected player: 0 damage, shooter told prot', ph);
ok(!b0.msgs.some((m) => m.t === 'pvh' && m.to === b0.id && m.dmg > 0), 'the protected player took nothing');
await waitFor(() => a0.s?.me?.prot === 0, 3000);
ok(a0.s.me.prot === 0 && (Date.now() - t0) < 1800, 'attacking ended my own protection early', { prot: a0.s.me.prot, ms: Date.now() - t0 });
// b0 shoots back right away: a0 is unprotected now, so it lands; b0's own protection ends too
b0.msgs = []; a0.msgs = [];
shot(b0, a0); await sleep(250);
ok(a0.msgs.some((m) => m.t === 'pvh' && m.to === a0.id && m.dmg > 0), 'an attacker that dropped protection takes damage');
// after 2 s everyone is fair game; a0 kills b0 (b0 also takes a blast first, for the damage log)
await waitFor(() => Date.now() - t0 > 2200, 3000);
b0.msgs = [];
for (let k = 0; k < 30 && row(a0, b0.id)?.alive; k++) { shot(a0, b0); await sleep(360); }
await waitFor(() => b0.msgs.some((m) => m.t === 'pvrecap'), 3000);
const rc = b0.msgs.find((m) => m.t === 'pvrecap');
ok(rc?.cause === 'kill' && rc.killer?.id === a0.id && rc.killer.name === 'P' + a0.i && rc.killer.theme === 'warden', 'recap: who killed me, with which theme', rc?.killer);
ok(rc && rc.killer.hp === row(a0, a0.id)?.hp && rc.killer.max === a0.s.hpMax && rc.killer.dist > 2 && rc.killer.dist < 4.5, 'recap: killer Life left and distance', { hp: rc?.killer?.hp, srv: row(a0, a0.id)?.hp, dist: rc?.killer?.dist });
ok(rc && rc.slot === 'lmb' && ['head', 'body', 'legs'].includes(rc.part) && typeof rc.karma === 'number' && rc.serums === 2, 'recap: slot, part, my Mana Deviation and serums', { slot: rc?.slot, part: rc?.part, karma: rc?.karma, serums: rc?.serums });
const lg = rc?.log?.find((e) => e.id === a0.id);
ok(lg && lg.dmg >= a0.s.hpMax - 1 && lg.dmg <= a0.s.hpMax && lg.hits >= 3 && lg.slot === 'lmb', 'recap: damage log adds up to my Life', { hpMax: a0.s.hpMax, log: rc?.log });
  ok(a0.s.hpMax === 150, 'Last Dose Life is 150 (gameplay 59b)', a0.s.hpMax);
ok(!a0.msgs.some((m) => m.t === 'pvrecap'), 'only the victim gets the recap');
// gameplay 59b: a serum also restores 30 Life (Last Dose)
{ const hp0 = row(a0, a0.id)?.hp; send(a0, { t: 'inject' }); await sleep(1700); const hp1 = row(a0, a0.id)?.hp;
  ok(hp0 < a0.s.hpMax && hp1 === Math.min(a0.s.hpMax, hp0 + 30) && a0.s.serums === 1, 'serum restores 30 Life', { hp0, hp1, serums: a0.s.serums }); }
// round 2: nobody fights; Mana Deviation turns everyone (20x clock): cause karma
await waitFor(() => a0.s?.phase === 'live' && a0.s.round === 2, 30000);
for (const b of bots) b.msgs = [];
a0.pos = { x: -28, z: 0 }; a1.pos = { x: -28, z: 4 }; b0.pos = { x: 28, z: 0 }; b1.pos = { x: 28, z: 4 };
await waitFor(() => bots.some((b) => b.msgs.some((m) => m.t === 'pvrecap')), 30000);
const kr = bots.map((b) => b.msgs.find((m) => m.t === 'pvrecap')).find(Boolean);
ok(kr?.cause === 'karma' && kr.killer === null && kr.karma === 100, 'Mana Deviation turn: recap cause karma', kr && { cause: kr.cause, karma: kr.karma });
clearInterval(pump); for (const b of bots) b.w.close(); srv.kill();
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
