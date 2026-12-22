// Touch controls for phones and tablets (Poki needs mobile play). Off on desktop: it switches on only on a
// touch-only device (coarse pointer, no hover) or with ?touch=1. Everything feeds the same Input state the
// keyboard and mouse use, so game code needs no touch branches except the analog stick (Input.moveX/moveZ).
//
// Layout contract for the UI thread (restyle freely in CSS, keep the data-act names):
//   #touchUI                       full-screen layer, class "on" while play has control, data-mode="play"|"cine"
//   #touchUI .tc-stick / .tc-knob  movement stick, always shown bottom left; a thumb landing elsewhere in the left 45% moves it there
//   #touchUI .tc-btn[data-act=X]   X = fire (LMB, hold) · aim (RMB, hold) · q · f · jump (Space; also holds to
//                                  skip cinematics) · use (E, hold for bond/revive) · pause
//   Right half: drag anywhere that is not a button to look. Dragging from the fire button also looks.
//   Sensitivity: G.settings.touchSens (0.3..3, default 1). Touch.layout() re-reads safe areas after resize.
import { Input } from './input.js';
import { G, saveData, loadData } from '../game/ctx.js';

const BTNS = [
  // act, label, right/bottom offsets in vmin from the safe-area corner, size in vmin
  ['fire', 'FIRE', 7, 14, 19],
  ['aim', 'RMB', 27, 7, 12],
  ['jump', 'JUMP', 4, 36, 12],
  ['q', 'Q', 22, 27, 11],
  ['f', 'F', 36, 20, 11],
  ['use', 'E', 4, 52, 10],
  ['serum', 'G', 18, 44, 10], // Last Dose serum (hidden outside it)
  ['vial', 'VIAL', 18, 46, 10], // Duel healing vial (shares the serum spot)
  ['crouch', 'DUCK', 29, 5, 11], // hold to crouch
  ['zoom', 'ZOOM', 30, 40, 9], // hold to zoom (desktop: right mouse button)
  ['pause', 'II', 3, 0, 8],
];
const KEY = { jump: 'Space', q: 'KeyQ', f: 'KeyF', use: 'KeyE', serum: 'KeyG', vial: 'KeyH', zoom: 'KeyZ', crouch: 'KeyV' };

// hint text written for keyboard + mouse, said the touch way (only on touch devices)
const WORDS = [
  [/WASD move/g, 'Left thumb move'], [/Mouse aim/g, 'drag to look'], [/Shift sprint/g, 'stick to the rim sprints'],
  [/Space jump/g, 'JUMP button'], [/Left Mouse/g, 'FIRE'], [/Right Mouse/g, 'AIM'],
  [/press C to copy the invite link/g, 'share the room code with your squad'],
];
export function touchText(s) { if (!Input.touch || typeof s !== 'string') return s; for (const [a, b] of WORDS) s = s.replace(a, b); return s; }

