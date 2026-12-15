"""Small things of the life features (lifekit.glb), game coordinates, each at the origin its code group had.
`buskSign` (the busking spot's A-frame chalkboard; the chalk picture is the game's `board`), `guitar` (an acoustic
guitar in the frame the code held it: body round the origin, neck up +y), `parcel` (the courier's box, 0.3 × 0.22 ×
0.24), `priceStand` (a dealer lot price card on its pole; `card` is the drawn card), `pylon` (the BELLMONT MOTORS
pylon; `pylon` the drawn faces), `fobKey` (the key the salesperson hands over: fob round the origin, blade along −z)."""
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
    flip_v(o)
    return o

def outline_solid(name, pts, z0, z1, m):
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
    mod = o.modifiers.new("b", 'BEVEL'); mod.width = 0.008; mod.segments = 3; mod.limit_method = 'ANGLE'; apply_mods(o)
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

def flip_v(o):
    """The game's drawn pictures are three CanvasTextures (flipY on), the opposite of glTF's UV convention: flip V."""
    for l in o.data.uv_layers.active.data: l.uv = (l.uv[0], 1 - l.uv[1])

def run():
    reset()
    board = mat("board", srgb('#2f3a33'), 0.9); wood = mat("wood", srgb('#6b4a2f'), 0.8); hinge = mat("hinge", srgb('#9aa0a6'), 0.4, 0.7)
    body = mat("body", srgb('#b5651d'), 0.5); neck = mat("neck", srgb('#3b2a1a'), 0.6); hole = mat("hole", srgb('#1a120b'), 0.9)
    string = mat("string", srgb('#e6e1d6'), 0.3, 0.8); top = mat("top", srgb('#d79a55'), 0.45)
    card = mat("cardboard", srgb('#b8875a'), 0.9); tape = mat("tape", srgb('#d8c49a'), 0.5)
    pole = mat("pole", srgb('#2e3238'), 0.5, 0.4); edge = mat("edge", srgb('#1f2226'), 0.5); cardm = mat("card", srgb('#ffffff'), 0.6)
    pylon = mat("pylon", srgb('#ffffff'), 0.6); fob = mat("fob", srgb('#1f2226'), 0.45); blade = mat("blade", srgb('#c9ced4'), 0.3, 0.7)

    # The busking sign: a chalkboard in a wooden frame on two splayed legs (the code's board 0.55 × 0.7 at y 0.75).
    s = [bc("frame", (0, 0.75, 0), (0.55, 0.7, 0.03), wood, 0.006, 3), plane("chalk", 0.49, 0.64, (0, 0.75, 0.0155), board)]
    for x in (-0.22, 0.22): s.append(bc("leg", (x, 0.45, -0.11), (0.04, 0.9, 0.04), wood, 0.006, 2, rot=(0.2, 0, 0)))
    s.append(bar("brace", (-0.22, 0.42, -0.105), (0.22, 0.42, -0.105), 0.008, hinge))
    node("buskSign", s)

    # The guitar: a waisted body (two bouts), the sound hole with a rosette, bridge, neck, headstock, six strings.
    # Two round bouts (lower r 0.185 at y −0.095, upper r 0.14 at y 0.12) blended into one outline with a waist.
    def half(y):
        w1 = math.sqrt(max(0.0, 0.185 ** 2 - (y + 0.095) ** 2)); w2 = math.sqrt(max(0.0, 0.14 ** 2 - (y - 0.12) ** 2))
        k = 0.03; m_ = max(w1, w2); w = m_ + k * math.log(math.exp((w1 - m_) / k) + math.exp((w2 - m_) / k)) - k * math.log(2)
        return max(w, 0.0)
    y0, y1 = -0.28, 0.26; ys = [y0 + (y1 - y0) * (1 - math.cos(math.pi * i / 40)) / 2 for i in range(41)]
    pts = [(half(y), y) for y in ys[1:-1]] + [(0.0, y1)] + [(-half(y), y) for y in reversed(ys[1:-1])] + [(0.0, y0)]
    g = [outline_solid("body", pts, -0.075, 0.06, body), outline_solid("top", [(x * 0.97, y * 0.97) for x, y in pts], 0.055, 0.075, top)]
    g.append(cyl("hole", 0.06, 0.004, G(0, 0.03, 0.076), hole, 28, rot=(math.pi / 2, 0, 0)))
    g.append(cyl("rosette", 0.07, 0.002, G(0, 0.03, 0.0755), neck, 28, rot=(math.pi / 2, 0, 0)))
    g.append(bc("bridge", (0, -0.15, 0.08), (0.12, 0.02, 0.01), neck, 0.003))
    g.append(bc("neck", (0, 0.5, 0.06), (0.055, 0.5, 0.025), neck, 0.006, 3))
    g.append(bc("head", (0, 0.81, 0.055), (0.075, 0.14, 0.018), neck, 0.006, 3))
    for k in range(6):
        x = -0.02 + k * 0.008
        g.append(bar("string", (x, -0.15, 0.087), (x * 0.9, 0.74, 0.075), 0.0009, string, 4))
    for k in range(3):
        for sx in (-1, 1): g.append(cyl("peg", 0.006, 0.03, G(sx * 0.045, 0.77 + k * 0.035, 0.055), hinge, 8, rot=(0, math.pi / 2, 0)))
    node("guitar", g)

    # The courier's parcel: cardboard with flaps' seam and tape over it.
    p = [bc("box", (0, 0, 0), (0.3, 0.22, 0.24), card, 0.006, 2)]
    p.append(bc("tape", (0, 0.1105, 0), (0.06, 0.002, 0.243), tape)); p.append(bc("tapeF", (0, 0.06, 0.1205), (0.06, 0.1, 0.002), tape))
    p.append(bc("tapeB", (0, 0.06, -0.1205), (0.06, 0.1, 0.002), tape))
    node("parcel", p)

    # A dealer lot price card on its pole, tilted back.
    c = [bar("pole", (0, 0.0, 0), (0, 0.9, 0), 0.02, pole, 10), cyl("foot", 0.12, 0.015, G(0, 0.0075, 0), pole, 24)]
    c.append(bc("holder", (0, 0.98, 0), (0.5, 0.32, 0.015), edge, 0.004, 3, rot=(-0.35, 0, 0)))
    c.append(plane("card", 0.48, 0.3, (0, 0.98 + 0.0026, 0.0071), cardm, rx=-0.35))
    node("priceStand", c)

    # The pylon: a post and a lit two-faced sign box with a cap.
    y = [bc("post", (0, 2.2, 0), (0.24, 4.4, 0.24), pole, 0.01), bc("head", (0, 4.4, 0), (2.4, 1.25, 0.16), edge, 0.02, 3)]
    y.append(bc("cap", (0, 5.06, 0), (2.5, 0.06, 0.22), pole, 0.01))
    y.append(plane("faceF", 2.3, 1.15, (0, 4.4, 0.081), pylon)); y.append(plane("faceB", 2.3, 1.15, (0, 4.4, -0.081), pylon, ry=math.pi))
    node("pylon", y)

    # The handed-over key: a rounded fob and a steel blade.
    node("fobKey", [bc("fob", (0, 0, 0.004), (0.034, 0.013, 0.05), fob, 0.005, 3), bc("blade", (0, 0, -0.045), (0.009, 0.003, 0.05), blade, 0.001)])

    keep_uv(board, cardm, pylon)
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/lifekit.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported lifekit", os.path.getsize(f"{OUT}/lifekit.glb") // 1024, "KB")

if __name__ == "__main__": run()
