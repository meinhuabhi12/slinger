import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const pages = [], errs = [];
const room = 'TV' + Math.floor(Math.random() * 90 + 10);
const N = 6;
for (let i = 0; i < N; i++) {
  const p = await browser.newPage({ viewport: { width: 400, height: 225 } });
  p.on('pageerror', (e) => errs.push(i + ' pageerror: ' + e.message + ' ' + (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(i + ' console: ' + m.text()); });
  await p.addInitScript(() => localStorage.setItem('slinger_settings', JSON.stringify({ quality: 'low' })));
  await p.goto(`http://localhost:8787/?pvp=3v3&room=${room}&name=D${i}&map=crucible`);
  pages.push(p);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (i, f, a) => pages[i].evaluate(f, a);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
for (let k = 0; k < 240; k++) { const ok = await Promise.all(pages.map((p) => p.evaluate(() => window.__slinger?.G.level?.id === 'crucible').catch(() => false))); if (ok.every(Boolean)) break; await sleep(1000); }
const ids = await Promise.all(pages.map((p) => p.evaluate(() => window.__slinger.G.net.id)));
const teams = await Promise.all(pages.map((p) => p.evaluate(() => window.__slinger.G.pvp.myTeam)));
log('ids', ids.join(','), 'teams', teams.join(''));
const A = [...Array(N).keys()].filter((i) => teams[i] === 'A'), B = [...Array(N).keys()].filter((i) => teams[i] === 'B');
const c0 = await ev(0, () => { const P = window.__slinger.G.pvp; return { phase: P.phase, me: P.me, target: P.target, pickTime: P.pickTime, timeLeft: P.timeLeft, n: P.players.length, hooks: ['onPick', 'onLock', 'onRematch', 'onLeave'].every((h) => typeof P[h] === 'function') }; });
log('CONTRACT', JSON.stringify(c0));
// picks: A0 warden, A1 tries warden (must be refused) then conductor, A2 mender; B0 warden, B1 vanguard, B2 conductor
await ev(A[0], () => window.__slinger.G.pvp.onLock('warden'));
await sleep(1500);
await ev(A[1], () => window.__slinger.G.pvp.onLock('warden'));
await sleep(2500);
const a1 = await ev(A[1], () => { const P = window.__slinger.G.pvp; return P.players.find((p) => p.id === P.me); });
log('A1 duplicate warden ->', JSON.stringify({ theme: a1.theme, locked: a1.locked }));
const enemyView = await ev(B[0], (id) => window.__slinger.G.pvp.players.find((p) => p.id === id), ids[A[0]]);
log('B0 sees A0 during pick ->', JSON.stringify({ theme: enemyView.theme, locked: enemyView.locked }));
await ev(A[1], () => window.__slinger.G.pvp.onLock('conductor'));
await ev(A[2], () => window.__slinger.G.pvp.onLock('mender'));
await ev(B[0], () => window.__slinger.G.pvp.onLock('warden'));
await ev(B[1], () => window.__slinger.G.pvp.onLock('vanguard'));
await ev(B[2], () => window.__slinger.G.pvp.onLock('conductor'));
for (let k = 0; k < 120; k++) { const ph = await ev(0, () => window.__slinger.Pvp.srvPhase); if (ph === 'live') break; await sleep(500); }
const themes = await Promise.all(pages.map((p) => p.evaluate(() => window.__slinger.G.spells.theme?.id)));
log('LIVE themes', themes.join(','), 'freeze seen', await ev(0, () => window.__slinger.G.pvp.freeze));
// count snap-backs per client
for (const p of pages) await p.evaluate(() => { const S = window.__slinger; S.fix = 0; const f = S.Pvp.onFix.bind(S.Pvp); S.Pvp.onFix = (m) => { S.fix++; f(m); }; });
const pos = (i) => ev(i, () => { const p = window.__slinger.G.player.pos; return { x: +p.x.toFixed(2), z: +p.z.toFixed(2) }; });
const walk = async (i, x, z) => {
  for (let k = 0; k < 20; k++) {
    const p = await pos(i), dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); if (d < 0.05) return;
    const s = Math.min(1, 2.2 / d);
    await ev(i, ([nx, nz]) => { const P = window.__slinger.G.player; P.pos.x = nx; P.pos.z = nz; P.vel.set(0, 0, 0); }, [p.x + dx * s, p.z + dz * s]);
    await sleep(900);
  }
};
const aim = (i, yaw, pitch) => ev(i, ([y, p]) => { const P = window.__slinger.G.player; P.yaw = y; P.pitch = p; }, [yaw, pitch]);
await Promise.all([walk(A[0], -6, 3.5), walk(B[0], 6, 3.5)]);
log('walked', JSON.stringify(await pos(A[0])), JSON.stringify(await pos(B[0])), 'fixes', (await Promise.all(pages.map((p) => p.evaluate(() => window.__slinger.fix)))).join(','));
await aim(A[0], -Math.PI / 2, -0.04); await aim(B[0], Math.PI / 2, -0.04);
await sleep(1500);
const hpOf = (i, id) => ev(i, (id) => window.__slinger.G.pvp.players.find((p) => p.id === id)?.hp, id);
const shoot = (i) => ev(i, () => { const S = window.__slinger; S.Pvp.spread = 0; S.Pvp.cd = 0; S.Pvp.shoot(S.G.spells.theme.id, { dmg: 0, rate: 0.3, range: 70 }); });
await shoot(A[0]); await sleep(1500);
log('SHOT A0->B0: B0 hp on all clients', (await Promise.all(pages.map((_, i) => hpOf(i, ids[B[0]])))).join(','), 'A0 lastHit', JSON.stringify(await ev(A[0], () => window.__slinger.G.pvp.lastHit)));
// ice wall between them
await aim(A[0], -Math.PI / 2, -0.27);
await ev(A[0], () => window.__slinger.Pvp.castQ('warden'));
await sleep(2000);
log('ICE WALL count per client', (await Promise.all(pages.map((p) => p.evaluate(() => window.__slinger.G.spells.walls.length)))).join(','));
await aim(A[0], -Math.PI / 2, -0.04); await sleep(400);
const hb = await hpOf(0, ids[B[0]]); await shoot(A[0]); await sleep(1500);
log('SHOT THROUGH WALL: B0 hp', hb, '->', await hpOf(0, ids[B[0]]));
// conductor beacon near B0 (A1 walks up behind A0 lane and throws it at B0)
await walk(A[1], -8, 1);
const bp = await pos(A[1]);
await ev(A[1], ([x, z]) => { const P = window.__slinger.G.player; const dx = 6 - x, dz = 3.5 - z; P.yaw = Math.atan2(-dx, -dz); P.pitch = -Math.atan2(1.68, Math.hypot(dx, dz) - 1); }, [bp.x, bp.z]);
await ev(A[1], () => window.__slinger.Pvp.castQ('conductor'));
await sleep(2500);
log('BEACON: A0 revealed', JSON.stringify(await ev(A[0], () => window.__slinger.G.pvp.revealed)), 'B0 revealed (own team none)', JSON.stringify(await ev(B[0], () => window.__slinger.G.pvp.revealed)),
  'A0 rim through walls', await ev(A[0], (id) => { const pr = window.__slinger.G.net.peers.get(id); const r = pr?.avatar?.getObjectByName('rim'); return r ? !r.userData.mat.depthTest : 'no rim'; }, ids[B[0]]),
  'beacons per client', (await Promise.all(pages.map((p) => p.evaluate(() => window.__slinger.G.spells.beacons.length)))).join(','));
log('RIMS: A0 sees rims on', JSON.stringify(await ev(A[0], () => [...window.__slinger.G.net.peers.values()].map((p) => p.name + ':' + !!p.avatar?.getObjectByName('rim')))));
// wait for wall to melt (6 s), then kill B0 (marked +15%)
await sleep(5000);
log('walls after melt', (await Promise.all(pages.map((p) => p.evaluate(() => window.__slinger.G.spells.walls.length)))).join(','));
for (let n = 0; n < 3; n++) { if ((await hpOf(0, ids[B[0]])) <= 0) break; await shoot(A[0]); await sleep(1200); }
await sleep(1000);
log('KILL: feed on all', JSON.stringify(await Promise.all(pages.map((p) => p.evaluate(() => window.__slinger.G.pvp.feed.map((f) => `${f.id}:${f.killer}>${f.victim}:${f.slot}:${f.theme}:${f.head}`).join('|'))))));
log('KDA A0', JSON.stringify(await ev(B[1], (id) => { const p = window.__slinger.G.pvp.players.find((q) => q.id === id); return { k: p.k, d: p.d, a: p.a }; }, ids[A[0]])), 'A0 ult', await ev(A[0], () => window.__slinger.G.pvp.ult + '/' + window.__slinger.G.pvp.ultMax));
// vanguard dash should not be refused; a teleport should
const f0 = await ev(B[1], () => window.__slinger.fix);
await ev(B[1], () => { const S = window.__slinger; S.G.player.yaw = Math.PI / 2; S.Pvp.castQ('vanguard'); });
await sleep(3000);
log('DASH: B1 fixes', f0, '->', await ev(B[1], () => window.__slinger.fix));
const tp0 = await pos(B[2]);
await ev(B[2], () => { const P = window.__slinger.G.player; P.pos.x -= 14; });
await sleep(2500);
log('TELEPORT: B2 from', JSON.stringify(tp0), 'now', JSON.stringify(await pos(B[2])), 'fixes', await ev(B[2], () => window.__slinger.fix));
log('UI: pvp body class on A0', await ev(A[0], () => document.body.classList.contains('pvp')), 'scoreTop', await ev(A[0], () => document.getElementById('pvpTop')?.innerText.replace(/\s+/g, ' ').slice(0, 80)));
await pages[A[0]].screenshot({ path: '/home/user/t16/p3a.png' });
await pages[B[0]].screenshot({ path: '/home/user/t16/p3b.png' });
console.log(errs.slice(0, 20).join('\n'));
await browser.close();
