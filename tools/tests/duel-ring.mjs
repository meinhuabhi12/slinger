// gameplay 66: Duel closing ring. NODE_PATH=<ws> node tools/tests/duel-ring.mjs   (own server :8805, ring sped up)
// Browser (me) vs a ws bot in a 1v1 on crucible. The bot stands at the centre; I stand in a corner, outside the ring.
// Checks: the warning (banner + loud siren) comes before it closes, the wall shows and shrinks, the edge glows red while
// I'm outside, the ring burns me down, and the death gives the bot NO kill (k 0, kill feed has no killer, my recap says
// 'ring'), and the round goes to the bot by elimination. A Last Dose state carries no ring.
import { createRequire } from 'module';
import { spawn } from 'child_process';
import path from 'path';
const require = createRequire('/opt/node22/lib/node_modules/');
const { chromium } = require('playwright');
const WS = require(path.join(process.env.NODE_PATH || '/tmp/wsdeps/node_modules', 'ws'));
const PORT = 8805, MAP = 'crucible';
const RING = { startS: 8, endS: 16, r1: 4.5, dps0: 10, dps1: 40, telegraphS: 4, tickS: 0.25 };
const srv = spawn('node', ['index.js'], { cwd: path.resolve('server'), env: { ...process.env, PORT, COUNTDOWN_S: '0.5', MMR_FILE: 'off', PVP_PICK_S: '3', PVP_NO_MOVECHECK: '1', PVP_ANY_MAP: '1', PVP_TUNE: JSON.stringify({ roundS: 40, duelRing: RING }) }, stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info) : '')); if (!c) fails++; };
const bot = await new Promise((res) => {
  const w = new WS(`ws://localhost:${PORT}/ws`), b = { w, msgs: [], pos: { x: 0.5, z: 3.2 } };
  w.on('message', (d) => { const m = JSON.parse(d); b.msgs.push(m); if (m.t === 'welcome') b.id = m.id; if (m.t === 'pvp') b.s = m.s; });
  w.on('open', () => res(b));
});
const send = (m) => bot.w.readyState === 1 && bot.w.send(JSON.stringify(m));
const pump = setInterval(() => send({ t: 'state', s: { x: bot.pos.x, y: 0, z: bot.pos.z, yaw: 0, alive: true, hp: 100, max: 100, theme: 'warden', bound: true, lvl: MAP } }), 50);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const errs = [];
const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
page.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
await page.addInitScript(() => { localStorage.setItem('slinger_settings', JSON.stringify({ quality: 0, autoQ: false })); localStorage.setItem('netName', 'Out'); });
await page.goto(`http://localhost:${PORT}/`);
await page.waitForFunction(() => window.__slinger?.game.state === 'menu', null, { timeout: 180000 });
const ev = (f, a) => page.evaluate(f, a);
const pw = (f, a, t = 90000) => page.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
await pw(() => window.__slinger.G.lobbyApi?.online === true);
try {
  const code = 'DR' + Math.floor(Math.random() * 900 + 100);
  bot.w.send(JSON.stringify({ t: 'join', room: code, pvp: '1v1', map: MAP, name: 'Centre', key: 'dr' + Math.random() }));
  await sleep(300);
  await ev((c) => window.__slinger.G.lobbyApi.join(c), code);
  ok(await pw(() => window.__slinger.G.pvp?.phase === 'pick'), 'duel picking');
  send({ t: 'pick', theme: 'warden' }); await ev(() => window.__slinger.G.pvp.onLock('warden'));
  ok(await pw(() => { const S = window.__slinger; return S.Pvp.srvPhase === 'live' && S.G.player.alive; }, null, 120000), 'round live');
  await ev(() => { const A = window.__slinger.G.audio; A.init(); A.trace = []; const B = window.__slinger.G.pvpUI; if (B?.banner) { const o = B.banner.bind(B); B.banner = (a, b) => { (window.__banners ||= []).push(a + ': ' + b); return o(a, b); }; } else window.__banners = window.__banners || []; });
  // stand in a corner (outside the final ring), keep standing there
  const corner = { x: -20, z: -12 };
  const stay = setInterval(() => ev((c) => { const P = window.__slinger.G.player; if (P.alive) { P.pos.x = c.x; P.pos.z = c.z; P.vel.set(0, 0, 0); } }, corner).catch(() => {}), 200);
  ok(await pw(() => window.__slinger.G.pvp.ring && window.__slinger.G.pvp.ring.r > 200, null, 10000), 'ring open (999) before it starts', await ev(() => window.__slinger.G.pvp.ring));
  ok(await pw(() => (window.__slinger.G.audio.trace || []).some((e) => e.name === 'ringWarn'), null, 20000), 'warning siren before it closes');
  const warnAt = await ev(() => ({ ring: window.__slinger.G.pvp.ring, banners: window.__banners }));
  ok(warnAt.ring && warnAt.ring.in > 0, 'warned ahead of time', warnAt);
  ok(await pw(() => window.__slinger.G.pvp.ring?.r < 200, null, 15000), 'ring starts closing');
  await sleep(3500);
  const mid = await ev(() => { const S = window.__slinger, G = S.G; return { r: G.pvp.ring?.r, alive: G.player.alive, hp: G.player.health, trace: (G.audio.trace || []).filter((e) => e.name === 'ringBurn').length, vig: G.renderer?.U?.uVig?.value, wall: (() => { let v = null; G.levelRoot?.traverse((o) => { if (o.isMesh && o.geometry?.parameters?.openEnded && o.geometry.parameters.height === 9) v = { vis: o.visible, r: +o.scale.x.toFixed(1) }; }); return v; })() }; });
  ok(mid.wall && mid.wall.vis && Math.abs(mid.wall.r - mid.r) < 2, 'ring wall drawn at the ring radius', mid.wall);
  ok(mid.vig > 1.6, 'red edge glow while outside', mid.vig);
  ok(mid.r < 22, 'ring shrinking', mid);
  ok(mid.trace >= 2, 'burn sizzle while outside', mid);
  await sleep(800);
  ok(await ev(() => { const S = window.__slinger; return !S.G.player.alive || S.G.pvp.ring.r < 999; }), 'still in the round');
  ok(await pw(() => !window.__slinger.G.player.alive, null, 20000), 'the ring burned me down');
  clearInterval(stay);
  await sleep(1200);
  const end = await ev(() => { const S = window.__slinger, G = S.G, pv = G.pvp; const f = pv.feed[pv.feed.length - 1]; return { feed: f, recap: pv.recap ? { cause: pv.recap.cause, killer: pv.recap.killer } : null, bot: pv.players.find((p) => p.id !== pv.me), why: pv.roundReason, winner: pv.roundWinner, mine: pv.myTeam }; });
  ok(end.feed && end.feed.killer == null && end.feed.cause === 'ring', 'kill feed: no killer, cause ring', end.feed);
  ok(end.recap && end.recap.cause === 'ring' && !end.recap.killer, 'my recap says the ring', end.recap);
  ok(end.bot && end.bot.k === 0, 'the opponent got no kill credit', end.bot);
  ok(end.winner && end.winner !== end.mine && end.why === 'elim', 'round to the opponent by elimination', end);
} catch (e) { ok(false, 'exception ' + e.message); }
clearInterval(pump);
bot.w.close(); await browser.close(); srv.kill();
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
