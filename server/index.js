// Slinger PvP server. One process does two jobs on one port:
//  1. serves the game (../dist/slinger.html, or ./public/slinger.html) over HTTP, so friends just open a link;
//  2. runs PvP match rooms over WebSocket: Duel 1v1, Last Dose 3v3 / 5v5 (rules and hit tests in pvp.js).
// Rooms: join by code (?room=ABCD), make a private room (?create=1), or quick match (?quick=1) into the fullest
// public room of that mode still in its lobby. A match starts when both teams are full; the group stays in the
// room for rematches (next map in the rotation).
// Gameplay 58 (matchmaking): 'hello' connects without a room; 'queue' joins one quick queue whose mode follows the
// headcount (mm.js: 2 Duel, 3 Duel rotation, 4-5 2v2, 6-9 3v3, 10 5v5; extras rotate in each round), with a forming
// countdown that upgrades as players arrive, a ready check, team auto-balance (parties together, local MMR), parties
// (?party=CODE), auto rooms with host settings and Start, back-to-queue, and a room list (/rooms + 'qinfo').
// gameplay 68: `node index.js --report [matches.csv]` prints the playtest summary and exits (no server started)
if (process.argv.includes('--report')) { const a = process.argv[process.argv.indexOf('--report') + 1]; console.log(require('./telemetry.js').report(a && !a.startsWith('-') ? require('path').resolve(a) : undefined)); process.exit(0); }
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { WebSocketServer } = require('ws');
const { Match, SIZE, MAPS, mapsFor } = require('./pvp.js');
const Bots = require('./bots.js'); // bots fill empty seats and play 'vs bots' rooms (BOTS=off disables)
const Telemetry = require('./telemetry.js'); // gameplay 68: local matches.csv (TELEMETRY=off to opt out)
const { modeFor, balance, manualTeams, MMR } = require('./mm.js'); // gameplay 58: LAN size table, team balance, local MMR

const PORT = Number(process.env.PORT || 8787);
const TICK_MS = 50;
const KEY_TICKS = 20; // full player-state keyframe every 20 ticks (1 s)
// gameplay 47: a player whose tab drops mid-run keeps their seat this long; the same tab (key) or name rejoins into it
const AWAY_MS = Number(process.env.AWAY_S || 60) * 1000;
// NET_STATS=1: count bytes per player (tests/net-budget.mjs reads /netstats)
const NET_STATS = !!process.env.NET_STATS;
const STATS = { t0: Date.now(), cpu0: process.cpuUsage(), p: new Map() };
// gameplay 53 (hardening, NINJA hosts on a laptop): per-socket message budget (token bucket). Normal play sends ~30-60
// messages/s (state 20/s, host snapshots 10/s, shots, fx); past the bucket messages are dropped, and a socket that keeps
// flooding (more than FLOOD_KICK drops in 5 s) is closed. Malformed packets are dropped; 50 of them close the socket.
const MSG_RATE = Number(process.env.MSG_RATE || 120), MSG_BURST = MSG_RATE * 2, FLOOD_KICK = MSG_RATE * 5, BAD_KICK = 50;
const STATE_KEYS = 64; // a state message may carry at most this many fields
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
// errors are logged (throttled per kind) and never take the process down
const errSeen = new Map();
function logErr(kind, e) {
  const n = (errSeen.get(kind) || 0) + 1; errSeen.set(kind, n); STATS.errors = (STATS.errors || 0) + 1;
  if (n <= 5 || n % 100 === 0) console.error(`[error] ${kind} (#${n}): ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}`);
}
process.on('uncaughtException', (e) => logErr('uncaught', e));
process.on('unhandledRejection', (e) => logErr('unhandled rejection', e));
function kick(ws, why) {
  if (ws._kicked) return; ws._kicked = true; STATS.kicks = (STATS.kicks || 0) + 1;
  console.log(`[net] closing a socket: ${why}`);
  try { ws.close(1008, why); } catch {}
  setTimeout(() => { try { if (ws.readyState !== 3) ws.terminate(); } catch {} }, 2000).unref();
}
const stat = (ws) => { let s = STATS.p.get(ws._sid); if (!s) STATS.p.set(ws._sid, s = { down: 0, up: 0, t: {}, n: {}, un: 0 }); return s; };
function wsSend(ws, str, t) { ws.send(str); if (NET_STATS && ws._sid) { const s = stat(ws); s.down += str.length; s.t[t] = (s.t[t] || 0) + str.length; s.n[t] = (s.n[t] || 0) + 1; } }

const GAME_FILES = [path.join(__dirname, 'public', 'slinger.html'), path.join(__dirname, '..', 'dist', 'slinger.html')];
const server = http.createServer((req, res) => {
  const url = req.url.split('?')[0];
  if (url === '/srvstats' && (NET_STATS || process.env.SRV_STATS)) { // tests only: server health for the soak test
    if (req.url.includes('gc') && global.gc) global.gc();
    const now = Date.now(), cpu = process.cpuUsage(STATS.cpu0), m = process.memoryUsage();
    const out = { secs: Math.round((now - STATS.t0) / 1000), cpuPct: +((cpu.user + cpu.system) / 1000 / (now - STATS.t0) * 100).toFixed(2), heapMB: +(m.heapUsed / 1048576).toFixed(2), rssMB: +(m.rss / 1048576).toFixed(1),
      handles: process._getActiveHandles ? process._getActiveHandles().length : -1, timers: process.getActiveResourcesInfo ? process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length : -1,
      rooms: rooms.size, players: [...rooms.values()].reduce((a, r) => a + r.players.size, 0), sockets: wss.clients.size, errors: STATS.errors || 0, kicks: STATS.kicks || 0 };
    if (req.url.includes('reset')) { STATS.t0 = now; STATS.cpu0 = process.cpuUsage(); }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); return;
  }
  if (url === '/rooms') { res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(roomList())); return; } // gameplay 58: LAN room list
  if (url === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('ok'); return; }
  if (url === '/netstats' && NET_STATS) { // tests only (NET_STATS=1): bytes per player and message type, server CPU
    const now = Date.now(), secs = (now - STATS.t0) / 1000, cpu = process.cpuUsage(STATS.cpu0);
    const out = { secs: +secs.toFixed(2), cpuPct: +((cpu.user + cpu.system) / 1000 / (now - STATS.t0) * 100).toFixed(1), players: {} };
    for (const [id, s] of STATS.p) out.players[id] = { downBps: Math.round(s.down / secs), upBps: Math.round(s.up / secs), upMsgs: +(s.un / secs).toFixed(1), byType: Object.fromEntries(Object.entries(s.t).map(([k, v]) => [k, { Bps: Math.round(v / secs), perSec: +(s.n[k] / secs).toFixed(1), avgB: Math.round(v / s.n[k]) }])) };
    if (req.url.includes('reset')) { STATS.p.clear(); STATS.t0 = now; STATS.cpu0 = process.cpuUsage(); }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out)); return;
  }
  if (url === '/' || url === '/index.html' || url === '/slinger.html') {
    const file = GAME_FILES.find((f) => fs.existsSync(f));
    if (!file) { res.writeHead(404); res.end('slinger.html not found: put it in server/public/'); return; }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(gamePage(file));
    return;
  }
  res.writeHead(404); res.end('not found');
});

