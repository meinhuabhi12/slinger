// Server-side bots: fill empty seats in Duel (1v1) and Last Dose (2v2 / 3v3 / 5v5), or play a "vs bots" match.
// A bot is a normal room player (p.isBot, a stub socket) driven by step(): it reads the Match directly and acts through
// the same messages a client sends (state, shot, blast, skill, inject, pick, rematch), so every rule, hit test and
// movement check applies to it exactly as to a human. Logic follows tools/tests/pvp-bot.mjs (the balance bot):
// grid path-finding over the map boxes (mirrored frame, so both spawn sides route alike), push to the Tree, stay in the
// Tide, fight what it can see, Q/E/F when they make sense, inject Mana Deviation when safe, pick up vials.
// BOTS=off disables bots on the server. BOT_AIM (rad, default 0.05) and BOT_REACT (s, default 0.35) set the difficulty.
const TUNE = require('./pvp-tuning.json');
const NAMES = ['Kael', 'Sable', 'Oren', 'Nadia', 'Wren'];
const AIM = Number(process.env.BOT_AIM) || 0.05, REACT = Number(process.env.BOT_REACT) || 0.35, RUN = 6.0;
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

// ---------- map grid, path-finding, line of sight (cached per map) ----------
const grids = new Map();
function grid(map) {
  if (grids.has(map.id)) return grids.get(map.id);
  const [W, D] = map.size, C = 1, nx = Math.ceil(W / C), nz = Math.ceil(D / C), ox = -W / 2, oz = -D / 2;
  const block = map.boxes.filter((b) => b[4] > 0.6 && b[1] < 1.8);
  const free = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = ox + (i + 0.5) * C, z = oz + (j + 0.5) * C, r = 0.55;
    free[i * nz + j] = Math.abs(x) < W / 2 - 1 && Math.abs(z) < D / 2 - 1 && !block.some((b) => x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r) ? 1 : 0;
  }
  const cell = (x, z) => [Math.max(0, Math.min(nx - 1, Math.floor((x - ox) / C))), Math.max(0, Math.min(nz - 1, Math.floor((z - oz) / C)))];
  const ctr = (i, j) => ({ x: ox + (i + 0.5) * C, z: oz + (j + 0.5) * C });
  const nearestFree = (x, z, fx = x, fz = z) => {
    const [i, j] = cell(x, z); if (free[i * nz + j]) return [i, j];
    let best = null, bk = Infinity;
    for (let p = Math.max(0, i - 12); p <= Math.min(nx - 1, i + 12); p++) for (let q = Math.max(0, j - 12); q <= Math.min(nz - 1, j + 12); q++) {
      if (!free[p * nz + q]) continue; const c = ctr(p, q);
      const k = Math.round(Math.hypot(c.x - x, c.z - z) * 4) * 1e4 + Math.round(Math.hypot(c.x - fx, c.z - fz) * 100) + (((x - fx) * (c.z - fz) - (z - fz) * (c.x - fx)) > 0 ? 0 : 0.5);
      if (k < bk) { bk = k; best = [p, q]; }
    }
    return best || [i, j];
  };
  // plan on the +x half in a mirrored frame: both spawn sides get the same policy (gameplay 64); flip picks the other frame
  function pathTo(x0, z0, x1, z1, flip) {
    if ((x0 <= 0) !== flip) return pathTo0(x0, z0, x1, z1);
    return pathTo0(-x0, -z0, -x1, -z1).map((n) => ({ x: -n.x, z: -n.z }));
  }
  function pathTo0(x0, z0, x1, z1) {
    const [si, sj] = nearestFree(x0, z0), [ti, tj] = nearestFree(x1, z1, x0, z0);
    const prev = new Int32Array(nx * nz).fill(-1), s = si * nz + sj, t = ti * nz + tj; prev[s] = s;
    const q = [s]; let h = 0;
    while (h < q.length) {
      const c = q[h++]; if (c === t) break; const i = (c / nz) | 0, j = c % nz;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const p = i + di, r = j + dj; if (p < 0 || r < 0 || p >= nx || r >= nz) continue;
        const k = p * nz + r; if (prev[k] !== -1 || !free[k]) continue;
        if (di && dj && (!free[(i + di) * nz + j] || !free[i * nz + j + dj])) continue;
        prev[k] = c; q.push(k);
      }
    }
    if (prev[t] === -1) return [];
    const out = []; for (let c = t; c !== s; c = prev[c]) out.push(ctr((c / nz) | 0, c % nz)); return out.reverse();
  }
  const isFree = (x, z) => { const [i, j] = cell(x, z); return !!free[i * nz + j]; };
  function rayT(o, d, maxT) {
    let t = maxT;
    for (const b of map.boxes) {
      let t0 = 0, t1 = t, ok = true;
      for (let i = 0; i < 3 && ok; i++) {
        const lo = b[i], hi = b[i + 3];
        if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo || o[i] > hi) ok = false; continue; }
        let a = (lo - o[i]) / d[i], c = (hi - o[i]) / d[i]; if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 > t1) ok = false;
      }
      if (ok && t0 < t) t = t0;
    }
    return t;
  }
  // the floor under a bot: the highest box top it can step onto from height y (as players do, up to 0.6 m)
  const floorAt = (x, z, y = 0) => { let h = 0; for (const b of map.boxes) if (b[4] > h && b[4] <= y + 0.6 && x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5]) h = b[4]; return h; };
  const los = (a, b) => { const o = [a.x, (a.y || 0) + 1.6, a.z], d = [b.x - a.x, (b.y || 0) + 1.25 - o[1], b.z - a.z], L = Math.hypot(...d); return rayT(o, d.map((v) => v / L), L) >= L - 0.05; };
  const g = { pathTo, isFree, los, floorAt };
  grids.set(map.id, g); return g;
}

