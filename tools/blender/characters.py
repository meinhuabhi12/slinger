#!/usr/bin/env python3
"""Slinger PvP avatars: the 8 character bodies other players see (you only see your own hands).
   python tools/blender/characters.py          (needs pip `bpy`; run from anywhere)
Builds, from the 7 turnaround sheets (Kael, Sable, Oren, Nadia, Wren, Revenant Sable, Patient Zero; Elite Kael = gold Kael):
  - one mesh per avatar (2 material slots: MAT_BODY vertex colours, MAT_GLOW vertex colours that the game renders unlit)
  - ONE shared humanoid skeleton (Mixamo/Rigify-style bone names, A-pose) with rigid weights, identical on all 8
  - all 8 the same height (head top 1.775-1.80 m), so head/body/leg hitboxes stay fair across skins
Exports assets/characters/<id>.glb (+Y up, facing +Z) and src/player/glb/characters.js (gzip+base64, decoded in the game).
Blender axes: faces -Y, Z up; glTF export converts to +Y up, facing +Z (the game's avatar forward)."""
import os, sys, math, gzip, base64, json
import bpy, bmesh
from mathutils import Vector, Matrix, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
OUT = os.path.join(ROOT, 'assets', 'characters')
V = Vector

def lin(h):  # sRGB hex -> linear rgb
    c = [((h >> s) & 255) / 255 for s in (16, 8, 0)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

# ---------------------------------------------------------------- skeleton (shared by all 8)
H = 0.095
BONES = [  # name, parent, head, tail (A-pose, Blender axes)
    ('Hips', None, (0, 0, .95), (0, 0, 1.02)), ('Spine', 'Hips', (0, 0, 1.02), (0, 0, 1.15)),
    ('Spine1', 'Spine', (0, 0, 1.15), (0, 0, 1.28)), ('Spine2', 'Spine1', (0, 0, 1.28), (0, 0, 1.45)),
    ('Neck', 'Spine2', (0, 0, 1.45), (0, 0, 1.56)), ('Head', 'Neck', (0, 0, 1.56), (0, 0, 1.78)),
]
SH = V((.21, 0, 1.46)); EL = V((.337, 0, 1.21)); WR = V((.438, 0, .96)); HD = V((.47, 0, .86))
for sd, s in (('Left', 1), ('Right', -1)):
    m = lambda p: (p[0] * s, p[1], p[2])
    BONES += [(sd + 'Shoulder', 'Spine2', (0, 0, 1.45), m(SH)), (sd + 'Arm', sd + 'Shoulder', m(SH), m(EL)),
              (sd + 'ForeArm', sd + 'Arm', m(EL), m(WR)), (sd + 'Hand', sd + 'ForeArm', m(WR), m(HD)),
              (sd + 'UpLeg', 'Hips', (s * H, 0, .93), (s * H, 0, .50)), (sd + 'Leg', sd + 'UpLeg', (s * H, 0, .50), (s * H, 0, .09)),
              (sd + 'Foot', sd + 'Leg', (s * H, 0, .09), (s * H, -.14, .04)), (sd + 'ToeBase', sd + 'Foot', (s * H, -.14, .04), (s * H, -.26, .02))]
BONE_NAMES = [b[0] for b in BONES]

# ---------------------------------------------------------------- geometry kit
class Kit:
    def __init__(s):
        s.bm = bmesh.new(); s.dl = s.bm.verts.layers.deform.verify(); s.col = []; s.vg = {n: i for i, n in enumerate(BONE_NAMES)}
    def vert(s, p, c, bone):
        v = s.bm.verts.new(p); v[s.dl][s.vg[bone]] = 1.0; s.col.append(c); return v
    def poly(s, vs, glow, smooth):
        try: f = s.bm.faces.new(vs)
        except ValueError: return None
        f.material_index = 1 if glow else 0; f.smooth = smooth; return f
    def loft(s, rings, c, bone, glow=False, caps=(True, True), smooth=True):
        vr = [[s.vert(p, c, bone) for p in r] for r in rings]; fs = []
        for i in range(len(vr) - 1):
            a, b = vr[i], vr[i + 1]
            if len(a) == 1: fs += [s.poly([a[0], b[(j + 1) % len(b)], b[j]], glow, smooth) for j in range(len(b))]
            elif len(b) == 1: fs += [s.poly([a[j], a[(j + 1) % len(a)], b[0]], glow, smooth) for j in range(len(a))]
            else: fs += [s.poly([a[j], a[(j + 1) % len(a)], b[(j + 1) % len(b)], b[j]], glow, smooth) for j in range(len(a))]
        for k, (r, on) in enumerate(((rings[0], caps[0]), (rings[-1], caps[1]))):
            if on and len(r) > 2:
                cv = [s.vert(p, c, bone) for p in r]; fs.append(s.poly(cv if k else cv[::-1], glow, False))
        s.orient(fs)
    # every part is convex: point each face away from the part's centre (caps and box sides are separate islands,
    # so bmesh's recalc_face_normals can't tell inside from outside for them)
    def orient(s, fs):
        fs = [f for f in fs if f]; vs = {v for f in fs for v in f.verts}; c = sum((v.co for v in vs), V()) / max(1, len(vs))
        for f in fs:
            f.normal_update()
            if f.normal.dot(f.calc_center_median() - c) < 0: f.normal_flip()
    # tapered elliptic tube a->b; radius r0 at a, r1 at b; sx across (u), sy depth (v)
    def tube(s, a, b, r0, r1, c, bone, sx=1, sy=1, seg=12, glow=False, sx1=None, sy1=None, caps=(True, True)):
        a, b = V(a), V(b); d = (b - a).normalized(); v = V((0, 1, 0)) - V((0, 1, 0)).dot(d) * d
        v = v.normalized() if v.length > 1e-3 else V((1, 0, 0)); u = v.cross(d).normalized()
        sx1 = sx if sx1 is None else sx1; sy1 = sy if sy1 is None else sy1; rings = []
        for p, r, x, y in ((a, r0, sx, sy), (b, r1, sx1, sy1)):
            rings.append([p + u * math.cos(2 * math.pi * j / seg) * r * x + v * math.sin(2 * math.pi * j / seg) * r * y for j in range(seg)])
        s.loft(rings, c, bone, glow, caps)
    def ell(s, c0, r, c, bone, seg=12, nr=7, glow=False, rot=(0, 0, 0), top=1.0):
        R = Euler([math.radians(q) for q in rot]).to_matrix(); c0 = V(c0); rings = [[c0 + R @ V((0, 0, r[2]))]]
        for i in range(1, nr):
            th = math.pi * top * i / nr; z = math.cos(th) * r[2]; k = math.sin(th)
            rings.append([c0 + R @ V((math.cos(2 * math.pi * j / seg) * r[0] * k, math.sin(2 * math.pi * j / seg) * r[1] * k, z)) for j in range(seg)])
        if top >= 1.0: rings.append([c0 + R @ V((0, 0, -r[2]))])
        s.loft(rings, c, bone, glow, caps=(False, top < 1.0))
    def box(s, c0, size, c, bone, rot=(0, 0, 0), glow=False, taper=1.0):
        R = Euler([math.radians(q) for q in rot]).to_matrix(); hx, hy, hz = (size[0] / 2, size[1] / 2, size[2] / 2); c0 = V(c0)
        P = lambda x, y, z: c0 + R @ V((x, y, z))
        # taper < 1 narrows the +z end
        t = taper; pts = [P(-hx, -hy, -hz), P(hx, -hy, -hz), P(hx, hy, -hz), P(-hx, hy, -hz), P(-hx * t, -hy * t, hz), P(hx * t, -hy * t, hz), P(hx * t, hy * t, hz), P(-hx * t, hy * t, hz)]
        fs = []
        for q in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            vs = [s.vert(pts[i], c, bone) for i in q]; fs.append(s.poly(vs, glow, False))
        s.orient(fs)
    # strip: a flat bar from a to b (w across the depth axis, t thick)
    def bar(s, a, b, w, t, c, bone, glow=False):
        a, b = V(a), V(b); d = b - a; L = d.length; d.normalize(); v = V((0, 1, 0)) - V((0, 1, 0)).dot(d) * d
        v = v.normalized() if v.length > 1e-3 else V((1, 0, 0)); u = v.cross(d).normalized()
        M = Matrix(((u.x, v.x, d.x), (u.y, v.y, d.y), (u.z, v.z, d.z)))
        e = M.to_euler(); s.box((a + b) / 2, (t, w, L), c, bone, rot=tuple(math.degrees(q) for q in e), glow=glow)
    def cone(s, base, tip, r, c, bone, seg=6, glow=False, sy=1):
        s.tube(base, tip, r, 0.004, c, bone, sy=sy, seg=seg, glow=glow, caps=(True, False))

# ---------------------------------------------------------------- the shared body, dressed per character
def build(P, extra):
    k = Kit(); L = lambda n: P[n]
    sk, hr = P['skin'], P['hair']; bulk = P.get('bulk', 1.0); shx = P.get('shx', 1.0); G = P['glow']
    for s, sd in ((1, 'Left'), (-1, 'Right')):
        X = lambda x: x * s
        # legs
        k.tube((X(H), 0, .94), (X(H), 0, .50), .096 * bulk, .072, P['pants'], sd + 'UpLeg', sy=1.05)
        k.tube((X(H), 0, .50), (X(H), 0, .13), .07, .054, P['pants'], sd + 'Leg', sy=1.05)
        k.tube((X(H), 0, .30), (X(H), 0, .075), .068, .072, P['boot'], sd + 'Leg', sy=1.05)
        k.tube((X(H), 0, .30), (X(H), 0, .27), .074, .074, P['boot2'], sd + 'Leg', sy=1.08)
        k.box((X(H), -.07, .045), (.11, .28, .09), P['boot'], sd + 'Foot')
        k.box((X(H), -.075, .012), (.115, .3, .026), P['sole'], sd + 'Foot')
        if P.get('kneepad', True): k.box((X(H), -.075, .50), (.115, .05, .13), P['kp'], sd + 'Leg', taper=.85)
        # arms
        e, w, h, sh = V((X(EL.x), 0, EL.z)), V((X(WR.x), 0, WR.z)), V((X(HD.x), 0, HD.z)), V((X(SH.x * shx), 0, SH.z))
        d1 = (e - sh).normalized(); d2 = (w - e).normalized()
        k.ell(sh, (.075 * bulk, .075 * bulk, .075 * bulk), P['sleeve'] if not P.get('bare_up') else sk, sd + 'Shoulder')
        k.tube(sh, e, .064 * bulk, .052 * bulk, P['sleeve'] if not P.get('bare_up') else sk, sd + 'Arm')
        k.tube(e, w, .052 * bulk, .04, P['sleeve2'] if not P.get('bare_fore') else sk, sd + 'ForeArm')
        if P.get('gaunt', True):  # SLINGER gauntlet: armoured bracer with a glowing strip
            a, b = e + d2 * .03, w + d2 * .035
            k.tube(a, b, .066, .056, P['gaunt_c'], sd + 'ForeArm', sx=1.0, sy=1.12)
            k.bar(a + V((s * .052, 0, 0)) + d2 * .02, b + V((s * .046, 0, .0)) - d2 * .02, .02, .014, G, sd + 'ForeArm', glow=True)
            k.box(w + d2 * .02 + V((0, -.058, 0)), (.04, .012, .05), G, sd + 'ForeArm', glow=True)
        k.tube(w, h, .042, .034, P.get('glove', sk), sd + 'Hand', sx=.9, sy=1.1)
        k.ell(h + d2 * .035, (.036, .024, .052), P.get('glove', sk), sd + 'Hand', seg=8, nr=4, rot=(0, math.degrees(math.atan2(d2.x, -d2.z)) * 0, 0))
        k.box(h + V((-s * .02, -.025, .03)), (.014, .014, .04), P.get('glove', sk), sd + 'Hand')  # thumb
    # torso, pelvis, belt
    t = P['top']; r = bulk
    k.tube((0, 0, .90), (0, 0, 1.02), .15 * r, .152 * r, P['pants'], 'Hips', sy=.66)
    k.tube((0, 0, 1.02), (0, 0, 1.24), .154 * r, .17 * r, t, 'Spine1', sy=.66, sy1=.64)
    k.tube((0, 0, 1.24), (0, 0, 1.47), .17 * r, .2 * r * shx, t, 'Spine2', sy=.64, sy1=.6)
    k.tube((0, 0, .985), (0, 0, 1.06), .168 * r, .168 * r, P['belt'], 'Hips', sy=.7)
    k.box((0, -.122 * r, 1.02), (.075, .02, .05), P['buckle'], 'Hips')
    for s in (1, -1): k.box((s * .165 * r, -.01, .97), (.05, .1, .1), P['belt'], 'Hips')
    # neck + head
    k.tube((0, 0, 1.46), (0, 0, 1.585), .05, .046, sk, 'Neck')
    k.ell((0, .0, 1.665), (.082, .097, .11), sk, 'Head', seg=16, nr=10)
    k.ell((0, -.03, 1.612), (.058, .066, .05), sk, 'Head', seg=8, nr=4)
    k.box((0, -.101, 1.648), (.022, .03, .045), sk, 'Head')  # nose: the face reads from the front
    if P.get('eyes_glow', True):
        for s in (1, -1): k.box((s * .034, -.09, 1.678), (.03, .012, .012), G, 'Head', glow=True)
    else:
        for s in (1, -1): k.box((s * .034, -.09, 1.678), (.026, .01, .01), P['eye'], 'Head')
    if not P.get('bald'):
        k.ell((0, .012, 1.70), (.092, .104, .085), hr, 'Head', seg=10, nr=5, top=.62)
    if not P.get('bald'):  # back of the head: a hemisphere facing +Y (backwards)
        k.ell((0, .008, 1.672), (.089, .1, .104), hr, 'Head', seg=10, nr=5, top=.5, rot=(-90, 0, 0))
    extra(k, P)
    return k

# ---------------------------------------------------------------- per-character dressing
def kael(k, P, elite=False):
    cr, br, G, ec = P['cream'], P['brass'], P['glow'], P['trim2']
    for s in (1, -1):
        sd = 'Left' if s == 1 else 'Right'
        # brass pauldrons with ember piping
        k.ell((s * .225, 0, 1.5), (.1, .095, .062), br, sd + 'Shoulder', seg=10, nr=4, top=.55, rot=(0, s * 18, 0))
        k.bar((s * .17, -.02, 1.545), (s * .27, -.02, 1.49), .035, .012, G, sd + 'Shoulder', glow=True)
        # cream sleeve wrap on the arm
        k.tube((s * .3, 0, 1.31), (s * .325, 0, 1.24), .067, .066, cr, sd + 'Arm')
        # cross-over wrap: cream strips from the shoulders to the belt, ember piping beside them
        k.bar((s * .09, -.115, 1.43), (s * .005, -.125, 1.1), .045, .014, cr, 'Spine2')
        k.bar((s * .125, -.11, 1.42), (s * .04, -.13, 1.1), .012, .012, G, 'Spine2', glow=True)
        k.box((s * .16, -.03, .82), (.055, .1, .13), P['belt'], 'Hips')  # thigh pouches
        k.bar((s * .1, -.085, .86), (s * .1, -.085, .7), .05, .016, P['belt'], sd + 'UpLeg')
    k.box((0, -.135, .93), (.06, .018, .22), cr, 'Hips')  # sash
    k.tube((0, .0, 1.455), (0, .0, 1.56), .108, .1, P['top'], 'Neck', sy=.82)  # high collar
    k.tube((0, -.005, 1.52), (0, -.005, 1.545), .108, .108, G, 'Neck', sy=.82, glow=True)
    k.bar((0, .13, 1.32), (0, .13, 1.1), .02, .012, G, 'Spine2', glow=True)  # back piping
    # short spiky hair
    for i, (x, y, z, tx, ty, tz) in enumerate(((0, -.05, 1.765, 0, -.09, 1.79), (.04, 0, 1.77, .06, -.01, 1.79), (-.04, 0, 1.77, -.06, -.01, 1.79), (0, .05, 1.76, 0, .1, 1.785))):
        k.cone((x, y, z), (tx, ty, tz), .028, P['hair'], 'Head')
    for s in (1, -1): k.box((s * .06, -.1, 1.704), (.07, .012, .014), P['hair'], 'Head')  # brows

def sable(k, P, rev=False):
    br, G = P['brass'], P['glow']
    for s in (1, -1):
        sd = 'Left' if s == 1 else 'Right'
        if not (rev and s == 1):  # Revenant wears one big pauldron (her right)
            k.ell((s * .215, 0, 1.495), (.085, .08, .055), P['pad'], sd + 'Shoulder', seg=9, nr=4, top=.55, rot=(0, s * 16, 0))
        else:
            k.ell((s * .215, 0, 1.495), (.09, .085, .055), P['pad'], sd + 'Shoulder', seg=9, nr=4, top=.5, rot=(0, s * 16, 0))
        k.box((s * .155, -.03, .74), (.052, .085, .17), P['strap'], sd + 'UpLeg')  # thigh holsters
        k.bar((s * .1, -.085, .88), (s * .1, -.085, .66), .05, .016, br, sd + 'UpLeg')
        k.bar((s * .075, -.1, 1.42), (s * .03, -.116, 1.14), .012, .012, G, 'Spine2', glow=True)  # chest lines
    # chest harness (brass/olive straps crossing)
    k.bar((.12, -.1, 1.45), (-.09, -.12, 1.07), .04, .014, P['strap'], 'Spine2')
    k.bar((-.12, -.1, 1.45), (.09, -.12, 1.07), .04, .014, P['strap'], 'Spine2')
    k.box((0, -.128, 1.3), (.05, .014, .04), br, 'Spine2')
    k.tube((0, 0, .985), (0, 0, 1.0), .17, .17, br, 'Hips', sy=.7)
    k.tube((0, .0, 1.43), (0, .0, 1.585), .112, .095, P['scarf'], 'Neck', sy=.9)  # scarf collar
    k.tube((0, .0, 1.5), (0, .0, 1.52), .113, .113, G, 'Neck', sy=.9, glow=True)
    # undercut: dark sides, swept top
    k.ell((0, .012, 1.68), (.095, .107, .1), P['hair'], 'Head', seg=10, nr=5, top=.7)
    k.box((0, -.02, 1.755), (.07, .17, .045), P['hair2'], 'Head', rot=(-12, 0, 0))
    k.box((.02, -.095, 1.73), (.1, .03, .05), P['hair2'], 'Head', rot=(-18, 6, 0))
    if rev: k.box((.07, -.07, 1.74), (.03, .09, .05), P['fringe'], 'Head', glow=True)
    else: k.box((.06, -.095, 1.72), (.025, .02, .05), G, 'Head', glow=True)
    k.box((0, .13, 1.3), (.15, .02, .13), br if not rev else P['pad'], 'Spine2')  # back plate
    if rev: k.box((0, .142, 1.3), (.07, .012, .07), G, 'Spine2', glow=True); k.bar((0, .146, 1.3), (0, .146, 1.14), .018, .012, G, 'Spine2', glow=True)
    for s in (1, -1): k.bar((s * .16, -.02, 1.06), (s * .16, -.02, .98), .09, .02, br, 'Hips')

def oren(k, P):
    G, sv = P['glow'], P['silver']
    # long coat: white skirt panels front/back, navy panel and glowing gem on the chest
    k.tube((0, 0, 1.0), (0, 0, .42), .18, .245, P['coat'], 'Hips', sy=.78, seg=12)
    k.tube((0, 0, .45), (0, 0, .43), .247, .247, sv, 'Hips', sy=.79, seg=12)
    k.box((0, -.118, 1.3), (.14, .03, .26), P['navy'], 'Spine2', taper=.85)
    k.box((0, -.138, 1.33), (.034, .012, .06), G, 'Spine2', rot=(0, 0, 45), glow=True)
    for s in (1, -1):
        sd = 'Left' if s == 1 else 'Right'
        k.ell((s * .235, 0, 1.51), (.125, .11, .075), P['navy'], sd + 'Shoulder', seg=10, nr=4, top=.55, rot=(0, s * 18, 0))
        k.ell((s * .235, 0, 1.515), (.127, .112, .02), sv, sd + 'Shoulder', seg=10, nr=3, top=.3, rot=(0, s * 18, 0))
        k.bar((s * .17, -.095, 1.44), (s * .06, -.12, 1.0), .035, .014, P['strap'], 'Spine2')
        k.bar((s * .1, -.12, 1.38), (s * .1, -.12, 1.08), .05, .014, sv, 'Spine2')
        k.cone((s * .08, -.02, 1.52), (s * .15, -.0, 1.745), .035, G, 'Neck', glow=True)  # ice collar
        k.cone((s * .13, .03, 1.5), (s * .2, .04, 1.69), .03, G, 'Neck', glow=True)
        k.cone((s * .05, .08, 1.52), (s * .07, .1, 1.72), .033, G, 'Neck', glow=True)
        k.tube((s * .3, 0, 1.3), (s * .325, 0, 1.24), .074, .072, P['coat'], sd + 'Arm')  # coat sleeves
    k.cone((0, .1, 1.53), (0, .12, 1.745), .035, G, 'Neck', glow=True)
    k.tube((0, .0, 1.43), (0, .0, 1.5), .1, .095, P['navy'], 'Neck', sy=.8)
    # white swept hair + beard
    k.ell((0, .012, 1.71), (.098, .108, .09), P['hair'], 'Head', seg=10, nr=5, top=.65)
    k.box((0, -.01, 1.771), (.06, .11, .035), P['hair'], 'Head', rot=(-8, 0, 0))
    k.ell((0, -.062, 1.605), (.066, .062, .068), P['hair'], 'Head', seg=9, nr=5, rot=(-8, 0, 0))
    k.box((0, -.097, 1.62), (.075, .022, .02), P['hair'], 'Head')  # moustache
    k.box((0, .13, 1.3), (.2, .03, .3), P['navy'], 'Spine2')

def nadia(k, P):
    G, br = P['glow'], P['brass']
    for s in (1, -1):
        sd = 'Left' if s == 1 else 'Right'
        k.tube((s * .295, 0, 1.33), (s * .31, 0, 1.28), .066, .064, br, sd + 'Arm')  # brass armband + teal weave
        k.tube((s * .3, 0, 1.31), (s * .305, 0, 1.3), .067, .067, G, sd + 'Arm', glow=True)
        k.ell((s * .205, 0, 1.495), (.07, .07, .05), br, sd + 'Shoulder', seg=9, nr=4, top=.55, rot=(0, s * 16, 0))
        k.ell((s * .17, -.02, .93), (.06, .1, .13), br, 'Hips', seg=9, nr=5)  # hip armour
    # tabard panels, front + back, brass trim and teal-ivory split
    k.box((0, -.145, .72), (.26, .03, .6), P['tabard'], 'Hips', taper=.75)
    k.box((0, .145, .72), (.27, .03, .62), P['tabard'], 'Hips', taper=.75)
    k.box((0, -.16, .74), (.03, .012, .5), br, 'Hips')
    for s in (1, -1): k.bar((s * .13, -.158, 1.01), (s * .075, -.155, .41), .035, .012, br, 'Hips')
    k.tube((0, 0, 1.0), (0, 0, 1.2), .165, .165, P['corset'], 'Spine1', sy=.68)  # corset
    k.tube((0, 0, 1.0), (0, 0, 1.08), .17, .17, P['belt'], 'Spine1', sy=.7)
    k.box((0, -.1, 1.36), (.11, .06, .2), P['cream'], 'Spine2', taper=.85)  # ivory wrap
    k.ell((0, -.125, 1.4), (.018, .01, .03), G, 'Spine2', glow=True, seg=6, nr=4)  # necklace gem
    k.tube((0, 0, 1.46), (0, 0, 1.52), .062, .06, P['tabard'], 'Neck')
    # hair: cap, side waves, braided locs down the back with teal beads
    k.ell((0, .012, 1.70), (.095, .106, .09), P['hair'], 'Head', seg=10, nr=5, top=.7)
    for i, x in enumerate((-.06, -.03, 0, .03, .06)):
        k.tube((x, .1, 1.7), (x * 1.5, .115, 1.28 - .02 * abs(x) * 10), .015, .013, P['hair'], 'Head', seg=6)
    for s in (1, -1):
        k.tube((s * .09, .02, 1.7), (s * .105, .03, 1.5), .02, .016, P['hair'], 'Head', seg=6)
        k.ell((s * .1, .03, 1.52), (.016, .016, .016), G, 'Head', seg=6, nr=4, glow=True)
    k.tube((0, .11, 1.69), (0, .12, 1.66), .036, .036, br, 'Head', seg=8)
    k.tube((0, -.1, 1.745), (0, -.1, 1.76), .06, .06, br, 'Head', sy=.4, seg=8)  # tiara
    k.box((0, -.107, 1.745), (.02, .012, .03), G, 'Head', glow=True)

def wren(k, P):
    cr, br, G = P['plate'], P['brass'], P['glow']
    k.box((0, -.125, 1.33), (.3, .07, .26), cr, 'Spine2', taper=.8)  # chest plate
    k.box((0, -.13, 1.15), (.23, .06, .13), cr, 'Spine1', taper=.9)
    k.box((0, -.17, 1.35), (.05, .014, .045), br, 'Spine2')
    k.box((0, .125, 1.3), (.27, .08, .3), cr, 'Spine2', taper=.85)  # backpack
    k.box((0, .17, 1.3), (.06, .012, .13), G, 'Spine2', glow=True)
    k.tube((0, 0, 1.44), (0, 0, 1.56), .1, .085, cr, 'Neck', sy=.85)
    for s in (1, -1):
        sd = 'Left' if s == 1 else 'Right'
        k.ell((s * .235, 0, 1.51), (.12, .105, .075), cr, sd + 'Shoulder', seg=10, nr=4, top=.55, rot=(0, s * 18, 0))
        k.box((s * .235, -.06, 1.545), (.03, .02, .03), P['cyan'], sd + 'Shoulder', glow=True)
        k.box((s * .155, 0, .75), (.045, .14, .26), cr, sd + 'UpLeg')  # thigh plates
        k.tube((s * H, 0, .47), (s * H, 0, .15), .078, .065, cr, sd + 'Leg', sy=1.1)  # shin guards
        k.tube((s * H, 0, .27), (s * H, 0, .12), .078, .08, cr, sd + 'Leg', sy=1.1)
        k.ell((s * .2, -.01, 1.015), (.06, .08, .06), P['strap'], 'Hips', seg=8, nr=4)
        k.ell((s * .115, .0, 1.72), (.035, .03, .035), br, 'Head', seg=8, nr=4)  # visor earpieces
    k.bar((.12, -.1, 1.45), (-.09, -.12, 1.07), .035, .014, P['strap'], 'Spine2')
    k.box((0, -.098, 1.684), (.19, .03, .05), G, 'Head', glow=True)  # gold visor
    k.box((0, -.092, 1.684), (.2, .04, .062), br, 'Head', taper=.98)
    k.ell((0, .012, 1.705), (.093, .105, .084), P['hair'], 'Head', seg=10, nr=5, top=.62)
    k.box((0, -.012, 1.766), (.06, .12, .035), P['hair'], 'Head', rot=(-10, 0, 0))

def zero(k, P):
    G, br = P['glow'], P['brass']
    cracks = [((0, -.123, 1.45), (0, -.13, 1.12), .018), ((0, -.13, 1.36), (.1, -.115, 1.4), .012), ((0, -.13, 1.3), (-.09, -.12, 1.34), .012),
              ((.02, -.13, 1.22), (.1, -.115, 1.18), .01), ((0, -.13, 1.2), (-.08, -.12, 1.16), .01), ((.1, -.115, 1.43), (.17, -.07, 1.47), .01)]
    for a, b, w in cracks: k.bar(a, b, w, .012, G, 'Spine2' if a[2] > 1.24 else 'Spine1', glow=True)
    k.bar((-.16, .0, 1.5), (-.19, .0, 1.4), .014, .012, G, 'Spine2', glow=True)
    for s in (1, -1):
        sd = 'Left' if s == 1 else 'Right'
        k.bar((s * .3, -.052, 1.32), (s * .35, -.052, 1.2), .012, .012, G, sd + 'Arm', glow=True)
        k.bar((s * .33, .05, 1.35), (s * .38, .04, 1.24), .012, .012, G, sd + 'Arm', glow=True)
        k.ell((s * .17, 0, .84), (.05, .08, .08), P['belt'], 'Hips', seg=8, nr=4)  # thigh pouches
        k.bar((s * .1, -.085, .8), (s * .1, -.085, .66), .05, .016, P['belt'], sd + 'UpLeg')
        k.bar((s * H, -.078, .56), (s * H, -.078, .44), .012, .012, G, sd + 'Leg', glow=True)  # cracks through the trousers
        k.tube((s * H, 0, .34), (s * H, 0, .2), .075, .068, P['boot2'], sd + 'Leg', sy=1.08)  # boot shin guard
    # diagonal harness strap + brass buckle plate, back plate, glowing neck/head cracks
    k.bar((.17, -.1, 1.46), (-.1, -.125, 1.1), .045, .016, P['belt'], 'Spine2')
    k.box((.075, -.125, 1.32), (.07, .02, .08), br, 'Spine2', rot=(0, 0, -20))
    k.bar((-.17, .09, 1.46), (.1, .125, 1.1), .045, .016, P['belt'], 'Spine2')
    k.box((0, .125, 1.3), (.2, .05, .2), br, 'Spine2')
    k.bar((0, .098, 1.73), (0, .102, 1.6), .012, .012, G, 'Head', glow=True)
    k.bar((.03, -.098, 1.73), (.045, -.102, 1.66), .01, .01, G, 'Head', glow=True)
    k.bar((0, .02, 1.56), (0, .05, 1.47), .014, .012, G, 'Neck', glow=True)
    for i in range(5): k.box(((i - 2) * .07, -.07, .905), (.04, .06, .06), P['pants'], 'Hips', rot=(0, 0, (i % 2) * 20 - 10))  # ragged hem

# ---------------------------------------------------------------- palettes
def pal(**kw):
    base = dict(skin=0xc08a68, hair=0x1c1612, hair2=0x1c1612, pants=0x26282c, boot=0x30261e, boot2=0x6a4a2e, sole=0x14110e, kp=0x383b40, top=0x26262b,
                sleeve=0x26262b, sleeve2=0x26262b, belt=0x6a4a2e, buckle=0xb89352, gaunt_c=0xb89352, eye=0x15100c, glow=0xff7a2a, brass=0xb89352)
    base.update(kw); return {k: (lin(v) if isinstance(v, int) else v) for k, v in base.items()}
def GL(r, g, b): return (r, g, b)  # glow colours are linear 0..1; the game multiplies them (HDR)

CHARS = {
    'kael': (pal(skin=0xc58f6c, hair=0x1c1612, top=0x28282d, sleeve=0x28282d, sleeve2=0x4a4036, boot=0x2e241c, boot2=0xb89352, kp=0x35373c,
                 cream=0xe8dcc0, trim2=0xff7a2a, glow=GL(1.0, .3, .04), gaunt_c=0x8a6c3a, bare_fore=True, glove=0x30261e, buckle=0xb89352), kael),
    'sable': (pal(skin=0xb07a58, hair=0x1b1a1f, hair2=0x24252c, top=0x1c2536, sleeve=0x1c2536, sleeve2=0x1c2536, pants=0x1a2030, boot=0x20232b, boot2=0x4a4128,
                  sole=0x2a4aa0, kp=0x2e333c, belt=0x4a4128, strap=0x4a4128, scarf=0x2b3558, pad=0x3a6ac0, brass=0xb89352, gaunt_c=0xb89352, glow=GL(.14, .4, 1.0), glove=0x15161a), sable),
    'oren': (pal(skin=0xc49a7c, hair=0xe4e7ec, top=0x263040, sleeve=0xc9d3de, sleeve2=0x2e3a4c, pants=0x1e2634, boot=0x2c3440, boot2=0x8896a8, kp=0x4a5568,
                 coat=0xcfd8e2, navy=0x2a3a54, silver=0x98a6b6, strap=0x5a4630, belt=0x5a4630, buckle=0xb89352, gaunt_c=0x6e7f94, glow=GL(.3, .65, 1.0), bulk=1.1, shx=1.06, glove=0x22262e), oren),
    'nadia': (pal(skin=0x8a5a3e, hair=0x2d2118, top=0x4fc9a8, sleeve=0x4fc9a8, sleeve2=0x8a5a3e, bare_up=True, bare_fore=True, pants=0x23274a, boot=0xd9d0b8, boot2=0x6a4a2e, sole=0x4a3624, kp=0xb89352,
                 tabard=0x4fc9a8, corset=0x7a5a3a, cream=0xe8dcc0, belt=0x7a5a3a, buckle=0xb89352, gaunt_c=0xb89352, glow=GL(.1, 1.0, .75), glove=0x232744), nadia),
    'wren': (pal(skin=0xb98866, hair=0x5a3a24, top=0x1d2230, sleeve=0x1d2230, sleeve2=0x1d2230, pants=0x1d2230, boot=0x3a2e24, boot2=0xcfc4a6, kp=0xcfc4a6,
                 plate=0xd2c8aa, brass=0xb8924a, strap=0x4a3a2a, belt=0x4a3a2a, buckle=0x8a8f98, gaunt_c=0xb8924a, glow=GL(1.0, .72, .12), cyan=GL(.2, .85, 1.0), glove=0x4a3a2a, bulk=1.06, shx=1.05, eyes_glow=False, eye=0x15100c), wren),
    'elite_kael': (pal(skin=0xc58f6c, hair=0xd8b04a, top=0xb98f2e, sleeve=0xb98f2e, sleeve2=0x4a3a1c, pants=0x3a2f1f, boot=0x4a3318, boot2=0xe0b84a, kp=0x6a5226,
                       cream=0xf6ecc8, trim2=0xffd060, glow=GL(1.0, .75, .18), gaunt_c=0xe0b84a, bare_fore=True, glove=0x3a2f1f, belt=0x7a5a22, buckle=0xfff0b0, brass=0xe0b84a), lambda k, P: kael(k, P, True)),
    'revenant_sable': (pal(skin=0xb07a58, hair=0x16141c, hair2=0x1e1b28, top=0x2a2736, sleeve=0x2a2736, sleeve2=0x2a2736, bare_up=True, pants=0x25222f, boot=0x1c1b22, boot2=0x8a6f3f,
                           sole=0x15141a, kp=0x35304a, belt=0x4a4128, strap=0x4a4128, scarf=0x2c2a40, pad=0x8a6f3f, brass=0x8a6f3f, gaunt_c=0x8a6f3f, glow=GL(.55, .25, 1.0), fringe=GL(.55, .25, 1.0), glove=0x15141a), lambda k, P: sable(k, P, True)),
    'patient_zero': (pal(skin=0x7a746f, hair=0x7a746f, bald=True, top=0x7a746f, sleeve=0x7a746f, sleeve2=0x7a746f, bare_up=True, bare_fore=True, pants=0x2e2f2a, boot=0x3a2c20, boot2=0x5a4630, kp=0x8a7a56,
                         belt=0x5a4630, buckle=0xb89352, brass=0xa08040, gaunt_c=0x1c1b1a, glow=GL(1.0, .55, .06), glove=0x7a746f, bulk=1.12, shx=1.04), zero),
}

# ---------------------------------------------------------------- build + export
def make(cid):
    P, extra = CHARS[cid]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    k = build(P, extra); bm = k.bm; bm.verts.index_update()
    tris = sum(len(f.verts) - 2 for f in bm.faces)
    me = bpy.data.meshes.new(cid); bm.to_mesh(me)
    ca = me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
    for i, c in enumerate(k.col): ca.data[i].color = (c[0], c[1], c[2], 1.0)
    for name, glow in (('MAT_BODY', False), ('MAT_GLOW', True)):
        m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; bsdf = nt.nodes['Principled BSDF']
        a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'Col'; a.attribute_type = 'GEOMETRY'
        vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
        nt.links.new(vc.outputs['Color'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = 0.6 if not glow else 1.0
        bsdf.inputs['Metallic'].default_value = 0.12 if not glow else 0.0; me.materials.append(m)
    ob = bpy.data.objects.new(cid, me); bpy.context.scene.collection.objects.link(ob)
    arm = bpy.data.armatures.new('Armature'); ao = bpy.data.objects.new('Armature', arm); bpy.context.scene.collection.objects.link(ao)
    bpy.context.view_layer.objects.active = ao; bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for n, par, h, t in BONES:
        b = arm.edit_bones.new(n); b.head, b.tail = V(h), V(t); eb[n] = b
        if par: b.parent = eb[par]
    bpy.ops.object.mode_set(mode='OBJECT')
    for n in BONE_NAMES: ob.vertex_groups.new(name=n)
    # vertex groups were created after the mesh; weights live in the deform layer already (same order)
    ob.parent = ao; md = ob.modifiers.new('Armature', 'ARMATURE'); md.object = ao
    me.update()
    zs = [v.co.z for v in me.vertices]
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); ao.select_set(True)
    os.makedirs(OUT, exist_ok=True); path = os.path.join(OUT, cid + '.glb')
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_skins=True, export_animations=False,
              export_texcoords=False, export_cameras=False, export_lights=False)
    try: bpy.ops.export_scene.gltf(export_vertex_color='MATERIAL', **kw)
    except TypeError: bpy.ops.export_scene.gltf(**kw)
    return path, tris, max(zs), len(me.vertices)

if __name__ == '__main__':
    out = {}; total = 0
    for cid in CHARS:
        path, tris, top, nv = make(cid); sz = os.path.getsize(path)
        print(f'{cid:15s} tris {tris:5d} verts {nv:5d} height {top:.3f} m  glb {sz // 1024} KB'); total += sz
        out[cid] = base64.b64encode(gzip.compress(open(path, 'rb').read(), 9)).decode()
    d = os.path.join(ROOT, 'src', 'player', 'glb'); os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, 'characters.js'), 'w') as f:
        f.write('// generated by tools/blender/characters.py (gzip + base64 .glb per avatar); do not edit\nexport const CHAR_GLB = ' + json.dumps(out) + ';\n')
    print('glb total', total // 1024, 'KB; characters.js', os.path.getsize(os.path.join(d, 'characters.js')) // 1024, 'KB')
