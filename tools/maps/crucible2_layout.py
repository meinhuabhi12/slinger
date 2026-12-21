"""Layout of The Crucible (Lava) (crucible2): the one source for the collision boxes (tools/maps/gen.py) and the Blender model
(tools/blender/crucible2.py), so what you see is what you hit. Metres, y up, origin at the centre of the duel pit.
Octagon arena (flat-to-flat 44 m) with a round lava chasm, a raised duel pit, four bridges and a spawn alcove at each end."""
import math

A = 22.0          # octagon apothem (inner face of the walls)
WT = 2.2          # wall thickness
WH = 16.0         # wall height
CH_R = 15.0       # chasm radius (floor ends here)
DISC_R = 8.2      # duel pit radius
BW = 4.6          # bridge width
BOT = -6.0        # lava surface
LAVA_KILL = -4.5
ALC_X0, ALC_X1, ALC_HW, ALC_WT, ALC_H = 22.0, 30.0, 4.4, 1.2, 9.0   # spawn alcove (x from, x to, half width, wall thickness, wall height)
STRIP = 1.1
RAIL_H, RAIL_U0, RAIL_U1 = 0.95, 8.6, 14.9   # bridge railings: solid, 0.95 m (a jump clears them), along the bridge from u0 to u1
STEP_R, STEP_H = 11.0, 1.2        # stepping-stone platforms in the lava (centre radius, half size): flush with the floor, 0.7 m from a bridge, 1.3 m from the pit
STEPS = [(STEP_R * math.cos(math.radians(22.5 + 45 * k)), STEP_R * math.sin(math.radians(22.5 + 45 * k))) for k in range(8)]
DIAG = A * math.sqrt(2)     # |x| + |z| <= DIAG on the diagonal faces
SIZE = (62, 50)
SCREEN_HW = 2.9     # spawn screen half width (a 1.5 m gap each side of it inside the 8.8 m alcove)
BRAZIERS = [(-3.2, -19.5, 1.0), (3.2, -19.5, 1.0), (-3.2, 19.5, 1.0), (3.2, 19.5, 1.0)] + [(sg * 5.0, sz * (A - 1.6), 1.7) for sg in (-1, 1) for sz in (-1, 1)]   # (x, z, height): beside the bridges and flanking the gates
SCREENS = [(-21.0, -20.0), (20.0, 21.0)]    # spawn screens (x range), 3.2 m high, SCREEN_HW half width

G = 0.25            # collision grid: floors and walls are tiled from 0.25 m cells (centre rule), so the boxes follow the model within ~0.15 m
RAIL_R0, RAIL_R1 = CH_R + 0.35, CH_R + 0.65   # chasm-lip railing ring (solid, RAIL_H high), open at the four bridge mouths
RAIL_NS = 48                                   # visual segments (7.5 deg each); the two segments either side of a bridge axis are left out
RAIL_GAP = math.radians(7.5)                   # so the mouth is +-7.5 deg: about 2 m each side, as wide as the bridge between its rails
AP = A + WT
GATE_D, GATE_HW = 0.55, 3.0                    # the carved gate on the north / south walls stands this far into the room (solid)
PORTAL_ZS = (2.1, 3.1)                         # portal frame pillars (z range, solid), 0.9 m deep

def in_walk(x, z):
    """the walkable outline: octagon (flat-to-flat 2*A) plus the two spawn alcoves"""
    return (abs(x) <= A and abs(z) <= A and abs(x) + abs(z) <= DIAG) or (A < abs(x) <= ALC_X1 and abs(z) <= ALC_HW)
def in_shell(x, z):
    """the wall's outer outline"""
    return abs(x) <= AP and abs(z) <= AP and abs(x) + abs(z) <= DIAG + WT * math.sqrt(2)
def cell_class(x, z):
    r = math.hypot(x, z)
    if in_walk(x, z): return 'floor' if (r <= DISC_R or r >= CH_R) else None
    return 'wall' if in_shell(x, z) else None
def tile(cls, y0, y1, kind):
    """merge the cells of one class into boxes: runs along x, stacked while the run is identical"""
    hx, hz = math.ceil((ALC_X1 + WT) / G), math.ceil(AP / G); nx, nz = 2 * hx, 2 * hz; x0, z0 = -hx * G, -hz * G   # symmetric grid
    out, active = [], {}
    for j in range(nz + 1):
        runs, i = [], 0
        while j < nz and i < nx:
            if cell_class(x0 + (i + 0.5) * G, z0 + (j + 0.5) * G) == cls:
                k = i
                while k < nx and cell_class(x0 + (k + 0.5) * G, z0 + (j + 0.5) * G) == cls: k += 1
                runs.append((i, k)); i = k
            else: i += 1
        nxt = {}
        for r in runs:
            if r in active: nxt[r] = active.pop(r)
            else: nxt[r] = j
        for r, j0 in active.items(): out.append((x0 + r[0] * G, y0, z0 + j0 * G, x0 + r[1] * G, y1, z0 + j * G, kind))
        active = nxt
    return out

