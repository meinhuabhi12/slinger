"""
SLINGER - HELIOS RELAY (5v5 Last Dose arena). Blender bpy build script.

Run: Blender > Scripting tab > open this file > Run Script (Blender 4.2+ / 5.x).
Conventions: Z-up, 1 unit = 1 m, floor top at Z = 0. Team A = -X side; Team B is an exact
180 deg Z-rotation copy about (0,0,0), i.e. B = (-x, -y, z). The script prints a symmetry check
and which eye-level spawn-to-spawn lines are open.

Export: File > Export > glTF 2.0 (.glb) with Transform "+Y Up" ON, Data "Custom Properties" ON,
Lighting "Punctual Lights" ON (or set EXPORT_PATH below). Blender X/Y/Z become three.js X/-Z/Y,
so a spawn yaw of N deg about Blender Z is rotation.y = N deg in three.js; facing = local +X.

Game hooks (names + glTF extras):
  COL_*            solid collision meshes (extras.collision = "static"). Repeated cover props
                   (COL_PLANTER_*, COL_CRATE_* ...) are linked duplicates, extras.instance names the mesh.
  COL_BARRIER_*    invisible walls: extras.barrier / hide_in_game = true; set visible=false
  TREE_ZONE        Tree of Life marker: wire cylinder r 6 m at (0,0,0), extras.tree_zone / radius.
                   Not collision; hide it in game.
  VIS_*            visual only, no collision.   INST_*  visual linked duplicates.
  SPAWN_A_n/B_n    empties: extras.spawn = true, extras.facing_deg.
Note: procedural bump/noise nodes do not export to glTF; base colour, roughness, metallic,
emission, transmission and IOR do. MAT_FERN_LEAF is an extra (not in the palette) for foliage.
"""
import bpy, bmesh, math, os
from math import radians, pi
from mathutils import Vector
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
    "SOOT":   "#6d717b", "BONE":  "#e8dcc0", "TITAN": "#5c6574", "BRASS": "#b89352",
    "GLASS":  "#cfe8f0", "EMBER": "#ff7a2a", "STORM": "#6aa8ff",
    "WATER":  "#2f7f88", "LEAF":  "#3e6b3c",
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
    m, nt, b = _new_mat("MAT_WATER_SHALLOW", P["WATER"]); _base(b, P["WATER"], 0.06, 0.0)
    _bump(nt, b, 0.04, noise=12.0); M["WATER"] = m
    # not in the spec palette: foliage needs a green (ferns, Tree canopy)
    m, nt, b = _new_mat("MAT_FERN_LEAF", P["LEAF"]); _base(b, P["LEAF"], 0.6, 0.0); M["LEAF"] = m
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
    return v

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

def add_extrude(bm, prof, start, D, W, mi=0):
    """Extrude a (t, z) side profile: t runs from start along unit 2D direction D, width W across."""
    dx, dy = D; px, py = -dy, dx; sx, sy = start
    a = [bm.verts.new((sx + dx * t - px * W / 2, sy + dy * t - py * W / 2, z)) for t, z in prof]
    b = [bm.verts.new((sx + dx * t + px * W / 2, sy + dy * t + py * W / 2, z)) for t, z in prof]
    n = len(prof)
    _face(bm, a, mi); _face(bm, b[::-1], mi)
    for i in range(n):
        j = (i + 1) % n
        _face(bm, [a[i], a[j], b[j], b[i]], mi)

def ramp_prof(L, h, zb=0.0):
    """Wedge climbing h over L along +t (slope = atan(h/L))."""
    return [(0, zb), (L, zb), (L, zb + h)]

def stair_prof(n, rise, run, zb=0.0):
    """Solid staircase climbing along +t; slope = atan(rise/run)."""
    p = [(0, zb), (n * run, zb)]
    for i in reversed(range(n)):
        p += [((i + 1) * run, zb + (i + 1) * rise), (i * run, zb + (i + 1) * rise)]
    return p

