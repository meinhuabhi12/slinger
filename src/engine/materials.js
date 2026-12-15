// Shared texture + material registry.
import * as THREE from 'three';
import { genTexture, makeDataTex, RECIPES, glowTexture, runeTexture, ringTexture } from './textures.js';

export const T = {};
export const M = {};

const nextFrame = () => new Promise((r) => setTimeout(r, 0));

const TEX_LIST = [
  ['bricks', 256, 3], ['blocks', 256, 3], ['flagstone', 256, 3], ['grass', 256, 2], ['deadgrass', 256, 2],
  ['dirt', 256, 2], ['mud', 256, 2], ['rock', 256, 3], ['wood', 256, 2], ['bark', 256, 3], ['roof', 256, 3],
  ['ossuary', 512, 4], ['plaster', 256, 1.5], ['skin', 256, 1], ['rotskin', 256, 2], ['cloth', 256, 1.5],
  ['leather', 256, 2], ['metal', 256, 1.5], ['needles', 256, 2], ['moss', 256, 2], ['water', 256, 3],
];

function std(t, o = {}) {
  const m = new THREE.MeshStandardMaterial({
    map: t ? t.map : null,
    normalMap: t ? t.normal : null,
    color: o.color ?? 0xffffff,
    roughness: o.rough ?? 0.85,
    metalness: o.metal ?? 0,
  });
  if (o.ns !== undefined) m.normalScale.set(o.ns, o.ns);
  if (o.emissive !== undefined) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.ei ?? 1; }
  if (o.side) m.side = o.side;
  if (o.transparent) { m.transparent = true; m.opacity = o.opacity ?? 1; m.depthWrite = o.depthWrite ?? true; }
  return m;
}

// HDR color helper for unlit glowing materials (values > 1 bloom)
export function glowMat(r, g, b, o = {}) {
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), fog: o.fog ?? true });
  if (o.additive) { m.blending = THREE.AdditiveBlending; m.transparent = true; m.depthWrite = false; }
  if (o.opacity !== undefined) { m.transparent = true; m.opacity = o.opacity; }
  if (o.side) m.side = o.side;
  return m;
}

// Procedural textures are generated lazily: buildMaterials() makes empty placeholders (same texture objects for the
// whole session, so materials and level code can hold them), and the pixels are filled on demand:
// fillTexturesIn(root) before a scene is first drawn, fillAllTextures() in the background after the title shows.
const LAZY = new Map(); // name -> [size, normalStrength] still waiting for pixels
export function fillTexture(name) {
  const job = LAZY.get(name); if (!job) return false;
  LAZY.delete(name);
  const g = genTexture(job[0], RECIPES[name], job[1]), t = T[name];
  t.map.image.data = g.map.image.data; t.map.needsUpdate = true;
  t.normal.image.data = g.normal.image.data; t.normal.needsUpdate = true;
  return true;
}
// fill every lazy texture used by meshes under root (call before the first frame that shows them)
export function fillTexturesIn(root) {
  const names = new Set();
  root.traverse((o) => { if (!o.material) return; for (const m of Array.isArray(o.material) ? o.material : [o.material]) for (const t of [m.map, m.normalMap]) if (t?.userData.lazyName && LAZY.has(t.userData.lazyName)) names.add(t.userData.lazyName); });
  for (const n of names) fillTexture(n);
  return names.size;
}
export const texturesPending = () => LAZY.size;
let fillAll = null;
// generate the rest one texture per macrotask so the page stays responsive
export function fillAllTextures() {
  if (!fillAll) fillAll = (async () => { for (const n of [...LAZY.keys()]) { fillTexture(n); await nextFrame(); } })();
  return fillAll;
}

