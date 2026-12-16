"""Builds The Crucible (Lava) visuals in headless Blender (bpy) and exports assets/crucible2.glb + src/levels/crucible2-glb.js.
Run:  python3 -m venv /tmp/bpyenv && /tmp/bpyenv/bin/pip install bpy && /tmp/bpyenv/bin/python tools/blender/crucible2.py
Geometry is built straight in game coordinates (x, y up, z) from tools/maps/crucible2_layout.py, one mesh per material
(9 draw calls), planar world-space UVs (1 uv = 3 m) so the game's own stone textures tile on it. The game swaps the
materials by name (see src/levels/arenas.js). Collision is NOT in the model: it comes from server/maps/crucible2.json."""
import base64, math, os, sys
import bpy
import bmesh
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, '..', '..')
sys.path.insert(0, os.path.join(ROOT, 'tools', 'maps'))
import crucible2_layout as C

UVS = 3.0
MATS = {   # name: (base colour, emissive colour or None, emissive strength)
    'stone': ((0.42, 0.39, 0.37), None, 0), 'stone_dark': ((0.2, 0.19, 0.2), None, 0), 'trim': ((0.55, 0.47, 0.36), None, 0),
    'iron': ((0.12, 0.12, 0.14), None, 0), 'void': ((0.03, 0.025, 0.03), None, 0),
    'lava': ((1, 0.25, 0.03), (1, 0.28, 0.04), 1), 'portal_blue': ((0.2, 0.7, 1), (0.2, 0.7, 1), 1), 'portal_orange': ((1, 0.45, 0.1), (1, 0.45, 0.1), 1),
    'flame': ((1, 0.6, 0.15), (1, 0.6, 0.15), 1),
}
for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)   # the default scene's cube, camera and light
bm = {k: bmesh.new() for k in MATS}
def V(m, x, y, z): return bm[m].verts.new((x, -z, y))   # game (x,y,z) -> Blender (x,-z,y); glTF export turns it back
def face(m, pts, out=None):
    """pts: game-space points (CCW seen from outside). If out is given the winding is flipped to face that way."""
    if out is not None:
        ax, ay, az = pts[0]; bx, by, bz = pts[1]; cx, cy, cz = pts[2]
        ux, uy, uz = bx - ax, by - ay, bz - az; vx, vy, vz = cx - ax, cy - ay, cz - az
        n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        if n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0: pts = pts[::-1]
    try: bm[m].faces.new([V(m, *p) for p in pts])
    except ValueError: pass
def quad(m, a, b, c, d, out=None): face(m, [a, b, c, d], out)
def box(m, x0, y0, z0, x1, y1, z1, bottom=False):
    P = lambda x, y, z: (x, y, z)
    quad(m, P(x0, y1, z0), P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), (0, 1, 0))                      # top
    quad(m, P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1), (0, 0, 1))                      # +z
    quad(m, P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0), (0, 0, -1))                     # -z
    quad(m, P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), (1, 0, 0))                      # +x
    quad(m, P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0), (-1, 0, 0))                     # -x
    if bottom: quad(m, P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1), (0, -1, 0))
def obox(m, cx, cz, y0, y1, ang, u0, u1, n0, n1):
    """box in a frame rotated by ang about y: u along the face, n = outward normal; centred at (cx, cz)"""
    c, s = math.cos(ang), math.sin(ang)
    def P(u, n, y): return (cx + u * -s + n * c, y, cz + u * c + n * s)
    face(m, [P(u0, n0, y1), P(u1, n0, y1), P(u1, n1, y1), P(u0, n1, y1)], (0, 1, 0))
    for (ua, na), (ub, nb) in (((u0, n0), (u1, n0)), ((u1, n0), (u1, n1)), ((u1, n1), (u0, n1)), ((u0, n1), (u0, n0))):
        pa, pb = P(ua, na, y0), P(ub, nb, y0); mid = P((ua + ub) / 2, (na + nb) / 2, (y0 + y1) / 2); ctr = P((u0 + u1) / 2, (n0 + n1) / 2, (y0 + y1) / 2)
        face(m, [pa, pb, P(ub, nb, y1), P(ua, na, y1)], (mid[0] - ctr[0], 0, mid[2] - ctr[2]))
