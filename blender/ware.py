"""Kitchenware and cans (ware.glb), each with its origin at its bottom middle like the code's WareModel/CanModel:
pot, pan (handle along +x), plate, bowl, cup, glass, silverware; `can` (labelled side with three's cylinder UVs,
steel ends, the top rim) and `canLid` (in its hinge frame at the back edge, with the pull ring). Materials keep
PantryModels' names (pot2, pot, handle, panDark, porcelain, porcelain2, rim, mug2, mug, clear, steel, ring) and
`canLabel` (each can's drawn label)."""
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

def plane(name, w, h, c, m, rx=0.0, ry=0.0):
    bpy.ops.mesh.primitive_plane_add(size=1)
    o = bpy.context.active_object; o.name = name
    for v in o.data.vertices: v.co = Vector((v.co.x * w, v.co.y * h, 0))
    o.rotation_euler = (math.pi / 2 + rx, 0, ry); o.location = G(*c); o.data.materials.append(m)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    return o

def outline_solid(name, pts, z0, z1, m, bev=0.008):
    """A flat solid: the closed outline pts (game x, y) between game z0 and z1."""
    bm = bmesh.new()
    lo = [bm.verts.new(G(x, y, z0)) for (x, y) in pts]; hi = [bm.verts.new(G(x, y, z1)) for (x, y) in pts]
    bm.faces.new(lo[::-1]); bm.faces.new(hi)
    n = len(pts)
    for i in range(n): bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i]))
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.data.materials.append(m)
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    mod = o.modifiers.new("b", 'BEVEL'); mod.width = bev; mod.segments = 3; mod.limit_method = 'ANGLE'; apply_mods(o)
    smooth(o); return o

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

def can_body(name, R, H, label, steel, seg=32):
    """The can's side with three's cylinder UVs (u from +z toward +x round it, v up) and steel ends."""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new("UVMap")
    lo = []; hi = []
    for k in range(seg + 1):
        a = 2 * math.pi * k / seg
        lo.append(bm.verts.new(G(R * math.sin(a), 0, R * math.cos(a)))); hi.append(bm.verts.new(G(R * math.sin(a), H, R * math.cos(a))))
    for k in range(seg):
        f = bm.faces.new((lo[k], lo[k + 1], hi[k + 1], hi[k])); f.material_index = 0
        for l, (u, v) in zip(f.loops, ((k / seg, 1), ((k + 1) / seg, 1), ((k + 1) / seg, 0), (k / seg, 0))): l[uv].uv = (u, v)
    f = bm.faces.new(lo[:seg][::-1]); f.material_index = 1
    f = bm.faces.new(hi[:seg]); f.material_index = 1
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); o.data.materials.append(label); o.data.materials.append(steel)
    for p in o.data.polygons: p.use_smooth = p.material_index == 0
    return o

def flip_v(o):
    """The game's drawn pictures are three CanvasTextures (flipY on), the opposite of glTF's UV convention: flip V."""
    for l in o.data.uv_layers.active.data: l.uv = (l.uv[0], 1 - l.uv[1])

