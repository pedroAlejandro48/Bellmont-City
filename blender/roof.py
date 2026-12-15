"""The apartment roofs (roof.glb), in the building's whole frame with y 0 at the roof's walking surface (the game
places it at the slab's top). Read from ROOF_JSON (roof.ts roofPlan: the same in every building). `roofBulk`: the
little room over the ladder — its walls box for box as the code had them (so its solids match), a steel frame round
the doorway with a raised threshold plate, a cap slab overhanging 5 cm with a drip edge; `roofEdge`: a stone
coping along the roof's edge (flat, 6 cm, so walking over it reads right). Materials rfWall (render), rfCap
(concrete), rfFrame (steel), rfCoping (stone)."""
from props import *
from city import Mesh, stucco
import bmesh, json

TEX = 512

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def run():
    reset()
    D = json.load(open(os.environ["ROOF_JSON"])); K = D["plan"]["bulk"]; H = D["BULK_H"]; t = K["t"]
    def tex(base, s, k=1.0):
        n = noise2(TEX, TEX, s, 4)
        return np.clip(np.array(srgb(base))[None, None] * (0.86 + 0.24 * k * n[..., None]), 0, 1)
    wall = mat("rfWall", (1, 1, 1), 0.9, image=tex_image("rfWall", tex('#cfc6b6', 14)))
    cap = mat("rfCap", (1, 1, 1), 0.92, image=tex_image("rfCap", tex('#9c9890', 8, 1.4)))
    frame = mat("rfFrame", srgb('#6b7077'), 0.4, 0.6)
    coping = mat("rfCoping", (1, 1, 1), 0.85, image=tex_image("rfCoping", tex('#b9b2a6', 20)))
    M = Mesh()
    x0, x1, z0, z1, dz = K["x0"], K["x1"], K["z0"], K["z1"], K["doorZ"]
    door = K["door"]; doorH = 2.05
    w0, w1 = (z0, z0 + t) if dz == z1 else (z1 - t, z1)
    d0, d1 = (z1 - t, z1) if dz == z1 else (z0, z0 + t)
    for (a, c, d, e, ya, yb) in ((x0, x1, w0, w1, 0, H), (x0, x0 + t, z0 + t, z1 - t, 0, H), (x1 - t, x1, z0 + t, z1 - t, 0, H),
                                 (x0 + t, door[0], d0, d1, 0, H), (door[1], x1 - t, d0, d1, 0, H), (door[0], door[1], d0, d1, doorH, H)):
        M.box(wall, a, c, ya, yb, d, e)
    # The cap: the code's slab (0.12, 5 cm over each side) with a thin drip edge under its rim.
    M.box(cap, x0 - 0.05, x1 + 0.05, H, H + 0.12, z0 - 0.05, z1 + 0.05)
    for (a, c, d, e) in ((x0 - 0.05, x1 + 0.05, z0 - 0.05, z0 - 0.03), (x0 - 0.05, x1 + 0.05, z1 + 0.03, z1 + 0.05),
                         (x0 - 0.05, x0 - 0.03, z0 - 0.03, z1 + 0.03), (x1 + 0.03, x1 + 0.05, z0 - 0.03, z1 + 0.03)):
        M.box(cap, a, c, H - 0.04, H, d, e)
    # Steel frame round the doorway, both faces, standing 1 cm proud of the wall; a threshold plate.
    out = 1 if dz == z1 else -1
    for f in (d1, d0):
        s = 1 if f == d1 else -1
        za, zb = (f, f + 0.01) if s > 0 else (f - 0.01, f)
        M.box(frame, door[0] - 0.06, door[0], 0, doorH + 0.06, za, zb)
        M.box(frame, door[1], door[1] + 0.06, 0, doorH + 0.06, za, zb)
        M.box(frame, door[0], door[1], doorH, doorH + 0.06, za, zb)
    M.box(frame, door[0], door[1], 0.0, 0.012, d0 - 0.02, d1 + 0.02)
    node("roofBulk", M.build("roofBulk"))
    E = Mesh(); W, Dp = 7.45, 14.7
    for (a, c, d, e) in ((-W, W, -Dp, -Dp + 0.25), (-W, W, 0.2 - 0.25, 0.2), (-W, -W + 0.25, -Dp + 0.25, -0.05), (W - 0.25, W, -Dp + 0.25, -0.05)):
        E.box(coping, a, c, 0.0, 0.06, d, e)
    node("roofEdge", E.build("roofEdge"))
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/roof.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported roof", os.path.getsize(f"{OUT}/roof.glb") // 1024, "KB")

if __name__ == "__main__": run()
