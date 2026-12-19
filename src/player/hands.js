// First-person hands: procedurally modeled arms with articulated fingers, rune bracers,
// palm orbs and fully procedural animation (idle, bob, sway, cast, charge, switch, wrath).
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { M, T } from '../engine/materials.js';
import { Particles } from '../engine/particles.js';
import { ELEMENTS, elook } from './elements.js';
import { Input } from '../engine/input.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _c = new THREE.Color(), _white = new THREE.Color(1, 1, 1);

function capsule(r, len, mat) {
  const g = new THREE.CapsuleGeometry(r, Math.max(0.001, len - r * 2), 4, 10);
  g.rotateX(Math.PI / 2); // along Z
  const m = new THREE.Mesh(g, mat);
  m.position.z = -len / 2;
  return m;
}

// forearm profile: [z, radius] wrist -> elbow
const FA_PROFILE = [[0, 0.029], [0.05, 0.0305], [0.1, 0.0345], [0.16, 0.041], [0.23, 0.0455], [0.3, 0.047], [0.37, 0.0462], [0.43, 0.0445], [0.48, 0.043]];
function faR(z) {
  const P = FA_PROFILE;
  if (z <= 0) return P[0][1];
  for (let i = 0; i < P.length - 1; i++) if (z <= P[i + 1][0]) { const u = (z - P[i][0]) / (P[i + 1][0] - P[i][0]); return P[i][1] + (P[i + 1][1] - P[i][1]) * u; }
  return P[P.length - 1][1];
}
const bell = (z, c, w) => Math.exp(-(((z - c) / w) ** 2));
// back-of-hand surface height (matches the palm ellipsoid)
const palmY = (x, z) => 0.018 * Math.sqrt(Math.max(0, 1 - (x / 0.043) ** 2 - ((z + 0.045) / 0.052) ** 2));
function tube(pts, r, mat, seg = 8) {
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg, r, 4, false);
  return new THREE.Mesh(g, mat);
}

