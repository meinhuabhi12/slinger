// gameplay 61: private-room sides and uneven matches (server only, own server :8800).
//   NODE_PATH=<ws> node tools/tests/teams.mjs
// Players pick sides (G.lobby.switchTeam -> { t: 'team' }), the start keeps them; the host can lock the sides and move
// anyone; public rooms can't pick; uneven on = 5 players play 3v2 with nobody benched (off = 2v2 + bench); a fixed 3v3
// with uneven may start one short.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
const require = createRequire(import.meta.url);
const WS = require(path.join(process.env.NODE_PATH || '/tmp/wsdeps/node_modules', 'ws'));
const PORT = 8800;
const srv = spawn('node', ['index.js'], { cwd: path.resolve('server'), env: { ...process.env, PORT, COUNTDOWN_S: '0.3', MMR_FILE: 'off', PVP_PICK_S: '30' }, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
let fails = 0, n = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
const until = async (f, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(30); } return false; };
const all = [];
const client = (msg) => new Promise((res) => {
  const w = new WS(`ws://localhost:${PORT}/ws`), c = { w, msgs: [], send: (m) => w.readyState === 1 && w.send(JSON.stringify(m)) };
  w.on('message', (d) => { const m = JSON.parse(d); c.msgs.push(m); if (m.t === 'welcome') { c.id = m.id; c.room = m.room; } if (m.t === 'lobby') c.lobby = m.l; if (m.t === 'start') c.start = m; if (m.t === 'error') c.err = m.msg; });
  w.on('open', () => { c.send({ name: 'T' + ++n, key: 'tk' + n, ...msg }); all.push(c); res(c); });
});
const room = async (k, settings) => {
  const h = await client({ t: 'join', create: true, auto: true }); await until(() => h.room);
  const g = []; for (let i = 1; i < k; i++) g.push(await client({ t: 'join', room: h.room }));
  await until(() => h.lobby?.slots?.length === k);
  if (settings) { h.send({ t: 'settings', s: settings }); await until(() => Object.entries(settings).every(([a, v]) => h.lobby?.settings?.[a] === v)); }
  return [h, ...g];
};
const slot = (c, id) => c.lobby?.slots?.find((s) => s.id === id);
const close = (cs) => { for (const c of cs) c.w.close(); };

// 1. sides are picked and kept at the start
{ const cs = await room(4); const [h, a, b, c] = cs;
  ok(h.lobby.teamPick === true, 'private room offers side picking');
  a.send({ t: 'team', team: 'B' }); b.send({ t: 'team', team: 'B' }); h.send({ t: 'team', team: 'A' });
  await until(() => slot(h, a.id)?.team === 'B' && slot(h, b.id)?.team === 'B' && slot(h, h.id)?.team === 'A');
  ok(slot(h, a.id)?.team === 'B' && slot(h, b.id)?.team === 'B' && slot(h, c.id)?.team === null, 'picked sides show in the lobby slots', h.lobby.slots);
  h.send({ t: 'start' }); await until(() => cs.every((x) => x.start));
  const T = h.start?.teams || {};
  ok(T[a.id] === 'B' && T[b.id] === 'B' && T[h.id] === 'A' && T[c.id] === 'A', 'the start keeps the picks; the free player fills the gap', T);
  close(cs); await sleep(300); }

// 2. host lock: guests can't switch, the host can move them
{ const cs = await room(4, { teamLock: true }); const [h, a] = cs;
  a.err = null; a.send({ t: 'team', team: 'B' }); await until(() => a.err);
  ok(a.err && !slot(h, a.id)?.team, 'locked: a guest cannot switch', a.err);
  h.send({ t: 'team', id: a.id, team: 'B' }); await until(() => slot(h, a.id)?.team === 'B');
  ok(slot(h, a.id)?.team === 'B', 'locked: the host moves a guest');
  close(cs); await sleep(300); }

// 3. public rooms (queue) can't pick
{ const q = []; for (let i = 0; i < 2; i++) { const c = await client({ t: 'join', quick: true, pvp: '1v1' }); q.push(c); }
  await until(() => q.every((c) => c.room));
  q[0].send({ t: 'team', team: 'B' }); await sleep(300);
  ok(!q[0].lobby?.teamPick && !q[0].lobby?.slots?.some((s) => s.id === q[0].id && s.team === 'B'), 'public rooms have no side picking', q[0].lobby && { teamPick: q[0].lobby.teamPick });
  close(q); await sleep(300); }

// 4. five players: off = 2v2 + bench, on = 3v2
{ const cs = await room(5); const h = cs[0];
  ok(h.lobby.preview === '2v2', 'uneven off: 5 players preview 2v2 (+1 bench)', h.lobby.preview);
  h.send({ t: 'settings', s: { uneven: true } }); await until(() => h.lobby?.preview === '3v2');
  ok(h.lobby.preview === '3v2' && h.lobby.settings.uneven === true, 'uneven on: preview 3v2', h.lobby.preview);
  h.send({ t: 'start' }); await until(() => cs.every((x) => x.start));
  const T = h.start?.teams || {}, A = Object.values(T).filter((t) => t === 'A').length, B = Object.values(T).filter((t) => t === 'B').length;
  ok(A + B === 5 && Math.abs(A - B) === 1 && !(h.start.bench || []).length && h.start.pvp === '3v3', 'uneven start: 3v2 on the 3v3 maps, no bench', { A, B, bench: h.start.bench, pvp: h.start.pvp });
  await until(() => h.msgs.some((m) => m.t === 'pvp'));
  const st = [...h.msgs].reverse().find((m) => m.t === 'pvp')?.s;
  ok(st && st.players.length === 5 && !st.bench.length, 'the match has all 5 players', st && { players: st.players.length, bench: st.bench.length });
  close(cs); await sleep(300); }

// 5. fixed 3v3 + uneven starts with 5; without uneven it refuses
{ const cs = await room(5, { mode: '3v3' }); const h = cs[0];
  h.err = null; h.send({ t: 'start' }); await until(() => h.err || h.start);
  ok(!h.start && h.err, 'fixed 3v3 with 5 players: refused without uneven', h.err);
  h.send({ t: 'settings', s: { uneven: true } }); await until(() => h.lobby?.settings?.uneven === true);
  ok(h.lobby.minToStart === 5, 'uneven: a fixed 3v3 needs 5', h.lobby.minToStart);
  h.send({ t: 'start' }); await until(() => h.start);
  ok(h.start?.pvp === '3v3' && Object.keys(h.start.teams).length === 5, 'fixed 3v3 + uneven starts 3v2', h.start && { pvp: h.start.pvp });
  close(cs); }
srv.kill();
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
