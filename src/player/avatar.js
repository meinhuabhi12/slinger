// PvP avatar: a squad member in a SLINGER bodysuit (the body every remote player wears; Net builds the name tag + rim).
// Was makeSleeper in levels/pods.js before the PvP-only strip (main-063).
import * as THREE from 'three';
import { M, glowMat } from '../engine/materials.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const GC = {};
const geo = (k, f) => { if (!GC[k]) { GC[k] = f(); GC[k].userData.shared = true; } return GC[k]; };
// A crew figure in a SLINGER bodysuit. o.suit / o.accent / o.hair colours.
const SMAT = {};
const smat = (k, f) => SMAT[k] || (SMAT[k] = f());
export function makeAvatar(o = {}) {
  const g = new THREE.Group();
  const suit = smat('s' + (o.suit ?? 0x2a2e36), () => new THREE.MeshStandardMaterial({ color: o.suit ?? 0x2a2e36, roughness: 0.55, metalness: 0.25 }));
  const skin = M.skin;
  const hair = smat('h' + (o.hair ?? 0x1a1410), () => new THREE.MeshStandardMaterial({ color: o.hair ?? 0x1a1410, roughness: 0.8 }));
  const ac = o.accent ?? [0.3, 1.2, 1.8];
  const accent = smat('a' + ac.join(','), () => glowMat(...ac));
  // o.lo: coarse shapes for figures seen through frosted glass (gameplay 48: 3.4k -> ~1.2k tris)
  const lo = o.lo ? 'lo' : '', q = (a, b) => (lo ? b : a);
  const cap = (r, l) => geo(`slp_cap${r}_${l}${lo}`, () => new THREE.CapsuleGeometry(r, l, q(4, 2), q(10, 6)));
  const add = (gg, m, x, y, z, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { const ms = new THREE.Mesh(gg, m); ms.position.set(x, y, z); ms.rotation.set(rx, 0, rz); ms.scale.set(sx, sy, sz); g.add(ms); return ms; };
  for (const s of [-1, 1]) {
    add(cap(0.1, 0.72), suit, s * 0.11, 0.47, 0);
    add(cap(0.065, 0.5), suit, s * 0.3, 1.12, 0, 0, s * 0.12);
    add(geo('slp_hand' + lo, () => new THREE.SphereGeometry(0.06, q(8, 5), q(6, 4))), skin, s * 0.34, 0.8, 0);
  }
  add(cap(0.19, 0.42), suit, 0, 1.17, 0, 0, 0, 1.15, 1, 0.72);
  add(geo('slp_stripe', () => new THREE.BoxGeometry(0.05, 0.42, 0.02)), accent, 0, 1.2, 0.145);
  add(geo('slp_neck' + lo, () => new THREE.CylinderGeometry(0.055, 0.06, 0.1, q(8, 5))), skin, 0, 1.52, 0);
  add(geo('slp_head' + lo, () => new THREE.SphereGeometry(0.125, q(14, 8), q(10, 6))), skin, 0, 1.67, 0.01, 0, 0, 0.9, 1.08, 1);
  add(geo('slp_hair' + lo, () => new THREE.SphereGeometry(0.135, q(14, 8), q(8, 4), 0, Math.PI * 2, 0, Math.PI * 0.55)), hair, 0, 1.69, -0.01, -0.2);
  if (!lo) for (const s of [-1, 1]) add(geo('slp_eye', () => new THREE.SphereGeometry(0.017, 8, 6)), smat('eye', () => new THREE.MeshStandardMaterial({ color: 0x15100c, roughness: 0.4 })), s * 0.042, 1.69, 0.118);
  if (o.longHair) add(geo('slp_long', () => new THREE.CapsuleGeometry(0.1, 0.22, 4, 8)), hair, 0, 1.52, -0.08, 0, 0, 1.25, 1, 0.6);
  // gameplay 62: one mesh per material (suit, skin, hair, accent, eyes) instead of ~13 parts: 9 remote players were
  // ~390 draw calls with shadows and enemy rims, now ~100. The pose is static, so the merged geometry is shared by
  // every avatar with the same shape (lo / long hair).
  if (!o.parts) {
    const role = new Map([[suit, 's'], [skin, 'k'], [hair, 'h'], [accent, 'a']]), groups = new Map();
    g.updateMatrixWorld(true);
    for (const m of [...g.children]) { if (!m.isMesh) continue; const r = role.get(m.material) || 'e'; if (!groups.has(r)) groups.set(r, { mat: m.material, ms: [] }); groups.get(r).ms.push(m); g.remove(m); }
    const shape = `${lo}${o.longHair ? 'L' : ''}`;
    for (const [r, { mat, ms }] of groups) {
      const mg = geo(`avm_${shape}_${r}`, () => mergeGeometries(ms.map((m) => { const c = m.geometry.clone(); m.updateMatrix(); c.applyMatrix4(m.matrix); return c; })));
      const mesh = new THREE.Mesh(mg, mat); mesh.castShadow = true; g.add(mesh);
    }
  } else g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  if (o.scale) g.scale.setScalar(o.scale);
  return g;
}

