// Practice range dressing after NINJA's 3D render: panelled grey walls, pillars with thin light strips, ring-patterned gallery floor
// with a centre emblem, benches and gear racks, door frames, an overhead target rail. Visuals only (no collision), a handful of draw calls.
import * as THREE from 'three';

function tex(w, h, draw, rep) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.65, metalness: 0.15, ...o });
const glow = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });

// many boxes in one draw call: items = [x, y, z, w, h, d, ry]
function boxes(root, mat, items, shadow = false) {
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, items.length), o = new THREE.Object3D();
  items.forEach(([x, y, z, w, h, d, ry = 0], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.scale.set(w, h, d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.castShadow = shadow; m.receiveShadow = true; m.userData.noCull = true; m.frustumCulled = false; root.add(m); return m;
}

export function dressRange(root, R) {
  const g = R.gallery, dark = std(0x7c838c, { metalness: 0.3 }), light = std(0xdde1e5), blue = glow(0.4, 1.3, 1.7), amber = glow(1.5, 1.0, 0.45);
  if (g) {
    // gallery floor: concentric rings, 8 radial seams and a centre emblem on one disc
    const floorTex = tex(512, 512, (x, S) => {
      const m = S / 2, k = m / g.r; x.fillStyle = '#c4c8cc'; x.fillRect(0, 0, S, S);
      x.strokeStyle = '#8f959d'; x.lineWidth = 2;
      for (const r of [3.2, 5.0, 8.8, 10.8]) { x.beginPath(); x.arc(m, m, r * k, 0, 6.2832); x.stroke(); }
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4 + Math.PI / 8; x.beginPath(); x.moveTo(m + Math.cos(a) * 6.2 * k, m + Math.sin(a) * 6.2 * k); x.lineTo(m + Math.cos(a) * g.r * k, m + Math.sin(a) * g.r * k); x.stroke(); }
      x.fillStyle = '#d6dade'; x.beginPath(); x.arc(m, m, 3.2 * k, 0, 6.2832); x.fill();
      x.strokeStyle = '#5f6670'; x.lineWidth = 3; for (const r of [1.5, 1.05]) { x.beginPath(); x.arc(m, m, r * k, 0, 6.2832); x.stroke(); }
      x.strokeStyle = '#4aa8d8'; x.lineWidth = 4; x.beginPath(); x.arc(m, m, 0.75 * k, 0, 6.2832); x.stroke();
      for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; x.strokeStyle = '#5f6670'; x.lineWidth = 6; x.beginPath(); x.moveTo(m + Math.cos(a) * 1.05 * k, m + Math.sin(a) * 1.05 * k); x.lineTo(m + Math.cos(a) * 1.5 * k, m + Math.sin(a) * 1.5 * k); x.stroke(); }
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(g.r, 64), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(g.x, 0.03, g.z); floor.receiveShadow = true; root.add(floor);
    // wall pillars (skip the corridor gap) + an amber light band
    const gapRad = (g.gap * Math.PI) / 180, P = [], B = [], K = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, d = Math.abs(((a - Math.PI + Math.PI * 3) % (Math.PI * 2)) - Math.PI); // angle from north (-z)
      if (d < gapRad + 0.2) continue;
      const x = g.x + Math.sin(a) * (g.r + 0.2), z = g.z + Math.cos(a) * (g.r + 0.2);
      if (i % 2 === 0) P.push([x, 4, z, 0.8, 8, 0.55, a]);
      else if (i % 4 === 1) B.push([g.x + Math.sin(a) * (g.r - 0.6), 0.28, g.z + Math.cos(a) * (g.r - 0.6), 2.6, 0.56, 0.7, a]); // benches
      else if (i % 4 === 3) K.push([g.x + Math.sin(a) * (g.r - 0.3), 1.0, g.z + Math.cos(a) * (g.r - 0.3), 1.5, 2.0, 0.3, a]); // gear racks
    }
    boxes(root, light, P); boxes(root, std(0x9ea5ad), B); boxes(root, dark, K);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(g.r + 0.3, g.r + 0.3, 0.14, 48, 1, true, Math.PI + gapRad, Math.PI * 2 - gapRad * 2), amber);
    band.material.side = THREE.DoubleSide; band.position.set(g.x, 4.6, g.z); root.add(band);
    // door frames at both ends of the corridor
    for (const z of [17.5, 22.6]) boxes(root, light, [[-2.3, 2.6, z, 0.5, 5.2, 0.7], [2.3, 2.6, z, 0.5, 5.2, 0.7], [0, 5.35, z, 5.1, 0.5, 0.7]]), boxes(root, blue, [[-2.02, 2.4, z, 0.06, 4.6, 0.4], [2.02, 2.4, z, 0.06, 4.6, 0.4]]);
  }
  // shooting hall: pillars with blue strips along both side walls, bench rail overhead at the back, hanging targets
  const S = [], Pl = [];
  for (let z = -40; z <= 12; z += 6.5) for (const sx of [-1, 1]) Pl.push([sx * 9.75, 4, z, 0.5, 8, 0.8]);
  for (const sx of [-1, 1]) { S.push([sx * 9.96, 0.4, -13, 0.06, 0.1, 60], [sx * 9.96, 5.2, -13, 0.06, 0.1, 60]); }
  S.push([0, 5.2, -43.94, 20, 0.1, 0.06]);
  boxes(root, light, Pl); boxes(root, blue, S);
  const rail = [[0, 6.4, -41.6, 19.6, 0.22, 0.22]];
  for (const x of [-6, -2, 2, 6]) rail.push([x, 5.9, -41.6, 0.08, 1.0, 0.08]);
  boxes(root, dark, rail);
  const tgt = [], tgtIn = [];
  for (const x of [-6, -2, 2, 6]) { tgt.push([x, 4.7, -41.6, 0.9, 1.4, 0.06]); tgtIn.push([x, 4.7, -41.55, 0.5, 1.0, 0.04]); }
  boxes(root, std(0x6a7078), tgt); boxes(root, std(0xb8bec6), tgtIn);
}
