// Geometry building blocks: world-UV boxes, static batching, instancing, splat terrain, sky dome.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3();

export function mat4(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  return new THREE.Matrix4().compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
}

// Box geometry with UVs scaled to world units (texture repeats every `s` meters)
export function boxGeo(w, h, d, s = 2) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] / s, uv.getY(i) * dims[f][1] / s);
  }
  return g;
}

export function cylGeo(rt, rb, h, seg = 12, s = 2, open = false) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open);
  const uv = g.attributes.uv;
  const circ = Math.PI * 2 * Math.max(rt, rb);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * circ / s, uv.getY(i) * h / s);
  return g;
}

// gable triangle (front/back faces) - width along X, height Y, depth Z
export function gableGeo(w, h, d) {
  const hw = w / 2, hd = d / 2;
  const pos = [-hw, 0, hd, hw, 0, hd, 0, h, hd, hw, 0, -hd, -hw, 0, -hd, 0, h, -hd];
  const nrm = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1];
  const uv = [0, 0, w / 2, 0, w / 4, h / 2, 0, 0, w / 2, 0, w / 4, h / 2];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 3, 4, 5]);
  return g;
}

function normalizeGeo(g) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.index) {
    const n = g.attributes.position.count;
    const idx = new (n > 65535 ? Uint32Array : Uint16Array)(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    g.setIndex(new THREE.BufferAttribute(idx, 1));
  }
  g.morphAttributes = {};
  g.clearGroups();
  return g;
}

// Merges static geometry per material into a handful of draw calls.
export class Batcher {
  constructor() { this.groups = new Map(); }
  add(geo, mat, matrix) {
    const g = normalizeGeo(geo.clone());
    if (matrix) g.applyMatrix4(matrix);
    let arr = this.groups.get(mat);
    if (!arr) this.groups.set(mat, arr = []);
    arr.push(g);
    return this;
  }
  box(mat, x, y, z, w, h, d, ry = 0, s = 2, rx = 0, rz = 0) {
    const g = boxGeo(w, h, d, s);
    this.add(g, mat, mat4(x, y, z, rx, ry, rz));
    g.dispose();
    return this;
  }
  build(parent, cast = true, receive = true) {
    const meshes = [];
    for (const [mat, geos] of this.groups) {
      // split by area (big levels) so frustum and shadow culling can skip far parts, then cap batch size
      const chunks = [];
      // (only heavy batches: splitting light ones would just add draw calls)
      let tris = 0; for (const g of geos) tris += g.index.count / 3;
      for (const cell of tris > SPLIT_TRIS ? spatialBuckets(geos, (g) => { g.computeBoundingBox(); return g.boundingBox.getCenter(_v); }, BATCH_CELL) : [geos])
        for (let i = 0; i < cell.length; i += 400) chunks.push(cell.slice(i, i + 400));
      for (const ch of chunks) {
        const merged = mergeGeometries(ch, false);
        if (!merged) continue;
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = cast && castsShadow(mat); mesh.receiveShadow = receive;
        mesh.matrixAutoUpdate = false; mesh.updateMatrix();
        parent.add(mesh); meshes.push(mesh);
      }
      geos.forEach((g) => g.dispose());
    }
    this.groups.clear();
    return meshes;
  }
}

// perf (gameplay 40): glowing, see-through and additive surfaces never cast sun shadows
export function castsShadow(mat) {
  if (!mat || mat.userData?.noCast) return false;
  if (mat.transparent || mat.blending === THREE.AdditiveBlending) return false;
  if (mat.isMeshBasicMaterial && !mat.userData?.cast) return false;
  return true;
}
// Group items into square cells of `cell` metres (XZ) when they spread wider than two cells.
export const BATCH_CELL = 40, INST_CELL = 60, SPLIT_TRIS = 24000;
export function spatialBuckets(items, centerOf, cell) {
  if (items.length < 2) return [items];
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; const cs = [];
  for (const it of items) { const c = centerOf(it); cs.push(c.x, c.z); if (c.x < x0) x0 = c.x; if (c.x > x1) x1 = c.x; if (c.z < z0) z0 = c.z; if (c.z > z1) z1 = c.z; }
  if (x1 - x0 <= cell * 2 && z1 - z0 <= cell * 2) return [items];
  const map = new Map();
  items.forEach((it, i) => { const k = Math.floor((cs[i * 2] - x0) / cell) + ':' + Math.floor((cs[i * 2 + 1] - z0) / cell); let a = map.get(k); if (!a) map.set(k, a = []); a.push(it); });
  return [...map.values()];
}

