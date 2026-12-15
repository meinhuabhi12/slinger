// gameplay 60: local progression (no accounts, no server storage). XP from each finished match (the server's
// 'pvsum'), levels 1-40, cosmetic unlocks (never stats), 10 challenges with title rewards, and the Locker data layer
// the UI draws (contract: PVP_PROGRESS.md). Saved with saveData (try/catch inside), so a private window just loses it.
//
// G.pvp.xp (match card, set when the summary arrives) = { level, xp, need, gain, levelUp, from: { level, xp },
//   lines: [{ id, label, xp }], unlocks: [{ kind, id, name }], challenges: [{ id, name, title }], max }
// G.locker = the Locker API below (level, xp, need, title, catalog(), challenges(), equip(), netProfile(), ...)
import { G, saveData, loadData } from '../game/ctx.js';
import { SKIN } from '../player/elements.js';
import { CHARACTERS } from '../player/characters.js';

export const MAX_LEVEL = 40;
export const XP = { win: 150, loss: 75, kill: 15, assist: 5, serum: 5, tree10: 5, daily: 100 };
export const need = (lvl) => 300 + 60 * lvl; // XP from level lvl to lvl+1

// ---- catalog (cosmetic only) ----
// element skins at levels 2, 6, 10 ... 38: they recolour MY hands and MY shots (others see standard colours)
export const SKINS = [
  { id: 'ember_blue', element: 'ember', level: 2, name: 'Blue Flame', color: [0.3, 0.55, 1.0], hdr: [1.6, 3.2, 9], css: '#5a8cff' },
  { id: 'storm_violet', element: 'storm', level: 6, name: 'Violet Storm', color: [0.7, 0.45, 1.0], hdr: [5.5, 2.2, 9], css: '#b07aff' },
  { id: 'frost_rose', element: 'frost', level: 10, name: 'Rose Frost', color: [1.0, 0.6, 0.8], hdr: [8, 3.2, 5.2], css: '#ff9ccc' },
  { id: 'tide_abyss', element: 'tide', level: 14, name: 'Abyss Tide', color: [0.2, 0.45, 0.95], hdr: [0.8, 2.6, 8.5], css: '#3a78f0' },
  { id: 'ember_white', element: 'ember', level: 18, name: 'White-Hot', color: [1.0, 0.92, 0.8], hdr: [9, 8, 6.5], css: '#fff0d8' },
  { id: 'storm_gold', element: 'storm', level: 22, name: 'Gold Storm', color: [1.0, 0.8, 0.3], hdr: [9, 6.5, 1.6], css: '#ffcc50' },
  { id: 'frost_black', element: 'frost', level: 26, name: 'Black Ice', color: [0.42, 0.5, 0.62], hdr: [2.2, 2.8, 4.2], css: '#7a8aa0' },
  { id: 'tide_sunlit', element: 'tide', level: 30, name: 'Sunlit Tide', color: [0.75, 1.0, 0.45], hdr: [4.5, 8, 2], css: '#c0ff70' },
  { id: 'ember_ash', element: 'ember', level: 34, name: 'Ash-Black', color: [0.45, 0.4, 0.38], hdr: [2.4, 1.9, 1.6], css: '#8a7d76' },
  { id: 'storm_crimson', element: 'storm', level: 38, name: 'Crimson Storm', color: [1.0, 0.3, 0.35], hdr: [9, 1.8, 2.2], css: '#ff5560' },
];
// hand wraps at 3, 7, 11 ... 39 (first-person bracers, rings and sleeves)
export const WRAPS = [
  { id: 'labtape', level: 3, name: 'Halcyon Lab Tape', bracer: 0xd8d4c8, ring: 0x9aa0a8, sleeve: 0x3a3e46, rough: 0.8, metal: 0 },
  { id: 'bone', level: 7, name: 'Bone', bracer: 0xcfc2a2, ring: 0xe8dcc0, sleeve: 0x3a3228, rough: 0.6, metal: 0 },
  { id: 'goldleaf', level: 11, name: 'Gold Leaf', bracer: 0xc89a3a, ring: 0xffd27a, sleeve: 0x2a2420, rough: 0.35, metal: 0.8 },
  { id: 'scarred', level: 15, name: 'Karma-Scarred', bracer: 0x4a2a30, ring: 0x7a3a40, sleeve: 0x241a1e, rough: 0.7, metal: 0.1 },
  { id: 'carbon', level: 19, name: 'Carbon Weave', bracer: 0x22242a, ring: 0x50545c, sleeve: 0x18191d, rough: 0.45, metal: 0.4 },
  { id: 'gauze', level: 23, name: 'Pod Gauze', bracer: 0xe8ecef, ring: 0xb8c4cc, sleeve: 0x5a6670, rough: 0.9, metal: 0 },
  { id: 'singed', level: 27, name: 'Singed Leather', bracer: 0x3a2418, ring: 0xa0582a, sleeve: 0x2a1e18, rough: 0.75, metal: 0.05 },
  { id: 'frostbit', level: 31, name: 'Frostbitten Cloth', bracer: 0x9ab8cc, ring: 0xd8f0ff, sleeve: 0x34404c, rough: 0.6, metal: 0.1 },
  { id: 'copper', level: 35, name: 'Copper Wire', bracer: 0x8a4a2a, ring: 0xd08050, sleeve: 0x2a2220, rough: 0.4, metal: 0.85 },
  { id: 'obsidian', level: 39, name: 'Obsidian', bracer: 0x121216, ring: 0x6a4aa0, sleeve: 0x101014, rough: 0.2, metal: 0.6 },
];
// titles: level titles at 4, 8 ... 40 ("Slinger" is gold), plus one per challenge; 'recruit' is everyone's
export const TITLES = [
  { id: 'recruit', level: 1, name: 'Recruit' },
  { id: 'pod', level: 4, name: 'Fresh from the Pod' },
  { id: 'thief', level: 8, name: 'Serum Thief' },
  { id: 'keeper', level: 12, name: 'Tree Keeper' },
  { id: 'unturned', level: 16, name: 'Unturned' },
  { id: 'patient', level: 20, name: 'Patient One' },
  { id: 'escapee', level: 24, name: 'Halcyon Escapee' },
  { id: 'debtor', level: 28, name: 'Karma Debtor' },
  { id: 'rootward', level: 32, name: 'Root Warden' },
  { id: 'lastdose', level: 36, name: 'Last Dose' },
  { id: 'slinger', level: 40, name: 'Slinger', gold: true },
];
// the colour of the bloom ring when I spawn (my "bond" moment in PvP)
export const BLOOMS = [
  { id: 'teal', level: 5, name: 'Teal Bloom', hdr: [0.6, 3.2, 2.6] },
  { id: 'violet', level: 15, name: 'Violet Bloom', hdr: [2.6, 1.0, 3.6] },
  { id: 'crimson', level: 25, name: 'Crimson Bloom', hdr: [3.6, 0.6, 0.8] },
  { id: 'gold', level: 35, name: 'Gold Bloom', hdr: [4, 2.6, 0.6] },
];
// avatar looks: the five Slinger characters, all free from the start (what others see on my body)
export const LOOKS = Object.values(CHARACTERS).map((c) => ({ id: c.id, name: c.name, level: 1 }));

