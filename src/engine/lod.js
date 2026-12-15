// gameplay 48: view-distance budget (director: at quality Low every view <= 250 draw calls and 300k triangles).
// 1. Fog-matched far plane: with FogExp2 a surface is fully fogged at about 2.6/density m, so nothing past that
//    is drawn (ch2/ch3 thick fog ~100 m instead of 800 m). Follows live fog changes (ch4 storm).
// 2. Prop distance culling: small level props (bounding radius <= PROP_R) are skipped past a distance that
//    depends on the quality tier (Low 50 m, Medium 95 m, High never). Hiding uses render layers, not .visible,
//    so level scripts that show/hide things are never overridden.
// 3. Instance fog culling: instanced props (trees, stakes, rocks) drop the instances that sit past 2.0/density
//    (98% fogged) from the draw; the instance buffer is compacted only when the visible set changes.
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { AutoQ } from './autoquality.js';

const FOG_K = 2.6, FAR_MIN = 70, FAR_MAX = 800;
const PROP_R = 8;                       // m: groups bigger than this are scenery, never culled
const DIST = [50, 50, 50, 95, 95, Infinity]; // per AutoQ level (0-2 Low, 3-4 Medium, 5 High)
const HYST = 3, EVERY = 0.2, INST_K = 2.0;
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _sc = new THREE.Vector3();
const _b = new THREE.Box3(), _s = new THREE.Sphere();

export const Lod = {
  items: [], inst: [], t: 0, far: FAR_MAX, culled: 0,
  // after a level is built: register its small props (recursing into big containers)
  build(root) {
    this.clear();
    const foes = new Set((G.enemies?.list || []).map((e) => e.root));
    const visit = (o, depth) => {
      if (o.isLight || o === G.sky || foes.has(o) || o.userData.noCull || o.isInstancedMesh) return;
      const meshes = []; o.traverse((c) => { if ((c.isMesh || c.isPoints || c.isSprite) && !c.isInstancedMesh) meshes.push(c); });
      if (!meshes.length) return;
      _b.setFromObject(o); if (_b.isEmpty()) return;
      _b.getBoundingSphere(_s);
      if (_s.radius <= PROP_R) { this.items.push({ o, meshes, c: _s.center.clone(), r: _s.radius, off: false, masks: null }); return; }
      if (depth < 3 && !o.isMesh) for (const ch of [...o.children]) visit(ch, depth + 1);
    };
    for (const ch of [...root.children]) visit(ch, 0);
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!o.isInstancedMesh || o.count < 8 || o.userData.noCull) return;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      if (!o.boundingSphere) o.computeBoundingSphere(); // full set: stays valid when the count shrinks
      const n = o.count, gs = o.geometry.boundingSphere, pos = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        o.getMatrixAt(i, _m); _m.premultiply(o.matrixWorld); _m.decompose(_p, _q, _sc);
        _p.copy(gs.center).applyMatrix4(_m);
        pos.set([_p.x, _p.y, _p.z, gs.radius * Math.max(_sc.x, _sc.y, _sc.z)], i * 4);
      }
      this.inst.push({ o, n, pos, mat: o.instanceMatrix.array.slice(), col: o.instanceColor ? o.instanceColor.array.slice() : null, vis: null });
    });
    this.t = 0;
  },
  clear() { for (const it of this.items) if (it.off) this.show(it); for (const it of this.inst) this.fill(it, null); this.items = []; this.inst = []; this.culled = 0; },
  // write the instances in `keep` (null = all) to the front of the buffers
  fill(it, keep) {
    const o = it.o, M = o.instanceMatrix.array, C = o.instanceColor?.array;
    if (!keep) { M.set(it.mat); if (C && it.col) C.set(it.col); o.count = it.n; }
    else {
      keep.forEach((i, k) => { M.set(it.mat.subarray(i * 16, i * 16 + 16), k * 16); if (C && it.col) C.set(it.col.subarray(i * 3, i * 3 + 3), k * 3); });
      o.count = keep.length;
    }
    o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true;
    it.vis = keep;
  },
  hide(it) { it.masks = it.meshes.map((m) => m.layers.mask); for (const m of it.meshes) m.layers.mask = 0; it.off = true; },
  show(it) { it.meshes.forEach((m, i) => { m.layers.mask = it.masks?.[i] ?? 1; }); it.off = false; it.masks = null; },
  update(dt) {
    const cam = G.camera, fog = G.scene.fog;
    // far plane from the fog (G.pvp keeps its long sight lines: PvP fog is thin, so this clamps to FAR_MAX)
    const far = fog?.isFogExp2 && fog.density > 0 ? Math.min(FAR_MAX, Math.max(FAR_MIN, FOG_K / fog.density)) : FAR_MAX;
    if (Math.abs(far - cam.far) > 1) { cam.far = far; cam.updateProjectionMatrix(); }
    this.far = far;
    if ((this.t -= dt) > 0 || (!this.items.length && !this.inst.length)) return;
    this.t = EVERY;
    const id = fog?.isFogExp2 && fog.density > 0 ? INST_K / fog.density : Infinity;
    for (const it of this.inst) {
      if (id === Infinity) { if (it.vis) this.fill(it, null); continue; }
      const P = it.pos, keep = [];
      for (let i = 0; i < it.n; i++) { const dx = P[i * 4] - cam.position.x, dy = P[i * 4 + 1] - cam.position.y, dz = P[i * 4 + 2] - cam.position.z; if (Math.sqrt(dx * dx + dy * dy + dz * dz) - P[i * 4 + 3] < id) keep.push(i); }
      const same = it.vis ? it.vis.length === keep.length && keep.every((v, k) => v === it.vis[k]) : keep.length === it.n;
      if (!same) this.fill(it, keep.length === it.n ? null : keep);
    }
    const d = DIST[AutoQ.level ?? 5] ?? Infinity, p = cam.position;
    let n = 0;
    for (const it of this.items) {
      const dist = p.distanceTo(it.c) - it.r;
      if (!it.off && dist > d + HYST) this.hide(it); else if (it.off && dist < d - HYST) this.show(it);
      if (it.off) n++;
    }
    this.culled = n;
  },
};
