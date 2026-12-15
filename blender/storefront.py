"""Shop and restaurant ground floors (storefront.glb), a kit the game lays out per building (its openings come from
each room's layout): the wall finishes (2 m tiling pictures on holder quads in `sfWalls`), and pieces in the game's
frame (x along the wall, y up, +z out of it), 1 m long or tall where the game stretches them:
  sfBar     frame bar along x (-0.5..0.5), 6 cm tall, through 1 m of depth (z -0.5..0.5)
  sfPost    frame post up y (0..1), 6 cm wide, 1 m deep
  sfCasing  a flat frame strip along x, 12 cm tall, 3 cm proud of the wall (z 0..0.03)
  sfSill    a stone sill along x: 7 cm thick, 9 cm out
  sfPlinth  the stone plinth strip along the bottom: 32 cm tall, 4 cm proud
  sfBand    a cornice band along x: 16 cm tall, 7 cm out, rounded lip
  awning    a sloped striped awning 6 m wide (stripes material `awning`), arms and a scalloped valance
  lantern   a paper lantern (`lantern`, caps `lanternCap`) on a bracket from the wall (+z out)
  burgerSign a round double-sided sign on an arm (faces `blade`, rim `edge`)"""
from props import *
from city import Mesh, stone
import bmesh

def G(x, y, z): return (x, -z, y)
T = 512