def add_arc(bm, r0, r1, a0, a1, n, z0, z1, mi=0, cx=0.0, cy=0.0):
    for i in range(n):
        t0 = a0 + (a1 - a0) * i / n; t1 = a0 + (a1 - a0) * (i + 1) / n
        q = [(cx + r0 * math.cos(t0), cy + r0 * math.sin(t0)), (cx + r1 * math.cos(t0), cy + r1 * math.sin(t0)),
             (cx + r1 * math.cos(t1), cy + r1 * math.sin(t1)), (cx + r0 * math.cos(t1), cy + r0 * math.sin(t1))]
        add_prism_z(bm, q, z0, z1, mi)

def add_cyl(bm, cx, cy, r, z0, z1, n=32, mi_top=0, mi_side=None):
    add_prism_z(bm, [(cx + r * math.cos(2 * pi * k / n), cy + r * math.sin(2 * pi * k / n)) for k in range(n)],
                z0, z1, mi_top, mi_side)

def ico_sym(bm, subdiv, r):
    """Icosphere turned so a 2-fold axis is vertical: exact under a 180 deg Z rotation."""
    def ico(b, s, rr):
        try: bmesh.ops.create_icosphere(b, subdivisions=s, radius=rr)
        except TypeError: bmesh.ops.create_icosphere(b, subdivisions=s, diameter=rr)
    b0 = bmesh.new(); ico(b0, 1, 1.0)
    top = max(b0.verts, key=lambda v: v.co.z); nb = top.link_edges[0].other_vert(top)
    axis = (top.co + nb.co).normalized(); b0.free()
    ico(bm, subdiv, r)
    bmesh.ops.rotate(bm, verts=bm.verts[:], cent=(0, 0, 0),
                     matrix=axis.rotation_difference(Vector((0, 0, 1))).to_matrix())

def arch_prof(a_o, b_o, a_i, b_i, zc, seg=20, legs=0.0):
    """Elliptical arch (y, z) profile; legs > 0 adds straight legs from Z = zc - legs."""
    zb = zc - legs
    p = [(-a_o, zb)] if legs else []
    p += [(-a_o * math.cos(pi * k / seg), zc + b_o * math.sin(pi * k / seg)) for k in range(seg + 1)]
    p += [(a_o, zb), (a_i, zb)] if legs else []
    p += [(-a_i * math.cos(pi * k / seg), zc + b_i * math.sin(pi * k / seg)) for k in range(seg, -1, -1)]
    p += [(-a_i, zb)] if legs else []
    return p

def make_tree(C, M, z0=0.0, canopy_mat=None):
    """Tree of Life: TREE_ZONE marker (r 6 m wire cylinder), trunk r 0.8 (collision), canopy + brass ring."""
    bm = bmesh.new(); add_cyl(bm, 0, 0, 6.0, 0.0, 3.0, 32)
    z = finish_obj("TREE_ZONE", bm, [], C["Spawns"], (0, 0, 0), 0, {"tree_zone": True, "radius": 6.0})
    z.display_type = "WIRE"; z.hide_render = True
    bm = bmesh.new(); add_cyl(bm, 0, 0, 0.8, 0.0, 4.5, 16, 0)
    for k in range(4):                                                 # root flares
        add_box(bm, 0.9 * math.cos(k * pi / 2), 0.9 * math.sin(k * pi / 2), 0, 0.5, 0.5, 0.6, 0)
    collision(finish_obj("COL_TreeTrunk", bm, [M["BONE"]], C["COL_Geometry"], (0, 0, z0)))
    bm = bmesh.new(); ico_sym(bm, 2, 3.2)
    for v in bm.verts: v.co.z = v.co.z * 0.7 + 6.0
    finish_obj("VIS_TreeCanopy", bm, [canopy_mat or M["LEAF"]], C["VIS_Details"], (0, 0, z0))
    bm = bmesh.new(); add_ring(bm, 5.85, 6.15, 48, 0.0, 0.02)
    finish_obj("VIS_TreeRing", bm, [M["BRASS"]], C["VIS_Details"], (0, 0, z0))