def run():
    reset()
    pot2 = mat("pot2", srgb('#cfd4da'), 0.28, 0.45); pot = mat("pot", srgb("#cfd4da"), 0.281, 0.45); handle = mat("handle", srgb('#1e1f22'), 0.6)
    panDark = mat("panDark", srgb('#2a2b2e'), 0.45, 0.4); porcelain = mat("porcelain", srgb('#f7f6f2'), 0.18); porcelain2 = mat("porcelain2", srgb('#f7f6f2'), 0.181)
    rim = mat("rim", srgb('#2f5f9a'), 0.3); mug2 = mat("mug2", srgb('#e8e2d6'), 0.3); mug = mat("mug", srgb('#e8e2d6'), 0.301)
    clear = mat("clear", srgb('#e6f3f6'), 0.04, alpha=0.32); steel = mat("steel", srgb('#d3d7dc'), 0.32, 0.4); ring = mat("ring", srgb('#c2c7cd'), 0.3, 0.45)
    label = mat("canLabel", srgb('#ffffff'), 0.55, 0.1)

    # The stock pot: the code's profile; two loop handles riveted to its sides.
    p = [lathe("pot", [(0, 0), (0.1, 0), (0.105, 0.004), (0.108, 0.04), (0.11, 0.146), (0.1125, 0.149), (0.112, 0.1525), (0.1085, 0.153), (0.106, 0.15), (0.104, 0.04), (0.101, 0.014), (0.09, 0.012), (0, 0.012)], pot2, 48)]
    for sd in (-1, 1):
        # (A horizontal loop out from the side: ends at z ±0.032 on the wall, 0.032 out.)
        p.append(tube("handle", arc((sd * 0.108, 0.118, 0), 0.032, -math.pi / 2, math.pi / 2, 'xz') if sd > 0 else arc((sd * 0.108, 0.118, 0), 0.032, math.pi / 2, 3 * math.pi / 2, 'xz'), 0.007, handle))
        for e in (-1, 1): p.append(sphere("rivet", 0.009, G(sd * 0.108, 0.118, e * 0.032), pot, 10, 8))
    node("pot", p)
    # The frying pan: steel outside and rim, the dark inside, bracket, long handle with its hanging ring.
    n = [lathe("panOut", [(0, 0), (0.106, 0), (0.111, 0.003), (0.118, 0.02), (0.13, 0.05), (0.1325, 0.053), (0.131, 0.0555), (0.1275, 0.054)], pot2, 48),
         lathe("panIn", [(0.1275, 0.054), (0.124, 0.05), (0.112, 0.02), (0.106, 0.011), (0.09, 0.009), (0, 0.009)], panDark, 48)]
    n.append(bc("bracket", (0.142, 0.046, 0), (0.03, 0.02, 0.03), pot, 0.004))
    n.append(bc("grip", (0.25, 0.058, 0), (0.19, 0.02, 0.028), handle, 0.008, 3, rot=(0, -0.16, 0)))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.012, minor_radius=0.004, major_segments=16, minor_segments=6, location=G(0.345, 0.073, 0))
    t = bpy.context.active_object; t.name = "hang"; t.data.materials.append(handle); n.append(t)
    node("pan", n)
    # A plate: foot ring, well and a broad rim (the blue line on the rim's flat).
    pl = [lathe("plate", [(0, 0.004), (0.08, 0.004), (0.082, 0.0), (0.087, 0.0), (0.09, 0.004), (0.12, 0.0135), (0.1215, 0.016), (0.119, 0.0168), (0.1, 0.0168), (0.088, 0.013), (0.06, 0.0115), (0, 0.0115)], porcelain, 48)]
    bm = bmesh.new()
    for k in range(48):
        a0, a1 = 2 * math.pi * k / 48, 2 * math.pi * (k + 1) / 48
        q = [bm.verts.new(G(r * math.sin(a), 0.0171, r * math.cos(a))) for (r, a) in ((0.108, a0), (0.115, a0), (0.115, a1), (0.108, a1))]
        bm.faces.new(q[::-1])
    me = bpy.data.meshes.new("rim"); bm.normal_update(); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new("rim", me); bpy.context.collection.objects.link(o); o.data.materials.append(rim)
    o.data.flip_normals() if False else None
    pl.append(o); node("plate", pl)
    node("bowl", [lathe("bowl", [(0, 0.003), (0.036, 0.003), (0.038, 0), (0.043, 0), (0.045, 0.006), (0.058, 0.02), (0.072, 0.042), (0.08, 0.066), (0.082, 0.071), (0.0795, 0.073), (0.077, 0.069), (0.069, 0.044), (0.055, 0.024), (0.04, 0.014), (0, 0.012)], porcelain2, 48)])
    c = [lathe("cup", [(0, 0), (0.032, 0), (0.034, 0.003), (0.036, 0.05), (0.038, 0.09), (0.0385, 0.0925), (0.037, 0.094), (0.0345, 0.0915), (0.0325, 0.05), (0.0305, 0.012), (0, 0.01)], mug2, 40)]
    # (The C handle: an arc of 1.25π in the x–y plane, turned like the code's torus.)
    rz = -math.pi * 0.625; pts = []
    for (x, y, z) in arc((0, 0, 0), 0.025, 0, math.pi * 1.25, 'xy', 30):
        pts.append((0.043 + x * math.cos(rz) - y * math.sin(rz), 0.05 + x * math.sin(rz) + y * math.cos(rz), 0))
    c.append(tube("handle", pts, 0.0055, mug)); node("cup", c)
    node("glass", [lathe("glass", [(0, 0), (0.029, 0), (0.031, 0.003), (0.034, 0.05), (0.0375, 0.105), (0.0375, 0.1065), (0.0355, 0.1065), (0.0355, 0.105), (0.032, 0.05), (0.0285, 0.016), (0, 0.015)], clear, 40)])
    # Silverware lying side by side: fork, knife, spoon.
    s = []
    for i, x in enumerate((-0.03, 0, 0.03)):
        s.append(bc("handle", (x, 0.004, -0.01), (0.012, 0.004, 0.11), steel, 0.0015, 3))
        if i == 0:
            s.append(bc("root", (x, 0.004, 0.05), (0.014, 0.003, 0.012), steel, 0.001))
            for t in (-1, 0, 1): s.append(bc("tine", (x + t * 0.0045, 0.004, 0.075), (0.0025, 0.003, 0.04), steel, 0.0008))
        elif i == 1: s.append(bc("blade", (x, 0.003, 0.07), (0.016, 0.002, 0.05), steel, 0.0008))
        else:
            o = sphere("bowl", 1.0, G(x, 0.005, 0.075), steel, 16, 10, scale=(0.014, 0.0196, 0.0042)); smooth(o); s.append(o)
    node("silverware", s)
    # A can: the labelled side, a steel rim at the top; the lid (hinged at its back edge) with the ring.
    R, H = 0.037, 0.105
    node("can", [can_body("body", R, H, label, steel), cyl("rim", R, 0.006, G(0, H + 0.003, 0), steel, 32, r2=R - 0.002)])
    lid = [cyl("lid", R - 0.005, 0.002, G(0, 0, R - 0.006), steel, 32)]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.009, minor_radius=0.0025, major_segments=16, minor_segments=6, location=G(0, 0.003, R + 0.012))
    t = bpy.context.active_object; t.name = "pull"; t.data.materials.append(ring); lid.append(t)
    node("canLid", lid)
    keep_uv(label)

    bpy.ops.export_scene.gltf(filepath=f"{OUT}/ware.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported ware", os.path.getsize(f"{OUT}/ware.glb") // 1024, "KB")

if __name__ == "__main__": run()
