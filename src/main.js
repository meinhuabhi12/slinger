// SLINGER (PvP) — bootstrap, game state machine and main loop. The story campaign and co-op are archived with
// main-062 in /mnt/project-files/archive/main-062-story/ (NINJA 2026-12-14: online PvP only).
import { AutoQ } from './engine/autoquality.js';
import * as THREE from 'three';
import { G, DIFF, saveData, loadData, viewFov } from './game/ctx.js';
import { Renderer } from './engine/renderer.js';
import { Input } from './engine/input.js';
import { Touch } from './engine/touch.js';
import { Audio } from './engine/audio.js';
import { buildMaterials, M, fillTexturesIn, fillAllTextures, texturesPending } from './engine/materials.js';
import { Warm } from './engine/warm.js';
import { Lod } from './engine/lod.js';
import { FX } from './engine/fx.js';
import { LightPool } from './engine/lights.js';
import { Player } from './player/player.js';
import { Hands } from './player/hands.js';
import { Spells } from './player/spells.js';
import { ELEMENTS } from './player/elements.js';
import { Enemies } from './enemies/enemies.js';
import { Director } from './game/director.js';
import { HUD } from './ui/hud.js';
import { loadLevel } from './levels/common.js';
import { ARENAS } from './levels/arenas.js';
import { Menus } from './ui/menus.js';
import { MapPreview } from './ui/mappreview.js';
import { Net } from './net/net.js';
import { Pvp } from './pvp/pvp.js';
import { Range } from './pvp/range.js';
import { LocalMatch } from './pvp/localmatch.js';
const _wc = new THREE.Color();

const _pm = (n) => { try { performance.mark('slinger:' + n); } catch (e) { /* no perf API */ } }; // load-phase marks for tools/perf.mjs
_pm('eval');
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const $ = (id) => document.getElementById(id);

