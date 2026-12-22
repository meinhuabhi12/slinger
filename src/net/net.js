// PvP networking (relay + authoritative PvP rules on the server). Joining is by link: open the game from the
// Slinger server with  http://<server>:8787/?pvp=3v3&room=CODE&name=You  (or add &server=ws://host:8787/ws to a file:// copy)
//   ?quick=1 quick-joins a public match; ?create=1 makes a private room. ?pvp=1v1|3v3|5v5 picks the mode.
// UI can do the same without a reload: Net.join({ quick: true, pvp }) / Net.join({ create: true, pvp }) / Net.join({ room: 'ABCD' }),
// then Net.inviteLink() / Net.copyInvite() to share. The group stays in the room between matches (Net.again()).
// Each client simulates itself and sends its state; the server forwards everyone's state 15x a second.
// Remote players appear as avatars (and as read-only G.allies proxies).
// Gameplay 58: on boot the page says 'hello' to the server (if it was served by one, or ?server=) and keeps that socket
// open: quick queue, parties, room list and the lobby all go over it (src/net/lobby.js builds G.lobbyApi / G.lobby).
// Leaving a match or room keeps the socket, so the player stays online for the next queue.
// (Co-op story networking is archived with main-062 in /mnt/project-files/archive/main-062-story/.)
import { rigWalk, stepWalk } from '../player/walk.js';
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { makeTarget, TARGET_LANE } from '../pvp/targets.js';
import { makeAvatar, makeCharacter, AvatarModels } from '../player/avatar.js';
import { ELEMENTS } from '../player/elements.js';
import { THEMES, allies } from '../player/themes.js';
import { charOfSlot, charById } from '../player/characters.js';
import { titleName } from '../pvp/progress.js';
import { TeamColors } from '../pvp/teamcolors.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const PLAYER_SCALE = 1.12;
const RIM_BASE = 0.006, HULLS = new Map(); // gameplay 62: enemy rim thickness (m) and merged hull geometry per body shape
// gameplay 60: rebuild an avatar when its owner's level, title, look or veins change
const profKey = (s) => `${s.xl || 0}|${s.ti || ''}|${s.lk || ''}|${s.gv ? 1 : 0}|${s.tg || ''}|${AvatarModels.version}`; // + a character model finished decoding
import { Pvp } from '../pvp/pvp.js';
import { Lobby } from './lobby.js';

const qs = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
const SEND_EVERY = 1 / 15;
// spawn-protection bubble: one geometry + material for the session (never disposed with a level)
const BUBBLE = {
  g: null, m: null,
  geo() { if (!this.g) { this.g = new THREE.SphereGeometry(1.05, 18, 12); this.g.scale(0.75, 1.15, 0.75); this.g.userData.shared = true; } return this.g; },
  mat() { if (!this.m) { this.m = new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.16, depthWrite: false, fog: false }); this.m.userData.shared = true; } return this.m; },
};
const KEY_EVERY = 1; // s between full state keyframes

