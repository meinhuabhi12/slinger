// HUD skin for the touch controls (src/engine/touch.js owns input and positions; this only restyles).
// On touch: the buttons carry the bonded role's skill icons, the Q cooldown sweep and the F charge ring, so the
// desktop skill bar and element orb are hidden, and the minimap steps left of the pause button.
import { G } from '../game/ctx.js';
import { THEMES } from '../player/themes.js';
import { ELEMENTS } from '../player/elements.js';
import { skillIcon } from './icons.js';

const CSS = `
body.touch #skills,body.touch #elements,body.touch #wrath{display:none!important}
body.touch #minimap{right:calc(env(safe-area-inset-right,0px) + 14vmin)!important}
#touchUI{--el:#e8dcc0}
/* thumb arc around FIRE, so no two buttons touch (sizes in vmin, safe-area aware) */
#touchUI .tc-btn[data-act=fire]{--s:20vmin!important;width:20vmin!important;height:20vmin!important;right:calc(env(safe-area-inset-right,0px) + 6vmin)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 10vmin)!important}
#touchUI .tc-btn[data-act=aim]{--s:12vmin!important;width:12vmin!important;height:12vmin!important;right:calc(env(safe-area-inset-right,0px) + 29vmin)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 5vmin)!important}
#touchUI .tc-btn[data-act=q]{--s:12vmin!important;width:12vmin!important;height:12vmin!important;right:calc(env(safe-area-inset-right,0px) + 28vmin)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 21vmin)!important}
#touchUI .tc-btn[data-act=f]{--s:12vmin!important;width:12vmin!important;height:12vmin!important;right:calc(env(safe-area-inset-right,0px) + 16vmin)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 33vmin)!important}
#touchUI .tc-btn[data-act=jump]{--s:13vmin!important;width:13vmin!important;height:13vmin!important;left:calc(env(safe-area-inset-left,0px) + 24vmin);right:auto!important;bottom:calc(env(safe-area-inset-bottom,0px) + 40vmin)!important}
#touchUI .tc-btn[data-act=zoom]{--s:11vmin!important;width:11vmin!important;height:11vmin!important;right:calc(env(safe-area-inset-right,0px) + 3vmin)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 34vmin)!important}
#touchUI .tc-btn[data-act=jump] .tl,#touchUI .tc-btn[data-act=zoom] .tl{display:none}
#touchUI .tc-btn[data-act=jump] .ti,#touchUI .tc-btn[data-act=zoom] .ti{display:flex}
#touchUI .tc-btn .ti svg.tg{width:calc(var(--s)*.56);height:calc(var(--s)*.56);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
/* the stick owns the bottom-left corner, so Life and Mana sit bottom centre */
body.touch #vitals{left:50%!important;right:auto!important;translate:-50% 0;bottom:calc(env(safe-area-inset-bottom,0px) + 62px)!important}
#touchUI .tc-btn[data-act=use]{--s:10vmin!important;width:10vmin!important;height:10vmin!important;right:calc(env(safe-area-inset-right,0px) + 3vmin)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 49vmin)!important}
#touchUI .tc-btn[data-act=serum],#touchUI .tc-btn[data-act=vial]{--s:10vmin!important;width:10vmin!important;height:10vmin!important;right:calc(env(safe-area-inset-right,0px) + 42vmin)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 5.5vmin)!important}
body.touch #kSer kbd{display:none} /* the serum chip's keyboard hint looks like a button on a phone */
#touchUI .tc-btn[data-act=crouch]{--s:11vmin!important;width:11vmin!important;height:11vmin!important;right:calc(env(safe-area-inset-right,0px) + 29vmin)!important;bottom:calc(env(safe-area-inset-bottom,0px) + 5vmin)!important}
#touchUI .tc-btn>span{pointer-events:none}
#touchUI .tc-btn{border-radius:50%!important;background:radial-gradient(circle at 50% 38%,rgba(40,32,28,.62),rgba(8,6,6,.72))!important;border:1.5px solid rgba(232,220,192,.38)!important;
  box-shadow:0 2px 10px rgba(0,0,0,.45),inset 0 0 0 1px rgba(0,0,0,.35)!important;color:#f3ece0!important;flex-direction:column;gap:2px;overflow:hidden;
  font:700 calc(var(--s)*.2)/1 Rajdhani,sans-serif!important;letter-spacing:.14em;text-transform:uppercase;transition:transform .08s,background .08s}
#touchUI .tc-btn .ti{display:flex}#touchUI .tc-btn .ti .sk-ico{width:calc(var(--s)*.42);height:calc(var(--s)*.42);color:var(--el);filter:drop-shadow(0 0 4px var(--el));display:block}
#touchUI .tc-btn .tl{font-size:calc(var(--s)*.16);opacity:.75}
#touchUI .tc-btn.ic .tl{font-size:calc(var(--s)*.14)}
#touchUI .tc-btn:not(.ic) .ti{display:none}#touchUI .tc-btn:not(.ic) .tl{font-size:max(12px,calc(var(--s)*.24));opacity:1}
#touchUI .tc-btn[data-act=fire]{border:2px solid var(--el)!important;box-shadow:0 0 18px color-mix(in srgb,var(--el) 35%,transparent),0 2px 10px rgba(0,0,0,.5)!important}
#touchUI .tc-btn[data-act=fire] .ti .sk-ico{width:calc(var(--s)*.38);height:calc(var(--s)*.38)}
#touchUI .tc-btn[data-act=pause]{border-radius:6px!important}#touchUI .tc-btn[data-act=pause] .tl{font-size:max(14px,calc(var(--s)*.34))!important;letter-spacing:.05em}
#touchUI .tc-btn.down{transform:scale(.93);background:radial-gradient(circle,color-mix(in srgb,var(--el) 45%,transparent),rgba(8,6,6,.7))!important;border-color:var(--el)!important}
#touchUI .tc-btn .tcd{position:absolute;inset:0;border-radius:50%;background:conic-gradient(rgba(6,4,4,.78) var(--cd,0deg),transparent 0);pointer-events:none}
#touchUI .tc-btn .tsec{position:absolute;inset:0;display:grid;place-items:center;font-size:calc(var(--s)*.34);letter-spacing:0;color:#fff;text-shadow:0 1px 3px #000}
#touchUI .tc-btn .tring{position:absolute;inset:-1px;border-radius:50%;background:conic-gradient(var(--el) var(--f,0%),rgba(255,255,255,.08) 0);-webkit-mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));mask:radial-gradient(farthest-side,transparent calc(100% - 3px),#000 calc(100% - 2px));pointer-events:none}
#touchUI .tc-btn.ready{border-color:var(--el)!important;animation:tcReady 1.2s ease-in-out infinite}
#touchUI .tc-btn.nomana .ti{opacity:.35}
@keyframes tcReady{50%{box-shadow:0 0 22px var(--el),0 2px 10px rgba(0,0,0,.5)}}
#touchUI .tc-stick{border:1.5px solid rgba(232,220,192,.35)!important;background:radial-gradient(circle,rgba(20,16,14,.15),rgba(8,6,6,.4))!important}
#touchUI .tc-knob{background:radial-gradient(circle at 40% 35%,#fff6e4,rgba(232,220,192,.7))!important;box-shadow:0 0 10px rgba(0,0,0,.5)}
#touchUI .tc-stick.sprint .tc-knob{background:radial-gradient(circle at 40% 35%,#fff,var(--el))!important;box-shadow:0 0 14px var(--el)}
`;
const SLOT = { fire: 'lmb', aim: 'rmb', q: 'q', f: 'f', use: 'e' };
const LABEL = { fire: 'Fire', aim: 'Aim', q: 'Q', f: 'F', jump: 'Jump', use: 'E', pause: 'II', serum: 'Serum', vial: 'Vial', crouch: 'Duck', zoom: 'Zoom' };

