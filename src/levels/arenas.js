// PvP arenas. Each map's geometry, spawns and lights come from server/maps/<id>.json (made by tools/maps/gen.py),
// so the server's hit tests see exactly the same walls; this file only dresses them per theme.
//   crucible: stone arena (1v1/3v3) · vault: Lab 7 white vault (3v3/5v5) · foundry: iron works (3v3/5v5) · cistern: flooded undercroft (1v1/3v3)
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { M, T as TX, glowMat } from '../engine/materials.js';
import { cylGeo, mat4 } from '../world/builder.js';
import CRUCIBLE2 from '../../server/maps/crucible2.json';
import CRUCIBLE2_GLB from './crucible2-glb.js';
import RELIQUARY_BRIDGE from '../../server/maps/reliquary_bridge.json';
import RELIQUARY_BRIDGE_GLB from './glb/reliquary_bridge.js';
import CRYO_SPIRE_DECK from '../../server/maps/cryo_spire_deck.json';
import CRYO_SPIRE_DECK_GLB from './glb/cryo_spire_deck.js';
import HALCYON_ATRIUM from '../../server/maps/halcyon_atrium.json';
import HALCYON_ATRIUM_GLB from './glb/halcyon_atrium.js';
import SLUICEWAY from '../../server/maps/sluiceway.json';
import SLUICEWAY_GLB from './glb/sluiceway.js';
import AEGIS_KILN from '../../server/maps/aegis_kiln.json';
import AEGIS_KILN_GLB from './glb/aegis_kiln.js';
import SANCTUM_CONCOURSE from '../../server/maps/sanctum_concourse.json';
import SANCTUM_CONCOURSE_GLB from './glb/sanctum_concourse.js';
import OSSUARY_SPIRE from '../../server/maps/ossuary_spire.json';
import OSSUARY_SPIRE_GLB from './glb/ossuary_spire.js';
import HELIOS_RELAY from '../../server/maps/helios_relay.json';
import HELIOS_RELAY_GLB from './glb/helios_relay.js';
import PRACTICE_RANGE from '../../server/maps/practice_range.json';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const THEMES = {
  stone: {
    mats: () => ({ floor: M.flag, wall: M.blocks, cover: M.stoneDark, pillar: M.stoneDark, low: M.flagDark, crate: M.woodDark, platform: M.stoneDark, step: M.flagDark, trim: M.bronze }),
    env: {
      sky: { top: 0x0a0c18, horizon: 0x6a3a40, bottom: 0x141018, sun: 0xffb070, clouds: 0.5, cloudColor: 0x2a2030, stars: 0.5 },
      fog: { color: 0x2a2028, density: 0.0008 }, sun: { color: 0xffd0a0, intensity: 2.2, dir: [-0.4, 0.75, 0.3] },
      hemi: { sky: 0x8a90b0, ground: 0x4a3c34, intensity: 1.5 }, exposure: 1.2, tint: [1.02, 1, 0.98], sat: 1.0, ambient: 'wind', reverb: 0.3, envIntensity: 0.6,
    },
  },
  lab: {
    mats: () => {
      // clean white panels with cyan trim, like Lab 7
      const panel = new THREE.MeshStandardMaterial({ color: 0xe4eaf0, roughness: 0.45, metalness: 0.05 });
      const steel = new THREE.MeshStandardMaterial({ color: 0x9aa6b2, roughness: 0.35, metalness: 0.6 });
      const cyan = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.2, 2.8) });
      return { floor: M.flag, wall: panel, cover: steel, pillar: panel, low: steel, crate: steel, platform: steel, step: steel, trim: cyan };
    },
    env: {
      sky: { top: 0x0c1420, horizon: 0x40607a, bottom: 0x101820, sun: 0xd0f0ff, clouds: 0.2, cloudColor: 0x203040, stars: 0.8 },
      fog: { color: 0x26323c, density: 0.0008 }, sun: { color: 0xe8f4ff, intensity: 2.0, dir: [0.3, 0.8, -0.3] },
      hemi: { sky: 0xc0d8f0, ground: 0x506070, intensity: 1.5 }, exposure: 1.15, tint: [0.98, 1, 1.03], sat: 0.95, ambient: 'hum', reverb: 0.45, envIntensity: 0.7, bloom: [0.6, 0.9],
    },
  },
  forge: {
    // dim ember trim: full-strength coals on every wall top bloomed into an orange haze that hid players (#36)
    mats: () => ({ floor: M.flag, wall: M.iron, cover: M.charred, pillar: M.iron, low: M.charred, crate: M.woodDark, platform: M.iron, step: M.iron, trim: glowMat(1.5, 0.5, 0.12) }),
    env: {
      sky: { top: 0x141010, horizon: 0x5a3426, bottom: 0x180a06, sun: 0xff9050, clouds: 0.7, cloudColor: 0x301810, stars: 0.1 },
      fog: { color: 0x3a2a22, density: 0.0008 }, sun: { color: 0xffb070, intensity: 1.8, dir: [-0.5, 0.7, 0.2] },
      hemi: { sky: 0xd8c8b8, ground: 0x605048, intensity: 1.7 }, exposure: 1.3, tint: [1.05, 0.98, 0.92], sat: 1.05, ambient: 'fire', reverb: 0.35, envIntensity: 0.5,
    },
  },
  crucible: {
    // basalt + ember trim, lava glow (props added in crucibleDecor); same layout and collision as the old stone Crucible
    mats: () => ({ floor: M.flagDark, wall: M.blocks, cover: M.charred, pillar: M.charred, low: M.flagDark, crate: M.woodDark, platform: M.stoneDark, step: M.flagDark, trim: glowMat(1.5, 0.5, 0.12), trimTop: null }),
    env: {
      sky: { top: 0x120a0c, horizon: 0x7a3418, bottom: 0x1c0a06, sun: 0xff9050, clouds: 0.6, cloudColor: 0x301810, stars: 0.2 },
      fog: { color: 0x3a2018, density: 0.0008 }, sun: { color: 0xffc090, intensity: 2.0, dir: [-0.4, 0.75, 0.3] },
      hemi: { sky: 0xc8a898, ground: 0x5a3c30, intensity: 1.6 }, exposure: 1.25, tint: [1.04, 0.98, 0.94], sat: 1.05, ambient: 'fire', reverb: 0.35, envIntensity: 0.5,
    },
  },
  cistern: {
    mats: () => ({ floor: M.flag, wall: M.blocks, cover: M.moss, pillar: M.stoneDark, low: M.moss, crate: M.wood, platform: M.stoneDark, step: M.stoneDark, trim: M.bronze, water: M.waterRiver }),
    env: {
      sky: { top: 0x081014, horizon: 0x2a4a50, bottom: 0x0a1214, sun: 0xb0e0e0, clouds: 0.4, cloudColor: 0x1a2a2c, stars: 0.6 },
      fog: { color: 0x2a3a3c, density: 0.0008 }, sun: { color: 0xc8e8e0, intensity: 1.7, dir: [0.4, 0.75, 0.4] },
      hemi: { sky: 0xb0d0d8, ground: 0x4a5a50, intensity: 1.7 }, exposure: 1.35, tint: [0.97, 1.02, 1.02], sat: 0.95, ambient: 'drip', reverb: 0.6, envIntensity: 0.6,
    },
  },
};

