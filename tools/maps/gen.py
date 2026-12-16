#!/usr/bin/env python3
"""Generate the PvP maps (server/maps/*.json). Every map is point-symmetric about the origin: team A spawns on -x,
team B on +x, and each box listed with mirror=True also gets its (x, z) -> (-x, -z) copy, so both sides are fair.
Run: python3 tools/maps/gen.py  (then python3 tools/maps/check.py)"""
import json, math, os
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'server', 'maps')
YA, YB = -1.5708, 1.5708

def ray_box(o, d, b, maxT):
    t0, t1 = 0, maxT
    for i in range(3):
        lo, hi = b[i], b[i + 3]
        if abs(d[i]) < 1e-9:
            if o[i] < lo or o[i] > hi: return None
            continue
        a, c = (lo - o[i]) / d[i], (hi - o[i]) / d[i]
        if a > c: a, c = c, a
        t0, t1 = max(t0, a), min(t1, c)
        if t0 > t1: return None
    return t0

class Map:
    def __init__(s, mid, name, size, height, theme, modes):
        s.d = dict(id=mid, name=name, size=list(size), height=height, theme=theme, modes=modes, spawns={'A': [], 'B': []}, boxes=[], lights=[])
        W, D = size; H = height
        for b in [(-W/2-1, 0, -D/2-1, W/2+1, H, -D/2), (-W/2-1, 0, D/2, W/2+1, H, D/2+1), (-W/2-1, 0, -D/2, -W/2, H, D/2), (W/2, 0, -D/2, W/2+1, H, D/2)]:
            s.box(*b, 'wall', mirror=False)
    def box(s, x0, y0, z0, x1, y1, z1, kind, mirror=True):
        r = lambda v: round(v, 3)
        s.d['boxes'].append([r(x0), r(y0), r(z0), r(x1), r(y1), r(z1), kind])
        if mirror: s.d['boxes'].append([r(-x1), r(y0), r(-z1), r(-x0), r(y1), r(-z0), kind])
    def stairs(s, x0, z0, z1, to_h, run=0.6, rise=0.44, dirx=1):
        """steps climbing along +x (dirx=1) or -x from x0, spanning z0..z1, up to to_h"""
        n = math.ceil(to_h / rise)
        for i in range(n):
            h = min(to_h, rise * (i + 1))
            xa = x0 + dirx * run * i; xb = xa + dirx * run
            s.box(min(xa, xb), 0, z0, max(xa, xb), h, z1, 'step')
    def spawns(s, pts):
        for x, z in pts:
            s.d['spawns']['A'].append([x, z, YA]); s.d['spawns']['B'].append([-x, -z, YB])
    def light(s, x, y, z, color, inten, rng, mirror=True):
        s.d['lights'].append([x, y, z, color, inten, rng])
        if mirror and (x or z): s.d['lights'].append([-x, y, -z, color, inten, rng])
    def aim_spawns(s, need=18.0):
        # face each spawn down an open lane toward the enemy: the yaw nearest straight ahead (within 70 deg) whose
        # eye-level ray runs at least `need` metres before hitting anything; B mirrors A
        def free(x, z, yaw, maxT=60):
            # three parallel rays 0.3 m apart, so a spawn on a box edge doesn't count a grazing ray as a lane
            d = [-math.sin(yaw), 0, -math.cos(yaw)]; rx, rz = math.cos(yaw), -math.sin(yaw); t = maxT
            for off in (-0.3, 0, 0.3):
                o = [x + rx * off, 1.6, z + rz * off]
                for b in s.d['boxes']:
                    h = ray_box(o, d, b, t)
                    if h is not None and h < t: t = h
            return t
        for i, sp in enumerate(s.d['spawns']['A']):
            best = None
            for k in sorted(range(-14, 15), key=abs):
                yaw = YA + math.radians(5 * k)
                if free(sp[0], sp[1], yaw) >= need: best = yaw; break
            if best is None: best = max((YA + math.radians(5 * k) for k in range(-14, 15)), key=lambda y: free(sp[0], sp[1], y))
            sp[2] = round(best, 4)
        s.d['spawns']['B'] = [[-a[0], -a[1], round(a[2] + math.pi, 4)] for a in s.d['spawns']['A']]
    def save(s):
        s.aim_spawns()
        with open(os.path.join(OUT, s.d['id'] + '.json'), 'w') as f: json.dump(s.d, f, separators=(',', ':'))
        print('wrote', s.d['id'], len(s.d['boxes']), 'boxes')