def check_sightlines(eye=1.6):
    """Eye-level rays between every A and B spawn; only COL_ (non-barrier) objects block."""
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get(); sc = bpy.context.scene
    A = sorted((o for o in bpy.data.objects if o.name.startswith("SPAWN_A")), key=lambda o: o.name)
    B = sorted((o for o in bpy.data.objects if o.name.startswith("SPAWN_B")), key=lambda o: o.name)
    opened = []
    for a in A:
        for b in B:
            o = a.location + Vector((0, 0, eye)); t = b.location + Vector((0, 0, eye))
            d = (t - o); rem = d.length; d.normalize(); blocked = False
            while rem > 0:
                hit, loc, _n, _i, ob, _m = sc.ray_cast(dg, o, d, distance=rem)
                if not hit: break
                if ob.name.startswith("COL_") and not ob.get("barrier"): blocked = True; break
                step = (loc - o).length + 1e-3; o = loc + d * 1e-3; rem -= step
            if not blocked: opened.append("%s-%s" % (a.name[-3:], b.name[-3:]))
    print("SPAWN SIGHTLINES: %d of %d A-B eye-level lines open %s" % (len(opened), len(A) * len(B), opened))
    return opened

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
    if "facing_deg" in ob: n["facing_deg"] = (ob["facing_deg"] + 180.0) % 360.0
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

def start_map(map_id):
    clear_scene()
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0
    bpy.context.scene["slinger_map"] = map_id
    return make_materials(), make_collections()

def finish_map():
    verify_point_symmetry(); check_sightlines(); report(); export_glb()

def mirror_all(objs):
    for ob in objs:
        mirror(ob, ob.name[::-1].replace("A_", "B_", 1)[::-1])

def make_fern(M):
    """Low-poly fern: 8 tilted blades. Returns mesh data for linked duplicates."""
    from mathutils import Matrix
    bm = bmesh.new()
    for k in range(8):
        v = add_box(bm, 0.45, 0, 0, 0.9, 0.16, 0.03, 0)
        rot = Matrix.Rotation(2 * pi * k / 8 + 0.3, 3, "Z") @ Matrix.Rotation(-radians(35 + 10 * (k % 2)), 3, "Y")
        bmesh.ops.rotate(bm, verts=v, cent=(0, 0, 0), matrix=rot)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    me = bpy.data.meshes.new("INST_PLANTER_FERN"); bm.to_mesh(me); bm.free()
    me.materials.append(M["LEAF"]); return me

def make_edge_barriers(name, col, inside, hx, hy, s=0.5, z0=-1.0, z1=6.5, t=0.2):
    """Invisible fall-prevention walls on every edge between walkable and void, from a
    point-symmetric inside(x, y) footprint test sampled on an s-metre grid (cells symmetric about 0)."""
    nx, ny = int(round(hx / s)), int(round(hy / s)); cache = {}
    def w(i, j):
        if (i, j) not in cache:
            cache[(i, j)] = (-nx <= i < nx and -ny <= j < ny) and inside((i + 0.5) * s, (j + 0.5) * s)
        return cache[(i, j)]
    bm = bmesh.new()
    def runs(n_outer, n_inner, edge, emit):
        for o in n_outer:
            for side in (1, -1):
                start = None
                for k in list(n_inner) + [None]:
                    e = k is not None and edge(o, k, side)
                    if e and start is None: start = k
                    if not e and start is not None: emit(o, start, k, side); start = None
    def e_h(j, i, side): return (w(i, j) and not w(i, j + 1)) if side == 1 else (w(i, j + 1) and not w(i, j))
    def m_h(j, i0, i1, side):
        x0, x1 = i0 * s, i1 * s
        add_box(bm, (x0 + x1) / 2, (j + 1) * s + side * t / 2, z0, x1 - x0 + 2 * t, t, z1 - z0)
    def e_v(i, j, side): return (w(i, j) and not w(i + 1, j)) if side == 1 else (w(i + 1, j) and not w(i, j))
    def m_v(i, j0, j1, side):
        y0, y1 = j0 * s, j1 * s
        add_box(bm, (i + 1) * s + side * t / 2, (y0 + y1) / 2, z0, t, y1 - y0 + 2 * t, z1 - z0)
    runs(range(-ny - 1, ny), range(-nx, nx), e_h, lambda j, a, b, sd: m_h(j, a, b, sd))
    runs(range(-nx - 1, nx), range(-ny, ny), e_v, lambda i, a, b, sd: m_v(i, a, b, sd))
    ob = finish_obj(name, bm, [], col, (0, 0, 0), 0, {"collision": "static", "barrier": True, "hide_in_game": True})
    ob.display_type = "WIRE"; ob.hide_render = True
    return ob

