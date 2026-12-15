// gameplay 61: spectating. Dead players (after ~2.5 s of kill cam) follow a living teammate; benched players can
// follow anyone in the match or fly a free cam. While spectating, enemy outlines are hidden (net.js reads
// G.pvp.spec.on), so a dead or benched player can't call out enemies through walls.
//   LMB = next player, RMB = previous, V = free cam on/off (bench only).
// G.pvp.spec (for the HUD) = { on, mode: 'follow'|'free', id, name, theme, team, hp, max, alive, index, count, canFree }
// or null when not spectating.
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { Input } from '../engine/input.js';

const KILLCAM_S = 2.5, DIST = 3.2, UP = 2.1, FREE_SPEED = 9;
const _p = new THREE.Vector3(), _l = new THREE.Vector3(), _c = new THREE.Vector3();

export const Spectate = {
  deadT: 0, id: null, free: false, cam: null, hinted: false,

  reset() { this.deadT = 0; this.id = null; this.free = false; this.cam = null; this.hinted = false; if (G.pvp) G.pvp.spec = null; },
  // who I may watch: dead = my living teammates; bench = every living player in the match
  targets(bench) {
    const pv = G.pvp, peers = G.net?.peers; if (!pv || !peers) return [];
    const benchIds = new Set((pv.bench || []).map((b) => b.id));
    return pv.players.filter((p) => p.id !== pv.me && p.alive !== false && !benchIds.has(p.id) && peers.has(p.id) && (bench || p.team === pv.myTeam));
  },
  // called by Pvp.update every frame, after the player's own camera; returns true while it owns the camera
  update(dt, phase) {
    const pv = G.pvp, P = G.player;
    const bench = !!pv?.benched, dead = !P.alive && (phase === 'live' || phase === 'end');
    if (!pv?.on || G.range || (!bench && !dead)) { if (pv?.spec) this.reset(); this.deadT = 0; return false; }
    this.deadT += dt;
    if (!bench && this.deadT < (pv.recap?.cause === 'kill' ? KILLCAM_S : 1.2)) return false; // kill cam lite first
    const list = this.targets(bench);
    // pick / keep / cycle the target
    let i = list.findIndex((p) => p.id === this.id);
    if (Input.leftPressed && list.length) { i = (i + 1) % list.length; this.free = false; }
    else if (Input.rightPressed && list.length) { i = (i - 1 + list.length) % list.length; this.free = false; }
    if (i < 0 && list.length) i = 0;
    if (bench && Input.hit('KeyV')) { this.free = !this.free; if (this.free) this.startFree(); }
    if (!bench) this.free = false;
    const t = i >= 0 ? list[i] : null; this.id = t?.id ?? null;
    const peer = t ? G.net.peers.get(t.id) : null;
    if (!bench && !peer) { if (pv.spec) this.reset(); this.deadT = KILLCAM_S; return false; } // nobody left to watch: stay on my death cam
    const mode = this.free ? 'free' : peer ? 'follow' : 'free';
    if (mode === 'free' && !this.cam) this.startFree();
    pv.spec = { on: true, mode, id: t?.id ?? null, name: t?.name ?? null, theme: t?.theme ?? null, team: t?.team ?? null,
      hp: peer ? peer.s.hp ?? t.hp : null, max: peer ? peer.s.max ?? pv.hpMax : null, alive: t ? t.alive !== false : false,
      index: i, count: list.length, canFree: bench };
    if (!this.hinted) { this.hinted = true; G.hud?.hint?.(bench ? 'Sitting out: click to switch player, V for free cam' : 'Spectating: click to switch teammate', 4); }
    const cam = G.camera;
    if (mode === 'follow') this.follow(cam, peer, dt);
    else this.fly(cam, dt);
    return true;
  },
  // third person over the shoulder, pulled in when a wall is behind them
  follow(cam, peer, dt) {
    const yaw = peer.yaw, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const head = _l.set(peer.x, peer.y + 1.6, peer.z);
    _p.set(peer.x - fx * DIST + Math.cos(yaw) * 0.45, peer.y + UP, peer.z - fz * DIST - Math.sin(yaw) * 0.45);
    const d = _c.subVectors(_p, head), L = d.length(); d.divideScalar(L || 1);
    const hit = G.world?.raycast?.(head.x, head.y, head.z, d.x, d.y, d.z, L);
    if (hit && hit.t < L) _p.copy(head).addScaledVector(d, Math.max(0.4, hit.t - 0.3));
    const k = this.cam ? Math.min(1, dt * 10) : 1;
    this.cam = (this.cam || _p.clone()).lerp(_p, k);
    cam.position.copy(this.cam);
    cam.rotation.order = 'YXZ'; cam.rotation.z = 0;
    cam.lookAt(head.x + fx * 6, head.y - 0.2, head.z + fz * 6);
  },
  startFree() {
    const c = G.camera.position; this.cam = c.clone(); if (this.cam.y < 2) this.cam.y = 4;
  },
  // bench free cam: WASD + mouse look, Space up, C down, Shift fast; kept inside the arena
  fly(cam, dt) {
    const P = G.player, sp = FREE_SPEED * (Input.down('ShiftLeft') ? 2.2 : 1) * dt;
    const yaw = P.yaw, pitch = P.pitch, fx = -Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(yaw) * Math.cos(pitch);
    const p = this.cam || (this.cam = cam.position.clone());
    if (Input.down('KeyW')) { p.x += fx * sp; p.y += fy * sp; p.z += fz * sp; }
    if (Input.down('KeyS')) { p.x -= fx * sp; p.y -= fy * sp; p.z -= fz * sp; }
    if (Input.down('KeyA')) { p.x -= Math.cos(yaw) * sp; p.z += Math.sin(yaw) * sp; }
    if (Input.down('KeyD')) { p.x += Math.cos(yaw) * sp; p.z -= Math.sin(yaw) * sp; }
    if (Input.down('Space')) p.y += sp; if (Input.down('KeyC')) p.y -= sp;
    const b = G.level?.bounds; if (b) { p.x = Math.max(b.minX, Math.min(b.maxX, p.x)); p.z = Math.max(b.minZ, Math.min(b.maxZ, p.z)); }
    p.y = Math.max(0.6, Math.min(28, p.y));
    cam.position.copy(p); cam.rotation.order = 'YXZ'; cam.rotation.set(pitch, yaw, 0);
  },
};