// Bright fantasy skies for the Blender maps (one per map, matched to its reference art). Daylight, soft fog, high bloom threshold so
// ivory walls and glow strips light the scene instead of blooming into a haze. Not a horror game: no stars, no black skies.
function fan(top, horizon, bottom, sunC, cloudC, fogC, hemiS, hemiG, o = {}) {
  return {
    mats: () => THEMES.stone.mats(),
    env: {
      sky: { top, horizon, bottom, sun: sunC, clouds: o.clouds ?? 0.7, cloudColor: cloudC, stars: 0 },
      fog: { color: fogC, density: o.fog ?? 0.0006 }, sun: { color: sunC, intensity: o.sun ?? 1.7, dir: [0, 0.8, 0.5] },
      hemi: { sky: hemiS, ground: hemiG, intensity: o.hemi ?? 1.25 }, exposure: o.exp ?? 1.0, tint: [1, 1, 1], sat: 1.05,
      ambient: o.amb ?? 'wind', reverb: o.rev ?? 0.3, envIntensity: 0.7, bloom: [0.22, 1.15],
    },
  };
}
// Practice range (NINJA's 3D render): light grey sci-fi panels, open roof under a blue sky with clouds drifting
function rangeTheme() {
  const t = fan(0x2f78d6, 0xcfe6fa, 0xb4c0cc, 0xfff4dc, 0xffffff, 0xd4e2f0, 0xe4f0ff, 0x9a9a98, { amb: 'hum', rev: 0.4, hemi: 1.4, clouds: 1.0, fog: 0.0003 });
  t.env.sky.drift = 5; // clouds visibly drift (default is a crawl)
  t.mats = () => {
    const panel = (base, seam) => { const x = canvasTex(128, (g, S) => { g.fillStyle = base; g.fillRect(0, 0, S, S); g.strokeStyle = seam; g.lineWidth = 3; g.strokeRect(1.5, 1.5, S - 3, S - 3); g.fillStyle = seam; g.fillRect(S / 2 - 1, 8, 2, S - 16); }); return x; };
    const wall = new THREE.MeshStandardMaterial({ map: panel('#b9bec4', '#7c828a'), roughness: 0.7, metalness: 0.1 });
    const floor = new THREE.MeshStandardMaterial({ map: panel('#c8ccd0', '#9aa0a8'), roughness: 0.85 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x8e949c, roughness: 0.6, metalness: 0.2 });
    return { floor, wall, cover: dark, pillar: dark, low: dark, crate: dark, platform: dark, step: dark, trim: new THREE.MeshStandardMaterial({ color: 0xdde1e5, roughness: 0.6 }) };
  };
  return t;
}
Object.assign(THEMES, {
  reliquary_bridge: fan(0x7a8fc0, 0xf2d6b4, 0xa9a4c0, 0xffe2b8, 0xe6dcea, 0xc9c4d8, 0xdfe6ff, 0x9a8f80),
  cryo_spire_deck: fan(0x9ccaf2, 0xeef8ff, 0xc8dcec, 0xf4fbff, 0xffffff, 0xdcecf8, 0xeaf5ff, 0xa8b8c8, { amb: 'hum', rev: 0.45 }),
  halcyon_atrium: fan(0x73b6ee, 0xf6faff, 0xd0e0ec, 0xfff4d8, 0xffffff, 0xe4eef6, 0xeaf4ff, 0x9a9a88, { amb: 'hum', rev: 0.4 }),
  sluiceway: fan(0x5fa8e2, 0xd2eaf4, 0x9cc0c8, 0xfff0d0, 0xffffff, 0xb4d0d4, 0xdcecf4, 0x7c8a84, { amb: 'drip', rev: 0.5, fog: 0.0009 }),
  aegis_kiln: fan(0x9ea8b8, 0xf2dcb8, 0xb8aa98, 0xffd8a0, 0xe8e0d4, 0xc8bca8, 0xf0e6d4, 0x8a7a68, { amb: 'fire', rev: 0.5, hemi: 1.35 }),
  sanctum_concourse: fan(0x94b4e2, 0xfff2da, 0xd8d0c0, 0xffefd0, 0xffffff, 0xe6e0d4, 0xf0f0ff, 0x9a9484, { amb: 'hum', rev: 0.5 }),
  ossuary_spire: fan(0x5b9ce2, 0xd4e6f6, 0xa8b4bc, 0xfff0d0, 0xffffff, 0xc4d4e0, 0xe0ecff, 0x8a8478),
  practice_range: rangeTheme(),
  helios_relay: fan(0x66aef4, 0xffffff, 0xcfe0f0, 0xfff6e0, 0xffffff, 0xe8f0fa, 0xeef6ff, 0xa8b0b8, { clouds: 1.0, fog: 0.0004 }),
});