def cyl(m, cx, cz, r, y0, y1, seg=12, inward=False, cap=True):
    pts = [(cx + r * math.cos(2 * math.pi * i / seg), cz + r * math.sin(2 * math.pi * i / seg)) for i in range(seg)]
    for i in range(seg):
        (xa, za), (xb, zb) = pts[i], pts[(i + 1) % seg]
        mx, mz = (xa + xb) / 2 - cx, (za + zb) / 2 - cz
        if inward: mx, mz = -mx, -mz
        face(m, [(xa, y0, za), (xb, y0, zb), (xb, y1, zb), (xa, y1, za)], (mx, 0, mz))
    if cap: face(m, [(x, y1, z) for x, z in pts], (0, 1, 0))

# ---------------------------------------------------------------- floor ring (octagon minus chasm), alcove floors
A, CH, DR = C.A, C.CH_R, C.DISC_R
def oct_hit(th):   # radius of the octagon boundary along angle th (flat faces at 0, 45, 90 ...)
    k = (th % (math.pi / 4)) - math.pi / 8
    return A / math.cos(k)
N = 64
for i in range(N):
    t0, t1 = 2 * math.pi * i / N, 2 * math.pi * (i + 1) / N
    pts = [(CH * math.cos(t0), 0, CH * math.sin(t0)), (oct_hit(t0) * math.cos(t0), 0, oct_hit(t0) * math.sin(t0)),
           (oct_hit(t1) * math.cos(t1), 0, oct_hit(t1) * math.sin(t1)), (CH * math.cos(t1), 0, CH * math.sin(t1))]
    face('stone_dark', pts, (0, 1, 0))
for s in (-1, 1):   # alcove floors
    x0, x1 = sorted((s * A, s * C.ALC_X1))
    quad('stone_dark', (x0, 0, -C.ALC_HW), (x0, 0, C.ALC_HW), (x1, 0, C.ALC_HW), (x1, 0, -C.ALC_HW), (0, 1, 0))
# chasm cliff (inner wall) and the duel pit column, down to the lava
cyl('stone', 0, 0, CH, C.BOT, 0, 64, inward=True, cap=False)
cyl('stone', 0, 0, DR, C.BOT, 0, 48, cap=False)
cyl('trim', 0, 0, DR + 0.15, -0.35, 0.05, 48, cap=False)       # rim band round the pit top
face('stone_dark', [(DR * math.cos(2 * math.pi * i / 48), 0.0, DR * math.sin(2 * math.pi * i / 48)) for i in range(48)], (0, 1, 0))   # pit top
# kerb ring round the chasm lip (0.45 m, walk-through: below the 0.6 m step)
for i in range(N):
    t0, t1 = 2 * math.pi * i / N, 2 * math.pi * (i + 1) / N
    for (ra, rb, y) in ((CH, CH + 0.45, 0.45),):
        a0, a1 = (ra * math.cos(t0), ra * math.sin(t0)), (ra * math.cos(t1), ra * math.sin(t1)); b0, b1 = (rb * math.cos(t0), rb * math.sin(t0)), (rb * math.cos(t1), rb * math.sin(t1))
        face('trim', [(a0[0], y, a0[1]), (b0[0], y, b0[1]), (b1[0], y, b1[1]), (a1[0], y, a1[1])], (0, 1, 0))
        face('trim', [(b0[0], 0, b0[1]), (b1[0], 0, b1[1]), (b1[0], y, b1[1]), (b0[0], y, b0[1])], (b0[0], 0, b0[1]))
        face('trim', [(a0[0], y, a0[1]), (a1[0], y, a1[1]), (a1[0], 0, a1[1]), (a0[0], 0, a0[1])], (-a0[0], 0, -a0[1]))
