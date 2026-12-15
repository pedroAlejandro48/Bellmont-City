"""The apartment elevators (lift.glb), in game coordinates (x right, y up, z toward the car's front doorway).
`liftCar`: the car's shell — floor, ceiling, the solid right wall, the left wall round its window (frame included),
under- and top-side, the front and back doorways (walls either side, headers, jambs, sills with their door groove),
the button plate and screen housing, a round handrail — with exactly the code's sizes (SHAFT 2.6, car 2.3,
LIFT_DOOR 1.2, SLOT 0.7), so nothing meets anything in a shared plane. The lamp, glass, buttons and screen stay in
code. `liftPanel`: one door leaf from x 0 to its meeting edge (x 0.63, rubber there), 2.3 m tall, mirrored by the
game for the other side. `liftCall`: the call button's steel plate (its ring and button stay code: they light up).
Materials: liftSteel (brushed), liftDoor (brushed, lighter), liftBlack, liftShaft, liftFloor (stone tiles)."""
from props import *
from city import Mesh
import bmesh

TEX = 512
SHAFT, LD, SLOT = 2.6, 1.2, 0.7
S = SHAFT - 0.3

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def G(x, y, z): return (x, -z, y)

def bc(name, c, size, m, bev=0.0):
    """A box centred at game point c with game size (w, h, d)."""
    return box(name, (size[0], size[2], size[1]), G(*c), m, bevel=bev, seg=2)

def brushed(base, seed, light=1.0):
    rng = np.random.default_rng(seed)
    rows = rng.random((TEX, 1)) * 0.6 + noise2(TEX, 1, 6, 2) * 0.4
    n = np.broadcast_to(rows, (TEX, TEX)) * 0.7 + noise2(TEX, TEX, 40, 2) * 0.3
    return np.clip(np.array(base)[None, None] * light * (0.9 + 0.16 * n[..., None]), 0, 1)

