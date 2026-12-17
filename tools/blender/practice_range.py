"""
SLINGER - THE PRACTICE RANGE (solo drill hall, not in matchmaking). Blender bpy build script.
Built from NINJA's map overview: Spawn & Gauntlet Armory, Target Practice Range, Movement & Parkour course,
Elemental Combo Arena, Flight Targeting & Ultimate Range, 1v1 Bot Duel Arena, Simulated Tree & Serum Zone.
NOT point-symmetric (export_map.py skips the mirroring for this map). Gameplay data for the range is written as empties:
  RANGE_VIEW (start), RANGE_DUMMY_* (lane, dist, rail_deg, half, path), TREE, ZONE_VENT_*, ZONE_DASH_*.

Run: Blender > Scripting tab > open this file > Run Script (Blender 4.2+ / 5.x).
Conventions: Z-up, 1 unit = 1 m, deck top at Z = 0. Team A = -X side; Team B is an exact
180 deg Z-rotation copy about (0,0,0), i.e. B = (-x, -y, z). The script prints a symmetry check.

Export: File > Export > glTF 2.0 (.glb) with Transform "+Y Up" ON, Data "Custom Properties" ON,
Lighting "Punctual Lights" ON (or set EXPORT_PATH below). Blender X/Y/Z become three.js X/-Z/Y,
so a spawn yaw of N deg about Blender Z is rotation.y = N deg in three.js; facing = local +X.

Game hooks (names + glTF extras):
  COL_*            solid collision meshes (extras.collision = "static")
  COL_BARRIER_*    invisible edge walls: extras.barrier = true / hide_in_game = true; set visible=false
  VIS_*            visual only, no collision.   INST_*  linked duplicates sharing one mesh.
  SPAWN_A_1/B_1    empties: extras.spawn = true, extras.facing_deg.
Note: procedural bump/noise nodes do not export to glTF; base colour, roughness, metallic,
emission, transmission and IOR do.
"""
import bpy, bmesh, math, os
from math import radians, pi
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree

# ----------------------------------------------------------------------------
# CONFIG
# ----------------------------------------------------------------------------
# Set a path (e.g. "//out.glb" or "C:/tmp/map.glb") to export a .glb at the end
# of the run. Leave "" to export by hand: File > Export > glTF 2.0 (.glb),
# tick Transform "+Y Up", Data > "Custom Properties" and "Punctual Lights".
EXPORT_PATH = ""
# Frosted glass as real transmission (spec) or as cheap alpha blend (faster in WebGL).
GLASS_AS_ALPHA = False

PALETTE = {
    "SOOT":   "#85888b", "BONE":  "#e8dcc0", "TITAN": "#515a6c", "BRASS": "#b89352",
    "GLASS":  "#cfe8f0", "EMBER": "#ff7a2a", "STORM": "#6aa8ff",
    "FLAG":   "#66696c", "WOOD":  "#7a4c28", "DUMMY": "#c8b48c", "TARGET": "#d23a2a", "SKY": "#fff0d0",
    "SAND": "#cdbb98", "GRASS": "#55803f", "TRUNK": "#6b4a30", "LEAF": "#3f7a3a", "DARK": "#3d4046", "FROST": "#8ef0ff", "TIDE": "#5ff0c8", "GOLD": "#ffc860", "CYAN": "#40d8ff",
}

# ----------------------------------------------------------------------------
# SCENE / DATA HELPERS
# ----------------------------------------------------------------------------
def clear_scene():
    for ob in list(bpy.data.objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras,
                 bpy.data.curves, bpy.data.images, bpy.data.collections):
        for d in list(coll):
            try: coll.remove(d)
            except Exception: pass
    for c in list(bpy.context.scene.collection.children):
        bpy.context.scene.collection.children.unlink(c)

def make_collections():
    out = {}
    for n in ("COL_Geometry", "VIS_Details", "INST_Props", "Spawns", "Lighting"):
        c = bpy.data.collections.new(n)
        bpy.context.scene.collection.children.link(c)
        out[n] = c
    return out

def _lin(c): return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def hex_lin(h, a=1.0):
    h = h.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    return (_lin(r), _lin(g), _lin(b), a)

# ----------------------------------------------------------------------------
# MATERIALS (procedural, no external textures)
# ----------------------------------------------------------------------------
def _new_mat(name, hexcol):
    m = bpy.data.materials.new(name)
    try: m.use_nodes = True
    except Exception: pass
    nt = m.node_tree
    bsdf = nt.nodes.get("Principled BSDF") or next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    m.diffuse_color = hex_lin(hexcol)
    return m, nt, bsdf

def _set(bsdf, names, value):
    for n in names:
        if n in bsdf.inputs:
            bsdf.inputs[n].default_value = value
            return True
    return False

def _base(bsdf, hexcol, rough, metal):
    _set(bsdf, ["Base Color"], hex_lin(hexcol))
    _set(bsdf, ["Roughness"], rough)
    _set(bsdf, ["Metallic"], metal)

