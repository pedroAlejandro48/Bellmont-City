"""Venue fixtures that were still code-built (vkit.glb), at their exact sizes, game coordinates, each node at its
fixture's origin. Pictures that are drawn by the game (the notice boards, the red cross, the tool wall, the mural,
posters, the salon's sign, flags, the Threads name band) go on faces with 0..1 UVs under the material names the game
swaps in: board, redCross, toolWall, mural, poster, sign, flag, thrSign, mirror, screen. `shaft` is the lobby's
elevator shaft (2.6 square, CEILING 4.3) with its steel door frame and screen housing; `rug34`/`rug28` rugs with a
border, `roundRug`; `painting` (1.6 wide), `noticeBoard` (1.8), `redCross` (1), `toolWall` (2.6), `mural` (3.4),
`hairPoster` (0.8), `salonSign` (2), `gymMirror` (4), `flag`, `bikePlinth`, `thrCounter` (2.4 × 0.62)."""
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

def run():
    reset()
    wall = mat("shaftWall", srgb('#cfc6bb'), 0.8); steel = mat("steel", srgb('#c4c9cf'), 0.3, 0.75)
    black = mat("black", srgb('#1d1f24'), 0.5, 0.2); screen = mat("screen", srgb('#9fd3e6'), 0.3, emit=srgb('#9fd3e6'), estr=0.6)
    rugm = mat("rug", srgb('#7a3f4f'), 0.95); rugEdge = mat("rugEdge", srgb('#3a2a24'), 0.95)
    pink = mat("roundRug", srgb('#e9c6d6'), 0.95)
    dark = mat("darkWood", srgb('#5b3a24'), 0.6); board = mat("board", srgb('#d8c9a8'), 0.8)
    cork = mat("cork", srgb('#a27a4f'), 0.9); red = mat("redCross", srgb('#ffffff'), 0.6)
    white = mat("white", srgb('#f6f6f4'), 0.45); tool = mat("toolWall", srgb('#c8c0b0'), 0.8)
    mural = mat("mural", srgb('#88aacc'), 0.85); gold = mat("gold", srgb('#c9a24a'), 0.4, 0.6)
    poster = mat("poster", srgb('#eeeeee'), 0.6); signBack = mat("signBack", srgb('#2b2d33'), 0.5); sign = mat("sign", srgb('#ffffff'), 0.5)
    mirror = mat("mirror", srgb('#dfe7ec'), 0.05, 1.0); flag = mat("flag", srgb('#ffffff'), 0.8); grey = mat("grey", srgb('#8a8f96'), 0.6)
    rubber = mat("rubber", srgb('#25272c'), 0.95)

    # The lobby's elevator shaft: walls all round, the front's doorway (1.2) with a steel frame, the screen housing.
    W, D, C, LD = 2.6, 2.6, 4.3, 1.2
    half, side = LD / 2, W / 2 - LD / 2
    s = [bc("back", (0, C / 2, -D / 2 + 0.06), (W, C, 0.12), wall)]
    for k in (-1, 1):
        s.append(bc("side", (k * (W / 2 - 0.06), C / 2, 0), (0.12, C, D), wall))
        s.append(bc("front", (k * (half + side / 2), C / 2, D / 2 - 0.06), (side, C, 0.12), wall))
        s.append(bc("post", (k * (half + 0.04), 1.14, D / 2 - 0.06), (0.1, 2.28, 0.18), steel, 0.006))
    s.append(bc("over", (0, (C + 2.3) / 2, D / 2 - 0.06), (LD, C - 2.3, 0.12), wall))
    s.append(bc("header", (0, 2.33, D / 2 - 0.06), (LD + 0.18, 0.1, 0.18), steel, 0.006))
    s.append(bc("sill", (0, 0.006, D / 2 - 0.06), (LD, 0.012, 0.16), steel, 0.002))
    s.append(bc("housing", (0, 2.55, D / 2 + 0.01), (0.42, 0.18, 0.03), black, 0.006))
    s.append(plane("screen", 0.36, 0.13, (0, 2.55, D / 2 + 0.0265), screen))
    node("shaft", s)

    node("rug34", rug("rug", 3.4, 2.0, rugm, rugEdge)); node("rug28", rug("rug", 2.8, 2.0, rugm, rugEdge))
    node("roundRug", rug("roundRug", 2.8, 2.8, pink, rugEdge, True))

    # A painting in a dark wood frame (1.6 wide; the canvas is the game's board picture).
    p = frame("frame", 1.5, 0.95, 0.075, 0.045, (0, 2.3, 0.03), dark, 0.008)
    p.append(bc("back", (0, 2.3, 0.015), (1.5, 0.95, 0.01), dark)); p.append(plane("canvas", 1.5, 0.95, (0, 2.3, 0.0425), board))
    node("painting", p)
    # A notice board (1.8 wide): a wood frame round cork with the drawn notices on it.
    nb = frame("frame", 1.72, 1.04, 0.04, 0.045, (0, 1.7, 0.03), dark, 0.006)
    nb.append(bc("cork", (0, 1.7, 0.02), (1.72, 1.04, 0.02), cork)); nb.append(plane("notices", 1.7, 1.02, (0, 1.7, 0.0305), board))
    node("noticeBoard", nb)
    # The hospital's red cross: a white plaque with rounded edges.
    rc = [bc("plaque", (0, 2.9, 0.015), (1.0, 1.0, 0.03), white, 0.012, 3), plane("cross", 0.97, 0.97, (0, 2.9, 0.0305), red)]
    node("redCross", rc)
    # The bike shop's tool wall: a pegboard in a frame with the drawn tools.
    tw = frame("frame", 2.56, 1.26, 0.03, 0.035, (0, 1.6, 0.03), black, 0.004)
    tw.append(bc("board", (0, 1.6, 0.02), (2.56, 1.26, 0.015), tool)); tw.append(plane("tools", 2.56, 1.26, (0, 1.6, 0.028), tool))
    node("toolWall", tw)
    # The hospital's mural in a white frame.
    mu = frame("frame", 3.4, 1.5, 0.04, 0.04, (0, 1.95, 0.03), white, 0.006)
    mu.append(bc("back", (0, 1.95, 0.02), (3.4, 1.5, 0.01), white)); mu.append(plane("mural", 3.4, 1.5, (0, 1.95, 0.0505), mural))
    node("mural", mu)
    # A salon poster in a thin gold frame (0.8 × 1.0).
    hp = frame("frame", 0.8, 1.0, 0.03, 0.03, (0, 2.55, 0.03), gold, 0.004)
    hp.append(bc("back", (0, 2.55, 0.02), (0.8, 1.0, 0.008), gold)); hp.append(plane("poster", 0.8, 1.0, (0, 2.55, 0.047), poster))
    node("hairPoster", hp)
    # The salon's sign: a dark board with rounded edges and the drawn name.
    ss = [bc("board", (0, 2.55, 0.03), (2.1, 0.62, 0.04), signBack, 0.012, 3), plane("name", 2.0, 0.52, (0, 2.55, 0.052), sign)]
    node("salonSign", ss)
    # The gym's mirror: a brushed steel frame round the glass (4 wide, 2 tall).
    gm = frame("frame", 4.0, 2.0, 0.04, 0.03, (0, 1.4, 0.02), steel, 0.005)
    gm.append(bc("back", (0, 1.4, 0.012), (4.0, 2.0, 0.01), black)); gm.append(plane("glass", 4.0, 2.0, (0, 1.4, 0.04), mirror))
    node("gymMirror", gm)
    # A flag hanging off its pole's arm, gently waved.
    node("flag", [plane("cloth", 0.7, 0.44, (0.36, 1.95, 0), flag, nx=16, ny=4, wave=0.03)])
    # The bike shop's display plinth: a grey block with a rubber top.
    node("bikePlinth", [bc("plinth", (0, 0.045, 0), (0.9, 0.09, 1.9), grey, 0.012, 3), bc("top", (0, 0.095, 0), (0.86, 0.01, 1.86), rubber, 0.003)])

    # Threads' counter (customers on −z): body, kick plate, walnut top with a lip, the red band with the name, the
    # clerk's shelf with folded bags, the register (screen on a stand, customer screen), card reader, tissue, hangers.
    w, d, top = 2.4, 0.62, 0.92
    cw = mat("thrWhite", srgb('#f3efe8'), 0.7); wood = mat("thrWood", srgb('#6b4630'), 0.45)
    rd = mat("thrRed", srgb('#d6455d'), 0.55); dk = mat("thrDark", srgb('#2a2a2e'), 0.5); thr = mat("thrSign", srgb('#d6455d'), 0.6)
    c = [bc("body", (0, (top - 0.04) / 2 + 0.06, 0), (w, top - 0.1, d - 0.04), cw, 0.01, 3)]
    c.append(bc("kick", (0, 0.03, 0.02), (w - 0.06, 0.06, d - 0.1), dk))
    c.append(bc("top", (0, top - 0.02, 0), (w + 0.06, 0.04, d + 0.04), wood, 0.012, 3))
    c.append(bc("band", (0, 0.62, -d / 2 + 0.005), (w - 0.04, 0.16, 0.012), rd, 0.003))
    c.append(plane("name", min(1.6, w - 0.3), 0.12, (0, 0.62, -d / 2 - 0.0015), thr, ry=math.pi))
    c.append(bc("shelfBack", (0, 0.45, d / 2 - 0.005), (w - 0.1, 0.5, 0.01), dk))
    c.append(bc("shelf", (0, 0.5, d / 2 - 0.14), (w - 0.14, 0.02, 0.24), wood, 0.004))
    for x in (-0.8, -0.5, 0.4, 0.75): c.append(bc("bags", (x, 0.53, d / 2 - 0.14), (0.22, 0.04, 0.18), rd, 0.006))
    rx = -w / 2 + 0.42
    c.append(bc("base", (rx, top + 0.02, 0.06), (0.2, 0.04, 0.16), dk, 0.008))
    c.append(bar("stand", (rx, top + 0.03, 0.06), (rx, top + 0.25, 0.06), 0.015, steel))
    c.append(bc("monitor", (rx, top + 0.27, 0.08), (0.34, 0.24, 0.025), dk, 0.006, 3, rot=(-0.25, 0, 0)))
    c.append(plane("screen", 0.3, 0.2, (rx, top + 0.27 - 0.0035, 0.08 + 0.0134), screen, rx=-0.25))
    c.append(bc("custMon", (rx, top + 0.2, 0.0), (0.16, 0.11, 0.02), dk, 0.004, 3, rot=(-0.3, 0, 0)))
    c.append(plane("custScreen", 0.14, 0.09, (rx, top + 0.2 + 0.0033, -0.0105), screen, rx=-0.3, ry=math.pi))
    kx = -w / 2 + 0.72
    c.append(bc("reader", (kx, top + 0.05, -d / 2 + 0.12), (0.08, 0.12, 0.03), dk, 0.006, 3, rot=(-0.35, 0, 0)))
    c.append(bar("tissue", (w / 2 - 0.35, top + 0.05, -0.05), (w / 2 - 0.05, top + 0.05, -0.05), 0.05, cw, 20))
    c.append(bc("tray", (w / 2 - 0.2, top + 0.015, 0.17), (0.3, 0.03, 0.16), black, 0.004))
    node("thrCounter", c)

    keep_uv(board, red, tool, mural, poster, sign, flag, thr)
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/vkit.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported vkit", os.path.getsize(f"{OUT}/vkit.glb") // 1024, "KB")

if __name__ == "__main__": run()