def in_rect(x, y, x0, x1, y0, y1): return x0 <= x <= x1 and y0 <= y <= y1

def in_orect(x, y, cx, cy, ux, uy, half_len, half_w):
    dx, dy = x - cx, y - cy
    return abs(dx * ux + dy * uy) <= half_len and abs(-dx * uy + dy * ux) <= half_w

# ============================================================================
# 5v5 LAST DOSE: HELIOS RELAY  (86 x 66 m sky platform above the clouds)
# ============================================================================
U1 = (-12.0 / math.hypot(12, 14), 14.0 / math.hypot(12, 14))           # underpass arm toward (-12, +14)
U2 = (-12.0 / math.hypot(12, 14), -14.0 / math.hypot(12, 14))          # arm toward (-12, -14)
R_STAIR = math.hypot(12, 14)                                           # stair tops land on (+-12, +-14)

def _walk_a(x, y):
    """Team A half of the walkable footprint (all levels), used for the fall barriers."""
    return (x * x + y * y <= 15.0 ** 2
            or in_rect(x, y, -43, -33, -30, 30)                        # spawn deck
            or in_rect(x, y, -33.5, -10.5, 7.75, 12.25) or in_rect(x, y, -33.5, -10.5, -12.25, -7.75)  # connectors
            or in_rect(x, y, -33.5, 33.5, 24, 30)                      # north sky-bridge (Z 2)
            or in_rect(x, y, -4, 4, 14, 24.5)                          # north flank stair
            or any(in_orect(x, y, u[0] * 17.9, u[1] * 17.9, u[0], u[1], 3.8, 3.5) for u in (U1, U2)))  # stairwells + pads

