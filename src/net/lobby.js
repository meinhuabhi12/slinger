// Gameplay 58: matchmaking on the client. Builds what the UI draws (contract: ui/24-pvp-menus/PVP_UI_LOBBY.md):
//   G.lobbyApi  always there: { online, quick(), queue(mode), create(mode), join(code), rooms, inQueue, forming,
//               party, partyCreate(), partyJoin(code), partyLeave(), partyLink(), cancel() }
//   G.lobby     null outside a queue or room; else { state: 'queue'|'room'|'ready'|'starting', mode, private, room,
//               inviteUrl, queue: { inQueue, elapsed, estimate, forming }, size, minToStart, slots: [{ id, name, team,
//               ready, host, bench }], bench: [ids], me, host, readyCheck: { timeLeft, total }, countdown, settings,
//               nextMap, preview, upgrade: { from, to, added, at }, hooks cancel/leave/ready/vote/switchTeam/
//               start/setSettings (quick/queue/create/join are on G.lobbyApi) }
//   gameplay 61: teamPick (private room), switchTeam(t?) / moveTeam(id, t) (host), teamLocked; settings.teamLock,
//               settings.uneven (3v2 etc. instead of a bench; preview shows e.g. '3v2')
//   G.pvp.queue { inQueue, forming } while in a match (the queue count players in rooms see)
// Server side: server/index.js (hello / queue / unqueue / party / requeue / leaveRoom / ready / settings / start).
import { G } from '../game/ctx.js';

const MODE_KEY = { 'Duel rotation': 'duelrot' }; // server labels -> UI mode keys
const qs = () => new URLSearchParams(typeof location !== 'undefined' ? location.search : '');

