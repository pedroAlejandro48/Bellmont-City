"""Restaurant take-out packs (foodpack.glb): bag, cup, bottle, sign, tray, big, holder, flatBag. Origins at the base, the printed side +z; materials keep the game's names."""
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

def lathe(name, prof, m, seg=40):
    """A solid of revolution round the game's y axis from a profile [(r, y)], like three's LatheGeometry."""
    bm = bmesh.new(); rings = []
    for k in range(seg):
        a = 2 * math.pi * k / seg
        rings.append([bm.verts.new(G(r * math.sin(a), y, r * math.cos(a))) for (r, y) in prof])
    for k in range(seg):
        A, B = rings[k], rings[(k + 1) % seg]
        for i in range(len(prof) - 1):
            q = [A[i], A[i + 1], B[i + 1], B[i]]
            if len({id(v) for v in q}) == 4:
                try: bm.faces.new(q)
                except ValueError: pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.data.materials.append(m)
    bpy.context.view_layer.objects.active = o
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))
    return o

def tube(name, pts, r, m, res=3):
    """A round tube along game points (a curve with a bevel), made a mesh."""
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = res; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts): p.co = (*G(*q), 1)
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    for x in bpy.context.selected_objects: x.select_set(False)
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object; o.data.materials.clear(); o.data.materials.append(m); smooth(o); return o

def arc(c, r, a0, a1, plane, n=24):
    """Points of an arc of radius r round c; plane 'xy' / 'xz' / 'zy' (game axes), angle from the first axis."""
    out = []
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n; u, v = r * math.cos(a), r * math.sin(a)
        x, y, z = c
        out.append((x + u, y + v, z) if plane == 'xy' else (x + u, y, z + v) if plane == 'xz' else (x, y + v, z + u))
    return out


