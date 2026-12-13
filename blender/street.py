"""Street and park group (street.glb): every part is a top-level named object in the game's frame (x, y up, z),
its origin where the game's old code-built shape had its centre, so the game's instancing keeps working.
Materials are named; the game takes some parts' shapes with its own animated materials (lamps, trees)."""
from props import *
from home import G, gbox

def parent_all(name, objs):
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def tube(name, pts, r0, r1, m, sides=8):
    """A tapered tube through game-frame points."""
    curve = bpy.data.curves.new(name, 'CURVE'); curve.dimensions = '3D'
    sp = curve.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (*G(*p), 1); sp.points[i].radius = r0 + (r1 - r0) * i / max(1, len(pts) - 1)
    curve.bevel_depth = 1.0; curve.bevel_resolution = max(1, sides // 4 - 1); curve.use_fill_caps = True
    o = link(bpy.data.objects.new(name, curve))
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.convert(target='MESH'); o.select_set(False)
    if m: o.data.materials.clear(); o.data.materials.append(m)
    smooth(o, 0.8); box_uv(o)
    return o

def street():
    reset()
    iron = mat("iron", srgb('#2b2f33'), 0.4, 0.6)
    lamp = mat("lamp", srgb('#fff3d6'), 0.3, emit=srgb('#ffcf80'), estr=0.0)
    housing = mat("housing", srgb('#151719'), 0.6)
    concrete = mat("concrete", srgb('#9a978f'), 0.9)
    # --- street lamp post: centred at (0, 0) of a 6 m pole (old cylinder 0.08..0.12 x 6)
    parts = [cyl("p", 0.12, 5.6, G(0, -0.2, 0), iron, 16, r2=0.075)]
    parts += [cyl("base", 0.2, 0.5, G(0, -2.75, 0), iron, 16, r2=0.15), cyl("plinth", 0.24, 0.08, G(0, -2.96, 0), iron, 16)]
    parts += [cyl("collar", 0.1, 0.06, G(0, y, 0), iron, 16) for y in (-2.35, 1.2, 2.85)]
    parts += [cyl("cap", 0.07, 0.12, G(0, 2.98, 0), iron, 12, r2=0.03)]
    for p in parts: smooth(p, 0.7)
    parent_all("streetPole", parts)
    # --- lamp arm: along z, centred, 1.5 long (old box); a gentle curve with a bracket under it
    arm = [tube("a", [(0, -0.02, -0.75), (0, 0.04, -0.2), (0, 0.05, 0.3), (0, 0.0, 0.75)], 0.035, 0.03, iron, 8)]
    arm += [tube("brace", [(0, -0.02, -0.72), (0, -0.32, -0.62), (0, -0.05, 0.05)], 0.015, 0.015, iron, 6)]
    parent_all("streetArm", arm)
    # --- lamp head (old box 0.35 x 0.18 x 0.6): a shallow cobra hood and a flat diffuser
    hood = gbox("hood", -0.175, 0.175, 0.0, 0.09, -0.3, 0.3, housing, 0.04, 3); smooth(hood, 1.0)
    lens = gbox("lens", -0.15, 0.15, -0.06, 0.0, -0.26, 0.26, lamp, 0.02, 2)
    parent_all("streetHead", [hood, lens])
    # --- traffic signal pole (6.6 tall, centred)
    H = 6.6
    sp = [cyl("p", 0.15, H - 0.3, G(0, -0.15, 0), iron, 16, r2=0.11), cyl("base", 0.24, 0.3, G(0, -H / 2 + 0.15, 0), iron, 16, r2=0.18),
          cyl("cap", 0.12, 0.1, G(0, H / 2 - 0.25, 0), iron, 12, r2=0.05)]
    for x in (-1, 1):
        for z in (-1, 1): sp.append(cyl("bolt", 0.02, 0.06, G(x * 0.16, -H / 2 + 0.03, z * 0.16), iron, 6))
    sp.append(gbox("button", -0.06, 0.06, -H / 2 + 1.05, -H / 2 + 1.25, 0.13, 0.19, mat("yellow", srgb('#e8b830'), 0.5)))
    for p in sp: smooth(p, 0.7)
    parent_all("signalPole", sp)
    # --- signal arm: unit length along z (scaled by the reach), centred
    parent_all("signalArm", [cyl("a", 0.06, 1.0, G(0, 0, 0), iron, 12, rot=(math.pi / 2, 0, 0))])
    # --- signal lamp under the arm (0.6 x 0.18 x 0.35)
    sh = gbox("hood", -0.3, 0.3, 0.0, 0.09, -0.175, 0.175, housing, 0.04, 3); smooth(sh, 1.0)
    sl = gbox("lens", -0.26, 0.26, -0.06, 0.0, -0.15, 0.15, lamp, 0.02, 2)
    parent_all("signalLamp", [sh, sl])
    # --- signal housing (1.15 x 0.42 x 0.34): back plate, box, a visor over each of the three lights (at x -0.36, 0, 0.36, front z +0.17)
    hs = [gbox("box", -0.56, 0.56, -0.2, 0.2, -0.17, 0.15, housing, 0.03, 2), gbox("plate", -0.575, 0.575, -0.21, 0.21, -0.17, -0.15, mat("plate", srgb('#0c0d0e'), 0.8), 0.01)]
    for x in (-0.36, 0, 0.36):
        # a visor: the top 2/3 of a circle (r 0.16) round the light, reaching 0.18 forward, sloping a little down
        bm = bmesh.new(); vs = []
        for k in range(15):
            ang = math.radians(-30 + k * 240 / 14)
            vs.append(bm.verts.new((math.cos(ang) * 0.16, 0, math.sin(ang) * 0.16)))
        es = [bm.edges.new((vs[k], vs[k + 1])) for k in range(14)]
        r = bmesh.ops.extrude_edge_only(bm, edges=es)
        for e in r['geom']:
            if isinstance(e, bmesh.types.BMVert): e.co = Vector((e.co.x, -0.18, e.co.z - 0.03 * (e.co.z > 0)))
        v = mesh_obj("visor", bm, housing)
        md = v.modifiers.new("s", 'SOLIDIFY'); md.thickness = 0.01; apply_mods(v)
        v.location = G(x, 0, 0.17)
        hs.append(v)
        hs.append(cyl("rim", 0.15, 0.02, G(x, 0, 0.155), housing, 20, rot=(math.pi / 2, 0, 0)))
    parent_all("signalHousing", hs)
    # --- hanger (old box 0.05 x (H - head - 0.25) x 0.05)
    hh = H - 5.75 - 0.25
    parent_all("signalHanger", [cyl("h", 0.022, hh, G(0, 0, 0), iron, 8), cyl("clamp", 0.04, 0.05, G(0, hh / 2 - 0.03, 0), iron, 10)])
    # --- park bench: slats along x (2.5 long), seat at 0.7, back at z -0.32, cast frames at x ±0.98
    wood = mat("benchwood", (1, 1, 1), 0.7, image=wood_tex(srgb('#6b4a2c'), srgb('#9c7148'), "benchwood"))
    cast = mat("cast", srgb('#323c35'), 0.65, 0.35)
    bp = []
    for s in range(5): bp.append(gbox("slat", -1.25, 1.25, 0.66, 0.74, (s - 2) * 0.13 - 0.055, (s - 2) * 0.13 + 0.055, wood, 0.012))
    for s in range(4): bp.append(gbox("bslat", -1.25, 1.25, 0.87 + s * 0.15, 0.99 + s * 0.15, -0.36, -0.28, wood, 0.012))
    for side in (-1, 1):
        x = side * 0.98
        bp.append(tube("leg", [(x, 0.0, 0.26), (x, 0.3, 0.24), (x, 0.66, 0.22)], 0.04, 0.035, cast, 8))
        bp.append(tube("rear", [(x, 0.0, -0.26), (x, 0.4, -0.3), (x, 0.66, -0.32), (x, 1.33, -0.34)], 0.042, 0.035, cast, 8))
        bp.append(gbox("rail", x - 0.03, x + 0.03, 0.6, 0.66, -0.3, 0.27, cast, 0.01))
        bp.append(tube("arm", [(x * 1.16, 0.84, 0.29), (x * 1.16, 0.98, 0.18), (x * 1.16, 0.99, -0.12), (x, 1.0, -0.32)], 0.035, 0.03, cast, 8))
        bp.append(tube("armpost", [(x * 1.16, 0.66, 0.24), (x * 1.16, 0.86, 0.26)], 0.03, 0.03, cast, 8))
        bp.append(gbox("foot", x - 0.05, x + 0.05, 0.0, 0.03, -0.32, 0.32, cast, 0.01))
    parent_all("bench", bp)
    # --- trees: 12 near variants (bark + leaves) and one far tree
    bark = mat("bark", (1, 1, 1), 1.0, image=bark_tex())
    leaves = mat("leaves", (1, 1, 1), 0.95, image=leaf_tex())
    for v in range(12):
        rnd = random.Random(v * 173 + 22)
        tp = [tube("trunk", [(0, -0.05, 0), (0.02, 1.5, 0.01), (-0.03, 3.0, 0.02), (0, 4.3, 0)], 0.4, 0.2, bark, 10)]
        flare = cyl("flare", 0.52, 0.35, G(0, 0.12, 0), bark, 10, r2=0.36); smooth(flare, 0.8); tp.append(flare)
        for i in range(7):
            a = i * math.pi * 2 / 7 + rnd.random() * 0.55
            reach = 1.5 + rnd.random() * 1.1; hgt = 4.3 + rnd.random() * 1.3
            end = (math.cos(a) * reach, hgt, math.sin(a) * reach)
            fork = (end[0] * 0.75, 3.7 + rnd.random() * 0.5, end[2] * 0.75)
            start = (0, 2.7 + rnd.random(), 0)
            tp.append(tube("branch", [start, fork, end], 0.15, 0.06, bark, 6))
            for k in range(2):
                b2 = rnd.uniform(-0.8, 0.8); L = rnd.uniform(0.5, 0.9)
                tp.append(tube("twig", [fork, (fork[0] + math.cos(a + b2) * L, fork[1] + 0.5, fork[2] + math.sin(a + b2) * L)], 0.05, 0.02, bark, 4))
            bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
            sx, sy, sz = 1.45 + rnd.random() * 0.55, 1.2 + rnd.random() * 0.5, 1.5 + rnd.random() * 0.4
            for vv in bm.verts:
                x, y, z = vv.co
                w = 1 + 0.13 * math.sin(x * 8 + v) * math.cos(y * 7) + 0.1 * math.sin(z * 11 + v) + rnd.uniform(-0.05, 0.05)
                vv.co = Vector((x * w * sx, y * w * sz, z * w * sy))
            c = mesh_obj("canopy", bm, leaves); c.location = G(end[0], end[1] + 0.45, end[2]); smooth(c, 3); box_uv(c, 0.5)
            tp.append(c)
        parent_all(f"tree{v}", tp)
    rnd = random.Random(22)
    fp = [cyl("trunk", 0.36, 4.6, G(0, 2.3, 0), bark, 5, r2=0.24)]
    for i in range(3):
        a = i * math.pi * 2 / 3 + rnd.random() * 0.6
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1)
        bmesh.ops.scale(bm, vec=Vector((2.3, 2.3, 1.7)), verts=bm.verts)
        c = mesh_obj("canopy", bm, leaves); c.location = G(math.cos(a) * 1.3, 5.2 + rnd.random() * 0.6, math.sin(a) * 1.3); box_uv(c, 0.5)
        fp.append(c)
    parent_all("treeFar", fp)
    export("street")

if __name__ == '__main__':
    street()