def _bump(nt, bsdf, strength, noise=None, voronoi=None, scale=(1, 1, 1), brick=None):
    N = nt.nodes
    tc = N.new("ShaderNodeTexCoord")
    mp = N.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    heights = []
    if noise:
        t = N.new("ShaderNodeTexNoise"); t.inputs["Scale"].default_value = noise
        t.inputs["Detail"].default_value = 6.0
        nt.links.new(mp.outputs["Vector"], t.inputs["Vector"]); heights.append(t.outputs["Fac"])
    if voronoi:
        t = N.new("ShaderNodeTexVoronoi"); t.inputs["Scale"].default_value = voronoi
        nt.links.new(mp.outputs["Vector"], t.inputs["Vector"]); heights.append(t.outputs["Distance"])
    if brick:
        t = N.new("ShaderNodeTexBrick"); t.inputs["Scale"].default_value = brick
        t.inputs["Mortar Size"].default_value = 0.01
        nt.links.new(mp.outputs["Vector"], t.inputs["Vector"]); heights.append(t.outputs["Fac"])
    h = heights[0]
    for o in heights[1:]:
        add = N.new("ShaderNodeMath"); add.operation = "ADD"
        nt.links.new(h, add.inputs[0]); nt.links.new(o, add.inputs[1])
        half = N.new("ShaderNodeMath"); half.operation = "MULTIPLY"; half.inputs[1].default_value = 0.5
        nt.links.new(add.outputs[0], half.inputs[0]); h = half.outputs[0]
    b = N.new("ShaderNodeBump"); b.inputs["Strength"].default_value = strength
    nt.links.new(h, b.inputs["Height"]); nt.links.new(b.outputs["Normal"], bsdf.inputs["Normal"])

def _emissive(bsdf, hexcol, strength):
    _set(bsdf, ["Emission Color", "Emission"], hex_lin(hexcol))
    _set(bsdf, ["Emission Strength"], strength)

def make_materials():
    P = PALETTE; M = {}
    m, nt, b = _new_mat("MAT_SOOT_STONE", P["SOOT"]); _base(b, P["SOOT"], 0.78, 0.05)
    _bump(nt, b, 0.15, noise=25.0, voronoi=25.0); M["SOOT"] = m
    m, nt, b = _new_mat("MAT_BONE_IVORY", P["BONE"]); _base(b, P["BONE"], 0.35, 0.0)
    _bump(nt, b, 0.05, brick=2.0); M["BONE"] = m          # faint panel seams
    m, nt, b = _new_mat("MAT_DARK_TITANIUM", P["TITAN"]); _base(b, P["TITAN"], 0.32, 0.85)
    _set(b, ["Anisotropic"], 0.6)
    _bump(nt, b, 0.08, noise=40.0, scale=(1, 30, 1)); M["TITAN"] = m   # brushed streaks
    m, nt, b = _new_mat("MAT_RELIQUARY_BRASS", P["BRASS"]); _base(b, P["BRASS"], 0.28, 0.90); M["BRASS"] = m
    m, nt, b = _new_mat("MAT_GLASS_FROSTED", P["GLASS"]); _base(b, P["GLASS"], 0.15, 0.0)
    _set(b, ["IOR"], 1.45)
    if GLASS_AS_ALPHA:
        _set(b, ["Alpha"], 0.35)
    else:
        _set(b, ["Transmission Weight", "Transmission"], 0.80)
    for attr, val in (("surface_render_method", "BLENDED"), ("blend_method", "BLEND")):
        try: setattr(m, attr, val); break
        except Exception: pass
    M["GLASS"] = m
    m, nt, b = _new_mat("MAT_EMBER_GLOW", P["EMBER"]); _base(b, P["EMBER"], 0.5, 0.0)
    _emissive(b, P["EMBER"], 4.5); M["EMBER"] = m
    m, nt, b = _new_mat("MAT_STORM_GLOW", P["STORM"]); _base(b, P["STORM"], 0.5, 0.0)
    _emissive(b, P["STORM"], 3.5); M["STORM"] = m
    m, nt, b = _new_mat("MAT_FLAGSTONE", P["FLAG"]); _base(b, P["FLAG"], 0.85, 0.0)
    _bump(nt, b, 0.2, noise=18.0, brick=1.2); M["FLAG"] = m
    m, nt, b = _new_mat("MAT_WOOD_BEAM", P["WOOD"]); _base(b, P["WOOD"], 0.7, 0.0)
    _bump(nt, b, 0.1, noise=30.0, scale=(1, 1, 12)); M["WOOD"] = m
    m, nt, b = _new_mat("MAT_DUMMY_CANVAS", P["DUMMY"]); _base(b, P["DUMMY"], 0.8, 0.0); M["DUMMY"] = m
    m, nt, b = _new_mat("MAT_TARGET_RED", P["TARGET"]); _base(b, P["TARGET"], 0.6, 0.0); M["TARGET"] = m
    for k, col, st in (("FROST", P["FROST"], 3.5), ("TIDE", P["TIDE"], 3.5), ("GOLD", P["GOLD"], 3.0), ("CYAN", P["CYAN"], 3.0)):
        m, nt, b = _new_mat("MAT_GLOW_" + k, col); _base(b, col, 0.5, 0.0); _emissive(b, col, st); M[k] = m
    for k, col, r in (("SAND", P["SAND"], 0.85), ("GRASS", P["GRASS"], 0.95), ("TRUNK", P["TRUNK"], 0.9), ("LEAF", P["LEAF"], 0.9), ("DARK", P["DARK"], 0.8)):
        m, nt, b = _new_mat("MAT_" + k, col); _base(b, col, r, 0.0); M[k] = m
    m, nt, b = _new_mat("MAT_SKYLIGHT", P["SKY"]); _base(b, P["SKY"], 0.5, 0.0)
    _emissive(b, P["SKY"], 3.0); M["SKY"] = m
    return M