// gameplay 58: the page this server hands out is marked, so the game says hello to it on boot (the same file opened
// from disk or a static host stays offline and makes no socket attempts). Cached until the file changes.
let pageCache = null;
function gamePage(file) {
  const mt = fs.statSync(file).mtimeMs;
  if (!pageCache || pageCache.file !== file || pageCache.mt !== mt) {
    const html = fs.readFileSync(file, 'utf8');
    pageCache = { file, mt, buf: Buffer.from(html.replace(/<head>/i, '<head><script>window.SLINGER_SERVER=1</script>')) };
  }
  return pageCache.buf;
}

const rooms = new Map(); // code -> { code, pub, players: Map(id -> player), started, run }
let nextId = 1;
const clean = (s, n) => String(s || '').replace(/[^\w \-]/g, '').trim().slice(0, n);
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
function newCode(taken = rooms) {
  for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; if (!taken.has(c) && !rooms.has(c) && !parties.has(c)) return c; }
}
// pvp: '1v1' | '3v3' | '5v5' = a fixed room that starts by itself when both teams are full (links, tests, old menus).
// pvp: null = an auto room (gameplay 58): up to 10 players, the mode follows the headcount (mm.js size table) or the
// host's settings, the host presses Start (queue matches start after a ready check).
function makeRoom(code, pub, pvp) {
  const room = { code, pub, players: new Map(), started: false, run: 0, pvp, auto: !pvp, min: pvp ? SIZE[pvp] * 2 : 2, max: pvp ? SIZE[pvp] * 2 : 10, match: null,
    host: null, settings: { mode: 'auto', map: 'rotation', rounds: null, karmaSpeed: 1, tide: true, listed: true, teamLock: false, uneven: false }, opts: null };
  // map rotation: a shuffled list of the maps for this mode; each match (and rematch) takes the next one
  room.maps = mapsFor(pvp || '3v3').sort(() => Math.random() - 0.5); room.mapIdx = 0;
  rooms.set(code, room); return room;
}
// quick match into a fixed mode: the fullest public room of this mode that is still in its lobby, else a fresh public room
function quickRoom(pvp) {
  let best = null;
  for (const r of rooms.values()) if (r.pub && !r.auto && r.pvp === pvp && !r.started && r.players.size < r.max && (!best || r.players.size > best.players.size)) best = r;
  return best || makeRoom(newCode(), true, pvp);
}

