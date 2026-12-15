// Soak test (gameplay 44; PvP-only since main-063): boot title, then (each PvP arena -> title) LOOPS times. At every stop it logs GPU objects
// (renderer.info geometries/textures/programs) and JS heap after GC. Pass = every stop in the last loop is within 5%
// of the same stop in loop BASE (heap within 5% or 1.5 MB, whichever is larger). BASE defaults to 2: loop 1 is the
// warm-up, when textures are generated on demand (materials.js lazy T) and shaders compile for the first time.
// Usage: node tools/tests/soak.mjs [distDir]   env LOOPS=3 OUT=/path/soak.md
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const dist = path.resolve(process.argv[2] || 'dist'), LOOPS = +(process.env.LOOPS || 3), BASE = +(process.env.BASE || 2);
const file = fs.existsSync(path.join(dist, 'slinger.html')) ? 'slinger.html' : 'index.html';
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(dist, u === '/' ? file : u); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'application/javascript' }); r.end(d); }); });
await new Promise((ok) => srv.listen(0, ok));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(() => localStorage.setItem('slinger_settings', JSON.stringify({ quality: 'low', autoQ: false })));
await page.goto(`http://localhost:${srv.address().port}/${file}`);
await page.waitForFunction(() => window.__slinger?.game?.state === 'menu', null, { timeout: 240000 });
const frames = (n) => page.evaluate((n) => new Promise((ok) => { let k = 0; const f = () => (++k >= n ? ok() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
const sample = () => page.evaluate(async () => {
  const { G } = window.__slinger, info = G.renderer.r.info;
  for (let i = 0; i < 3; i++) { window.gc(); await new Promise((r) => setTimeout(r, 150)); }
  return { geos: info.memory.geometries, texs: info.memory.textures, progs: info.programs?.length || 0, heapMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) };
});
const stops = [
  ...['crucible', 'vault', 'foundry', 'cistern', 'cinderworks', 'glasswater', 'rime'].map((id) => [id, async () => {
    await page.evaluate(() => { const S = window.__slinger; S.G.pvp = null; if (S.game.state !== 'menu') S.game.quitToMenu(); }); await page.waitForTimeout(800); // the pointer-unlock from quitting lands late
    await page.evaluate(async (id) => { const S = window.__slinger, G = S.G;
      G.pvp = { on: true, mode: '1v1', phase: 'live', map: id, mapId: id, myTeam: 'A', me: 'me', players: [{ id: 'me', team: 'A' }], revealed: [], score: { A: 0, B: 0 }, feed: [] };
      await S.game.enterPvp(id); G.player.damage = () => {}; }, id);
  }]),
  ['title-end', async () => { await page.evaluate(() => { const S = window.__slinger; S.G.pvp = null; S.game.quitToMenu(); }); }],
];
const rows = [];
{ await frames(20); const s = await sample(); rows.push({ loop: 0, stop: 'boot title', ...s }); console.log(0, 'boot', JSON.stringify(s)); }
for (let loop = 1; loop <= LOOPS; loop++) for (const [name, go] of stops) { await go(); await frames(20); const s = await sample(); rows.push({ loop, stop: name, ...s }); console.log(loop, name, JSON.stringify(s)); }
const bad = [];
for (const r of rows.filter((r) => r.loop === LOOPS)) {
  const b = rows.find((x) => x.loop === BASE && x.stop === r.stop);
  for (const k of ['geos', 'texs', 'progs']) if (r[k] > b[k] * 1.05 && r[k] - b[k] > 1) bad.push(`${r.stop} ${k} ${b[k]} -> ${r[k]}`);
  if (r.heapMB > Math.max(b.heapMB * 1.05, b.heapMB + 1.5)) bad.push(`${r.stop} heap ${b.heapMB} -> ${r.heapMB} MB`);
}
const md = `## soak ${new Date().toISOString().slice(0, 16)}Z · ${bad.length ? 'FAIL' : 'PASS'}\n\n| loop | stop | geometries | textures | programs | heap MB |\n|---|---|---|---|---|---|\n` + rows.map((r) => `| ${r.loop} | ${r.stop} | ${r.geos} | ${r.texs} | ${r.progs} | ${r.heapMB} |`).join('\n') + `\n\n${bad.length ? 'Growth: ' + bad.join('; ') : 'No growth over 5% between loop ' + BASE + ' and loop ' + LOOPS + ' (loop 1 = warm-up).'}\nPage errors: ${errs.length}${errs.length ? ' (' + errs.slice(0, 3).join(' | ') + ')' : ''}\n`;
console.log(md);
if (process.env.OUT) fs.appendFileSync(process.env.OUT, md + '\n');
await browser.close(); srv.close();
process.exit(bad.length || errs.length ? 1 : 0);
