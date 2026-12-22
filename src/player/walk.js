// Walk cycle for the remote character models. No skeleton at run time: every vertex of a model follows one bone
// (rigid weights), so it gets a limb number once and the vertex shader swings legs and arms about hip, knee and
// shoulder. Same draw calls as the static pose; per frame it is three numbers per visible player.
// Limbs: 0 body, 1/2 left thigh/shin, 3/4 right thigh/shin, 5/6 left/right arm. Model space: +y up, faces +z.
export function limbOf(bone = '') {
  const m = /(Left|Right)(UpLeg|Leg|Foot|ToeBase|Arm|ForeArm|Hand)$/.exec(bone);
  if (!m) return 0;
  const right = m[1] === 'Right';
  if (m[2] === 'UpLeg') return right ? 3 : 1;
  if (/Leg|Foot|ToeBase/.test(m[2])) return right ? 4 : 2;
  return right ? 6 : 5;
}

const HEAD = `attribute float limb;
uniform vec3 uWalk; // phase, amount 0..1, unused
vec3 limbTurn(vec3 v, float a, float py) { float c = cos(a), s = sin(a); float y = v.y - py; return vec3(v.x, py + y * c - v.z * s, y * s + v.z * c); }
vec3 limbSwing(vec3 v, float w) { // w = 1 for points, 0 for directions (normals)
  if (limb < 0.5 || uWalk.y <= 0.0) return v;
  float l = floor(limb + 0.5), side = (l == 1.0 || l == 2.0 || l == 6.0) ? 1.0 : -1.0;
  float s = sin(uWalk.x) * side * uWalk.y;
  if (l > 4.5) return limbTurn(v, -0.45 * s, 1.46 * w);
  if (l == 2.0 || l == 4.0) v = limbTurn(v, max(0.0, -cos(uWalk.x) * side) * 1.0 * uWalk.y, 0.50 * w);
  return limbTurn(v, 0.6 * s, 0.93 * w);
}
`;

function patch(mat, u) {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    sh.uniforms.uWalk = u;
    sh.vertexShader = HEAD + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = limbSwing(objectNormal, 0.0);')
      .replace('#include <project_vertex>', 'transformed = limbSwing(transformed, 1.0);\n#include <project_vertex>');
  };
  mat.customProgramCacheKey = () => key + '|walk';
  mat.needsUpdate = true;
}

// Give one avatar its walk. `own` = materials already private to this avatar (patched in place, so the hit glow keeps
// working); shared ones are cloned first. Returns null for bodies with no limb numbers (targets, the stand-in body).
export function rigWalk(avatar, own = []) {
  const meshes = [];
  avatar.traverse((m) => { if (m.isMesh && m.geometry.attributes.limb) meshes.push(m); });
  if (!meshes.length) return null;
  const u = { value: avatar.userData.walkVec }, done = new Map();
  for (const m of meshes) {
    let mat = done.get(m.material);
    if (!mat) {
      mat = m.material;
      if (!own.includes(mat) && m.name !== 'rim') { mat = mat.clone(); mat.userData = {}; }
      done.set(m.material, mat); patch(mat, u);
    }
    m.material = mat;
  }
  return u.value;
}

// call once a frame with where the avatar is now: stride follows the distance actually covered
export function stepWalk(avatar, x, z, dt, standing) {
  const d = avatar.userData, v = d.walkVec;
  if (!v || dt <= 0) return;
  let dist = d.walkX === undefined ? 0 : Math.hypot(x - d.walkX, z - d.walkZ);
  d.walkX = x; d.walkZ = z;
  if (dist > 2) dist = 0; // respawn or position fix, not a step
  const amount = standing ? Math.min(1, dist / dt / 4) : 0;
  v.y += (amount - v.y) * Math.min(1, dt * 10);
  if (v.y < 0.01) v.y = 0;
  v.x = (v.x + (dist * Math.PI * 2) / 2.2) % (Math.PI * 2);
}
