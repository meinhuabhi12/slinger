// Team roles ("themes"). Every player bonds one at the altar in Lab 7; the binds are the same for all:
// LMB primary · RMB secondary · Q signature · F ultimate. At most two players may share a theme.
import { G, saveData, loadData } from '../game/ctx.js';

export const THEMES = {
  vanguard: {
    id: 'vanguard', name: 'Vanguard', element: 'ember', job: 'Goes in first and does the damage',
    skills: { lmb: 'Ember Bolts', rmb: 'Fireball (30 mana)', q: 'Flame Dash: dash and leave a burning trail', e: 'Cinder Mine: plant a trap that blows when an enemy steps on it', f: 'Solar Lance: cup your hands to charge, then burn a steerable beam through everything in line' },
  },
  conductor: {
    id: 'conductor', name: 'Conductor', element: 'storm', job: 'Opens fights and sets up kills',
    skills: { lmb: 'Chain Arc', rmb: 'Thunderclap (25 mana)', q: 'Static Beacon: reveals foes through walls and marks them for +30% damage', e: 'Arc Snap: chain lightning through up to 3 foes, slowing each', f: 'Tempest: a storm field; everything caught in it is stunned for 1.5 s (no moving, casting or shooting)' },
  },
  warden: {
    id: 'warden', name: 'Warden', element: 'frost', job: 'Controls the space',
    skills: { lmb: 'Ice Shards', rmb: 'Frost Lance (35 mana, hold to charge)', q: 'Ice Wall: raise a wall of ice to block a corridor', e: 'Rime Field: a frost patch that slows enemies standing in it', f: 'Avalanche: roll a huge snowball; a centre hit shoves and chills the foe, a glancing hit only slows' },
  },
  mender: {
    id: 'mender', name: 'Mender', element: 'tide', job: 'Keeps the team alive',
    skills: { lmb: 'Tide Bolts: light damage, heal allies they touch', rmb: 'Tide Shield (30 mana): bubble on the ally you aim at, or yourself', q: 'Lifeline: revive a downed ally at range (or a quick heal pulse)', e: 'Tidal Wave: a tall wave surges forward and crashes over foes, shoving and slowing them; allies in it are healed', f: 'Maelstrom: launch a water sphere; it traps a foe in a whirlpool, lifts them and wears them down' },
  },
  bulwark: {
    id: 'bulwark', name: 'Bulwark', element: 'earth', job: 'Holds the ground and shapes the cover',
    skills: { lmb: 'Stone Shards: heavy, slower rock shots', rmb: 'Rockfall (40 mana)', q: 'Rock Spire: a mountain spike erupts where you aim (dodge the warning ring), knocking foes up', e: 'Stone Skin: soak 35 damage for you and nearby allies', f: 'Stone Prison: seal the foe under your crosshair in a 4-walled stone box (breakable, 5 s)' },
  },
};
export const THEME_ORDER = ['vanguard', 'conductor', 'warden', 'mender', 'bulwark'];
export const MAX_PER_THEME = 2;

// Other players. Networking (not built yet) fills G.allies with proxies shaped like
// { id, name, theme, ready, pos: {x,y,z}, downed, health, maxHealth, heal(v), revive(), shield(v, t) }.
// Solo play leaves it empty, so team-only effects simply have no one to land on.
export function allies() { return G.allies || (G.allies = []); }
export function themeCount(id) { return allies().filter((a) => a.theme === id).length + (G.theme === id ? 1 : 0); }
export function teamHasMender() { return themeCount('mender') > 0; }

export function setTheme(id) {
  G.theme = id;
  saveData('theme', id);
}
export function savedTheme() { return G.theme || loadData('theme', null); }
