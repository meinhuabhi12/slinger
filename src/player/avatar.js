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


// ---------------------------------------------------------------------------------------------------------------
// The eight character models (tools/blender/characters.py -> src/player/glb/characters.js): Kael, Sable, Oren, Nadia,
// Wren, Elite Kael, Revenant Sable, Patient Zero. All the same height (1.775-1.80 m) on one shared skeleton; the
// hitboxes are the server's and don't depend on the skin. The glb's skin is baked to the rest
// pose (walk.js swings the limbs in the shader): per character two shared geometries (body + glow) = 2 draw calls per avatar (the old body was 4-5).
// Decoded on first use; until then makeCharacter returns null and the caller shows the old procedural body.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CHAR_GLB } from './glb/characters.js';
import { limbOf } from './walk.js';

const MODELS = {};
export const AvatarModels = { version: 0, ids: Object.keys(CHAR_GLB) };
const gunzip = (b64) => {
  const s = atob(b64), u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
};
export function loadCharacterModel(id) {
  if (!CHAR_GLB[id] || MODELS[id] !== undefined) return;
  MODELS[id] = 'loading';
  gunzip(CHAR_GLB[id]).then((buf) => new GLTFLoader().parse(buf, '', (gl) => {
    const parts = [];
    gl.scene.updateMatrixWorld(true);
    gl.scene.traverse((m) => {
      if (!m.isMesh) return;
      const src = m.geometry, geo = new THREE.BufferGeometry();
      for (const k of ['position', 'normal', 'color']) geo.setAttribute(k, src.getAttribute(k).clone());
      // which limb each vertex belongs to (rigid weights), for the walk in walk.js
      const ji = src.getAttribute('skinIndex'), limb = new Float32Array(src.getAttribute('position').count);
      if (ji && m.skeleton) for (let i = 0; i < limb.length; i++) limb[i] = limbOf(m.skeleton.bones[ji.getX(i)]?.name);
      geo.setAttribute('limb', new THREE.BufferAttribute(limb, 1));
      geo.setIndex(src.index.clone()); geo.applyMatrix4(m.matrixWorld); geo.computeBoundingSphere();
      geo.userData.shared = true;
      parts.push({ geo, glow: /GLOW/.test(m.material?.name || '') });
    });
    MODELS[id] = parts; AvatarModels.version++;
  }, () => { MODELS[id] = null; })).catch(() => { MODELS[id] = null; });
}
const bodyMat = () => smat('chBody', () => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.12 }); m.userData.shared = true; return m; });
// o.gold: level-40 gold veins (every glow line turns gold for the other players)
const glowMatC = (gold) => smat(gold ? 'chGlowG' : 'chGlow', () => { const m = gold ? new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.9, 0.4) }) : new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(2.2, 2.2, 2.2) }); m.userData.shared = true; return m; });
export function makeCharacter(id, o = {}) {
  const parts = MODELS[id];
  if (parts === undefined) loadCharacterModel(id);
  if (!Array.isArray(parts)) return null;
  const g = new THREE.Group();
  for (const p of parts) { const m = new THREE.Mesh(p.geo, p.glow ? glowMatC(!!o.gold) : bodyMat()); m.castShadow = !p.glow; g.add(m); }
  return g;
}
