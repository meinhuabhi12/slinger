#!/usr/bin/env python3
"""Turn one tools/blender/<map>.py scene into game files. Needs pip `bpy` (Blender as a module).
   python export_map.py <script> [--check]   (run from anywhere; writes into the repo)
Writes:
  server/maps/<id>.json   collision boxes (three.js axes: x, y up, z), spawns, lights, tree, size, modes
  src/levels/glb/<id>.js  visual model: glb -> gzip -> base64 (decoded with DecompressionStream)
Collision: every COL_* mesh (and COL_BARRIER_* walls) is split into loose parts. A part that is an axis-aligned box
becomes one box; anything else (stairs, ramps, octagons, rotated props) is voxelised at 0.25 m and merged into boxes.
Blender (X, Y, Z) -> game (X, Z, -Y)."""
import sys, os, json, math, gzip, base64, runpy, collections
import bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
CELL = 0.25
META = {  # id: (display name, modes, theme, open spawn sightlines allowed)
    'reliquary_bridge': ('Reliquary Bridge', ['1v1'], 'THEME', 0),
    'cryo_spire_deck': ('Cryo-Spire Deck', ['1v1'], 'THEME', 1),
    'halcyon_atrium': ('Halcyon Atrium', ['3v3'], 'THEME', 2),
    'sluiceway': ('The Sluiceway', ['3v3'], 'THEME', 0),
    'aegis_kiln': ('Aegis Kiln', ['3v3'], 'THEME', 1),
    'sanctum_concourse': ('Sanctum Concourse', ['5v5'], 'THEME', 2),
    'ossuary_spire': ('Ossuary Spire', ['5v5'], 'THEME', 0),
    'helios_relay': ('Helios Relay', ['5v5'], 'THEME', 0),
    'practice_range': ('Practice Range', [], 'THEME', 99),  # no modes: never drawn for a match, used only by the offline range
}
ASYM = {'practice_range'}  # facility maps are not point-symmetric: no mirroring of the collision boxes
r2 = lambda v: round(v * 20) / 20  # 5 cm

def parts_of(ob):
    """loose parts of an object as (bmesh in world space)"""
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    bm = bmesh.new(); bm.from_mesh(me); bm.transform(ob.matrix_world); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    seen, out = set(), []
    for v in bm.verts:
        if v.index in seen: continue
        stack, comp = [v], []
        seen.add(v.index)
        while stack:
            a = stack.pop(); comp.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen: seen.add(b.index); stack.append(b)
        out.append(comp)
    return bm, out

def part_bm(bm, comp):
    ids = {v.index for v in comp}; nb = bmesh.new(); mp = {}
    for v in comp: mp[v.index] = nb.verts.new(v.co)
    for f in bm.faces:
        if f.verts[0].index in ids: nb.faces.new([mp[v.index] for v in f.verts])
    bmesh.ops.recalc_face_normals(nb, faces=nb.faces[:])
    return nb

def to_game_box(x0, y0, z0, x1, y1, z1): return [r2(x0), r2(z0), r2(-y1), r2(x1), r2(z1), r2(-y0)]

def part_boxes(pbm, cells):
    co = [v.co for v in pbm.verts]
    lo = Vector((min(c.x for c in co), min(c.y for c in co), min(c.z for c in co)))
    hi = Vector((max(c.x for c in co), max(c.y for c in co), max(c.z for c in co)))
    vol = abs(pbm.calc_volume(signed=True)); bv = (hi.x - lo.x) * (hi.y - lo.y) * (hi.z - lo.z)
    if bv > 0 and abs(vol - bv) / bv < 0.01: return [to_game_box(lo.x, lo.y, lo.z, hi.x, hi.y, hi.z)]
    tree = BVHTree.FromBMesh(pbm)
    i0, i1 = math.floor(lo.x / CELL), math.ceil(hi.x / CELL); j0, j1 = math.floor(lo.y / CELL), math.ceil(hi.y / CELL)
    for i in range(i0, i1):
        for j in range(j0, j1):
            x, y = (i + 0.5) * CELL, (j + 0.5) * CELL
            o = Vector((x, y, hi.z + 1)); hits = []
            while True:
                h = tree.ray_cast(o, Vector((0, 0, -1)))
                if h[0] is None: break
                hits.append(h[0].z); o = Vector((x, y, h[0].z - 1e-4))
            hits.sort(reverse=True)
            for k in range(0, len(hits) - 1, 2):
                if hits[k] - hits[k + 1] > 0.02: cells[(i, j)].append((r2(hits[k + 1]), r2(hits[k])))
    return []

