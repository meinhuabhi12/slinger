// gameplay 58: matchmaking in the browser. NODE_PATH=<ws> node tools/tests/lobby.mjs   (DIST=dist dir, default ./dist)
// Starts its own server (:8793, short timers) that serves dist/slinger.html, opens two pages and drives
// G.lobbyApi / G.lobby the way the UI does: online on boot, quick queue, queue while practising (the range steps
// aside when the match is found), ready check, match with server-picked teams, queue count in the match,
// back to queue after the match, private auto room with host settings + Start, party link, offline fallback.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path'; import fs from 'fs';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const WS = require(path.join(process.env.NODE_PATH || '/tmp/wsdeps/node_modules', 'ws'));
const PORT = 8793;
const srv = spawn('node', ['index.js'], { cwd: path.resolve('server'), env: { ...process.env, PORT, MM_FORM_K: '0.15', READY_S: '6', COUNTDOWN_S: '0.5', MMR_FILE: 'off', PVP_PICK_S: '4', PVP_NO_MOVECHECK: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
let srvLog = ''; srv.stdout.on('data', (d) => { srvLog += d; }); srv.stderr.on('data', (d) => { srvLog += d; });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errs = [];
async function open(name, q = '') {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  page.on('pageerror', (e) => errs.push(name + ' pageerror: ' + e.message));
  await page.addInitScript((n) => { localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })); localStorage.setItem('netName', n); }, name);
  await page.goto(`http://localhost:${PORT}/${q}`);
  await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
  page.ev = (f, a) => page.evaluate(f, a);
  page.wait = (f, a, t = 90000) => page.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
  return page;
}
try {
  const A = await open('Ana'), B = await open('Ben');
  ok(await A.wait(() => window.__slinger.G.lobbyApi?.online === true), 'online on boot (hello)');
  ok(await A.ev(() => window.__slinger.G.lobby === null), 'G.lobby null outside queue/room');

  // A queues, then practises while waiting
  await A.ev(() => window.__slinger.G.lobbyApi.quick());
  ok(await A.wait(() => window.__slinger.G.lobby?.state === 'queue'), 'quick() -> queue');
  await new Promise((r) => setTimeout(r, 2500));
  const qv = await A.ev(() => ({ ...window.__slinger.G.lobby.queue, pill: document.getElementById('qMode')?.textContent }));
  ok(qv.elapsed >= 1.5 && qv.inQueue === 1, 'queue clock runs', qv);
  await A.ev(() => window.__slinger.game.enterRange('glasswater'));
  ok(await A.wait(() => { const G = window.__slinger.G; return G.pvp?.phase === 'live' && G.rangeMod.aimed; }, null, 120000), 'range runs while queued');
  const r = await A.ev(() => {
    const { G } = window.__slinger, R = G.rangeMod, P = G.player, d = R.dummies.find((x) => x.lane === 'static');
    const f = P.forward({ set(x, y, z) { return { x, y, z }; } }), dx = d.cx - P.pos.x, dz = d.cz - P.pos.z, dist = Math.hypot(dx, dz);
    return { queued: G.range.queued, lobby: G.lobby?.state, dist: +dist.toFixed(1), facing: +((f.x * dx + f.z * dz) / dist).toFixed(3), drill: G.range.drill?.step, online: G.lobbyApi.online };
  });
  ok(r.queued && r.lobby === 'queue' && r.online, 'still in the queue (G.range.queued)', r);
  ok(r.dist <= 15 && r.facing > 0.99, 'range spawn faces the first dummy, within 15 m', r);
  ok(r.drill === 0, 'fresh profile: drill starts from enterRange()', r);

  // B queues: 1v1 forms, ready check pulls A out of the range
  await B.ev(() => window.__slinger.G.lobbyApi.quick());
  ok(await A.wait(() => window.__slinger.G.lobby?.state === 'ready', null, 30000), 'match found: ready check (range stepped aside)');
  const ar = await A.ev(() => ({ range: !!window.__slinger.G.range, state: window.__slinger.game.state, rc: window.__slinger.G.lobby.readyCheck, slots: window.__slinger.G.lobby.slots.length }));
  ok(!ar.range && ar.state === 'menu' && ar.rc?.total > 0 && ar.slots === 2, 'range closed, ready check shown', ar);
  await A.ev(() => { window.__prot = { me: 0, row: false }; const iv = setInterval(() => { const P = window.__slinger.G.pvp; if (!P) return; window.__prot.me = Math.max(window.__prot.me, P.prot || 0); window.__prot.row ||= P.players.some((p) => p.prot); }, 50); window.__protIv = iv; });
  await A.ev(() => window.__slinger.G.lobby.ready(true)); await B.wait(() => window.__slinger.G.lobby?.state === 'ready');
  await B.ev(() => window.__slinger.G.lobby.ready(true));
  ok(await A.wait(() => window.__slinger.G.pvp?.on && window.__slinger.G.pvp.mode === '1v1', null, 60000) && await B.wait(() => window.__slinger.G.pvp?.on), 'both accept -> Duel starts');
  const t = await Promise.all([A, B].map((p) => p.ev(() => ({ team: window.__slinger.G.pvp.myTeam, net: window.__slinger.G.net.team, lobby: window.__slinger.G.lobby, q: typeof window.__slinger.G.pvp.onQueue }))));
  ok(t[0].team && t[1].team && t[0].team !== t[1].team && t[0].team === t[0].net && t[0].lobby === null, 'teams from the server, G.lobby cleared', t);

  // gameplay 59: spawn protection bubble, death recap and kill cam in the live Duel
  const liveNow = () => window.__slinger.Pvp.srvPhase === 'live' && !window.__slinger.Pvp.entering && window.__slinger.G.player.alive;
  ok(await A.wait(liveNow, null, 60000) && await B.wait(liveNow, null, 60000), 'round live');
  await sleep(500);
  const prot = await A.ev(() => window.__prot);
  ok(prot.me > 0 || prot.row, 'spawn protection shows at round start', prot);
  // two open spots 3 m apart with a clear line (from the server's map boxes)
  const mapId = await A.ev(() => window.__slinger.G.pvp.mapId), M = JSON.parse(fs.readFileSync(path.resolve('server/maps', mapId + '.json')));
  const solid = M.boxes.filter((b) => b[4] > 0.3), freeAt = (x, z) => !solid.some((b) => x > b[0] - 1 && x < b[3] + 1 && z > b[2] - 1 && z < b[5] + 1);
  let spot = null;
  for (let x = -20; x <= 20 && !spot; x += 1) for (let z = -20; z <= 20 && !spot; z += 1) if (freeAt(x, z) && freeAt(x + 1.5, z) && freeAt(x + 3, z)) spot = [x, z];
  await A.ev(([x, z]) => { const P = window.__slinger.G.player; P.pos.x = x; P.pos.z = z; P.yaw = Math.PI / 2; }, spot);
  await B.ev(([x, z]) => { const P = window.__slinger.G.player; P.pos.x = x + 3; P.pos.z = z; }, spot);
  await sleep(2500); // past spawn protection, positions sent
  const bId = await B.ev(() => window.__slinger.G.pvp.me);
  for (let k = 0; k < 12; k++) {
    const dead = await A.ev(() => !window.__slinger.G.player.alive); if (dead) break;
    await B.ev(([x, z]) => { const { G } = window.__slinger, o = [x + 3, 1.68, z], d = [-3, 1.2 - 1.68, 0], L = Math.hypot(...d); G.net.send({ t: 'shot', at: Date.now() - 50, o, d: d.map((v) => v / L) }); }, spot);
    await sleep(700);
  }
  ok(await A.wait(() => window.__slinger.G.pvp?.recap?.cause === 'kill', null, 10000), 'death recap arrives', { mapId, spot, a: await A.ev(() => ({ hp: window.__slinger.G.player.health, pos: [window.__slinger.G.player.pos.x, window.__slinger.G.player.pos.z], ph: window.__slinger.G.pvp?.phase })), b: await B.ev(() => ({ pos: [window.__slinger.G.player.pos.x, window.__slinger.G.player.pos.z], alive: window.__slinger.G.player.alive, th: window.__slinger.G.pvp?.players.map((p) => [p.id, p.theme, p.hp]) })) });
  const rc = await A.ev(() => window.__slinger.G.pvp.recap);
  ok(rc?.killer?.id === bId && rc.killer.hp > 0 && rc.log?.[0]?.dmg >= 99, 'recap names the killer, their Life, the damage', { killer: rc?.killer, log: rc?.log });
  await sleep(2500);
  const cam = await A.ev(() => { const P = window.__slinger.G.player; return { yaw: +P.yaw.toFixed(2) }; });
  const dy = cam.yaw + Math.PI / 2; ok(Math.abs(Math.atan2(Math.sin(dy), Math.cos(dy))) < 0.35, 'kill cam turned to the killer (east)', cam);

  // someone queues during the match: the queue count reaches players in the match
  const c = new WS(`ws://localhost:${PORT}/ws`); await new Promise((r) => c.on('open', r));
  c.send(JSON.stringify({ t: 'hello', name: 'Cal' })); await sleep(200); c.send(JSON.stringify({ t: 'queue' }));
  ok(await A.wait(() => window.__slinger.G.pvp?.queue?.inQueue === 1, null, 15000), 'G.pvp.queue shows 1 waiting');
  ok(await A.ev(() => window.__slinger.G.lobbyApi.rooms.some((r) => r.phase !== 'lobby')), 'room list sees the live match');

  // A leaves: B wins by forfeit, Back to queue on B's card
  await A.ev(() => window.__slinger.G.pvp.onLeave());
  ok(await A.wait(() => !window.__slinger.G.pvp && window.__slinger.game.state === 'menu' && window.__slinger.G.lobbyApi.online), 'leave: back on the title, still online');
  ok(await B.wait(() => window.__slinger.G.pvp?.phase === 'match', null, 30000), 'opponent left: match over');
  ok(await B.ev(() => typeof window.__slinger.G.pvp.onQueue === 'function'), 'onQueue offered');
  await B.ev(() => window.__slinger.G.pvp.onQueue());
  ok(await B.wait(() => !window.__slinger.G.pvp && ['queue', 'ready'].includes(window.__slinger.G.lobby?.state), null, 20000), 'Back to queue -> queued again (with Cal waiting)');
  await B.ev(() => window.__slinger.G.lobby?.cancel());
  c.close();
  await sleep(300);

  // private auto room: A hosts, B joins by code, host settings, Start
  await A.ev(() => window.__slinger.G.lobbyApi.create());
  ok(await A.wait(() => window.__slinger.G.lobby?.state === 'room' && window.__slinger.G.lobby.private), 'create() -> private room');
  const room = await A.ev(() => ({ code: window.__slinger.G.lobby.room, url: window.__slinger.G.lobby.inviteUrl, host: window.__slinger.G.lobby.host === window.__slinger.G.lobby.me, start: typeof window.__slinger.G.lobby.start, mode: window.__slinger.G.lobby.mode }));
  ok(room.code && room.url.includes('room=' + room.code) && room.host && room.start === 'function' && room.mode === 'auto', 'host, invite link, Start hook', room);
  await B.ev((code) => window.__slinger.G.lobbyApi.join(code), room.code);
  ok(await A.wait(() => window.__slinger.G.lobby?.slots?.length === 2), 'guest joined by code');
  ok(await B.wait(() => window.__slinger.G.lobby?.state === 'room' && window.__slinger.G.lobby.start === null, null, 20000), 'guest has no Start');
  await A.ev(() => window.__slinger.G.lobby.setSettings({ rounds: '3', karmaSpeed: '1.2', tide: false }));
  ok(await B.wait(() => { const S = window.__slinger.G.lobby?.settings; return S?.rounds === 3 && S.karmaSpeed === 1.2 && S.tide === false; }), 'host settings reach the guest');
  await A.ev(() => window.__slinger.G.lobby.start());
  ok(await A.wait(() => window.__slinger.G.pvp?.on && window.__slinger.G.pvp.mode === '1v1', null, 60000), 'host Start -> match');
  ok(await A.ev(() => window.__slinger.G.pvp.target === 3), 'rounds setting applied (first to 3)');
  await A.ev(() => window.__slinger.G.pvp.onLeave()); await sleep(300);

  // party link
  await A.ev(() => window.__slinger.G.lobbyApi.partyCreate());
  ok(await A.wait(() => !!window.__slinger.G.lobbyApi.party?.code), 'party created');
  const link = await A.ev(() => window.__slinger.G.lobbyApi.partyLink());
  ok(/\?party=[A-Z0-9]{4}/.test(link), 'party link', link);
  const Cp = await open('Cid', link.slice(link.indexOf('?')));
  ok(await A.wait(() => window.__slinger.G.lobbyApi.party?.members.length === 2), 'opening the link joins the party');
  await Cp.close();

  // offline: no server
  const O = await browser.newPage({ viewport: { width: 320, height: 180 } });
  O.on('pageerror', (e) => errs.push('offline pageerror: ' + e.message));
  await O.goto(`http://localhost:${PORT}/?online=0`);
  await O.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
  ok(await O.evaluate(() => window.__slinger.G.lobbyApi.online === false && window.__slinger.G.lobby === null), 'offline: lobbyApi.online false');
} catch (e) { ok(false, 'exception ' + e.message); }
ok(!errs.length, 'no page errors', errs.slice(0, 5));
await browser.close(); srv.kill();
if (fails) console.log(srvLog.split('\n').slice(-30).join('\n'));
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