export const Touch = {
  on: false, el: null, stick: null, knob: null, touches: new Map(), btn: {},
  onPause: null,
  custom: {}, editor: null, // the player's own layout { act: {x, y (centre, fraction of screen), s (vmin)} } and the editor while open (ui/hudedit.js)
  detect() {
    const q = new URLSearchParams(location.search).get('touch');
    if (q === '0') return false;
    if (q === '1') return true;
    const mm = (s) => window.matchMedia?.(s).matches;
    return (navigator.maxTouchPoints > 0 || 'ontouchstart' in window) && mm('(pointer: coarse)') && !mm('(any-hover: hover)');
  },
  init() {
    this.on = this.detect();
    Input.touch = this.on;
    if (!this.on) {
      // a laptop with a touchscreen: switch on at the first real touch on the game
      window.addEventListener('touchstart', (e) => { if (!this.on && e.target?.tagName === 'CANVAS' && new URLSearchParams(location.search).get('touch') !== '0') this.enable(); }, { passive: true });
      return;
    }
    this.enable();
  },
  enable() {
    if (this.el) return;
    this.on = Input.touch = true;
    document.body.classList.add('touch');
    const st = document.createElement('style');
    st.textContent = `
#touchUI{position:fixed;inset:0;z-index:40;display:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
#touchUI.on{display:block}
#touchUI .tc-btn{position:absolute;border-radius:50%;display:flex;align-items:center;justify-content:center;font:600 calc(var(--s)*0.26)/1 Rajdhani,sans-serif;color:#eef6ff;background:rgba(12,18,26,.42);border:2px solid rgba(220,240,255,.45);box-sizing:border-box;width:var(--s);height:var(--s)}
#touchUI .tc-btn.down{background:rgba(120,200,255,.35);border-color:#bfe6ff}
#touchUI .tc-btn[data-act=fire]{border-color:rgba(255,190,150,.7)}
#touchUI[data-mode=cine] .tc-btn:not([data-act=jump]):not([data-act=pause]),#touchUI[data-mode=cine] .tc-stick{display:none}
#touchUI .tc-stick{position:absolute;width:30vmin;height:30vmin;margin:-15vmin 0 0 -15vmin;border-radius:50%;border:2px solid rgba(220,240,255,.35);background:rgba(12,18,26,.25);pointer-events:none;left:calc(env(safe-area-inset-left, 0px) + 22vmin);top:calc(100% - env(safe-area-inset-bottom, 0px) - 22vmin);box-sizing:border-box}
#touchUI .tc-stick b{position:absolute;left:50%;top:50%;width:0;height:0;margin:-1.8vmin 0 0 -1.8vmin;border:1.8vmin solid transparent;border-bottom-color:rgba(232,220,192,.8);transform:rotate(var(--a)) translateY(-11.4vmin)}
#touchUI .tc-knob{position:absolute;left:50%;top:50%;width:12vmin;height:12vmin;margin:-6vmin 0 0 -6vmin;border-radius:50%;background:rgba(220,240,255,.55)}
#touchUI .tc-stick.sprint .tc-knob{background:rgba(255,210,140,.8)}
#touchUI .tc-stick em{position:absolute;left:0;right:0;top:1.6vmin;text-align:center;font:700 3.6vmin/1 Rajdhani,sans-serif;font-style:normal;letter-spacing:.14em;color:rgba(232,220,192,.8)}
#touchUI .tc-stick.sprint{border-color:#ff9a4a!important;box-shadow:0 0 18px #ff7a2a}
#touchUI .tc-stick.sprint em{top:13vmin;color:#ff9a4a;text-shadow:0 0 8px #ff7a2a}
#rotateHint{position:fixed;inset:0;z-index:200;display:none;flex-direction:column;align-items:center;justify-content:center;gap:18px;padding:32px;text-align:center;background:#0b0a0c;color:#e8dcc0;font:600 18px Rajdhani,sans-serif;letter-spacing:.06em}
#rotateHint b{font:700 26px Cinzel,serif}#rotateHint i{width:44px;height:76px;border:3px solid #e8dcc0;border-radius:9px;animation:tcTurn 2s ease-in-out infinite}
#rotateHint button{font:700 16px Rajdhani,sans-serif;color:#e8dcc0;background:none;border:1px solid rgba(232,220,192,.4);padding:12px 26px}
@keyframes tcTurn{0%,20%{transform:rotate(0)}60%,100%{transform:rotate(-90deg)}}
@media (orientation:portrait){body.tc-playing #rotateHint{display:flex}}`;
    document.head.appendChild(st);
    const el = this.el = document.createElement('div'); el.id = 'touchUI'; el.dataset.mode = 'play';
    el.innerHTML = '<div class="tc-stick">' + [90, 180, 270].map((a) => `<b style="--a:${a}deg"></b>`).join('') + '<em>RUN</em><div class="tc-knob"></div></div>' + BTNS.map(([a, l]) => `<div class="tc-btn" data-act="${a}">${l}</div>`).join('');
    document.body.appendChild(el);
    this.stick = el.querySelector('.tc-stick'); this.knob = el.querySelector('.tc-knob');
    for (const b of el.querySelectorAll('.tc-btn')) this.btn[b.dataset.act] = b;
    this.custom = loadData('touchLayout', {}) || {};
    this.layout();
    window.addEventListener('resize', () => { this.release(); this.layout(); });
    // matches are landscape only: cover the view in portrait, with a way out for people with rotation locked
    const rot = document.createElement('div'); rot.id = 'rotateHint';
    rot.innerHTML = '<i></i><b>Turn your phone sideways</b><span>Matches play in landscape. Check that rotation lock is off.</span><button type="button">Pause</button>';
    rot.querySelector('button').addEventListener('click', () => this.onPause?.());
    document.body.appendChild(rot);
    // starting a match from the Play screen goes fullscreen and holds landscape where the browser allows it (not iPhone Safari)
    document.addEventListener('click', (e) => {
      if (!e.target.closest?.('.md-go, #mdFind, #mdBots') || document.fullscreenElement) return;
      document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
    }, true);
    const opt = { passive: false };
    el.addEventListener('touchstart', (e) => this.start(e), opt);
    el.addEventListener('touchmove', (e) => this.move(e), opt);
    el.addEventListener('touchend', (e) => this.end(e), opt);
    el.addEventListener('touchcancel', (e) => this.end(e), opt);
  },
  // positions in vmin from the bottom-right safe corner (pause sits top-right)
  layout() {
    if (!this.el) return;
    for (const [a, , r, b, s] of BTNS) {
      const n = this.btn[a]; n.style.setProperty('--s', s + 'vmin');
      n.style.right = `calc(env(safe-area-inset-right, 0px) + ${r}vmin)`;
      if (a === 'pause') { n.style.top = `calc(env(safe-area-inset-top, 0px) + 3vmin)`; }
      else n.style.bottom = `calc(env(safe-area-inset-bottom, 0px) + ${b}vmin)`;
    }
    this.applyCustom();
  },
  // saved positions win over the built-in layout and the skin (hence !important)
  applyCustom() {
    for (const [act, c] of Object.entries(this.custom)) {
      if (act === 'stick') { this.homeStick(); continue; }
      // the vial and the serum share one spot: they are never both shown
      for (const n of act === 'vial' ? [this.btn.vial, this.btn.serum] : [this.btn[act]]) {
        if (!n) continue;
        const put = (k, v) => n.style.setProperty(k, v, 'important');
        put('left', `calc(${c.x * 100}% - ${c.s / 2}vmin)`); put('top', `calc(${c.y * 100}% - ${c.s / 2}vmin)`);
        put('right', 'auto'); put('bottom', 'auto');
        put('width', c.s + 'vmin'); put('height', c.s + 'vmin'); put('--s', c.s + 'vmin');
      }
    }
  },
  saveCustom() { saveData('touchLayout', this.custom); },
  resetCustom() {
    this.custom = {};
    for (const n of Object.values(this.btn)) for (const k of ['left', 'top', 'right', 'bottom', 'width', 'height', '--s']) n.style.removeProperty(k);
    this.homeStick();
    this.layout();
  },
  start(e) {
    e.preventDefault(); // no emulated mouse events (they would fire the left button / ask for pointer lock)
    if (this.editor) return this.editor.start(e);
    for (const t of e.changedTouches) {
      const b = t.target.closest?.('.tc-btn'), act = b?.dataset.act;
      const rec = { x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, act: act || null, kind: act ? 'btn' : t.clientX < window.innerWidth * 0.45 ? 'stick' : 'look' };
      if (rec.kind === 'stick') { if ([...this.touches.values()].some((r) => r.kind === 'stick')) rec.kind = 'look'; else {
        // on the drawn stick: push from its centre. Elsewhere on the left: bring the stick under the thumb.
        const q = this.stick.getBoundingClientRect(), cx = q.left + q.width / 2, cy = q.top + q.height / 2;
        if (Math.hypot(t.clientX - cx, t.clientY - cy) < q.width * 0.65) { rec.x0 = cx; rec.y0 = cy; }
        else { this.stick.style.left = t.clientX + 'px'; this.stick.style.top = t.clientY + 'px'; }
        this.stick.classList.add('on'); this.setStick(rec);
      } }
      this.touches.set(t.identifier, rec);
      if (act) this.press(act, true);
    }
  },
  move(e) {
    e.preventDefault();
    if (this.editor) return this.editor.move(e);
    const k = 1.6 * (G.settings.touchSens ?? 1);
    for (const t of e.changedTouches) {
      const r = this.touches.get(t.identifier); if (!r) continue;
      const dx = t.clientX - r.x, dy = t.clientY - r.y; r.x = t.clientX; r.y = t.clientY;
      if (r.kind === 'look' || r.act === 'fire') { if (Input.enabled) { Input.dx += dx * k; Input.dy += dy * k; } }
      else if (r.kind === 'stick') this.setStick(r);
    }
  },
  end(e) {
    e.preventDefault();
    if (this.editor) return this.editor.end(e);
    for (const t of e.changedTouches) {
      const r = this.touches.get(t.identifier); if (!r) continue;
      this.touches.delete(t.identifier);
      if (r.act) this.press(r.act, false);
      if (r.kind === 'stick') { Input.moveX = Input.moveZ = 0; Input.sprint = false; this.homeStick(); }
    }
  },
  setStick(r) {
    const R = Math.min(window.innerWidth, window.innerHeight) * 0.15 * (this.custom.stick ? this.custom.stick.s / 30 : 1);
    let dx = r.x - r.x0, dy = r.y - r.y0, d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; d = R; } // past the rim counts as the rim
    const m = Math.min(1, d / R), dead = 0.12; // small dead zone, then linear to full speed at the rim
    // push the stick up (most of the way is enough), mostly forward: run at full speed
    Input.sprint = dy < -0.75 * R && dy < -0.7 * d;
    const amt = Input.sprint ? 1 : m < dead ? 0 : (m - dead) / (1 - dead);
    Input.moveX = (dx / (d || 1)) * amt;
    Input.moveZ = (dy / (d || 1)) * amt;
    this.stick.classList.toggle('sprint', Input.sprint);
    this.knob.style.transform = `translate(${dx}px,${dy}px)`;
  },
  press(act, down) {
    this.btn[act]?.classList.toggle('down', down);
    if (act === 'pause') { if (down) this.onPause?.(); return; }
    if (act === 'fire') { if (down) { Input.left = true; Input.leftPressed = true; } else { if (Input.left) Input.leftReleased = true; Input.left = false; } return; }
    if (act === 'aim') { if (down) { Input.right = true; Input.rightPressed = true; } else { if (Input.right) Input.rightReleased = true; Input.right = false; } return; }
    const code = KEY[act];
    if (down) { if (!Input.keys.has(code)) Input.pressed.add(code); Input.keys.add(code); } else Input.keys.delete(code);
  },
  // per frame: show the layer only while the player has control
  update() {
    if (!this.el || this.editor) return;
    const st = G.game?.state, cine = !!(G.cine?.active || st === 'memory');
    document.body.classList.toggle('tc-playing', st === 'playing');
    const vial = G.pvp?.on && G.pvp.mode === '1v1' ? '' : 'none';
    if (this.btn.vial.style.display !== vial) this.btn.vial.style.display = vial;
    const show = (st === 'playing' && !G.pvpUI?.wantsCursor && (Input.enabled || cine)) || st === 'memory';
    if (show !== this.el.classList.contains('on')) {
      this.el.classList.toggle('on', show);
      if (!show) this.release();
    }
    const mode = cine ? 'cine' : 'play';
    if (this.el.dataset.mode !== mode) this.el.dataset.mode = mode;
  },
  release() {
    for (const [, r] of this.touches) if (r.act) this.press(r.act, false);
    this.touches.clear();
    Input.moveX = Input.moveZ = 0; Input.sprint = false;
    this.homeStick();
  },
  homeStick() {
    if (!this.stick) return;
    const c = this.custom.stick, s = this.stick.style;
    this.stick.classList.remove('on', 'sprint'); this.knob.style.transform = '';
    s.left = c ? c.x * 100 + '%' : ''; s.top = c ? c.y * 100 + '%' : ''; s.transform = c ? `scale(${c.s / 30})` : '';
  },
};