function roomInfo(room) {
  return { t: 'room', code: room.code, pub: room.pub, pvp: room.pvp, auto: room.auto, host: room.host, min: room.min, max: room.max, started: room.started, run: room.run, players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, slot: p.slot, bot: !!p.isBot || undefined, team: p.team || null, lobby: !p.inRun, ready: !!p.ready, away: p.away ? Math.max(0, Math.ceil((p.away - Date.now()) / 1000)) : 0 })) };
}
function send(ws, msg) { if (ws && ws.readyState === 1) wsSend(ws, JSON.stringify(msg), msg.t); }
function broadcast(room, msg, except) { const s = JSON.stringify(msg), t = msg.t; for (const p of room.players.values()) if (p !== except && p.ws.readyState === 1) wsSend(p.ws, s, t); }
// match hooks: a finished queue/auto match moves the local MMR
// gameplay 68: one row per round to the local matches.csv, with the room's average ping (ws ping/pong, below)
const onRound = (match, row) => { const r = [...match.room.players.values()].map((p) => p.ws?._rtt).filter((v) => v > 0); Telemetry.writeRound({ ...row, ping_ms: r.length ? Math.round(r.reduce((a, b) => a + b, 0) / r.length) : '' }); };
const io = { broadcast, send, over: (match) => onMatchOver(match), round: onRound };
function onMatchOver(match) {
  const room = match.room; if (!room.auto || !match.winner || room.bots) return; // bot matches do not move ratings
  const all = [...room.players.values()].filter((p) => p.pv && !p.bench);
  const win = match.duelrot ? all.filter((p) => p.id === match.winnerId) : all.filter((p) => p.team === match.winner);
  const lose = match.duelrot ? [...room.players.values()].filter((p) => p.id !== match.winnerId) : all.filter((p) => p.team !== match.winner);
  MMR.update(win.map((p) => p.name), lose.map((p) => p.name));
  MMR.save();
}
// start a fixed room's match when both teams are full and nobody is still finishing the last one
function tryStart(room) {
  if (room.auto || room.started || room.players.size < room.min) return;
  for (const p of room.players.values()) if (p.inRun) return;
  launch(room, room.pvp, room.maps[room.mapIdx % room.maps.length], {});
}
function launch(room, mode, map, opts, extra = {}) {
  room.started = true; room.run++; room.countdownUntil = 0; room.ready = null;
  for (const p of room.players.values()) { p.inRun = true; p.rematch = false; }
  room.startAt = Date.now(); room.pvp = mode; room.opts = opts;
  const teams = Object.fromEntries([...room.players.values()].map((p) => [p.id, p.team || null]));
  broadcast(room, { t: 'start', run: room.run, at: room.startAt, pvp: mode, map, teams, bench: opts.bench || [], rules: opts.rules || null, ...extra });
  room.match = new Match(room, mode, io, map, opts);
  console.log(`[${room.code}] ${opts.rules === 'duelrot' ? 'duel rotation' : mode} match ${room.run} started with ${room.players.size} players${opts.bench?.length ? ` (${opts.bench.length} rotating)` : ''}`);
  pushRoom(room);
}
// auto room: pick the mode from the headcount (or the host's fixed mode), balance teams, 3 s countdown, then launch
function startAuto(room, why) {
  if (!room.auto || room.started || room.countdownUntil) return false;
  const here = [...room.players.values()].filter((p) => !p.away);
  const fixed = room.settings.mode !== 'auto' ? room.settings.mode : null;
  const priv = !room.pub; // gameplay 61: private rooms may pick sides and play uneven (host settings)
  const mf = modeFor(here.length, fixed, priv && room.settings.uneven);
  if (!mf) return false;
  const order = here.sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0)).map((p) => ({ id: p.id, p, group: p.party ? p.party.code : 'solo' + p.id, mmr: MMR.get(p.name) }));
  const manual = priv && mf.mode !== '1v1' && here.some((p) => p.wantTeam);
  const b = manual ? manualTeams(order, mf.play) : balance(order, mf.play, mf.rules === 'duelrot');
  for (const x of b.A) x.p.team = 'A'; for (const x of b.B) x.p.team = 'B'; for (const x of b.bench) x.p.team = null;
  const S = room.settings, maps = mapsFor(mf.mode);
  room.maps = MAPS[S.map] && maps.includes(S.map) ? [S.map] : room.mode === mf.mode && room.maps?.length ? room.maps : maps.sort(() => Math.random() - 0.5);
  room.mode = mf.mode; room.mapIdx = room.mapIdx || 0;
  room.pending = { mode: mf.mode, label: mf.label, opts: { rules: mf.rules, bench: b.bench.map((x) => x.id), rounds: S.rounds, karmaSpeed: S.karmaSpeed, tide: S.tide } };
  room.countdownUntil = Date.now() + COUNTDOWN_S * 1000;
  console.log(`[${room.code}] starting ${mf.label} in ${COUNTDOWN_S}s (${why || 'host'})`);
  pushRoom(room); broadcast(room, roomInfo(room));
  return true;
}

// ---------- gameplay 58: lobby, quick queue, parties ----------
const READY_S = Number(process.env.READY_S || 10), COUNTDOWN_S = Number(process.env.COUNTDOWN_S || 3);
const FORM_K = Number(process.env.MM_FORM_K || 1); // tests: scale the forming countdowns
const FORM_S = { '1v1': 12, 'Duel rotation': 12, '2v2': 15, '3v3': 15, '5v5': 8 };
const conns = new Set(); // everyone connected (in a room or not)
const parties = new Map(); // code -> { code, leader (player), members: [players] }
let queue = []; // [{ ps: [players], at }]
let forming = null; // { label, play, endAt }
const queued = () => queue.reduce((s, g) => s + g.ps.length, 0);

function enqueue(ps, at = Date.now(), front = false) {
  ps = ps.filter((p) => p.ws.readyState === 1 && !p.room && !p.q);
  if (!ps.length) return;
  const g = { ps, at };
  for (const p of ps) { p.q = g; p.ready = false; }
  if (front) queue.unshift(g); else queue.push(g);
  matchmake();
  for (const p of ps) pushLobby(p);
}
function dequeue(p) {
  const g = p.q; if (!g) return;
  g.ps = g.ps.filter((q) => q !== p); p.q = null;
  if (!g.ps.length) queue = queue.filter((x) => x !== g);
  matchmake();
  pushLobby(p); for (const q of g.ps) pushLobby(q);
}
// the forming countdown follows the size table; more arrivals upgrade it (and everyone waiting hears about it)
function matchmake() {
  const now = Date.now(), N = queued(), mf = modeFor(botTarget(Math.min(N, 10))); // bots fill odd headcounts (botTarget), so a lone player gets a Duel vs a bot
  if (!mf) { if (forming) { forming = null; pushQueue(); } return; }
  if (!forming) { forming = { label: mf.label, play: mf.play, n: N, endAt: now + FORM_S[mf.label] * 1000 * FORM_K }; pushQueue(); return; }
  if (mf.label !== forming.label) {
    const from = forming.label, added = N - forming.n, left = Math.max(0, forming.endAt - now);
    forming = { label: mf.label, play: mf.play, n: N, endAt: now + Math.min(left + 5000, 10000) * FORM_K };
    for (const g of queue) for (const p of g.ps) send(p.ws, { t: 'qup', from, to: mf.label, added });
    pushQueue(); return;
  }
  forming.n = N;
  if (now >= forming.endAt) formMatch();
}
function formMatch() {
  const take = [], n = Math.min(queued(), 10);
  for (const g of queue) if (take.length + g.ps.length <= n) take.push(g);
  const nTake = take.reduce((s, g) => s + g.ps.length, 0);
  if (nTake < (Bots.enabled ? 1 : 2)) return;
  queue = queue.filter((g) => !take.includes(g)); forming = null;
  const room = makeRoom(newCode(), true, null);
  room.fromQueue = true; room.queueAt = new Map(); room.soloBot = Bots.enabled && nTake === 1;
  for (const g of take) for (const p of g.ps) { p.q = null; room.queueAt.set(p.id, g.at); enterRoom(p, room); }
  room.ready = { until: Date.now() + READY_S * 1000, total: READY_S };
  console.log(`[${room.code}] match found for ${room.players.size} from the queue (ready check)`);
  pushRoom(room); pushQueue(); matchmake();
}
// ready check: everyone ready (or time out) -> the unready drop out to the menu, the rest start (or go back to the queue)
function readyTick(room) {
  const R = room.ready; if (!R) return;
  const ps = [...room.players.values()], all = ps.every((p) => p.ready);
  if (!all && Date.now() < R.until) return;
  room.ready = null;
  for (const p of ps.filter((q) => !q.ready)) { send(p.ws, { t: 'error', msg: 'You missed the ready check.' }); leaveRoom(p); }
  const left = [...room.players.values()];
  if (left.length >= 2 || (room.soloBot && left.length >= 1)) { fillBots(room, botTarget(left.length)); startAuto(room, 'ready check'); }
  else for (const p of left) { const at = room.queueAt?.get(p.id) || Date.now(); leaveRoom(p); enqueue([p], at, true); }
}
function enterRoom(p, room) {
  const used = new Set([...room.players.values()].map((q) => q.slot));
  let slot = 0; while (used.has(slot)) slot++; // slot picks the cosmetic character (Kael, Sable, Oren, Nadia, Wren, ...)
  p.slot = slot; p.room = room; p.inRun = false; p.state = null; p.dirty = null; p.ready = false; p.joinedAt = Date.now() + Math.random();
  if (!room.auto) { const n = (t) => [...room.players.values()].filter((q) => q.team === t).length; p.team = n('A') <= n('B') ? 'A' : 'B'; } else p.team = null;
  room.players.set(p.id, p);
  if (!room.host || !room.players.has(room.host)) room.host = p.id;
  send(p.ws, { t: 'welcome', id: p.id, slot, room: room.code, pub: room.pub, pvp: room.pvp, team: p.team || null, auto: room.auto, host: room.host });
  broadcast(room, roomInfo(room));
  console.log(`[${room.code}] ${p.name} joined (slot ${slot}, ${room.players.size} in room${room.pub ? ', public' : ''})`);
  pushRoom(room);
}
function leaveRoom(p) {
  const room = p.room; if (!room) return;
  clearTimeout(p.awayTimer); p.away = 0;
  room.players.delete(p.id); p.room = null; p.team = null; p.wantTeam = null; p.bench = false; p.pv = null; p.inRun = false;
  room.match?.onLeave(p);
  console.log(`[${room.code}] ${p.name} left (${room.players.size} in room)`);
  if (room.host === p.id) room.host = room.players.keys().next().value ?? null;
  if (room.players.size === 0 || !humans(room).length) { room.players.clear(); rooms.delete(room.code); } // nobody human left: the bots go too
  else { broadcast(room, roomInfo(room)); tryStart(room); if (room.countdownUntil && room.players.size < 2) room.countdownUntil = 0; pushRoom(room); }
  pushLobby(p);
}
// --- parties: a small group that queues and enters rooms together (?party=CODE links) ---

