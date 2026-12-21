"""The Bellmont Motors dune buggy: an open tube-frame two-seater (no doors, no boot, no roof panels), built in Blender
in the game's figure frame (x forward, y up, z right; G() turns it into Blender's) like blender/vehicles.py.

Node names follow the cars (wheelFLSteer/wheelFLSpin…, steeringWheel) so the game can drive it the same way.
Materials the game swaps or lights: paint, headlight, barlight (the roof lamps, lit while the engine runs),
taillight, reverse. Run: python blender/buggy.py -- <outdir>
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vehicles import *  # noqa: F401,F403  (G, gbox, rod, torus, cyl, sphere, mat, srgb, empty, parent, kids, clip, export, ...)
import bpy, bmesh
from mathutils import Vector

# The buggy's measurements (game frame, metres).
B = dict(L=3.45, W=1.9, wb=2.3, r=0.38, tw=0.3, floor=0.42, seatX=-0.28, seatZ=0.37)

def tube(name, a, b, m, r=0.024):
    return rod(name, G(*a), G(*b), r, m, 10)

def knobby(name, M, x, s):
    """An off-road wheel: a fat tyre with tread blocks, a dished steel rim, the hub and nuts."""
    r, tw = B['r'], B['tw']
    z = s * (B['W'] / 2 - 0.16)
    steer = empty(f"{name}Steer", G(x, r, z)); spin = empty(f"{name}Spin", G(x, r, z)); parent(spin, steer)
    loc = Vector(G(x, r, z)); parts = []
    t = torus("tyre", r - 0.11, 0.11, M.tire, segs=44, rsegs=14, loc=loc); t.scale = (1, 1, tw / 0.22); t.rotation_euler = (math.pi / 2, 0, 0); parts.append(t)
    # Tread lugs round the tyre, staggered in two rows.
    for k in range(28):
        a = k * 2 * math.pi / 28
        for row in (-1, 1):
            if (k + (row > 0)) % 2: continue
            c = loc + Vector((math.cos(a) * (r - 0.005), row * tw * 0.22, math.sin(a) * (r - 0.005)))
            parts.append(box("lug", (0.07, tw * 0.36, 0.035), c, M.tire, 0.006, rot=(0, -a + math.pi / 2, 0)))
    face = Vector((0, -s * tw * 0.42, 0))
    parts.append(cyl("rim", r * 0.6, tw * 0.8, loc, M.rim, 30, rot=(math.pi / 2, 0, 0)))
    parts.append(cyl("rimdish", r * 0.46, 0.02, loc + face, M.dark, 26, rot=(math.pi / 2, 0, 0)))
    for k in range(8):
        a = k * 2 * math.pi / 8
        parts.append(cyl("rimhole", 0.028, 0.025, loc + face * 1.02 + Vector((math.cos(a) * r * 0.34, 0, math.sin(a) * r * 0.34)), M.trim, 12, rot=(math.pi / 2, 0, 0)))
    parts.append(cyl("hub", 0.06, 0.06, loc + face * 1.08, M.chrome, 18, rot=(math.pi / 2, 0, 0)))
    for k in range(5):
        a = k * 2 * math.pi / 5 + 0.3
        parts.append(cyl("nut", 0.011, 0.03, loc + face * 1.12 + Vector((math.cos(a) * 0.04, 0, math.sin(a) * 0.04)), M.chrome, 6, rot=(math.pi / 2, 0, 0)))
    kids(spin, parts)
    return steer, spin

def buggy(out_name="car_buggy"):
    reset()
    L2, hw, fa, ra, fl = B['L'] / 2, B['W'] / 2, B['wb'] / 2, -B['wb'] / 2, B['floor']
    M = vmats('#e2652a')
    frame = mat("frame", srgb('#141516'), 0.45, 0.55)
    red = mat("seatred", srgb('#c4201d'), 0.7)
    belt = mat("harness", srgb('#1d1f22'), 0.8)
    bar = mat("barlight", srgb('#fff4cf'), 0.15, emit=srgb('#ffe9a8'), estr=1.0)
    yellow = mat("lampshell", srgb('#e9b21c'), 0.35, 0.4)
    eng = mat("engine", srgb('#3a3d40'), 0.45, 0.7)
    objs = []
    T = lambda n, a, b, r=0.024: objs.append(tube(n, a, b, frame, r))
    # ---- the chassis: two rails each side, cross members, the floor pan
    for s in (-1, 1):
        z0 = s * 0.6
        T("rail", (1.25, fl + 0.05, s * 0.48), (-1.45, fl + 0.05, z0))
        T("siderail", (0.95, fl + 0.32, s * 0.72), (-0.95, fl + 0.32, s * 0.72))
        T("noserail", (1.25, fl + 0.05, s * 0.48), (L2 - 0.05, fl + 0.22, s * 0.36))
        T("noseup", (L2 - 0.05, fl + 0.22, s * 0.36), (1.25, fl + 0.55, s * 0.5))
        T("sidefront", (0.95, fl + 0.32, s * 0.72), (1.25, fl + 0.05, s * 0.48))
        T("siderear", (-0.95, fl + 0.32, s * 0.72), (-1.45, fl + 0.05, z0))
        # nerf bar between the wheels
        T("nerf", (0.62, fl + 0.02, s * 0.84), (-0.62, fl + 0.02, s * 0.84), 0.022)
        T("nerfF", (0.62, fl + 0.02, s * 0.84), (0.7, fl + 0.05, s * 0.6), 0.02)
        T("nerfR", (-0.62, fl + 0.02, s * 0.84), (-0.7, fl + 0.05, s * 0.6), 0.02)
    for x in (1.25, 0.6, -0.25, -0.95, -1.45):
        w = 0.48 if x > 1 else 0.6 if x < -1.4 else 0.66
        T("cross", (x, fl + 0.05, -w), (x, fl + 0.05, w))
    objs.append(gbox("floorpan", 2.1, 0.02, 1.3, -0.1, fl + 0.03, 0, M.dark))
    # ---- the roll cage: main hoop behind the seats, front hoop (A-pillars), roof bars, diagonals, rear braces
    top = fl + 1.32
    for s in (-1, 1):
        T("hoop", (-0.72, fl + 0.32, s * 0.72), (-0.66, top, s * 0.6), 0.027)
        T("apillar", (0.95, fl + 0.32, s * 0.72), (0.35, top, s * 0.6), 0.027)
        T("roofbar", (0.35, top, s * 0.6), (-0.66, top, s * 0.6), 0.027)
        T("brace", (-0.66, top, s * 0.6), (-1.45, fl + 0.36, s * 0.55), 0.024)
        T("dash", (0.95, fl + 0.32, s * 0.72), (0.75, fl + 0.62, s * 0.55))
    T("hoopTop", (-0.66, top, -0.6), (-0.66, top, 0.6), 0.027)
    T("frontTop", (0.35, top, -0.6), (0.35, top, 0.6), 0.027)
    T("roofX", (0.35, top, -0.6), (-0.66, top, 0.6), 0.022)
    T("hoopX", (-0.72, fl + 0.32, -0.72), (-0.66, top, 0.6), 0.022)
    T("dashbar", (0.75, fl + 0.62, -0.55), (0.75, fl + 0.62, 0.55), 0.024)
    T("rearTop", (-1.45, fl + 0.36, -0.55), (-1.45, fl + 0.36, 0.55), 0.024)
    T("shoulder", (-0.69, fl + 0.85, -0.66), (-0.69, fl + 0.85, 0.66), 0.024)
    # ---- body panels (paint): the nose, front fenders, a small hood, side pods, a rear deck over the engine
    from vehicles import prism
    objs.append(prism("nose", [(L2, fl + 0.12), (L2, fl + 0.42), (1.25, fl + 0.6), (0.95, fl + 0.62), (0.95, fl + 0.2), (1.25, fl + 0.06)], -0.5, 0.5, M.body, 0.03))
    for s in (-1, 1):
        f = torus("fender", B['r'] + 0.07, 0.03, M.body, arc=math.pi * 0.62, segs=18, rsegs=8, loc=G(fa, B['r'], s * (hw - 0.16)), start=math.pi * 0.2)
        f.rotation_euler = (math.pi / 2, 0, 0); f.scale = (1, 1, 5.5); objs.append(f)
        objs.append(prism("sidepod", [(0.55, fl + 0.05), (0.55, fl + 0.3), (-0.6, fl + 0.3), (-0.6, fl + 0.05)], s * 0.73 - 0.02, s * 0.73 + 0.02, M.body, 0.01))
    objs.append(prism("deck", [(-0.95, fl + 0.62), (-1.0, fl + 0.7), (-1.5, fl + 0.6), (-1.6, fl + 0.4), (-0.95, fl + 0.4)], -0.5, -0.38, M.body, 0.015))
    objs.append(prism("deck", [(-0.95, fl + 0.62), (-1.0, fl + 0.7), (-1.5, fl + 0.6), (-1.6, fl + 0.4), (-0.95, fl + 0.4)], 0.38, 0.5, M.body, 0.015))
    # ---- the engine (open, behind the seats): block, cylinder fins, air filter, exhaust pipes
    objs.append(gbox("engine", 0.5, 0.34, 0.56, -1.2, fl + 0.32, 0, eng, 0.03))
    for k in range(6): objs.append(gbox("fin", 0.4, 0.012, 0.6, -1.2, fl + 0.52 + k * 0.03, 0, eng))
    objs.append(cyl("filter", 0.1, 0.16, G(-1.05, fl + 0.75, 0.18), M.chrome, 20))
    objs.append(cyl("filtertop", 0.11, 0.02, G(-1.05, fl + 0.84, 0.18), M.dark, 20))
    for s in (-1, 1):
        objs.append(rod("exhaust", G(-1.3, fl + 0.35, s * 0.16), G(-1.75, fl + 0.55, s * 0.22), 0.03, M.chrome, 12))
        objs.append(cyl("exhaustTip", 0.045, 0.12, G(-1.79, fl + 0.57, s * 0.22), M.chrome, 14, rot=(0, math.pi / 2 - 0.4, 0)))
    objs.append(cyl("tank", 0.13, 0.5, G(-0.82, fl + 0.4, 0), M.dark, 20, rot=(math.pi / 2, 0, 0)))
    # ---- two red bucket seats with harnesses
    for s in (-1, 1):
        sz, sx = s * B['seatZ'], B['seatX']
        objs.append(gbox("seatbase", 0.5, 0.1, 0.46, sx, fl + 0.16, sz, red, 0.04))
        back = gbox("seatback", 0.1, 0.72, 0.46, sx - 0.27, fl + 0.53, sz, red, 0.04, rz=0.18); objs.append(back)
        for b in (-1, 1):
            objs.append(gbox("bolster", 0.45, 0.14, 0.06, sx, fl + 0.24, sz + b * 0.22, red, 0.02))
            objs.append(gbox("wing", 0.08, 0.6, 0.06, sx - 0.28, fl + 0.55, sz + b * 0.22, red, 0.02, rz=0.18))
            objs.append(gbox("strap", 0.02, 0.6, 0.05, sx - 0.2, fl + 0.6, sz + b * 0.1, belt, 0.0, rz=0.25))
        objs.append(gbox("seatframe", 0.06, 0.08, 0.5, sx - 0.05, fl + 0.08, sz, frame))
    # ---- the dashboard bar and the steering: column and wheel (the game adds the little speedometer)
    sz = -B['seatZ']
    wc = (0.25, fl + 0.62, sz)
    turn = empty("steeringWheel", G(*wc))
    rim = torus("swrim", 0.17, 0.02, M.trim, segs=34, rsegs=10, loc=G(*wc)); rim.rotation_euler = (0, math.pi / 2 - 0.4, 0)
    spokes = [rod("swspoke", G(*wc), G(wc[0] - 0.06 * math.sin(0.4), wc[1] + 0.16 * math.cos(a) * math.cos(0.4) + 0.0, wc[2] + 0.16 * math.sin(a)), 0.012, M.trim, 8) for a in (0, 2.1, -2.1)]
    hubm = cyl("swhub", 0.04, 0.04, G(*wc), M.chrome, 16, rot=(0, math.pi / 2 - 0.4, 0))
    kids(turn, [rim, hubm, *spokes])
    # the column runs from the wheel's hub forward and up to a clamp on the dash bar, with a strut down to the pedal box
    cb = (0.75, fl + 0.62, sz)
    objs.append(rod("column", G(wc[0] + 0.02, wc[1], wc[2]), G(*cb), 0.024, M.trim, 12))
    objs.append(gbox("columnClamp", 0.09, 0.09, 0.1, cb[0], cb[1], sz, M.dark, 0.01))
    objs.append(rod("columnStrut", G(cb[0] - 0.02, cb[1] - 0.03, sz), G(0.8, fl + 0.12, sz), 0.016, M.trim, 8))
    # a small round speedometer on the column, facing the driver
    sp = (0.42, fl + 0.7, sz)
    objs.append(rod("speedoArm", G(0.45, fl + 0.62, sz), G(*sp), 0.012, M.trim, 8))
    objs.append(cyl("speedoCase", 0.06, 0.05, G(*sp), M.dark, 24, rot=(0, math.pi / 2 - 0.35, 0)))
    objs.append(cyl("speedoFace", 0.05, 0.006, G(sp[0] - 0.027, sp[1] + 0.01, sz), M.chrome, 24, rot=(0, math.pi / 2 - 0.35, 0)))
    objs.append(gbox("pedalbox", 0.15, 0.08, 0.3, 0.8, fl + 0.08, sz, M.dark))
    for dz in (-0.07, 0.07): objs.append(gbox("pedal", 0.02, 0.12, 0.07, 0.72, fl + 0.13, sz + dz, M.chrome))
    objs.append(rod("shifter", G(0.1, fl + 0.12, 0), G(0.05, fl + 0.4, 0), 0.012, M.chrome, 8))
    objs.append(sphere("knob", 0.03, G(0.05, fl + 0.41, 0), M.trim))
    # ---- lights: two round headlights on the nose, four round lamps on the front roof bar, small tail and reverse lamps
    def lamp(name, x, y, z, rad, lens, shell, depth=0.09, tilt=0.0):
        s = cyl(name + "shell", rad + 0.012, depth, G(x - depth / 2, y, z), shell, 24, rot=(0, math.pi / 2 + tilt, 0))
        l = cyl(name, rad, 0.012, G(x + 0.002, y, z), lens, 24, rot=(0, math.pi / 2 + tilt, 0))
        objs.extend([s, l])
    for s in (-1, 1):
        lamp("headlight", L2 + 0.01, fl + 0.36, s * 0.32, 0.075, M.head, yellow)
        objs.append(rod("lampmount", G(L2 - 0.05, fl + 0.36, s * 0.32), G(L2 - 0.15, fl + 0.32, s * 0.3), 0.015, frame, 8))
    for i, zz in enumerate((-0.45, -0.15, 0.15, 0.45)):
        big = i in (1, 2)
        lamp("barlamp", 0.4, top + 0.12, zz, 0.085 if big else 0.07, bar, M.chrome if big else yellow, 0.1)
        objs.append(rod("barmount", G(0.35, top + 0.02, zz), G(0.36, top + 0.1, zz), 0.013, frame, 8))
    for s in (-1, 1):
        objs.append(cyl("taillamp", 0.045, 0.03, G(-1.47, fl + 0.5, s * 0.52), M.tail, 20, rot=(0, math.pi / 2, 0)))
        objs.append(cyl("reverselamp", 0.025, 0.03, G(-1.47, fl + 0.42, s * 0.52), M.rev, 16, rot=(0, math.pi / 2, 0)))
    objs.append(gbox("plateR", 0.02, 0.11, 0.3, -1.47, fl + 0.26, 0, M.plate))
    # ---- suspension: coil-overs from the cage to each wheel, A-arms
    for x in (fa, ra):
        for s in (-1, 1):
            wz = s * (hw - 0.16)
            objs.append(rod("armU", G(x, B['r'] + 0.08, wz * 0.8), G(x + (0.2 if x > 0 else -0.2), fl + 0.12, s * 0.45), 0.016, frame, 8))
            objs.append(rod("armL", G(x, B['r'] - 0.06, wz * 0.8), G(x + (0.2 if x > 0 else -0.2), fl - 0.02, s * 0.45), 0.016, frame, 8))
            tx, ty = (x - 0.1, fl + 0.56) if x > 0 else (-0.9, fl + 0.6)  # the rear tower stands just in front of the engine
            lo, hi = Vector(G(x, B['r'] + 0.05, wz * 0.78)), Vector(G(tx, ty, s * 0.55))
            objs.append(rod("shock", lo, hi, 0.022, M.chrome, 10))
            # the coil round the shock's body, between two spring seats on the shock itself
            objs.append(rod("spring", lo.lerp(hi, 0.22), lo.lerp(hi, 0.8), 0.038, mat("coil", srgb('#d8261a'), 0.4, 0.3), 12))
            objs.append(rod("springSeat", lo.lerp(hi, 0.2), lo.lerp(hi, 0.24), 0.05, M.chrome, 14))
            objs.append(rod("springSeat", lo.lerp(hi, 0.78), lo.lerp(hi, 0.82), 0.05, M.chrome, 14))
            # the shock's top eye bolted to its tower: a post from the frame up to the cross bar
            objs.append(rod("towerPost", G(tx, fl + 0.04, s * 0.6), G(tx, ty + 0.02, s * 0.6), 0.024, frame, 10))
            objs.append(rod("shockBolt", G(tx, ty, s * 0.5), G(tx, ty, s * 0.62), 0.014, M.chrome, 8))
        # the shock tower's cross bar joins both tops across the car
        tx, ty = (x - 0.1, fl + 0.56) if x > 0 else (-0.9, fl + 0.6)
        objs.append(rod("towerBar", G(tx, ty, -0.6), G(tx, ty, 0.6), 0.026, frame, 10))
    # ---- wheels
    wheels = []
    for x in (fa, ra):
        for s in (-1, 1):
            st, sp = knobby(f"wheel{'F' if x > 0 else 'R'}{'R' if s > 0 else 'L'}", M, x, s)
            wheels.append((st, sp, x > 0))
    # ---- animations: wheels turning, steering
    clip("Drive", [(sp, "rotation_euler", [(1, (0, 0, 0)), (31, (0, 2 * math.pi, 0))]) for st, sp, f in wheels], 'LINEAR')
    st_keys = [(st, "rotation_euler", [(1, (0, 0, 0)), (20, (0, 0, 0.55)), (50, (0, 0, -0.55)), (70, (0, 0, 0))]) for st, sp, f in wheels if f]
    st_keys.append((turn, "rotation_euler", [(1, (0, 0, 0)), (20, (-2.4, 0, 0)), (50, (2.4, 0, 0)), (70, (0, 0, 0))]))
    clip("Steer", st_keys)
    export(out_name)

if __name__ == "__main__":
    buggy()