# ---- 1. The Crucible (kept as shipped in 27; regenerated with lights + theme) ----
c = json.load(open(os.path.join(OUT, 'crucible.json')))
c.update(id='crucible', theme='stone', modes=['1v1', '3v3'], lights=[[-8, 5.5, -9, 0xffe0b8, 16, 16], [8, 5.5, 9, 0xffe0b8, 16, 16], [0, 5.5, 0, 0xffe0b8, 16, 16], [-15, 5.5, 9, 0xffe0b8, 16, 16], [15, 5.5, -9, 0xffe0b8, 16, 16]])
cm = Map.__new__(Map); cm.d = c; cm.save()
# (the lava Crucible, crucible2, is built in section 1b below)

# ---- 1b. The Crucible (Lava): crucible2. A square plaza with a round lava chasm cut out of it, a raised rune pit in the
# middle (r 8) and four bridges to it. Falling below lavaY is instant elimination (server/pvp.js onState); floorY is the lava
# surface, so shots into the pit don't hit an invisible floor. 1v1 only. Everything is point-symmetric.
def crucible2():
    W = D = 52; RC, RD, TOP, BOT = 17.5, 8.0, 0.0, -6.0
    m = Map('crucible2', 'The Crucible (Lava)', (W, D), 12, 'crucible', ['1v1'])
    m.d.update(void=True, lavaY=-4.5, floorY=BOT)
    n = 40; st = W / n   # plaza strips along z; each is a left and a right slab around the chasm
    rows = []
    for k in range(n):
        z0 = -D / 2 + k * st; z1 = z0 + st; zm = max(abs(z0), abs(z1))
        rows.append((z0, z1, 0.0 if zm >= RC else round(math.sqrt(RC * RC - zm * zm), 3)))
    k = 0
    while k < n:   # merge neighbouring strips that share the same hole width
        j = k
        while j + 1 < n and rows[j + 1][2] == rows[k][2]: j += 1
        z0, z1, h = rows[k][0], rows[j][1], rows[k][2]
        if h == 0: m.box(-W / 2, BOT, z0, W / 2, TOP, z1, 'low', mirror=False)
        else:
            m.box(-W / 2, BOT, z0, -h, TOP, z1, 'low', mirror=False); m.box(h, BOT, z0, W / 2, TOP, z1, 'low', mirror=False)
        k = j + 1
    for i in range(16):   # central rune pit, 1 m strips
        z0 = -RD + i; zm = z0 + 0.5; h = round(math.sqrt(RD * RD - zm * zm), 3)
        m.box(-h, BOT, z0, h, TOP, z0 + 1, 'low', mirror=False)
    bw = 2.3   # four bridges, 4.6 m wide
    m.box(RD - 0.2, -1, -bw, RC + 0.5, TOP, bw, 'step', mirror=True)           # +x (and -x)
    m.box(-bw, -1, RD - 0.2, bw, TOP, RC + 0.5, 'step', mirror=True)           # +z (and -z)
    m.box(-20, TOP, -3.5, -19, 3.2, 3.5, 'cover')                               # spawn screens: no spawn-to-spawn sight
    for sx, sz in ((15.5, 15.5), (15.5, -15.5)): m.box(sx - 0.8, TOP, sz - 0.8, sx + 0.8, 3.4, sz + 0.8, 'pillar')
    m.spawns([(-22, 0), (-22, 2.8), (-22, -2.8), (-23.4, 1.4), (-23.4, -1.4)])
    m.light(0, -2.5, 0, 0xff6a20, 26, 30, mirror=False); m.light(0, 7, 0, 0xffd0a0, 16, 26, mirror=False)
    m.light(-14, 6, 14, 0xffc890, 16, 24); m.light(14, 6, 14, 0xffc890, 16, 24)
    m.save()
crucible2()