// ---------- bots (server/bots.js) ----------
const humans = (room) => [...room.players.values()].filter((p) => !p.isBot);
// odd headcounts get bots so nobody rotates out: 1 -> 1v1, 3 -> 2v2, 5 -> 3v3, 7 and 9 -> 5v5
const botTarget = (n) => (!Bots.enabled ? n : n === 1 ? 2 : n === 3 ? 4 : n === 5 ? 6 : n === 7 || n === 9 ? 10 : n);
function addBot(room) {
  const used = new Set([...room.players.values()].map((q) => q.slot));
  let slot = 0; while (used.has(slot)) slot++;
  const ws = { readyState: 1, send() {}, close() {}, ping() {}, on() {} }; // a stub socket: Match sends to it, nothing arrives
  const p = { id: nextId++, name: `Bot ${Bots.NAMES[slot % 5]}${slot >= 5 ? ' ' + (1 + (slot / 5 | 0)) : ''}`, key: '', slot, ws, state: null, dirty: null, inRun: false, room, party: null, q: null, isBot: true, ready: true, team: null, joinedAt: Date.now() + Math.random() };
  if (!room.auto) { const n = (t) => [...room.players.values()].filter((q) => q.team === t).length; p.team = n('A') <= n('B') ? 'A' : 'B'; }
  room.players.set(p.id, p); room.bots = true;
  return p;
}
function fillBots(room, total) { if (!Bots.enabled) return; while (room.players.size < total) addBot(room); if (room.bots) console.log(`[${room.code}] ${[...room.players.values()].filter((p) => p.isBot).length} bot(s) fill the seats`); }
// what a bot sends goes through the same code as a client's message
function botAct(p, m) { const room = p.room; if (!room) return; if (m.t === 'state') applyState(p, room, m.s); else if (room.match) matchMsg(p, room, m); }
function applyState(me, room, s) { // my position, role, health (PvP: speed-checked)
  const merged = Object.assign({}, me.state, s);
  const st = room.match ? room.match.onState(me, merged) : merged;
  const d = Object.assign(me.dirty || {}, s);
  if (st !== merged || st.x !== merged.x) { d.x = st.x; d.y = st.y; d.z = st.z; } // PvP snapped them back
  me.state = st; me.dirty = d; me.stateAt = Date.now(); // gameplay 65b: when this position arrived (= the hitbox history time)
}
function matchMsg(me, room, m) { // PvP: tested and applied here
  room.match.onMsg(me, m);
  if (room.match.wantsRematch()) {
    room.mapIdx++;
    if (room.maps.length > 1 && room.mapIdx % room.maps.length === 0) { const last = room.maps[room.maps.length - 1]; do room.maps.sort(() => Math.random() - 0.5); while (room.maps[0] === last); } // new shuffle, no back-to-back repeat
    const map = room.maps[room.mapIdx % room.maps.length];
    // same players, same mode; whoever sat out last stays on the rotation
    launch(room, room.pvp, map, { ...(room.opts || {}), bench: [...room.players.values()].filter((p) => p.bench).map((p) => p.id) }, { rematch: true });
  }
}
function partyView(pt) { return pt ? { code: pt.code, leader: pt.leader.id, members: pt.members.map((m) => ({ id: m.id, name: m.name, where: m.room ? 'room' : m.q ? 'queue' : 'menu' })) } : null; }
function pushParty(pt) { for (const m of pt.members) send(m.ws, { t: 'party', p: partyView(pt) }); }
function partyLeave(p) {
  const pt = p.party; if (!pt) return;
  pt.members = pt.members.filter((m) => m !== p); p.party = null;
  send(p.ws, { t: 'party', p: null });
  if (!pt.members.length) { parties.delete(pt.code); return; }
  if (pt.leader === p) pt.leader = pt.members[0];
  pushParty(pt);
}
// --- what each player sees (G.lobby on the client) ---
function lobbyView(p) {
  const now = Date.now();
  if (p.q) return { state: 'queue', mode: forming ? forming.label : 'quick', queue: { inQueue: queued(), elapsed: +((now - p.q.at) / 1000).toFixed(1), estimate: forming ? Math.max(0, Math.ceil((forming.endAt - now) / 1000)) : null, forming: forming ? forming.label : null }, size: 10, me: p.id };
  const room = p.room; if (!room || room.started) return null;
  const pend = room.pending;
  return {
    state: room.ready ? 'ready' : room.countdownUntil ? 'starting' : 'room',
    mode: room.auto ? (pend && room.countdownUntil ? pend.label : room.settings.mode === 'auto' ? 'auto' : room.settings.mode) : room.pvp,
    private: !room.pub, room: room.code, host: room.host, me: p.id, auto: room.auto,
    size: room.auto && SIZE[room.settings.mode] ? SIZE[room.settings.mode] * 2 : room.max, minToStart: room.auto ? (SIZE[room.settings.mode] ? SIZE[room.settings.mode] * 2 - (!room.pub && room.settings.uneven && room.settings.mode !== '1v1' ? 1 : 0) : 2) : room.min,
    slots: [...room.players.values()].map((q) => ({ id: q.id, name: q.name, bot: !!q.isBot || undefined, team: (room.auto && !room.pub && q.wantTeam) || q.team || null, ready: !!q.ready, host: q.id === room.host, bench: !!(pend && room.countdownUntil && pend.opts.bench.includes(q.id)) })),
    teamPick: room.auto && !room.pub && !room.started, // gameplay 61: sides can be picked (G.lobby.switchTeam)
    readyCheck: room.ready ? { timeLeft: Math.max(0, +((room.ready.until - now) / 1000).toFixed(1)), total: room.ready.total } : null,
    countdown: room.countdownUntil ? Math.max(0, +((room.countdownUntil - now) / 1000).toFixed(1)) : null,
    settings: room.auto ? room.settings : null, nextMap: room.maps[room.mapIdx % room.maps.length], preview: room.auto ? modeFor(room.players.size, room.settings.mode !== 'auto' ? room.settings.mode : null, !room.pub && room.settings.uneven)?.label || null : room.pvp,
  };
}
function pushLobby(p) { send(p.ws, { t: 'lobby', l: lobbyView(p) }); }
function pushRoom(room) { for (const p of room.players.values()) pushLobby(p); }
function pushQueue() { for (const g of queue) for (const p of g.ps) pushLobby(p); }
// public rooms (and private ones the host leaves listed) for the LAN room list
function roomList() {
  return [...rooms.values()].filter((r) => r.pub || r.settings?.listed).map((r) => ({ room: r.code, mode: r.started ? (r.opts?.rules === 'duelrot' ? 'Duel rotation' : r.pvp) : r.auto ? 'auto' : r.pvp, count: r.players.size, cap: r.max,
    host: r.players.get(r.host)?.name || null, phase: r.started ? r.match?.phase || 'live' : r.countdownUntil ? 'starting' : 'lobby', pub: !!r.pub, score: r.match?.score || null }));
}
function qinfo() {
  const msg = JSON.stringify({ t: 'qinfo', n: queued(), forming: forming ? { mode: forming.label, inS: Math.max(0, Math.ceil((forming.endAt - Date.now()) / 1000)) } : null, rooms: roomList() });
  for (const p of conns) if (p.ws.readyState === 1) wsSend(p.ws, msg, 'qinfo');
}
const HOST_MODES = ['auto', '1v1', '2v2', '3v3', '5v5'];
function applySettings(room, s) {
  const S = room.settings;
  if (HOST_MODES.includes(s.mode)) S.mode = s.mode;
  // maps are never chosen by players: every match takes the next map of the mode's shuffled pool
  if (s.map === 'rotation') S.map = 'rotation';
  if (s.rounds === null || (Number.isInteger(s.rounds) && s.rounds >= 2 && s.rounds <= 7)) S.rounds = s.rounds;
  if (Number.isFinite(s.karmaSpeed)) S.karmaSpeed = Math.min(1.5, Math.max(0.5, Math.round(s.karmaSpeed * 10) / 10));
  if (typeof s.tide === 'boolean') S.tide = s.tide;
  if (typeof s.listed === 'boolean') S.listed = s.listed;
  if (typeof s.teamLock === 'boolean') S.teamLock = s.teamLock; // gameplay 61: only the host moves players
  if (typeof s.uneven === 'boolean') S.uneven = s.uneven; // gameplay 61: 3v2 etc. instead of a bench
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });
wss.on('error', (e) => logErr('wss', e));
server.on('clientError', (e, sock) => { try { sock.destroy(); } catch {} });
// gameplay 47: a dropped player coming back mid-match (same tab key, or the same name in an away seat) gets their seat back.
// Looks in the asked room, or (gameplay 58: queue matches have no link) in every running room.
function findSeat(m, room) {
  const key = clean(m.key, 24), lname = (clean(m.name, 16) || '').toLowerCase();
  for (const r of room ? [room] : rooms.values()) {
    if (!r.started) continue;
    const s = [...r.players.values()].find((p) => (key && p.key === key && (p.away || p.ws.readyState !== 1)) || (p.away && lname && p.name.toLowerCase() === lname));
    if (s) return s;
  }
  return null;
}
function rejoinSeat(ws, seat, m) {
  const room = seat.room, key = clean(m.key, 24);
  if (seat.ws !== ws && seat.ws.readyState <= 1) { seat.ws._replaced = true; try { seat.ws.close(); } catch {} } // reload raced the old socket
  clearTimeout(seat.awayTimer); seat.away = 0; seat.ws = ws; seat.key = key || seat.key; seat.dirty = null; ws._sid = seat.id;
  const prev = seat.state || null;
  seat.state = null; // the old tab's state must not reach the room again; the new tab sends its own
  conns.add(seat);
  send(ws, { t: 'welcome', id: seat.id, slot: seat.slot, room: room.code, pub: room.pub, pvp: room.pvp, team: seat.team || null, auto: room.auto,
    rejoin: { run: room.run, at: room.startAt, map: room.match ? room.match.map.id : null, prev } });
  broadcast(room, roomInfo(room));
  room.match?.onRejoin?.(seat);
  console.log(`[${room.code}] ${seat.name} rejoined (slot ${seat.slot})`);
  return seat;
}