// 10 challenges, each gives a title. test(s, S) gets the match summary and the saved state (for running totals);
// cur(S) is the progress the Locker shows.
export const CHALLENGES = [
  { id: 'lastbreath', name: 'Last Breath', desc: 'Win a round after reaching 90% Karma', title: 'Last Breath', goal: 1, val: (s) => s.lastBreath },
  { id: 'sharp', name: 'Sharpshooter', desc: '3 headshots in one round', title: 'Sharpshooter', goal: 3, val: (s) => s.hsBest },
  { id: 'rootbound', name: 'Rootbound', desc: 'Hold the Tree for 60 s in one match', title: 'Rootbound', goal: 60, val: (s) => s.treeS },
  { id: 'sweep', name: 'Clean Sweep', desc: 'Take down the whole enemy team in one round', title: 'Clean Sweep', goal: 1, val: (s) => s.sweeps },
  { id: 'hoarder', name: 'Vial Hoarder', desc: 'Pick up 5 serums in one match', title: 'Vial Hoarder', goal: 5, val: (s) => s.serums },
  { id: 'ghost', name: 'Ghost', desc: 'Win a round without taking any damage', title: 'Ghost', goal: 1, val: (s) => s.ghost },
  { id: 'comeback', name: 'Comeback', desc: 'Win a match after being 0-2 down', title: 'Never Turned', goal: 1, val: (s) => (s.comeback ? 1 : 0) },
  { id: 'longshot', name: 'Long Shot', desc: 'Take someone down from 30 m or more', title: 'Long Shot', goal: 1, val: (s) => s.longK },
  { id: 'duelist', name: 'Duelist', desc: 'Win 5 Duel matches', title: 'Duelist', goal: 5, total: 'duelWins' },
  { id: 'regular', name: 'Lab Regular', desc: 'Finish 25 matches', title: 'Lab Regular', goal: 25, total: 'matches' },
];
const CH_TITLE = (c) => 'c_' + c.id;
const titleById = (id) => TITLES.find((t) => t.id === id) || (() => { const c = CHALLENGES.find((x) => CH_TITLE(x) === id); return c ? { id, name: c.title, challenge: c.id } : null; })();
export const titleName = (id) => titleById(id)?.name || null;

