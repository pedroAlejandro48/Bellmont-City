"""The free parking lots (lot.glb), in one lot's own frame: x = u from the block's middle toward its street corner,
z = v likewise (the game mirrors it into each corner of its block), y up from the street (the lot's surface is
the sidewalk's height). `lot`: the asphalt of the lot and its driveway (material `asphalt`, swapped for the city's,
UVs at the city ground's scale), the painted bay lines, the yellow wheel stops and the grey kerbs — the same
places as config.ts parkingLot's bumps. `lotSign`: the double-faced FREE P sign on its post (faces `psign`)."""
from props import *
from city import Mesh
import bmesh

INNER, OUTER, ROW, A0, A1, SPOTS = 0.5, 16.0, 5.0, 5.5, 11.0, 5
SH, BLOCK, CURB_RAMP = 0.15, 40.0, 1.5
BUMP_H, BUMP_D, STOP_LEN = 0.12, 0.22, 1.7
CITY = None  # set from argv

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def run():
    global CITY
    CITY = float(os.environ.get("CITY_GROUND", "1000"))
    reset()
    asphalt = mat("asphalt", srgb('#3a3c3f'), 0.95)
    paint = mat("lotPaint", srgb('#eceee9'), 0.7)
    stop = mat("lotStop", srgb('#d9c043'), 0.8)
    kerb = mat("lotKerb", srgb('#a9a59c'), 0.9)
    M = Mesh(); y = SH + 0.006; k = 1 / CITY
    def ground(u0, u1, v0, v1):
        M.quad(asphalt, [(u0, y, v1), (u1, y, v1), (u1, y, v0), (u0, y, v0)], (0, 1, 0), [(u0 * k, -v1 * k), (u1 * k, -v1 * k), (u1 * k, -v0 * k), (u0 * k, -v0 * k)])
    ground(INNER, OUTER, INNER, OUTER); ground(OUTER, BLOCK / 2 - CURB_RAMP, A0, A1)
    w = (OUTER - INNER) / SPOTS
    for (v0, v1) in ((INNER, INNER + ROW), (OUTER - ROW, OUTER)):
        for i in range(SPOTS + 1):
            u = INNER + w * i
            M.box(paint, u - 0.05, u + 0.05, y, y + 0.008, v0 + 0.15, v1 - 0.15, skip=('-y',))
    objs = M.build("lot")
    # wheel stops: a block with a narrower top, rounded; kerbs plain blocks with a bevel
    def block(name, u0, u1, v0, v1, m, bev=0.02):
        return box(name, (u1 - u0, v1 - v0, BUMP_H), (( u0 + u1) / 2, -(v0 + v1) / 2, SH + BUMP_H / 2), m, bevel=bev, seg=2)
    hd = BUMP_D / 2
    for back in (INNER + 0.75, OUTER - 0.75):
        for i in range(SPOTS):
            u = INNER + w * (i + 0.5)
            o = block("stop", u - STOP_LEN / 2, u + STOP_LEN / 2, back - hd, back + hd, stop, 0.035); objs.append(o)
    edge = OUTER + 0.11
    for (u0, u1, v0, v1) in ((INNER, edge + hd, edge - hd, edge + hd), (edge - hd, edge + hd, INNER, A0), (edge - hd, edge + hd, A1, edge - hd)):
        objs.append(block("kerb", u0, u1, v0, v1, kerb))
    node("lot", objs)
    # sign: post, board, two faces
    pole = mat("signPole", srgb('#3a3f45'), 0.35, 0.7); board = mat("signEdge", srgb('#e8ecf2'), 0.6); face = mat("psign", (1, 1, 1), 0.5)
    p = cyl("post", 0.04, 1.86, (0, 0, 0.93), pole, 10)
    b = box("board", (0.62, 0.03, 0.78), (0, 0, 2.25), board, bevel=0.006, seg=2)
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
    for s in (1, -1):
        z = 0.0155 * s
        pts = [(-0.3, 1.87), (0.3, 1.87), (0.3, 2.63), (-0.3, 2.63)]
        vs = [bm.verts.new((x * s, -z, yy)) for (x, yy) in pts]
        f = bm.faces.new(vs)
        for lp, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uvl].uv = uv
    faces = mesh_obj("faces", bm, face)
    cap = cyl("cap", 0.05, 0.03, (0, 0, 1.87), pole, 10)
    node("lotSign", [p, b, faces, cap])
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/lot.glb", export_format='GLB', export_image_format='JPEG', export_apply=True, export_yup=True)
    print("exported lot", os.path.getsize(f"{OUT}/lot.glb") // 1024, "KB")

if __name__ == "__main__": run()
