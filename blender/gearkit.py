"""Gym gear, the grocery basket and candies (gearkit.glb).
barbell (axis x, centred), dumbbell (held: handle along x, plates r 0.052), basket (origin at the handles' middle,
floor 0.24 below, open top), candyBar/candyCups/candyTin (lying flat, origin bottom middle, the wrapper's picture on
top, its top toward -z), candyBag (a pillow pack), candyPop (stick and a lollipop). Materials keep the game's names:
steel, plate, grip, basket, wrapper, stick, pop."""
from props import *
import bmesh
def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def G(x, y, z): return (x, -z, y)

def bc(name, c, size, m, bev=0.0, seg=2, rot=(0, 0, 0)):
    return box(name, (size[0], size[2], size[1]), G(*c), m, bevel=bev, seg=seg, rot=rot)

def bar(name, a, b, r, m, seg=12):
    a = Vector(G(*a)); b = Vector(G(*b)); d = b - a
    o = cyl(name, r, d.length, (a + b) / 2, m, seg)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    smooth(o); return o

def plane(name, w, h, c, m, rx=0.0, ry=0.0, nx=1, ny=1, wave=0.0):
    """A picture plane w × h facing +z (game), 0..1 UVs upright; optionally waved along x (a flag)."""
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=nx, y_subdivisions=ny, size=1)
    o = bpy.context.active_object; o.name = name
    for v in o.data.vertices:
        x, y = v.co.x, v.co.y
        v.co = Vector((x * w, y * h, wave * math.sin((x + 0.5) * math.pi * 2.2) * (x + 0.5)))
    o.rotation_euler = (math.pi / 2 + rx, 0, ry); o.location = G(*c)
    o.data.materials.append(m); apply_mods(o) if False else None
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    flip_v(o)
    return o

def frame(name, w, h, t, depth, c, m, bev=0.004):
    """A moulded frame round a w × h opening, rails t wide, `depth` deep, centred at c."""
    x, y, z = c
    return [bc(name, (x, y + (h + t) / 2, z), (w + 2 * t, t, depth), m, bev, 3), bc(name, (x, y - (h + t) / 2, z), (w + 2 * t, t, depth), m, bev, 3),
            bc(name, (x + (w + t) / 2, y, z), (t, h, depth), m, bev, 3), bc(name, (x - (w + t) / 2, y, z), (t, h, depth), m, bev, 3)]

def rug(name, w, d, m, border, round_=False):
    if round_:
        o = cyl(name, w / 2, 0.012, G(0, 0.006, 0), m, 64); b = bpy.data.objects.new  # noqa
        r = cyl(name + "Edge", w / 2 + 0.01, 0.008, G(0, 0.004, 0), border, 64)
        return [o, r]
    return [bc(name, (0, 0.006, 0), (w - 0.06, 0.012, d - 0.06), m, 0.004), bc(name + "Edge", (0, 0.004, 0), (w, 0.008, d), border, 0.003)]

def keep_uv(*mats):
    """Pictures the game draws on these faces: a tiny white image keeps their UVs through the optimizer (which drops
    UVs nothing samples). These materials are always swapped for the game's own."""
    img = bpy.data.images.get("uvkeep") or bpy.data.images.new("uvkeep", 2, 2)
    img.pixels = [1.0] * 16
    for i, m in enumerate(mats):
        # (Each a hair rougher than the last, so the optimizer never merges them into one material.)
        m.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = 0.5 + 0.01 * i
        nt = m.node_tree; t = nt.nodes.new("ShaderNodeTexImage"); t.image = img
        nt.links.new(t.outputs["Color"], nt.nodes.get("Principled BSDF").inputs["Base Color"])

def flip_v(o):
    """The game's drawn pictures are three CanvasTextures (flipY on), the opposite of glTF's UV convention: flip V."""
    for l in o.data.uv_layers.active.data: l.uv = (l.uv[0], 1 - l.uv[1])


def bar(name, a, b, r, m, seg=12):
    a = Vector(G(*a)); b = Vector(G(*b)); d = b - a
    o = cyl(name, r, d.length, (a + b) / 2, m, seg)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    smooth(o); return o

