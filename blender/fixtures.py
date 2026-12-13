"""Bathroom and kitchen fixtures group (fixtures.glb): toilet, vanity, kitchen sink cabinet. Game frame, origins
where the game's groups sit; shapes keep the old ones' key heights (seat 0.42, bowl water 0.36, basin 0.86)."""
from props import *
from home import G, gbox, M, handle
from street import parent_all

def lathe(name, prof, m, segs=40, sx=1.0, at=(0, 0, 0)):
    """Revolve a (r, y) profile round the game's y axis, squeezed by sx along x."""
    bm = bmesh.new(); rings = []
    for k in range(segs):
        a = 2 * math.pi * k / segs
        rings.append([bm.verts.new(G(at[0] + math.cos(a) * r * sx, at[1] + y, at[2] + math.sin(a) * r)) for r, y in prof])
    for k in range(segs):
        A, Bq = rings[k], rings[(k + 1) % segs]
        for i in range(len(prof) - 1):
            try: bm.faces.new((A[i], Bq[i], Bq[i + 1], A[i + 1]))
            except ValueError: pass
    o = mesh_obj(name, bm, m); bmesh_fix(o); smooth(o, 1.2); box_uv(o)
    return o

def bmesh_fix(o):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(o.data); bm.free()

def fixtures():
    reset(); m = M()
    porc = mat("porcelain", srgb('#fbfbf9'), 0.1)
    seat = mat("seat", srgb('#e9e8e2'), 0.3)
    chrome = mat("chrome", srgb('#d4d9de'), 0.15, 0.9)
    wood = mat("vanitywood", (1, 1, 1), 0.55, image=wood_tex(srgb('#5a3a26'), srgb('#7a5236'), "vanitywood"))
    stone = mat("stone", srgb('#e4e0d9'), 0.25)
    trim = mat("trim", srgb('#4f585e'), 0.5)
    # --- toilet (faces +x; tank against the wall at x -0.24)
    t = []
    t.append(gbox("tank", -0.33, -0.15, 0.46, 0.84, -0.22, 0.22, porc, 0.03, 3))
    t.append(gbox("tanklid", -0.34, -0.14, 0.84, 0.885, -0.23, 0.23, porc, 0.015, 2))
    t.append(cyl("button", 0.022, 0.01, G(-0.24, 0.89, 0), chrome, 16))
    # pedestal + bowl: one lathe (squeezed 1.25 along x): foot, waist, flaring to the rim, inner wall down to the water
    prof = [(0.0, 0.0), (0.13, 0.0), (0.12, 0.05), (0.1, 0.16), (0.13, 0.28), (0.17, 0.37), (0.18, 0.4), (0.165, 0.405), (0.14, 0.39), (0.1, 0.36), (0.0, 0.36)]
    t.append(lathe("bowl", prof, porc, 40, 1.25, (0.05, 0, 0)))
    # seat ring and lid hinged up against the tank
    ring = lathe("seatring", [(0.13, 0.405), (0.18, 0.405), (0.185, 0.42), (0.175, 0.435), (0.135, 0.435), (0.125, 0.42), (0.13, 0.405)], seat, 40, 1.3, (0.06, 0, 0))
    t.append(ring)
    lid = gbox("lid", -0.15, -0.12, 0.44, 0.86, -0.19, 0.19, seat, 0.012); t.append(lid)
    parent_all("toilet", t)
    # --- vanity (its own frame: front +z), mirror stays in the game
    v = [gbox("plinth", -0.28, 0.28, 0.0, 0.1, -0.18, 0.24, trim)]
    v.append(gbox("cabinet", -0.3, 0.3, 0.09, 0.8, -0.21, 0.24, wood, 0.004))
    for sd in (-1, 1):
        v.append(gbox("door", sd * 0.15 - 0.145, sd * 0.15 + 0.145, 0.12, 0.78, 0.24, 0.255, wood, 0.003))
        v.append(gbox("pull", sd * 0.05 - 0.008, sd * 0.05 + 0.008, 0.6, 0.72, 0.255, 0.275, chrome, 0.004))
    v.append(gbox("top", -0.32, 0.32, 0.8, 0.83, -0.23, 0.27, stone, 0.006))
    # a vessel basin standing on the top (inside floor 0.86, rim 0.95)
    v.append(lathe("basin", [(0.0, 0.83), (0.12, 0.83), (0.17, 0.86), (0.19, 0.92), (0.19, 0.95), (0.175, 0.952), (0.17, 0.92), (0.14, 0.875), (0.08, 0.86), (0.0, 0.86)], porc, 40, 1.0, (0, 0, 0.05)))
    v.append(cyl("drain", 0.022, 0.004, G(0, 0.862, 0.05), chrome, 16))
    parent_all("vanity", v)
    export("fixtures")

if __name__ == '__main__':
    fixtures()
