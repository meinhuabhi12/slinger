// Slinger PvP (v1): server-authoritative rounds and hit registration for private rooms.
// Movement is reported by clients (validated loosely); every shot is tested HERE against the target's hitboxes
// rewound to what the shooter saw (their view time, capped at 200 ms), and walls block. Damage, kills, rounds
// and the score only change on the server. Maps live in maps/*.json (made by tools/blender/export_map.py), shared with the client.
const MAPS = Object.fromEntries(['crucible2', 'reliquary_bridge', 'cryo_spire_deck', 'halcyon_atrium', 'sluiceway', 'aegis_kiln', 'sanctum_concourse', 'ossuary_spire', 'helios_relay', 'practice_range'].map((id) => [id, require(`./maps/${id}.json`)]));
// maps that suit a mode (each map lists its modes; 5v5 needs 5 spawns a side)
function mapsFor(mode) { const m2 = mode === '2v2' ? '3v3' : mode; return Object.values(MAPS).filter((m) => m.modes.includes(m2)).map((m) => m.id); } // 2v2 plays the 3v3 maps
const TUNE = require('./pvp-tuning.json');
const LONG_SHOT_M = 30; // gameplay 60: 'Long Shot' challenge distance
const STATS_AT = typeof process !== 'undefined' && !!process.env?.PVP_STATS; // balance bot: server time on hits (TTK)
// tests / balance A/B only: PVP_TUNE='{"lastdose":{"hp":150}}' deep-merges over the tuning file at start
if (typeof process !== 'undefined' && process.env && process.env.PVP_TUNE) {
  const merge = (a, b) => { for (const k of Object.keys(b)) { if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object') merge(a[k], b[k]); else a[k] = b[k]; } };
  try { merge(TUNE, JSON.parse(process.env.PVP_TUNE)); } catch (e) { console.log('[error] PVP_TUNE is not valid JSON'); }
}

const SIZE = { '1v1': 1, '2v2': 2, '3v3': 3, '5v5': 5 }; // gameplay 58: 2v2 for 4-5 players on a LAN
const HIST_MS = 1000;
const other = (t) => (t === 'A' ? 'B' : 'A');

// ---------- geometry ----------
function rayBox(o, d, b, maxT) {
  let t0 = 0, t1 = maxT;
  for (let i = 0; i < 3; i++) {
    const lo = b[i], hi = b[i + 3];
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo || o[i] > hi) return null; continue; }
    let a = (lo - o[i]) / d[i], c = (hi - o[i]) / d[i];
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    if (t0 > t1) return null;
  }
  return t0;
}
function raySphere(o, d, c, r, maxT) {
  const ox = c[0] - o[0], oy = c[1] - o[1], oz = c[2] - o[2];
  const tca = ox * d[0] + oy * d[1] + oz * d[2];
  const d2 = ox * ox + oy * oy + oz * oz - tca * tca;
  if (d2 > r * r) return null;
  const t = tca - Math.sqrt(r * r - d2);
  return t >= 0 && t <= maxT ? t : null;
}
// vertical capsule (x, z fixed; y from y0 to y1, radius r)
function rayCapsule(o, d, x, z, y0, y1, r, maxT) {
  let best = null;
  // infinite cylinder part
  const ox = o[0] - x, oz = o[2] - z;
  const a = d[0] * d[0] + d[2] * d[2], b = 2 * (ox * d[0] + oz * d[2]), c = ox * ox + oz * oz - r * r;
  if (a > 1e-9) {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t >= 0 && t <= maxT) { const y = o[1] + d[1] * t; if (y >= y0 && y <= y1) best = t; }
    }
  }
  for (const yc of [y0, y1]) { const t = raySphere(o, d, [x, yc, z], r, maxT); if (t != null && (best == null || t < best)) best = t; }
  return best;
}
// a player's hitboxes at feet position s: head sphere, body capsule, legs capsule
const BODY_K = 1.12; // players are drawn 12% bigger (src/net/net.js PLAYER_SCALE); the hitboxes grow with them
function hitPlayer(o, d, s, maxT) {
  let best = null;
  const K = BODY_K, V = s.cr ? 0.72 : 1, test = (t, part) => { if (t != null && (!best || t < best.t)) best = { t, part }; };
  test(raySphere(o, d, [s.x, s.y + 1.6 * K * V, s.z], 0.15 * K, maxT), 'head');
  test(rayCapsule(o, d, s.x, s.z, s.y + 1.0 * K * V, s.y + 1.38 * K * V, 0.25 * K, maxT), 'body');
  test(rayCapsule(o, d, s.x, s.z, s.y + 0.18 * K * V, s.y + 0.85 * K * V, 0.19 * K, maxT), 'legs');
  return best;
}
// oriented wall (Ice Wall): box of len x h x th centred at (x, z), rotated by yaw about y
function rayOBox(o, d, w, maxT) {
  const c = Math.cos(w.yaw), s = Math.sin(w.yaw);
  const lx = o[0] - w.x, lz = o[2] - w.z;
  const lo = [lx * c - lz * s, o[1] - w.y, lx * s + lz * c], ld = [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
  return rayBox(lo, ld, [-w.len / 2, 0, -w.th / 2, w.len / 2, w.h, w.th / 2], maxT);
}
function rayWorld(o, d, maxT, walls, MAP = MAPS.crucible2) {
  let t = maxT;
  const fy = MAP.floorY ?? 0; // floor (the lava surface on a chasm map)
  if (d[1] < -1e-6) t = Math.min(t, (fy - o[1]) / d[1]);
  for (const b of MAP.boxes) { const h = rayBox(o, d, b, t); if (h != null && h < t) t = h; }
  if (walls) for (const w of walls) { const h = rayOBox(o, d, w, t); if (h != null && h < t) t = h; }
  return t;
}

const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);

class Match {
  // opts (gameplay 58): { rules: 'duelrot' (3 players: winner stays), bench: [ids] (sit out round 1, rotate in),
  //   rounds (to win), karmaSpeed (x Karma rate), tide (false = no Karma Tide) } — host room settings and the LAN size table
  constructor(room, mode, io, mapId, opts = {}) {
    this.room = room; this.mode = mode; this.io = io; this.opts = opts;
    this.map = MAPS[mapId] || MAPS[mapsFor(mode)[0]] || MAPS.crucible2;
    this.duelrot = opts.rules === 'duelrot';
    this.win = Number(opts.rounds) || (this.duelrot ? TUNE.duelrotWins || 5 : TUNE.rounds[mode] || 5);
    this.karmaK = Math.min(1.5, Math.max(0.5, Number(opts.karmaSpeed) || 1)); this.tideOn = opts.tide !== false;
    this.tideK = mode === '2v2' ? TUNE.lastdose.tide2v2 || 0.8 : 1; // smaller teams meet sooner
    const bench = new Set(opts.bench || []);
    for (const p of room.players.values()) { p.bench = bench.has(p.id); p.played = 0; p.benched = p.bench ? 1 : 0; p.duelWins = 0; }
    this.ultCost = TUNE.ult.cost[mode] || 5;
    this.limit = TUNE.themeLimit[mode] || 1;
    this.score = { A: 0, B: 0 }; this.round = 0; this.swapped = false; this.trailed = {}; this.summed = false;
    this.phase = 'pick'; this.until = Date.now() + (Number(process.env.PVP_PICK_S) || TUNE.pickS) * 1000; // PVP_PICK_S: longer picks for tests
    this.sentT = 0;
    // gameplay 49: 3v3 and 5v5 play Last Dose (Karma, serums, Karma Tide, the central sapling); 1v1 stays Duel
    this.rules = mode !== '1v1' && !this.duelrot && process.env.PVP_RULES !== 'duel' ? 'lastdose' : 'duel';
    if (this.rules === 'lastdose') this.initLD();
    this.hpMax = this.rules === 'lastdose' ? TUNE.lastdose.hp || TUNE.hp : TUNE.hp; // gameplay 59b: Last Dose has its own Life (longer fights)
    this.hist = new Map(); // player id -> [{t, x, y, z}]
    this.walls = []; this.beacons = []; this.fields = []; this.mines = []; this.orbs = []; this.balls = []; this.waves = []; this.prisons = new Map(); this.mineId = 0;
    for (const p of room.players.values()) { p.pv = null; p.rematch = false; this.reset(p, true); }
    this.broadcastState();
  }
  reset(p, full) {
    // gameplay 60: match stats for the end-of-match summary (pvsum: local XP and challenges)
    const keep = full ? { theme: null, locked: false, k: 0, d: 0, a: 0, ult: 0, serumsTaken: 0, turnedN: 0, dmg: 0, heads: 0, hsBest: 0, treeS: 0, longK: 0, sweeps: 0, lastBreath: 0, ghost: 0, roundsWon: 0, roundsPlayed: 0 } : {};
    const LD = TUNE.lastdose;
    p.pv = { ...(p.pv || {}), hp: this.hpMax || TUNE.hp, alive: true, lastShot: 0, lastBlast: 0, qAt: -1e9, eAt: -1e9, dashAt: -1e9, pullAt: -1e9, pullD: 0, absorb: 0, absorbUntil: 0, heals: this.rules === 'duel' ? TUNE.heal.vials : 0, drinkUntil: 0, lance: null, trap: null, fPending: null, hitBy: new Set(), slowUntil: 0, good: null,
      karma: 0, serums: LD.serumStart, immuneUntil: 0, injectUntil: 0, turned: false, rate: 0, inTide: false, healAcc: 0, protUntil: 0, taken: new Map(), hsR: 0, kR: 0, kPeak: 0, hurtR: false, ...keep };
  }
  side(team) { return this.swapped ? other(team) : team; }
  players() { return [...this.room.players.values()].filter((p) => p.team && p.pv && !p.bench); }
  benchList() { return [...this.room.players.values()].filter((p) => p.bench); }
  // enemies standing near one of my team's Static Beacons
  revealedFor(team) {
    const now = Date.now(), out = [];
    const bs = this.beacons.filter((b) => b.team === team && b.until > now);
    if (!bs.length) return out;
    for (const q of this.players()) {
      if (q.team === team || !q.pv.alive) continue;
      const s = this.at(q.id, now); if (s && bs.some((b) => dist2(s, b) < b.r * b.r)) out.push(q.id);
    }
    return out;
  }
  state(viewer) {
    const now = Date.now(), hide = this.phase === 'pick';
    return {
      mode: this.mode, map: this.map.name, mapId: this.map.id, phase: this.phase, hpMax: this.hpMax, t: Math.max(0, Math.ceil((this.until - now) / 1000)), round: this.round, win: this.win,
      score: this.score, swapped: this.swapped, winner: this.winner || null, lastRound: this.lastRound || null, ultCost: this.ultCost,
      bench: this.benchList().map((p) => ({ id: p.id, name: p.name })), duelrot: this.duelrot || undefined, winnerId: this.winnerId || undefined,
      duelWins: this.duelrot ? Object.fromEntries([...this.room.players.values()].map((p) => [p.id, p.duelWins || 0])) : undefined,
      revealed: viewer ? this.revealedFor(viewer.team) : [],
      me: viewer ? { prot: +Math.max(0, ((viewer.pv.protUntil || 0) - now) / 1000).toFixed(1), ult: viewer.pv.ult, qCd: Math.max(0, Math.ceil((viewer.pv.qAt + TUNE.q[viewer.pv.theme || 'vanguard'].cd * 1000 - now) / 1000)), heals: viewer.pv.heals, eCd: Math.max(0, Math.ceil((viewer.pv.eAt + TUNE.e[viewer.pv.theme || 'vanguard'].cd * 1000 - now) / 1000)) } : null,
      players: this.players().map((p) => {
        const mask = hide && viewer && p.team !== viewer.team; // enemy picks stay secret until the round starts
        const row = { id: p.id, name: p.name, bot: p.isBot || undefined, team: p.team, theme: mask ? null : p.pv.theme, locked: mask ? false : p.pv.locked, hp: Math.max(0, Math.round(p.pv.hp)), alive: p.pv.alive, k: p.pv.k, d: p.pv.d, a: p.pv.a, prot: now < (p.pv.protUntil || 0) || undefined };
        if (this.rules === 'lastdose') { const mine = viewer && p.team === viewer.team; Object.assign(row, { karma: mine ? Math.round(p.pv.karma) : null, serums: mine ? p.pv.serums : null, turned: p.pv.turned }); }
        return row;
      }),
      ...(this.rules === 'lastdose' ? this.ldState(viewer, now) : { rules: 'duel', ring: this.ringState(now) }),
    };
  }
  broadcastState() { for (const p of this.room.players.values()) if (p.pv && (p.bench || (p.team && !p.bench))) this.io.send(p.ws, { t: 'pvp', s: this.state(p) }); this.sentT = Date.now(); } // gameplay 58: the bench watches too

