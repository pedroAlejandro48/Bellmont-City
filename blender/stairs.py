"""The apartment buildings' stairwell (stairs.glb, node `stairwell`), in the building's whole frame, from the lobby up to
the top floor's ceiling — the same plan in every apartment building (stairs.ts stairPlan, read from STAIRS_JSON),
and the narrow stairs from the lobby down to P (`pstairs`, pstairs.ts pPlan, in its own quarter-turned frame).
It is Stairs.tsx's stairGeometry box for box (so nothing it adds shares a plane with the floors' slabs or walls),
with: terrazzo treads and landings (stTread) with grey rubber nosings (stNose), the walls (stWall, the code swaps in
the hallway's paint), round handrails on brackets (stRail), the ceiling light panels (stLight, emissive)."""
from props import *
from city import Mesh
import bmesh, json

TEX = 512

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def G(x, y, z): return (x, -z, y)

def terrazzo():
    T = 1024; rng = np.random.default_rng(7)
    c = np.zeros((T, T, 3)); c[:] = srgb('#c9c3b8')
    c *= (0.95 + 0.07 * noise2(T, T, 24, 3))[..., None]
    yy, xx = np.mgrid[-3:4, -3:4]
    cols = [srgb('#9d978c'), srgb('#dcd7ce'), srgb('#8a857c'), srgb('#b8ad99')]
    for _ in range(26000):
        x, y = rng.integers(3, T - 3, 2); r = rng.uniform(0.8, 2.6)
        m = (xx ** 2 + yy ** 2) <= r * r
        patch = c[y - 3:y + 4, x - 3:x + 4]; patch[m] = cols[rng.integers(0, 4)]
    return np.clip(c, 0, 1)

def tube(name, a, b, r, m, seg=12):
    a = Vector(G(*a)); b = Vector(G(*b)); d = b - a
    o = cyl(name, r, d.length, (a + b) / 2, m, seg)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    smooth(o)
    return o

def run():
    reset()
    D = json.load(open(os.environ["STAIRS_JSON"]))
    p, LAND_W, SW, TREAD, floors, top, NF = D["plan"], D["LAND_W"], D["SW"], D["TREAD"], D["floors"], D["top"], D["APT_FLOORS"]
    tread = mat("stTread", (1, 1, 1), 0.7, image=tex_image("stTread", terrazzo()))
    nose = mat("stNose", srgb('#4a4d52'), 0.75)
    wall = mat("stWall", srgb('#e3dccf'), 0.9)
    rail = mat("stRail", srgb('#5a5f66'), 0.35, 0.6)
    light = mat("stLight", srgb('#fffaf0'), 0.4, emit=srgb('#fff3d6'), estr=1.2)
    def build(p, main):
        M = Mesh(); extra = []
        def box(m, x0, x1, y0, y1, z0, z1):
            if x1 - x0 < 1e-4 or y1 - y0 < 1e-4 or z1 - z0 < 1e-4: return
            M.box(m, x0, x1, y0, y1, z0, z1)
        bottom = p["west"][0]
        zA = (p["zm"] + SW / 2, p["z1"]); zB = (p["z0"], p["zm"] - SW / 2)
        for f in p["flights"]:
            riser = f["rise"] / f["n"]; z0, z1 = zA if f["dir"] == 1 else zB
            for i in range(f["n"] - 1):
                xa = p["xa"] + i * TREAD if f["dir"] == 1 else p["xa"] + f["run"] - (i + 1) * TREAD
                y = f["y"] + (i + 1) * riser
                box(tread, xa, xa + TREAD, y - riser - 0.2, y, z0, z1)
                n0 = xa if f["dir"] == 1 else xa + TREAD - 0.03
                box(nose, n0, n0 + 0.03, y + 0.001, y + 0.006, z0 + 0.02, z1 - 0.02)
            L = f["run"] + TREAD; dy = f["rise"] * f["dir"]
            for (z, w0, w1) in ((z0 + 0.06, z0, z0 + 0.05), (z1 - 0.06, z1 - 0.05, z1)):
                cx, cy = p["xa"] + f["run"] / 2, f["y"] + f["rise"] / 2 + 0.9
                hx, hy = L / 2, dy / 2
                extra.append(tube("rail", (cx - hx, cy - hy, z), (cx + hx, cy + hy, z), 0.024, rail))
                for k in (0.15, 0.5, 0.85):
                    x = p["xa"] + f["run"] * k; y = f["y"] + f["rise"] * (k if f["dir"] == 1 else 1 - k) + 0.9
                    box(rail, x - 0.015, x + 0.015, y - 0.06, y - 0.02, w0, w1)
        if not main:
            # P's landing (out through the doorway), the floor under the flights, the half-way landing.
            box(tread, p["x0"], p["xa"], bottom - 0.2, bottom, p["z0"] - 0.2, p["z1"])
            box(tread, p["xa"], p["xe"] + 0.15, bottom - 0.2, bottom - 0.002, p["z0"], p["z1"])
            for e in p["east"]: box(tread, e["x"], p["xe"], e["y"] - 0.2, e["y"], p["z0"], p["z1"])
            return M.build("pstair") + [join(extra, "prails")]
        for y in p["west"]:
            if y > bottom + 1e-3: box(tread, p["x0"], p["xa"], y - 0.2, y, p["z0"], p["z1"] + SW + 0.02)
        for e in p["east"]: box(tread, e["x"], p["xe"], e["y"] - 0.2, e["y"], p["z0"], p["z1"])
        box(wall, p["x0"], p["xe"], bottom, top, p["z0"] - 0.1, p["z0"] + 0.01)
        box(wall, p["x0"] - 0.1, p["x0"] + 0.01, bottom, top, p["z0"] + 0.01, p["z1"])
        box(wall, p["xe"], p["xe"] + 0.15, bottom, top, p["z0"] + 0.01, p["z1"] + SW)
        box(wall, p["xa"], p["xb"], bottom, top, p["zm"] - SW / 2, p["zm"] + SW / 2)
        box(wall, p["xa"], p["xa"] + SW, topFloor, top, p["zm"] + SW / 2, p["z1"])
        # (The lobby's wall beside its landing, under the first floor's.)
        box(wall, p["x0"] + 0.01, p["xa"], bottom, floors[2] - 0.19, p["zm"] - SW / 2, p["zm"] + SW / 2)
        o0, o1 = p["x0"] + 0.05, p["x0"] + LAND_W - 0.05
        box(wall, p["x0"], o0, bottom, top, p["z1"], p["z1"] + SW)
        box(wall, o1, p["xe"], bottom, top, p["z1"], p["z1"] + SW)
        for f in range(1, NF + 1):
            y = floors[f]; nxt = floors[f + 1] if f < NF else top
            box(wall, o0, o1, y + 2.3, nxt, p["z1"], p["z1"] + SW)
        for i, e in enumerate(p["east"]):
            above = p["east"][i + 1] if i + 1 < len(p["east"]) else None
            ceil = above["y"] - 0.2 if above else top
            cx, cz = (p["xb"] + p["xe"]) / 2, (p["z0"] + p["z1"]) / 2
            box(light, cx - 0.25, cx + 0.25, ceil - 0.025, ceil + 0.01, cz - 0.25, cz + 0.25)
        return M.build("stair") + [join(extra, "rails")]
    topFloor = floors[NF]
    node("stairwell", build(p, True))
    node("pstairs", build(D["pplan"], False))
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/stairs.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported stairs", os.path.getsize(f"{OUT}/stairs.glb") // 1024, "KB")

if __name__ == "__main__": run()
