// Settings > Controls > Customize buttons (phones): drag the real touch buttons where you want them, resize the
// selected one, and Done saves the layout on this device. Reset goes back to the built-in layout.
import { Touch } from '../engine/touch.js';

const NAMES = { stick: 'Movement stick', fire: 'Fire', jump: 'Jump', q: 'Q skill', f: 'Ultimate', use: 'E skill', vial: 'Vial / Serum', crouch: 'Duck', zoom: 'Scope', pause: 'Pause' };
const CSS = `
#touchUI.edit{display:block;z-index:150;background:rgba(6,5,8,.86)}
#touchUI.edit .tc-btn{display:flex!important;opacity:1!important}
#touchUI.edit .tc-btn[data-act=aim],#touchUI.edit .tc-btn[data-act=serum]{display:none!important}
#touchUI.edit .tc-stick{display:block!important;pointer-events:auto}
#touchUI.edit .sel{outline:3px dashed #ffb070;outline-offset:4px}
#hudEdit{position:fixed;z-index:152;left:50%;top:calc(env(safe-area-inset-top,0px) + 8px);translate:-50% 0;display:flex;flex-direction:column;align-items:center;gap:8px;padding:10px 16px;background:#14100e;border:1px solid rgba(232,220,192,.35);color:#e8dcc0;font:600 15px Rajdhani,sans-serif;letter-spacing:.06em;text-align:center;width:max-content;max-width:60vw}
#hudEdit div{display:flex;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap}
#hudEdit button{font:700 15px Rajdhani,sans-serif;color:#e8dcc0;background:none;border:1px solid rgba(232,220,192,.45);padding:9px 18px}
#hudEdit button.go{background:#ff7a2a;border-color:#ff7a2a;color:#1a0e05}
#hudEdit input{width:150px}#hudEdit .turn{display:none}
@media (orientation:portrait){#hudEdit{top:40%;max-width:90vw}#hudEdit .land{display:none}#hudEdit .turn{display:block}#touchUI.edit{background:#0b0a0c}#touchUI.edit>*{visibility:hidden}}`;

let bar = null, sel = null, drag = null;
const $ = (s) => bar.querySelector(s);
const nodeOf = (act) => (act === 'stick' ? Touch.stick : Touch.btn[act]);

function select(act) {
  Touch.el.querySelector('.sel')?.classList.remove('sel');
  sel = act;
  const n = act && nodeOf(act);
  n?.classList.add('sel');
  $('.name').textContent = act ? NAMES[act] : 'Tap a button to select it';
  const r = $('input');
  r.disabled = !act;
  if (act) r.value = Math.round((n.getBoundingClientRect().width / (Math.min(innerWidth, innerHeight) / 100)) * 2) / 2;
}
function place(act, x, y, s) {
  const half = (s * Math.min(innerWidth, innerHeight)) / 200;
  const cx = Math.max(half, Math.min(innerWidth - half, x)), cy = Math.max(half, Math.min(innerHeight - half, y));
  Touch.custom[act] = { x: cx / innerWidth, y: cy / innerHeight, s };
  Touch.applyCustom();
}
const centre = (n) => { const q = n.getBoundingClientRect(); return [q.left + q.width / 2, q.top + q.height / 2]; };

const editor = {
  start(e) {
    const t = e.changedTouches[0]; if (drag) return;
    const n = t.target.closest?.('.tc-btn, .tc-stick'); if (!n) return;
    const act = n.dataset.act || 'stick';
    select(act);
    const [cx, cy] = centre(n);
    drag = { id: t.identifier, act, ox: cx - t.clientX, oy: cy - t.clientY };
  },
  move(e) {
    for (const t of e.changedTouches) if (drag && t.identifier === drag.id) place(drag.act, t.clientX + drag.ox, t.clientY + drag.oy, +$('input').value);
  },
  end(e) { for (const t of e.changedTouches) if (drag && t.identifier === drag.id) drag = null; },
};

export function openHudEditor() {
  if (!Touch.el || bar) return;
  if (!document.getElementById('hudEditCss')) { const st = document.createElement('style'); st.id = 'hudEditCss'; st.textContent = CSS; document.head.appendChild(st); }
  bar = document.createElement('div'); bar.id = 'hudEdit';
  bar.innerHTML = '<span class="turn">Turn your phone sideways to edit the buttons.</span><span class="land">Drag to move</span>'
    + '<span class="land name"></span><div class="land">Size <input type="range" min="7" max="34" step="0.5"></div>'
    + '<div><button type="button" class="reset">Reset</button><button type="button" class="go">Done</button></div>';
  document.body.appendChild(bar);
  Touch.editor = editor;
  Touch.release();
  Touch.el.classList.add('edit', 'on'); // "on" lets the skin draw the icons
  $('input').addEventListener('input', (e) => { if (!sel) return; const [x, y] = centre(nodeOf(sel)); place(sel, x, y, +e.target.value); });
  $('.reset').addEventListener('click', () => { Touch.resetCustom(); select(null); });
  $('.go').addEventListener('click', close);
  select(null);
}
function close() {
  Touch.saveCustom();
  select(null);
  Touch.editor = null; drag = null;
  Touch.el.classList.remove('edit', 'on');
  bar.remove(); bar = null;
}
