// usage: node shot.mjs <scenario-file.mjs>
import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
import http from 'http'; import fs from 'fs'; import path from 'path';
const root = process.env.DIST || '/home/user/slinger/dist';
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0]) === '/' ? 'index.html' : decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html' : 'application/javascript' }); r.end(d); }); }).listen(+(process.env.PORT || 8765));
const scen = (await import(path.resolve(process.argv[2]))).default;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
if (process.env.Q) await page.addInitScript((q) => localStorage.setItem('slinger_settings', JSON.stringify({ quality: q })), process.env.Q);
await page.goto('http://localhost:' + (process.env.PORT || 8765) + '/index.html');
await page.waitForFunction(() => window.__slinger && window.__slinger.game.state === 'menu', null, { timeout: 120000 });
page.waitGame = async (sec) => { const t0 = await page.evaluate(() => window.__slinger.G.time); await page.waitForFunction((t) => window.__slinger.G.time >= t, t0 + sec, { timeout: 180000, polling: 100 }); };
const shot = async (n) => { await page.screenshot({ path: `${process.env.SHOTS || '/home/user/shots'}/${n}.png` }); console.log('shot', n); };
try { await scen(page, shot); } catch (e) { console.log('SCENARIO ERROR', e.message); }
console.log(errs.slice(0, 30).join('\n'));
await browser.close(); srv.close();
