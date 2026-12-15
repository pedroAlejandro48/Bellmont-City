"""Kitchen things that were code-built (kitkit.glb): fork, knife, spoon (origin at the grip, +z out of the hand),
`cupDoor` (the sink cupboard's left door, hinge at x 0, front −z; the right is its mirror), `silverPot` and
`silverStick` (the counter's silverware pot and a handle in it), `binLid` (the pedal bin's lid at its hinge).
Materials keep the game's names: steel, door, lid."""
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

def run():
    reset()
    steel = mat("steel", srgb('#c4c9cf'), 0.3, 0.75); door = mat("door", srgb('#f2efe9'), 0.5); lid = mat("lid", srgb('#dde1e5'), 0.28, 0.42)
    pedal = mat("pedal", srgb('#2a2d31'), 0.5)

    # Silverware (origin at the grip, pointing +z out of the hand): a rounded handle tapering into a neck, then the head.
    def handle(objs, z0=-0.025, z1=0.075):
        objs.append(bc("handle", (0, 0, (z0 + z1) / 2), (0.012, 0.0035, z1 - z0), steel, 0.0016, 3))
        objs.append(bc("neck", (0, 0, z1 + 0.008), (0.006, 0.003, 0.016), steel, 0.001, 2))
    f = []; handle(f)
    f.append(bc("root", (0, 0, 0.088), (0.016, 0.003, 0.01), steel, 0.001))
    for x in (-1, -0.33, 0.33, 1): f.append(bc("tine", (x * 0.0062, 0.0004, 0.106), (0.0022, 0.0026, 0.028), steel, 0.0008))
    node("fork", f)
    k = []; handle(k, z1=0.07)
    k.append(bc("bolster", (0, 0, 0.073), (0.01, 0.005, 0.006), steel, 0.001))
    # The blade: straight spine, the edge curving up to the point.
    pts = [(0.0, 0.076), (0.009, 0.076), (0.009, 0.13), (0.004, 0.145), (-0.006, 0.152), (-0.007, 0.076)]
    o = outline_solid("blade", pts, -0.001, 0.001, steel, 0.0004)
    # (Made in the x–y plane; turned to lie flat, its length along +z like the handle.)
    o.rotation_euler = (math.pi / 2, 0, 0); bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False); k.append(o)
    node("knife", k)
    sp = []; handle(sp)
    o = sphere("bowl", 1.0, G(0, 0.004, 0.1), steel, 16, 10, scale=(0.016, 0.0216, 0.0056)); smooth(o); sp.append(o)
    node("spoon", sp)

    # The sink cupboard's left door (hinge at x 0, 0.344 wide, front toward −z) with a shaker panel and a bar handle.
    W = 0.35 - 0.006
    d = [bc("door", (W / 2 + 0.003, 0.38, -0.01), (W, 0.76, 0.02), door, 0.003, 2)]
    d.append(bc("panel", (W / 2 + 0.003, 0.38, -0.0205), (W - 0.09, 0.6, 0.002), door, 0.001))
    for y in (0.07, 0.69): d.append(bc("rail", (W / 2 + 0.003, y, -0.022), (W - 0.04, 0.03, 0.004), door, 0.001))
    d.append(bar("handle", (0.30, 0.565, -0.042), (0.30, 0.675, -0.042), 0.006, steel, 10))
    for y in (0.575, 0.665): d.append(bar("post", (0.30, y, -0.02), (0.30, y, -0.042), 0.004, steel, 8))
    node("cupDoor", d)

    # The silverware pot on the counter (open steel cylinder with a rolled rim) and one handle sticking out of it.
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.04, depth=0.12, end_fill_type='NOTHING', location=G(0, 0.06, 0))
    o = bpy.context.active_object; o.name = "pot"
    for v in o.data.vertices:
        if v.co.z < 0: v.co.x *= 0.875; v.co.y *= 0.875
    o.data.materials.append(steel); mm = o.modifiers.new("s", 'SOLIDIFY'); mm.thickness = 0.0015; apply_mods(o); smooth(o)
    pot = [o, cyl("base", 0.035, 0.004, G(0, 0.002, 0), steel, 24)]
    bpy.ops.mesh.primitive_torus_add(major_radius=0.04, minor_radius=0.0025, major_segments=24, minor_segments=6, location=G(0, 0.12, 0))
    r = bpy.context.active_object; r.name = "rim"; r.data.materials.append(steel); pot.append(r)
    node("silverPot", pot)
    node("silverStick", [bc("stick", (0, 0, 0), (0.008, 0.08, 0.004), steel, 0.0015, 3)])

    # The pedal bin's lid: a shallow dome on a rim, hinged at the back (origin at the hinge, the lid toward −z).
    l = [cyl("rim", 0.168, 0.012, G(0, 0.006, -0.165), lid, 40)]
    o = sphere("dome", 1.0, G(0, 0.012, -0.165), lid, 32, 8, scale=(0.162, 0.162, 0.012))
    for v in o.data.vertices:
        if v.co.z < 0: v.co.z = 0
    smooth(o); l.append(o)
    l.append(bar("hinge", (-0.05, 0.008, 0.0), (0.05, 0.008, 0.0), 0.006, pedal, 10))
    node("binLid", l)

    bpy.ops.export_scene.gltf(filepath=f"{OUT}/kitkit.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported kitkit", os.path.getsize(f"{OUT}/kitkit.glb") // 1024, "KB")

if __name__ == "__main__": run()
