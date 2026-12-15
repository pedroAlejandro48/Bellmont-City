"""Apartment floors' small pieces (aptkit.glb), game coordinates, each at the origin its code group had.
`closetLeaf`: the closet's left door (x 0..0.8: hinge at 0), a shaker panel and a round bar pull — the right door is
the same mirrored; `fridgeDoor`: the fridge's door in its hinge frame (x −0.78..0, white outside with rounded edges,
the lit liner and grey gasket inside, a long bar handle, three door bins with clear fronts); `switchPlate` (a wall
switch's plate with its screws; the toggle stays code); `lampRim` (a ring round a ceiling light's disc, radius 1,
scaled); `numberPlate` (the apartment door's brass plate); `liftFrame` (a landing's steel elevator frame: posts,
header, sill, the screen's black housing). Materials keep the game's names (wood, darkWood, brass, white,
fridgeLight, steel, glass) so the code's materials can be swapped in; new ones: binWhite, gasket, screw, rimWhite,
liftSteel, liftBlack."""
from props import *
import bmesh

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def G(x, y, z): return (x, -z, y)

def bc(name, c, size, m, bev=0.0, seg=2):
    return box(name, (size[0], size[2], size[1]), G(*c), m, bevel=bev, seg=seg)

def bar(name, a, b, r, m, seg=12):
    a = Vector(G(*a)); b = Vector(G(*b)); d = b - a
    o = cyl(name, r, d.length, (a + b) / 2, m, seg)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    smooth(o); return o

