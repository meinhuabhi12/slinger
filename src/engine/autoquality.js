// Auto quality: pick a starting preset from the GPU (and device memory), then watch real frame times and step
// down when the game runs slow (average frame > 22 ms over 2 s), so low-end Chromebooks stay playable.
// It steps back up only slowly and only up to the device's cap, so it never oscillates.
// Settings: G.settings.autoQ (default true). Picking a quality by hand in Settings turns it off.
import { G, saveData, loadData } from '../game/ctx.js';

// 0 = potato ... 5 = high. label is what the Settings segment shows.
export const LEVELS = [
  { label: 'low', pr: 0.6, shadows: 0, bloom: false, fxaa: false, fx: 0.3 },
  { label: 'low', pr: 0.75, shadows: 0, bloom: false, fxaa: true, fx: 0.45 },
  { label: 'low', pr: 0.9, shadows: 0, bloom: true, fxaa: true, fx: 0.6 },
  { label: 'medium', pr: 1.0, shadows: 1024, bloom: true, fxaa: true, fx: 0.7 },
  { label: 'medium', pr: 1.25, shadows: 1024, bloom: true, fxaa: true, fx: 0.8 },
  { label: 'high', pr: 1.75, shadows: 2048, bloom: true, fxaa: true, fx: 1 },
];
const MANUAL = { low: 1, medium: 4, high: 5 };
const SLOW_MS = 22, FAST_MS = 11, WINDOW_S = 2;

export function gpuName() {
  try {
    const gl = G.renderer.r.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
  } catch { return ''; }
}
// starting level and the highest level this device may climb to
export function probe(gpu = gpuName(), nav = navigator) {
  let lvl = 3;
  if (/swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(gpu)) lvl = 0;
  else if (/mali|adreno \(tm\) [1-5]\d\d|adreno [1-5]\d\d|powervr|videocore|intel.*\b(hd|uhd)\b/i.test(gpu)) lvl = 2;
  else if (/intel/i.test(gpu)) lvl = 3; // Iris / Xe
  else if (/apple (m\d|gpu)/i.test(gpu)) lvl = 4;
  else if (/nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|radeon\(tm\) rx/i.test(gpu)) lvl = 5;
  let cap = 5;
  const mem = nav.deviceMemory, cores = nav.hardwareConcurrency, mobile = /android|iphone|ipad|mobile|cros/i.test(nav.userAgent || '');
  if (mem && mem <= 4) cap = Math.min(cap, 2);
  else if (mem && mem <= 8) cap = Math.min(cap, 4);
  if (cores && cores <= 2) cap = Math.min(cap, 1);
  if (mobile) cap = Math.min(cap, 2);
  // phones/tablets (touch-only): start at the lowest tier, climb only when frames prove it (Poki mobile target)
  if (mobile || (nav.maxTouchPoints > 1 && typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-hover: hover)').matches)) lvl = 0;
  return { lvl: Math.min(lvl, cap), cap: Math.max(cap, Math.min(lvl, cap)) };
}

export const AutoQ = {
  level: 3, cap: 5, on: true, sum: 0, n: 0, t: 0, fast: 0, hold: 0, lastDrop: -1e9, ups: 0, clock: 0, log: [],
  init() {
    const S = G.settings;
    if (S.autoQ === undefined) S.autoQ = true;
    this.on = !!S.autoQ;
    const gpu = gpuName(), p = probe(gpu), saved = loadData('autoQ', null);
    this.gpu = gpu; this.cap = p.cap;
    // a previous session on this GPU already found the right level
    this.level = saved && saved.gpu === gpu ? Math.min(saved.level, p.cap) : p.lvl;
    this.hold = 1; // ignore the first second (shader compiles, uploads)
    if (this.on) this.apply(this.level, 'probe ' + (gpu || 'unknown GPU'));
  },
  label() { return LEVELS[this.level].label; },
  // apply a level to the renderer, shadows and particle budget
  apply(lvl, why = '') {
    const L = LEVELS[Math.max(0, Math.min(5, lvl))], R = G.renderer;
    this.level = LEVELS.indexOf(L);
    R.applyLevel(L);
    if (L.shadows) {
      if (G.sun.shadow.mapSize.x !== L.shadows) { G.sun.shadow.mapSize.set(L.shadows, L.shadows); if (G.sun.shadow.map) { G.sun.shadow.map.dispose(); G.sun.shadow.map = null; } }
    }
    G.fx?.setBudget(L.fx);
    if (R.needsMaterialUpdate) {
      G.scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true)); });
      R.needsMaterialUpdate = false;
    }
    G.settings.quality = L.label;
    this.lastApplied = L.label;
    this.log.push(`${this.level}${why ? ' (' + why + ')' : ''}`); if (this.log.length > 20) this.log.shift();
    saveData('autoQ', { gpu: this.gpu, level: this.level });
  },
  // a manual quality pick from Settings (applySettings): turn auto off unless it is our own label
  manual(q) {
    if (this.on && q === this.lastApplied) { this.apply(this.level); return; }
    this.on = false; G.settings.autoQ = false;
    this.apply(MANUAL[q] ?? 4, 'manual ' + q);
  },
  setAuto(on) { this.on = G.settings.autoQ = !!on; if (on) { this.reset(); this.apply(this.level, 'auto on'); } },
  reset() { this.sum = 0; this.n = 0; this.t = 0; this.hold = 1; },
  // after a level load: frame times spike while things compile, so skip a moment
  pause(s = 1) { this.hold = Math.max(this.hold, s); this.sum = 0; this.n = 0; this.t = 0; },
  // raw frame time in ms, every frame
  frame(ms, state) {
    if (!this.on) return;
    if (typeof document !== 'undefined' && document.hidden) { this.reset(); return; }
    if (!(state === 'playing' || state === 'menu' || state === 'intro')) return;
    const s = ms / 1000;
    this.clock += s;
    if (this.hold > 0) { this.hold -= Math.min(s, 0.1); return; }
    if (ms > 250) return; // a stall (tab switch, GC, load), not the steady frame rate
    this.sum += ms; this.n++; this.t += s;
    if (this.t < WINDOW_S) return;
    const avg = this.sum / this.n;
    this.sum = 0; this.n = 0; this.t = 0;
    if (avg > SLOW_MS && this.level > 0) {
      // far too slow: jump two steps
      this.apply(this.level - (avg > 45 && this.level > 1 ? 2 : 1), `avg ${avg.toFixed(1)} ms`);
      this.lastDrop = this.clock; this.fast = 0; this.hold = 1;
    } else if (avg < FAST_MS && this.level < this.cap && this.clock - this.lastDrop > 60 && this.ups < 2) {
      if (++this.fast >= 5) { this.fast = 0; this.ups++; this.apply(this.level + 1, `avg ${avg.toFixed(1)} ms`); this.hold = 1; }
    } else this.fast = 0;
  },
};
