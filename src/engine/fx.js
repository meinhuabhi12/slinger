// Visual effects: fires, explosions, impacts, debris/gibs, shockwaves, ground telegraphs, ambient particles.
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { Particles } from './particles.js';
import { T } from './materials.js';
// enemy models' own merged geometry (models.js packModel) is freed once the burn-away finishes (gameplay 44)
const freePk = (g) => g.traverse((o) => { if (o.geometry?.userData.pk) o.geometry.dispose(); });

const _v = new THREE.Vector3();

export class FX {
  constructor(scene) {
    this.add = new Particles(9000, true);
    this.alpha = new Particles(3500, false);
    scene.add(this.add.points); scene.add(this.alpha.points);
    this.fires = [];
    this.debris = [];
    this.dissolving = [];
    this.rings = [];
    this.marks = [];
    this.bolts = [];
    this.ambient = null;
    this.timeAcc = 0;
  }
  attach(scene) { scene.add(this.add.points); scene.add(this.alpha.points); }
  setScale(h, fov) { this.add.setScale(h, fov); this.alpha.setScale(h, fov); }
  setBudget(b) { this.add.budget = b; this.alpha.budget = b; }
  clear() {
    this.add.clear(); this.alpha.clear(); this.fires.length = 0;
    for (const d of this.debris) d.mesh.parent?.remove(d.mesh);
    this.debris.length = 0;
    for (const d of this.dissolving) { d.g.parent?.remove(d.g); freePk(d.g); }
    this.dissolving.length = 0;
    for (const r of this.rings) { r.mesh.parent?.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); }
    this.rings.length = 0;
    for (const m of this.marks) { m.mesh.parent?.remove(m.mesh); m.mesh.material.dispose(); }
    this.marks.length = 0;
    for (const b of this.bolts) { b.mesh.parent?.remove(b.mesh); b.mesh.geometry.dispose(); }
    this.bolts.length = 0;
  }

  // ----- persistent emitters -----
  addFire(x, y, z, scale = 1, kind = 'fire') {
    const f = { x, y, z, scale, kind, acc: Math.random() };
    this.fires.push(f);
    return f;
  }

  fireColors(kind) {
    if (kind === 'soul') return [[1.2, 3.0, 1.6], [0.1, 0.6, 0.3]];
    if (kind === 'blight') return [[3.5, 2.0, 0.3], [1.0, 0.2, 0.0]];
    if (kind === 'purple') return [[2.4, 0.8, 3.5], [0.5, 0.1, 0.9]];
    return [[4.0, 1.6, 0.35], [1.4, 0.15, 0.02]];
  }

  update(dt, camPos) {
    this.timeAcc += dt;
    // fires
    for (const f of this.fires) {
      if (f.off) continue;
      const d2 = (f.x - camPos.x) ** 2 + (f.z - camPos.z) ** 2;
      if (d2 > 75 * 75) continue;
      const lod = d2 > 40 * 40 ? 0.35 : 1;
      f.acc += dt * 38 * f.scale * lod * this.add.budget;
      const [c0, c1] = this.fireColors(f.kind);
      while (f.acc > 1) {
        f.acc -= 1;
        const s = f.scale;
        this.add.emit(f.x + (Math.random() - 0.5) * 0.5 * s, f.y + Math.random() * 0.2 * s, f.z + (Math.random() - 0.5) * 0.5 * s,
          (Math.random() - 0.5) * 0.4, (1.6 + Math.random() * 1.4) * s, (Math.random() - 0.5) * 0.4,
          0.5 + Math.random() * 0.45, 0.7 * s, 0.15 * s, c0, c1, 0.9, -0.5, 0.5);
        if (Math.random() < 0.12) this.add.emit(f.x, f.y + 0.3 * s, f.z, (Math.random() - 0.5) * 1.5, 2.5 + Math.random() * 3 * s, (Math.random() - 0.5) * 1.5,
          1.5 + Math.random() * 2, 0.08, 0.04, [5, 2.5, 0.6], [2, 0.4, 0.05], 1, 0.3, 0.2);
        if (f.kind === 'fire' && s > 1.2 && Math.random() < 0.18) this.alpha.emit(f.x, f.y + 1.2 * s, f.z, (Math.random() - 0.5) * 0.6, 1.5 + Math.random(), (Math.random() - 0.5) * 0.6,
          3 + Math.random() * 2, 1.2 * s, 4 * s, [0.05, 0.045, 0.04], [0.02, 0.02, 0.02], 0.55, -0.15, 0.1);
      }
    }
    this.add.update(dt);
    this.alpha.update(dt);
    // debris
    for (let i = this.debris.length - 1; i >= 0; i--) {
      const d = this.debris[i];
      d.t += dt;
      const m = d.mesh;
      if (d.t > d.life) {
        m.position.y -= dt * 0.5;
        if (d.t > d.life + 1.5) { m.parent?.remove(m); this.debris.splice(i, 1); }
        continue;
      }
      if (!d.rest) {
        d.vel.y -= 18 * dt;
        m.position.addScaledVector(d.vel, dt);
        m.rotation.x += d.av.x * dt; m.rotation.y += d.av.y * dt; m.rotation.z += d.av.z * dt;
        const g = G.world ? G.world.groundHeight(m.position.x, m.position.z, m.position.y + 0.2) + d.r : 0;
        if (m.position.y < g) {
          m.position.y = g;
          if (Math.abs(d.vel.y) < 1.5) { d.rest = true; }
          d.vel.y = -d.vel.y * 0.35; d.vel.x *= 0.6; d.vel.z *= 0.6; d.av.multiplyScalar(0.5);
        }
      }
    }
    // ash/ember dissolves: the body collapses into the floor while shedding embers and ash
    for (let i = this.dissolving.length - 1; i >= 0; i--) {
      const d = this.dissolving[i];
      d.t += dt;
      const k = Math.min(1, d.t / d.life), sy = Math.max(0.02, 1 - k * k);
      d.g.scale.set(1 + k * 0.12, sy, 1 + k * 0.12);
      const n = Math.ceil(d.rate * dt * (1 - k * 0.6));
      for (let j = 0; j < n; j++) {
        const q = d.pts[(Math.random() * d.pts.length) | 0];
        const y = d.g.position.y + (q.y - d.g.position.y) * sy;
        const ox = (Math.random() - 0.5) * 0.35, oz = (Math.random() - 0.5) * 0.35;
        if (Math.random() < 0.6) this.add.emit(q.x + ox, y, q.z + oz, ox, 1.2 + Math.random() * 1.6, oz, 0.5 + Math.random() * 0.6, 0.09, 0.015, d.c0, d.c1, 1, -0.6, 0.6);
        else this.alpha.emit(q.x + ox, y, q.z + oz, ox * 0.6, 0.7 + Math.random() * 0.8, oz * 0.6, 1 + Math.random() * 0.8, 0.12, 0.35, [0.09, 0.08, 0.075], [0.03, 0.03, 0.03], 0.7, -0.1, 0.4);
      }
      if (d.t >= d.life) { d.g.parent?.remove(d.g); freePk(d.g); this.dissolving.splice(i, 1); }
    }
    if (this.debris.length > 450) { const d = this.debris.shift(); d.mesh.parent?.remove(d.mesh); }
    // shockwave rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.mesh.parent?.remove(r.mesh); r.mesh.geometry.dispose(); r.mesh.material.dispose(); this.rings.splice(i, 1); continue; }
      const s = r.r0 + (r.r1 - r.r0) * (1 - (1 - k) ** 3);
      r.mesh.scale.set(s, s, s);
      r.mesh.material.opacity = (1 - k) * r.op;
    }
    // ground telegraphs
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.t += dt;
      const k = Math.min(1, m.t / m.dur);
      m.mesh.material.opacity = 0.3 + 0.7 * k;
      m.mesh.rotation.y += dt * (1 + k * 4);
      const s = m.r * (0.6 + 0.4 * k);
      m.mesh.scale.set(s, s, s);
      if (m.t >= m.dur) {
        m.mesh.parent?.remove(m.mesh); m.mesh.material.dispose();
        this.marks.splice(i, 1);
        m.onDone?.();
      }
    }
    // lightning bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.t += dt;
      b.mesh.material.opacity = Math.max(0, 1 - b.t / b.dur);
      if (b.t >= b.dur) { b.mesh.parent?.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh.material.dispose(); this.bolts.splice(i, 1); }
    }
    // ambient particles around camera
    const a = this.ambient;
    if (a) {
      a.acc += dt * a.rate * this.add.budget;
      while (a.acc > 1) {
        a.acc -= 1;
        const x = camPos.x + (Math.random() - 0.5) * 50, z = camPos.z + (Math.random() - 0.5) * 50;
        const y = camPos.y + (a.fromTop ? 10 + Math.random() * 6 : (Math.random() - 0.3) * 6);
        const target = a.alpha ? this.alpha : this.add;
        target.emit(x, y, z, a.vel[0] + (Math.random() - 0.5) * a.jitter, a.vel[1] + (Math.random() - 0.5) * a.jitter, a.vel[2] + (Math.random() - 0.5) * a.jitter,
          a.life * (0.6 + Math.random() * 0.8), a.size, a.size * 0.6, a.c0, a.c1, a.opacity ?? 1, a.grav ?? 0, 0);
      }
    }
  }

  setAmbient(o) { this.ambient = o ? { acc: 0, jitter: 0.5, ...o } : null; }

  // ----- one-shot effects -----
  explosion(pos, radius = 4, kind = 'fire', noLight = false) {
    let cols = {
      fire: [[4.2, 1.8, 0.4], [1.4, 0.2, 0.02]], blight: [[3.6, 2.2, 0.3], [1.4, 0.4, 0.0]],
      storm: [[2.5, 4, 9], [0.4, 0.6, 2]], frost: [[2.5, 6, 8], [0.3, 0.8, 1.2]], soul: [[3, 1, 5], [0.6, 0.1, 1.2]], tide: [[1.2, 6, 4.5], [0.15, 0.8, 0.6]],
      wrath: [[7, 4, 2], [2, 0.4, 0.1]],
    }[kind] || [[6, 2.6, 0.6], [1.5, 0.2, 0.02]];
    // dim blasts that go off right in the player's face (still a punch, never a white-out)
    const cd = G.camera ? G.camera.position.distanceTo(pos) : 99;
    const near = Math.min(1, 0.3 + 0.7 * cd / (radius * 2.2));
    if (near < 1) cols = [cols[0].map((v) => v * near), cols[1].map((v) => v * near)];
    this.add.burst(pos, 70 * radius / 4, { speed: radius * 3.2, life: [0.35, 0.8], size: [radius * 0.55, 0.1], c0: cols[0], c1: cols[1], drag: 3.5, up: 1.5 });
    this.add.burst(pos, 40, { speed: radius * 4.5, life: [0.5, 1.4], size: [0.12, 0.04], c0: [6, 4, 2], c1: cols[1], grav: 9, drag: 0.8 });
    if (kind === 'fire' || kind === 'blight' || kind === 'wrath') this.alpha.burst(pos, 22, { speed: radius * 1.2, life: [1.2, 2.6], size: [radius * 0.5, radius * 1.3], c0: [0.06, 0.05, 0.05], c1: [0.02, 0.02, 0.02], alpha: 0.6, drag: 1.5, up: 1.2 });
    const lc = new THREE.Color(cols[0][0] / 6, cols[0][1] / 6, cols[0][2] / 6);
    if (!noLight) G.lights.flash(pos, lc, 80 * radius / 4 * near, radius * 5, 0.45);
    this.ring(pos, 0.5, radius * 1.1, 0.4, lc, 0.9);
  }
  impact(pos, normal, kind) {
    const cols = {
      ember: [[5, 2, 0.4], [1.2, 0.2, 0.02]], storm: [[2.5, 4, 9], [0.4, 0.8, 2]], frost: [[2.5, 6, 8], [0.4, 1, 1.4]], tide: [[1.2, 6, 4.5], [0.2, 0.9, 0.7]],
      bone: [[0.9, 0.85, 0.75], [0.4, 0.38, 0.3]], arrow: [[0.6, 0.55, 0.5], [0.2, 0.2, 0.2]], soul: [[3, 1, 5], [0.5, 0.1, 1]],
    }[kind] || [[4, 2, 0.4], [1, 0.2, 0]];
    const dir = normal ? _v.set(normal.x, normal.y, normal.z) : null;
    this.add.burst(pos, 18, { speed: 4, dir, dirSpeed: 2.5, life: [0.15, 0.45], size: [0.22, 0.03], c0: cols[0], c1: cols[1], grav: 6, drag: 2 });
    if (kind === 'ember') this.alpha.burst(pos, 3, { speed: 0.6, life: [0.6, 1.2], size: [0.3, 0.9], c0: [0.08, 0.07, 0.06], c1: [0.03, 0.03, 0.03], alpha: 0.5, up: 0.8 });
  }
  blood(pos, dir, kind = 'rot', n = 14) {
    const c = kind === 'bone' ? [[0.85, 0.8, 0.7], [0.5, 0.45, 0.4]] : kind === 'soul' ? [[0.2, 0.5, 0.6], [0.05, 0.1, 0.15]] : kind === 'blight' ? [[0.8, 0.6, 0.1], [0.3, 0.2, 0.02]] : [[0.18, 0.2, 0.08], [0.08, 0.06, 0.02]];
    this.alpha.burst(pos, n, { speed: 3.5, dir, dirSpeed: 2, life: [0.4, 0.9], size: [0.12, 0.06], c0: c[0], c1: c[1], grav: 14, drag: 0.5, alpha: 0.95 });
  }
  ring(pos, r0, r1, dur, color, op = 0.8) {
    const g = new THREE.RingGeometry(0.85, 1, 48);
    g.rotateX(-Math.PI / 2);
    const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.copy(pos); mesh.position.y += 0.15;
    G.levelRoot.add(mesh);
    this.rings.push({ mesh, t: 0, dur, r0, r1, op });
  }
  telegraph(x, z, r, dur, color, onDone) {
    if (!this._markGeo) { this._markGeo = new THREE.PlaneGeometry(2, 2); this._markGeo.rotateX(-Math.PI / 2); }
    const m = new THREE.MeshBasicMaterial({ map: T.ring, color, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(this._markGeo, m);
    const y = G.world.groundHeight(x, z, 50) + 0.08;
    mesh.position.set(x, y, z);
    G.levelRoot.add(mesh);
    this.marks.push({ mesh, t: 0, dur, r, onDone });
  }
  lightning(points, color = [2.5, 4, 10], radius = 0.025, dur = 0.09) {
    const curve = new THREE.CatmullRomCurve3(points);
    const g = new THREE.TubeGeometry(curve, points.length * 3, radius, 4, false);
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...color), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    G.levelRoot.add(mesh);
    this.bolts.push({ mesh, t: 0, dur });
  }
  // Hit feedback without blood (PEGI 12): a puff of ash and a few sparks.
  hitPuff(pos, dir, kind = 'rot', n = 8) {
    const hot = kind === 'soul' ? [[2.4, 1.2, 4], [0.5, 0.15, 1]] : [[4, 1.7, 0.4], [1.1, 0.2, 0.02]];
    this.add.burst(pos, Math.ceil(n * 0.6), { speed: 3, dir, dirSpeed: 1.5, life: [0.15, 0.4], size: [0.08, 0.02], c0: hot[0], c1: hot[1], grav: 3, drag: 2 });
    this.alpha.burst(pos, Math.ceil(n * 0.5), { speed: 1.4, dir, dirSpeed: 1, life: [0.5, 1.0], size: [0.12, 0.3], c0: [0.12, 0.11, 0.1], c1: [0.04, 0.04, 0.04], grav: -0.4, drag: 1.5, alpha: 0.6, up: 0.5 });
  }
  // Death without gore (PEGI 12): the model burns away into embers and ash instead of breaking into parts.
  dissolve(root, origin, kind = 'rot', life = 0.9) {
    root.updateMatrixWorld(true);
    const meshes = [], pts = [];
    root.traverse((o) => { if (o.isMesh && !o.userData.noGib) meshes.push(o); });
    const g = new THREE.Group();
    g.position.set(root.position.x, root.position.y, root.position.z);
    G.levelRoot.add(g); g.updateMatrixWorld(true);
    for (const m of meshes) { const w = new THREE.Vector3(); m.getWorldPosition(w); pts.push(w); g.attach(m); }
    if (!pts.length) pts.push(origin.clone());
    const hot = kind === 'soul' ? [[2.4, 1.2, 4], [0.5, 0.15, 1]] : kind === 'blight' ? [[4, 2.6, 0.5], [1.2, 0.4, 0]] : [[4.2, 1.7, 0.35], [1.2, 0.18, 0.02]];
    this.add.burst(origin, 40, { speed: 2.6, life: [0.4, 1.0], size: [0.12, 0.02], c0: hot[0], c1: hot[1], grav: -1, drag: 1.2, up: 1.5 });
    this.alpha.burst(origin, 16, { speed: 1.2, life: [1.0, 2.0], size: [0.3, 0.8], c0: [0.1, 0.09, 0.085], c1: [0.03, 0.03, 0.03], alpha: 0.55, drag: 1.4, up: 0.9 });
    G.lights?.flash?.(origin, 0xff7a30, 8, 5, 0.35);
    this.dissolving.push({ g, pts, t: 0, life, rate: 90, c0: hot[0], c1: hot[1] });
  }
  // detach meshes of a model into physics debris
  gib(root, origin, dir, force = 5, life = 3) {
    root.updateMatrixWorld(true);
    const meshes = [];
    root.traverse((o) => { if (o.isMesh && !o.userData.noGib) meshes.push(o); });
    for (const m of meshes) {
      const wp = new THREE.Vector3(); m.getWorldPosition(wp);
      G.levelRoot.attach(m);
      const out = wp.clone().sub(origin); out.y = Math.max(0.2, out.y); out.normalize();
      const vel = out.multiplyScalar(force * (0.4 + Math.random() * 0.8));
      if (dir) vel.addScaledVector(dir, force * 0.6);
      vel.y += 2 + Math.random() * 3;
      const bb = m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere);
      const sc = Math.max(m.scale.x, m.scale.y, m.scale.z);
      this.debris.push({ mesh: m, vel, av: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14), t: 0, life: life + Math.random(), r: Math.min(0.15, bb.radius * sc * 0.5), rest: false });
    }
  }
}
