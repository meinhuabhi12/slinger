import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('http://localhost:8787/');
for (let k = 0; k < 120; k++) { if (await p.evaluate(() => window.__slinger?.game.state === 'menu').catch(() => false)) break; await new Promise((r) => setTimeout(r, 1000)); }
const r = await p.evaluate(async () => {
  const { G, AutoQ } = window.__slinger;
  await new Promise((r) => setTimeout(r, 4000));
  const out = { gpu: AutoQ.gpu, probeLevel: AutoQ.level, cap: AutoQ.cap, quality: G.settings.quality, pr: G.renderer.r.getPixelRatio(), shadows: G.renderer.r.shadowMap.enabled, bloom: G.renderer.bloom.enabled, log: AutoQ.log.slice() };
  // simulate devices: stop the real loop's input to AutoQ by forcing state checks through frame() directly
  const { probe } = { probe: null };
  const sim = (lvl, cap, ms, secs) => { AutoQ.level = lvl; AutoQ.cap = cap; AutoQ.on = true; AutoQ.lastDrop = -1e9; AutoQ.ups = 0; AutoQ.fast = 0; AutoQ.reset(); AutoQ.hold = 0; AutoQ.clock = 1000; const seen = [];
    for (let t = 0; t < secs; t += ms / 1000) { AutoQ.frame(ms, 'playing'); if (seen[seen.length - 1] !== AutoQ.level) seen.push(AutoQ.level); } return seen.join('>'); };
  // freeze the real loop's contribution while simulating
  const realFrame = AutoQ.frame.bind(AutoQ); const g = G.game; const st = g.state; g.state = 'paused';
  out.slow30ms = sim(5, 5, 30, 20);
  out.verySlow60ms = sim(5, 5, 60, 20);
  out.fast8ms_fromLow = sim(1, 4, 8, 60);
  out.fast8ms_capped = sim(4, 4, 8, 60);
  out.ok16ms = sim(3, 5, 16, 30);
  g.state = st;
  // manual pick turns auto off
  G.settings.quality = 'high'; G.game.applySettings();
  out.manual = { on: AutoQ.on, autoQSetting: G.settings.autoQ, level: AutoQ.level, pr: G.renderer.r.getPixelRatio() };
  return out;
});
console.log(JSON.stringify(r, null, 1));
await p.screenshot({ path: '/home/user/t29/aq.png' });
console.log(errs.join('\n'));
await browser.close();
