// Netcode budget (gameplay 45): bytes per client and server CPU, read from the server's /netstats (NET_STATS=1).
//   pvp:  10 scripted clients (no browser) in a 5v5 room sending the real client state messages at 15 Hz.
// Usage: NET_STATS=1 PVP_NO_MOVECHECK=1 server on :8787, then node tools/tests/net-budget.mjs [pvp] [secs]
import { createRequire } from 'module';
const require = createRequire('/opt/node22/lib/node_modules/');
const mode = 'pvp', SECS = +(process.argv[3] || 15), BASE = 'http://localhost:8787';
const stats = async (reset) => (await fetch(BASE + '/netstats' + (reset ? '?reset=1' : ''))).json();
const show = (r, label) => { console.log(`\n== ${label}: ${r.secs}s, server CPU ${r.cpuPct}%`); for (const [id, p] of Object.entries(r.players)) console.log(`client ${id}: down ${(p.downBps / 1024).toFixed(1)} KB/s, up ${(p.upBps / 1024).toFixed(1)} KB/s (${p.upMsgs}/s) ` + Object.entries(p.byType).sort((a, b) => b[1].Bps - a[1].Bps).map(([k, v]) => `${k} ${(v.Bps / 1024).toFixed(1)}KB/s ${v.perSec}/s x${v.avgB}B`).join(' | ')); };
{
  const WS = require('/tmp/wsdeps/node_modules/ws');
  const DELTA = !process.env.FULL_STATE; // scripted clients mirror net.js: deltas + 1 s keyframe (FULL_STATE=1 = old full state)
  const bots = []; const room = 'P' + Math.floor(Math.random() * 900 + 100);
  for (let i = 0; i < 10; i++) {
    const ws = new WS(`ws://localhost:8787/ws`); const b = { ws, i, t: 0, x: (i % 5) * 2 - 4, z: i < 5 ? -20 : 20, yaw: 0, last: {}, fullT: 0 };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', room, name: 'B' + i, pvp: '5v5' }))); ws.on('message', () => {}); bots.push(b);
  }
  await new Promise((r) => setTimeout(r, 1500));
  const state = (b) => ({ x: +b.x.toFixed(2), y: 0, z: +b.z.toFixed(2), yaw: +b.yaw.toFixed(3), theme: 'vanguard', bound: true, hp: 100, max: 100, downed: false, alive: true, bleed: 0, sh: 0, cs: [Math.floor(b.t), 0, 0, 0, 0], lvl: 'crucible', la: 1765360000000, step: 0, dn: false, cine: false, wq: -1, wskip: null, wnag: null });
  const tick = setInterval(() => { for (const b of bots) {
    b.t += 1 / 15; b.x += Math.sin(b.t * 1.3 + b.i) * 0.25; b.z += Math.cos(b.t * 0.9 + b.i) * 0.25; b.yaw = Math.sin(b.t + b.i);
    const s = state(b); let out = s;
    if (DELTA) { b.fullT -= 1 / 15; if (b.fullT > 0) { out = {}; for (const k in s) if (JSON.stringify(s[k]) !== JSON.stringify(b.last[k])) out[k] = s[k]; } else b.fullT = 1; b.last = s; if (!Object.keys(out).length) continue; }
    if (b.ws.readyState === 1) b.ws.send(JSON.stringify({ t: 'state', s: out }));
  } }, 1000 / 15);
  await new Promise((r) => setTimeout(r, 1000)); await stats(true); await new Promise((r) => setTimeout(r, SECS * 1000));
  show(await stats(false), `pvp 5v5, 10 scripted clients${DELTA ? '' : ' (full state)'}`); clearInterval(tick); for (const b of bots) b.ws.close();
}
process.exit(0);