const GLYPH = {
  jump: '<svg class="tg" viewBox="0 0 24 24"><path d="M5 11l7-7 7 7M5 18l7-7 7 7"/></svg>',
  zoom: '<svg class="tg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 1v7M12 16v7M1 12h7M16 12h7"/><circle cx="12" cy="12" r=".6"/></svg>',
};
const T = { built: false, theme: undefined, c: {}, qMax: 1, qLast: 0 };
function build(el) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  el.querySelectorAll('.tc-btn').forEach((b) => {
    const a = b.dataset.act;
    b.innerHTML = `<span class="ti"></span><span class="tl">${LABEL[a] || b.textContent}</span>`
      + (a === 'q' ? '<span class="tcd"></span><span class="tsec"></span>' : '') + (a === 'f' ? '<span class="tring"></span>' : '');
    if (GLYPH[a]) { b.classList.add('ic'); b.querySelector('.ti').innerHTML = GLYPH[a]; b.setAttribute('aria-label', a === 'zoom' ? 'Scope' : 'Jump'); }
  });
  T.built = true;
}
function setC(k, v, fn) { if (T.c[k] !== v) { T.c[k] = v; fn(v); } }
function tick() {
  requestAnimationFrame(tick);
  const el = document.getElementById('touchUI');
  if (!el || !el.classList.contains('on')) return;
  if (!T.built) build(el);
  const S = G.spells, P = G.player, th = (S?.bound !== false && S?.theme?.id) || null;
  if (T.theme !== th) {
    T.theme = th; T.c = {};
    el.style.setProperty('--el', th ? ELEMENTS[THEMES[th].element].css : '#e8dcc0');
    for (const [a, s] of Object.entries(SLOT)) {
      const b = el.querySelector(`.tc-btn[data-act=${a}]`); if (!b) continue;
      const ico = th ? skillIcon(th, s) : '';
      b.querySelector('.ti').innerHTML = ico; b.classList.toggle('ic', !!ico);
      // before the bond there is no Q/F: keep them visible but dim so the layout does not jump
      b.style.opacity = th || a === 'fire' || a === 'aim' ? '' : '.35';
    }
  }
  if (!th || !P) return;
  const q = Math.max(0, S.qCd || 0);
  if (q > T.qLast + 0.05) T.qMax = q;
  T.qLast = q;
  const qb = el.querySelector('.tc-btn[data-act=q]');
  if (qb) {
    setC('qd', Math.round((q / T.qMax) * 72) * 5, (v) => qb.querySelector('.tcd').style.setProperty('--cd', v + 'deg'));
    setC('qs', q > 0 ? Math.ceil(q) : '', (v) => { qb.querySelector('.tsec').textContent = v; qb.querySelector('.ti').style.opacity = v ? '.3' : ''; });
  }
  const fb = el.querySelector('.tc-btn[data-act=f]'), w = Math.min(100, Math.floor(P.wrath || 0));
  if (fb) setC('fw', w, (v) => { fb.querySelector('.tring').style.setProperty('--f', v + '%'); fb.classList.toggle('ready', v >= 100); });
  const ab = el.querySelector('.tc-btn[data-act=aim]'); if (ab) { ab.style.display = 'none'; }
  const cost = { vanguard: 30, conductor: 25, warden: 35, mender: 30, bulwark: 40 }[th] || 30;
  if (ab) setC('nm', (P.mana ?? 100) < cost, (v) => ab.classList.toggle('nomana', v));
}
requestAnimationFrame(tick);