wss.on('connection', (ws) => {
  let me = null;
  ws._tok = MSG_BURST; ws._tokT = Date.now(); ws._drops = 0; ws._dropT = Date.now(); ws._bad = 0;
  // gameplay 68: round-trip time from protocol pings every 2 s (no client change), smoothed, for the telemetry ping column
  ws.on('pong', () => { if (!ws._pingAt) return; const rtt = Date.now() - ws._pingAt; ws._pingAt = 0; ws._rtt = ws._rtt ? ws._rtt * 0.8 + rtt * 0.2 : rtt; });
  ws._pingIv = setInterval(() => { if (ws.readyState === 1) { ws._pingAt = Date.now(); try { ws.ping(); } catch {} } }, 2000); ws._pingIv.unref?.();
  ws.on('error', (e) => { if (!/payload|invalid|frame|ECONNRESET/i.test(e && e.message)) logErr('socket', e); }); // oversized or broken frames: ws closes it
  ws.on('message', (data, isBinary) => {
    if (ws._kicked) return;
    const now = Date.now();
    ws._tok = Math.min(MSG_BURST, ws._tok + (now - ws._tokT) / 1000 * MSG_RATE); ws._tokT = now;
    if (ws._tok < 1) {
      if (now - ws._dropT > 5000) { ws._dropT = now; ws._drops = 0; }
      if (++ws._drops > FLOOD_KICK) kick(ws, 'message flood');
      return;
    }
    ws._tok--;
    if (NET_STATS && ws._sid) { const st = stat(ws); st.up += data.length; st.un++; }
    let m; try { m = isBinary ? null : JSON.parse(data); } catch { m = null; }
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string') { if (++ws._bad > BAD_KICK) kick(ws, 'malformed messages'); return; }
    try { onMessage(m); } catch (e) { logErr(`message '${String(m.t).slice(0, 12)}'${me?.room ? ' in ' + me.room.code : ''}`, e); }
  });
  const newMe = (m) => { me = { id: nextId++, name: clean(m.name, 16) || 'Player', key: clean(m.key, 24), slot: 0, ws, state: null, inRun: false, room: null, party: null, q: null }; ws._sid = me.id; conns.add(me); return me; };
  const onMessage = (m) => {
    // --- hello: connect without a room (title, queue, parties). A held seat in a running match is given back. ---
    if (m.t === 'hello') {
      if (me) return;
      const seat = findSeat(m, null);
      if (seat) { me = rejoinSeat(ws, seat, m); return; }
      newMe(m);
      send(ws, { t: 'hi', id: me.id, name: me.name });
      pushLobby(me);
      if (m.party) partyJoin(clean(m.party, 8).toUpperCase());
      return;
    }
    if (m.t === 'join') {
      if (me?.room) return;
      // a code join may leave the mode out (it takes the room's own); quick joins default to 3v3; create without a mode = auto room
      const asked = SIZE[m.pvp] ? m.pvp : null, code = !m.quick && !m.create ? clean(m.room, 12).toUpperCase() : '';
      let room;
      if (m.quick) room = quickRoom(asked || '3v3');
      else if (m.create) {
        // gameplay 58: { auto: true } (the menus) = an auto room whose host settings start on the asked mode
        room = makeRoom(newCode(), false, m.auto ? null : asked);
        if (m.auto && asked) room.settings.mode = asked;
        if (MAPS[m.map] && (!asked || MAPS[m.map].modes.includes(asked))) { room.maps = [m.map, ...room.maps.filter((x) => x !== m.map)]; if (room.auto) room.settings.map = m.map; }
      } else {
        const c = code || 'DUEL', fresh = !rooms.get(c);
        room = rooms.get(c) || makeRoom(c, false, code ? asked || '3v3' : (asked || '1v1'));
        // ?map=ID on the first join picks the first map (tests, or a host choosing)
        if (fresh && MAPS[m.map] && (MAPS[m.map].modes.includes(room.pvp) || process.env.PVP_ANY_MAP)) room.maps = [m.map, ...room.maps.filter((x) => x !== m.map)];
      }
      if (asked && room.pvp && room.pvp !== asked && !m.create) { send(ws, { t: 'error', msg: `That room is a ${room.pvp} match.` }); if (!me) ws.close(); return; }
      const seat = findSeat(m, room);
      if (seat) { if (me && me !== seat) { conns.delete(me); dequeue(me); partyLeave(me); } me = rejoinSeat(ws, seat, m); return; }
      if (room.players.size >= room.max) { send(ws, { t: 'error', msg: `Room is full (${room.max} players).` }); if (!me) ws.close(); if (!room.players.size) rooms.delete(room.code); return; }
      if (room.started) { send(ws, { t: 'error', msg: 'That match has already started. Quick match finds another room.' }); if (!me) ws.close(); return; }
      if (!me) newMe(m); else { dequeue(me); if (m.name) me.name = clean(m.name, 16) || me.name; }
      enterRoom(me, room);
      // a party leader making a room brings the party along
      if (m.create && me.party && me.party.leader === me) for (const q of me.party.members) if (q !== me && !q.room) { dequeue(q); enterRoom(q, room); }
      tryStart(room);
      if (room.started) broadcast(room, roomInfo(room));
      return;
    }
    if (!me) return;
    // vs bots: a private fixed room (1v1 / 2v2 / 3v3 / 5v5) with this player and bots in every other seat, started at once
    if (m.t === 'botmatch') {
      if (!Bots.enabled) { send(ws, { t: 'error', msg: 'Bots are turned off on this server.' }); return; }
      if (me.room) leaveRoom(me);
      dequeue(me);
      const mode = SIZE[m.mode] ? m.mode : '1v1', br = makeRoom(newCode(), false, mode);
      br.vsBots = true; enterRoom(me, br); fillBots(br, br.max);
      tryStart(br); broadcast(br, roomInfo(br));
      return;
    }
    const room = me.room;
    // --- queue / party / room lobby ---
    if (m.t === 'queue') {
      if (room) leaveRoom(me);
      const pt = me.party;
      if (pt && pt.leader !== me) { send(ws, { t: 'error', msg: 'Only the party leader can start the search.' }); return; }
      const group = pt ? pt.members.filter((q) => !q.room && !q.q) : [me];
      if (pt && pt.members.some((q) => q !== me && q.room)) send(ws, { t: 'error', msg: 'Some party members are still in a match: they join you after it.' });
      enqueue(group.length ? group : [me]);
      if (pt) pushParty(pt);
      return;
    }
    if (m.t === 'unqueue') { const g = me.q; if (g && me.party?.leader === me) for (const q of [...g.ps]) dequeue(q); else dequeue(me); if (me.party) pushParty(me.party); return; }
    if (m.t === 'party') {
      if (m.op === 'create') { if (me.party) partyLeave(me); const pt = { code: newCode(), leader: me, members: [me] }; parties.set(pt.code, pt); me.party = pt; pushParty(pt); }
      else if (m.op === 'join') partyJoin(clean(m.code, 8).toUpperCase());
      else if (m.op === 'leave') partyLeave(me);
      return;
    }
    if (m.t === 'requeue') { // back to the queue after a match (with my party, if I lead it)
      if (room && room.started && room.match && room.match.phase !== 'over') return;
      const mates = me.party?.leader === me ? me.party.members.filter((q) => q !== me && q.room === room) : [];
      for (const q of [me, ...mates]) leaveRoom(q);
      enqueue([me, ...mates]);
      return;
    }
    if (m.t === 'leaveRoom') { if (room) leaveRoom(me); return; }
    if (!room) return;
    if (m.t === 'ready') { me.ready = m.on !== false; pushRoom(room); broadcast(room, roomInfo(room)); if (room.ready) readyTick(room); return; }
    if (m.t === 'settings' && room.auto && room.host === me.id && !room.started) { if (m.s && typeof m.s === 'object') applySettings(room, m.s); pushRoom(room); return; }
    // gameplay 61: pick a side in a private room before the start ({ team: 'A'|'B'|null }); the host can move anyone
    // ({ id }) and lock the sides (settings.teamLock)
    if (m.t === 'team' && room.auto && !room.pub && !room.started && !room.countdownUntil && !room.ready) {
      const who = m.id != null && room.host === me.id ? room.players.get(m.id) : me, t = m.team === 'A' || m.team === 'B' ? m.team : null;
      if (!who || (who === me && room.settings.teamLock && room.host !== me.id)) { send(ws, { t: 'error', msg: 'The host has locked the teams.' }); return; }
      who.wantTeam = t; pushRoom(room); return;
    }
    // host adds / removes bots in a private lobby ({ team: 'A'|'B' } picks the side, else the smaller side gets it)
    if ((m.t === 'addbot' || m.t === 'rmbot') && room.auto && !room.pub && room.host === me.id && !room.started && !room.countdownUntil && !room.ready) {
      if (!Bots.enabled) { send(ws, { t: 'error', msg: 'Bots are turned off on this server.' }); return; }
      if (m.t === 'addbot') {
        if (room.players.size >= room.max) { send(ws, { t: 'error', msg: 'The room is full.' }); return; }
        const b = addBot(room); b.wantTeam = m.team === 'A' || m.team === 'B' ? m.team : null;
      } else { const b = room.players.get(m.id); if (b?.isBot) room.players.delete(b.id); if (![...room.players.values()].some((q) => q.isBot)) room.bots = false; }
      broadcast(room, roomInfo(room)); pushRoom(room); return;
    }
    if (m.t === 'start' && room.auto && room.host === me.id) { if (!startAuto(room, 'host')) send(ws, { t: 'error', msg: room.players.size < 2 ? 'Need at least 2 players to start.' : 'Not enough players for that mode.' }); return; }
    if (m.t === 'state' && m.s && typeof m.s === 'object' && !Array.isArray(m.s)) { // my position, role, health (PvP: speed-checked)
      const ks = Object.keys(m.s); if (ks.length > STATE_KEYS) return;
      for (const k of ks) if (BAD_KEYS.has(k)) delete m.s[k]; // JSON's own "__proto__" key would re-prototype the merged state
      // gameplay 45: clients send only changed fields (+ a full keyframe each second); merge, and queue the delta for the next snap
      applyState(me, room, m.s);
    }
    else if (['pick', 'shot', 'blast', 'skill', 'rematch', 'inject', 'drink', 'lance'].includes(m.t) && room.match) { // PvP: tested and applied here
      matchMsg(me, room, m);
    }
    else if (m.t === 'fx') broadcast(room, { t: 'fx', from: me.id, fx: m.fx }, me); // cosmetic cast effects
    else if (m.t === 'again') {
      // this player finished the run and is back in the lobby; the room opens to joiners again
      me.inRun = false; room.started = false; room.match = null;
      for (const q of room.players.values()) if (q.isBot) q.inRun = false;
      broadcast(room, roomInfo(room));
      tryStart(room);
      if (room.started) broadcast(room, roomInfo(room));
      pushRoom(room);
    }
  };
  const partyJoin = (code) => {
    const pt = parties.get(code);
    if (!pt) { send(ws, { t: 'error', msg: 'That party has ended.' }); return; }
    if (pt.members.includes(me)) return;
    if (pt.members.length >= 5) { send(ws, { t: 'error', msg: 'That party is full (5).' }); return; }
    if (me.party) partyLeave(me);
    pt.members.push(me); me.party = pt; pushParty(pt);
    // joining a leader who is already searching: join the search
    if (pt.leader.q && !me.room && !me.q) { const g = pt.leader.q; g.ps.push(me); me.q = g; matchmake(); pushQueue(); }
  };
  ws.on('close', () => {
    clearInterval(ws._pingIv);
    if (!me || me.ws !== ws || ws._replaced) return;
    conns.delete(me);
    dequeue(me); partyLeave(me);
    const room = me.room; if (!room) return;
    // mid-match: hold the seat (slot, role, PvP body) for AWAY_MS so a reload or Wi-Fi blip can rejoin
    if (room.started && me.inRun && AWAY_MS > 0 && room.players.size > 1) {
      me.away = Date.now() + AWAY_MS;
      const p = me;
      me.awayTimer = setTimeout(() => { if (p.away && room.players.get(p.id) === p) leaveRoom(p); }, AWAY_MS);
      console.log(`[${room.code}] ${me.name} dropped; seat held ${AWAY_MS / 1000}s`);
      broadcast(room, roomInfo(room));
      return;
    }
    leaveRoom(me);
  });
});