# ----------------------------------------------------------------------------
# GEOMETRY HELPERS (meshes are built in LOCAL space around the object origin,
# so a 180 deg Z-rotation of the object about world (0,0,0) is an exact point mirror)
# ----------------------------------------------------------------------------
def _face(bm, vs, mi):
    f = bm.faces.new(vs); f.material_index = mi; return f

def add_box(bm, cx, cy, z0, sx, sy, sz, mi=0):
    x0, x1, y0, y1, z1 = cx - sx / 2, cx + sx / 2, cy - sy / 2, cy + sy / 2, z0 + sz
    v = [bm.verts.new(p) for p in ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
                                   (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))]
    for idx in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        _face(bm, [v[i] for i in idx], mi)

def add_prism_z(bm, pts, z0, z1, mi_top=0, mi_side=None, mi_bot=None):
    """Vertical prism from a convex XY polygon."""
    mi_side = mi_top if mi_side is None else mi_side
    mi_bot = mi_side if mi_bot is None else mi_bot
    lo = [bm.verts.new((x, y, z0)) for x, y in pts]
    hi = [bm.verts.new((x, y, z1)) for x, y in pts]
    n = len(pts)
    _face(bm, hi, mi_top); _face(bm, lo[::-1], mi_bot)
    for i in range(n):
        j = (i + 1) % n
        _face(bm, [lo[i], lo[j], hi[j], hi[i]], mi_side)

def add_prism_yz(bm, prof, x0, x1, mi=0):
    """Prism from a (y,z) profile extruded along X (profile may be concave)."""
    a = [bm.verts.new((x0, y, z)) for y, z in prof]
    b = [bm.verts.new((x1, y, z)) for y, z in prof]
    n = len(prof)
    _face(bm, a, mi); _face(bm, b[::-1], mi)
    for i in range(n):
        j = (i + 1) % n
        _face(bm, [a[i], a[j], b[j], b[i]], mi)

def add_ring(bm, r0, r1, n, z0, z1, mi=0):
    for i in range(n):
        a0, a1 = 2 * pi * i / n, 2 * pi * (i + 1) / n
        q = [(r0 * math.cos(a0), r0 * math.sin(a0)), (r1 * math.cos(a0), r1 * math.sin(a0)),
             (r1 * math.cos(a1), r1 * math.sin(a1)), (r0 * math.cos(a1), r0 * math.sin(a1))]
        add_prism_z(bm, q, z0, z1, mi)

def finish_obj(name, bm, mats, col, loc=(0, 0, 0), rot_z=0.0, props=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new(name + "_mesh")
    bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    return place(name, me, col, loc, rot_z, props)

def place(name, me, col, loc, rot_z=0.0, props=None):
    ob = bpy.data.objects.new(name, me)
    ob.location = loc; ob.rotation_euler = (0, 0, rot_z)
    col.objects.link(ob)
    for k, v in (props or {}).items(): ob[k] = v
    return ob

def mirror(ob, newname):
    """Exact point mirror through world (0,0,0): (x,y,z)->(-x,-y,z), same mesh data (linked)."""
    n = ob.copy()
    n.name = newname
    n.location = (-ob.location.x, -ob.location.y, ob.location.z)
    n.rotation_euler = (ob.rotation_euler.x, ob.rotation_euler.y, ob.rotation_euler.z + pi)
    for c in ob.users_collection: c.objects.link(n)
    return n

def make_barrier(name, col, loc, rot_z, sx, sy, sz):
    bm = bmesh.new(); add_box(bm, 0, 0, 0, sx, sy, sz)
    ob = finish_obj(name, bm, [], col, loc, rot_z, {"collision": "static", "barrier": True, "hide_in_game": True})
    ob.display_type = "WIRE"; ob.hide_render = True
    return ob

def collision(ob, kind="static"):
    ob["collision"] = kind; return ob

def make_spawn(name, col, loc, yaw_deg):
    e = bpy.data.objects.new(name, None)
    e.empty_display_type = "SINGLE_ARROW"; e.empty_display_size = 1.5
    e.location = loc; e.rotation_euler = (0, 0, radians(yaw_deg))
    e["facing_deg"] = yaw_deg; e["spawn"] = True
    col.objects.link(e); return e

# ----------------------------------------------------------------------------
# LIGHTING / WORLD
# ----------------------------------------------------------------------------
def make_sun_and_world(col, sun_color, bg_hex, mist=0.004):
    sun = bpy.data.lights.new("SUN_CrossAxis", "SUN"); sun.energy = 3.0; sun.color = sun_color
    # Sun light travels along its local -Z. Rot X = -50 deg => travels along -Y, 40 deg above the
    # horizon (Elevation 40, Azimuth 90): spawns sit on the X axis so neither side faces the sun.
    so = bpy.data.objects.new("SUN_CrossAxis", sun); so.rotation_euler = (radians(-50), 0, 0)
    so.location = (0, 30, 30); col.objects.link(so)
    w = bpy.data.worlds.new("WORLD_Slinger"); bpy.context.scene.world = w
    try: w.use_nodes = True
    except Exception: pass
    try:
        nt = w.node_tree; bg = nt.nodes.get("Background")
        bg.inputs["Color"].default_value = hex_lin(bg_hex); bg.inputs["Strength"].default_value = 0.6
        out = nt.nodes.get("World Output")
        vs = nt.nodes.new("ShaderNodeVolumeScatter"); vs.inputs["Density"].default_value = mist
        nt.links.new(vs.outputs["Volume"], out.inputs["Volume"])
    except Exception as e:
        print("world nodes skipped:", e)
    return so

def add_point(name, col, loc, color, energy):
    d = bpy.data.lights.new(name, "POINT"); d.energy = energy; d.color = color; d.shadow_soft_size = 0.4
    o = bpy.data.objects.new(name, d); o.location = loc; col.objects.link(o); return o

# ----------------------------------------------------------------------------
# CHECKS / EXPORT
# ----------------------------------------------------------------------------
def verify_point_symmetry(tol=1e-3):
    bpy.context.view_layer.update()
    pts = []
    for ob in bpy.data.objects:
        if ob.type == "MESH":
            pts += [ob.matrix_world @ v.co for v in ob.data.vertices]
        elif ob.type in {"EMPTY", "LIGHT"} and not ob.name.startswith("SUN"):
            pts.append(ob.matrix_world.translation.copy())
    kd = KDTree(len(pts))
    for i, p in enumerate(pts): kd.insert(p, i)
    kd.balance()
    worst = max(kd.find(Vector((-p.x, -p.y, p.z)))[2] for p in pts)
    print("POINT SYMMETRY: %d points, worst deviation %.2e m -> %s" % (len(pts), worst, "OK" if worst < tol else "FAIL"))
    return worst < tol

def report():
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    calls = sum(max(1, len(o.material_slots)) for o in meshes)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in meshes)
    print("objects: %d meshes, ~%d draw calls (incl. hidden barriers), ~%d tris" % (len(meshes), calls, tris))