def merge_cells(cells):
    """greedy rectangles of equal (z0, z1) intervals"""
    rows = collections.defaultdict(list)
    for (i, j), ivs in cells.items():
        for iv in ivs: rows[iv].append((i, j))
    boxes = []
    for (z0, z1), cs in rows.items():
        s = set(cs)
        for (i, j) in sorted(cs):
            if (i, j) not in s: continue
            w = 1
            while (i + w, j) in s: w += 1
            h = 1
            while all((i + k, j + h) in s for k in range(w)): h += 1
            for a in range(w):
                for b in range(h): s.discard((i + a, j + b))
            boxes.append(to_game_box(i * CELL, j * CELL, z0, (i + w) * CELL, (j + h) * CELL, z1))
    return boxes

def main(name):
    sys.argv = [name]
    mod = runpy.run_path(os.path.join(HERE, name + '.py'), run_name='slinger_import')
    mod['build']()
    bpy.context.view_layer.update()
    boxes, cells = [], collections.defaultdict(list)
    for ob in bpy.data.objects:
        if not ob.name.startswith('COL_') or ob.type != 'MESH': continue
        bm, comps = parts_of(ob)
        for comp in comps:
            pbm = part_bm(bm, comp); boxes += part_boxes(pbm, cells); pbm.free()
        bm.free()
    if name in ASYM:
        nvox = len(cells); boxes += merge_cells(cells)
    else:
        # exactly point-symmetric: voxels are merged on the x < 0 half (each cell also stands for its mirror), then every box gets its mirror
        half = collections.defaultdict(list)
        for (i, j), ivs in cells.items():
            for iv in ivs:
                k = (i, j) if i < 0 else (-i - 1, -j - 1)
                if iv not in half[k]: half[k].append(iv)
        nvox = len(half); boxes += merge_cells(half)
        boxes += [[-b[3], b[1], -b[5], -b[0], b[4], -b[2]] for b in boxes]
    boxes = [list(b) for b in {tuple(b) for b in boxes}]  # dedupe linked overlaps
    boxes.sort(key=lambda b: (b[1], b[0], b[2]))
    boxes = [b + ['wall'] for b in boxes]
    # spawns, lights, tree, bounds
    sp = {'A': [], 'B': []}
    for ob in sorted(bpy.data.objects, key=lambda o: o.name):
        if ob.name.startswith('SPAWN_') and ob.type == 'EMPTY':
            p = ob.matrix_world.translation; yaw = -math.pi / 2 + math.radians(ob.get('facing_deg', 0))
            sp[ob.name[6]].append([round(p.x, 2), round(-p.y, 2), round(yaw, 4)])
    extra = {}
    if name in ASYM:  # range data from empties (RANGE_VIEW, RANGE_DUMMY_*, TREE, ZONE_VENT_*, ZONE_DASH_*)
        rng = {'view': None, 'dummies': [], 'zones': []}
        for ob in sorted(bpy.data.objects, key=lambda o: o.name):
            if ob.type != 'EMPTY': continue
            p = ob.matrix_world.translation; gx, gz = round(p.x, 2), round(-p.y, 2)
            if ob.name == 'RANGE_VIEW': rng['view'] = [gx, gz, round(-math.pi / 2 + math.radians(ob.get('facing_deg', 0)), 4)]
            elif ob.name == 'TREE': extra['tree'] = [gx, gz]
            elif ob.name.startswith('RANGE_DUMMY'):
                d = {'lane': ob['lane'], 'x': gx, 'z': gz}
                if 'dist' in ob: d['dist'] = ob['dist']
                if 'half' in ob:
                    a = math.radians(ob.get('rail_deg', 0)); d['rail'] = {'sx': round(math.cos(a), 4), 'sz': round(-math.sin(a), 4), 'half': ob['half']}
                if 'path' in ob: d['path'] = [[round(float(a), 2), round(float(c), 2), round(-float(b), 2)] for a, b, c in (q.split(',') for q in ob['path'].split(';'))]
                if 'speed' in ob: d['speed'] = ob['speed']
                rng['dummies'].append(d)
            elif ob.name.startswith('ZONE_'):
                z = {'type': 'vent' if 'VENT' in ob.name else 'dash', 'x': gx, 'z': gz, 'r': ob['r']}
                if 'power' in ob: z['power'] = ob['power']
                if 'dir_deg' in ob: a = math.radians(ob['dir_deg']); z['dx'] = round(math.cos(a), 4); z['dz'] = round(-math.sin(a), 4)
                rng['zones'].append(z)
        extra['range'] = rng
    lights = []
    for ob in bpy.data.objects:
        if ob.type == 'LIGHT' and ob.data.type == 'POINT':
            p = ob.matrix_world.translation; c = ob.data.color
            hexc = (round(c[0] * 255) << 16) | (round(c[1] * 255) << 8) | round(c[2] * 255)
            lights.append([round(p.x, 1), round(p.z, 1), round(-p.y, 1), hexc, 7, 20])
    xs = [b[0] for b in boxes] + [b[3] for b in boxes]; zs = [b[2] for b in boxes] + [b[5] for b in boxes]
    W = 2 * math.ceil(max(abs(v) for v in xs) ); D = 2 * math.ceil(max(abs(v) for v in zs))
    top = max(b[4] for b in boxes)
    disp, modes, _t, _ = META[name]; theme = name
    out = {'id': name, 'name': disp, 'size': [W, D], 'height': min(16, math.ceil(top)), 'theme': theme, 'modes': modes,
           'spawns': sp, 'boxes': boxes, 'lights': lights, 'void': True, 'floorY': -4, 'glb': name, 'screened': True, 'sightAllow': META[name][3], **extra}
    # visual glb: drop collision-only objects, lights, empties
    for ob in list(bpy.data.objects):
        if ob.name.startswith('COL_BARRIER') or ob.name == 'TREE_ZONE' or ob.type in ('EMPTY', 'LIGHT', 'CAMERA'):
            bpy.data.objects.remove(ob, do_unlink=True)
    tmp = '/tmp/%s_vis.glb' % name
    bpy.ops.export_scene.gltf(filepath=tmp, export_format='GLB', export_yup=True, export_extras=False, export_lights=False,
                              export_cameras=False, export_apply=True)
    raw = open(tmp, 'rb').read(); gz = gzip.compress(raw, 9, mtime=0)
    os.makedirs(os.path.join(ROOT, 'src/levels/glb'), exist_ok=True)
    open(os.path.join(ROOT, 'src/levels/glb', name + '.js'), 'w').write(
        "// Generated by tools/blender/export_map.py from %s.py. %s visuals: glb -> gzip -> base64. Do not edit by hand.\nexport default '%s';\n" % (name, disp, base64.b64encode(gz).decode()))
    json.dump(out, open(os.path.join(ROOT, 'server/maps', name + '.json'), 'w'), separators=(',', ':'))
    print('EXPORT %s: %d boxes (%d voxel cells), size %sx%s, glb %d KB (gz %d KB)' % (name, len(boxes), nvox, W, D, len(raw) // 1024, len(gz) // 1024))

if __name__ == '__main__': main(sys.argv[1])
