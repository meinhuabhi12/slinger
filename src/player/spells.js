// Spellcasting: three elements x (primary, secondary), wrath ultimate, projectiles, hitscan arcs.
import * as THREE from 'three';
import { Pvp } from '../pvp/pvp.js';
import { G } from '../game/ctx.js';
import { FEEL } from './feel.js';
import { Input } from '../engine/input.js';
import { T } from '../engine/materials.js';
import { ELEMENTS, ELEMENT_ORDER, elook } from './elements.js';
import { THEMES, allies } from './themes.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();

const PROJ = {
  ember: { speed: 70, dmg: 24, radius: 0.12, life: 2.0, color: [6, 2.4, 0.5], light: 0xff7a30, size: 0.13, trail: [[4, 1.6, 0.3], [1, 0.15, 0.02]], grav: 0, burn: 1.2 },
  fireball: { speed: 38, dmg: 70, radius: 0.32, life: 3.0, color: [8, 3, 0.6], light: 0xff6a20, size: 0.32, trail: [[5, 2, 0.4], [1.2, 0.2, 0.02]], grav: 5, explode: 4.6, burn: 3 },
  spark: { tier: 'heavy', speed: 55, dmg: 13, radius: 0.08, life: 0.38, color: [3, 4.5, 10], light: 0x7ab0ff, size: 0.07, trail: [[2, 3.5, 8], [0.3, 0.5, 1.5]], grav: 0, stun: 0.25 },
  shard: { speed: 85, dmg: FEEL.shard.dmg, radius: 0.1, life: 1.6, color: [2, 6, 8], light: 0x80f0ff, size: 0.1, trail: [[1.5, 4, 6], [0.2, 0.6, 0.9]], grav: 0, pierce: 2, slow: 2.0, shard: true },
  tide: { speed: 62, dmg: 14, radius: 0.14, life: 1.6, color: [1.2, 5.5, 4.2], light: 0x50ffd0, size: 0.12, trail: [[0.9, 4, 3], [0.1, 0.5, 0.4]], grav: 0, heal: 8, slow: 0.6 },
  lance: { tier: 'heavy', speed: 110, dmg: 70, radius: 0.22, life: 1.4, color: [2.5, 7, 10], light: 0x90f8ff, size: 0.2, trail: [[2, 6, 9], [0.3, 0.8, 1.2]], grav: 0, pierce: 8, freeze: 2.5, shard: true, lance: true },
};

let shardGeo = null, lanceGeo = null, orbGeo = null;

