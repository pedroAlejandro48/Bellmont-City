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


def bark_tex2():
    h = w = 256
    n = noise2(h, w, 24, 4)
    x = np.arange(w)[None, :] / w
    ridges = np.abs(np.sin((x * 9 + n * 1.6) * math.pi)) ** 0.6
    cracks = np.clip(1 - np.abs(np.sin((x * 9 + n * 1.6) * math.pi)) * 6, 0, 1)
    t = np.clip(ridges * 0.75 + noise2(h, w, 6, 3) * 0.35 - cracks * 0.5, 0, 1)
    return tex_image("bark2", colorize(t, srgb('#231912'), srgb('#7a6654')))

def leaf_rgba():
    """A 512² cluster of leaves on a see-through ground: a few hundred small pointed leaves of varied greens,
    thicker toward the middle, darker underneath (the cluster's own shade)."""
    S2 = 512
    rng = np.random.default_rng(11)
    img = np.zeros((S2, S2, 4))
    yy, xx = np.mgrid[0:S2, 0:S2]
    greens = [srgb(c) for c in ('#2f5f22', '#3b7329', '#4d8a33', '#5f9c3c', '#6fa845', '#3f6b2c', '#7cb04e')]
    for k in range(1100):
        r = (rng.random() ** 0.7) * 0.46 * S2
        a = rng.random() * math.tau
        cx, cy = S2 / 2 + math.cos(a) * r, S2 / 2 + math.sin(a) * r * 0.92
        L = rng.uniform(13, 24); W = L * rng.uniform(0.38, 0.5); th = rng.random() * math.pi
        x0, x1 = int(max(0, cx - L)), int(min(S2, cx + L + 1)); y0, y1 = int(max(0, cy - L)), int(min(S2, cy + L + 1))
        if x0 >= x1 or y0 >= y1: continue
        dx = xx[y0:y1, x0:x1] - cx; dy = yy[y0:y1, x0:x1] - cy
        u = (dx * math.cos(th) + dy * math.sin(th)) / L; v2 = (-dx * math.sin(th) + dy * math.cos(th)) / W
        # a pointed leaf: width shrinking toward both tips
        inside = (np.abs(u) < 1) & (np.abs(v2) < (1 - u * u) ** 0.8)
        c = np.array(greens[rng.integers(len(greens))])
        shade = 0.62 + 0.38 * (1 - cy / S2) + rng.uniform(-0.08, 0.08)
        vein = 1 - 0.18 * (np.abs(v2) < 0.08)
        col = c[None, None] * shade * vein[..., None] * (0.9 + 0.2 * (u[..., None] + 1) / 2)
        sl = img[y0:y1, x0:x1]
        sl[inside, :3] = col[inside]; sl[inside, 3] = 1
    return img

def leaf_mat():
    arr = leaf_rgba(); h, w, _ = arr.shape
    img = bpy.data.images.new("leafcluster", w, h, alpha=True)
    img.pixels.foreach_set(arr.astype(np.float32).ravel()); img.file_format = 'PNG'; img.pack()
    m = bpy.data.materials.new("leaves"); m.use_nodes = True
    nt = m.node_tree; p = nt.nodes.get("Principled BSDF")
    p.inputs["Roughness"].default_value = 0.85
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = img
    nt.links.new(t.outputs["Color"], p.inputs["Base Color"]); nt.links.new(t.outputs["Alpha"], p.inputs["Alpha"])
    m.surface_render_method = 'DITHERED'
    return m

def card(name, centre, size, normal, spin, m):
    """A square leaf card at a game-frame centre, facing `normal`, turned by `spin` round it."""
    n = Vector(G(*normal)).normalized()
    up = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
    t1 = n.cross(up).normalized(); t2 = n.cross(t1).normalized()
    c, s = math.cos(spin), math.sin(spin)
    a = (t1 * c + t2 * s) * size / 2; b = (-t1 * s + t2 * c) * size / 2
    bm = bmesh.new(); C = Vector(G(*centre))
    vs = [bm.verts.new(C - a - b), bm.verts.new(C + a - b), bm.verts.new(C + a + b), bm.verts.new(C - a + b)]
    f = bm.faces.new(vs); uvl = bm.loops.layers.uv.new()
    for lp, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uvl].uv = uv
    for vv in vs: vv.normal = n
    return mesh_obj(name, bm, m)

def by_material(objs, tag):
    """One mesh per material (a tree's bark, its leaves): hundreds of leaf cards as one object."""
    groups = {}
    for o in objs: groups.setdefault(o.data.materials[0].name, []).append(o)
    return [join(g, f"{tag}{k}") for k, g in groups.items()]