# lava
face('lava', [(CH * math.cos(2 * math.pi * i / 64) * 1.01, C.BOT + 0.02, CH * math.sin(2 * math.pi * i / 64) * 1.01) for i in range(64)], (0, 1, 0))
# ---------------------------------------------------------------- bridges, piers, columns in the pit
for ang in (0, 90, 180, 270):
    a = math.radians(ang)
    obox('stone', 0, 0, -1.2, 0, a, C.DISC_R - 0.4, 15.4, -C.BW / 2, C.BW / 2)
    obox('trim', 0, 0, 0, 0.45, a, 8.6, 14.9, C.BW / 2 - 0.35, C.BW / 2)    # kerbs both sides
    obox('trim', 0, 0, 0, 0.45, a, 8.6, 14.9, -C.BW / 2, -C.BW / 2 + 0.35)
    for u in (9.2, 11.5, 13.8):                                              # posts
        for n in (C.BW / 2 - 0.2, -C.BW / 2 + 0.2): obox('trim', 0, 0, 0.45, C.RAIL_H, a, u - 0.14, u + 0.14, n - 0.14, n + 0.14)
    obox('stone_dark', 0, 0, C.BOT, -1.2, a, 10.6, 12.4, -1.0, 1.0)         # pier in the lava
for sx, sz in C.STEPS:                                                       # stepping stones in the lava (real collision boxes, see crucible2_layout.STEPS)
    h = C.STEP_H
    for (x0, z0, x1, z1, nrm) in ((sx - h, sz + h, sx + h, sz + h, (0, 0, 1)), (sx + h, sz + h, sx + h, sz - h, (1, 0, 0)), (sx + h, sz - h, sx - h, sz - h, (0, 0, -1)), (sx - h, sz - h, sx - h, sz + h, (-1, 0, 0))):
        face('stone', [(x0, C.BOT, z0), (x1, C.BOT, z1), (x1, 0, z1), (x0, 0, z0)], nrm)
    face('stone_dark', [(sx - h, 0, sz - h), (sx - h, 0, sz + h), (sx + h, 0, sz + h), (sx + h, 0, sz - h)], (0, 1, 0))
    box('trim', sx - h - 0.1, -0.45, sz - h - 0.1, sx + h + 0.1, -0.1, sz + h + 0.1)
    box('flame', sx - 0.25, 0, sz - 0.25, sx + 0.25, 0.04, sz + 0.25)       # small ember inlay in the middle
for k in range(4):   # lava falls from drains in the chasm cliff at the diagonals
    th = math.radians(45 + 90 * k); c, s = math.cos(th), math.sin(th); ra = CH - 0.08
    pt = lambda u, y, r=ra: (r * c - u * s, y, r * s + u * c)
    face('lava', [pt(-1.1, -0.9), pt(1.1, -0.9), pt(1.1, C.BOT + 0.05), pt(-1.1, C.BOT + 0.05)], (-c, 0, -s))
    face('void', [pt(-1.4, -0.4, CH - 0.04), pt(1.4, -0.4, CH - 0.04), pt(1.4, -1.5, CH - 0.04), pt(-1.4, -1.5, CH - 0.04)], (-c, 0, -s))
    obox('trim', 0, 0, -0.5, 0, th, CH - 0.15, CH + 0.1, -1.6, 1.6)
# ---------------------------------------------------------------- octagon walls: pilasters, two arcade tiers, balcony, cornice, merlons
def arch_poly(u0, u1, y0, y1, seg=8):
    w = (u1 - u0) / 2; um = (u0 + u1) / 2; ys = y1 - w
    pts = [(u0, y0), (u1, y0), (u1, ys)] + [(um + w * math.cos(math.pi * i / seg), ys + w * math.sin(math.pi * i / seg)) for i in range(1, seg)] + [(u0, ys)]
    return pts
def balustrade(ang, u0, u1, n0, n1, y0, y1, gap, ends=True):
    """straight balustrade in a wall frame: top rail, base rail, balusters every `gap` m"""
    obox('stone', 0, 0, y1 - 0.14, y1, ang, u0, u1, n0 - 0.04, n1 + 0.04)
    obox('stone_dark', 0, 0, y0, y0 + 0.1, ang, u0, u1, n0, n1)
    n = max(1, int(round((u1 - u0) / gap))); mid = (n0 + n1) / 2
    for i in range(n + 1):
        u = u0 + (u1 - u0) * i / n; w = 0.2 if i in (0, n) and ends else 0.08
        obox('stone', 0, 0, y0 + 0.1, y1 - 0.14, ang, u - w, u + w, mid - w, mid + w)
