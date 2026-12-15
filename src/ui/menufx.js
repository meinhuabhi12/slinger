// Ember particle overlay for the title and chapter-intro screens. Runs only while started.
let cv = null, cx = 0, raf = 0, W = 0, H = 0, dpr = 1, last = 0, parts = [];
const N = 70;
const COLS = ['255,122,42', '255,170,80', '255,210,140', '232,220,192'];
const reduce = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function spawn(p, initial) {
  p.x = Math.random() * W;
  p.y = initial ? Math.random() * H : H + 10 + Math.random() * 30;
  p.r = 0.6 + Math.random() * 1.9;
  p.vy = -(14 + Math.random() * 38) * (0.5 + p.r * 0.35);
  p.vx = (Math.random() - 0.3) * 10;
  p.ph = Math.random() * 6.28;
  p.fr = 0.6 + Math.random() * 1.6;
  p.life = 0.5 + Math.random() * 0.5;
  p.c = COLS[(Math.random() * (Math.random() < 0.8 ? 3 : 4)) | 0];
}
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  W = innerWidth; H = innerHeight;
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
function frame(t) {
  // safety net: never keep drawing once gameplay owns the screen
  const st = window.__slinger?.game?.state;
  if (st === 'playing' || st === 'paused') { MenuFX.stop(); return; }
  raf = requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016); last = t;
  cx.clearRect(0, 0, W, H);
  cx.globalCompositeOperation = 'lighter';
  for (const p of parts) {
    p.ph += dt * p.fr;
    p.x += (p.vx + Math.sin(p.ph) * 14) * dt;
    p.y += p.vy * dt;
    if (p.y < -10) spawn(p, false);
    const k = Math.max(0, Math.min(1, p.y / H));
    const a = Math.min(1, k * 1.6) * (0.55 + 0.45 * Math.sin(p.ph * 3)) * p.life;
    cx.fillStyle = `rgba(${p.c},${a.toFixed(3)})`;
    cx.beginPath(); cx.arc(p.x, p.y, p.r, 0, 6.2832); cx.fill();
    cx.fillStyle = `rgba(${p.c},${(a * 0.18).toFixed(3)})`;
    cx.beginPath(); cx.arc(p.x, p.y, p.r * 3.2, 0, 6.2832); cx.fill();
  }
}
export const MenuFX = {
  start() {
    if (raf || reduce()) return;
    if (!cv) {
      cv = document.createElement('canvas');
      cv.id = 'menuFx';
      cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = 'position:fixed;inset:0;z-index:31;pointer-events:none';
      document.body.appendChild(cv);
      cx = cv.getContext('2d');
      window.addEventListener('resize', () => { if (raf) resize(); });
      parts = Array.from({ length: N }, () => ({}));
    }
    resize();
    parts.forEach((p) => spawn(p, true));
    cv.style.display = '';
    last = performance.now();
    raf = requestAnimationFrame(frame);
  },
  stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    if (cv) { cx.clearRect(0, 0, W, H); cv.style.display = 'none'; }
  },
};
