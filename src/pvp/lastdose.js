// Last Dose (gameplay 49) client visuals: the central Tree of Life sapling and its root ring, the Deviation Tide wall,
// serum vials on the floor, and the Mana Deviation feel (heartbeat from 80, purple edge tint, the turn). Rules are on the server
// (server/pvp.js); this only draws G.pvp. Perf-light: the sapling is 3 merged meshes, the tide 1 open cylinder,
// vials one instanced mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G } from '../game/ctx.js';
import { TeamColors } from './teamcolors.js';

const MAX_VIALS = 32;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function rnd(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

// a young Tree of Life in the ch0 style (pale bark, teal veins, translucent teal-gold canopy) at ~0.35 scale
export function buildSapling(x, y, z, scale = 1) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(scale); g.userData.noCull = true;
  const r = rnd(777), bark = [], veins = [], leaf = [];
  // gameplay 48: ~3.8k -> ~2.4k triangles a sapling (story levels place three)
  const tube = (pts, rad, list, seg = 8, rs = 5) => list.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, rad, rs, false));
  const TH = 2.1;
  bark.push(new THREE.CylinderGeometry(0.28, 0.42, TH, 10, 1).translate(0, TH / 2 - 0.05, 0));
  for (let i = 0; i < 5; i++) {
    const a0 = (i / 5) * Math.PI * 2 + r() * 0.3, pts = [], vp = [];
    for (let k = 0; k <= 6; k++) { const h = k / 6, rr = 0.26 + 0.25 * (1 - h) ** 2, a = a0 + h * 1.4; pts.push(V(Math.sin(a) * rr, h * TH, Math.cos(a) * rr)); if (h < 0.5) vp.push(V(Math.sin(a + 0.6) * (rr + 0.06), h * TH, Math.cos(a + 0.6) * (rr + 0.06))); }
    tube(pts, 0.13, bark); tube(vp, 0.018, veins, 6, 3);
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + r() * 0.4, R = 1.3 + r() * 0.7, y0 = 1.7 + r() * 0.2;
    tube([V(Math.sin(a) * 0.2, y0, Math.cos(a) * 0.2), V(Math.sin(a) * R * 0.5, y0 + 0.35, Math.cos(a) * R * 0.5), V(Math.sin(a + 0.2) * R, y0 + 0.6, Math.cos(a + 0.2) * R)], 0.07, bark, 6, 4);
    for (let k = 0; k < 2; k++) leaf.push(new THREE.IcosahedronGeometry(0.65 + r() * 0.4, 1).translate(Math.sin(a + k * 0.4) * R * (0.65 + k * 0.3), y0 + 0.7 + r() * 0.5, Math.cos(a + k * 0.4) * R * (0.65 + k * 0.3)));
  }
  // roots spreading over the floor out toward the safe ring
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + r() * 0.3; tube([V(Math.sin(a) * 0.3, 0.15, Math.cos(a) * 0.3), V(Math.sin(a) * 1.2, 0.05, Math.cos(a) * 1.2), V(Math.sin(a + 0.15) * 2.4, -0.05, Math.cos(a + 0.15) * 2.4)], 0.07, veins, 6, 3); }
  const strip = (list) => { for (const q of list) { for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); } const m = mergeGeometries(list.map((q) => (q.index ? q.toNonIndexed() : q))); list.forEach((q) => q.dispose()); return m; };
  const barkM = new THREE.MeshStandardMaterial({ color: 0xd8d0c2, roughness: 0.62, emissive: 0x20302c, emissiveIntensity: 0.4 });
  const veinM = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45 * 2.2, 1.05 * 2.2, 0.95 * 2.2) });
  const leafM = new THREE.MeshStandardMaterial({ color: 0x9fe8d0, emissive: 0x3a8a70, emissiveIntensity: 0.7, transparent: true, opacity: 0.55, roughness: 0.4, depthWrite: false });
  g.add(new THREE.Mesh(strip(bark), barkM), new THREE.Mesh(strip(veins), veinM), new THREE.Mesh(strip(leaf), leafM));
  g.children[2].renderOrder = 2;
  return g;
}

