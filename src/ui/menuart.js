// Title-screen art rotator: native 16:9 (1920x1080) paintings crossfade every 60 s behind the real HTML menu.
// The art has no painted logo or buttons, so there are no hotspots to keep aligned; important content sits in the
// centre 60% of each image, so cover-cropping to other aspect ratios keeps the crystals visible.
import { MENU_ART } from './menuart-data.js';

const INTERVAL = 60;
let root, layers = [], cur = 0, top = 0, acc = 0, timer = 0, last = 0, running = false;

function build() {
  const menu = document.getElementById('menu');
  root = document.createElement('div'); root.id = 'menuArt'; root.setAttribute('aria-hidden', 'true');
  for (let n = 0; n < 2; n++) {
    const l = document.createElement('div'); l.className = 'mart-layer';
    root.appendChild(l); layers.push(l);
  }
  menu.prepend(root);
  document.addEventListener('visibilitychange', () => { last = performance.now(); });
}
function show(i, animate) {
  const nxt = animate ? 1 - top : top, l = layers[nxt];
  l.style.backgroundImage = `url(${MENU_ART[i]})`;
  l.classList.add('on'); if (animate) layers[top].classList.remove('on');
  top = nxt; cur = i;
}
function tick() {
  const now = performance.now();
  if (!document.hidden) acc += Math.min((now - last) / 1000, 2); // hidden tab: the clock does not advance
  last = now;
  if (acc >= INTERVAL) { acc = 0; show((cur + 1) % MENU_ART.length, true); }
}
export const MenuArt = {
  start() {
    if (!root) build();
    if (running) return;
    running = true; acc = 0; last = performance.now();
    show(cur, false);
    timer = setInterval(tick, 1000);
  },
  stop() { running = false; clearInterval(timer); },
};
