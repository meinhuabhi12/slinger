// Procedural PBR-ish textures (albedo + normal) generated at boot. No external assets.
import * as THREE from 'three';
import { Perlin, voronoi, hash2, clamp, smoothstep } from '../util/noise.js';

const P = new Perlin(1337);
const Q = new Perlin(4242);

export function makeDataTex(data, size, srgb) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// fn(u, v, o) writes o.r,o.g,o.b (0..1) and o.h (height 0..1)
export function genTexture(size, fn, normalStrength = 2) {
  const N = size * size;
  const col = new Uint8Array(N * 4);
  const h = new Float32Array(N);
  const o = { r: 0, g: 0, b: 0, h: 0 };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      o.r = o.g = o.b = 0.5; o.h = 0.5;
      fn(x / size, y / size, o);
      col[i * 4] = clamp(o.r * 255, 0, 255);
      col[i * 4 + 1] = clamp(o.g * 255, 0, 255);
      col[i * 4 + 2] = clamp(o.b * 255, 0, 255);
      col[i * 4 + 3] = 255;
      h[i] = o.h;
    }
  }
  const nrm = new Uint8Array(N * 4);
  const s = normalStrength * size / 256;
  for (let y = 0; y < size; y++) {
    const ym = ((y - 1 + size) % size) * size, yp = ((y + 1) % size) * size, yr = y * size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size, xp = (x + 1) % size;
      const dx = (h[yr + xp] - h[yr + xm]) * s;
      const dy = (h[yp + x] - h[ym + x]) * s;
      let nx = -dx, ny = -dy, nz = 1;
      const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
      const i = (yr + x) * 4;
      nrm[i] = (nx * 0.5 + 0.5) * 255; nrm[i + 1] = (ny * 0.5 + 0.5) * 255; nrm[i + 2] = (nz * 0.5 + 0.5) * 255; nrm[i + 3] = 255;
    }
  }
  return { map: makeDataTex(col, size, true), normal: makeDataTex(nrm, size, false) };
}

const mix = (a, b, t) => a + (b - a) * t;
function setc(o, r, g, b) { o.r = r; o.g = g; o.b = b; }