export const LastDose = {
  root: null, tree: null, ring: null, tide: null, vials: null, beatT: 0, tint: 0,
  // build once the arena has loaded (levelRoot owns everything, so leaving the arena disposes it)
  ensure() {
    const pv = G.pvp;
    if (!pv?.on || pv.rules !== 'lastdose' || !G.levelRoot || !pv.tree) return false;
    if (this.root && this.root.parent === G.levelRoot) return true;
    const root = this.root = new THREE.Group(); root.userData.noCull = true; G.levelRoot.add(root);
    const t = pv.tree;
    root.add(this.tree = buildSapling(t.x, t.y, t.z));
    // root ring on the floor: the safe zone edge (teal = held by my team, red = enemy/contested, white = open)
    const rg = new THREE.RingGeometry(t.r - 0.18, t.r, 64); rg.rotateX(-Math.PI / 2);
    this.ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.position.set(t.x, 0.04, t.z); root.add(this.ring);
    // the Deviation Tide: an open purple wall at the safe radius
    const cg = new THREE.CylinderGeometry(1, 1, 7, 72, 1, true);
    this.tide = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.35, 1.6), transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    this.tide.position.set(t.x, 3.5, t.z); this.tide.frustumCulled = false; this.tide.visible = false; root.add(this.tide);
    // serum vials
    const vg = new THREE.CapsuleGeometry(0.09, 0.22, 3, 8);
    this.vials = new THREE.InstancedMesh(vg, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.6, 1.4) }), MAX_VIALS);
    this.vials.count = 0; this.vials.frustumCulled = false; this.vials.userData.noCull = true; root.add(this.vials);
    return true;
  },
  update(dt) {
    const pv = G.pvp;
    if (!this.ensure()) { this.setTint(0, dt); return; }
    const t = pv.tree, me = pv.myTeam, now = G.time;
    // ring colour by holder
    // gameplay 63: an enemy-held / contested ring uses the colour-blind enemy colour when one is picked in Settings
    const fh = TeamColors.mode && TeamColors.mode !== 'default' ? G.teamColors.foeHex : null, foeC = fh != null ? [((fh >> 16) & 255) / 116, ((fh >> 8) & 255) / 116, (fh & 255) / 116] : [2.2, 0.4, 0.3];
    const col = t.holder === me ? [0.4, 2.2, 1.8] : t.holder === 'contested' ? (Math.sin(now * 14) > 0 ? foeC : foeC.map((v) => v * 0.28)) : t.holder ? foeC : [1.2, 1.2, 1.1];
    this.ring.material.color.setRGB(...col);
    this.tree.children[1].material.color.setRGB(0.45 * 2.2, 1.05 * 2.2 * (t.holder === me ? 1.3 : 1), 0.95 * 2.2);
    // tide wall
    const r = pv.tide?.r ?? 999;
    this.tide.visible = r < 200;
    if (this.tide.visible) { this.tide.scale.set(Math.max(0.1, r), 1, Math.max(0.1, r)); this.tide.material.opacity = 0.18 + 0.06 * Math.sin(now * 2.2); }
    // vials, bobbing
    const list = pv.vials || [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1);
    this.vials.count = Math.min(MAX_VIALS, list.length);
    for (let i = 0; i < this.vials.count; i++) { const v = list[i]; q.setFromAxisAngle(_up, now * 2 + i); m.compose(_p.set(v.x, (v.y || 0) + 0.45 + Math.sin(now * 3 + i) * 0.08, v.z), q, s); this.vials.setMatrixAt(i, m); }
    this.vials.instanceMatrix.needsUpdate = true;
    this.feel(pv.turned ? 0 : pv.karma ?? 0, dt);
  },
  // Mana Deviation feel (PvP and story): purple edges from 60, heartbeat from 80
  feel(k, dt) {
    this.setTint(k > 60 ? Math.min(1, (k - 60) / 40) : 0, dt);
    if (k >= 80 && G.player.alive && (this.beatT -= dt) <= 0) { this.beatT = 1.4 - (k - 80) / 30; G.audio?.play('heart', null, 0.5 + (k - 80) / 40); }
  },
  setTint(v, dt) {
    this.tint += (v - this.tint) * Math.min(1, dt * 3);
    const U = G.renderer?.U; if (!U) return;
    const k = this.tint;
    if (k > 0.001 || this.tinted) { U.uTint.value.setRGB(1 + 0.12 * k, 1 - 0.18 * k, 1 + 0.2 * k); U.uVig.value = 1 + 0.8 * k; this.tinted = k > 0.001; }
  },
  // I turned: grey-purple flash, karma mist where I stood, collapse (PEGI 12: no gore)
  turnFx(pos) {
    const U = G.renderer.U; U.uFlash.value = 0.6; U.uFlashColor.value.setRGB(0.7, 0.2, 1);
    G.fx.add.burst(_p.set(pos.x, pos.y + 1, pos.z), 70, { speed: 2.5, up: 1.5, life: [0.8, 1.8], size: [0.35, 0.1], c0: [1.2, 0.4, 1.8], c1: [0.2, 0.05, 0.3], grav: -1, drag: 1.2, radius: 0.6 });
    G.audio?.play('wail', pos, 0.8); G.audio?.play('death', null, 0.7);
  },
  clear() { this.root = null; this.tree = null; this.ring = null; this.tide = null; this.vials = null; if (this.tinted) this.setTint(0, 1); },
};
const _up = new THREE.Vector3(0, 1, 0), _p = new THREE.Vector3();