def boards(base, gap, px_per_board, dark):
    n = noise2(T, T, 8, 3); y, x = np.mgrid[0:T, 0:T]
    c = np.array(base)[None, None] * (0.9 + 0.14 * n[..., None])
    groove = (x % px_per_board) < gap
    c[groove] *= dark
    # board-to-board tint
    k = (x // px_per_board) % 5; c *= (0.95 + 0.025 * k)[..., None]
    return np.clip(c, 0, 1)

def bricks_red():
    px = T / 2.0; y, x = np.mgrid[0:T, 0:T] / px
    rh, rw = 0.075, 0.2
    row = np.floor(y / rh).astype(int); xo = x + (row % 2) * rw / 2
    mortar = ((y % rh) < 0.011) | ((xo % rw) < 0.011)
    rng = np.random.default_rng(3); pal = np.array([srgb('#a2412c'), srgb('#8f3726'), srgb('#b04a33')])
    idx = rng.integers(0, 3, (row.max() + 2, 20))[row, (np.floor(xo / rw).astype(int)) % 20]
    c = pal[idx] * (0.9 + 0.15 * noise2(T, T, 3, 2))[..., None]
    c[mortar] = np.array(srgb('#d8cbb6')) * 0.95
    return np.clip(c, 0, 1)

def tiles_red():
    n = noise2(T, T, 20, 2); y, x = np.mgrid[0:T, 0:T]
    c = np.array(srgb('#c62828'))[None, None] * (0.95 + 0.08 * n[..., None])
    joint = ((x % (T // 8)) < 2) | ((y % (T // 8)) < 2)
    c[joint] = np.array(srgb('#e8a8a0'))
    return np.clip(c, 0, 1)

def stucco_white():
    n = noise2(T, T, 18, 4) * 0.6 + noise2(T, T, 3, 2) * 0.4
    return np.clip(np.ones((T, T, 3)) * (0.88 + 0.12 * n[..., None]), 0, 1)

def stripes(cols, n=12):
    W = 512; img = np.zeros((64, W, 3)); w = W // n
    for i in range(n): img[:, i * w:(i + 1) * w] = np.array(srgb(cols[i % len(cols)]))
    return img * (0.92 + 0.08 * noise2(64, W, 4, 2)[..., None])

def holder(M, m, i):
    x = i * 0.02
    M.quad(m, [(x, 0, 0), (x + 0.01, 0, 0), (x + 0.01, 0.01, 0), (x, 0.01, 0)], (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def bevel_box(name, x0, x1, y0, y1, z0, z1, m, bev=0.008):
    o = box(name, (x1 - x0, z1 - z0, y1 - y0), G((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), m, bevel=bev, seg=2)
    return o

def run():
    reset()
    walls = {
        'sf_cafe': mat("sf_cafe", (1, 1, 1), 0.85, image=tex_image("sf_cafe", boards(srgb('#7fa38a'), 4, 48, 0.72))),
        'sf_pizza': mat("sf_pizza", (1, 1, 1), 0.9, image=tex_image("sf_pizza", bricks_red())),
        'sf_fine': mat("sf_fine", (1, 1, 1), 0.8, image=tex_image("sf_fine", boards(srgb('#2a2420'), 6, 32, 1.6))),
        'sf_burger': mat("sf_burger", (1, 1, 1), 0.25, image=tex_image("sf_burger", tiles_red())),
        'sf_stucco': mat("sf_stucco", (1, 1, 1), 0.85, image=tex_image("sf_stucco", stucco_white())),
    }
    plinth = mat("sf_plinth", (1, 1, 1), 0.9, image=tex_image("sf_plinth", stone(srgb('#8c8780'))))
    frame = mat("frame", srgb('#e0e0e0'), 0.4, 0.5)
    sill = mat("sf_sill", (1, 1, 1), 0.85, image=tex_image("sf_sill", stone(srgb('#c9c2b6'))))
    M = Mesh()
    for i, m in enumerate([*walls.values(), plinth, sill]): holder(M, m, i)
    node("sfWalls", M.build("w"))
    node("sfBar", [bevel_box("bar", -0.5, 0.5, -0.03, 0.03, -0.5, 0.5, frame, 0.006)])
    node("sfPost", [bevel_box("post", -0.03, 0.03, 0, 1, -0.5, 0.5, frame, 0.006)])
    node("sfCasing", [bevel_box("casing", -0.5, 0.5, -0.06, 0.06, 0, 0.03, frame, 0.006)])
    node("sfSill", [bevel_box("sill", -0.5, 0.5, -0.07, 0, -0.02, 0.09, sill, 0.01)])
    node("sfPlinth", [bevel_box("plinth", -0.5, 0.5, 0, 0.32, -0.02, 0.04, plinth, 0.01)])
    band = bevel_box("band", -0.5, 0.5, 0, 0.12, -0.02, 0.05, sill, 0.01)
    lip = bevel_box("lip", -0.5, 0.5, 0.12, 0.16, -0.02, 0.07, sill, 0.012)
    node("sfBand", [band, lip])
    # awning: 6 m wide, from the wall at 3.3 m sloping out 1.3 m and down to 2.9 m; the striped canvas, a valance
    aw = mat("awning", (1, 1, 1), 0.9, image=tex_image("awningStripes", stripes(['#5b3a24', '#f6ecd9'])))
    steel = mat("awningArm", srgb('#2b2b2b'), 0.5, 0.6)
    bm = bmesh.new(); uv = bm.loops.layers.uv.new()
    W, D, top, low = 6.0, 1.3, 3.3, 2.88
    def q(pts, uvs):
        f = bm.faces.new([bm.verts.new(G(*p)) for p in pts])
        for lp, u in zip(f.loops, uvs): lp[uv].uv = u
    N = 24
    for i in range(N):
        x0, x1 = -W / 2 + W * i / N, -W / 2 + W * (i + 1) / N
        u0, u1 = i / N, (i + 1) / N
        sag = lambda t: -0.03 * math.sin(math.pi * t)
        q([(x0, top, 0), (x0, low, D), (x1, low, D), (x1, top, 0)], [(u0, 1), (u0, 0), (u1, 0), (u1, 1)])
        # valance: scalloped strip hanging 0.22 below the front edge
        xm = (x0 + x1) / 2
        q([(x0, low, D), (x0, low - 0.2, D), (xm, low - 0.25, D), (x1, low - 0.2, D)], [(u0, 0.9), (u0, 0.1), ((u0 + u1) / 2, 0.0), (u1, 0.1)])
        q([(x1, low - 0.2, D), (x1, low, D), (xm, low, D), (xm, low - 0.25, D)], [(u1, 0.1), (u1, 0.9), ((u0 + u1) / 2, 0.9), ((u0 + u1) / 2, 0.0)])
    for s in (-1, 1):
        x = s * W / 2
        q([(x, top, 0), (x, low, D), (x, low - 0.2, D), (x, top - 0.25, 0)], [(0, 1), (0.08, 0), (0.1, 0), (0.02, 1)])
    for f in bm.faces: f.smooth = False
    awo = mesh_obj("awningCanvas", bm, aw)
    mod = awo.modifiers.new("solid", "SOLIDIFY"); mod.thickness = 0.02; apply_mods(awo)
    arms = []
    for x in (-W / 2 + 0.1, 0, W / 2 - 0.1):
        L = math.hypot(D, top - low); ang = math.atan2(top - low, D)
        a = cyl("arm", 0.015, L, G(x, (top + low) / 2 - 0.05, D / 2), steel, 8, rot=(math.pi / 2 + ang, 0, 0))
        arms.append(a)
    arms.append(bevel_box("rail", -W / 2, W / 2, top - 0.03, top + 0.03, -0.02, 0.04, steel))
    node("awning", [awo] + arms)
    # paper lantern on a bracket (the wall at z = -0.45 behind it)
    lan = mat("lantern", srgb('#d32f2f'), 0.7, emit=srgb('#ff7043'), estr=0.0)
    cap = mat("lanternCap", srgb('#111111'), 0.6)
    bm = bmesh.new()
    rings, segs = 12, 20
    prof = []
    for i in range(rings + 1):
        t = i / rings; y = -0.36 + 0.72 * t; r = 0.26 * math.sin(math.pi * (0.1 + 0.8 * t)) + 0.02 * (math.cos(t * math.pi * 12) > 0.6)
        prof.append((max(r, 0.11), y))
    vs = [[bm.verts.new(G(r * math.cos(2 * math.pi * j / segs), y, r * math.sin(2 * math.pi * j / segs))) for j in range(segs)] for (r, y) in prof]
    for i in range(rings):
        for j in range(segs): bm.faces.new([vs[i][j], vs[i][(j + 1) % segs], vs[i + 1][(j + 1) % segs], vs[i + 1][j]])
    for f in bm.faces: f.smooth = True
    lo = mesh_obj("lanternBody", bm, lan); bmesh_fix = None
    c1 = cyl("capTop", 0.12, 0.06, G(0, 0.36, 0), cap, 16); c2 = cyl("capBot", 0.12, 0.06, G(0, -0.36, 0), cap, 16)
    tassel = cyl("tassel", 0.025, 0.18, G(0, -0.48, 0), cap, 8, r2=0.05)
    br = bevel_box("bracket", -0.02, 0.02, 0.48, 0.52, -0.45, 0.0, cap, 0.005)
    hook = cyl("hook", 0.008, 0.12, G(0, 0.43, 0), cap, 6)
    node("lantern", [lo, c1, c2, tassel, br, hook])
    # burger place's round sign on an arm (origin at the disc's middle; the wall at z = -0.98)
    blade = mat("blade", (1, 1, 1), 0.5)
    edge = mat("edge", srgb('#ffcc00'), 0.4, 0.3)
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
    for s in (-1, 1):
        ctr = bm.verts.new(G(s * 0.052, 0, 0)); ring = []
        for j in range(40):
            a = 2 * math.pi * j / 40; ring.append(bm.verts.new(G(s * 0.052, 0.7 * math.sin(a), 0.7 * math.cos(a))))
        for j in range(40):
            f = bm.faces.new([ctr, ring[j], ring[(j + 1) % 40]] if s > 0 else [ctr, ring[(j + 1) % 40], ring[j]])
            for lp in f.loops:
                gx, gy, gz = lp.vert.co.x, lp.vert.co.z, -lp.vert.co.y
                lp[uvl].uv = (0.5 + s * gz / 1.4 * -1 if False else 0.5 + (gz / 1.4) * (s), 0.5 + gy / 1.4)
    disc = mesh_obj("blades", bm, blade)
    rim = cyl("rim", 0.72, 0.1, G(0, 0, 0), edge, 48, rot=(0, math.pi / 2, 0))
    rim.rotation_euler = (0, math.pi / 2, 0)
    armb = bevel_box("signArm", -0.04, 0.04, 0.72, 0.8, -0.98, 0.0, edge, 0.01)
    node("burgerSign", [disc, rim, armb])
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/storefront.glb", export_format='GLB', export_image_format='JPEG', export_image_quality=88, export_apply=True, export_yup=True)
    print("exported storefront", os.path.getsize(f"{OUT}/storefront.glb") // 1024, "KB")

if __name__ == "__main__": run()
