// Bots: server-side bots fill seats. Own server on :8820 (short picks, short ready check / forming).
//   NODE_PATH=<dir with ws> node tools/tests/bots.mjs      (or run after `cd server && npm install`)
// 1) 'botmatch' 1v1 and 5v5 start at once with bots in every other seat, bots pick, the round goes live, a bot shoots the idle human
// 2) a lone queued player is matched against a bot after the forming wait + ready check
// (queue.mjs runs with BOTS=off: it tests the human-only size table)
// 3) when the last human leaves, the room (and its bots) is gone
import { createRequire } from 'module'; import { spawn } from 'child_process'; import path from 'path';
const require = createRequire(import.meta.url), root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const WS = require(path.join(root, 'server/node_modules/ws'));
const PORT = 8820;
const srv = spawn('node', ['index.js'], { cwd: path.join(root, 'server'), env: { ...process.env, PORT: String(PORT), PVP_PICK_S: '4', READY_S: '4', AWAY_S: '1', MM_FORM_K: '0.2', MMR_FILE: 'off', TELEMETRY: 'off' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', (d) => (log += d)); srv.stderr.on('data', (d) => (log += d));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); await sleep(1000);
let fails = 0; const ok = (c, msg) => { console.log((c ? 'ok   ' : 'FAIL ') + msg); if (!c) fails++; };
function client(name) {
  const c = { w: new WS(`ws://localhost:${PORT}/ws`), msgs: [], s: null, id: 0, hits: 0, room: null };
  c.w.on('message', (d) => { const m = JSON.parse(d); c.msgs.push(m); if (m.t === 'hi') c.id = m.id; if (m.t === 'welcome') { c.id = m.id; c.room = m.room; } if (m.t === 'pvp') c.s = m.s; if (m.t === 'pvh' && m.to === c.id) c.hits++; if (m.t === 'pvspawn') c.spawn = m; });
  c.send = (m) => c.w.send(JSON.stringify(m));
  return new Promise((res) => c.w.on('open', () => { c.send({ t: 'hello', name, key: name + Math.random() }); res(c); }));
}
async function until(f, ms, label) { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(100); } console.log('timeout: ' + label); return false; }
async function idleHuman(c) { // pick, then stand still at the spawn
  c.iv = setInterval(() => { if (c.s?.phase === 'pick' && !c.picked) { c.picked = true; c.send({ t: 'pick', theme: 'warden' }); } if (c.spawn) c.send({ t: 'state', s: { x: c.spawn.x, y: 0, z: c.spawn.z, yaw: 0, theme: 'warden', bound: true, alive: true } }); }, 100);
}
for (const [mode, n] of [['1v1', 2], ['5v5', 10]]) {
  const c = await client('Human' + mode); await sleep(200); await idleHuman(c);
  c.send({ t: 'botmatch', mode });
  ok(await until(() => c.s && c.s.players.length === n, 4000, mode + ' seats'), `${mode}: ${n} players seated at once`);
  ok(c.s && c.s.players.filter((p) => p.bot).length === n - 1, `${mode}: the other ${n - 1} seats are bots (flagged bot:true)`);
  const A = c.s?.players.filter((p) => p.team === 'A').length, B = c.s?.players.filter((p) => p.team === 'B').length; ok(A === n / 2 && B === n / 2, `${mode}: teams ${A} v ${B}`);
  ok(await until(() => c.s?.phase === 'live', 15000, mode + ' live'), `${mode}: bots picked and the round went live`);
  ok(c.s?.players.every((p) => p.theme), `${mode}: every bot has a role`);
  if (mode === '1v1') ok(await until(() => c.hits > 0, 40000, 'bot hits human'), `${mode}: the bot found and shot the human (${c.hits} hits)`);
  else ok(await until(() => c.s.players.some((p) => p.k > 0 || p.hp < c.s.hpMax) || c.hits > 0, 60000, '5v5 fighting'), `${mode}: bots fight (damage or kills seen)`);
  clearInterval(c.iv); c.w.close(); await sleep(500);
}
// solo queue -> bot match
{ const c = await client('SoloQ'); await sleep(200); await idleHuman(c); c.send({ t: 'queue' });
  ok(await until(() => c.room, 15000, 'queue room'), 'solo queue forms a room'); c.send({ t: 'ready', on: true });
  ok(await until(() => c.s && c.s.players.length === 2 && c.s.players.some((p) => p.bot), 15000, 'solo bot'), 'solo player is matched against a bot');
  ok(await until(() => c.s?.phase === 'live', 15000, 'solo live'), 'queue bot match goes live'); clearInterval(c.iv); c.w.close(); await sleep(2500); }
// host adds / removes bots in a private lobby, then starts
{ const c = await client('HostB'); await sleep(200); await idleHuman(c); c.send({ t: 'join', create: true, auto: true });
  ok(await until(() => c.room, 4000, 'private room'), 'private lobby created');
  const last = () => [...c.msgs].reverse().find((m) => m.t === 'room');
  c.send({ t: 'addbot', team: 'B' }); c.send({ t: 'addbot', team: 'A' });
  ok(await until(() => last()?.players.filter((p) => p.bot).length === 2, 3000, 'addbot'), 'host adds two bots (flagged bot)');
  c.send({ t: 'rmbot', id: last().players.find((p) => p.bot).id });
  ok(await until(() => last()?.players.filter((p) => p.bot).length === 1, 3000, 'rmbot'), 'host removes a bot');
  const g = await client('Guest'); g.send({ t: 'join', room: c.room }); await sleep(500); g.send({ t: 'addbot' });
  await sleep(400); ok(last().players.filter((p) => p.bot).length === 1, 'a guest cannot add bots'); g.w.close();
  c.send({ t: 'start' });
  ok(await until(() => c.s?.phase === 'pick' && c.s.players.length === 2 && c.s.players.some((p) => p.bot), 8000, 'start'), 'Start plays the lobby with its bot'); clearInterval(c.iv); c.w.close(); await sleep(2500); }
const rooms = await (await fetch(`http://localhost:${PORT}/rooms`)).json().catch(() => null);
ok(!rooms || (Array.isArray(rooms) ? rooms.length === 0 : !(rooms.rooms || []).length), 'rooms with only bots are removed when the human leaves');
ok(!/\[error\]/.test(log), 'no server errors'); if (/\[error\]/.test(log)) console.log(log.split('\n').filter((l) => /error/.test(l)).slice(0, 8).join('\n'));
srv.kill(); process.exit(fails ? 1 : 0);
