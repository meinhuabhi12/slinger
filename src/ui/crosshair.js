// UI 33: crosshair editor (Settings -> Crosshair). G.settings.xhair = { color, thick, len, gap, outline, dot, dyn, alpha }.
// color 'element' follows my element colour (the old look); otherwise a hex. The HUD crosshair (#crosshair, used in
// matches and the practice range) and the live preview (.xh in Settings) read the same CSS variables.
// dyn = the lines spread while moving / firing (the old behaviour); off = a fixed gap.
import { G } from '../game/ctx.js';

export const XH_DEFAULT = { color: 'element', thick: 2, len: 8, gap: 6, outline: false, dot: true, dyn: true, alpha: 1 };
export const XH_COLORS = [['element', 'Element'], ['#ffffff', 'White'], ['#4dff6a', 'Green'], ['#ffe24a', 'Yellow'], ['#4df0ff', 'Cyan'], ['#ff5ad8', 'Pink'], ['#ff3a3a', 'Red']];
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);

export function xhair() {
  const o = G.settings.xhair && typeof G.settings.xhair === 'object' ? G.settings.xhair : {};
  const X = { ...XH_DEFAULT, ...o };
  X.thick = num(X.thick, 1, 6, 2); X.len = num(X.len, 0, 20, 8); X.gap = num(X.gap, 0, 16, 6); X.alpha = num(X.alpha, 0.3, 1, 1);
  if (X.color !== 'element' && !/^#[0-9a-f]{6}$/i.test(X.color)) X.color = 'element';
  X.outline = !!X.outline; X.dot = !!X.dot; X.dyn = !!X.dyn;
  return X;
}
// write the variables onto a crosshair element (HUD or preview)
export function applyXhair(el, X = xhair()) {
  if (!el) return;
  el.style.setProperty('--xc', X.color === 'element' ? 'var(--el)' : X.color);
  el.style.setProperty('--xd', X.color === 'element' ? '#fff' : X.color);
  el.style.setProperty('--xt', X.thick + 'px'); el.style.setProperty('--xl', X.len + 'px'); el.style.setProperty('--xa', X.alpha);
  el.classList.toggle('xo', X.outline); el.classList.toggle('xnd', !X.dot); el.classList.toggle('xnl', X.len === 0);
  el.dataset.gap = X.gap; el.dataset.dyn = X.dyn ? 1 : 0;
  if (!X.dyn || el.classList.contains('xh')) el.style.setProperty('--s', X.gap + 'px');
}
