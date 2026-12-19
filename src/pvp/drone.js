// Practice range flying target: a low-poly quadcopter after NINJA's drone sheet (folding body, four arms with motors and
// rotors, nose gimbal camera, landing legs). ~450 tris, shared geometry and materials. Local origin = the dummy's feet; the
// body hangs about 1.1 m up so it sits where the dummy's hit capsule is (range.js drone lane).
import * as THREE from 'three';

let SH = null;
function shared() {
  if (SH) return SH;
  const mk = (g) => { g.userData.shared = true; return g; };
  const std = (c, r, m) => { const x = new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m }); x.userData.shared = true; return x; };
  const glow = (r, g, b) => { const x = new THREE.MeshStandardMaterial({ color: 0x101010, emissive: new THREE.Color(r, g, b), emissiveIntensity: 1 }); x.userData.shared = true; return x; };
  const rotor = new THREE.MeshStandardMaterial({ color: 0x20242a, roughness: 0.6, transparent: true, opacity: 0.5, depthWrite: false }); rotor.userData.shared = true;
  SH = {
    body: mk(new THREE.BoxGeometry(0.46, 0.2, 0.86)), nose: mk(new THREE.BoxGeometry(0.34, 0.16, 0.2)), dome: mk(new THREE.BoxGeometry(0.3, 0.08, 0.4)),
    arm: mk(new THREE.BoxGeometry(0.62, 0.07, 0.1)), motor: mk(new THREE.CylinderGeometry(0.075, 0.085, 0.13, 8)),
    rotor: mk(new THREE.CylinderGeometry(0.36, 0.36, 0.012, 14)), blade: mk(new THREE.BoxGeometry(0.72, 0.012, 0.05)),
    leg: mk(new THREE.BoxGeometry(0.05, 0.3, 0.05)), gimbal: mk(new THREE.SphereGeometry(0.1, 8, 6)), lens: mk(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 8)),
    led: mk(new THREE.BoxGeometry(0.06, 0.03, 0.03)),
    mBody: std(0x9aa0a8, 0.5, 0.35), mDark: std(0x23262c, 0.55, 0.4), mRotor: rotor, mRed: glow(4, 0.35, 0.2), mWhite: glow(2.2, 2.4, 2.8),
  };
  return SH;
}

export function makeDrone() {
  const S = shared(), g = new THREE.Group(), d = new THREE.Group(); d.position.y = 1.1; g.add(d);
  const add = (geo, mat, x, y, z, ry = 0, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); d.add(m); return m; };
  add(S.body, S.mBody, 0, 0, 0);
  add(S.dome, S.mBody, 0, 0.13, -0.08);
  add(S.nose, S.mDark, 0, -0.01, 0.46);
  add(S.gimbal, S.mDark, 0, -0.14, 0.42);
  add(S.lens, S.mWhite, 0, -0.14, 0.51, 0, Math.PI / 2);
  add(S.led, S.mRed, 0, 0.06, -0.44); // tail light
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const ax = sx * 0.4, az = sz * 0.36;
    add(S.arm, S.mBody, sx * 0.31, 0.04, sz * 0.3, -sx * sz * 0.72);
    add(S.motor, S.mDark, ax + sx * 0.06, 0.1, az + sz * 0.06);
    add(S.rotor, S.mRotor, ax + sx * 0.06, 0.18, az + sz * 0.06);
    const b1 = add(S.blade, S.mDark, ax + sx * 0.06, 0.18, az + sz * 0.06, 0.5 * sx * sz);
    add(S.leg, S.mDark, ax * 0.9, -0.13, az * 0.9);
    void b1;
  }
  return g;
}
