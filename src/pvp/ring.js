// gameplay 66: the Duel closing ring (server/pvp.js tickRing). Draws G.pvp.ring = { r, in, end, r1 } from the server:
// a red-orange wall round the map centre, a red screen-edge glow when you are outside it or within 2 m of it, and the
// sounds: a loud two-tone warning when it is about to close (pvfx 'ring'), a low hum near the wall, a sizzle each burn.
import * as THREE from 'three';
import { G } from '../game/ctx.js';

export const Ring = {
  wall: null, glow: 0, glowOn: false, humT: 0, burnT: 0,
  ensure() {
    if (this.wall && this.wall.parent === G.levelRoot) return true;
    if (!G.levelRoot) return false;
    const g = new THREE.CylinderGeometry(1, 1, 9, 72, 1, true);
    this.wall = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.5, 0.25), transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    this.wall.position.set(0, 4.5, 0); this.wall.frustumCulled = false; this.wall.visible = false; this.wall.renderOrder = 4;
    G.levelRoot.add(this.wall);
    return true;
  },
  // the server's warning (in > 0) and the moment it starts closing (in = 0)
  onFx(m) {
    G.pvpUI?.banner?.('The ring closes', m.in > 0 ? `Get to the centre: the ring starts closing in ${m.in} s` : 'Stay inside: the ring burns');
    G.audio?.play('ringWarn', null, 1, m.in > 0 ? 1 : 1.25);
  },
  update(dt) {
    const pv = G.pvp, R = pv?.on && pv.rules !== 'lastdose' ? pv.ring : null;
    if (!R || R.r >= 200 || !this.ensure()) { if (this.wall) this.wall.visible = false; this.edge(0, dt); return; }
    const now = G.time, r = Math.max(0.1, R.r);
    this.wall.visible = true; this.wall.scale.set(r, 1, r);
    this.wall.material.opacity = 0.2 + 0.08 * Math.sin(now * 3);
    const P = G.player, d = Math.hypot(P.pos.x, P.pos.z), out = d > r;
    this.edge(!P.alive ? 0 : out ? 1 : d > r - 2 ? 0.35 * (1 - (r - d) / 2) : 0, dt);
    if (!P.alive) return;
    if ((this.humT -= dt) <= 0 && d > r - 3) { this.humT = 0.9; G.audio?.play('ringHum', { x: P.pos.x * r / Math.max(d, 0.1), y: 1.5, z: P.pos.z * r / Math.max(d, 0.1) }, 0.7, 1, { maxD: 12 }); }
    if (out && (this.burnT -= dt) <= 0) { this.burnT = 0.5; G.audio?.play('ringBurn', null, 0.8); }
  },
  // red edge glow (the Mana Deviation tint is purple; LastDose is off in Duel so the post uniforms are free)
  edge(v, dt) {
    this.glow += (v - this.glow) * Math.min(1, dt * 5);
    const U = G.renderer?.U; if (!U) return;
    const k = this.glow;
    if (k > 0.001 || this.glowOn) { U.uTint.value.setRGB(1 + 0.25 * k, 1 - 0.2 * k, 1 - 0.25 * k); U.uVig.value = 1 + 1.2 * k; this.glowOn = k > 0.001; }
  },
  clear() { if (this.glowOn) this.edge(0, 1); this.wall = null; this.glow = 0; },
};
