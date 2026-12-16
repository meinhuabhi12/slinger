// UI 30: party panel. A small group (up to 5) that queues and enters rooms together (gameplay 58: G.lobbyApi.party,
// partyCreate / partyJoin(code) / partyLeave / partyLink; server/index.js 'party'). Two pieces:
//  - #partyBar on the title under the mode chips: "Party up" when alone, member chips + Invite when in a party.
//  - #party screen (menus panel): make or join a party, or the code + QR + copy link + members + leave.
// The party object is { code, leader, members: [{ id, name, where: 'menu' | 'queue' | 'room' }], link }.
// Only the leader starts the search (the server refuses the others), so for members PLAY says who they wait for.
// Rebuilt only when the party, online state or my id changes; the code input is never rebuilt while typing.
// ?partydemo=1 (leader) | ?partydemo=member: local mock for screenshots.
import { G } from '../game/ctx.js';
import { qrSVG } from '../util/qr.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const WHERE = { menu: 'In menu', queue: 'In queue', room: 'In a match' };
const MAX = 5;

const CSS = `
#partyBar{display:flex;align-items:center;gap:8px;margin:2px 0 10px;min-height:36px;flex-wrap:wrap}
#partyBar button{font:600 14px Rajdhani,sans-serif;letter-spacing:.06em;cursor:pointer;color:var(--ink);background:rgba(10,7,8,.5);border:1px solid var(--line);padding:6px 14px;min-height:44px}
#partyBar button:hover{border-color:rgba(255,216,138,.6)}
#partyBar .pu small{color:var(--dim);font-weight:500;margin-left:6px;letter-spacing:0}
#partyBar .pm{display:flex;gap:4px;align-items:center}
#partyBar .av{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font:700 13px Rajdhani,sans-serif;color:#1c130b;background:#e8dcc0;position:relative}
#partyBar .av.ld{background:#ffd88a}#partyBar .av.me{box-shadow:0 0 0 2px #7ff0b0}
#partyBar .av.open{background:none;border:1px dashed var(--line);color:var(--dim)}
#partyBar .pl{font-size:13px;color:var(--dim)}#partyBar .pl b{color:var(--ink);letter-spacing:.12em}
#partyBar .pl.msg{color:#ffd88a}
#party .card{width:min(600px,94vw)}
#party .pb{padding:10px 18px;min-height:44px;border:0;font:700 15px Rajdhani,sans-serif;letter-spacing:.14em;text-transform:uppercase;cursor:pointer;color:#1c130b;background:#ffd88a}
#party .pb.ghost{background:transparent;color:var(--ink);border:1px solid rgba(232,220,192,.35)}
#party .pRow{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin:0 0 12px}
#party input{font:700 20px Rajdhani,sans-serif;letter-spacing:.3em;text-transform:uppercase;width:130px;padding:10px 12px;background:rgba(0,0,0,.35);border:1px solid var(--line);color:var(--ink);min-height:44px}
#party .pInv{display:flex;gap:16px;align-items:center;margin:4px 0 14px}
#party .qr{width:112px;height:112px;background:#fff;line-height:0;flex:none}#party .qr svg{width:100%;height:100%}
#party .code{font:700 40px Rajdhani,sans-serif;letter-spacing:.3em;color:#ffd88a;line-height:1}
#party .url{font-size:12px;color:var(--dim);word-break:break-all;margin:6px 0 8px}
#party .pMem{display:grid;gap:6px;margin:0 0 12px}
#party .pMem div{display:flex;align-items:center;gap:10px;padding:8px 12px;border:1px solid var(--line);background:rgba(255,255,255,.03);font-size:15px}
#party .pMem .st{margin-left:auto;font-size:12px;color:var(--dim)}#party .pMem .st.q{color:#7ff0b0}#party .pMem .st.r{color:#ffb860}
#party .pMem .open{border-style:dashed;color:var(--dim)}
#party .note{font-size:13px;color:var(--dim);margin:0 0 6px}
#party .err{color:#ff8a7a;font-size:14px;min-height:1em;margin:4px 0 0}
@media (max-height:780px) and (min-height:561px){#menu.hasParty .tag{display:none}}
@media (max-height:560px){
  #party .pMem{grid-template-columns:1fr 1fr}
  #partyBar{margin:0 0 4px;min-height:44px}#partyBar button{min-height:44px;padding:4px 12px;font-size:13px}#partyBar .av{width:24px;height:24px;font-size:12px}
  #party .qr{width:84px;height:84px}#party .code{font-size:30px}#party .pMem div{padding:5px 10px;font-size:14px}#party .pMem{gap:4px}
  #party .card h2{font-size:24px}#party .card .sub{margin-bottom:10px}#party .pb{min-height:44px;padding:6px 14px}#party .note{display:none}#party .back{margin-top:6px}#party .pInv{margin-bottom:8px}
}
`;