export async function buildMaterials(progress) {
  for (let i = 0; i < TEX_LIST.length; i++) {
    const [name, size, ns] = TEX_LIST[i];
    const map = makeDataTex(new Uint8Array(size * size * 4), size, true), normal = makeDataTex(new Uint8Array(size * size * 4), size, false);
    map.userData.lazyName = normal.userData.lazyName = name;
    T[name] = { map, normal };
    LAZY.set(name, [size, ns]);
  }
  progress(1);
  T.glow = glowTexture();
  T.rune = runeTexture();
  T.ring = ringTexture();
  // the global texture set lives for the whole session: level unloads must not dispose it
  for (const v of Object.values(T)) for (const t of v?.isTexture ? [v] : Object.values(v || {})) if (t?.isTexture) t.userData.shared = true;

  M.stone = std(T.bricks, { rough: 0.9 });
  M.stoneDark = std(T.bricks, { rough: 0.9, color: 0x6a6670 });
  M.blocks = std(T.blocks, { rough: 0.92 });
  M.blocksDark = std(T.blocks, { rough: 0.92, color: 0x5a5058 });
  M.flag = std(T.flagstone, { rough: 0.8 });
  M.flagDark = std(T.flagstone, { rough: 0.75, color: 0x8a8070 });
  M.rock = std(T.rock, { rough: 0.95 });
  M.wood = std(T.wood, { rough: 0.8 });
  M.woodDark = std(T.wood, { rough: 0.85, color: 0x5a4a40 });
  M.charred = std(T.wood, { rough: 0.95, color: 0x2a2220 });
  M.bark = std(T.bark, { rough: 0.95 });
  M.barkPale = std(T.bark, { rough: 0.95, color: 0xb0a8a0 });
  M.roof = std(T.roof, { rough: 0.7 });
  M.roofRed = std(T.roof, { rough: 0.75, color: 0xb06048 });
  M.ossuary = std(T.ossuary, { rough: 0.85 });
  M.plaster = std(T.plaster, { rough: 0.95 });
  M.plasterBurnt = std(T.plaster, { rough: 0.95, color: 0x4a3c34 });
  M.cloth = std(T.cloth, { rough: 0.95 });
  M.banner = std(T.cloth, { rough: 0.95, color: 0x6a1010, side: THREE.DoubleSide });
  M.leather = std(T.leather, { rough: 0.7 });
  M.metal = std(T.metal, { rough: 0.45, metal: 0.85 });
  M.iron = std(T.metal, { rough: 0.6, metal: 0.8, color: 0x555560 });
  M.gold = std(T.metal, { rough: 0.3, metal: 1, color: 0xd8a040 });
  M.bronze = std(T.metal, { rough: 0.35, metal: 1, color: 0xa87040 });
  M.needles = std(T.needles, { rough: 0.95 });
  M.foliageSwamp = std(T.moss, { rough: 0.95, color: 0x7a8a60 });
  M.moss = std(T.moss, { rough: 0.95 });
  M.skin = std(T.skin, { rough: 0.55, ns: 0.6 });
  M.rotskin = std(T.rotskin, { rough: 0.7 });
  M.bone = std(T.plaster, { rough: 0.7, color: 0xe8dcc0 });
  M.creeperSkin = std(T.rotskin, { rough: 0.5, color: 0xd8c8a0 });
  M.grass = std(T.grass); M.dirt = std(T.dirt); M.mud = std(T.mud); M.deadgrass = std(T.deadgrass);
  M.darkVoid = new THREE.MeshBasicMaterial({ color: 0x000000 });
  M.windowLit = glowMat(2.4, 1.3, 0.45);
  M.windowDark = std(null, { color: 0x0a0806, rough: 0.3 });
  M.stainedA = glowMat(1.6, 0.4, 0.25); M.stainedB = glowMat(0.35, 0.6, 1.8); M.stainedC = glowMat(1.5, 1.1, 0.3);
  M.coals = glowMat(4, 1.2, 0.2);
  M.soulGlow = glowMat(2.0, 0.6, 3.5);
  M.blightGlow = glowMat(3.5, 1.8, 0.25);
  M.mushroom = glowMat(0.18, 0.95, 0.7);
  M.waterSwamp = new THREE.MeshStandardMaterial({ color: 0x1a2418, roughness: 0.08, metalness: 0.1, normalMap: T.water.normal, transparent: true, opacity: 0.88 });
  M.waterSwamp.normalScale.set(0.4, 0.4);
  M.waterRiver = new THREE.MeshStandardMaterial({ color: 0x0c1418, roughness: 0.05, metalness: 0.2, normalMap: T.water.normal, transparent: true, opacity: 0.92 });
  M.waterRiver.normalScale.set(0.6, 0.6);
  for (const m of Object.values(M)) if (m?.isMaterial) m.userData.shared = true; // session-wide: never disposed on level unload
}