const newBrain = () => ({ pos: { x: 0, z: 0 }, yaw: 0, path: [], pathT: 0, goal: null, fireT: 0, blastT: 0, qT: 0, eT: 0, seeT: 0, strafe: 1, strafeT: 0, round: -1, flip: false, react: REACT, injT: 0, pickAt: 0, remAt: 0, moving: false });

// one tick. act(p, msg) sends a client message for the bot; now = Date.now(); dt in seconds
function step(m, p, act, now, dt) {
  const b = p.bot || (p.bot = newBrain());
  if (!p.pv || p.bench) return;
  if (m.phase === 'pick') {
    if (!b.pickAt) b.pickAt = now + 800 + Math.random() * 2500;
    if (!p.pv.locked && now >= b.pickAt) { const ok = Object.keys(TUNE.lmb).filter((th) => m.allowed(p, th)); act(p, { t: 'pick', theme: ok[Math.floor(Math.random() * ok.length)] || 'vanguard' }); }
    return;
  }
  b.pickAt = 0;
  if (m.phase === 'over') { if (!b.remAt) b.remAt = now + 2000 + Math.random() * 2500; else if (now >= b.remAt && !p.rematch) act(p, { t: 'rematch' }); return; }
  b.remAt = 0;
  if ((m.phase !== 'freeze' && m.phase !== 'live') || !p.pv.spawn) return;
  if (b.round !== m.round) { b.round = m.round; b.pos = { x: p.pv.spawn.x, z: p.pv.spawn.z, y: 0 }; b.path = []; b.flip = Math.random() < 0.5; b.react = REACT * (0.7 + Math.random() * 0.6); b.seeT = 0; }
  const send = () => act(p, { t: 'state', s: { x: +b.pos.x.toFixed(2), y: +(b.pos.y = grid(m.map).floorAt(b.pos.x, b.pos.z, b.pos.y)).toFixed(2), z: +b.pos.z.toFixed(2), yaw: +b.yaw.toFixed(3), theme: p.pv.theme, bound: true, alive: true } });
  if (m.phase === 'freeze') { send(); return; }
  if (!p.pv.alive) return;
  const M = grid(m.map), th = p.pv.theme || 'vanguard', W = TUNE.lmb[th], pv = p.pv;
  const hpMax = m.hpMax || 100, hpF = (q) => q.pv.hp / hpMax;
  const foes = m.players().filter((q) => q.team !== p.team && q.pv.alive).map((q) => ({ q, ...(m.at(q.id, now) || {}) })).filter((e) => e.x != null);
  const seen = foes.filter((e) => M.los(b.pos, e)).sort((a, c) => Math.hypot(a.x - b.pos.x, a.z - b.pos.z) - Math.hypot(c.x - b.pos.x, c.z - b.pos.z));
  const ld = m.rules === 'lastdose', LD = TUNE.lastdose, tree = m.tree || { x: 0, z: 0, r: 6 };
  const tideR = ld ? m.tideAt(m.ldClock(now)).r : 999;
  if (seen.length) b.seeT += dt; else b.seeT = 0;
  const aim = (t, head) => {
    const o = [b.pos.x, (b.pos.y || 0) + 1.62, b.pos.z], y = (t.y || 0) + (head ? 1.62 : 1.15), d = [t.x - o[0], y - o[1], t.z - o[2]], L = Math.hypot(...d);
    const e = AIM * (1 + L / 40) * (b.moving ? 1.6 : 1), yaw = Math.atan2(d[0], d[2]) + gauss() * e, pit = Math.asin(d[1] / L) + gauss() * e;
    return { o, d: [Math.sin(yaw) * Math.cos(pit), Math.sin(pit), Math.cos(yaw) * Math.cos(pit)], L };
  };
  // Mana Deviation: inject when nobody is in sight
  if (ld && pv.serums > 0 && !seen.length && now > b.injT && (pv.karma >= 65 || (LD.serumLife && hpF(p) < 0.5 && pv.karma >= 15))) { act(p, { t: 'inject' }); b.injT = now + 1600; }
  // goal: the Tree (Last Dose) or the nearest foe (Duel); vials on the way
  let goal = { x: tree.x, z: tree.z }, hold = tree.r * 0.6;
  if (ld && pv.karma >= 55 && pv.serums === 0) hold = tree.r * 0.4;
  const vial = ld && pv.serums < LD.serumMax && !seen.length ? (m.vials || []).find((v) => Math.hypot(v.x - b.pos.x, v.z - b.pos.z) < 14) : null;
  if (vial) { goal = vial; hold = 0.3; }
  else if (!ld && foes.length) { const e = foes.sort((a, c) => Math.hypot(a.x - b.pos.x, a.z - b.pos.z) - Math.hypot(c.x - b.pos.x, c.z - b.pos.z))[0]; goal = { x: e.x, z: e.z }; hold = 8; }
  if (ld && Math.hypot(b.pos.x - tree.x, b.pos.z - tree.z) > tideR - 2) { goal = { x: tree.x, z: tree.z }; hold = Math.max(1, tideR - 5); }
  let mv = null;
  if (seen.length && b.seeT > b.react && m.phase === 'live') {
    const t = seen[0], dist = Math.hypot(t.x - b.pos.x, t.z - b.pos.z), tv = now;
    b.yaw = Math.atan2(-(t.x - b.pos.x), -(t.z - b.pos.z));
    if (now > b.fireT && dist < W.range) { const a = aim(t, Math.random() < 0.4); act(p, { t: 'shot', at: tv, o: a.o, d: a.d }); b.fireT = now + W.rate * 1000 * 1.1; }
    if (now > b.blastT && dist < 12) { const a = aim({ x: t.x, y: t.y, z: t.z }, false); a.d[1] -= 0.08; const L = Math.hypot(...a.d); act(p, { t: 'blast', at: tv, o: a.o, d: a.d.map((v) => v / L) }); b.blastT = now + TUNE.rmb.cd * 1000 * 1.1; }
    const Q = TUNE.q[th];
    if (now > b.qT && Q && ((th === 'vanguard' && dist < 7) || th === 'conductor' || (th === 'warden' && hpF(p) < 0.6) || (th === 'bulwark' && dist > 7 && dist < 24))) {
      const a = aim(t, false); act(p, { t: 'skill', slot: 'q', at: tv, o: a.o, d: a.d, yaw: b.yaw + Math.PI / 2 }); b.qT = now + Q.cd * 1000 * 1.05;
    }
    const E = TUNE.e[th];
    if (now > b.eT && E && ((th === 'vanguard' && dist > 6 && dist < 18) || (th === 'conductor' && dist < 22) || (th === 'warden' && dist < 16) || (th === 'mender' && dist < 20) || (th === 'bulwark' && hpF(p) < 0.7))) {
      const a = aim(t, false); act(p, { t: 'skill', slot: 'e', at: tv, o: a.o, d: a.d, yaw: b.yaw }); b.eT = now + E.cd * 1000 * 1.05;
    }
    const full = (pv.ult ?? 0) >= (m.ultCost || 5);
    if (full && ((th === 'vanguard' && dist < 6) || (th === 'warden' && dist < 9) || (th === 'conductor' && dist < 25) || (th === 'mender' && hpF(p) < 0.55) || (th === 'bulwark' && dist < 14))) { const a = aim(t, false); act(p, { t: 'skill', slot: 'f', at: tv, o: a.o, d: a.d }); }
    b.strafeT -= dt; if (b.strafeT <= 0) { b.strafe = -b.strafe; b.strafeT = 0.5 + Math.random() * 0.8; }
    mv = { x: Math.cos(b.yaw) * b.strafe, z: -Math.sin(b.yaw) * b.strafe, sp: 4.2 };
    if (dist > 16) mv = null; // far: keep walking, shoot on the move (less accurate)
    b.moving = !!mv || dist > 16;
  } else if (th === 'mender' && now > b.qT && m.phase === 'live' && (hpF(p) < 0.7 || m.players().some((a) => a.team === p.team && a !== p && a.pv.alive && hpF(a) < 0.6 && (() => { const s = m.at(a.id, now); return s && Math.hypot(s.x - b.pos.x, s.z - b.pos.z) < 9; })()))) {
    act(p, { t: 'skill', slot: 'q', at: now, o: [b.pos.x, (b.pos.y || 0) + 1.6, b.pos.z], d: [0, 0, 1] }); b.qT = now + TUNE.q.mender.cd * 1000 * 1.05;
  }
  if (!mv) {
    if (Math.hypot(goal.x - b.pos.x, goal.z - b.pos.z) > hold) {
      if (!b.path.length || now > b.pathT || Math.hypot((b.goal?.x ?? 1e9) - goal.x, (b.goal?.z ?? 1e9) - goal.z) > 2) { b.path = M.pathTo(b.pos.x, b.pos.z, goal.x, goal.z, b.flip); b.pathT = now + 800; b.goal = goal; }
      const n = b.path[0];
      if (n) { const dx = n.x - b.pos.x, dz = n.z - b.pos.z, L = Math.hypot(dx, dz); if (L < 0.4) b.path.shift(); else { mv = { x: dx / L, z: dz / L, sp: RUN }; if (!seen.length) b.yaw = Math.atan2(-dx, -dz); } }
    } else if (Math.random() < 0.02) b.path = [];
  }
  if (mv) { const sp = now < pv.slowUntil ? mv.sp * 0.5 : mv.sp, nx = b.pos.x + mv.x * sp * dt, nz = b.pos.z + mv.z * sp * dt; if (M.isFree(nx, nz)) { b.pos.x = nx; b.pos.z = nz; } else b.strafe = -b.strafe; }
  send();
}

module.exports = { step, NAMES, enabled: process.env.BOTS !== 'off' };
