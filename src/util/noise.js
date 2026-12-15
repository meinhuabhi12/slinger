// Seeded RNG + tileable Perlin noise used for terrain and procedural textures.
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(ix, iy, s = 0) {
  let h = Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

const GX = [1, -1, 0, 0, 0.7071, -0.7071, 0.7071, -0.7071];
const GY = [0, 0, 1, -1, 0.7071, 0.7071, -0.7071, -0.7071];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export class Perlin {
  constructor(seed = 1) {
    const rnd = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    this.p = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.p[i] = p[i & 255];
  }
  _c(x0, y0, x1, y1, fx, fy) {
    const p = this.p;
    const u = fade(fx), v = fade(fy);
    const aa = p[p[x0] + y0] & 7, ab = p[p[x0] + y1] & 7, ba = p[p[x1] + y0] & 7, bb = p[p[x1] + y1] & 7;
    const n00 = GX[aa] * fx + GY[aa] * fy;
    const n10 = GX[ba] * (fx - 1) + GY[ba] * fy;
    const n01 = GX[ab] * fx + GY[ab] * (fy - 1);
    const n11 = GX[bb] * (fx - 1) + GY[bb] * (fy - 1);
    const a = n00 + u * (n10 - n00), b = n01 + u * (n11 - n01);
    return (a + v * (b - a)) * 1.414;
  }
  noise(x, y) {
    const X = Math.floor(x), Y = Math.floor(y);
    const xi = X & 255, yi = Y & 255;
    return this._c(xi, yi, (xi + 1) & 255, (yi + 1) & 255, x - X, y - Y);
  }
  // periodic noise (px, py <= 256)
  pnoise(x, y, px, py = px) {
    const X = Math.floor(x), Y = Math.floor(y);
    const x0 = ((X % px) + px) % px, y0 = ((Y % py) + py) % py;
    return this._c(x0, y0, (x0 + 1) % px, (y0 + 1) % py, x - X, y - Y);
  }
  fbm(x, y, oct = 4, lac = 2, gain = 0.5) {
    let a = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) { s += a * this.noise(x * f, y * f); n += a; a *= gain; f *= lac; }
    return s / n;
  }
  // tileable fbm over u,v in [0,1) with base period
  tfbm(u, v, period, oct = 4, py = period) {
    let a = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) {
      s += a * this.pnoise(u * period * f, v * py * f, period * f, py * f);
      n += a; a *= 0.5; f *= 2;
    }
    return s / n;
  }
  ridged(x, y, oct = 4) {
    let a = 1, f = 1, s = 0, n = 0;
    for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(this.noise(x * f, y * f))); n += a; a *= 0.5; f *= 2; }
    return s / n;
  }
}

// Tileable voronoi. u,v in [0,1), nx,ny cells. Returns nearest + second distances and cell id.
const VR = { f1: 0, f2: 0, id: 0, dx: 0, dy: 0 };
export function voronoi(u, v, nx, ny = nx, seed = 1, jitter = 0.85) {
  const x = u * nx, y = v * ny;
  const cx = Math.floor(x), cy = Math.floor(y);
  let f1 = 9, f2 = 9, id = 0, bdx = 0, bdy = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const gx = cx + i, gy = cy + j;
    const wx = ((gx % nx) + nx) % nx, wy = ((gy % ny) + ny) % ny;
    const px = gx + 0.5 + (hash2(wx, wy, seed) - 0.5) * jitter;
    const py = gy + 0.5 + (hash2(wx, wy, seed + 17) - 0.5) * jitter;
    const dx = (px - x) / nx, dy = (py - y) / ny;
    const d = Math.sqrt(dx * dx * nx * nx + dy * dy * ny * ny);
    if (d < f1) { f2 = f1; f1 = d; id = hash2(wx, wy, seed + 31); bdx = x - px; bdy = y - py; }
    else if (d < f2) f2 = d;
  }
  VR.f1 = f1; VR.f2 = f2; VR.id = id; VR.dx = bdx; VR.dy = bdy;
  return VR;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