let qinfoT = 0;
setInterval(() => {
  const now = Date.now();
  // lobby clocks: queue forming, ready checks, start countdowns (2 Hz pushes for the counters)
  try {
    matchmake();
    for (const room of rooms.values()) {
      if (room.ready) readyTick(room);
      if (room.countdownUntil && now >= room.countdownUntil && room.pending) { const P = room.pending; room.pending = null; launch(room, P.mode, room.maps[room.mapIdx % room.maps.length], P.opts); }
    }
    if ((qinfoT += 1) % 4 === 0) { pushQueue(); for (const room of rooms.values()) if (room.ready || room.countdownUntil) pushRoom(room); }
    if (qinfoT % 4 === 0) qinfo();
  } catch (e) { logErr('lobby tick', e); }
}, 500).unref?.();

setInterval(() => {
  for (const room of rooms.values()) {
    // gameplay 45: each snap carries only what changed since the last one; every KEY_TICKS a keyframe carries everyone in full
    const key = (room.snapN = (room.snapN || 0) + 1) % KEY_TICKS === 0, all = [], now0 = Date.now();
    for (const p of room.players.values()) {
      if (!p.state) continue;
      if (key) all.push({ id: p.id, name: p.name, slot: p.slot, s: p.state, k: 1, r: Math.max(0, Math.min(1000, now0 - (p.stateAt || now0))) });
      else if (p.dirty) all.push({ id: p.id, s: p.dirty, r: Math.max(0, Math.min(250, now0 - (p.stateAt || now0))) }); // r: ms since it arrived
      p.dirty = null;
    }
    try {
      if (all.length) broadcast(room, key ? { t: 'snap', at: now0, players: all } : { t: 'snap', st: now0, players: all }); // gameplay 65b: every snap is stamped (st) for the clients' interpolation buffer
      if (room.bots && room.match) { // bots think on the server tick
        const dt = Math.min(0.2, (now0 - (room.botT || now0)) / 1000); room.botT = now0;
        for (const p of room.players.values()) if (p.isBot) { try { Bots.step(room.match, p, botAct, now0, dt); } catch (e) { logErr('bot', e); } }
      }
      room.match?.tick(Date.now());
      room.errs = 0;
    } catch (e) {
      // one broken room must not stop the others; a room that keeps failing is closed with a message
      logErr(`tick in ${room.code}`, e);
      if (++room.errs > 100) {
        console.error(`[error] closing room ${room.code} after repeated errors`);
        for (const p of room.players.values()) { clearTimeout(p.awayTimer); send(p.ws, { t: 'error', msg: 'The server hit a problem in this room. Please make a new room.' }); try { p.ws.close(); } catch {} }
        room.players.clear(); rooms.delete(room.code);
      }
    }
  }
}, TICK_MS);