export class PartyUI {
  constructor() { this.key = null; this.formFor = null; this.msg = ''; }
  A() { return G.lobbyApi || null; }
  P() { return this.A()?.party || null; }
  meId() { return G.net?.uid || G.net?.id || null; }
  online() { const A = this.A(); return !!A && A.online !== false; }
  isMember() { const p = this.P(); return !!p && p.leader !== this.meId(); }
  leaderName() { const p = this.P(); return p?.members?.find((m) => m.id === p.leader)?.name || 'the leader'; }
  init(menus) {
    this.menus = menus;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    $('partyBar').addEventListener('click', (e) => this.click(e));
    $('party').addEventListener('click', (e) => this.click(e));
    $('party').addEventListener('input', (e) => { if (e.target.id === 'ptCode') e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); });
    $('party').addEventListener('keydown', (e) => { if (e.target.id === 'ptCode' && e.key === 'Enter') { e.preventDefault(); this.act('join'); } });
    setInterval(() => this.tick(), 250);
  }
  tick() {
    const cur = this.menus?.current;
    if (cur !== 'menu' && cur !== 'party') return;
    // a server refusal ("That party has ended.") lands on G.net.error
    const err = G.net?.error || '';
    if (err !== this.lastErr) { this.lastErr = err; if (err && /party/i.test(err)) { this.msg = err; this.key = null; } }
    const p = this.P(), k = JSON.stringify([this.online(), this.meId(), p && [p.code, p.leader, p.link, p.members], this.msg]);
    if (k === this.key) return; this.key = k;
    this.renderBar(); if (cur === 'party') this.renderPanel();
  }
  refresh() { this.key = null; this.tick(); }
  open() { this.msg = ''; this.formFor = null; this.menus.show('party'); this.refresh(); }
  // ---- title strip ----
  renderBar() {
    const bar = $('partyBar'); if (!bar) return;
    $('menu')?.classList.toggle('hasParty', this.online());
    if (!this.online()) { bar.style.display = 'none'; return; }
    bar.style.display = '';
    const p = this.P(), me = this.meId();
    if (!p) { bar.innerHTML = `<button class="pu" data-pt="open">+ Party up<small>play with friends</small></button>${this.msg ? `<span class="pl msg">${esc(this.msg)}</span>` : ''}`; return; }
    const mem = p.members || [], av = mem.map((m) => `<span class="av ${m.id === p.leader ? 'ld' : ''} ${m.id === me ? 'me' : ''}" title="${esc(m.name)}${m.id === p.leader ? ' (leader)' : ''}">${esc((m.name || '?')[0].toUpperCase())}</span>`).join('');
    const open = mem.length < MAX ? '<span class="av open">+</span>' : '';
    const line = this.isMember() ? `Party <b>${esc(p.code)}</b> · ${esc(this.leaderName())} starts the search` : `Party <b>${esc(p.code)}</b> · ${mem.length}/${MAX}`;
    bar.innerHTML = `<button class="pm" data-pt="open" title="Party">${av}${open}</button><span class="pl ${this.msg ? 'msg' : ''}">${this.msg ? esc(this.msg) : line}</span><button data-pt="copy">Invite</button>`;
  }
  // ---- panel ----
  renderPanel() {
    const p = this.P(), me = this.meId(), body = $('partyBody'); if (!body) return;
    if (!this.online()) { body.innerHTML = `<button class="bk" data-pt="back" aria-label="Back" title="Back">&#9003;</button><h2>Party</h2><p class="sub">Can't reach the Slinger server, so parties are off for now.</p>`; this.formFor = null; return; }
    if (!p) {
      if (this.formFor !== 'none') { // build the form once, so typing in the code box survives updates
        this.formFor = 'none';
        body.innerHTML = `<button class="bk" data-pt="back" aria-label="Back" title="Back">&#9003;</button><h2>Party</h2><p class="sub">Up to ${MAX} friends who queue together and always play on the same team. The leader starts the search.</p>
          <div class="pRow"><button class="pb" data-pt="create">Make a party</button></div>
          <div class="pRow"><input id="ptCode" maxlength="4" placeholder="CODE" autocomplete="off" spellcheck="false" aria-label="Party code"><button class="pb ghost" data-pt="join">Join a party</button></div>
          <div class="err" id="ptErr"></div>`;
      }
      $('ptErr').textContent = this.msg || '';
      return;
    }
    this.formFor = 'party';
    const mem = p.members || [], lead = p.leader === me;
    const rows = mem.map((m) => `<div><span>${m.id === p.leader ? '★ ' : ''}${esc(m.name)}${m.id === me ? ' <small style="opacity:.6">(you)</small>' : ''}</span><span class="st ${m.where === 'queue' ? 'q' : m.where === 'room' ? 'r' : ''}">${WHERE[m.where] || ''}</span></div>`).join('');
    const empty = mem.length < MAX ? `<div class="open">Open spot · share the code or link</div>` : '';
    let qr = ''; try { qr = p.link ? qrSVG(p.link, 3) : ''; } catch { qr = ''; }
    body.innerHTML = `<button class="bk" data-pt="back" aria-label="Back" title="Back">&#9003;</button><h2>Party</h2><p class="sub">${lead ? 'You lead. Press PLAY on the title and the whole party queues with you.' : `${esc(this.leaderName())} leads. You queue when they press PLAY.`}</p>
      <div class="pInv">${qr ? `<div class="qr">${qr}</div>` : ''}<div><div class="code">${esc(p.code)}</div><div class="url">${esc(p.link || '')}</div><button class="pb ghost" data-pt="copy" id="ptCopy">Copy invite link</button></div></div>
      <div class="pMem">${rows}${empty}</div>
      <p class="note">Party members always play on the same team. A party bigger than a team waits for a bigger mode.</p>
      <div class="err">${esc(this.msg || '')}</div>
      <div class="pRow"><button class="back" data-pt="leave">Leave party</button></div>`;
  }
  click(e) {
    const b = e.target.closest('[data-pt]'); if (!b) return;
    e.preventDefault(); G.audio?.init?.(); G.audio?.play('ui');
    this.act(b.dataset.pt, b);
  }
  act(a, b) {
    const A = this.A();
    if (a === 'open') { this.open(); return; }
    if (a === 'back') { this.msg = ''; this.menus.show('menu'); this.refresh(); return; }
    if (!A) return;
    if (a === 'create') { this.msg = ''; if (G.net) G.net.error = null; A.partyCreate?.(); }
    else if (a === 'join') {
      const c = ($('ptCode')?.value || '').toUpperCase();
      if (c.length !== 4) { this.msg = 'Party codes are 4 characters.'; $('ptErr') && ($('ptErr').textContent = this.msg); return; }
      this.msg = ''; if (G.net) G.net.error = null; A.partyJoin?.(c);
    } else if (a === 'leave') { this.msg = ''; A.partyLeave?.(); }
    else if (a === 'copy') {
      const u = A.partyLink?.() || this.P()?.link; if (u) navigator.clipboard?.writeText(u).catch(() => {});
      if (b) { const t = b.textContent; b.textContent = 'Link copied'; setTimeout(() => { b.textContent = t; }, 1400); }
      return;
    }
    this.refresh();
  }
  // PLAY as a party member: the server only lets the leader search, so say so instead of sending
  blockPlay() {
    if (!this.isMember()) return false;
    this.msg = `Waiting for ${this.leaderName()} to start the search`; this.refresh(); clearTimeout(this.msgT); this.msgT = setTimeout(() => { this.msg = ''; this.refresh(); }, 3000);
    return true;
  }
}

export const partyUI = new PartyUI();

// ---- ?partydemo=1 (I lead) | ?partydemo=member: local mock for screenshots ----
const PD = new URLSearchParams(location.search).get('partydemo');
if (PD) {
  const me = 7, lead = PD === 'member' ? 3 : me;
  const mk = () => ({ code: 'HX4R', leader: lead, link: 'http://192.168.1.4:8787/?party=HX4R',
    members: [{ id: 7, name: 'Ana', where: 'menu' }, { id: 3, name: 'Oren', where: 'menu' }, { id: 5, name: 'Wren', where: 'queue' }].sort((x, y) => (y.id === lead) - (x.id === lead)) });
  const api = { online: true, party: null, partyCreate() { api.party = mk(); }, partyJoin() { api.party = mk(); }, partyLeave() { api.party = null; }, partyLink() { return api.party?.link || ''; } };
  const go = () => { if (window.__slinger?.game?.state !== 'menu') return setTimeout(go, 300);
    const base = G.lobbyApi || {}; G.lobbyApi = new Proxy(base, { get: (t, k) => (k in api ? api[k] : t[k]) });
    if (G.net) G.net.uid = me; api.party = mk(); partyUI.refresh(); };
  setTimeout(go, 300);
}
