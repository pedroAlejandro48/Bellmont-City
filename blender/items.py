"""Things you carry in Bellmont City (inventory items), in Blender: game frame, base at the origin, the sizes of
InventoryWorld's ItemModel. Material names are the game's `looks` slots it swaps in per kind (label, cap, liquid,
can body, band, fruit…), so one bottle or can model serves every drink."""
from props import *
from venues import G, rot, gb, cy, sp, node

def lathe(name, prof, m, segs=24, y0=0.0):
    """A solid of revolution round the game's y axis from (radius, height) points."""
    bm = bmesh.new()
    rings = []
    for r, h in prof:
        ring = []
        for i in range(segs):
            a = i / segs * 2 * math.pi
            ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), h + y0)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(segs):
            j = (i + 1) % segs
            bm.faces.new([rings[k][i], rings[k][j], rings[k + 1][j], rings[k + 1][i]])
    for k, flip in ((0, True), (len(rings) - 1, False)):
        if prof[k][0] > 1e-4:
            f = bm.faces.new(rings[k] if not flip else list(reversed(rings[k])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj(name, bm, m); smooth(o, 0.7); box_uv(o); return o

def run():
    reset()
    M = {k: mat(k, srgb(c), r, mt) for k, c, r, mt in [
        ("phone", '#1b1d22', 0.35, 0.3), ("bottle", '#cfe6f2', 0.08, 0.0), ("cap", '#2b6fd6', 0.4, 0.0), ("label", '#2b6fd6', 0.5, 0.0),
        ("liquid", '#9fd3f0', 0.05, 0.0), ("dot", '#c8202a', 0.5, 0.0), ("canbody", '#c8202a', 0.3, 0.6), ("band", '#f4f4f2', 0.4, 0.3),
        ("cantop", '#c9ccd0', 0.3, 0.8), ("fruit", '#c8202a', 0.45, 0.0), ("stem", '#5a3d22', 0.8, 0.0), ("leaf", '#3d8a3a', 0.6, 0.0),
        ("key", '#c9b26b', 0.3, 0.8), ("fob", '#1f2226', 0.45, 0.0), ("button", '#8d959e', 0.4, 0.5)]}
    M["screen"] = mat("screen", srgb('#0e1a2b'), 0.1, emit=srgb('#2d4f7a'), estr=0.6)
    M["bottle"] = mat("bottle", srgb('#cfe6f2'), 0.05, alpha=0.45)
    M["liquid"] = mat("liquid", srgb('#9fd3f0'), 0.05, alpha=0.6)
    # phone: rounded slab, screen on +z, camera bump on -z
    node("phone", [gb("body", 0.072, 0.15, 0.009, 0, 0, 0, M["phone"], 0.004, 3), gb("screen", 0.064, 0.13, 0.001, 0, 0.004, 0.0048, M["screen"]),
                   gb("camera", 0.018, 0.018, 0.002, -0.018, 0.055, -0.0055, M["phone"], 0.004)])
    # plastic bottle (water / juice): body, shoulder, neck, cap, label band
    body = lathe("bottle", [(0, -0.025), (0.026, -0.025), (0.032, -0.018), (0.032, 0.12), (0.03, 0.135), (0.015, 0.175), (0.013, 0.183), (0, 0.183)], M["bottle"])
    node("bottle", [body, cy("cap", 0.014, 0.018, 0, 0.192, 0, M["cap"], 14), lathe("ribs", [(0.0145, 0.183), (0.0145, 0.186)], M["cap"]),
                    cy("label", 0.0335, 0.06, 0, 0.06, 0, M["label"], 24, cap=False), sp("dot", 0.012, 0, 0.06, 0.034, M["dot"], 8, 6)])
    node("bottleLiquid", [lathe("liquid", [(0, -0.02), (0.029, -0.02), (0.029, 0.11), (0, 0.11)], M["liquid"])])
    # drink can: body, band, tapered top with a ring pull, tapered bottom
    can = lathe("can", [(0.0, 0.0), (0.028, 0.0), (0.033, 0.01), (0.033, 0.11), (0.027, 0.124), (0.0, 0.124)], M["canbody"], 28)
    node("can", [can, cy("band", 0.0336, 0.03, 0, 0.055, 0, M["band"], 28, cap=False), lathe("top", [(0.0, 0.1245), (0.027, 0.1245), (0.028, 0.127), (0.0, 0.127)], M["cantop"], 28),
                 gb("tab", 0.012, 0.002, 0.02, 0, 0.128, 0.006, M["cantop"], 0.001)])
    # fruit
    def fruit(name, r, scale, extra=()):
        o = sp(name, r, 0, r * scale[1], 0, M["fruit"], 18, 12, scale); return [o, *extra]
    node("apple", fruit("apple", 0.042, (1, 0.92, 1), [cy("stem", 0.003, 0.022, 0, 0.083, 0, M["stem"], 5, rz=0.25), sp("leaf", 0.012, 0.012, 0.086, 0, M["leaf"], 8, 6, (1, 0.4, 0.6))]))
    node("pear", [sp("pear", 0.04, 0, 0.035, 0, M["fruit"], 16, 10), sp("neck", 0.026, 0, 0.08, 0, M["fruit"], 14, 8), cy("stem", 0.003, 0.02, 0, 0.112, 0, M["stem"], 5, rz=0.3)])
    node("kiwi", [sp("kiwi", 0.032, 0, 0.03, 0, M["fruit"], 16, 10, (1.2, 0.88, 0.88))])
    node("plum", [sp("plum", 0.032, 0, 0.032, 0, M["fruit"], 16, 10, (1, 1.05, 0.95)), cy("stem", 0.002, 0.014, 0, 0.067, 0, M["stem"], 4, rz=0.2)])
    node("peach", [sp("peach", 0.04, 0, 0.038, 0, M["fruit"], 16, 10), cy("stem", 0.002, 0.01, 0, 0.078, 0, M["stem"], 4)])
    node("orange", [sp("orange", 0.04, 0, 0.04, 0, M["fruit"], 18, 12), sp("navel", 0.006, 0, 0.079, 0, M["leaf"], 6, 6)])
    node("grape", [sp("grape", 0.014, x, y, z, M["fruit"], 10, 8) for x, y, z in [[0, 0.1, 0], [-0.018, 0.08, 0.01], [0.018, 0.08, -0.008], [0, 0.075, 0.02], [-0.01, 0.055, -0.012], [0.012, 0.052, 0.01], [0, 0.032, 0]]]
         + [cy("stem", 0.002, 0.02, 0, 0.118, 0, M["stem"], 4)])
    # banana: a curved tapered tube, lying (as the code's, its middle at the origin)
    pts = []; n = 12
    for i in range(n + 1):
        a = math.pi * 0.15 + math.pi * 0.7 * i / n
        pts.append((0.07 * math.cos(a), 0.07 * math.sin(a) - 0.035, 0))
    from street import tube
    b = tube("banana", pts, 0.012, 0.012, M["fruit"], 10)
    for v in b.data.vertices:
        t = (math.atan2(v.co.z + 0.035, v.co.x) - math.pi * 0.15) / (math.pi * 0.7)
        pass
    node("banana", [b, sp("tip", 0.008, pts[0][0], pts[0][1], 0, M["stem"], 6, 6), sp("tip", 0.008, pts[-1][0], pts[-1][1], 0, M["stem"], 6, 6)])
    # keys (lying along +x as the code draws them before turning): house key, car key fob, bike key
    ring = bmesh.new()
    node("key", [cy("bow", 0.016, 0.004, 0, 0, 0, M["key"], 18, rx=math.pi / 2), gb("blade", 0.06, 0.008, 0.004, 0.045, 0, 0, M["key"], 0.001),
                 gb("bit", 0.008, 0.012, 0.004, 0.068, -0.007, 0, M["key"]), gb("bit", 0.006, 0.006, 0.004, 0.055, -0.006, 0, M["key"])])
    node("carKey", [gb("fob", 0.034, 0.05, 0.013, 0.004, 0, 0, M["fob"], 0.005, 3), cy("btn", 0.006, 0.002, 0.004, 0.008, 0.007, M["button"], 12, rx=math.pi / 2),
                    cy("btn", 0.006, 0.002, 0.004, -0.01, 0.007, M["button"], 12, rx=math.pi / 2), gb("blade", 0.05, 0.009, 0.003, 0.045, 0, 0, M["key"], 0.001)])
    red = mat("redfob", srgb('#b3261e'), 0.45)
    node("bikeKey", [gb("fob", 0.03, 0.042, 0.012, 0.004, 0, 0, red, 0.005, 3), gb("blade", 0.045, 0.009, 0.003, 0.042, 0, 0, M["key"], 0.001)])
    # take-out: a closed food box and a drink cup with a lid and straw
    kraft = mat("kraft", srgb('#d8c39a'), 0.8); kraft2 = mat("kraftlid", srgb('#c4ab7c'), 0.8)
    node("mealFood", [gb("box", 0.13, 0.08, 0.1, 0, 0.045, 0, kraft, 0.004), gb("lid", 0.132, 0.006, 0.102, 0, 0.087, 0, kraft2, 0.002)])
    cup = mat("cup", srgb('#f2efe8'), 0.6); lid = mat("cuplid", srgb('#c8202a'), 0.5); straw = mat("straw", srgb('#ffffff'), 0.5)
    node("mealDrink", [lathe("cup", [(0, 0), (0.032, 0), (0.04, 0.14), (0, 0.14)], cup), cy("lid", 0.042, 0.008, 0, 0.143, 0, lid, 18), cy("straw", 0.004, 0.09, 0.012, 0.19, 0, straw, 6, rz=0.15)])
    export("items")

run()
