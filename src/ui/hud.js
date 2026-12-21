// In-game HUD (DOM overlay): vitals, element wheel, wrath, crosshair, hit markers, damage
// direction, compass, objective + waypoint, subtitles, prompts, banners, boss bar.
import { applyXhair } from './crosshair.js';
import * as THREE from 'three';
import { G } from '../game/ctx.js';
import { ELEMENTS, ELEMENT_ORDER } from '../player/elements.js';
import { Minimap } from './minimap.js';
import { THEMES, MAX_PER_THEME } from '../player/themes.js';
import { skillIcon } from './icons.js';
import './touchskin.js'; // restyles the touch controls (src/engine/touch.js) to match the HUD
import './pvp.js'; // PvP round HUD, altar pick, scoreboards (reads G.pvp)
import './portal.js';
import './karma.js'; // Mana Deviation / serum / sapling HUD (Last Dose), reads G.pvp
import './range.js'; // practice range HUD (reads G.range, gameplay 57)
import { saveData, loadData } from '../game/ctx.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();

export class HUD {
  constructor() {
    this.el = $('hud');
    this.cache = {};
    this.dmg = [];
    this.hitT = 0;
    this.bannerT = 0; this.toastT = 0; this.hintT = 0;
    this.boss = null;
    this.fpsAcc = 0; this.fpsN = 0;
    // compass strip
    const strip = $('compassStrip');
    let html = '';
    const labels = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let k = -1; k <= 1; k++) for (let d = 0; d < 360; d += 15) {
      const deg = d + k * 360;
      const lab = labels[d];
      html += `<span class="${lab ? (lab.length === 1 ? 'cp-main' : 'cp-sub') : 'cp-tick'}" style="left:${deg * 3}px">${lab || ''}</span>`;
    }
    strip.innerHTML = html;
    this.buildElements();
    this.minimap = new Minimap();
    this.co = { theme: undefined, qMax: 1, qLast: 0, team: '', marks: [] };
  }
  show(v) {
    const was = this.el.classList.contains('hidden');
    this.el.classList.toggle('hidden', !v);
    if (v && was) {
      this.el.classList.remove('boot'); void this.el.offsetWidth; this.el.classList.add('boot');
      clearTimeout(this._bootTO); this._bootTO = setTimeout(() => this.el.classList.remove('boot'), 1600);
    }
    if (!v) { $('locCard').classList.remove('on'); this.locPending = null; }
  }
  buildElements() {
    $('elements').innerHTML = ELEMENT_ORDER.map((id) => {
      const e = ELEMENTS[id];
      return `<div class="el-slot" id="el_${id}" style="--c:${e.css}"><div class="el-orb"></div><div class="el-key">${e.key}</div><div class="el-name">${e.name}</div><div class="el-lock">LOCKED</div></div>`;
    }).join('');
    this.updateElements();
  }
  updateElements() {
    for (const id of ELEMENT_ORDER) {
      const s = $('el_' + id);
      if (!s) continue;
      s.classList.toggle('locked', !G.spells.unlocked.has(id));
      s.classList.toggle('active', G.spells.element === id);
    }
    const e = ELEMENTS[G.spells.element];
    document.documentElement.style.setProperty('--el', e.css);
  }
  setElement() {
    this.updateElements();
    this.el.classList.remove('swap'); void this.el.offsetWidth; this.el.classList.add('swap');
    clearTimeout(this._swapTO); this._swapTO = setTimeout(() => this.el.classList.remove('swap'), 420);
  }
  // objectives type themselves out (advanced in update)
  setObjective(t) {
    t = t || '';
    if (t === this.objFull) return;
    this.objFull = t; this.objI = 0;
    $('objText').textContent = '';
    const o = $('objective');
    o.classList.toggle('typing', !!t);
    o.classList.remove('pulse'); void o.offsetWidth; o.classList.add('pulse');
    clearTimeout(this._objTO); this._objTO = setTimeout(() => o.classList.remove('pulse'), 900);
  }
  // chapter location card, shown once play starts and no cinematic is running
  queueLocation(def) { this.locPending = def; this.locDelay = 4.0; } // let control, objective and the first lines land first
  showLocation(def) {
    const [place, ...rest] = def.place.split(',');
    $('lcChap').textContent = `${def.label} · ${def.title}`;
    $('lcPlace').textContent = place.trim();
    $('lcMeta').textContent = [rest.join(',').trim(), def.id === 'ch0' ? 'Cryosleep day 4,383' : 'Twelve years after the outbreak'].filter(Boolean).join(' · ');
    const el = $('locCard'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    this.locOn = true; clearTimeout(this._locTO); this._locTO = setTimeout(() => { this.locOn = false; }, 5400);
  }
  setSubtitle(s) {
    const el = $('subtitle');
    if (!s) { el.classList.remove('on'); this._subKey = null; return; }
    const key = s.who + '|' + s.text;
    if (key === this._subKey && el.classList.contains('on')) return;
    this._subKey = key;
    $('subWho').textContent = s.who;
    const w = s.who.toLowerCase();
    $('subWho').dataset.who = w.includes('vesta') ? 'vesta' : w.includes('sable') ? 'sable' : w.includes('oren') ? 'oren' : w.includes('tink') ? 'tink' : w.includes('zero') || w.includes('king') ? 'king' : w.includes('mira') || w.includes('girl') ? 'mira' : w.includes('mom') ? 'mom' : w.includes('dad') ? 'dad' : w.includes('news') ? 'news' : w.includes('tom') || w.includes('ben') ? 'friend' : 'kael';
    $('subText').textContent = s.text;
    el.dataset.who = $('subWho').dataset.who;
    el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter', 'on');
  }
  setPrompt(t) {
    if (this.cache.prompt === t) return;
    this.cache.prompt = t;
    const el = $('prompt');
    if (t) { el.innerHTML = `<kbd>E</kbd> ${t}`; el.classList.add('on'); } else el.classList.remove('on');
  }
  hint(t, dur = 6) {
    // the basic move hint: skipped for returning players, and faded once you start moving
    const move = /^WASD/i.test(t);
    if (move && loadData('movedOnce', false)) return;
    this.moveHint = move; this.moveT = 0;
    $('hint').textContent = t; $('hint').classList.add('on'); this.hintT = dur;
  }
  banner(a, b) {
    $('bannerA').textContent = a; $('bannerB').textContent = b || '';
    const el = $('banner'); el.classList.remove('on'); void el.offsetWidth; el.classList.add('on');
    this.bannerT = 3.5;
  }
  toast(t) { const el = $('toast'); el.textContent = t; el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); this.toastT = 2.2; }
  flashMana() { const el = $('mpBar'); el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); }
  pickupFlash(type) { const el = type === 'health' ? $('hpBar') : $('mpBar'); el.classList.remove('gain'); void el.offsetWidth; el.classList.add('gain'); }
  setBoss(e) { this.boss = e; $('bossbar').classList.toggle('on', !!e); if (e) $('bossName').textContent = e.t.boss; }
  hitMarker(kill, head, shield, weak) {
    const el = $('hitmarker');
    el.className = ''; void el.offsetWidth;
    el.className = 'on' + (kill ? ' kill' : '') + (head ? ' head' : '') + (shield ? ' shield' : '') + (weak ? ' weak' : '');
  }
  damageFrom(pos) {
    const P = G.player;
    const a = Math.atan2(pos.x - P.pos.x, pos.z - P.pos.z);
    const div = document.createElement('div');
    div.className = 'dmgdir';
    $('dmgDirs').appendChild(div);
    this.dmg.push({ div, a, t: 1.2 });
  }
  // write to the DOM only when a value changed (perf: no per-frame style/text churn)
  put(key, v, fn) { if (this.cache[key] !== v) { this.cache[key] = v; fn(v); } }
  update(dt) {
    const P = G.player;
    // the minimap canvas redraws at ~15 Hz, not every frame
    this.mmT = (this.mmT || 0) + dt;
    if (!G.cine?.active && this.mmT >= 1 / 15) { this.mmT = 0; this.minimap.update(); }
    // vitals
    const hp = Math.max(0, P.health / P.maxHealth), mp = P.mana / P.maxMana;
    if (this.cache.hp !== hp) { this.cache.hp = hp; $('hpFill').style.transform = `scaleX(${hp})`; $('hpNum').textContent = Math.ceil(P.health); }
    this.ghost = this.ghost ?? 1;
    this.ghost = Math.max(hp, this.ghost - dt * 0.4);
    this.put('ghost', Math.round(this.ghost * 200) / 200, (v) => { $('hpGhost').style.transform = `scaleX(${v})`; });
    this.put('low', hp < 0.35, (v) => $('hpBar').classList.toggle('low', v));
    const mpq = Math.round(mp * 200) / 200;
    if (this.cache.mp !== mpq) { this.cache.mp = mpq; $('mpFill').style.transform = `scaleX(${mpq})`; }
    const wr = Math.floor(P.wrath);
    if (this.cache.wr !== wr) {
      this.cache.wr = wr;
      $('wrathRing').style.background = `conic-gradient(var(--el) ${wr * 3.6}deg, rgba(255,255,255,0.08) 0deg)`;
      $('wrath').classList.toggle('ready', wr >= 100);
    }
    // crosshair spread
    const heat = G.spells.unstable ? G.spells.heat : 0;
    const spread = Math.min(1, P.recoil * 0.25 + (P.speed > 7 ? 0.3 : 0) + (G.spells.unstable ? 0.45 + heat * 0.4 : 0));
    this.put('hot', heat > 0.55, (v) => $('crosshair').classList.toggle('hot', v));
    const sq = Math.round(spread * 20) / 20;
    // UI 33: player crosshair settings (gap, and whether it spreads at all)
    const XS = G.settings.xhair; if (this.cache.xh !== XS || this.cache.xhv !== G.xhairV) { this.cache.xh = XS; this.cache.xhv = G.xhairV; applyXhair($('crosshair')); this.cache.spread = null; }
    const xc = $('crosshair'), gap = +(xc.dataset.gap ?? 6), dyn = xc.dataset.dyn !== '0';
    if (this.cache.spread !== sq) { this.cache.spread = sq; xc.style.setProperty('--s', `${gap + (dyn ? sq * 10 : 0)}px`); }
    this.put('charging', !!G.spells.charging, (v) => $('crosshair').classList.toggle('charging', v));
    // full charge (gameplay 46): one pulse of the ring + crosshair, re-armed on release
    this.put('cready', !!G.spells.chargeReady, (v) => $('crosshair').classList.toggle('ready', v));
    if (G.spells.charging) this.put('ch', G.spells.chargeFrac.toFixed(2), (v) => $('crosshair').style.setProperty('--ch', v));
    // damage directions
    for (let i = this.dmg.length - 1; i >= 0; i--) {
      const d = this.dmg[i];
      d.t -= dt;
      if (d.t <= 0) { d.div.remove(); this.dmg.splice(i, 1); continue; }
      // yaw 0 faces -Z; screen angle: 0 = up
      const rel = Math.PI - (d.a - P.yaw);
      d.div.style.transform = `translate(-50%,-50%) rotate(${rel}rad) translateY(-90px)`;
      d.div.style.opacity = Math.min(1, d.t * 1.5);
    }
    // compass
    const yawDeg = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360;
    this.put('compass', Math.round(-yawDeg * 3), (v) => { $('compassStrip').style.transform = `translateX(${v}px)`; });
    // waypoint
    const m = G.director?.marker();
    const wp = $('waypoint'), cm = $('compassMark');
    if (m && P.alive) {
      const y = G.world.groundHeight(m.x, m.z, 1e9) + 2.2;
      _v.set(m.x, y, m.z);
      const dist = Math.hypot(m.x - P.pos.x, m.z - P.pos.z);
      const cam = G.camera;
      const behindZ = _v2.copy(_v).applyMatrix4(cam.matrixWorldInverse).z;
      _v.project(cam);
      let sx = (_v.x * 0.5 + 0.5) * window.innerWidth, sy = (-_v.y * 0.5 + 0.5) * window.innerHeight;
      const behind = behindZ > 0;
      const pad = 60;
      if (behind) { sx = window.innerWidth - sx; sy = window.innerHeight - pad; }
      const clampedX = Math.min(window.innerWidth - pad, Math.max(pad, sx));
      const clampedY = Math.min(window.innerHeight - pad, Math.max(pad, sy));
      const edge = behind || clampedX !== sx || clampedY !== sy;
      // keep the waypoint off the location card while it is up (card spans top 70..190 px, centred)
      let wy = clampedY;
      if (this.locOn && Math.abs(clampedX - window.innerWidth / 2) < 330 && wy < 215) wy = 215;
      this.put('wpT', `translate(${Math.round(clampedX)}px, ${Math.round(wy)}px)`, (v) => { wp.style.transform = v; });
      this.put('wpOn', true, () => wp.classList.add('on'));
      this.put('wpEdge', edge, (v) => wp.classList.toggle('edge', v));
      // fade the waypoint while it sits over the crosshair, so it never hides a target (director #40)
      const nearC = !edge && Math.hypot(clampedX - window.innerWidth / 2, wy - window.innerHeight / 2) < Math.max(70, window.innerHeight * 0.12);
      this.put('wpNear', nearC, (v) => wp.classList.toggle('near', v));
      this.put('wpDist', Math.round(dist), (v) => { $('wpDist').textContent = `${v}m`; });
      // compass marker
      const ang = Math.atan2(m.x - P.pos.x, -(m.z - P.pos.z)) * 180 / Math.PI;
      let rel = ((ang - yawDeg) % 360 + 540) % 360 - 180;
      this.put('cmT', Math.round(Math.max(-150, Math.min(150, rel * 3))), (v) => { cm.style.transform = `translateX(${v}px)`; });
      this.put('cmOn', true, () => cm.classList.add('on'));
    } else { this.put('wpOn', false, () => wp.classList.remove('on')); this.put('cmOn', false, () => cm.classList.remove('on')); }
    // boss bar
    if (this.boss) {
      const f = Math.max(0, this.boss.hp / this.boss.maxHp);
      this.put('boss', Math.round(f * 500) / 500, (v) => { $('bossFill').style.transform = `scaleX(${v})`; });
      this.put('bossSh', !!this.boss.shielded, (v) => $('bossbar').classList.toggle('shield', v));
      if (this.boss.dead && this.boss.type !== 'king') this.setBoss(null);
    }
    // objective typewriter
    if (this.objFull && this.objI < this.objFull.length) {
      this.objI = Math.min(this.objFull.length, this.objI + dt * 55);
      $('objText').textContent = this.objFull.slice(0, Math.ceil(this.objI));
      if (this.objI >= this.objFull.length) $('objective').classList.remove('typing');
    }
    // location card
    if (this.locPending && !G.cine?.active) {
      this.locDelay -= dt;
      if (this.locDelay <= 0) { this.showLocation(this.locPending); this.locPending = null; }
    }
    // timers
    if (this.hintT > 0) { this.hintT -= dt; if (this.hintT <= 0) $('hint').classList.remove('on'); }
    if (this.moveHint && this.hintT > 0 && !G.cine?.active && P.speed > 1.5) {
      this.moveT += dt;
      if (this.moveT > 1.2) { this.hintT = Math.min(this.hintT, 0.01); this.moveHint = false; saveData('movedOnce', true); }
    }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('banner').classList.remove('on'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) $('toast').classList.remove('on'); }
    // fps
    if (G.settings.showFps) {
      this.fpsAcc += dt; this.fpsN++;
      if (this.fpsAcc > 0.5) { $('fps').textContent = `${Math.round(this.fpsN / this.fpsAcc)} fps`; this.fpsAcc = 0; this.fpsN = 0; }
    }
    this.put('fpsOn', !!G.settings.showFps, (v) => { $('fps').style.display = v ? 'block' : 'none'; });
    this.updateCoop(dt);
    this.updateAway();
    // keep the hint line stacked above the subtitle box with a gap
    const subK = (this._subKey || '') + (G.cine?.active ? 'c' : '') + window.innerHeight;
    if (this.cache.subK !== subK) {
      this.cache.subK = subK; // measure only when the line changes, not every frame
      const sub = $('subtitle'), hb = this._subKey ? Math.round(sub.offsetHeight + parseFloat(getComputedStyle(sub).bottom) + 24) : 0;
      // the hint lives in a band above the subtitle and below the crosshair, at any window size
      const H = window.innerHeight, base = Math.round(H * 0.28), top = Math.round(H / 2 - 70);
      const hbB = Math.min(top, Math.max(base, hb));
      if (this.cache.hintB !== hbB) { this.cache.hintB = hbB; $('hint').style.bottom = hbB + 'px'; } }
    // no F ring before the graft is bonded (ch0 altar)
    const ub = G.spells.bound === false;
    if (this.cache.unbound !== ub) {
      const was = this.cache.unbound; this.cache.unbound = ub; this.el.classList.toggle('unbound', ub);
      if (was === true && !ub) { this.el.classList.remove('bondin'); void this.el.offsetWidth; this.el.classList.add('bondin'); clearTimeout(this._bondTO); this._bondTO = setTimeout(() => this.el.classList.remove('bondin'), 1600); }
    }
  }

  // ---------------- co-op UI ----------------
  // Everything here reads game state (G.spells.theme / qCd, G.player.shield / downed / bleed, G.allies) and
  // only writes to the DOM when a value changes.
  buildSkills(th) {
    const short = (t) => t.split(':')[0].replace(/\s*\(.*\)/, '');
    const glyph = (t) => short(t).split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase();
    const slot = (k, key, t) => `<div class="sk" id="sk_${k}"><div class="sk-key">${key}</div><div class="sk-box"><div class="sk-fill"></div><div class="sk-glyph">${skillIcon(th.id, k) || glyph(t)}</div><div class="sk-cd"></div><div class="sk-sec"></div></div><div class="sk-name" title="${t}">${short(t)}</div></div>`;
    $('skills').innerHTML = th ? slot('lmb', 'LMB', th.skills.lmb) + slot('q', 'Q', th.skills.q) + (th.skills.e && G.pvp?.on ? slot('e', 'E', th.skills.e) : '') + slot('f', 'F', th.skills.f) + (G.pvp?.on && G.pvp.rules !== 'lastdose' && !G.range ? slot('h', 'H', 'Healing vial: drink to restore Life') : '') : '';
    // semicircle: slots on an arc around the bottom-right corner of the 340 px box, first slot lowest, last highest
    const els = [...$('skills').children], n = els.length, R = 260;
    els.forEach((el, i) => {
      const a = (n > 1 ? 6 + i * (78 / (n - 1)) : 45) * Math.PI / 180;
      el.style.left = (340 - R * Math.cos(a) - 31) + 'px'; el.style.top = (340 - R * Math.sin(a) - 44) + 'px';
    });
    const m = th && /\((\d+) mana/.exec(th.skills.rmb);
    this.co.rmbCost = m ? +m[1] : 0;
    this.co.sk = {}; this.co.qMax = 1; this.co.eMax = 1; this.co.eLast = 0;
  }
  setSk(k, prop, v, fn) { const c = this.co.sk; const key = k + prop; if (c[key] === v) return; c[key] = v; fn($('sk_' + k), v); }
  updateCoop(dt) {
    const P = G.player, S = G.spells, co = this.co;
    const th = (S.bound !== false && S.theme) || null;
    if (co.theme !== th) { co.theme = th; this.buildSkills(th); this.el.classList.toggle('themed', !!th); }
    if (th) {
      // Q cooldown sweep: the max is whatever the cooldown was set to when the skill fired
      const q = Math.max(0, S.qCd || 0);
      if (q > co.qLast + 0.05) { co.qMax = q; }
      if (co.qLast > 0 && q <= 0) { const e = $('sk_q'); e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); }
      co.qLast = q;
      const deg = Math.round((q / co.qMax) * 72) * 5;
      this.setSk('q', 'cd', deg, (e, v) => { e.querySelector('.sk-cd').style.setProperty('--cd', v + 'deg'); e.classList.toggle('cool', v > 0); });
      this.setSk('q', 's', q > 0 ? Math.ceil(q) : '', (e, v) => { e.querySelector('.sk-sec').textContent = v; });
      if ($('sk_e')) {
        const pe = G.pvp, e = Math.max(0, pe?.eCd || 0);
        if (e > co.eLast + 0.05) co.eMax = e;
        co.eLast = e;
        this.setSk('e', 'cd', Math.round((e / (co.eMax || 1)) * 72) * 5, (el, v) => { el.querySelector('.sk-cd').style.setProperty('--cd', v + 'deg'); el.classList.toggle('cool', v > 0); });
        this.setSk('e', 's', e > 0 ? Math.ceil(e) : '', (el, v) => { el.querySelector('.sk-sec').textContent = v; });
      }
      if ($('sk_h')) { const n = G.pvp?.heals ?? 0; this.setSk('h', 'n', n, (el, v) => { el.querySelector('.sk-sec').textContent = '×' + v; el.classList.toggle('cool', v <= 0); }); }
      if ($('sk_rmb')) this.setSk('rmb', 'nm', P.mana < co.rmbCost, (e, v) => e.classList.toggle('nomana', v));
      const wr = Math.floor(P.wrath);
      this.setSk('f', 'w', wr, (e, v) => { e.querySelector('.sk-fill').style.setProperty('--f', Math.min(100, v) + '%'); e.classList.toggle('ready', v >= 100); });
    }
    // shield over the life bar
    const sh = Math.max(0, P.shield || 0), shq = Math.round((sh / 40) * 50) / 50;
    if (co.sh !== shq) { co.sh = shq; $('shFill').style.transform = `scaleX(${Math.min(1, shq)})`; $('hpBar').classList.toggle('shielded', shq > 0); }
    this.updateTeam();
    this.updateAltar(dt);
    this.updateWait();
  }
  updateTeam() {
    const list = G.allies || [], co = this.co;
    const sig = list.map((a) => a.id + a.theme).join('|');
    if (co.team !== sig) {
      co.team = sig; co.tc = {};
      $('team').innerHTML = list.map((a, i) => {
        const th = THEMES[a.theme], c = th ? ELEMENTS[th.element].css : '#e8dcc0';
        return `<div class="tm" id="tm_${i}" style="--c:${c}"><div class="tm-c"></div><div class="tm-n">${(a.name || 'Player ' + (i + 2)).replace(/[<&]/g, '')}<small>${th ? th.name : 'No role'}</small></div><div class="tm-s"></div><div class="tm-bar"><i></i><b></b></div></div>`;
      }).join('');
      $('allyMarks').innerHTML = list.map((a, i) => `<div class="am" id="am_${i}" style="display:none"><i></i><span></span></div>`).join('');
    }
    const P = G.player, cam = G.camera, W = window.innerWidth, H = window.innerHeight;
    list.forEach((a, i) => {
      const hp = a.maxHealth ? Math.max(0, a.health / a.maxHealth) : 1;
      const alt = this.atAltar();
      const st = a.downed ? `DOWN${a.bleed != null ? ' ' + Math.ceil(a.bleed) + 's' : ''}` : alt ? (a.ready ? 'ready' : 'choosing') : Math.ceil(a.health ?? 0) + '';
      const key = `${Math.round(hp * 100)}|${Math.round((a.shieldV ?? 0))}|${st}`;
      if (co.tc[i] !== key) {
        co.tc[i] = key;
        const el = $('tm_' + i); if (!el) return;
        el.querySelector('.tm-bar i').style.transform = `scaleX(${hp})`;
        el.querySelector('.tm-bar b').style.transform = `scaleX(${Math.min(1, (a.shieldV ?? 0) / 40)})`;
        el.querySelector('.tm-s').textContent = st;
        el.classList.toggle('down', !!a.downed); el.classList.toggle('ready', st === 'ready');
      }
      // downed teammate markers, clamped to the screen edge
      const m = $('am_' + i); if (!m) return;
      if (!a.downed || !a.pos) { if (m.style.display !== 'none') m.style.display = 'none'; return; }
      m.style.display = '';
      _v.set(a.pos.x, (a.pos.y ?? 0) + 0.6, a.pos.z);
      const behind = _v2.copy(_v).applyMatrix4(cam.matrixWorldInverse).z > 0;
      _v.project(cam);
      let sx = (_v.x * 0.5 + 0.5) * W, sy = (-_v.y * 0.5 + 0.5) * H;
      if (behind) { sx = W - sx; sy = H - 70; }
      sx = Math.min(W - 50, Math.max(50, sx)); sy = Math.min(H - 70, Math.max(60, sy));
      m.style.transform = `translate(${sx}px,${sy}px)`;
      m.querySelector('span').textContent = `${a.name || 'Ally'} · ${Math.round(Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z))}m`;
    });
  }
  // teammates whose connection dropped (gameplay 47): "Sable reconnecting… 0:45", one line each, seat held 60 s.
  // Story mode names the character; PvP names the player. Writes only when the text changes (once a second).
  updateAway() {
    const list = G.net?.active && G.net.awayList ? G.net.awayList() : [];
    const pvp = !!G.pvp?.on, esc = (t) => String(t ?? '').replace(/[<&>]/g, '');
    const txt = list.map((a) => `<div><b>${esc(pvp ? a.name : (a.char || a.name))}</b> reconnecting… <span>${Math.floor(a.secs / 60)}:${String(a.secs % 60).padStart(2, '0')}</span></div>`).join('');
    this.put('away', txt, (v) => { let el = $('awayBar'); if (!el) { el = document.createElement('div'); el.id = 'awayBar'; el.className = 'holo'; this.el.appendChild(el); } el.innerHTML = v; el.classList.toggle('on', !!v); });
  }
  // squad lobby: room code, who's in, and how to invite, while the run waits for three players
  updateWait() {
    const n = G.net, card = $('waitCard');
    const on = !!(n?.active && n.room && !n.started && G.level?.id === 'ch0');
    if (!on) { if (this.cache.wait) { this.cache.wait = ''; card.classList.remove('on'); } return; }
    const names = n.names?.() || [], c = n.count?.() ?? names.length;
    const sig = `${n.room}|${c}|${names.join(',')}|${n.pub}`;
    if (this.cache.wait === sig) return;
    this.cache.wait = sig;
    const esc = (t) => String(t).replace(/[<&>]/g, '');
    card.innerHTML = `<div class="wc-l">Waiting for your squad · ${c}/${n.min}</div><div class="wc-c">${esc(n.room)}</div><div class="wc-n">${names.map(esc).join(' · ')}</div><div class="wc-k"><kbd>C</kbd> copy invite link${n.pub ? ' · public room' : ''}</div>`;
    card.classList.add('on');
  }
  // ch0 step 1 is the altar; in co-op the cradles are also live in the step-0 waiting lobby
  atAltar() { const L = G.level; if (L?.id !== 'ch0') return false; return L._altarLive ?? G.director?.stepIdx === 1; } // gameplay sets level._altarLive during the altar step
  // the altar card: shows the role of the cradle you're standing at, its four skills, and who is ready
  updateAltar() {
    const cr = G.level?._cradles, P = G.player, co = this.co, card = $('altarCard');
    let near = null;
    if (cr && this.atAltar() && !G.cine?.active && P.alive !== false) for (const c of cr) if ((c.x - P.pos.x) ** 2 + (c.z - P.pos.z) ** 2 < 3.2 * 3.2) near = c;
    if (!near) { if (co.alt) { co.alt = null; card.classList.remove('on'); this.el.classList.remove('altar'); } return; }
    const th = THEMES[near.id]; if (!th) return;
    const list = G.allies || [];
    const myTh = G.spells.bound ? G.spells.theme : null;
    const mine = !!myTh && myTh.id === near.id;
    const taken = list.filter((a) => a.theme === near.id).length + (mine ? 1 : 0);
    const full = !mine && taken >= MAX_PER_THEME;
    const players = 1 + list.length, ready = (G.spells.bound ? 1 : 0) + list.filter((a) => a.ready).length, need = Math.max(3, players);
    const sig = `${near.id}|${mine}|${myTh?.id}|${taken}|${ready}|${players}`;
    if (co.alt !== sig) {
      co.alt = sig;
      const e = ELEMENTS[th.element];
      const rows = [['LMB', th.skills.lmb], ['Q', th.skills.q], ['E', th.skills.e || ''], ['F', th.skills.f]].map(([k, t]) => {
        const [name, ...rest] = t.split(':');
        return `<div class="ac-sk"><kbd>${k}</kbd><div><b>${name.trim()}</b>${rest.length ? `<span>${rest.join(':').trim()}</span>` : ''}</div></div>`;
      }).join('');
      const pips = Array.from({ length: need }, (_, i) => `<i class="pip${i < ready ? ' on' : ''}${i >= players ? ' need' : ''}"></i>`).join('');
      const state = mine ? `Bonded: ${th.name} ✓` : full ? `Full: ${MAX_PER_THEME} teammates have this role` : myTh ? `You are ${myTh.name} · hold E to switch · ${taken}/${MAX_PER_THEME} taken` : `Hold E to bond · ${taken}/${MAX_PER_THEME} taken`;
      const teamTxt = players < 3 ? `${ready}/${players} ready · need ${3 - players} more player${3 - players > 1 ? 's' : ''} to open the vault` : `${ready}/${players} ready`;
      card.style.setProperty('--c', e.css);
      card.innerHTML = `<div class="ac-el">${e.name} · Role</div><div class="ac-name">${th.name}</div><div class="ac-job">${th.job}</div>${rows}<div class="ac-foot"><div class="ac-state${full ? ' full' : ''}">${state}</div>${mine || full ? '' : '<div class="ac-hold"><i></i></div>'}<div class="ac-team">${pips}<span>${teamTxt}</span></div></div>`;
      card.classList.add('on'); this.el.classList.add('altar');
    }
    // bond hold progress: the level shows a percentage in the prompt; mirror it as a bar
    const hold = card.querySelector('.ac-hold');
    if (hold) { const m = /(\d+)%/.exec(this.cache.prompt || ''); const h = m ? (+m[1] / 100).toFixed(2) : '0'; if (hold._h !== h) { hold._h = h; hold.style.setProperty('--h', h); } }
  }
}