export class Instancer {
  constructor() { this.sets = new Map(); }
  add(key, geo, mat, matrix) {
    let s = this.sets.get(key);
    if (!s) this.sets.set(key, s = { geo, mat, list: [] });
    s.list.push(matrix);
  }
  build(parent, cast = true, receive = true) {
    const out = [];
    const _c = new THREE.Vector3();
    for (const [, s] of this.sets) {
      if (!s.list.length) continue;
      if (!s.geo.boundingSphere) s.geo.computeBoundingSphere();
      // small props (mushrooms, bones, pebbles) don't need to cast sun shadows
      const small = s.geo.boundingSphere.radius < 0.6;
      const tris = (s.geo.index ? s.geo.index.count : s.geo.attributes.position.count) / 3 * s.list.length;
      for (const list of tris > SPLIT_TRIS ? spatialBuckets(s.list, (m) => _c.setFromMatrixPosition(m), INST_CELL) : [s.list]) {
        const im = new THREE.InstancedMesh(s.geo, s.mat, list.length);
        list.forEach((m, i) => im.setMatrixAt(i, m));
        im.instanceMatrix.needsUpdate = true;
        im.castShadow = cast && !small && castsShadow(s.mat); im.receiveShadow = receive;
        im.computeBoundingSphere();
        parent.add(im); out.push(im);
      }
    }
    this.sets.clear();
    return out;
  }
}

// Splat-mapped terrain (3 layers blended by per-vertex weights, world-space UVs)
export function makeTerrain({ size, segs, heightFn, splatFn, layers, scales = [0.25, 0.22, 0.15], cx = 0, cz = 0, mat = null }) {
  const g = new THREE.PlaneGeometry(size, size, segs, segs);
  g.rotateX(-Math.PI / 2);
  g.translate(cx, 0, cz);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightFn(pos.getX(i), pos.getZ(i)));
  // normals from the height function (central differences), so neighbouring tiles meet without a seam
  const nrm = g.attributes.normal, e = size / segs;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const dx = heightFn(x + e, z) - heightFn(x - e, z), dz = heightFn(x, z + e) - heightFn(x, z - e);
    _v.set(-dx, 2 * e, -dz).normalize(); nrm.setXYZ(i, _v.x, _v.y, _v.z);
  }
  const splat = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const w = splatFn(pos.getX(i), pos.getZ(i), pos.getY(i), 1 - nrm.getY(i));
    const s = w[0] + w[1] + w[2] || 1;
    splat[i * 3] = w[0] / s; splat[i * 3 + 1] = w[1] / s; splat[i * 3 + 2] = w[2] / s;
  }
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 3));
  if (mat) { const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.castShadow = false; return mesh; }
  const [A, B, C] = layers;
  mat = new THREE.MeshStandardMaterial({ map: A.map, normalMap: A.normal, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.tB = { value: B.map }; sh.uniforms.tC = { value: C.map };
    sh.uniforms.tBn = { value: B.normal }; sh.uniforms.tCn = { value: C.normal };
    sh.uniforms.uScale = { value: new THREE.Vector3(...scales) };
    sh.vertexShader = 'attribute vec3 splat;\nvarying vec3 vSplat;\nvarying vec3 vWPos;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\n vSplat = splat; vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform sampler2D tB, tC, tBn, tCn; uniform vec3 uScale; varying vec3 vSplat; varying vec3 vWPos;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `
        vec2 tuv = vec2(vWPos.x, -vWPos.z);
        #ifdef USE_MAP
          vec4 cA = mix(texture2D(map, tuv * uScale.x), texture2D(map, tuv * uScale.x * 0.21 + 0.37), 0.4);
          vec4 cB = mix(texture2D(tB, tuv * uScale.y), texture2D(tB, tuv * uScale.y * 0.23 + 0.11), 0.35);
          vec4 cC = texture2D(tC, tuv * uScale.z);
          vec4 texelColor = cA * vSplat.x + cB * vSplat.y + cC * vSplat.z;
          diffuseColor *= texelColor;
        #endif`)
      .replace('#include <normal_fragment_maps>', `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec3 nA = texture2D(normalMap, tuv * uScale.x).xyz;
          vec3 nB = texture2D(tBn, tuv * uScale.y).xyz;
          vec3 nC = texture2D(tCn, tuv * uScale.z).xyz;
          vec3 mapN = (nA * vSplat.x + nB * vSplat.y + nC * vSplat.z) * 2.0 - 1.0;
          mapN.xy *= normalScale;
          normal = normalize( tbn * mapN );
        #endif`);
  };
  mat.customProgramCacheKey = () => 'terrain-splat';
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  return mesh;
}

