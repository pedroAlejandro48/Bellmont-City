"""Restaurant and venue pieces (rkit.glb), game coordinates, each at the origin its code group had.
`doorway`: the glass doors' steel frame (two posts and the header, LEAF 1, DOOR_H 2.45, through WALL + SKIN) with the
two closer bodies over the leaves; `closerArm`: one closer arm (CLOSER_ARM 0.3 along x, centred, pins at both ends);
`register`: the till (body, keys, drawer, tilted screen housing, the screen); `menuBoard`: the kitchen wall's menu
(moulded frame, the menu picture); `pictureFrame`: a framed painting (moulding 0.92 × 1.12, the picture 0.8 × 1.0);
`lantern`: a paper lantern on its cord (ribs, rims). Materials keep the game's names: metal, closer, register,
screen, edge, menu, painting, lantern, lanternCap; new: keys, pin."""
from props import *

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
    flip_v(o)
    return o


LEAF, DOOR_H, WALL, SKIN, ARM = 1.0, 2.45, 0.2, 0.03, 0.3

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

def run():
    reset()
    metal = mat("metal", srgb('#3a3d42'), 0.4, 0.6); closer = mat("closer", srgb('#151515'), 0.4, 0.5)
    reg = mat("register", srgb('#2b2d31'), 0.5); screen = mat("screen", srgb('#9fd3e6'), 0.3, emit=srgb('#9fd3e6'), estr=0.6)
    keys = mat("keys", srgb('#c9ccd1'), 0.5); pin = mat("pin", srgb('#8a8d92'), 0.35, 0.8)
    edge = mat("edge", srgb('#3b2a1e'), 0.6); menu = mat("menu", srgb('#222222'), 0.8)
    paint = mat("painting", srgb('#887766'), 0.8)
    lantern = mat("lantern", srgb('#f3e2c0'), 0.9, emit=srgb('#f3c27a'), estr=0.5); cap = mat("lanternCap", srgb('#2a2522'), 0.6)

    # The doorway's frame: posts either side of the two leaves and the header over them, through the wall and skin.
    zc, dz = (SKIN - WALL) / 2, WALL + SKIN + 0.02
    d = [bc("post", (s * (LEAF + 0.04), DOOR_H / 2, zc), (0.08, DOOR_H + 0.04, dz), metal, 0.006) for s in (-1, 1)]
    d.append(bc("header", (0, DOOR_H + 0.04, zc), (2 * LEAF + 0.16, 0.08, dz), metal, 0.006))
    for s in (-1, 1):
        x = s * (LEAF - 0.48)
        d.append(bc("closer", (x, DOOR_H - 0.01, 0.07), (0.06, 0.05, 0.06), closer, 0.008, 3))
        d.append(bc("bracket", (x, DOOR_H + 0.018, 0.055), (0.05, 0.008, 0.04), closer, 0.002))
    node("doorway", d)

    # One closer arm: a flat bar with a pin at each end.
    a = [bc("arm", (0, 0, 0), (ARM, 0.022, 0.03), closer, 0.006, 3)]
    for s in (-1, 1): a.append(cyl("pin", 0.007, 0.03, G(s * (ARM / 2 - 0.012), 0, 0), pin, 10))
    node("closerArm", a)

    # The till: body with its cash drawer and keypad, the screen housing tilted back, the screen in it.
    r = [bc("body", (0, 0.06, 0), (0.42, 0.12, 0.36), reg, 0.012, 3)]
    r.append(bc("drawer", (0, 0.035, 0.181), (0.36, 0.05, 0.004), keys, 0.002))
    for i in range(4):
        for j in range(3):
            r.append(bc("key", (-0.13 + j * 0.05, 0.123, 0.12 - i * 0.045), (0.035, 0.008, 0.03), keys, 0.003))
    r.append(bc("housing", (0, 0.2, -0.08), (0.34, 0.24, 0.04), reg, 0.008, 3, rot=(-0.35, 0, 0)))
    r.append(bar("stand", (0, 0.11, -0.09), (0, 0.2, -0.085), 0.018, reg))
    s = bc("screen", (0, 0.2, -0.057), (0.3, 0.2, 0.002), screen, 0.0, 2, rot=(-0.35, 0, 0)); r.append(s)
    node("register", r)

    # Menu board: a moulded frame round the menu picture, the picture 2 cm in front of the wall's face.
    m = [bc("back", (0, 0, 0.02), (3.3, 1.7, 0.03), edge, 0.004)]
    for (cx, cy, w, h) in ((0, 0.825, 3.3, 0.05), (0, -0.825, 3.3, 0.05), (1.625, 0, 0.05, 1.7), (-1.625, 0, 0.05, 1.7)):
        m.append(bc("rail", (cx, cy, 0.04), (w, h, 0.03), edge, 0.01, 3))
    m.append(plane("menu", 3.2, 1.6, (0, 0, 0.0455), menu))
    node("menuBoard", m)

    # A framed picture: moulding round it, the picture set in.
    p = [bc("back", (0, 0, 0.005), (0.92, 1.12, 0.02), edge, 0.003)]
    for (cx, cy, w, h) in ((0, 0.53, 0.92, 0.06), (0, -0.53, 0.92, 0.06), (0.43, 0, 0.06, 1.12), (-0.43, 0, 0.06, 1.12)):
        p.append(bc("moulding", (cx, cy, 0.016), (w, h, 0.03), edge, 0.009, 3))
    p.append(plane("picture", 0.8, 1.0, (0, 0, 0.0295), paint))
    node("pictureFrame", p)

    # A paper lantern: its cord, the round paper body with thin ribs, rims top and bottom.
    l = [cyl("cord", 0.008, 0.8, G(0, 0.6, 0), cap, 6)]
    o = sphere("paper", 1.0, G(0, 0, 0), lantern, 24, 14, scale=(0.22, 0.22, 0.3)); smooth(o); l.append(o)
    for k in range(5):
        y = -0.24 + k * 0.12; rr = 0.22 * math.sqrt(max(0.0, 1 - (y / 0.3) ** 2)) + 0.002
        bpy.ops.mesh.primitive_torus_add(major_radius=rr, minor_radius=0.0025, major_segments=36, minor_segments=6, location=G(0, y, 0))
        o = bpy.context.active_object; o.name = "rib"; o.data.materials.append(cap); l.append(o)
    for y in (0.28, -0.28): l.append(cyl("rim", 0.07, 0.02, G(0, y, 0), cap, 20))
    node("lantern", l)

    keep_uv(menu, paint)
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/rkit.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported rkit", os.path.getsize(f"{OUT}/rkit.glb") // 1024, "KB")

if __name__ == "__main__": run()
