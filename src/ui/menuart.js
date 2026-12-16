// Title-screen art rotator: 4 painted menu images (logo + buttons are part of the art) crossfade every 60 s.
// Invisible hotspots sit over the painted PLAY / PRACTICE / LOCKER / SETTINGS / QUIT buttons and forward to the real
// menu buttons. When the painted buttons would be too small to tap (phones), the art is dimmed/blurred and the real
// HTML menu is shown instead.
import { MENU_ART } from './menuart-data.js';

const INTERVAL = 60, FADE = 1.2, MIN_BTN_PX = 28, STAGE_W = 1672, STAGE_H = 941;
const SKEW = 0.28; // painted buttons are parallelograms: edges lean by about 0.28 x height
// Painted button boxes in source pixels: [x1, y1, x2, y2]
const SLIDES = [
  { w: 1672, h: 941, b: { play: [50, 403, 430, 476], range: [60, 493, 403, 553], locker: [62, 568, 390, 627], settings: [63, 642, 378, 698], quit: [64, 712, 368, 767] } },
  { w: 1672, h: 483, fx: 0.123, b: { play: [236, 230, 460, 272], range: [238, 281, 443, 315], locker: [236, 324, 436, 358], settings: [234, 367, 430, 402], quit: [234, 410, 425, 445] } },
  { w: 834, h: 454, b: { play: [348, 190, 511, 224], range: [348, 231, 503, 263], locker: [348, 271, 500, 301], settings: [348, 310, 502, 343], quit: [348, 349, 501, 382] } },
  { w: 834, h: 454, b: { play: [275, 213, 443, 246], range: [277, 252, 425, 283], locker: [272, 290, 425, 317], settings: [272, 322, 425, 355], quit: [270, 358, 420, 388] } },
];
const LABEL = { play: 'Play', range: 'Practice range', locker: 'Locker', settings: 'Settings', quit: 'Quit' };
const TARGET = { play: 'btnPlay', range: 'btnRange', locker: 'btnLocker', settings: 'btnSettings' };

let root, menu, layers = [], hot, note, cur = 0, top = 0, acc = 0, timer = 0, last = 0, running = false, noteT = 0;

// All slides share one fixed 16:9 stage (STAGE_W x STAGE_H). Each image is "cover"-fitted into it (object-fit: cover with
// a per-slide horizontal focus), so every background renders at exactly the same size. Hotspots are mapped through the
// same transform, so they stay glued to the painted buttons at any window size.
function stage() {
  const W = innerWidth, H = innerHeight;
  const cover = Math.abs(STAGE_W / STAGE_H / (W / H) - 1) < 0.15; // near the screen shape: fill it; otherwise show the whole stage over a blurred copy
  const k = cover ? Math.max(W / STAGE_W, H / STAGE_H) : Math.min(W / STAGE_W, H / STAGE_H);
  const w = STAGE_W * k, h = STAGE_H * k;
  return { k, x: (W - w) / 2, y: (H - h) / 2, w, h };
}
// source-pixel point -> stage pixel (cover fit with horizontal focus fx)
function toStage(s, x, y) {
  const m = Math.max(STAGE_W / s.w, STAGE_H / s.h);
  return [x * m - (s.w * m - STAGE_W) * (s.fx ?? 0.5), y * m - (s.h * m - STAGE_H) * 0.5];
}
function place(layer, i) {
  const r = stage(), im = layer.querySelector('.mart-img');
  Object.assign(im.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px', objectPosition: (SLIDES[i].fx ?? 0.5) * 100 + '% 50%' });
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
  const s = SLIDES[cur], r = stage(), m = Math.max(STAGE_W / s.w, STAGE_H / s.h);
  const small = (s.b.play[3] - s.b.play[1]) * m * r.k < MIN_BTN_PX;
  menu.classList.toggle('art-lite', small);
  menu.classList.add('art');
  for (const b of hot.children) {
    const q = s.b[b.dataset.k], [x1, y1] = toStage(s, q[0], q[1]), [x2, y2] = toStage(s, q[2], q[3]);
    const w = x2 - x1, h = y2 - y1, sk = Math.min(SKEW * h, w / 2) / w * 100;
    Object.assign(b.style, { left: r.x + x1 * r.k + 'px', top: r.y + y1 * r.k + 'px', width: w * r.k + 'px', height: h * r.k + 'px',
      clipPath: `polygon(${sk}% 0,100% 0,${100 - sk}% 100%,0 100%)` });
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
