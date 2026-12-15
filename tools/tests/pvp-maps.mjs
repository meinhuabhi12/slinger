// PvP maps: a 1v1 duel on every map (server: PVP_NO_MOVECHECK=1 PVP_ANY_MAP=1 PVP_PICK_S=30 node index.js)
import { createRequire } from 'module';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const maps = (process.argv[2] || 'crucible,vault,foundry,cistern,cinderworks,glasswater,rime').split(',');
for (const map of maps) {
  const spot = JSON.parse(execSync(`node ${HERE}pvp-spots.cjs ${map}`).toString());
  const room = 'M' + map.slice(0, 2).toUpperCase() + Math.floor(Math.random() * 90 + 10);
  const pages = [], errs = [];
  for (let i = 0; i < 2; i++) {
    const p = await browser.newPage({ viewport: { width: 640, height: 360 } });
    p.on('pageerror', (e) => errs.push(i + ' ' + e.message));
    await p.addInitScript(() => localStorage.setItem('slinger_settings', JSON.stringify({ quality: 'medium', autoQ: false })));
    await p.goto(`http://localhost:8787/?pvp=1v1&room=${room}&name=${map.slice(0, 3)}${i}&map=${map}`);
    pages.push(p);
  }
  for (let k = 0; k < 120; k++) { const ok = await Promise.all(pages.map((p) => p.evaluate((m) => window.__slinger?.G.level?.id === m, map).catch(() => false))); if (ok.every(Boolean)) break; await sleep(1000); }
  const info = await pages[0].evaluate(() => ({ lvl: window.__slinger.G.level.id, map: window.__slinger.G.pvp.map }));
  await pages[0].evaluate(() => window.__slinger.G.pvp.onLock('warden')); await pages[1].evaluate(() => window.__slinger.G.pvp.onLock('vanguard'));
  for (let k = 0; k < 120; k++) { if (await pages[0].evaluate(() => window.__slinger.Pvp.srvPhase === 'live')) break; await sleep(500); }
  const srvMap = await pages[0].evaluate(() => window.__slinger.G.pvp.map);
  await sleep(1500);
  await pages[0].screenshot({ path: `/tmp/map_${map}_spawn.png` });
  const place = (i, [x, z, yaw, pitch = -0.04]) => pages[i].evaluate(([x, z, yaw, pitch]) => { const P = window.__slinger.G.player; P.pos.set(x, 0.01, z); P.vel.set(0, 0, 0); P.yaw = yaw; P.pitch = pitch; }, [x, z, yaw, pitch]);
  await place(0, spot.a); await place(1, spot.b);
  await sleep(2500);
  await pages[0].screenshot({ path: `/tmp/map_${map}_duel.png` });
  for (let n = 0; n < 4; n++) { await pages[0].evaluate(() => { const S = window.__slinger; S.Pvp.spread = 0; S.Pvp.cd = 0; S.Pvp.shoot('warden', { dmg: 0, rate: 0.3, range: 70 }); }); await sleep(1200); if (!(await pages[1].evaluate(() => window.__slinger.G.player.alive))) break; }
  await sleep(1000);
  const end = await pages[0].evaluate(() => { const P = window.__slinger.G.pvp; return { score: P.score, phase: P.phase, feed: P.feed.length, lastHit: P.lastHit?.part }; });
  console.log(map, JSON.stringify(info), 'server map', srvMap, 'end', JSON.stringify(end), errs.slice(0, 3).join(' | '));
  for (const p of pages) await p.close();
}
await browser.close();
