// gameplay 68: playtest telemetry, LOCAL ONLY. One row per finished round is appended to matches.csv next to index.js.
// Nothing is ever sent anywhere; the host reads it or sends the file / the report by hand.
// Opt out: TELEMETRY=off (or MATCHES_FILE=off). Other file: MATCHES_FILE=path.   Summary: node index.js --report [file]
'use strict';
const fs = require('fs');
const path = require('path');

const COLS = ['time', 'mode', 'rules', 'map', 'players', 'round', 'length_s', 'first_contact_s', 'first_kill_s', 'first_death_s',
  'kills', 'ring_deaths', 'turns', 'self_deaths', 'serums', 'claims', 'tide', 'themes_A', 'themes_B', 'winner_side', 'why', 'ping_ms'];
const off = () => /^(off|0|false|no)$/i.test(process.env.TELEMETRY || '') || /^(off|0)$/i.test(process.env.MATCHES_FILE || '');
const file = () => process.env.MATCHES_FILE && !off() ? path.resolve(process.env.MATCHES_FILE) : path.join(__dirname, 'matches.csv');
const cell = (v) => { if (v == null) return ''; const s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
let warned = false;

function writeRound(row) {
  if (off()) return false;
  try {
    const f = file(), head = !fs.existsSync(f) || fs.statSync(f).size === 0;
    fs.appendFileSync(f, (head ? COLS.join(',') + '\n' : '') + COLS.map((c) => cell(c === 'time' ? new Date().toISOString() : row[c])).join(',') + '\n');
    return true;
  } catch (e) { if (!warned) { warned = true; console.log('[telemetry] could not write matches.csv:', e.message); } return false; }
}

function parse(text) {
  const rows = [], lines = text.split(/\r?\n/).filter(Boolean); if (!lines.length) return rows;
  const split = (l) => { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i];
    if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out; };
  const head = split(lines[0]);
  for (const l of lines.slice(1)) { const v = split(l), r = {}; head.forEach((h, i) => { r[h] = v[i] ?? ''; }); rows.push(r); }
  return rows;
}
const num = (v) => (v === '' || v == null ? null : Number(v));
const med = (a) => { const s = a.filter((v) => v != null && !Number.isNaN(v)).sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const pct = (n, d) => (d ? Math.round((100 * n) / d) + '%' : '-');
function table(head, rows) {
  const w = head.map((h, i) => Math.max(String(h).length, ...rows.map((r) => String(r[i] ?? '-').length)));
  const line = (r) => '| ' + r.map((v, i) => String(v ?? '-').padEnd(w[i])).join(' | ') + ' |';
  return [line(head), '|' + w.map((x) => '-'.repeat(x + 2)).join('|') + '|', ...rows.map(line)].join('\n');
}

function report(f = file()) {
  if (!fs.existsSync(f)) return `No ${path.basename(f)} yet at ${f}. Play some rounds with the server running, then run this again.`;
  const R = parse(fs.readFileSync(f, 'utf8'));
  if (!R.length) return 'matches.csv has no rounds yet.';
  const out = [`Slinger playtest report: ${R.length} rounds, ${R[0].time.slice(0, 10)} to ${R[R.length - 1].time.slice(0, 10)} (${f})`, ''];
  // per mode + map
  const groups = new Map();
  for (const r of R) { const k = r.mode + ' · ' + r.map; (groups.get(k) || groups.set(k, []).get(k)).push(r); }
  const rows = [...groups.entries()].sort().map(([k, rs]) => {
    const duel = rs[0].rules === 'duel', ld = rs[0].rules === 'lastdose';
    return [k, rs.length, med(rs.map((r) => num(r.length_s))), med(rs.map((r) => num(r.first_contact_s))), med(rs.map((r) => num(r.first_kill_s))),
      pct(rs.filter((r) => r.why === 'time').length, rs.length),
      duel ? pct(rs.filter((r) => num(r.ring_deaths) > 0).length, rs.length) : '',
      ld ? pct(rs.filter((r) => r.claims).length, rs.length) : '', ld ? pct(rs.filter((r) => r.tide === '1').length, rs.length) : '',
      ld ? (rs.reduce((s, r) => s + (num(r.serums) || 0), 0) / rs.length).toFixed(1) : '',
      pct(rs.filter((r) => r.winner_side === 'A').length, rs.filter((r) => r.winner_side).length),
      med(rs.map((r) => num(r.ping_ms)))];
  });
  out.push('Per mode and map (medians):', table(['mode · map', 'rounds', 'length s', '1st contact s', '1st kill s', 'ended on timer', 'Duel: ring death', 'Tree claimed', 'Tide reached', 'serums/round', 'side A won', 'ping ms'], rows), '');
  // Duel endings
  const D = R.filter((r) => r.rules === 'duel');
  if (D.length) out.push(`Duels: ${D.length} rounds. Ended on the timer ${pct(D.filter((r) => r.why === 'time').length, D.length)}, with a ring death ${pct(D.filter((r) => num(r.ring_deaths) > 0).length, D.length)}, by a kill ${pct(D.filter((r) => num(r.kills) > 0).length, D.length)}.`, '');
  // theme win rates (each player's pick counts once per round; a win if their side won)
  const T = {};
  for (const r of R) { if (!r.winner_side) continue; for (const side of ['A', 'B']) for (const th of (r['themes_' + side] || '').split('+').filter((x) => x && x !== '?')) { const t = (T[th] ||= { n: 0, w: 0 }); t.n++; if (r.winner_side === side) t.w++; } }
  const trows = Object.entries(T).sort((a, b) => b[1].n - a[1].n).map(([th, t]) => [th, t.n, pct(t.w, t.n)]);
  if (trows.length) out.push('Theme win rates (rounds with a winner):', table(['theme', 'picks', 'won'], trows), '');
  out.push('Few rounds per row = noisy: under ~30 rounds a row is a hint, not a verdict.');
  return out.join('\n');
}

module.exports = { writeRound, report, parse, COLS, file, off };
