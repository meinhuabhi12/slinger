// gameplay 57: practice range checks (headless). node tools/tests/range.mjs   (DIST=dist dir, default ./dist)
// Runs the range offline (no server): headshot damage = lmb dmg x head multiplier, a blast hits the pack with falloff,
// a dummy pops and stands back up, the DPS readout is sane, all 4 themes switch, R-reset, and an arena loads as a
// title backdrop with no match running.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const root = process.env.DIST || path.resolve('dist');
const TUNE = JSON.parse(fs.readFileSync(path.resolve('server/pvp-tuning.json')));
const PORT = +(process.env.PORT || 8772);
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0] === '/' ? 'slinger.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': 'text/html' }); r.end(d); }); }).listen(PORT);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
const errs = [];
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.addInitScript(() => localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })));
await page.goto(`http://localhost:${PORT}/`);
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = (f, a) => page.evaluate(f, a);

// backdrop: any arena loads with no match
const bd = await ev(() => { const S = window.__slinger; S.game.loadBackdrop('vault'); return { lvl: S.G.level?.id, pvp: !!S.G.pvp }; });
ok(bd.lvl && !bd.pvp, 'loadBackdrop(vault) with no match', bd);

await ev(() => window.__slinger.game.enterRange('crucible', { theme: 'warden' }));
await page.waitForFunction(() => { const G = window.__slinger.G; return G.pvp?.phase === 'live' && G.range && G.player.alive && G.spells.theme?.id === 'warden' && G.rangeMod.aimed; }, null, { timeout: 120000 });
const info = await ev(() => { const G = window.__slinger.G, R = G.rangeMod; return { n: R.dummies.length, lanes: R.dummies.map((d) => d.lane), peers: G.net.peers.size, drill: G.range.drill?.step }; });
ok(info.n >= 7, 'dummies placed on Crucible', info);
ok(info.drill === 0, 'first visit starts the drill', info);
await ev(() => window.__slinger.G.range.onSkipDrill());

// aim helper: point the camera at a dummy's head/chest, then fire one shot
const aimAt = (id, y) => ev(([id, y]) => {
  const { G } = window.__slinger, d = G.rangeMod.dummies.find((q) => q.p.id === id), P = G.player;
  const cam = G.camera.position, dx = d.cx - cam.x, dz = d.cz - cam.z, dy = d.cy + y - cam.y;
  P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz));
  P.vel.set(0, 0, 0);
}, [id, y]);
const settle = () => page.waitForFunction(() => window.__slinger.G.time > (window.__t0 = window.__t0 ?? 0), null).then(async () => { const t = await ev(() => window.__slinger.G.time); await page.waitForFunction((t) => window.__slinger.G.time > t + 0.15, t, { timeout: 60000 }); });
const fire = async () => {
  const n0 = await ev(() => window.__slinger.G.rangeMod.stats.shots);
  await ev(() => { window.__slinger.Pvp.spread = 0; window.__slinger.Input.left = true; });
  await page.waitForFunction((n0) => window.__slinger.G.rangeMod.stats.shots > n0, n0, { timeout: 60000 });
  await ev(() => { window.__slinger.Input.left = false; });
  await sleep(150);
};
const near = await ev(() => { const R = window.__slinger.G.rangeMod, d = R.dummies.filter((q) => q.lane === 'static')[1]; const P = window.__slinger.G.player; P.pos.set(d.x - 7, 0, d.z); P.vel.set(0, 0, 0); return d.p.id; });
// stand still at the spawn, aim at the near static dummy's head (hitbox centre 1.6 m)
for (let i = 0; i < 3; i++) { await aimAt(near, 1.6); await settle(); }
await aimAt(near, 1.6); await settle();
await fire();
const h1 = await ev(() => window.__slinger.G.range.lastHit);
const wDmg = TUNE.lmb.warden.dmg;
ok(h1 && h1.head && h1.dmg === Math.round(wDmg * TUNE.parts.head), 'headshot = lmb dmg x head', { h1, want: Math.round(wDmg * TUNE.parts.head) });
await sleep(1000);
await aimAt(near, 1.2); await settle(); await settle();
await fire();
const h2 = await ev(() => window.__slinger.G.range.lastHit);
ok(h2 && !h2.head && h2.dmg === Math.round(wDmg * TUNE.parts.body), 'body shot = lmb dmg', h2);
// kill it (68 + 34 + ...), check the pop and the stand-up
for (let i = 0; i < 4; i++) { const alive = await ev((id) => window.__slinger.G.rangeMod.dummies.find((d) => d.p.id === id).p.pv.alive, near); if (!alive) break; await aimAt(near, 1.6); await settle(); await fire(); await sleep(350); }
const popped = await ev((id) => { const d = window.__slinger.G.rangeMod.dummies.find((q) => q.p.id === id); return { alive: d.p.pv.alive, popT: d.popT, ttk: window.__slinger.G.range.ttk }; }, near);
ok(!popped.alive && popped.popT > 0, 'dummy pops at 0 Life', popped);
await ev(async () => { const G = window.__slinger.G, t0 = G.time; while (G.time < t0 + 1.9) await new Promise((r) => setTimeout(r, 100)); }); // game time: headless runs at a few fps
const up = await ev((id) => { const d = window.__slinger.G.rangeMod.dummies.find((q) => q.p.id === id); return { alive: d.p.pv.alive, hp: d.p.pv.hp }; }, near);
ok(up.alive && up.hp === TUNE.hp, 'dummy stands back up at full Life', up);
const R1 = await ev(() => { const r = window.__slinger.G.range; return { dps: r.dps, peak: r.dpsPeak, dmg: r.dmg, shots: r.shots, hits: r.hits, heads: r.heads }; });
ok(R1.dmg > 0 && R1.hits >= 2 && R1.heads >= 1 && R1.peak > 0, 'readouts count damage, hits, heads, DPS', R1);

