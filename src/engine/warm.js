// Background shader warm-up: compiles the programs a scene will need a few materials per frame, so the
// title can show before everything is compiled and no new program stalls a frame mid-fight.
// Warm.run(roots, { targetScene }) queues every mesh under roots; Warm.fx() adds one sample of each effect material.
import { G } from '../game/ctx.js';
import * as THREE from 'three';
import { T } from './materials.js';

// Effect materials made on the fly (eye glints, Beacon marks, projectile halos, blast rings, telegraphs, bolts).
// One kept-alive sample per program variant, so the first spawn/blast of a level doesn't compile mid-fight.
let fxRoot = null;
function fxSamples() {
  if (fxRoot) return fxRoot;
  fxRoot = new THREE.Group();
  const add = (o) => { o.material.userData.shared = true; fxRoot.add(o); };
  const glow = (fog) => new THREE.SpriteMaterial({ map: T.glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog });
  add(new THREE.Sprite(glow(false))); add(new THREE.Sprite(glow(true)));
  const g = new THREE.PlaneGeometry(1, 1); g.userData.shared = true;
  const basic = (o) => new THREE.MeshBasicMaterial(Object.assign({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }, o));
  add(new THREE.Mesh(g, basic({ side: THREE.DoubleSide }))); add(new THREE.Mesh(g, basic({}))); add(new THREE.Mesh(g, basic({ map: T.ring })));
  return fxRoot;
}

const PER_FRAME = 3; // new materials compiled per frame
const queue = []; // [mesh, targetScene]
let running = false;
export const Warm = {
  compiled: 0,
  run(roots, targetScene = G.scene) {
    for (const r of roots) r.traverse((o) => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) queue.push([o, targetScene]); });
    if (!running) { running = true; requestAnimationFrame(step); }
  },
  // detached samples of the on-the-fly effect materials (bolts, rings, glows)
  fx() { try { this.run([fxSamples()]); } catch (e) { /* textures not ready */ } },
  // a new level replaces the last one's warm-up: its meshes (and the detached fx samples) are disposed
  // or useless now, and a queue that outlives quick level changes kept all of them alive (gameplay 51)
  clear() { queue.length = 0; },
  get pending() { return queue.length; },
};
const R = () => G.renderer.r;
const ready = (m) => !!R().properties.get(m).currentProgram;
function step() {
  const batch = [], seen = new Set();
  while (queue.length && batch.length < PER_FRAME) {
    const [o, scene] = queue.shift();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (!o.material || mats.every((m) => !m || ready(m) || seen.has(m))) continue;
    mats.forEach((m) => seen.add(m));
    batch.push([o, scene]);
  }
  // compile into the composer's linear render target, the same output state the scene pass draws with
  // (compiling against the screen gives sRGB + tone-mapped variants that the game never uses)
  const r = R(), prev = r.getRenderTarget();
  if (batch.length) r.setRenderTarget(G.renderer.composer.renderTarget1);
  for (const [o, scene] of batch) {
    try { r.compile({ traverse: (cb) => cb(o), traverseVisible: () => {} }, G.camera, scene); Warm.compiled++; } catch (e) { /* disposed mid-queue */ }
  }
  if (batch.length) r.setRenderTarget(prev);
  if (queue.length) requestAnimationFrame(step); else running = false;
}
