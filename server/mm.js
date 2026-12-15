// Matchmaking helpers (gameplay 58): the LAN size table, team auto-balance and a small local MMR (per player name).
// Pure functions except MMR, which keeps a JSON file next to the server so ratings survive a restart.
const fs = require('fs');
const path = require('path');

// LAN size table (director, brainstorm/pvp-only-loop.md §b): the mode follows the headcount.
//   2 Duel · 3 Duel rotation (winner stays) · 4 2v2 · 5 2v2 + 1 rotating · 6-9 3v3 + rotation · 10 5v5
// fixed: a host-picked mode ('1v1'|'2v2'|'3v3'|'5v5'), used when enough players are in (extras rotate)
const PLAY = { '1v1': 2, '2v2': 4, '3v3': 6, '5v5': 10 };
// gameplay 61: uneven = nobody sits out (private rooms, host option): 3 -> 2v1, 5 -> 3v2, 7 -> 4v3, 9 -> 5v4 (the mode
// with the next size up gives the maps, spawns and tuning; 8 = 4v4 on the 5v5 maps). A fixed mode may then start one
// player short.
const UNEVEN = (n) => (n >= 7 ? '5v5' : n >= 5 ? '3v3' : '2v2');
function modeFor(n, fixed, uneven) {
  if (uneven && n >= 3 && fixed !== '1v1') {
    const mode = fixed && PLAY[fixed] ? fixed : UNEVEN(Math.min(n, 10)), play = Math.min(n, PLAY[mode]);
    if ((fixed && play < PLAY[mode] - 1) || play < 3) return null;
    return { mode, play, rules: null, label: play === PLAY[mode] ? mode : `${Math.ceil(play / 2)}v${Math.floor(play / 2)}`, uneven: play % 2 === 1 };
  }
  if (fixed && PLAY[fixed]) return n >= PLAY[fixed] ? { mode: fixed, play: PLAY[fixed], rules: fixed === '1v1' && n > 2 ? 'duelrot' : null, label: label(fixed, n) } : null;
  if (n >= 10) return { mode: '5v5', play: 10, rules: null, label: '5v5' };
  if (n >= 6) return { mode: '3v3', play: 6, rules: null, label: '3v3' };
  if (n >= 4) return { mode: '2v2', play: 4, rules: null, label: '2v2' };
  if (n === 3) return { mode: '1v1', play: 2, rules: 'duelrot', label: 'Duel rotation' };
  if (n === 2) return { mode: '1v1', play: 2, rules: null, label: '1v1' };
  return null;
}
function label(mode, n) { return mode === '1v1' && n > 2 ? 'Duel rotation' : mode; }

// teams: players in arrival order, each with .group (party code or own id) and .mmr. Parties are never split and stay
// on one team (a party bigger than a team waits on the bench). The first `play` seats go to the earliest arrivals;
// then the split with the closest MMR totals wins (brute force over groups: at most 10 players).
function balance(list, play, duel) {
  const groups = [];
  for (const p of list) { let g = groups.find((x) => x.key === p.group); if (!g) groups.push(g = { key: p.group, ps: [] }); g.ps.push(p); }
  const half = Math.ceil(play / 2), seated = [], bench = []; // gameplay 61: odd play = uneven, A gets the extra seat
  for (const g of groups) {
    if (seated.length + g.ps.length <= play && (duel || g.ps.length <= half)) seated.push(...g.ps.map((p) => ({ p, g })));
    else bench.push(...g.ps);
  }
  // fill empty seats from the bench one by one (a split party is better than an empty seat)
  while (seated.length < play && bench.length) { const p = bench.shift(); seated.push({ p, g: { key: 'solo' + p.id } }); }
  if (duel) return { A: seated[0] ? [seated[0].p] : [], B: seated[1] ? [seated[1].p] : [], bench: [...seated.slice(2).map((s) => s.p), ...bench] };
  const sg = []; for (const s of seated) { let g = sg.find((x) => x.key === s.g.key); if (!g) sg.push(g = { key: s.g.key, ps: [] }); g.ps.push(s.p); }
  let best = null;
  const n = sg.length;
  for (let mask = 0; mask < 1 << n; mask++) {
    let ca = 0, ma = 0, mb = 0;
    for (let i = 0; i < n; i++) { const sz = sg[i].ps.length, m = sg[i].ps.reduce((s, p) => s + (p.mmr || 1000), 0); if (mask & (1 << i)) { ca += sz; ma += m; } else mb += m; }
    if (ca !== half) continue;
    const d = Math.abs(ma - mb) + Math.random() * 1e-3; // random tie-break
    if (!best || d < best.d) best = { d, mask };
  }
  if (!best) { // parties made an even split impossible: fill A then B in order
    const all = seated.map((s) => s.p); return { A: all.slice(0, half), B: all.slice(half), bench };
  }
  const A = [], B = [];
  for (let i = 0; i < n; i++) (best.mask & (1 << i) ? A : B).push(...sg[i].ps);
  return { A, B, bench };
}

// MMR: Elo per lower-cased name (LAN, no accounts). Only queue and auto-room matches count.
const MMR_FILE = process.env.MMR_FILE || path.join(__dirname, 'mmr.json');
const MMR = {
  map: new Map(), dirty: false,
  load() { try { const o = JSON.parse(fs.readFileSync(MMR_FILE, 'utf8')); for (const [k, v] of Object.entries(o)) if (Number.isFinite(v)) this.map.set(k, v); } catch {} },
  get(name) { return this.map.get(String(name || '').toLowerCase()) ?? 1000; },
  // winners/losers: arrays of names
  update(winners, losers, K = 32) {
    if (!winners.length || !losers.length) return;
    const avg = (a) => a.reduce((s, n) => s + this.get(n), 0) / a.length;
    const ea = 1 / (1 + 10 ** ((avg(losers) - avg(winners)) / 400)), d = K * (1 - ea);
    for (const n of winners) this.map.set(n.toLowerCase(), Math.round(this.get(n) + d));
    for (const n of losers) this.map.set(n.toLowerCase(), Math.round(this.get(n) - d));
    this.dirty = true;
  },
  save() {
    if (!this.dirty || process.env.MMR_FILE === 'off') return; this.dirty = false;
    try { fs.writeFileSync(MMR_FILE, JSON.stringify(Object.fromEntries(this.map))); } catch (e) { console.error('[mmr] could not save', e.message); }
  },
};
MMR.load();

// gameplay 61: private rooms, players chose sides (p.wantTeam 'A'|'B'). The side more players asked for gets the
// bigger half when the play count is odd; overflow and players with no choice fill the smaller side, then the bench.
function manualTeams(list, play) {
  const want = (t) => list.filter((x) => x.p.wantTeam === t);
  const big = want('A').length >= want('B').length ? 'A' : 'B', cap = { [big]: Math.ceil(play / 2), [big === 'A' ? 'B' : 'A']: Math.floor(play / 2) };
  const T = { A: [], B: [] }, rest = [];
  for (const x of list) { const t = x.p.wantTeam; if ((t === 'A' || t === 'B') && T[t].length < cap[t]) T[t].push(x); else rest.push(x); }
  const bench = [];
  for (const x of rest) { const t = T.A.length - cap.A < T.B.length - cap.B ? 'A' : 'B'; if (T[t].length < cap[t]) T[t].push(x); else if (T.A.length < cap.A) T.A.push(x); else if (T.B.length < cap.B) T.B.push(x); else bench.push(x); }
  return { A: T.A, B: T.B, bench };
}
module.exports = { modeFor, balance, manualTeams, MMR, PLAY };
