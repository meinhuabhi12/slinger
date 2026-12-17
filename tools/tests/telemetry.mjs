// gameplay 68: playtest telemetry. NODE_PATH=<ws> node tools/tests/telemetry.mjs   (runs pvp-bot on :8814/:8815, ~7 min; best run alone)
// 1. unit: CSV quoting round-trips, TELEMETRY=off writes nothing, --report on a missing file explains itself
// 2. live: bot Duels (with the ring) and bot 3v3 Last Dose write rows to one matches file; every column is filled sensibly;
//    `node index.js --report <file>` prints the per mode/map table, the Duel line and theme win rates
import { createRequire } from 'module';
import { spawn, execFileSync } from 'child_process';
import path from 'path';
import fs from 'fs';
const rq = createRequire(import.meta.url);
const MIN = process.env.MIN || '6'; // 6 min: on a busy box (browser tests alongside) 4 min gave only 1 Last Dose round
let fails = 0;
const ok = (c, name, info) => { console.log((c ? 'OK   ' : 'FAIL ') + name + (info !== undefined ? ' ' + JSON.stringify(info).slice(0, 400) : '')); if (!c) fails++; };
const T = rq(path.resolve('server/telemetry.js'));
const tmp = fs.mkdtempSync('/tmp/telem-'), f1 = path.join(tmp, 'unit.csv');
// ---------- 1. unit ----------
process.env.MATCHES_FILE = f1;
T.writeRound({ mode: '3v3', rules: 'lastdose', map: 'vault', players: 6, themes_A: 'warden+mender', themes_B: 'a,"b"', winner_side: 'A', why: 'elim', length_s: 100 });
const back = T.parse(fs.readFileSync(f1, 'utf8'));
ok(back.length === 1 && back[0].themes_B === 'a,"b"' && back[0].map === 'vault' && Object.keys(back[0]).length === T.COLS.length, 'CSV header + quoting round-trip', back[0]);
process.env.TELEMETRY = 'off'; const f2 = path.join(tmp, 'off.csv'); process.env.MATCHES_FILE = f2;
T.writeRound({ mode: '1v1' }); ok(!fs.existsSync(f2), 'TELEMETRY=off writes nothing');
delete process.env.TELEMETRY; delete process.env.MATCHES_FILE;
const miss = execFileSync('node', ['index.js', '--report', path.join(tmp, 'none.csv')], { cwd: path.resolve('server') }).toString();
ok(/No none\.csv yet/.test(miss), '--report on a missing file explains itself', miss.trim());
// ---------- 2. live ----------
const live = path.join(tmp, 'matches.csv');
const run = (args, port) => new Promise((res) => { const p = spawn('node', ['tools/tests/pvp-bot.mjs', ...args], { env: { ...process.env, PORT: String(port), TAG: 'telem-' + port, MATCHES_FILE: live }, stdio: 'ignore' }); p.on('exit', res); });
await Promise.all([run(['1v1', '3', MIN, '0.05', 'rush'], 8814), run(['3v3', '2', MIN, '0.05', 'hold'], 8815)]);
const R = fs.existsSync(live) ? T.parse(fs.readFileSync(live, 'utf8')) : [];
const duel = R.filter((r) => r.rules === 'duel'), ld = R.filter((r) => r.rules === 'lastdose');
ok(duel.length >= 3 && ld.length >= 1, 'rows from both servers in one file', { duel: duel.length, ld: ld.length });
const good = (r) => r.time && r.mode && r.map && +r.players >= 2 && +r.length_s > 0 && ['A', 'B', ''].includes(r.winner_side) && r.why && r.themes_A && r.themes_B && !/\?/.test(r.themes_A + r.themes_B);
ok(R.every(good), 'every row has time, mode, map, players, length, themes, winner, why', R.find((r) => !good(r)));
ok(R.every((r) => r.ping_ms !== '' && +r.ping_ms >= 0 && +r.ping_ms < 500), 'ping column filled (ws ping/pong)', R.map((r) => r.ping_ms).slice(0, 8));
ok(R.filter((r) => +r.kills > 0).every((r) => r.first_kill_s !== '' && +r.first_kill_s <= +r.length_s + 0.5), 'first kill time set and inside the round when there was a kill');
ok(R.filter((r) => r.first_contact_s !== '').every((r) => r.first_death_s === '' || +r.first_contact_s <= +r.first_death_s + 0.1 || +r.ring_deaths > 0 || +r.turns > 0), 'first contact before first death (unless ring/Mana Deviation)');
ok(ld.every((r) => r.ring_deaths === '0') && duel.every((r) => r.serums === '0' && r.claims === '' && r.tide === '0'), 'Duel has no serums/claims/Tide; Last Dose has no ring deaths');
ok(ld.some((r) => r.claims !== '') || ld.length < 3, 'Last Dose rows record Tree claims (checked from 3 rows)', ld.map((r) => r.claims));
const rep = execFileSync('node', ['index.js', '--report', live], { cwd: path.resolve('server') }).toString();
console.log(rep);
ok(/Per mode and map/.test(rep) && /1v1 · /.test(rep) && /3v3 · /.test(rep) && /Duels: \d+ rounds/.test(rep) && /Theme win rates/.test(rep), '--report prints the tables');
fs.rmSync(tmp, { recursive: true, force: true });
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