// what each level gives (levels 2..40)
const UNLOCK_AT = {};
const addU = (kind, list) => { for (const u of list) if (u.level > 1) (UNLOCK_AT[u.level] ||= []).push({ kind, id: u.id, name: u.name }); };
addU('skin', SKINS); addU('wrap', WRAPS); addU('title', TITLES); addU('bloom', BLOOMS);
(UNLOCK_AT[40] ||= []).push({ kind: 'veins', id: 'gold', name: 'Gold Veins' });

const fresh = () => ({ v: 1, level: 1, xp: 0, total: 0, matches: 0, wins: 0, duelWins: 0, day: null, ch: {}, best: {}, seen: [],
  eq: { skin: {}, wrap: null, title: 'recruit', bloom: null, look: null, veins: false } });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const num = (v, lo, hi, d) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.floor(v))) : d);

function load() {
  const S = fresh(), o = loadData('progress', null);
  if (!o || typeof o !== 'object') return S;
  S.level = num(o.level, 1, MAX_LEVEL, 1); S.xp = num(o.xp, 0, need(S.level), 0); S.total = num(o.total, 0, 1e9, 0);
  S.matches = num(o.matches, 0, 1e7, 0); S.wins = num(o.wins, 0, 1e7, 0); S.duelWins = num(o.duelWins, 0, 1e7, 0);
  S.day = typeof o.day === 'string' ? o.day : null;
  if (o.ch && typeof o.ch === 'object') for (const c of CHALLENGES) if (o.ch[c.id]) S.ch[c.id] = true;
  if (o.best && typeof o.best === 'object') for (const c of CHALLENGES) if (Number.isFinite(o.best[c.id])) S.best[c.id] = o.best[c.id];
  if (Array.isArray(o.seen)) S.seen = o.seen.filter((x) => typeof x === 'string').slice(0, 200);
  if (o.eq && typeof o.eq === 'object') Object.assign(S.eq, { skin: o.eq.skin && typeof o.eq.skin === 'object' ? { ...o.eq.skin } : {}, wrap: o.eq.wrap ?? null, title: o.eq.title || 'recruit', bloom: o.eq.bloom ?? null, look: o.eq.look ?? null, veins: !!o.eq.veins });
  return S;
}

