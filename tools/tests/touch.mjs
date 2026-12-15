// Touch controls on an emulated phone (800x450 landscape): auto-detect, no pointer lock, stick moves, drag looks,
// fire/jump/pause buttons work, touch layer hidden in menus. Needs the server on :8787 (serves dist/slinger.html).
import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium, devices } = require('playwright');
const url = process.argv[2] || 'http://localhost:8787/';
const out = process.argv[3] || '/tmp';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ ...devices['Pixel 7 landscape'], viewport: { width: 800, height: 450 } });
const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => p.evaluate(f, a);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
let fails = 0; const ok = (c, m) => { if (!c) fails++; log(c ? 'OK  ' : 'FAIL', m); };
await p.goto(url);
for (let k = 0; k < 150; k++) { if (await ev(() => window.__slinger?.game.state === 'menu').catch(() => false)) break; await wait(1000); }
ok(await ev(() => window.__slinger.Touch.on && window.__slinger.Input.touch), 'touch-only device detected');
ok(await ev(() => !document.getElementById('touchUI').classList.contains('on')), 'touch layer hidden on the menu');
log('autoQ level', await ev(() => window.__slinger.AutoQ.level));
await p.screenshot({ path: `${out}/touch_menu.png` });
// PvP-only since main-063: a local mock match in the crucible
await ev(() => { const S = window.__slinger, G = S.G, id = 'crucible'; G.pvp = { on: true, mode: '1v1', phase: 'live', map: id, mapId: id, myTeam: 'A', me: 'me', players: [{ id: 'me', team: 'A' }], revealed: [], score: { A: 0, B: 0 }, feed: [] }; S.game.enterPvp(id); });
for (let k = 0; k < 240; k++) { if (await ev(() => { const S = window.__slinger; return S.game.state === 'playing' && S.Input.enabled; }).catch(() => false)) break; await wait(1000); }
await wait(3000);
ok(await ev(() => window.__slinger.Input.locked && !document.pointerLockElement), 'playing without pointer lock');
ok(await ev(() => document.getElementById('touchUI').classList.contains('on')), 'touch layer shown in play');
const cdp = await ctx.newCDPSession(p);
const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
// first match: the controls card (UI #ctlFirst, z 46) covers the screen until tapped; a real tap must close it
if (await ev(() => document.getElementById('ctlFirst')?.classList.contains('on'))) {
  await wait(500); await T('touchStart', [[400, 225, 9]]); await wait(80); await T('touchEnd', []); await wait(400);
  ok(await ev(() => !document.getElementById('ctlFirst').classList.contains('on')), 'first-match controls card closes on a tap');
}
const G = () => ev(() => { const P = window.__slinger.G.player; return { x: P.pos.x, z: P.pos.z, yaw: P.yaw, pitch: P.pitch, t: window.__slinger.G.time }; });
// stick: thumb down at (150,330), push up to the rim and hold
let a = await G();
await T('touchStart', [[150, 330, 1]]);
for (let i = 1; i <= 6; i++) { await T('touchMove', [[150, 330 - i * 12, 1]]); await wait(30); }
const st = await ev(() => ({ x: window.__slinger.Input.moveX, z: window.__slinger.Input.moveZ, s: window.__slinger.Input.sprint }));
log('stick', JSON.stringify(st));
await ev(() => new Promise((r) => { const t0 = window.__slinger.G.time; const f = () => (window.__slinger.G.time - t0 > 1.0 ? r() : setTimeout(f, 100)); f(); }));
let b = await G();
await T('touchEnd', []);
const moved = Math.hypot(b.x - a.x, b.z - a.z), gt = b.t - a.t;
ok(st.z < -0.9 && st.s, `stick at rim = full forward + sprint (moveZ ${st.z.toFixed(2)})`);
ok(moved > 3, `stick moved the player ${moved.toFixed(2)} m in ${gt.toFixed(2)} s game time`);
await wait(300);
ok(await ev(() => window.__slinger.Input.moveZ === 0 && !window.__slinger.Input.sprint), 'stick released = stop');
// half push walks slower than full
// look: drag on the right half
a = await G();
await T('touchStart', [[520, 200, 2]]);
for (let i = 1; i <= 5; i++) { await T('touchMove', [[520 + i * 20, 200 + i * 4, 2]]); await wait(30); }
await T('touchEnd', []);
await wait(400); b = await G();
ok(b.yaw < a.yaw - 0.05 && b.pitch < a.pitch, `drag right/down turns right and looks down (yaw ${(b.yaw - a.yaw).toFixed(3)}, pitch ${(b.pitch - a.pitch).toFixed(3)})`);
// stick + look together (two thumbs)
a = await G();
await T('touchStart', [[150, 330, 3]]); await T('touchStart', [[150, 330, 3], [560, 220, 4]]);
for (let i = 1; i <= 5; i++) { await T('touchMove', [[150, 330 - i * 14, 3], [560 - i * 15, 220, 4]]); await wait(30); }
await wait(800); b = await G();
await T('touchEnd', []);
ok(Math.hypot(b.x - a.x, b.z - a.z) > 0.5 && b.yaw > a.yaw + 0.03, 'two thumbs: move and look at once');
await wait(300);
// buttons by data-act position
const box = await ev(() => Object.fromEntries([...document.querySelectorAll('#touchUI .tc-btn')].map((n) => { const r = n.getBoundingClientRect(); return [n.dataset.act, [r.x + r.width / 2, r.y + r.height / 2, r.width, r.right, r.bottom]]; })));
log('buttons', JSON.stringify(box));
// SERUM only exists in Last Dose (hidden, 0 px, in this 1v1 mock)
ok(Object.entries(box).every(([a, [x, y, w, r, bt]]) => (a === 'serum' && w === 0) || (r <= 800 && bt <= 450 && w >= 34)), 'all buttons on screen and at least 34 px at 800x450');
await ev(() => { const S = window.__slinger; S.__hits = []; const h = S.Input.hit.bind(S.Input); S.__left = 0; const o = S.Input.endFrame.bind(S.Input); S.Input.endFrame = () => { if (S.Input.leftPressed) S.__left++; if (S.Input.pressed.has('Space')) S.__hits.push('Space'); if (S.Input.pressed.has('KeyQ')) S.__hits.push('KeyQ'); o(); }; });
const tap = async (act, id, hold = 150) => { const [x, y] = box[act]; await T('touchStart', [[x, y, id]]); await wait(hold); await T('touchEnd', []); await wait(250); };
await T('touchStart', [[box.fire[0], box.fire[1], 5]]); await wait(200);
const holding = await ev(() => window.__slinger.Input.left);
await T('touchEnd', []); await wait(300);
ok(holding && await ev(() => !window.__slinger.Input.left && window.__slinger.__left >= 1), 'fire button = left button held while touching');
a = await G(); const y0 = await ev(() => window.__slinger.G.player.pos.y);
await tap('jump', 6, 120);
ok(await ev(() => window.__slinger.__hits.includes('Space')), 'jump button sends Space');
await tap('q', 7);
ok(await ev(() => window.__slinger.__hits.includes('KeyQ')), 'Q button sends KeyQ');
await p.screenshot({ path: `${out}/touch_play.png` });
const said = await ev(() => { const G = window.__slinger.G; let t = ''; const h = G.hud.hint; G.hud.hint = (x) => { t = x; }; G.director.hint('WASD move · Mouse aim · Shift sprint · Space jump · Left Mouse: Ember Bolts'); G.hud.hint = h; return t; });
ok(!/WASD|Mouse|Shift|Space/.test(said) && /FIRE/.test(said), 'hints use touch wording: ' + said);
await tap('pause', 8);
ok(await ev(() => window.__slinger.game.state === 'paused'), 'pause button pauses');
ok(await ev(() => !document.getElementById('touchUI').classList.contains('on')), 'touch layer hidden while paused');
await p.screenshot({ path: `${out}/touch_pause.png` });
ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
log(fails ? `${fails} FAILED` : 'ALL OK');
await browser.close();
process.exit(fails ? 1 : 0);