def export_glb():
    path = os.environ.get("SLINGER_EXPORT", "") or EXPORT_PATH
    if not path: return
    try: bpy.ops.preferences.addon_enable(module="io_scene_gltf2")
    except Exception: pass
    path = bpy.path.abspath(path)
    kw = dict(filepath=path, export_format="GLB", export_yup=True, export_extras=True,
              export_lights=True, export_cameras=False, export_apply=True)
    try: bpy.ops.export_scene.gltf(**kw)
    except TypeError:
        kw.pop("export_lights", None); bpy.ops.export_scene.gltf(**kw)
    print("exported", path)

# ============================================================================
# THE PRACTICE RANGE FACILITY  (about 103 x 86 m; north = +Y; all coordinates below are in the plan frame, OX/OY centre it)
# ============================================================================
OX, OY = 20.5, 1.0
T = 0.6            # wall thickness
ELEM = {"ember": "EMBER", "storm": "STORM", "frost": "FROST", "tide": "TIDE"}

class Geo:
    """Boxes accumulate into one mesh per (group, material set); group names start COL_ (collision) or VIS_."""
    def __init__(s, mats, cols): s.g, s.M, s.cols = {}, mats, cols
    def _get(s, grp):
        if grp not in s.g: s.g[grp] = (bmesh.new(), {})
        return s.g[grp]
    def box(s, grp, mat, x0, y0, z0, x1, y1, z1):
        bm, mats = s._get(grp); mi = mats.setdefault(mat, len(mats))
        add_box(bm, (x0 + x1) / 2 + OX, (y0 + y1) / 2 + OY, z0, x1 - x0, y1 - y0, z1 - z0, mi)
    def disc(s, grp, mat, cx, cy, r, z0, z1, n=16):
        bm, mats = s._get(grp); mi = mats.setdefault(mat, len(mats))
        pts = [(cx + OX + r * math.cos(2 * pi * i / n), cy + OY + r * math.sin(2 * pi * i / n)) for i in range(n)]
        add_prism_z(bm, pts, z0, z1, mi)
    def ring(s, grp, mat, cx, cy, r0, r1, z0, z1, n=32):
        bm, mats = s._get(grp); mi = mats.setdefault(mat, len(mats))
        for i in range(n):
            a0, a1 = 2 * pi * i / n, 2 * pi * (i + 1) / n
            q = [(cx + OX + r0 * math.cos(a0), cy + OY + r0 * math.sin(a0)), (cx + OX + r1 * math.cos(a0), cy + OY + r1 * math.sin(a0)),
                 (cx + OX + r1 * math.cos(a1), cy + OY + r1 * math.sin(a1)), (cx + OX + r0 * math.cos(a1), cy + OY + r0 * math.sin(a1))]
            add_prism_z(bm, q, z0, z1, mi)
    def sphere(s, grp, mat, cx, cy, cz, r):
        bm, mats = s._get(grp); mi = mats.setdefault(mat, len(mats))
        n0 = len(bm.faces)
        try: bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=Matrix.Translation((cx + OX, cy + OY, cz)))
        except TypeError: bmesh.ops.create_icosphere(bm, subdivisions=2, diameter=r, matrix=Matrix.Translation((cx + OX, cy + OY, cz)))
        for f in bm.faces[n0:]: f.material_index = mi
    def hwall(s, grp, mat, y, xa, xb, h, doors=(), z0=0.0):
        cur = xa - T / 2
        for da, db in sorted(doors):
            if da - cur > 0.01: s.box(grp, mat, cur, y - T / 2, z0, da, y + T / 2, h)
            cur = db
        if xb + T / 2 - cur > 0.01: s.box(grp, mat, cur, y - T / 2, z0, xb + T / 2, y + T / 2, h)
    def vwall(s, grp, mat, x, ya, yb, h, doors=(), z0=0.0):
        cur = ya - T / 2
        for da, db in sorted(doors):
            if da - cur > 0.01: s.box(grp, mat, x - T / 2, cur, z0, x + T / 2, da, h)
            cur = db
        if yb + T / 2 - cur > 0.01: s.box(grp, mat, x - T / 2, cur, z0, x + T / 2, yb + T / 2, h)
    def seg(s, name, mat, x1, y1, x2, y2, h, col):
        """a rotated wall segment as its own object (octagon corners)"""
        L = math.hypot(x2 - x1, y2 - y1) + T * 0.7; bm = bmesh.new(); add_box(bm, 0, 0, 0, L, T, h, 0)
        ob = finish_obj(name, bm, [s.M[mat]], s.cols["COL_Geometry"], ((x1 + x2) / 2 + OX, (y1 + y2) / 2 + OY, 0), math.atan2(y2 - y1, x2 - x1))
        collision(ob); return ob
    def octagon(s, name, mat, cx, cy, hw, c, h):
        pts = [(cx + hw - c, cy + hw), (cx + hw, cy + hw - c), (cx + hw, cy - hw + c), (cx + hw - c, cy - hw),
               (cx - hw + c, cy - hw), (cx - hw, cy - hw + c), (cx - hw, cy + hw - c), (cx - hw + c, cy + hw)]
        for i in (0, 2, 4, 6):   # the four diagonal corner walls
            a, b = pts[i], pts[(i + 1) % 8]; s.seg("COL_%s_Corner%d" % (name, i // 2), mat, a[0], a[1], b[0], b[1], h, None)
    def finish(s):
        for grp, (bm, mats) in s.g.items():
            order = sorted(mats, key=lambda k: mats[k])
            ob = finish_obj(grp, bm, [s.M[k] for k in order], s.cols["COL_Geometry" if grp.startswith("COL_") else "VIS_Details"])
            if grp.startswith("COL_"): collision(ob)

def empty(name, col, x, y, z=0.0, **props):
    e = bpy.data.objects.new(name, None); e.empty_display_type = "PLAIN_AXES"; e.empty_display_size = 0.6
    e.location = (x + OX, y + OY, z); col.objects.link(e)
    for k, v in props.items(): e[k] = v
    return e

def build():
    clear_scene()
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0
    bpy.context.scene["slinger_map"] = "practice_range"
    M = make_materials()
    C = make_collections()
    COL, VIS, INST, SPN, LGT = (C[k] for k in ("COL_Geometry", "VIS_Details", "INST_Props", "Spawns", "Lighting"))
    G = Geo(M, C)
    H = 5.5; HH = 7.0                                  # wall heights: rooms / the tall target hall

    # ---- ground ----------------------------------------------------------
    G.box("COL_Floor", "FLAG", -73, -45, -1, 32, 43, 0)
    G.box("VIS_Ground", "DARK", -300, -300, -1.5, 300, 300, -1.0)
    # room floors (visual slabs 3 cm over the collision floor)
    for mat, (x0, y0, x1, y1) in (("SAND", (-52, -44, -20, -24)), ("FLAG", (-48, -24, -26, 28)), ("DARK", (-72, -23, -48, 24)), ("DARK", (-26, 11, 9, 26)),
                                  ("FLAG", (-26, 26, -1, 42)), ("SAND", (-26, -24, 0, -15)), ("GRASS", (0, -24, 30, 7)), ("DARK", (9, 7, 31, 29)), ("DARK", (-26, -15, 0, 11))):
        G.box("VIS_Floors", mat, x0, y0, 0, x1, y1, 0.03)

    # ---- rooms: walls with doorways ---------------------------------------
    # armory (x -52..-20, y -44..-24)  +  plaza (x -26..0, y -24..-15)
    G.hwall("COL_Walls", "SOOT", -44, -52, -20, H)
    G.vwall("COL_Walls", "SOOT", -52, -44, -24, H)
    G.vwall("COL_Walls", "SOOT", -20, -44, -24, H)
    G.hwall("COL_Walls", "SOOT", -24, -52, 0, HH, doors=[(-42, -35), (-26, -21)])      # armory/plaza north wall = hall south wall
    G.hwall("COL_Walls", "SOOT", -15, -26, 0, H, doors=[(-16, -10)])                  # plaza -> combo arena
    # target practice hall (x -48..-26, y -24..28)
    G.vwall("COL_Walls", "SOOT", -48, -24, 28, HH, doors=[(-14, -8), (14, 20)])
    G.vwall("COL_Walls", "SOOT", -26, -24, 42, HH, doors=[(12, 26)])
    G.hwall("COL_Walls", "SOOT", 28, -48, -26, HH)
    # parkour course (x -72..-48, y -23..24), tall walls
    G.vwall("COL_Walls", "SOOT", -72, -23, 24, 9.0)
    G.hwall("COL_Walls", "SOOT", -23, -72, -48, 9.0)
    G.hwall("COL_Walls", "SOOT", 24, -72, -48, 9.0)
    # corridor (x -26..9, y 11..26)
    G.hwall("COL_Walls", "SOOT", 11, -26, 9, H, doors=[(-16, -10)])
    G.hwall("COL_Walls", "SOOT", 26, -26, 9, H, doors=[(-18, -8)])
    G.vwall("COL_Walls", "SOOT", 9, 11, 26, H, doors=[(16, 22)])
    # flight targeting hall (x -26..-1, y 26..42), tall
    G.vwall("COL_Walls", "SOOT", -1, 26, 42, 8.0)
    G.hwall("COL_Walls", "SOOT", 42, -26, -1, 8.0)
    # elemental combo arena: octagon centre (-13,-2), 26 wide; flats on x=-26 (hall wall), x=0 (gate to garden), y=11, y=-15 (above)
    G.octagon("Combo", "SOOT", -13, -2, 13, 7.5, H)
    G.vwall("COL_Walls", "SOOT", 0, -24, 7, H, doors=[(-22, -17), (-5, 1)])           # garden west wall (plaza gate + combo gate)
    # tree & serum garden (x 0..30, y -24..7)
    G.hwall("COL_Walls", "SOOT", -24, 0, 30, H)
    G.vwall("COL_Walls", "SOOT", 30, -24, 7, H)
    G.hwall("COL_Walls", "SOOT", 7, 0, 30, H, doors=[(17, 23)])
    # 1v1 bot duel arena: octagon centre (20,18), 22 wide
    G.octagon("Duel", "SOOT", 20, 18, 11, 6, H)
    G.hwall("COL_Walls", "SOOT", 29, 14, 26, H)
    G.vwall("COL_Walls", "SOOT", 31, 12, 24, H)

    # ---- target practice hall: timber ceiling, skylights, track rails, pylons -----
    bm_x = [(-48, 28)]
    for i in range(-11, 13):
        yy = i * 2.2 + 2
        if -24 < yy < 28: G.box("VIS_Beams", "WOOD", -48, yy - 0.2, HH - 0.6, -26, yy + 0.2, HH)
    for xx in (-44, -37, -30): G.box("VIS_Beams", "WOOD", xx - 0.2, -24, HH - 0.45, xx + 0.2, 28, HH - 0.05)
    sky = [(-18, -10), (-2, 6), (14, 22)]                                              # skylight y spans
    edges = [-24] + [v for a, b in sky for v in (a, b)] + [28]
    for i in range(0, len(edges), 2): G.box("VIS_Ceiling", "SOOT", -48.3, edges[i], HH, -25.7, edges[i + 1], HH + 0.5)
    for a, b in sky:
        G.box("VIS_Ceiling", "SOOT", -48.3, a, HH, -45.5, b, HH + 0.5); G.box("VIS_Ceiling", "SOOT", -28.5, a, HH, -25.7, b, HH + 0.5)
        G.box("VIS_Skylights", "SKY", -45.5, a, HH + 0.1, -28.5, b, HH + 0.2)
    for d, y in ((10, -13), (20, -3), (30, 7), (48, 25)):                                 # popup target tracks: distance rails
        G.box("VIS_Tracks", "TITAN", -47.4, y - 0.15, 0, -26.6, y + 0.15, 0.06)
        G.box("VIS_Tracks", "GOLD", -47.4, y - 0.15, 0.06, -26.6, y - 0.1, 0.07)
    for x in (-43, -37, -31): G.box("COL_Props", "BONE", x - 0.8, 15.7, 0, x + 0.8, 16.3, 2.2)   # firing pylons
    for x in (-43, -37, -31): G.box("VIS_Props", "TARGET", x - 0.5, 27.5, 1.2, x + 0.5, 27.7, 2.2)   # eye panels on the north wall
    for y in (-18, 2, 20): G.box("VIS_Beams", "WOOD", -47.6, y - 0.15, 0, -47.4, y + 0.15, 4.0)

    # ---- spawn & gauntlet armory ---------------------------------------------
    for k, (el, x) in enumerate((("ember", -47), ("storm", -40), ("frost", -34), ("tide", -29))):    # element selection pods
        G.disc("COL_Props", "TITAN", x, -36, 1.0, 0, 0.5); G.disc("VIS_Props", ELEM[el], x, -36, 0.8, 0.5, 0.55)
        G.disc("VIS_Props", "TITAN", x, -36, 1.0, 2.6, 2.7)
        for a in range(4): G.box("VIS_Props", "GLASS", x + 0.95 * math.cos(a * pi / 2 + pi / 4) - 0.05, -36 + 0.95 * math.sin(a * pi / 2 + pi / 4) - 0.05, 0.5, x + 0.95 * math.cos(a * pi / 2 + pi / 4) + 0.05, -36 + 0.95 * math.sin(a * pi / 2 + pi / 4) + 0.05, 2.6)
    for y in (-42, -39.5, -37, -34.5, -32, -29.5, -27): G.box("COL_Props", "TITAN", -21.6, y - 0.45, 0, -20.4, y + 0.45, 2.1)   # equipment lockers
    for y in (-41, -37, -33):                                                            # holographic gauntlet pedestals
        G.disc("COL_Props", "TITAN", -50, y, 0.6, 0, 1.0); G.disc("VIS_Props", "CYAN", -50, y, 0.35, 1.0, 1.9, 8)
    for x in (-49, -46):                                                                 # ammo / serum calibrators
        G.box("COL_Props", "TITAN", x - 0.6, -26.6, 0, x + 0.6, -25.4, 1.2); G.box("VIS_Props", "TIDE", x - 0.4, -26.5, 1.2, x + 0.4, -25.5, 1.25)
    G.box("VIS_Props", "CYAN", -52, -43.9, 3.0, -20, -43.7, 3.3)                         # light band on the south wall

    # ---- movement & parkour course (x -72..-48, y -23..24) ---------------------------
    for i, (x, z) in enumerate(((-70, 0.5), (-66, 1.0), (-62, 1.5))): G.box("COL_Course", "SAND", x - 2, -22, 0, x + 2, -18, z)     # entry stairs
    G.box("COL_Course", "SAND", -59, -22, 0, -50, -16, 1.8)                                    # first ledge
    G.box("COL_Course", "SAND", -71, -9, 0, -64, -2, 3.0)                                      # raised platform (vent)
    G.box("COL_Course", "SAND", -61, 0, 0, -54, 7, 4.5)                                        # raised platform (vent)
    for x, y, z in ((-65, 8, 1.2), (-67, 11, 2.4), (-65, 14, 3.6), (-67, 17, 4.8)): G.box("COL_Course", "TITAN", x - 0.6, y - 0.6, 0, x + 0.6, y + 0.6, z)   # climbing pillars
    G.box("COL_Course", "SAND", -72, 15, 0, -69, 23, 6.0)                                      # high ledge
    for ya, xa, xb in ((11, -60, -54), (14, -55, -49), (17, -60, -54), (20, -55, -49)): G.box("COL_Course", "FLAG", xa, ya - 0.25, 0, xb, ya + 0.25, 3.2)   # obstacle maze
    for x, y, r in ((-67, -12, 1.4), (-61, -6, 1.4), (-55, 3, 1.4)):                          # vertical jump-boost vents
        G.disc("VIS_Pads", "DARK", x, y, r, 0, 0.08); G.ring("VIS_Pads", "CYAN", x, y, r - 0.25, r, 0.08, 0.12, 20)
    for x, y, a in ((-56, -12, 90), (-52, 6, 90), (-70, -20, 0)):                              # dash pads
        G.box("VIS_Pads", "DARK", x - 1.2, y - 1.2, 0, x + 1.2, y + 1.2, 0.08)
        G.box("VIS_Pads", "STORM", x - 0.9, y - 0.12, 0.08, x + 0.9, y + 0.12, 0.12)
        G.box("VIS_Pads", "STORM", x - 0.12, y - 0.9, 0.08, x + 0.12, y + 0.9, 0.12)

    # ---- elemental combo arena ---------------------------------------------------------
    for el, x, y in (("ember", -19, 4), ("storm", -7, 4), ("frost", -19, -8), ("tide", -7, -8)):
        G.disc("COL_Props", "TITAN", x, y, 2.0, 0, 0.3); G.ring("VIS_Props", ELEM[el], x, y, 1.4, 1.9, 0.3, 0.34, 24); G.disc("VIS_Props", ELEM[el], x, y, 0.5, 0.3, 0.36)
    G.ring("VIS_Props", "GOLD", -13, -2, 4.0, 4.25, 0.03, 0.06, 32)

    # ---- flight targeting & ultimate range ----------------------------------------------
    for i in range(3):
        for j in range(3): G.disc("VIS_Props", "TARGET" if (i + j) % 2 else "GOLD", -20 + i * 3 + 1.5, 41.6, 0.5, 1.5 + j * 1.2, 1.55 + j * 1.2, 12)   # ultimate target arrays (wall rounds)
    for x in (-21, -5): G.box("VIS_Props", "CYAN", x - 1.5, 27, 0, x + 1.5, 29, 0.1)                                                  # drone launch pads
    G.box("VIS_Props", "GLASS", -22, 41.8, 5.5, -5, 41.9, 7.5)                                                                           # high window

    # ---- simulated tree & serum zone (garden) ---------------------------------------------------
    tx, ty = 15, -10
    G.disc("COL_Tree", "TRUNK", tx, ty, 0.5, 0, 3.4, 10)
    for dx, dy, dz, r in ((0, 0, 5.2, 2.6), (1.8, 0.8, 4.5, 1.9), (-1.7, -0.7, 4.4, 1.8), (0.4, -1.8, 4.6, 1.7), (-0.5, 1.7, 4.7, 1.7)): G.sphere("VIS_Tree", "LEAF", tx + dx, ty + dy, dz, r)
    G.ring("VIS_Props", "TIDE", tx, ty, 5.85, 6.0, 0.03, 0.07, 48)                                                                        # contested zone boundary (6 m)
    for y in (-18, -14, -10, -6, -2):                                                                                                     # serum dispenser stations
        G.box("COL_Props", "TITAN", 28.6, y - 0.6, 0, 29.8, y + 0.6, 1.8); G.box("VIS_Props", "TIDE", 28.5, y - 0.4, 1.0, 28.6, y + 0.4, 1.6)
    for x, y in ((6, -20), (24, -20)):                                                                                                    # damage DPS meters
        G.box("COL_Props", "TITAN", x - 0.2, y - 1.0, 0, x + 0.2, y + 1.0, 1.9); G.box("VIS_Props", "GOLD", x + 0.2, y - 0.8, 0.9, x + 0.28, y + 0.8, 1.7)
    for x, y, sx, sy in ((7, -14, 2.5, 1.0), (23, -5, 1.0, 2.5), (8, 0, 2.5, 1.0), (24, -18, 2.5, 1.0)): G.box("COL_Props", "SOOT", x - sx / 2, y - sy / 2, 0, x + sx / 2, y + sy / 2, 1.3)   # cover structures
    for x, y in ((2, -22), (28, 5), (2, 5), (28, -22)): G.sphere("VIS_Tree", "LEAF", x, y, 1.0, 1.1)

    # ---- 1v1 bot duel arena ------------------------------------------------------------------------
    for dx, dy in ((4.5, 4.5), (-4.5, 4.5), (4.5, -4.5), (-4.5, -4.5)): G.box("COL_Props", "SAND", 20 + dx - 0.7, 18 + dy - 0.7, 0, 20 + dx + 0.7, 18 + dy + 0.7, 3.0)   # cover pillars
    G.ring("VIS_Props", "GOLD", 20, 18, 6.0, 6.2, 0.03, 0.06, 40)                                                                        # sparring pit
    for x, y, el in ((13.5, 13, "tide"), (26.5, 23, "tide")): G.disc("VIS_Props", ELEM[el], x, y, 1.0, 0.03, 0.08)                         # health / serum pads
    G.box("VIS_Props", "CYAN", 15, 28.6, 2.0, 25, 28.75, 4.4)                                                                              # duel scoring board

    # ---- spawn, gameplay empties -------------------------------------------------------------------------------
    make_spawn("SPAWN_A_1", SPN, (-38.5 + OX, -31 + OY, 0.0), 90.0)
    make_spawn("SPAWN_B_1", SPN, (20 + OX, 18 + OY, 0.0), 270.0)
    empty("RANGE_VIEW", SPN, -38.5, -31, facing_deg=90.0)
    empty("TREE", SPN, tx, ty)
    n = [0]
    def dummy(lane, x, y, **kw):
        n[0] += 1
        if "path" in kw: kw["path"] = ";".join("%g,%g,%g" % (float(a) + OX, float(b) + OY, float(c)) for a, b, c in (q.split(",") for q in kw["path"].split(";")))
        empty("RANGE_DUMMY_%02d" % n[0], SPN, x, y, lane=lane, **kw)
    for d, y in ((10, -13), (20, -3), (30, 7), (48, 25)): dummy("static", -37, y, dist=d)                      # tracks along the hall centre line
    for d, y in ((10, -13), (20, -3), (30, 7)):                                                                # popup targets either side
        dummy("peek", -43.5, y, dist=d); dummy("peek", -30.5, y, dist=d)
    for x in (-38.5, -37, -35.5): dummy("pack", x, -8)                                                            # a group of three for blasts
    dummy("strafe", -37, 2, rail_deg=0, half=8); dummy("strafe", -37, 14, rail_deg=0, half=8); dummy("jump", -41, 18)
    dummy("drone", -37, 0, path="-44,0,5;-30,0,5;-30,16,6;-44,16,6", speed=6); dummy("drone", -37, 0, path="-30,22,4.5;-44,22,4.5;-44,4,6.5;-30,4,6.5", speed=5)
    dummy("static", -13, -2); dummy("strafe", -13, 6, rail_deg=0, half=6)                                          # combo arena
    dummy("static", 20, 26); dummy("strafe", 20, 15, rail_deg=0, half=4); dummy("strafe", 20, 21, rail_deg=0, half=4)   # duel bots
    dummy("static", 9, -4); dummy("strafe", 15, -3, rail_deg=0, half=6)                                           # tree zone
    for x in (-20, -17, -14): dummy("pack", x, 35)                                                                   # ultimate arrays
    dummy("drone", -14, 33, path="-22,30,8;-5,30,8;-5,39,6;-22,39,6", speed=7)
    for k, (x, y, p) in enumerate(((-67, -12, 15), (-61, -6, 15), (-55, 3, 15))): empty("ZONE_VENT_%d" % k, SPN, x, y, r=1.4, power=p)
    for k, (x, y, a) in enumerate(((-56, -12, 90), (-52, 6, 90), (-70, -20, 0))): empty("ZONE_DASH_%d" % k, SPN, x, y, r=1.2, dir_deg=a)

    # ---- lights ------------------------------------------------------------------------------------------------
    for x, y, z, col in ((-37, -8, 5.5, (1, .9, .7)), (-37, 14, 5.5, (1, .9, .7)), (-36, -34, 4.0, (1, .85, .6)), (-13, -2, 4.5, (.9, .95, 1)),
                         (15, -10, 5.0, (.8, 1, .8)), (20, 18, 4.5, (1, .85, .6)), (-14, 34, 5.0, (.9, .95, 1)), (-60, 0, 6.0, (1, .85, .6))):
        add_point("PT_%d_%d" % (x, y), LGT, (x + OX, y + OY, z), col, 700)

    G.finish()
    make_sun_and_world(LGT, (1.0, 0.93, 0.82), "#0e1016", mist=0.0)
    report(); export_glb()


if __name__ == "__main__":
    build()