export const RECIPES = {
  bricks(u, v, o) {
    const rows = 8, cols = 4;
    const y = v * rows, row = Math.floor(y);
    const x = u * cols + (row % 2) * 0.5, col = Math.floor(x);
    const fx = x - col, fy = y - row;
    const e = Math.min(Math.min(fx, 1 - fx) / cols, Math.min(fy, 1 - fy) / rows);
    const bevel = smoothstep(0.006, 0.02, e);
    const id = hash2(col % cols, row, 3);
    const n = P.tfbm(u, v, 8, 5);
    const fine = Q.tfbm(u, v, 48, 2);
    const c = 0.36 + id * 0.16 + n * 0.12 + fine * 0.05;
    const mortar = 0.2 + n * 0.05;
    const k = bevel;
    setc(o, mix(mortar, c * 1.02, k), mix(mortar * 0.95, c * 0.96, k), mix(mortar * 0.9, c * 0.86, k));
    o.h = k * (0.65 + n * 0.25 + fine * 0.1);
  },
  blocks(u, v, o) { // big castle blocks
    const rows = 4, cols = 2;
    const y = v * rows, row = Math.floor(y);
    const x = u * cols + (row % 2) * 0.5, col = Math.floor(x);
    const fx = x - col, fy = y - row;
    const e = Math.min(Math.min(fx, 1 - fx) / cols, Math.min(fy, 1 - fy) / rows);
    const bevel = smoothstep(0.004, 0.03, e);
    const id = hash2(col % cols, row, 9);
    const n = P.tfbm(u, v, 6, 5);
    const cr = Math.abs(Q.tfbm(u, v, 12, 3));
    const crack = smoothstep(0.03, 0.0, cr) * 0.6;
    const c = (0.3 + id * 0.12 + n * 0.12) * (1 - crack);
    setc(o, mix(0.12, c, bevel), mix(0.12, c * 0.97, bevel), mix(0.13, c * 0.95, bevel));
    o.h = bevel * (0.7 + n * 0.3) - crack * 0.3;
  },
  flagstone(u, v, o) {
    const vr = voronoi(u, v, 6, 6, 5, 0.9);
    const edge = vr.f2 - vr.f1;
    const g = smoothstep(0.02, 0.1, edge);
    const n = P.tfbm(u, v, 10, 4);
    const id = vr.id;
    const c = 0.3 + id * 0.12 + n * 0.1;
    setc(o, mix(0.08, c * 1.0, g), mix(0.08, c * 0.98, g), mix(0.07, c * 0.92, g));
    o.h = g * (0.6 + n * 0.4);
  },
  grass(u, v, o) {
    const n1 = P.tfbm(u, v, 4, 5);
    const n2 = Q.tfbm(u, v, 64, 2);
    const n3 = P.tfbm(u + 0.3, v, 16, 3);
    const t = clamp(n1 * 0.9 + 0.5, 0, 1);
    const blade = clamp(n2 * 2 + 0.5, 0, 1);
    setc(o,
      mix(0.08, 0.25, t) * (0.7 + blade * 0.45),
      mix(0.13, 0.27, t) * (0.7 + blade * 0.45),
      mix(0.05, 0.1, t) * (0.7 + blade * 0.4));
    if (n3 > 0.25) { const k = smoothstep(0.25, 0.45, n3); o.r = mix(o.r, 0.24, k); o.g = mix(o.g, 0.18, k); o.b = mix(o.b, 0.11, k); }
    o.h = blade * 0.6 + n1 * 0.2;
  },
  deadgrass(u, v, o) {
    const n1 = P.tfbm(u, v, 4, 5);
    const n2 = Q.tfbm(u, v, 64, 2);
    const t = clamp(n1 + 0.5, 0, 1);
    const blade = clamp(n2 * 2 + 0.5, 0, 1);
    setc(o, mix(0.16, 0.32, t) * (0.7 + blade * 0.4), mix(0.13, 0.25, t) * (0.7 + blade * 0.4), mix(0.08, 0.12, t) * (0.7 + blade * 0.4));
    o.h = blade * 0.6;
  },
  dirt(u, v, o) {
    const n = P.tfbm(u, v, 6, 5);
    const vr = voronoi(u, v, 22, 22, 11, 0.9);
    const peb = smoothstep(0.32, 0.12, vr.f1) * (vr.id > 0.55 ? 1 : 0);
    const c = 0.24 + n * 0.1;
    setc(o, c * 1.15 + peb * 0.12, c * 0.85 + peb * 0.1, c * 0.6 + peb * 0.1);
    o.h = 0.4 + n * 0.3 + peb * 0.4;
  },
  mud(u, v, o) {
    const n = P.tfbm(u, v, 5, 5);
    const w = Q.tfbm(u, v, 3, 3);
    const wet = smoothstep(0.0, 0.25, w);
    const c = 0.14 + n * 0.06;
    setc(o, c * 1.05 * (1 - wet * 0.35), c * 1.0 * (1 - wet * 0.3), c * 0.7 * (1 - wet * 0.2));
    o.h = 0.5 + n * 0.3 - wet * 0.2;
  },
  rock(u, v, o) {
    const n = P.tfbm(u, v, 4, 6);
    const r = 1 - Math.abs(Q.tfbm(u, v, 8, 4));
    const crack = smoothstep(0.93, 0.99, r);
    const c = 0.33 + n * 0.14;
    setc(o, c * (1 - crack * 0.6), c * 0.98 * (1 - crack * 0.6), c * 0.94 * (1 - crack * 0.6));
    o.h = 0.5 + n * 0.5 - crack * 0.4;
  },
  wood(u, v, o) {
    const planks = 4;
    const x = u * planks, pi = Math.floor(x), fx = x - pi;
    const seam = smoothstep(0.0, 0.04, Math.min(fx, 1 - fx));
    const id = hash2(pi, 0, 21);
    const grain = P.pnoise(u * 80, v * 3 + id * 10, 80, 3) * 0.5 + Q.pnoise(u * 160, v * 6, 160, 6) * 0.3;
    const ring = Math.sin((grain * 6 + u * 40) * 3.1) * 0.5 + 0.5;
    const c = (0.28 + id * 0.1) * (0.8 + ring * 0.25);
    setc(o, c * seam * 1.25, c * seam * 0.85, c * seam * 0.5);
    o.h = seam * (0.7 + ring * 0.2);
  },
  bark(u, v, o) {
    const n = P.pnoise(u * 24, v * 3, 24, 3) * 0.6 + P.pnoise(u * 48, v * 6, 48, 6) * 0.3;
    const r = smoothstep(-0.2, 0.4, n);
    const c = 0.12 + r * 0.14;
    setc(o, c * 1.1, c * 0.85, c * 0.65);
    o.h = r;
  },
  roof(u, v, o) {
    const rows = 10, cols = 7;
    const y = v * rows, row = Math.floor(y);
    const x = u * cols + (row % 2) * 0.5, col = Math.floor(x);
    const fx = x - col, fy = y - row;
    const side = smoothstep(0.0, 0.06, Math.min(fx, 1 - fx));
    const id = hash2(col % cols, row, 13);
    const n = P.tfbm(u, v, 12, 3);
    const grad = 0.55 + fy * 0.45;
    const c = (0.2 + id * 0.08 + n * 0.05) * grad;
    setc(o, c * side * 0.95, c * side * 0.95, c * side * 1.08);
    o.h = side * fy;
  },
  ossuary(u, v, o) {
    // stacked bones with skulls
    const vr = voronoi(u, v, 18, 9, 41, 0.7);
    const edge = vr.f2 - vr.f1;
    const g = smoothstep(0.03, 0.2, edge);
    const n = P.tfbm(u, v, 8, 4);
    const id = vr.id;
    let c = 0.5 + id * 0.18 + n * 0.1;
    let r = c, gg = c * 0.9, b = c * 0.72;
    let h = g * (0.6 + n * 0.3);
    // skulls
    const sk = voronoi(u, v, 5, 5, 77, 0.6);
    if (sk.id < 0.55) {
      const dx = sk.dx * 0.2, dy = sk.dy * 0.2;
      const d = Math.hypot(dx * 1.1, dy);
      if (d < 0.085) {
        const s = 0.62 + n * 0.1;
        r = s; gg = s * 0.92; b = s * 0.76; h = 0.85 - d * 2;
        const e1 = Math.hypot(dx - 0.028, dy - 0.012), e2 = Math.hypot(dx + 0.028, dy - 0.012);
        const no = Math.hypot(dx * 1.6, dy + 0.018);
        const jaw = Math.abs(dy + 0.05) < 0.006 && Math.abs(dx) < 0.03;
        if (e1 < 0.019 || e2 < 0.019 || no < 0.012 || jaw) { r = 0.04; gg = 0.03; b = 0.03; h = 0.2; }
        o.r = r; o.g = gg; o.b = b; o.h = h; return;
      }
    }
    setc(o, mix(0.05, r, g), mix(0.04, gg, g), mix(0.03, b, g));
    o.h = h;
  },
  plaster(u, v, o) {
    const n = P.tfbm(u, v, 4, 5);
    const st = smoothstep(0.1, 0.5, Q.tfbm(u, v, 3, 4));
    const fine = Q.tfbm(u, v, 64, 2);
    const c = 0.6 + n * 0.08 + fine * 0.04;
    setc(o, c * (1 - st * 0.35), c * 0.94 * (1 - st * 0.38), c * 0.83 * (1 - st * 0.4));
    o.h = 0.5 + fine * 0.3 + n * 0.2;
  },
  skin(u, v, o) {
    const n = P.tfbm(u, v, 8, 4);
    const pores = Q.tfbm(u, v, 96, 2);
    const red = smoothstep(0.05, 0.4, P.tfbm(u + 0.5, v, 4, 3));
    setc(o, 0.78 + n * 0.05 + red * 0.05, 0.56 + n * 0.05 - red * 0.04, 0.45 + n * 0.04 - red * 0.03);
    o.r += pores * 0.03; o.g += pores * 0.03; o.b += pores * 0.03;
    o.h = 0.5 + pores * 0.4 + n * 0.1;
  },
  rotskin(u, v, o) {
    const n = P.tfbm(u, v, 6, 5);
    const vein = smoothstep(0.94, 0.995, 1 - Math.abs(Q.tfbm(u, v, 10, 3)));
    const bruise = smoothstep(0.1, 0.4, P.tfbm(u + 0.7, v + 0.2, 3, 3));
    let r = 0.5 + n * 0.1, g = 0.55 + n * 0.1, b = 0.45 + n * 0.08;
    r = mix(r, 0.38, bruise); g = mix(g, 0.3, bruise); b = mix(b, 0.38, bruise);
    r = mix(r, 0.2, vein); g = mix(g, 0.14, vein); b = mix(b, 0.18, vein);
    setc(o, r, g, b);
    o.h = 0.5 + n * 0.3 - vein * 0.3;
  },
  cloth(u, v, o) {
    const w = (Math.sin(u * Math.PI * 2 * 64) * Math.sin(v * Math.PI * 2 * 64)) * 0.5 + 0.5;
    const n = P.tfbm(u, v, 4, 5);
    const stain = smoothstep(0.05, 0.45, Q.tfbm(u, v, 3, 4));
    const c = (0.72 + w * 0.12 + n * 0.1) * (1 - stain * 0.45);
    setc(o, c, c * 0.97, c * 0.93);
    o.h = w * 0.5 + n * 0.3;
  },
  leather(u, v, o) {
    const n = P.tfbm(u, v, 6, 5);
    const wr = 1 - Math.abs(Q.tfbm(u, v, 12, 3));
    const crease = smoothstep(0.88, 0.98, wr);
    const c = 0.26 + n * 0.07;
    setc(o, c * 1.1 * (1 - crease * 0.4), c * 0.72 * (1 - crease * 0.4), c * 0.48 * (1 - crease * 0.4));
    o.h = 0.5 + n * 0.3 - crease * 0.4;
  },
  metal(u, v, o) {
    const n = P.tfbm(u, v, 6, 4);
    const scratch = smoothstep(0.85, 0.98, 1 - Math.abs(P.pnoise(u * 3, v * 90, 3, 90)));
    const rust = smoothstep(0.15, 0.5, Q.tfbm(u, v, 4, 4));
    let c = 0.42 + n * 0.12 + scratch * 0.2;
    setc(o, mix(c, 0.35, rust), mix(c, 0.18, rust), mix(c * 1.03, 0.1, rust));
    o.h = 0.5 + n * 0.2 - scratch * 0.2 + rust * 0.2;
  },
  needles(u, v, o) {
    const n = P.tfbm(u, v, 8, 4);
    const s = Q.tfbm(u, v, 64, 2);
    const c = 0.11 + n * 0.05 + s * 0.04;
    setc(o, c * 0.6, c * 1.2, c * 0.7);
    o.h = 0.5 + s * 0.5;
  },
  moss(u, v, o) {
    const n = P.tfbm(u, v, 6, 5);
    const s = Q.tfbm(u, v, 48, 2);
    const c = 0.16 + n * 0.08;
    setc(o, c * 0.8 + s * 0.03, c * 1.2 + s * 0.05, c * 0.55);
    o.h = 0.5 + s * 0.4 + n * 0.2;
  },
  water(u, v, o) {
    const n = P.tfbm(u, v, 4, 4) * 0.7 + Q.tfbm(u, v, 12, 2) * 0.3;
    setc(o, 0.5, 0.5, 0.5);
    o.h = n * 0.5 + 0.5;
  },
};