def build():
    M, C = start_map("helios_relay")
    COL, VIS, INST, SPN, LGT = (C[k] for k in ("COL_Geometry", "VIS_Details", "INST_Props", "Spawns", "Lighting"))
    A = []

    # ---- centred: sanctuary ring r 15 (soot walkway, ivory inner floor), gyroscope rings, mast, clouds ----
    bm = bmesh.new()
    add_cyl(bm, 0, 0, 9.0, -0.6, 0.0, 48, 1, 0); add_ring(bm, 9.0, 15.0, 64, -0.6, 0.0, 0)
    add_ring(bm, 8.6, 9.0, 48, 0.0, 0.2, 1)                            # low ivory step around the Tree
    collision(finish_obj("COL_Sanctuary", bm, [M["SOOT"], M["BONE"]], COL))
    make_tree(C, M)
    from mathutils import Matrix
    bm = bmesh.new(); add_ring(bm, 2.45, 2.6, 48, -0.08, 0.08)
    for rot in (Matrix.Rotation(pi / 2, 3, "X"), Matrix.Rotation(pi / 2, 3, "X") @ Matrix.Rotation(pi / 2, 3, "Z")):
        vs = []
        tmp = bmesh.new(); add_ring(tmp, 2.45, 2.6, 48, -0.08, 0.08)
        for v in tmp.verts: v.co = rot @ v.co
        me_t = bpy.data.meshes.new("tmp"); tmp.to_mesh(me_t); tmp.free(); bm.from_mesh(me_t); bpy.data.meshes.remove(me_t)
    for v in bm.verts: v.co.z += 6.5                                   # rings span Z 4..9
    finish_obj("VIS_SolarRings", bm, [M["BRASS"]], VIS)
    bm = bmesh.new(); add_cyl(bm, 0, 0, 7.0, -25.0, -3.4, 32, 0); add_ring(bm, 14.4, 15.0, 64, -2.0, -0.6, 0)
    finish_obj("VIS_RelayMast", bm, [M["TITAN"]], VIS)
    bm = bmesh.new(); add_box(bm, 0, 0, -0.2, 600, 600, 0.2)
    finish_obj("VIS_CloudPlane", bm, [M["BONE"]], VIS, (0, 0, -25.0))

    # ---- underpass: X-shaped corridor at Z -3 under the ring, stairs up to (+-12, +-14) ----
    bm = bmesh.new(); add_cyl(bm, 0, 0, 14.2, -3.4, -3.0, 48, 0)
    collision(finish_obj("COL_UnderpassFloor", bm, [M["TITAN"]], COL))
    bm = bmesh.new()
    for u in (U1, U2):
        p = (-u[1], u[0])
        for s in (-1, 1):
            for r0, r1, top in ((3.6, 15.0, -0.6), (15.0, R_STAIR, 0.0)):
                L = r1 - r0; c = (u[0] * (r0 + L / 2) + p[0] * s * 2.7, u[1] * (r0 + L / 2) + p[1] * s * 2.7)
                add_extrude(bm, [(-L / 2, -3.0), (L / 2, -3.0), (L / 2, top), (-L / 2, top)], c, u, 0.4, 0)
        add_extrude(bm, stair_prof(12, 0.25, 0.36, -3.0), (u[0] * 14.1, u[1] * 14.1), u, 5.0, 1)   # 34.8 deg
        add_extrude(bm, [(0, -0.6), (3.0, -0.6), (3.0, 0.0), (0, 0.0)], (u[0] * R_STAIR, u[1] * R_STAIR), u, 7.0, 1)  # top pad
        for s in (-1, 1):                                              # walkways beside the stairwell
            c = (u[0] * 14.5 + p[0] * s * 3.25, u[1] * 14.5 + p[1] * s * 3.25)
            add_extrude(bm, [(0, -0.6), (R_STAIR - 14.5, -0.6), (R_STAIR - 14.5, 0.0), (0, 0.0)], c, u, 1.5, 1)
    A.append(collision(finish_obj("COL_Underpass_A", bm, [M["TITAN"], M["SOOT"]], COL)))

    # ---- spawn deck, mid connectors (4.5 m), north sky-bridge (Z 2, 6 m) + flank stair at (0, 19) ----
    bm = bmesh.new()
    add_box(bm, -38.0, 0, -0.6, 10.0, 60.0, 0.6, 0)
    for y in (27.0, -27.0): add_extrude(bm, stair_prof(8, 0.25, 0.5), (-37.0, y), (1, 0), 6.0, 0)   # to the bridges
    for y in (10.0, -10.0): add_box(bm, -22.0, y, -0.6, 22.5, 4.5, 0.6, 1)                         # X -33.25..-10.75
    A.append(collision(finish_obj("COL_Decks_A", bm, [M["BONE"], M["SOOT"]], COL)))
    bm = bmesh.new()
    add_box(bm, 0, 27.0, 1.6, 66.0, 6.0, 0.4, 0)                       # bridge X -33..33, Y 24..30
    add_box(bm, 0, 16.75, -0.6, 8.0, 4.5, 0.6, 0)                      # ring -> stair landing Y 14.5..19
    add_extrude(bm, stair_prof(8, 0.25, 0.5), (0, 19.0), (0, 1), 8.0, 0)   # Y 19..23 (26.6 deg)
    add_box(bm, 0, 23.5, 1.6, 8.0, 1.0, 0.4, 0)
    A.append(collision(finish_obj("COL_SkyBridge_A", bm, [M["SOOT"]], COL)))

    # ---- curved relay pylon at (-15, 0): 2.5 deep x 3.5 wide x 14 m ----
    bm = bmesh.new()
    add_box(bm, 0, 0, 0, 2.5, 3.5, 9.0, 0); add_box(bm, 0, 0, 9.0, 2.0, 2.6, 3.0, 0); add_box(bm, 0, 0, 12.0, 1.0, 1.2, 2.0, 1)
    for sx in (-1, 1): add_box(bm, sx * 1.28, 0, 0.5, 0.08, 1.0, 11.0, 1)
    for z, w, d in ((0.0, 2.7, 3.7), (8.8, 2.7, 3.7)): add_box(bm, 0, 0, z, w, d, 0.3, 2)
    A.append(collision(finish_obj("COL_Pylon_A", bm, [M["BONE"], M["TITAN"], M["BRASS"]], COL, (-15.0, 0, 0))))

    # ---- waist cover 1.1 m: relay consoles (linked) + angled shield bases ----
    bm = bmesh.new(); add_box(bm, 0, 0, 0, 1.6, 0.8, 1.0, 0); add_box(bm, 0, 0, 1.0, 1.5, 0.7, 0.1, 1)
    co = None
    for k, (x, y, z, r) in enumerate(((-7.78, 7.78, 0, 3 * pi / 4), (-7.78, -7.78, 0, 5 * pi / 4),
                                      (-20.0, 26.0, 2.0, 0), (8.0, 28.0, 2.0, 0)), 1):
        co = collision(finish_obj("COL_CONSOLE_A1", bm, [M["TITAN"], M["STORM"]], COL, (x, y, z), r) if co is None
                       else place("COL_CONSOLE_A%d" % k, co.data, COL, (x, y, z), r))
        co["instance"] = "INST_CONSOLE"; A.append(co)
    bm = bmesh.new(); add_box(bm, 0, 0, 0, 3.0, 0.6, 1.0, 0); add_box(bm, 0, 0, 1.0, 3.0, 0.3, 0.1, 1)
    sb = None
    for k, (x, y, r) in enumerate(((-24.0, 10.0, radians(30)), (-27.0, -10.0, radians(-30))), 1):
        sb = collision(finish_obj("COL_SHIELDBASE_A1", bm, [M["TITAN"], M["EMBER"]], COL, (x, y, 0), r) if sb is None
                       else place("COL_SHIELDBASE_A%d" % k, sb.data, COL, (x, y, 0), r))
        sb["instance"] = "INST_SHIELDBASE"; A.append(sb)

    # ---- visual: shield panels on the bridge edge, under-deck struts ----
    bm = bmesh.new()
    for x in range(-30, 31, 6):
        add_box(bm, x, 29.8, 2.0, 5.0, 0.08, 2.2, 0)
        add_box(bm, x, 29.8, 4.2, 5.0, 0.12, 0.08, 1); add_box(bm, x, 29.8, 2.0, 5.0, 0.12, 0.08, 2)
    A.append(finish_obj("VIS_ShieldPanels_A", bm, [M["GLASS"], M["STORM"], M["EMBER"]], VIS))
    bm = bmesh.new(); add_box(bm, 0, 0, -2.6, 0.3, 6.0, 0.3)
    for sy in (-1, 1): add_box(bm, 0, sy * 2.85, -2.6, 0.3, 0.3, 2.6)
    add_box(bm, 0, 0, -2.6, 0.2, 0.2, 2.6)
    st = None
    for k, x in enumerate(range(-30, 31, 6), 1):
        st = (finish_obj("INST_STRUT_A1", bm, [M["TITAN"]], INST, (x, 27.0, 1.6)) if st is None
              else place("INST_STRUT_A%d" % k, st.data, INST, (x, 27.0, 1.6)))
        A.append(st)

    A.append(add_point("PT_Relay_A1", LGT, (-20.0, 10.0, 5.0), (1.0, 0.9, 0.75), 1200))
    A.append(add_point("PT_Relay_A2", LGT, (-12.0, 14.0, -1.5), (0.6, 0.75, 1.0), 300))

    for k, y in enumerate((-8.0, -4.0, 0.0, 4.0, 8.0), 1):
        A.append(make_spawn("SPAWN_A_%d" % k, SPN, (-38.0, y, 0.0), 0.0))

    # ---- spawn screen: 3.5 m tall baffle in front of the five spawns (tall cover; mirror = Team B) ----
    bm = bmesh.new(); add_box(bm, -35.0, 0, 0.0, 0.8, 18.0, 3.5, 0); add_box(bm, -35.0, 0, 3.4, 1.0, 18.2, 0.2, 1)
    A.append(collision(finish_obj("COL_SpawnScreen_A", bm, [M["TITAN"], M["BRASS"]], COL)))

    mirror_all(A)
    make_edge_barriers("COL_BARRIER_SkyEdges", COL, lambda x, y: _walk_a(x, y) or _walk_a(-x, -y), 44.0, 34.0)
    make_sun_and_world(LGT, (1.0, 0.95, 0.85), "#a9c8e8", mist=0.001)
    finish_map()


if __name__ == "__main__":
    build()