HW = A * math.tan(math.pi / 8)       # half length of a wall face
for f in range(8):
    ang = f * math.pi / 4            # outward normal direction angle
    nx, nz = math.cos(ang), math.sin(ang); ux, uz = -nz, nx
    def P(u, n, y): return (A * nx + n * nx + u * ux, y, A * nz + n * nz + u * uz)   # n < 0 is into the wall
    inward = (-nx, 0, -nz)
    alc = f in (0, 4)
    bays = 4; bw = 2 * HW / bays
    # wall inner face
    face('stone', [P(-HW, 0, 0), P(HW, 0, 0), P(HW, 0, C.WH), P(-HW, 0, C.WH)], inward) if not alc else None
    if alc:
        for u0, u1 in ((-HW, -C.ALC_HW), (C.ALC_HW, HW)):
            face('stone', [P(u0, 0, 0), P(u1, 0, 0), P(u1, 0, C.WH), P(u0, 0, C.WH)], inward)
        face('stone', [P(-C.ALC_HW, 0, C.ALC_H), P(C.ALC_HW, 0, C.ALC_H), P(C.ALC_HW, 0, C.WH), P(-C.ALC_HW, 0, C.WH)], inward)   # above the alcove opening
    for b in range(bays + 1):                                                 # pilasters
        u = -HW + b * bw
        if alc and abs(u) < C.ALC_HW + 0.2 and 0 < b < bays: continue
        if f in (2, 6) and b == 2: continue   # the gate stands here
        obox('trim', 0, 0, 0, C.WH - 1.3, ang, u - 0.32, u + 0.32, A - 0.55, A)
    for b in range(bays):
        u0 = -HW + b * bw; um = u0 + bw / 2
        if alc and abs(um) < C.ALC_HW: continue
        if f in (2, 6) and b in (1, 2): continue
        for (y0, y1, wf, d) in ((0.0, 5.2, 1.3, 0.0), (7.9, 13.2, 1.1, 0.0)):   # lower and upper arcade arches: stone frame + dark panel
            fr = arch_poly(um - wf - 0.22, um + wf + 0.22, y0, y1 + 0.22); op = arch_poly(um - wf, um + wf, y0, y1)
            face('trim', [(A * nx - 0.04 * nx + u * ux, y, A * nz - 0.04 * nz + u * uz) for u, y in fr], (-nx, 0, -nz))
            face('void', [(A * nx - 0.08 * nx + u * ux, y, A * nz - 0.08 * nz + u * uz) for u, y in op], (-nx, 0, -nz))
    # balcony ledge + parapet + cornice + merlons
    obox('stone_dark', 0, 0, 7.0, 7.5, ang, -HW, HW, A - 1.0, A) if not alc else (obox('stone_dark', 0, 0, 7.0, 7.5, ang, -HW, -C.ALC_HW, A - 1.0, A), obox('stone_dark', 0, 0, 7.0, 7.5, ang, C.ALC_HW, HW, A - 1.0, A))
    if not alc: balustrade(ang, -HW + 0.3, HW - 0.3, A - 0.95, A - 0.7, 7.5, 8.2, 1.3)
    obox('trim', 0, 0, 14.4, 15.1, ang, -HW - 0.2, HW + 0.2, A - 0.8, A)
    for m in range(8):
        um = -HW + (m + 0.5) * (2 * HW / 8)
        obox('stone', 0, 0, 15.1, C.WH, ang, um - 0.55, um + 0.55, A - 0.6, A)
# corner towers (outside the octagon corners)
for k in range(8):
    th = math.radians(22.5 + 45 * k); r = (A + 0.2) / math.cos(math.pi / 8) + 0.6
    cx, cz = r * math.cos(th), r * math.sin(th)
    box('stone', cx - 1.5, 0, cz - 1.5, cx + 1.5, C.WH + 1.5, cz + 1.5); box('trim', cx - 1.8, C.WH + 1.5, cz - 1.8, cx + 1.8, C.WH + 2.1, cz + 1.8)
# wall outer shell tops (so the wall reads solid from above) and the wall bodies outside the inner face
for f in range(8):
    ang = f * math.pi / 4; nx, nz = math.cos(ang), math.sin(ang); ux, uz = -nz, nx
    o = A + C.WT; HWo = o * math.tan(math.pi / 8)
    P = lambda u, n, y: (n * nx + u * ux, y, n * nz + u * uz)
    face('stone_dark', [P(-HWo, o, C.WH), P(HWo, o, C.WH), P(HWo, A, C.WH), P(-HWo, A, C.WH)], (0, 1, 0)) if f not in (0, 4) else None
    face('stone_dark', [P(-HWo, o, 0), P(HWo, o, 0), P(HWo, o, C.WH), P(-HWo, o, C.WH)], (nx, 0, nz))
