// Practice range targets (NINJA's target sheet): woven straw target, hanging clay pot, swinging shield target, training
// manikin, stacked clay jars, plus the flying drone. Each lane of the range gets one look; the hit capsule is still the
// dummy's (feet up to 1.8 m), so every model keeps its aiming point at 1.0-1.7 m. Geometry is merged once per kind and
// shared (a few draw calls per target). Local origin = feet, front = +z (net.js turns it to face the player).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeDrone } from './drone.js';

export const TARGET_LANE = { static: 'straw', strafe: 'shield', peek: 'manikin', jump: 'pot', pack: 'jars', drone: 'drone' };

const MATS = {};
function mat(k) {
  if (MATS[k]) return MATS[k];
  const std = (c, r = 0.85, m = 0.05) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
  const m = { wood: std(0x7a5c3c), straw: std(0xb8995a, 0.95), clay: std(0xa0603c, 0.8), stone: std(0x7d7b78, 0.95), iron: std(0x3a3b3f, 0.5, 0.6), rope: std(0x9c8456, 0.95), bark: std(0xc2a878, 0.8) }[k];
  if (!m) { // concentric scoring rings, red bullseye
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    for (let i = 0; i < 6; i++) { g.fillStyle = i === 5 ? '#b3261e' : i % 2 ? '#d9c28a' : '#a9884c'; g.beginPath(); g.arc(64, 64, 64 - i * 11, 0, 7); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true;
    MATS[k] = new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }); MATS[k].userData.shared = true; return MATS[k];
  }
  m.userData.shared = true; return (MATS[k] = m);
}

const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, n = 8) => new THREE.CylinderGeometry(rt, rb, h, n);
const ball = (r, sy = 1) => { const g = new THREE.SphereGeometry(r, 9, 7); g.scale(1, sy, 1); return g; };
// a part: [geometry, material, x, y, z, rx, ry, rz]
const BUILD = {
  straw: () => [ // round straw boss on an A-frame easel, tilted back a little
    ...[-0.5, 0.5].flatMap((s) => [[box(0.07, 1.2, 0.07), 'wood', s * 0.42, 0.55, -0.1, 0.12, 0, -s * 0.1]]),
    [box(0.07, 1.5, 0.07), 'wood', 0, 0.7, -0.45, -0.32, 0, 0], [box(0.95, 0.06, 0.06), 'wood', 0, 0.35, -0.08],
    [cyl(0.5, 0.5, 0.15, 20), 'straw', 0, 1.22, 0, Math.PI / 2 - 0.12, 0, 0],
    [new THREE.CircleGeometry(0.5, 20), 'face', 0, 1.22 + 0.01, 0.087, -0.12, 0, 0],
  ],
  pot: () => [ // gallows frame with a clay pot on a rope
    [box(0.1, 2.05, 0.1), 'wood', -0.75, 1.02, 0], [box(0.1, 2.05, 0.1), 'wood', 0.75, 1.02, 0], [box(1.7, 0.12, 0.12), 'wood', 0, 2.0, 0],
    [box(0.1, 0.1, 0.9), 'wood', -0.75, 0.05, 0], [box(0.1, 0.1, 0.9), 'wood', 0.75, 0.05, 0],
    [cyl(0.015, 0.015, 0.62, 5), 'rope', 0, 1.7, 0], [cyl(0.24, 0.015, 0.3, 6), 'rope', 0, 1.62, 0],
    [ball(0.3, 0.9), 'clay', 0, 1.2, 0], [cyl(0.2, 0.2, 0.08, 10), 'clay', 0, 1.46, 0],
  ],
  shield: () => [ // swinging round shield between two posts
    [box(0.1, 2.0, 0.1), 'wood', -0.7, 1.0, 0], [box(0.1, 2.0, 0.1), 'wood', 0.7, 1.0, 0], [box(1.6, 0.1, 0.1), 'wood', 0, 1.95, 0],
    [box(0.1, 0.08, 0.9), 'wood', -0.7, 0.04, 0], [box(0.1, 0.08, 0.9), 'wood', 0.7, 0.04, 0],
    [cyl(0.012, 0.012, 0.55, 4), 'iron', -0.3, 1.66, 0], [cyl(0.012, 0.012, 0.55, 4), 'iron', 0.3, 1.66, 0],
    [cyl(0.5, 0.5, 0.05, 18), 'iron', 0, 1.2, 0, Math.PI / 2], [cyl(0.46, 0.46, 0.08, 18), 'wood', 0, 1.2, 0.01, Math.PI / 2],
    [ball(0.11, 0.6), 'iron', 0, 1.2, 0.06, Math.PI / 2],
  ],
  manikin: () => [ // wooden training dummy on a stone footing
    [box(0.8, 0.1, 0.6), 'stone', 0, 0.05, 0], [box(0.55, 0.1, 0.4), 'stone', 0, 0.15, 0], [box(0.12, 0.95, 0.12), 'wood', 0, 0.65, 0],
    [box(0.5, 0.66, 0.26), 'bark', 0, 1.2, 0], [box(0.4, 0.1, 0.22), 'bark', 0, 1.55, 0],
    [cyl(0.07, 0.07, 0.12, 8), 'bark', -0.3, 1.45, 0, 0, 0, Math.PI / 2], [cyl(0.07, 0.07, 0.12, 8), 'bark', 0.3, 1.45, 0, 0, 0, Math.PI / 2],
    [ball(0.15, 1.15), 'bark', 0, 1.7, 0],
  ],
  jars: () => { // trestle table with six jars in a pyramid
    const p = [[box(1.3, 0.07, 0.6), 'wood', 0, 0.78, 0], [box(1.1, 0.06, 0.06), 'wood', 0, 0.3, 0]];
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.push([box(0.07, 0.78, 0.07), 'wood', sx * 0.56, 0.39, sz * 0.24]);
    const jar = (x, y) => { p.push([ball(0.15, 1.05), 'clay', x, y + 0.15, 0], [cyl(0.06, 0.08, 0.07, 8), 'clay', x, y + 0.32, 0]); };
    for (const x of [-0.36, 0, 0.36]) jar(x, 0.815);
    for (const x of [-0.18, 0.18]) jar(x, 1.12);
    jar(0, 1.42); return p;
  },
};

const CACHE = {};
function geos(kind) {
  if (CACHE[kind]) return CACHE[kind];
  const by = {};
  for (const [geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0] of BUILD[kind]()) {
    geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    (by[m] ||= []).push(geo);
  }
  return (CACHE[kind] = Object.entries(by).map(([m, list]) => { const g = list.length > 1 ? mergeGeometries(list) : list[0]; g.userData.shared = true; return [g, mat(m)]; }));
}

export function makeTarget(kind) {
  if (kind === 'drone') return makeDrone();
  if (!BUILD[kind]) kind = 'manikin';
  const g = new THREE.Group();
  for (const [geo, m] of geos(kind)) g.add(new THREE.Mesh(geo, m));
  return g;
}