// NINJA's Forge pack maps keep their own palette and sky (map JSON: palette, sky, props). PvP readability rules
// still apply: near-zero fog, flat bright light, glow kept dim so it never blooms into haze.
function forgeTheme(MAP) {
  const p = MAP.palette, [top, horizon, bottom, sun] = MAP.sky;
  const tex = { stone: 'rock', floor: 'flagstone', trim: 'metal', accent: 'ossuary' };
  return {
    mats: () => {
      const m = {};
      for (const [k, color] of Object.entries(p)) {
        const t = TX[tex[k]];
        m[k] = k === 'glow' ? new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.55, roughness: 0.45 })
          : new THREE.MeshStandardMaterial({ map: t?.map || null, normalMap: t?.normal || null, color, roughness: k === 'water' ? 0.26 : 0.77, metalness: k === 'trim' ? 0.23 : 0 });
      }
      return { ...m, wall: m.stone, cover: m.stone, pillar: m.stone, low: m.trim, crate: m.trim, platform: m.stone, step: m.trim, trimTop: null };
    },
    env: {
      sky: { top, horizon, bottom, sun, clouds: 0.5, cloudColor: bottom, stars: 0.2 },
      fog: { color: bottom, density: 0.0008 }, sun: { color: sun, intensity: 2.1, dir: [-0.53, 0.62, 0.58] },
      hemi: { sky: horizon, ground: bottom, intensity: 1.55 }, exposure: 1.2, tint: [1, 1, 1], sat: 1.0, ambient: 'wind', reverb: 0.3, envIntensity: 0.55,
    },
  };
}

