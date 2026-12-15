// gameplay 53: server soak + fuzz. Starts its own server (port 8790, x20 Last Dose clock) and drives ws bots for
// SOAK_MIN minutes (default 30): co-op squads of 3 (a drop + rejoin, a drop that times out), PvP 3v3 Last Dose
// rounds with shots and serums, rooms made and left empty, and a fuzz bot (malformed, oversized, prototype keys, flood).
// Pass: the process never dies, every idle check has 0 rooms/players/sockets, timers and handles back to the
// baseline, heap within +4 MB of the first idle sample, idle CPU < 5%.
//   NODE_PATH=<folder with ws> SOAK_MIN=30 node tools/tests/server-soak.mjs
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const PORT = 8790, MIN = +(process.env.SOAK_MIN || 30), END = Date.now() + MIN * 60000;
const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '../../server');
const srv = spawn(process.execPath, ['--expose-gc', 'index.js'], { cwd: dir, env: { ...process.env, PORT: String(PORT), SRV_STATS: '1', PVP_LD_SPEED: '20', PVP_PICK_S: '2', AWAY_S: '4', PVP_NO_MOVECHECK: '1' } });
let srvLog = '', died = null;
srv.stdout.on('data', (d) => { srvLog += d; if (srvLog.length > 2e5) srvLog = srvLog.slice(-1e5); });
srv.stderr.on('data', (d) => { srvLog += d; process.stderr.write('[srv] ' + d); });
srv.on('exit', (c) => { died = c; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stats = async (gc) => (await fetch(`http://localhost:${PORT}/srvstats${gc ? '?gc' : ''}`)).json();
for (let i = 0; i < 50; i++) { try { await stats(); break; } catch { await sleep(200); } }

let fails = 0; const ok = (n, c, i) => { console.log((c ? 'OK   ' : 'FAIL ') + n + (i !== undefined ? ' ' + JSON.stringify(i) : '')); if (!c) fails++; };
let keyN = 0;
function bot(join, o = {}) {
  const b = { id: null, msgs: 0, open: false, closed: false, timers: [], spawn: null, state: { x: 0, y: 0, z: 0, hp: 100, k: 1 } };
  b.key = o.key || 'k' + (++keyN);
  b.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  b.send = (m) => { if (b.ws.readyState === 1) b.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
  b.ws.on('open', () => { b.open = true; b.send({ t: 'join', key: b.key, ...join }); });
  b.ws.on('message', (d) => { b.msgs++; let m; try { m = JSON.parse(d); } catch { return; }
    if (m.t === 'welcome') b.id = m.id, b.room = m.room, b.team = m.team;
    if (m.t === 'start') b.started = true;
    if (m.t === 'pvspawn') { b.spawn = m; b.state.x = m.x; b.state.z = m.z; }
    if (m.t === 'pvp') b.pv = m.s;
    if (m.t === 'room') b.roomInfo = m; });
  b.ws.on('error', () => {}); b.ws.on('close', () => { b.closed = true; b.timers.forEach(clearInterval); });
  b.every = (ms, f) => b.timers.push(setInterval(f, ms));
  b.close = () => { b.timers.forEach(clearInterval); try { b.ws.close(); } catch {} };
  b.drop = () => { b.timers.forEach(clearInterval); try { b.ws.terminate(); } catch {} };
  return b;
}
const code = () => 'S' + Math.random().toString(36).slice(2, 6).toUpperCase();
const until = async (f, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(50); } return false; };

async function pvp() {
  const room = code(), bots = [0, 1, 2, 3, 4, 5].map((i) => bot({ room, name: 'P' + i, pvp: '3v3' }));
  await until(() => bots.every((b) => b.started));
  const themes = ['vanguard', 'conductor', 'warden', 'mender'];
  bots.forEach((b, i) => b.send({ t: 'pick', theme: themes[i % 4] }));
  for (const b of bots) {
    b.every(50, () => { b.state.x += (Math.random() - 0.5) * 0.3; b.send({ t: 'state', s: { x: b.state.x, y: 0, z: b.state.z } }); });
    b.every(250, () => {
      const foes = bots.filter((q) => q.team && q.team !== b.team); const f = foes[Math.floor(Math.random() * foes.length)]; if (!f) return;
      const o = [b.state.x, 1.68, b.state.z], d = [f.state.x - o[0], 1.2 - 1.68, f.state.z - o[2]];
      b.send({ t: 'shot', o, d, at: Date.now() });
      if (Math.random() < 0.05) b.send({ t: 'skill', slot: Math.random() < 0.5 ? 'q' : 'f', o, d, at: Date.now() });
      if (Math.random() < 0.03) b.send({ t: 'inject' });
    });
  }
  await sleep(40000);                                                // ~2 Last Dose rounds at x20
  bots[3].drop(); await sleep(1000);
  const back = bot({ room, name: 'P3', pvp: '3v3' }, { key: bots[3].key }); await until(() => back.id);
  await sleep(8000);
  bots.forEach((b) => b.send({ t: 'rematch' }));
  await sleep(2000);
  for (const b of [...bots, back]) b.close();
}
async function empties() {
  for (let i = 0; i < 5; i++) { const b = bot(i % 2 ? { create: true, name: 'E' } : { quick: true, name: 'E' }); await until(() => b.id); b.close(); }
  const p = bot({ create: true, pvp: '5v5', name: 'E' }); await until(() => p.id); p.drop();
}
async function fuzz() {
  const b = bot({ room: code(), name: 'F' }); await until(() => b.id);
  for (const g of ['null', '[]', '5', '"x"', '{', '{"t":5}', '{"t":"state","s":[1,2]}', '{"t":"state","s":null}', '{"t":"state","s":{"__proto__":{"polluted":1},"x":1}}',
    JSON.stringify({ t: 'state', s: Object.fromEntries(Array.from({ length: 200 }, (_, i) => ['k' + i, i])) }), '{"t":"act","to":{"a":1}}', '{"t":"w","to":"x","d":1}',
    '{"t":"pick","theme":"__proto__"}', '{"t":"shot","o":"a","d":[1]}', '{"t":"skill","slot":{}}', '{"t":"again"}', '{"t":"join","room":{}}', '{"t":"constructor"}']) b.send(g);
  b.ws.send(Buffer.from([0, 1, 2, 3]), { binary: true });
  const big = bot({ room: code(), name: 'B' }); await until(() => big.id); big.send('{"t":"fx","fx":"' + 'x'.repeat(20000) + '"}'); // over maxPayload
  const pv = bot({ room: code(), name: 'V', pvp: '1v1' }); await until(() => pv.id); pv.send('{"t":"pick","theme":"__proto__"}'); pv.send({ t: 'shot', o: [NaN], d: 'x' });
  const fl = bot({ room: code(), name: 'L' }); await until(() => fl.id);
  for (let i = 0; i < 3000; i++) fl.send({ t: 'fx', fx: { i } });         // flood: dropped, then kicked
  const kicked = await until(() => fl.closed, 8000);
  await sleep(500);
  for (const x of [b, big, pv, fl]) x.close();
  return { kicked, bigClosed: big.closed };
}

// warm-up cycle, then idle baseline
const idle = async (label) => { await sleep(7000); const s = await stats(true); await sleep(10000); const t = await stats(true); return { label, ...t, idleCpu: null, s0: s }; };
const cpuIdle = async () => { await fetch(`http://localhost:${PORT}/srvstats?reset`); await sleep(10000); return (await stats()).cpuPct; };
await Promise.all([pvp(), empties()]);
const f0 = await fuzz();
ok('fuzz: flood socket kicked', f0.kicked); ok('fuzz: oversized message closes the socket', f0.bigClosed);
const base = await idle('baseline'); base.idleCpu = await cpuIdle();
console.log('baseline', JSON.stringify(base));
const samples = [];
let cyc = 0;
while (Date.now() < END && died === null) {
  cyc++;
  await Promise.all([pvp(), empties(), cyc % 3 === 0 ? fuzz() : null]);
  if (cyc % 3 === 0 || Date.now() >= END) { const s = await idle('cycle ' + cyc); samples.push(s); console.log(`cycle ${cyc} idle: rooms ${s.rooms} players ${s.players} sockets ${s.sockets} heap ${s.heapMB} MB timers ${s.timers} handles ${s.handles} errors ${s.errors} kicks ${s.kicks} (${Math.round((END - Date.now()) / 60000)} min left)`); }
}
ok('server never crashed', died === null, { exit: died });
if (died === null) {
  const last = samples[samples.length - 1] || (await idle('end'));
  last.idleCpu = await cpuIdle();
  ok('idle: no rooms, players or sockets left', last.rooms === 0 && last.players === 0 && last.sockets === 0, { rooms: last.rooms, players: last.players, sockets: last.sockets });
  ok('idle: timers and handles back to baseline', last.timers <= base.timers && last.handles <= base.handles + 1, { timers: [base.timers, last.timers], handles: [base.handles, last.handles] });
  ok('heap flat (within +4 MB of baseline)', last.heapMB <= base.heapMB + 4, { base: base.heapMB, last: last.heapMB, all: samples.map((s) => s.heapMB) });
  ok('idle CPU under 5%', last.idleCpu < 5, { cpuPct: last.idleCpu });
  ok('no handler errors logged (bad input is filtered, not caught)', last.errors === 0, { errors: last.errors, log: (srvLog.match(/\[error\][^\n]*/g) || []).slice(0, 5) });
  console.log(`cycles ${cyc}, kicks ${last.kicks}`);
}
srv.kill();
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