// blast the pack (RMB): 2+ dummies hit, the centre one hardest
const pack = await ev(() => window.__slinger.G.rangeMod.dummies.filter((d) => d.lane === 'pack').map((d) => d.p.id));
if (pack.length === 3) {
  await ev(() => window.__slinger.G.rangeMod.setTargets('static'));
  const hp0 = await ev((ids) => ids.map((id) => window.__slinger.G.rangeMod.dummies.find((d) => d.p.id === id).p.pv.hp), pack);
  await aimAt(pack[1], 0.4); await settle(); await settle();
  await ev(() => { const { G, Input } = window.__slinger; G.player.mana = 100; Input.rightPressed = true; });
  await sleep(1500);
  const hp1 = await ev((ids) => ids.map((id) => window.__slinger.G.rangeMod.dummies.find((d) => d.p.id === id).p.pv.hp), pack);
  const lost = hp0.map((h, i) => h - hp1[i]);
  ok(lost.filter((x) => x > 0).length >= 2 && Math.max(...lost) <= TUNE.rmb.dmg, 'RMB blast hits the pack with falloff', { lost });
  await ev(() => window.__slinger.G.rangeMod.setTargets('moving'));
} else ok(false, 'pack has 3 dummies', pack);

// themes
for (const th of ['vanguard', 'conductor', 'warden', 'mender']) {
  await ev((th) => window.__slinger.G.range.onTheme(th), th);
  await sleep(300); await settle();
  const t = await ev(() => ({ th: window.__slinger.G.spells.theme?.id, srv: window.__slinger.G.rangeMod.me.pv.theme, view: window.__slinger.G.range.theme }));
  ok(t.th === th && t.srv === th && t.view === th, `theme ${th}`, t);
}
// Q in practice mode comes back fast, and is accepted by the match
await ev(() => { window.__slinger.Input.pressed.add('KeyQ'); });
await sleep(800); await settle();
const q = await ev(() => ({ qLocal: window.__slinger.Pvp.qLocal, qAt: window.__slinger.G.rangeMod.me.pv.qAt > 0 }));
ok(q.qAt && q.qLocal <= 0.25 * 20, 'Q cast accepted, practice cooldown', q);
// reset
await ev(() => window.__slinger.G.range.onReset());
const R2 = await ev(() => ({ dmg: window.__slinger.G.range.dmg, shots: window.__slinger.G.rangeMod.stats.shots }));
ok(R2.shots === 0, 'reset clears the readouts', R2);
// drill: steps 0-4 by events, then the real karma step (inject with G, rest at the Tree)
await ev(() => { const R = window.__slinger.G.rangeMod; R.startDrill(); R.drillEvent('theme'); for (let i = 0; i < 5; i++) R.drillEvent('hit'); R.drillEvent('blast2'); R.drillEvent('q'); R.drillEvent('f'); });
await sleep(400); await settle();
const k0 = await ev(() => ({ step: window.__slinger.G.range.drill?.step, rules: window.__slinger.G.pvp.rules, karma: window.__slinger.G.pvp.karma, serums: window.__slinger.G.pvp.serums, text: window.__slinger.G.range.drill?.text }));
ok(k0.step === 5 && k0.rules === 'lastdose' && k0.karma >= 84 && k0.serums >= 1, 'drill reaches the karma step (Last Dose rules on)', k0);
await ev(() => window.__slinger.Input.pressed.add('KeyG'));
await page.waitForFunction(() => window.__slinger.G.rangeMod.me.pv.karma < 50, null, { timeout: 60000 }).catch(() => {});
const k1 = await ev(() => ({ karma: window.__slinger.G.rangeMod.me.pv.karma, sub: window.__slinger.G.rangeMod.drill?.sub }));
ok(k1.karma < 50, 'serum injected in the drill', k1);
await ev(() => { const { G } = window.__slinger, t = G.rangeMod.match.tree; G.player.pos.set(t.x + 1.5, t.y, t.z + 1.5); G.player.vel.set(0, 0, 0); });
await page.waitForFunction(() => window.__slinger.G.range.drill?.done, null, { timeout: 90000 }).catch(() => {});
const k2 = await ev(() => ({ drill: window.__slinger.G.range.drill, rules: window.__slinger.G.pvp.rules, karma: window.__slinger.G.rangeMod.me.pv.karma }));
ok(k2.drill?.done && k2.rules === 'duel', 'Tree cleanses, drill done, back to range rules', k2);
// exit back to the title
await ev(() => window.__slinger.G.range.onExit());
await sleep(500);
const ex = await ev(() => ({ state: window.__slinger.game.state, pvp: !!window.__slinger.G.pvp, range: !!window.__slinger.G.range, local: !!window.__slinger.Net.local }));
ok(ex.state === 'menu' && !ex.pvp && !ex.range && !ex.local, 'exit returns to the title', ex);
ok(!errs.length, 'no page errors', errs.slice(0, 5));
console.log(fails ? `FAIL (${fails})` : 'PASS');
await browser.close(); srv.close();
process.exit(fails ? 1 : 0);