const game = {
  state: 'loading',
  lastT: 0,
  menuT: 0,
  thunderT: 6,

  async boot() {
    G.game = this;
    Object.assign(G.settings, loadData('settings', {}));
    const canvas = $('game');
    const R = new Renderer(canvas);
    G.renderer = R;
    G.scene = new THREE.Scene();
    G.camera = new THREE.PerspectiveCamera(G.settings.fov, window.innerWidth / window.innerHeight, 0.05, 800);
    G.camera.rotation.order = 'YXZ';
    G.hemi = new THREE.HemisphereLight(0x8080a0, 0x202020, 0.5);
    G.scene.add(G.hemi);
    G.sun = new THREE.DirectionalLight(0xffffff, 1);
    G.sun.castShadow = true;
    G.sun.shadow.mapSize.set(2048, 2048);
    const sc = G.sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 220;
    G.sun.shadow.bias = -0.0006; G.sun.shadow.normalBias = 0.04;
    G.scene.add(G.sun, G.sun.target);
    Input.init(canvas);
    Input.onUnlock = () => { if (this.state === 'playing' && !G.pvpUI?.wantsCursor) this.pause(); };
    Input.onLock = () => this.menus?.lockFallback(false);
    Touch.init(); Touch.onPause = () => this.pause(); // phones/tablets only
    G.camera.fov = viewFov(); G.camera.updateProjectionMatrix();
    G.audio = new Audio();
    G.audio.setVolume(G.settings.volume); G.audio.setMusicVolume(G.settings.music);
    this.menus = new Menus(this);
    _pm('mat0');
    await buildMaterials((p) => this.menus.loading(p * 0.8, 'Forging textures…'));
    _pm('mat1');
    this.menus.loading(0.85, 'Building the arena…');
    await nextFrame();
    G.fx = new FX(G.scene);
    G.lights = new LightPool(G.scene, 6, 6);
    G.enemies = new Enemies();
    G.player = new Player();
    G.hands = new Hands();
    G.spells = new Spells();
    G.director = new Director();
    G.hud = new HUD();
    R.setScenes(G.scene, G.camera, G.hands.scene, G.hands.camera);
    R.onResize = (w, h, pr) => { G.fx.setScale(h * pr, G.camera.fov); G.hands.setScale(h * pr); };
    this.applySettings();
    // menu backdrop: a slow orbit over a PvP arena
    this.menus.loading(0.92, 'Lighting the arena…');
    await nextFrame();
    _pm('sys1');
    const prevId = new URLSearchParams(location.search).get('preview');
    this.loadBackdrop(prevId && ARENAS[prevId] ? prevId : undefined);
    _pm('backdrop1');
    fillTexturesIn(G.scene); // only the textures the arena backdrop uses; the rest fill in the background
    _pm('tex1');
    this.menus.loading(1, 'Ready');
    await nextFrame();
    // warm up only the programs the opening title shot needs (camera at the start of the menu orbit)
    this.menuT = 0; this.placeMenuCam();
    R.bloomHold = true; R.bloom.enabled = false; // bloom programs compile after the title is up (R.warmBloom)
    _pm('warm0');
    R.render(0.016);
    _pm('warm1');
    this.state = 'menu';
    this.menus.showMenu();
    MapPreview.init(prevId && ARENAS[prevId] ? prevId : null);
    if (prevId && ARENAS[prevId]) { this.menus.hideAll(); MapPreview.open(prevId, false); } // ?preview=<mapId>: map preview screen
    requestAnimationFrame((t) => this.loop(t));
    // after the title is up: remaining textures + the rest of the arena's and the hands' programs, a little per frame
    fillAllTextures(); R.warmBloom().then(() => { Warm.run([G.scene]); if (G.hands?.scene) Warm.run([G.hands.scene], G.hands.scene); });
    G.autoQ = AutoQ; // UI: G.autoQ.setAuto(true|false), G.settings.autoQ
    window.__slinger = { Warm, G, game: this, Net, Pvp, Input, AutoQ, Touch, arenas: Object.keys(ARENAS) };
  },

  applySettings() {
    const S = G.settings;
    G.camera.fov = viewFov(); G.camera.updateProjectionMatrix();
    // quality: auto (probe + frame-time watchdog) unless the player picked one by hand
    if (!AutoQ.ready) { AutoQ.ready = true; AutoQ.init(); if (!AutoQ.on) AutoQ.manual(S.quality); }
    else AutoQ.manual(S.quality);
    G.audio.setVolume(S.volume); G.audio.setMusicVolume(S.music);
    document.body.classList.toggle('mmOff', S.minimap === false);
    if (G.renderer.needsMaterialUpdate) {
      G.scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true)); });
      G.renderer.needsMaterialUpdate = false;
    }
    G.renderer.resize();
    saveData('settings', S);
  },

  placeMenuCam() {
    const C = this.menuCam, a = this.menuT * C.speed;
    G.camera.position.set(C.cx + Math.sin(a) * C.r, C.h + Math.sin(this.menuT * 0.13) * 0.25, C.cz + Math.cos(a) * C.r);
    G.camera.lookAt(C.lx, C.ly, C.lz); G.camera.updateMatrixWorld();
  },
  // title backdrop: a slow orbit over an arena (?backdrop=<mapId> to preview another one). Arenas load with no match,
  // no G.pvp and no player in play, so the UI can call loadBackdrop(mapId) to fly through any of them.
  loadBackdrop(mapId) {
    G.hud.show(false);
    G.renderer.handPass.enabled = false;
    // UI 24: with no map given, the title rotates between the brighter arenas (director: the red Cinderworks read too dark)
    const BD = ['halcyon_atrium', 'helios_relay', 'ossuary_spire', 'sanctum_concourse'];
    this.bdI = ((this.bdI ?? Math.floor(Math.random() * BD.length)) + 1) % BD.length;
    const id = mapId || new URLSearchParams(location.search).get('backdrop') || BD[this.bdI];
    const def = ARENAS[id] || ARENAS.halcyon_atrium;
    const info = loadLevel(def);
    G.player.spawn(info.spawn.x, info.spawn.z, info.spawn.yaw);
    this.menuCam = { cx: 0, cz: 0, r: 14, h: 5.5, lx: 0, ly: 1.2, lz: 0, speed: 0.04, ...(def.menuCam || {}) };
    this.backdrop = true;
  },

  // PvP from the menu ("Enter the arena"): join or create a private room for this mode; the arena loads by
  // itself when the server starts the match (both teams full)
  startPvp(mode = '1v1') {
    if (G.pvp?.on) return;
    const n = G.net; if (!n) return;
    if (!n.active || !n.room || n.pvp !== mode) n.join({ create: true, mode });
    const cap = { '1v1': 2, '3v3': 6, '5v5': 10 }[mode] || 2;
    G.hud?.toast(`Waiting for players (${n.count?.() || 1}/${cap}). The match starts when both teams are full.`);
  },
  // gameplay 57: practice range, solo and offline (the real match rules run in the page): enterRange(mapId?, { drill, theme })
  enterRange(mapId, o) {
    if (G.pvp?.on && !G.range) return false;
    return Range.enter(mapId, o || {});
  },
  // offline bots: 1v1 / 3v3 / 5v5 against bots, the server's Match and bots running in the page (src/pvp/localmatch.js)
  enterBotMatch(mode) {
    if (G.pvp?.on) return false;
    return LocalMatch.enter(mode);
  },
  // PvP: straight into the arena once the match room fills (Net 'start' with pvp)
  async enterPvp(mapId) {
    const def = ARENAS[mapId] || ARENAS.crucible2;
    if (texturesPending()) await fillAllTextures();
    this.menus.hideAll();
    G.audio.init();
    this.backdrop = false;
    const info = loadLevel(def);
    G.spells.unlocked = new Set(['ember', 'storm', 'frost', 'tide']);
    G.spells.setUnstable(false);
    G.player.maxHealth = 100;
    G.player.spawn(info.spawn.x, info.spawn.z, info.spawn.yaw);
    G.stats = { kills: 0, shots: 0, hits: 0, time: 0, damageTaken: 0 };
    G.hud.setBoss(null); G.hud.setSubtitle(null);
    G.director.start(def, info);
    G.spells.theme = null; G.spells.bound = false; G.hands?.setGauntlets(true);
    G.audio.setMusicMode('boss');
    G.renderer.handPass.enabled = true;
    Warm.clear(); Warm.run([G.scene]); if (G.hands?.scene) Warm.run([G.hands.scene], G.hands.scene);
    await this.beginPlay();
  },

  async beginPlay() {
    G.audio.init();
    this.menus.hideAll();
    G.hud.show(true);
    G.hud.queueLocation(G.level);
    this.state = 'playing';
    G.paused = false;
    const ok = await Input.lock();
    Input.enabled = true;
    if (!ok || Input.lockFailed) this.menus.lockFallback(true);
  },

  pause() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    G.paused = true;
    Input.enabled = false;
    Input.unlock();
    this.menus.showPause();
  },
  async resume() {
    this.menus.hideAll();
    this.state = 'playing';
    G.paused = false;
    Input.keys.clear();
    const ok = await Input.lock();
    Input.enabled = true;
    if (!ok) this.menus.lockFallback(true);
  },
  quitToMenu() {
    if (G.range) Range.stop();
    if (LocalMatch.on) LocalMatch.stop();
    this.menus.hideAll();
    Input.enabled = false; Input.unlock();
    G.hud.show(false);
    this.state = 'menu';
    this.loadBackdrop();
    this.menus.showMenu();
  },
  loop(t) {
    requestAnimationFrame((tt) => this.loop(tt));
    if (this.lastT) AutoQ.frame(t - this.lastT, this.state);
    Touch.update();
    let dt = Math.min(0.05, (t - this.lastT) / 1000 || 0.016);
    this.lastT = t;
    const R = G.renderer;
    if (this.state === 'playing') {
      if (Input.hit('Escape') || Input.hit('KeyP')) { this.pause(); Input.endFrame(); return; }
      this.update(dt);
    } else if (this.state === 'menu' || this.state === 'loading') {
      this.menuT += dt;
      G.time += dt;
      if (this.backdrop || this.state === 'menu') {
        this.placeMenuCam();
      } else {
        G.player.updateCamera(0);
      }
      G.camera.updateMatrixWorld();
      this.envUpdate(dt);
      G.lights.update(dt, G.camera.position);
      Lod.update(dt);
      G.fx.update(dt, G.camera.position);
      G.audio.update(dt);
      Input.endFrame();
    } else {
      // paused: keep the scene alive but frozen
      const fade = Math.pow(0.9, dt * 60);
      R.U.uDamage.value *= fade;
      R.U.uWarp.value *= fade; R.U.uShock.value = 0; R.U.uGlitch.value = 0;
    }
    R.render(dt);
  },

  envUpdate(dt) {
    const cam = G.camera.position;
    if (G.sky) { G.sky.position.copy(cam); G.sky.material.uniforms.uTime.value = G.time; }
    // shadow camera follows the view, snapped to texels
    const P = this.state === 'playing' ? G.player.pos : new THREE.Vector3(0, 0, 0);
    const ts = 90 / G.sun.shadow.mapSize.x;
    const tx = Math.round(P.x / ts) * ts, tz = Math.round(P.z / ts) * ts;
    G.sun.target.position.set(tx, P.y, tz);
    G.sun.position.set(tx + G.sunDir.x * 100, P.y + G.sunDir.y * 100, tz + G.sunDir.z * 100);
    G.sun.target.updateMatrixWorld();
  },

  update(dt) {
    G.time += dt;
    G.stats.time += dt;
    const P = G.player, R = G.renderer;
    P.update(dt);
    G.camera.updateMatrixWorld();
    G.spells.update(dt);
    G.enemies.update(dt);
    G.director.update(dt);
    G.hands.update(dt);
    G.lights.update(dt, G.camera.position);
    Lod.update(dt);
    G.fx.update(dt, G.camera.position);
    this.envUpdate(dt);
    // audio
    // gameplay 65: ears follow the camera (spectate and kill cam look elsewhere than P.yaw)
    const cd = G.camera.getWorldDirection(this._ear || (this._ear = new THREE.Vector3()));
    G.audio.setListener(G.camera.position.x, G.camera.position.y, G.camera.position.z, Math.hypot(cd.x, cd.z) > 0.05 ? Math.atan2(-cd.x, -cd.z) : P.yaw);
    G.audio.setIntensity(G.enemies.intensity());
    G.audio.update(dt);
    this.ambT = (this.ambT ?? 0) - dt;
    if (this.ambT <= 0) {
      this.ambT = 1 + Math.random() * 3;
      const at = G.level.env.ambient;
      const p = { x: P.pos.x + (Math.random() - 0.5) * 30, y: P.pos.y + 2, z: P.pos.z + (Math.random() - 0.5) * 30 };
      G.audio.ambientTick(at === 'wind' ? 'fire' : at, p);
    }
    // post fx
    R.U.uTime.value = G.time;
    R.U.uDamage.value = Math.max(R.U.uDamage.value * Math.pow(0.02, dt), P.hurtT > 0 ? P.hurtT * 1.5 : 0);
    R.U.uLow.value = P.lowHealth;
    R.U.uFlash.value *= Math.pow(0.001, dt);
    // edge warp: boss presence > ready Wrath > low health
    const boss = G.hud.boss;
    let warp = 0;
    if (boss && !boss.dead && boss._dist < 40) { warp = 0.6 * (1 - boss._dist / 40) + 0.2; _wc.setRGB(0.62, 0.3, 1); }
    else if (P.wrath >= 100) { warp = 0.35; _wc.setRGB(...(ELEMENTS[G.spells.element]?.color || [1, 0.45, 0.15])); }
    else if (P.lowHealth > 0) { warp = P.lowHealth * 0.5; _wc.setRGB(1, 0.15, 0.1); }
    R.U.uWarp.value += (warp - R.U.uWarp.value) * Math.min(1, dt * 2.5);
    if (R.U.uShock.value === 0) R.U.uWarpColor.value.lerp(_wc, Math.min(1, dt * 3));
    R.tickFx(dt);
    G.hud.update(dt);
    Input.endFrame();
  },
};

game.boot().catch((e) => {
  console.error(e);
  const el = document.getElementById('loadTip');
  if (el) el.textContent = 'Failed to start: ' + e.message + ' (WebGL2 is required)';
});
