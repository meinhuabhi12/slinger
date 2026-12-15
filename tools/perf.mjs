// Performance report: load phases + per-level render stats + CPU frame time, headless with fixed settings.
import os from 'os';
// Usage: node tools/perf.mjs [distDir] [label]   env PERF_DIR=/mnt/project-files/release (writes PERF.md + perf-history.json)
// Fixed settings: quality medium, auto quality off, 1280x720 for render stats, 160x90 for frame timing.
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
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const cdp = await page.context().newCDPSession(page);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.addInitScript(() => { localStorage.setItem('slinger_settings', JSON.stringify({ quality: 'medium', autoQ: false })); });
const FRAME_S = +(process.env.PERF_FRAME_S || 10);

// ---- time to title
await page.goto(base);
await page.waitForFunction(() => window.__slinger?.game?.state === 'menu', null, { timeout: 240000 });
const load = await page.evaluate(() => {
  const nav = performance.getEntriesByType('navigation')[0], m = (n) => performance.getEntriesByName('slinger:' + n)[0]?.startTime;
  const r = (a, b) => (a != null && b != null ? Math.round(b - a) : null);
  return { download: r(nav.startTime, nav.responseEnd), parseEval: r(nav.responseEnd, m('eval')), bootSetup: r(m('eval'), m('mat0')), materials: r(m('mat0'), m('mat1')), systems: r(m('mat1'), m('sys1')), backdrop: r(m('sys1'), m('backdrop1')), titleTex: r(m('backdrop1'), m('tex1')), warmup: r(m('warm0'), m('warm1')), total: r(nav.startTime, m('warm1')) };
});
console.log('load', JSON.stringify(load));
if (process.env.PERF_LOAD_ONLY) { await browser.close(); srv.close(); process.exit(0); }

// ---- per level
const setup = () => page.evaluate(() => {
  const { G } = window.__slinger; G.player.damage = () => {};
});
const advance = async (s) => { const t0 = await page.evaluate(() => window.__slinger.G.time); await page.waitForFunction((t) => window.__slinger.G.time > t, t0 + s, { timeout: 180000 }); };
const place = (x, z, yaw) => page.evaluate(([x, z, yaw]) => { const P = window.__slinger.G.player; P.pos.set(x, P.pos.y, z); P.vel?.set?.(0, 0, 0); P.yaw = yaw; P.pitch = 0; }, [x, z, yaw]);
const stats = () => page.evaluate(async () => {
  const { G } = window.__slinger, R = G.renderer, info = R.r.info;
  info.autoReset = false; info.reset();
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  info.reset(); await new Promise((ok) => requestAnimationFrame(ok));
  const out = { calls: info.render.calls, tris: info.render.triangles, geos: info.memory.geometries, texs: info.memory.textures, progs: info.programs?.length || 0 };
  info.autoReset = true;
  let meshes = 0, inst = 0, lights = 0; const geoSet = new Set();
  G.scene.traverse((o) => { if (o.isMesh) { meshes++; geoSet.add(o.geometry); if (o.isInstancedMesh) inst++; } if (o.isLight) lights++; });
  return { ...out, meshes, uniqGeo: geoSet.size, instanced: inst, lights };
});
// gameplay 48: quality Low budget (director: every view <= 250 draw calls and 300k triangles). Worst of 8 yaws
// at the level's spot, then back to medium.
const LOW_BUDGET = { calls: 250, tris: 300000 };
const lowStats = () => page.evaluate(async () => {
  const { G, game, AutoQ } = window.__slinger, P = G.player, info = G.renderer.r.info, raf = () => new Promise((ok) => requestAnimationFrame(ok));
  const q0 = G.settings.quality; G.settings.quality = 'low'; game.applySettings();
  const t0 = G.time; while (G.time < t0 + 0.5) await raf();
  const yaw0 = P.yaw; let calls = 0, tris = 0;
  for (let k = 0; k < 8; k++) {
    P.yaw = k * Math.PI / 4; P.pitch = 0; P.updateCamera?.(0);
    info.autoReset = false; info.reset(); await raf(); info.reset(); await raf();
    calls = Math.max(calls, info.render.calls); tris = Math.max(tris, info.render.triangles); info.autoReset = true;
  }
  P.yaw = yaw0; G.settings.quality = q0; game.applySettings(); if (AutoQ) AutoQ.on = false;
  return { lowCalls: calls, lowTris: tris };
});
const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); const h = await cdp.send('Runtime.getHeapUsage'); return Math.round(h.usedSize / 1048576 * 10) / 10; };
const frames = async () => {
  await page.setViewportSize({ width: 160, height: 90 }); await page.waitForTimeout(1500);
  const r = await page.evaluate(async (S) => {
    const { game } = window.__slinger, orig = game.loop, ts = [];
    game.loop = function (t) { const a = performance.now(); orig.call(this, t); ts.push(performance.now() - a); };
    await new Promise((ok) => setTimeout(ok, S * 1000));
    game.loop = orig; ts.shift();
    const s = ts.slice().sort((a, b) => a - b), avg = ts.reduce((a, b) => a + b, 0) / (ts.length || 1);
    return { n: ts.length, avg: Math.round(avg * 10) / 10, p95: Math.round((s[Math.floor(s.length * 0.95)] || 0) * 10) / 10 };
  }, FRAME_S);
  await page.setViewportSize({ width: 1280, height: 720 }); await page.waitForTimeout(800);
  return r;
};
// PvP-only since main-063: one row per arena (local mock match, player at the arena spawn)
const arenaIds = await page.evaluate(() => window.__slinger.arenas);
const levels = arenaIds.map((id) => ({ id: 'pvp ' + id, go: async () => { await page.evaluate(async (id) => { const S = window.__slinger, G = S.G;
  G.pvp = { on: true, mode: '1v1', phase: 'live', map: id, mapId: id, myTeam: 'A', me: 'me', players: [{ id: 'me', team: 'A' }], revealed: [], score: { A: 0, B: 0 }, feed: [] };
  await S.game.enterPvp(id); }, id); } }));