export class Spells {
  constructor() {
    this.list = [];
    this.element = 'ember';
    this.unlocked = new Set(['ember']);
    this.cd = 0; this.cd2 = 0; this.hand = 1;
    this.charging = false; this.chargeT = 0; this.chargeFrac = 0; this.chargeReady = false;
    this.arcHand = 1;
    this.unstable = false; this.heat = 0; this.nagT = 0;
    this.shots = 0; // primary casts, used by scripted steps
    this.theme = null; this.bound = true; // ch0 unbinds the graft until the altar
    this.qCd = 0; this.trail = []; this.trailT = 0; this.beacons = []; this.walls = []; this.fields = [];
    shardGeo ??= (() => { const g = new THREE.OctahedronGeometry(1, 0); g.scale(0.05, 0.05, 0.32); return g; })();
    lanceGeo ??= (() => { const g = new THREE.OctahedronGeometry(1, 0); g.scale(0.12, 0.12, 1.1); return g; })();
    orbGeo ??= new THREE.SphereGeometry(1, 10, 8);
  }
  reset() {
    for (const p of this.list) this._kill(p);
    this.list.length = 0;
    for (const w of this.walls) this._removeWall(w);
    for (const b of this.beacons) b.mesh.parent?.remove(b.mesh);
    this.walls.length = 0; this.beacons.length = 0; this.trail.length = 0; this.fields.length = 0; this.qCd = 0;
    this.charging = false; this.chargeT = 0; this.chargeFrac = 0; this.chargeReady = false; this.cd = 0; this.cd2 = 0;
  }
  unlock(id) { this.unlocked.add(id); }
  // bond a role: one element, its four skills
  applyTheme(id) {
    const th = THEMES[id]; if (!th) return;
    this.theme = th; this.bound = true; this.qCd = 0;
    this.unlocked = new Set([th.element]);
    this.element = th.element; this.charging = false;
    G.hands?.setElement(th.element);
    G.hud?.updateElements();
  }
  _nag(t) { if (this.nagT <= 0) { this.nagT = 6; G.hud?.hint(t, 4); } }
  setUnstable(v) { this.unstable = v; this.heat = 0; G.hands?.setGauntlets(!v); }
  select(id) {
    if (!this.unlocked.has(id) || id === this.element) return;
    this.element = id; this.charging = false; this.chargeT = 0; this.chargeFrac = 0; this.chargeReady = false;
    G.hands.setElement(id);
    G.audio.play('switch', null, 0.7, id === 'ember' ? 0.8 : id === 'storm' ? 1.2 : 1.5);
    G.hud?.setElement(id);
    G.renderer?.glitch(0.25);
  }
  // aim point under the crosshair
  aim(out) {
    const cam = G.camera;
    cam.getWorldDirection(_d);
    const o = cam.position;
    let best = 250;
    const hit = G.world.raycast(o.x, o.y, o.z, _d.x, _d.y, _d.z, best);
    if (hit) best = hit.t;
    const e = G.enemies.raycast(o, _d, best);
    if (e) best = e.t;
    return out.copy(o).addScaledVector(_d, Math.max(best, 2));
  }
  update(dt) {
    const P = G.player;
    this.cd -= dt; this.cd2 -= dt;
    this.heat = Math.max(0, this.heat - dt * 0.42); this.nagT -= dt;
    // projectiles always update
    this._updateProjectiles(dt);
    if (G.pvp?.on) { Pvp.update(dt); if (G.range) G.rangeMod?.update(dt); return; } // PvP weapons: server-tested shots (src/pvp/pvp.js); range readouts
    if (G.cine?.active) { this.charging = false; return; }
    if (!P.alive) { this.charging = false; return; }
    // element select
    if (Input.hit('Digit1')) this.select('ember');
    if (Input.hit('Digit2')) this.select('storm');
    if (Input.hit('Digit3')) this.select('frost');
    if (Input.hit('Digit4')) this.select('tide');
    if (Input.wheel) {
      const av = ELEMENT_ORDER.filter((e) => this.unlocked.has(e));
      const i = av.indexOf(this.element);
      this.select(av[(i + (Input.wheel > 0 ? 1 : -1) + av.length) % av.length]);
    }
    this._updateSkills(dt);
    if (!this.bound) {
      if (Input.leftPressed || Input.rightPressed || Input.hit('KeyQ') || Input.hit('KeyF')) this._nag('Your graft is unbound. Bond it at one of the altar cradles first.');
      return;
    }
    // signature skill
    this.qCd -= dt;
    if (Input.hit('KeyQ') && this.theme) {
      if (this.unstable && this.theme.id !== 'vanguard') this._nag('Your graft is too wild to shape that without the gauntlets.');
      else if (this.qCd > 0) { G.audio.play('empty'); G.hud?.toast(`${this.theme.name} skill ready in ${Math.ceil(this.qCd)}s`); }
      else this.castQ();
    }
    // wrath
    if (Input.hit('KeyF')) {
      if (this.unstable) this._nag('The graft won\'t gather without the gauntlets — no Wrath yet.');
      else if (P.wrath >= 100) this.castWrath();
      else G.audio.play('empty');
    }
    const el = this.element;
    // primary
    // the cooldown carries over between shots so the fire rate is the same at 30 or 240 Hz
    if (!Input.left || this.charging) this.cd = Math.max(this.cd, 0);
    if (Input.left && this.cd <= 0 && !this.charging) {
      if (el === 'ember' && this.unstable) { this.fire('ember', this.hand, 0.85); this.cd += 0.24; G.audio.play('ember', null, 0.6, 0.75 + Math.random() * 0.4); }
      else if (el === 'ember') { this.fire('ember', this.hand); this.cd += 0.19; G.audio.play('ember', null, 0.55, 0.9 + Math.random() * 0.2); }
      else if (el === 'storm') { this.arc(); this.cd += this.unstable ? 0.16 : 0.105; }
      else if (el === 'tide') { this.fire('tide', this.hand); this.cd += this.unstable ? 0.3 : 0.22; G.audio.play('frost', null, 0.45, 0.7 + Math.random() * 0.2); }
      else { this.fire('shard', this.hand); this.cd += this.unstable ? 0.45 : FEEL.shard.cd; G.audio.play('frost', null, 0.6); }
      if (this.unstable) {
        // ungoverned graft: wild aim, and the backlash comes up your arms
        this.heat += 0.19;
        if (this.heat > 1) {
          this.heat = 0.55;
          P.damage(5, null, 'burn');
          this._nag('Your hands are blistering — ease off!');
        }
      }
      this.shots++;
      if (el === 'ember') P.recoilYaw += this.hand * FEEL.emberYaw; // alternating side kick sells the two hands
      this.hand = -this.hand;
      P.recoil += FEEL.kick[el] ?? 0.6;
    }
    // secondary
    if (this.unstable && Input.rightPressed && el !== 'ember') { G.audio.play('empty'); this._nag('Without the gauntlets your graft won\'t hold a shape yet.'); }
    else if (el === 'frost') {
      if (Input.right && !this.charging && this.cd2 <= 0) {
        if (P.mana >= 35) { this.charging = true; this.chargeT = 0; this.chargeReady = false; G.audio.play('charge', null, 0.6); }
        else if (Input.rightPressed) { G.audio.play('empty'); G.hud?.flashMana(); }
      }
      if (this.charging) {
        this.chargeT += dt; this.chargeFrac = Math.min(1, this.chargeT / 1.1);
        // feel-3: tell the player the Lance is at full power (UI can pulse the crosshair on G.spells.chargeReady)
        if (this.chargeFrac >= 1 && !this.chargeReady) { this.chargeReady = true; G.audio.play('chargeReady', null, FEEL.chargeReady.vol); }
        if (!Input.right) {
          P.mana -= 35;
          this.fire('lance', 1, 1 + this.chargeFrac * 1.6);
          G.hands.castBoth(1.3);
          G.audio.play('lance', null, 0.9);
          P.addTrauma(0.15 + this.chargeFrac * 0.2, 'cast'); P.recoil += 3;
          this.charging = false; this.chargeFrac = 0; this.chargeReady = false; this.cd2 = 0.5; this.cd = 0.3;
        }
      }
    } else if (Input.rightPressed && this.cd2 <= 0) {
      if (el === 'ember') {
        if (this.unstable) { G.audio.play('empty'); this._nag('Without the gauntlets the flame won\'t hold a shape — no Fireball yet.'); }
        else if (P.mana >= 30) { P.mana -= 30; this.fire('fireball', this.hand); this.hand = -this.hand; this.cd2 = 0.8; G.audio.play('fireball', null, 0.9); P.recoil += FEEL.fireball.kick; P.addTrauma(FEEL.fireball.castShake, 'cast'); }
        else { G.audio.play('empty'); G.hud?.flashMana(); }
      } else if (el === 'storm') {
        if (P.mana >= 25) { P.mana -= 25; this.thunderclap(); this.cd2 = 0.75; }
        else { G.audio.play('empty'); G.hud?.flashMana(); }
      } else if (el === 'tide') {
        if (P.mana >= 30) { P.mana -= 30; this.tideShield(); this.cd2 = 1.2; }
        else { G.audio.play('empty'); G.hud?.flashMana(); }
      }
    }
  }
  fire(type, side, mult = 1) {
    const def = PROJ[type];
    G.stats.shots++;
    const from = G.hands.palmWorld(side, new THREE.Vector3());
    if (type === 'lance') from.copy(G.camera.position).add(G.camera.getWorldDirection(_c).multiplyScalar(0.6)).add(_b.set(0, -0.12, 0));
    const target = this.aim(_a);
    const dir = target.clone().sub(from).normalize();
    if (this.unstable) { dir.x += (Math.random() - 0.5) * 0.1; dir.y += (Math.random() - 0.5) * 0.08; dir.z += (Math.random() - 0.5) * 0.1; dir.normalize(); } // wild but hittable at 10-18 m
    if (type !== 'lance') G.hands.cast(side, type === 'fireball' ? 1.4 : 1);
    this.spawn(type, from, dir, mult);
    G.renderer.U.uFlash.value = Math.max(G.renderer.U.uFlash.value, type === 'fireball' ? 0.12 : 0.04);
    G.renderer.U.uFlashColor.value.setRGB(...elook(this.element).color);
  }
  spawn(type, from, dir, mult = 1) {
    const def = PROJ[type];
    let mesh;
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...def.color) });
    if (def.shard) {
      mesh = new THREE.Mesh(def.lance ? lanceGeo : shardGeo, mat);
      mesh.lookAt(_c.copy(dir));
      mesh.quaternion.setFromUnitVectors(_b.set(0, 0, 1), dir);
    } else {
      mesh = new THREE.Mesh(orbGeo, mat);
      mesh.scale.setScalar(def.size);
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: new THREE.Color(...def.color).multiplyScalar(0.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    halo.scale.setScalar(def.size * (def.lance ? 9 : 7) / (def.shard ? 1 : def.size));
    if (!def.shard) halo.scale.setScalar(7);
    mesh.add(halo);
    mesh.position.copy(from);
    G.levelRoot.add(mesh);
    const p = {
      type, def, mesh, pos: mesh.position, vel: dir.clone().multiplyScalar(def.speed), life: def.life,
      dmg: def.dmg * mult, pierce: def.pierce ?? 0, hitSet: new Set(), mult,
      light: G.lights.attach(mesh, def.light, def.lance ? 6 : 3, def.lance ? 10 : 7),
    };
    this.list.push(p);
    return p;
  }
  _kill(p) {
    G.lights.release(p.light);
    p.mesh.parent?.remove(p.mesh);
    p.mesh.material.dispose();
    p.mesh.children[0]?.material.dispose();
  }
  _updateProjectiles(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i];
      p.life -= dt;
      p.vel.y -= (p.def.grav || 0) * dt;
      const start = _a.copy(p.pos);
      const step = _b.copy(p.vel).multiplyScalar(dt);
      const len = step.length();
      const dir = _c.copy(step).divideScalar(len || 1);
      let dead = p.life <= 0;
      // world
      const wh = G.world.raycast(start.x, start.y, start.z, dir.x, dir.y, dir.z, len);
      let maxT = wh ? wh.t : len;
      // enemies along the segment (possibly several for piercing)
      if (p.def.heal) {
        for (const a of allies()) {
          if (a.downed || p.hitSet.has(a)) continue;
          _d.set(a.pos.x - start.x, a.pos.y + 1.1 - start.y, a.pos.z - start.z);
          const t = Math.max(0, Math.min(maxT, _d.dot(dir)));
          if (_d.addScaledVector(dir, -t).lengthSq() < 0.8 * 0.8) { p.hitSet.add(a); a.heal(p.def.heal); this._healChime(); G.fx.impact(start.clone().addScaledVector(dir, t), null, 'tide'); dead = true; maxT = t; break; }
        }
      }
      const hits = dead ? [] : G.enemies.segmentHits(start, dir, maxT, p.def.radius, p.hitSet);
      for (const h of hits) {
        if (p.hitSet.has(h.enemy)) continue;
        p.hitSet.add(h.enemy);
        const hp = _d.copy(start).addScaledVector(dir, h.t);
        if (p.def.explode) { p.pos.copy(hp); this.explode(p, hp); dead = true; break; }
        h.enemy.damage(p.dmg * h.mult, dir, this._elementOf(p.type), { burn: p.def.burn, slow: p.def.slow, freeze: p.def.freeze ? p.def.freeze * p.mult * 0.6 : 0, stun: p.def.stun, head: h.mult > 1, point: hp, tier: p.def.tier || (p.def.heal ? 'light' : undefined) });
        G.fx.impact(hp, null, this._elementOf(p.type));
        if (p.def.heal) G.player.heal(1.5); // a trickle of life back through the tide
        if (p.pierce > 0) { p.pierce--; p.dmg *= 0.85; }
        else { dead = true; p.pos.copy(hp); break; }
      }
      if (!dead && wh) {
        p.pos.copy(start).addScaledVector(dir, wh.t);
        if (p.def.explode) this.explode(p, p.pos);
        else {
          G.fx.impact(p.pos, { x: wh.nx, y: wh.ny, z: wh.nz }, this._elementOf(p.type));
          G.audio.play('hitWall', p.pos, 0.5);
        }
        dead = true;
      } else if (!dead) p.pos.add(step);
      if (p.def.shard) p.mesh.quaternion.setFromUnitVectors(_d.set(0, 0, 1), dir);
      // trail
      const tr = p.def.trail;
      const n = p.type === 'fireball' ? 6 : p.def.lance ? 8 : 3;
      for (let k = 0; k < n; k++) {
        const f = Math.random();
        G.fx.add.emit(start.x + step.x * f, start.y + step.y * f, start.z + step.z * f,
          (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6 + (p.type === 'ember' || p.type === 'fireball' ? 0.8 : 0), (Math.random() - 0.5) * 0.6,
          0.15 + Math.random() * 0.25, p.def.size * (p.type === 'fireball' ? 3 : 2.2), 0.02, tr[0], tr[1], 0.9, 0, 1);
      }
      if (dead) { this._kill(p); this.list.splice(i, 1); }
    }
  }
  _elementOf(type) { return type === 'ember' || type === 'fireball' ? 'ember' : type === 'spark' ? 'storm' : type === 'tide' ? 'tide' : 'frost'; }
  explode(p, pos) {
    const r = p.def.explode;
    G.fx.explosion(pos, r, 'fire');
    G.audio.play('explosion', pos, 1);
    const d = pos.distanceTo(G.camera.position);
    if (d < FEEL.fireball.blastRange) G.player.addTrauma(FEEL.fireball.blastShake * (1 - 0.5 * d / FEEL.fireball.blastRange), 'blast'); // weight on impact
    G.enemies.radiusDamage(pos, r, p.dmg, 'ember', { burn: p.def.burn, knock: 7, tier: 'heavy' });
  }
  arc() {
    const P = G.player;
    const side = this.arcHand; this.arcHand = -side;
    G.hands.cast(side, 0.6);
    G.stats.shots++;
    G.audio.play('storm', null, 0.5, 0.9 + Math.random() * 0.3);
    const from = G.hands.palmWorld(side, new THREE.Vector3());
    const cam = G.camera; cam.getWorldDirection(_d);
    const o = cam.position;
    const range = 38;
    let end = o.clone().addScaledVector(_d, range);
    const wh = G.world.raycast(o.x, o.y, o.z, _d.x, _d.y, _d.z, range);
    const maxT = wh ? wh.t : range;
    // aim cone for lightning (FEEL.arcCone, narrower since feel-1 so headshots are earned)
    let e = G.enemies.raycast(o, _d, maxT, FEEL.arcCone);
    let target = null;
    if (e) { target = e.enemy; end = o.clone().addScaledVector(_d, e.t); }
    else if (wh) end = o.clone().addScaledVector(_d, wh.t);
    this._bolt(from, end);
    if (target) {
      target.damage(15, _d.clone(), 'storm', { stun: 0.12, head: e.mult > 1, point: end });
      // chain
      let last = target, lastPos = end.clone();
      const hit = new Set([target]);
      for (let k = 0; k < 2; k++) {
        const n = G.enemies.nearest(lastPos, 9, hit);
        if (!n) break;
        hit.add(n);
        const np = n.center(new THREE.Vector3());
        this._bolt(lastPos, np);
        n.damage(10, np.clone().sub(lastPos).normalize(), 'storm', { stun: 0.1, point: np, tier: 'light' });
        lastPos = np; last = n;
      }
    } else {
      G.fx.impact(end, wh ? { x: wh.nx, y: wh.ny, z: wh.nz } : null, 'storm');
    }
    G.lights.flash(from.clone().lerp(end, 0.3), 0x80b0ff, 6, 10, 0.08);
  }
  _bolt(a, b, hdr) { // hdr: my element skin's colour (gameplay 60), else the standard storm blue
    const pts = [];
    const n = Math.max(4, Math.min(14, Math.floor(a.distanceTo(b) / 1.6)));
    const dir = b.clone().sub(a);
    const len = dir.length();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = a.clone().addScaledVector(dir, t);
      if (i > 0 && i < n) { const j = Math.min(0.5, len * 0.04); p.x += (Math.random() - 0.5) * j; p.y += (Math.random() - 0.5) * j; p.z += (Math.random() - 0.5) * j; }
      pts.push(p);
    }
    const c = hdr ? [hdr[0] * 1.1, hdr[1] * 1.1, hdr[2] * 1.1] : [2.5, 4, 10], c2 = hdr ? hdr.map((v) => v * 0.4) : [0.8, 1.4, 4];
    G.fx.lightning(pts, c, 0.025, 0.08);
    G.fx.lightning(pts, c2, 0.07, 0.06);
    for (let i = 1; i < pts.length; i += 2) G.fx.add.emit(pts[i].x, pts[i].y, pts[i].z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.15, 0.08, 0.01, [3, 4, 9], [0.5, 0.8, 2], 1, 3, 1);
  }
  thunderclap() {
    const P = G.player;
    G.hands.castBoth(1.3);
    G.audio.play('thunderclap', null, 1);
    P.addTrauma(FEEL.thunderclapShake, 'cast'); P.recoil += 3;
    const cam = G.camera; cam.getWorldDirection(_d);
    const right = _c.set(Math.cos(P.yaw), 0, -Math.sin(P.yaw));
    const up = _b.crossVectors(right, _d).normalize();
    for (let i = 0; i < 11; i++) {
      const from = G.hands.palmWorld(i % 2 ? 1 : -1, new THREE.Vector3());
      const d = _d.clone().addScaledVector(right, (Math.random() - 0.5) * 0.32).addScaledVector(up, (Math.random() - 0.5) * 0.22).normalize();
      this.spawn('spark', from, d);
    }
    G.stats.shots++;
    G.lights.flash(cam.position.clone().addScaledVector(_d, 2), 0x80b0ff, 30, 16, 0.2);
    G.renderer.U.uFlash.value = 0.2; G.renderer.U.uFlashColor.value.setRGB(0.5, 0.7, 1);
  }
  // ---------- role skills ----------
  // a point on the floor under the crosshair (max range), for beacons, walls and fields
  _groundAim(maxD, out) {
    const cam = G.camera; cam.getWorldDirection(_d);
    const o = cam.position;
    const hit = G.world.raycast(o.x, o.y, o.z, _d.x, _d.y, _d.z, maxD);
    const t = hit ? Math.max(0.5, hit.t - 0.4) : maxD;
    out.copy(o).addScaledVector(_d, t);
    out.y = G.world.groundHeight(out.x, out.z, out.y + 1);
    return out;
  }
  _allyInSights(maxD, cone, wantDowned) {
    const cam = G.camera; cam.getWorldDirection(_d);
    let best = null, bd = cone;
    for (const a of allies()) {
      if (!!a.downed !== wantDowned) continue;
      _c.set(a.pos.x - cam.position.x, a.pos.y + 1 - cam.position.y, a.pos.z - cam.position.z);
      const dist = _c.length(); if (dist > maxD) continue;
      const ang = Math.acos(Math.min(1, _c.dot(_d) / (dist || 1)));
      if (ang < bd && G.world.los(cam.position.x, cam.position.z, a.pos.x, a.pos.z)) { bd = ang; best = a; }
    }
    return best;
  }
  castQ() {
    const P = G.player, id = this.theme.id;
    if (id === 'vanguard') {
      // Flame Dash: dash and leave a burning trail behind you
      P.dashReq = true; this.trailT = 0.22; this.qCd = 2.5;
      G.audio.play('fireball', null, 0.5, 1.4);
    } else if (id === 'conductor') {
      // Static Beacon: reveals foes through walls and marks them for bonus damage
      const pos = this._groundAim(28, new THREE.Vector3());
      this.spawnBeacon(pos, 8);
      G.audio.play('thunderclap', pos, 0.6, 1.5); G.hands.castBoth(0.8);
      this.qCd = 14;
    } else if (id === 'warden') {
      // Ice Wall: a 7 m wall across your line of sight, for 8 s
      const pos = this._groundAim(16, new THREE.Vector3());
      this.spawnIceWall(pos, P.yaw, 8);
      G.audio.play('lance', pos, 0.8, 0.7); G.hands.castBoth(1);
      this.qCd = 12;
    } else if (id === 'mender') {
      // Lifeline: revive a downed ally at range; with no one down, a quick heal pulse
      const a = this._allyInSights(30, 0.25, true);
      if (a) {
        a.revive();
        this._bolt(G.hands.palmWorld(1, new THREE.Vector3()), new THREE.Vector3(a.pos.x, a.pos.y + 1, a.pos.z));
        G.hud?.toast(`Lifeline: ${a.name || 'ally'} is back up`);
        this.qCd = 25;
      } else {
        P.heal(30);
        for (const b of allies()) if (!b.downed && (b.pos.x - P.pos.x) ** 2 + (b.pos.z - P.pos.z) ** 2 < 100) b.heal(30);
        G.fx.ring(new THREE.Vector3(P.pos.x, P.pos.y + 0.1, P.pos.z), 0.5, 10, 0.7, new THREE.Color(0.4, 2, 1.5), 0.8);
        this.qCd = 18;
      }
      G.audio.play('chime', null, 0.7, 1.2); G.hands.castBoth(1);
      G.renderer.U.uFlash.value = Math.max(G.renderer.U.uFlash.value, 0.08); G.renderer.U.uFlashColor.value.setRGB(0.3, 1, 0.8);
    }
  }
  // feel-3: a soft chime when a Tide bolt heals an ally, climbing in pitch over a run of heals
  _healChime() {
    const H = FEEL.healChime, now = G.time;
    this.healRun = now - (this.healAt ?? -99) < H.chainGap ? Math.min(H.max, (this.healRun || 0) + 1) : 0;
    this.healAt = now;
    G.audio.play('healChime', null, H.vol, 1 + this.healRun * H.step);
  }
  // Static Beacon at pos (also used by PvP for anyone's beacon)
  spawnBeacon(pos, secs = 8) {
    const mesh = new THREE.Group();
    const core = new THREE.Mesh(orbGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 4, 10) })); core.scale.setScalar(0.18); core.position.y = 1.1; mesh.add(core);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.glow, color: new THREE.Color(0.6, 1, 2.5), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); halo.scale.setScalar(2.2); halo.position.y = 1.1; mesh.add(halo);
    mesh.position.copy(pos); G.levelRoot.add(mesh);
    this.beacons.push({ pos: mesh.position, mesh, t: secs, tick: 0, light: G.lights.attach(core, 0x80b0ff, 4, 9) });
    G.fx.ring(new THREE.Vector3(pos.x, pos.y + 0.1, pos.z), 0.5, 14, 0.8, new THREE.Color(0.5, 0.8, 2), 0.8);
  }
  // Ice Wall: a 7 m wall centred at pos, across the caster's view (yaw), with collision
  // o (PvP Earth): { len, h, th, stone: true } builds a block of stone instead of ice (Stone Pillar, Bastion)
  spawnIceWall(pos, yaw, secs = 8, o = null) {
    const len = o?.len ?? 7, h = o?.h ?? 3.2, th = o?.th ?? 0.7, ux = Math.cos(yaw), uz = -Math.sin(yaw);
    const mat = o?.stone
      ? new THREE.MeshStandardMaterial({ color: 0x8a7552, emissive: new THREE.Color(0.12, 0.08, 0.02), roughness: 0.95, metalness: 0 })
      : new THREE.MeshStandardMaterial({ color: 0x9fe8ff, emissive: new THREE.Color(0.15, 0.45, 0.6), roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.82 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, h, th), mat);
    mesh.position.set(pos.x, pos.y + h / 2, pos.z); mesh.rotation.y = yaw; mesh.castShadow = true;
    G.levelRoot.add(mesh);
    const cols = [];
    const rad = Math.max(0.42, th / 2);
    for (let k = -len / 2; k <= len / 2 + 0.01; k += Math.max(0.5, rad)) cols.push(G.world.addCircle(pos.x + ux * k, pos.z + uz * k, rad, pos.y - 1, pos.y + h));
    this.walls.push({ mesh, cols, t: secs, pos: mesh.position.clone() });
    G.fx.add.burst(mesh.position, 80, o?.stone ? { speed: 4, life: [0.3, 0.9], size: [0.25, 0.05], c0: [3, 2.2, 1], c1: [0.5, 0.4, 0.2], drag: 2.5, radius: 2.5 } : { speed: 4, life: [0.3, 0.9], size: [0.2, 0.04], c0: [2.5, 6, 8], c1: [0.3, 0.8, 1.2], drag: 2.5, radius: 2.5 });
  }
  // drop every lingering skill object (PvP round reset)
  clearSkills() {
    for (const w of this.walls) this._removeWall(w);
    for (const b of this.beacons) { G.lights.release(b.light); b.mesh.parent?.remove(b.mesh); }
    this.walls = []; this.beacons = []; this.trail = []; this.fields = []; this.trailT = 0;
  }
  tideShield() {
    const P = G.player;
    const a = this._allyInSights(25, 0.12, false);
    if (a) { a.shield?.(40, 6); G.hud?.toast(`Tide Shield on ${a.name || 'ally'}`); }
    else P.addShield(40, 6);
    const c = a ? new THREE.Vector3(a.pos.x, a.pos.y + 0.1, a.pos.z) : new THREE.Vector3(P.pos.x, P.pos.y + 0.1, P.pos.z);
    G.fx.ring(c, 0.3, 2.4, 0.5, new THREE.Color(0.4, 2, 1.6), 0.9);
    G.audio.play('orb', null, 0.6, 1.3); G.hands.castBoth(0.9);
    G.renderer.U.uFlash.value = Math.max(G.renderer.U.uFlash.value, 0.06); G.renderer.U.uFlashColor.value.setRGB(0.3, 1, 0.8);
  }
  _removeWall(w) {
    for (const c of w.cols) G.world.remove(c);
    w.mesh.parent?.remove(w.mesh); w.mesh.geometry.dispose(); w.mesh.material.dispose();
  }
  _updateSkills(dt) {
    const P = G.player;
    // Flame Dash trail: drop embers while dashing, each burns for 3 s
    if (this.trailT > 0) {
      this.trailT -= dt;
      const last = this.trail[this.trail.length - 1];
      if (!last || (last.x - P.pos.x) ** 2 + (last.z - P.pos.z) ** 2 > 1.4) this.trail.push({ x: P.pos.x, y: P.pos.y, z: P.pos.z, t: 3, tick: 0 });
    }
    for (let i = this.trail.length - 1; i >= 0; i--) {
      const f = this.trail[i];
      f.t -= dt; f.tick -= dt;
      if (Math.random() < dt * 22) G.fx.add.emit(f.x + (Math.random() - 0.5) * 0.9, f.y + 0.1, f.z + (Math.random() - 0.5) * 0.9, 0, 1.4 + Math.random(), 0, 0.5, 0.3, 0.04, [4, 1.6, 0.3], [1, 0.15, 0], 0.9, -1, 0.4);
      if (f.tick <= 0) { f.tick = 0.4; _a.set(f.x, f.y + 0.5, f.z); G.enemies.radiusDamage(_a, 1.7, 7, 'ember', { burn: 2 }); }
      if (f.t <= 0) this.trail.splice(i, 1);
    }
    // Static Beacons: mark everything within 14 m
    for (let i = this.beacons.length - 1; i >= 0; i--) {
      const b = this.beacons[i];
      b.t -= dt; b.tick -= dt;
      b.mesh.children[0].position.y = 1.1 + Math.sin(G.time * 4) * 0.08;
      if (b.tick <= 0) {
        b.tick = 0.25;
        for (const e of G.enemies.list) if (!e.dead && (e.pos.x - b.pos.x) ** 2 + (e.pos.z - b.pos.z) ** 2 < 14 * 14) e.marked = 0.6;
        if (Math.random() < 0.5) this._bolt(_a.set(b.pos.x, b.pos.y + 1.1, b.pos.z), _b.set(b.pos.x + (Math.random() - 0.5) * 3, b.pos.y + 0.05, b.pos.z + (Math.random() - 0.5) * 3));
      }
      if (b.t <= 0) { G.lights.release(b.light); b.mesh.parent?.remove(b.mesh); this.beacons.splice(i, 1); }
    }
    // Ice Walls melt after 8 s
    for (let i = this.walls.length - 1; i >= 0; i--) {
      const w = this.walls[i];
      w.t -= dt;
      if (w.t < 1) w.mesh.material.opacity = 0.82 * w.t;
      if (w.t <= 0) {
        G.fx.add.burst(w.pos, 60, { speed: 3, life: [0.3, 0.8], size: [0.18, 0.04], c0: [2.5, 6, 8], c1: [0.3, 0.8, 1.2], grav: 8, drag: 1, radius: 2.5 });
        G.audio.play('shatter', w.pos, 0.6);
        this._removeWall(w); this.walls.splice(i, 1);
      }
    }
    // lingering ultimate fields (Tempest, Rainfall)
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const f = this.fields[i];
      f.t -= dt; f.tick -= dt;
      if (f.tick <= 0) { f.tick = f.every; f.fn(f); }
      if (f.t <= 0) this.fields.splice(i, 1);
    }
  }
  castWrath() {
    const id = this.theme?.id;
    if (id === 'conductor') return this._tempest();
    if (id === 'warden') return this._whiteout();
    if (id === 'mender') return this._rainfall();
    return this._nova(); // Vanguard's Inferno (and anyone without a role)
  }
  _ultStart(color) {
    const P = G.player;
    P.wrath = 0;
    G.hands.onWrath();
    G.audio.play('wrath', null, 1);
    P.addTrauma(0.5, 'ult');
    G.renderer.U.uFlash.value = 0.12; G.renderer.U.uFlashColor.value.setRGB(...color);
    G.renderer.shock(new THREE.Color(...color));
  }
  // Tempest: a storm field at the crosshair that stuns and shocks everything inside for 6 s
  _tempest() {
    this._ultStart(ELEMENTS.storm.color);
    const c = this._groundAim(30, new THREE.Vector3());
    G.fx.explosion(_a.copy(c).setY(c.y + 1), 4, 'storm');
    G.audio.play('thunder', c, 1, 1);
    this.fields.push({ t: 6, tick: 0, every: 0.5, fn: () => {
      G.enemies.radiusDamage(_a.copy(c).setY(c.y + 1), 9, 16, 'storm', { stun: 0.9, noFalloff: true });
      G.fx.ring(_b.copy(c).setY(c.y + 0.1), 8.5, 9, 0.5, new THREE.Color(0.5, 0.8, 2), 0.6);
      const x = c.x + (Math.random() - 0.5) * 14, z = c.z + (Math.random() - 0.5) * 14;
      const pts = []; for (let k = 0; k <= 7; k++) pts.push(new THREE.Vector3(x + (Math.random() - 0.5) * (1 - k / 7) * 2, c.y + 14 * (1 - k / 7), z + (Math.random() - 0.5) * (1 - k / 7) * 2));
      G.fx.lightning(pts, [2.5, 4, 10], 0.06, 0.15);
      if (Math.random() < 0.4) G.audio.play('thunder', c, 0.4, 1.4);
    } });
  }
  // Whiteout: everything around you freezes solid
  _whiteout() {
    const P = G.player;
    this._ultStart(ELEMENTS.frost.color);
    const pos = _a.set(P.pos.x, P.pos.y + 0.15, P.pos.z).clone();
    G.fx.ring(pos, 1, 16, 0.8, new THREE.Color(1.5, 4, 5), 1);
    G.fx.add.burst(pos, 160, { speed: 14, life: [0.5, 1.3], size: [0.3, 0.06], c0: [2.5, 6, 8], c1: [0.6, 1, 1.2], drag: 2.2, radius: 2 });
    G.audio.play('lance', null, 1, 0.5);
    G.enemies.radiusDamage(pos, 16, 90, 'frost', { freeze: 5, knock: 4, noFalloff: true });
  }
  // Rainfall: heals and cleanses the whole squad nearby, and the Turned caught in it slow down
  _rainfall() {
    const P = G.player;
    this._ultStart(ELEMENTS.tide.color);
    const c = new THREE.Vector3(P.pos.x, P.pos.y, P.pos.z);
    G.fx.ring(_a.copy(c).setY(c.y + 0.1), 1, 14, 0.9, new THREE.Color(0.4, 2, 1.6), 1);
    G.audio.play('splash', null, 1, 0.8);
    P.heal(70); P.slowT = 0;
    for (const a of allies()) if ((a.pos.x - c.x) ** 2 + (a.pos.z - c.z) ** 2 < 14 * 14) { if (a.downed) a.revive(); else a.heal(70); a.cleanse?.(); }
    this.fields.push({ t: 6, tick: 0, every: 0.25, fn: () => {
      for (let k = 0; k < 14; k++) G.fx.add.emit(c.x + (Math.random() - 0.5) * 26, c.y + 7, c.z + (Math.random() - 0.5) * 26, 0, -14, 0, 0.6, 0.05, 0.02, [1, 4, 3.5], [0.2, 0.6, 0.6], 0.8, 0, 0);
      G.enemies.radiusDamage(_a.copy(c).setY(c.y + 1), 13, 4, 'tide', { slow: 1, noFalloff: true });
    } });
  }
  // Inferno (Vanguard): fire nova that sets everything alight
  _nova() {
    const P = G.player;
    P.wrath = 0;
    G.hands.onWrath();
    G.audio.play('wrath', null, 1);
    const pos = P.pos.clone(); pos.y += 1;
    const e = ELEMENTS[this.element];
    // nova: a ring of blasts around the caster (never on the camera, which would white out the view)
    const kind = { ember: 'fire', storm: 'storm', frost: 'frost' }[this.element] || 'fire';
    for (let k = 0; k < 7; k++) {
      const a = P.yaw + (k / 7) * Math.PI * 2;
      const bp = new THREE.Vector3(pos.x - Math.sin(a) * 6.5, P.pos.y + 0.6, pos.z - Math.cos(a) * 6.5);
      G.enemies.delay(k * 0.025, () => G.fx.explosion(bp, 2.4, kind, true));
    }
    pos.y = P.pos.y + 0.15;
    G.fx.ring(pos, 1, 16, 0.7, new THREE.Color(...e.color), 1);
    G.fx.ring(pos, 0.5, 11, 0.9, new THREE.Color(1, 0.9, 0.7), 0.7);
    G.fx.add.burst(pos, 140, { speed: 16, life: [0.4, 1.0], size: [0.35, 0.05], c0: e.hdr.map((v) => v * 0.6), c1: e.color, drag: 2.5, radius: 1.5 });
    G.lights.flash(pos, new THREE.Color(...e.color), 40, 30, 0.6);
    P.addTrauma(0.7, 'ult');
    G.renderer.U.uFlash.value = 0.14; G.renderer.U.uFlashColor.value.setRGB(...e.color);
    G.renderer.shock(new THREE.Color(...e.color));
    G.enemies.radiusDamage(pos, 13, 170, this.element, { knock: 16, burn: this.element === 'ember' ? 6 : 0, freeze: this.element === 'frost' ? 3 : 0, stun: this.element === 'storm' ? 1.5 : 0, noFalloff: true });
  }
}