// Simple canvas helpers for sprites & rune textures
export function glowTexture(size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.2, 'rgba(255,255,255,0.6)');
  gr.addColorStop(0.5, 'rgba(255,255,255,0.15)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  return t;
}

export function runeTexture() {
  const W = 512, H = 128;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#fff'; g.lineWidth = 5; g.lineCap = 'round';
  let seed = 3;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // band lines
  g.globalAlpha = 0.9;
  g.beginPath(); g.moveTo(0, 18); g.lineTo(W, 18); g.moveTo(0, H - 18); g.lineTo(W, H - 18); g.stroke();
  for (let i = 0; i < 10; i++) {
    const cx = 26 + i * 50, cy = H / 2;
    g.beginPath();
    const n = 3 + Math.floor(r() * 3);
    let px = cx + (r() - 0.5) * 30, py = cy + (r() - 0.5) * 50;
    g.moveTo(px, py);
    for (let k = 0; k < n; k++) { px = cx + (r() - 0.5) * 34; py = cy + (r() - 0.5) * 60; g.lineTo(px, py); }
    g.stroke();
    if (r() > 0.5) { g.beginPath(); g.arc(cx, cy, 8 + r() * 6, 0, Math.PI * 2); g.stroke(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function ringTexture() {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.translate(S / 2, S / 2);
  g.strokeStyle = '#fff';
  g.lineWidth = 6; g.beginPath(); g.arc(0, 0, S * 0.46, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.arc(0, 0, S * 0.38, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 12; i++) {
    g.save(); g.rotate(i / 12 * Math.PI * 2);
    g.beginPath(); g.moveTo(0, -S * 0.38); g.lineTo(S * 0.05, -S * 0.43); g.lineTo(0, -S * 0.46); g.lineTo(-S * 0.05, -S * 0.43); g.closePath(); g.stroke();
    g.restore();
  }
  g.lineWidth = 2;
  for (let k = 0; k < 2; k++) {
    g.beginPath();
    for (let i = 0; i <= 5; i++) { const a = (i * 2 / 5) * Math.PI * 2 - Math.PI / 2 + k * 0.3; const x = Math.cos(a) * S * 0.3, y = Math.sin(a) * S * 0.3; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  return new THREE.CanvasTexture(c);
}