const res = {};
for (const L of levels) {
  try {
    if (L.go) {
      await page.evaluate(() => { const S = window.__slinger; S.G.pvp = null; if (S.game.state !== 'menu') S.game.quitToMenu(); }); await page.waitForTimeout(800);
      await L.go();
      await page.waitForTimeout(3000);
      await setup();
    }
    if (L.at) await place(...L.at);
    await advance(1.5);
    if (L.at) await place(...L.at);
    const s = await stats(), lo = await lowStats(), h = await heap(), f = await frames();
    res[L.id] = { ...s, ...lo, heapMB: h, frameAvg: f.avg, frameP95: f.p95, frames: f.n };
    console.log(L.id, JSON.stringify(res[L.id]));
  } catch (e) { res[L.id] = { error: e.message.split('\n')[0] }; console.log(L.id, 'ERROR', e.message.split('\n')[0]); }
}
await browser.close(); srv.close();

// ---- report
const out = process.env.PERF_DIR, histF = out && path.join(out, 'perf-history.json');
const hist = histF && fs.existsSync(histF) ? JSON.parse(fs.readFileSync(histF, 'utf8')) : [];
const prev = hist[hist.length - 1], entry = { label, at: new Date().toISOString(), load, levels: res, errors: errs.length };
const flags = [];
// noise floors: a metric must be >10% worse AND worse by at least this much (frame times jitter ~0.5 ms run to run)
const FLOOR = (name) => (/frame/.test(name) ? 1.0 : /load/.test(name) ? 60 : /heap/.test(name) ? 1 : /triangles/.test(name) ? 2000 : 5);
// load phases measured right after the smoke test (PERF_AFTER_SMOKE=1, set by rc.sh) or on a busy machine are noise:
// they are listed separately and never trip the regression flag
const la = os.loadavg()[0], noisyLoad = !!process.env.PERF_AFTER_SMOKE || la > os.cpus().length * 0.5;
const noise = [];
const cmp = (name, a, b) => { if (a == null || b == null || b === 0) return ''; const d = (a - b) / b; if (!(d > 0.10 && a - b >= FLOOR(name))) return '';
  const msg = `${name}: ${b} -> ${a} (+${Math.round(d * 100)}%)`; if (noisyLoad && /^load /.test(name)) { noise.push(msg); return ' ~'; } flags.push(msg); return ' ⚠'; };
