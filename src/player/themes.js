// Team roles ("themes"). Every player bonds one at the altar in Lab 7; the binds are the same for all:
// LMB primary · RMB secondary · Q signature · F ultimate. At most two players may share a theme.
import { G, saveData, loadData } from '../game/ctx.js';

export const THEMES = {
  vanguard: {
    id: 'vanguard', name: 'Vanguard', element: 'ember', job: 'Goes in first and does the damage',
    skills: { lmb: 'Ember Bolts', rmb: 'Fireball (30 mana)', q: 'Flame Dash: dash and leave a burning trail', f: 'Inferno: a fire nova that sets everything alight' },
  },
  conductor: {
    id: 'conductor', name: 'Conductor', element: 'storm', job: 'Opens fights and sets up kills',
    skills: { lmb: 'Chain Arc', rmb: 'Thunderclap (25 mana)', q: 'Static Beacon: reveals foes through walls and marks them for +30% damage', f: 'Tempest: a storm field that stuns everything inside' },
  },
  warden: {
    id: 'warden', name: 'Warden', element: 'frost', job: 'Controls the space',
    skills: { lmb: 'Ice Shards', rmb: 'Frost Lance (35 mana, hold to charge)', q: 'Ice Wall: raise a wall of ice to block a corridor', f: 'Whiteout: freezes everything around you' },
  },
  mender: {
    id: 'mender', name: 'Mender', element: 'tide', job: 'Keeps the team alive',
    skills: { lmb: 'Tide Bolts: light damage, heal allies they touch', rmb: 'Tide Shield (30 mana): bubble on the ally you aim at, or yourself', q: 'Lifeline: revive a downed ally at range (or a quick heal pulse)', f: 'Rainfall: heals and cleanses everyone nearby' },
  },
};
export const THEME_ORDER = ['vanguard', 'conductor', 'warden', 'mender'];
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
