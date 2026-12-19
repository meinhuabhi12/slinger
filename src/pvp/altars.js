// Practice range gauntlet altars: five octagonal rune pedestals (after NINJA's altar sheet) in an arc in front of the
// spawn, one per element, each with a gauntlet floating between its four horns. Step up to one and that role is your
// practice gauntlet (the same switch as keys 1-5). Visual + a client-side collision box; the server never sees them.
import { dressRange } from './rangedecor.js';
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { THEMES, THEME_ORDER } from '../player/themes.js';
import { ELEMENTS } from '../player/elements.js';
import { MAPS } from '../../server/pvp.js';

const TAU = Math.PI * 2, USE_R = 1.9, SPACING = 4;
function labelTex(role, el, on) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const x = c.getContext('2d'); x.textAlign = 'center';
  x.fillStyle = 'rgba(10,8,8,0.6)'; x.fillRect(0, 0, 256, 96);
  x.strokeStyle = el.css; x.lineWidth = on ? 4 : 2; x.strokeRect(2, 2, 252, 92);
  x.fillStyle = el.css; x.font = 'bold 34px Rajdhani, sans-serif'; x.fillText(el.name.toUpperCase(), 128, 38);
  x.fillStyle = '#e8dcc0'; x.font = '600 20px Rajdhani, sans-serif'; x.fillText(on ? 'EQUIPPED' : `${role} · walk up to equip`, 128, 72);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

function gauntlet(el) {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2b2a2e, roughness: 0.45, metalness: 0.7 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(...el.hdr).multiplyScalar(0.3), toneMapped: false });
  const add = (geo, mat, x, y, z, rx = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.x = rx; g.add(m); return m; };
  add(new THREE.CylinderGeometry(0.1, 0.07, 0.34, 6), metal, 0, 0, 0);          // forearm bracer
  add(new THREE.CylinderGeometry(0.105, 0.105, 0.05, 6), glow, 0, 0.1, 0);      // glowing band
  add(new THREE.BoxGeometry(0.17, 0.08, 0.17), metal, 0, 0.21, 0.02);           // back of the hand
  for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.03, 0.03, 0.14), metal, -0.06 + i * 0.04, 0.23, 0.15);
  add(new THREE.BoxGeometry(0.035, 0.035, 0.1), metal, 0.1, 0.2, 0.08);          // thumb
  add(new THREE.OctahedronGeometry(0.045, 0), glow, 0, 0.27, 0.02);              // element core
  g.rotation.x = 0.35;
  const w = new THREE.Group(); w.add(g); return w;
}

function altar(id, role) {
  const el = ELEMENTS[THEMES[id].element], g = new THREE.Group();
  const stone = new THREE.MeshStandardMaterial({ color: 0x8c8a86, roughness: 0.85, metalness: 0.05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x5d5b58, roughness: 0.9 });
  const rune = new THREE.MeshBasicMaterial({ color: new THREE.Color(...el.hdr).multiplyScalar(0.18), toneMapped: false });
  const oct = (rt, rb, h, y, m) => { const c = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 8), m); c.rotation.y = Math.PI / 8; c.position.y = y; g.add(c); return c; };
  oct(0.84, 0.88, 0.12, 0.06, stone); oct(0.7, 0.76, 0.12, 0.18, dark);           // stepped base
  oct(0.5, 0.56, 0.3, 0.39, stone); oct(0.55, 0.36, 0.3, 0.69, stone);              // waisted column
  oct(0.74, 0.62, 0.16, 0.92, stone); oct(0.8, 0.8, 0.07, 1.03, dark);              // top plate and rim
  const inlay = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.5, 8), rune); inlay.rotation.set(-Math.PI / 2, 0, Math.PI / 8); inlay.position.y = 1.075; g.add(inlay);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.22, 8), rune); ring.rotation.set(-Math.PI / 2, 0, Math.PI / 8); ring.position.y = 1.078; g.add(ring);
  for (let i = 0; i < 8; i++) { // rune slits round the column
    const a = (i + 0.5) * TAU / 8, s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.02), rune);
    s.position.set(Math.sin(a) * 0.485, 0.55, Math.cos(a) * 0.485); s.rotation.y = a; g.add(s);
  }
  for (let i = 0; i < 4; i++) { // four horns that frame the float zone
    const a = i * TAU / 4, h = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.11, 0.78, 4), stone);
    h.position.set(Math.sin(a) * 0.66, 1.44, Math.cos(a) * 0.66); h.rotation.set(Math.cos(a) * 0.16, 0, -Math.sin(a) * 0.16); h.rotation.order = 'ZXY'; g.add(h);
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.12, 0.04), rune); tip.position.set(Math.sin(a) * 0.72, 1.76, Math.cos(a) * 0.72); g.add(tip);
  }
  const gl = gauntlet(el); gl.position.y = 1.55; g.add(gl);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTex(role, el, false), depthWrite: false, transparent: true }));
  sp.scale.set(1.5, 0.56, 1); sp.position.y = 2.45; sp.renderOrder = 30; g.add(sp);
  return { g, gl, sp, inlay, ring, el, id, role };
}

