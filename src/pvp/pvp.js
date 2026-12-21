// PvP client: mirrors the server's match into G.pvp (the contract in PVP_UI.md, rendered by src/ui/pvp.js),
// runs the PvP weapons (first-shot accuracy, moving/air inaccuracy, spray bloom) and the Q/F skills, sends every
// shot and skill to the server, and only shows hits, damage and kills when the server confirms them.
//
// G.pvp (PVP_UI.md) = { mode, phase: 'pick'|'live'|'round'|'match', map, round, target, timeLeft, pickTime, score:{A,B},
//   myTeam, me (my id), players: [{ id, name, team, theme, locked, alive, k, d, a, hp }],
//   feed: [{ id, killer, victim, theme, slot, head }], roundWinner, roundReason: 'elim'|'time'|'forfeit', winner,
//   onPick, onLock, onRematch, onLeave }
// Extras: on, freeze (s of pre-round lock while phase is 'live'), roundTime, ult, ultMax, qCd, qMax, revealed: [ids],
//   swapped, mySide, lastHit: { dmg, part, kill, at }.
import { Vo } from './vo.js';
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { Input } from '../engine/input.js';
import { THEMES } from '../player/themes.js';
import { ELEMENTS, elook, SKIN } from '../player/elements.js';
import TUNE from '../../server/pvp-tuning.json';
import { ARENAS } from '../levels/arenas.js';
import { LastDose } from './lastdose.js';
import { Locker, titleName } from './progress.js';
import { Spectate } from './spectate.js';
import { PvpSounds, TELL, TELL_RANGE } from './sounds.js';
import { Ring } from './ring.js';
import { T } from '../engine/materials.js';

const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();
let tracerGeo = null;
const CHARGE = { // per-role charge colours and tones
  vanguard: { c: [5, 2, 0.5], c1: [1, 0.2, 0.02], snd: 'fireball' }, conductor: { c: [2.5, 4, 10], c1: [0.4, 0.6, 2], snd: 'storm' },
  warden: { c: [2.5, 6, 8], c1: [0.3, 0.8, 1.2], snd: 'lance' }, mender: { c: [1.2, 5, 4], c1: [0.15, 0.8, 0.6], snd: 'chime' }, bulwark: { c: [3.5, 2.6, 1], c1: [0.5, 0.4, 0.2], snd: 'rumble' },
};
const PHASE = { pick: 'pick', freeze: 'live', live: 'live', end: 'round', over: 'match' };
const round3 = (v) => [v.x, v.y, v.z].map((n) => +n.toFixed(3));

