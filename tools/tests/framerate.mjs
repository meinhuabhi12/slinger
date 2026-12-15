// Frame-rate independence: step the real player/spells code at 30/60/144/240 Hz and compare
import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const url = process.argv[2] || 'http://localhost:8787/';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await browser.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(url);
for (let k = 0; k < 120; k++) { if (await p.evaluate(() => window.__slinger?.game.state === 'menu').catch(() => false)) break; await new Promise((r) => setTimeout(r, 1000)); }
const res = await p.evaluate(() => {
  const S = window.__slinger, { G, game } = S, I = S.Input, P = G.player, SP = G.spells;
  game.state = 'test'; // main loop leaves the player alone
  const keys = new Set(), hits = new Set();
  I.down = (k) => keys.has(k); I.hit = (k) => hits.has(k);
  const start = () => { const sp = G.level?.spawn || { x: 0, z: 0 }; P.spawn(sp.x ?? 0, sp.z ?? 0, 0); P.invuln = 0; for (let i = 0; i < 60; i++) P.update(1 / 60); P.vel.set(0, 0, 0); };
  const run = (hz, secs, f) => { const dt = 1 / hz, n = Math.round(secs * hz); for (let i = 0; i < n; i++) { f?.(i * dt, i); P.update(dt); hits.clear(); } };
  const out = {};
  for (const hz of [30, 60, 144, 240]) {
    const r = {};
    // jump: apex height and air time
    start(); const y0 = P.pos.y; let apex = y0, air = 0, landed = false;
    hits.add('Space');
    run(hz, 1.5, (t) => { apex = Math.max(apex, P.pos.y); if (!landed && t > 0.05) { if (P.onGround) landed = true; else air = t; } });
    r.jumpH = +(apex - y0).toFixed(3); r.airT = +air.toFixed(3);
    // walk forward 1.0 s from standing
    start(); let a = P.pos.clone(); keys.add('KeyW'); run(hz, 1.0); keys.clear(); r.walk1s = +Math.hypot(P.pos.x - a.x, P.pos.z - a.z).toFixed(3);
    // sprint 1.0 s
    start(); a = P.pos.clone(); keys.add('KeyW'); keys.add('ShiftLeft'); run(hz, 1.0); keys.clear(); r.sprint1s = +Math.hypot(P.pos.x - a.x, P.pos.z - a.z).toFixed(3);
    // dash with no input, total glide over 1 s
    start(); a = P.pos.clone(); P.dashCd = 0; P.dashReq = true; run(hz, 1.0); r.dash = +Math.hypot(P.pos.x - a.x, P.pos.z - a.z).toFixed(3);
    // fire rate: hold LMB for 3 s with ember (count fire calls)
    start(); SP.bound = true; SP.unstable = false; SP.applyTheme?.('vanguard'); SP.select?.('ember'); SP.cd = 0;
    let shots = 0; const f0 = SP.fire, a0 = SP.arc; SP.fire = function () { shots++; }; SP.arc = function () { shots++; };
    I.left = true; const dt = 1 / hz; for (let i = 0; i < Math.round(3 * hz); i++) { SP.update(dt); }
    I.left = false; SP.fire = f0; SP.arc = a0; r.emberShots3s = shots;
    // spread recovery in PvP code is dt-linear; check Pvp cd carry
    let ps = 0; S.Pvp.cd = 0; const sh = S.Pvp.shoot; S.Pvp.shoot = () => { ps++; };
    I.left = true; for (let i = 0; i < Math.round(3 * hz); i++) { S.Pvp.cd -= dt; if (!I.left) S.Pvp.cd = Math.max(S.Pvp.cd, 0); if (I.left && S.Pvp.cd <= 0) { S.Pvp.cd += 0.16; S.Pvp.shoot(); } }
    I.left = false; S.Pvp.shoot = sh; r.pvpShots3s_016 = ps;
    out[hz] = r;
  }
  return out;
});
console.table(res);
console.log(errs.slice(0, 5).join('\n'));
await browser.close();