function buildArm(side, skin, runeMat, veinMat, nailMat, wrap) {
  const root = new THREE.Group();
  const gauntlet = [];
  // forearm: lathe profile (seam on the underside), flattened, with muscle bulges
  const fa = new THREE.LatheGeometry(FA_PROFILE.map(([z, r]) => new THREE.Vector2(r, z)), 16);
  fa.rotateX(Math.PI / 2); // axis -> +Z, lathe seam (phi = 0) -> underside (-Y)
  {
    const pos = fa.attributes.position;
    const dirA = Math.atan2(0.5, -side); // brachioradialis, thumb side and slightly up
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const r = Math.hypot(x, y) || 1e-6, ang = Math.atan2(y, x);
      let d = 0.0065 * bell(z, 0.25, 0.1) * Math.pow(Math.max(0, Math.cos(ang - dirA)), 1.5);
      d += 0.0055 * bell(z, 0.2, 0.11) * Math.pow(Math.max(0, Math.cos(ang + Math.PI / 2)), 1.5);
      pos.setXY(i, x * (r + d) / r, y * (r + d) / r * 0.84);
    }
    fa.computeVertexNormals();
  }
  root.add(new THREE.Mesh(fa, skin));
  // bracer (radii enlarged so the bulged forearm stays inside)
  const br = new THREE.CylinderGeometry(0.058, 0.047, 0.17, 14, 1);
  br.rotateX(Math.PI / 2); br.translate(0, 0, 0.14);
  const brMesh = new THREE.Mesh(br, wrap.bracer); root.add(brMesh); gauntlet.push(brMesh);
  for (const z of [0.06, 0.22]) {
    const ring = new THREE.TorusGeometry(z < 0.1 ? 0.049 : 0.0585, 0.006, 6, 20);
    ring.translate(0, 0, z);
    const rm = new THREE.Mesh(ring, wrap.ring); root.add(rm); gauntlet.push(rm);
  }
  const rg = new THREE.CylinderGeometry(0.0595, 0.0485, 0.11, 18, 1, true);
  rg.rotateX(Math.PI / 2); rg.translate(0, 0, 0.14);
  const rune = new THREE.Mesh(rg, runeMat);
  root.add(rune); gauntlet.push(rune);
  // sleeve
  const sl = new THREE.CylinderGeometry(0.078, 0.06, 0.3, 14, 1);
  sl.rotateX(Math.PI / 2); sl.translate(0, 0, 0.48);
  root.add(new THREE.Mesh(sl, wrap.sleeve));
  let stone = null;
  if (side < 0) {
    stone = new THREE.Mesh(new THREE.OctahedronGeometry(0.016, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.3, 0.4) }));
    stone.scale.set(1, 0.6, 1.4);
    stone.position.set(0, 0.06, 0.14);
    root.add(stone); gauntlet.push(stone);
    const set = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 5, 12), M.gold);
    set.rotation.x = Math.PI / 2; set.position.set(0, 0.057, 0.14);
    root.add(set); gauntlet.push(set);
  }
  // wrist bone (ulnar styloid)
  const bone = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), skin);
  bone.scale.set(1, 0.9, 1.2); bone.position.set(side * 0.026, 0.012, 0.012);
  root.add(bone);
  // raised veins on the back of the forearm
  const fv = (x0, x1, z0, z1, wob, ph) => {
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const u = k / 6, z = z0 + (z1 - z0) * u, R = faR(z);
      const x = side * (x0 + (x1 - x0) * u + wob * Math.sin(u * 5 + ph));
      pts.push(new THREE.Vector3(x, 0.84 * R * Math.sqrt(Math.max(0, 1 - (x / R) ** 2)) + 0.0006, z));
    }
    return tube(pts, 0.0007, veinMat, 10); // thin: veins read as relief, not stripes
  };
  root.add(fv(0.002, 0.006, 0.0, 0.36, 0.006, 0));
  root.add(fv(0.019, 0.011, 0.0, 0.3, 0.004, 1.7));
  root.add(fv(-0.016, -0.02, 0.02, 0.26, 0.004, 3.1));
  // wrist pivot + hand
  const wrist = new THREE.Group();
  root.add(wrist);
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), skin);
  palm.scale.set(0.043, 0.018, 0.052);
  palm.position.set(0, 0, -0.045);
  wrist.add(palm);
  const heel = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), skin);
  heel.scale.set(0.036, 0.02, 0.03); heel.position.set(0, -0.004, -0.01);
  wrist.add(heel);
  // thenar pad (thumb muscle) on the palm side
  const thenar = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), skin);
  thenar.scale.set(0.017, 0.012, 0.03); thenar.position.set(-side * 0.026, -0.011, -0.04); thenar.rotation.y = side * 0.35;
  wrist.add(thenar);
  const fingers = [];
  const lens = [[0.043, 0.026, 0.021], [0.047, 0.029, 0.022], [0.044, 0.027, 0.021], [0.035, 0.021, 0.018]];
  const radii = [0.0095, 0.0098, 0.0092, 0.0082];
  for (let i = 0; i < 4; i++) {
    const segs = [];
    const kx = side * (-0.029 + i * 0.0195), kz = -0.088 + Math.abs(i - 1.2) * 0.004;
    let parent = new THREE.Group();
    parent.position.set(kx, 0.001, kz);
    wrist.add(parent);
    // knuckle + tendon from the wrist
    const kn = new THREE.Mesh(new THREE.SphereGeometry(radii[i] * 1.12, 8, 6), skin);
    kn.scale.set(1, 0.85, 1); kn.position.set(kx, 0.0045, kz + 0.002);
    wrist.add(kn);
    const tp0 = [];
    for (let k = 0; k <= 4; k++) {
      const u = k / 4, x = kx * (0.45 + 0.55 * u), z = -0.006 + (kz + 0.004 + 0.006) * u;
      tp0.push(new THREE.Vector3(x, Math.max(palmY(x, z), 0.006) + 0.0018, z));
    }
    wrist.add(tube(tp0, 0.0024, skin, 6));
    for (let s = 0; s < 3; s++) {
      const L = lens[i][s];
      const r = radii[i] * (1 - s * 0.1);
      const seg = capsule(r, L, skin);
      parent.add(seg);
      if (s === 2) {
        const nail = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), nailMat);
        nail.scale.set(r * 0.78, r * 0.3, L * 0.34); nail.position.set(0, r * 0.82, -L * 0.62);
        parent.add(nail);
      }
      segs.push(parent);
      if (s < 2) { const nx = new THREE.Group(); nx.position.z = -L + radii[i] * 0.4; parent.add(nx); parent = nx; }
    }
    fingers.push(segs);
  }
  // veins on the back of the hand
  for (const [xa, xb, zb] of [[0.006, 0.012, -0.08], [-0.01, -0.02, -0.078], [0.016, 0.03, -0.07]]) {
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const u = k / 5, x = side * (xa + (xb - xa) * u + 0.004 * Math.sin(u * 6)), z = -0.004 + (zb + 0.004) * u;
      pts.push(new THREE.Vector3(x, Math.max(palmY(x, z), 0.005) + 0.0006, z));
    }
    wrist.add(tube(pts, 0.0006, veinMat, 8));
  }
  // thumb
  const thumb = [];
  let tp = new THREE.Group();
  tp.position.set(-side * 0.036, -0.008, -0.03);
  tp.rotation.set(-0.2, side * 0.75, -side * 0.6);
  wrist.add(tp);
  const tl = [0.036, 0.028, 0.022];
  for (let s = 0; s < 3; s++) {
    tp.add(capsule(0.0115 - s * 0.001, tl[s], skin));
    if (s === 2) {
      const nail = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), nailMat);
      nail.scale.set(0.0082, 0.003, 0.0075); nail.position.set(0, 0.0085, -tl[2] * 0.6);
      tp.add(nail);
    }
    thumb.push(tp);
    if (s < 2) { const nx = new THREE.Group(); nx.position.z = -tl[s] + 0.004; tp.add(nx); tp = nx; }
  }
  // palm anchor (in front of palm surface)
  const anchor = new THREE.Object3D();
  anchor.position.set(0, -0.045, -0.06);
  wrist.add(anchor);
  root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  skinArm(root, new Set(gauntlet));
  return { root, wrist, fingers, thumb, anchor, rune, stone, gauntlet };
}