# ---- 2. The Vault: Lab 7's white vault. Two flanking corridors with a centre doorway, an open mid hall with a
# raised platform per side and a core in the middle. 3v3 / 5v5.
v = Map('vault', 'The Vault', (52, 32), 6, 'lab', ['3v3', '5v5'])
v.box(-18, 0, -5, -17, 3, 5, 'cover')                     # spawn screen (no spawn-to-spawn sight)
v.box(-12, 0, 7, -2, 3.4, 8, 'wall'); v.box(2, 0, 7, 12, 3.4, 8, 'wall')    # north corridor wall (mirror = south), centre doorway
v.box(-9, 0, -3, -5, 1.76, 1, 'platform'); v.stairs(-11.4, -3, -1.5, 1.76, dirx=1)   # raised platform + stairs from the A side
v.box(-1.5, 0, -1.5, 1.5, 3, 1.5, 'pillar', mirror=False)  # the core
v.box(-4, 0, 3.5, -2.5, 1.1, 5, 'low')
v.box(-8, 0, 10, -6.5, 1.4, 11.5, 'crate'); v.box(4, 0, 12.5, 5.5, 1.4, 14, 'crate')
v.box(-14, 0, -1, -13, 1.2, 2.5, 'low')
v.box(-20, 0, 9.5, -17.5, 2.4, 11, 'crate')
v.spawns([(-22, 0), (-22, -3), (-22, 3), (-24, -1.5), (-24, 1.5)])
v.light(-12, 5.2, 0, 0xdff4ff, 18, 18); v.light(0, 5.2, 11, 0xdff4ff, 16, 16); v.light(-6, 5.2, -11, 0xdff4ff, 16, 16); v.light(0, 5.5, 0, 0x7ad0ff, 14, 14, mirror=False)
v.save()

# ---- 3. The Foundry: hot iron works. A Z-shaped divider makes two long flanks, forges break sightlines, and a
# catwalk over the middle gives height to whoever takes it. 3v3 / 5v5.
f = Map('foundry', 'The Foundry', (48, 30), 7, 'forge', ['3v3', '5v5'])
f.box(-19, 0, -4, -18, 2.6, 4, 'cover')                   # spawn screen
f.box(-14, 0, 3, -4, 4, 4, 'wall'); f.box(-4, 0, 4, -3, 4, 10, 'wall')       # Z divider (mirror makes the other half)
f.box(-3, 0, -1.5, 3, 2.2, 1.5, 'platform', mirror=False)                    # catwalk
f.stairs(-6.08, 0, 1.5, 2.2, dirx=1)                                          # west stairs (mirror: east)
f.box(-10, 0, -7, -8, 5, -5, 'pillar')                    # forges
f.box(-15, 0, -2, -13.5, 1.1, 0, 'low')
f.box(-8, 0, 11, -6.5, 1.4, 12.5, 'crate'); f.box(-12, 0, -12, -10.5, 1.4, -10.5, 'crate')
f.box(6, 0, 6, 7.5, 1.1, 8, 'low')
f.spawns([(-21, 0), (-21, -3), (-21, 3), (-22.5, -1.5), (-22.5, 1.5)])
f.light(-9, 3, -6, 0xff8040, 22, 12); f.light(-12, 6, 8, 0xffc890, 16, 16); f.light(0, 6.2, 0, 0xffc890, 14, 14, mirror=False); f.light(-16, 6, -8, 0xffc890, 14, 14)
f.save()

# ---- 4. The Cistern: a flooded square undercroft. Corner rooms with doorways, a ring of pillars round the centre.
# Small and close: 1v1 / 3v3.
s = Map('cistern', 'The Cistern', (36, 36), 6, 'cistern', ['1v1', '3v3'])
s.box(-13, 0, -3.5, -12, 2.6, -1.1, 'cover'); s.box(-13, 0, 1.1, -12, 2.6, 3.5, 'cover')   # spawn screen with a centre gap (the axis pillars still block spawn-to-spawn sight)
# NW corner room (mirror = SE): east wall with a doorway, south wall with a doorway
s.box(-10, 0, 10, -9, 3.4, 12, 'wall'); s.box(-10, 0, 14.5, -9, 3.4, 18, 'wall')
s.box(-18, 0, 9, -15, 3.4, 10, 'wall'); s.box(-12.5, 0, 9, -9, 3.4, 10, 'wall')
# NE corner room (mirror = SW)
s.box(9, 0, 10, 10, 3.4, 12, 'wall'); s.box(9, 0, 14.5, 10, 3.4, 18, 'wall')
s.box(15, 0, 9, 18, 3.4, 10, 'wall'); s.box(9, 0, 9, 12.5, 3.4, 10, 'wall')
for a in (0, 60, 120):                                     # 6 pillars round the centre (3 + mirrors)
    x, z = 5 * math.cos(math.radians(a)), 5 * math.sin(math.radians(a))
    s.box(x - 0.6, 0, z - 0.6, x + 0.6, 4, z + 0.6, 'pillar')