// Sky dome with gradient, sun/moon, procedural clouds, stars, optional vortex + lightning.
export function makeSky(env) {
  const uniforms = {
    uTop: { value: new THREE.Color(env.sky.top) },
    uHor: { value: new THREE.Color(env.sky.horizon) },
    uBot: { value: new THREE.Color(env.sky.bottom) },
    uSunDir: { value: new THREE.Vector3(...env.sun.dir).normalize() },
    uSunCol: { value: new THREE.Color(env.sky.sun ?? env.sun.color) },
    uMoon: { value: env.sky.moon ?? 0 },
    uClouds: { value: env.sky.clouds ?? 0.5 },
    uCloudCol: { value: new THREE.Color(env.sky.cloudColor ?? 0x222233) },
    uStars: { value: env.sky.stars ?? 0 },
    uVortex: { value: env.sky.vortex ?? 0 },
    uFlash: { value: 0 },
    uTime: { value: 0 },
    uDrift: { value: env.sky.drift ?? 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; gl_Position.z = gl_Position.w * 0.99999; }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uHor, uBot, uSunDir, uSunCol, uCloudCol;
      uniform float uMoon, uClouds, uStars, uVortex, uFlash, uTime, uDrift;
      varying vec3 vDir;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ s += a * vn(p); p *= 2.03; a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = h > 0.0 ? mix(uHor, uTop, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(uHor, uBot, pow(clamp(-h, 0.0, 1.0), 0.35));
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        // stars
        if (uStars > 0.0 && h > 0.0) {
          vec3 sp = d * 220.0; vec3 cell = floor(sp);
          float r = hash(cell);
          if (r > 0.985) { float b = 1.0 - length(fract(sp) - 0.5) * 2.2; col += vec3(0.9, 0.95, 1.0) * max(b, 0.0) * uStars * (r - 0.985) * 120.0 * smoothstep(0.0, 0.3, h); }
        }
        // sun or moon
        if (uMoon > 0.5) {
          col += uSunCol * (smoothstep(0.9993, 0.9996, sd) * 6.0 + pow(sd, 60.0) * 0.5 + pow(sd, 6.0) * 0.12);
        } else {
          col += uSunCol * (smoothstep(0.9990, 0.9995, sd) * 8.0 + pow(sd, 12.0) * 0.6 + pow(sd, 3.0) * 0.18);
        }
        // vortex
        if (uVortex > 0.0 && h > 0.0) {
          vec2 q = d.xz / (h + 0.05);
          float r = length(q); float a = atan(q.y, q.x);
          float sw = fbm(vec2(a * 2.0 + r * 1.5 - uTime * 0.25, r * 2.0 - uTime * 0.1));
          float core = smoothstep(1.4, 0.0, r);
          col = mix(col, vec3(0.9, 0.15, 0.05) * (0.4 + sw), uVortex * smoothstep(3.5, 0.5, r) * 0.7);
          col += vec3(1.5, 0.4, 0.2) * core * core * uVortex * (0.5 + sw);
        }
        // clouds
        if (uClouds > 0.0 && h > -0.05) {
          vec2 cp = d.xz / (max(h, 0.0) + 0.12) * 1.3 + vec2(uTime * 0.01, uTime * 0.004) * uDrift;
          float c = fbm(cp);
          c = smoothstep(0.45, 0.8, c) * uClouds * smoothstep(-0.05, 0.25, h);
          vec3 cc = uCloudCol + uSunCol * pow(sd, 4.0) * 0.4;
          col = mix(col, cc, c * 0.85);
        }
        col += vec3(0.8, 0.85, 1.0) * uFlash;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
  mesh.renderOrder = -1000;
  mesh.frustumCulled = false;
  return mesh;
}

// Light shaft (fake volumetric) cone
export function lightShaft(color, opacity = 0.12, top = 1.5, bottom = 4, h = 14) {
  const g = new THREE.CylinderGeometry(top, bottom, h, 16, 1, true);
  g.translate(0, -h / 2, 0);
  const m = new THREE.ShaderMaterial({
    uniforms: { uCol: { value: new THREE.Color(color) }, uOp: { value: opacity }, uH: { value: h } },
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; uniform float uH;
      void main(){ vY = -position.y / uH; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform vec3 uCol; uniform float uOp; varying float vY; varying vec3 vN; varying vec3 vV;
      void main(){ float edge = pow(abs(dot(vN, vV)), 1.5); float a = uOp * edge * (1.0 - vY) * smoothstep(0.0, 0.1, vY); gl_FragColor = vec4(uCol * a, 1.0); }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.renderOrder = 5;
  return mesh;
}
