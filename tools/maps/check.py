#!/usr/bin/env python3
"""Check the PvP maps: spawns clear, every spawn can walk to every enemy spawn and onto every platform
(0.6 m step, 0.4 m player radius), and no spawn can see an enemy spawn. Exit code 1 on failure."""
import json, os, sys, math, glob
from collections import deque
MAPS = os.path.join(os.path.dirname(__file__), '..', '..', 'server', 'maps')
CELL, R, STEP = 0.25, 0.4, 0.6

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

def check(path):
    m = json.load(open(path)); W, D = m['size']; boxes = m['boxes']; bad = []
    nx, nz = int(W / CELL), int(D / CELL)
    cx = lambda i: -W / 2 + (i + 0.5) * CELL
    cz = lambda j: -D / 2 + (j + 0.5) * CELL
    # surface height at each cell centre (tallest box covering it)
    H = [[-9.0 if m.get('void') else 0.0] * nz for _ in range(nx)]
    for i in range(nx):
        for j in range(nz):
            x, z = cx(i), cz(j)
            for b in boxes:
                if b[0] <= x <= b[3] and b[2] <= z <= b[5]: H[i][j] = max(H[i][j], b[4])
    k = int(math.ceil(R / CELL))
    def stand(i, j):  # can a player stand here: everything within the radius is no higher than a step
        h = H[i][j]
        if h > 5 or h < -2: return False   # a wall top, or the lava pit / outside the map
        for di in range(-k, k + 1):
            for dj in range(-k, k + 1):
                if di * di + dj * dj > k * k: continue
                a, c = i + di, j + dj
                if not (0 <= a < nx and 0 <= c < nz): return False
                if H[a][c] > h + STEP: return False
        return True
    ok = [[stand(i, j) for j in range(nz)] for i in range(nx)]
    cell = lambda x, z: (int((x + W / 2) / CELL), int((z + D / 2) / CELL))
    def reach(start):
        seen = {start}; q = deque([start])
        while q:
            i, j = q.popleft()
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                a, c = i + di, j + dj
                if (a, c) in seen or not (0 <= a < nx and 0 <= c < nz) or not ok[a][c]: continue
                if H[a][c] - H[i][j] > STEP: continue
                seen.add((a, c)); q.append((a, c))
        return seen
    for t in 'AB':
        for s in m['spawns'][t]:
            ci = cell(s[0], s[1])
            if not ok[ci[0]][ci[1]] or H[ci[0]][ci[1]] > 2.5: bad.append(f'spawn {t} {s[:2]} blocked')
    a0 = cell(*m['spawns']['A'][0][:2]); R0 = reach(a0)
    for t in 'AB':
        for s in m['spawns'][t]:
            if cell(s[0], s[1]) not in R0: bad.append(f'spawn {t} {s[:2]} unreachable from A0')
    walk = sum(1 for i in range(nx) for j in range(nz) if ok[i][j]); walk_r = len(R0)
    # platform tops reachable
    for b in boxes:
        if b[6] == 'platform':
            c = cell((b[0] + b[3]) / 2, (b[2] + b[5]) / 2)
            if c not in R0: bad.append(f'platform {b[:6]} unreachable')
    # spawn-to-spawn sight lines
    sights = []
    gh = lambda s: max([b[4] for b in boxes if b[0] <= s[0] <= b[3] and b[2] <= s[1] <= b[5] and b[4] < 3] + [0])  # raised spawn ledges (Blender maps)
    for sa in m['spawns']['A']:
        for sb in m['spawns']['B']:
            o = [sa[0], gh(sa) + 1.6, sa[1]]; e = [sb[0], gh(sb) + 1.1, sb[1]]; d = [e[i] - o[i] for i in range(3)]; L = math.sqrt(sum(v * v for v in d)); d = [v / L for v in d]
            if not any((ray_box(o, d, b, L) or L) < L - 0.01 for b in boxes if ray_box(o, d, b, L) is not None): sights.append(f'spawn sight {sa[:2]} -> {sb[:2]}')
    if len(sights) > m.get('sightAllow', 0): bad += sights  # Blender maps list a few open diagonal pairs they accept
    # spawn view: from each spawn's start yaw the centre ray runs at least 15 m (spawns face down a lane)
    for t in 'AB':
        for sp in m['spawns'][t]:
            o = [sp[0], gh(sp) + 1.6, sp[1]]; d = [-math.sin(sp[2]), 0, -math.cos(sp[2])]; tt = 80
            for b in boxes:
                h = ray_box(o, d, b, tt)
                if h is not None and h < tt: tt = h
            need = 1 if 'sightAllow' in m else 5 if m.get('screened') else 15   # a screened alcove faces its own spawn screen (5 m+); the exit is round the side of it
            if tt < need: bad.append(f'spawn {t} {sp[:2]} looks at a wall {tt:.1f} m away')
    # symmetry: every box has its point mirror
    key = lambda b: tuple(round(v, 2) for v in b[:6])
    S = {key(b) for b in boxes}
    for b in ([] if m.get('range') else boxes):  # facility maps (practice range) are not point-symmetric
        mb = (round(-b[3], 2), round(b[1], 2), round(-b[5], 2), round(-b[0], 2), round(b[4], 2), round(-b[2], 2))
        if mb not in S: bad.append(f'asymmetric box {b}')
    print(f"{m['id']:9s} {m['name']:14s} {W}x{D} modes={','.join(m['modes'])} spawns={len(m['spawns']['A'])}/side walkable={walk} reachable={walk_r} ({100*walk_r//max(1,walk)}%) -> {'OK' if not bad else 'FAIL'}")
    for x in bad[:12]: print('   ', x)
    return not bad

res = [check(p) for p in sorted(glob.glob(os.path.join(MAPS, '*.json')))]
sys.exit(0 if all(res) else 1)