def collision_boxes():
    """[(x0,y0,z0,x1,y1,z1,kind)] for the server map and the client. Everything solid in the model is here and nothing else is.
    Floor 'low', bridges 'step', walls 'wall', railings / screens 'cover'."""
    out = tile('floor', BOT, 0, 'low') + tile('wall', BOT, WH, 'wall')
    for s in (-1, 1):                              # alcoves: side walls and the end wall (9 m high)
        xa, xb = sorted((s * A, s * (ALC_X1 + ALC_WT)))
        out.append((xa, BOT, ALC_HW, xb, ALC_H, ALC_HW + ALC_WT, 'wall')); out.append((xa, BOT, -ALC_HW - ALC_WT, xb, ALC_H, -ALC_HW, 'wall'))
        xa, xb = sorted((s * ALC_X1, s * (ALC_X1 + ALC_WT)))
        out.append((xa, BOT, -ALC_HW - ALC_WT, xb, ALC_H, ALC_HW + ALC_WT, 'wall'))
        for sz in (-1, 1):                         # portal frame pillars
            za, zb = sorted((sz * PORTAL_ZS[0], sz * PORTAL_ZS[1])); xa, xb = sorted((s * ALC_X1, s * (ALC_X1 - 0.9)))
            out.append((xa, 0, za, xb, 6.2, zb, 'wall'))
        xa, xb = sorted((s * ALC_X1, s * (ALC_X1 - 0.5)))   # the portal door itself is solid: the glowing arch can't be walked into
        out.append((xa, 0, -PORTAL_ZS[0], xb, 6.2, PORTAL_ZS[0], 'wall'))
        zs = s * (A - GATE_D)                      # carved gate, north and south
        za, zb = sorted((s * A, zs)); out.append((-GATE_HW, 0, za, GATE_HW, 14.7, zb, 'wall'))
    bl, br = 7.6, 15.4                            # four bridges (decks 1 m thick)
    out.append((bl, -1, -BW / 2, br, 0, BW / 2, 'step')); out.append((-br, -1, -BW / 2, -bl, 0, BW / 2, 'step'))
    out.append((-BW / 2, -1, bl, BW / 2, 0, br, 'step')); out.append((-BW / 2, -1, -br, BW / 2, 0, -bl, 'step'))
    for a in (0, 1):                               # bridge railings (both sides of all four bridges)
        for sg in (-1, 1):
            n0, n1 = sorted((sg * (BW / 2 - 0.35), sg * BW / 2))
            for su in (-1, 1):
                u0, u1 = sorted((su * RAIL_U0, su * RAIL_U1))
                out.append((u0, 0, n0, u1, RAIL_H, n1, 'cover') if a == 0 else (n0, 0, u0, n1, RAIL_H, u1, 'cover'))
    lat = RAIL_R0 * math.sin(RAIL_GAP)             # chasm-lip railing: rows where the ring is flat in x, columns where it is flat in z
    s = 0.3; lim = RAIL_R1 * math.sqrt(0.5)
    for k in range(int(lim / s) + 1):
        lo, hi = k * s, min((k + 1) * s, lim)
        if hi <= lat - 0.01: continue
        lo = max(lo, lat)
        for (fx, fz) in ((1, 1), (1, -1), (-1, 1), (-1, -1)):
            xi = math.sqrt(max(0.0, RAIL_R0 ** 2 - hi ** 2)); xo = math.sqrt(RAIL_R1 ** 2 - lo ** 2)
            xa, xb = sorted((fx * xi, fx * xo)); za, zb = sorted((fz * lo, fz * hi))
            out.append((xa, 0, za, xb, RAIL_H, zb, 'cover'))                      # row piece (|z| <= 0.707 R)
            xa, xb = sorted((fx * lo, fx * hi)); za, zb = sorted((fz * xi, fz * xo))
            out.append((xa, 0, za, xb, RAIL_H, zb, 'cover'))                      # column piece (|x| <= 0.707 R)
    for sx, sz in STEPS:                           # stepping stones: solid from the lava up to floor level, jump onto them from a bridge, the pit or the lip
        out.append((sx - STEP_H, BOT, sz - STEP_H, sx + STEP_H, 0, sz + STEP_H, 'low'))
    for bx, bz, bh in BRAZIERS:                    # iron brazier stands (0.48 m radius, so a 1 m square): solid
        out.append((bx - 0.5, 0, bz - 0.5, bx + 0.5, bh, bz + 0.5, 'cover'))
    # spawn screens (no spawn-to-spawn sight) and ring pillars
    for xa, xb in SCREENS: out.append((xa, 0, -SCREEN_HW, xb, 3.2, SCREEN_HW, 'cover'))
    for sx, sz in ((14.5, 14.5), (14.5, -14.5), (-14.5, 14.5), (-14.5, -14.5)):
        out.append((sx - 0.8, 0, sz - 0.8, sx + 0.8, 3.4, sz + 0.8, 'pillar'))
    return [tuple(round(v, 3) if not isinstance(v, str) else v for v in b) for b in out]

SPAWNS_A = [(-28, 0), (-28, 2.4), (-28, -2.4), (-26.2, 1.2), (-26.2, -1.2)]   # inside the alcove: behind the spawn screen, in front of the portal
# lights: (x, y, z, colour, intensity, range, mirror). Real warm point lights at the braziers (they light the brick; the flame mesh itself is a dim,
# small emissive, so it no longer blooms into a white blob), a warm fill over the pit and a lava glow
LIGHTS = [(0, -2.5, 0, 0xff6a20, 26, 30, False), (0, 7, 0, 0xffd0a0, 12, 26, False), (-14, 6, 14, 0xffc890, 12, 24, True), (14, 6, 14, 0xffc890, 12, 24, True),
          (-3.2, 2.6, -19.5, 0xff9a4a, 9, 13, True), (3.2, 2.6, -19.5, 0xff9a4a, 9, 13, True),
          (-5.0, 3.0, -20.4, 0xff9a4a, 9, 13, True), (5.0, 3.0, -20.4, 0xff9a4a, 9, 13, True)]