export const Pvp = {
  spread: 0, cd: 0, cd2: 0, qLocal: 0, eLocal: 0, mines: [], spires: [], lances: new Map(), lanceSend: 0, orbs: new Map(), traps: new Map(), trap: null, stun: null, charges: new Map(), balls: new Map(), waves: new Map(), chargeSend: 0, stunFx2: new Map(), prisons: new Map(), tracers: [], fields: [], trails: [], spawnAt: null, feedId: 0, lockAt: 0,

  begin(net, mapId) {
    const mode = net.pvp;
    G.pvp = {
      on: true, mode, phase: 'pick', map: ARENAS[mapId]?.title || 'The Crucible (Lava)', mapId: mapId || 'crucible2', round: 1, target: TUNE.rounds[mode] || 5,
      timeLeft: TUNE.pickS, pickTime: TUNE.pickS, roundTime: TUNE.roundS, freeze: 0, score: { A: 0, B: 0 },
      myTeam: net.team, mySide: net.team, me: net.id, players: [], feed: [], roundWinner: null, roundReason: null, winner: null,
      swapped: false, ult: 0, ultMax: TUNE.ult.cost[mode] || 5, qCd: 0, qMax: 0, revealed: [], lastHit: null,
      onPick: (th) => this.preview(th),
      onLock: (th) => this.pick(th),
      onRematch: () => G.net.send({ t: 'rematch' }),
      onLeave: () => this.leave(),
      // gameplay 58: "Back to queue" on the match card (only online, only once the match is over)
      onQueue: net.online && !net.local ? () => this.requeue() : null,
      queue: null, benched: !!net.bench?.includes(net.id), duelrot: net.rules === 'duelrot', bench: [], winnerId: null, duelWins: null,
      onInject: () => this.inject(), // Last Dose: touch serum button (desktop: G)
      rules: mode === '1v1' ? 'duel' : 'lastdose',
    };
    LastDose.clear(); Ring.clear(); Spectate.reset();
    this.fields = []; this.trails = []; this.mines = []; this.spires = []; this.spawnAt = null;
    // 'start' can arrive while the game is still initialising; wait until it can load a level
    // a spawn that lands while the arena is still loading (a rejoin mid-round) is applied once it has loaded
    this.entering = true; this.pendingSpawn = null;
    const entered = () => { this.entering = false; const m = this.pendingSpawn; this.pendingSpawn = null; if (m) this.onSpawn(m); };
    const go = () => { if (G.game?.state && G.game.state !== 'loading' && G.enemies && G.fx) Promise.resolve(G.game.enterPvp?.(G.pvp?.mapId)).then(entered, entered); else setTimeout(go, 100); };
    go();
  },
  leave() {
    G.net.leave?.(); G.pvp = null; LastDose.clear(); Ring.clear();
    G.spells.clearSkills?.();
    G.game.quitToMenu();
  },
  requeue() {
    if (G.pvp && G.pvp.phase !== 'match') return false;
    G.net.sendWs({ t: 'requeue' }); G.net.leave({ silent: true }); G.pvp = null; LastDose.clear(); Ring.clear();
    G.spells.clearSkills?.();
    G.game.quitToMenu();
    return true;
  },
  // gameplay 58: sitting out a round (rotation): watch as a ghost; back in at the next round
  onBench(on) {
    const P = G.pvp; if (!P) return;
    const was = P.benched; P.benched = !!on;
    if (on) { G.player.alive = false; G.player.health = 0; if (!was) G.pvpUI?.banner?.('You sit out this round', 'You rotate in next round'); }
    else if (was) G.pvpUI?.banner?.('You are in', 'Your turn: this round you play');
  },
  meRow() { return G.pvp?.players.find((p) => p.id === G.pvp.me); },
  preview() {},
  // lock a role (UI's onLock, or keys 1-4); the server checks the team limit and overwrites if it refused
  pick(id) {
    const P = G.pvp;
    if (!P?.on || P.phase !== 'pick' || !THEMES[id]) return false;
    const m = this.meRow(); if (m) { m.theme = id; m.locked = true; }
    this.lockAt = performance.now();
    G.net.send({ t: 'pick', theme: id });
    return true;
  },
  onState(s) {
    const P = G.pvp; if (!P) return;
    const was = this.srvPhase, wasSwap = P.swapped;
    this.srvPhase = s.phase;
    const mine = this.meRow();
    P.phase = PHASE[s.phase] || 'pick';
    P.freeze = s.phase === 'freeze' ? s.t : 0;
    P.timeLeft = s.phase === 'freeze' ? TUNE.roundS : s.t;
    if (s.hpMax) P.hpMax = s.hpMax;
    P.ring = s.ring || null; // gameplay 66: Duel closing ring { r, in, end, r1 }
    Object.assign(P, { mode: s.mode, map: s.map, round: Math.max(1, s.round), target: s.win, score: s.score, swapped: s.swapped, winner: s.winner, revealed: s.revealed || [] });
    P.roundWinner = s.lastRound?.team || null; P.roundReason = s.lastRound?.why || null; // 'elim' | 'time' | 'draw' | 'forfeit'
    if (s.me) { P.heals = s.me.heals ?? 0; P.ult = s.me.ult; P.ultMax = s.ultCost; P.prot = s.me.prot || 0; } // prot: my spawn protection seconds left (gameplay 59)
    // gameplay 60: level + title for the scoreboard (mine from the Locker, others from their state)
    P.players = s.players.map((p) => { const ps = p.id === P.me ? Locker.netProfile() : G.net.peers.get(p.id)?.s; return { ...p, lvl: ps?.xl > 0 ? Math.min(40, ps.xl | 0) : null, title: ps ? titleName(ps.ti) : null }; });
    // gameplay 58: rotation can move me to the other team between rounds; the bench sits out (duel rotation: winner stays)
    const row = this.meRow();
    if (row?.team && row.team !== P.myTeam) { P.myTeam = row.team; G.net.team = row.team; }
    P.bench = s.bench || []; P.duelrot = !!s.duelrot; P.winnerId = s.winnerId || null; P.duelWins = s.duelWins || null;
    if (P.bench.some((b) => b.id === P.me) !== !!P.benched) this.onBench(!P.benched);
    // Last Dose (gameplay 49): my Mana Deviation/serums/immunity, the Tide, the sapling, vials and the round stats
    P.rules = s.rules || 'duel';
    if (P.rules === 'lastdose') {
      const wasTurned = P.turned;
      for (const k of ['karma', 'karmaRate', 'drain', 'serums', 'serumMax', 'immuneT', 'immuneMax', 'injectT', 'injectMax', 'inTide', 'turned', 'tide', 'tree', 'vials', 'claim', 'stats', 'mvp', 'roundTime']) if (s[k] !== undefined) P[k] = s[k];
      if (P.turned && !wasTurned) this.onTurned();
    }
    // keep my optimistic lock until the server has had time to answer it
    const now = this.meRow();
    if (mine?.locked && now && !now.locked && performance.now() - this.lockAt < 800) { now.locked = true; now.theme = mine.theme; }
    P.mySide = s.swapped ? (P.myTeam === 'A' ? 'B' : 'A') : P.myTeam;
    if (s.swapped && !wasSwap) G.pvpUI?.banner('Sides swap', 'You defend the other end now');
    if (was !== s.phase) this.onPhase(s.phase, was);
  },
  onPhase(ph) {
    if (G.pvp) Vo.phase(ph, G.pvp);
    if (ph === 'live') G.audio?.play('objective', null, 0.7);
    if (ph === 'pick' && G.spells) { G.spells.theme = null; G.spells.bound = false; }
  },
  onSpawn(m) {
    if (this.entering) { this.pendingSpawn = m; return; }
    const P = G.player;
    if (G.pvp) G.pvp.recap = null; this.camTo = null; Spectate.reset();
    P.maxHealth = m.max || G.pvp?.hpMax || TUNE.hp; P.spawn(m.x, m.z, m.yaw); // Last Dose may have more Life (gameplay 59b)
    if (m.rejoin && m.hp != null) P.health = m.hp; // back from a dropped connection: same body, same wounds
    this.spawnAt = { x: m.x, z: m.z };
    const th = m.theme || this.meRow()?.theme || 'vanguard';
    if (G.spells.theme?.id !== th) G.spells.applyTheme(th);
    G.spells.bound = true; G.hands?.setGauntlets(true);
    G.spells.clearSkills?.(); this.clearFx();
    Locker.apply(); const bl = Locker.bloomHdr(); if (bl) G.fx.ring(_a.set(m.x, (P.pos?.y ?? 0) + 0.1, m.z), 0.3, 2.4, 0.7, new THREE.Color(...bl), 0.9); // gameplay 60: my spawn bloom colour
    this.spread = 0; this.cd = 0; this.cd2 = 0; this.qLocal = 0; this.eLocal = 0; P.slowT = 0; P.mana = P.maxMana ?? 100;
  },
  // gameplay 59: death recap (server 'pvrecap'): G.pvp.recap = { cause: 'kill'|'self'|'karma', killer: { id, name, theme,
  // hp, max, alive, dist }, slot, part, karma, serums, log: [{ id, name, theme, dmg, hits, heads, slot }], at }. While
  // dead the camera turns to the killer (kill cam lite). Cleared at the next spawn.
  // gameplay 60: end-of-match summary -> local XP, levels, challenges (G.pvp.xp for the match card)
  onSum(m) { if (!G.pvp || G.range) return; this.sum = m; Locker.award(m); },
  onRecap(m) {
    const pv = G.pvp; if (!pv) return;
    pv.recap = { ...m, at: performance.now() }; delete pv.recap.t;
    this.camTo = m.killer?.id ?? null;
  },
  onHit(m) {
    const P = G.player, pv = G.pvp;
    if (m.prot) { // gameplay 59: the target is spawn-protected: no damage (the UI can show a shield marker)
      if (m.from === pv.me) { pv.lastHit = { dmg: 0, part: m.part, kill: false, prot: true, at: performance.now() }; G.pvpUI?.hit?.({ dmg: 0, head: false, kill: false, prot: true }); }
      return;
    }
    if (m.from === pv.me && m.to !== pv.me) {
      G.pvpUI?.hit({ dmg: m.dmg, head: !!m.head, kill: !!m.kill });
      const tp = G.net.peers.get(m.to); if (tp) { tp.hitUntil = performance.now() + 1000; tp.hitHp = m.hp; } // enemy Life bar for ~1 s
      pv.lastHit = { dmg: m.dmg, part: m.part, kill: m.kill, at: performance.now() };
      if (m.kill) Vo.kill();
    }
    if (m.to === pv.me) {
      P.health = m.hp; P.hurtT = 0.4; P.addTrauma(Math.min(0.5, 0.12 + m.dmg / 60));
      const src = G.net.peers.get(m.from); if (src && m.from !== pv.me) G.hud?.damageFrom({ x: src.x, z: src.z });
      G.audio?.play('hurt', null, 0.8);
      if (m.kill) { P.alive = false; P.health = 0; G.audio?.play('death'); }
    }
    if (m.kill) pv.feed.push({ id: ++this.feedId, killer: m.slot === 'ring' ? null : m.from, victim: m.to, theme: m.theme, slot: m.slot || 'lmb', head: !!m.head, ...(m.slot === 'ring' ? { cause: 'ring' } : {}) }); // gameplay 66: no killer for ring deaths
    const pl = pv.players.find((p) => p.id === m.to); if (pl) { pl.hp = m.hp; if (m.kill) pl.alive = false; }
  },
  onHp(m) {
    const pl = G.pvp?.players.find((p) => p.id === m.id); if (pl) pl.hp = m.hp;
    if (m.id === G.pvp?.me && G.player.alive) { if (m.hp > G.player.health) G.fx.ring(_a.set(G.player.pos.x, G.player.pos.y + 0.1, G.player.pos.z), 0.3, 1.6, 0.4, new THREE.Color(0.4, 2, 1.6), 0.6); G.player.health = m.hp; }
  },
  onSlow(m) { G.player.slowT = Math.max(G.player.slowT, m.s); },
  onFix(m) { const P = G.player; P.pos.set(m.x, m.y, m.z); P.vel.set(0, 0, 0); },
  // effects from the server: other players' shots/blasts, and every skill that must look the same for all
  onFx(m) {
    if (m.a === 'ring') { Ring.onFx(m); return; } // gameplay 66
    if (m.a === 'e' && m.off != null) { this.onE(m); return; } // a mine went off / expired (no caster)
    if (m.a === 'eno') { this.eLocal = 0; G.hud?.toast('No target: utility not spent'); return; }
    if (m.a === 'claim') { // gameplay 67: early Tree claim (+1 ult point to the claimers, once per team per round)
      const mine = m.team === G.pvp?.myTeam, me = (m.ids || []).includes(G.pvp?.me);
      G.pvpUI?.banner?.(mine ? 'Tree claimed' : 'Enemy claimed the Tree', mine ? (me ? `+${G.pvp?.claim?.ult ?? 1} ultimate charge` : 'Your team got there first') : 'They got there first');
      Vo.tree();
      if (me) G.audio?.play('chargeReady', null, 0.8, 0.8); return;
    }
    if (m.a === 'tide') { G.pvpUI?.banner?.('Deviation Tide', m.full ? `The whole arena floods in ${m.in} s: only the Tree holds` : `The safe ring shrinks in ${m.in} s`); G.audio?.play('rumble', null, 0.6); return; }
    const self = m.from === G.pvp?.me;
    if (m.a === 'vial') { if (self) { G.audio?.play('pickup', null, 0.8); G.hud?.toast('Serum taken'); } return; }
    const peer = self ? null : G.net.peers.get(m.from);
    if (!self && !peer) return;
    const th = THEMES[m.theme || peer?.s.theme] || THEMES.vanguard, el = th.element;
    const at = self ? G.player.pos : _v.set(peer.x, peer.y, peer.z);
    const o = _a.set(at.x, at.y + 1.35, at.z);
    if (m.a === 'inject') { G.audio?.play('inject', o, 0.9, 1, { maxD: 40, occ: true }); return; } // gameplay 65: both teams hear a serum go in
    // gameplay 65: every RMB blast / Q / F also plays its element's tell at the caster, heard ~25 m (muffled through walls)
    if (!self && (m.a === 'blast' || m.a === 'q' || m.a === 'f')) G.audio?.play(TELL[el] || 'tellEmber', o, m.a === 'f' ? 1 : 0.8, 1, { maxD: m.a === 'f' ? TELL_RANGE + 10 : TELL_RANGE, occ: true });
    if (m.a === 'shot') {
      const d = _d.set(...m.d), hit = G.world.raycast(m.o[0], m.o[1], m.o[2], d.x, d.y, d.z, 70);
      const end = _b.set(m.o[0], m.o[1], m.o[2]).addScaledVector(d, hit ? hit.t : 70);
      this.tracer(o, end, el, !!hit);
      G.audio?.play(el === 'storm' ? 'storm' : el === 'frost' || el === 'tide' ? 'frost' : 'ember', o, 0.5, 1, { occ: true }); // gameplay 65: was 'arc', which doesn't exist (Storm shots were silent)
    } else if (m.a === 'blast') { const c = _b.set(...m.p); G.fx.explosion(c, TUNE.rmb.radius, el === 'ember' ? 'fire' : el); G.audio?.play('explosion', c, 0.8); }
    else if (m.a === 'q') {
      if (m.theme === 'conductor') { const c = new THREE.Vector3(...m.p); G.spells.spawnBeacon(c, m.s); G.audio?.play('thunderclap', c, 0.6, 1.5); }
      else if (m.theme === 'warden') { const c = new THREE.Vector3(...m.p); G.spells.spawnIceWall(c, m.yaw, m.s); G.audio?.play('lance', c, 0.8, 0.7); }
      else if (m.theme === 'vanguard') { this.trails.push({ peer, t: 0.35 }); G.audio?.play('dash', o, 0.7); }
      else if (m.theme === 'mender') { G.fx.ring(_b.set(at.x, at.y + 0.1, at.z), 0.5, TUNE.q.mender.r, 0.7, new THREE.Color(0.4, 2, 1.5), 0.8); G.audio?.play('chime', o, 0.6, 1.2); }
      else if (m.theme === 'bulwark') this.addSpire(new THREE.Vector3(...m.p), m.delay, m.r);
    } else if (m.a === 'e') this.onE(m, at, o, self);
    else if (m.a === 'stun') this.stunFx(m);
    else if (m.a === 'fcharge') { if (!self) this.startCharge(m.from, m.theme, m.s, false); }
    else if (m.a === 'fcancel') this.endCharge(m.from, true);
    else if (m.a === 'waveend') this.endWave(m.from, new THREE.Vector3(...m.p));
    else if (m.a === 'wavehit') this.waveHit(new THREE.Vector3(...m.p));
    else if (m.a === 'ballend') this.endBall(m.from, m.p ? new THREE.Vector3(...m.p) : null);
    else if (m.a === 'fno') { G.hud?.toast('No target under the crosshair: ultimate kept'); G.audio?.play('empty'); }
    else if (m.a === 'prisonhit') this.prisonHit(m);
    else if (m.a === 'prisonbreak') this.prisonBreak(m.id, true);
    else if (m.a === 'orbend') this.endOrb(m.from, m.p ? new THREE.Vector3(...m.p) : null);
    else if (m.a === 'orbhit') this.orbHit(m);
    else if (m.a === 'lancebeam') { const l = this.lances.get(m.from); if (l && !l.self) { l.dir.set(...m.d); l.len = m.len; } }
    else if (m.a === 'lanceoff') this.endLance(m.from, m.why);
    else if (m.a === 'drink') G.audio?.play('inject', o, 0.5, 1.3, { maxD: 25 });
    else if (m.a === 'f') {
      if (m.theme === 'vanguard') { this.startLance(m.from, m.charge, m.s, m.d, self); if (!self) this.startCharge(m.from, 'vanguard', m.charge, false); }
      else if (self && m.theme !== 'bulwark' || self) this.releaseFx(m.theme);
      if (m.theme === 'warden') this.startBall(m.from, new THREE.Vector3(m.o[0], m.o[1] + 1.1, m.o[2]), new THREE.Vector3(...m.d), m.speed);
      else if (m.theme === 'warden') { G.fx.ring(_b.set(at.x, at.y + 0.15, at.z), 1, TUNE.f.warden.r, 0.8, new THREE.Color(1.5, 4, 5), 1); G.audio?.play('lance', o, 1, 0.5); }
      else if (m.theme === 'conductor') this.addField('tempest', new THREE.Vector3(...m.p), m.s);
      else if (m.theme === 'mender') this.startOrb(m.from, new THREE.Vector3(...m.o), new THREE.Vector3(...m.d), m.speed, m.range);
      else if (m.theme === 'bulwark') this.prison(m);
    }
  },
  // Stone Prison: four stone walls round the foe (same layout as the server's hit tests); walls can be broken by damage
  prison(m) {
    const F = TUNE.f.bulwark, c = new THREE.Vector3(...m.p), ws = [];
    for (const [dx, dz, wy] of [[0, 1, 0], [0, -1, 0], [1, 0, Math.PI / 2], [-1, 0, Math.PI / 2]]) {
      G.spells.spawnIceWall(_b.set(c.x + dx * F.half, c.y, c.z + dz * F.half), wy, m.s, { len: F.len, h: F.h, th: F.th, stone: true });
      ws.push(G.spells.walls[G.spells.walls.length - 1]);
    }
    this.prisons.set(m.id, ws);
    G.fx.ring(_a.set(c.x, c.y + 0.15, c.z), 1, 4, 0.8, new THREE.Color(1, 0.75, 0.3), 0.6);
    G.audio?.play('explosion', c, 1, 0.5);
    if (Math.hypot(G.player.pos.x - c.x, G.player.pos.z - c.z) < 12) G.player.addTrauma?.(0.4);
    if (m.to === G.pvp?.me) G.hud?.toast('Trapped in a Stone Prison: shoot the walls to break out');
  },
  prisonHit(m) {
    const ws = this.prisons.get(m.id); if (!ws) return;
    for (const w of ws) w.mesh.material.color.setRGB(0.54 * (0.5 + 0.5 * m.f), 0.46 * (0.5 + 0.5 * m.f), 0.32 * (0.5 + 0.5 * m.f));
    const p = new THREE.Vector3(...m.p); G.fx.impact(p, null, 'ember'); G.audio?.play('step', p, 0.7, 0.6);
  },
  prisonBreak(id, burst) {
    const ws = this.prisons.get(id); if (!ws) return;
    for (const w of ws) { if (burst) G.fx.add.burst(w.mesh.position, 50, { speed: 6, life: [0.4, 1], size: [0.35, 0.06], c0: [2.2, 1.7, 0.9], c1: [0.4, 0.32, 0.2], grav: 10, drag: 1, radius: 2 }); w.t = 0; }
    this.prisons.delete(id); if (burst) G.audio?.play('explosion', ws[0].pos, 0.9, 0.7);
  },
  // E utility skills (all arrive from the server so everyone sees the same thing)
  onE(m, at, o, self) {
    const E = TUNE.e;
    if (m.off != null) { // a Cinder Mine went off or expired
      const i = this.mines.findIndex((x) => x.id === m.off);
      if (i >= 0) { this.mines[i].mesh.parent?.remove(this.mines[i].mesh); this.mines.splice(i, 1); }
      if (m.boom) { const c = new THREE.Vector3(...m.boom); G.fx.explosion(_b.copy(c).setY(c.y + 0.3), E.vanguard.r, 'fire', true); G.audio?.play('explosion', c, 0.9, 1); }
      return;
    }
    if (m.theme === 'vanguard') {
      const c = new THREE.Vector3(...m.p);
      const g = new THREE.Group(), disc = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.8, 0.3), transparent: true, opacity: 0.55 }));
      g.add(disc); g.position.set(c.x, c.y + 0.05, c.z); G.levelRoot.add(g);
      this.mines.push({ id: m.id, mesh: g, disc, t: 0, arm: m.arm });
      G.audio?.play('dash', c, 0.5, 0.7);
    } else if (m.theme === 'mender') this.startWave(m.from, new THREE.Vector3(...m.o), new THREE.Vector3(...m.d), m.speed, m.range);
    else if (m.theme === 'conductor') {
      const pts = (m.pts || []).map((a) => new THREE.Vector3(...a));
      const col = [2.5, 4, 10];
      for (let i = 1; i < pts.length; i++) G.fx.lightning([pts[i - 1], pts[i]], col, 0.05, 0.25);
      if (pts.length) { G.fx.impact(pts[pts.length - 1], null, 'storm'); G.audio?.play('thunderclap', pts[pts.length - 1], 0.7, 1.4); }
    } else if (m.theme === 'warden') this.addField('rime', new THREE.Vector3(...m.p), m.s, m.r);
    else if (m.theme === 'bulwark') {
      G.fx.ring(_b.set(at.x, at.y + 0.1, at.z), 0.5, m.r, 0.6, new THREE.Color(1, 0.8, 0.3), 0.6); G.audio?.play('orb', o, 0.7, 0.6);
      if ((m.ids || []).includes(G.pvp?.me)) { G.player.addShield?.(m.absorb || 35, m.s); G.hud?.toast(`Stone Skin: ${m.absorb} damage soaked`); }
    }
  },
  // Rock Spire: a warning ring for `delay` s (dodge it), then a rock spike bursts up and sinks back
  addSpire(c, delay, r) {
    const geo = new THREE.ConeGeometry(r * 0.55, 8, 7, 1), mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x7a6646, emissive: new THREE.Color(0.14, 0.09, 0.03), roughness: 0.95, flatShading: true }));
    mesh.position.set(c.x, c.y - 4.2, c.z); mesh.visible = false; G.levelRoot.add(mesh);
    this.spires.push({ c: c.clone(), r, t: -delay, mesh, ring: 0, boom: false });
    G.audio?.play('rumble', c, 0.7, 1);
  },
  updateSpires(dt) {
    for (let i = this.spires.length - 1; i >= 0; i--) {
      const s = this.spires[i]; s.t += dt;
      if (s.t < 0) { // telegraph
        s.ring -= dt; if (s.ring <= 0) { s.ring = 0.18; G.fx.ring(_b.copy(s.c).setY(s.c.y + 0.1), s.r * 0.6, s.r, 0.3, new THREE.Color(1.4, 0.8, 0.2), 0.7); }
        continue;
      }
      if (!s.boom) {
        s.boom = true; s.mesh.visible = true;
        G.fx.explosion(_b.copy(s.c).setY(s.c.y + 0.4), s.r * 1.2, 'fire', true);
        G.fx.add.burst(_a.copy(s.c).setY(s.c.y + 0.5), 90, { speed: 9, life: [0.4, 1.2], size: [0.35, 0.08], c0: [2.2, 1.7, 0.9], c1: [0.4, 0.32, 0.2], grav: 12, drag: 0.8, radius: s.r });
        G.audio?.play('explosion', s.c, 1, 0.5);
        if (Math.hypot(G.player.pos.x - s.c.x, G.player.pos.z - s.c.z) < s.r + 6) G.player.addTrauma?.(0.45);
      }
      const rise = Math.min(1, s.t / 0.12), sink = s.t > 1.3 ? Math.min(1, (s.t - 1.3) / 0.6) : 0;
      s.mesh.position.y = s.c.y - 4.2 + (1 - Math.pow(1 - rise, 3)) * 7.2 - sink * 7.4;
      if (s.t > 1.95) { s.mesh.parent?.remove(s.mesh); s.mesh.geometry.dispose(); s.mesh.material.dispose(); this.spires.splice(i, 1); }
    }
  },
  // Solar Lance: charge (growing fireball between the palms) then a beam. Mine is drawn from my own aim (turn-limited like the
  // server's), everyone else's from the server's beam direction.
  startLance(id, charge, beamS, d, self) {
    this.endLance(id, 'restart');
    const orb = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.9, 0.2), transparent: true, opacity: 0.8, depthWrite: false }));
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 0.7, 0.15), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
    const core = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 1.1), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.visible = core.visible = false; orb.visible = false; G.levelRoot.add(orb, beam, core);
    this.lances.set(id, { self, t: 0, charge, beamS, dir: new THREE.Vector3(...(d || [0, 0, -1])), len: TUNE.f.vanguard.range, orb, beam, core, tick: 0, fired: false });
    G.audio?.play('fireball', null, 0.6, 0.5);
  },
  endLance(id, why) {
    const l = this.lances.get(id); if (!l) return;
    for (const m of [l.orb, l.beam, l.core]) { m.parent?.remove(m); m.geometry.dispose(); m.material.dispose(); }
    this.lances.delete(id);
    if (why === 'hit') { G.audio?.play('empty'); if (l.self) G.hud?.toast('Solar Lance broken'); }
  },
  updateLances(dt) {
    const F = TUNE.f.vanguard, P = G.player;
    for (const [id, l] of [...this.lances]) {
      l.t += dt;
      if (l.t > l.charge + l.beamS + 0.3) { this.endLance(id, 'end'); continue; }
      let from;
      if (l.self) {
        if (!P.alive) { this.endLance(id, 'dead'); continue; }
        const aim = this.aimRay(0), a = G.hands.palmWorld(1, _a), b = G.hands.palmWorld(-1, _b);
        from = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5); from.y -= 0.1;
        if (l.t >= l.charge) { // steer: turn toward the crosshair at most F.turn rad/s (same rule as the server)
          const ang = l.dir.angleTo(aim.d), mx = F.turn * dt;
          if (ang <= mx) l.dir.copy(aim.d); else l.dir.lerp(aim.d, mx / ang).normalize();
          this.lanceSend -= dt; if (this.lanceSend <= 0) { this.lanceSend = 0.05; G.net.send({ t: 'lance', d: [aim.d.x, aim.d.y, aim.d.z].map((v) => +v.toFixed(4)) }); }
          const hit = G.world.raycast(from.x, from.y, from.z, l.dir.x, l.dir.y, l.dir.z, F.range); l.len = hit ? hit.t : F.range;
        } else l.dir.copy(aim.d);
        P.recoil += l.t >= l.charge ? 0.15 : 0;
      } else {
        const peer = G.net.peers.get(id); if (!peer) { this.endLance(id, 'gone'); continue; }
        from = new THREE.Vector3(peer.x, peer.y + 1.3, peer.z).addScaledVector(l.dir, 0.5);
      }
      if (l.t < l.charge) { // growing fireball
        const k = l.t / l.charge;
        l.orb.visible = true; l.orb.position.copy(from); l.orb.scale.setScalar(0.04 + k * 0.2);
        if (Math.random() < 0.3) G.fx.add.emit(from.x + (Math.random() - 0.5) * 1.2, from.y + (Math.random() - 0.5) * 1.2, from.z + (Math.random() - 0.5) * 1.2, 0, 0, 0, 0.3, 0.05, 0.015, [1.2, 0.5, 0.1], [0.5, 0.15, 0.03], 0.35, 0, 0);
        if (Math.random() < 0.08) G.audio?.play('ember', from, 0.3, 0.6 + k);
      } else {
        if (!l.fired) { l.fired = true; l.orb.visible = false; l.beam.visible = l.core.visible = true; G.audio?.play('wrath', from, 0.8, 0.8); }
        const flick = 1 + Math.sin(l.t * 55) * 0.08, len = Math.max(0.5, l.len);
        for (const [m, r] of [[l.beam, 0.22 * flick], [l.core, 0.09 * flick]]) {
          m.position.copy(from).addScaledVector(l.dir, len / 2); m.scale.set(r, len, r); m.quaternion.setFromUnitVectors(_v.set(0, 1, 0), l.dir);
        }
        l.tick -= dt; if (l.tick <= 0) { l.tick = 0.07; const end = _b.copy(from).addScaledVector(l.dir, len); G.fx.add.burst(end, 4, { speed: 5, life: [0.2, 0.5], size: [0.2, 0.04], c0: [1.5, 0.8, 0.2], c1: [0.5, 0.1, 0.01], drag: 2 }); G.audio?.play('ember', end, 0.3, 0.7); }
      }
    }
  },
  // Maelstrom: the launched sphere (drawn from the server's start/direction, ends on the server's word), and the whirlpool trap
  startOrb(id, o, d, speed, range) {
    this.endOrb(id);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.2, 2), transparent: true, opacity: 0.6, depthWrite: false }));
    mesh.scale.setScalar(0.7); mesh.position.copy(o).addScaledVector(d, 0.8); G.levelRoot.add(mesh);
    this.orbs.set(id, { mesh, d: d.clone(), speed, left: range });
    G.audio?.play('splash', o, 0.8, 0.7);
  },
  endOrb(id, at) {
    const b = this.orbs.get(id); if (!b) return;
    if (at) { G.fx.explosion(at, 2.5, 'tide'); G.audio?.play('splash', at, 0.8, 0.8); }
    b.mesh.parent?.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); this.orbs.delete(id);
  },
  orbHit(m) {
    this.endOrb(m.from);
    const peer = G.net.peers.get(m.to), mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1, 1.6), transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    mesh.scale.setScalar(1.7);
    if (m.to === G.pvp?.me) { G.audio?.play('splash', null, 1, 0.6); return; } // my own view: the screen tint (updateTrap)
    if (!peer) return;
    G.levelRoot.add(mesh); this.traps.set(m.to, { mesh, t: 0, s: m.s, peer });
    G.audio?.play('splash', new THREE.Vector3(peer.x, peer.y + 1, peer.z), 1, 0.7);
  },
  // Tempest stun: I can't move, cast or shoot; others see sparks round the stunned player
  onStun(m) {
    const P = G.player; this.stun = { t: 0, s: m.s, x: P.pos.x, z: P.pos.z }; G.pvp.injectT = Math.max(G.pvp.injectT || 0, m.s);
    G.renderer.U.uFlash.value = 0.1; G.renderer.U.uFlashColor.value.setRGB(0.5, 0.7, 1); P.addTrauma?.(0.35);
    G.audio?.play('thunder', null, 1, 1.3); G.hud?.toast('STUNNED');
  },
  stunFx(m) {
    if (m.to === G.pvp?.me) return;
    const peer = G.net.peers.get(m.to); if (!peer) return;
    this.stunFx2.set(m.to, { t: 0, s: m.s, peer });
    G.audio?.play('thunder', new THREE.Vector3(peer.x, peer.y + 1, peer.z), 0.7, 1.4);
  },
  onTrap(m) { const P = G.player; this.trap = { t: 0, s: m.s, h: m.h, x: P.pos.x, y: P.pos.y, z: P.pos.z }; G.pvp.injectT = Math.max(G.pvp.injectT || 0, m.s); },
  updateOrbs(dt) {
    for (const b of this.orbs.values()) { const k = b.speed * dt; b.mesh.position.addScaledVector(b.d, k); b.mesh.rotation.y += dt * 6; b.mesh.scale.setScalar(0.7 + Math.sin(performance.now() / 60) * 0.06); G.fx.add.emit(b.mesh.position.x, b.mesh.position.y, b.mesh.position.z, 0, 0, 0, 0.3, 0.1, 0.02, [0.6, 3, 4.5], [0.1, 0.5, 0.8], 0.4, 0, 0); }
    for (const [id, t] of [...this.traps]) {
      t.t += dt; const p = t.peer;
      if (t.t > t.s || !G.net.peers.has(id)) { t.mesh.parent?.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); this.traps.delete(id); continue; }
      t.mesh.position.set(p.x, p.y + 1.1, p.z); t.mesh.rotation.y += dt * 9; t.mesh.scale.setScalar(1.6 + Math.sin(t.t * 12) * 0.08);
      if (Math.random() < 0.5) G.fx.add.emit(p.x + (Math.random() - 0.5) * 2, p.y + Math.random() * 2, p.z + (Math.random() - 0.5) * 2, 0, 2, 0, 0.5, 0.08, 0.02, [0.6, 3, 4.5], [0.1, 0.5, 0.8], 0.4, 0, 0);
    }
    for (const [id, f] of [...this.stunFx2]) {
      f.t += dt; if (f.t > f.s || !G.net.peers.has(id)) { this.stunFx2.delete(id); continue; }
      const p = f.peer; if (Math.random() < 0.7) { const pts = []; for (let k = 0; k <= 4; k++) pts.push(new THREE.Vector3(p.x + (Math.random() - 0.5) * 1.2, p.y + 0.2 + k * 0.5, p.z + (Math.random() - 0.5) * 1.2)); G.fx.lightning(pts, [2.5, 4, 10], 0.04, 0.12); }
    }
    const SU = this.stun, P0 = G.player;
    if (SU) {
      SU.t += dt;
      if (SU.t >= SU.s || !P0.alive) this.stun = null;
      else { P0.pos.x = SU.x; P0.pos.z = SU.z; P0.vel.x = 0; P0.vel.z = 0; G.pvp.injectT = Math.max(G.pvp.injectT || 0, SU.s - SU.t); G.renderer.U.uFlash.value = Math.max(G.renderer.U.uFlash.value, 0.025); G.renderer.U.uFlashColor.value.setRGB(0.5, 0.75, 1); }
    }
    const T = this.trap, P = G.player;
    if (T) { // I am the one in the whirlpool: held in the air, spinning, blue tint
      T.t += dt;
      if (T.t >= T.s || !P.alive) this.trap = null;
      else {
        const k = Math.min(1, T.t / 0.4); P.pos.set(T.x, T.y + T.h * (1 - Math.pow(1 - k, 2)), T.z); P.vel.set(0, 0, 0); P.onGround = false; P.yaw += dt * 2.2;
        G.renderer.U.uFlash.value = Math.max(G.renderer.U.uFlash.value, 0.03); G.renderer.U.uFlashColor.value.setRGB(0.2, 0.7, 1);
        G.pvp.injectT = Math.max(G.pvp.injectT || 0, T.s - T.t);
      }
    }
  },
  // ---- ultimate charge-up (every role): hands pull together, element sparks spiral into the gauntlets, glow + light grow,
  // lens pushes in with a rising shake and a rising charge tone. Everyone sees it on the caster's chest.
  releaseFx(th) { // the moment the energy lets go (mine only; others see the effect itself)
    const col = elook(THEMES[th].element).color;
    G.audio.play('wrath', null, 0.7, 0.9); G.player.addTrauma(0.25, 'ult'); // no full-screen flash: the crosshair stays readable
  },
  startCharge(id, th, s, self) {
    this.endCharge(id);
    const C = CHARGE[th]; if (!C) return;
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: new THREE.Color(...C.c).multiplyScalar(0.1), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
    glow.scale.setScalar(0.15); G.levelRoot.add(glow);
    this.charges.set(id, { th, s, t: 0, self, glow, snd: 0, wrath: false, C });
    if (self) { G.hands?.onWrath(); G.hands?.castBoth(0.5); }
  },
  endCharge(id, cancelled) {
    const c = this.charges.get(id); if (!c) return;
    c.glow.parent?.remove(c.glow); c.glow.material.dispose(); this.charges.delete(id);
    if (c.self) G.player.chargeK = 0;
    if (cancelled) G.audio?.play('empty');
  },
  updateCharges(dt) {
    const P = G.player;
    for (const [id, c] of [...this.charges]) {
      c.t += dt;
      if (c.t > c.s + 0.25 || (c.self && !P.alive)) { this.endCharge(id); continue; }
      const k = Math.min(1, c.t / c.s), C = c.C; let o;
      if (c.self) {
        const aim = this.aimRay(0), a = G.hands.palmWorld(1, _a), b = G.hands.palmWorld(-1, _b);
        o = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5); o.y -= 0.12; // low and out of the crosshair
        P.chargeK = k; P.addTrauma(dt * (0.08 + 0.3 * k));
        if (!c.wrath && c.t > 0.45) { c.wrath = true; G.hands?.onWrath(); }
        if (c.th !== 'vanguard') { this.chargeSend -= dt; if (this.chargeSend <= 0) { this.chargeSend = 0.05; G.net.send({ t: 'lance', d: [aim.d.x, aim.d.y, aim.d.z].map((v) => +v.toFixed(4)), o: round3(aim.o), yaw: +P.yaw.toFixed(4) }); } }
      } else {
        const p = G.net.peers.get(id); if (!p) { this.endCharge(id); continue; }
        const yaw = p.yaw || 0; o = new THREE.Vector3(p.x - Math.sin(yaw) * 0.45, p.y + 1.25, p.z - Math.cos(yaw) * 0.45);
      }
      c.glow.position.copy(o); c.glow.scale.setScalar(0.15 + k * (c.self ? 0.7 : 1.1));
      const R = 2.2 * (1 - 0.8 * k) + 0.25, n = 1 + Math.floor(k * 3), dim = c.self ? 0.22 : 0.35;
      for (let i = 0; i < n; i++) { // sparks spiral inward
        const u = _v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), sp = R / 0.4;
        const px = o.x + u.x * R, py = o.y + u.y * R, pz = o.z + u.z * R;
        G.fx.add.emit(px, py, pz, -u.x * sp - u.z * 3.5, -u.y * sp, -u.z * sp + u.x * 3.5, 0.4, 0.06, 0.015, C.c.map((v) => v * dim), C.c1, 0.35, 0, 0);
      }
      if (c.th === 'conductor' && Math.random() < 0.3) G.fx.lightning([o.clone(), o.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4))], C.c, 0.03, 0.1);
      if (c.th === 'bulwark' && Math.random() < 0.3) G.fx.add.emit(o.x + (Math.random() - 0.5) * 2, o.y - 1.1, o.z + (Math.random() - 0.5) * 2, 0, 3 + Math.random() * 3, 0, 0.5, 0.18, 0.04, C.c, C.c1, 0.8, 9, 0); // pebbles rise from the floor
      G.lights.flash(o, new THREE.Color(C.c[0] / 6, C.c[1] / 6, C.c[2] / 6), 2 + 6 * k, 5, 0.1);
      c.snd -= dt; if (c.snd <= 0) { c.snd = 0.2; G.audio?.play(C.snd, c.self ? null : o, (c.self ? 0.25 : 0.4) + 0.2 * k, 0.55 + k * 0.9); }
      if (c.t >= c.s && !c.done) { c.done = true; G.fx.ring(_b.copy(o), 0.3, 2.4, 0.35, new THREE.Color(...C.c).multiplyScalar(0.3), 0.5); }
    }
  },
  // Tidal Wave: a tall wall of water with a curling crest. It surges forward (drawn from the server's start/direction), shoves
  // what it meets, and when it is spent the crest falls forward and collapses into spray.
  startWave(id, o, d, speed, range) {
    this.endWave(id);
    const W = TUNE.e.mender.half * 2, sh = new THREE.Shape(); // side profile: a swell rising to a crest that curls over the front
    sh.moveTo(-1.6, 0); sh.bezierCurveTo(-1.2, 0.6, -0.8, 2.0, -0.2, 3.1); sh.bezierCurveTo(0.2, 3.7, 0.9, 3.7, 1.2, 3.2); sh.bezierCurveTo(1.3, 2.9, 1.0, 2.7, 0.7, 2.9);
    sh.bezierCurveTo(0.5, 2.2, 0.4, 1.2, 0.5, 0); sh.lineTo(-1.6, 0);
    const geo = new THREE.ExtrudeGeometry(sh, { depth: W, bevelEnabled: false, curveSegments: 10 }); geo.translate(0, 0, -W / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x2f9fd0, emissive: new THREE.Color(0.02, 0.12, 0.2), roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat), g = new THREE.Group(); g.add(mesh);
    const foam = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, W), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.75, 0.85), transparent: true, opacity: 0.6, depthWrite: false })); foam.position.set(1.0, 3.3, 0); g.add(foam);
    g.position.set(o.x + d.x * 1.5, o.y, o.z + d.z * 1.5); g.rotation.y = Math.atan2(-d.z, d.x); g.scale.y = 0.05; G.levelRoot.add(g); // local +x is the travel direction
    this.waves.set(id, { g, mesh, foam, d: d.clone(), speed, t: 0, left: range, dying: 0, W });
    G.audio?.play('rumble', o, 0.7, 1.4); G.audio?.play('splash', o, 0.7, 0.6);
  },
  waveHit(p) { G.fx.add.burst(p.clone().setY(p.y + 1), 40, { speed: 6, life: [0.3, 0.8], size: [0.3, 0.06], c0: [0.8, 2, 2.6], c1: [0.1, 0.4, 0.6], grav: 9, drag: 1.2, radius: 0.8 }); G.audio?.play('splash', p, 0.8, 1); },
  endWave(id, at) {
    const w = this.waves.get(id); if (!w) return;
    if (at && !w.dying) { w.dying = 0.01; return; } // crash first, remove after
    w.g.parent?.remove(w.g); w.mesh.geometry.dispose(); w.mesh.material.dispose(); w.foam.geometry.dispose(); w.foam.material.dispose(); this.waves.delete(id);
  },
  updateWaves(dt) {
    for (const [id, w] of [...this.waves]) {
      w.t += dt;
      if (!w.dying) { w.g.position.addScaledVector(w.d, w.speed * dt); w.g.scale.y = Math.min(1, w.g.scale.y + dt * 6); w.mesh.rotation.z = Math.sin(w.t * 9) * 0.02;
        if (Math.random() < 0.8) G.fx.add.emit(w.g.position.x + w.d.x * 1.0 + (Math.random() - 0.5) * 0.4, w.g.position.y + 3.2, w.g.position.z + w.d.z * 1.0 + (Math.random() - 0.5) * 0.4 + (Math.random() - 0.5) * w.W, w.d.x * 5, 1.5, w.d.z * 5, 0.5, 0.2, 0.04, [0.6, 1.4, 1.8], [0.15, 0.35, 0.5], 0.5, 6, 0);
        if (w.g.scale.y >= 1 && Math.random() < 0.05) G.audio?.play('splash', w.g.position, 0.3, 0.8);
      } else { // the crest falls forward and the wall collapses into spray
        w.dying += dt; const k = Math.min(1, w.dying / 0.55);
        w.g.position.addScaledVector(w.d, w.speed * 0.4 * dt); w.g.scale.y = Math.max(0.02, 1 - k); w.mesh.material.opacity = 0.6 * (1 - k * 0.7); w.g.rotation.z = 0;
        if (w.dying < 0.1 || Math.random() < 0.3) G.fx.add.burst(_a.set(w.g.position.x, w.g.position.y + 0.8, w.g.position.z), 12, { speed: 5, life: [0.3, 0.9], size: [0.4, 0.08], c0: [0.8, 1.8, 2.2], c1: [0.15, 0.4, 0.55], grav: 8, drag: 1.2, radius: w.W / 2 });
        if (w.dying > 0.6) { w.g.parent?.remove(w.g); w.mesh.geometry.dispose(); w.mesh.material.dispose(); w.foam.geometry.dispose(); w.foam.material.dispose(); this.waves.delete(id); G.audio?.play('splash', _a, 0.8, 0.7); }
      }
    }
  },
  // Avalanche snowball (drawn from the server's start/direction, ends on the server's word)
  startBall(id, o, d, speed) {
    this.endBall(id);
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 1), new THREE.MeshStandardMaterial({ color: 0xeaf6ff, emissive: new THREE.Color(0.12, 0.22, 0.3), roughness: 0.9, flatShading: true }));
    mesh.position.copy(o); G.levelRoot.add(mesh);
    this.balls.set(id, { mesh, d: d.clone(), speed, axis: new THREE.Vector3(0, 1, 0).cross(d).normalize() });
    G.audio?.play('lance', o, 0.9, 0.5);
  },
  endBall(id, at) {
    const b = this.balls.get(id); if (!b) return;
    const p = at ? _b.set(at.x, b.mesh.position.y, at.z) : b.mesh.position;
    G.fx.add.burst(p, 80, { speed: 8, life: [0.4, 1.1], size: [0.4, 0.08], c0: [2.4, 4, 5], c1: [0.6, 0.8, 1], grav: 8, drag: 1.2, radius: 1.6 }); G.audio?.play('shatter', p, 0.8, 0.8);
    b.mesh.parent?.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); this.balls.delete(id);
  },
  updateBalls(dt) {
    for (const b of this.balls.values()) {
      b.mesh.position.addScaledVector(b.d, b.speed * dt); b.mesh.rotateOnWorldAxis(b.axis, b.speed * dt / 1.35);
      if (Math.random() < 0.7) G.fx.add.emit(b.mesh.position.x - b.d.x * 1.2 + (Math.random() - 0.5), b.mesh.position.y - 1 + Math.random() * 0.6, b.mesh.position.z - b.d.z * 1.2 + (Math.random() - 0.5), 0, 1.5, 0, 0.6, 0.25, 0.05, [2, 3.5, 4.5], [0.5, 0.7, 0.9], 0.5, 2, 0);
    }
  },
  onKnock(m) { const P = G.player; P.vel.y = m.v; P.onGround = false; G.audio?.play('step', null, 0.8, 0.6); },
  onPull(m) { const P = G.player; P.dashDir.set(m.x, 0, m.z); P.dashSpeed = 14; P.dashT = Math.max(0.1, m.d / 14); G.audio?.play('splash', null, 0.6, 1.2); },
  addField(kind, c, secs, r) {
    const F = kind === 'rime' ? { r } : TUNE.f[kind === 'tempest' ? 'conductor' : 'mender'];
    if (kind === 'tempest') { G.fx.explosion(_a.copy(c).setY(c.y + 1), 4, 'storm'); G.audio?.play('thunder', c, 1, 1); }
    else if (kind === 'rime') G.audio?.play('lance', c, 0.6, 0.8);
    else G.audio?.play('splash', c, 1, 0.8);
    this.fields.push({ kind, c, r: F.r, t: secs, tick: 0 });
  },
  clearFx() { for (const id of [...this.waves.keys()]) this.endWave(id); for (const id of [...this.charges.keys()]) this.endCharge(id); for (const id of [...this.balls.keys()]) this.endBall(id); this.stun = null; this.stunFx2.clear(); this.prisons.clear(); for (const id of [...this.orbs.keys()]) this.endOrb(id); for (const t of this.traps.values()) t.mesh.parent?.remove(t.mesh); this.traps.clear(); this.trap = null; for (const id of [...this.lances.keys()]) this.endLance(id, 'clear'); for (const s of this.spires) s.mesh.parent?.remove(s.mesh); this.spires = []; for (const m of this.mines) m.mesh.parent?.remove(m.mesh); this.fields = []; this.trails = []; this.mines = []; },
  updateFx(dt) {
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const f = this.fields[i]; f.t -= dt; f.tick -= dt;
      if (f.tick <= 0) {
        f.tick = 0.5;
        if (f.kind === 'tempest') {
          G.fx.ring(_b.copy(f.c).setY(f.c.y + 0.1), f.r - 0.5, f.r, 0.5, new THREE.Color(0.5, 0.8, 2), 0.6);
          const x = f.c.x + (Math.random() - 0.5) * f.r * 1.6, z = f.c.z + (Math.random() - 0.5) * f.r * 1.6, pts = [];
          for (let k = 0; k <= 7; k++) pts.push(new THREE.Vector3(x + (Math.random() - 0.5) * (1 - k / 7) * 2, f.c.y + 14 * (1 - k / 7), z + (Math.random() - 0.5) * (1 - k / 7) * 2));
          G.fx.lightning(pts, [2.5, 4, 10], 0.06, 0.15);
          if (Math.random() < 0.4) G.audio?.play('thunder', f.c, 0.4, 1.4);
        } else if (f.kind === 'rime') {
          G.fx.ring(_b.copy(f.c).setY(f.c.y + 0.1), f.r - 0.4, f.r, 0.5, new THREE.Color(1.2, 3, 4), 0.6);
          for (let k = 0; k < 6; k++) G.fx.add.emit(f.c.x + (Math.random() - 0.5) * f.r * 1.8, f.c.y + 0.1, f.c.z + (Math.random() - 0.5) * f.r * 1.8, 0, 1.2, 0, 0.8, 0.12, 0.03, [1.5, 4, 6], [0.3, 0.6, 0.9], 0.6, 0, 0);
        } else {
          G.fx.ring(_b.copy(f.c).setY(f.c.y + 0.1), f.r - 0.5, f.r, 0.5, new THREE.Color(0.4, 2, 1.6), 0.5);
          for (let k = 0; k < 24; k++) G.fx.add.emit(f.c.x + (Math.random() - 0.5) * f.r * 2, f.c.y + 7, f.c.z + (Math.random() - 0.5) * f.r * 2, 0, -14, 0, 0.6, 0.05, 0.02, [1, 4, 3.5], [0.2, 0.6, 0.6], 0.8, 0, 0);
        }
      }
      if (f.t <= 0) this.fields.splice(i, 1);
    }
    this.updateSpires(dt); this.updateLances(dt); this.updateOrbs(dt); this.updateCharges(dt); this.updateBalls(dt); this.updateWaves(dt);
    for (const mn of this.mines) { mn.t += dt; mn.disc.material.opacity = mn.t < mn.arm ? 0.25 : 0.5 + 0.3 * Math.sin(mn.t * 8); }
    // other Vanguards' Flame Dash trails (drawn by spells' trail loop)
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i]; t.t -= dt;
      const p = t.peer, tr = G.spells.trail, last = tr[tr.length - 1];
      if (p && (!last || (last.x - p.x) ** 2 + (last.z - p.z) ** 2 > 1.4)) tr.push({ x: p.x, y: p.y, z: p.z, t: TUNE.q.vanguard.trailS, tick: 0 });
      if (t.t <= 0) this.trails.splice(i, 1);
    }
  },

  // ---- my weapon and skills ----
  update(dt) {
    const P = G.player, pv = G.pvp, S = G.spells;
    this.updateTracers(dt); this.updateFx(dt);
    // kill cam lite: while dead, turn to face whoever killed me
    if (this.camTo != null && !P.alive) {
      const k = G.net.peers.get(this.camTo);
      if (k) { const want = Math.atan2(-(k.x - P.pos.x), -(k.z - P.pos.z)); let d = want - P.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; P.yaw += d * Math.min(1, dt * 4); P.yaw = Math.atan2(Math.sin(P.yaw), Math.cos(P.yaw)); P.pitch *= Math.pow(0.9, dt * 60); }
    }
    Ring.update(dt); // gameplay 66: Duel ring wall, edge glow, hum
    PvpSounds.update(dt, this.srvPhase); // gameplay 65: footsteps, Tree cues, low-Life heartbeat
    Spectate.update(dt, this.srvPhase); // gameplay 61: follow cam (dead / bench), bench free cam
    if (pv.prot > 0) pv.prot = Math.max(0, pv.prot - dt);
    S._updateSkills(dt);
    this.cd -= dt; this.cd2 -= dt; this.qLocal -= dt; this.eLocal -= dt;
    const sp = TUNE.spread;
    this.spread = Math.max(0, this.spread - dt * (sp.maxShot / sp.recover));
    if (this.srvPhase === 'pick' && !this.meRow()?.locked) {
      for (const [k, id] of [['Digit1', 'vanguard'], ['Digit2', 'conductor'], ['Digit3', 'warden'], ['Digit4', 'mender'], ['Digit5', 'bulwark']]) if (Input.hit(k) && !G.pvpUI) this.pick(id);
    }
    // HUD meters: Q cooldown and ult charge (the story HUD reads spells.qCd and player.wrath)
    const th = S.theme?.id;
    pv.qMax = th ? TUNE.q[th].cd : 0; pv.qCd = Math.max(0, this.qLocal); pv.eMax = th ? TUNE.e[th].cd : 0; pv.eCd = Math.max(0, this.eLocal);
    S.qCd = pv.qCd; P.wrath = Math.min(100, (pv.ult / Math.max(1, pv.ultMax)) * 100);
    // frozen at the spawn until the round goes live
    if (this.srvPhase === 'freeze' && this.spawnAt) { P.pos.x = this.spawnAt.x; P.pos.z = this.spawnAt.z; P.vel.x = 0; P.vel.z = 0; }
    if (pv.rules !== 'lastdose') pv.injectT = Math.max(0, (pv.injectT || 0) - dt); // Duel: healing vial / Solar Lance keep the hands busy
    if (pv.rules === 'lastdose') {
      LastDose.update(dt);
      pv.injectT = Math.max(0, (pv.injectT || 0) - dt); pv.immuneT = Math.max(0, (pv.immuneT || 0) - dt);
      if (pv.karma != null && !pv.turned) pv.karma = Math.max(0, Math.min(100, pv.karma + (pv.karmaRate || 0) * dt * (pv.tide?.speed || 1))); // smooth between snapshots
      if (this.srvPhase === 'live' && P.alive && Input.hit('KeyG')) this.inject();
      const tb = typeof document !== 'undefined' && document.querySelector('.tc-btn[data-act=serum]'); if (tb) tb.style.display = '';
    } else { const tb = typeof document !== 'undefined' && document.querySelector('.tc-btn[data-act=serum]'); if (tb) tb.style.display = 'none'; }
    if (this.srvPhase !== 'live' || !P.alive || !th) return;
    if (pv.injectT > 0) return; // hands busy with the serum
    const w = TUNE.lmb[th];
    if (!Input.left) this.cd = Math.max(this.cd, 0);
    if (Input.left && this.cd <= 0) { this.cd += w.rate; this.shoot(th, w); } // carried cooldown: same rate at any Hz
    if (Input.hit('KeyQ')) {
      if (this.qLocal > 0) { G.audio?.play('empty'); G.hud?.toast(`${THEMES[th].name} skill ready in ${Math.ceil(this.qLocal)}s`); }
      else this.castQ(th);
    }
    if (Input.hit('KeyE')) {
      if (this.eLocal > 0) { G.audio?.play('empty'); G.hud?.toast(`Utility ready in ${Math.ceil(this.eLocal)}s`); }
      else this.castE(th);
    }
    if (Input.hit('KeyH') && pv.rules !== 'lastdose') this.drink();
    if (Input.hit('KeyF')) {
      if (pv.ult < pv.ultMax) { G.audio?.play('empty'); G.hud?.toast(`Ultimate ${pv.ult}/${pv.ultMax}: charge it with kills and rounds`); }
      else this.castF(th);
    }
  },
  // Last Dose: inject a serum (1.2 s, hands busy, slowed); the server lowers Mana Deviation when it finishes
  inject() {
    const pv = G.pvp;
    if (!pv || pv.rules !== 'lastdose' || this.srvPhase !== 'live' || !G.player.alive || pv.injectT > 0) return;
    if (!(pv.serums > 0)) { G.audio?.play('empty'); G.hud?.toast('No serums left: take one from a fallen player'); return; }
    pv.injectT = pv.injectMax || 1.2; G.player.slowT = Math.max(G.player.slowT || 0, pv.injectT);
    G.net.send({ t: 'inject' });
    G.hands?.castBoth(0.6); G.audio?.play('inject', null, 0.6);
  },
  onTurned() {
    const P = G.player; if (!P) return;
    P.alive = false; P.health = 0;
    LastDose.turnFx(P.pos);
    G.pvpUI?.turn?.();
  },
  onTurn(m) {
    const pv = G.pvp; if (!pv) return;
    pv.feed.push({ id: ++this.feedId, killer: null, victim: m.id, cause: 'turned', theme: null, slot: null, head: false });
    const pl = pv.players.find((p) => p.id === m.id); if (pl) { pl.alive = false; pl.turned = true; }
    if (m.id === pv.me) { if (!pv.turned) { pv.turned = true; this.onTurned(); } }
    else { const peer = G.net.peers.get(m.id); if (peer) LastDose.turnFx({ x: peer.x, y: peer.y, z: peer.z }); }
  },
  skillMsg(slot) {
    const { o, d } = this.aimRay(0);
    return { t: 'skill', slot, at: this.viewTime(), o: round3(o), d: [d.x, d.y, d.z].map((v) => +v.toFixed(4)), yaw: +G.player.yaw.toFixed(4) };
  },
  castQ(th) {
    this.qLocal = TUNE.q[th].cd;
    G.net.send(this.skillMsg('q'));
    const S = G.spells, P = G.player;
    if (th === 'vanguard') { P.dashReq = true; S.trailT = 0.22; G.audio.play('fireball', null, 0.5, 1.4); }
    else if (th === 'mender') {
      G.fx.ring(_a.set(P.pos.x, P.pos.y + 0.1, P.pos.z), 0.5, TUNE.q.mender.r, 0.7, new THREE.Color(0.4, 2, 1.5), 0.8);
      G.audio.play('chime', null, 0.7, 1.2); G.hands.castBoth(1);
    } else G.hands.castBoth(1); // beacon / wall arrive from the server so everyone sees the same spot
  },
  castE(th) {
    this.eLocal = TUNE.e[th].cd;
    G.net.send(this.skillMsg('e'));
    G.hands.castBoth(0.9);
  },
  drink() {
    const pv = G.pvp, P = G.player;
    if (pv.rules === 'lastdose' || this.srvPhase !== 'live' || !P.alive || pv.injectT > 0) return;
    if (!(pv.heals > 0)) { G.audio?.play('empty'); G.hud?.toast('No healing vials left this round'); return; }
    if (P.health >= (P.maxHealth || TUNE.hp)) { G.hud?.toast('Already at full Life'); return; }
    pv.heals--; pv.injectT = TUNE.heal.drinkS; P.slowT = Math.max(P.slowT || 0, TUNE.heal.drinkS);
    G.net.send({ t: 'drink' }); G.hands?.castBoth(0.6); G.audio?.play('inject', null, 0.6, 1.3);
  },
  castF(th) {
    G.net.send(this.skillMsg('f'));
    G.pvp.ult = 0;
    const P = G.player, S = G.spells;
    this.startCharge(G.pvp.me, th, th === 'vanguard' ? TUNE.f.vanguard.chargeS : TUNE.ult.chargeS, true); // the energy gathers first; the server fires it when the charge is done
  },
  // current inaccuracy in radians: pinpoint when still and rested, wider when moving, airborne or spraying
  inaccuracy() {
    const P = G.player, sp = TUNE.spread;
    const move = Math.min(1, Math.hypot(P.vel.x, P.vel.z) / 6);
    return move * sp.moving + (P.onGround ? 0 : sp.air) + this.spread;
  },
  aimRay(spread) {
    const cam = G.camera, o = cam.getWorldPosition(new THREE.Vector3()), d = cam.getWorldDirection(new THREE.Vector3());
    if (spread > 0) {
      const r = spread * Math.sqrt(Math.random()), a = Math.random() * Math.PI * 2;
      const right = _v.set(1, 0, 0).applyQuaternion(cam.quaternion), up = _b.set(0, 1, 0).applyQuaternion(cam.quaternion);
      d.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
    }
    return { o, d };
  },
  viewTime() { return Math.round(Date.now() + (G.net.clockOff || 0) - (G.net.INTERP_MS ?? 100)); }, // gameplay 65b: exactly the time remote players are drawn at
  shoot(id, w) {
    const P = G.player, { o, d } = this.aimRay(this.inaccuracy());
    this.spread = Math.min(TUNE.spread.maxShot, this.spread + TUNE.spread.perShot);
    G.net.send({ t: 'shot', at: this.viewTime(), o: round3(o), d: [d.x, d.y, d.z].map((v) => +v.toFixed(4)) });
    // instant local tracer from the casting palm (the server decides what it hit)
    const el = THEMES[id].element, side = (this.hand = -(this.hand || 1));
    const hit = G.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, w.range);
    const end = o.clone().addScaledVector(d, hit ? hit.t : w.range);
    const from = G.hands.palmWorld(side, new THREE.Vector3());
    G.hands.cast(side, 1);
    this.tracer(from, end, el, !!hit, true);
    G.audio?.play(el === 'storm' ? 'storm' : el === 'frost' || el === 'tide' ? 'frost' : 'ember', null, 0.55, 0.9 + Math.random() * 0.2);
    P.recoil += el === 'frost' ? 1.4 : 0.7;
    G.renderer.U.uFlash.value = Math.max(G.renderer.U.uFlash.value, 0.04); G.renderer.U.uFlashColor.value.setRGB(...elook(el).color);
  },
  blast() {
    const { o, d } = this.aimRay(0), el = G.spells.theme.element;
    G.net.send({ t: 'blast', at: this.viewTime(), o: round3(o), d: [d.x, d.y, d.z].map((v) => +v.toFixed(4)) });
    const hit = G.world.raycast(o.x, o.y, o.z, d.x, d.y, d.z, TUNE.rmb.range);
    const c = o.clone().addScaledVector(d, hit ? hit.t : TUNE.rmb.range);
    G.hands.castBoth(1.3);
    G.fx.explosion(c, TUNE.rmb.radius, el === 'ember' ? 'fire' : el); G.audio?.play('explosion', c, 0.8);
  },
  tracer(a, b, el, impact, mine) { // mine: my own shot, drawn in my element skin (gameplay 60)
    if (el === 'storm') { G.spells._bolt(a.clone(), b.clone(), mine && SKIN.storm ? SKIN.storm.hdr : null); if (impact) G.fx.impact(b.clone(), null, 'storm'); return; }
    tracerGeo ??= (() => { const g = new THREE.CylinderGeometry(0.02, 0.02, 1, 5); g.rotateX(Math.PI / 2); g.translate(0, 0, 0.5); return g; })();
    const c = (mine ? elook(el) : ELEMENTS[el]).hdr;
    const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(c[0], c[1], c[2]), transparent: true, opacity: 0.9 }));
    const len = a.distanceTo(b);
    m.position.copy(a); m.lookAt(b); m.scale.set(1, 1, Math.min(len, 6));
    G.levelRoot.add(m);
    this.tracers.push({ m, a: a.clone(), b: b.clone(), len, s: 0, impact, el });
  },
  updateTracers(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.s += dt * 160;
      const k = Math.min(1, t.s / t.len);
      t.m.position.lerpVectors(t.a, t.b, k);
      t.m.scale.z = Math.max(0.01, Math.min(6, t.len * (1 - k)));
      if (k >= 1) { t.m.parent?.remove(t.m); t.m.material.dispose(); this.tracers.splice(i, 1); if (t.impact) G.fx.impact(t.b, null, t.el); }
    }
  },
};
Locker.init();