# ---------------------------------------------------------------- spawn alcoves with portals
for s, pm in ((-1, 'portal_blue'), (1, 'portal_orange')):
    xe = s * C.ALC_X1; xo = s * (C.ALC_X1 + C.ALC_WT); hw = C.ALC_HW
    for (z0, z1) in ((hw, hw + C.ALC_WT), (-hw - C.ALC_WT, -hw)):
        box('stone', min(s * A, xo), 0, z0, max(s * A, xo), C.ALC_H, z1)
    box('stone', min(xe, xo), 0, -hw - C.ALC_WT, max(xe, xo), C.ALC_H, hw + C.ALC_WT)
    xin = xe - s * 0.05
    face(pm, [(xin - s * 0.02, y, u) for u, y in arch_poly(-1.9, 1.9, 0.0, 5.5)], (-s, 0, 0))
    for z in (-2.6, 2.6): box('trim', min(xe, xe - s * 0.9), 0, z - 0.5, max(xe, xe - s * 0.9), 6.2, z + 0.5)
    box('trim', min(xe, xe - s * 0.9), 5.6, -3.1, max(xe, xe - s * 0.9), 6.7, 3.1)
    cyl('stone_dark', s * 27.0, 0, 2.9, 0.0, 0.12, 20)                                # spawn pad
# braziers on the ring beside the north and south bridges
for (bx, bz) in ((-3.2, -19.5), (3.2, -19.5), (-3.2, 19.5), (3.2, 19.5)):
    cyl('iron', bx, bz, 0.5, 0, 0.9, 8); cyl('iron', bx, bz, 0.7, 0.9, 1.0, 8)
    box('flame', bx - 0.25, 1.0, bz - 0.25, bx + 0.25, 1.9, bz + 0.25)
# spawn screens and ring pillars (the same boxes as the collision)
for b in C.collision_boxes():
    if b[6] == 'cover': box('stone', *b[:3], *b[3:6]); box('trim', b[0] - 0.08, b[4], b[2] - 0.08, b[3] + 0.08, b[4] + 0.12, b[5] + 0.08)
    if b[6] == 'pillar': box('stone', *b[:3], *b[3:6]); box('trim', b[0] - 0.15, b[4], b[2] - 0.15, b[3] + 0.15, b[4] + 0.2, b[5] + 0.15)
# ---------------------------------------------------------------- chains: four catenaries from the wall balconies to the pit rim
def chain(p0, p1, sag, r=0.14, seg=22, sides=6):
    pts = []
    for i in range(seg + 1):
        t = i / seg; pts.append((p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - sag * 4 * t * (1 - t), p0[2] + (p1[2] - p0[2]) * t))
    rings = []
    for i, p in enumerate(pts):
        q = pts[min(i + 1, seg)]; q0 = pts[max(i - 1, 0)]; d = (q[0] - q0[0], q[1] - q0[1], q[2] - q0[2]); L = math.sqrt(sum(v * v for v in d)); d = tuple(v / L for v in d)
        a = (0, 1, 0) if abs(d[1]) < 0.9 else (1, 0, 0)
        e1 = (d[1] * a[2] - d[2] * a[1], d[2] * a[0] - d[0] * a[2], d[0] * a[1] - d[1] * a[0]); l1 = math.sqrt(sum(v * v for v in e1)); e1 = tuple(v / l1 for v in e1)
        e2 = (d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0])
        rings.append([(p[0] + r * (e1[0] * math.cos(2 * math.pi * j / sides) + e2[0] * math.sin(2 * math.pi * j / sides)), p[1] + r * (e1[1] * math.cos(2 * math.pi * j / sides) + e2[1] * math.sin(2 * math.pi * j / sides)), p[2] + r * (e1[2] * math.cos(2 * math.pi * j / sides) + e2[2] * math.sin(2 * math.pi * j / sides))) for j in range(sides)])
    for i in range(seg):
        for j in range(sides):
            a, b = rings[i][j], rings[i][(j + 1) % sides]; c, d = rings[i + 1][(j + 1) % sides], rings[i + 1][j]
            mid = tuple((a[k] + c[k]) / 2 for k in range(3)); ctr = pts[i]
            face('iron', [a, b, c, d], (mid[0] - ctr[0], mid[1] - ctr[1], mid[2] - ctr[2]))
