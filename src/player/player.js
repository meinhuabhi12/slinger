// First-person player controller: movement, jumping, dash, health/mana/wrath, camera shake.
import * as THREE from 'three';
import { FEEL } from './feel.js';
import { G } from '../game/ctx.js';
import { allies } from './themes.js';
import { Input } from '../engine/input.js';

const EYE = 1.68, RADIUS = 0.38, HEIGHT = 1.8, CROUCH_DROP = 0.6; // crouching lowers the eye and the body by 0.6 m

export class Player {
  constructor() {
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.onGround = true;
    this.maxHealth = 100; this.health = 100;
    this.maxMana = 100; this.mana = 100;
    this.wrath = 0;
    this.alive = true;
    this.dashCd = 0; this.dashT = 0; this.dashDir = new THREE.Vector3();
    this.trauma = 0;
    this.bobPhase = 0; this.bobAmt = 0; this.stepDist = 0;
    this.recoil = 0; this.recoilYaw = 0;
    this.speed = 0;
    this.lookDX = 0; this.lookDY = 0;
    this.hurtT = 0; this.lowHealth = 0;
    this.invuln = 0;
    this.inWater = false;
    this.landT = 0;
    this.slowT = 0;
  }
  spawn(x, z, yaw = 0) {
    this.pos.set(x, G.world.groundHeight(x, z) + 0.01, z);
    this.vel.set(0, 0, 0);
    this.yaw = yaw; this.pitch = 0;
    this.health = this.maxHealth; this.mana = this.maxMana;
    this.alive = true; this.trauma = 0; this.hurtT = 0; this.invuln = 1;
    this.downed = false; this.bleed = 0; this.shield = 0; this.shieldT = 0; this.dashReq = false;
    this.updateCamera(0);
  }
  forward(out) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  eye(out) { return out.set(this.pos.x, this.pos.y + EYE - CROUCH_DROP * (this.crouchK || 0), this.pos.z); }

