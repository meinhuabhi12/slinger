// Practice range (gameplay 57): solo, offline, on a PvP map. Runs the REAL server match (server/pvp.js Match) in the
// page through a local stand-in for the socket (LocalNet), so every shot, blast, skill, headshot multiplier and
// rewind is computed by the same code as an online match: the DPS you learn here is the DPS you get there.
// Targets are dummies (fake team-B players that never shoot): static row, strafers, a peeker, a jumper and a pack.
// They pop at 0 Life and stand back up 1.5 s later. Readouts for the UI live in G.range (PVP_UI_LOBBY.md §4).
// Entry: G.game.enterRange(mapId?, { drill })   Exit: G.range.onExit()
// Keys: 1-4 theme · T target set · R (hold 1 s) reset · U charge ult (fast cooldowns) · C cooldowns fast/real · X leave the queue
import './procshim.js'; // server/pvp.js reads process.env; give the browser an empty one before it loads
import * as THREE from 'three';
import { Match, MAPS } from '../../server/pvp.js';
import TUNE from '../../server/pvp-tuning.json';
import { G, loadData, saveData } from '../game/ctx.js';
import { Input } from '../engine/input.js';
import { THEMES } from '../player/themes.js';
import { Pvp } from './pvp.js';
import { LastDose } from './lastdose.js';
import { Altars } from './altars.js';

const ME = 1, POP_S = 1.5, SNAP_MS = 50, HIST_MS = 1000;
const THEME_KEYS = [['Digit1', 'vanguard'], ['Digit2', 'conductor'], ['Digit3', 'warden'], ['Digit4', 'mender'], ['Digit5', 'bulwark']];
const qs = () => new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