export const Lobby = {
  net: null, retryT: 0, retryMs: 2000, party: null, rooms: [], inQueue: 0, forming: null, last: null, tickT: 0,

  init(net) {
    this.net = net;
    const L = this;
    G.lobbyApi = {
      online: false,
      get rooms() { return L.rooms; }, get inQueue() { return L.inQueue; }, get forming() { return L.forming; }, get party() { return L.party; },
      quick: () => this.quick(), botMatch: (mode) => this.botMatch(mode), queue: (mode) => this.queue(mode), create: (mode) => this.create(mode), join: (code) => this.join(code),
      cancel: () => this.cancel(),
      partyCreate: () => this.send({ t: 'party', op: 'create' }), partyJoin: (code) => this.send({ t: 'party', op: 'join', code }),
      partyLeave: () => this.send({ t: 'party', op: 'leave' }), partyLink: () => this.partyLink(),
    };
    G.lobby = null;
    if (typeof setInterval !== 'undefined') setInterval(() => this.tick(0.25), 250);
  },
  send(m) { this.net.sendWs(m); },
  setOnline(on) {
    if (G.lobbyApi) G.lobbyApi.online = !!on;
    if (!on) { G.lobby = null; this.inQueue = 0; this.forming = null; } else { this.retryMs = 2000; }
  },
  // the menu socket dropped (server restarted, wifi blip): try again, slower each time, up to every 20 s
  retry() {
    clearTimeout(this.retryT);
    this.retryT = setTimeout(() => { if (!this.net.online && !this.net.local) this.net.hello(); }, this.retryMs);
    this.retryMs = Math.min(20000, this.retryMs * 1.6);
  },
  // ---- actions ----
  ensure() { if (this.net.online) return true; this.net.hello(); G.hud?.toast('Connecting to the Slinger server…'); return false; },
  quick() {
    if (!this.ensure()) { this.after = () => this.quick(); return; }
    if (G.range) G.range.queued = true;
    this.send({ t: 'queue' });
  },
  // server-side bots in every other seat, the match starts at once (1v1 / 3v3 / 5v5)
  botMatch(mode) {
    if (!['1v1', '2v2', '3v3', '5v5'].includes(mode)) mode = '3v3';
    if (this.net.online) { this.send({ t: 'botmatch', mode }); return; }
    G.game?.enterBotMatch?.(mode); // no server: the match and the bots run in the page (src/pvp/localmatch.js)
  },
  // a fixed mode (title chips): a public room of that mode that starts when it is full
  queue(mode) {
    if (!mode || mode === 'quick' || mode === 'auto') return this.quick();
    if (!this.ensure()) { this.after = () => this.queue(mode); return; }
    this.net.join({ quick: true, pvp: mode === 'duelrot' ? '1v1' : mode });
  },
  // a private room; no mode = auto (the size table picks Duel / rotation / 2v2 / 3v3 / 5v5 when the host starts)
  create(mode) {
    if (!this.ensure()) { this.after = () => this.create(mode); return; }
    this.net.join({ create: true, auto: true, pvp: ['1v1', '2v2', '3v3', '5v5'].includes(mode) ? mode : null });
  },
  join(code) {
    code = String(code || '').trim().toUpperCase(); if (!code) return;
    if (!this.ensure()) { this.after = () => this.join(code); return; }
    this.net.join({ room: code });
  },
  cancel() {
    const L = G.lobby;
    if (L?.state === 'queue') this.send({ t: 'unqueue' });
    else if (L) this.net.leave();
    if (G.range) G.range.queued = false;
  },
  partyLink() {
    const p = this.party; if (!p || typeof location === 'undefined') return '';
    const srv = qs().get('server'), base = /^https?:/.test(location.protocol) ? location.origin + location.pathname : location.href.split('?')[0];
    return `${base}?party=${p.code}${srv ? '&server=' + encodeURIComponent(srv) : ''}`;
  },
  // ---- server messages (true = handled here) ----
  onMessage(m) {
    switch (m.t) {
      case 'hi': {
        const N = this.net;
        N.online = true; N.uid = m.id; if (!N.room) N.id = m.id; N.error = null; this.setOnline(true);
        N.joinMsg = { t: 'hello', name: m.name, key: N.tabKey() };
        const f = this.after; this.after = null; f?.();
        return true;
      }
      case 'lobby': this.onLobby(m.l); return true;
      case 'qinfo':
        this.inQueue = m.n; this.forming = m.forming; this.rooms = m.rooms || [];
        if (G.pvp) G.pvp.queue = { inQueue: m.n, forming: m.forming?.mode || null };
        if (G.lobby?.queue) { G.lobby.queue.inQueue = m.n; }
        return true;
      case 'qup': {
        // the forming match grew (more players arrived): "Upgraded to 3v3, 2 more found"
        const to = MODE_KEY[m.to] ? 'Duel rotation' : m.to;
        if (G.lobby) G.lobby.upgrade = { from: m.from, to: m.to, added: m.added, at: performance.now() };
        G.hud?.toast(`Upgraded to ${to}, ${m.added} more found`);
        return true;
      }
      case 'party':
        this.party = m.p ? { ...m.p, link: '' } : null;
        if (this.party) { this.party.link = this.partyLink(); this.net.partyCode = this.party.code; } else this.net.partyCode = null;
        return true;
    }
    return false;
  },
  onLobby(l) {
    const N = this.net;
    if (!l) { G.lobby = null; return; }
    if (l.state !== 'queue' && G.range) { G.range.queued = false; }
    if (l.state === 'queue' && G.range) G.range.queued = true;
    const prev = G.lobby;
    const mode = MODE_KEY[l.mode] || l.mode;
    const L = {
      ...l, mode,
      inviteUrl: l.room ? N.inviteLink?.() || '' : '',
      bench: (l.slots || []).filter((s) => s.bench).map((s) => s.id),
      maps: null, // no map vote (the host picks a map in settings, or the room rotates)
      upgrade: prev?.upgrade || null,
      // (quick / queue / create / join live on G.lobbyApi: G.lobby.queue is the queue's data)
      cancel: () => this.cancel(), leave: () => { this.cancel(); },
      ready: (on = true) => this.send({ t: 'ready', on: on !== false }),
      vote: () => {},
      // gameplay 61: private rooms (l.teamPick): pick a side ('A'|'B', no argument = the other one, null = no preference);
      // the host can move anyone (moveTeam) and lock the sides (setSettings({ teamLock })); else teams auto-balance
      switchTeam: l.teamPick ? (t) => { const mine = (l.slots || []).find((x) => x.id === l.me)?.team; this.send({ t: 'team', team: t !== undefined ? t : mine === 'A' ? 'B' : 'A' }); } : null,
      moveTeam: l.teamPick && l.host === l.me ? (id, t) => this.send({ t: 'team', id, team: t }) : null,
      teamLocked: !!(l.settings?.teamLock && l.host !== l.me),
      addBot: l.auto && l.private && l.host === l.me ? (team) => this.send({ t: 'addbot', team: team || null }) : null,
      removeBot: l.auto && l.private && l.host === l.me ? (id) => this.send({ t: 'rmbot', id }) : null,
      start: l.auto && l.host === l.me ? () => this.send({ t: 'start' }) : null,
      setSettings: (o) => {
        const s = { ...o };
        if (s.rounds != null) s.rounds = Math.round(+s.rounds);
        if (s.karmaSpeed != null) s.karmaSpeed = +s.karmaSpeed;
        this.send({ t: 'settings', s });
      },
    };
    if (l.room) { N.room = l.room; }
    G.lobby = L;
  },
  // count the timers down between server pushes, so the UI's numbers move smoothly
  tick(dt) {
    const L = G.lobby; if (!L) return;
    if (L.state === 'queue' && L.queue) { L.queue.elapsed = +(L.queue.elapsed + dt).toFixed(2); if (L.queue.estimate) L.queue.estimate = Math.max(0, L.queue.estimate - dt); }
    if (L.readyCheck) L.readyCheck.timeLeft = Math.max(0, L.readyCheck.timeLeft - dt);
    if (L.countdown != null) L.countdown = Math.max(0, L.countdown - dt);
  },
};
