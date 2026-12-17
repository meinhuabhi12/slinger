// find a symmetric duel pair (p, -p) with clear eye-to-chest sight, 9-15 m apart, standable
const fs = require('fs'), path = require('path');
const SRV = path.join(__dirname, '..', '..', 'server');
const id = process.argv[2], M = JSON.parse(fs.readFileSync(path.join(SRV, 'maps', id + '.json')));
const { _test } = require(path.join(SRV, 'pvp.js'));
const inside = (x, z) => M.boxes.some((b) => b[4] > 0.3 && x > b[0] - 0.5 && x < b[3] + 0.5 && z > b[2] - 0.5 && z < b[5] + 0.5);
for (let x = -9; x <= -3; x += 1) for (let z = -9; z <= 9; z += 1) for (let x2 = 3; x2 <= 9; x2 += 1) for (let z2 = -9; z2 <= 9; z2 += 1) {
  const d = Math.hypot(x2 - x, z2 - z); if (d < 9 || d > 15 || inside(x, z) || inside(x2, z2)) continue;
  const o = [x, 1.68, z], e = [x2, 1.2, z2], v = [e[0] - o[0], e[1] - o[1], e[2] - o[2]], L = Math.hypot(...v);
  if (_test.rayWorld(o, v.map((q) => q / L), L, null, M) < L - 0.01) continue;
  const yaw = Math.atan2(-(e[0] - o[0]), -(e[2] - o[2]));
  console.log(JSON.stringify({ a: [x, z, yaw, -Math.atan2(0.48, L)], b: [x2, z2, yaw + Math.PI] })); process.exit(0);
}
console.log('null');