def run():
    reset()
    kraft = mat("kraft", srgb('#c8a27a'), 0.7); kraftDark = mat("kraftDark", srgb('#a8835c'), 0.71)
    sticker = mat("sticker", srgb('#d23b2f'), 0.6); cup = mat("cup", srgb('#ffffff'), 0.5); lid = mat("lid", srgb('#f8f8f6'), 0.35)
    plastic = mat("bottlePlastic", srgb('#dff1ff'), 0.08, alpha=0.35); water = mat("water", srgb('#9fd3f5'), 0.05, alpha=0.45)
    label = mat("bottleLabel", srgb('#1e78c8'), 0.52); cap = mat("bottleCap", srgb('#1565c0'), 0.4)
    base = mat("signBase", srgb('#2b2b2b'), 0.42); card = mat("signCard", srgb('#fafafa'), 0.36)
    number = mat("number", srgb('#ffffff'), 0.5); brand = mat("brand", srgb('#ffffff'), 0.5)
    trayTop = mat("trayTop", srgb('#6b4a2f'), 0.62); handle = mat("handle", srgb('#b48e66'), 0.9); holder = mat("tray", srgb('#9e9585'), 0.95)
    keep_uv(number, brand)

    def paper_bag(w, h, d, m, crease):
        out = [bc("body", (0, h / 2, 0), (w, h, d), m, 0.004, 2)]
        # The side gussets folded in: a shallow V on each end, and the base's fold line.
        for s in (-1, 1):
            out.append(bc("gusset", (s * (w / 2 + 0.0005), h * 0.48, 0), (0.002, h * 0.9, 0.006), crease, 0.0008))
            out.append(bc("pleat", (s * (w / 2 - 0.02), 0.012, 0), (0.002, 0.02, d * 0.9), crease, 0.0006))
        return out

    # The small bag: kraft, its top rolled over twice, the place's sticker sealing it (bag 0.24 × 0.3 × 0.15).
    w, h, d = 0.24, 0.3, 0.15
    b = paper_bag(w, h - 0.05, d, kraft, kraftDark)
    b.append(bc("fold", (0, h - 0.035, 0), (w - 0.006, 0.03, d * 0.34), kraftDark, 0.008, 3))
    b.append(bc("fold2", (0, h - 0.012, 0.004), (w - 0.012, 0.024, d * 0.28), kraftDark, 0.008, 3))
    b.append(bc("sticker", (0, h - 0.06, d * 0.17 + 0.0015), (0.06, 0.04, 0.003), sticker, 0.0008))
    node("bag", b)

    # The to-go cup: tapered paper wall, a printed sleeve, the snap-on lid with its rim, dome and sip tab.
    c = [lathe("cup", [(0, 0.001), (0.035, 0.0), (0.036, 0.003), (0.046, 0.15), (0.0435, 0.15), (0.034, 0.006), (0, 0.006)], cup, 40)]
    c.append(lathe("sleeve", [(0.0395, 0.04), (0.0402, 0.0405), (0.0447, 0.0995), (0.0440, 0.1)], sticker, 40))
    c.append(lathe("lidRim", [(0, 0.148), (0.0485, 0.148), (0.0505, 0.152), (0.0505, 0.158), (0.047, 0.161), (0.046, 0.159)], lid, 40))
    c.append(lathe("lidDome", [(0.046, 0.159), (0.04, 0.17), (0.036, 0.173), (0, 0.173)], lid, 40))
    c.append(bc("lidTab", (0, 0.176, 0.03), (0.022, 0.006, 0.016), lid, 0.002, 2))
    node("cup", c)

    # The bottle of water: ribbed clear plastic, the water inside, a wrapped label, the neck ring and a ridged cap.
    prof = [(0, 0.0), (0.03, 0.0), (0.034, 0.006)]
    for i in range(9):
        y = 0.012 + i * 0.016; prof += [(0.034, y), (0.0325, y + 0.004), (0.034, y + 0.008)]
    prof += [(0.034, 0.152), (0.031, 0.168), (0.022, 0.185), (0.0145, 0.196), (0.0135, 0.214), (0.016, 0.215), (0.016, 0.217), (0.0135, 0.218)]
    o = [lathe("bottle", prof, plastic, 40)]
    o.append(lathe("water", [(0, 0.003), (0.031, 0.003), (0.031, 0.119), (0, 0.119)], water, 32))
    o.append(lathe("label", [(0.0352, 0.055), (0.0352, 0.105)], label, 40))
    o.append(lathe("cap", [(0.0155, 0.214), (0.0158, 0.2155), (0.0158, 0.229), (0.0145, 0.2305), (0, 0.2305)], cap, 24))
    node("bottle", o)

    # The table number: a black base and a white card standing in it, the number printed on both faces.
    s = [bc("base", (0, 0.006, 0), (0.09, 0.012, 0.06), base, 0.003, 2)]
    s.append(bc("card", (0, 0.072, 0), (0.085, 0.12, 0.006), card, 0.0015, 2))
    s.append(plane("numF", 0.08, 0.08, (0, 0.075, 0.0035), number))
    s.append(plane("numB", 0.08, 0.08, (0, 0.075, -0.0035), number, ry=math.pi))
    node("sign", s)

    # The serving tray: a moulded tray with a raised lip and rounded corners (0.56 × 0.42, top at 0.016).
    t = [bc("tray", (0, 0.006, 0), (0.56, 0.012, 0.42), trayTop, 0.004, 2)]
    for sx, sz, ww, dd in ((0, 1, 0.56, 0.014), (0, -1, 0.56, 0.014), (1, 0, 0.014, 0.42), (-1, 0, 0.014, 0.42)):
        t.append(bc("lip", (sx * (0.28 - 0.007), 0.012, sz * (0.21 - 0.007)), (ww, 0.012, dd), trayTop, 0.005, 3))
    node("tray", t)

    # The big handled bag (0.4 × 0.36 × 0.22): kraft, the printed side to +z, two twisted-paper handles.
    w, h, d = 0.4, 0.36, 0.22
    g = paper_bag(w, h, d, kraft, kraftDark)
    g.append(bc("hem", (0, h - 0.015, 0), (w + 0.001, 0.03, d + 0.001), kraftDark, 0.002))
    g.append(plane("print", 0.28, 0.28, (0, h * 0.5, d / 2 + 0.0025), brand))
    for z in (-0.06, 0.06):
        pts = [(-0.0825 * math.cos(math.pi * i / 20), h + 0.109 * math.sin(math.pi * i / 20), z) for i in range(21)]
        g.append(tube("handle", pts, 0.009, handle, 2))
    node("big", g)
    # Inside the big bag: the four-cup carrier (pulp), and a small bag lying flat (scaled to fit).
    node("holder", [bc("holder", (0, 0, 0), (0.2, 0.05, 0.19), holder, 0.01, 3)])
    node("flatBag", [bc("flat", (0, 0, 0), (0.1, 0.04, 1.0), kraftDark, 0.008, 3)])

    export("foodpack")

run()
