"""Apartment buildings' outside (apt.glb), in the game's building frame (x across, +z toward the front street, the
front face at z = 0, the back at z = -D, y up from the first upper floor). One storey slice per window-side
variant (aptStorey_p: the windows' side face at +x, aptStorey_n: at -x), stacked by the game for floors 2-15
except the ones drawn from inside; aptSlot: one storey of the elevator's glass slot up the left face (always all
the way up). The window positions are the apartment floor's real ones (aptRoom.ts aptFloor)."""
from props import *
from city import Mesh, stucco, stone
import bmesh

W = D = 14.5; H = 3.0; OUT_ = 0.03
FRONT = [(-6.45, -2.9, 0.95), (-1.15, 0.19, 0.95), (1.03, 3.3, 0.95), (3.85, 6.1, 1.25)]
SIDE = {1: [(-8.61, -2.2, 0.95)], -1: [(-9.51, -3.05, 0.95)]}
TOP = 2.35
# The window at the hallway's end beside the elevator, on the left (-x) face on every floor (aptRoom hallWin; a = z).
HALL_WIN = (-11.35, -10.45, 0.95)
SLOT_Z, SLOT, SLOT_J, MINX = -13.0, 0.7, 0.03, -7.05
TEX = 512

# Faces: origin on the plane, tangent a (left to right seen from outside), normal.
def faces():
    x, z0, z1 = W / 2 + OUT_, OUT_, -D - OUT_
    return {
        'front': ((0, 0, z0), (1, 0, 0), (0, 0, 1), (-x, x)),
        'back': ((0, 0, z1), (-1, 0, 0), (0, 0, -1), (-x, x)),
        '+x': ((x, 0, 0), (0, 0, -1), (1, 0, 0), (-z0, -z1)),   # a = -z
        '-x': ((-x, 0, 0), (0, 0, 1), (-1, 0, 0), (z1, z0)),    # a = z
    }
F = faces()
def P(f, a, y, d=0.0):
    o, t, n, _ = F[f]
    return (o[0] + t[0] * a + n[0] * d, y, o[2] + t[2] * a + n[2] * d)
def rect(M, m, f, a0, a1, y0, y1, d=0.0):
    M.quad(m, [P(f, a0, y0, d), P(f, a1, y0, d), P(f, a1, y1, d), P(f, a0, y1, d)], F[f][2])

def wall_with(M, m, f, ops):
    lo, hi = F[f][3]
    xs = sorted({lo, hi, *[a for o in ops for a in o[:2]]}); ys = sorted({0, H, *[y for o in ops for y in o[2:]]})
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            a0, a1, y0, y1 = xs[i], xs[i + 1], ys[j], ys[j + 1]
            if any(o[0] <= (a0 + a1) / 2 <= o[1] and o[2] <= (y0 + y1) / 2 <= o[3] for o in ops): continue
            rect(M, m, f, a0, a1, y0, y1)

def window(M, mt, f, a0, a1, y0, y1, rd=0.13, fr=0.06):
    wall, frame, glass, sill = mt
    t = F[f][1]; n = F[f][2]; nt = tuple(-c for c in t)
    M.quad(wall, [P(f, a0, y0, 0), P(f, a0, y0, -rd), P(f, a0, y1, -rd), P(f, a0, y1, 0)], t)
    M.quad(wall, [P(f, a1, y0, -rd), P(f, a1, y0, 0), P(f, a1, y1, 0), P(f, a1, y1, -rd)], nt)
    M.quad(wall, [P(f, a0, y1, 0), P(f, a0, y1, -rd), P(f, a1, y1, -rd), P(f, a1, y1, 0)], (0, -1, 0))
    M.quad(sill, [P(f, a0, y0, -rd), P(f, a0, y0, 0), P(f, a1, y0, 0), P(f, a1, y0, -rd)], (0, 1, 0))
    d = -rd
    rect(M, frame, f, a0, a1, y1 - fr, y1, d); rect(M, frame, f, a0, a1, y0, y0 + fr, d)
    rect(M, frame, f, a0, a0 + fr, y0 + fr, y1 - fr, d); rect(M, frame, f, a1 - fr, a1, y0 + fr, y1 - fr, d)
    mid = (a0 + a1) / 2
    rect(M, frame, f, mid - 0.03, mid + 0.03, y0 + fr, y1 - fr, d + 0.004)
    gx0, gx1, gy0, gy1 = a0 + fr, a1 - fr, y0 + fr, y1 - fr
    M.quad(glass, [P(f, gx0, gy0, d - 0.01), P(f, gx1, gy0, d - 0.01), P(f, gx1, gy1, d - 0.01), P(f, gx0, gy1, d - 0.01)], n,
           [(0.02, 0.02), (0.98, 0.02), (0.98, 0.98), (0.02, 0.98)])
    # stone sill sticking out under the opening
    s0, s1, sy0, sy1, out = a0 - 0.06, a1 + 0.06, y0 - 0.06, y0, 0.06
    M.quad(sill, [P(f, s0, sy1, 0), P(f, s1, sy1, 0), P(f, s1, sy1, out), P(f, s0, sy1, out)], (0, 1, 0))
    M.quad(sill, [P(f, s0, sy0, out), P(f, s1, sy0, out), P(f, s1, sy1, out), P(f, s0, sy1, out)], n)
    M.quad(sill, [P(f, s0, sy0, 0), P(f, s0, sy0, out), P(f, s0, sy1, out), P(f, s0, sy1, 0)], nt)
    M.quad(sill, [P(f, s1, sy0, out), P(f, s1, sy0, 0), P(f, s1, sy1, 0), P(f, s1, sy1, out)], t)
    M.quad(sill, [P(f, s0, sy0, 0), P(f, s1, sy0, 0), P(f, s1, sy0, out), P(f, s0, sy0, out)], (0, -1, 0))

