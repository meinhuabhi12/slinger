// Skill icons for the HUD skill bar: one simple line glyph per role and slot (24x24, stroked in currentColor,
// which the bar sets to the element tint). Read at 54 px and at 0.64 zoom, so shapes stay bold and few.
const P = {
  vanguard: {
    e: '<circle cx="12" cy="14" r="6"/><path d="M12 8V4M9 5l3-2 3 2M12 11v6M9 14h6"/>', // cinder mine
    lmb: '<path d="M7 20c-2-2-2-5 0-7l3-4 1 4 2-2c2 3 1 7-1 9"/><path d="M15 9l5-5M17 4h3v3"/>', // ember bolts
    rmb: '<circle cx="14" cy="14" r="5"/><path d="M10 10C7 7 5 7 3 8M10 13H4M11 17c-2 1-4 2-6 1"/>', // fireball
    q: '<path d="M4 6l6 6-6 6M11 6l6 6-6 6"/><path d="M19 9c2 1 2 5 0 6"/>', // flame dash
    f: '<circle cx="5" cy="12" r="3"/><path d="M9 9.5h13v5H9z"/><path d="M12 6l1-3M17 6l1-3M12 18l1 3M17 18l1 3"/>', // solar lance
  },
  conductor: {
    e: '<path d="M3 5l5 4-3 3 6 3-2 5"/><path d="M14 4l4 5-3 2 5 4"/>', // arc snap
    lmb: '<circle cx="4" cy="18" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="20" cy="16" r="2"/><path d="M5 16l3-5 1 2 2-5M13 8l2 4 1-2 3 5"/>', // chain arc
    rmb: '<path d="M13 2L6 13h5l-2 9 8-12h-5z"/><path d="M3 8a4 4 0 0 0 0 6M21 8a4 4 0 0 1 0 6"/>', // thunderclap
    q: '<path d="M12 22V11M9 22h6M12 11l-3-3h6z"/><path d="M7 6a7 7 0 0 1 10 0M4 3a11 11 0 0 1 16 0"/>', // static beacon
    f: '<path d="M12 12a2 2 0 1 1 2-2c0 3-3 5-6 4s-4-5-2-8 7-4 10-2 4 8 1 11-9 4-12 1"/>', // tempest
  },
  warden: {
    e: '<path d="M12 3v18M4 7.5l16 9M20 7.5l-16 9"/><circle cx="12" cy="12" r="9" stroke-dasharray="2 3"/>', // rime field
    lmb: '<path d="M6 4l2 4-2 4-2-4zM13 8l2 4-2 4-2-4zM19 12l2 4-2 4-2-4z"/>', // ice shards
    rmb: '<path d="M4 20L18 6M18 6l-1 5M18 6l-5 1M15 3l6 6M3 18l3 3"/>', // frost lance
    q: '<path d="M3 20h18M3 20V8h18v12M3 14h18M9 8v6M15 14v6M12 4l-2 4M12 4l2 4"/>', // ice wall
    f: '<circle cx="14" cy="13" r="7"/><path d="M3 8h5M2 12h4M4 16h4M11 9l3 2 3-3M12 15l3-1"/>', // avalanche
  },
  mender: {
    e: '<path d="M3 15c3-3 5 3 9 0s6 3 9 0"/><path d="M3 9c3-3 5 3 9 0s6 3 9 0"/><path d="M12 19v3M9 21l3 1 3-1"/>', // riptide
    lmb: '<path d="M12 3c3 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>', // tide bolts
    rmb: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M7 13c2-2 3 2 5 0s3 2 5 0"/>', // tide shield
    q: '<path d="M2 13h5l2-5 3 10 2-6 2 3h6"/>', // lifeline
    f: '<circle cx="12" cy="12" r="8"/><path d="M12 12m-2 0a2 2 0 1 0 4 0a4 4 0 1 0-8 0a6 6 0 1 0 12 0"/>', // maelstrom
  },
};
P.bulwark = {
  lmb: '<path d="M5 15l3-6 4 3 3-6 4 9z"/><path d="M4 19h16"/>', // stone shards
  rmb: '<path d="M12 3v6M8 5l2 4M16 5l-2 4"/><path d="M3 21l4-8 3 4 3-6 3 5 5-1"/>', // rockfall
  q: '<path d="M12 2l5 19H7z"/><path d="M3 21h18M9.5 13l2.5 2 2.5-3"/>', // rock spire
  e: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M8 11l4-3 4 3M8 15l4-3 4 3"/>', // stone skin
  f: '<path d="M4 4h16v16H4z"/><path d="M4 9h16M4 15h16M9 4v5M15 9v6M9 15v5"/>', // stone prison
};
export function skillIcon(themeId, slot) {
  const d = P[themeId]?.[slot];
  return d ? `<svg class="sk-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>` : '';
}