export const Altars = {
  list: null, key: null,
  // where the altars stand: an arc in front of the player's practice spot (map.range.view = [x, z, yaw])
  spots(map) {
    const R = map.range, a = R?.altars;
    if (a) return THEME_ORDER.map((_, i) => { const t = (a.angles[i] * Math.PI) / 180; return [a.x + Math.sin(t) * a.r, a.z - Math.cos(t) * a.r]; }); // ring round the gallery (0 deg = north, toward the corridor)
    const v = R?.view; if (!v) return null;
    const [vx, vz, yaw] = v, fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    return THEME_ORDER.map((_, i) => { const o = (i - 2) * SPACING, f = 3.8 - 0.3 * (i - 2) * (i - 2); return [vx + fx * f + rx * o, vz + fz * f + rz * o]; });
  },
  // the round gallery wall, its dais, the lane stripes and the moving-target tracks (map.range.gallery / marks): visuals only
  decor(map) {
    const R = map.range, root = G.levelRoot, g = R?.gallery; if (!root) return;
    const stone = new THREE.MeshStandardMaterial({ color: 0xb4b9bf, roughness: 0.75, metalness: 0.1, side: THREE.DoubleSide });
    if (g) {
      const gap = (g.gap * Math.PI) / 180, wall = new THREE.Mesh(new THREE.CylinderGeometry(g.r + 0.5, g.r + 0.5, 8, 48, 1, true, Math.PI + gap, Math.PI * 2 - gap * 2), stone);
      wall.position.set(g.x, 4, g.z); root.add(wall);
      const floor = new THREE.Mesh(new THREE.CircleGeometry(g.r, 48), new THREE.MeshStandardMaterial({ color: 0x6e6c68, roughness: 0.95 })); floor.rotation.x = -Math.PI / 2; floor.position.set(g.x, 0.02, g.z); root.add(floor);
      const dais = new THREE.Mesh(new THREE.RingGeometry(5.6, 6, 48), new THREE.MeshBasicMaterial({ color: 0xc9a45c })); dais.rotation.x = -Math.PI / 2; dais.position.set(g.x, 0.04, g.z); root.add(dais); // the Tree ring
    }
    dressRange(root, R);
    const M = R?.marks; if (!M) return;
    const line = new THREE.MeshBasicMaterial({ color: 0xe8dcc0 }), track = new THREE.MeshBasicMaterial({ color: 0x40d8ff });
    const strip = (mat, x, z, w, d) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.03, z); root.add(m); };
    for (const l of M.lanes) {
      strip(line, 0, l.z, 20, 0.12);
      const c = document.createElement('canvas'); c.width = 128; c.height = 48; const x = c.getContext('2d'); x.font = 'bold 34px Rajdhani, sans-serif'; x.textAlign = 'center'; x.fillStyle = '#e8dcc0'; x.fillText(l.label, 64, 36);
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.9), new THREE.MeshBasicMaterial({ map: t, transparent: true })); m.rotation.x = -Math.PI / 2; m.position.set(-8.6, 0.04, l.z + 0.7); root.add(m);
    }
    for (const t of M.tracks) strip(track, t.x, (t.z0 + t.z1) / 2, 0.12, Math.abs(t.z0 - t.z1));
  },
  build(mapId) {
    const sp = this.spots(MAPS[mapId]); if (!sp || !G.levelRoot || !G.world) return;
    this.list = THEME_ORDER.map((id, i) => {
      const a = altar(id, THEMES[id].name), [x, z] = sp[i];
      a.g.position.set(x, 0, z); a.x = x; a.z = z; a.inside = false; a.on = null; a.ph = i * 1.3;
      G.levelRoot.add(a.g); G.world.addBoxC(x, 0, z, 1.4, 1.1, 1.4);
      return a;
    });
    this.decor(MAPS[mapId]);
    this.key = mapId;
  },
  clear() { this.list = null; this.key = null; },
  update(dt, Range) {
    if (!this.list) { if (G.levelRoot && G.level?.id === Range.mapId && G.world) this.build(Range.mapId); if (!this.list) return; }
    const P = G.player, cur = Range.me?.pv?.theme, t = performance.now() / 1000;
    for (const a of this.list) {
      const on = a.id === cur;
      if (on !== a.on) { // equipped altar: brighter inlay and an EQUIPPED label
        a.on = on; a.sp.material.map?.dispose(); a.sp.material.map = labelTex(a.role, a.el, on); a.sp.material.needsUpdate = true;
        const k = on ? 0.5 : 0.18; for (const m of [a.inlay, a.ring]) m.material.color.setRGB(...a.el.hdr.map((v) => v * k));
      }
      a.gl.position.y = 1.55 + Math.sin(t * 1.6 + a.ph) * 0.07; a.gl.rotation.y = t * 0.9 + a.ph;
      if (!P?.alive) continue;
      const inside = Math.hypot(P.pos.x - a.x, P.pos.z - a.z) < USE_R && P.pos.y < 1.6;
      if (inside && !a.inside) {
        Range.drillEvent?.('theme');
        if (!on) {
          Range.setTheme(a.id);
          G.hud?.toast(`${a.role} · ${a.el.name} gauntlet equipped`);
          G.audio?.play('pickup', null, 0.5, 1.1);
          G.fx?.add?.burst?.(new THREE.Vector3(a.x, 1.5, a.z), 30, { speed: 2.2, life: [0.4, 0.9], size: [0.12, 0.03], c0: a.el.hdr, c1: a.el.hdr.map((v) => v * 0.15), grav: -0.4, drag: 1.5, up: 1 });
        }
      }
      a.inside = inside;
    }
  },
};
