"""The central park and the city's sidewalk blocks (park.glb), in the game's frame (x right, y up, z south).
  sidewalkBlock  one 40 x 40 m block of pavement (0.15 m high, centred on its middle): paving slabs on top, a
                 granite kerb with a rounded edge all round (the game scales it to narrower blocks)
  lawn           the park blocks' grass (33 x 33 m, 1.5 cm thick)
  parkPaths      the gravel ring round the obelisk and the paths to the corners and the arch
  arch           the stone arch at the park's south path with its "Bellmont City" plaque
  obelisk        the obelisk in the middle on its stepped plinth
Numbers from config.ts (PARK_*, SIDEWALK_H)."""
from props import *
import bmesh

def G(x, y, z): return (x, -z, y)
SW = 0.15
RING, PW = 6.0, 2.0
CORNERS = [(-17, -17), (17, -17), (17, 17), (-17, 17)]
ARCH = dict(z=14.2, spring=1.4, inner=1.65, outer=2.2, depth=0.75)
OB_H = 9.0
TEX = 512

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def paving():
    """2 m of pavement: 0.5 m slabs with darker joints, each slab its own shade, fine grit."""
    y, x = np.mgrid[0:TEX, 0:TEX]; s = TEX // 4
    rng = np.random.default_rng(3); shade = rng.uniform(0.9, 1.06, (5, 5))
    t = shade[y // s, x // s] * (0.9 + 0.12 * noise2(TEX, TEX, 3, 3))
    c = np.array(srgb('#a8a49c'))[None, None] * t[..., None]
    joint = ((x % s) < 3) | ((y % s) < 3)
    c[joint] = np.array(srgb('#6d6a64'))
    return np.clip(c, 0, 1)

def asphalt():
    """Asphalt: dark binder, light aggregate stones, faint tyre-worn patches."""
    rng = np.random.default_rng(11)
    n = noise2(TEX, TEX, 40, 3); fine = rng.random((TEX, TEX))
    t = 0.55 * n + 0.45 * fine
    c = colorize(np.clip(t, 0, 1), srgb('#26282b'), srgb('#4a4c50'))
    stones = fine > 0.965
    c[stones] = np.array(srgb('#8c8a86')) * rng.uniform(0.7, 1.1, (stones.sum(), 1))
    return np.clip(c, 0, 1)

def granite():
    n = noise2(TEX, TEX, 2, 3); n2 = noise2(TEX, TEX, 8, 2)
    c = colorize(np.clip(n * 0.7 + n2 * 0.3, 0, 1), srgb('#77777a'), srgb('#b4b3b0'))
    return c

def grass():
    n = noise2(TEX, TEX, 3, 4); n2 = noise2(TEX, TEX, 24, 2)
    return colorize(np.clip(n * 0.6 + n2 * 0.4, 0, 1), srgb('#2e4d22'), srgb('#5c8a40'))

def gravel():
    n = noise2(TEX, TEX, 1, 2); n2 = noise2(TEX, TEX, 6, 3)
    return colorize(np.clip(n * 0.65 + n2 * 0.35, 0, 1), srgb('#7d7870'), srgb('#c4bfb3'))

def stone_tex(c0, c1):
    n = noise2(TEX, TEX, 4, 4)
    return colorize(n, srgb(c0), srgb(c1))

def uv_world(o, s=0.5):
    box_uv(o, s)

def block(m_pave, m_kerb):
    """40 x 40 block, top at +0.075 (centred like the game's box), a 0.3 m kerb band with a rounded outer edge."""
    H = SW; h2 = H / 2; L = 20.0; K = 0.3
    objs = []
    top = gbox_g("pave", -L + K, L - K, h2 - 0.004, h2, -L + K, L - K, m_pave)
    objs.append(top)
    for (x0, x1, z0, z1) in ((-L, L, L - K, L), (-L, L, -L, -L + K), (-L, -L + K, -L + K, L - K), (L - K, L, -L + K, L - K)):
        k = box("kerb", (x1 - x0, z1 - z0, H), G((x0 + x1) / 2, 0, (z0 + z1) / 2), m_kerb, 0.03, 2)
        objs.append(k)
    for o in objs: uv_world(o, 0.5)
    return objs

def gbox_g(name, x0, x1, y0, y1, z0, z1, m):
    return box(name, (x1 - x0, z1 - z0, y1 - y0), G((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), m)

def path_strip(name, a, b, w, m, y):
    dx, dz = b[0] - a[0], b[1] - a[1]; L = math.hypot(dx, dz)
    o = box(name, (w, L, 0.03), G((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2), m, 0.01, 2)
    o.rotation_euler = (0, 0, -math.atan2(dx, dz))
    apply_rot(o); uv_world(o, 0.5)
    return o

def apply_rot(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

def ring(name, r0, r1, y, m):
    bm = bmesh.new(); n = 96; uvl = bm.loops.layers.uv.new()
    vs = [(bm.verts.new(G(math.cos(a) * r0, y, math.sin(a) * r0)), bm.verts.new(G(math.cos(a) * r1, y, math.sin(a) * r1))) for a in (i * math.tau / n for i in range(n))]
    for i in range(n):
        a, b = vs[i], vs[(i + 1) % n]
        f = bm.faces.new((a[0], b[0], b[1], a[1]))
        if f.normal.z < 0: f.normal_flip()
    o = mesh_obj(name, bm, m); uv_world(o, 0.5); return o

def arch(m_stone, m_plaque, m_letters):
    A = ARCH; objs = []
    rng = random.Random(42)
    # three drums each side up to the springing line
    for side in (-1, 1):
        for row in range(3):
            o = box("jamb", (A['outer'] - A['inner'], A['depth'], A['spring'] / 3 - 0.008), G(side * (A['outer'] + A['inner']) / 2, SW + (row + 0.5) * A['spring'] / 3, A['z']), m_stone, 0.012, 2)
            objs.append(o)
    # 13 voussoirs with slightly uneven joints
    bounds = [0] + [i / 13 * math.pi + (rng.random() - 0.5) * 0.055 for i in range(1, 13)] + [math.pi]
    for i in range(13):
        a, b = bounds[i], bounds[i + 1]
        bm = bmesh.new(); steps = 4
        inner = [(math.cos(a + (b - a) * k / steps) * A['inner'], math.sin(a + (b - a) * k / steps) * A['inner']) for k in range(steps + 1)]
        outer = [(math.cos(a + (b - a) * k / steps) * A['outer'], math.sin(a + (b - a) * k / steps) * A['outer']) for k in range(steps + 1)]
        ring_pts = inner + outer[::-1]
        z0, z1 = A['z'] - A['depth'] / 2, A['z'] + A['depth'] / 2
        y0 = SW + A['spring']
        front = [bm.verts.new(G(x, y0 + y, z1)) for x, y in ring_pts]
        back = [bm.verts.new(G(x, y0 + y, z0)) for x, y in ring_pts]
        bm.faces.new(front); bm.faces.new(back[::-1])
        n = len(ring_pts)
        for k in range(n):
            bm.faces.new((front[k], back[k], back[(k + 1) % n], front[(k + 1) % n]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = mesh_obj("voussoir", bm, m_stone)
        md = o.modifiers.new("b", 'BEVEL'); md.width = 0.012; md.segments = 1; apply_mods(o)
        uv_world(o, 0.8); objs.append(o)
    # keystone a little proud
    o = box("keystone", (0.32, A['depth'] + 0.06, 0.6), G(0, SW + A['spring'] + A['outer'] - 0.22, A['z']), m_stone, 0.02, 2); uv_world(o, 0.8); objs.append(o)
    # plaque on the front with raised letters
    pz = A['z'] + A['depth'] / 2
    plq = box("plaque", (2.65, 0.05, 0.48), G(0, SW + 3.05, pz + 0.025), m_plaque, 0.012, 2); objs.append(plq)
    bpy.ops.object.text_add(location=(0, 0, 0)); t = bpy.context.object; t.data.body = "Bellmont City"
    t.data.align_x = 'CENTER'; t.data.align_y = 'CENTER'; t.data.size = 0.36; t.data.extrude = 0.008
    t.rotation_euler = (math.pi / 2, 0, 0); t.location = G(0, SW + 3.05, pz + 0.058)
    bpy.ops.object.convert(target='MESH'); t.name = "letters"; t.data.materials.clear(); t.data.materials.append(m_letters)
    objs.append(t)
    return objs

def obelisk(m_stone, m_base):
    objs = []
    # stepped plinth: two steps then the die (the game's base was 2.5 x 0.4 at 0.15..0.55)
    for (w, y0, y1, m) in ((2.5, SW, 0.3, m_base), (2.3, 0.3, 0.43, m_base), (2.1, 0.43, 0.55, m_stone)):
        o = box("step", (w, w, y1 - y0), G(0, (y0 + y1) / 2, 0), m, 0.02, 2); uv_world(o, 0.7); objs.append(o)
    # tapering four-sided shaft, 0.85 -> 0.5 half-diagonal like the game's (square sides 1.2 -> 0.7)
    H = OB_H - 1; y0 = 0.55
    bm = bmesh.new()
    b0, b1 = 0.85 / math.sqrt(2) * 1.0, 0.5 / math.sqrt(2)
    lo = [bm.verts.new(G(sx * b0, y0, sz * b0)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    hi = [bm.verts.new(G(sx * b1, y0 + H, sz * b1)) for sx, sz in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    for k in range(4): bm.faces.new((lo[k], lo[(k + 1) % 4], hi[(k + 1) % 4], hi[k]))
    apex = bm.verts.new(G(0, y0 + H + 0.4, 0))
    for k in range(4): bm.faces.new((hi[k], hi[(k + 1) % 4], apex))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj("shaft", bm, m_stone); md = o.modifiers.new("b", 'BEVEL'); md.width = 0.015; md.segments = 1; apply_mods(o); uv_world(o, 0.7)
    objs.append(o)
    return objs

def run():
    reset()
    pave = mat("paving", (1, 1, 1), 0.9, image=tex_image("paving", paving()))
    kerb = mat("kerb", (1, 1, 1), 0.75, image=tex_image("granite", granite()))
    lawn = mat("lawn", (1, 1, 1), 1.0, image=tex_image("grass", grass()))
    grav = mat("gravel", (1, 1, 1), 0.95, image=tex_image("gravel", gravel()))
    st = mat("parkstone", (1, 1, 1), 0.95, image=tex_image("parkstone", stone_tex('#4e5954', '#a0a49b')))
    base = mat("plinth", (1, 1, 1), 0.85, image=tex_image("plinthstone", stone_tex('#6f716b', '#b9b8b0')))
    plaque = mat("plaque", srgb('#d8d4c8'), 0.7)
    letters = mat("letters", srgb('#242f2c'), 0.5, 0.3)
    node("sidewalkBlock", block(pave, kerb))
    asp = mat("asphalt", (1, 1, 1), 0.95, image=tex_image("asphalt", asphalt()))
    node("asphaltRef", [box("asphaltHolder", (0.01, 0.01, 0.01), (0, 0, -50), asp)])
    lo = box("lawn", (33, 33, 0.015), G(0, 0, 0), lawn); uv_world(lo, 0.5)
    node("lawn", [lo])
    paths = [ring("ring", RING - PW / 2, RING + PW / 2, SW + 0.001, grav)]
    for c in CORNERS:
        L = math.hypot(*c)
        paths.append(path_strip("spoke", (c[0] / L * RING, c[1] / L * RING), c, PW, grav, SW - 0.014))
    paths.append(path_strip("south", (0, 18), (0, RING), PW, grav, SW - 0.014))
    node("parkPaths", [join(paths, "paths")])
    node("arch", arch(st, plaque, letters))
    node("obelisk", obelisk(st, base))
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/park.glb", export_format='GLB', export_image_format='JPEG', export_image_quality=88, export_apply=True, export_yup=True)
    print("exported park", os.path.getsize(f"{OUT}/park.glb") // 1024, "KB")

if __name__ == "__main__": run()
