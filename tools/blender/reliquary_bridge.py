"""
SLINGER - THE RELIQUARY BRIDGE (1v1 duel arena). Blender bpy build script.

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
    "SOOT":   "#1c1d21", "BONE":  "#e8dcc0", "TITAN": "#2b303a", "BRASS": "#b89352",
    "GLASS":  "#cfe8f0", "EMBER": "#ff7a2a", "STORM": "#6aa8ff",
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
# MAP 1: THE RELIQUARY BRIDGE  (30 x 20 m deck, open sky over a misty abyss)
# ============================================================================
def build():
    clear_scene()
    bpy.context.scene.unit_settings.system = "METRIC"
    bpy.context.scene.unit_settings.scale_length = 1.0
    bpy.context.scene["slinger_map"] = "reliquary_bridge"
    M = make_materials()
    C = make_collections()
    COL, VIS, INST, SPN, LGT = (C[k] for k in ("COL_Geometry", "VIS_Details", "INST_Props", "Spawns", "Lighting"))

    # ---- centred, self-symmetric pieces (built once) -----------------------
    bm = bmesh.new(); add_box(bm, 0, 0, -1.0, 30, 20, 1.0)            # deck top at Z = 0
    collision(finish_obj("COL_Floor", bm, [M["SOOT"]], COL))

    bm = bmesh.new()                                                   # monolith 2.5 x 4.0 x 3.5
    add_box(bm, 0, 0, 0, 2.5, 4.0, 3.2, 0)                             # ivory body
    add_box(bm, 0, 0, 3.2, 2.64, 4.14, 0.3, 1)                         # brass crown (top = 3.5)
    add_box(bm, 0, 0, 0, 2.64, 4.14, 0.25, 1)                          # brass plinth
    add_box(bm, 0, 0, 1.55, 2.6, 4.1, 0.1, 1)                          # brass mid band
    for sx in (-1, 1):
        add_box(bm, sx * 1.25, 0, 0.6, 0.06, 1.2, 2.0, 2)               # ember slit
    collision(finish_obj("COL_Monolith", bm, [M["BONE"], M["BRASS"], M["EMBER"]], COL))

    bm = bmesh.new(); add_box(bm, 0, 0, -0.5, 400, 400, 0.5)           # dark abyss
    finish_obj("VIS_AbyssPlane", bm, [M["SOOT"]], VIS, (0, 0, -15.0))

    # ---- Team A half (X <= 0, or straddling pieces built on +Y), then mirrored ----
    pairs = []

    bm = bmesh.new()                                                   # L cover, 2.2 m
    add_box(bm, 0, 0, 0, 4.0, 0.6, 2.2)                                # long leg along X
    add_box(bm, -1.7, -1.5, 0, 0.6, 2.4, 2.2)                          # short leg toward centre line
    pairs.append(collision(finish_obj("COL_CoverL_A", bm, [M["BONE"]], COL, (-6.5, 4.5, 0))))

    bm = bmesh.new()                                                   # waist cover, 1.1 m
    add_box(bm, 0, 0, 0, 2.4, 1.0, 1.04, 0)
    add_box(bm, 0, 0, 1.04, 2.5, 1.1, 0.06, 1)
    pairs.append(collision(finish_obj("COL_CoverWaist_A", bm, [M["BONE"], M["BRASS"]], COL, (-4.0, -7.0, 0))))

    # invisible edge barriers (4.5 m): long sides Y = +-10, ends X = +-15
    pairs.append(make_barrier("COL_BARRIER_Side_A", COL, (0, 10.15, 0), 0, 30.6, 0.3, 4.5))
    pairs.append(make_barrier("COL_BARRIER_End_A", COL, (-15.15, 0, 0), 0, 0.3, 20.6, 4.5))

    bm = bmesh.new()                                                   # brass railing (visual)
    for i in range(15):
        add_box(bm, -14 + 2 * i, 0, 0, 0.1, 0.1, 1.1)
    add_box(bm, 0, 0, 1.04, 29.6, 0.1, 0.08)
    add_box(bm, 0, 0, 0.52, 29.6, 0.06, 0.06)
    pairs.append(finish_obj("VIS_Railing_A", bm, [M["BRASS"]], VIS, (0, 9.7, 0)))

    bm = bmesh.new(); add_box(bm, 0, 0, 0, 27.0, 0.25, 0.04)           # ember edge strip
    pairs.append(finish_obj("VIS_EmberStrip_Edge_A", bm, [M["EMBER"]], VIS, (0, 9.0, -0.02)))
    bm = bmesh.new(); add_box(bm, 0, 0, 0, 8.0, 0.2, 0.04)             # ember centre lane
    pairs.append(finish_obj("VIS_EmberStrip_Lane_A", bm, [M["EMBER"]], VIS, (-7.0, 0, -0.02)))

    # ---- INST_ARCH: ceremonial arch, apex Z = 10, legs on the deck edges ----
    a_o, b_o, a_i, b_i, zc, seg = 10.0, 6.0, 9.0, 5.0, 4.0, 24
    prof = [(-a_o, 0.0)]
    prof += [(-a_o * math.cos(pi * k / seg), zc + b_o * math.sin(pi * k / seg)) for k in range(seg + 1)]
    prof += [(a_o, 0.0), (a_i, 0.0)]
    prof += [(-a_i * math.cos(pi * k / seg), zc + b_i * math.sin(pi * k / seg)) for k in range(seg, -1, -1)]
    prof += [(-a_i, 0.0)]
    bm = bmesh.new(); add_prism_yz(bm, prof, -0.6, 0.6, 0)
    add_box(bm, 0, 0, 9.0, 1.4, 1.2, 1.2, 1)                           # brass keystone
    for sy in (-1, 1):
        add_box(bm, 0, sy * 9.5, 0, 1.4, 1.3, 0.4, 1)                  # brass leg bases
    arch = finish_obj("INST_ARCH_A1", bm, [M["BONE"], M["BRASS"]], INST, (-11.0, 0, 0))
    pairs.append(arch)
    pairs.append(place("INST_ARCH_A2", arch.data, INST, (-3.0, 0, 0)))

    # ---- INST_LANTERN: hanging ember lanterns under each arch ----
    bm = bmesh.new()
    add_box(bm, 0, 0, -1.2, 0.05, 0.05, 1.2, 0)                        # chain
    add_box(bm, 0, 0, -1.3, 0.5, 0.5, 0.1, 0)                          # cap
    add_box(bm, 0, 0, -2.2, 0.5, 0.5, 0.1, 0)                          # base
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        add_box(bm, sx * 0.22, sy * 0.22, -2.1, 0.06, 0.06, 0.8, 0)    # cage posts
    add_box(bm, 0, 0, -2.05, 0.32, 0.32, 0.7, 1)                       # ember core
    lan, k = None, 0
    for ax in (-11.0, -3.0):
        for ly in (-6.0, 0.0, 6.0):
            z = zc + b_i * math.sqrt(max(0.0, 1 - (ly / a_i) ** 2))     # arch intrados height
            k += 1
            if lan is None:
                lan = finish_obj("INST_LANTERN_A1", bm, [M["BRASS"], M["EMBER"]], INST, (ax, ly, z))
                pairs.append(lan)
            else:
                pairs.append(place("INST_LANTERN_A%d" % k, lan.data, INST, (ax, ly, z)))

    # ---- lights (Team A) ----
    pairs.append(add_point("PT_Ember_A", LGT, (-9.0, 3.0, 6.0), (1.0, 0.55, 0.3), 600))

    # ---- mirror everything for Team B ----
    for ob in pairs:
        mirror(ob, ob.name[::-1].replace("A_", "B_", 1)[::-1])

    # ---- spawns ----
    make_spawn("SPAWN_A_1", SPN, (-12.5, 0.0, 0.0), 0.0)
    make_spawn("SPAWN_B_1", SPN, (12.5, 0.0, 0.0), 180.0)

    make_sun_and_world(LGT, (1.0, 0.93, 0.82), "#0e1016", mist=0.006)
    verify_point_symmetry(); report(); export_glb()


if __name__ == "__main__":
    build()