def run():
    reset()
    wood = mat("wood", srgb('#b08a62'), 0.6); dark = mat("darkWood", srgb('#5b3a24'), 0.6)
    brass = mat("brass", srgb('#c9a24a'), 0.3, 0.8); white = mat("white", srgb('#f6f6f4'), 0.45)
    liner = mat("fridgeLight", srgb('#f4f7f8'), 0.5); steel = mat("steel", srgb('#c4c9cf'), 0.3, 0.75)
    glass = mat("glass", srgb('#cfe3ee'), 0.05, alpha=0.3); binw = mat("binWhite", srgb('#eef3f5'), 0.4)
    gasket = mat("gasket", srgb('#7d8187'), 0.8); screw = mat("screw", srgb('#d9dbdd'), 0.35, 0.7)
    rim = mat("rimWhite", srgb('#eceae6'), 0.35, 0.2)
    lsteel = mat("liftSteel", srgb('#c4c9cf'), 0.32, 0.75); lblack = mat("liftBlack", srgb('#1d1f24'), 0.5)

    # Closet leaf (left, hinge at x 0, opening edge at 0.8), 25 mm thick, its face at z +0.0125.
    W = 0.8
    c = [bc("leaf", (W / 2, 1.0, 0), (W - 0.004, 1.96, 0.025), wood, 0.004)]
    c.append(bc("panel", (W / 2, 1.0, 0.0135), (W - 0.12, 1.7, 0.004), dark, 0.002))
    # A rail across the middle of the inset (shaker look), the same wood.
    c.append(bc("rail", (W / 2, 1.0, 0.0165), (W - 0.12, 0.08, 0.004), wood, 0.001))
    px = W - 0.07
    c.append(bar("pull", (px, 0.99, 0.045), (px, 1.21, 0.045), 0.009, brass))
    for y in (1.01, 1.19): c.append(bar("post", (px, y, 0.012), (px, y, 0.045), 0.006, brass, 8))
    node("closetLeaf", c)

    # Fridge door in its hinge frame (x from -0.78 to 0, outside face at z 0.06).
    FW = 0.78
    f = [bc("door", (-FW / 2, 0.93, 0.035), (FW, 1.86, 0.05), white, 0.012, 3)]
    f.append(bc("liner", (-FW / 2, 0.93, 0.005), (FW - 0.05, 1.8, 0.01), liner, 0.004))
    for (cx, cy, w, h) in ((-FW / 2, 0.93 + 0.9, FW - 0.03, 0.015), (-FW / 2, 0.93 - 0.9, FW - 0.03, 0.015), (-0.015, 0.93, 0.015, 1.81), (-FW + 0.015, 0.93, 0.015, 1.81)):
        f.append(bc("gasket", (cx, cy, 0.0), (w, h, 0.012), gasket, 0.003))
    f.append(bc("seam", (-FW / 2, 1.2, 0.061), (FW - 0.02, 0.01, 0.01), steel, 0.002))
    hx = -(FW - 0.08)
    f.append(bar("handle", (hx, 0.62, 0.1), (hx, 1.6, 0.1), 0.013, steel))
    for y in (0.66, 1.56): f.append(bar("stand", (hx, y, 0.06), (hx, y, 0.1), 0.009, steel, 8))
    for y in (0.45, 0.95, 1.45):
        f.append(bc("bin", (-FW / 2, y - 0.015, -0.05), (FW - 0.14, 0.012, 0.08), binw, 0.003))
        f.append(bc("binL", (-0.07 - 0.003, y + 0.02, -0.05), (0.006, 0.07, 0.08), binw, 0.002))
        f.append(bc("binR", (-FW + 0.07 + 0.003, y + 0.02, -0.05), (0.006, 0.07, 0.08), binw, 0.002))
        f.append(bc("front", (-FW / 2, y + 0.06, -0.088), (FW - 0.14, 0.1, 0.006), glass))
    node("fridgeDoor", f)

    # Switch plate (0.08 x 0.12, 12 mm) with two screws.
    s = [bc("plate", (0, 0, 0), (0.08, 0.12, 0.012), white, 0.003)]
    for y in (-0.045, 0.045): s.append(cyl("screw", 0.004, 0.002, G(0, y, 0.0065), screw, 10, rot=(math.pi / 2, 0, 0)))
    node("switchPlate", s)

    # A ring round a ceiling lamp's disc (radius 1, 1.5 cm deep, hanging under the ceiling at y 0).
    e = []
    o = cyl("rim", 1.06, 0.015, G(0, -0.0075, 0), rim, 40, r2=1.06, cap=False); smooth(o); e.append(o)
    o = cyl("rimIn", 1.0, 0.015, G(0, -0.0075, 0), rim, 40, cap=False); smooth(o); e.append(o)
    r = bmesh.new()
    # The flat underside ring between the two cylinders.
    verts_o = [r.verts.new((1.06 * math.cos(a), 1.06 * math.sin(a), -0.015)) for a in [i * 2 * math.pi / 40 for i in range(40)]]
    verts_i = [r.verts.new((1.0 * math.cos(a), 1.0 * math.sin(a), -0.015)) for a in [i * 2 * math.pi / 40 for i in range(40)]]
    for i in range(40):
        j = (i + 1) % 40; fc = r.faces.new((verts_o[i], verts_i[i], verts_i[j], verts_o[j]))
    bmesh.ops.recalc_face_normals(r, faces=r.faces)
    for fc in r.faces:
        if fc.normal.z > 0: fc.normal_flip()
    e.append(mesh_obj("rimUnder", r, rim))
    node("lampRim", e)

    node("numberPlate", [bc("plate", (0, 0, 0), (0.16, 0.1, 0.01), brass, 0.003)])

    LD = 1.2
    l = []
    for sd in (-1, 1): l.append(bc("post", (sd * (LD / 2 + 0.04), 1.14, -0.06), (0.1, 2.28, 0.18), lsteel, 0.006))
    l.append(bc("header", (0, 2.33, -0.06), (LD + 0.18, 0.1, 0.18), lsteel, 0.006))
    l.append(bc("sill", (0, 0.006, -0.06), (LD, 0.012, 0.16), lsteel, 0.002))
    l.append(bc("screen", (0, 2.58, 0.012), (0.44, 0.2, 0.025), lblack, 0.004))
    node("liftFrame", l)


    # The shower, in its corner's frame: origin at (x0, 0, z1) — the walls' corner; 0.95 m square.
    tray = mat("tray", srgb('#f4f6f7'), 0.25); chrome = mat("chrome", srgb('#d4d9de'), 0.15, 0.9)
    paper = mat("paper", srgb('#ffffff'), 0.9); trim = mat("trim", srgb('#4f585e'), 0.5)
    SW = 0.95; sx = SW / 2
    h = [bc("tray", (sx, 0.03, -sx), (SW, 0.05, SW), tray, 0.01)]
    h.append(cyl("drain", 0.04, 0.004, G(sx, 0.056, -sx), chrome, 20))
    h.append(bc("curb", (sx, 0.07, -SW + 0.03), (SW, 0.14, 0.06), tray, 0.012))
    h.append(bc("glass", (SW + 0.01, 1.05, -sx + 0.03), (0.02, 2.0, SW - 0.06), glass))
    h.append(bc("post", (SW + 0.01, 1.05, -SW + 0.04), (0.03, 2.0, 0.03), steel, 0.004))
    for y in (0.08, 2.03): h.append(bc("clip", (SW + 0.01, y, -0.06), (0.035, 0.04, 0.05), steel, 0.004))
    h.append(bar("arm", (sx, 2.0, -0.005), (sx, 2.0, -0.09), 0.012, steel))
    h.append(bar("drop", (sx, 2.0, -0.1), (sx, 1.985, -0.1), 0.014, steel))
    o = cyl("head", 0.07, 0.03, G(sx, 1.97, -0.1), steel, 28, r2=0.05); smooth(o); h.append(o)
    h.append(cyl("face", 0.062, 0.003, G(sx, 1.954, -0.1), trim, 28))
    o = cyl("valvePlate", 0.06, 0.012, G(sx, 1.1, -0.006), steel, 24, rot=(math.pi / 2, 0, 0)); smooth(o); h.append(o)
    h.append(bar("lever", (sx, 1.1, -0.012), (sx + 0.07, 1.1, -0.04), 0.009, steel))
    h.append(bar("rod", (0.0, 2.02, -SW), (SW, 2.02, -SW), 0.012, steel))
    node("shower", h)

    # Toilet paper holder, in its frame (origin where the code's group was): a wall plate, an arm, the roll.
    t = [bc("plate", (0.006, 0.05, 0), (0.012, 0.05, 0.08), chrome, 0.003)]
    t.append(bar("arm", (0.012, 0.05, 0.0), (0.07, 0.05, 0.0), 0.007, chrome))
    t.append(bar("bar", (0.07, 0.0, -0.06), (0.07, 0.0, 0.06), 0.008, chrome))
    o = cyl("roll", 0.055, 0.1, G(0.07, 0, 0), paper, 24, rot=(math.pi / 2, 0, 0)); smooth(o); t.append(o)
    t.append(cyl("core", 0.02, 0.102, G(0.07, 0, 0), mat("card", srgb('#b89b74'), 0.9), 16, rot=(math.pi / 2, 0, 0)))
    node("paperHolder", t)

    # Mirror frame (the glass and the reflection stay code).
    node("mirrorFrame", [bc("frame", (0, 1.55, -0.225), (0.58, 0.72, 0.02), trim, 0.005)])

    # Basin tap in the tap point's frame: the neck going down, a knob on top; the spout as a 1 m unit along -x.
    a = [bar("neck", (0, -0.2, 0), (0, 0.0, 0), 0.02, chrome, 16)]
    a.append(cyl("knob", 0.03, 0.03, G(0.01, 0.04, 0), chrome, 16)); a.append(bar("handle", (0.01, 0.055, 0), (0.05, 0.065, 0), 0.006, chrome))
    a.append(cyl("base", 0.032, 0.012, G(0, -0.194, 0), chrome, 20))
    node("tapSet", a)
    sp = bar("spout", (0, 0, 0), (-1, 0, 0), 0.015, chrome, 14)
    node("tapSpout", [sp])
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/aptkit.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported aptkit", os.path.getsize(f"{OUT}/aptkit.glb") // 1024, "KB")

if __name__ == "__main__": run()
