// Element (hand style) definitions.
export const ELEMENTS = {
  ember: {
    id: 'ember', name: 'Ember', key: '1', color: [1.0, 0.45, 0.12], hdr: [6, 2.4, 0.5], css: '#ff7a2a',
    primary: 'Ember Bolt — rapid alternating-hand fire bolts', secondary: 'Fireball — explosive, costs 30 mana',
  },
  storm: {
    id: 'storm', name: 'Storm', key: '2', color: [0.45, 0.7, 1.0], hdr: [2.2, 3.8, 9], css: '#6aa8ff',
    primary: 'Arc — chain lightning that jumps between foes', secondary: 'Thunderclap — close-range spark burst, 25 mana',
  },
  frost: {
    id: 'frost', name: 'Frost', key: '3', color: [0.55, 0.95, 1.0], hdr: [1.8, 5.5, 7.5], css: '#8ef0ff',
    primary: 'Ice Shards — piercing shards that slow', secondary: 'Frost Lance — hold to charge, release to pierce, 35 mana',
  },
  tide: {
    id: 'tide', name: 'Tide', key: '4', color: [0.3, 0.95, 0.78], hdr: [1.2, 6.5, 4.8], css: '#5ff0c8',
    primary: 'Tide Bolts — light damage, heal allies they touch', secondary: 'Tide Shield — a bubble on an ally (or yourself), 30 mana',
  },
  earth: {
    id: 'earth', name: 'Earth', key: '5', color: [0.78, 0.62, 0.32], hdr: [4.6, 3.3, 1.1], css: '#c9a45c',
    primary: 'Stone Shards — heavy rock shots', secondary: 'Rockfall — a crushing blast, 40 mana',
  },
};
// one element per player now (chosen at the altar); the order is just the HUD's slot order
export const ELEMENT_ORDER = ['ember', 'storm', 'frost', 'tide'];
// gameplay 60: element skins (cosmetic, from the Locker). SKIN[element] = { color, hdr, css } overrides for MY view
// only (my hands and my own shots); other players always see the standard colours so enemy fire stays readable.
export const SKIN = {};
export const elook = (id) => (SKIN[id] ? { ...ELEMENTS[id], ...SKIN[id] } : ELEMENTS[id]);
