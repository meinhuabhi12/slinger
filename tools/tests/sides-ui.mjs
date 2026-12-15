



import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path'; import fs from 'fs';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const WS = require(path.join(process.env.NODE_PATH || '/tmp/wsdeps/node_modules', 'ws'));
// UI 31 private-room sides against a real server (:8795): Join a side, host moves a guest, lock teams, uneven toggle.
const PORT = 8795;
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
  const A = await open('Ana'), B = await open('Ben');
  await A.wait(() => window.__slinger.G.lobbyApi?.online === true);
  await A.ev(() => window.__slinger.G.lobbyApi.create('3v3'));
  ok(await A.wait(() => window.__slinger.G.lobby?.teamPick === true && !!window.__slinger.G.lobby.room), 'private room has teamPick');
  const code = await A.ev(() => window.__slinger.G.lobby.room);
  await B.ev((c) => window.__slinger.G.lobbyApi.join(c), code);
  ok(await A.wait(() => window.__slinger.G.lobby.slots.length === 2 && !!document.querySelector('#lobby .teams.pick')), 'side columns drawn');
  await A.click('#lobby [data-l="side"][data-to="B"]');
  ok(await A.wait(() => window.__slinger.G.lobby.slots.find((s) => s.id === window.__slinger.G.lobby.me)?.team === 'B'), 'Join puts me on Side B');
  ok(await A.wait(() => !!document.querySelector('#lobby .nopick .mv')), 'host sees move arrows on the unpicked guest');
  await A.click('#lobby .nopick .mv[data-to="A"]');
  ok(await B.wait(() => window.__slinger.G.lobby.slots.find((s) => s.id === window.__slinger.G.lobby.me)?.team === 'A'), 'host moved guest to Side A');
  ok(await B.ev(() => !document.querySelector('#lobby .mv')), 'guest has no move arrows');
  await A.check('#lobby [data-set="teamLock"]');
  ok(await B.wait(() => window.__slinger.G.lobby.teamLocked === true && !!document.querySelector('#lobby [data-l="side"][disabled]')), 'lock teams: guest Join disabled');
  ok(await B.ev(() => !document.querySelector('#lobby [data-l="team"]')), 'lock teams: no Switch side for guest');
  await A.check('#lobby [data-set="uneven"]');
  ok(await A.wait(() => window.__slinger.G.lobby.settings?.uneven === true), 'uneven setting sent');
} catch (e) { ok(false, 'exception', e.message); }
ok(errs.length === 0, 'no page errors', errs.slice(0, 5));
await browser.close(); srv.kill();
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
