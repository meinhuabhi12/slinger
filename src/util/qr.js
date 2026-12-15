// Tiny QR encoder (byte mode, error correction level L, versions 1-10: up to 271 bytes). Enough for an invite URL.
// qrMatrix(text) -> array of rows of booleans (true = dark), no quiet zone. qrSVG(text, px) -> an <svg> string.
const L_BLOCKS = [null, [7, [[1, 19]]], [10, [[1, 34]]], [15, [[1, 55]]], [20, [[1, 80]]], [26, [[1, 108]]], [18, [[2, 68]]], [20, [[2, 78]]], [24, [[2, 97]]], [30, [[2, 116]]], [18, [[2, 68], [2, 69]]]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

// GF(256) with the QR polynomial 0x11d
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function rsGen(n) { let g = [1]; for (let i = 0; i < n; i++) { const ng = new Array(g.length + 1).fill(0); for (let j = 0; j < g.length; j++) { ng[j] ^= g[j]; ng[j + 1] ^= mul(g[j], EXP[i]); } g = ng; } return g; }
function rsEc(data, n) {
  const g = rsGen(n), r = new Array(n).fill(0);
  for (const d of data) { const f = d ^ r.shift(); r.push(0); if (f) for (let j = 0; j < n; j++) r[j] ^= mul(g[j + 1], f); }
  return r;
}
const bch = (v, poly, bits) => { let x = v << (bits); const top = 31 - Math.clz32(poly); while (31 - Math.clz32(x) >= top) x ^= poly << (31 - Math.clz32(x) - top); return (v << bits) | x; };

export function qrMatrix(text) {
  const bytes = Array.from(new TextEncoder().encode(text));
  let ver = 1;
  for (; ver <= 10; ver++) { const [ec, gr] = L_BLOCKS[ver], cap = gr.reduce((s, [n, k]) => s + n * k, 0); if (bytes.length + (ver < 10 ? 2 : 3) <= cap) break; void ec; }
  if (ver > 10) throw new Error('qr: text too long');
  const [ecn, groups] = L_BLOCKS[ver], cap = groups.reduce((s, [n, k]) => s + n * k, 0);
  // bit stream: mode 0100, count, data, terminator, pad
  const bits = []; const put = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
  put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let p = 0; data.length < cap; p++) data.push(p % 2 ? 0x11 : 0xec);
  // blocks + interleave
  const blocks = []; let o = 0;
  for (const [n, k] of groups) for (let i = 0; i < n; i++) { const d = data.slice(o, o + k); o += k; blocks.push([d, rsEc(d, ecn)]); }
  const out = []; const maxK = Math.max(...blocks.map((b) => b[0].length));
  for (let i = 0; i < maxK; i++) for (const b of blocks) if (i < b[0].length) out.push(b[0][i]);
  for (let i = 0; i < ecn; i++) for (const b of blocks) out.push(b[1][i]);
  // matrix
  const N = ver * 4 + 17, M = Array.from({ length: N }, () => new Array(N).fill(null)), F = Array.from({ length: N }, () => new Array(N).fill(false));
  const set = (r, c, v) => { M[r][c] = v; F[r][c] = true; };
  const finder = (r0, c0) => { for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) { const rr = r0 + r, cc = c0 + c; if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue; const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3)); set(rr, cc, ring !== 2 && ring !== 4); } };
  finder(0, 0); finder(0, N - 7); finder(N - 7, 0);
  for (let i = 8; i < N - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const al = ALIGN[ver];
  const la = al.length - 1;
  al.forEach((r, i) => al.forEach((c, j) => { if ((i === 0 && j === 0) || (i === 0 && j === la) || (i === la && j === 0)) return; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(x), Math.abs(y)) !== 1); }));
  set(N - 8, 8, true); // dark module
  // reserve format (and version) areas
  for (let i = 0; i < 9; i++) { if (!F[8][i]) set(8, i, false); if (!F[i][8]) set(i, 8, false); }
  for (let i = 0; i < 8; i++) { set(8, N - 1 - i, false); set(N - 1 - i, 8, false); }
  if (ver >= 7) for (let i = 0; i < 18; i++) { const a = Math.floor(i / 3), b = N - 11 + (i % 3); set(a, b, false); set(b, a, false); }
  // data placement (zigzag)
  const dbits = []; out.forEach((b) => { for (let i = 7; i >= 0; i--) dbits.push((b >> i) & 1); });
  let bi = 0, up = true;
  for (let c = N - 1; c > 0; c -= 2) {
    if (c === 6) c = 5;
    for (let k = 0; k < N; k++) { const r = up ? N - 1 - k : k; for (const cc of [c, c - 1]) if (!F[r][cc]) M[r][cc] = !!dbits[bi++]; }
    up = !up;
  }
  const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];
  const build = (mask) => {
    const G = M.map((row, r) => row.map((v, c) => (F[r][c] ? v : v !== MASKS[mask](r, c))));
    const fmt = bch((1 << 3) | mask, 0x537, 10) ^ 0x5412; // level L = 01
    for (let i = 0; i < 15; i++) {
      const b = !!((fmt >> i) & 1);
      if (i < 6) G[i][8] = b; else if (i < 8) G[i + 1][8] = b; else G[N - 15 + i][8] = b;
      if (i < 8) G[8][N - 1 - i] = b; else if (i < 9) G[8][15 - i] = b; else G[8][14 - i] = b;
    }
    if (ver >= 7) { const v = bch(ver, 0x1f25, 12); for (let i = 0; i < 18; i++) { const b = !!((v >> i) & 1), a = Math.floor(i / 3), c = N - 11 + (i % 3); G[a][c] = b; G[c][a] = b; } }
    return G;
  };
  // pick the mask with the lowest penalty (runs, 2x2 blocks, finder-like patterns, balance)
  const penalty = (G) => {
    let p = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) {
      let run = 1;
      for (let j = 1; j < N; j++) { const a = pass ? G[j][i] : G[i][j], b = pass ? G[j - 1][i] : G[i][j - 1]; if (a === b) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; }
      for (let j = 0; j + 10 < N; j++) { const s = Array.from({ length: 11 }, (_, k) => (pass ? G[j + k][i] : G[i][j + k]) ? 1 : 0).join(''); if (s === '10111010000' || s === '00001011101') p += 40; }
    }
    for (let r = 0; r < N - 1; r++) for (let c = 0; c < N - 1; c++) { const v = G[r][c]; if (G[r][c + 1] === v && G[r + 1][c] === v && G[r + 1][c + 1] === v) p += 3; }
    const dark = G.reduce((s, row) => s + row.filter(Boolean).length, 0);
    p += Math.floor(Math.abs(dark * 100 / (N * N) - 50) / 5) * 10;
    return p;
  };
  let best = null, bp = Infinity;
  for (let m = 0; m < 8; m++) { const G = build(m), p = penalty(G); if (p < bp) { bp = p; best = G; } }
  return best;
}

export function qrSVG(text, px = 4) {
  const G = qrMatrix(text), N = G.length, q = 2, S = N + q * 2;
  let d = '';
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (G[r][c]) d += `M${c + q} ${r + q}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S * px}" height="${S * px}" shape-rendering="crispEdges"><rect width="${S}" height="${S}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
