// Fixed-size point-light pool. Static sources (torches, fires) and dynamic requests (projectiles,
// explosions) are assigned to a constant number of lights each frame so shaders never recompile.
import * as THREE from 'three';

export class LightPool {
  constructor(scene, nStatic = 6, nDynamic = 6) {
    this.staticLights = []; this.dynLights = [];
    for (let i = 0; i < nStatic + nDynamic; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 10, 2);
      scene.add(l);
      (i < nStatic ? this.staticLights : this.dynLights).push(l);
    }
    this.sources = [];
    this.flashes = [];
    this.attached = new Set();
    this.time = 0;
  }
  clear() { this.sources.length = 0; this.flashes.length = 0; this.attached.clear(); }
  addStatic(x, y, z, color, intensity = 20, range = 14, flicker = 1) {
    const s = { pos: new THREE.Vector3(x, y, z), color: new THREE.Color(color), intensity, range, flicker, phase: Math.random() * 100, on: true };
    this.sources.push(s);
    return s;
  }
  flash(pos, color, intensity, range, dur) {
    this.flashes.push({ pos: pos.clone(), color: new THREE.Color(color), intensity, range, t: 0, dur });
  }
  attach(obj, color, intensity, range) {
    const h = { obj, color: new THREE.Color(color), intensity, range };
    this.attached.add(h);
    return h;
  }
  release(h) { if (h) this.attached.delete(h); }
  update(dt, cam) {
    this.time += dt;
    const t = this.time;
    // static: nearest N
    const cand = [];
    for (const s of this.sources) {
      if (!s.on) continue;
      const d = s.pos.distanceToSquared(cam);
      if (d < 55 * 55) cand.push([d, s]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < this.staticLights.length; i++) {
      const l = this.staticLights[i];
      const c = cand[i];
      if (!c) { l.intensity = 0; continue; }
      const s = c[1];
      l.position.copy(s.pos);
      l.color.copy(s.color);
      l.distance = s.range;
      const f = s.flicker ? (0.8 + 0.12 * Math.sin(t * 13 + s.phase) + 0.08 * Math.sin(t * 31.7 + s.phase * 2)) : 1;
      // fade far lights out to avoid popping
      const fade = Math.min(1, Math.max(0, (55 - Math.sqrt(c[0])) / 12));
      l.intensity = s.intensity * f * fade;
    }
    // dynamic
    const dyn = [];
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += dt;
      if (f.t >= f.dur) { this.flashes.splice(i, 1); continue; }
      const k = 1 - f.t / f.dur;
      dyn.push([f.pos.distanceToSquared(cam), f.pos, f.color, f.intensity * k * k, f.range]);
    }
    for (const h of this.attached) {
      const p = h.obj.position;
      dyn.push([p.distanceToSquared(cam), p, h.color, h.intensity, h.range]);
    }
    dyn.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < this.dynLights.length; i++) {
      const l = this.dynLights[i], d = dyn[i];
      if (!d) { l.intensity = 0; continue; }
      l.position.copy(d[1]); l.color.copy(d[2]); l.intensity = d[3]; l.distance = d[4];
    }
  }
}