def trees_one(v, bark, leaves):
    rnd = random.Random(v * 173 + 22)
    tp = []
    top = 3.0 + rnd.random() * 0.5
    lean = (rnd.uniform(-0.12, 0.12), rnd.uniform(-0.12, 0.12))
    tp.append(tube("trunk", [(0, -0.05, 0), (lean[0] * 0.3, 1.2, lean[1] * 0.3), (lean[0], top, lean[1])], 0.3, 0.17, bark, 10))
    flare = cyl("flare", 0.46, 0.42, G(0, 0.16, 0), bark, 10, r2=0.28); smooth(flare, 0.8); tp.append(flare)
    tips = []
    def grow(p0, d, length, r, depth):
        # a gently curving branch from p0 along d
        bend = Vector((rnd.uniform(-0.25, 0.25), rnd.uniform(-0.05, 0.25), rnd.uniform(-0.25, 0.25)))
        mid = p0 + d * length * 0.5 + bend * length * 0.25
        end = p0 + (d + bend * 0.5).normalized() * length
        tp.append(tube("b", [tuple(p0), tuple(mid), tuple(end)], r, r * 0.55, bark, 6 if depth == 0 else 4))
        if depth == 2:
            tips.append((end, (end - p0).normalized())); return
        for k in range(2 if depth == 1 else 3):
            ang = rnd.random() * math.tau
            side = Vector((math.cos(ang), rnd.uniform(0.1, 0.7), math.sin(ang)))
            nd = (d * 0.65 + side.normalized() * 0.6).normalized()
            grow(mid.lerp(end, rnd.uniform(0.4, 1.0)), nd, length * rnd.uniform(0.55, 0.72), r * 0.55, depth + 1)
    crown = Vector((lean[0], top, lean[1]))
    limbs = 4 + rnd.randrange(2)
    for i in range(limbs):
        a = i * math.tau / limbs + rnd.uniform(-0.3, 0.3)
        d = Vector((math.cos(a) * 0.8, rnd.uniform(0.55, 0.95), math.sin(a) * 0.8)).normalized()
        grow(crown + Vector((0, rnd.uniform(-0.5, 0.2), 0)), d, rnd.uniform(1.7, 2.3), 0.12, 0)
    # leader up the middle
    grow(crown, Vector((0, 1, 0)), 1.8, 0.11, 1)
    # leaf cards round every twig's end and along the way to it, facing out from the crown's middle
    centre = crown + Vector((0, 1.7, 0))
    for (e, d) in tips:
        for k in range(3):
            p = e - d * rnd.uniform(0.0, 0.9) + Vector((rnd.uniform(-0.35, 0.35), rnd.uniform(-0.2, 0.35), rnd.uniform(-0.35, 0.35)))
            out = (p - centre); out.y *= 0.6
            nrm = (out.normalized() + Vector((rnd.uniform(-0.7, 0.7), rnd.uniform(-0.4, 0.8), rnd.uniform(-0.7, 0.7)))).normalized()
            tp.append(card("leaf", tuple(p), rnd.uniform(1.3, 1.8), tuple(nrm), rnd.random() * math.tau, leaves))
    # an inner layer so the crown is never see-through in its middle
    for k in range(10):
        a = rnd.random() * math.tau; r = rnd.uniform(0.3, 1.3)
        p = centre + Vector((math.cos(a) * r, rnd.uniform(-0.7, 0.9), math.sin(a) * r))
        tp.append(card("leafin", tuple(p), 2.0, (rnd.uniform(-1, 1), rnd.uniform(-0.3, 1), rnd.uniform(-1, 1)), rnd.random() * math.tau, leaves))
    parent_all(f"tree{v}", by_material(tp, f"t{v}"))

def far_tree(bark, leaves):
    rnd = random.Random(22)
    fp = [cyl("trunk", 0.28, 4.4, G(0, 2.2, 0), bark, 5, r2=0.16)]
    for k in range(9):
        a = k * math.tau / 9 + rnd.uniform(-0.2, 0.2); r = 1.1 if k % 3 else 0.2
        p = (math.cos(a) * r, 5.0 + rnd.uniform(-0.5, 0.9), math.sin(a) * r)
        fp.append(card("leaf", p, 2.9, (math.cos(a + 0.8), rnd.uniform(-0.2, 0.6), math.sin(a + 0.8)), rnd.random() * math.tau, leaves))
    parent_all("treeFar", by_material(fp, "tf"))

def export_auto(name):
    # PNG where an image has see-through parts (the leaves), so their alpha survives
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/{name}.glb", export_format='GLB', export_image_format='AUTO', export_apply=True, export_yup=True, export_extras=True)
    print("exported", name, os.path.getsize(f"{OUT}/{name}.glb") // 1024, "KB")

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
        for k in range(9):
            ang = math.radians(-30 + k * 240 / 8)
            vs.append(bm.verts.new((math.cos(ang) * 0.16, 0, math.sin(ang) * 0.16)))
        es = [bm.edges.new((vs[k], vs[k + 1])) for k in range(8)]
        r = bmesh.ops.extrude_edge_only(bm, edges=es)
        for e in r['geom']:
            if isinstance(e, bmesh.types.BMVert): e.co = Vector((e.co.x, -0.18, e.co.z - 0.03 * (e.co.z > 0)))
        v = mesh_obj("visor", bm, housing)
        md = v.modifiers.new("s", 'SOLIDIFY'); md.thickness = 0.01; apply_mods(v)
        v.location = G(x, 0, 0.17)
        hs.append(v)
        hs.append(cyl("rim", 0.15, 0.02, G(x, 0, 0.155), housing, 12, rot=(math.pi / 2, 0, 0)))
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
    # --- trees: 12 near variants (bark + leaves) and one far tree. A real branching tree: a flared trunk splitting
    # into limbs, each into branches and twigs, and the crown made of leaf-cluster cards (a picture of leaves with
    # see-through gaps) along every branch's outer part, facing every way, so it reads as foliage from any side.
    bark = mat("bark", (1, 1, 1), 1.0, image=bark_tex2())
    leaves = leaf_mat()
    for v in range(12):
        trees_one(v, bark, leaves)
    far_tree(bark, leaves)
    export_auto("street")

if __name__ == '__main__':
    street()