def tiles():
    y, x = np.mgrid[0:TEX, 0:TEX]
    n = noise2(TEX, TEX, 10, 4)
    c = np.array(srgb('#3a3d44'))[None, None] * (0.85 + 0.3 * n[..., None])
    joint = ((x % (TEX // 4)) < 3) | ((y % (TEX // 4)) < 3)
    c[joint] *= 0.55
    return np.clip(c, 0, 1)

def run():
    reset()
    steel = mat("liftSteel", (1, 1, 1), 0.32, 0.75, image=tex_image("liftSteel", brushed(srgb('#c4c9cf'), 1)))
    door = mat("liftDoor", (1, 1, 1), 0.38, 0.3, image=tex_image("liftDoorTex", brushed(srgb('#b7bdc4'), 2)))
    black = mat("liftBlack", srgb('#1d1f24'), 0.5)
    shaft = mat("liftShaft", srgb('#2b2d32'), 0.9, 0.2)
    floor = mat("liftFloor", (1, 1, 1), 0.7, image=tex_image("liftFloor", tiles()))
    rubber = mat("liftRubber", srgb('#141416'), 0.85)

    o = []
    M = Mesh()
    h = S / 2; fz = (S + 0.13) / 2
    M.quad(floor, [(-h, 0.01, fz), (h, 0.01, fz), (h, 0.01, -fz), (-h, 0.01, -fz)], (0, 1, 0), [(0, 0), (1, 0), (1, (S + 0.13) / S), (0, (S + 0.13) / S)])
    M.quad(steel, [(-h, 2.42, -h), (h, 2.42, -h), (h, 2.42, h), (-h, 2.42, h)], (0, -1, 0), [(0, 0), (1, 0), (1, 1), (0, 1)])
    o += M.build("liftCarQuads")
    o.append(bc("wallR", (S / 2 - 0.02, 1.21, 0), (0.04, 2.42, S), steel))
    side = S / 2 - SLOT / 2
    for k in (-1, 1): o.append(bc("wallL", (-S / 2 + 0.02, 1.21, k * (SLOT / 2 + side / 2)), (0.04, 2.42, side), steel))
    o.append(bc("wallLb", (-S / 2 + 0.02, 0.5, 0), (0.04, 1.0, SLOT), steel))
    o.append(bc("wallLt", (-S / 2 + 0.02, 2.21, 0), (0.04, 0.42, SLOT), steel))
    for (z, y, w, hh) in ((0, 1.0, SLOT + 0.06, 0.04), (0, 2.0, SLOT + 0.06, 0.04), (-SLOT / 2, 1.5, 0.04, 1.04), (SLOT / 2, 1.5, 0.04, 1.04)):
        o.append(bc("winFrame", (-S / 2 + 0.0435, y, z), (0.043, hh, w), black, 0.006))
    o.append(bc("under", (0, -0.08, 0), (S, 0.15, S), shaft))
    o.append(bc("top", (0, 2.5, 0), (S, 0.14, S), shaft))
    for f in (1, -1):  # front doorway, and the back one (turned round)
        def B(name, c, size, m, bev=0.0): o.append(bc(name, (c[0] * f, c[1], c[2] * f), size, m, bev))
        sw = S / 2 - 0.04 - LD / 2
        for k in (-1, 1): B("front", (k * (LD / 2 + sw / 2), 1.21, S / 2 - 0.03), (sw, 2.42, 0.04), steel)
        B("header", (0, 2.36, S / 2 - 0.03), (LD + 0.02, 0.12, 0.036), steel)
        for k in (-1, 1): B("jamb", (k * (LD / 2 + 0.015), 1.145, S / 2 - 0.055), (0.05, 2.29, 0.03), door, 0.004)
        B("jambTop", (0, 2.31, S / 2 - 0.055), (LD + 0.08, 0.03, 0.03), door, 0.004)
        B("sill", (0, 0.012, S / 2 + 0.01), (LD + 0.06, 0.012, 0.12), steel, 0.003)
        B("groove", (0, 0.0195, S / 2 + 0.01), (LD, 0.002, 0.012), black)
    px, pz = -S / 2 + 0.05, S / 2 - 0.35
    o.append(bc("plate", (px, 1.25, pz), (0.02, 0.62, 0.24), black, 0.004))
    o.append(bc("screenBox", (px, 1.67, pz), (0.025, 0.15, 0.26), black, 0.004))
    # Handrail: a round tube on two brackets along the right wall.
    rail = cyl("rail", 0.02, S - 0.1, G(S / 2 - 0.065, 1.0, 0), steel, 16, rot=(math.pi / 2, 0, 0)); smooth(rail); o.append(rail)
    for z in (-(S / 2 - 0.25), S / 2 - 0.25):
        o.append(bc("bracket", (S / 2 - 0.05, 1.0, z), (0.05, 0.03, 0.03), steel, 0.006))
    node("liftCar", o)

    # One door leaf: x 0 (its outer edge) to half (the seam), a rubber edge at the seam, two brushed bands each face.
    half, T = LD / 2 + 0.03, 0.03
    p = [bc("leaf", (half / 2, 1.15, 0), (half, 2.3, T), door, 0.003)]
    p.append(bc("rubber", (half - 0.004, 1.15, 0), (0.008, 2.3, T + 0.012), rubber))
    for y in (0.35, 2.0):
        for zf in (1, -1): p.append(bc("band", (half / 2 - 0.01, y, zf * (T / 2 + 0.003)), (half - 0.06, 0.03, 0.004), steel))
    node("liftPanel", p)

    node("liftCall", [bc("plate", (0, 0, 0.01), (0.12, 0.2, 0.03), steel, 0.006)])

    bpy.ops.export_scene.gltf(filepath=f"{OUT}/lift.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported lift", os.path.getsize(f"{OUT}/lift.glb") // 1024, "KB")

if __name__ == "__main__": run()
