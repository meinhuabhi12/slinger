// gameplay 65: PvP audio cues. All synth (engine/audio.js), a handful of nodes per sound.
// - Footsteps of every other player at their position: sprint loud (heard ~25 m), run normal, walk (hold C) quiet.
//   Scaled live by G.settings.footsteps (0..1, Settings slider from UI 36). Through a wall they are muffled, not mute.
// - Cast tells: an element timbre on every enemy or ally RMB blast / Q / F, heard ~25-30 m (see Pvp.onFx).
// - Serum inject and Tree capture cues both teams hear (Last Dose).
// - Low Life heartbeat for yourself (below 35% Life; the Mana Deviation heartbeat from 80 Mana Deviation takes over when faster).
import { G } from '../game/ctx.js';
import { Vo } from './vo.js';

const TIER = [ // speed m/s -> stride m, volume, pitch, audible range m
  { v: 7.6, stride: 2.7, vol: 1.0, p: 1.0, maxD: 34 }, // sprint (9.2 m/s)
  { v: 4.4, stride: 2.2, vol: 0.5, p: 0.9, maxD: 24 }, // run (6.2 m/s)
  { v: 0.6, stride: 1.6, vol: 0.12, p: 0.8, maxD: 12 }, // walk (3.4 m/s, hold C) or a half-pushed stick
];
export const TELL = { ember: 'tellEmber', storm: 'tellStorm', frost: 'tellFrost', tide: 'tellTide', earth: 'tellEmber' };
export const TELL_RANGE = 32; // gain falls to ~9% at 25 m: clearly audible, not loud
export const footVol = () => Math.max(0, Math.min(1, +(G.settings?.footsteps ?? 1)));
export const tierOf = (sp) => TIER.find((t) => sp > t.v) || null;

export const PvpSounds = {
  beatT: 0, holder: undefined,
  // the world occludes: a ray from the listener's ear to the sound at chest height
  installOccluder() {
    const A = G.audio; if (!A || A.occluder) return;
    A.occluder = (l, p) => {
      const W = G.world; if (!W?.raycast) return false;
      const dx = p.x - l.x, dy = (p.y ?? l.y) - l.y, dz = p.z - l.z, d = Math.hypot(dx, dy, dz); if (d < 1) return false;
      const h = W.raycast(l.x, l.y, l.z, dx / d, dy / d, dz / d, d - 0.6);
      return !!h && h.t < d - 0.6;
    };
  },
  update(dt, phase) {
    const pv = G.pvp; if (!pv?.on || !G.audio || !dt) return;
    this.phase = phase;
    this.installOccluder();
    const fv = footVol();
    for (const peer of G.net.peers.values()) {
      const s = peer.s; if (!s || s.bench || s.alive === false || s.downed || !peer.avatar?.visible) { peer.stepD = 0; peer.lx = undefined; continue; }
      if (peer.lx === undefined) { peer.lx = peer.x; peer.lz = peer.z; peer.ly = peer.y; continue; }
      const dx = peer.x - peer.lx, dz = peer.z - peer.lz, vy = (peer.y - peer.ly) / dt; peer.lx = peer.x; peer.lz = peer.z; peer.ly = peer.y;
      const sp = Math.hypot(dx, dz) / dt;
      peer.spd = (peer.spd ?? sp) + (sp - (peer.spd ?? sp)) * Math.min(1, dt * 8); // smooth the snapshot steps
      if (sp > 15 || Math.abs(vy) > 2.5) continue; // a teleport, a dash or in the air: no steps
      const t = tierOf(peer.spd); if (!t) { peer.stepD = 0; continue; }
      peer.stepD = (peer.stepD || 0) + peer.spd * dt;
      if (peer.stepD > t.stride) {
        peer.stepD = 0;
        if (fv > 0) G.audio.play('foot', { x: peer.x, y: peer.y + 0.1, z: peer.z }, t.vol * fv, t.p * (0.9 + Math.random() * 0.2), { maxD: t.maxD, occ: true });
      }
    }
    this.tree(pv);
    this.heart(dt, pv);
    const hi = pv.rules === 'lastdose' && !pv.turned && (pv.karma ?? 0) >= 80 && phase === 'live';
    if (hi && !this.karmaHi) Vo.serum();
    this.karmaHi = hi;
  },
  // Tree capture: both teams hear who took it (Last Dose)
  tree(pv) {
    const t = pv.rules === 'lastdose' ? pv.tree : null, h = t ? t.holder || null : undefined;
    if (h === this.holder) return;
    const was = this.holder; this.holder = h;
    if (!t || was === undefined || this.phase !== 'live') return;
    if (h === 'contested') G.audio.play('treeContest', null, 0.6);
    else if (h) G.audio.play(h === pv.myTeam ? 'treeOurs' : 'treeTheirs', null, 0.8);
  },
  // your own Life under 35%: a heartbeat that quickens as it drops (the Mana Deviation one from 80 takes over if faster)
  heart(dt, pv) {
    const P = G.player; if (!P?.alive || this.phase !== 'live') { this.beatT = 0; return; }
    const f = P.health / (P.maxHealth || 100); if (f >= 0.35) { this.beatT = 0; return; }
    if ((pv.karma ?? 0) >= 80 && pv.rules === 'lastdose') return;
    if ((this.beatT -= dt) <= 0) { const k = 1 - f / 0.35; this.beatT = 1.15 - 0.5 * k; G.audio.play('heart', null, 0.45 + 0.4 * k); }
  },
  reset() { this.holder = undefined; this.beatT = 0; },
};
