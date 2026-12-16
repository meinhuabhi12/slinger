// UI 29: the Locker screen (title menu -> Locker). Draws gameplay 60's G.locker (src/pvp/progress.js,
// contract PVP_PROGRESS.md): level / XP / title / stats header, cosmetic tabs (element skins, hand wraps, titles,
// avatar look, spawn bloom + gold veins) and the 10 challenges. Everything is cosmetic and saved in this browser.
// "New" dots come from G.locker.fresh(); a tab's dots are marked seen once the tab has been shown.
// The screen is only rebuilt when G.locker.version changes (an equip or a new unlock), never on a timer.
import { G } from '../game/ctx.js';
import { ELEMENTS, ELEMENT_ORDER } from '../player/elements.js';
import { THEMES } from '../player/themes.js';
import { WRAPS } from '../pvp/progress.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[<&>"]/g, (c) => ({ '<': '&lt;', '&': '&amp;', '>': '&gt;', '"': '&quot;' }[c]));
const ringCss = (id) => { const w = WRAPS.find((x) => x.id === id); return w ? '#' + w.ring.toString(16).padStart(6, '0') : '#9aa0a8'; };
const LOCK_SVG = '<svg viewBox="0 0 16 16"><path fill="currentColor" d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7zm2 0h4V5a2 2 0 0 0-4 0z"/></svg>';
// skin preview: a stylised open hand with glowing veins in the skin colour (my own view in game)
const HAND_SVG = '<svg viewBox="0 0 120 140"><path class="hand" d="M38 132 C30 112 22 96 14 80 C10 72 18 66 25 72 L38 88 L36 30 C36 22 47 22 47 30 L49 66 L50 18 C50 9 62 9 62 18 L63 64 L66 24 C67 15 78 16 77 25 L76 68 L82 38 C84 30 94 32 92 40 L88 84 C86 104 80 120 76 132 Z"/><path class="vein" d="M56 124 C55 104 57 90 56 70 M56 92 C50 84 46 78 43 60 M57 98 C64 88 70 80 71 62 M56 112 C66 106 76 98 84 82"/><circle class="orb" cx="57" cy="118" r="5"/></svg>';
const ROLE = {}; for (const t of Object.values(THEMES)) ROLE[t.element] = t.name;

// tab id -> label + which fresh() kinds it covers
const TABS = [
  { id: 'skins', label: 'Element skins', kinds: ['skin'] },
  { id: 'wraps', label: 'Hand wraps', kinds: ['wrap'] },
  { id: 'titles', label: 'Titles', kinds: ['title'] },
  { id: 'looks', label: 'Avatar', kinds: ['look'] },
  { id: 'bloom', label: 'Bloom & veins', kinds: ['bloom', 'veins'] },
  { id: 'challenges', label: 'Challenges', kinds: [] },
];
const NOTE = {
  skins: 'Recolours your own hands, shots and flashes. Everyone else still sees the standard element colours.',
  wraps: 'The bracers, rings and sleeves on your first-person hands.',
  titles: 'Shown under your name on the scoreboard and on teammates’ name tags.',
  looks: 'The body other players see. With none picked you get your room seat’s character.',
  bloom: 'The ring that blooms around you when you spawn. Gold veins glow on your hands and avatar.',
  challenges: 'Each challenge unlocks a title. Progress counts your best single match unless it says otherwise.',
};

