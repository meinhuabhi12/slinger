// Voice-overs: a PvP announcer and one kill bark per character. Clips are tiny mp3s embedded in vo-data.js (base64),
// decoded on first use. Announcer lines never overlap (a new one cuts the old). G.settings.voice 0..1 scales the volume.
import { G } from '../game/ctx.js';
import { VO } from './vo-data.js';
import { charOfSlot } from '../player/characters.js';

const buf = {}, pending = {};
let cur = null, lastBark = -99;

function load(name) {
  const A = G.audio; if (!A?.ctx || !VO[name]) return Promise.resolve(null);
  if (buf[name]) return Promise.resolve(buf[name]);
  if (!pending[name]) {
    const bin = atob(VO[name]), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    pending[name] = A.ctx.decodeAudioData(u.buffer).then((b) => (buf[name] = b)).catch(() => null);
  }
  return pending[name];
}

export const Vo = {
  vol() { return Math.max(0, Math.min(1, +(G.settings?.voice ?? 1))); },
  say(name, gain = 1) {
    const A = G.audio, v = this.vol(); if (!A?.ctx || A.ctx.state !== 'running' || !VO[name] || v <= 0) return;
    load(name).then((b) => {
      if (!b) return;
      if (cur) { try { cur.stop(); } catch { /* already ended */ } }
      const s = A.ctx.createBufferSource(), g = A.ctx.createGain(); s.buffer = b; g.gain.value = gain * v;
      s.connect(g); g.connect(A.sfx || A.master); s.start(); cur = s; s.onended = () => { if (cur === s) cur = null; };
    });
  },
  // announcer cues
  phase(ph, pv) {
    if (ph === 'live') this.say(pv.round <= 1 ? 'match_start' : 'round_start', 0.9);
    else if (ph === 'round' && pv.roundWinner && pv.roundWinner !== 'draw') this.say(pv.roundWinner === pv.myTeam ? 'round_won' : 'round_lost', 0.9);
    else if (ph === 'match' && pv.winner) this.say(pv.winner === pv.myTeam ? 'victory' : 'defeat', 1);
  },
  serum() { this.say('serum', 0.9); },
  tree() { this.say('tree', 0.8); },
  // my own kill: the bark of the character I am (by room slot); at most one per 4 s
  kill() {
    const now = performance.now(); if (now - lastBark < 4000) return; lastBark = now;
    this.say(charOfSlot(G.net?.slot ?? 0).id, 0.9);
  },
  reset() { lastBark = -99; },
};