// ---------- dummy layout, worked out from any map's spawns and boxes ----------
function layout(map) {
  // facility maps (practice_range) carry their own layout from the Blender empties: view, dummies, zones
  if (map.range) {
    const R = map.range, v = R.view || [0, 0, 0];
    return { list: R.dummies.map((d) => ({ ...d })), L: 50, view: { x: v[0], z: v[1], yaw: v[2], d: 0 } };
  }
  const [ax, az] = map.spawns.A[0], [bx, bz] = map.spawns.B[0];
  const L = Math.hypot(bx - ax, bz - az), fx = (bx - ax) / L, fz = (bz - az) / L, sx = -fz, sz = fx; // forward + side
  const hw = map.size[0] / 2 - 1.5, hd = map.size[1] / 2 - 1.5;
  const solid = map.boxes.filter((b) => b[4] > 0.3);
  const free = (x, z, r = 0.7) => Math.abs(x) < hw && Math.abs(z) < hd && !solid.some((b) => x > b[0] - r && x < b[3] + r && z > b[2] - r && z < b[5] + r);
  // vantage points: the spawn and a few steps to either side of it (spawns usually sit behind cover)
  const eyes = [0, 4.5, -4.5, 6.5, -6.5].map((s) => [ax + sx * s, 1.68, az + sz * s]).filter((e) => free(e[0], e[2], 0.5));
  const seen = (x, z) => eyes.some((eye) => { // clear line from a vantage point to its chest
    const dx = x - eye[0], dy = 1.2 - eye[1], dz = z - eye[2], d = Math.hypot(dx, dy, dz);
    return rayT(map, eye, [dx / d, dy / d, dz / d], d) >= d - 0.1;
  });
  const at = (k, side) => [ax + fx * L * k + sx * side, az + fz * L * k + sz * side];
  // the nearest clear spot to (k along the lane, side), in sight of a vantage point if possible; ok(x, z) extra test
  const find = (k, side, ok = () => true) => {
    for (const need of [true, false]) for (const ds of [0, 1.5, -1.5, 3, -3, 4.5, -4.5, 6, -6]) for (const dk of [0, 0.04, -0.04, 0.08]) {
      const [x, z] = at(k + dk, side + ds);
      if (free(x, z) && ok(x, z) && (!need || seen(x, z))) return [x, z];
    }
    return null;
  };
  const out = [];
  const add = (lane, p, o = {}) => { if (p) out.push({ lane, x: p[0], z: p[1], ...o }); };
  // static row: near (at most ~11 m out, so the first target is close on big maps) / mid / far
  for (const k of [map.rangeView ? 0.3 : Math.min(0.22, 11 / L), 0.5, 0.9]) add('static', find(k, 0), { dist: Math.round(L * k) });
  // pack: 3 in a line 1.5 m apart (blasts and area skills)
  const pc = find(0.4, 5, (x, z) => free(x - fx * 1.5, z - fz * 1.5, 0.5) && free(x + fx * 1.5, z + fz * 1.5, 0.5));
  if (pc) for (const s of [-1.5, 0, 1.5]) add('pack', [pc[0] + fx * s, pc[1] + fz * s]);
  // strafers on side-to-side rails (as long as the floor is clear, up to 8 m)
  for (const [k, side] of [[0.35, -3], [0.65, 3]]) {
    const c = find(k, side); if (!c) continue;
    let half = 4; while (half > 1 && !(free(c[0] + sx * half, c[1] + sz * half) && free(c[0] - sx * half, c[1] - sz * half))) half -= 0.5;
    add('strafe', c, { rail: { sx, sz, half } });
  }
  add('peek', find(0.6, -5), {});
  add('jump', find(0.45, -7), {});
  // where the player stands (director, main-064 check): the vantage point with the nearest static dummy in clear
  // sight, facing it, so the first thing on screen is a target and not a wall
  const near = out.find((d) => d.lane === 'static');
  let view = null;
  // candidates: the spawn's side steps, then rings around the spawn out to 9 m (spawns often sit behind cover), nearest first
  const cand = [...eyes];
  for (let r = 1.5; r <= 9; r += 1.5) for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, x = ax + Math.cos(a) * r, z = az + Math.sin(a) * r; if (free(x, z, 0.6)) cand.push([x, 1.68, z]); }
  if (near) for (const minD of [6, 0]) { // 6-15 m away if possible, else anything in sight within 15 m
    for (const e of cand) {
      const dx = near.x - e[0], dy = 1.2 - e[1], dz = near.z - e[2], d = Math.hypot(dx, dy, dz), flat = Math.hypot(dx, dz);
      if (flat <= 15 && flat >= minD && rayT(map, e, [dx / d, dy / d, dz / d], d) >= d - 0.1) { view = { x: e[0], z: e[2], yaw: Math.atan2(-dx, -dz), d: flat }; break; }
    }
    if (view) break;
  }
  if (map.rangeView) view = { x: map.rangeView[0], z: map.rangeView[1], yaw: map.rangeView[2], d: 0 }; // a map can name its own practice spot (The Crucible's spawn is boxed in by its screen)
  return { list: out, L, view };
}
// distance along a ray to the first map box (or maxT), same boxes as the server
function rayT(map, o, d, maxT) {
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

// ---------- floating damage numbers (head hits gold) ----------
const nums = [];
function damageNumber(x, y, z, dmg, head) {
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  g.font = `bold ${head ? 46 : 38}px Rajdhani, sans-serif`; g.textAlign = 'center'; g.lineWidth = 6;
  g.strokeStyle = 'rgba(0,0,0,0.75)'; g.strokeText(String(dmg), 64, 46);
  g.fillStyle = head ? '#ffc93c' : '#ffffff'; g.fillText(String(dmg), 64, 46);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true, fog: false }));
  s.scale.set(1.25, 0.62, 1); s.renderOrder = 50;
  s.position.set(x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4);
  G.levelRoot.add(s); nums.push({ s, t: 0 });
}
function updateNumbers(dt) {
  for (let i = nums.length - 1; i >= 0; i--) {
    const n = nums[i]; n.t += dt;
    n.s.position.y += dt * 1.1; n.s.material.opacity = Math.max(0, 1 - Math.max(0, n.t - 0.45) / 0.45);
    if (n.t > 0.9) { n.s.parent?.remove(n.s); n.s.material.map.dispose(); n.s.material.dispose(); nums.splice(i, 1); }
  }
}