  // movement check: reported positions that move faster than possible (or leave the arena) are refused and
  // the client is snapped back to the last good spot. Returns the state the server keeps and relays.
  onState(p, s) {
    if (!s || typeof s.x !== 'number' || !p.pv) return s;
    const now = Date.now(), M = TUNE.move, pv = p.pv, g = pv.good;
    let bad = !Number.isFinite(s.x) || !Number.isFinite(s.z) || !Number.isFinite(s.y) || s.y > M.maxY || s.y < (this.map.floorY ?? 0) - 2 || Math.abs(s.x) > this.map.size[0] / 2 + 1 || Math.abs(s.z) > this.map.size[1] / 2 + 1;
    if (process.env.PVP_NO_MOVECHECK) bad = false; // tests only: lets scripts place players
    else if (!bad && g) {
      const dt = Math.min(1, (now - g.t) / 1000), dash = now - pv.dashAt < TUNE.q.vanguard.dashS * 1000 ? M.dash : 0;
      const slow = now < pv.slowUntil ? 0.55 : 1, pull = now - pv.pullAt < 900 ? pv.pullD + 1 : 0; // Riptide drags the victim a few metres
      if (Math.hypot(s.x - g.x, s.z - g.z) > M.maxSpeed * slow * M.slack * dt + dash + pull + 0.6) bad = true;
      if (this.phase === 'freeze' && pv.spawn && Math.hypot(s.x - pv.spawn.x, s.z - pv.spawn.z) > M.freezeR) bad = true;
    }
    if (bad && g) {
      pv.strikes = (pv.strikes || 0) + 1;
      if (now - (pv.fixT || 0) > 250) { pv.fixT = now; this.io.send(p.ws, { t: 'pvfix', x: g.x, y: g.y, z: g.z }); }
      return { ...s, x: g.x, y: g.y, z: g.z };
    }
    pv.good = { t: now, x: s.x, y: s.y, z: s.z };
    // The Crucible (Lava): falling into the pit is instant elimination (self-inflicted, shown like the ring: no killer)
    if (this.map.lavaY != null && s.y < this.map.lavaY && pv.alive && this.phase === 'live') this.damage(p, p, 9999, 'body', 'ring');
    const h = this.hist.get(p.id) || [];
    h.push({ t: now, x: s.x, y: s.y, z: s.z, cr: s.cr ? 1 : 0 });
    while (h.length && h[0].t < now - HIST_MS) h.shift();
    this.hist.set(p.id, h);
    return s;
  }
  // where a player was at time t (server ms), from the history buffer
  at(id, t) {
    const h = this.hist.get(id); if (!h || !h.length) return null;
    if (t <= h[0].t) return h[0];
    for (let i = h.length - 1; i > 0; i--) {
      if (h[i - 1].t <= t) { const a = h[i - 1], b = h[i], k = (t - a.t) / Math.max(1, b.t - a.t); return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k, cr: a.cr }; }
    }
    return h[h.length - 1];
  }
  // diagnostics for online play: how far back a shooter's shots rewind (about RTT + 100 ms) and how often that hits the cap
  lagLog(p, at, tv) {
    const L = p.pv.lag || (p.pv.lag = { n: 0, cap: 0, sum: 0 }), now = Date.now(), raw = now - (Number(at) || now);
    L.n++; L.sum += raw; if (raw > TUNE.rewindCapMs) L.cap++;
    if (L.n % 20 === 0) { console.log(`[${this.room.code}] ${p.name} shots: avg rewind ${Math.round(L.sum / L.n)} ms, ${L.cap}/${L.n} past the ${TUNE.rewindCapMs} ms cap`); }
  }
  viewTime(at) { const now = Date.now(); return Math.max(now - TUNE.rewindCapMs, Math.min(now, Number(at) || now)); }
  // the shooter's eye, trusting the client only if it is near where we last saw them
  origin(p, o) {
    const me = this.at(p.id, Date.now()); if (!me) return null;
    const eye = [me.x, me.y + 1.68, me.z];
    if (Array.isArray(o) && o.length === 3 && Math.hypot(o[0] - eye[0], o[1] - eye[1], o[2] - eye[2]) < 1.5) return o.map(Number);
    return eye;
  }
  dir(d) { if (!Array.isArray(d) || d.length !== 3) return null; const l = Math.hypot(d[0], d[1], d[2]); return l > 1e-6 ? d.map((v) => v / l) : null; }
  liveWalls() { const now = Date.now(); return this.walls.filter((w) => w.until > now); }
  // a ground point the player aimed at, clamped to range and stopped by walls
  aimPoint(p, m, range) {
    const o = this.origin(p, m.o), d = this.dir(m.d); if (!o || !d) return null;
    const t = rayWorld(o, d, range, this.liveWalls(), this.map);
    const c = [o[0] + d[0] * t, Math.max(0, o[1] + d[1] * t), o[2] + d[2] * t];
    // back off a little from whatever we hit
    return { x: c[0] - d[0] * 0.3, y: 0, z: c[2] - d[2] * 0.3 };
  }

  onMsg(p, m) {
    if (m.t === 'pick') this.pick(p, m.theme);
    else if (m.t === 'shot') this.shot(p, m);
    else if (m.t === 'blast') this.blast(p, m);
    else if (m.t === 'skill') this.skill(p, m);
    else if (m.t === 'inject') this.inject(p);
    else if (m.t === 'drink') this.drink(p);
    else if (m.t === 'lance') { // aim updates: steer a Solar Lance, or re-aim an ultimate that is still charging
      const d = this.dir(m.d), fp = p.pv?.fPending;
      if (d && p.pv?.lance) p.pv.lance.want = d;
      if (d && fp) { fp.m.d = d; if (Array.isArray(m.o)) fp.m.o = m.o; if (m.yaw != null) fp.m.yaw = m.yaw; }
    }
    else if (m.t === 'rematch') { if (this.phase === 'over') { p.rematch = true; this.broadcastState(); } }
  }
  wantsRematch() { const all = [...this.room.players.values()].filter((p) => p.pv || p.bench); return this.phase === 'over' && all.length >= 2 && all.length === this.room.players.size && all.every((p) => p.rematch); }
  allowed(p, th) { return typeof th === "string" && Object.prototype.hasOwnProperty.call(TUNE.lmb, th) && this.players().filter((q) => q !== p && q.team === p.team && q.pv.locked && q.pv.theme === th).length < this.limit; }
  pick(p, th) {
    if (this.phase !== 'pick' || p.pv.locked) return;
    if (!this.allowed(p, th)) { this.io.send(p.ws, { t: 'pvp', s: this.state(p) }); return; } // overwrite the UI's optimistic lock
    p.pv.theme = th; p.pv.locked = true; this.broadcastState();
    if (this.players().every((q) => q.pv.locked)) this.until = Math.min(this.until, Date.now() + 1500); // everyone locked: go
  }
  autoPick() {
    for (const p of this.players()) {
      if (p.pv.locked) continue;
      const ok = Object.keys(TUNE.lmb).filter((th) => this.allowed(p, th));
      p.pv.theme = ok[Math.floor(Math.random() * ok.length)] || 'vanguard'; p.pv.locked = true;
    }
  }
  shot(p, m) {
    if (this.phase !== 'live' || !p.pv.alive || Date.now() < p.pv.injectUntil) return; // hands busy injecting
    const w = TUNE.lmb[p.pv.theme || 'vanguard'], now = Date.now();
    if (now - p.pv.lastShot < w.rate * 1000 * 0.8) return; // fire-rate guard
    p.pv.lastShot = now; p.pv.protUntil = 0; // attacking ends spawn protection
    const o = this.origin(p, m.o), d = this.dir(m.d); if (!o || !d) return;
    this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'shot', o, d }, p);
    const tv = this.viewTime(m.at);
    this.lagLog(p, m.at, tv);
    const wallT = rayWorld(o, d, w.range, this.liveWalls(), this.map);
    let best = null;
    for (const q of this.players()) {
      if (q === p || q.team === p.team || !q.pv.alive) continue;
      const s = this.at(q.id, tv); if (!s) continue;
      const h = hitPlayer(o, d, s, wallT);
      if (h && (!best || h.t < best.h.t)) best = { q, h };
    }
    if (best) this.damage(p, best.q, w.dmg * TUNE.parts[best.h.part], best.h.part, 'lmb');
    else this.hitPrison(p, o, d, wallT, w.dmg);
  }
  // Stone Prison walls take damage from anyone not on the caster's team; the box falls when its Life is gone
  hitPrison(p, o, d, t, dmg) {
    for (const w of this.liveWalls()) {
      if (!w.group) continue;
      const h = rayOBox(o, d, w, t + 0.05); if (h == null || Math.abs(h - t) > 0.08) continue;
      const pr = this.prisons.get(w.group); if (!pr || pr.owner.team === p.team) return;
      pr.hp -= dmg;
      this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'prisonhit', id: w.group, f: +Math.max(0, pr.hp / TUNE.f.bulwark.hp).toFixed(2), p: [+(o[0] + d[0] * t).toFixed(2), +(o[1] + d[1] * t).toFixed(2), +(o[2] + d[2] * t).toFixed(2)] });
      if (pr.hp <= 0) { this.walls = this.walls.filter((x) => x.group !== w.group); this.prisons.delete(w.group); this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'prisonbreak', id: w.group }); }
      return;
    }
  }
  // area damage with linear falloff; cover between the centre and the target's chest blocks it
  area(p, c, r, dmg, minDmg, slot, tv, opts = {}) {
    for (const q of this.players()) {
      if (q.team === p.team || !q.pv.alive) continue;
      const s = this.at(q.id, tv ?? Date.now()); if (!s) continue;
      const body = [s.x, s.y + 1.1, s.z], cy = c.y + (opts.ground ? 1.0 : 0);
      const dist = Math.hypot(body[0] - c.x, body[1] - cy, body[2] - c.z);
      if (dist > r) continue;
      const v = [body[0] - c.x, body[1] - cy, body[2] - c.z], L = dist || 1e-6;
      if (!opts.noCover && rayWorld([c.x, cy, c.z], v.map((x) => x / L), L, this.liveWalls(), this.map) < L - 0.05) continue; // behind cover
      if (opts.slowS) this.slow(q, opts.slowS);
      if (opts.stunS && !opts.stunned.has(q.id) && Date.now() >= (q.pv.protUntil || 0)) { opts.stunned.add(q.id); this.stun(q, opts.stunS); } // Tempest: stunned once per cast
      if (opts.knock && Date.now() >= (q.pv.protUntil || 0)) this.io.send(q.ws, { t: 'pvknock', v: opts.knock });
      if (dmg > 0) this.damage(p, q, minDmg + (dmg - minDmg) * (1 - dist / r), 'blast', slot);
    }
  }
  blast(p, m) {
    return; // the right-click blast was removed: every role is LMB + Q + E + F
    if (this.phase !== 'live' || !p.pv.alive || Date.now() < p.pv.injectUntil) return; // hands busy injecting
    const R = TUNE.rmb, now = Date.now();
    if (now - p.pv.lastBlast < R.cd * 1000 * 0.9) return;
    p.pv.lastBlast = now; p.pv.protUntil = 0;
    const o = this.origin(p, m.o), d = this.dir(m.d); if (!o || !d) return;
    const t = rayWorld(o, d, R.range, this.liveWalls(), this.map);
    const c = { x: o[0] + d[0] * t, y: o[1] + d[1] * t, z: o[2] + d[2] * t };
    this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'blast', o, p: [c.x, c.y, c.z] }, p);
    this.hitPrison(p, o, d, t, R.dmg * 0.6);
    this.area(p, c, R.radius, R.dmg, R.minDmg, 'rmb', this.viewTime(m.at));
  }
  // Storm's Tempest stun: no moving, casting or shooting for secs (a charging Solar Lance is broken)
  stun(q, secs) {
    const now = Date.now(); q.pv.stunUntil = now + secs * 1000; q.pv.injectUntil = Math.max(q.pv.injectUntil || 0, q.pv.stunUntil); q.pv.lance = null;
    this.io.send(q.ws, { t: 'pvstun', s: secs });
    this.io.broadcast(this.room, { t: 'pvfx', from: q.id, a: 'stun', to: q.id, s: secs });
  }
  slow(q, secs) {
    q.pv.slowUntil = Math.max(q.pv.slowUntil, Date.now() + secs * 1000);
    this.io.send(q.ws, { t: 'pvslow', s: secs });
  }
  heal(q, v) {
    if (!q.pv.alive || q.pv.hp >= this.hpMax) return;
    q.pv.hp = Math.min(this.hpMax, q.pv.hp + v);
    this.io.broadcast(this.room, { t: 'pvhp', id: q.id, hp: Math.round(q.pv.hp) });
  }
  // Q (signature, cooldown) and F (ultimate, charged by kills and rounds). No stuns in PvP: control is slows.
  skill(p, m) {
    if (this.phase !== 'live' || !p.pv.alive || !p.pv.theme || Date.now() < p.pv.injectUntil) return;
    const th = p.pv.theme, now = Date.now(), me = this.at(p.id, now); if (!me) return;
    const fx = { t: 'pvfx', from: p.id, a: m.slot, theme: th };
    if (!((th === 'mender' && m.slot !== 'f') || (th === 'bulwark' && m.slot === 'e'))) p.pv.protUntil = 0; // any attack skill ends spawn protection (a Mender heal and Stone Skin don't)
    if (m.slot === 'q') {
      const Q = TUNE.q[th];
      if (now - p.pv.qAt < Q.cd * 1000 * 0.95) return;
      p.pv.qAt = now;
      if (th === 'vanguard') {
        p.pv.dashAt = now;
        this.fields.push({ owner: p, team: p.team, kind: 'trail', until: now + Q.trailS * 1000, every: Q.tick * 1000, next: now + 250, r: Q.r, dmg: Q.dmg, slot: 'q', pts: [] });
      } else if (th === 'conductor') {
        const c = this.aimPoint(p, m, Q.range); if (!c) return;
        this.beacons.push({ team: p.team, x: c.x, z: c.z, r: Q.r, until: now + Q.s * 1000 });
        fx.p = [c.x, c.y, c.z]; fx.s = Q.s;
      } else if (th === 'warden') {
        const c = this.aimPoint(p, m, Q.range); if (!c) return;
        const yaw = num(m.yaw);
        const w = { x: c.x, y: 0, z: c.z, yaw, len: Q.len, h: Q.h, th: Q.th, until: now + Q.s * 1000 };
        this.walls.push(w); fx.p = [c.x, 0, c.z]; fx.yaw = yaw; fx.s = Q.s;
      } else if (th === 'mender') {
        for (const q of this.players()) if (q.team === p.team) { const s = this.at(q.id, now); if (s && dist2(s, me) < Q.r * Q.r) this.heal(q, Q.heal); }
      } else if (th === 'bulwark') { // Rock Spire: a telegraphed mountain spike erupts at the aimed spot (dodge it), knocks up and hurts
        const c = this.aimPoint(p, m, Q.range); if (!c) return;
        this.fields.push({ owner: p, team: p.team, kind: 'spire', x: c.x, z: c.z, next: now + Q.delayS * 1000, until: now + Q.delayS * 1000 + 400, every: 1e9, slot: 'q' });
        fx.p = [c.x, 0, c.z]; fx.delay = Q.delayS; fx.r = Q.r;
      }
    } else if (m.slot === 'e') {
      if (!this.skillE(p, m, fx, me, now)) { this.io.send(p.ws, { t: 'pvfx', from: p.id, a: 'eno' }); return; }
    } else if (m.slot === 'f') {
      const F = TUNE.f[th];
      if (!m.release) { // every ultimate gathers energy first (Solar Lance has its own longer charge below)
        if (p.pv.ult < this.ultCost || p.pv.fPending) return;
        p.pv.ult = 0;
        if (th !== 'vanguard') {
          const cs = TUNE.ult.chargeS;
          p.pv.fPending = { m: { ...m }, at: now + cs * 1000 }; p.pv.injectUntil = now + cs * 1000 + 50; this.slow(p, cs);
          this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'fcharge', theme: th, s: cs });
          this.broadcastState(); return;
        }
      }
      if (th === 'vanguard') { // Solar Lance: charge, then a steerable beam (see tickLance)
        const d0 = this.dir(m.d) || [0, 0, -1], total = F.chargeS + F.beamS;
        p.pv.lance = { chargeUntil: now + F.chargeS * 1000, endAt: now + total * 1000, next: now + F.chargeS * 1000, dir: d0, want: d0, hit: 0 };
        p.pv.injectUntil = now + total * 1000; this.slow(p, total);
        fx.charge = F.chargeS; fx.s = F.beamS; fx.d = d0.map((v) => +v.toFixed(3));
      }
      else if (th === 'warden') { // Avalanche: a snowball rolls along the ground (see tickBalls)
        const d = this.dir(m.d), o = this.origin(p, m.o); if (!o || !d) { p.pv.ult = this.ultCost; return; }
        const h = Math.hypot(d[0], d[2]) || 1, dd = [d[0] / h, 0, d[2] / h];
        this.balls.push({ owner: p, x: me.x + dd[0] * 1.2, z: me.z + dd[2] * 1.2, d: dd, left: F.range, hit: new Set() });
        fx.o = [+me.x.toFixed(2), +me.y.toFixed(2), +me.z.toFixed(2)]; fx.d = dd.map((v) => +v.toFixed(3)); fx.speed = F.speed; fx.range = F.range;
      }
      else if (th === 'conductor') {
        const c = this.aimPoint(p, m, F.range); if (!c) return;
        this.fields.push({ owner: p, team: p.team, kind: 'tempest', stunS: F.stunS, stunned: new Set(), x: c.x, z: c.z, until: now + F.s * 1000, every: F.tick * 1000, next: now, r: F.r, dmg: F.dmg, slowS: F.slowS, slot: 'f' });
        fx.p = [c.x, 0, c.z]; fx.s = F.s;
      } else if (th === 'mender') { // Maelstrom: launch a whirlpool sphere (see tickOrbs)
        const o = this.origin(p, m.o), d = this.dir(m.d); if (!o || !d) { p.pv.ult = this.ultCost; return; }
        this.orbs.push({ owner: p, x: o[0] + d[0] * 0.8, y: o[1] - 0.15 + d[1] * 0.8, z: o[2] + d[2] * 0.8, d, left: F.range });
        fx.o = o.map((v) => +v.toFixed(2)); fx.d = d.map((v) => +v.toFixed(3)); fx.speed = F.speed; fx.range = F.range;
      } else if (th === 'bulwark') { // Stone Prison: a 4-walled box round the foe under the crosshair (breakable, short)
        const o = this.origin(p, m.o), d = this.dir(m.d), tv = this.viewTime(m.at);
        let best = null;
        if (o && d) {
          const wallT = rayWorld(o, d, F.range, this.liveWalls(), this.map);
          for (const q of this.players()) {
            if (q.team === p.team || !q.pv.alive || now < (q.pv.protUntil || 0)) continue;
            const s = this.at(q.id, tv); if (!s) continue;
            const v = [s.x - o[0], s.y + 1.1 - o[1], s.z - o[2]], t = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
            if (t < 0 || t > wallT) continue;
            if (Math.hypot(v[0] - d[0] * t, v[1] - d[1] * t, v[2] - d[2] * t) > F.aimR) continue;
            if (!best || t < best.t) best = { q, t, s };
          }
        }
        if (!best) { p.pv.ult = this.ultCost; this.io.send(p.ws, { t: 'pvfx', from: p.id, a: 'fno' }); this.broadcastState(); return; }
        const cur = this.at(best.q.id, now) || best.s, id = ++this.mineId;
        for (const [dx, dz, wy] of [[0, 1, 0], [0, -1, 0], [1, 0, Math.PI / 2], [-1, 0, Math.PI / 2]])
          this.walls.push({ x: cur.x + dx * F.half, y: 0, z: cur.z + dz * F.half, yaw: wy, len: F.len, h: F.h, th: F.th, until: now + F.s * 1000, stone: true, group: id });
        this.prisons.set(id, { owner: p, hp: F.hp });
        fx.p = [+cur.x.toFixed(2), 0, +cur.z.toFixed(2)]; fx.s = F.s; fx.id = id; fx.to = best.q.id;
      }
      this.broadcastState();
    } else return;
    this.io.broadcast(this.room, fx, m.slot === 'e' ? null : m.slot === 'f' && th !== 'bulwark' && th !== 'vanguard' && th !== 'mender' && th !== 'warden' || m.slot === 'q' && (th === 'vanguard' || th === 'mender') ? p : null);
  }
  // E: the utility skill of each role. Returns false when it did nothing (no target: no cooldown spent).
  skillE(p, m, fx, me, now) {
    const th = p.pv.theme, E = TUNE.e[th]; if (!E || now - p.pv.eAt < E.cd * 1000 * 0.95) return false;
    const o = this.origin(p, m.o), d = this.dir(m.d), tv = this.viewTime(m.at);
    const foes = () => this.players().filter((q) => q.team !== p.team && q.pv.alive);
    if (th === 'vanguard') { // Cinder Mine: visible, arms after a second, blows when an enemy walks over it
      const c = this.aimPoint(p, m, E.range); if (!c) return false;
      const mine = { id: ++this.mineId, owner: p, team: p.team, x: c.x, z: c.z, armAt: now + E.armS * 1000, until: now + E.s * 1000 };
      const mine0 = this.mines.filter((x) => x.owner === p);
      if (mine0.length >= E.max) { this.mines = this.mines.filter((x) => x !== mine0[0]); this.io.broadcast(this.room, { t: 'pvfx', a: 'e', theme: th, off: mine0[0].id }); }
      this.mines.push(mine); fx.p = [c.x, 0, c.z]; fx.id = mine.id; fx.arm = E.armS; fx.s = E.s;
    } else if (th === 'conductor') { // Arc Snap: the foe nearest your crosshair, then it jumps on to the closest ones (line of sight each hop)
      if (!o || !d) return false;
      let best = null;
      for (const q of foes()) {
        const s = this.at(q.id, tv); if (!s) continue;
        const v = [s.x - o[0], s.y + 1.2 - o[1], s.z - o[2]], L = Math.hypot(...v); if (L > E.range || L < 0.5) continue;
        const dot = (v[0] * d[0] + v[1] * d[1] + v[2] * d[2]) / L; if (dot < E.cone || (best && dot <= best.dot)) continue;
        if (rayWorld(o, v.map((x) => x / L), L, this.liveWalls(), this.map) < L - 0.4) continue;
        best = { q, dot, s };
      }
      if (!best) return false;
      const hit = [best.q], pts = [o, [best.s.x, best.s.y + 1.2, best.s.z]];
      for (let i = 0; i < E.chain; i++) {
        const last = pts[pts.length - 1]; let nx = null;
        for (const q of foes()) {
          if (hit.includes(q)) continue;
          const s = this.at(q.id, tv); if (!s) continue;
          const v = [s.x - last[0], s.y + 1.2 - last[1], s.z - last[2]], L = Math.hypot(...v); if (L > E.hop || L < 0.1) continue;
          if (rayWorld(last, v.map((x) => x / L), L, this.liveWalls(), this.map) < L - 0.4) continue;
          if (!nx || L < nx.L) nx = { q, L, s };
        }
        if (!nx) break; hit.push(nx.q); pts.push([nx.s.x, nx.s.y + 1.2, nx.s.z]);
      }
      for (const q of hit) { this.damage(p, q, E.dmg, 'body', 'e'); this.slow(q, E.slowS); }
      fx.pts = pts.map((a) => a.map((v) => +v.toFixed(2)));
    } else if (th === 'warden') { // Rime Field: a frost patch on the floor
      const c = this.aimPoint(p, m, E.range); if (!c) return false;
      this.fields.push({ owner: p, team: p.team, kind: 'rime', x: c.x, z: c.z, until: now + E.s * 1000, every: E.tick * 1000, next: now, r: E.r, slowS: E.slowS, slot: 'e' });
      fx.p = [c.x, 0, c.z]; fx.s = E.s; fx.r = E.r;
    } else if (th === 'mender') { // Tidal Wave: a wall of water surges forward and crashes over everything in its path (see tickWaves)
      const dd = this.dir(m.d); if (!dd) return false;
      const h = Math.hypot(dd[0], dd[2]) || 1, f2 = [dd[0] / h, 0, dd[2] / h];
      this.waves.push({ owner: p, x: me.x + f2[0] * 1.5, z: me.z + f2[2] * 1.5, d: f2, left: E.range, hit: new Set() });
      fx.o = [+me.x.toFixed(2), +me.y.toFixed(2), +me.z.toFixed(2)]; fx.d = f2.map((v) => +v.toFixed(3)); fx.speed = E.speed; fx.range = E.range;
    } else if (th === 'bulwark') { // Stone Skin: soaks a fixed amount for you and the allies near you
      fx.ids = [];
      for (const q of this.players()) {
        if (q.team !== p.team || !q.pv.alive) continue;
        const s = this.at(q.id, now); if (!s || dist2(s, me) > E.r * E.r) continue;
        q.pv.absorb = E.absorb; q.pv.absorbUntil = now + E.s * 1000; fx.ids.push(q.id);
      }
      fx.s = E.s; fx.r = E.r; fx.absorb = E.absorb;
    } else return false;
    p.pv.eAt = now;
    return true;
  }
  // Duel healing vials: 2 a round, H to drink; heals when the drink ends (hands busy and slowed meanwhile)
  drink(p) {
    const H = TUNE.heal, now = Date.now(), pv = p.pv;
    if (this.rules !== 'duel' || this.phase !== 'live' || !pv.alive || pv.heals <= 0 || now < pv.injectUntil || pv.hp >= this.hpMax) return;
    pv.heals--; pv.drinkUntil = now + H.drinkS * 1000; pv.injectUntil = pv.drinkUntil; this.slow(p, H.drinkS);
    this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'drink', theme: pv.theme }, p);
    this.broadcastState();
  }
  // ultimates that are gathering energy fire when the charge is done (a stun, a death or a new round breaks them)
  tickCharges(now) {
    for (const p of this.players()) {
      const fp = p.pv.fPending; if (!fp) continue;
      if (!p.pv.alive || (p.pv.stunUntil || 0) > now) { p.pv.fPending = null; if (p.pv.alive) p.pv.injectUntil = Math.min(p.pv.injectUntil, now); this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'fcancel' }); continue; }
      if (now < fp.at) continue;
      p.pv.fPending = null; p.pv.injectUntil = 0;
      this.skill(p, { ...fp.m, release: true });
    }
  }
  // Tidal Wave: a wide wall of water; enemies in it are shoved, hurt and slowed, allies healed; it spends itself at range or on a wall
  tickWaves(now, dtS) {
    const E = TUNE.e.mender;
    for (const w of this.waves) {
      const step = Math.min(E.speed * dtS, w.left), n = Math.max(1, Math.ceil(step / 0.5)); let done = false;
      for (let i = 0; i < n && !done; i++) {
        const sd = step / n, wt = rayWorld([w.x, 0.8, w.z], w.d, sd + 0.6, this.liveWalls(), this.map);
        if (wt < sd + 0.6 - 1e-3) { done = true; break; }
        w.x += w.d[0] * sd; w.z += w.d[2] * sd; w.left -= sd;
        for (const q of this.players()) {
          if (w.hit.has(q.id) || !q.pv.alive) continue;
          const s = this.at(q.id, now); if (!s || s.y > 2.5) continue;
          const dx = s.x - w.x, dz = s.z - w.z, along = dx * w.d[0] + dz * w.d[2], lat = Math.abs(dx * w.d[2] - dz * w.d[0]);
          if (Math.abs(along) > 1.2 || lat > E.half) continue;
          if (q.team === w.owner.team) { w.hit.add(q.id); this.heal(q, E.heal); continue; }
          if (now < (q.pv.protUntil || 0)) continue;
          w.hit.add(q.id);
          this.damage(w.owner, q, E.dmg, 'body', 'e'); this.slow(q, E.slowS);
          q.pv.pullAt = now; q.pv.pullD = E.push; this.io.send(q.ws, { t: 'pvpull', x: w.d[0], z: w.d[2], d: E.push });
          this.io.broadcast(this.room, { t: 'pvfx', from: w.owner.id, a: 'wavehit', theme: 'mender', p: [+s.x.toFixed(2), +s.y.toFixed(2), +s.z.toFixed(2)] });
        }
      }
      if (w.left <= 0.01) done = true;
      if (done) this.io.broadcast(this.room, { t: 'pvfx', from: w.owner.id, a: 'waveend', theme: 'mender', p: [+w.x.toFixed(2), 0, +w.z.toFixed(2)] });
      w.dead = done;
    }
    this.waves = this.waves.filter((w) => !w.dead);
  }
  // Avalanche: roll the snowballs along the ground, shove and chill what they hit
  tickBalls(now, dtS) {
    const F = TUNE.f.warden;
    for (const b of this.balls) {
      const step = Math.min(F.speed * dtS, b.left), n = Math.max(1, Math.ceil(step / 0.5)); let done = false;
      for (let i = 0; i < n && !done; i++) {
        const sd = step / n, wt = rayWorld([b.x, 0.9, b.z], b.d, sd + 0.9, this.liveWalls(), this.map);
        if (wt < sd + 0.9 - 1e-3) { done = true; this.io.broadcast(this.room, { t: 'pvfx', from: b.owner.id, a: 'ballend', theme: 'warden', p: [+b.x.toFixed(2), 0, +b.z.toFixed(2)] }); break; }
        b.x += b.d[0] * sd; b.z += b.d[2] * sd; b.left -= sd;
        for (const q of this.players()) {
          if (q.team === b.owner.team || !q.pv.alive || b.hit.has(q.id) || now < (q.pv.protUntil || 0)) continue;
          const s = this.at(q.id, now); if (!s || s.y > 2.2) continue;
          const dist = Math.hypot(s.x - b.x, s.z - b.z); if (dist > F.r) continue;
          b.hit.add(q.id);
          const lat = Math.abs((s.x - b.x) * b.d[2] - (s.z - b.z) * b.d[0]), core = lat <= F.coreR, push = core ? F.push : F.sidePush;
          this.damage(b.owner, q, core ? F.dmg : F.sideDmg, 'body', 'f'); this.slow(q, core ? F.slowS : F.sideSlowS);
          q.pv.pullAt = now; q.pv.pullD = push; this.io.send(q.ws, { t: 'pvpull', x: b.d[0], z: b.d[2], d: push });
          if (core) { done = true; this.io.broadcast(this.room, { t: 'pvfx', from: b.owner.id, a: 'ballend', theme: 'warden', p: [+b.x.toFixed(2), 0, +b.z.toFixed(2)] }); break; }
        }
      }
      if (b.left <= 0.01 && !done) { done = true; this.io.broadcast(this.room, { t: 'pvfx', from: b.owner.id, a: 'ballend', theme: 'warden', p: [+b.x.toFixed(2), 0, +b.z.toFixed(2)] }); }
      b.dead = done;
    }
    this.balls = this.balls.filter((b) => !b.dead);
  }
  // Maelstrom: fly the spheres, trap what they hit, run the whirlpools
  tickOrbs(now, dtS) {
    const F = TUNE.f.mender;
    for (const b of this.orbs) {
      let step = Math.min(F.speed * dtS, b.left), n = Math.max(1, Math.ceil(step / 0.5)), done = false;
      for (let i = 0; i < n && !done; i++) {
        const sd = step / n, wt = rayWorld([b.x, b.y, b.z], b.d, sd, this.liveWalls(), this.map);
        if (wt < sd - 1e-3) { done = true; this.io.broadcast(this.room, { t: 'pvfx', from: b.owner.id, a: 'orbend', theme: 'mender', p: [b.x + b.d[0] * wt, b.y + b.d[1] * wt, b.z + b.d[2] * wt].map((v) => +v.toFixed(2)) }); break; }
        b.x += b.d[0] * sd; b.y += b.d[1] * sd; b.z += b.d[2] * sd; b.left -= sd;
        for (const q of this.players()) {
          if (q.team === b.owner.team || !q.pv.alive || q.pv.trap || now < (q.pv.protUntil || 0)) continue;
          const s = this.at(q.id, now); if (!s) continue;
          if (Math.hypot(s.x - b.x, s.y + 1.1 - b.y, s.z - b.z) > F.r) continue;
          q.pv.trap = { owner: b.owner, until: now + F.trapS * 1000, next: now + F.tick * 1000 }; q.pv.injectUntil = q.pv.trap.until; q.pv.protUntil = 0;
          this.io.send(q.ws, { t: 'pvtrap', s: F.trapS, h: F.lift });
          this.io.broadcast(this.room, { t: 'pvfx', from: b.owner.id, a: 'orbhit', theme: 'mender', to: q.id, s: F.trapS });
          done = true; break;
        }
      }
      if (b.left <= 0.01 && !done) { done = true; this.io.broadcast(this.room, { t: 'pvfx', from: b.owner.id, a: 'orbend', theme: 'mender', p: [b.x, b.y, b.z].map((v) => +v.toFixed(2)) }); }
      b.dead = done;
    }
    this.orbs = this.orbs.filter((b) => !b.dead);
    for (const q of this.players()) {
      const T = q.pv.trap; if (!T) continue;
      if (!q.pv.alive) { q.pv.trap = null; continue; }
      while (T.next <= now && T.next <= T.until) { T.next += F.tick * 1000; this.damage(T.owner, q, F.dot, 'body', 'f'); if (!q.pv.alive) break; }
      if (now >= T.until) { q.pv.trap = null; if (q.pv.alive) this.damage(T.owner, q, F.drop, 'body', 'f'); }
    }
  }
  // Solar Lance beam: runs every server tick while a Vanguard's lance is out
  tickLance(now, dtS) {
    const F = TUNE.f.vanguard;
    for (const p of this.players()) {
      const L = p.pv.lance; if (!L) continue;
      const stop = (why) => { p.pv.lance = null; p.pv.injectUntil = Math.min(p.pv.injectUntil, now); this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'lanceoff', theme: 'vanguard', why }); };
      if (!p.pv.alive) { stop('dead'); continue; }
      if (now >= L.endAt) { stop('end'); continue; }
      if (now < L.chargeUntil) continue;
      // steer: turn toward the aim at most F.turn rad/s
      const dot = Math.max(-1, Math.min(1, L.dir[0] * L.want[0] + L.dir[1] * L.want[1] + L.dir[2] * L.want[2])), ang = Math.acos(dot), mx = F.turn * dtS;
      if (ang <= mx) L.dir = L.want.slice(); else { const k = mx / ang, v = L.dir.map((c, i) => c + (L.want[i] - c) * k), l = Math.hypot(...v) || 1; L.dir = v.map((c) => c / l); }
      if (now < L.next) continue;
      L.next = now + F.tick * 1000;
      const me = this.at(p.id, now); if (!me) continue;
      const o = [me.x, me.y + 1.5, me.z], d = L.dir, wallT = rayWorld(o, d, F.range, this.liveWalls(), this.map);
      this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'lancebeam', theme: 'vanguard', d: d.map((v) => +v.toFixed(3)), len: +wallT.toFixed(1) });
      for (const q of this.players()) {
        if (q.team === p.team || !q.pv.alive) continue;
        const s = this.at(q.id, now); if (!s) continue;
        const v = [s.x - o[0], s.y + 1.1 - o[1], s.z - o[2]], t = v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
        if (t < 0 || t > wallT) continue;
        const px = v[0] - d[0] * t, py = v[1] - d[1] * t, pz = v[2] - d[2] * t;
        if (Math.hypot(px, py, pz) < F.r + 0.3) this.damage(p, q, F.dmg, 'body', 'f');
      }
    }
  }
  tickFields(now) {
    this.lanceT = this.lanceT || now; const dtL = Math.min(0.25, (now - this.lanceT) / 1000); this.lanceT = now; this.tickLance(now, dtL); this.tickOrbs(now, dtL); this.tickBalls(now, dtL); this.tickWaves(now, dtL); this.tickCharges(now);
    if (this.rules === 'duel') for (const p of this.players()) { const pv = p.pv; if (pv.drinkUntil && now >= pv.drinkUntil) { pv.drinkUntil = 0; if (pv.alive) this.heal(p, TUNE.heal.heal); } }
    for (const f of this.fields) {
      if (f.kind === 'trail' && now < f.until - (TUNE.q.vanguard.trailS - 0.35) * 1000) { const s = this.at(f.owner.id, now); if (s) f.pts.push({ x: s.x, y: s.y, z: s.z }); }
      if (now < f.next || now > f.until) continue;
      f.next = now + f.every;
      if (f.kind === 'trail') {
        for (const q of this.players()) {
          if (q.team === f.team || !q.pv.alive) continue;
          const s = this.at(q.id, now); if (s && f.pts.some((pt) => dist2(s, pt) < f.r * f.r)) this.damage(f.owner, q, f.dmg, 'burn', f.slot);
        }
      } else if (f.kind === 'tempest') this.area(f.owner, { x: f.x, y: 0, z: f.z }, f.r, f.dmg, f.dmg, f.slot, null, { ground: true, slowS: f.slowS, stunS: f.stunS, stunned: f.stunned });
      else if (f.kind === 'spire') {
        const Q = TUNE.q.bulwark, c = { x: f.x, y: 0, z: f.z };
        this.area(f.owner, c, Q.r, Q.dmg, Q.minDmg, 'q', null, { ground: true, slowS: Q.slowS, noCover: true, knock: Q.knock });
      } else if (f.kind === 'rime') {
        for (const q of this.players()) { if (q.team === f.team || !q.pv.alive) continue; const s = this.at(q.id, now); if (s && dist2(s, f) < f.r * f.r) this.slow(q, f.slowS); }
      } else if (f.kind === 'rain') {
        for (const q of this.players()) {
          const s = this.at(q.id, now); if (!s || dist2(s, f) > f.r * f.r) continue;
          if (q.team === f.team) this.heal(q, f.regen); else if (q.pv.alive) this.slow(q, f.slowS);
        }
      }
    }
    const ME = TUNE.e.vanguard;
    for (const mn of this.mines) {
      if (mn.until <= now) { this.io.broadcast(this.room, { t: 'pvfx', a: 'e', theme: 'vanguard', off: mn.id }); mn.dead = true; continue; }
      if (now < mn.armAt) continue;
      const trig = this.players().some((q) => { if (q.team === mn.team || !q.pv.alive) return false; const s = this.at(q.id, now); return s && dist2(s, mn) < ME.trigR * ME.trigR && s.y < 2.5; });
      if (!trig) continue;
      mn.dead = true; this.area(mn.owner, { x: mn.x, y: 0, z: mn.z }, ME.r, ME.dmg, ME.minDmg, 'e', null, { ground: true });
      this.io.broadcast(this.room, { t: 'pvfx', a: 'e', theme: 'vanguard', off: mn.id, boom: [mn.x, 0, mn.z] });
    }
    this.mines = this.mines.filter((x) => !x.dead);
    this.fields = this.fields.filter((f) => f.until > now);
    this.walls = this.walls.filter((w) => w.until > now);
    this.beacons = this.beacons.filter((b) => b.until > now);
  }
  // gameplay 59: everyone is protected for the first 2 s of a round (or until they attack)
  protect(now) { for (const p of this.players()) p.pv.protUntil = now + (TUNE.spawnProtS ?? 2) * 1000; }
  damage(from, to, dmg, part, slot = 'lmb') {
    if (!to.pv.alive) return;
    if (from !== to && Date.now() < (to.pv.protUntil || 0)) { this.io.send(from.ws, { t: 'pvh', from: from.id, to: to.id, dmg: 0, part, hp: Math.round(to.pv.hp), kill: false, slot, theme: from.pv.theme, prot: true }); return; }
    if (to.pv.trap && from !== to && slot !== 'f' && Date.now() < to.pv.trap.until) { // inside a whirlpool only the whirlpool hurts
      this.io.send(from.ws, { t: 'pvh', from: from.id, to: to.id, dmg: 0, part, hp: Math.round(to.pv.hp), kill: false, slot, theme: from.pv.theme, prot: true }); return;
    }
    const marked = this.revealedFor(from.team).includes(to.id);
    if (marked) dmg *= TUNE.q.conductor.mark;
    if (to.pv.absorb > 0) { // Stone Skin soaks a fixed amount, then ends
      if (Date.now() < to.pv.absorbUntil) { const a = Math.min(to.pv.absorb, dmg); to.pv.absorb -= a; dmg -= a; } else to.pv.absorb = 0;
    }
    const Lc = to.pv.lance; // Solar Lance charge is broken by enough damage
    if (Lc && Date.now() < Lc.chargeUntil && from !== to) { Lc.hit += dmg; if (Lc.hit >= TUNE.f.vanguard.interruptDmg) { to.pv.lance = null; to.pv.injectUntil = 0; to.pv.slowUntil = 0; this.io.broadcast(this.room, { t: 'pvfx', from: to.id, a: 'lanceoff', theme: 'vanguard', why: 'hit' }); } }
    to.pv.hp -= dmg;
    const real = Math.min(dmg, dmg + to.pv.hp);
    if (from !== to) { to.pv.hitBy.add(from); from.pv.dmg = (from.pv.dmg || 0) + real; if (part === 'head') { from.pv.heads++; from.pv.hsBest = Math.max(from.pv.hsBest, ++from.pv.hsR); } }
    if (real > 0) to.pv.hurtR = true;
    const tm = this.tm, ts = () => +((Date.now() - (this.liveAt || Date.now())) / 1000).toFixed(1); // gameplay 68
    if (tm && from !== to && real > 0 && tm.contact == null) tm.contact = ts();
    // gameplay 59: what hit me this life, for the death recap
    const T = to.pv.taken || (to.pv.taken = new Map()), e = T.get(from.id) || { dmg: 0, hits: 0, heads: 0, slots: {} };
    e.dmg += real; e.hits++; if (part === 'head') e.heads++; e.slots[slot] = (e.slots[slot] || 0) + real; T.set(from.id, e);
    const kill = to.pv.hp <= 0;
    if (kill && tm) { const c = slot === 'ring' ? 'ring' : from === to ? 'self' : 'kill'; tm[c]++; if (tm.firstDeath == null) tm.firstDeath = ts(); if (c === 'kill' && tm.firstKill == null) tm.firstKill = ts(); }
    if (kill) {
      to.pv.hp = 0; to.pv.alive = false; to.pv.d++;
      if (from !== to) { from.pv.k++; from.pv.kR++; from.pv.ult = Math.min(this.ultCost, from.pv.ult + TUNE.ult.perKill);
        const now = Date.now(), a = this.at(from.id, now), b = this.at(to.id, now); if (a && b && Math.hypot(a.x - b.x, a.z - b.z) >= LONG_SHOT_M) from.pv.longK++; }
      for (const a of to.pv.hitBy) if (a !== from && a.team !== to.team) a.pv.a++;
      if (this.rules === 'lastdose') {
        if (from !== to && from.pv.alive) { // the kill reward ("killing for blood"): a burst of Life, Mana Deviation cut, and a short pause of the drain
          const L = TUNE.lastdose; from.pv.immuneUntil = Date.now() + L.killImmunityS * 1000 / this.speed; from.pv.rate = Math.min(0, from.pv.rate);
          from.pv.karma = Math.max(0, from.pv.karma * (1 - (L.killDevCut ?? 0.6)) - (L.killDevFlat ?? 0)); this.heal(from, L.killHeal ?? 50); from.pv.hpSent = 0;
        }
        to.pv.deathSerums = to.pv.serums; // for the recap (the vials drop next)
        this.dropVials(to);
      }
    }
    this.io.broadcast(this.room, { t: 'pvh', from: from.id, to: to.id, dmg: Math.round(dmg), part, hp: Math.round(to.pv.hp), kill, slot, theme: from.pv.theme, head: part === 'head', ...(STATS_AT ? { at: Date.now() } : {}) });
    if (kill) { this.recap(to, from, slot, part); this.broadcastState(); this.checkRound(); }
  }
  // gameplay 59: death recap for the one who died: who did it, with what, their Life left, my Karma at death, and
  // everyone who hurt me this life ({ cause: 'kill' | 'self' | 'karma' })
  recap(to, from, slot, part) {
    const now = Date.now(), a = from && this.at(from.id, now), b = this.at(to.id, now);
    const log = [...(to.pv.taken || new Map())].map(([id, e]) => { const q = this.room.players.get(id); const top = Object.entries(e.slots).sort((x, y) => y[1] - x[1])[0];
      return { id, name: q?.name || '?', theme: q?.pv?.theme || null, dmg: Math.round(e.dmg), hits: e.hits, heads: e.heads, slot: top ? top[0] : null }; }).sort((x, y) => y.dmg - x.dmg);
    const cause = !from ? 'karma' : slot === 'ring' ? 'ring' : from === to ? 'self' : 'kill'; // gameplay 66: the Duel ring
    this.io.send(to.ws, { t: 'pvrecap', cause, slot: slot || null, part: part || null, round: this.round,
      killer: cause === 'kill' ? { id: from.id, name: from.name, theme: from.pv.theme, hp: Math.max(0, Math.round(from.pv.hp)), max: this.hpMax, alive: from.pv.alive, dist: a && b ? +Math.hypot(a.x - b.x, a.z - b.z).toFixed(1) : null } : null,
      karma: this.rules === 'lastdose' ? Math.round(to.pv.karma) : null, serums: this.rules === 'lastdose' ? to.pv.deathSerums ?? to.pv.serums : null, log });
  }

  // ---------- Duel closing ring (gameplay 66) ----------
  // 1v1 rounds stalled (55-60% of bot duels hit the 100 s cap circling a pillar). From startS the safe circle round the map
  // centre shrinks from the corners to r1 by endS; outside it you lose Life (dps0 -> dps1). Ring damage is self-inflicted:
  // no kill credit, no kill ult charge for the opponent (they may get an assist if they hurt you). Telegraphed telegraphS early.
  ringR(t) {
    const R = TUNE.duelRing, r0 = Math.hypot(this.map.size[0], this.map.size[1]) / 2 + 1;
    if (!R || t < R.startS) return 999;
    const r1 = R.r1Map?.[this.map.id] ?? R.r1; // crucible: a tighter end circle round its centre pillar (bots circled it at 4.5 m)
    return r0 + (r1 - r0) * Math.min(1, (t - R.startS) / (R.endS - R.startS));
  }
  ringState(now) {
    const R = TUNE.duelRing; if (!R || this.phase !== 'live' || !this.liveAt) return null;
    const t = (now - this.liveAt) / 1000, r = this.ringR(t);
    return { r: +Math.min(999, r).toFixed(2), in: +Math.max(0, R.startS - t).toFixed(1), end: +Math.max(0, R.endS - t).toFixed(1), r1: R.r1Map?.[this.map.id] ?? R.r1 };
  }
  tickRing(now) {
    const R = TUNE.duelRing; if (!R || !this.liveAt) return;
    const t = (now - this.liveAt) / 1000;
    if (this.ringWarn !== this.round && t >= R.startS - R.telegraphS) { this.ringWarn = this.round; this.io.broadcast(this.room, { t: 'pvfx', a: 'ring', in: Math.max(0, Math.round(R.startS - t)) }); this.broadcastState(); }
    if (this.ringGo !== this.round && t >= R.startS) { this.ringGo = this.round; this.io.broadcast(this.room, { t: 'pvfx', a: 'ring', in: 0 }); this.broadcastState(); }
    if (t < R.startS || now - (this.ringT || 0) < R.tickS * 1000) return;
    const dt = this.ringT && now - this.ringT < 1000 ? (now - this.ringT) / 1000 : R.tickS; this.ringT = now;
    const r = this.ringR(t), dps = R.dps0 + (R.dps1 - R.dps0) * Math.min(1, (t - R.startS) / (R.endS - R.startS));
    for (const p of this.players()) {
      if (!p.pv.alive || this.phase !== 'live') continue;
      const q = this.at(p.id, now); if (!q || Math.hypot(q.x, q.z) <= r) continue;
      this.damage(p, p, dps * dt, 'body', 'ring');
    }
  }

  // ---------- Last Dose (gameplay 49) ----------
  initLD() {
    const LD = TUNE.lastdose, m = this.map;
    this.speed = Number(process.env.PVP_LD_SPEED) || 1; // tests: run the round clock faster
    this.vials = []; this.vialN = 0;
    this.r0 = Math.hypot(m.size[0], m.size[1]) / 2 + 2; // first safe ring covers the whole arena
    // the sapling stands at the map centre (mirrored spawns make that the fair point); on a centre pillar it grows on top
    const top = m.boxes.filter((b) => b[0] < 0.5 && b[3] > -0.5 && b[2] < 0.5 && b[5] > -0.5).reduce((y, b) => Math.max(y, b[4]), 0);
    const tp = m.tree || [0, 0]; // a map can put the Tree elsewhere (the practice range's garden)
    this.tree = { x: tp[0], y: m.tree ? 0 : top, z: tp[1], r: LD.treeR, holder: null };
  }
  // round clock in Last Dose seconds (PVP_LD_SPEED scales it for tests)
  ldClock(now) { return this.liveAt ? ((now - this.liveAt) / 1000) * this.speed / (this.tideK || 1) : 0; } // 2v2: tide x0.8 (sooner)
  // safe radius around the centre at round time t, and the next ring move { at, r }
  tideAt(t) {
    const LD = TUNE.lastdose, N = LD.tideSteps, span = (LD.tideEndS - LD.tideStartS) / N, R = (i) => (i <= 0 ? this.r0 : this.r0 + (LD.treeR - this.r0) * Math.min(1, i / N));
    if (this.tideOn === false) return { r: 999, next: null, nextR: 999 }; // host setting: no Karma Tide
    if (t >= LD.fullTideS) return { r: 0, next: null, nextR: 0 };
    let r = R(0), next = null, nextR = 0;
    for (let i = 0; i < N; i++) {
      const s = LD.tideStartS + i * span;
      if (t < s) { next = s; nextR = R(i + 1); break; }
      r = R(i) + (R(i + 1) - R(i)) * Math.min(1, (t - s) / LD.shrinkS);
    }
    if (next == null) { next = LD.fullTideS; nextR = 0; }
    return { r, next, nextR };
  }
  inject(p) {
    const LD = TUNE.lastdose, now = Date.now();
    if (this.rules !== 'lastdose' || this.phase !== 'live' || !p.pv.alive || p.pv.serums <= 0 || now < p.pv.injectUntil) return;
    p.pv.injectUntil = now + LD.injectS * 1000; p.pv.injecting = true;
    this.slow(p, LD.injectS);
    this.io.broadcast(this.room, { t: 'pvfx', from: p.id, a: 'inject' }, p);
    this.broadcastState();
  }
  dropVials(p) {
    const s = this.at(p.id, Date.now()) || p.pv.good; if (!s || p.pv.serums <= 0) return;
    for (let i = 0; i < p.pv.serums; i++) { const a = (i / p.pv.serums) * Math.PI * 2; this.vials.push({ id: ++this.vialN, x: +(s.x + Math.cos(a) * 0.6).toFixed(2), y: +(s.y || 0).toFixed(2), z: +(s.z + Math.sin(a) * 0.6).toFixed(2) }); }
    p.pv.serums = 0;
  }
  turn(p) {
    p.pv.deathSerums = p.pv.serums;
    p.pv.turned = true; p.pv.alive = false; p.pv.hp = 0; p.pv.turnedN++; p.pv.d++;
    if (this.tm) { this.tm.turn++; if (this.tm.firstDeath == null) this.tm.firstDeath = +((Date.now() - this.liveAt) / 1000).toFixed(1); } // gameplay 68
    this.dropVials(p);
    this.io.broadcast(this.room, { t: 'pvturn', id: p.id });
    this.recap(p, null, null, null);
  }
  tickLD(now) {
    const LD = TUNE.lastdose, dt = Math.min(0.25, ((now - (this.ldT || now)) / 1000)) * this.speed; this.ldT = now;
    const t = this.ldClock(now), tide = this.tideAt(t), tr = this.tree, withered = this.tideOn !== false && t >= LD.fullTideS;
    let changed = false;
    if (this.tm && tide.r < 999) this.tm.tide = true; // gameplay 68: the Karma Tide started moving this round
    // who holds the sapling: one team alone inside cleanses; both = contested
    const inside = { A: 0, B: 0 }, pos = new Map();
    for (const p of this.players()) {
      if (!p.pv.alive) continue;
      const s = this.at(p.id, now); if (!s) continue; pos.set(p, s);
      if (!withered && Math.hypot(s.x - tr.x, s.z - tr.z) < tr.r) inside[p.team]++;
    }
    const holder = inside.A && inside.B ? 'contested' : inside.A ? 'A' : inside.B ? 'B' : null;
    if (holder !== tr.holder) { tr.holder = holder; changed = true; }
    // gameplay 67: early claim. The first time each team holds the Tree alone in the first claimS seconds of a round, the
    // claimers standing in it get +claimUlt ult point. Once per team per round (the Tree's cleanse is its own reward after that).
    if ((holder === 'A' || holder === 'B') && t <= (LD.claimS ?? 0) && !(this.claimed ||= {})[holder]) {
      this.claimed[holder] = true; const who = []; this.tm?.claims.push(this.side(holder));
      for (const [p, s] of pos) if (p.team === holder && Math.hypot(s.x - tr.x, s.z - tr.z) < tr.r) { p.pv.ult = Math.min(this.ultCost, p.pv.ult + (LD.claimUlt ?? 1)); who.push(p.id); }
      this.io.broadcast(this.room, { t: 'pvfx', a: 'claim', team: holder, ids: who }); changed = true;
    }
    const turning = [];
    for (const [p, s] of pos) {
      const pv = p.pv, dc = Math.hypot(s.x - tr.x, s.z - tr.z), inTree = !withered && dc < tr.r;
      // serum inject finishing
      if (pv.injecting && now >= pv.injectUntil) { pv.injecting = false; pv.serums--; pv.karma = Math.max(0, pv.karma - LD.serumHeal); if (this.tm) this.tm.serums++; if (LD.serumLife) this.heal(p, LD.serumLife); changed = true; } // 59b: a serum can also restore Life
      // vials on the floor: walk over one to take it (carry cap)
      for (let i = this.vials.length - 1; i >= 0 && pv.serums < LD.serumMax; i--) {
        const v = this.vials[i]; if ((v.x - s.x) ** 2 + (v.z - s.z) ** 2 > LD.vialR ** 2) continue;
        this.vials.splice(i, 1); pv.serums++; pv.serumsTaken++; changed = true;
        this.io.send(p.ws, { t: 'pvfx', from: p.id, a: 'vial' });
      }
      const inTide = !inTree && dc > tide.r;
      if (inTide !== pv.inTide) { pv.inTide = inTide; changed = true; }
      let rate = LD.karmaRate * (this.karmaK || 1) + (inTide ? LD.tideRate : 0);
      if (inTree && holder === p.team) {
        rate = -LD.treeCleanse; pv.treeS += dt; // gameplay 60: Tree hold time (game seconds) for XP
        pv.healAcc += LD.treeHeal * dt;
        if (pv.healAcc >= 2) { const h = Math.floor(pv.healAcc); pv.healAcc -= h; this.heal(p, h); }
      }
      if (now < pv.immuneUntil) rate = Math.min(0, rate); // kill immunity: frozen (the Tree still cleanses)
      if (rate !== pv.rate) { pv.rate = rate; changed = true; }
      pv.karma = Math.max(0, Math.min(100, pv.karma + rate * dt)); if (pv.karma > pv.kPeak) pv.kPeak = pv.karma;
      // Mana Deviation drains Life, faster the higher it is. Paused by a fresh kill and while the Tree cleanses you.
      if (!(now < pv.immuneUntil) && !(inTree && holder === p.team) && pv.alive) {
        const dev = pv.karma / 100; pv.hp -= (LD.drainMin + (LD.drainMax - LD.drainMin) * Math.pow(dev, LD.drainPow || 1.5)) * dt;
        const r = Math.max(0, Math.round(pv.hp));
        if (pv.hp <= 0) turning.push(p);
        else if (r !== pv.hpSentV && now - (pv.hpSent || 0) > 400) { pv.hpSentV = r; pv.hpSent = now; this.io.broadcast(this.room, { t: 'pvhp', id: p.id, hp: r }); }
      }
    }
    for (const p of turning) this.turn(p); // all in the same tick, so a simultaneous last turn is a draw
    if (turning.length) { this.broadcastState(); this.checkRound(); return; }
    // telegraph each ring move 10 s ahead
    const tg = tide.next != null ? tide.next - t : null;
    if (tg != null && tg <= LD.telegraphS && this.tgFor !== tide.next) { this.tgFor = tide.next; this.io.broadcast(this.room, { t: 'pvfx', a: 'tide', in: Math.round(tg), r: +tide.nextR.toFixed(1), full: tide.nextR === 0 }); changed = true; }
    if (changed) this.broadcastState();
  }
  ldState(viewer, now) {
    const LD = TUNE.lastdose, t = this.ldClock(now), tide = this.liveAt && this.phase !== 'pick' ? this.tideAt(t) : { r: 999, next: LD.tideStartS, nextR: this.r0 };
    const pv = viewer?.pv, st = {
      rules: 'lastdose', roundTime: LD.roundS, serumMax: LD.serumMax, immuneMax: LD.killImmunityS, injectMax: LD.injectS,
      tide: { r: +Math.min(999, tide.r).toFixed(2), next: tide.next != null ? +Math.max(0, (tide.next - t) * (this.tideK || 1)).toFixed(1) : null, nextR: +Math.min(999, tide.nextR).toFixed(1), t: +t.toFixed(1), speed: this.speed },
      tree: this.tree, vials: this.vials,
      claim: { left: +Math.max(0, (LD.claimS ?? 0) - t).toFixed(1), A: !!this.claimed?.A, B: !!this.claimed?.B, ult: LD.claimUlt ?? 1 }, // gameplay 67
      stats: this.players().map((p) => ({ id: p.id, name: p.name, team: p.team, k: p.pv.k, a: p.pv.a, d: p.pv.d, serumsTaken: p.pv.serumsTaken, turned: p.pv.turnedN, dmg: Math.round(p.pv.dmg || 0) })),
    };
    if (st.stats.length) st.mvp = st.stats.slice().sort((a, b) => b.k - a.k || b.dmg - a.dmg)[0].id;
    if (pv) Object.assign(st, { karma: +pv.karma.toFixed(1), karmaRate: pv.rate, drain: now < pv.immuneUntil || (pv.rate < 0 && pv.hp > 0 && false) ? 0 : +(LD.drainMin + (LD.drainMax - LD.drainMin) * Math.pow(pv.karma / 100, LD.drainPow || 1.5)).toFixed(1), serums: pv.serums, immuneT: +Math.max(0, ((pv.immuneUntil - now) / 1000) * this.speed).toFixed(1), injectT: +Math.max(0, (pv.injectUntil - now) / 1000).toFixed(2), inTide: pv.inTide, turned: pv.turned });
    return st;
  }
  // gameplay 60: per-round challenge stats (winners: rounds won, Last Breath = won after 90+ Karma, Ghost = won
  // untouched and alive; anyone: Clean Sweep = took down the whole enemy team, at least 2); comeback = was 0-2 down
  roundStats(team) {
    const ps = this.players();
    for (const p of ps) {
      const pv = p.pv, foes = ps.filter((q) => q.team !== p.team).length;
      if (foes >= 2 && pv.kR >= foes) pv.sweeps++;
      if (!team || p.team !== team) continue;
      pv.roundsWon++;
      if (this.rules === 'lastdose' && pv.kPeak >= 90) pv.lastBreath++;
      if (pv.alive && !pv.hurtR) pv.ghost++;
    }
    if (!this.duelrot) for (const t of ['A', 'B']) if (this.score[t] === 0 && this.score[other(t)] >= 2) this.trailed[t] = true;
  }
  // gameplay 60: the end-of-match summary each player turns into local XP (src/pvp/progress.js). Only players who
  // played a round get one; a match that never started (forfeit in the pick phase) gives nothing.
  sendSummaries(leaver) {
    if (this.summed || this.round < 1) return; this.summed = true;
    const all = [...this.room.players.values()].filter((p) => p.pv && p.team && p !== leaver);
    const top = this.players().slice().sort((a, b) => b.pv.k - a.pv.k || (b.pv.dmg || 0) - (a.pv.dmg || 0))[0];
    for (const p of all) {
      const pv = p.pv; if (!pv.roundsPlayed) continue;
      const won = this.duelrot ? p.id === this.winnerId : !!this.winner && p.team === this.winner;
      this.io.send(p.ws, { t: 'pvsum', mode: this.mode, rules: this.duelrot ? 'duelrot' : this.rules, won, draw: !this.winner, forfeit: this.lastRound?.why === 'forfeit',
        rounds: this.round, played: pv.roundsPlayed, roundsWon: pv.roundsWon, score: { ...this.score }, team: p.team,
        k: pv.k, a: pv.a, d: pv.d, dmg: Math.round(pv.dmg || 0), heads: pv.heads, hsBest: pv.hsBest, longK: pv.longK, sweeps: pv.sweeps,
        serums: pv.serumsTaken || 0, treeS: Math.floor(pv.treeS), lastBreath: pv.lastBreath, ghost: pv.ghost, turned: pv.turnedN || 0,
        comeback: won && !!this.trailed[p.team], mvp: top === p });
    }
  }
  checkRound() {
    if (this.phase !== 'live') return;
    const alive = (t) => this.players().some((p) => p.team === t && p.pv.alive);
    if (!alive('A') || !alive('B')) this.endRound(alive('A') ? 'A' : alive('B') ? 'B' : null, alive('A') || alive('B') ? 'elim' : 'draw'); // both gone at once: draw
  }
  endRound(team, why) {
    if (team) this.score[team]++;
    // gameplay 68: one playtest row per round for the host's local matches.csv (index.js writes it; the range has no io.round)
    if (this.tm && this.io.round) { try {
      const tm = this.tm, ps = this.players(), th = (side) => ps.filter((p) => this.side(p.team) === side).map((p) => p.pv.theme || '?').sort().join('+');
      this.io.round(this, { mode: this.duelrot ? '1v1-rot' : this.mode, rules: this.rules, map: this.map.id, players: ps.length, round: this.round,
        length_s: +((Date.now() - (this.liveAt || Date.now())) / 1000).toFixed(1), first_contact_s: tm.contact, first_kill_s: tm.firstKill, first_death_s: tm.firstDeath,
        kills: tm.kill, ring_deaths: tm.ring, turns: tm.turn, self_deaths: tm.self, serums: tm.serums, claims: tm.claims.join('|'), tide: tm.tide ? 1 : 0,
        themes_A: th('A'), themes_B: th('B'), winner_side: team ? this.side(team) : '', why });
    } catch (e) { /* telemetry never breaks a match */ } this.tm = null; }
    this.lastRound = { team, why };
    this.roundStats(team);
    for (const p of this.players()) p.pv.ult = Math.min(this.ultCost, p.pv.ult + TUNE.ult.perRound);
    if (this.duelrot) { // winner stays: personal duel wins decide the match
      const w = team && this.players().find((p) => p.team === team);
      this.lastRound.winnerId = w ? w.id : null;
      if (w && ++w.duelWins >= this.win) { this.phase = 'over'; this.winner = team; this.winnerId = w.id; this.until = Date.now(); this.sendSummaries(); this.broadcastState(); this.io.over?.(this); return; }
    } else if (team && this.score[team] >= this.win) { this.phase = 'over'; this.winner = team; this.until = Date.now(); this.sendSummaries(); this.broadcastState(); this.io.over?.(this); return; }
    this.phase = 'end'; this.until = Date.now() + TUNE.endS * 1000; this.broadcastState();
  }
  // gameplay 58: rotation. Benched players swap in each round (nobody sits out two rounds in a row while others play on).
  // Duel rotation: the loser of the last duel sits out and the longest-benched player takes their side.
  rotate() {
    const bench = this.benchList().sort((a, b) => b.benched - a.benched || a.id - b.id); if (!bench.length) return;
    let out;
    if (this.duelrot) { const lr = this.lastRound; out = this.players().filter((p) => !lr || p.id !== lr.winnerId); if (lr && !lr.winnerId) out = out.slice(0, 1); }
    else out = this.players().sort((a, b) => b.played - a.played || b.id - a.id);
    for (const b of bench) {
      const o = out.shift(); if (!o) break;
      b.team = o.team; b.bench = false; b.benched = 0; o.bench = true; o.benched = 1; o.played = 0;
      this.reset(b, !b.pv);
      if (!b.pv.theme || !this.allowed(b, b.pv.theme)) b.pv.theme = o.pv.theme; // takes the seat's role if theirs is taken
      b.pv.locked = true;
      this.io.send(b.ws, { t: 'pvbench', on: false });
      this.io.send(o.ws, { t: 'pvbench', on: true });
    }
    for (const p of this.benchList()) p.benched++;
  }
  startRound() {
    this.round++;
    if (this.round > 1) this.rotate();
    for (const p of this.players()) { p.played++; p.pv.roundsPlayed++; }
    if (this.round === 1) { this.autoPick(); for (const p of this.benchList()) this.io.send(p.ws, { t: 'pvbench', on: true }); }
    // halftime: swap sides after win-1 rounds
    if (this.round === this.win && !this.swapped) this.swapped = true;
    this.walls = []; this.beacons = []; this.fields = []; this.mines = []; this.orbs = []; this.balls = []; this.waves = []; this.prisons = new Map(); this.vials = []; this.claimed = {}; // gameplay 67: claims are per round
    for (const p of this.players()) this.reset(p, false);
    const idx = { A: 0, B: 0 };
    for (const p of this.players()) {
      const side = this.side(p.team), list = this.map.spawns[side], sp = list[idx[side]++ % list.length];
      console.log(`[${this.room.code}] round ${this.round} spawn: ${p.name} team ${p.team} side ${side} at ${sp[0]},${sp[1]}`);
      p.pv.spawn = { x: sp[0], z: sp[1] }; p.pv.good = { t: Date.now(), x: sp[0], y: 0, z: sp[1] };
      this.hist.set(p.id, [{ t: Date.now(), x: sp[0], y: 0, z: sp[1] }]);
      this.io.send(p.ws, { t: 'pvspawn', x: sp[0], z: sp[1], yaw: sp[2], side, theme: p.pv.theme, max: this.hpMax });
    }
    this.phase = 'freeze'; this.until = Date.now() + TUNE.freezeS * 1000; this.broadcastState();
  }
  tick(now) {
    if (this.phase === 'over') return;
    if (this.phase === 'live') { this.tickFields(now); if (this.rules === 'lastdose') this.tickLD(now); else this.tickRing(now); }
    if (now >= this.until) {
      if (this.phase === 'pick') this.startRound();
      else if (this.phase === 'freeze') { this.phase = 'live'; this.liveAt = this.ldT = now; this.tm = { contact: null, firstKill: null, firstDeath: null, kill: 0, ring: 0, turn: 0, self: 0, serums: 0, claims: [], tide: false }; /* gameplay 68: playtest row */ this.protect(now); this.until = now + (this.rules === 'lastdose' ? TUNE.lastdose.roundS / this.speed : TUNE.roundS) * 1000; this.broadcastState(); }
      else if (this.phase === 'live' && this.rules === 'lastdose') {
        // time cap: more players standing wins, then the lower total Karma
        const up = (t) => this.players().filter((p) => p.team === t && p.pv.alive), ka = (t) => up(t).reduce((s, p) => s + p.pv.karma, 0);
        const a = up('A').length, b = up('B').length;
        this.endRound(a > b ? 'A' : b > a ? 'B' : ka('A') < ka('B') ? 'A' : ka('B') < ka('A') ? 'B' : null, 'time');
      } else if (this.phase === 'live') {
        // time out: the side with more health left takes it
        const hp = (t) => this.players().filter((p) => p.team === t && p.pv.alive).reduce((s, p) => s + p.pv.hp, 0);
        const a = hp('A'), b = hp('B');
        this.endRound(a > b ? 'A' : b > a ? 'B' : null, 'time');
      } else if (this.phase === 'end') this.startRound();
    }
    if (now - this.sentT > 500) this.broadcastState();
  }
  // gameplay 47: a dropped player is back: their match state, and their body where it stood if the round is on
  onRejoin(p) {
    this.io.send(p.ws, { t: 'pvp', s: this.state(p) });
    if ((this.phase === 'freeze' || this.phase === 'live') && p.pv?.alive) {
      const g = p.pv.good || p.pv.spawn || { x: 0, z: 0 };
      this.io.send(p.ws, { t: 'pvspawn', x: g.x, z: g.z, yaw: 0, side: this.side(p.team), theme: p.pv.theme, hp: Math.round(p.pv.hp), max: this.hpMax, rejoin: true });
    }
  }
  onLeave(p) {
    if (this.phase === 'over') { this.broadcastState(); return; }
    // a leaver's seat: a benched player takes it if there is one, else that side forfeits
    const sub = !p.bench && this.phase !== 'over' && this.benchList().find((q) => q !== p);
    if (sub) { sub.bench = false; sub.team = p.team; this.reset(sub, !sub.pv); if (!sub.pv.theme) sub.pv.theme = p.pv?.theme || 'vanguard'; sub.pv.locked = true; sub.pv.alive = false; this.io.send(sub.ws, { t: 'pvbench', on: false }); }
    p.bench = false;
    for (const t of ['A', 'B']) if (this.phase !== 'over' && !this.players().some((q) => q !== p && q.team === t)) { this.phase = 'over'; this.winner = other(t); this.lastRound = { team: other(t), why: 'forfeit' }; this.sendSummaries(p); this.io.over?.(this); }
    if (p.pv) p.pv.alive = false;
    this.broadcastState();
    this.checkRound();
  }
}

module.exports = { Match, SIZE, MAPS, mapsFor, _test: { rayBox, raySphere, rayCapsule, hitPlayer, rayWorld, rayOBox } };