def band(M, m, f):
    """A thin stone band at each floor's slab line (the old picture's floor line), 4 cm proud."""
    lo, hi = F[f][3]; y0, y1, o = 0.0, 0.16, 0.04
    rect(M, m, f, lo - o, hi + o, y0, y1, o)
    M.quad(m, [P(f, lo - o, y1, 0), P(f, hi + o, y1, 0), P(f, hi + o, y1, o), P(f, lo - o, y1, o)], (0, 1, 0))
    M.quad(m, [P(f, lo - o, y0, o), P(f, hi + o, y0, o), P(f, hi + o, y0, 0), P(f, lo - o, y0, 0)], (0, -1, 0))

def slot_gap():
    # on the -x face, a = z
    return (SLOT_Z - SLOT / 2 - SLOT_J, SLOT_Z + SLOT / 2 + SLOT_J)

def storey(ws, mats):
    M = Mesh(); wall, frame, glass, sill = mats['wall'], mats['frame'], mats['glass'], mats['sill']
    mt = (wall, frame, glass, sill)
    ops = [(a0, a1, y0, TOP) for (a0, a1, y0) in FRONT]
    wall_with(M, wall, 'front', ops)
    for o in ops: window(M, mt, 'front', *o)
    side = '+x' if ws == 1 else '-x'
    sops = [(min(-a0, -a1) if side == '+x' else min(a0, a1), max(-a0, -a1) if side == '+x' else max(a0, a1), y0, TOP) for (a0, a1, y0) in SIDE[ws]]
    g0, g1 = slot_gap()
    for f in ('front', 'back', '+x', '-x'):
        if f == 'front': continue
        o = sops if f == side else []
        hw = [(HALL_WIN[0], HALL_WIN[1], HALL_WIN[2], TOP)] if f == '-x' else []
        if f == '-x': o = o + hw + [(g0, g1, -1, H + 1)]
        wall_with(M, wall, f, [(a, b, max(0, y0), min(H, y1)) for (a, b, y0, y1) in o])
        for w in (sops if f == side else []) + hw: window(M, mt, f, *w)
    for f in ('front', 'back', '+x'): band(M, sill, f)
    # (the -x face's band stops either side of the slot)
    lo, hi = F['-x'][3]
    for (a, b) in ((lo, g0), (g1, hi)):
        y0, y1, o = 0.0, 0.16, 0.04
        aa, bb = (a - o if a == lo else a), (b + o if b == hi else b)
        rect(M, sill, '-x', aa, bb, y0, y1, o)
        M.quad(sill, [P('-x', aa, y1, 0), P('-x', bb, y1, 0), P('-x', bb, y1, o), P('-x', aa, y1, o)], (0, 1, 0))
        M.quad(sill, [P('-x', aa, y0, o), P('-x', bb, y0, o), P('-x', bb, y0, 0), P('-x', aa, y0, 0)], (0, -1, 0))
        for e in ((g0,) if b == g0 else ()) + ((g1,) if a == g1 else ()):
            nn = (0, 0, -1) if e == g0 else (0, 0, 1)
            M.quad(sill, [P('-x', e, y0, 0), P('-x', e, y0, o), P('-x', e, y1, o), P('-x', e, y1, 0)], nn)
    return M

def slot(mats):
    """One storey of the elevator's window slot: jambs through the wall, dark glass, side frames, the floor's mullion."""
    M = Mesh(); fr, gl = mats['slotframe'], mats['slotglass']
    out = -(W / 2 + OUT_)
    for k in (-1, 1):
        z = SLOT_Z + k * (SLOT / 2 + SLOT_J / 2)
        M.box(fr, out + 0.005, MINX - 0.005, 0, H, z - SLOT_J / 2, z + SLOT_J / 2, skip=('+y', '-y'))
        zz = SLOT_Z + k * (SLOT / 2 + 0.01)
        M.box(fr, out - 0.094, out - 0.056, 0, H, zz - 0.025, zz + 0.025, skip=('+y', '-y'))
    M.quad(gl, [(out - 0.045, 0, SLOT_Z - SLOT / 2), (out - 0.045, 0, SLOT_Z + SLOT / 2), (out - 0.045, H, SLOT_Z + SLOT / 2), (out - 0.045, H, SLOT_Z - SLOT / 2)], (-1, 0, 0))
    M.box(fr, out - 0.095, out - 0.055, -0.03, 0.03, SLOT_Z - SLOT / 2 - 0.035, SLOT_Z + SLOT / 2 + 0.035)
    return M

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def run():
    reset()
    wall = mat("aptwall", (1, 1, 1), 0.88, image=tex_image("aptwall", stucco(srgb('#b8a593'), 3)))
    mats = dict(wall=wall, frame=mat("aptframe", srgb('#4a3c34'), 0.55, 0.1),
                glass=mat("aptglass", srgb('#6f8796'), 0.1, 0.4, emit=srgb('#ffe0aa'), estr=1.0),
                sill=mat("aptsill", (1, 1, 1), 0.9, image=tex_image("aptsill", stone(srgb('#cfc4b4')))),
                slotframe=mat("slotframe", srgb('#5a6066'), 0.45, 0.6), slotglass=mat("slotglass", srgb('#1d2428'), 0.08, 0.5))
    node("aptStorey_p", storey(1, mats).build("sp"))
    node("aptStorey_n", storey(-1, mats).build("sn"))
    node("aptSlot", slot(mats).build("sl"))
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/apt.glb", export_format='GLB', export_image_format='JPEG', export_image_quality=88, export_apply=True, export_yup=True)
    print("exported apt", os.path.getsize(f"{OUT}/apt.glb") // 1024, "KB")

if __name__ == "__main__": run()
