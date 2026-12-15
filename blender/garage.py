"""The apartment garages' kit (garage.glb). Game coordinates per piece (x right, y up, z toward the street), origin at
the piece's foot unless said. `gMats` holds the surfaces (painted concrete walls, bare concrete, board-formed ceiling
— textures at 1 UV = 2 m, the game's boxes carry real-size UVs); `gPillar` a 4 m column with a hazard-striped foot;
`gStop` a wheel stop (1.7 x 0.22 x 0.12); `gLed` a ceiling LED batten (2.4 m, origin at its middle); `gPost` and
`gRail` the sidewalk fence (rail 1 m along z, scaled); `gGatePost` the boom gate's post and cabinet; `gArm` its
striped arm (5 m along -x from the hinge, scaled to the lane)."""
from props import *
from city import Mesh, stucco
import bmesh

TEX = 512

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def G(x, y, z): return (x, -z, y)

def bx(name, x0, x1, y0, y1, z0, z1, m, bev=0.0, seg=2):
    return box(name, (x1 - x0, z1 - z0, y1 - y0), G((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), m, bevel=bev, seg=seg)

def concrete(base, seed, pores=True, boards=False):
    n = noise2(TEX, TEX, 20, 4) * 0.55 + noise2(TEX, TEX, 3, 2) * 0.45
    c = np.array(base)[None, None] * (0.86 + 0.2 * n[..., None])
    if pores:
        rng = np.random.default_rng(seed); p = rng.random((TEX, TEX)) > 0.996
        c[p] *= 0.7
    if boards:
        y = np.arange(TEX)[:, None] % (TEX // 10); c[np.broadcast_to(y < 2, (TEX, TEX))] *= 0.84
        x = np.arange(TEX)[None, :] % (TEX // 2); c[np.broadcast_to(x < 2, (TEX, TEX))] *= 0.88
    return np.clip(c, 0, 1)

def hazard():
    y, x = np.mgrid[0:TEX, 0:TEX]
    band = ((x + y) // (TEX // 8)) % 2 == 0
    c = np.zeros((TEX, TEX, 3)); c[:] = srgb('#e7c33a'); c[~band] = srgb('#1d1d1f')
    return c * (0.92 + 0.08 * noise2(TEX, TEX, 8, 2)[..., None])

def stripes():
    W = 512; c = np.zeros((32, W, 3))
    for i in range(10): c[:, i * W // 10:(i + 1) * W // 10] = srgb('#c8261e' if i % 2 else '#f4f4f0')
    return c

def run():
    reset()
    wall = mat("gWall", (1, 1, 1), 0.9, image=tex_image("gWall", concrete(srgb('#d2cfc8'), 1)))
    bare = mat("gConcrete", (1, 1, 1), 0.92, image=tex_image("gConcrete", concrete(srgb('#a4a19b'), 2)))
    ceil = mat("gCeiling", (1, 1, 1), 0.95, image=tex_image("gCeiling", concrete(srgb('#d8d6d0'), 3, True, True)))
    yellow = mat("gYellow", srgb('#e7c33a'), 0.6)
    haz = mat("gHazard", (1, 1, 1), 0.55, image=tex_image("gHazard", hazard()))
    black = mat("gBlack", srgb('#1d1d1f'), 0.45, 0.4)
    housing = mat("gHousing", srgb('#d6d8da'), 0.45, 0.35)
    led = mat("gLed", srgb('#f4f8ff'), 0.3, emit=srgb('#eef4ff'), estr=2.2)
    refl = mat("gReflector", srgb('#f2f2ee'), 0.25)
    arm = mat("gArm", (1, 1, 1), 0.45, image=tex_image("gArm", stripes()))
    rubber = mat("gRubber", srgb('#18181a'), 0.8)

    M = Mesh()
    for i, m in enumerate((wall, bare, ceil)):
        M.quad(m, [(i, 0, 0), (i + 0.5, 0, 0), (i + 0.5, 0.5, 0), (i, 0.5, 0)], (0, 0, 1), [(0, 0), (1, 0), (1, 1), (0, 1)])
    node("gMats", M.build("gMats"))

    # Pillar: 4 m column, chamfered corners, a striped foot to 0.9 m with a yellow top edge.
    p = [bx("col", -0.22, 0.22, 0, 4.0, -0.22, 0.22, bare, 0.025)]
    p.append(bx("foot", -0.226, 0.226, 0.0, 0.86, -0.226, 0.226, haz, 0.02))
    p.append(bx("edge", -0.228, 0.228, 0.86, 0.9, -0.228, 0.228, yellow, 0.01))
    node("gPillar", p)

    # Wheel stop: a block with a rounded top, two reflector strips, two bolts.
    s = [bx("stop", -0.85, 0.85, 0, 0.12, -0.11, 0.11, yellow, 0.035, 3)]
    for x in (-0.45, 0.45):
        for z in (1, -1): s.append(bx("refl", x - 0.12, x + 0.12, 0.045, 0.085, z * 0.1105 - 0.0025, z * 0.1105 + 0.0025, refl))
        s.append(cyl("bolt", 0.022, 0.012, G(x * 1.55, 0.122, 0), black, 10))
    node("gStop", s)

    # LED batten: aluminium housing with end caps, a frosted diffuser underneath.
    l = [bx("housing", -1.2, 1.2, -0.03, 0.03, -0.08, 0.08, housing, 0.012)]
    for x in (-1.2, 1.2): l.append(bx("cap", x - 0.015, x + 0.015, -0.035, 0.035, -0.085, 0.085, black, 0.006))
    l.append(bx("diffuser", -1.15, 1.15, -0.042, -0.03, -0.05, 0.05, led, 0.006))
    node("gLed", l)

    # Fence post (1 m, a ball on top) and rail (1 m along z).
    node("gPost", [bx("post", -0.03, 0.03, 0, 0.98, -0.03, 0.03, black, 0.008), sphere("ball", 0.04, G(0, 0.99, 0), black, 12, 8)])
    node("gRail", [bx("rail", -0.025, 0.025, -0.025, 0.025, -0.5, 0.5, black, 0.008)])

    # Gate post: the yellow cabinet to 1.12 m, a black cap, a hinge hub at the arm's height facing +z.
    g = [bx("cab", -0.16, 0.16, 0, 1.12, -0.16, 0.16, yellow, 0.02)]
    g.append(bx("cap", -0.17, 0.17, 1.12, 1.18, -0.17, 0.17, black, 0.012))
    g.append(bx("door", -0.11, 0.11, 0.25, 0.85, 0.16, 0.168, yellow, 0.006))
    g.append(bx("lock", 0.06, 0.08, 0.52, 0.58, 0.168, 0.176, black))
    g.append(cyl("hub", 0.075, 0.06, G(0, 1.0, 0.19), black, 16, rot=(math.pi / 2, 0, 0)))
    node("gGatePost", g)

    # Arm: 5 m along -x from the hinge (scaled to the lane), rounded, a rubber tip and a counterweight.
    a = [bx("arm", -5.0, -0.05, -0.045, 0.045, -0.025, 0.025, arm, 0.012)]
    a.append(bx("tip", -5.06, -4.98, -0.05, 0.05, -0.03, 0.03, rubber, 0.015))
    a.append(bx("weight", 0.0, 0.32, -0.07, 0.07, -0.04, 0.04, black, 0.015))
    node("gArm", a)

    bpy.ops.export_scene.gltf(filepath=f"{OUT}/garage.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported garage", os.path.getsize(f"{OUT}/garage.glb") // 1024, "KB")

if __name__ == "__main__": run()
