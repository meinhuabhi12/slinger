// Rotating circular minimap (top-right). Built from the collision/nav grid: walls are outlined,
// walkable ground is tinted by height, water is blue. Enemies, the objective and the player arrow
// are drawn on top every frame.
import { G } from '../game/ctx.js';

const RANGE = 40; // metres from the centre to the rim

export class Minimap {
  constructor() {
    this.cv = document.getElementById('minimap');
    this.ctx = this.cv ? this.cv.getContext('2d') : null;
    this.base = null; this.ver = -1; this.level = null; this.world = null;
    this.heights = null; this.px = 0;
  }
  resize() {
    // clientWidth forces a layout read: only measure again after a window resize (or the first time)
    if (!this._rz) { this._rz = true; this._dirty = true; window.addEventListener('resize', () => { this._dirty = true; }); }
    if (this._dirty || !this._css) { this._dirty = false; this._css = this.cv.clientWidth || 0; }
    const css = this._css || 176;
    const px = Math.round(css * Math.min(2, window.devicePixelRatio || 1));
    if (px !== this.px) { this.px = px; this.cv.width = px; this.cv.height = px; }
  }
  // per-level terrain cache: height + slope for every nav cell
  _terrain(W) {
    const { nw, nh, nc } = W;
    const h = new Float32Array(nw * nh), sl = new Float32Array(nw * nh);
    const flat = !W.heightFn || W.heightFn(1.3, 2.7) === 0 && W.heightFn(-17, 31) === 0 && W.heightFn(40, -40) === 0;
    let lo = 1e9, hi = -1e9;
    if (!flat) {
      for (let z = 0; z < nh; z++) for (let x = 0; x < nw; x++) {
        const wx = W.minX + (x + 0.5) * nc, wz = W.minZ + (z + 0.5) * nc;
        const y = W.heightFn(wx, wz), i = z * nw + x;
        h[i] = y; if (y < lo) lo = y; if (y > hi) hi = y;
        const yx = W.heightFn(wx + nc, wz), yz = W.heightFn(wx, wz + nc);
        sl[i] = Math.hypot(yx - y, yz - y) / nc;
      }
    }
    this.heights = { h, sl, lo, hi, flat };
  }
  build() {
    const W = G.world;
    if (!W.blocked) W.buildNav(W.nc || 1);
    if (this.world !== W || !this.heights || this.heights.h.length !== W.nw * W.nh) this._terrain(W);
    this.world = W; this.level = G.level; this.ver = W.navVer;
    const { nw, nh, blocked } = W, T = this.heights;
    const c = this.base && this.base.width === nw && this.base.height === nh ? this.base : document.createElement('canvas');
    c.width = nw; c.height = nh;
    const g = c.getContext('2d');
    const img = g.createImageData(nw, nh), d = img.data;
    const water = W.waterLevel > -1e8 ? W.waterLevel - 0.25 : -1e9;
    const solid = (i) => blocked[i] || (!T.flat && T.sl[i] > 1.1);
    for (let z = 0; z < nh; z++) for (let x = 0; x < nw; x++) {
      const i = z * nw + x, o = i * 4;
      if (solid(i)) {
        // outline only where solid meets open ground
        let edge = false;
        for (let dz = -1; dz <= 1 && !edge; dz++) for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, zz = z + dz;
          if (xx < 0 || zz < 0 || xx >= nw || zz >= nh) continue;
          if (!solid(zz * nw + xx)) { edge = true; break; }
        }
        if (edge) { d[o] = 214; d[o + 1] = 222; d[o + 2] = 232; d[o + 3] = 235; }
        else { d[o] = 10; d[o + 1] = 12; d[o + 2] = 16; d[o + 3] = 120; }
      } else if (!T.flat && T.h[i] < water) {
        d[o] = 40; d[o + 1] = 96; d[o + 2] = 140; d[o + 3] = 200;
      } else {
        const k = T.flat ? 0.5 : (T.h[i] - T.lo) / Math.max(1, T.hi - T.lo);
        const v = 58 + k * 60;
        d[o] = v; d[o + 1] = v + 4; d[o + 2] = v + 10; d[o + 3] = 150;
      }
    }
    g.putImageData(img, 0, 0);
    this.base = c;
  }
  update() {
    if (!this.ctx || !G.world || !G.level || G.settings?.minimap === false) return;
    const W = G.world, P = G.player;
    if (W !== this.world || W.navVer !== this.ver || G.level !== this.level || !this.base) this.build();
    this.resize();
    const s = this.px, ctx = this.ctx, R = s / 2;
    const scale = (R - 3) / RANGE;
    const cos = Math.cos(P.yaw), sin = Math.sin(P.yaw);
    ctx.clearRect(0, 0, s, s);
    ctx.save();
    ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(6,8,12,0.62)'; ctx.fillRect(0, 0, s, s);
    // map layer, rotated so the player always faces up
    ctx.save();
    ctx.translate(R, R); ctx.rotate(P.yaw); ctx.scale(scale, scale);
    ctx.translate(-(P.pos.x - W.minX), -(P.pos.z - W.minZ));
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.base, 0, 0, W.nw * W.nc, W.nh * W.nc);
    ctx.restore();
    const toMap = (x, z) => {
      const dx = x - P.pos.x, dz = z - P.pos.z;
      return [R + (dx * cos - dz * sin) * scale, R + (dx * sin + dz * cos) * scale, Math.hypot(dx, dz)];
    };
    // enemies
    const u = s / 176;
    for (const e of G.enemies.list) {
      if (e.dead || e.removed || !e.root.parent) continue;
      const [x, y, dist] = toMap(e.pos.x, e.pos.z);
      if (dist > RANGE + 2) continue;
      if (e.t.boss) { ctx.fillStyle = '#ff4fd8'; ctx.beginPath(); ctx.arc(x, y, 6.5 * u, 0, Math.PI * 2); ctx.fill(); continue; }
      if (e.t.static) { ctx.fillStyle = e.type === 'sigil' ? '#ffb040' : '#c070ff'; ctx.fillRect(x - 3.5 * u, y - 3.5 * u, 7 * u, 7 * u); continue; }
      ctx.fillStyle = e.alerted ? '#ff3b30' : 'rgba(255,90,70,0.6)';
      ctx.beginPath(); ctx.arc(x, y, 3.4 * u, 0, Math.PI * 2); ctx.fill();
    }
    // PvP: teammates always, enemies only while spotted (G.pvp.revealed, e.g. a Conductor mark). Never the whole enemy team.
    const PV = G.pvp;
    if (PV?.on && PV.players && G.net?.peers) {
      const ally = G.teamColors?.ally || '#7cc8ff', foe = G.teamColors?.foe || '#ff5d52';
      for (const row of PV.players) {
        if (row.id === PV.me || row.alive === false) continue;
        const peer = G.net.peers.get(row.id); if (!peer || peer.s?.lvl !== G.level?.id || peer.s?.bench) continue;
        const isFoe = row.team !== PV.myTeam;
        if (isFoe && !PV.revealed?.includes(row.id)) continue;
        const [x, y, dist] = toMap(peer.x, peer.z); if (dist > RANGE + 2) continue;
        ctx.fillStyle = peer.s?.downed ? '#9aa0a8' : isFoe ? foe : ally;
        ctx.strokeStyle = 'rgba(0,0,0,0.75)'; ctx.lineWidth = 1.5 * u;
        ctx.beginPath(); ctx.arc(x, y, 4.2 * u, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // facing tick, in map space (the map is rotated by my yaw)
        const f = (peer.yaw || 0) - P.yaw; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.sin(f) * 8 * u, y - Math.cos(f) * 8 * u); ctx.stroke();
      }
    }
    // Mana Deviation tide ring, saplings, dropped serum vials (ui/karma.js)
    if (G.mapOverlay) G.mapOverlay(ctx, toMap, scale, R, u);
    // objective
    const m = G.director?.marker?.();
    if (m) {
      let [x, y, dist] = toMap(m.x, m.z);
      const lim = R - 10 * u;
      const ox = x - R, oy = y - R, ol = Math.hypot(ox, oy);
      if (ol > lim) { x = R + ox / ol * lim; y = R + oy / ol * lim; }
      ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
      ctx.fillStyle = 'rgba(255,211,106,0.25)'; ctx.strokeStyle = '#ffd36a'; ctx.lineWidth = 2 * u;
      ctx.fillRect(-5 * u, -5 * u, 10 * u, 10 * u); ctx.strokeRect(-5 * u, -5 * u, 10 * u, 10 * u);
      ctx.restore();
    }
    ctx.restore();
    // rim, north, player
    ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.lineWidth = 2 * u;
    ctx.beginPath(); ctx.arc(R, R, R - 2, 0, Math.PI * 2); ctx.stroke();
    const nx = R + sin * (R - 13 * u), ny = R - cos * (R - 13 * u);
    ctx.font = `700 ${12 * u}px Rajdhani, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.arc(nx, ny, 8 * u, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd36a'; ctx.fillText('N', nx, ny + 0.5 * u);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 1.5 * u;
    ctx.beginPath(); ctx.moveTo(R, R - 8 * u); ctx.lineTo(R + 5.5 * u, R + 6 * u); ctx.lineTo(R, R + 3 * u); ctx.lineTo(R - 5.5 * u, R + 6 * u); ctx.closePath();
    ctx.fill(); ctx.stroke();
  }
}
