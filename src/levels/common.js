// Level loading: environment (sky, fog, sun, IBL), world, batching, and helpers shared by chapters.
import { AutoQ } from '../engine/autoquality.js';
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { World } from '../world/world.js';
import { Batcher, Instancer, makeSky, makeTerrain } from '../world/builder.js';
import { T } from '../engine/materials.js';
import { Lod } from '../engine/lod.js';

let pmrem = null;
let envRT = null;

export function disposeLevel() {
  if (!G.levelRoot) return;
  Lod.clear();
  G.scene.remove(G.levelRoot);
  // free per-level GPU memory: geometries, and textures made for this level (signs, plates, canvases).
  // Session-wide textures (T.*) are marked shared; cached ones are simply uploaded again when reused.
  // Materials made for the level are disposed too, which also clears three's per-material caches.
  const texs = new Set(), mats = new Set();
  G.levelRoot.traverse((o) => {
    if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
      if (!m.userData?.shared) mats.add(m);
      for (const k in m) { const t = m[k]; if (t?.isTexture && !t.userData?.shared) texs.add(t); }
    }
  });
  for (const t of texs) t.dispose();
  for (const m of mats) m.dispose();
  G.levelRoot = null;
}

export function applyEnv(env) {
  const scene = G.scene;
  scene.fog = new THREE.FogExp2(env.fog.color, env.fog.density);
  G.hemi.color.set(env.hemi.sky); G.hemi.groundColor.set(env.hemi.ground); G.hemi.intensity = env.hemi.intensity;
  G.sun.color.set(env.sun.color); G.sun.intensity = env.sun.intensity;
  G.sunDir = new THREE.Vector3(...env.sun.dir).normalize();
  G.sunBase = env.sun.intensity;
  G.renderer.r.toneMappingExposure = env.exposure ?? 1;
  const U = G.renderer.U;
  U.uSat.value = env.sat ?? 1;
  U.uTint.value.setRGB(...(env.tint ?? [1, 1, 1]));
  U.uVig.value = env.vig ?? 1;
  // per-level bloom (bright interiors need a higher threshold or every white wall glows)
  G.renderer.bloom.strength = env.bloom?.[0] ?? 0.75;
  G.renderer.bloom.threshold = env.bloom?.[1] ?? 0.82;
  // sky
  const sky = makeSky(env);
  G.levelRoot.add(sky);
  G.sky = sky;
  // image based lighting from a sky-only scene
  if (!pmrem) pmrem = new THREE.PMREMGenerator(G.renderer.r);
  const envScene = new THREE.Scene();
  const s2 = makeSky({ ...env, sky: { ...env.sky, stars: 0, clouds: (env.sky.clouds ?? 0) * 0.5 } });
  envScene.add(s2);
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0.04, 0.1, 1000);
  s2.geometry.dispose(); s2.material.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = env.envIntensity ?? 0.45;
  G.hands.setEnv(env.hemi.sky, env.hemi.ground, env.hemi.intensity * 1.1 + 0.2, env.sun.color, Math.max(0.45, env.sun.intensity * 0.6), envRT.texture);
  G.audio.setAmbient(env.ambient ?? 'wind');
  G.audio.setReverb(env.reverb ?? 0.25);
  G.fx.setAmbient(env.particles || null);
  G.enemies?.setEnv?.(env);
}

export function loadLevel(def) {
  disposeLevel();
  AutoQ.pause(1.5); // frame times spike while the new level compiles
  G.enemies.clear();
  G.spells.reset();
  G.fx.clear();
  G.lights.clear();
  const root = new THREE.Group();
  G.levelRoot = root;
  G.scene.add(root);
  G.level = def;
  const W = new World({ ...def.bounds, heightFn: def.heightFn, waterLevel: def.waterLevel ?? -1e9, ceiling: def.ceiling ?? 1e9 });
  G.world = W;
  applyEnv(def.env);
  const L = { B: new Batcher(), I: new Instancer(), W, root, fx: G.fx, lights: G.lights, scene: G.scene, env: def.env };
  const info = def.build(L) || {};
  L.B.build(root, true, true);
  L.I.build(root, true, true);
  if (def.sunCasters) root.traverse((o) => { if (o.isMesh && o.castShadow) o.castShadow = def.sunCasters(o); });
  W.buildNav(1);
  Lod.build(root); // gameplay 48: fog far plane + far-prop culling
  G.levelInfo = info;
  return info;
}

export function terrain(L, def, layers, splatFn, scales) {
  const b = def.bounds;
  const size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + 60;
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
  // perf (gameplay 40): tiles of ~75 m so the camera only draws the ground it can see; ~1.25 m grid
  const n = Math.max(1, Math.round(size / 75)), ts = size / n, segs = Math.max(8, Math.round(ts / 1.25));
  let mat = null; const tiles = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const m = makeTerrain({ size: ts, segs, heightFn: def.heightFn, splatFn, layers, scales, cx: cx - size / 2 + ts * (i + 0.5), cz: cz - size / 2 + ts * (j + 0.5), mat });
    mat = m.material; m.geometry.computeBoundingSphere(); L.root.add(m); tiles.push(m);
  }
  return tiles[0];
}

// distance from point to segment
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}
export function pathDist(px, pz, segs) {
  let d = 1e9;
  for (const s of segs) d = Math.min(d, segDist(px, pz, s[0], s[1], s[2], s[3]));
  return d;
}

export function flatDisc(L, x, z, r, y, mat, s = 4) {
  const g = new THREE.CircleGeometry(r, 48);
  g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * 2 / s, uv.getY(i) * r * 2 / s);
  const m = new THREE.Mesh(g, mat);
  m.position.set(x, y, z);
  m.receiveShadow = true;
  L.root.add(m);
  return m;
}

export function waterPlane(L, size, y, mat, cx = 0, cz = 0) {
  const g = new THREE.PlaneGeometry(size, size, 1, 1);
  g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * size / 12, uv.getY(i) * size / 12);
  const m = new THREE.Mesh(g, mat);
  m.position.set(cx, y, cz);
  m.receiveShadow = true;
  m.renderOrder = 2;
  L.root.add(m);
  return m;
}

export { T };