// Low budget is absolute (not vs the previous run): over budget is flagged like a regression
const lowCell = (k, v) => { if (v.lowCalls == null) return '-'; const over = v.lowCalls > LOW_BUDGET.calls || v.lowTris > LOW_BUDGET.tris;
  if (over) flags.push(`${k} Low over budget: ${v.lowCalls} calls / ${Math.round(v.lowTris / 1000)}k tris (max ${LOW_BUDGET.calls} / ${LOW_BUDGET.tris / 1000}k)`);
  return `${v.lowCalls} / ${Math.round(v.lowTris / 1000)}k${over ? ' ⚠' : ''}`; };
const lt = ['download', 'parseEval', 'bootSetup', 'materials', 'systems', 'backdrop', 'titleTex', 'warmup', 'total'];
const md = [`## ${entry.at.slice(0, 16).replace('T', ' ')}Z · ${label}${prev ? ` (vs ${prev.label})` : ' (baseline)'}`, '',
  'Time to title (ms): ' + lt.map((k) => `${k} ${load[k]}${prev ? cmp(`load ${k}`, load[k], prev.load[k]) : ''}`).join(' · '), '',
  '| Level | Draw calls | Triangles | Low calls / tris (worst of 8 yaws) | Meshes (unique geo) | Geometries | Textures | Programs | Lights | Heap MB | CPU frame avg / p95 ms |', '|---|---|---|---|---|---|---|---|---|---|---|',
  ...Object.entries(res).map(([k, v]) => { if (v.error) return `| ${k} | error: ${v.error} ||||||||||`; const p = prev?.levels?.[k] || {}; const c = (n, f) => `${v[f]}${cmp(`${k} ${n}`, v[f], p[f])}`;
    return `| ${k} | ${c('draw calls', 'calls')} | ${c('triangles', 'tris')} | ${lowCell(k, v)} | ${v.meshes} (${v.uniqGeo}) | ${c('geometries', 'geos')} | ${c('textures', 'texs')} | ${v.progs} | ${v.lights} | ${c('heap', 'heapMB')} | ${c('frame avg', 'frameAvg')} / ${v.frameP95} |`; }),
  '', flags.length ? '**Flagged (worse than previous by >10%, or over the Low budget):**\n' + flags.map((f) => `- ${f}`).join('\n') : (prev ? 'No metric worse than the previous run by more than 10%.' : ''),
  ...(noise.length ? ['', `_Load changes marked as noise (~), not flagged: ${process.env.PERF_AFTER_SMOKE ? 'measured right after the smoke test' : 'busy machine'}, load avg ${la.toFixed(1)}. Compare with paired PERF_LOAD_ONLY=1 runs instead._ ` + noise.join('; ')] : []),
  '', `Page errors: ${errs.length}`, '', ''].join('\n');
if (out) { const head = fs.existsSync(path.join(out, 'PERF.md')) ? '' : '# Slinger performance log\nNewest last. tools/perf.mjs, headless Chrome + SwiftShader, quality medium, auto quality off. Render stats at 1280x720 from a fixed spot per level; CPU frame time = game loop (update + render submit) at 160x90 over 10 s. SwiftShader renders on the CPU, so absolute times are far slower than a real GPU; compare runs with each other, not with real devices.\n\n';
  fs.appendFileSync(path.join(out, 'PERF.md'), head + md); hist.push(entry); fs.writeFileSync(histF, JSON.stringify(hist, null, 1)); }
console.log(md);
