// Arena director (PvP-only build, main-063): runs the arena's objective line, short VESTA flavour lines
// (subtitles via say()), and the network tick. The story director (steps, triggers, waves, checkpoints) is
// archived with main-062 in /mnt/project-files/archive/main-062-story/.
import { Net } from '../net/net.js';
import { speakerLabel } from '../player/characters.js';
import { G } from './ctx.js';
import { touchText } from '../engine/touch.js';

export class Director {
  constructor() { this.level = null; this.stepIdx = 0; this.step = null; this.t = 0; this.subs = []; this.subT = 0; this.done = false; }
  start(level, info) {
    this.level = level; this.info = info; this.subs = []; this.subT = 0; this.done = false; this.t = 0;
    G.player.maxHealth = 100; G.player.maxMana = 100;
    G.player.health = G.player.maxHealth; G.player.mana = G.player.maxMana;
    level.setup?.(this);
    this.stepIdx = 0; this.step = level.steps?.[0] || null;
    this._lastTxt = null;
    G.hud.setObjective(this.objectiveText());
  }
  objectiveText() {
    const s = this.step; if (!s) return '';
    return typeof s.text === 'function' ? s.text(this) : s.text;
  }
  marker() {
    const m = this.step?.marker;
    if (!m) return null;
    return typeof m === 'function' ? m(this) : m;
  }
  update(dt) {
    if (!this.level) return;
    Net.update(dt);
    this.t += dt;
    this.level.tick?.(this, dt);
    if (this.subs.length) {
      this.subT += dt;
      const s = this.subs[0];
      if (this.subT >= s.dur) { this.subs.shift(); this.subT = 0; G.hud.setSubtitle(this.subs[0] || null); }
    }
    const txt = this.objectiveText();
    if (txt !== this._lastTxt) { this._lastTxt = txt; G.hud.setObjective(txt); }
  }
  // VESTA / character barks as subtitles: say('vesta', 'The Tree is waking.')
  say(who, text, dur) {
    dur = dur ?? Math.max(3, text.length * 0.065);
    this.subs.push({ who: speakerLabel(who), text, dur });
    if (this.subs.length === 1) { this.subT = 0; G.hud.setSubtitle(this.subs[0]); }
  }
  banner(a, b) { G.hud.banner(a, b); }
  hint(text, dur = 6) { G.hud.hint(touchText(text), dur); } // touch devices get touch wording
  // PvP deaths and respawns are run by the match (src/pvp/pvp.js)
  onPlayerDeath() {}
  onKill() {}
}
