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

def collision_boxes():
    """[(x0,y0,z0,x1,y1,z1,kind)] for the server map. Floor 'low', bridges 'step', walls 'wall'."""
    out = []
    ap = A + WT; n = int(round(2 * ap / STRIP))
    for k in range(n):
        z0 = -ap + k * STRIP; z1 = z0 + STRIP; zf = max(abs(z0), abs(z1)); zn = min(abs(z0), abs(z1))
        alc = zf <= ALC_HW + 1e-6
        wo = min(ap, math.sqrt(2) * ap - zn)       # outer face of the wall at this strip (generous)
        if zf > A + 1e-6:                          # north / south wall zone: solid slab
            out.append((-wo, BOT, z0, wo, WH, z1, 'wall')); continue
        wi = min(A, DIAG - zf)                     # walkable half-width (never past the visual wall)
        hh = math.sqrt(CH_R ** 2 - zn ** 2) if zn < CH_R else 0.0   # chasm half-width (floor never over the hole)
        xe = ALC_X1 if alc else wi                 # alcove strips run the floor out to the alcove
        if hh:
            out.append((-xe, BOT, z0, -hh, 0, z1, 'low')); out.append((hh, BOT, z0, xe, 0, z1, 'low'))
        else:
            out.append((-xe, BOT, z0, xe, 0, z1, 'low'))
        if not alc:   # east / west / diagonal wall behind the floor
            out.append((-wo, BOT, z0, -wi, WH, z1, 'wall')); out.append((wi, BOT, z0, wo, WH, z1, 'wall'))
    for i in range(-14, 14):                       # duel pit
        z0 = i * 1.1; zf = max(abs(z0), abs(z0 + 1.1))
        if zf >= DISC_R: continue
        h = math.sqrt(DISC_R ** 2 - zf ** 2)
        out.append((-h, BOT, z0, h, 0, z0 + 1.1, 'low'))
    bl, br = 7.6, 15.4                            # four bridges (decks 1 m thick)
    out.append((bl, -1, -BW / 2, br, 0, BW / 2, 'step')); out.append((-br, -1, -BW / 2, -bl, 0, BW / 2, 'step'))
    out.append((-BW / 2, -1, bl, BW / 2, 0, br, 'step')); out.append((-BW / 2, -1, -br, BW / 2, 0, -bl, 'step'))
    # alcove: side walls, end wall (both ends)
    for s in (-1, 1):
        xa, xb = sorted((s * A, s * (ALC_X1 + ALC_WT)))
        out.append((xa, BOT, ALC_HW, xb, ALC_H, ALC_HW + ALC_WT, 'wall')); out.append((xa, BOT, -ALC_HW - ALC_WT, xb, ALC_H, -ALC_HW, 'wall'))
        xa, xb = sorted((s * ALC_X1, s * (ALC_X1 + ALC_WT)))
        out.append((xa, BOT, -ALC_HW - ALC_WT, xb, ALC_H, ALC_HW + ALC_WT, 'wall'))
    for a in (0, 1):                               # bridge railings (both sides of all four bridges), real collision
        for sg in (-1, 1):
            n0, n1 = sorted((sg * (BW / 2 - 0.35), sg * BW / 2))
            for su in (-1, 1):
                u0, u1 = sorted((su * RAIL_U0, su * RAIL_U1))
                out.append((u0, 0, n0, u1, RAIL_H, n1, 'cover') if a == 0 else (n0, 0, u0, n1, RAIL_H, u1, 'cover'))
    for sx, sz in STEPS:                           # stepping stones: solid from the lava up to floor level, jump onto them from a bridge, the pit or the lip
        out.append((sx - STEP_H, BOT, sz - STEP_H, sx + STEP_H, 0, sz + STEP_H, 'low'))
    # spawn screens (no spawn-to-spawn sight) and ring pillars
    out.append((-21.0, 0, -3.5, -20.0, 3.2, 3.5, 'cover')); out.append((20.0, 0, -3.5, 21.0, 3.2, 3.5, 'cover'))
    for sx, sz in ((14.5, 14.5), (14.5, -14.5), (-14.5, 14.5), (-14.5, -14.5)):
        out.append((sx - 0.8, 0, sz - 0.8, sx + 0.8, 3.4, sz + 0.8, 'pillar'))
    return [tuple(round(v, 3) if not isinstance(v, str) else v for v in b) for b in out]

SPAWNS_A = [(-28, 0), (-28, 2.4), (-28, -2.4), (-26.2, 1.2), (-26.2, -1.2)]   # inside the alcove: behind the spawn screen, in front of the portal
LIGHTS = [(0, -2.5, 0, 0xff6a20, 26, 30, False), (0, 7, 0, 0xffd0a0, 16, 26, False), (-14, 6, 14, 0xffc890, 16, 24, True), (14, 6, 14, 0xffc890, 16, 24, True)]
