// CPU-simulated GPU-rendered particle systems (additive glow + alpha smoke).
import * as THREE from 'three';

const VERT = /* glsl */`
  attribute vec4 aColor; attribute float aSize;
  uniform float uScale, uNear;
  varying vec4 vColor;
  void main(){
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    // fade particles that are closer to the eye than their own size, so blasts never white out the view
    vColor.a *= mix(1.0, clamp((-mv.z - 0.3) / max(0.5, aSize * 1.6), 0.0, 1.0), uNear);
    gl_PointSize = aSize * uScale / max(0.05, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG_ADD = /* glsl */`
  varying vec4 vColor;
  void main(){
    vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0;
    float a = clamp(1.0 - d, 0.0, 1.0); a = a * a * (3.0 - 2.0 * a);
    gl_FragColor = vec4(vColor.rgb * vColor.a * a, 1.0);
  }`;
const FRAG_ALPHA = /* glsl */`
  varying vec4 vColor;
  void main(){
    vec2 c = gl_PointCoord - 0.5; float d = length(c) * 2.0;
    float a = clamp(1.0 - d, 0.0, 1.0); a = a * a;
    gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  }`;

export class Particles {
  constructor(max, additive) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.c0 = new Float32Array(max * 3);
    this.c1 = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.s0 = new Float32Array(max); this.s1 = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(new Float32Array(max), 1).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.aPos);
    this.geo.setAttribute('aColor', this.aCol);
    this.geo.setAttribute('aSize', this.aSize);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 }, uNear: { value: 1 } },
      vertexShader: VERT,
      fragmentShader: additive ? FRAG_ADD : FRAG_ALPHA,
      transparent: true, depthWrite: false,
      blending: additive ? THREE.CustomBlending : THREE.NormalBlending,
    });
    if (additive) { this.mat.blendSrc = THREE.OneFactor; this.mat.blendDst = THREE.OneFactor; this.mat.blendEquation = THREE.AddEquation; }
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 10 : 9;
    this.budget = 1;
  }
  setScale(h, fovDeg) { this.mat.uniforms.uScale.value = h * 0.5 / Math.tan(fovDeg * Math.PI / 360); }

  // emit one particle
  emit(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, alpha = 1, grav = 0, drag = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.c0[i3] = c0[0]; this.c0[i3 + 1] = c0[1]; this.c0[i3 + 2] = c0[2];
    this.c1[i3] = c1[0]; this.c1[i3 + 1] = c1[1]; this.c1[i3 + 2] = c1[2];
    this.life[i] = life; this.maxLife[i] = life;
    this.s0[i] = s0; this.s1[i] = s1; this.alpha[i] = alpha; this.grav[i] = grav; this.drag[i] = drag;
  }
  // burst helper
  burst(p, count, o) {
    count = Math.max(1, Math.round(count * this.budget));
    const sp = o.speed ?? 3, up = o.up ?? 0;
    const l0 = o.life?.[0] ?? 0.5, l1 = o.life?.[1] ?? 1;
    const dir = o.dir;
    for (let k = 0; k < count; k++) {
      let vx = Math.random() * 2 - 1, vy = Math.random() * 2 - 1, vz = Math.random() * 2 - 1;
      const l = Math.hypot(vx, vy, vz) || 1; vx /= l; vy /= l; vz /= l;
      const s = sp * (0.3 + Math.random() * 0.7);
      vx *= s; vy *= s; vz *= s;
      if (dir) { const ds = o.dirSpeed ?? sp; vx += dir.x * ds; vy += dir.y * ds; vz += dir.z * ds; }
      const r = o.radius ?? 0;
      this.emit(
        p.x + (Math.random() - 0.5) * r, p.y + (Math.random() - 0.5) * r, p.z + (Math.random() - 0.5) * r,
        vx, vy + up, vz,
        l0 + Math.random() * (l1 - l0),
        o.size?.[0] ?? 0.3, o.size?.[1] ?? 0.05,
        o.c0 ?? [3, 1.5, 0.4], o.c1 ?? o.c0 ?? [1, 0.2, 0.05],
        o.alpha ?? 1, o.grav ?? 0, o.drag ?? 0,
      );
    }
  }
  update(dt) {
    let n = this.n;
    const P = this.pos, V = this.vel;
    for (let i = 0; i < n; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        n--;
        if (i !== n) this._copy(n, i);
        i--; continue;
      }
      const i3 = i * 3;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      V[i3] *= dr; V[i3 + 1] = (V[i3 + 1] - this.grav[i] * dt) * dr; V[i3 + 2] *= dr;
      P[i3] += V[i3] * dt; P[i3 + 1] += V[i3 + 1] * dt; P[i3 + 2] += V[i3 + 2] * dt;
    }
    this.n = n;
    const ap = this.aPos.array, ac = this.aCol.array, as = this.aSize.array;
    for (let i = 0; i < n; i++) {
      const i3 = i * 3, i4 = i * 4;
      const t = 1 - this.life[i] / this.maxLife[i];
      ap[i3] = P[i3]; ap[i3 + 1] = P[i3 + 1]; ap[i3 + 2] = P[i3 + 2];
      ac[i4] = this.c0[i3] + (this.c1[i3] - this.c0[i3]) * t;
      ac[i4 + 1] = this.c0[i3 + 1] + (this.c1[i3 + 1] - this.c0[i3 + 1]) * t;
      ac[i4 + 2] = this.c0[i3 + 2] + (this.c1[i3 + 2] - this.c0[i3 + 2]) * t;
      const fin = t < 0.1 ? t / 0.1 : 1;
      ac[i4 + 3] = this.alpha[i] * fin * (1 - t * t);
      as[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
    }
    this.geo.setDrawRange(0, n);
    this.aPos.needsUpdate = true; this.aCol.needsUpdate = true; this.aSize.needsUpdate = true;
  }
  _copy(src, dst) {
    const s3 = src * 3, d3 = dst * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[d3 + k] = this.pos[s3 + k]; this.vel[d3 + k] = this.vel[s3 + k];
      this.c0[d3 + k] = this.c0[s3 + k]; this.c1[d3 + k] = this.c1[s3 + k];
    }
    this.life[dst] = this.life[src]; this.maxLife[dst] = this.maxLife[src];
    this.s0[dst] = this.s0[src]; this.s1[dst] = this.s1[src]; this.alpha[dst] = this.alpha[src];
    this.grav[dst] = this.grav[src]; this.drag[dst] = this.drag[src];
  }
  clear() { this.n = 0; this.geo.setDrawRange(0, 0); }
}
