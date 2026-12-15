// #52: the first-time controls card closes on the first touch even when it is a drag (stick), and the drag still
// moves the player. Opens dist/index.html (served here on :8783) as an emulated phone with ?touch=1.
import { createRequire } from 'module';
import http from 'http'; import fs from 'fs'; import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2] || 'dist');
const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'application/javascript' }); r.end(d); }); }).listen(8783);
let fails = 0; const ok = (c, n, i) => { console.log((c ? 'OK   ' : 'FAIL ') + n + (i !== undefined ? ' ' + JSON.stringify(i) : '')); if (!c) fails++; };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(() => { localStorage.setItem('slinger_settings', JSON.stringify({ quality: 'low', autoQ: false })); localStorage.removeItem('slinger_seenControls'); localStorage.setItem('slinger_rangeDrill', 'true'); });
await page.goto('http://localhost:8783/index.html?touch=1&online=0');
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
await page.evaluate(() => { const G = window.__slinger.G; G.lobbyUI.ctlShown = false; G.lobbyUI.showCtl(); });
ok(await page.evaluate(() => document.getElementById('ctlFirst').classList.contains('on')), 'controls card shown');
await page.waitForTimeout(600);
const cdp = await ctx.newCDPSession(page);
const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
await t('touchStart', 120, 300); await t('touchMove', 120, 270); await t('touchMove', 120, 250);
ok(await page.evaluate(() => !document.getElementById('ctlFirst').classList.contains('on')), 'a drag (no click) closes the card');
await t('touchEnd');
ok(await page.evaluate(() => JSON.parse(localStorage.getItem('slinger_seenControls') || 'false') === true), 'seenControls saved');
ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
await browser.close(); srv.close();
console.log(fails ? `FAIL (${fails})` : 'PASS'); process.exit(fails ? 1 : 0);
