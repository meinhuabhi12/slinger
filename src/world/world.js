// Collision world: AABB + cylinder colliders in a spatial hash, terrain height function,
// raycasts, a navigation grid with BFS flow-field pathing and grid line-of-sight.
export class World {
  constructor({ minX = -100, maxX = 100, minZ = -100, maxZ = 100, heightFn = () => 0, waterLevel = -1e9, ceiling = 1e9 } = {}) {
    this.minX = minX; this.maxX = maxX; this.minZ = minZ; this.maxZ = maxZ;
    this.heightFn = heightFn;
    this.waterLevel = waterLevel;
    this.ceiling = ceiling;
    this.boxes = []; this.circles = [];
    this.cs = 6; this.hash = new Map(); this.stamp = 1;
    this.navDirty = true;
    this.navBlockFn = null;
  }
  _k(ix, iz) { return (ix + 2048) * 4096 + (iz + 2048); }
  _cells(minX, minZ, maxX, maxZ, cb) {
    const cs = this.cs;
    const x0 = Math.floor(minX / cs), x1 = Math.floor(maxX / cs), z0 = Math.floor(minZ / cs), z1 = Math.floor(maxZ / cs);
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) cb(this._k(x, z));
  }
  _insert(o, minX, minZ, maxX, maxZ) {
    this._cells(minX, minZ, maxX, maxZ, (k) => { let b = this.hash.get(k); if (!b) this.hash.set(k, b = []); b.push(o); });
  }
  addBox(minX, minY, minZ, maxX, maxY, maxZ, tag = null) {
    const b = { minX, minY, minZ, maxX, maxY, maxZ, tag, _s: 0, alive: true, box: true };
    this.boxes.push(b);
    this._insert(b, minX, minZ, maxX, maxZ);
    this.navDirty = true;
    return b;
  }
  // centered helper
  addBoxC(x, y, z, w, h, d, tag) { return this.addBox(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, tag); }
  addCircle(x, z, r, minY = -100, maxY = 100, tag = null) {
    const c = { x, z, r, minY, maxY, tag, _s: 0, alive: true, circle: true };
    this.circles.push(c);
    this._insert(c, x - r, z - r, x + r, z + r);
    this.navDirty = true;
    return c;
  }
  remove(o) {
    o.alive = false;
    const minX = o.circle ? o.x - o.r : o.minX, maxX = o.circle ? o.x + o.r : o.maxX;
    const minZ = o.circle ? o.z - o.r : o.minZ, maxZ = o.circle ? o.z + o.r : o.maxZ;
    this._cells(minX, minZ, maxX, maxZ, (k) => { const b = this.hash.get(k); if (b) { const i = b.indexOf(o); if (i >= 0) b.splice(i, 1); } });
    this.navDirty = true;
  }
  query(minX, minZ, maxX, maxZ, cb) {
    const s = ++this.stamp;
    this._cells(minX, minZ, maxX, maxZ, (k) => {
      const b = this.hash.get(k); if (!b) return;
      for (let i = 0; i < b.length; i++) { const o = b[i]; if (o._s !== s) { o._s = s; cb(o); } }
    });
  }
  groundHeight(x, z, feetY = 1e9, step = 0.6) {
    let h = this.heightFn(x, z);
    const lim = feetY + step;
    this.query(x, z, x, z, (o) => {
      if (o.maxY > lim || o.maxY <= h) return;
      if (o.circle) { const dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz <= o.r * o.r) h = o.maxY; }
      else if (x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ) h = o.maxY;
    });
    return h;
  }
  // Push a vertical capsule (circle in XZ) out of colliders. Mutates p (needs x,z). Returns true if hit.
  collide(p, r, feetY, height, step = 0.6) {
    let hit = false;
    for (let it = 0; it < 2; it++) {
      this.query(p.x - r, p.z - r, p.x + r, p.z + r, (o) => {
        if (o.maxY <= feetY + step || o.minY >= feetY + height) return;
        if (o.circle) {
          const dx = p.x - o.x, dz = p.z - o.z, min = r + o.r;
          const d2 = dx * dx + dz * dz;
          if (d2 < min * min) {
            const d = Math.sqrt(d2) || 0.0001;
            p.x = o.x + dx / d * min; p.z = o.z + dz / d * min; hit = true;
          }
        } else {
          const cx = p.x < o.minX ? o.minX : p.x > o.maxX ? o.maxX : p.x;
          const cz = p.z < o.minZ ? o.minZ : p.z > o.maxZ ? o.maxZ : p.z;
          const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
          if (d2 < r * r) {
            hit = true;
            if (d2 > 1e-10) { const d = Math.sqrt(d2); p.x = cx + dx / d * r; p.z = cz + dz / d * r; }
            else {
              const l = p.x - o.minX, rr = o.maxX - p.x, f = p.z - o.minZ, b = o.maxZ - p.z;
              const m = Math.min(l, rr, f, b);
              if (m === l) p.x = o.minX - r; else if (m === rr) p.x = o.maxX + r; else if (m === f) p.z = o.minZ - r; else p.z = o.maxZ + r;
            }
          }
        }
      });
    }
    if (p.x < this.minX + r) { p.x = this.minX + r; hit = true; }
    if (p.x > this.maxX - r) { p.x = this.maxX - r; hit = true; }
    if (p.z < this.minZ + r) { p.z = this.minZ + r; hit = true; }
    if (p.z > this.maxZ - r) { p.z = this.maxZ - r; hit = true; }
    return hit;
  }
  // lowest ceiling above y at x,z (for head bumps)
  ceilingAt(x, z, y) {
    let c = this.ceiling;
    this.query(x, z, x, z, (o) => {
      if (o.minY < y || o.minY >= c) return;
      if (o.circle) { const dx = x - o.x, dz = z - o.z; if (dx * dx + dz * dz <= o.r * o.r) c = o.minY; }
      else if (x >= o.minX && x <= o.maxX && z >= o.minZ && z <= o.maxZ) c = o.minY;
    });
    return c;
  }
  // Ray vs world. Returns {t, nx, ny, nz, obj} or null
  raycast(ox, oy, oz, dx, dy, dz, maxD, terrain = true) {
    let best = maxD, bn = null, bo = null;
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    const ex = ox + dx * maxD, ez = oz + dz * maxD;
    this.query(Math.min(ox, ex), Math.min(oz, ez), Math.max(ox, ex), Math.max(oz, ez), (o) => {
      if (o.circle) {
        // 2D ray-circle
        const fx = ox - o.x, fz = oz - o.z;
        const a = dx * dx + dz * dz; if (a < 1e-9) return;
        const b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - o.r * o.r;
        const disc = b * b - 4 * a * c; if (disc < 0) return;
        const t = (-b - Math.sqrt(disc)) / (2 * a);
        if (t < 0 || t >= best) return;
        const y = oy + dy * t; if (y < o.minY || y > o.maxY) return;
        best = t; bo = o; const hx = ox + dx * t - o.x, hz = oz + dz * t - o.z, l = Math.hypot(hx, hz) || 1; bn = [hx / l, 0, hz / l];
        return;
      }
      let t1 = (o.minX - ox) * ix, t2 = (o.maxX - ox) * ix;
      let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2), ax = 0;
      t1 = (o.minY - oy) * iy; t2 = (o.maxY - oy) * iy;
      let a = Math.min(t1, t2); if (a > tmin) { tmin = a; ax = 1; } tmax = Math.min(tmax, Math.max(t1, t2));
      t1 = (o.minZ - oz) * iz; t2 = (o.maxZ - oz) * iz;
      a = Math.min(t1, t2); if (a > tmin) { tmin = a; ax = 2; } tmax = Math.min(tmax, Math.max(t1, t2));
      if (tmax < 0 || tmin > tmax || tmin >= best) return;
      const t = Math.max(0, tmin);
      best = t; bo = o;
      bn = ax === 0 ? [-Math.sign(dx), 0, 0] : ax === 1 ? [0, -Math.sign(dy), 0] : [0, 0, -Math.sign(dz)];
    });
    if (dy > 0 && this.ceiling < 1e8) {
      const t = (this.ceiling - oy) / dy;
      if (t > 0 && t < best) { best = t; bn = [0, -1, 0]; bo = null; }
    }
    if (terrain) {
      const step = 0.8;
      let prev = 0;
      for (let t = step; t <= best + step; t += step) {
        const tt = Math.min(t, best);
        const x = ox + dx * tt, y = oy + dy * tt, z = oz + dz * tt;
        if (y < this.heightFn(x, z)) {
          let lo = prev, hi = tt;
          for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (oy + dy * m < this.heightFn(ox + dx * m, oz + dz * m)) hi = m; else lo = m; }
          if (hi < best || bn === null || hi <= best) { best = hi; bn = [0, 1, 0]; bo = 'terrain'; }
          break;
        }
        prev = tt;
        if (tt >= best) break;
      }
    }
    if (!bn) return null;
    return { t: best, nx: bn[0], ny: bn[1], nz: bn[2], obj: bo };
  }

  // ---------- navigation ----------
  buildNav(cell = 1) {
    this.nc = cell;
    this.nw = Math.ceil((this.maxX - this.minX) / cell);
    this.nh = Math.ceil((this.maxZ - this.minZ) / cell);
    const N = this.nw * this.nh;
    this.blocked = new Uint8Array(N);
    this.sight = new Uint8Array(N);
    this.dist = new Int32Array(N).fill(-1);
    this.queue = new Int32Array(N);
    const m = 0.35;
    const mark = (arr, minX, minZ, maxX, maxZ, mm) => {
      const x0 = Math.max(0, Math.floor((minX - mm - this.minX) / cell)), x1 = Math.min(this.nw - 1, Math.floor((maxX + mm - this.minX) / cell));
      const z0 = Math.max(0, Math.floor((minZ - mm - this.minZ) / cell)), z1 = Math.min(this.nh - 1, Math.floor((maxZ + mm - this.minZ) / cell));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) arr[z * this.nw + x] = 1;
    };
    for (const b of this.boxes) {
      if (!b.alive || b.noNav) continue;
      const g = this.heightFn((b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2);
      if (b.maxY - g > 0.7 && b.minY < g + 1.7) mark(this.blocked, b.minX, b.minZ, b.maxX, b.maxZ, m);
      if (b.maxY - g > 1.6 && b.minY < g + 1.5) mark(this.sight, b.minX, b.minZ, b.maxX, b.maxZ, 0);
    }
    for (const c of this.circles) {
      if (!c.alive) continue;
      const g = this.heightFn(c.x, c.z);
      if (c.maxY - g > 0.7 && c.minY < g + 1.7) mark(this.blocked, c.x - c.r * 0.8, c.z - c.r * 0.8, c.x + c.r * 0.8, c.z + c.r * 0.8, m);
    }
    if (this.navBlockFn) {
      for (let z = 0; z < this.nh; z++) for (let x = 0; x < this.nw; x++) {
        const wx = this.minX + (x + 0.5) * cell, wz = this.minZ + (z + 0.5) * cell;
        if (this.navBlockFn(wx, wz)) this.blocked[z * this.nw + x] = 1;
      }
    }
    // walkable box tops override (bridges)
    for (const b of this.boxes) {
      if (!b.alive || !b.walkable) continue;
      const x0 = Math.max(0, Math.floor((b.minX - this.minX) / cell)), x1 = Math.min(this.nw - 1, Math.floor((b.maxX - this.minX) / cell));
      const z0 = Math.max(0, Math.floor((b.minZ - this.minZ) / cell)), z1 = Math.min(this.nh - 1, Math.floor((b.maxZ - this.minZ) / cell));
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.blocked[z * this.nw + x] = 0;
    }
    this.navDirty = false;
    this.lastTarget = -1;
    this.navVer = (this.navVer || 0) + 1;
  }
  cellOf(x, z) {
    const cx = Math.floor((x - this.minX) / this.nc), cz = Math.floor((z - this.minZ) / this.nc);
    if (cx < 0 || cz < 0 || cx >= this.nw || cz >= this.nh) return -1;
    return cz * this.nw + cx;
  }
  updateFlow(tx, tz) {
    if (this.navDirty) this.buildNav(this.nc || 1);
    const ti = this.cellOf(tx, tz);
    if (ti < 0 || ti === this.lastTarget) return;
    this.lastTarget = ti;
    const { nw, nh, blocked, dist, queue } = this;
    dist.fill(-1);
    let head = 0, tail = 0;
    dist[ti] = 0; queue[tail++] = ti;
    while (head < tail) {
      const i = queue[head++];
      const x = i % nw, z = (i / nw) | 0, d = dist[i] + 1;
      const l = x > 0, r = x < nw - 1, u = z > 0, dn = z < nh - 1;
      const fl = l && !blocked[i - 1], fr = r && !blocked[i + 1], fu = u && !blocked[i - nw], fd = dn && !blocked[i + nw];
      if (fl && dist[i - 1] < 0) { dist[i - 1] = d; queue[tail++] = i - 1; }
      if (fr && dist[i + 1] < 0) { dist[i + 1] = d; queue[tail++] = i + 1; }
      if (fu && dist[i - nw] < 0) { dist[i - nw] = d; queue[tail++] = i - nw; }
      if (fd && dist[i + nw] < 0) { dist[i + nw] = d; queue[tail++] = i + nw; }
      if (fl && fu && !blocked[i - nw - 1] && dist[i - nw - 1] < 0) { dist[i - nw - 1] = d; queue[tail++] = i - nw - 1; }
      if (fr && fu && !blocked[i - nw + 1] && dist[i - nw + 1] < 0) { dist[i - nw + 1] = d; queue[tail++] = i - nw + 1; }
      if (fl && fd && !blocked[i + nw - 1] && dist[i + nw - 1] < 0) { dist[i + nw - 1] = d; queue[tail++] = i + nw - 1; }
      if (fr && fd && !blocked[i + nw + 1] && dist[i + nw + 1] < 0) { dist[i + nw + 1] = d; queue[tail++] = i + nw + 1; }
    }
  }
  // Writes direction toward the target into out {x,z}. Returns false if no path.
  flowDir(x, z, out) {
    if (!this.dist) return false;
    const i = this.cellOf(x, z);
    if (i < 0) return false;
    const { nw, nh, dist } = this;
    let cx = i % nw, cz = (i / nw) | 0;
    let best = dist[i], bi = -1;
    if (best < 0) {
      // standing in a blocked/unreached cell: find any neighbor with distance
      best = 1e9;
    }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= nw || nz >= nh) continue;
      const j = nz * nw + nx;
      const d = dist[j];
      if (d < 0) continue;
      if (dx && dz && (dist[cz * nw + nx] < 0 || dist[nz * nw + cx] < 0)) continue;
      if (d < best) { best = d; bi = j; }
    }
    if (bi < 0) return false;
    const tx = this.minX + ((bi % nw) + 0.5) * this.nc, tz = this.minZ + (((bi / nw) | 0) + 0.5) * this.nc;
    const ddx = tx - x, ddz = tz - z, l = Math.hypot(ddx, ddz) || 1;
    out.x = ddx / l; out.z = ddz / l;
    return true;
  }
  // grid line of sight
  los(ax, az, bx, bz) {
    if (!this.blocked) return true;
    const c = this.nc;
    let x = (ax - this.minX) / c, z = (az - this.minZ) / c;
    const ex = (bx - this.minX) / c, ez = (bz - this.minZ) / c;
    const dx = ex - x, dz = ez - z;
    const n = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) * 2);
    if (n === 0) return true;
    const sx = dx / n, sz = dz / n;
    for (let i = 1; i < n; i++) {
      x += sx; z += sz;
      const cx = x | 0, cz = z | 0;
      if (cx < 0 || cz < 0 || cx >= this.nw || cz >= this.nh) return false;
      if (this.sight[cz * this.nw + cx]) return false;
    }
    return true;
  }
}
