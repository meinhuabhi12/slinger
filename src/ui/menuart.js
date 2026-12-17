// Title-screen art rotator: 2 painted menu images (logo + buttons are part of the art) crossfade every 60 s.
// Invisible hotspots sit over the painted PLAY / PRACTICE / LOCKER / SETTINGS / QUIT buttons and forward to the real
// menu buttons. When the painted buttons would be too small to tap (phones), the art is dimmed/blurred and the real
// HTML menu is shown instead.
import { MENU_ART } from './menuart-data.js';

const INTERVAL = 60, FADE = 1.2, MIN_BTN_PX = 28;
// Painted buttons are slanted parallelograms. Polygons are [TLx,TLy, TRx,TRy, BRx,BRy, BLx,BLy] in a 2000x1125 frame
// (both images are 16:9 and share this frame), measured from the art; hotspots clip to exactly that shape.
const SLIDES = [
  { w: 2000, h: 1125, b: { play: [95, 481, 515, 481, 482, 569, 61, 569], range: [102, 589, 482, 589, 455, 662, 72, 662], locker: [102, 679, 465, 679, 435, 750, 75, 750], settings: [102, 766, 452, 766, 425, 836, 76, 836], quit: [102, 850, 440, 850, 412, 916, 79, 916] } },
  { w: 2000, h: 1125, b: { play: [140, 523, 538, 523, 507, 608, 105, 608], range: [140, 626, 505, 626, 480, 696, 113, 696], locker: [140, 714, 493, 714, 465, 784, 112, 784], settings: [138, 803, 485, 803, 460, 873, 108, 873], quit: [138, 893, 478, 893, 450, 963, 108, 963] } },
];
const LABEL = { play: 'Play', range: 'Practice range', locker: 'Slings', settings: 'Settings', quit: 'Quit' };
const TARGET = { play: 'btnPlay', range: 'btnRange', locker: 'btnLocker', settings: 'btnSettings' };

let root, menu, layers = [], hot, note, cur = 0, top = 0, acc = 0, timer = 0, last = 0, running = false, noteT = 0;

function rect(s) {
  const W = innerWidth, H = innerHeight, ar = s.w / s.h;
  const cover = Math.abs(ar / (W / H) - 1) < 0.15; // near the screen shape: fill it; otherwise show whole art over a blurred copy
  const k = cover ? Math.max(W / s.w, H / s.h) : Math.min(W / s.w, H / s.h);
  const w = s.w * k, h = s.h * k;
  return { k, x: (W - w) / 2, y: (H - h) / 2, w, h };
}
function place(layer, i) {
  const r = rect(SLIDES[i]), im = layer.querySelector('.mart-img');
  Object.assign(im.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
}
function build() {
  menu = document.getElementById('menu');
  root = document.createElement('div'); root.id = 'menuArt'; root.setAttribute('aria-hidden', 'true');
  for (let n = 0; n < 2; n++) {
    const l = document.createElement('div'); l.className = 'mart-layer';
    l.innerHTML = '<div class="mart-bg"></div><img class="mart-img" alt="" draggable="false">';
    root.appendChild(l); layers.push(l);
  }
  hot = document.createElement('div'); hot.id = 'menuHot';
  for (const key of Object.keys(LABEL)) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'mart-hot'; b.dataset.k = key; b.setAttribute('aria-label', LABEL[key]);
    b.addEventListener('click', (e) => {
      e.preventDefault();
      if (key === 'quit') { window.close(); say('Close this tab or window to quit.'); return; }
      document.getElementById(TARGET[key])?.click();
    });
    hot.appendChild(b);
  }
  note = document.createElement('div'); note.id = 'menuArtNote';
  menu.prepend(root); menu.appendChild(hot); menu.appendChild(note);
  addEventListener('resize', () => { if (running) { place(layers[top], cur); fit(); } });
  document.addEventListener('visibilitychange', () => { last = performance.now(); });
}
function say(t) { note.textContent = t; note.classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => note.classList.remove('on'), 3500); }
// position hotspots over the current art; switch to the plain HTML menu when they would be too small to tap
function fit() {
  const s = SLIDES[cur], r = rect(s), small = (s.b.play[5] - s.b.play[1]) * r.k < MIN_BTN_PX;
  menu.classList.toggle('art-lite', small);
  menu.classList.add('art');
  for (const b of hot.children) {
    const q = s.b[b.dataset.k], xs = [q[0], q[2], q[4], q[6]], ys = [q[1], q[3], q[5], q[7]];
    const x1 = Math.min(...xs), x2 = Math.max(...xs), y1 = Math.min(...ys), y2 = Math.max(...ys), w = x2 - x1, h = y2 - y1;
    const pts = [0, 2, 4, 6].map((n) => ((q[n] - x1) / w * 100).toFixed(2) + '% ' + ((q[n + 1] - y1) / h * 100).toFixed(2) + '%').join(',');
    Object.assign(b.style, { left: r.x + x1 * r.k + 'px', top: r.y + y1 * r.k + 'px', width: w * r.k + 'px', height: h * r.k + 'px', clipPath: 'polygon(' + pts + ')' });
  }
}
function show(i, animate) {
  const nxt = animate ? 1 - top : top, l = layers[nxt];
  l.querySelector('.mart-img').src = MENU_ART[i];
  l.querySelector('.mart-bg').style.backgroundImage = `url(${MENU_ART[i]})`;
  place(l, i);
  l.classList.add('on'); if (animate) layers[top].classList.remove('on');
  top = nxt; cur = i;
  if (animate) setTimeout(() => { if (cur === i) fit(); }, FADE * 500); // swap hotspots mid-fade
  else fit();
}
function tick() {
  const now = performance.now();
  if (!document.hidden) acc += Math.min((now - last) / 1000, 2); // hidden tab: the clock does not advance
  last = now;
  if (acc >= INTERVAL) { acc = 0; show((cur + 1) % SLIDES.length, true); }
}
export const MenuArt = {
  start() {
    if (!menu) build();
    if (running) return;
    running = true; acc = 0; last = performance.now();
    show(cur, false);
    timer = setInterval(tick, 1000);
  },
  stop() { running = false; clearInterval(timer); },
};