for k in range(4):   # four chains from the wall tops down to iron anchors on the duel pit rim
    th = math.radians(45 + 90 * k); c, s = math.cos(th), math.sin(th)
    ra = DR - 0.45
    chain((A * 0.98 * c, 12.5, A * 0.98 * s), (ra * c, 0.32, ra * s), 1.0, r=0.17, seg=30)
    obox('iron', 0, 0, 0, 0.1, th, -0.7, 0.7, ra - 0.7, ra + 0.7); obox('iron', 0, 0, 0.1, 0.32, th, -0.3, 0.3, ra - 0.3, ra + 0.3)   # anchor plate + boss
    obox('iron', 0, 0, 11.8, 13.2, th, -0.35, 0.35, A * 0.98 - 0.1, A * 0.98 + 0.2)   # wall bracket
# ---------------------------------------------------------------- render pass: railings, gate, ring wall, lava falls, portal doors, top chains
# chasm-lip balustrade (visual only, gaps at the four bridge mouths and the lava drains: the pit stays a threat)
NS = 48
for i in range(NS):
    th = 2 * math.pi * (i + 0.5) / NS
    k = (th % (math.pi / 2)); k = min(k, math.pi / 2 - k)
    if k < 0.27: continue                      # bridge mouth
    if abs(k - math.pi / 4) < 0.1: continue    # drain at the diagonal
    hl = CH * math.tan(math.pi / NS) * 0.98
    balustrade(th, -hl, hl, CH + 0.1, CH + 0.3, 0.45, 1.25, 1.4, ends=False)
    if i % 4 == 1:
        obox('stone', 0, 0, 0.45, 1.55, th, -hl - 0.12, -hl + 0.2, CH + 0.02, CH + 0.4); obox('trim', 0, 0, 1.55, 1.7, th, -hl - 0.16, -hl + 0.24, CH - 0.02, CH + 0.44)
# bridge balustrades (replace the plain kerb posts)
for ang in (0, 90, 180, 270):
    a = math.radians(ang)
    for sgn in (1, -1):
        n0, n1 = (C.BW / 2 - 0.35, C.BW / 2 - 0.1) if sgn > 0 else (-C.BW / 2 + 0.1, -C.BW / 2 + 0.35)
        balustrade(a, C.RAIL_U0, C.RAIL_U1, n0, n1, 0.4, C.RAIL_H, 1.3)
# duel-pit ring wall: carved bands and buttresses going down into the lava
for (y0, y1) in ((-1.5, -1.1), (-3.2, -2.9), (-4.9, -4.6)):
    cyl('trim', 0, 0, DR + 0.12, y0, y1, 48, cap=False)
for k in range(16):
    th = math.radians(11.25 + 22.5 * k)
    obox('stone_dark', 0, 0, C.BOT, -0.3, th, -0.5, 0.5, DR, DR + 0.28)
# the carved gate / monolith on the north and south walls, flanked by braziers
for f in (2, 6):
    ang = f * math.pi / 4
    obox('stone_dark', 0, 0, 0, 14.0, ang, -3.0, 3.0, A - 0.3, A)
    obox('stone', 0, 0, 0, 14.6, ang, -3.0, -2.5, A - 0.5, A); obox('stone', 0, 0, 0, 14.6, ang, 2.5, 3.0, A - 0.5, A)
    obox('trim', 0, 0, 14.0, 14.7, ang, -3.3, 3.3, A - 0.6, A)
    obox('iron', 0, 0, 0, 8.4, ang, -1.9, 1.9, A - 0.55, A - 0.3)                       # doors
    obox('void', 0, 0, 0, 8.4, ang, -0.05, 0.05, A - 0.6, A - 0.55)                      # seam
    for u in (-1.35, 1.35): obox('flame', 0, 0, 0.8, 7.4, ang, u - 0.05, u + 0.05, A - 0.62, A - 0.56)   # glowing slits
    for (u0, u1, y0, y1) in ((-1.9, -0.3, 8.4, 8.7), (0.3, 1.9, 8.4, 8.7), (-0.6, 0.6, 10.0, 12.6), (-2.4, -2.1, 8.8, 13.4), (2.1, 2.4, 8.8, 13.4)):
        obox('trim', 0, 0, y0, y1, ang, u0, u1, A - 0.45, A - 0.3)                        # inlays / chevron lines
    for sg in (-1, 1):                                                                       # brazier stands flank the gate
        cx, cz = (A - 1.6) * math.cos(ang) + sg * 5.0 * -math.sin(ang), (A - 1.6) * math.sin(ang) + sg * 5.0 * math.cos(ang)
        cyl('iron', cx, cz, 0.18, 0, 1.4, 6); cyl('iron', cx, cz, 0.55, 1.4, 1.7, 8); box('flame', cx - 0.25, 1.7, cz - 0.25, cx + 0.25, 2.4, cz + 0.25)