const CSS = `
#locker .card.lk{width:min(1000px,96vw);max-height:94vh;display:flex;flex-direction:column;padding:clamp(16px,2.4vw,32px)}
#locker .lkHead{display:flex;gap:18px;align-items:center;margin-bottom:14px}
#locker .lkLvl{flex:none;width:68px;height:68px;border-radius:50%;display:grid;place-items:center;position:relative;
  background:conic-gradient(#ffd88a var(--p),rgba(255,255,255,.09) 0);box-shadow:0 0 24px rgba(255,190,90,.18)}
#locker .lkLvl::before{content:'';position:absolute;inset:5px;border-radius:50%;background:#120d0d}
#locker .lkLvl b{position:relative;font-size:28px;color:#ffe2a8;line-height:1}#locker .lkLvl small{position:absolute;bottom:-16px;font-size:10px;letter-spacing:.18em;color:var(--dim)}
#locker .lkWho{flex:1;min-width:0}
#locker .lkWho h2{margin:0;font-size:clamp(22px,3vw,34px)}
#locker .lkWho .ttl{color:var(--dim);font-size:15px}#locker .ttl.gold,#locker .lkI.gold b{color:#ffd166;text-shadow:0 0 12px rgba(255,200,80,.45)}
#locker .lkBar{height:6px;background:rgba(255,255,255,.09);margin:8px 0 4px;max-width:440px}#locker .lkBar i{display:block;height:100%;background:linear-gradient(90deg,#ffb860,#ffd88a)}
#locker .lkMeta{font-size:13px;color:var(--dim)}#locker .lkMeta b{color:var(--ink);font-weight:600}
#locker .lkStats{flex:none;display:grid;grid-template-columns:repeat(3,auto);gap:2px 16px;text-align:right;font-size:12px;color:var(--dim)}
#locker .lkStats b{display:block;font-size:20px;color:var(--ink)}
#locker .lkTabs{display:flex;gap:4px;border-bottom:1px solid var(--line);overflow-x:auto;scrollbar-width:none;flex:none}
#locker .lkTabs button{position:relative;background:none;border:0;border-bottom:2px solid transparent;color:var(--dim);padding:10px 14px;min-height:44px;font:inherit;font-size:14px;cursor:pointer;white-space:nowrap}
#locker .lkTabs button.on{color:var(--ink);border-bottom-color:#ffb860}
#locker .nd{display:inline-block;width:7px;height:7px;border-radius:50%;background:#7ff0b0;box-shadow:0 0 8px #7ff0b0;margin-left:6px;vertical-align:middle}
#locker .lkBody{overflow:auto;padding:14px 2px 4px;flex:1;min-height:120px}
#locker .lkNote{font-size:13px;color:var(--dim);margin:0 0 12px}
#locker .lkGrp{margin:0 0 14px}#locker .lkGrp h4{margin:0 0 8px;font-size:13px;letter-spacing:.14em;text-transform:uppercase;color:var(--c,var(--dim));font-weight:600}
#locker .lkGrp h4 small{letter-spacing:0;text-transform:none;color:var(--dim);font-weight:400;margin-left:6px}
#locker .lkGrps{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,430px),1fr));gap:0 22px}
#locker .lkGrps .lkGrid{grid-template-columns:repeat(4,1fr)}
#locker .lkGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:8px}
#locker .lkI{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 8px 10px;min-height:44px;background:rgba(255,255,255,.035);border:1px solid var(--line);color:var(--ink);font:inherit;cursor:pointer;text-align:center}
#locker .lkI:hover{background:rgba(255,255,255,.07)}
#locker .lkI.eq{border-color:#ffb860;background:rgba(255,184,96,.1);box-shadow:inset 0 0 0 1px rgba(255,184,96,.35)}
#locker .lkI.lock{cursor:default;color:var(--dim)}#locker .lkI.lock .sw{filter:brightness(.6) saturate(.85)}
#locker .lkI .lki{position:absolute;top:7px;left:8px;width:13px;height:13px;color:rgba(243,236,224,.55)}#locker .lkI .lki svg{width:100%;height:100%;display:block}
#locker .lkSk{display:grid;grid-template-columns:1fr 180px;gap:18px;align-items:start}
#locker .lkPv{position:sticky;top:0;text-align:center;padding:10px 8px 12px;border:1px solid var(--line);background:radial-gradient(circle at 50% 42%,color-mix(in srgb,var(--c) 22%,transparent),transparent 70%),rgba(0,0,0,.25)}
#locker .lkPv svg{width:120px;height:140px;display:block;margin:0 auto;filter:drop-shadow(0 0 10px var(--c))}
#locker .lkPv .hand{fill:#1b1416;stroke:color-mix(in srgb,var(--c) 70%,#fff);stroke-width:2}
#locker .lkPv .vein{fill:none;stroke:var(--c);stroke-width:2.2;stroke-linecap:round;opacity:.95}
#locker .lkPv .orb{fill:var(--c);filter:blur(1px)}
#locker .lkPv b{display:block;font-size:14px;margin-top:6px}#locker .lkPv span{font-size:12px;color:var(--dim)}
#locker .lkI .sw{width:44px;height:44px;border-radius:50%;background:radial-gradient(circle at 50% 45%,#fff 0,var(--c) 32%,transparent 72%);box-shadow:0 0 18px var(--c)}
#locker .lkI .sw.wr{border-radius:6px;background:linear-gradient(180deg,var(--c) 0 62%,var(--r) 62% 74%,#2a2a2e 74%);box-shadow:none;width:52px;height:34px}
#locker .lkI .sw.def{background:none;border:1px dashed var(--line);box-shadow:none}
#locker .lkI .sw.lk{display:grid;place-items:center;border-radius:50%;background:linear-gradient(160deg,#3a3236,#1a1618);box-shadow:none;font-size:20px;font-weight:700;color:#e8dcc0;border:1px solid var(--line)}
#locker .lkI b{font-size:14px;font-weight:600;line-height:1.2}
#locker .lkI span{font-size:12px;color:var(--dim)}#locker .lkI.eq span{color:#ffd88a}
#locker .lkI .nd{position:absolute;top:8px;right:8px;margin:0}
#locker .lkI.no{animation:lkNo .35s}@keyframes lkNo{25%{transform:translateX(-4px)}75%{transform:translateX(4px)}}
#locker .lkT{display:flex;flex-wrap:wrap;gap:8px}
#locker .lkT .lkI{flex-direction:row;padding:10px 14px;gap:10px;text-align:left}
#locker .lkT .lkI span{margin-left:4px}
#locker .lkCh{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:8px}
#locker .lkC{padding:10px 12px;border:1px solid var(--line);background:rgba(255,255,255,.03)}
#locker .lkC.done{border-color:rgba(127,240,176,.45);background:rgba(127,240,176,.06)}
#locker .lkC .h{display:flex;gap:8px;align-items:baseline}#locker .lkC .h b{font-size:15px}#locker .lkC .h span{margin-left:auto;font-size:12px;color:var(--dim);white-space:nowrap}
#locker .lkC.done .h span{color:#7ff0b0}
#locker .lkC p{margin:2px 0 6px;font-size:13px;color:var(--dim)}
#locker .lkC .pb{height:4px;background:rgba(255,255,255,.09)}#locker .lkC .pb i{display:block;height:100%;background:#ffb860}#locker .lkC.done .pb i{background:#7ff0b0}
#locker .lkC .rw{font-size:12px;color:var(--dim);margin-top:5px}#locker .lkC .rw b{color:var(--ink);font-weight:600}
#locker .lkFoot{display:flex;align-items:center;gap:12px;flex:none}#locker .lkFoot .back{margin-top:12px}
#locker .lkFoot .msg{margin-top:12px;font-size:13px;color:#ffd88a;min-height:1em}
#btnLocker .nd{display:inline-block;width:8px;height:8px;border-radius:50%;background:#7ff0b0;box-shadow:0 0 8px #7ff0b0;margin-left:8px;vertical-align:middle}
@media (max-height:560px),(max-width:700px){
  #locker .lkHead{gap:12px;margin-bottom:8px}#locker .lkLvl{width:50px;height:50px}#locker .lkLvl b{font-size:21px}#locker .lkLvl small{display:none}
  #locker .lkWho h2{font-size:20px}#locker .lkWho .ttl{font-size:13px}#locker .lkMeta{font-size:12px}
  #locker .lkStats{gap:0 10px}#locker .lkStats b{font-size:15px}
  #locker .lkNote{display:none}#locker .lkBody{padding-top:8px}
  #locker .lkGrid{grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:6px}
  #locker .lkGrps{grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:0 14px}#locker .lkGrps .lkGrid{gap:4px}
  #locker .lkT{gap:5px}#locker .lkT .lkI{padding:6px 10px}
  #locker .lkI{padding:7px 6px 6px;gap:3px}#locker .lkI .sw{width:30px;height:30px}#locker .lkI .sw.wr{width:40px;height:24px}
  #locker .lkI b{font-size:12px}#locker .lkI span{font-size:11px}
  #locker .lkGrp{margin-bottom:8px}#locker .lkGrp h4{margin-bottom:4px;font-size:11px}
  #locker .lkTabs button{padding:6px 10px;font-size:13px;min-height:40px}
  #locker .lkFoot .back{margin-top:6px;min-height:40px;padding:6px 16px}
}
@media (max-width:640px){#locker .lkStats{display:none}}
@media (max-height:560px),(max-width:760px){#locker .lkSk{grid-template-columns:1fr}#locker .lkPv{display:none}}
`;