// perf (gameplay 48): an arm was ~40 meshes (every finger bone, knuckle, tendon and vein its own draw call).
// Fold the meshes of each material into one SkinnedMesh whose bones are the existing pivot groups (rigid,
// weight 1 to the mesh's parent), so the finger animation is unchanged and an arm costs ~8 calls, not ~40.
// Gauntlet meshes stay separate (setGauntlets toggles them).
const _inv = new THREE.Matrix4(), _rel = new THREE.Matrix4();
function skinArm(root, keep) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const by = new Map();
  root.traverse((o) => {
    if (!o.isMesh || keep.has(o) || o.children.length || Array.isArray(o.material)) return;
    let a = by.get(o.material); if (!a) by.set(o.material, a = []); a.push(o);
  });
  for (const [mat, list] of by) {
    if (list.length < 2) continue;
    const bones = [], idx = new Map();
    const gs = list.map((m) => {
      const b = m.parent; if (!idx.has(b)) { idx.set(b, bones.length); bones.push(b); }
      const t = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const k of Object.keys(t.attributes)) if (!['position', 'normal', 'uv'].includes(k)) t.deleteAttribute(k);
      if (!t.attributes.normal) t.computeVertexNormals();
      if (!t.attributes.uv) t.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(t.attributes.position.count * 2), 2));
      t.applyMatrix4(_rel.multiplyMatrices(_inv, m.matrixWorld));
      const n = t.attributes.position.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), bi = idx.get(b);
      for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
      t.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      t.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      return t;
    });
    const g = mergeGeometries(gs); gs.forEach((x) => x.dispose());
    if (!g) continue;
    for (const m of list) { m.parent.remove(m); m.geometry.dispose(); }
    const sm = new THREE.SkinnedMesh(g, mat);
    sm.castShadow = false; sm.receiveShadow = false; sm.frustumCulled = false;
    root.add(sm);
    sm.updateMatrixWorld(true);
    sm.bind(new THREE.Skeleton(bones));
  }
}

const sstep = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
const _A = { x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, wr: 0, spread: 0, thumb: 0, tremor: 0, fist: 0 };
// finger curl 0..~1.1 for the wake choreography at (finger-staggered) time T
function wakeCurl(T) {
  if (T < 0.9) return 0.55;
  if (T < 2.2) return 0.55 - 0.5 * sstep((T - 0.9) / 1.3);
  if (T < 3.4) return 0.05 + 1.0 * sstep((T - 2.2) / 0.8);
  return 1.05 - 0.95 * sstep((T - 3.4) / 0.9);
}