# lava falls pouring from the arches (upper arch down to the balcony, lower arch down to the floor)
for f in (1, 2, 3, 5, 6, 7):
    ang = f * math.pi / 4; nx, nz = math.cos(ang), math.sin(ang); ux, uz = -nz, nx
    for b in ((0, 3) if f in (2, 6) else (1, 2)):
        um = -HW + b * (2 * HW / 4) + (HW / 4)
        for (y0, y1, w) in ((7.6, 13.1, 0.55), (0.4, 5.1, 0.6)):
            pt = lambda u, y: (A * nx - 0.14 * nx + (um + u) * ux, y, A * nz - 0.14 * nz + (um + u) * uz)
            face('lava', [pt(-w * 0.8, y0), pt(w * 0.8, y0), pt(w, y1), pt(-w, y1)], (-nx, 0, -nz))
# portal doors: iron jambs, lintel and a glow strip over the arch
for s, pm in ((-1, 'portal_blue'), (1, 'portal_orange')):
    xe = s * C.ALC_X1; xa, xb = sorted((xe, xe - s * 0.35))
    for z in (-2.25, 2.25): box('iron', xa, 0, z - 0.3, xb, 5.5, z + 0.3)
    box('iron', xa, 5.5, -2.55, xb, 6.0, 2.55)
    xa, xb = sorted((xe - s * 0.35, xe - s * 0.45)); box(pm, xa, 6.1, -1.4, xb, 6.4, 1.4)
# ---------------------------------------------------------------- planar UVs, objects, export
objs = []
for name, b in bm.items():
    if not b.faces: continue
    bmesh.ops.remove_doubles(b, verts=b.verts, dist=0.0005)
    uv = b.loops.layers.uv.new('UVMap')
    for f in b.faces:
        n = f.normal if f.normal.length else f.calc_normal()
        for l in f.loops:
            x, y, z = l.vert.co.x, l.vert.co.z, -l.vert.co.y    # back to game coordinates
            ax, ay, az = abs(n.x), abs(n.z), abs(n.y)           # n is in Blender space: game y = n.z
            if ay >= ax and ay >= az: u, v = x, z
            elif ax >= az: u, v = z, y
            else: u, v = x, y
            l[uv].uv = (u / UVS, v / UVS)
    me = bpy.data.meshes.new(name); b.to_mesh(me); b.free()
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    base, em, k = MATS[name]
    mt = bpy.data.materials.new(name); mt.use_nodes = True; bsdf = mt.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*base, 1); bsdf.inputs['Roughness'].default_value = 0.85
    if em: bsdf.inputs['Emission Color'].default_value = (*em, 1); bsdf.inputs['Emission Strength'].default_value = k
    me.materials.append(mt); objs.append(ob)
out = os.path.join(ROOT, 'assets', 'crucible2.glb'); os.makedirs(os.path.dirname(out), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_yup=True, export_texcoords=True, export_normals=True,
                          export_materials='EXPORT', export_cameras=False, export_lights=False, export_extras=False, export_draco_mesh_compression_enable=False)
data = open(out, 'rb').read()
js = os.path.join(ROOT, 'src', 'levels', 'crucible2-glb.js')
open(js, 'w').write('// Generated by tools/blender/crucible2.py. The Crucible (Lava) visuals as a GLB, base64. Do not edit by hand.\nexport default \'' + base64.b64encode(data).decode() + '\';\n')
print('glb bytes', len(data), 'tris', sum(len(o.data.polygons) for o in objs), 'objects', len(objs))