export const Locker = {
  S: fresh(), version: 0,
  init() { this.S = load(); this.clean(); G.locker = this; this.apply(); return this; },
  save() { this.version++; saveData('progress', this.S); },
  get level() { return this.S.level; },
  get xp() { return this.S.xp; },
  get need() { return need(this.S.level); },
  get max() { return this.S.level >= MAX_LEVEL; },
  get total() { return this.S.total; },
  get titleId() { return this.S.eq.title; },
  get title() { return titleName(this.S.eq.title) || 'Recruit'; },
  get equipped() { return JSON.parse(JSON.stringify(this.S.eq)); },
  get stats() { const S = this.S; return { matches: S.matches, wins: S.wins, duelWins: S.duelWins, total: S.total }; },

  // ---- ownership ----
  owns(kind, id) {
    const L = this.S.level;
    if (kind === 'skin') { const s = SKINS.find((x) => x.id === id); return !!s && L >= s.level; }
    if (kind === 'wrap') { const w = WRAPS.find((x) => x.id === id); return !!w && L >= w.level; }
    if (kind === 'bloom') { const b = BLOOMS.find((x) => x.id === id); return !!b && L >= b.level; }
    if (kind === 'look') return LOOKS.some((x) => x.id === id);
    if (kind === 'veins') return L >= MAX_LEVEL;
    if (kind === 'title') { const t = titleById(id); if (!t) return false; return t.challenge ? !!this.S.ch[t.challenge] : L >= t.level; }
    return false;
  },
  // drop anything equipped that isn't owned (old saves, tampering)
  clean() {
    const E = this.S.eq;
    for (const el of Object.keys(E.skin)) { const s = SKINS.find((x) => x.id === E.skin[el]); if (!s || s.element !== el || !this.owns('skin', s.id)) delete E.skin[el]; }
    if (E.wrap && !this.owns('wrap', E.wrap)) E.wrap = null;
    if (E.bloom && !this.owns('bloom', E.bloom)) E.bloom = null;
    if (E.look && !this.owns('look', E.look)) E.look = null;
    if (!this.owns('title', E.title)) E.title = 'recruit';
    if (E.veins && !this.owns('veins')) E.veins = false;
  },
  // equip(kind, id, element?) - kind 'skin' | 'wrap' | 'title' | 'bloom' | 'look' | 'veins' (id true/false).
  // id null goes back to the default (skins: pass the element). Returns false if it isn't unlocked.
  equip(kind, id, element) {
    const E = this.S.eq;
    if (kind === 'skin') {
      if (id == null) { if (!element) return false; delete E.skin[element]; }
      else { const s = SKINS.find((x) => x.id === id); if (!s || !this.owns('skin', id)) return false; E.skin[s.element] = id; }
    } else if (kind === 'veins') { if (id && !this.owns('veins')) return false; E.veins = !!id; }
    else if (kind === 'title') { const t = id ?? 'recruit'; if (!this.owns('title', t)) return false; E.title = t; }
    else if (kind === 'wrap' || kind === 'bloom' || kind === 'look') { if (id != null && !this.owns(kind, id)) return false; E[kind] = id; }
    else return false;
    this.save(); this.apply(); return true;
  },
  // what the Locker screen lists: every item with owned / equipped / how to unlock it
  catalog() {
    const E = this.S.eq, it = (kind, x, extra) => ({ kind, id: x.id, name: x.name, level: x.level, owned: this.owns(kind, x.id), unlock: `Level ${x.level}`, ...extra });
    return {
      skins: SKINS.map((s) => it('skin', s, { element: s.element, css: s.css, equipped: E.skin[s.element] === s.id })),
      wraps: WRAPS.map((w) => it('wrap', w, { css: '#' + w.bracer.toString(16).padStart(6, '0'), equipped: E.wrap === w.id })),
      titles: [...TITLES.map((t) => it('title', t, { gold: !!t.gold, equipped: E.title === t.id, unlock: t.level > 1 ? `Level ${t.level}` : 'Everyone' })),
        ...CHALLENGES.map((c) => ({ kind: 'title', id: CH_TITLE(c), name: c.title, level: null, owned: !!this.S.ch[c.id], unlock: `Challenge: ${c.name}`, challenge: c.id, equipped: E.title === CH_TITLE(c) }))],
      blooms: BLOOMS.map((b) => it('bloom', b, { css: rgbCss(b.hdr), equipped: E.bloom === b.id })),
      looks: LOOKS.map((l) => it('look', l, { unlock: 'Free', equipped: (E.look || null) === l.id })),
      veins: { kind: 'veins', id: 'gold', name: 'Gold Veins', level: MAX_LEVEL, owned: this.owns('veins'), equipped: !!E.veins, unlock: `Level ${MAX_LEVEL}` },
    };
  },
  challenges() {
    return CHALLENGES.map((c) => { const cur = c.total ? this.S[c.total] : this.S.best[c.id] || 0;
      return { id: c.id, name: c.name, desc: c.desc, title: c.title, goal: c.goal, cur: Math.min(c.goal, cur), done: !!this.S.ch[c.id] }; });
  },
  // unlocks the UI hasn't shown yet ("new" dots); seen(ids) marks them
  fresh() { const all = []; for (let l = 2; l <= this.S.level; l++) for (const u of UNLOCK_AT[l] || []) all.push(u.kind + ':' + u.id);
    for (const c of CHALLENGES) if (this.S.ch[c.id]) all.push('title:' + CH_TITLE(c));
    return all.filter((k) => !this.S.seen.includes(k)); },
  seen(keys) { const k = keys || this.fresh(); this.S.seen = [...new Set([...this.S.seen, ...k])].slice(-200); this.save(); },
  // what other players see (sent in my state): level, title id, look, gold veins
  netProfile() { const E = this.S.eq; return { xl: this.S.level, ti: E.title !== 'recruit' ? E.title : null, lk: E.look || null, gv: E.veins ? 1 : 0 }; },

  // push the equipped cosmetics into the game (skins, wrap, veins); safe to call any time
  apply() {
    const E = this.S.eq;
    for (const k of Object.keys(SKIN)) delete SKIN[k];
    for (const [el, id] of Object.entries(E.skin)) { const s = SKINS.find((x) => x.id === id); if (s) SKIN[el] = { color: s.color, hdr: s.hdr, css: s.css }; }
    const H = G.hands;
    if (H) { H.setWrap?.(WRAPS.find((w) => w.id === E.wrap) || null); H.setGoldVeins?.(E.veins); if (H.elementId) H.setElement(H.elementId, true); }
  },
  bloomHdr() { return BLOOMS.find((b) => b.id === this.S.eq.bloom)?.hdr || null; },

  // ---- XP ----
  // sum = the server's 'pvsum'. Returns (and sets G.pvp.xp to) the match card's XP block.
  award(sum) {
    if (!sum || G.range) return null;
    const S = this.S, lines = [], add = (id, label, xp) => { if (xp > 0) lines.push({ id, label, xp }); };
    add('result', sum.won ? 'Victory' : sum.draw ? 'Draw' : 'Defeat', sum.won ? XP.win : XP.loss);
    add('kills', `${sum.k} kill${sum.k === 1 ? '' : 's'}`, (sum.k | 0) * XP.kill);
    add('assists', `${sum.a} assist${sum.a === 1 ? '' : 's'}`, (sum.a | 0) * XP.assist);
    add('serums', `${sum.serums} serum${sum.serums === 1 ? '' : 's'} taken`, (sum.serums | 0) * XP.serum);
    add('tree', `${Math.floor(sum.treeS || 0)} s holding the Tree`, Math.floor((sum.treeS || 0) / 10) * XP.tree10);
    const d = today(); if (S.day !== d) { add('daily', 'First match today', XP.daily); S.day = d; }
    const gain = lines.reduce((a, l) => a + l.xp, 0), from = { level: S.level, xp: S.xp };
    S.total += gain; S.matches++; if (sum.won) S.wins++; if (sum.won && (sum.rules === 'duel' || sum.rules === 'duelrot')) S.duelWins++;
    const unlocks = [];
    if (S.level < MAX_LEVEL) {
      S.xp += gain;
      while (S.level < MAX_LEVEL && S.xp >= need(S.level)) { S.xp -= need(S.level); S.level++; unlocks.push(...(UNLOCK_AT[S.level] || [])); }
      if (S.level >= MAX_LEVEL) S.xp = 0;
    }
    // challenges
    const challenges = [];
    for (const c of CHALLENGES) {
      const v = c.total ? S[c.total] : Number(c.val(sum)) || 0;
      if (!c.total) S.best[c.id] = Math.max(S.best[c.id] || 0, v);
      if (!S.ch[c.id] && v >= c.goal) { S.ch[c.id] = true; challenges.push({ id: c.id, name: c.name, title: c.title }); unlocks.push({ kind: 'title', id: CH_TITLE(c), name: c.title }); }
    }
    this.save();
    const X = { level: S.level, xp: S.level >= MAX_LEVEL ? need(S.level) : S.xp, need: need(S.level), gain, levelUp: S.level > from.level, from, lines, unlocks, challenges, max: S.level >= MAX_LEVEL };
    if (G.pvp) G.pvp.xp = X;
    return X;
  },
};
const rgbCss = (h) => { const m = Math.max(...h); return '#' + h.map((v) => Math.round((v / m) * 255).toString(16).padStart(2, '0')).join(''); };