s.box(-0.6, 0, -2, 0.6, 1.1, 2, 'low', mirror=False)
s.box(-15, 0, 13, -13.5, 1.4, 14.5, 'crate'); s.box(13.5, 0, 13, 15, 1.4, 14.5, 'crate')
s.box(-8, 0, -6, -6.5, 1.2, -4.5, 'low')
s.spawns([(-15, 0), (-15, -2.5), (-15, 2.5), (-16.5, -1.2), (-16.5, 1.2)])
s.light(-13, 4.8, 13, 0xb0e8d8, 20, 16); s.light(13, 4.8, 13, 0xb0e8d8, 20, 16); s.light(0, 5.2, 0, 0xd8f4ff, 22, 18, mirror=False); s.light(-8, 5, 0, 0xffe0b8, 18, 16)
s.light(-15.5, 4.6, 0, 0xffe8c8, 18, 14); s.light(-6, 5, -10, 0xc8f0e8, 16, 15)  # spawn + lane lights so depth reads (#36)
s.save()

# ---- 5-7. NINJA's Forge map pack (uploads/forge-map-pack, map-data.json -> tools/maps/forge-pack.json) ----
# Built as long PvE trials (66 x 86, start at +z). For PvP: keep the start half (z >= 0) up to `L` metres, turn it so
# the long axis runs along x (team A at -x), and point-mirror it, so the map is fair. Decor and look (palette, shapes,
# lamps) are kept as `props` for the client; solid pieces become server boxes ('ghost' = collides, drawn by its prop;
# cylinders become an 0.8 x diameter square). Props: [g, mat, x, z, y, w, d, h, rot, kind(0 box,1 cyl,2 cone,3 rock), solid].
def forge(src, mid, L, modes, spawn_x=None):
    W, D = 2 * L, 66
    s = Map(mid, src['title'], (W, D), 7, 'forgepack', modes)
    s.d.update(place=src['place'], palette=src['palette'], sky=src['sky'], props=[])
    r = lambda v: round(v, 2)
    def keep(x, z): return (0.01 < z <= L) or (abs(z) <= 0.01 and x >= 0)
    for g, k, x, z, y, w, d, h, a, kind, solid in src['props']:
        if w >= 60 or d >= 60: continue            # the old full-length ground and outer shell: Map draws its own
        if not keep(x, z): continue
        X, Z, ry = -z, x, -a - math.pi / 2
        if abs(X) + d / 2 > L + 0.5 or abs(Z) + w / 2 > D / 2 + 0.5: continue
        for sx in (1, -1):
            if sx < 0 and abs(X) < 1e-6 and abs(Z) < 1e-6: continue
            s.d['props'].append([kind, k, r(sx * X), r(y), r(sx * Z), r(w), r(h), r(d), round(ry + (math.pi if sx < 0 else 0), 3)])
        if solid:
            y0, y1 = max(0, y - h / 2), y + h / 2
            if kind == 0:
                c, sn = abs(math.cos(ry)), abs(math.sin(ry))
                ex, ez = (w * c + d * sn) / 2, (w * sn + d * c) / 2   # AABB of the turned box
            else:
                ex = ez = w * 0.4
            if y1 > 0.3: s.box(X - ex, y0, Z - ez, X + ex, y1, Z + ez, 'ghost')
    for lx, lz, ly in src['lamps']:
        if keep(lx, lz): s.light(-lz, ly + 0.2, lx, src['palette']['glow'], 12, 12)
    # five spawns near the A end, first free spots (0.9 m clear of every box) on a little grid
    sx0 = -(L - 3.5) if spawn_x is None else spawn_x
    def clear(px, pz):
        return all(not (b[0] - 0.9 < px < b[3] + 0.9 and b[2] - 0.9 < pz < b[5] + 0.9 and b[4] > 0.4) for b in s.d['boxes'][4:])
    pts = []
    for dx in (0, 1.6, -1.6, 3.2):
        for dz in (0, -2.6, 2.6, -5.2, 5.2, -7.8, 7.8, -10.4, 10.4):
            if len(pts) < 5 and clear(sx0 + dx, dz): pts.append((round(sx0 + dx, 2), dz))
    s.spawns(pts)
    # spawn screen 5 m ahead of the spawns: no spawn-to-spawn sight, lanes open round both ends
    s.box(sx0 + 5.0, 0, -7.5, sx0 + 6.0, 3.2, 7.5, 'cover')
    s.save()

FP = {m['id']: m for m in json.load(open(os.path.join(os.path.dirname(__file__), 'forge-pack.json')))}
forge(FP['cinderworks'], 'cinderworks', 32, ['3v3', '5v5'])
forge(FP['glasswater'], 'glasswater', 32, ['3v3', '5v5'])
forge(FP['rime-signal'], 'rime', 28, ['1v1', '3v3'])