export const Net = {
  active: false, ready: false, started: false, played: false, id: 0, slot: 2, name: '', room: '', pub: false, run: 0,
  min: 3, max: 5, roster: [], peers: new Map(), error: null,
  sendT: 0, reviveHold: 0, ws: null, online: false, uid: 0,

  init() {
    const room = qs.get('room'), quick = qs.has('quick'), create = qs.has('create'), pvp = qs.get('pvp');
    Lobby.init(this);
    // say hello only to a Slinger server: the page it served is marked (window.SLINGER_SERVER), or ?server= names one
    if (!room && !quick && !create) { if (qs.get('online') !== '0' && (typeof window !== 'undefined' && window.SLINGER_SERVER || qs.get('server'))) this.hello(); else Lobby.setOnline(false); return; }
    this.join({ room, quick, create, name: qs.get('name'), pvp, map: qs.get('map') }); // ?pvp=1v1|3v3|5v5 joins a PvP match room
  },
  // where the Slinger server is: ?server=ws://host:port/ws, or the host that served this page
  serverUrl() {
    let url = qs.get('server');
    if (!url && typeof location !== 'undefined' && /^https?:/.test(location.protocol)) url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    return url || null;
  },
  // leave the room (PvP "Leave" on the match screen). Gameplay 58: the socket stays open (still online for the queue);
  // { close: true } hangs up as before, { silent: true } only forgets the room locally (the server already moved me)
  leave(o = {}) {
    const open = this.ws && this.ws.readyState <= 1;
    if (open && !o.close && this.online) { if (!o.silent && this.room) this.sendWs({ t: 'leaveRoom' }); }
    else { if (this.ws) { this.ws.onclose = null; this.ws.close(); } this.ws = null; this.online = false; Lobby.setOnline(false); }
    this.resetRoom();
  },
  resetRoom() {
    for (const id of [...this.peers.keys()]) this.dropPeer(id);
    this.active = false; this.ready = false; this.started = false; this.room = null; this.pvp = null; this.team = null; this.roster = []; this.rules = null;
    if (this.uid) this.id = this.uid;
  },
  // gameplay 58: connect without a room (menu, queue, parties). ?party=CODE in the link joins that party.
  hello() {
    const url = this.serverUrl(); if (!url) { Lobby.setOnline(false); return false; }
    if (this.ws && this.ws.readyState <= 1) return true;
    this.joinMsg = { t: 'hello', name: this.savedName(), key: this.tabKey(), party: qs.get('party') || this.partyCode || null };
    this.connect(url);
    return true;
  },
  // join without reloading: { room: 'ABCD' } | { quick: true } | { create: true }, optional name
  join(o = {}) {
    const url = this.serverUrl();
    if (!url) { this.error = 'Online play needs the Slinger server.'; return false; }
    const reuse = this.online && this.ws && this.ws.readyState === 1; // gameplay 58: already said hello, join over the same socket
    if (!reuse && this.ws) { this.ws.onclose = null; this.ws.close(); }
    for (const id of [...this.peers.keys()]) this.dropPeer(id);
    let name = o.name || this.savedName();
    try { if (o.name) localStorage.setItem('netName', o.name); } catch {}
    Object.assign(this, { active: true, ready: false, started: false, played: false, error: null, roster: [], room: (o.room || '').toUpperCase(), name });
    this.joinMsg = { t: 'join', room: this.room, quick: !!o.quick && !o.room, create: !!o.create && !o.room, name, key: this.tabKey(), auto: !!o.auto, pvp: o.pvp || o.mode || (o.room || o.create ? null : '3v3'), map: o.map || null }; // a code join takes the room's own mode; create with no mode = auto room (gameplay 58)
    if (reuse) this.sendWs(this.joinMsg); else this.connect(url);
    return true;
  },
  savedName() {
    try { const n = localStorage.getItem('netName'); if (n) return n; } catch {}
    const n = 'Player' + Math.floor(100 + Math.random() * 900);
    try { localStorage.setItem('netName', n); } catch {} // keep it, so a reload rejoins under the same name
    return n;
  },
  // gameplay 47: this tab's seat key (survives a reload of the same tab, not a new tab), so a dropped tab gets its seat back
  tabKey() {
    try { let k = sessionStorage.getItem('netKey'); if (!k) sessionStorage.setItem('netKey', k = Math.random().toString(36).slice(2, 14)); return k; } catch { return ''; }
  },
  // teammates whose connection dropped mid-run, with seconds left to come back: [{ id, name, char, secs }]
  // (UI: a "Sable reconnecting… 0:45" banner; the squad never stalls on them meanwhile)
  awayList() {
    const now = Date.now(), out = [];
    for (const p of this.roster) if (p.awayUntil && p.id !== this.id) out.push({ id: p.id, name: p.name, char: charOfSlot(p.slot).name, secs: Math.max(0, Math.ceil((p.awayUntil - now) / 1000)) });
    return out;
  },
  // I've heard from every connected teammate (their first keyframe), so votes like hostId() are safe to take
  peersKnown() { return this.roster.every((r) => r.id === this.id || r.awayUntil || this.peers.has(r.id)); },
  isAway(id) { const r = this.roster.find((p) => p.id === id); return !!r?.awayUntil; },
  // a link friends can open to land in this room
  inviteLink() {
    if (!this.room || typeof location === 'undefined') return '';
    const srv = qs.get('server');
    const base = /^https?:/.test(location.protocol) ? location.origin + location.pathname : location.href.split('?')[0];
    return `${base}?room=${this.room}${srv ? '&server=' + encodeURIComponent(srv) : ''}`;
  },
  copyInvite() {
    const link = this.inviteLink(); if (!link) return false;
    navigator.clipboard?.writeText(link).then(() => G.hud?.toast('Invite link copied'), () => G.hud?.toast(link));
    return true;
  },
  // names of everyone in the room, me first
  names() { const me = this.roster.find((p) => p.id === this.id); return [me, ...this.roster.filter((p) => p !== me)].filter(Boolean).map((p) => p.name); },
  // the run is over (or a new one is starting): stay with this group and queue the next run together
  again() {
    if (!this.active || !this.played) return;
    this.started = false; this.played = false;
    this.send({ t: 'again' });
  },
  connect(url) {
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify(this.joinMsg || { t: 'join', room: this.room, name: this.name }));
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } this.onMessage(m); };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      const wasOnline = this.online, inRoom = !!this.room && !this.local;
      this.ready = false; this.online = false; this.ws = null; Lobby.setOnline(false);
      if (inRoom || !wasOnline) { if (!this.error) this.error = 'Disconnected from the Slinger server.'; if (inRoom || this.joinMsg?.t !== 'hello') G.hud?.toast(this.error); }
      // gameplay 58: a menu/queue socket comes back by itself (the server keeps a match seat for 60 s; hello finds it)
      if (this.joinMsg?.t === 'hello' || wasOnline) Lobby.retry();
    };
    ws.onerror = () => { this.error = 'Could not reach the Slinger server.'; };
  },
  send(m) { if (this.local) { this.local.recv(m); return; } this.sendWs(m); }, // local = practice range (src/pvp/range.js)
  sendWs(m) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); }, // the real server, even while the range runs
  // seconds since the server started this run (null until the clock offset is known)
  sinceStart() { return this.startAt && this.clockOff != null ? (Date.now() + this.clockOff - this.startAt) / 1000 : null; },
  // how many players are in the room (me included)
  count() { return this.roster.length || (this.ready ? 1 : 0); },
  onMessage(m) {
    if (Lobby.onMessage(m)) return; // gameplay 58: hi / lobby / qinfo / qup / party
    // a match found while practising: the range steps aside (the socket is the real one)
    if ((m.t === 'welcome' || m.t === 'start') && this.local && !m.local) { this.local.stop({ keepNet: true }); G.game?.quitToMenu?.(); }
    if (m.t === 'welcome') {
      this.online = true; this.uid = m.id; Lobby.setOnline(true);
      this.active = true; this.error = null; this.joinMsg = { t: 'hello', name: this.name || this.savedName(), key: this.tabKey() };
      this.lastSent = null; this.id = m.id; this.slot = m.slot; this.room = m.room; this.pub = !!m.pub; this.pvp = m.pvp || null; this.team = m.team || null; this.ready = true;
      if (m.rejoin) this.onRejoin(m.rejoin);
    }
    else if (m.t === 'room') {
      const before = this.roster.length, old = this.roster;
      const label = (p) => (this.pvp ? p.name : `${charOfSlot(p.slot).name} (${p.name})`);
      for (const p of m.players) {
        const o = old.find((q) => q.id === p.id);
        p.awayUntil = p.away ? (o?.awayUntil && o.away ? o.awayUntil : Date.now() + p.away * 1000) : 0;
        if (this.ready && o && p.id !== this.id) {
          if (p.away && !o.away) G.hud?.toast(`${label(p)} lost connection. Holding their place for ${p.away}s`);
          else if (!p.away && o.away) {
            G.hud?.toast(`${label(p)} is back`);
          }
        }
      }
      for (const o of old) if (o.away && o.id !== this.id && !m.players.some((p) => p.id === o.id)) G.hud?.toast(`${label(o)} didn't make it back`);
      this.roster = m.players; this.min = m.min; this.max = m.max; this.run = m.run;
      if (this.ready && m.players.length > before && before) G.hud?.toast(`${m.players[m.players.length - 1].name} joined (${m.players.length}/${m.max})`);
      for (const id of [...this.peers.keys()]) if (!m.players.some((p) => p.id === id)) this.dropPeer(id);
    } else if (m.t === 'start') {
      this.started = true; this.run = m.run; this.startAt = m.at || null;
      // gameplay 58: the server sets teams at the start (auto-balance), and may change the mode (rotation rooms)
      if (m.pvp) this.pvp = m.pvp;
      if (m.teams && m.teams[this.id] !== undefined) this.team = m.teams[this.id];
      this.rules = m.rules || null; this.bench = m.bench || [];
      G.lobby = null;
      if (!m.rematch) G.hud?.toast(this.bench.includes(this.id) ? 'Match found. You sit out round 1 and rotate in next.' : 'Match found. Pick your role!');
      Pvp.begin(this, m.map);
    }
    else if (m.t === 'pvp') Pvp.onState(m.s);
    else if (m.t === 'pvh') Pvp.onHit(m);
    else if (m.t === 'pvspawn') Pvp.onSpawn(m);
    else if (m.t === 'pvfx') Pvp.onFx(m);
    else if (m.t === 'pvhp') Pvp.onHp(m);
    else if (m.t === 'pvslow') Pvp.onSlow(m);
    else if (m.t === 'pvturn') Pvp.onTurn(m);
    else if (m.t === 'pvfix') Pvp.onFix(m);
    else if (m.t === 'pvpull') Pvp.onPull(m);
    else if (m.t === 'pvknock') Pvp.onKnock(m);
    else if (m.t === 'pvtrap') Pvp.onTrap(m);
    else if (m.t === 'pvstun') Pvp.onStun(m);
    else if (m.t === 'pvbench') Pvp.onBench(m.on);
    else if (m.t === 'pvrecap') Pvp.onRecap(m);
    else if (m.t === 'pvsum') Pvp.onSum(m);
    else if (m.t === 'error') { this.error = m.msg; G.hud?.toast(m.msg); }
    else if (m.t === 'snap') {
      // server clock offset (best = smallest network delay seen), used to keep shared cinematics on one timeline
      if (m.at) { const off = m.at - Date.now(); this.clockOff = this.clockOff == null ? off : Math.max(off, this.clockOff - 2); }
      const st = m.at || m.st || (Date.now() + (this.clockOff || 0)); // gameplay 65b: server time of this snap
      for (const p of m.players) if (p.id !== this.id) this.peerState(p, st); }
  },
  // gameplay 47: the server gave me my seat back mid-match: back into the arena (the server re-sends the match state and my body)
  onRejoin(r) {
    this.started = true; this.run = r.run; this.startAt = r.at || null; this.played = false;
    G.hud?.toast('Reconnected. Back into the match…');
    Pvp.begin(this, r.map);
  },
  peerState(p, st) {
    let peer = this.peers.get(p.id);
    if (!peer) {
      if (!p.k) return; // first sight of a teammate needs a keyframe (at most 1 s away)
      peer = { id: p.id, name: p.name, slot: p.slot, s: p.s, x: p.s.x, y: p.s.y, z: p.s.z, yaw: p.s.yaw, avatar: null, avatarTheme: null };
      peer.proxy = this.makeProxy(peer);
      this.peers.set(p.id, peer);
    }
    // snaps carry deltas (gameplay 45); keyframes carry everything, including name and slot
    peer.s = p.k ? p.s : Object.assign(peer.s, p.s); if (p.name != null) peer.name = p.name; if (p.slot != null) peer.slot = p.slot;
    // gameplay 65b: timestamped samples for the interpolation buffer (only snaps that moved them, or keyframes)
    if (st && (p.k || p.s.x != null || p.s.z != null || p.s.y != null || p.s.yaw != null)) {
      const b = peer.buf || (peer.buf = []), s = peer.s, last = b[b.length - 1];
      const t = st - (p.r || 0); // the server's own history time for this position
      if (!last || t > last.t) { b.push({ t, x: s.x, y: s.y, z: s.z, yaw: s.yaw }); while (b.length > 2 && b[1].t < t - 1000) b.shift(); }
    }
  },
  makeProxy(peer) {
    return {
      id: peer.id,
      get name() { return peer.name; },
      get theme() { return peer.s.theme; },
      get ready() { return !!peer.s.bound && peer.s.lvl === G.level?.id; },
      get downed() { return !!peer.s.downed; },
      get health() { return peer.s.hp; },
      get maxHealth() { return peer.s.max; },
      get bleed() { return peer.s.bleed || 0; },
      get shieldV() { return peer.s.sh || 0; },
      pos: { get x() { return peer.x; }, get y() { return peer.y; }, get z() { return peer.z; } },
      heal() {}, shield() {}, revive() {}, // PvP: team skills are tested on the server (src/pvp/pvp.js)
    };
  },
  dropPeer(id) {
    const peer = this.peers.get(id); if (!peer) return;
    peer.avatar?.parent?.remove(peer.avatar);
    this.peers.delete(id);
  },

  // called every frame by the director
  update(dt) {
    if (!this.active) return;
    // teammates in this arena become allies for the team skills
    const list = allies(); list.length = 0;
    for (const peer of this.peers.values()) if (peer.s.lvl === G.level?.id && !this.isAway(peer.id)) list.push(peer.proxy);
    // send my state
    this.sendT -= dt;
    if (this.ready && this.sendT <= 0 && G.player) {
      this.sendT = SEND_EVERY;
      const P = G.player;
      this.sendState({
        x: +P.pos.x.toFixed(2), y: +P.pos.y.toFixed(2), z: +P.pos.z.toFixed(2), yaw: +P.yaw.toFixed(3),
        theme: G.spells?.theme?.id || null, bound: !!(G.spells?.bound && G.spells?.theme),
        hp: Math.round(P.health), max: P.maxHealth, downed: !!P.downed, alive: !!P.alive,
        bleed: P.downed ? Math.ceil(P.bleed) : 0, sh: Math.round(P.shield || 0),
        lvl: G.level?.id || null, bench: !!G.pvp?.benched, cr: P.crouching ? 1 : 0,
        ...(G.locker?.netProfile() || {}), // gameplay 60: XP level, title, avatar look, gold veins
      }, dt);
    }
    this.updateAvatars(dt);
  },
  // gameplay 45: send only the fields that changed since the last message, plus a full keyframe every second
  // (the server merges them into my state and relays the same deltas). An idle player sends nothing between keyframes.
  sendState(s, dt) {
    this.keyT = (this.keyT ?? 0) - SEND_EVERY;
    let out = s;
    if (this.lastSent && this.keyT > 0) {
      out = null;
      for (const k in s) { const v = s[k], o = this.lastSent[k]; if (v !== o && (typeof v !== 'object' || v === null || o == null || v.join?.() !== o.join?.())) (out ??= {})[k] = v; }
      if (!out) return;
    } else this.keyT = KEY_EVERY;
    this.lastSent = s;
    this.send({ t: 'state', s: out });
  },
  // gameplay 65b: draw remote players INTERP_MS behind the server clock, between the two stamped snaps around that time
  // (was an exponential chase of the newest snap: lag varied with frame rate and jitter, so the drawn body and the
  // server's rewound hitbox drifted apart). Past the newest snap it extrapolates up to EXTRAP_MS, then holds.
  // Pvp.viewTime() sends shots stamped with the same time, so the server rewinds to exactly what was drawn.
  INTERP_MS: 100, EXTRAP_MS: 80,
  interp(peer) {
    const b = peer.buf; if (!b || !b.length || this.clockOff == null) return false;
    const rt = Date.now() + this.clockOff - this.INTERP_MS;
    let a = null, c = null;
    for (let i = b.length - 1; i >= 0; i--) if (b[i].t <= rt) { a = b[i]; c = b[i + 1] || null; break; }
    let x, y, z, yaw;
    if (!a) ({ x, y, z, yaw } = b[0]);
    else if (c) {
      const k = (rt - a.t) / Math.max(1, c.t - a.t);
      if (Math.hypot(c.x - a.x, c.z - a.z) > 6) ({ x, y, z, yaw } = k < 0.5 ? a : c); // a respawn or a fix: jump, don't slide
      else { x = a.x + (c.x - a.x) * k; y = a.y + (c.y - a.y) * k; z = a.z + (c.z - a.z) * k; let d = c.yaw - a.yaw; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; yaw = a.yaw + d * k; }
    } else {
      // newest snap is older than the render time: carry on along the last motion for a moment
      const p = b[b.length - 2], e = Math.min(this.EXTRAP_MS, rt - a.t);
      if (p && a.t > p.t && Math.hypot(a.x - p.x, a.z - p.z) < 6 && a.t - p.t < 300) { const k = e / (a.t - p.t); x = a.x + (a.x - p.x) * k; y = a.y; z = a.z + (a.z - p.z) * k; yaw = a.yaw; }
      else ({ x, y, z, yaw } = a);
    }
    if (x == null || Number.isNaN(x)) return false;
    peer.x = x; peer.y = y ?? peer.y; peer.z = z; if (yaw != null) peer.yaw = yaw;
    return true;
  },
  updateAvatars(dt) {
    TeamColors.sync();
    const k = Math.min(1, dt * 12);
    for (const peer of this.peers.values()) {
      const s = peer.s;
      if (!this.interp(peer)) { // no stamped samples yet (offline mock / range): the old exponential chase
        peer.x += (s.x - peer.x) * k; peer.y += (s.y - peer.y) * k; peer.z += (s.z - peer.z) * k;
        let dy = s.yaw - peer.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        peer.yaw += dy * k;
      }
      const show = s.lvl === G.level?.id && G.levelRoot && !this.isAway(peer.id) && !s.bench; // a dropped teammate fades out until they're back; benched players aren't in the arena
      // gameplay 58: teams can change between rounds (rotation), so rebuild when friend/foe no longer matches
      const row = G.pvp?.on ? G.pvp.players.find((p) => p.id === peer.id) : null, foeNow = row ? row.team !== G.pvp.myTeam : peer.foe;
      if (show && (!peer.avatar || peer.avatarTheme !== s.theme || foeNow !== peer.foe || peer.avatarProf !== profKey(s))) this.buildAvatar(peer);
      if (!peer.avatar) continue;
      if (show && peer.avatar.parent !== G.levelRoot) G.levelRoot.add(peer.avatar);
      peer.avatar.visible = !!show;
      if (!show) continue;
      const a = peer.avatar;
      a.position.set(peer.x, peer.y, peer.z);
      stepWalk(a, peer.x, peer.z, dt, s.alive !== false && !s.downed);
      a.rotation.y = peer.yaw + Math.PI; // the sleeper model faces +z, the player looks along -z
      // downed teammates lie on the floor
      a.rotation.x = s.downed || !s.alive ? -Math.PI / 2 : 0;
      if (!s.tg) { const ty = PLAYER_SCALE * (s.cr ? 0.72 : 1); a.scale.y += (ty - a.scale.y) * Math.min(1, dt * 14); } // crouched pose: squashed body (same for everyone)
      if (peer.foe) {
        // Life bar over an enemy I just hit (about 1 s). Depth-tested, so it is hidden behind walls like the body: no wall-hack.
        const hb = a.getObjectByName('hpbar');
        if (hb) {
          const on = performance.now() < (peer.hitUntil || 0);
          hb.visible = on;
          if (on) { const f = Math.max(0, Math.min(1, (peer.hitHp ?? 1) / (G.pvp?.hpMax || 100))), fill = hb.children[1]; fill.scale.x = Math.max(0.001, 1.2 * f); fill.position.x = -0.6 + 0.6 * f; }
        }
        const rim = a.getObjectByName('rim'), seen = !!G.pvp?.revealed?.includes(peer.id);
        // keep the rim a few pixels thick at range: grow the hull with camera distance
        if (rim && G.camera) {
          const d = Math.hypot(peer.x - G.camera.position.x, peer.z - G.camera.position.z), k = 1 + Math.min(0.6, Math.max(0, d - 6) * 0.025);
          if (Math.abs(k - (rim.userData.k || 1)) > 0.01) { rim.userData.k = k; rim.userData.u.value = RIM_BASE + (k - 1) * 0.04; }
          // #42: past ~8 m the body itself glows faintly in the outline colour, so a dark figure on a dark wall still reads at 25 m
          const f = Math.min(1, Math.max(0, (d - 8) / 20)) * 0.12;
          if (Math.abs(f - (rim.userData.f ?? -1)) > 0.02) { rim.userData.f = f; for (const m of rim.userData.body) m.emissive.copy(rim.userData.col).multiplyScalar(f).add(m.userData.e0); }
        }
        if (rim && rim.userData.tc !== TeamColors.version) { rim.userData.tc = TeamColors.version; rim.userData.col.set(TeamColors.foeHex(G.level?.env?.foeOutline)); rim.userData.mat.color.copy(rim.userData.col).multiplyScalar(1.4); rim.userData.f = -1; } // Settings changed
        if (rim) rim.visible = !G.pvp?.spec?.on; // gameplay 61: no enemy outlines while spectating (no info leaks)
        if (rim && rim.userData.seen !== seen) { const m = rim.userData.mat; m.depthTest = !seen; m.side = seen ? THREE.FrontSide : THREE.BackSide; m.opacity = seen ? 0.7 : 0.55; m.needsUpdate = true; rim.renderOrder = seen ? 40 : 5; rim.userData.seen = seen; }
      }
      a.position.y = peer.y + (s.downed || !s.alive ? 0.25 : 0);
      // gameplay 59: a faint bubble while spawn-protected
      const prot = !!row?.prot && s.alive !== false;
      if (prot && !a.userData.bubble) { const b = new THREE.Mesh(BUBBLE.geo(), BUBBLE.mat()); b.position.y = 1.0; b.renderOrder = 6; a.add(b); a.userData.bubble = b; }
      if (a.userData.bubble) a.userData.bubble.visible = prot;
    }
  },
  // red inverted-hull rim around an enemy; drawn through walls while a Static Beacon reveals them
  outline(body) {
    const col = new THREE.Color(TeamColors.foeHex(G.level?.env?.foeOutline)); // gameplay 63: colour-blind team colours
    const mat = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.4), side: THREE.BackSide, transparent: true, opacity: 0.55, fog: false });
    // the foe's own materials, cloned so teammates' shared materials never get the glow
    const own = new Map();
    body.traverse((m) => { if (m.isMesh && m.material?.isMeshStandardMaterial) { let c = own.get(m.material); if (!c) { c = m.material.clone(); c.userData.e0 = c.emissive.clone(); own.set(m.material, c); } m.material = c; } });
    // gameplay 62: one hull mesh (was one per body part), pushed out along the normals in the vertex shader; the
    // thickness grows with distance (uThick) instead of scaling every part
    const u = { value: RIM_BASE };
    mat.onBeforeCompile = (sh) => { sh.uniforms.uThick = u; sh.vertexShader = 'uniform float uThick;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize(normal) * uThick;'); };
    mat.customProgramCacheKey = () => 'foeRim';
    const parts = []; body.traverse((m) => { if (m.isMesh) parts.push(m); });
    const key = parts.map((m) => m.geometry.uuid).join('|');
    let hg = HULLS.get(key);
    if (!hg) { body.updateMatrixWorld(true); hg = mergeGeometries(parts.map((m) => m.geometry.clone().applyMatrix4(m.matrixWorld))); hg.userData.shared = true; HULLS.set(key, hg); }
    const hull = new THREE.Mesh(hg, mat); hull.name = 'rim'; hull.renderOrder = 5;
    hull.userData.mat = mat; hull.userData.col = col; hull.userData.tc = TeamColors.version; hull.userData.body = [...own.values()]; hull.userData.u = u;
    return hull;
  },
  buildAvatar(peer) {
    peer.avatar?.parent?.remove(peer.avatar);
    const el = ELEMENTS[THEMES[peer.s.theme]?.element] || null;
    const g = new THREE.Group();
    if (!peer.s.tg) g.scale.setScalar(PLAYER_SCALE); // players are drawn a little bigger so they read against the outline; the server's hitboxes use the same factor
    // gameplay 60: the avatar look they picked in the Locker (else their room slot's character); gold veins at level 40
    const ch = charById(peer.s.lk) || charOfSlot(peer.slot), look = ch.look || {};
    // the character model (tools/blender/characters.py); the old procedural body until it has decoded
    const body = peer.s.tg ? makeTarget(TARGET_LANE[peer.s.tg]) : makeCharacter(ch.id, { gold: !!peer.s.gv }) || makeAvatar({ suit: look.suit ?? 0x30343c, hair: look.hair ?? 0x1a1410, longHair: !!look.longHair, accent: peer.s.gv ? [3, 1.9, 0.4] : el ? el.hdr.map((v) => v * 0.4) : [1.2, 1.2, 1.4] });
    body.rotation.order = 'YXZ';
    g.add(body);
    // name tag, tinted by role
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const x = c.getContext('2d');
    x.font = 'bold 24px Rajdhani, sans-serif'; x.textAlign = 'center';
    x.fillStyle = 'rgba(8,10,14,0.55)'; x.fillRect(0, 8, 256, 48);
    // PvP: no name tags on the other team; teammates' tags are blue, enemies get a red rim (Valorant-style)
    const foe = G.pvp?.on && G.pvp.players.find((p) => p.id === peer.id)?.team !== G.pvp.myTeam;
    x.fillStyle = G.pvp?.on ? TeamColors.allyCss() : el ? el.css : '#e8dcc0';
    const lv = peer.s.xl > 0 ? `${Math.min(40, peer.s.xl | 0)} · ` : '', ttl = titleName(peer.s.ti);
    if (!foe && G.pvp?.on && ttl) { x.font = '600 16px Rajdhani, sans-serif'; x.fillStyle = peer.s.ti === 'slinger' ? '#ffd27a' : '#c8d4e0'; x.fillText(ttl, 128, 52); x.font = 'bold 24px Rajdhani, sans-serif'; x.fillStyle = TeamColors.allyCss(); }
    if (!foe) x.fillText(G.pvp?.on ? `${lv}${peer.name}${peer.s.theme ? ' · ' + THEMES[peer.s.theme].name : ''}` : `${charOfSlot(peer.slot).name} (${peer.name})${peer.s.theme ? ' · ' + THEMES[peer.s.theme].name : ''}`, 128, G.pvp?.on && ttl ? 30 : 42);
    if (foe) {
      g.add(this.outline(body));
      const mk = (c, w, o) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: c, transparent: true, opacity: o, depthWrite: false })); s.scale.set(w, 0.09, 1); return s; };
      const bar = new THREE.Group(); bar.name = 'hpbar'; bar.position.y = 2.15; bar.visible = false;
      const bg = mk(0x120808, 1.28, 0.8), fill = mk(0xe03a2a, 1.2, 1); fill.renderOrder = 31; bg.renderOrder = 30;
      bar.add(bg, fill); g.add(bar);
    }
    peer.foe = !!foe;
    g.userData.walkVec = new THREE.Vector3();
    rigWalk(g, g.getObjectByName('rim')?.userData.body);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
    tag.scale.set(1.6, 0.4, 1); tag.position.y = 2.15; tag.renderOrder = 30;
    if (!peer.s.tg && !foe) g.add(tag); // enemies get no tag: an empty dark plate drawn on top would show their position through walls
    // range targets carry no name tag
    peer.avatar = g; peer.avatarTheme = peer.s.theme; peer.avatarProf = profKey(peer.s);
    G.levelRoot.add(g);
  },
};
Net.init();
G.net = Net;
