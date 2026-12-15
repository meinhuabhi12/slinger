// Skill icons for the HUD skill bar: one simple line glyph per role and slot (24x24, stroked in currentColor,
// which the bar sets to the element tint). Read at 54 px and at 0.64 zoom, so shapes stay bold and few.
const P = {
  vanguard: {
    lmb: '<path d="M7 20c-2-2-2-5 0-7l3-4 1 4 2-2c2 3 1 7-1 9"/><path d="M15 9l5-5M17 4h3v3"/>', // ember bolts
    rmb: '<circle cx="14" cy="14" r="5"/><path d="M10 10C7 7 5 7 3 8M10 13H4M11 17c-2 1-4 2-6 1"/>', // fireball
    q: '<path d="M4 6l6 6-6 6M11 6l6 6-6 6"/><path d="M19 9c2 1 2 5 0 6"/>', // flame dash
    f: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3"/>', // inferno
  },
  conductor: {
    lmb: '<circle cx="4" cy="18" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="20" cy="16" r="2"/><path d="M5 16l3-5 1 2 2-5M13 8l2 4 1-2 3 5"/>', // chain arc
    rmb: '<path d="M13 2L6 13h5l-2 9 8-12h-5z"/><path d="M3 8a4 4 0 0 0 0 6M21 8a4 4 0 0 1 0 6"/>', // thunderclap
    q: '<path d="M12 22V11M9 22h6M12 11l-3-3h6z"/><path d="M7 6a7 7 0 0 1 10 0M4 3a11 11 0 0 1 16 0"/>', // static beacon
    f: '<path d="M12 12a2 2 0 1 1 2-2c0 3-3 5-6 4s-4-5-2-8 7-4 10-2 4 8 1 11-9 4-12 1"/>', // tempest
  },
  warden: {
    lmb: '<path d="M6 4l2 4-2 4-2-4zM13 8l2 4-2 4-2-4zM19 12l2 4-2 4-2-4z"/>', // ice shards
    rmb: '<path d="M4 20L18 6M18 6l-1 5M18 6l-5 1M15 3l6 6M3 18l3 3"/>', // frost lance
    q: '<path d="M3 20h18M3 20V8h18v12M3 14h18M9 8v6M15 14v6M12 4l-2 4M12 4l2 4"/>', // ice wall
    f: '<path d="M12 2v20M3 7l18 10M21 7L3 17M9 4l3 2 3-2M9 20l3-2 3 2"/>', // whiteout
  },
  mender: {
    lmb: '<path d="M12 3c3 5 6 8 6 11a6 6 0 0 1-12 0c0-3 3-6 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>', // tide bolts
    rmb: '<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M7 13c2-2 3 2 5 0s3 2 5 0"/>', // tide shield
    q: '<path d="M2 13h5l2-5 3 10 2-6 2 3h6"/>', // lifeline
    f: '<path d="M7 14a4 4 0 0 1 0-8 5 5 0 0 1 9-1 4 4 0 0 1 1 9z"/><path d="M8 17l-1 3M12 17l-1 3M16 17l-1 3"/>', // rainfall
  },
};
export function skillIcon(themeId, slot) {
  const d = P[themeId]?.[slot];
  return d ? `<svg class="sk-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>` : '';
}
