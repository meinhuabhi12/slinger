// PvP-only build (main-063): there are no AI foes. Spells still call these hooks (raycast, area damage, delayed fx),
// so this is the empty foe list they talk to. Players are hit through src/pvp/pvp.js.
// The story enemies (Turned, skeletons, bosses) are archived with main-062 in /mnt/project-files/archive/main-062-story/.
export class Enemies {
  constructor() { this.list = []; this.timers = []; }
  setEnv() {}
  clear() { this.list.length = 0; this.timers.length = 0; }
  spawn() { return null; }
  // run fn after t seconds of game time (staggered explosion fx)
  delay(t, fn) { this.timers.push({ t, fn }); }
  count() { return 0; }
  countOwned() { return 0; }
  aliveList() { return this.list; }
  intensity() { return 0; }
  update(dt) {
    for (let i = this.timers.length - 1; i >= 0; i--) { const d = this.timers[i]; if ((d.t -= dt) <= 0) { this.timers.splice(i, 1); d.fn(); } }
  }
  raycast() { return null; }
  segmentHits() { return []; }
  nearest() { return null; }
  radiusDamage() {}
  blast() {}
}