// enemy outline colour per map where the team red sits on the palette (#42): white-hot yellow on Cinderworks' red-orange
// stone, a brighter coral on Rime Signal's dark walls. Default (unset) is the Valorant red in net.js.
const FOE_OUTLINE = {};
// gameplay 64: the spawns sit at -x (side A) and +x (side B). A sun with an x component lit one side's enemies from the
// front and backlit the other's (enemy contrast differed up to 3x between sides). Turn it round the vertical axis so it
// shines across the spawn axis (from +/-z); same height, colour and strength, so each map keeps its look.
// Not on the Cistern: its enemy contrast was already even (ratio 0.99) and the turned sun made side A's 3x worse.
// gameplay 64b: on Foundry a side-on sun still left side A's enemy at half side B's contrast (0.62). The sun's shadows
// are the one thing a point-symmetric map can't mirror, so Foundry's sun stands higher (52 deg -> 69 deg elevation): same colour
// and strength, shorter shadows. Side contrast 0.62 -> 0.88, and side A's enemy contrast 9.8 -> 15.4.
const SUN_FLAT = { foundry: 0.5 };
function fairEnv(env, id) {
  if (id === 'cistern') return env;
  const [x, y, z] = env.sun.dir, h = Math.hypot(x, z) * (SUN_FLAT[id] ?? 1);
  return { ...env, sun: { ...env.sun, dir: [0, y, (z < 0 ? -1 : 1) * h] } };
}
// The Crucible's look: a runic duel circle, lava falls down the two long walls, braziers, and spawn portals.
// Everything is point-symmetric ((x,z) <-> (-x,-z)), non-colliding (so the server map is unchanged) and merged
// into a few meshes: one runic disc, two lava planes, boxes via the builder.
function runeTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), m = 256;
  g.strokeStyle = '#ffaa33'; g.shadowColor = '#ff6600'; g.shadowBlur = 9;
  for (const r of [235, 215, 170, 150, 95]) { g.lineWidth = r === 215 ? 5 : 2.5; g.beginPath(); g.arc(m, m, r, 0, 6.2832); g.stroke(); }
  g.lineWidth = 3;
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; g.beginPath(); g.moveTo(m + Math.cos(a) * 55, m + Math.sin(a) * 55); g.lineTo(m + Math.cos(a) * 185, m + Math.sin(a) * 185); g.stroke(); }
  for (let i = 0; i < 48; i++) { const a = i * Math.PI / 24, r2 = i % 3 ? 207 : 228; g.beginPath(); g.moveTo(m + Math.cos(a) * 190, m + Math.sin(a) * 190); g.lineTo(m + Math.cos(a) * r2, m + Math.sin(a) * r2); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Crucible materials (spec from NINJA): small canvas textures, no files. rng is seeded so every client draws the same stone.
function canvasTex(size, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d'); let sd = 7;
  const rnd = () => ((sd = (sd * 16807) % 2147483647) - 1) / 2147483646;
  draw(g, size, rnd);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const blotch = (g, n, S, rnd, col, r0, r1) => { for (let i = 0; i < n; i++) { g.fillStyle = col(rnd()); g.beginPath(); g.arc(rnd() * S, rnd() * S, r0 + rnd() * (r1 - r0), 0, 6.2832); g.fill(); } };
function brickTex(kind, soot) { // cemented bricks: courses with pale mortar joints (kind 'wall' = running bond, 'floor' = square flags), soot, chips
  const mk = (bump) => canvasTex(256, (g, S, rnd) => {
    const wall = kind === 'wall', rows = wall ? 8 : 4, bh = S / rows, bw = wall ? 64 : 64, m = wall ? 4 : 5;
    g.fillStyle = bump ? '#000' : '#6b655b'; g.fillRect(0, 0, S, S);                                   // mortar
    for (let r = 0; r < rows; r++) {
      const off = wall && r % 2 ? bw / 2 : 0;
      for (let x = -bw; x < S + bw; x += bw) {
        const x0 = x + off, y0 = r * bh, v = rnd();
        if (bump) g.fillStyle = `rgb(${150 + v * 70 | 0},${150 + v * 70 | 0},${150 + v * 70 | 0})`;
        else { const k = wall ? 0.75 + v * 0.5 : 0.8 + v * 0.35; g.fillStyle = wall ? `rgb(${58 * k | 0},${44 * k | 0},${40 * k | 0})` : `rgb(${44 * k | 0},${40 * k | 0},${40 * k | 0})`; }
        g.fillRect(x0 + m / 2, y0 + m / 2, bw - m, bh - m);
        if (!bump) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x0 + m / 2, y0 + bh - m / 2 - 3, bw - m, 3); g.fillStyle = 'rgba(255,230,200,0.07)'; g.fillRect(x0 + m / 2, y0 + m / 2, bw - m, 2); } // shade under, light edge on top
      }
    }
    if (bump) return;
    blotch(g, 500, S, rnd, (k) => `rgba(${k < 0.6 ? '0,0,0' : '90,80,72'},${0.05 + rnd() * 0.1})`, 1, 4);   // grain
    for (let i = 0; i < 50; i++) { g.fillStyle = 'rgba(0,0,0,0.85)'; g.beginPath(); g.arc(rnd() * S, rnd() * S, 0.8 + rnd() * 1.6, 0, 6.2832); g.fill(); }   // pits
    for (let i = 0; i < soot; i++) { const x = rnd() * S, h = 30 + rnd() * 90; g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, rnd() * (S - h), 3 + rnd() * 9, h); }   // soot streaks
  });
  return [mk(false), mk(true)];
}
function ironTex() { // soot-blackened forged plate, rivets, worn edges
  return canvasTex(128, (g, S, rnd) => {
    g.fillStyle = '#18181a'; g.fillRect(0, 0, S, S);
    blotch(g, 500, S, rnd, () => `rgba(${rnd() < 0.5 ? '0,0,0' : '60,50,44'},${0.1 + rnd() * 0.15})`, 1, 4);
    g.strokeStyle = '#34322f'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, S - 3, S - 3); // worn edge highlight
    for (const [x, y] of [[14, 14], [S - 14, 14], [14, S - 14], [S - 14, S - 14], [S / 2, 14], [S / 2, S - 14]]) { g.fillStyle = '#2c2a28'; g.beginPath(); g.arc(x, y, 4, 0, 6.2832); g.fill(); g.fillStyle = '#0b0b0b'; g.beginPath(); g.arc(x + 1, y + 1, 2, 0, 6.2832); g.fill(); }
  });
}
function lavaTex() { // incandescent #ffaa00 -> crimson #991100 with dark floating crust plates
  return canvasTex(256, (g, S, rnd) => {
    const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, '#ff7a10'); gr.addColorStop(0.5, '#cc2a05'); gr.addColorStop(1, '#ff9a10'); g.fillStyle = gr; g.fillRect(0, 0, S, S);
    blotch(g, 70, S, rnd, () => (rnd() < 0.4 ? 'rgba(255,170,0,0.45)' : 'rgba(153,17,0,0.55)'), 12, 38);
    for (let i = 0; i < 46; i++) { // crust
      const x = rnd() * S, y = rnd() * S, r = 8 + rnd() * 22; g.fillStyle = 'rgba(18,10,8,0.92)'; g.beginPath();
      for (let k = 0; k < 7; k++) { const a = k * 0.898, rr = r * (0.6 + rnd() * 0.5); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.closePath(); g.fill();
      g.strokeStyle = 'rgba(255,120,20,0.55)'; g.lineWidth = 1.5; g.stroke();
    }
  });
}
function ivoryTex() { return canvasTex(64, (g, S, rnd) => { g.fillStyle = '#d8ccb0'; g.fillRect(0, 0, S, S); blotch(g, 120, S, rnd, () => `rgba(60,50,40,${0.08 + rnd() * 0.12})`, 1, 3); }); }
function crucibleMats() {
  const std = (o) => new THREE.MeshStandardMaterial(o), [bas, basB] = brickTex('wall', 6), [bas2, bas2B] = brickTex('floor', 20), lava = lavaTex();
  const iron = ironTex();
  const lavaM = new THREE.MeshBasicMaterial({ map: lava, color: new THREE.Color(1.5, 1.5, 1.5) });
  const plasma = (c) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.9), transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false });
  return {
    stone: std({ map: bas, bumpMap: basB, bumpScale: 2.5, roughness: 0.9 }),
    stone_dark: std({ map: bas2, bumpMap: bas2B, bumpScale: 2.5, roughness: 0.9 }),
    trim: std({ map: ivoryTex(), roughness: 0.8 }),
    iron: std({ map: iron, bumpMap: iron, bumpScale: 1, metalness: 0.85, roughness: 0.55 }),
    void: new THREE.MeshBasicMaterial({ color: 0x050405 }),
    lava: lavaM, portal_blue: plasma(0x00a9ff), portal_orange: plasma(0xff7700), flame: glowMat(1.0, 0.36, 0.05),
  };
}
// The Blender model (tools/blender/crucible2.py) carries every visual of the map; collision stays in the map JSON.
// Materials are swapped by name for the game's own (textured stone, glowing lava) so it matches the other arenas.
function loadGlb(L, MAP) {
  const rune = new THREE.Mesh(new THREE.PlaneGeometry(16.2, 16.2), new THREE.MeshBasicMaterial({ map: runeTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  rune.rotation.x = -Math.PI / 2; rune.position.y = 0.04; L.root.add(rune);
  const SWAP = crucibleMats();
  const bin = atob(MAP.glb), buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
  new GLTFLoader().parse(buf.buffer, '', (g) => {
    g.scene.traverse((o) => {
      if (!o.isMesh) return;
      const m = SWAP[o.material.name]; if (m) o.material = m;
      o.castShadow = o.material === SWAP.stone || o.material === SWAP.stone_dark; o.receiveShadow = true; o.matrixAutoUpdate = false; o.updateMatrix();
    });
    L.root.add(g.scene);
  }, (e) => console.warn('crucible2 model failed', e));
}
// Blender maps (tools/blender/export_map.py): the model is gzipped + base64; collision comes from the map JSON. The model keeps its own
// PBR materials; a few drawn-in lights sit in the JSON. One draw call per material, no per-frame work (static matrices).
const BLENDER_GLB = { reliquary_bridge: RELIQUARY_BRIDGE_GLB, cryo_spire_deck: CRYO_SPIRE_DECK_GLB, halcyon_atrium: HALCYON_ATRIUM_GLB, sluiceway: SLUICEWAY_GLB, aegis_kiln: AEGIS_KILN_GLB, sanctum_concourse: SANCTUM_CONCOURSE_GLB, ossuary_spire: OSSUARY_SPIRE_GLB, helios_relay: HELIOS_RELAY_GLB };
async function gunzipB64(b64) {
  const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
// Blender PBR looks black without an environment map: keep metals matte, glass as a cheap alpha pane (no transmission pass), glow capped.
const _soft = new WeakSet();
const _std = new Map();
function softenMat(m) { // physical -> standard (the exporter's Physical titanium rendered black here)
  if (m.isMeshPhysicalMaterial && !m.transmission) { if (!_std.has(m)) { const n = new THREE.MeshStandardMaterial({ name: m.name, color: m.color, roughness: m.roughness, metalness: m.metalness, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity, side: m.side, transparent: m.transparent, opacity: m.opacity }); _std.set(m, n); } m = _std.get(m); }
  if (_soft.has(m)) return m; _soft.add(m);
  if (m.metalness > 0.25) m.metalness = 0.25;
  if (m.roughness < 0.55) m.roughness = 0.55;
  if (m.emissiveIntensity > 1.2) m.emissiveIntensity = 1.2;
  if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = 0.3; m.depthWrite = false; }
  return m;
}
function loadBlenderGlb(L, id) {
  const root = L.root;
  gunzipB64(BLENDER_GLB[id]).then((buf) => new GLTFLoader().parse(buf, '', (g) => {
    g.scene.traverse((o) => { if (o.isMesh) { o.material = softenMat(o.material); o.castShadow = o.receiveShadow = true; o.matrixAutoUpdate = false; o.updateMatrix(); } });
    root.add(g.scene);
  }, (e) => console.warn(id + ' model failed', e)), (e) => console.warn(id + ' model decode failed', e));
}
function arena(MAP) {
  const T = MAP.theme === 'forgepack' ? forgeTheme(MAP) : THEMES[MAP.theme] || THEMES.stone, [W, D] = MAP.size;
  return {
    id: MAP.id, num: 0, label: 'PvP', title: MAP.name, place: MAP.name,
    pvp: true, intro: [], team: [], elements: ['ember'], drones: [],
    bounds: { minX: -W / 2 - 4, maxX: W / 2 + 4, minZ: -D / 2 - 4, maxZ: D / 2 + 4 },
    menuCam: MAP.void ? { r: 19, h: 10, ly: -1.5 } : undefined, // title orbit: high enough to see into the pit
    heightFn: MAP.void ? () => -50 : () => 0, // chasm maps: no ground outside the boxes
    env: fairEnv(FOE_OUTLINE[MAP.id] ? { ...T.env, foeOutline: FOE_OUTLINE[MAP.id] } : T.env, MAP.id),
    build(L) {
      const { W: world, B } = L, mats = T.mats();
      if (!MAP.void) { B.box(mats.floor, 0, -0.25, 0, W + 2, 0.5, D + 2, 0, 6); world.addBox(-W / 2 - 1, -1, -D / 2 - 1, W / 2 + 1, 0, D / 2 + 1); } // chasm maps are all boxes
      if (mats.water) { // shallow standing water across the middle (looks only)
        const w = new THREE.Mesh(new THREE.PlaneGeometry(W * 0.55, D * 0.55), mats.water); w.rotation.x = -Math.PI / 2; w.position.y = 0.03; L.root.add(w);
      }
      for (const [x0, y0, z0, x1, y1, z1, kind] of MAP.boxes) {
        if (kind === 'ghost') { world.addBox(x0, y0, z0, x1, y1, z1); continue; } // collides; drawn by its prop
        if (!MAP.glb) B.box(mats[kind] || mats.wall, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, 0, 2);
        world.addBox(x0, y0, z0, x1, y1, z1);
        if (!MAP.glb && (kind === 'wall' || kind === 'pillar' || kind === 'platform') && mats.trimTop !== null) B.box(mats.trim, (x0 + x1) / 2, y1 + 0.05, (z0 + z1) / 2, x1 - x0 + 0.1, 0.1, z1 - z0 + 0.1, 0, 1);
      }
      // Forge pack decor: boxes, cylinders, cones and rocks in the map's palette (merged by material in B)
      for (const [kind, k, x, y, z, w, h, d, ry] of MAP.props || []) {
        const m = mats[k] || mats.stone;
        if (!kind) B.box(m, x, y, z, w, h, d, ry, 2);
        else { const g = cylGeo(kind === 1 ? w / 2 : kind === 2 ? w * 0.06 : w * 0.28, w / 2, h, kind === 1 ? 12 : kind === 2 ? 6 : 5, 1); B.add(g, m, mat4(x, y, z, 0, ry)); g.dispose(); }
      }
      // team colours at each end so you always know which side is which
      if (MAP.glb === 'crucible2') loadGlb(L, { glb: CRUCIBLE2_GLB });
      else if (MAP.glb) loadBlenderGlb(L, MAP.glb);
      for (const [x, c] of [[-W / 2 + 0.8, 0x4aa8ff], [W / 2 - 0.8, 0xff6a3a]]) {
        L.lights.addStatic(x, 4.5, 0, c, 30, 18);
        if (!BLENDER_GLB[MAP.glb]) B.box(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.5) }), x, 3.2, 0, 0.2, 0.25, 8, 0, 1);
      }
      for (const [x, y, z, c, i, r] of MAP.lights || []) L.lights.addStatic(x, y, z, c, i, r);
      const s = MAP.spawns.A[0];
      return { spawn: { x: s[0], z: s[1], yaw: s[2] } };
    },
    steps: [{
      text: () => {
        const P = G.pvp; if (!P) return 'PvP';
        return `${P.map} · ${P.score.A} : ${P.score.B} (first to ${P.target})`;
      },
      marker: null,
      update() { return false; },
    }],
  };
}

const BLENDER = [RELIQUARY_BRIDGE, CRYO_SPIRE_DECK, HALCYON_ATRIUM, SLUICEWAY, AEGIS_KILN, SANCTUM_CONCOURSE, OSSUARY_SPIRE, HELIOS_RELAY, PRACTICE_RANGE];
export const ARENAS = Object.fromEntries([CRUCIBLE2, ...BLENDER].map((m) => [m.id, arena(m)]));
export const ARENA_MAPS = { crucible2: CRUCIBLE2, ...Object.fromEntries(BLENDER.map((m) => [m.id, m])) };
