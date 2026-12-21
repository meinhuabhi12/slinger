// gameplay 58: matchmaking checks with plain WebSocket clients (no browser) against a fresh server on :8791.
//   NODE_PATH=<dir with ws> node tools/tests/queue.mjs
// Covers the LAN size table, forming upgrades (+ 'qup' toasts), ready check, team balance with parties, duel rotation and
// bench, auto rooms with host settings and Start, back-to-queue, the room list, qinfo inside a match, and rotation
// inside a Match (unit level).
import { spawn } from 'child_process';
import { createRequire } from 'module';
import path from 'path';
const require = createRequire(import.meta.url);
const WebSocket = require('ws');
const root = path.resolve('.');
const PORT = 8791;
const env = { ...process.env, PORT: String(PORT), MM_FORM_K: '0.08', READY_S: '1.5', COUNTDOWN_S: '0.4', PVP_PICK_S: '60', MMR_FILE: 'off', BOTS: 'off', /* these tests cover the human-only size table */ MSG_RATE: '1000' };
const srv = spawn(process.execPath, [path.join(root, 'server/index.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; srv.stdout.on('data', (d) => { log += d; }); srv.stderr.on('data', (d) => { log += d; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(700);
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };

let nameN = 0;
function client(name = 'Bot' + ++nameN, autoReady = true) {
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`);
  const c = { ws, name, msgs: [], lobby: null, start: null, welcome: null, qinfo: null, qup: [], party: null, bench: [], errors: [] };
  ws.on('message', (d) => {
    const m = JSON.parse(d); c.msgs.push(m);
    if (m.t === 'hi') c.id = m.id;
    if (m.t === 'welcome') { c.welcome = m; c.id = m.id; }
    if (m.t === 'lobby') { c.lobby = m.l; if (autoReady && m.l?.state === 'ready' && !c.readied) { c.readied = true; c.send({ t: 'ready', on: true }); } }
    if (m.t === 'start') c.start = m;
    if (m.t === 'qinfo') c.qinfo = m;
    if (m.t === 'qup') c.qup.push(m);
    if (m.t === 'party') c.party = m.p;
    if (m.t === 'pvbench') c.bench.push(m.on);
    if (m.t === 'error') c.errors.push(m.msg);
  });
  c.send = (m) => ws.send(JSON.stringify(m));
  c.open = new Promise((r) => ws.on('open', () => { c.send({ t: 'hello', name, key: name + 'k' }); r(); }));
  c.close = () => ws.close();
  return c;
}
const until = async (f, ms = 8000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await sleep(50); } return false; };
const teams = (cs) => cs.map((c) => c.start?.teams?.[c.id] ?? '-');

// 1. two players -> 1v1 after the forming countdown and a ready check
{
  const a = client(), b = client(); await Promise.all([a.open, b.open]);
  a.send({ t: 'queue' }); b.send({ t: 'queue' });
  await until(() => a.lobby?.state === 'queue' && a.lobby.queue.inQueue === 2);
  ok(a.lobby?.queue?.forming === '1v1', '2 queued: forming 1v1', a.lobby?.queue);
  await until(() => a.start && b.start);
  ok(a.start?.pvp === '1v1' && !a.start.rules && new Set(teams([a, b])).size === 2, '2 -> Duel 1v1 with one player per side', { pvp: a.start?.pvp, teams: teams([a, b]) });
  a.close(); b.close(); await sleep(200);
}
// 2. forming upgrades as players arrive: 2 then 4 more -> 3v3, and the early ones hear "upgraded"
{
  const cs = Array.from({ length: 6 }, () => client()); await Promise.all(cs.map((c) => c.open));
  cs[0].send({ t: 'queue' }); cs[1].send({ t: 'queue' }); await sleep(150);
  for (const c of cs.slice(2)) { c.send({ t: 'queue' }); await sleep(60); }
  await until(() => cs.every((c) => c.start), 10000);
  ok(cs[0].qup.length >= 1 && cs[0].qup.at(-1).to === '3v3', 'early players get upgrade toasts (qup)', cs[0].qup);
  const t = teams(cs);
  ok(cs[0].start?.pvp === '3v3' && t.filter((x) => x === 'A').length === 3 && t.filter((x) => x === 'B').length === 3, '6 -> 3v3, balanced 3/3', { pvp: cs[0].start?.pvp, t });
  cs.forEach((c) => c.close()); await sleep(200);
}
// 3. three players -> Duel rotation (winner stays), one on the bench
{
  const cs = Array.from({ length: 3 }, () => client()); await Promise.all(cs.map((c) => c.open));
  cs.forEach((c) => c.send({ t: 'queue' }));
  await until(() => cs.every((c) => c.start));
  const b = cs.filter((c) => c.start?.bench?.includes(c.id));
  ok(cs[0].start?.pvp === '1v1' && cs[0].start.rules === 'duelrot' && b.length === 1, '3 -> Duel rotation with 1 rotating', { rules: cs[0].start?.rules, bench: cs[0].start?.bench });
  cs.forEach((c) => c.close()); await sleep(200);
}
// 4. a party of 3 plus 4 solos -> 3v3 + 1 rotating, the party on one team
{
  const p = Array.from({ length: 3 }, () => client()); const s = Array.from({ length: 4 }, () => client());
  await Promise.all([...p, ...s].map((c) => c.open));
  p[0].send({ t: 'party', op: 'create' }); await until(() => p[0].party);
  p[1].send({ t: 'party', op: 'join', code: p[0].party.code }); p[2].send({ t: 'party', op: 'join', code: p[0].party.code });
  await until(() => p[0].party?.members.length === 3);
  ok(p[0].party?.members.length === 3, 'party of 3 formed', p[0].party);
  p[1].send({ t: 'queue' }); await sleep(100);
  ok(p[1].errors.some((e) => /leader/.test(e)), 'only the leader starts the search', p[1].errors);
  p[0].send({ t: 'queue' }); for (const c of s) c.send({ t: 'queue' });
  await until(() => [...p, ...s].every((c) => c.start), 10000);
  const tp = teams(p), all = [...p, ...s];
  ok(p[0].start?.pvp === '3v3' && new Set(tp).size === 1 && tp[0] !== null && all.filter((c) => c.start?.bench?.includes(c.id)).length === 1, '7 -> 3v3 + 1 rotating, party together', { tp, bench: p[0].start?.bench });
  // qinfo reaches players inside a match
  const q = client(); await q.open; q.send({ t: 'queue' });
  await until(() => p[0].qinfo?.n >= 1, 4000);
  ok(p[0].qinfo?.n >= 1 && Array.isArray(p[0].qinfo.rooms), 'in-match players see the queue count and room list', { n: p[0].qinfo?.n, rooms: p[0].qinfo?.rooms?.length });
  q.send({ t: 'unqueue' });
  all.forEach((c) => c.close()); q.close(); await sleep(200);
}
// 5. ten -> 5v5
{
  const cs = Array.from({ length: 10 }, () => client()); await Promise.all(cs.map((c) => c.open));
  cs.forEach((c) => c.send({ t: 'queue' }));
  await until(() => cs.every((c) => c.start), 10000);
  ok(cs[0].start?.pvp === '5v5' && !cs[0].start.bench.length, '10 -> 5v5', cs[0].start?.pvp);
  cs.forEach((c) => c.close()); await sleep(200);
}
// 6. ready check: one player never readies -> dropped, the other goes back to the queue (front)
{
  const a = client(), b = client('Sleepy', false); await Promise.all([a.open, b.open]);
  a.send({ t: 'queue' }); b.send({ t: 'queue' });
  await until(() => b.lobby?.state === 'ready');
  ok(b.lobby?.state === 'ready' && b.lobby.readyCheck?.total > 0, 'ready check shown', b.lobby?.readyCheck);
  await until(() => a.lobby?.state === 'queue' && b.lobby === null, 5000);
  ok(a.lobby?.state === 'queue' && !a.start && b.errors.some((e) => /ready/.test(e)), 'unready player dropped, the ready one requeued', { a: a.lobby?.state, b: b.lobby, err: b.errors });
  a.close(); b.close(); await sleep(200);
}
// 7. auto private room: host settings, Start, countdown, back to queue
{
  const h = client('Host'), g = client('Guest'); await Promise.all([h.open, g.open]);
  h.send({ t: 'join', create: true, name: 'Host' }); await until(() => h.welcome);
  ok(h.welcome?.auto && h.lobby?.state === 'room' && h.lobby.host === h.id, 'create = auto room, creator is host', h.lobby);
  g.send({ t: 'join', room: h.welcome.room, name: 'Guest' }); await until(() => h.lobby?.slots?.length === 2);
  const list = await (await fetch(`http://localhost:${PORT}/rooms`)).json();
  ok(list.some((r) => r.room === h.welcome.room && r.count === 2), '/rooms lists the room', list);
  g.send({ t: 'settings', s: { mode: '3v3' } }); await sleep(150);
  ok(h.lobby?.settings?.mode === 'auto', 'guests cannot change settings', h.lobby?.settings);
  h.send({ t: 'settings', s: { mode: '2v2', rounds: 5, karmaSpeed: 1.3, tide: false, map: 'vault' } }); await sleep(150);
  ok(h.lobby?.settings?.mode === '2v2' && h.lobby.settings.rounds === 5 && h.lobby.settings.tide === false, 'host settings apply', h.lobby?.settings);
  h.send({ t: 'start' }); await sleep(200);
  ok(h.errors.some((e) => /Not enough/.test(e)), '2v2 with 2 players refused', h.errors);
  h.send({ t: 'settings', s: { mode: 'auto' } }); await sleep(100);
  h.send({ t: 'start' });
  await until(() => h.lobby?.state === 'starting', 2000);
  ok(true, 'countdown shown');
  await until(() => h.start && g.start);
  ok(h.start?.pvp === '1v1' && h.start.map, 'host Start -> 1v1', { pvp: h.start?.pvp, map: h.start?.map });
  g.send({ t: 'requeue' }); await sleep(150);
  ok(g.lobby?.state !== 'queue', 'no back-to-queue in a live match', g.lobby);
  h.send({ t: 'leaveRoom' }); await sleep(150);
  g.send({ t: 'requeue' }); await sleep(150);
  ok(g.lobby?.state === 'queue', 'opponent left -> match over -> back to queue works', g.lobby?.state);
  h.send({ t: 'queue' }); await until(() => h.lobby?.state === 'queue');
  ok(h.lobby?.state === 'queue', 'host back in the queue from the menu', h.lobby?.state);
  h.close(); g.close(); await sleep(200);
}
// 8. legacy fixed rooms still start by themselves when full
{
  const a = client(), b = client(); await Promise.all([a.open, b.open]);
  a.send({ t: 'join', room: 'FIXD', pvp: '1v1', name: 'A' }); await until(() => a.welcome);
  b.send({ t: 'join', room: 'FIXD', name: 'B' });
  await until(() => a.start && b.start);
  ok(a.start?.pvp === '1v1' && a.welcome.team && b.welcome.team && a.welcome.team !== b.welcome.team, 'fixed 1v1 room starts when full', { a: a.welcome?.team, b: b.welcome?.team });
  a.close(); b.close(); await sleep(200);
}
// 8b. the menus' Private room = auto room seeded with the chosen mode (host can still change it)
{
  const a = client('Mia'); await a.open;
  a.send({ t: 'join', create: true, auto: true, pvp: '3v3', name: 'Mia' }); await until(() => a.lobby?.state === 'room');
  ok(a.lobby?.auto && a.lobby.settings?.mode === '3v3' && a.lobby.minToStart === 6 && a.lobby.size === 6, 'menu Private 3v3 = auto room, 3v3 settings', { auto: a.lobby?.auto, s: a.lobby?.settings?.mode, min: a.lobby?.minToStart });
  a.send({ t: 'settings', s: { mode: 'auto' } }); await sleep(150);
  ok(a.lobby?.minToStart === 2 && a.lobby.size === 10, 'host switches it to auto', { min: a.lobby?.minToStart, size: a.lobby?.size });
  a.close(); await sleep(200);
}
srv.kill();

// 9. rotation inside a Match (unit): 3v3 + 1 bench swaps each round; duel rotation keeps the winner
{
  const { Match } = require(path.join(root, 'server/pvp.js'));
  const out = [];
  const io = { send: (ws, m) => out.push([ws?.id, m]), broadcast: () => {}, over: () => out.push(['over']) };
  const mk = (n) => { const players = new Map(); for (let i = 1; i <= n; i++) players.set(i, { id: i, name: 'P' + i, team: i <= 3 ? 'A' : i <= 6 ? 'B' : null, ws: { id: i } }); return { code: 'T', players, min: 2 }; };
  const room = mk(7), M = new Match(room, '3v3', io, 'vault', { bench: [7] });
  for (const p of room.players.values()) { M.onState(p, { x: 0, y: 0, z: 0 }); p.pv.theme = ['vanguard', 'conductor', 'warden'][p.id % 3]; p.pv.locked = true; }
  M.startRound();
  ok(M.players().length === 6 && room.players.get(7).bench, 'round 1: 6 play, P7 benched');
  M.endRound('A', 'elim'); M.startRound();
  const p7 = room.players.get(7);
  ok(!p7.bench && p7.team && M.players().length === 6 && M.benchList().length === 1, 'round 2: P7 rotated in, someone else sits out', { p7: p7.team, bench: M.benchList().map((p) => p.id) });
  // duel rotation
  const r2 = mk(3); for (const p of r2.players.values()) p.team = p.id === 1 ? 'A' : p.id === 2 ? 'B' : null;
  const D = new Match(r2, '1v1', io, 'crucible', { rules: 'duelrot', bench: [3] });
  D.startRound(); D.endRound('A', 'elim'); D.startRound();
  ok(!r2.players.get(3).bench && !r2.players.get(1).bench && r2.players.get(2).bench && r2.players.get(3).team === 'B', 'duel rotation: winner stays, loser sits out', { bench: D.benchList().map((p) => p.id) });
  for (let i = 0; i < 4; i++) { D.endRound('A', 'elim'); if (D.phase !== 'over') D.startRound(); }
  ok(D.phase === 'over' && D.winnerId === 1 && out.some((x) => x[0] === 'over'), 'duel rotation: first to 5 duel wins', { phase: D.phase, winnerId: D.winnerId, wins: r2.players.get(1).duelWins });
  // 2v2 Deviation Tide runs 0.8x sooner
  const r3 = mk(4); const T = new Match(r3, '2v2', io, 'vault'); T.liveAt = Date.now() - 100000;
  ok(T.rules === 'lastdose' && Math.abs(T.ldClock(Date.now()) - 125) < 1, '2v2 = Last Dose with tide x0.8', { rules: T.rules, t: T.ldClock(Date.now()) });
}
if (fails) console.log(log.split('\n').slice(-30).join('\n'));
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
