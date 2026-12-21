// Offline bot match: 1v1 / 3v3 / 5v5 against bots with no server (Vercel page, no laptop, no Wi-Fi).
// Like the practice range (range.js) it runs the REAL server code in the page: server/pvp.js Match (all rules, hit tests,
// rounds, Last Dose) and server/bots.js (the bots), behind a local stand-in for the socket. Net.local = this, so everything
// the client sends goes to recv(), and everything the Match sends comes back through Net.onMessage as if from a server.
// Entry: G.game.enterBotMatch(mode)   Exit: the match card's Leave (G.pvp.onLeave) or LocalMatch.stop()
import './procshim.js'; // server/pvp.js and bots.js read process.env; give the browser an empty one before they load
import { Match, MAPS, mapsFor } from '../../server/pvp.js';
import Bots from '../../server/bots.js';
import { G } from '../game/ctx.js';
import { Pvp } from './pvp.js';
import { LastDose } from './lastdose.js';
import { Ring } from './ring.js';

const ME = 1, TICK_MS = 50;
const SIZE = { '1v1': 1, '3v3': 3, '5v5': 5 };

export const LocalMatch = {
  on: false, match: null, room: null, me: null, bots: [], timer: 0, q: [], run: 0, maps: [], mapIdx: 0, mode: '1v1', flushing: false, lastTick: 0, nextId: 100,

  // what the client sends (net.js send -> local.recv)
  recv(m) {
    const M = this.match, me = this.me; if (!M || !me || !m || typeof m.t !== 'string') return;
    if (m.t === 'state') { const merged = Object.assign({}, me.state, m.s); me.state = M.onState(me, merged); return; }
    if (['pick', 'shot', 'blast', 'skill', 'rematch', 'inject', 'drink', 'lance'].includes(m.t)) this.msg(me, m);
  },
  // the same path for the player and the bots
  msg(p, m) { this.match.onMsg(p, m); if (this.match.wantsRematch()) this.launch(); },
  act(p, m) { if (m.t === 'state') { const merged = Object.assign({}, p.state, m.s); p.state = this.match.onState(p, merged); } else if (this.match) this.msg(p, m); },
  // what the Match sends: queued, then handed to the client in a microtask (never re-entering the client mid-send)
  deliver(m) { this.q.push(m); if (!this.flushing) { this.flushing = true; queueMicrotask(() => { this.flushing = false; this.flush(); }); } },
  flush() { const q = this.q; this.q = []; for (const m of q) if (this.on) G.net.onMessage(m); },

  enter(mode = '3v3') {
    if (this.on) this.stop();
    if (!SIZE[mode]) mode = '3v3';
    const Net = G.net, n = SIZE[mode];
    if (Net.room) Net.leave();
    this.mode = mode; this.run = 0; this.q = [];
    const ws = { me: true };
    this.me = { id: ME, name: Net.savedName?.() || 'You', team: 'A', ws, slot: 0, state: {} };
    this.room = { code: 'BOTS', players: new Map([[ME, this.me]]), min: 2, max: n * 2 };
    this.bots = [];
    for (let i = 0; i < n * 2 - 1; i++) {
      const slot = i + 1, team = i < n - 1 ? 'A' : 'B'; // me + (n-1) bots on A, n bots on B
      const p = { id: this.nextId++, name: `Bot ${Bots.NAMES[slot % 5]}${slot >= 5 ? ' ' + (1 + (slot / 5 | 0)) : ''}`, isBot: true, team, ws: { bot: true }, slot, state: {}, ready: true, bench: false };
      this.room.players.set(p.id, p); this.bots.push(p);
    }
    this.io = {
      send: (w, m) => { if (w === ws) this.deliver(m); },
      broadcast: (room, m, except) => { if (except !== this.me) this.deliver(m); },
    };
    this.maps = mapsFor(mode).sort(() => Math.random() - 0.5); this.mapIdx = 0;
    this.on = true;
    Object.assign(Net, { active: true, ready: true, started: false, id: ME, room: 'BOTS', pvp: mode, team: 'A', local: this, error: null, clockOff: 0,
      roster: [...this.room.players.values()].map((p) => ({ id: p.id, name: p.name, slot: p.slot, bot: !!p.isBot, team: p.team })) });
    process.env.PVP_NO_MOVECHECK = '1'; // nobody to cheat against, and timers on a busy page can lag
    this.launch(false);
    this.timer = setInterval(() => this.tick(), TICK_MS);
    return true;
  },
  // start (or restart, for a rematch) the match on the next map
  launch(rematch = true) {
    const Net = G.net;
    if (rematch) this.mapIdx++;
    const map = this.maps[this.mapIdx % this.maps.length];
    this.run++;
    const teams = Object.fromEntries([...this.room.players.values()].map((p) => [p.id, p.team]));
    for (const p of this.room.players.values()) { p.rematch = false; if (p.isBot) p.bot = null; }
    this.match = new Match(this.room, this.mode, this.io, map, {});
    this.lastTick = 0;
    this.deliver({ t: 'start', run: this.run, at: Date.now(), pvp: this.mode, map, teams, bench: [], rules: null, local: true, rematch: rematch || undefined });
    this.flush();
    if (G.pvp) { G.pvp.onLeave = () => this.exit(); G.pvp.onQueue = null; } // set after Pvp.begin (the 'start' above) made G.pvp
    void Net;
  },
  exit() { this.stop(); G.game.quitToMenu(); },
  stop() {
    if (!this.on) return;
    this.on = false; clearInterval(this.timer); this.timer = 0; this.q = [];
    const Net = G.net; Net.local = null;
    Net.resetRoom(); // local fields only: a real socket is untouched
    G.pvp = null; LastDose.clear(); Ring.clear();
    G.spells?.clearSkills?.(); this.match = null; this.bots = [];
  },
  tick() {
    const M = this.match; if (!this.on || !M) return;
    const now = Date.now(), dt = Math.min(0.25, this.lastTick ? (now - this.lastTick) / 1000 : TICK_MS / 1000); this.lastTick = now;
    for (const b of this.bots) { try { Bots.step(M, b, (p, m) => this.act(p, m), now, dt); } catch (e) { console.error('bot', e); } }
    M.tick(now);
    // lvl: net.js only draws a peer while its lvl matches the loaded arena (without it the bots were invisible)
    // everyone else as ordinary peers (avatars, rims): full state every snap (a few dozen bytes each, in memory)
    G.net.onMessage({ t: 'snap', at: now, players: this.bots.filter((b) => b.state && b.state.x != null).map((b) => ({ id: b.id, k: 1, name: b.name, slot: b.slot, s: { ...b.state, hp: Math.round(b.pv?.hp ?? 100), max: M.hpMax, alive: !!b.pv?.alive, downed: false, lvl: G.level?.id || null }, r: 0 })) });
    this.flush();
  },
};

G.localMatch = LocalMatch;
