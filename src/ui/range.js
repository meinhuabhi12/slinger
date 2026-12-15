// Practice range HUD (UI 24): DPS, accuracy, headshots, time-to-kill, role / targets / cooldowns toggles, and the
// first-time drill card. Pure view over G.range (gameplay 57, PVP_UI_LOBBY.md §4). ?rangedemo=1 runs a mock.
import { G } from '../game/ctx.js';
import { THEMES, THEME_ORDER } from '../player/themes.js';
import { ELEMENTS } from '../player/elements.js';
import { skillIcon } from './icons.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) + '%' : '–');
const TGT = { moving: 'All', static: 'Static', strafe: 'Moving' };

const CSS = `
#rng{position:fixed;inset:0;pointer-events:none;z-index:13;font-family:Rajdhani,sans-serif;color:var(--ink,#f3ece0);display:none}
#rng.on{display:block}
#rngP{position:absolute;left:22px;top:20px;width:236px;padding:10px 14px 12px;background:linear-gradient(180deg,rgba(12,10,10,.82),rgba(12,10,10,.6));border:1px solid rgba(232,220,192,.16);border-left:3px solid var(--rc,#ffd88a)}
#rngP h4 .mp{display:block;font-size:13px;letter-spacing:.12em;opacity:.9;color:var(--ink,#f3ece0);margin-top:2px;overflow:hidden;text-overflow:ellipsis}#rngP h4{white-space:nowrap;margin:0 0 6px;font:700 11px Rajdhani;letter-spacing:.3em;text-transform:uppercase;opacity:.6}
#rngP .dps{display:flex;align-items:baseline;gap:8px}
#rngP .dps b{font:700 46px/1 Rajdhani;letter-spacing:.02em;color:var(--rc,#ffd88a);min-width:2.2ch}
#rngP .dps span{font-size:12px;letter-spacing:.2em;text-transform:uppercase;opacity:.65}
#rngP .peak{font-size:13px;opacity:.7;margin:2px 0 8px}
#rngP .g{display:grid;grid-template-columns:1fr 1fr;gap:6px 12px}
#rngP .g div{display:flex;flex-direction:column}
#rngP .g small{font-size:10px;letter-spacing:.22em;text-transform:uppercase;opacity:.55}
#rngP .g b{font:700 20px/1.1 Rajdhani}
#rngK{position:absolute;left:22px;top:calc(20px + var(--ph,198px));display:grid;gap:4px;width:236px}
#rngK button{pointer-events:auto;display:flex;align-items:center;gap:8px;padding:5px 10px;border:1px solid rgba(232,220,192,.14);background:rgba(12,10,10,.6);color:inherit;font:600 14px Rajdhani;text-align:left;cursor:pointer}
#rngK button:hover{border-color:rgba(255,216,138,.5)}
#rngK kbd{font:700 11px Rajdhani;min-width:26px;text-align:center;padding:1px 4px;border:1px solid rgba(232,220,192,.4);border-radius:2px}
#rngK .v{margin-left:auto;color:#ffd88a;font-weight:700}
#rngK .roles{display:flex;gap:4px;pointer-events:auto}
#rngK .roles button{flex:1;justify-content:center;padding:4px 0;border-top:2px solid var(--c)}
#rngK .roles button.on{background:color-mix(in srgb,var(--c) 28%,rgba(12,10,10,.6));border-color:var(--c)}
#rngK .roles .sk-ico{width:18px;height:18px;color:var(--c)}
#rngD{position:absolute;left:50%;top:86px;translate:-50% 0;width:min(520px,80vw);padding:10px 16px 12px;text-align:center;background:rgba(12,10,10,.82);border:1px solid rgba(255,216,138,.35);display:none}
#rngD.on{display:block;animation:rngIn .3s ease-out}
#rngD .st{font-size:11px;letter-spacing:.3em;text-transform:uppercase;color:#ffd88a}
#rngD .tx{font:600 20px/1.25 Rajdhani;margin:4px 0 8px}
#rngD .pb{height:3px;background:rgba(255,255,255,.12)}#rngD .pb i{display:block;height:100%;background:#ffd88a;transform-origin:0 50%;transition:transform .2s}
#rngD .skip{font-size:12px;opacity:.55;margin-top:6px;letter-spacing:.08em}
#rngD.done{border-color:#7ff0b0}#rngD.done .tx{font:700 26px/1.1 Cinzel,serif;color:#7ff0b0}
#rngD .go{pointer-events:auto;margin-top:8px;padding:10px 30px;border:0;background:#7ff0b0;color:#0c1a12;font:700 16px Rajdhani;letter-spacing:.24em;text-transform:uppercase;cursor:pointer}
#rngX{position:absolute;right:22px;top:20px;font-size:13px;opacity:.6;letter-spacing:.08em;text-align:right}
#rngX kbd{font:700 11px Rajdhani;padding:1px 5px;border:1px solid rgba(232,220,192,.4);border-radius:2px}
@keyframes rngIn{from{opacity:0;transform:translateY(-8px)}}
body.rng #pvpTop,body.rng #pvpFeed{display:none!important}
body.touch #rngX{display:none}
@media (max-height:520px){#rng{zoom:.72}#rngD{top:60px}}
`;

