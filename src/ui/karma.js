// Mana Deviation / serum / Tree-sapling HUD (UI 22, "Last Dose"). One HUD for both modes:
//  - PvP Last Dose: reads G.pvp when G.pvp.rules === 'lastdose' (contract: PVP_UI.md, gameplay 49)
//  - Story campaign: reads G.player.karma etc. once gameplay 50 sets them (contract: MANA DEVIATION_UI.md)
// Everything is DOM, written only when a value changes; world markers reuse a small pool.
import * as THREE from 'three';
import { G } from '../game/ctx.js';

const $ = (id) => document.getElementById(id);
const esc = (t) => String(t ?? '').replace(/[<&>"]/g, '');
const mmss = (t) => { t = Math.max(0, Math.ceil(t)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

const CSS = `
#vitals .vrow.krow{display:none}#hud.karma #vitals .vrow.krow{display:grid}
.vbar.kb{background:rgba(60,30,80,.35)}
#kFill{position:absolute;inset:0;transform-origin:0 50%;transform:scaleX(0);background:linear-gradient(90deg,#6a3aa8,#a866ff 70%,#e0b0ff);box-shadow:0 0 10px rgba(168,102,255,.55)}
#kRate{font:700 15px/1 Rajdhani,sans-serif;text-align:right;white-space:nowrap;color:#e0c8ff}#kRate small{display:block;font-size:10px;letter-spacing:.02em;margin-top:1px;opacity:.9}
#kRate.up small{color:#c99aff}#kRate.down small{color:#7ff0c8}#kRate.frz small{color:#ffd77a}
.krow .vlabel{color:#c9a6ff}
#hud.karma.k80 #kFill{animation:kPulse .9s ease-in-out infinite}
@keyframes kPulse{0%,100%{filter:brightness(1)}50%{filter:brightness(1.7);box-shadow:0 0 18px rgba(200,120,255,.95)}}
#kSer{display:flex;gap:6px;align-items:center}
#kSer i{position:relative;width:12px;height:22px;border:1.5px solid rgba(160,240,220,.75);border-radius:3px 3px 5px 5px;background:rgba(20,40,36,.4)}
#kSer i::before{content:"";position:absolute;left:3px;right:3px;top:-5px;height:4px;background:rgba(200,220,215,.8);border-radius:1px}
#kSer i.on{background:linear-gradient(180deg,rgba(120,255,210,.25),#3fe0b0 45%,#1aa880);box-shadow:0 0 8px rgba(80,240,190,.6)}
#kSer i.inj{outline:2px solid #fff;outline-offset:2px}
#kSer kbd{font:700 11px/1 Rajdhani,sans-serif;padding:2px 5px;border:1px solid rgba(255,255,255,.4);border-radius:2px;color:#e8dcc0;margin-left:2px}
#kSer .inj{font:600 12px Rajdhani,sans-serif;color:#9ff5da;letter-spacing:.06em}
body.touch #kSer kbd{display:none}
#kInjRing{position:absolute;left:50%;top:50%;width:64px;height:64px;margin:-32px 0 0 -32px;border-radius:50%;opacity:0;pointer-events:none;
  background:conic-gradient(#5ff0c4 calc(var(--p,0)*360deg),rgba(255,255,255,.12) 0);-webkit-mask:radial-gradient(circle,transparent 27px,#000 28px);mask:radial-gradient(circle,transparent 27px,#000 28px)}
#kInjRing.on{opacity:1}
#kVig{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .4s;
  background:radial-gradient(ellipse at center,transparent 45%,rgba(40,0,60,.55) 78%,rgba(14,0,22,.92) 100%)}
#kVeins{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .4s;background-size:100% 100%;-webkit-mask:radial-gradient(ellipse at center,transparent 38%,#000 72%);mask:radial-gradient(ellipse at center,transparent 38%,#000 72%)}
#kImm{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .25s;box-shadow:inset 0 0 60px 8px rgba(255,200,80,.45),inset 0 0 0 2px rgba(255,220,120,.7);animation:kShim 1.2s ease-in-out infinite}
#kImm.on{opacity:1}
@keyframes kShim{0%,100%{box-shadow:inset 0 0 50px 6px rgba(255,200,80,.35),inset 0 0 0 2px rgba(255,220,120,.6)}50%{box-shadow:inset 0 0 70px 10px rgba(255,210,100,.5),inset 0 0 0 2px rgba(255,230,140,.85)}}
#kChip{position:absolute;left:50%;top:calc(50% + 54px);translate:-50% 0;font:700 13px/1 Rajdhani,sans-serif;letter-spacing:.14em;text-transform:uppercase;padding:4px 10px;border-radius:2px;opacity:0;transition:opacity .2s;pointer-events:none;white-space:nowrap}
#kChip.on{opacity:1}#kChip.imm{color:#1c1408;background:linear-gradient(90deg,#ffd77a,#ffe9a8)}#kChip.tide{color:#f4e8ff;background:rgba(110,30,150,.82)}
#kTide{position:absolute;left:50%;top:84px;translate:-50% 0;font:700 14px/1 Rajdhani,sans-serif;letter-spacing:.16em;text-transform:uppercase;color:#e7c8ff;padding:5px 12px;background:rgba(40,10,60,.7);border:1px solid rgba(190,120,255,.5);border-radius:2px;opacity:0;transition:opacity .25s;pointer-events:none;white-space:nowrap}
#kTide.on{opacity:1;animation:kPulse 1s infinite}
#kTideEdge{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .3s;box-shadow:inset 0 0 90px 30px rgba(140,40,200,.55)}
#kTideEdge.on{opacity:1}
#kZone{position:absolute;left:50%;bottom:150px;translate:-50% 0;font:700 15px/1 Rajdhani,sans-serif;letter-spacing:.2em;text-transform:uppercase;padding:6px 14px;border-radius:2px;opacity:0;transition:opacity .25s;pointer-events:none;white-space:nowrap;text-align:center}
#kZone small{display:block;font-size:11px;letter-spacing:.12em;opacity:.8;margin-top:3px}
#kZone.on{opacity:1}#kZone.safe{color:#0e1a14;background:linear-gradient(90deg,#8ff0c8,#e8d98a)}#kZone.cont{color:#fff;background:rgba(150,110,30,.85)}
#kZone.ally{color:#0a1620;background:rgba(124,200,255,.9)}#kZone.foe{color:#fff;background:rgba(220,70,60,.9)}#kZone.free{color:#e8dcc0;background:rgba(10,10,12,.7);border:1px solid rgba(232,220,192,.3)}
#kTurn{position:absolute;inset:0;pointer-events:none;opacity:0;background:radial-gradient(circle,rgba(140,40,220,.35),rgba(30,0,40,.95));z-index:20}
#kTurn.go{animation:kTurn 1.8s ease-in forwards}
@keyframes kTurn{0%{opacity:0;transform:scale(1.15)}15%{opacity:1}60%{opacity:1;transform:scale(1)}100%{opacity:.85}}
#kTurned{position:absolute;left:50%;top:38%;translate:-50% 0;font:700 28px/1 Cinzel,serif;letter-spacing:.2em;color:#d9b6ff;text-shadow:0 0 18px rgba(160,80,255,.8);opacity:0;pointer-events:none;text-align:center;z-index:21}
#kTurned small{display:block;font:600 13px Rajdhani,sans-serif;letter-spacing:.2em;color:#e8dcc0;margin-top:8px}
#kTurned.on{opacity:1}
.kVial{position:absolute;left:0;top:0;pointer-events:none;display:none;text-align:center;font:700 11px/1 Rajdhani,sans-serif;color:#aaf8e0;text-shadow:0 1px 2px #000}
.kVial i{display:block;width:9px;height:15px;margin:0 auto 3px;border-radius:2px 2px 4px 4px;background:#3fe0b0;box-shadow:0 0 10px #3fe0b0,0 0 2px #fff}
#cmTree{position:absolute;left:50%;top:20px;width:12px;height:12px;margin-left:-6px;opacity:0;background:radial-gradient(circle,#e8ffd8,#6fe0a8 60%,transparent 62%)}
#cmTree.on{opacity:1}
body.pvp #minimap{display:block;left:22px;right:auto!important}
body.pvp.mmOff #minimap{display:none!important}
body.touch.pvp.ld #minimap{left:calc(env(safe-area-inset-left,0px) + 14px)}
body:not(.ld) #kZone{bottom:auto;top:calc(50% + 50px)}body:not(.ld) #kChip{top:calc(50% - 74px)}
body.touch.pvp #pvpFeed{right:calc(env(safe-area-inset-right,0px) + 14vmin)}
@media (max-height:500px){#kChip{top:calc(50% - 74px)}}
#kInject{position:absolute;display:none;right:29vmin;bottom:35vmin;width:11vmin;height:11vmin;border-radius:50%;border:2px solid rgba(120,255,210,.7);background:rgba(20,60,50,.55);color:#bff;font:700 3.4vmin/1 Rajdhani,sans-serif;align-items:center;justify-content:center;pointer-events:auto;z-index:15;touch-action:none}
body.touch #hud.karma.hasser #kInject{display:flex}
@media (max-height:500px){#kZone{bottom:118px;font-size:13px}#kTide{top:70px;font-size:12px}#kSer i{width:10px;height:18px}}
`;

// dark branching veins from the screen edges, drawn once
function veinsURL() {
  const W = 640, H = 360, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  g.lineCap = 'round';
  let seed = 7; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const branch = (x, y, a, len, w) => {
    if (w < 0.4 || len < 6) return;
    g.strokeStyle = `rgba(34,0,44,${0.3 + w * 0.12})`; g.lineWidth = w; g.beginPath(); g.moveTo(x, y);
    for (let i = 0; i < 6; i++) { a += (r() - 0.5) * 0.7; x += Math.cos(a) * len / 6; y += Math.sin(a) * len / 6; g.lineTo(x, y); }
    g.stroke(); branch(x, y, a + 0.5, len * 0.7, w * 0.65); if (r() < 0.7) branch(x, y, a - 0.6, len * 0.6, w * 0.6);
  };
  for (let i = 0; i < 9; i++) { branch(r() * W, -2, Math.PI / 2 + (r() - 0.5), 60 + r() * 50, 3.2); branch(r() * W, H + 2, -Math.PI / 2 + (r() - 0.5), 60 + r() * 50, 3.2); }
  for (let i = 0; i < 6; i++) { branch(-2, r() * H, (r() - 0.5), 70 + r() * 50, 3.2); branch(W + 2, r() * H, Math.PI + (r() - 0.5), 70 + r() * 50, 3.2); }
  return c.toDataURL();
}

// adapter: one shape for PvP and story
function src() {
  const P = G.pvp;
  if (P) {
    if (P.rules !== 'lastdose') return null;
    return { pvp: true, karma: P.karma ?? 0, rate: P.karmaRate ?? 0, serums: P.serums ?? 0, serumMax: P.serumMax ?? 3, immuneT: P.immuneT ?? 0, injectT: P.injectT ?? 0, injectMax: P.injectMax ?? 1.2,
      drain: P.drain || 0, inTide: !!P.inTide, turned: !!P.turned, tide: P.tide || null, trees: P.tree ? [P.tree] : [], vials: P.vials || [], myTeam: P.myTeam || 'A', live: P.phase === 'live', inject: () => P.onInject?.() };
  }
  const pl = G.player;
  if (!pl || pl.karma == null || G.game?.state !== 'playing') return null;
  return { pvp: false, karma: pl.karma, rate: pl.karmaRate ?? 0, serums: pl.serums ?? 0, serumMax: pl.serumMax ?? 2, immuneT: pl.immuneT ?? 0, injectT: pl.injectT ?? 0, injectMax: pl.injectMax ?? 1.2,
    inTide: !!pl.inHazard, turned: false, tide: null, trees: G.level?.saplings || [], vials: G.level?.vials || [], myTeam: null, live: true, inject: () => (pl.onInject || G.spells?.inject)?.call(pl) };
}

class KarmaHUD {
  constructor() { this.c = {}; this.built = false; this.pool = []; requestAnimationFrame(() => this.loop()); }
  put(k, v, fn) { if (this.c[k] !== v) { this.c[k] = v; fn(v); } }
  build() {
    if (this.built || !$('vitals') || !$('hud')) return;
    this.built = true;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const vit = $('vitals');
    vit.insertAdjacentHTML('afterbegin', `<div class="vrow krow"><div class="vlabel">Mana Deviation</div><div class="vbar kb" id="kBar"><div id="kFill"></div></div><div id="kRate"></div></div>
      <div class="vrow krow"><div class="vlabel">Serum</div><div id="kSer"></div><div></div></div>`);
    const hud = $('hud');
    hud.insertAdjacentHTML('beforeend', `<div id="kVig"></div><div id="kVeins"></div><div id="kImm"></div><div id="kTideEdge"></div><div id="kInjRing"></div><div id="kChip"></div><div id="kTide"></div><div id="kZone"></div><div id="kTurn"></div><div id="kTurned">DRAINED<small>Spectating until the round ends</small></div><button id="kInject" aria-label="Inject serum">G</button>`);
    for (let i = 0; i < 6; i++) { const d = document.createElement('div'); d.className = 'kVial'; d.innerHTML = '<i></i><span></span>'; hud.appendChild(d); this.pool.push(d); }
    $('compass')?.insertAdjacentHTML('beforeend', '<div id="cmTree"></div>');
    $('kVeins').style.backgroundImage = `url(${veinsURL()})`;
    const inj = $('kInject');
    const go = (e) => { e.preventDefault(); e.stopPropagation(); this.src?.inject?.(); };
    inj.addEventListener('touchstart', go, { passive: false }); inj.addEventListener('mousedown', go);
    // minimap overlay: tide ring, next ring, saplings, vials (minimap.js calls G.mapOverlay inside its clip)
    G.mapOverlay = (ctx, toMap, scale, R, u) => this.drawMap(ctx, toMap, scale, R, u);
    // game -> UI: I just turned
    const pvpUI = G.pvpUI; if (pvpUI && !pvpUI.turn) pvpUI.turn = () => this.turn();
    G.karmaUI = this;
  }
  turn() { const el = $('kTurn'); if (!el) return; el.classList.remove('go'); void el.offsetWidth; el.classList.add('go'); }
  loop() {
    requestAnimationFrame(() => this.loop());
    if (!this.built) { this.build(); if (!this.built) return; }
    if (G.pvpUI && !G.pvpUI.turn) G.pvpUI.turn = () => this.turn();
    const S = this.src = G.player ? src() : null; // a ?pvp link can deliver match state before the player exists
    const on = !!S;
    this.put('on', on, (v) => { $('hud').classList.toggle('karma', v); document.body.classList.toggle('ld', v && !!G.pvp); if (!v) this.clear(); });
    if (!on) return;
    this.put('ldpvp', !!S.pvp, (v) => document.body.classList.toggle('ld', v));
    if (S.turned) { S.immuneT = 0; S.injectT = 0; S.inTide = false; S.trees = []; S.vials = []; }
    // Mana Deviation bar
    const k = clamp01(S.karma / 100);
    this.put('k', Math.round(k * 200) / 200, (v) => { $('kFill').style.transform = `scaleX(${v})`; });
    this.put('k80', S.karma >= 80, (v) => $('hud').classList.toggle('k80', v));
    const frz = S.immuneT > 0, rate = S.rate;
    const rt = frz ? 'frozen' : `${rate > 0 ? '+' : rate < 0 ? '−' : ''}${Math.abs(rate).toFixed(1)}/s`;
    this.put('rate', rt + Math.round(S.karma) + (S.drain || 0).toFixed(1), (v) => { const e = $('kRate'); e.innerHTML = `${Math.round(S.karma)}<small>${rt}${S.drain > 0 ? ` · −${S.drain.toFixed(1)} life/s` : ''}</small>`; e.className = frz ? 'frz' : rate > 0 ? 'up' : rate < 0 ? 'down' : ''; });
    // vignette + veins from Mana Deviation 60
    const dark = clamp01((S.karma - 60) / 40);
    this.put('vig', Math.round(dark * 20) / 20, (v) => { $('kVig').style.opacity = v; $('kVeins').style.opacity = v * 0.9; });
    // serums + inject
    const injecting = S.injectT > 0, injP = injecting ? clamp01(1 - S.injectT / S.injectMax) : 0;
    const ser = `${S.serums}/${S.serumMax}/${injecting}`;
    this.put('ser', ser, () => {
      const n = Math.max(0, S.serums | 0), mx = Math.max(n, S.serumMax | 0);
      $('kSer').innerHTML = Array.from({ length: mx }, (_, i) => `<i class="${i < n ? 'on' : ''}${injecting && i === n - 1 ? ' inj' : ''}"></i>`).join('') + (injecting ? '<span class="inj">Injecting…</span>' : n ? '<kbd>G</kbd>' : '');
      $('hud').classList.toggle('hasser', n > 0);
    });
    this.put('injOn', injecting, (v) => $('kInjRing').classList.toggle('on', v));
    if (injecting) this.put('injP', Math.round(injP * 50) / 50, (v) => $('kInjRing').style.setProperty('--p', v));
    // immunity
    this.put('imm', frz, (v) => $('kImm').classList.toggle('on', v));
    const tideIn = S.inTide && !frz;
    const chip = frz ? `imm|Immune ${S.immuneT.toFixed(1)}s` : tideIn ? 'tide|In the Deviation Tide · get inside the ring' : '';
    this.put('chip', chip, (v) => { const e = $('kChip'); const [cls, t] = v.split('|'); e.className = v ? 'on ' + cls : ''; e.textContent = t || ''; });
    this.put('tideEdge', tideIn, (v) => $('kTideEdge').classList.toggle('on', v));
    // tide warning: 10 s before each ring move
    const td = S.tide, warn = td && S.live && td.next > 0 && td.next <= 10 ? `Deviation Tide in ${mmss(td.next)} · ring shrinks` : '';
    this.put('tide', warn, (v) => { const e = $('kTide'); e.textContent = v; e.classList.toggle('on', !!v); });
    // turned (spectating)
    this.put('turned', S.turned, (v) => $('kTurned').classList.toggle('on', v));
    this.zone(S);
    this.compass(S);
    this.vials(S);
  }
  clear() { for (const d of this.pool) d.style.display = 'none'; ['kZone', 'kTide', 'kChip', 'kImm', 'kTideEdge', 'kInjRing', 'kTurned', 'cmTree'].forEach((id) => $(id)?.classList.remove('on')); $('kVig').style.opacity = 0; $('kVeins').style.opacity = 0; this.c = { on: false }; }
  nearestTree(S) {
    const P = G.player; let best = null, bd = 1e9;
    for (const t of S.trees) { const d = Math.hypot(t.x - P.pos.x, t.z - P.pos.z); if (d < bd) { bd = d; best = t; } }
    return best ? [best, bd] : [null, 1e9];
  }
  zone(S) {
    const [t, d] = this.nearestTree(S);
    let cls = '', txt = '', sub = '';
    if (t && d < (t.r || 6) + 5) {
      const inside = d <= (t.r || 6);
      if (S.pvp) {
        const h = t.holder, mine = h === S.myTeam;
        if (h === 'contested') { cls = 'cont'; txt = 'Contested'; sub = 'No cleansing while both teams are inside'; }
        else if (mine) { cls = inside ? 'safe' : 'ally'; txt = inside ? 'Safe zone' : 'Held by Blue'; sub = inside ? 'Mana Deviation cleansing · healing' : 'Your team holds the Tree'; }
        else if (h) { cls = 'foe'; txt = 'Held by Red'; sub = 'Push in to take the Tree'; }
        else { cls = 'free'; txt = 'The Tree'; sub = inside ? 'Hold it alone to cleanse' : 'Unheld · step in to take it'; }
      } else if (t.awake === false) { cls = 'free'; txt = 'Dormant sapling'; sub = t.locked ? 'Not ready to wake yet' : 'Hold E to wake the tree'; }
      else { cls = inside ? 'safe' : 'free'; txt = inside ? 'Safe zone' : 'Sapling'; sub = inside ? 'Mana Deviation cleansing · checkpoint' : 'Step under the canopy'; }
    }
    this.put('zone', cls + txt + sub, () => { const e = $('kZone'); e.className = cls ? 'on ' + cls : ''; e.innerHTML = txt ? `${esc(txt)}<small>${esc(sub)}</small>` : ''; });
  }
  compass(S) {
    const [t] = this.nearestTree(S), cm = $('cmTree'), P = G.player;
    if (!t || !cm) { this.put('cmt', '', () => cm?.classList.remove('on')); return; }
    const yawDeg = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360;
    const ang = Math.atan2(t.x - P.pos.x, -(t.z - P.pos.z)) * 180 / Math.PI;
    const rel = ((ang - yawDeg) % 360 + 540) % 360 - 180;
    this.put('cmt', Math.round(Math.max(-150, Math.min(150, rel * 3))), (v) => { cm.style.transform = `translateX(${v}px)`; cm.classList.add('on'); });
  }
  vials(S) {
    const P = G.player, cam = G.camera, W = window.innerWidth, H = window.innerHeight;
    const list = (S.vials || []).map((v) => [v, Math.hypot(v.x - P.pos.x, v.z - P.pos.z)]).filter(([, d]) => d < 45).sort((a, b) => a[1] - b[1]).slice(0, this.pool.length);
    this.pool.forEach((el, i) => {
      const it = list[i];
      if (!it) { if (el.style.display !== 'none') el.style.display = 'none'; return; }
      const [v, d] = it;
      _v.set(v.x, (v.y ?? G.world?.groundHeight?.(v.x, v.z, 1e9) ?? 0) + 0.9, v.z);
      if (_v2.copy(_v).applyMatrix4(cam.matrixWorldInverse).z > 0) { el.style.display = 'none'; return; }
      _v.project(cam);
      el.style.display = 'block';
      el.style.transform = `translate(${Math.round((_v.x * 0.5 + 0.5) * W - 14)}px,${Math.round((-_v.y * 0.5 + 0.5) * H - 18)}px)`;
      const t = `${Math.round(d)}m`; const sp = el.lastChild; if (sp.textContent !== t) sp.textContent = t;
    });
  }
  drawMap(ctx, toMap, scale, R, u) {
    const S = this.src; if (!S) return;
    const td = S.tide, tr = S.trees[0];
    if (td && td.r < 900) {
      const cx = tr?.x ?? 0, cz = tr?.z ?? 0, [x, y] = toMap(cx, cz);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, R * 2, R * 2); ctx.arc(x, y, td.r * scale, 0, Math.PI * 2, true);
      ctx.fillStyle = 'rgba(120,30,170,0.38)'; ctx.fill('evenodd');
      ctx.strokeStyle = '#c88cff'; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(x, y, td.r * scale, 0, Math.PI * 2); ctx.stroke();
      if (td.next > 0 && td.next <= 10 && td.nextR < td.r) { ctx.setLineDash([4 * u, 4 * u]); ctx.strokeStyle = '#f0d8ff'; ctx.lineWidth = 1.5 * u; ctx.beginPath(); ctx.arc(x, y, td.nextR * scale, 0, Math.PI * 2); ctx.stroke(); }
      ctx.restore();
    }
    // gameplay 67 early claim: pulse a gold ring round the Tree while my team can still claim it
    const cl = G.pvp?.claim, canClaim = cl && cl.left > 0 && !cl[G.pvp.myTeam];
    for (const t of S.trees) {
      if (canClaim) { const [x, y] = toMap(t.x, t.z), ph = (performance.now() / 700) % 1; ctx.strokeStyle = `rgba(255,216,138,${(1 - ph).toFixed(2)})`; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.arc(x, y, (8 + ph * 10) * u, 0, Math.PI * 2); ctx.stroke(); }
      const [x, y] = toMap(t.x, t.z), col = t.holder === 'contested' ? '#ffcc55' : t.holder && t.holder === S.myTeam ? '#7cc8ff' : t.holder ? '#ff5d52' : t.awake === false ? '#8a9a90' : '#8ff0c8';
      ctx.fillStyle = 'rgba(143,240,200,0.18)'; ctx.beginPath(); ctx.arc(x, y, Math.max(4 * u, (t.r || 6) * scale), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y - 6 * u); ctx.lineTo(x + 5 * u, y + 2 * u); ctx.lineTo(x - 5 * u, y + 2 * u); ctx.closePath(); ctx.fill();
      ctx.fillRect(x - 1 * u, y + 2 * u, 2 * u, 4 * u);
    }
    ctx.fillStyle = '#3fe0b0';
    for (const v of S.vials || []) { const [x, y] = toMap(v.x, v.z); ctx.fillRect(x - 2 * u, y - 3 * u, 4 * u, 6 * u); }
  }
}

export const karmaHUD = new KarmaHUD();

// ?pvpdemo=3v3&ld=1 : fake Last Dose values on top of the PvP demo, for screenshots
if (/[?&]ld=1/.test(location.search)) {
  let t0 = performance.now();
  const tick = () => {
    requestAnimationFrame(tick);
    const P = G.pvp; if (!P) return;
    const t = (performance.now() - t0) / 1000;
    if (!P.rules) Object.assign(P, { rules: 'lastdose', serumMax: 3, tide: { r: 60, next: 9, nextR: 40, t: 0 }, tree: { x: 0, z: -8, r: 6, holder: 'A' }, vials: [{ id: 1, x: 3, y: 0, z: -12 }, { id: 2, x: -6, y: 0, z: -20 }], injectMax: 1.2, immuneMax: 6 });
    const ph = +(new URLSearchParams(location.search).get('ldk') ?? -1);
    P.karma = ph >= 0 ? ph : (t * 8) % 100; P.karmaRate = 0.5; P.serums = 2;
    P.immuneT = +(new URLSearchParams(location.search).get('ldi') ?? 0); P.injectT = +(new URLSearchParams(location.search).get('ldj') ?? 0);
    P.inTide = /ldtide=1/.test(location.search); P.tide.next = Math.max(0.1, 9 - (t % 9));
  };
  tick();
}