def tube(name, pts, r, m, res=3):
    """A round tube along game points (a curve with a bevel), made a mesh."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = res; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts): p.co = (*G(*q), 1)
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    for x in bpy.context.selected_objects: x.select_set(False)
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object; o.data.materials.clear(); o.data.materials.append(m); smooth(o); return o

def disc(name, x, r, t, m, seg=28, hole=0.0, bev=0.0):
    """A plate on the x axis (game) at x, radius r, thickness t."""
    o = bar(name, (x - t / 2, 0, 0), (x + t / 2, 0, 0), r, m, seg)
    if bev:
        mod = o.modifiers.new("b", 'BEVEL'); mod.width = bev; mod.segments = 2; apply_mods(o); smooth(o)
    return o

def top_uv(o, w, d):
    """The wrapper picture seen from above: u along x, the picture's top toward -z (game), as three's box top."""
    me = o.data; uv = me.uv_layers.active or me.uv_layers.new()
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = o.matrix_world @ me.vertices[me.loops[li].vertex_index].co   # Blender: x, y = -z(game), z = up
            uv.data[li].uv = (v.x / w + 0.5, v.y / d + 0.5)
    flip_v(o)

def pillow(name, w, h, d, m, fin=0.012, pinch=0.6):
    """A sealed wrapper: a box rounded into a pillow, its two ends pressed flat into crimped fins along x."""
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=24, y_subdivisions=10, size=1)
    o = bpy.context.active_object; o.name = name
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.solidify(bm, geom=bm.faces[:], thickness=1.0)
    bm.to_mesh(o.data); bm.free()
    for v in o.data.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z            # x, y in -0.5..0.5, z in -1..0
        zz = z + 0.5                                   # -0.5..0.5
        ex = max(0.0, (abs(x) - (0.5 - fin / w)) / (fin / w))   # 0 in the body, 1 at the fin's end
        bulge = math.cos(min(1, abs(y) * 2) * math.pi / 2) ** 0.35
        th = h * (0.55 + 0.45 * bulge) * (1 - ex * 0.92)
        crimp = 0.0006 * math.sin(y * 120) * ex
        v.co = Vector((x * w, y * d, (zz * th) + h / 2 + crimp))
    o.data.materials.append(m)
    mod = o.modifiers.new("s", 'SUBSURF'); mod.levels = 1; apply_mods(o)
    smooth(o, 1.0); return o

def run():
    reset()
    steel = mat("steel", srgb('#c9ccd2'), 0.28, 0.85); plate = mat("plate", srgb('#1d1e22'), 0.55, 0.2)
    grip = mat("grip", srgb('#3a3c42'), 0.8); basket = mat("basket", srgb('#d83a32'), 0.55)
    wrapper = mat("wrapper", srgb('#ffffff'), 0.35, 0.15); stick = mat("stick", srgb('#fafafa'), 0.5)
    pop = mat("pop", srgb('#ff5fa8'), 0.15)
    keep_uv(wrapper)

    # The barbell: knurled bar, sleeves, collars, a bumper plate with a raised hub each side, spring clips.
    b = [bar("bar", (-0.65, 0, 0), (0.65, 0, 0), 0.014, steel, 12)]
    for s in (-1, 1):
        b.append(bar("sleeve", (s * 0.63, 0, 0), (s * 0.99, 0, 0), 0.025, steel, 16))
        b.append(disc("collar", s * 0.66, 0.04, 0.03, steel, 18, bev=0.004))
        b.append(disc("bumper", s * 0.71, 0.215, 0.05, plate, 40, bev=0.008))
        b.append(disc("hub", s * 0.71, 0.06, 0.056, steel, 20, bev=0.003))
        b.append(disc("clip", s * 0.745, 0.035, 0.02, steel, 14, bev=0.003))
    node("barbell", b)

    # The dumbbell: a knurled grip, inner collars, hexagonal rubber heads.
    d = [bar("handle", (-0.068, 0, 0), (0.068, 0, 0), 0.016, grip, 12)]
    for s in (-1, 1):
        d.append(disc("collar", s * 0.067, 0.022, 0.006, steel, 14, bev=0.001))
        h = disc("head", s * 0.1, 0.052, 0.07, plate, 6, bev=0.006)
        h.rotation_mode = 'QUATERNION'; d.append(h)
        d.append(disc("cap", s * 0.1355, 0.026, 0.002, steel, 16))
    node("dumbbell", d)

    # The shopping basket: a moulded tray with slotted walls, a rim, two folding handles meeting overhead.
    k = []
    F = -0.26
    k.append(bc("floor", (0, F + 0.01, 0), (0.40, 0.02, 0.26), basket, 0.006))
    for s in (-1, 1):
        # Long walls with slots (posts between), short walls likewise.
        k.append(bc("rimL", (0, F + 0.17, s * 0.14), (0.43, 0.02, 0.018), basket, 0.006))
        k.append(bc("baseL", (0, F + 0.035, s * 0.135), (0.41, 0.03, 0.012), basket, 0.003))
        k.append(bc("midL", (0, F + 0.105, s * 0.137), (0.41, 0.012, 0.012), basket, 0.003))
        for i in range(9):
            x = -0.2 + i * 0.05
            k.append(bc("post", (x, F + 0.1, s * 0.137 + s * 0.0005), (0.012, 0.14, 0.011), basket, 0.002))
        k.append(bc("rimS", (s * 0.21, F + 0.17, 0), (0.018, 0.02, 0.28), basket, 0.006))
        k.append(bc("baseS", (s * 0.205, F + 0.035, 0), (0.012, 0.03, 0.27), basket, 0.003))
        for i in range(5):
            z = -0.11 + i * 0.055
            k.append(bc("post", (s * 0.207, F + 0.1, z), (0.011, 0.14, 0.012), basket, 0.002))
        for z in (-1, 1):
            k.append(bc("corner", (s * 0.205, F + 0.1, z * 0.135), (0.02, 0.15, 0.02), basket, 0.006))
        # The handle: pivots on the long rim's ends, folding up and in to meet its twin over the middle, where the
        # hand holds them (top at y 0).
        pts = []
        for i in range(25):
            a = math.pi * i / 24; up = math.sin(a)
            pts.append((-0.13 * math.cos(a), -0.09 + 0.093 * up, s * (0.14 - 0.12 * up ** 0.7)))
        k.append(tube("handle", pts, 0.009, basket, 2))
        for x in (-0.13, 0.13): k.append(bc("pivot", (x, -0.09, s * 0.146), (0.02, 0.02, 0.008), basket, 0.003))
    node("basket", k)

    # Candies, lying flat (origin at the bottom middle).
    o = pillow("bar", 0.14, 0.018, 0.05, wrapper, fin=0.012); top_uv(o, 0.14, 0.05); node("candyBar", [o])
    o = bc("cups", (0, 0.011, 0), (0.1, 0.022, 0.06), wrapper, 0.004, 3); top_uv(o, 0.1, 0.06); node("candyCups", [o])
    o = bc("tin", (0, 0.012, 0), (0.07, 0.024, 0.045), wrapper, 0.008, 4); top_uv(o, 0.07, 0.045)
    rim = bc("tinRim", (0, 0.0215, 0), (0.0715, 0.003, 0.0465), steel, 0.0012, 2)
    node("candyTin", [o, rim])
    # The bag: a pillow standing up (its top toward +y), a fin seal at the top and the bottom.
    o = pillow("bag", 0.12, 0.042, 0.12, wrapper, fin=0.01)
    o.rotation_euler = (0, 0, 0)
    for v in o.data.vertices:
        x, y, z = v.co           # lying: x across, y front-back, z up → standing: x across, z = up, y = thickness
        v.co = Vector((y, z - 0.021, x + 0.06))
    me = o.data; uv = me.uv_layers.active
    for poly in me.polygons:
        for li in poly.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            uv.data[li].uv = (v.x / 0.12 + 0.5, 1 - (v.z / 0.12))
    flip_v(o)
    node("candyBag", [o])
    p = [bar("stick", (0, 0, 0), (0, 0.1, 0), 0.003, stick, 8)]
    o = sphere("pop", 1.0, G(0, 0.115, 0), pop, 20, 12, scale=(0.024, 0.012, 0.024)); smooth(o); p.append(o)
    node("candyPop", p)

    # The plastic grocery bag (origin at the top of its loop): a pear-shaped lathe, creased all over, gathered into
    # pleats toward the top; the handle a flat loop. (The game scales the body as it fills.)
    bagm = mat("bag", srgb('#f4f4f2'), 0.6)
    P = [(0.001, -0.43), (0.06, -0.426), (0.105, -0.41), (0.137, -0.38), (0.152, -0.335), (0.15, -0.29), (0.136, -0.245), (0.114, -0.205), (0.092, -0.172), (0.074, -0.15), (0.058, -0.136), (0.03, -0.128), (0.001, -0.126)]
    # (Finer rows between the profile's points.)
    prof = []
    for i in range(len(P) - 1):
        for k in range(4):
            t = k / 4; prof.append((P[i][0] + (P[i + 1][0] - P[i][0]) * t, P[i][1] + (P[i + 1][1] - P[i][1]) * t))
    prof.append(P[-1])
    bm = bmesh.new(); seg = 48; rings = []
    for k in range(seg):
        a = 2 * math.pi * k / seg; ring = []
        for (r, y) in prof:
            up = max(0.0, min(1.0, (y + 0.25) / 0.12))           # 0 low down, 1 at the gathered top
            crease = 0.035 * math.sin(7 * a + y * 40) * math.sin(3 * a - y * 25)
            pleat = 0.16 * up * math.sin(11 * a) ** 2
            rr = r * (1 + crease - pleat)
            ring.append(bm.verts.new(G(rr * math.sin(a), y, rr * math.cos(a))))
        rings.append(ring)
    for k in range(seg):
        A, B = rings[k], rings[(k + 1) % seg]
        for i in range(len(prof) - 1): bm.faces.new((A[i], A[i + 1], B[i + 1], B[i]))
    me = bpy.data.meshes.new("plasticBag"); bm.normal_update(); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("plasticBag", me); bpy.context.collection.objects.link(o); o.data.materials.append(bagm)
    for x in bpy.context.selected_objects: x.select_set(False)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    smooth(o, 1.2)
    node("plasticBag", [o])
    bpy.ops.mesh.primitive_torus_add(major_radius=0.072, minor_radius=0.014, major_segments=36, minor_segments=8)
    t = bpy.context.active_object; t.name = "loop"; t.rotation_euler = (math.pi / 2, 0, 0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    for v in t.data.vertices: v.co.y *= 0.35       # a flat band (thin front to back)
    t.data.materials.append(bagm); smooth(t, 1.2)
    node("bagLoop", [t])

    export("gearkit")

run()