class RangeHUD {
  constructor() { this.built = false; this.cache = {}; requestAnimationFrame(() => this.loop()); }
  build() {
    if (this.built || !document.body) return; this.built = true;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    document.body.insertAdjacentHTML('beforeend', `<div id="rng"><div id="rngP"></div><div id="rngK"></div><div id="rngD"></div>
      <div id="rngX"><kbd>Esc</kbd> pause · leave range</div></div>`);
    $('rngK').addEventListener('click', (e) => this.click(e));
    $('rngD').addEventListener('click', (e) => { if (e.target.closest('.go')) this.play(); });
    window.addEventListener('keydown', (e) => {
      const R = G.range; if (!R || G.game?.state !== 'playing') return;
      if (R.drill?.done && e.code === 'Enter') this.play();
      else if (R.drill && !R.drill.done && e.code === 'Backspace') { e.preventDefault(); R.onSkipDrill?.(); }
    });
  }
  play() {
    const R = G.range; G.audio?.play('unlock');
    // queue from the range: matchmaking keeps you here until the match forms (gameplay 58); offline: back to the title
    if (G.lobbyApi) { R.drill = null; G.lobbyUI?.quick(); } else { R.onExit?.(); }
  }
  click(e) {
    const b = e.target.closest('[data-r]'); if (!b) return;
    const R = G.range; if (!R) return; G.audio?.play('ui');
    const a = b.dataset.r;
    if (a === 'theme') R.onTheme?.(b.dataset.th);
    else if (a === 'tgt') R.onTargets?.(R.targets?.mode === 'moving' ? 'static' : R.targets?.mode === 'static' ? 'strafe' : 'moving');
    else if (a === 'cd') R.onCooldowns?.(R.cooldowns === 'real' ? 'fast' : 'real');
    else if (a === 'reset') R.onReset?.();
  }
  set(id, html) { if (this.cache[id] !== html) { this.cache[id] = html; $(id).innerHTML = html; } }
  loop() {
    requestAnimationFrame(() => this.loop());
    const R = G.range;
    if (!R) { if (this.on) { this.on = false; $('rng').classList.remove('on'); document.body.classList.remove('rng'); } return; }
    this.build();
    if (!this.on) { this.on = true; this.cache = {}; $('rng').classList.add('on'); document.body.classList.add('rng'); }
    const th = R.theme || 'vanguard', c = ELEMENTS[THEMES[th]?.element]?.css || '#ffd88a';
    $('rng').style.setProperty('--rc', c);
    const ttk = (v) => (v > 0 ? v.toFixed(2) + 's' : '–');
    this.set('rngP', `<h4>Practice range${R.map ? `<span class="mp">${esc(G.lobbyUI?.mapName?.(R.map) || R.map)}</span>` : ''}</h4>
      <div class="dps"><b>${Math.round(R.dps || 0)}</b><span>DPS</span></div><div class="peak">Peak ${Math.round(R.dpsPeak || 0)} · ${Math.round(R.dmg || 0)} damage</div>
      <div class="g"><div><small>Accuracy</small><b>${pct(R.hits || 0, R.shots || 0)}</b></div><div><small>Headshots</small><b>${pct(R.heads || 0, R.hits || 0)}</b></div>
      <div><small>Time to kill</small><b>${ttk(R.ttk?.last)}</b></div><div><small>Best TTK</small><b>${ttk(R.ttk?.best)}</b></div></div>`);
    const ph = $('rngP').offsetHeight; if (ph && this.cache.ph !== ph) { this.cache.ph = ph; $('rngK').style.setProperty('--ph', ph + 8 + 'px'); }
    this.set('rngK', `<div class="roles">${THEME_ORDER.map((t, i) => `<button data-r="theme" data-th="${t}" class="${t === th ? 'on' : ''}" style="--c:${ELEMENTS[THEMES[t].element].css}" title="${THEMES[t].name}">${skillIcon(t, 'f')}<kbd>${i + 1}</kbd></button>`).join('')}</div>
      <button data-r="tgt"><kbd>T</kbd>Targets<span class="v">${TGT[R.targets?.mode] || 'All'}</span></button>
      <button data-r="cd"><kbd>C</kbd>Cooldowns<span class="v">${R.cooldowns === 'real' ? 'Real' : 'Fast'}</span></button>
      <button data-r="reset"><kbd>R</kbd>Hold to reset stats</button>
      <button disabled style="cursor:default"><kbd>U</kbd>Charge ultimate</button>`);
    const D = R.drill;
    $('rngD').classList.toggle('on', !!D); $('rngD').classList.toggle('done', !!D?.done);
    if (D) {
      const touch = document.body.classList.contains('touch');
      this.set('rngD', D.done
        ? `<div class="tx">${esc(D.text || 'Ready. Play now?')}</div><button class="go">${G.lobbyApi ? 'Find a match' : 'Back to title'}</button>${touch ? '' : `<div class="skip">or press Enter · Esc to keep practising</div>`}`
        : `<div class="st">Drill · step ${Math.min(6, (D.step | 0) + 1)} of 6</div><div class="tx">${esc(D.text || '')}</div><div class="pb"><i style="transform:scaleX(${Math.max(0, Math.min(1, D.progress || 0)).toFixed(3)})"></i></div>${touch ? '' : '<div class="skip">Backspace skips the drill</div>'}`);
    }
  }
}

export const rangeUI = new RangeHUD();
G.rangeUI = rangeUI;

// ?rangedemo=1: mock G.range for screenshots (no dummies, just numbers)
if (/[?&]rangedemo=1/.test(location.search)) {
  rangeUI.demo = () => {
    G.range = { on: true, theme: 'conductor', dps: 142, dpsPeak: 188, dmg: 2310, shots: 64, hits: 47, heads: 12, ttk: { last: 1.42, best: 1.08 }, cooldowns: 'fast', targets: { mode: 'moving' }, map: 'The Crucible',
      drill: { step: 1, text: 'Right click: blast the pack of three dummies', progress: 0.5 }, onTheme(id) { G.range.theme = id; }, onTargets(m) { G.range.targets.mode = m; }, onCooldowns(m) { G.range.cooldowns = m; }, onReset() { Object.assign(G.range, { dps: 0, dpsPeak: 0, dmg: 0, shots: 0, hits: 0, heads: 0 }); }, onExit() { G.range = null; } };
  };
}
