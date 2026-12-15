// gameplay 63: colour-blind friendly team colours (Settings: G.settings.teamColors). Allies stay blue; enemies are
// red by default (each map may tint its enemy outline, #42), or one fixed orange / yellow for every map, which reads
// apart from blue for red-green colour blindness (protanopia / deuteranopia).
// G.teamColors = { mode, ally, foe (css), allyHex, foeHex, version } for the UI (HUD, minimap, kill feed, scoreboard),
// also as CSS variables on <html>: --team-ally, --team-foe. Enemy outlines (net.js) follow it live.
import { G } from '../game/ctx.js';

export const TEAM_COLORS = {
  default: { name: 'Blue / red', ally: 0x5ab8ff, foe: 0xff3b3b, mapFoe: true },
  orange: { name: 'Blue / orange', ally: 0x5ab8ff, foe: 0xff8a1a },
  yellow: { name: 'Blue / yellow', ally: 0x4a9cff, foe: 0xffd21a },
};
const css = (h) => '#' + h.toString(16).padStart(6, '0');
export const TeamColors = {
  mode: null, version: 0,
  // call every frame (cheap): picks up a change in Settings
  sync() {
    const m = TEAM_COLORS[G.settings?.teamColors] ? G.settings.teamColors : 'default';
    if (m === this.mode && G.teamColors) return;
    this.mode = m; this.version++;
    const P = TEAM_COLORS[m];
    G.teamColors = { mode: m, name: P.name, ally: css(P.ally), foe: css(P.foe), allyHex: P.ally, foeHex: P.foe, version: this.version, modes: Object.fromEntries(Object.entries(TEAM_COLORS).map(([k, v]) => [k, v.name])) };
    if (typeof document !== 'undefined') { const s = document.documentElement.style; s.setProperty('--team-ally', css(P.ally)); s.setProperty('--team-foe', css(P.foe)); }
  },
  // the enemy outline colour on this map
  foeHex(mapFoe) { this.sync(); const P = TEAM_COLORS[this.mode]; return P.mapFoe && mapFoe != null ? mapFoe : P.foe; },
  allyCss() { this.sync(); return G.teamColors.ally; },
};
