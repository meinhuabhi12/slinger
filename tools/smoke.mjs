// Release smoke test (PvP-only since main-063): serves dist/, loads the game headless and walks
// title -> Play (queues; no server here, so it must fall back to Practice) -> each PvP arena (local mock
// match, time must advance) -> ?pvpdemo=3v3. Server-backed rounds: tools/tests/pvp-3v3.mjs, pvp-maps.mjs.
// Logs page errors and any request that leaves localhost. Appends a result block to SMOKE_OUT (markdown).
// Usage: node tools/smoke.mjs [distDir] [label]   env SMOKE_OUT=/path/SMOKE.md
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const dist = path.resolve(process.argv[2] || 'dist'), label = process.argv[3] || 'build';
const file = fs.existsSync(path.join(dist, 'slinger.html')) ? 'slinger.html' : 'index.html';
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = path.join(dist, u === '/' ? file : u); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'application/javascript' }); r.end(d); }); });
await new Promise((ok) => srv.listen(0, ok));
const base = `http://localhost:${srv.address().port}/${file}`;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const rows = [], errs = [], ext = new Set();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => errs.push(e.message));
page.on('request', (r) => { const u = r.url(); if (!/^(http:\/\/localhost|data:|blob:|about:)/.test(u)) ext.add(u); });
const step = async (name, fn) => { const t = Date.now(), n = errs.length; let ok = true, note = ''; try { note = (await fn()) || ''; } catch (e) { ok = false; note = e.message.split('\n')[0]; } if (errs.length > n) ok = false; rows.push({ name, ok, note, s: ((Date.now() - t) / 1000).toFixed(0) }); console.log(ok ? 'OK  ' : 'FAIL', name, note); };
const st = () => page.evaluate(() => window.__slinger?.game?.state);
await step('title menu loads', async () => { await page.goto(base); await page.waitForFunction(() => window.__slinger?.game?.state === 'menu', null, { timeout: 180000 }); await page.evaluate(() => window.__slinger.game.menus.showMenu()); return 'state ' + await st(); });
// UI 24: PLAY queues in one click. With no server here the join fails, and the title must turn PLAY into Practice (offline)
await step('Play -> queue or offline practice', async () => { await page.waitForTimeout(1500); await page.click('#btnPlay'); await page.waitForTimeout(2500); const r = await page.evaluate(() => ({ lbl: document.getElementById('playLbl')?.textContent, q: document.getElementById('qPill')?.classList.contains('on'), lob: document.getElementById('lobby')?.classList.contains('on') })); if (!r.q && !r.lob && r.lbl !== 'Practice') throw new Error('no queue, lobby or offline state: ' + JSON.stringify(r)); return r.q ? 'queued' : r.lob ? 'lobby' : 'offline: PLAY = Practice'; });
const arenas = await page.evaluate(() => window.__slinger.arenas);
for (const id of arenas) {
  await step(`arena ${id}`, async () => {
    await page.evaluate(() => { const S = window.__slinger; S.G.pvp = null; if (S.game.state !== 'menu') S.game.quitToMenu(); }); await page.waitForTimeout(800); // the pointer-unlock from quitting lands late
    await page.evaluate(async (id) => { const S = window.__slinger, G = S.G;
      G.pvp = { on: true, mode: '1v1', phase: 'live', map: id, mapId: id, myTeam: 'A', me: 'me', players: [{ id: 'me', team: 'A' }], revealed: [], score: { A: 0, B: 0 }, feed: [] };
      await S.game.enterPvp(id); G.player.damage = () => {}; }, id);
    await page.waitForFunction(() => window.__slinger.G.time > 0, null, { timeout: 60000 }); const t0 = await page.evaluate(() => window.__slinger.G.time);
    await page.waitForFunction((t) => window.__slinger.G.time > t + 1, t0, { timeout: 120000 });
    return await page.evaluate(() => `${window.__slinger.G.level?.id} · ${window.__slinger.game.state}`);
  });
}
await page.evaluate(() => { const S = window.__slinger; S.G.pvp = null; S.game.quitToMenu(); });
await step('?pvpdemo=3v3', async () => { await page.goto(base + '?pvpdemo=3v3'); await page.waitForFunction(() => window.__slinger?.game?.state, null, { timeout: 180000 }); await page.waitForTimeout(4000); await page.evaluate(() => window.__slinger.G.pvpUI?.demo?.('3v3')); await page.waitForTimeout(3000); return 'phase ' + await page.evaluate(() => window.__slinger.G.pvp?.phase); });
await browser.close(); srv.close();
const size = fs.statSync(path.join(dist, file)).size, pass = rows.every((r) => r.ok) && ext.size === 0;
const md = [`## ${new Date().toISOString().slice(0, 16).replace('T', ' ')}Z · ${label} · ${pass ? 'PASS' : 'FAIL'}`, `${file}: ${(size / 1048576).toFixed(2)} MB · external requests: ${ext.size ? [...ext].join(', ') : 'none'}`, '', '| Step | Result | Time | Note |', '|---|---|---|---|', ...rows.map((r) => `| ${r.name} | ${r.ok ? 'OK' : 'FAIL'} | ${r.s}s | ${r.note.replace(/\|/g, '/')} |`), ...(errs.length ? ['', 'Page errors:', ...errs.map((e) => `- ${e}`)] : []), '', ''].join('\n');
if (process.env.SMOKE_OUT) { const o = process.env.SMOKE_OUT; const head = fs.existsSync(o) ? '' : '# Slinger smoke log\nNewest last. Run by tools/smoke.mjs on each main release.\n\n'; fs.appendFileSync(o, head + md); }
console.log(md); process.exit(pass ? 0 : 1);