// LAN addresses, likeliest Wi-Fi/Ethernet first (home networks 192.168.x / 10.x; virtual adapters such as WSL,
// Docker or VPNs usually sit on 172.16-31.x and are listed last)
function lanIPs() {
  const rank = (ip) => (/^192\.168\./.test(ip) ? 0 : /^10\./.test(ip) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 3 : 2);
  const list = Object.entries(os.networkInterfaces()).flatMap(([name, a]) => (a || []).filter((i) => i && (i.family === 'IPv4' || i.family === 4) && !i.internal && !/^169\.254\./.test(i.address)).map((i) => ({ ip: i.address, name })));
  return list.sort((a, b) => rank(a.ip) - rank(b.ip) || /virtual|vethernet|wsl|docker|vmware|vbox|tailscale|zerotier/i.test(a.name) - /virtual|vethernet|wsl|docker|vmware|vbox|tailscale|zerotier/i.test(b.name));
}
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is already in use: is the server already running in another window? Close it, or start with PORT=8788.`);
  else console.error('Server error:', e.message);
  process.exit(1);
});
server.listen(PORT, () => {
  const ips = lanIPs();
  console.log(`Slinger PvP server on port ${PORT} (Duel 1v1, Last Dose 3v3 / 5v5).`);
  console.log(`On this computer:      http://localhost:${PORT}/`);
  console.log(Telemetry.off() ? 'Playtest log: off (TELEMETRY=off).' : `Playtest log: each round is added to ${Telemetry.file()} (stays on this computer). Summary: node index.js --report`);
  if (!ips.length) console.log('No Wi-Fi/LAN address found: friends can only join once this computer is on a network.');
  ips.forEach(({ ip, name }, i) => {
    const base = `http://${ip}:${PORT}/`;
    if (i === 0) {
      console.log('Friends on your Wi-Fi (same network) open one of these:');
      console.log(`  The game:             ${base}   (Play on the title = quick match)`);
      console.log(`  Quick match 3v3:      ${base}?quick=1&pvp=3v3`);
      console.log(`  Private 1v1 room:     ${base}?create=1&pvp=1v1   (then share the 4-letter code it shows)`);
    } else console.log(`  Other address (${name}): ${base}`);
  });
});