  update(dt) {
    const S = G.settings;
    if (G.cine?.active) {
      G.cine.drive(this, dt);
      this.updateCamera(dt);
      if (G.cine.roll) G.camera.rotation.z += G.cine.roll;
      this.invuln = Math.max(this.invuln, 0.2);
      return;
    }
    // look
    // hold right mouse button (touch: the ZOOM button): zoom (narrow FOV, lower sensitivity, eased in and out)
    const zWant = this.alive && (Input.right || (Input.touch && Input.down('KeyZ'))) && !G.cine?.active ? 1 : 0;
    this.zoomK = (this.zoomK || 0) + (zWant - (this.zoomK || 0)) * Math.min(1, dt * 14);
    const sens = 0.0022 * S.sens * (1 - 0.6 * this.zoomK);
    let dx = Input.dx + Input.edgeTurn(dt), dy = Input.dy;
    if (Input.down('ArrowLeft')) dx -= 900 * dt; if (Input.down('ArrowRight')) dx += 900 * dt;
    if (Input.down('ArrowUp')) dy -= 600 * dt; if (Input.down('ArrowDown')) dy += 600 * dt;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens * (S.sensY ?? 1) * (S.invertY ? -1 : 1); // gameplay 63: vertical sensitivity ratio
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch));
    this.lookDX = dx * sens; this.lookDY = dy * sens;
    if (this.shieldT > 0) { this.shieldT -= dt; if (this.shieldT <= 0) this.shield = 0; }
    if (this.reviveT > 0 && (this.reviveAge = (this.reviveAge || 0) + dt) > 0.4) { this.reviveT = 0; this.reviver = null; } // reviver let go
    if (this.downed) {
      // downed, not dead: crawl-cam, bleed out unless a teammate revives you
      this.bleed -= dt;
      if (this.bleed <= 0 || !allies().some((a) => !a.downed)) { this.downed = false; this.die(true); }
    }
    if (!this.alive) { this.updateCamera(dt); return; }

    // movement input
    let ix = 0, iz = 0;
    if (Input.down('KeyW')) iz -= 1; if (Input.down('KeyS')) iz += 1;
    if (Input.down('KeyA')) ix -= 1; if (Input.down('KeyD')) ix += 1;
    let len = Math.hypot(ix, iz);
    if (len > 0) { ix /= len; iz /= len; }
    else if (Input.moveX || Input.moveZ) { ix = Input.moveX; iz = Input.moveZ; len = Math.hypot(ix, iz); } // touch stick: analog, partial push walks slower
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wx = ix * cos + iz * sin, wz = -ix * sin + iz * cos;
    const sprint = Input.down('ShiftLeft') || Input.down('ShiftRight') || Input.sprint;
    // gameplay 65: hold C to walk (quiet footsteps) in PvP; the practice range keeps C for its cooldown toggle
    this.walking = !sprint && !!G.pvp?.on && !G.range && Input.down('KeyC');
    // hold Ctrl or V to crouch (PvP): lower eye and hitbox, slow. Stays down while there is no room to stand.
    const want = this.alive && !!G.pvp?.on && (Input.down('ControlLeft') || Input.down('ControlRight') || Input.down('KeyV'));
    const noRoom = (this.crouchK || 0) > 0.5 && G.world.ceilingAt(this.pos.x, this.pos.z, this.pos.y + 0.5) < this.pos.y + HEIGHT;
    this.crouching = want || (!!this.crouching && this.alive && noRoom);
    this.crouchK = (this.crouchK || 0) + ((this.crouching ? 1 : 0) - (this.crouchK || 0)) * Math.min(1, dt * 14);
    const H = HEIGHT - CROUCH_DROP * this.crouchK;
    let maxSpeed = this.crouching ? 3.0 : sprint && iz < 0 ? 9.2 : this.walking ? 3.4 : 6.2;
    if (G.spells && G.spells.charging) maxSpeed *= 0.6;
    this.inWater = this.pos.y < G.world.waterLevel - 0.15;
    if (this.inWater) maxSpeed *= 0.62;
    if (this.slowT > 0) { this.slowT -= dt; maxSpeed *= 0.55; }

    this.dashCd -= dt;
    // Q belongs to the role's signature skill (spells.js); only the Vanguard's Flame Dash asks for a dash
    if (this.dashReq && this.dashCd <= 0) {
      this.dashSpeed = 26; this.dashT = 0.18; this.dashCd = 1.1; this.fovT = 0; // feel-2: FOV punch
      if (len > 0) this.dashDir.set(wx, 0, wz); else this.forward(this.dashDir);
      G.audio.play('dash');
      G.hands?.onDash();
      G.fx.add.burst(new THREE.Vector3(this.pos.x, this.pos.y + 1, this.pos.z), 20, { speed: 2, life: [0.2, 0.5], size: [0.3, 0.05], c0: [1.5, 1.5, 2], c1: [0.2, 0.2, 0.3], drag: 3 });
    }
    this.dashReq = false;
    // frame-rate independence: horizontal motion is integrated exactly (constant acceleration toward the target
    // velocity), and the dash gets exactly its 0.18 s at 26 m/s whatever the frame length
    const accel = this.onGround ? 60 : 14, tx = wx * maxSpeed, tz = wz * maxSpeed;
    let mx = 0, mz = 0, T = dt;
    if (this.dashT > 0) {
      const d = Math.min(dt, this.dashT);
      this.dashT -= dt; T = dt - d;
      const ds = this.dashSpeed || 26; this.vel.x = this.dashDir.x * ds; this.vel.z = this.dashDir.z * ds;
      mx = this.vel.x * d; mz = this.vel.z * d;
      this.invuln = Math.max(this.invuln, 0.05);
    }
    if (T > 0) {
      const ddx = tx - this.vel.x, ddz = tz - this.vel.z, dl = Math.hypot(ddx, ddz);
      const tr = dl / accel; // time to reach the target velocity
      if (tr >= T) {
        const k = (accel * T) / (dl || 1);
        mx += (this.vel.x + ddx * k * 0.5) * T; mz += (this.vel.z + ddz * k * 0.5) * T;
        this.vel.x += ddx * k; this.vel.z += ddz * k;
      } else {
        mx += (this.vel.x + ddx * 0.5) * tr + tx * (T - tr); mz += (this.vel.z + ddz * 0.5) * tr + tz * (T - tr);
        this.vel.x = tx; this.vel.z = tz;
      }
    }
    // jump & gravity
    if (Input.hit('Space') && this.onGround) {
      this.vel.y = this.inWater ? 5.5 : 7.8; this.onGround = false;
      G.audio.play('jump', null, 0.6);
    }
    const vy0 = this.vel.y; // after the jump impulse
    this.vel.y -= 22 * dt;

    // integrate horizontal with substeps
    const hx = mx, hz = mz;
    const steps = Math.max(1, Math.ceil(Math.hypot(hx, hz) / 0.25));
    for (let i = 0; i < steps; i++) {
      this.pos.x += hx / steps; this.pos.z += hz / steps;
      G.world.collide(this.pos, RADIUS, this.pos.y, HEIGHT - CROUCH_DROP * (this.crouchK || 0), 0.55);
    }
    // vertical
    this.pos.y += (vy0 + this.vel.y) / 2 * dt; // exact under constant gravity
    const ceil = G.world.ceilingAt(this.pos.x, this.pos.z, this.pos.y + 0.5);
    const Hc = HEIGHT - CROUCH_DROP * (this.crouchK || 0);
    if (this.pos.y + Hc > ceil) { this.pos.y = ceil - Hc; if (this.vel.y > 0) this.vel.y = 0; }
    const gh = G.world.groundHeight(this.pos.x, this.pos.z, this.pos.y + 0.05, 0.55);
    const wasGround = this.onGround;
    if (this.pos.y <= gh + 0.001) {
      if (!wasGround && this.vel.y < -9) { this.landT = Math.min(1, -this.vel.y / 20); G.audio.play('step', null, 0.8, 0.7); }
      this.pos.y = gh; this.vel.y = 0; this.onGround = true;
    } else if (this.onGround && this.pos.y - gh < 0.45 && this.vel.y <= 0) {
      // stick to slopes / step down
      this.pos.y = gh; this.vel.y = 0;
    } else this.onGround = false;

    // bob / footsteps
    const hs = Math.hypot(this.vel.x, this.vel.z);
    this.speed = hs;
    if (this.onGround && hs > 0.5) {
      this.bobPhase += dt * hs * 1.25;
      this.stepDist += hs * dt;
      const stride = hs > 7 ? 2.6 : 2.1;
      // gameplay 65: own steps follow the same tiers others hear (walk quiet, sprint loud) and the Footsteps volume
      const fv = Math.max(0, Math.min(1, +(G.settings?.footsteps ?? 1))), tv = hs > 7.6 ? 0.75 : hs > 4.4 ? 0.6 : 0.25;
      if (this.stepDist > stride) { this.stepDist = 0; if (fv > 0) G.audio.play(this.inWater ? 'splash' : 'step', null, tv * fv, 0.8 + Math.random() * 0.4); }
    }
    this.bobAmt += ((this.onGround ? Math.min(1, hs / 6) : 0) - this.bobAmt) * Math.min(1, dt * 8);

    // regen
    this.mana = Math.min(this.maxMana, this.mana + dt * 14);
    if (this.hurtT > 0) this.hurtT -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    this.lowHealth = this.health < 35 ? 1 - this.health / 35 : 0;
    this.trauma = Math.max(0, this.trauma - dt * FEEL.shake.decay);
    this.recoil *= Math.exp(-FEEL.recoil.decay * dt); // frame-rate independent (gameplay 40)
    this.recoilYaw *= Math.exp(-FEEL.recoil.decay * dt);
    this.landT = Math.max(0, this.landT - dt * 4);
    if (this.pos.y < -60) this.damage(999, null);
    this.updateCamera(dt);
  }
  updateCamera(dt = 0) {
    const cam = G.camera;
    const t = G.time;
    // feel-1: amp * trauma^1.5 (small kicks visible, lower peak), scaled by the Screen shake setting
    const tr = Math.pow(this.trauma, FEEL.shake.pow) * FEEL.shake.amp * (G.settings.shake ?? 1);
    const shX = (Math.sin(t * 37.1) + Math.sin(t * 23.3)) * 0.5 * tr;
    const shY = (Math.sin(t * 41.7) + Math.sin(t * 19.9)) * 0.5 * tr;
    const bob = Math.sin(this.bobPhase * 2) * 0.045 * this.bobAmt;
    const sway = Math.cos(this.bobPhase) * 0.03 * this.bobAmt;
    const deathDrop = this.alive ? 0 : -1.2;
    cam.position.set(this.pos.x + Math.cos(this.yaw) * sway, this.pos.y + EYE - CROUCH_DROP * (this.crouchK || 0) + bob - this.landT * 0.18 + deathDrop, this.pos.z - Math.sin(this.yaw) * sway);
    cam.rotation.order = 'YXZ';
    cam.rotation.y = this.yaw + shX + this.recoilYaw;
    cam.rotation.x = this.pitch + shY + this.recoil * FEEL.recoil.pitch;
    cam.rotation.z = (this.alive ? 0 : 0.6) + shX * 0.5 + (this.dashT > 0 ? 0.03 : 0);
    // feel-2: Flame Dash widens the lens for a moment (movement juice through FOV, not shake); cinematics own the FOV
    if (this.fovT !== undefined && !G.cine?.active) {
      const F = FEEL.dashFov, t = (this.fovT += dt), k = t < F.in ? t / F.in : Math.max(0, 1 - (t - F.in) / F.out);
      cam.fov = G.settings.fov + F.deg * k; cam.updateProjectionMatrix();
      if (k <= 0) this.fovT = undefined;
    }
    // ultimate charge-up: the lens pushes in a few degrees as the energy gathers (set by the PvP charge animation)
    if ((this.chargeK || 0) > 0.01 && !G.cine?.active) {
      cam.fov = (this.fovT !== undefined || this.zoomOn ? cam.fov : G.settings.fov) + 4 * this.chargeK; cam.updateProjectionMatrix(); this._cf = true;
    } else if (this._cf) { this._cf = false; if (this.fovT === undefined && !this.zoomOn) { cam.fov = G.settings.fov; cam.updateProjectionMatrix(); } }
    // hold-Z zoom: the base FOV narrows by up to 58 %
    if ((this.zoomK || 0) > 0.003 || this.zoomOn) {
      const zk = this.zoomK || 0, base = this.fovT !== undefined && !G.cine?.active ? cam.fov : G.settings.fov;
      this.zoomOn = zk > 0.003;
      cam.fov = this.zoomOn ? base * (1 - 0.58 * zk) : G.settings.fov; cam.updateProjectionMatrix();
    }
  }
  // src caps what one event may add (FEEL.shake: damage, cast, blast, ult); the total never passes FEEL.shake.cap
  addTrauma(v, src) { const c = src ? FEEL.shake[src] ?? 1 : 1; this.trauma = Math.min(FEEL.shake.cap, this.trauma + Math.min(v, c)); }
  damage(amount, from, kind = 'hit') {
    if (!this.alive || this.invuln > 0 && amount < 500) return;
    let a = amount; // PvP: everyone takes the same damage (no difficulty scaling)
    if (this.shield > 0) { const ab = Math.min(this.shield, a); this.shield -= ab; a -= ab; if (a <= 0) { G.audio.play('frost', null, 0.4, 1.8); return; } }
    this.health -= a;
    G.stats.damageTaken += a;
    this.hurtT = 0.4;
    if (a >= 12) G.renderer?.glitch(Math.min(0.9, a / 45));
    this.addTrauma(0.15 + a / 40, 'damage');
    G.audio.play('hurt', null, 0.8);
    if (from) G.hud?.damageFrom(from);
    if (this.health <= 0) { this.health = 0; this.die(); }
  }
  heal(v) { if (this.alive) this.health = Math.min(this.maxHealth, this.health + v); }
  addShield(v, t) { this.shield = Math.max(this.shield || 0, v); this.shieldT = t; }
  revive(hp = 35) {
    if (!this.downed) return;
    this.downed = false; this.alive = true; this.health = hp; this.invuln = 1.5; this.reviveT = 0; this.reviver = null;
    G.audio.play('unlock', null, 0.5); G.hud?.hint('Back on your feet.', 2);
  }
  die(final = false) {
    // with teammates still standing you go down instead of dying
    if (!final && !this.downed && allies().some((a) => !a.downed)) {
      this.downed = true; this.alive = false; this.bleed = 25;
      if (G.stats) G.stats.downs = (G.stats.downs || 0) + 1;
      G.audio.play('hurt', null, 1, 0.7);
      return;
    }
    this.alive = false;
    if (G.stats) G.stats.deaths = (G.stats.deaths || 0) + 1;
    G.audio.play('death');
    G.director?.onPlayerDeath();
  }
}
export const PLAYER_EYE = EYE;
export const PLAYER_RADIUS = RADIUS;