export class LockerUI {
  constructor() { this.tab = 'skins'; this.ver = -1; this.built = false; }
  L() { return G.locker || null; }
  init(menus) {
    this.menus = menus;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    $('locker').addEventListener('click', (e) => this.onClick(e));
    $('locker').addEventListener('pointerover', (e) => { const it = e.target.closest('.lkI'); if (it && it !== this.pvEl) { this.pvEl = it; this.preview(it); } });
    addEventListener('keydown', (e) => { if (menus.current === 'locker' && (e.key === 'Escape' || e.key === 'Backspace')) { e.preventDefault(); menus.show('menu'); } });
    // poll only for changes made elsewhere (a level-up landing while the screen is open); cheap, no DOM writes
    setInterval(() => { const L = this.L(); if (L && menus.current === 'locker' && L.version !== this.ver) this.render(); }, 500);
  }
  open() { this.msg = ''; this.render(); }
  // title button: "Level 12 · Tree Keeper" plus a dot when something new is unlocked
  title() {
    const L = this.L(), b = $('btnLocker'); if (!b) return;
    if (!L) { b.style.display = 'none'; return; }
    const k = `${L.level}|${L.title}|${L.fresh().length > 0}`;
    if (this.tCache === k) return; this.tCache = k;
    $('lkTag').innerHTML = `Level ${L.level} · ${esc(L.title)}${L.fresh().length ? '<i class="nd" title="New unlocks"></i>' : ''}`;
  }
  // the next thing the player will unlock, for the header ("Next: Violet Storm at Level 6")
  next(C, lvl) {
    const all = [...C.skins, ...C.wraps, ...C.titles.filter((t) => t.level), ...C.blooms, C.veins].filter((x) => x.level > lvl).sort((a, b) => a.level - b.level);
    return all[0] || null;
  }
  render() {
    const L = this.L(), box = $('lockerBody'); if (!L || !box) return;
    const keep = this.keepTab === this.tab ? $('lkPane')?.scrollTop || 0 : 0; this.keepTab = this.tab; // equip keeps the scroll
    const C = L.catalog(), fr = new Set(L.fresh()), S = L.stats, gold = L.titleId === 'slinger';
    const p = L.max ? 1 : Math.min(1, L.xp / Math.max(1, L.need)), nx = this.next(C, L.level);
    const tabDot = (t) => t.kinds.some((k) => [...fr].some((f) => f.startsWith(k + ':')));
    const tabs = TABS.map((t) => `<button data-tab="${t.id}" class="${t.id === this.tab ? 'on' : ''}">${t.label}${tabDot(t) ? '<i class="nd"></i>' : ''}</button>`).join('');
    box.innerHTML = `<button class="bk" data-lkback aria-label="Back" title="Back">&#9003;</button><div class="lkHead">
        <div class="lkLvl" style="--p:${(p * 100).toFixed(1)}%"><b>${L.level}</b><small>LEVEL</small></div>
        <div class="lkWho"><h2>Locker</h2><div class="ttl ${gold ? 'gold' : ''}">${esc(L.title)}</div>
          <div class="lkBar"><i style="width:${(p * 100).toFixed(1)}%"></i></div>
          <div class="lkMeta">${L.max ? '<b>Max level</b>' : `<b>${Math.round(L.xp)}</b> / ${Math.round(L.need)} XP to Level ${L.level + 1}`}${nx ? ` · Next: <b>${esc(nx.name)}</b> at Level ${nx.level}` : ''}</div></div>
        <div class="lkStats"><div><b>${S.matches}</b>matches</div><div><b>${S.wins}</b>wins</div><div><b>${S.duelWins}</b>duel wins</div></div>
      </div>
      <div class="lkTabs" role="tablist">${tabs}</div>
      <div class="lkBody" id="lkPane"><p class="lkNote">${NOTE[this.tab]}</p>${this.pane(C, fr, L)}</div>
      <div class="lkFoot"><span class="msg" id="lkMsg">${esc(this.msg || '')}</span></div>`;
    if (keep) $('lkPane').scrollTop = keep;
    this.ver = L.version;
    // this tab's new dots have now been shown once: mark them seen (they stay on screen until the next rebuild)
    const kinds = TABS.find((t) => t.id === this.tab).kinds, mine = [...fr].filter((f) => kinds.some((k) => f.startsWith(k + ':')));
    if (mine.length) { L.seen(mine); this.ver = L.version; }
    this.tCache = null;
  }
  // what the hand preview shows: the hovered/tapped skin, else my equipped Ember skin, else standard Ember
  pvSkin(C, id, el) {
    const sk = C.skins.find((x) => x.id === (id ?? this.pvId)) || (!id && C.skins.find((x) => x.equipped && x.element === 'ember'));
    if (sk) return { css: sk.css, name: sk.name, sub: `${ELEMENTS[sk.element].name} · ${sk.owned ? (sk.equipped ? 'Equipped' : 'Unlocked') : sk.unlock}` };
    const E = ELEMENTS[el || 'ember']; return { css: E.css, name: `Standard ${E.name}`, sub: 'Default colour' };
  }
  preview(it) {
    const pv = $('lkPv'), L = this.L(); if (!pv || !L || it?.dataset.k !== 'skin') return;
    const p = this.pvSkin(L.catalog(), it.dataset.id || '', it.dataset.el);
    pv.style.setProperty('--c', p.css); $('lkPvN').textContent = p.name; $('lkPvS').textContent = p.sub;
  }
  item(x, fr, { sw, sub, def } = {}) {
    const key = x.kind + ':' + x.id, lock = !def && !x.owned;
    const s = sub ?? (x.equipped ? 'Equipped' : lock ? x.unlock : 'Equip');
    return `<button class="lkI ${x.equipped ? 'eq' : ''} ${lock ? 'lock' : ''}" data-k="${x.kind}" data-id="${def ? '' : esc(x.id)}"${x.element ? ` data-el="${x.element}"` : ''}${lock ? ` data-why="${esc(x.unlock)}"` : ''}>
      ${lock ? `<i class="lki">${LOCK_SVG}</i>` : ''}${sw}<b>${esc(x.name)}</b><span>${esc(s)}</span>${!def && fr.has(key) ? '<i class="nd"></i>' : ''}</button>`;
  }
  pane(C, fr, L) {
    const t = this.tab, dot = (c) => `<i class="sw" style="--c:${c}"></i>`;
    if (t === 'skins') {
      const pv = this.pvSkin(C);
      return `<div class="lkSk"><div>` + '<div class="lkGrps">' + ELEMENT_ORDER.map((el) => {
        const E = ELEMENTS[el], list = C.skins.filter((s) => s.element === el), anyEq = list.some((s) => s.equipped);
        const def = this.item({ kind: 'skin', id: null, name: 'Standard', element: el, equipped: !anyEq, owned: true }, fr, { sw: dot(E.css), def: true });
        return `<div class="lkGrp" style="--c:${E.css}"><h4>${E.name}<small>${ROLE[el] || ''}</small></h4><div class="lkGrid">${def}${list.map((s) => this.item(s, fr, { sw: dot(s.css) })).join('')}</div></div>`;
      }).join('') + `</div></div><div class="lkPv" id="lkPv" style="--c:${pv.css}">${HAND_SVG}<b id="lkPvN">${esc(pv.name)}</b><span id="lkPvS">${esc(pv.sub)}</span></div></div>`;
    }
    if (t === 'wraps') {
      const any = C.wraps.some((w) => w.equipped);
      return `<div class="lkGrid">${this.item({ kind: 'wrap', id: null, name: 'Bare', equipped: !any, owned: true }, fr, { sw: '<i class="sw wr def"></i>', def: true })}${C.wraps.map((w) => this.item(w, fr, { sw: `<i class="sw wr" style="--c:${w.css};--r:${ringCss(w.id)}"></i>` })).join('')}</div>`;
    }
    if (t === 'titles') {
      const lv = C.titles.filter((x) => !x.challenge), ch = C.titles.filter((x) => x.challenge);
      const row = (x) => this.item(x, fr, { sw: '', sub: x.equipped ? 'Equipped' : x.owned ? '' : x.unlock }).replace('class="lkI', `class="lkI${x.gold ? ' gold' : ''}`);
      return `<div class="lkGrp"><h4>Level titles</h4><div class="lkT">${lv.map(row).join('')}</div></div>
        <div class="lkGrp"><h4>Challenge titles<small>${ch.filter((x) => x.owned).length} of ${ch.length}</small></h4><div class="lkT">${ch.map(row).join('')}</div></div>`;
    }
    if (t === 'looks') {
      const any = C.looks.some((l) => l.equipped);
      return `<div class="lkGrid">${this.item({ kind: 'look', id: null, name: 'Room seat', equipped: !any, owned: true }, fr, { sw: '<i class="sw lk">?</i>', def: true, sub: !any ? 'Equipped' : 'Changes each match' })}${C.looks.map((l) => this.item(l, fr, { sw: `<i class="sw lk">${esc(l.name[0])}</i>` })).join('')}</div>`;
    }
    if (t === 'bloom') {
      const any = C.blooms.some((b) => b.equipped), v = C.veins;
      return `<div class="lkGrp"><h4>Spawn bloom</h4><div class="lkGrid">${this.item({ kind: 'bloom', id: null, name: 'Standard', equipped: !any, owned: true }, fr, { sw: dot('#e8dcc0'), def: true })}${C.blooms.map((b) => this.item(b, fr, { sw: dot(b.css) })).join('')}</div></div>
        <div class="lkGrp"><h4>Veins</h4><div class="lkGrid">${this.item({ kind: 'veins', id: '', name: 'Standard veins', equipped: !v.equipped, owned: true }, fr, { sw: dot('#ff9a5a'), def: true })}${this.item({ ...v, id: 'gold' }, fr, { sw: dot('#ffd166') })}</div></div>`;
    }
    // challenges
    const list = L.challenges(), done = list.filter((c) => c.done).length;
    return `<div class="lkGrp"><h4>Challenges<small>${done} of ${list.length} done</small></h4><div class="lkCh">${list.map((c) => `<div class="lkC ${c.done ? 'done' : ''}">
      <div class="h"><b>${esc(c.name)}</b><span>${c.done ? 'Done' : `${Math.floor(c.cur)} / ${c.goal}`}</span></div><p>${esc(c.desc)}</p>
      <div class="pb"><i style="width:${Math.min(100, (c.cur / Math.max(1, c.goal)) * 100).toFixed(0)}%"></i></div><div class="rw">Title: <b>${esc(c.title)}</b></div></div>`).join('')}</div></div>`;
  }
  onClick(e) {
    const L = this.L(); if (!L) return;
    const back = e.target.closest('[data-lkback]');
    if (back) { e.preventDefault(); G.audio?.play('ui'); this.menus.show('menu'); return; }
    const tb = e.target.closest('[data-tab]');
    if (tb) { e.preventDefault(); G.audio?.play('ui'); this.tab = tb.dataset.tab; this.msg = ''; this.render(); $('lkPane')?.scrollTo?.(0, 0); return; }
    const it = e.target.closest('.lkI'); if (!it) return;
    e.preventDefault();
    this.preview(it);
    if (it.classList.contains('lock')) { it.classList.remove('no'); void it.offsetWidth; it.classList.add('no'); this.say(`Locked · ${it.dataset.why}`); return; }
    if (it.classList.contains('eq')) return;
    const k = it.dataset.k; let id = it.dataset.id || null;
    if (k === 'veins') id = !!id;
    const ok = L.equip(k, id, it.dataset.el);
    G.audio?.play('ui');
    this.msg = ok ? '' : 'Not unlocked yet';
    this.render();
  }
  say(t) { this.msg = t; const m = $('lkMsg'); if (m) m.textContent = t; }
}

export const lockerUI = new LockerUI();