export class Hands {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.01, 10);
    // lit like the world around the player: hemisphere copied from the scene, key from the nearest lamp, a faint rim
    this.hemi = new THREE.HemisphereLight(0x8090b0, 0x302020, 0.6);
    this.key = new THREE.DirectionalLight(0xffeedd, 1.2);
    this.key.position.set(0.4, 1, 0.6);
    this.rim = new THREE.DirectionalLight(0xc8d8ff, 0.3);
    this.rim.position.set(-0.4, 0.5, -1);
    this.scene.add(this.hemi, this.key, this.rim);
    this.skin = M.skin.clone();
    this.skin.emissive = new THREE.Color(0, 0, 0);
    this.skin.color.multiplyScalar(0.78);
    this.runeMat = new THREE.MeshBasicMaterial({ map: T.rune, color: new THREE.Color(3, 1.2, 0.3), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.color = new THREE.Color(1, 0.45, 0.12);
    this.hdr = new THREE.Color(5, 2, 0.5);
    this.veinMat = new THREE.MeshStandardMaterial({ color: 0x7a5048, roughness: 0.55, emissive: new THREE.Color(0, 0, 0) });
    this.nailMat = new THREE.MeshStandardMaterial({ color: 0xd9b9a8, roughness: 0.3 });
    this.act = null; this.actT = 0; this.actK = 0; this._actName = null;
    // gameplay 60: my own bracer/ring/sleeve materials, so a Locker hand wrap can recolour them (setWrap)
    this.wrap = { bracer: M.leather.clone(), ring: M.bronze.clone(), sleeve: M.cloth.clone() }; this.wrap.sleeve.color.set(0x2a2630);
    this.wrap0 = { bracer: this.wrap.bracer.color.getHex(), ring: this.wrap.ring.color.getHex(), sleeve: 0x2a2630, br: this.wrap.bracer.roughness, bm: this.wrap.bracer.metalness };
    this.R = buildArm(1, this.skin, this.runeMat, this.veinMat, this.nailMat, this.wrap);
    this.L = buildArm(-1, this.skin, this.runeMat, this.veinMat, this.nailMat, this.wrap);
    this.scene.add(this.R.root, this.L.root);
    for (const [arm, side] of [[this.R, 1], [this.L, -1]]) {
      arm.side = side;
      arm.castT = 9; arm.power = 1;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: this.hdr.clone(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      sp.scale.setScalar(0.05);
      arm.anchor.add(sp);
      arm.orb = sp;
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), new THREE.MeshBasicMaterial({ color: this.hdr.clone() }));
      arm.anchor.add(core); arm.core = core;
      arm.light = new THREE.PointLight(0xff8040, 0.3, 0.6, 2);
      arm.anchor.add(arm.light);
    }
    // charge orb between hands
    this.chargeOrb = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: new THREE.Color(2, 5, 7), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.chargeOrb.visible = false;
    this.scene.add(this.chargeOrb);
    this.parts = new Particles(900, true);
    this.parts.points.renderOrder = 20;
    this.parts.mat.uniforms.uNear.value = 0;
    this.scene.add(this.parts.points);
    this.switchT = 9; this.pendingElement = null;
    this.charge = 0; this.chargeBlend = 0;
    this.wrathT = 9; this.dashT = 9;
    this.swayX = 0; this.swayY = 0;
    this.emitAcc = 0;
    this.visibleT = 1;
    this.pose = { x: 0.15, y: -0.2, z: -0.42, rx: 0.12, ry: 0.22, rz: 0.42, orb: 0.024, glow: 0.4 }; // low and small: keeps the lower screen clear
    this.setElement('ember', true);
  }
  setScale(h) { this.parts.setScale(h, this.camera.fov); }
  // copy the world's hemisphere light and aim the key light from the nearest lamp, in view space
  _matchLighting(dt) {
    const H = G.hemi, cam = G.camera;
    if (H) { this.hemi.color.copy(H.color); this.hemi.groundColor.copy(H.groundColor); this.hemi.intensity = H.intensity * 0.65; }
    if (!cam || !G.lights) return;
    let best = null, bd = 1e9;
    for (const s of G.lights.sources) { if (!s.on) continue; const d = s.pos.distanceToSquared(cam.position); if (d < bd) { bd = d; best = s; } }
    const k = Math.min(1, dt * 4);
    if (best && bd < best.range * best.range * 1.5) {
      _v.copy(best.pos).sub(cam.position).normalize().transformDirection(_m.copy(cam.matrixWorld).invert());
      _v.y = Math.max(_v.y, 0.25); _v.normalize(); // keep some top light so the backs of the hands read
      this.key.position.lerp(_v, k);
      _c.copy(best.color).lerp(_white, 0.35); this.key.color.lerp(_c, k); // a little less saturated than the lamp
      const I = Math.min(1.8, Math.max(0.5, best.intensity / Math.max(4, bd) * 3));
      this.key.intensity += (I - this.key.intensity) * k;
    } else if (G.sun) {
      this.key.color.lerp(G.sun.color, k); this.key.intensity += (Math.min(1.6, G.sun.intensity) - this.key.intensity) * k;
      _v.set(0.4, 1, 0.6).normalize(); this.key.position.lerp(_v, k);
    }
    this.rim.color.copy(this.hemi.color);
    // scripted acts (pod wake-up, headache) often face a bright backlight: add a soft neutral front fill so the
    // hands keep their skin tone instead of reading dark red-brown
    // bare pre-bond hands get most of the same fill (no palm glow lights them, so they read dark red otherwise)
    const zone = G.level?.handFill?.(G.camera.position) || 0; // levels may ask for more fill in a zone (garden daylight)
    const f = Math.min(1, Math.max(this.actK || 0, G.spells && !G.spells.bound ? 0.75 : 0, zone));
    if (f > 0.01) {
      _v.set(0.1, 0.35, 1).normalize(); this.key.position.lerp(_v, f);
      // in a fill zone the nearest lamp is often a coloured role light: keep the key neutral daylight there
      this.key.color.lerp(_white, Math.min(1, f * 0.7 + zone * 0.3)); this.key.intensity = Math.max(this.key.intensity, 1.3 * f + 0.5 * zone);
      this.hemi.intensity = Math.max(this.hemi.intensity, 0.9 * f + 0.3 * zone);
      this.rim.intensity = 0.3 + 0.5 * f;
    } else this.rim.intensity = 0.3;
  }
  // before the gauntlets are claimed the forearms are bare and the flame runs wild
  setGauntlets(on) {
    this.gauntlets = on;
    for (const a of [this.R, this.L]) for (const m of a.gauntlet) m.visible = on;
  }
  setEnv(hemiSky, hemiGround, intensity, keyColor, keyInt, envMap) {
    this.hemi.color.set(hemiSky); this.hemi.groundColor.set(hemiGround); this.hemi.intensity = intensity;
    this.key.color.set(keyColor); this.key.intensity = keyInt;
    this.scene.environment = envMap || null;
    this.scene.environmentIntensity = 0.25;
  }
  // gameplay 60 Locker: hand wrap = { bracer, ring, sleeve (hex colours), rough, metal } or null for the default
  setWrap(w) {
    const W = this.wrap, d = this.wrap0;
    W.bracer.color.setHex(w?.bracer ?? d.bracer); W.ring.color.setHex(w?.ring ?? d.ring); W.sleeve.color.setHex(w?.sleeve ?? d.sleeve);
    W.bracer.roughness = w?.rough ?? d.br; W.bracer.metalness = w?.metal ?? d.bm;
  }
  setGoldVeins(v) { this.goldVeins = v?.tint ? v : null; if (v?.id === 'gold') this.veinMat.color.setHex(0x8a6030); else if (v?.id === 'silver') this.veinMat.color.setHex(0x9aa4b8); else if (v) this.veinMat.color.setHex(0x2a2022); else this.veinMat.color.setHex(0x7a5048); } // equipped Locker veins ({ id, tint }) or null
  setElement(id, instant = false) {
    const e = elook(id); // gameplay 60: my equipped element skin
    this.elementId = id;
    if (instant) { this._applyColor(e); return; }
    this.switchT = 0; this.pendingElement = e;
  }
  _applyColor(e) {
    this.color.setRGB(...e.color);
    this.hdr.setRGB(...e.hdr);
    this.runeMat.color.setRGB(e.hdr[0] * 0.12, e.hdr[1] * 0.12, e.hdr[2] * 0.12);
    for (const a of [this.R, this.L]) {
      a.orb.material.color.copy(this.hdr).multiplyScalar(this.pose.glow);
      a.core.material.color.copy(this.hdr).multiplyScalar(0.6);
      a.light.color.copy(this.color);
    }
    if (this.L.stone) this.L.stone.material.color.copy(this.hdr).multiplyScalar(0.7);
    this.chargeOrb.material.color.copy(this.hdr);
  }
  cast(side, power = 1) {
    const a = side > 0 ? this.R : this.L;
    a.castT = 0; a.power = power;
    this.parts.burst(_v.setFromMatrixPosition(a.anchor.matrixWorld), 14, { speed: 0.6, life: [0.1, 0.3], size: [0.012, 0.002], c0: this.hdr.toArray(), c1: this.color.toArray(), drag: 4 });
  }
  castBoth(power = 1) { this.cast(1, power); this.cast(-1, power); }
  onWrath() { this.wrathT = 0; }
  onDash() { this.dashT = 0; }
  // world-space spawn position of a palm
  palmWorld(side, out) {
    const a = side > 0 ? this.R : this.L;
    a.root.updateMatrixWorld(true);
    out.setFromMatrixPosition(a.anchor.matrixWorld);
    // hand-scene coordinates are view-space; push slightly forward so projectiles clear the near plane
    out.z -= 0.15;
    return out.applyMatrix4(G.camera.matrixWorld);
  }
  // scripted hand poses (view space); fills out{x,y,z,rx,ry,rz,wr,spread,fist,tremor}
  _actPose(name, s, T, t, o) {
    o.fist = 0; o.tremor = 0; o.spread = 0.5; o.wr = 0;
    if (name === 'head') {
      if (s > 0) {
        const pulse = Math.max(0, Math.sin(T * 9)) * Math.exp(-T * 0.5);
        o.x = 0.205 - 0.012 * pulse; o.y = 0.055; o.z = -0.205; o.rx = 1.35; o.ry = 0.45; o.rz = -Math.PI / 2 + 0.03 * pulse; o.wr = -0.25;
        o.tremor = 1; o.fist = 0.65;
        o.x += Math.sin(t * 31) * 0.0015; o.y += Math.sin(t * 27) * 0.0015;
      } else { o.x = -0.17; o.y = -0.5; o.z = -0.3; o.rx = 0.3; o.ry = -0.2; o.rz = 0.4; o.fist = 0.2; }
      return;
    }
    // wake: hands rise (backs toward the face, fingers up), uncurl, fist, open, roll palms toward the face, lower
    const lag = s < 0 ? 0.15 : 0, Tl = T - lag;
    const rise = sstep(Tl / 1.0), lower = sstep((T - 4.9) / 0.85), roll = sstep((Tl - 3.9) / 1.0);
    const fist = Tl > 2.2 && Tl < 4.2 ? 1 : 0;
    o.x = s * 0.1 - s * 0.02 * roll; o.y = -0.5 + 0.38 * rise + 0.03 * roll - 0.5 * lower; o.z = -0.4 - 0.03 * roll;
    o.rx = 1.25 - 0.1 * rise * (1 - roll) + (Tl > 2.2 && Tl < 3.6 ? 0.08 : 0);
    o.ry = -s * 0.12 * (1 - roll); o.rz = s * 0.12 * (1 - roll) + s * Math.PI * 0.92 * roll;
    o.tremor = 1 - roll * 0.4;
    o.x += Math.sin(t * 17 + s) * 0.0025 * o.tremor; o.y += Math.sin(t * 21 + s * 2) * 0.002 * o.tremor;
    o.rz += Math.sin(t * 13 + s) * 0.025 * o.tremor;
    o.spread = 0.9 + Math.sin(T * 2) * 0.2;
    o.fist = fist ? 0.5 + 0.5 * Math.min(1, Math.max(0, wakeCurl(Tl)) ) : Math.max(0, wakeCurl(Tl) - 0.1);
    o.wr = 0;
  }
  update(dt) {
    const t = G.time, P = G.player;
    this._matchLighting(dt);
    this.switchT += dt; this.wrathT += dt; this.dashT += dt;
    if (this.pendingElement && this.switchT > 0.17) { this._applyColor(this.pendingElement); this.pendingElement = null; }
    const dip = this.switchT < 0.35 ? Math.sin((this.switchT / 0.35) * Math.PI) : 0;
    const charging = G.spells?.charging;
    this.chargeBlend += ((charging ? 1 : 0) - this.chargeBlend) * Math.min(1, dt * 12);
    const cb = this.chargeBlend;
    const wr = this.wrathT < 0.9 ? (this.wrathT < 0.12 ? this.wrathT / 0.12 : Math.max(0, 1 - (this.wrathT - 0.12) / 0.78)) : 0;
    const dashK = this.dashT < 0.3 ? Math.sin((this.dashT / 0.3) * Math.PI) : 0;
    // sway spring
    this.swayX += (-(P?.lookDX ?? 0) * 3 - this.swayX) * Math.min(1, dt * 10);
    this.swayY += ((P?.lookDY ?? 0) * 3 - this.swayY) * Math.min(1, dt * 10);
    this.swayX = Math.max(-0.12, Math.min(0.12, this.swayX));
    this.swayY = Math.max(-0.12, Math.min(0.12, this.swayY));
    const bobA = P ? P.bobAmt : 0, bp = P ? P.bobPhase : 0;
    const sprint = P && P.speed > 7.5 ? 1 : 0;
    // scripted acts ('wake', 'head') show the hands even while a cinematic has them lowered
    if (this.act) {
      if (this.act !== this._actName) { this._actName = this.act; this.actT = 0; }
      this.actT += dt;
    }
    const actOn = !!this.act;
    this.actK += ((actOn ? 1 : 0) - this.actK) * Math.min(1, dt * (actOn ? (this.act === 'head' ? 16 : 8) : 9));
    if (!actOn && this.actK < 0.01) { this.actK = 0; this._actName = null; }
    const ak = this.actK, an = this._actName, aT = this.actT;
    const shown = actOn || (this.lowered ? 0 : 1);
    this.visibleT += ((((P && !P.alive) || !shown) ? 0 : 1) - this.visibleT) * Math.min(1, dt * (actOn ? 10 : this.lowered ? 4 : 2.2));
    const hide = 1 - this.visibleT;
    // inspect: Kael lifts both hands to stare at them (opening cinematic)
    // Y = inspect your gauntlets (toggle, like a weapon inspect); any cast, charge, sprint, dash or death ends it
    if (!this.act && !this.lowered && P?.alive !== false && Input.enabled !== false && Input.hit('KeyY')) { this.inspectY = !this.inspectY; this.inspectT = 0; }
    if (this.inspectY) {
      this.inspectT += dt;
      if (this.act || this.lowered || (P && !P.alive) || charging || sprint || this.dashT < 0.3 || Input.left || Input.right || Input.hit('KeyQ') || Input.hit('KeyF') || Input.hit('KeyE') || Input.hit('Space') || this.switchT < 0.35) this.inspectY = false;
    }
    this.inspectK = (this.inspectK || 0) + (((this.inspect || this.inspectY ? 1 : 0)) - (this.inspectK || 0)) * Math.min(1, dt * 3);
    const ik = this.inspectK;
    const glowPulse = 0.85 + 0.15 * Math.sin(t * 6);

    for (const a of [this.R, this.L]) {
      const s = a.side;
      a.castT += dt;
      const ct = a.castT;
      const p = (ct < 0.045 ? ct / 0.045 : Math.exp(-(ct - 0.045) * 8)) * a.power;
      const idleB = Math.sin(t * 1.6 + s) * 0.004;
      const Q = this.pose;
      const gb = this.gauntlets === false ? 0 : 1; // bracers add bulk: sit a little lower and wider so they stay in the corners
      let x = s * (Q.x + 0.025 * gb), y = Q.y + idleB - 0.04 * gb, z = Q.z - 0.02 * gb;
      let rx = Q.rx, ry = s * Q.ry, rz = -s * Q.rz;
      // bob
      x += Math.cos(bp) * 0.012 * bobA * s * 0.5 + Math.cos(bp) * 0.01 * bobA;
      y += -Math.abs(Math.sin(bp)) * 0.016 * bobA;
      // sprint pose
      y -= sprint * 0.04; rx -= sprint * 0.35; z += sprint * 0.03;
      // sway
      x += this.swayX * 0.5; y += this.swayY * 0.4; ry += this.swayX * 0.8; rx += this.swayY * 0.6;
      // cast
      z -= 0.1 * p; y += 0.035 * p; x -= s * 0.035 * p; ry += s * 0.08 * p;
      // charge pose
      x = x + (s * 0.075 - x) * cb; y = y + (-0.14 - y) * cb; z = z + (-0.33 - z) * cb;
      rz = rz + (-s * 1.35 - rz) * cb; ry = ry + (s * 0.15 - ry) * cb; rx = rx + (0.25 - rx) * cb;
      // wrath pose
      x += s * 0.06 * wr; z -= 0.14 * wr; y += 0.05 * wr; rz += s * 0.3 * wr;
      // inspect pose: hands rise toward the middle of the view, palms turned up
      if (this.inspectY) { // pushed out and tipped down so the whole gauntlet and forearm (wrist to elbow) sit in view
        x += (s * 0.16 - x) * ik; y += (0.13 - y) * ik; z += (-0.84 - z) * ik; rx += (1.2 - rx) * ik; ry += (s * 0.25 - ry) * ik; rz += (-s * 0.25 - rz) * ik;
      } else { x = x + (s * 0.11 - x) * ik; y += 0.07 * ik; z += 0.02 * ik; rx += 0.75 * ik; rz += -s * 0.35 * ik; }
      if (this.inspectY) { // slow turn: palm up, then roll to show the back of the gauntlet
        const w = ik * Math.sin(this.inspectT * 1.1 - 0.4);
        rz += -s * 0.9 * w; ry += s * 0.35 * w; rx += 0.12 * Math.sin(this.inspectT * 0.8) * ik;
      }
      x += Math.sin(t * 9 + s) * 0.003 * ik; y += Math.sin(t * 11.3 + s * 2) * 0.003 * ik;
      // dash, switch, death
      y -= 0.07 * dashK + 0.28 * dip + 0.45 * hide; z += 0.06 * dashK;
      let wristX = Math.max(p * 1.05, wr * 1.2) + cb * 0.2;
      let actCurl = 0, actSpread = 0, actThumb = 0;
      if (ak > 0.001) {
        this._actPose(an, s, aT, t, _A);
        x += (_A.x - x) * ak; y += (_A.y - y) * ak; z += (_A.z - z) * ak;
        rx += (_A.rx - rx) * ak; ry += (_A.ry - ry) * ak; rz += (_A.rz - rz) * ak;
        wristX += (_A.wr - wristX) * ak;
      }
      a.root.position.set(x, y, z);
      a.root.rotation.set(rx, ry, rz, 'YXZ');
      // wrist: palm forward on cast
      a.wrist.rotation.set(wristX, 0, 0);
      // fingers
      const ext = Math.max(p, wr);
      for (let i = 0; i < 4; i++) {
        const segs = a.fingers[i];
        const ripple = Math.sin(t * 2.3 + i * 0.8 + s * 2) * 0.07;
        const rest = 0.32 + i * 0.07 + ripple;
        const hold = 0.55 + i * 0.05;
        let c = (rest + (hold - rest) * cb) * (1 - ext) + (-0.08) * ext;
        let spr = 0.35 + ext * 1.4;
        if (ak > 0.001) {
          const ac = an === 'wake' ? wakeCurl(aT - i * 0.1 - (s < 0 ? 0.15 : 0)) + Math.sin(t * 27 + i * 2 + s) * 0.03 * _A.tremor : 0.5;
          c += (ac - c) * ak; spr += (_A.spread - spr) * ak;
        }
        segs[0].rotation.x = -c * 0.9;
        segs[1].rotation.x = -c * 1.25;
        segs[2].rotation.x = -c * 1.0;
        segs[0].rotation.y = -(i - 1.5) * 0.12 * spr * s;
      }
      let t1 = -0.25 + ext * 0.2, t2 = -0.3 + ext * 0.25;
      if (ak > 0.001) { t1 += (-0.25 - _A.fist * 0.55 - t1) * ak; t2 += (-0.3 - _A.fist * 0.7 - t2) * ak; }
      a.thumb[1].rotation.x = t1;
      a.thumb[2].rotation.x = t2;
      // orb glow
      const orbS = (this.pose.orb + p * 0.07 + wr * 0.1) * glowPulse;
      const bare = !!G.spells && !G.spells.bound; // before the altar bond: powerless hands, no element at all
      a.orb.scale.setScalar(orbS * (1 - ak));
      a.orb.visible = a.core.visible = ak < 0.5 && !bare;
      a.light.intensity = bare ? 0 : (0.12 + p * 0.6 + wr * 1.2) * (1 - ak);
      // veins glow only while casting (and as the unstable graft overheats); at rest they are plain skin relief
      const heat = this.gauntlets === false ? (G.spells?.heat ?? 0) : 0;
      const castP = Math.max(this.R.castT < 0.25 ? 1 - this.R.castT / 0.25 : 0, this.L.castT < 0.25 ? 1 - this.L.castT / 0.25 : 0);
      const flick = heat > 0.3 ? Math.max(0, Math.sin(t * 13) * Math.sin(t * 7.3)) * heat : 0;
      const gk = bare ? 0 : 1;
      // gameplay 60: level 40 gold veins glow softly even at rest
      if (this.goldVeins) this.veinMat.emissive.setRGB(...this.goldVeins.tint).multiplyScalar(0.25 + gk * (castP * 1.6 + cb * 0.8 + wr * 1.2));
      else this.veinMat.emissive.copy(this.color).multiplyScalar(gk * (castP * 1.4 + cb * 0.8 + wr * 1.2 + heat * 0.9 + flick * 0.6));
      this.skin.emissive.copy(this.color).multiplyScalar(gk * (castP * 0.12 + wr * 0.3 + cb * 0.12 + heat * 0.15));
    }
    // charge orb
    const ch = G.spells ? G.spells.chargeFrac : 0;
    this.chargeOrb.visible = cb > 0.05;
    if (this.chargeOrb.visible) {
      this.chargeOrb.position.set(0, -0.15 + this.swayY * 0.4, -0.36);
      this.chargeOrb.scale.setScalar((0.04 + ch * 0.14) * cb * (0.9 + 0.1 * Math.sin(t * 30)));
    }
    // ambient hand particles
    this.R.root.updateMatrixWorld(true); this.L.root.updateMatrixWorld(true);
    const wild = this.gauntlets === false;
    const bareHands = !!G.spells && !G.spells.bound;
    this.emitAcc += dt * (ak > 0.3 || bareHands ? 0 : wild ? 46 : 18);
    if (ak > 0.3 || bareHands) this.emitAcc = 0;
    const el = this.elementId;
    while (this.emitAcc > 1) {
      this.emitAcc -= 1;
      const a = Math.random() < 0.5 ? this.R : this.L;
      const tip = a.fingers[Math.floor(Math.random() * 4)][2];
      _v.setFromMatrixPosition(Math.random() < 0.6 ? a.anchor.matrixWorld : tip.matrixWorld);
      const c0 = this.hdr.toArray().map((v) => v * 0.35), c1 = this.color.toArray().map((v) => v * 0.2);
      if (el === 'ember' && wild) {
        // untamed flame licks up the bare forearm
        const fa = Math.random() < 0.5 ? a.anchor : a.root;
        _v.setFromMatrixPosition(fa.matrixWorld);
        this.parts.emit(_v.x + (Math.random() - 0.5) * 0.06, _v.y + (Math.random() - 0.3) * 0.04, _v.z + (Math.random() - 0.5) * 0.06, (Math.random() - 0.5) * 0.08, 0.1 + Math.random() * 0.18, (Math.random() - 0.5) * 0.08, 0.3 + Math.random() * 0.35, 0.016, 0.003, c0.map((v) => v * 1.6), c1, 1, -0.1, 0);
      } else if (el === 'ember') this.parts.emit(_v.x + (Math.random() - 0.5) * 0.03, _v.y, _v.z + (Math.random() - 0.5) * 0.03, (Math.random() - 0.5) * 0.03, 0.06 + Math.random() * 0.08, (Math.random() - 0.5) * 0.03, 0.4 + Math.random() * 0.4, 0.008, 0.002, c0, c1, 1, -0.05, 0);
      else if (el === 'storm') this.parts.emit(_v.x, _v.y, _v.z, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, 0.06 + Math.random() * 0.08, 0.01, 0.002, [3, 4.5, 9], c1, 1, 0, 2);
      else this.parts.emit(_v.x + (Math.random() - 0.5) * 0.04, _v.y, _v.z + (Math.random() - 0.5) * 0.04, (Math.random() - 0.5) * 0.02, -0.02 - Math.random() * 0.03, (Math.random() - 0.5) * 0.02, 0.6 + Math.random() * 0.5, 0.006, 0.014, c0, [0.2, 0.4, 0.5], 0.7, 0.02, 0.5);
    }
    if (ch > 0 && this.chargeOrb.visible) {
      for (let i = 0; i < 2; i++) {
        const ang = Math.random() * Math.PI * 2, r = 0.08;
        const o = this.chargeOrb.position;
        this.parts.emit(o.x + Math.cos(ang) * r, o.y + Math.sin(ang) * r, o.z, -Math.cos(ang) * 0.4, -Math.sin(ang) * 0.4, 0, 0.18, 0.008, 0.002, this.hdr.toArray(), this.color.toArray(), 1, 0, 0);
      }
    }
    this.parts.update(dt);
  }
}