// ---------- the range ----------
export const Range = {
  on: false, match: null, room: null, me: null, dummies: [], timer: 0, q: [], lag: 0, t0: 0,
  hits: [], resetHold: 0, mapId: 'practice_range',

  // LocalNet: what pvp.js/net.js send goes to the local Match; what the Match sends comes back through Net.onMessage
  recv(m) {
    const M = this.match, me = this.me; if (!M || !me || !m || typeof m.t !== 'string') return;
    if (m.t === 'state') { const merged = Object.assign({}, me.state, m.s); me.state = M.onState(me, merged); return; }
    if (m.t === 'shot') { this.stats.shots++; this.drillEvent('shot'); }
    if (m.t === 'skill' && this.fast && m.slot === 'q') me.pv.qAt = -1e9; // practice cooldowns: the client already waited
    if (m.t === 'skill') this.drillEvent(m.slot);
    if (m.t === 'blast') this.blastHits = 0, this.drillBlast = true;
    if (m.t === 'inject') this.drillEvent('inject');
    if (['pick', 'shot', 'blast', 'skill', 'inject'].includes(m.t)) M.onMsg(me, m);
    if (m.t === 'blast') { this.drillBlast = false; if (this.blastHits >= 2) this.drillEvent('blast2'); }
  },
  deliver(m) {
    if (m.t === 'pvh') this.onHit(m);
    if (this.lag) setTimeout(() => this.on && G.net.onMessage(m), this.lag); else this.q.push(m);
  },
  flush() { const q = this.q; this.q = []; for (const m of q) if (this.on) G.net.onMessage(m); },

  enter(mapId, o = {}) {
    if (this.on) this.stop();
    const id = MAPS[mapId] ? mapId : MAPS[qs().get('range')] ? qs().get('range') : 'practice_range';
    this.mapId = id; this.lag = Math.min(250, Math.max(0, Number(qs().get('lag')) || 0));
    const Net = G.net;
    if (Net.room) Net.leave(); // out of any real room, but the server socket stays up: the quick queue keeps running while you practise (gameplay 58)
    const queued = G.lobby?.state === 'queue';
    const ws = { me: true };
    this.me = { id: ME, name: Net.savedName?.() || 'You', team: 'A', ws, slot: 0, state: {} };
    this.room = { code: 'RANGE', players: new Map([[ME, this.me]]), min: 2, max: 99 };
    const io = {
      send: (w, m) => { if (w === ws) this.deliver(m); },
      broadcast: (room, m, except) => { if (except !== this.me) this.deliver(m); },
    };
    // dummies: fake team-B players with no socket
    const map = MAPS[id], lay = layout(map);
    this.L = lay.L; this.vantage = lay.view; this.aimed = false;
    this.dummies = lay.list.map((d, i) => {
      const p = { id: 100 + i, name: `Dummy ${i + 1}`, team: 'B', ws: null, slot: i + 1, state: {} };
      this.room.players.set(p.id, p);
      return Object.assign(d, { p, ph: Math.random() * 6, dir: 1, flipT: 0.6, popT: 0, shown: true, firstHitAt: 0, y: 0 });
    });
    this.on = true; this.t0 = performance.now();
    this.fast = loadData('rangeFast', true); this.targets = 'moving';
    this.stats = { shots: 0, hits: 0, heads: 0, dmg: 0 };
    this.hits = []; this.dpsPeak = 0; this.ttk = { last: 0, best: 0 };
    Object.assign(Net, { active: true, ready: true, started: true, id: ME, room: 'RANGE', pvp: '1v1', team: 'A', local: this, roster: [{ id: ME, name: this.me.name, slot: 0 }], error: null, clockOff: 0 });
    process.env.PVP_NO_MOVECHECK = '1'; // a local range has nobody to cheat against (and tests teleport)
    const M = this.match = new Match(this.room, '1v1', io, id);
    M.checkRound = () => {}; M.endRound = () => {}; M.protect = () => {}; // a range never ends; dummies have no spawn protection
    M.tickRing = () => {}; M.ringState = () => null; // gameplay 66: no Duel ring in the range
    const theme = o.theme || loadData('rangeTheme', null) || 'vanguard';
    G.range = this.view(theme); G.range.queued = queued;
    Pvp.begin(Net, id);
    G.pvp.practice = true; G.pvp.onLeave = () => this.exit(); G.pvp.onRematch = () => {};
    M.pick(this.me, theme);
    for (const d of this.dummies) { d.p.pv.theme = 'warden'; d.p.pv.locked = true; }
    M.startRound();
    M.until = Date.now(); // no freeze in the range
    for (const d of this.dummies) this.place(d, d.x, 0, d.z);
    this.timer = setInterval(() => this.tick(), SNAP_MS);
    this.flush();
    if (o.drill || !loadData('drillDone', false)) this.startDrill();
    return true;
  },
  exit() { this.stop(); G.game.quitToMenu(); },
  // also called when a real match is found while practising (net.js, on 'welcome')
  stop(o = {}) {
    if (!this.on) return;
    Altars.clear(); this.on = false; clearInterval(this.timer); this.timer = 0; this.q = [];
    for (const n of nums) n.s.parent?.remove(n.s); nums.length = 0;
    const Net = G.net; Net.local = null;
    Net.resetRoom(); // local fields only: the real socket (and a room it was just put in) are untouched
    G.pvp = null; G.range = null; LastDose.clear();
    G.spells?.clearSkills?.(); this.match = null; this.dummies = []; this.respawnUI(false);
  },
  view(theme) {
    return {
      on: true, theme, dps: 0, dpsPeak: 0, dmg: 0, shots: 0, hits: 0, heads: 0, lastHit: null,
      targets: { mode: 'moving' }, ttk: { last: 0, best: 0 }, cooldowns: 'fast', drill: null, queued: false, map: this.mapId,
      onReset: () => this.reset(), onTheme: (id) => this.setTheme(id), onTargets: (m) => this.setTargets(m),
      onCooldowns: (m) => { this.fast = m !== 'real'; saveData('rangeFast', this.fast); }, onExit: () => this.exit(),
      onDrill: () => this.startDrill(), onSkipDrill: () => this.endDrill(true),
    };
  },

  // ---------- dummies ----------
  place(d, x, y, z) {
    const M = this.match, now = Date.now(), pv = d.p.pv;
    pv.good = { t: now, x, y, z };
    const h = M.hist.get(d.p.id) || []; h.push({ t: now, x, y, z });
    while (h.length > 2 && h[0].t < now - HIST_MS) h.shift();
    M.hist.set(d.p.id, h);
    d.cx = x; d.cy = y; d.cz = z;
  },
  active(d) { return this.targets === 'moving' || (this.targets === 'static' ? d.lane === 'static' || d.lane === 'pack' : d.lane === 'strafe' || d.lane === 'peek' || d.lane === 'jump' || d.lane === 'drone'); },
  tick() {
    if (!this.on || !this.match) return;
    const M = this.match, now = Date.now(), dt = Math.min(0.25, Math.max(0, (now - (this.lastTick || now - SNAP_MS)) / 1000)); this.lastTick = now; // real elapsed time: a busy main thread fires the 50 ms timer late
    if (M.phase === 'live') M.until = now + 3600e3; // no round clock
    M.tick(now);
    const drillKarma = this.drill?.step === 5;
    for (const d of this.dummies) {
      const pv = d.p.pv;
      const want = this.active(d) && !drillKarma;
      if (!pv.alive && d.popT > 0) { d.popT -= dt; if (d.popT <= 0) this.standUp(d); }
      d.shown = want && pv.alive && (d.lane !== 'peek' || d.peekOn);
      if (!want && pv.alive) { pv.alive = false; d.popT = 0; } // parked: can't be hit
      if (want && !pv.alive && d.popT <= 0) this.standUp(d);
      if (pv.alive && pv.hp < TUNE.hp && d.lastHitAt && performance.now() - d.lastHitAt > 3000) { pv.hp = TUNE.hp; d.firstHitAt = 0; } // full again after 3 s untouched
      d.ph += dt;
      let x = d.x, y = 0, z = d.z;
      if (d.lane === 'strafe') {
        d.flipT -= dt; if (d.flipT <= 0) { d.dir = -d.dir; d.flipT = 0.4 + Math.random() * 0.8; }
        d.off = Math.max(-d.rail.half, Math.min(d.rail.half, (d.off || 0) + d.dir * 4.5 * dt));
        if (Math.abs(d.off) >= d.rail.half) d.dir = -Math.sign(d.off);
        x += d.rail.sx * d.off; z += d.rail.sz * d.off;
      } else if (d.lane === 'drone' && d.path) {   // flies a looping path (list of [x, y, z]) at d.speed m/s
        const P = d.path, n = P.length, sp = d.speed || 5; d.pos = (d.pos ?? Math.random() * 100) + dt * sp;
        let s = d.pos; const lens = P.map((a, i) => { const b = P[(i + 1) % n]; return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }), tot = lens.reduce((q, w) => q + w, 0);
        s %= tot; let i = 0; while (s > lens[i]) { s -= lens[i]; i++; }
        const a = P[i], b = P[(i + 1) % n], k = s / lens[i];
        x = a[0] + (b[0] - a[0]) * k; y = a[1] + (b[1] - a[1]) * k - 1.0; z = a[2] + (b[2] - a[2]) * k; // the body hangs under the drone's path point
      } else if (d.lane === 'jump') y = Math.max(0, Math.sin(d.ph * 2.6)) * 0.9;
      else if (d.lane === 'peek') {
        d.peekT = (d.peekT ?? 1) - dt;
        if (d.peekT <= 0) { d.peekOn = !d.peekOn; d.peekT = d.peekOn ? 0.6 + Math.random() * 0.6 : 1.5 + Math.random() * 1.5; }
        if (want && pv.alive !== !!d.peekOn && d.popT <= 0) pv.alive = !!d.peekOn; // hidden = can't be hit
      }
      this.place(d, x, y, z);
    }
    // dummies to the client as ordinary peers (avatars + red rims)
    const lvl = G.level?.id;
    G.net.onMessage({ t: 'snap', at: now, players: this.dummies.map((d) => ({ id: d.p.id, k: 1, name: d.p.name, slot: d.p.slot, s: { x: +d.cx.toFixed(2), y: +d.cy.toFixed(2), z: +d.cz.toFixed(2), yaw: Math.atan2(d.cx - (G.player?.pos.x ?? 0), d.cz - (G.player?.pos.z ?? 0)), theme: 'warden', bound: true, hp: Math.round(d.p.pv.hp), max: 100, alive: true, downed: false, tg: d.lane, lvl: d.shown ? lvl : null } })) });
    this.flush();
  },
  standUp(d) {
    const pv = d.p.pv; d.popT = 0;
    if (d.lane === 'peek' && !d.peekOn) { pv.hp = TUNE.hp; return; }
    pv.hp = TUNE.hp; pv.alive = true; pv.hitBy = new Set(); d.firstHitAt = 0;
  },
  onHit(m) {
    if (m.from !== ME) return;
    const d = this.dummies.find((q) => q.p.id === m.to); if (!d) return;
    const now = performance.now(), S = this.stats;
    if (m.slot === 'lmb') { S.hits++; if (m.head) S.heads++; this.drillEvent('hit'); }
    if (this.drillBlast) this.blastHits++;
    S.dmg += m.dmg; this.hits.push({ t: now, dmg: m.dmg });
    if (!d.firstHitAt) d.firstHitAt = now;
    d.lastHitAt = now;
    const dist = G.player ? Math.hypot(d.cx - G.player.pos.x, d.cz - G.player.pos.z) : 0;
    G.range.lastHit = { dmg: m.dmg, head: !!m.head, dist: +dist.toFixed(1), at: now };
    damageNumber(d.cx, d.cy + (m.head ? 2.0 : 1.5), d.cz, m.dmg, !!m.head);
    if (m.kill) {
      const ttk = (now - d.firstHitAt) / 1000; this.ttk.last = +ttk.toFixed(2); if (!this.ttk.best || ttk < this.ttk.best) this.ttk.best = this.ttk.last;
      d.popT = POP_S; d.shown = false;
      G.fx?.add?.burst?.(new THREE.Vector3(d.cx, d.cy + 1.1, d.cz), 36, { speed: 3, life: [0.3, 0.8], size: [0.14, 0.03], c0: [3, 1.2, 0.4], c1: [0.6, 0.15, 0.05], grav: -0.6, drag: 1.4, up: 1 });
      G.audio?.play('pickup', null, 0.4, 0.7);
    }
  },
  reset() {
    for (const d of this.dummies) { d.popT = 0; this.standUp(d); if (!this.active(d)) d.p.pv.alive = false; }
    this.stats = { shots: 0, hits: 0, heads: 0, dmg: 0 }; this.hits = []; this.dpsPeak = 0; this.ttk = { last: 0, best: 0 };
    if (G.range) Object.assign(G.range, { lastHit: null });
    G.hud?.toast('Range reset');
  },
  // dead in the range (e.g. the lava on The Crucible): Enter / Space or the button puts you back at the vantage point. A real match is untouched.
  respawn() {
    const M = this.match, me = this.me, P = G.player; if (!M || !me || !P || P.alive) return;
    const v = this.vantage || { x: 0, z: 0, yaw: 0 }, th = me.pv.theme;
    M.reset(me, false); me.pv.theme = th; me.pv.locked = true; me.pv.protUntil = 0; me.state = {};
    this.deliver({ t: 'pvspawn', x: v.x, z: v.z, yaw: v.yaw, side: 'A', theme: th, max: M.hpMax });
    const row = Pvp.meRow(); if (row) { row.alive = true; row.hp = M.hpMax; }
    M.broadcastState(); this.flush();
  },
  respawnUI(on) {
    let el = this.rsEl;
    if (!el && on) {
      el = this.rsEl = document.createElement('div'); el.id = 'rngResp';
      el.style.cssText = 'position:fixed;left:50%;bottom:22%;translate:-50% 0;z-index:14;text-align:center;font-family:Rajdhani,sans-serif;color:#f3ece0;text-shadow:0 2px 8px #000;pointer-events:none';
      el.innerHTML = '<div style="font:700 13px Rajdhani;letter-spacing:.3em;text-transform:uppercase;opacity:.75">You died</div><button style="pointer-events:auto;margin-top:6px;padding:10px 26px;font:700 20px Rajdhani;letter-spacing:.12em;color:#f3ece0;background:rgba(12,10,10,.82);border:1px solid #ffd88a;cursor:pointer">RESPAWN <kbd style="font:700 12px Rajdhani;border:1px solid rgba(232,220,192,.5);padding:1px 6px;margin-left:6px">ENTER</kbd></button>';
      el.querySelector('button').onclick = () => this.respawn();
      document.body.appendChild(el);
    }
    if (el) el.style.display = on ? 'block' : 'none';
  },
  setTargets(mode) {
    if (!['static', 'moving', 'strafe'].includes(mode)) return;
    this.targets = mode; if (G.range) G.range.targets.mode = mode;
    G.hud?.toast({ static: 'Static targets', moving: 'All targets', strafe: 'Moving targets' }[mode]);
  },
  setTheme(id) {
    if (!THEMES[id] || !this.match) return;
    const pv = this.me.pv; pv.theme = id; pv.locked = true; pv.qAt = -1e9;
    saveData('rangeTheme', id);
    const row = Pvp.meRow(); if (row) row.theme = id;
    const P = G.player;
    this.deliver({ t: 'pvspawn', x: P.pos.x, z: P.pos.z, yaw: P.yaw, side: 'A', theme: id });
    Pvp.qLocal = 0; if (G.range) G.range.theme = id;
    this.match.broadcastState(); this.flush();
    this.drillEvent('theme');
  },

  // ---------- per frame (from spells.update, after Pvp.update) ----------
  update(dt) {
    if (!this.on) return;
    this.flush(); updateNumbers(dt);
    const R = G.range, M = this.match, now = performance.now(), S = this.stats;
    if (!R || !M) return;
    // once the arena is in and the body placed, stand at the vantage point facing the first dummy
    const v = this.vantage;
    if (!this.aimed && v && !Pvp.entering && !Pvp.pendingSpawn && G.player?.alive && G.level) { G.player.spawn(v.x, v.z, v.yaw); this.aimed = true; }
    const dead = !!G.player && !G.player.alive && !G.player.downed && this.aimed; this.respawnUI(dead);
    if (dead && (Input.hit('Enter') || Input.hit('Space'))) this.respawn();
    for (const [k, id] of THEME_KEYS) if (Input.hit(k) && M.phase === 'live') this.setTheme(id);
    if (Input.hit('KeyX') && G.lobby?.state === 'queue') { G.lobbyApi?.cancel(); G.hud?.toast('Left the queue'); } // gameplay 59: leave the queue without unlocking the mouse
    if (Input.hit('KeyT')) this.setTargets(this.targets === 'moving' ? 'static' : this.targets === 'static' ? 'strafe' : 'moving');
    if (Input.hit('KeyC')) { this.fast = !this.fast; saveData('rangeFast', this.fast); G.hud?.toast(this.fast ? 'Practice cooldowns' : 'Real cooldowns'); }
    if (Input.keys.has('KeyR')) { this.resetHold += dt; if (this.resetHold >= 1) { this.resetHold = -1e9; this.reset(); } } else this.resetHold = 0;
    if (this.fast) {
      const th = G.spells.theme?.id; if (th) Pvp.qLocal = Math.min(Pvp.qLocal, TUNE.q[th].cd * 0.25);
      if (Input.hit('KeyU')) { this.me.pv.ult = M.ultCost; M.broadcastState(); G.hud?.toast('Ultimate charged'); }
    }
    // rolling 3 s DPS
    while (this.hits.length && this.hits[0].t < now - 3000) this.hits.shift();
    const span = Math.min(3, Math.max(1, (now - (this.hits[0]?.t ?? now)) / 1000 + 0.25));
    const dps = this.hits.reduce((s, h) => s + h.dmg, 0) / span;
    this.dpsPeak = Math.max(this.dpsPeak, dps);
    Object.assign(R, { dps: Math.round(dps), dpsPeak: Math.round(this.dpsPeak), dmg: Math.round(S.dmg), shots: S.shots, hits: S.hits, heads: S.heads, ttk: this.ttk, cooldowns: this.fast ? 'fast' : 'real', queued: !!G.lobby && G.lobby.state === 'queue' });
    if (R.lastHit && now - R.lastHit.at > 1500) R.lastHit = null;
    this.zones(dt); Altars.update(dt, this);
    this.drillTick(dt);
  },
  // jump-boost vents and dash pads (map.range.zones): walk onto one and it throws you up / forward
  zones(dt) {
    const P = G.player, Z = MAPS[this.mapId]?.range?.zones; if (!P || !Z || !P.alive) return;
    this.zT = Math.max(0, (this.zT || 0) - dt); if (this.zT > 0) return;
    for (const z of Z) {
      if (Math.hypot(P.pos.x - z.x, P.pos.z - z.z) > z.r || P.pos.y > 1.0) continue;
      this.zT = 0.6;
      if (z.type === 'vent') { P.vel.y = z.power || 15; P.onGround = false; G.audio?.play('jump', null, 0.8, 1.4); }
      else { P.dashDir.set(z.dx, 0, z.dz); P.dashT = 0.4; G.audio?.play('dash'); }
      G.fx?.add?.burst?.(new THREE.Vector3(z.x, 0.3, z.z), 24, { speed: 2.5, life: [0.3, 0.7], size: [0.25, 0.05], c0: [0.6, 1.8, 3], c1: [0.1, 0.3, 0.6], grav: z.type === 'vent' ? -2 : 0, drag: 2, up: 1 });
      break;
    }
  },

  // ---------- 90 s first-time drill (director, brainstorm/pvp-only-loop.md §a) ----------
  // 0 pick a theme · 1 LMB 5 hits · 2 RMB hit 2 in one blast · 3 Q · 4 F · 5 karma: inject, then rest at the Tree · done
  startDrill() {
    this.drill = { step: 0, n: 0, t: 0, sub: 0 };
    this.drillShow('Pick a gauntlet: walk up to one of the five altars round the gallery (or press 1-5)', 0);
  },
  drillShow(text, progress) { if (G.range) G.range.drill = { step: this.drill.step, text, progress, done: false }; },
  drillNext() {
    const D = this.drill; D.step++; D.n = 0; D.sub = 0;
    const T = ['', 'Shoot (LMB): land 5 hits on the targets', 'Blast (RMB): catch 2 targets in one blast (the group of 3)', 'Use your skill (Q)', 'Ultimate (F): it is charged for you', ''];
    if (D.step === 4) { this.me.pv.ult = this.match.ultCost; this.match.broadcastState(); }
    if (D.step === 5) return this.karmaDrill();
    this.drillShow(T[D.step], 0);
  },
  drillEvent(e) {
    const D = this.drill; if (!D || D.step > 5) return;
    if (D.step === 0 && e === 'theme') this.drillNext();
    else if (D.step === 1 && e === 'hit') { D.n++; this.drillShow(`Shoot (LMB): land 5 hits on the targets`, D.n / 5); if (D.n >= 5) this.drillNext(); }
    else if (D.step === 2 && e === 'blast2') this.drillNext();
    else if (D.step === 3 && e === 'q') this.drillNext();
    else if (D.step === 4 && e === 'f') this.drillNext();
    else if (D.step === 5 && e === 'inject' && D.sub === 0) { D.sub = 1; }
  },
  // Last Dose karma for one minute: Mana Deviation jumps to 85, inject a serum, then cleanse at the Tree
  karmaDrill() {
    const M = this.match, pv = this.me.pv;
    M.rules = 'lastdose'; M.initLD(); M.liveAt = M.ldT = Date.now();
    pv.karma = 85; pv.serums = TUNE.lastdose.serumStart; pv.rate = 0;
    M.broadcastState();
    this.drillShow('Mana Deviation is draining you! Inject a serum (G)', 0);
  },
  drillTick(dt) {
    const D = this.drill; if (!D) return;
    D.t += dt;
    if (D.step !== 5) return;
    const pv = this.me.pv, k = pv.karma;
    if (D.sub === 0) this.drillShow('Mana Deviation is draining you! Inject a serum (G)', Math.min(1, k / 100));
    else if (D.sub === 1 && !pv.injecting) { D.sub = 2; }
    else if (D.sub === 2) {
      this.drillShow('Now step into the Tree ring (the sapling in the middle) and let it cleanse you', Math.max(0, 1 - k / 40));
      if (k < 5) this.endDrill(false);
    }
    if (k >= 97) pv.karma = 90; // a practice drill never turns you
  },
  endDrill(skipped) {
    const M = this.match;
    if (M && M.rules === 'lastdose') { M.rules = 'duel'; this.me.pv.karma = 0; M.broadcastState(); LastDose.clear(); if (G.pvp) G.pvp.rules = 'duel'; }
    saveData('drillDone', true);
    this.drill = null;
    if (G.range) G.range.drill = skipped ? null : { step: 6, text: 'Ready. Play now?', progress: 1, done: true };
    if (!skipped) G.hud?.toast('Drill done. Ready for a real match');
  },
};

G.rangeMod = Range;
