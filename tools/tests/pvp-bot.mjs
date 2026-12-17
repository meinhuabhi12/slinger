// gameplay 59: PvP balance bot. Plays full Last Dose / Duel matches with ws bots against a real server and writes
// release/PVP_BALANCE.md (+ release/pvp-balance.json): round length and how rounds end, kills, Mana Deviation turns, serums,
// ult charge and use, the Tree, and each theme's numbers.
//   NODE_PATH=<ws> node tools/tests/pvp-bot.mjs [mode=3v3] [rooms=2] [minutes=20] [aim=0.03] [style=rush|hold]
//   e.g. node tools/tests/pvp-bot.mjs 5v5 1 25     (own server on :8797, real-time clock, PVP_NO_MOVECHECK)
// Bots: grid path-finding over the map boxes, push to the Tree, stay inside the Tide, fight anything in sight
// (aim error ~N(0, aim) rad, half aimed at the head), blast up close, Q when it makes sense, F when charged and
// useful, inject above 65 Mana Deviation when no enemy is in sight, go to the Tree when out of serums, pick up vials.
// Caveats: no jumping or high ground, perfect awareness of what is in line of sight, no sound cues, reaction 0.25 s.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import fs from 'fs'; import path from 'path';
const require = createRequire(import.meta.url);
const WS = require(process.env.NODE_PATH ? path.join(process.env.NODE_PATH, 'ws') : 'ws');
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const TUNE = JSON.parse(fs.readFileSync(path.join(root, 'server/pvp-tuning.json')));
const [MODE = '3v3', ROOMS = '2', MINUTES = '20', AIM = '0.03', STYLE = 'rush'] = process.argv.slice(2); // STYLE rush | hold (hold your half until Mana Deviation 35 or the Tide moves)
const PORT = +(process.env.PORT || 8797), SIZE = { '1v1': 1, '2v2': 2, '3v3': 3, '5v5': 5 }[MODE], AIMS = +AIM;
const RUN = 6.0, TICK = 66;
if (process.env.PVP_TUNE) { const mg = (a, b) => { for (const k of Object.keys(b)) { if (b[k] && typeof b[k] === 'object' && a[k] && typeof a[k] === 'object') mg(a[k], b[k]); else a[k] = b[k]; } }; mg(TUNE, JSON.parse(process.env.PVP_TUNE)); } // same tuning as the server
const srv = spawn('node', ['index.js'], { cwd: path.join(root, 'server'), env: { ...process.env, PORT: String(PORT), PVP_PICK_S: '3', PVP_NO_MOVECHECK: '1', MMR_FILE: 'off', MSG_RATE: '4000', PVP_STATS: '1', ...(process.env.BOT_MAP ? { PVP_ANY_MAP: '1' } : {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
let srvLog = ''; srv.stdout.on('data', (d) => { srvLog += d; }); srv.stderr.on('data', (d) => { srvLog += d; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(900);

// ---------- maps: collision grid + line of sight ----------
const maps = {};
function mapInfo(id) {
  if (maps[id]) return maps[id];
  const m = JSON.parse(fs.readFileSync(path.join(root, 'server/maps', id + '.json')));
  const [W, D] = m.size, C = 1, nx = Math.ceil(W / C), nz = Math.ceil(D / C), ox = -W / 2, oz = -D / 2;
  const block = m.boxes.filter((b) => b[4] > 0.6 && b[1] < 1.8);
  const free = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = ox + (i + 0.5) * C, z = oz + (j + 0.5) * C, r = 0.55;
    free[i * nz + j] = Math.abs(x) < W / 2 - 1 && Math.abs(z) < D / 2 - 1 && !block.some((b) => x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r) ? 1 : 0;
  }
  const cell = (x, z) => [Math.max(0, Math.min(nx - 1, Math.floor((x - ox) / C))), Math.max(0, Math.min(nz - 1, Math.floor((z - oz) / C)))];
  const ctr = (i, j) => ({ x: ox + (i + 0.5) * C, z: oz + (j + 0.5) * C });
  // nearest free cell to (i, j); ties (equal distance, e.g. a blocked Tree box at the centre) go to the cell nearest (fi, fj),
  // so both spawn sides snap to their own side of a blocker (gameplay 64: the old scan order sent side A round to B's side)
  // distances are measured from the world point (x, z), not the cell, because cell(0) sits half a cell to +x
  const nearestFree = (x, z, fx = x, fz = z) => { const [i, j] = cell(x, z); if (free[i * nz + j]) return [i, j]; let best = null, bk = Infinity;
    for (let p = Math.max(0, i - 12); p <= Math.min(nx - 1, i + 12); p++) for (let q = Math.max(0, j - 12); q <= Math.min(nz - 1, j + 12); q++) {
      if (!free[p * nz + q]) continue; const c = ctr(p, q), k = Math.round(Math.hypot(c.x - x, c.z - z) * 4) * 1e4 + Math.round(Math.hypot(c.x - fx, c.z - fz) * 100) + (((x - fx) * (c.z - fz) - (z - fz) * (c.x - fx)) > 0 ? 0 : 0.5); /* last term: same-handed tie-break, keeps it point-symmetric */ if (k < bk) { bk = k; best = [p, q]; } }
    return best || [i, j]; };
  // BFS path (8-neighbour), returned as world points
  // gameplay 64: BFS neighbour order and tie-breaks are not rotation-symmetric, so side B's bots took other routes than
  // side A's mirror image (1v1 side A won ~60% in two sweeps). Plan on the +x half in the mirrored frame: same policy both sides.
  // flip (random per bot per life) picks the other frame: still the same policy for both sides on average, and two
  // mirror-image bots no longer chase each other round a pillar in lockstep (1v1 rounds that never met)
  function pathTo(x0, z0, x1, z1, flip = false) {
    if ((x0 <= 0) !== flip) return pathTo0(x0, z0, x1, z1);
    return pathTo0(-x0, -z0, -x1, -z1).map((n) => ({ x: -n.x, z: -n.z }));
  }
  function pathTo0(x0, z0, x1, z1) {
    const [si, sj] = nearestFree(x0, z0), [ti, tj] = nearestFree(x1, z1, x0, z0);
    const prev = new Int32Array(nx * nz).fill(-1), s = si * nz + sj, t = ti * nz + tj; prev[s] = s;
    const q = [s]; let h = 0;
    while (h < q.length) { const c = q[h++]; if (c === t) break; const i = (c / nz) | 0, j = c % nz;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const p = i + di, r = j + dj; if (p < 0 || r < 0 || p >= nx || r >= nz) continue; const k = p * nz + r; if (prev[k] !== -1 || !free[k]) continue; if (di && dj && (!free[(i + di) * nz + j] || !free[i * nz + j + dj])) continue; prev[k] = c; q.push(k); } }
    if (prev[t] === -1) return [];
    const out = []; for (let c = t; c !== s; c = prev[c]) out.push(ctr((c / nz) | 0, c % nz)); return out.reverse();
  }
  const isFree = (x, z) => { const [i, j] = cell(x, z); return !!free[i * nz + j]; };
  function rayT(o, d, maxT) {
    let t = maxT;
    for (const b of m.boxes) { let t0 = 0, t1 = t, ok = true;
      for (let i = 0; i < 3 && ok; i++) { const lo = b[i], hi = b[i + 3]; if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo || o[i] > hi) ok = false; continue; }
        let a = (lo - o[i]) / d[i], c = (hi - o[i]) / d[i]; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) ok = false; }
      if (ok && t0 < t) t = t0; }
    return t;
  }
  const los = (a, b) => { const o = [a.x, 1.6, a.z], d = [b.x - a.x, 1.25 - 1.6, b.z - a.z], L = Math.hypot(...d); return rayT(o, d.map((v) => v / L), L) >= L - 0.05; };
  return (maps[id] = { m, pathTo, isFree, los, rayT });
}

// ---------- stats ----------
const S = { ttk: [], matches: 0, rounds: [], themes: {}, ults: { used: 0, byTheme: {}, chargedAtEnd: [] }, injects: 0, vialsTaken: 0, firstKill: [], start: Date.now(), mode: MODE, rooms: +ROOMS, aim: AIMS };
const TH = (t) => (S.themes[t] ||= { picks: 0, k: 0, d: 0, dmg: 0, wins: 0, rounds: 0, ults: 0, headK: 0 });
const sideOf = (team, swapped) => (swapped ? (team === 'A' ? 'B' : 'A') : team); // spawn side of a team this round
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// ---------- one room of bots ----------
const THEMES = ['vanguard', 'conductor', 'warden', 'mender'];
async function room(code) {
  const bots = [], peers = new Map(); // id -> {x, z, alive}
  let cur = null, rec = null; // round record (kept by bot 0)
  const firstHit = new Map(); // victim id -> [{ from, t }] damage this life
  const mk = (i) => new Promise((res) => {
    const w = new WS(`ws://localhost:${PORT}/ws`);
    const b = { i, w, id: 0, team: null, s: null, pos: { x: 0, z: 0 }, yaw: 0, path: [], pathT: 0, goal: null, fireT: 0, blastT: 0, qT: 0, seeT: 0, strafe: 1, strafeT: 0, alive: false, injT: 0, map: null };
    w.on('message', (d) => { let m; try { m = JSON.parse(d); } catch { return; } onMsg(b, m); });
    w.on('open', () => { w.send(JSON.stringify({ t: 'join', room: code, pvp: MODE, ...(process.env.BOT_MAP ? { map: process.env.BOT_MAP } : {}), name: `Bot${code}${i}`, key: code + i })); res(b); });
    w.on('error', () => {});
  });
  const send = (b, m) => b.w.readyState === 1 && b.w.send(JSON.stringify(m));
  function onMsg(b, m) {
    if (m.t === 'welcome') { b.id = m.id; b.team = m.team; }
    else if (m.t === 'start') { b.map = mapInfo(m.map); if (m.teams?.[b.id]) b.team = m.teams[b.id]; b.picked = false; if (b.i === 0) S.matches++; }
    else if (m.t === 'pvspawn') { b.flip = Math.random() < 0.5; b.pos = { x: m.x, z: m.z }; b.spawn = { x: m.x, z: m.z }; b.alive = true; b.path = []; b.react = 0.25 + Math.random() * (STYLE === 'hold' ? 0.35 : 0); }
    else if (m.t === 'snap') { for (const p of m.players) { if (p.id === b.id) continue; const o = peers.get(p.id) || {}; if (p.s.x != null) { o.x = p.s.x; o.z = p.s.z; } if (p.s.alive != null) o.alive = p.s.alive; peers.set(p.id, o); } }
    else if (m.t === 'pvp') {
      const was = b.s?.phase, wasFull = b.full; b.s = m.s;
      b.full = (m.s.me?.ult ?? 0) >= (m.s.ultCost || 99); if (b.full && !wasFull) S.ults.charged = (S.ults.charged || 0) + 1;
      const row = m.s.players.find((p) => p.id === b.id); if (row) { b.team = row.team; b.alive = row.alive; }
      if (b.i !== 0) return;
      const s = m.s;
      if (s.phase === 'live' && was !== 'live') { cur = { t0: Date.now(), kills: 0, turns: 0, firstKill: null, tree: { A: 0, B: 0, contested: 0 }, map: s.mapId, ults: 0, injects: 0, tideIn: false, swapped: !!s.swapped, arr: {}, contact: null }; firstHit.clear(); }
      // gameplay 64: first arrival at the Tree per spawn side (A = the -x spawns)
      if (cur && s.phase === 'live' && s.tree) for (const q of bots) { if (!q.alive || !q.team) continue; const sd = sideOf(q.team, cur.swapped); if (cur.arr[sd] == null && Math.hypot(q.pos.x - s.tree.x, q.pos.z - s.tree.z) < s.tree.r) cur.arr[sd] = (Date.now() - cur.t0) / 1000; }
      if (cur && s.phase === 'live' && (s.tide?.t ?? 0) >= TUNE.lastdose.tideStartS) cur.tideIn = true; // the Tide has started closing
      if (cur && s.phase === 'live') { const h = s.tree?.holder; if (h === 'A' || h === 'B') cur.tree[h] += 0.5; else if (h === 'contested' || h === 'both') cur.tree.contested += 0.5; }
      if (cur && was === 'live' && s.phase !== 'live') {
        cur.dur = (Date.now() - cur.t0) / 1000; cur.why = s.lastRound?.why || s.phase; cur.winner = s.lastRound?.team || null; cur.winSide = cur.winner ? sideOf(cur.winner, cur.swapped) : null;
        cur.tide = s.tide?.t ?? null;
        for (const p of s.players) { const th = TH(p.theme || '?'); th.rounds++; if (cur.winner && p.team === cur.winner) th.wins++; }
        S.rounds.push(cur); cur = null;
      }
      if (s.phase === 'over' && was !== 'over') { for (const p of s.players) { const th = TH(p.theme || '?'); th.k += p.k; th.d += p.d; } for (const st of s.stats || []) { const p = s.players.find((q) => q.id === st.id); if (p) TH(p.theme).dmg += st.dmg; } }
    }
    if (m.t === 'pvh' && b.i === 0 && cur && m.dmg > 0 && !cur.contact) { const f = bots.find((q) => q.id === m.from), v = bots.find((q) => q.id === m.to); if (f && v) cur.contact = { t: (Date.now() - cur.t0) / 1000, x: (f.pos.x + v.pos.x) / 2, z: (f.pos.z + v.pos.z) / 2, side: sideOf(f.team, cur.swapped) }; }
    if (m.t === 'pvh' && b.i === 0 && cur && m.dmg > 0) { const h = firstHit.get(m.to) || []; h.push({ from: m.from, t: m.at || Date.now() }); firstHit.set(m.to, h); }
    if (m.t === 'pvh' && b.i === 0 && cur && m.kill) {
      // TTK = the last unbroken damage streak on the victim from anyone (gaps of 1 s or less), first hit to kill
      const h = firstHit.get(m.to) || [], tk = m.at || Date.now(); let t0 = tk; // anyone's damage: focus fire counts (server time)
      for (let i = h.length - 1; i >= 0; i--) { if (t0 - h[i].t > 1000) break; t0 = h[i].t; }
      S.ttk.push((tk - t0) / 1000); firstHit.delete(m.to); cur.kills++; if (cur.firstKill == null) { cur.firstKill = (Date.now() - cur.t0) / 1000; } if (m.head) TH(m.theme).headK++; }
    else if (m.t === 'pvturn' && b.i === 0 && cur) cur.turns++;
  }
  for (let i = 0; i < SIZE * 2; i++) bots.push(await mk(i));
  const curRef = () => cur;
  const enemies = (b) => (b.s?.players || []).filter((p) => p.team !== b.team && p.alive && peers.has(p.id)).map((p) => ({ ...p, ...peers.get(p.id) }));
  const allies = (b) => (b.s?.players || []).filter((p) => p.team === b.team && p.id !== b.id && p.alive && peers.has(p.id)).map((p) => ({ ...p, ...peers.get(p.id) }));
  const myHp = (b) => (b.s.players.find((p) => p.id === b.id)?.hp ?? 100) / (b.s.hpMax || 100);
  function aimDir(b, t, head) {
    const o = [b.pos.x, 1.62, b.pos.z], y = head ? 1.62 : 1.15, d = [t.x - o[0], y - o[1], t.z - o[2]], L = Math.hypot(...d);
    const e = AIMS * (1 + L / 40) * (b.moving ? 1.6 : 1);
    const yaw = Math.atan2(d[0], d[2]) + gauss() * e, pit = Math.asin(d[1] / L) + gauss() * e;
    return { o, d: [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)], L };
  }
  function step(b, dt) {
    const s = b.s, M = b.map; if (!s || !M) return;
    if (s.phase === 'pick' && !b.picked) { // one of each theme per team, rotating each match for variety
      const idx = (b.i >> 1) + S.matches; const th = THEMES[(idx + (b.team === 'B' ? 1 : 0)) % 4]; send(b, { t: 'pick', theme: th }); b.picked = true; b.theme = th; TH(th).picks++; return;
    }
    if (s.phase === 'over') { if (!b.rem) { b.rem = true; setTimeout(() => { send(b, { t: 'rematch' }); b.rem = false; }, 1500 + Math.random() * 1500); } return; }
    if (s.phase !== 'live' || !b.alive) { if (s.phase === 'freeze') send(b, { t: 'state', s: { x: b.pos.x, y: 0, z: b.pos.z, yaw: b.yaw, alive: true } }); return; }
    const now = Date.now(), me = s.me || {}, en = enemies(b), seen = en.filter((e) => M.los(b.pos, e)).sort((a, c) => Math.hypot(a.x - b.pos.x, a.z - b.pos.z) - Math.hypot(c.x - b.pos.x, c.z - b.pos.z));
    const th = b.theme || s.players.find((p) => p.id === b.id)?.theme || 'vanguard', W = TUNE.lmb[th];
    const ld = s.rules === 'lastdose', karma = s.karma || 0, serums = s.serums || 0, tree = s.tree || { x: 0, z: 0, r: 6 }, tide = s.tide?.r ?? 999;
    if (seen.length) b.seeT += dt; else b.seeT = 0;
    // Mana Deviation: inject when safe
    if (ld && serums > 0 && !seen.length && now > b.injT && (karma >= 65 || (TUNE.lastdose.serumLife && myHp(b) < 0.5 && karma >= 15))) { send(b, { t: 'inject' }); b.injT = now + 1600; S.injects++; if (curRef()) curRef().injects++; }
    // goal
    let goal = { x: tree.x, z: tree.z }, hold = tree.r * 0.6;
    if (ld && karma >= 55 && serums === 0) hold = tree.r * 0.4;
    const vial = ld && serums < 3 && !seen.length ? (s.vials || []).find((v) => Math.hypot(v.x - b.pos.x, v.z - b.pos.z) < 14) : null;
    // hold style: sit on your own half (35% of the way to the Tree, spread out) until Mana Deviation or the Tide pushes you in
    // gameplay 67: during the early-claim window one bot per team (rank 0) goes for the Tree if their team hasn't claimed it
    const claimRun = STYLE === 'hold' && ld && process.env.BOT_CLAIM !== '0' && s.claim && s.claim.left > 0 && !s.claim[b.team] && bots.filter((q) => q.team === b.team).indexOf(b) === 0;
    if (STYLE === 'hold' && ld && b.spawn && karma < 35 && (s.tide?.t ?? 0) < TUNE.lastdose.tideStartS && !claimRun) {
      const mates = bots.filter((q) => q.team === b.team), k = 0.35, sd = (mates.indexOf(b) - (mates.length - 1) / 2) * 5; /* spread by rank within the team (was by room index: teams got different spreads) */ const fx = tree.x - b.spawn.x, fz = tree.z - b.spawn.z, L = Math.hypot(fx, fz) || 1;
      goal = { x: b.spawn.x + fx * k + (-fz / L) * sd, z: b.spawn.z + fz * k + (fx / L) * sd }; hold = 2.5;
    }
    if (vial) { goal = vial; hold = 0.3; }
    else if (!ld && en.length) { const e = en[0]; goal = { x: e.x, z: e.z }; hold = 8; }
    const dc = Math.hypot(b.pos.x - tree.x, b.pos.z - tree.z);
    if (dc > tide - 2) { goal = { x: tree.x, z: tree.z }; hold = Math.max(1, tide - 5); }
    // fight
    let mv = null;
    if (seen.length && b.seeT > (b.react ?? 0.25)) {
      const t = seen[0], dist = Math.hypot(t.x - b.pos.x, t.z - b.pos.z);
      b.yaw = Math.atan2(-(t.x - b.pos.x), -(t.z - b.pos.z));
      if (now > b.fireT && dist < W.range) { const a = aimDir(b, t, Math.random() < 0.5); send(b, { t: 'shot', at: now - 60, o: a.o, d: a.d }); b.fireT = now + W.rate * 1000 * 1.05; }
      if (now > b.blastT && dist < 12) { const a = aimDir(b, { x: t.x, z: t.z }, false); a.d[1] -= 0.08; const L = Math.hypot(...a.d); send(b, { t: 'blast', at: now - 60, o: a.o, d: a.d.map((v) => v / L) }); b.blastT = now + TUNE.rmb.cd * 1000 * 1.05; }
      const qReady = now > b.qT;
      if (qReady && ((th === 'vanguard' && dist < 7) || th === 'conductor' || (th === 'warden' && myHp(b) < 0.6))) { const a = aimDir(b, t, false); send(b, { t: 'skill', slot: 'q', at: now - 60, o: a.o, d: a.d, yaw: b.yaw + Math.PI / 2 }); b.qT = now + TUNE.q[th].cd * 1000 * 1.05; }
      const full = (me.ult ?? 0) >= (s.ultCost || 5);
      const fUse = full && ((th === 'vanguard' && dist < 6) || (th === 'warden' && dist < 9) || (th === 'conductor' && dist < 25) || (th === 'mender' && myHp(b) < 0.55));
      if (fUse) { const a = aimDir(b, t, false); send(b, { t: 'skill', slot: 'f', at: now - 60, o: a.o, d: a.d }); S.ults.used++; S.ults.byTheme[th] = (S.ults.byTheme[th] || 0) + 1; TH(th).ults++; }
      // strafe
      b.strafeT -= dt; if (b.strafeT <= 0) { b.strafe = -b.strafe; b.strafeT = 0.5 + Math.random() * 0.8; }
      const sx = Math.cos(b.yaw) * b.strafe, sz = -Math.sin(b.yaw) * b.strafe;
      mv = { x: sx, z: sz, sp: 4.2 };
      if (dist > 16) mv = null; // past 16 m keep walking toward the goal (and shoot on the move, less accurately)
      b.moving = !!mv || dist > 16;
    } else if (th === 'mender' && now > b.qT && (myHp(b) < 0.7 || allies(b).some((a) => a.hp < 0.6 * (s.hpMax || 100) && Math.hypot(a.x - b.pos.x, a.z - b.pos.z) < 9))) {
      send(b, { t: 'skill', slot: 'q', at: now - 60, o: [b.pos.x, 1.6, b.pos.z], d: [0, 0, 1] }); b.qT = now + TUNE.q.mender.cd * 1000 * 1.05;
    }
    if (!mv) {
      const dg = Math.hypot(goal.x - b.pos.x, goal.z - b.pos.z);
      if (dg > hold) {
        if (!b.path.length || now > b.pathT || Math.hypot((b.goal?.x ?? 1e9) - goal.x, (b.goal?.z ?? 1e9) - goal.z) > 2) { b.path = M.pathTo(b.pos.x, b.pos.z, goal.x, goal.z, b.flip); b.pathT = now + 800; b.goal = goal; }
        const n = b.path[0];
        if (n) { const dx = n.x - b.pos.x, dz = n.z - b.pos.z, L = Math.hypot(dx, dz); if (L < 0.4) b.path.shift(); else { mv = { x: dx / L, z: dz / L, sp: RUN }; if (!seen.length) b.yaw = Math.atan2(-dx, -dz); } }
      } else if (Math.random() < 0.02) { b.path = []; }
    }
    if (mv) { const nx = b.pos.x + mv.x * mv.sp * dt, nz = b.pos.z + mv.z * mv.sp * dt; if (M.isFree(nx, nz)) { b.pos.x = nx; b.pos.z = nz; } else b.strafe = -b.strafe; }
    send(b, { t: 'state', s: { x: +b.pos.x.toFixed(2), y: 0, z: +b.pos.z.toFixed(2), yaw: +b.yaw.toFixed(3), theme: th, bound: true, alive: true } });
  }
  let last = Date.now();
  const iv = setInterval(() => { const now = Date.now(), dt = Math.min(0.2, (now - last) / 1000); last = now; for (const b of bots) { try { step(b, dt); } catch (e) { console.log('bot err', e.message); } } }, TICK);
  if (process.env.DEBUG) setInterval(() => { const s = bots[0].s; console.log('DBG', s?.phase, 'tide', s?.tide?.r, 't', s?.tide?.t, bots.map((b) => `${b.team}${b.alive ? '' : 'x'}(${b.pos.x.toFixed(0)},${b.pos.z.toFixed(0)}) p${b.path.length} k${Math.round(b.s?.karma || 0)}`).join(' ')); }, 5000);
  return () => { clearInterval(iv); for (const b of bots) b.w.close(); };
}

const stops = [];
for (let r = 0; r < +ROOMS; r++) stops.push(await room('PB' + r + Math.floor(Math.random() * 90 + 10)));
const endAt = Date.now() + +MINUTES * 60000;
while (Date.now() < endAt) {
  await sleep(30000);
  console.log(`${((Date.now() - S.start) / 60000).toFixed(1)} min: ${S.matches} matches started, ${S.rounds.length} rounds`);
}
for (const s of stops) s();
srv.kill();

// ---------- report ----------
const R = S.rounds, n = R.length || 1;
const med = (a) => { const b = a.filter((x) => x != null).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
const pct = (x) => Math.round((100 * x) / n) + '%';
const why = {}; for (const r of R) why[r.why] = (why[r.why] || 0) + 1;
const out = [];
out.push(`# PvP balance bot: ${MODE}, ${S.rooms} room(s), ${MINUTES} min, aim error ${AIMS} rad, style ${STYLE}${process.env.PVP_TUNE ? ', tune ' + process.env.PVP_TUNE : ''}`, '', `${new Date().toISOString()} · ${S.matches} matches started · ${R.length} rounds finished`, '');
out.push('## Rounds', '', '| | value |', '|---|---|');
out.push(`| median length | ${Math.round(med(R.map((r) => r.dur)) ?? 0)} s (min ${Math.round(Math.min(...R.map((r) => r.dur)))}, max ${Math.round(Math.max(...R.map((r) => r.dur)))}) |`);
out.push(`| ends: ${Object.entries(why).map(([k, v]) => `${k} ${pct(v)}`).join(', ')} | |`);
out.push(`| rounds at the 330 s cap (bots stuck) | ${R.filter((r) => r.dur > 290).length} |`);
out.push(`| TTK (first damage to kill), median | ${(med(S.ttk) ?? 0).toFixed(2)} s (n ${S.ttk.length}) |`);
out.push(`| rounds with a serum used | ${pct(R.filter((r) => r.injects > 0).length)} |`);
out.push(`| rounds that reached the Tide (120 s+) | ${pct(R.filter((r) => r.tideIn).length)} |`);
out.push(`| kills per round | ${(R.reduce((s, r) => s + r.kills, 0) / n).toFixed(1)} |`, `| Mana Deviation turns per round | ${(R.reduce((s, r) => s + r.turns, 0) / n).toFixed(2)} |`);
out.push(`| first kill at (median) | ${Math.round(med(R.map((r) => r.firstKill)) ?? 0)} s |`, `| Tree held (s per round): A ${(R.reduce((s, r) => s + r.tree.A, 0) / n).toFixed(0)}, B ${(R.reduce((s, r) => s + r.tree.B, 0) / n).toFixed(0)} | |`);
out.push(`| serum injects per player per round | ${(S.injects / (n * SIZE * 2)).toFixed(2)} |`);
out.push(`| ults charged per player per round | ${((S.ults.charged || 0) / (n * SIZE * 2)).toFixed(2)} (a full charge, used or not) |`);
out.push(`| ults fired per player per round | ${(S.ults.used / (n * SIZE * 2)).toFixed(2)} (cost ${TUNE.ult.cost[MODE]}, +${TUNE.ult.perKill}/kill, +${TUNE.ult.perRound}/round) |`, '');
out.push('## Themes', '', '| theme | picks | rounds | win % | K/D | dmg/round | head kills | ults |', '|---|---|---|---|---|---|---|---|');
for (const [t, v] of Object.entries(S.themes).filter(([t]) => t !== '?')) out.push(`| ${t} | ${v.picks} | ${v.rounds} | ${v.rounds ? Math.round((100 * v.wins) / v.rounds) : '-'}% | ${(v.k / Math.max(1, v.d)).toFixed(2)} | ${v.rounds ? Math.round(v.dmg / v.rounds) : '-'} | ${v.headK} | ${v.ults} |`);
// gameplay 64: per map, spawn-side fairness
{ const by = {}; for (const r of R) (by[r.map] ||= []).push(r);
  const ci = (k, n) => { if (!n) return '-'; const p = k / n, e = 1.96 * Math.sqrt(p * (1 - p) / n); return `${Math.round(p * 100)}% (±${Math.round(e * 100)})`; };
  out.push('', '## Spawn sides per map (A = -x spawns)', '', '| map | rounds | side A wins | Tree first: A / B s (median) | first contact s (median) | contact x (median, A side < 0) | first damage by A |', '|---|---|---|---|---|---|---|');
  for (const [mp, rs] of Object.entries(by)) { const dec = rs.filter((r) => r.winSide), c = rs.filter((r) => r.contact);
    out.push(`| ${mp} | ${rs.length} | ${ci(dec.filter((r) => r.winSide === 'A').length, dec.length)} | ${med(rs.map((r) => r.arr.A)) ?? '-'} / ${med(rs.map((r) => r.arr.B)) ?? '-'} | ${med(c.map((r) => r.contact.t))?.toFixed(1) ?? '-'} | ${med(c.map((r) => r.contact.x))?.toFixed(1) ?? '-'} | ${c.length ? Math.round(100 * c.filter((r) => r.contact.side === 'A').length / c.length) + '%' : '-'} |`); }
  out.push(''); }
out.push('', 'Per round:', '', '| map | length s | ends | winner | kills | turns | first kill s |', '|---|---|---|---|---|---|---|');
for (const r of R) out.push(`| ${r.map} | ${Math.round(r.dur)} | ${r.why} | ${r.winner || '-'} | ${r.kills} | ${r.turns} | ${r.firstKill != null ? Math.round(r.firstKill) : '-'} |`);
fs.mkdirSync(path.join(root, 'release'), { recursive: true });
const tag = process.env.TAG || MODE;
fs.writeFileSync(path.join(root, 'release', `PVP_BALANCE-${tag}.md`), out.join('\n') + '\n');
fs.writeFileSync(path.join(root, 'release', `pvp-balance-${tag}.json`), JSON.stringify(S, null, 1));
console.log(out.slice(0, 20).join('\n'));
if (/\[error\]/.test(srvLog)) console.log('server errors:\n' + srvLog.split('\n').filter((l) => /error/.test(l)).slice(0, 10).join('\n'));
process.exit(0);
