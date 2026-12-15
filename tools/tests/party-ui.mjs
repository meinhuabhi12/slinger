



import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path'; import fs from 'fs';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const WS = require(path.join(process.env.NODE_PATH || '/tmp/wsdeps/node_modules', 'ws'));
// UI 30 party panel against a real server (:8794): make a party from the title, join by link, member PLAY waits
// for the leader, leader PLAY queues both, leave.
const PORT = 8794;
const srv = spawn('node', ['index.js'], { cwd: path.resolve('server'), env: { ...process.env, PORT, MMR_FILE: 'off' }, stdio: ['ignore', 'pipe', 'pipe'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errs = [];
async function open(name, q = '') {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errs.push(name + ' pageerror: ' + e.message));
  await page.addInitScript((n) => { localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })); localStorage.setItem('netName', n); }, name);
  await page.goto(`http://localhost:${PORT}/${q}`);
  await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
  page.ev = (f, a) => page.evaluate(f, a);
  page.wait = (f, a, t = 30000) => page.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
  return page;
}
try {
  const A = await open('Ana');
  ok(await A.wait(() => window.__slinger.G.lobbyApi?.online === true && getComputedStyle(document.getElementById('partyBar')).display !== 'none'), 'party bar shows when online');
  await A.click('#partyBar [data-pt="open"]');
  ok(await A.wait(() => !document.getElementById('party').classList.contains('hidden')), 'Party up opens the panel');
  await A.click('#party [data-pt="create"]');
  ok(await A.wait(() => /^[A-Z0-9]{4}$/.test(document.querySelector('#party .code')?.textContent || '')), 'Make a party shows the code');
  const link = await A.ev(() => window.__slinger.G.lobbyApi.partyLink());
  ok(await A.ev(() => !!document.querySelector('#party .qr svg')), 'QR drawn');
  const B = await open('Ben', link.slice(link.indexOf('?')));
  ok(await A.wait(() => document.querySelectorAll('#party .pMem > div:not(.open)').length === 2), 'leader panel lists 2 members');
  ok(await B.wait(() => /starts the search/.test(document.getElementById('playTag').textContent)), 'member PLAY says the leader starts', await B.ev(() => document.getElementById('playTag').textContent));
  await B.click('#btnPlay'); await sleep(800);
  ok(await B.ev(() => !window.__slinger.G.lobby), 'member PLAY does not queue');
  await A.click('#party [data-pt="back"]'); await A.click('#btnPlay');
  ok(await A.wait(() => window.__slinger.G.lobby?.state === 'queue') && await B.wait(() => window.__slinger.G.lobby?.state === 'queue'), 'leader PLAY queues both');
  await A.ev(() => window.__slinger.G.lobbyApi.cancel()); await sleep(600);
  await B.ev(() => window.__slinger.G.menus?.showMenu?.()); await B.ev(() => document.querySelector('#partyBar [data-pt="open"]').click());
  await B.click('#party [data-pt="leave"]');
  ok(await A.wait(() => (window.__slinger.G.lobbyApi.party?.members.length || 0) === 1), 'member leaves: leader sees 1');
} catch (e) { ok(false, 'exception', e.message); }
ok(errs.length === 0, 'no page errors', errs.slice(0, 5));
await browser.close(); srv.kill();
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
