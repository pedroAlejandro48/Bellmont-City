"""The Vespetta scooter (Scooter.tsx ScooterModel) in Blender, in the game's frame (x right, y up, +z forward):
node `scooter` = everything but the front wheel, node `scooterFront` = the front wheel in its steering group's frame
(origin at the axle, 0.28 up, 0.65 ahead). Materials paint/rubber/chrome/seat/light/taillight are swapped by the game."""
from props import *
from venues import G, rot, gb, cy, sp, node, col, torus

def wheel(name, M):
    o = [torus(name + "tyre", 0.21, 0.065, M['rubber'], 28, 10, G(0, 0, 0)),
         cy(name + "hub", 0.15, 0.1, 0, 0, 0, M['chrome'], 20, rz=math.pi / 2),
         cy(name + "cap", 0.05, 0.13, 0, 0, 0, M['seat'], 12, rz=math.pi / 2)]
    o[0].rotation_euler = rot(0, 0, math.pi / 2)
    return o

def rod(name, a, b, r, m, verts=18):
    """A round bar between two Blender-space points."""
    a, b = Vector(a), Vector(b); d = b - a
    o = cyl(name, r, d.length, (a + b) / 2, m, verts)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized()); return o

TYRE = 0.275  # the wheel's outside radius; its axle is 0.28 up, 0.65 ahead

def tuck(x, y):
    """How far back the leg shield is hollowed in the middle, low down, for the front wheel to stand clear of it."""
    s = lambda t: max(0.0, min(1.0, t)) ** 2 * (3 - 2 * max(0.0, min(1.0, t)))
    return 0.2 * s((0.66 - y) / 0.27) * (1 - s((abs(x) - 0.095) / 0.075))

def leg_shield(m):
    """The panel in front of the rider's legs: straight sides, a round top and a round bottom, as thick as a cushion
    (0.2 m in the middle, rounding off to its edges), hollowed low down in the middle for the front wheel."""
    W, TOP, FOOT, D, L = 0.175, 1.2, 0.3, 0.1, 0.36
    half = lambda y: math.sqrt(max(0.0, 1 - (max(0.0, y - (TOP - W), (FOOT + W) - y) / W) ** 2))   # 0..1 of W
    n, rows = 40, 46; bm = bmesh.new(); rings = []
    for i in range(1, rows):
        a = i / rows * math.pi; e = -math.cos(a)                                  # closer rows toward the ends
        y = (TOP + FOOT) / 2 + e * (TOP - FOOT) / 2; h = half(y); ring = []
        for k in range(n):
            t = k / n * 2 * math.pi; c, d = math.cos(t), math.sin(t)
            x = math.copysign(abs(c) ** 0.8, c) * W * h
            z = 0.42 - 0.18 * (y - 0.73) + math.copysign(abs(d) ** 0.8, d) * D * h ** 0.75
            ring.append(bm.verts.new(G(x, max(y, 0.345), z - tuck(x, y))))
        rings.append(ring)
    for A, B in zip(rings, rings[1:]):
        for k in range(n): bm.faces.new((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
    bm.faces.new(rings[0]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
    o = mesh_obj("legshield", bm, m); smooth(o, 1.4); box_uv(o); return o

def mudguard(m):
    """A curved mudguard over the front tyre, rounded across, the same gap from the tyre all along."""
    bm = bmesh.new(); rings = []; N, K = 26, 10
    for i in range(N + 1):
        a = math.radians(22 + (112 - 22) * i / N); end = min(1.0, min(i, N - i) / 3.0); hw = 0.052 + 0.03 * math.sqrt(end)
        ring = []
        for side, th in ((1, 0.0), (-1, 0.009)):  # outside, then the inside back
            for j in range(K + 1):
                u = (j / K * 2 - 1) * side; R = TYRE + 0.05 - 0.036 * abs(u) ** 2.6 - th
                ring.append(bm.verts.new(G(u * (hw - th * 0.5), 0.28 + R * math.sin(a), 0.65 + R * math.cos(a))))
        rings.append(ring)
    n = len(rings[0])
    for A, B in zip(rings, rings[1:]):
        for j in range(n): bm.faces.new((A[j], A[(j + 1) % n], B[(j + 1) % n], B[j]))
    for A in (rings[0], rings[-1]):
        for j in range(K): bm.faces.new((A[j], A[j + 1], A[n - 2 - j], A[n - 1 - j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj("mudguard", bm, m); smooth(o, 0.9); box_uv(o); return o

def fork(M):
    """The front suspension: a telescopic leg either side of the wheel, from the axle through the lower yoke up into
    the headset, with the steering stem between them. Every part reaches into the next, so nothing hangs loose."""
    Y0, Z0, Y1, Z1 = 0.28, 0.65, 1.06, 0.525            # the axle, and where the legs end inside the headset
    at = lambda x, y: G(x, y, Z0 + (Z1 - Z0) * (y - Y0) / (Y1 - Y0))
    tilt = -math.atan((Z0 - Z1) / (Y1 - Y0)); mid = lambda y: Z0 + (Z1 - Z0) * (y - Y0) / (Y1 - Y0)
    r = lambda n, a, b, rad, m, v=18: rod(n, a, b, rad, m, v)
    o = [r("axle", G(-0.135, Y0, Z0), G(0.135, Y0, Z0), 0.017, M['chrome'])]
    for x in (-0.095, 0.095):
        s = 1 if x > 0 else -1
        o.append(r("lug", G(x - 0.026, Y0, Z0), G(x + 0.026, Y0, Z0), 0.043, M['paint'], 22))       # round the axle
        o.append(r("nut", G(x + s * 0.024, Y0, Z0), G(x + s * 0.04, Y0, Z0), 0.026, M['chrome'], 6))
        o.append(r("slider", at(x, Y0), at(x, 0.575), 0.031, M['paint'], 22))                       # the lower tube
        o.append(r("seal", at(x, 0.568), at(x, 0.596), 0.034, M['rubber'], 22))
        o.append(r("stanchion", at(x, 0.5), at(x, Y1), 0.021, M['chrome'], 20))                     # slides in it
        for k in range(7):                                                                          # its spring
            y = 0.612 + k * 0.021; c = torus("coil", 0.028, 0.0062, M['rubber'], 18, 6, at(x, y)); c.rotation_euler = rot(tilt, 0, 0); o.append(c)
        o.append(r("cup", at(x, 0.748), at(x, 0.768), 0.034, M['chrome'], 22))
        o.append(r("collar", at(x, 0.765), at(x, 0.825), 0.036, M['paint'], 22))                    # held by the yoke
    o.append(gb("yoke", 0.19, 0.05, 0.05, 0, 0.795, mid(0.795), M['paint'], 0.014, 3, rx=tilt))
    o.append(r("stem", at(0, 0.79), at(0, Y1), 0.034, M['paint'], 22))
    o.append(r("neck", at(0, 0.965), at(0, 1.03), 0.05, M['chrome'], 24))
    return o

def run():
    reset()
    M = dict(paint=col('#27877b', 0.3, 0.45, name="paint"), rubber=col('#202622', 0.95, name="rubber"),
             chrome=col('#bac4be', 0.22, 0.85, name="chrome"), seat=mat("seat", (1, 1, 1), 0.85, image=fabric_tex(srgb('#353d39'), "vseat")),
             light=col('#fff0cb', 0.3, name="light"), tail=col('#b93429', 0.4, name="taillight"))
    o = []
    rw = wheel("rw", M)
    for p in rw: p.location = (p.location[0], p.location[1] + 0.65, p.location[2] + 0.28)
    o += rw
    # rear body: a rounded shell over the engine, the side cowl, the floorboard and the leg shield
    o.append(sp("cowl", 1, 0, 0.47, -0.42, M['paint'], 28, 16, (0.3, 0.26, 0.5)))
    o.append(sp("cowlside", 1, 0.06, 0.42, -0.5, M['paint'], 20, 12, (0.26, 0.2, 0.36)))
    # (The floorboard stops short of the front wheel in the middle, and goes on either side of it.)
    o.append(gb("floorboard", 0.44, 0.08, 0.76, 0, 0.36, -0.05, M['paint'], 0.03, 3))
    for x in (-0.165, 0.165): o.append(gb("floorside", 0.11, 0.08, 0.3, x, 0.36, 0.32, M['paint'], 0.03, 3))
    o.append(gb("mat", 0.36, 0.012, 0.5, 0, 0.405, 0.0, M['rubber'], 0.004))
    o.append(leg_shield(M['paint']))
    o.append(sp("seatpad", 1, 0, 0.78, -0.27, M['seat'], 24, 12, (0.29, 0.09, 0.46)))
    o.append(sp("seatbase", 1, 0, 0.74, -0.27, M['rubber'], 24, 8, (0.27, 0.04, 0.44)))
    o0 = len(o)  # from here on: the steering parts (fork, mudguard, headset, lamp, bar, grips, mirrors, levers)
    o.append(mudguard(M['paint'])); o += fork(M)
    # headset with the round lamp, the bar, grips, mirrors
    o.append(sp("headset", 1, 0, 1.1, 0.51, M['paint'], 20, 12, (0.19, 0.11, 0.15)))
    o.append(cy("lamp", 0.095, 0.03, 0, 1.1, 0.66, M['light'], 24, rx=math.pi / 2))
    o.append(torus("lampring", 0.1, 0.012, M['chrome'], 24, 6, G(0, 1.1, 0.675))); o[-1].rotation_euler = rot(math.pi / 2, 0, 0)
    o.append(cy("bar", 0.025, 0.8, 0, 1.1, 0.46, M['chrome'], 12, rz=math.pi / 2))
    for x in (-0.35, 0.35):
        o.append(cy("grip", 0.04, 0.15, x, 1.1, 0.46, M['rubber'], 12, rz=math.pi / 2))
        o.append(cy("mirrorstem", 0.012, 0.3, x, 1.25, 0.48, M['chrome'], 8, rz=-0.4 if x > 0 else 0.4))
        o.append(sp("mirror", 1, x * 1.2, 1.39, 0.48, M['chrome'], 16, 8, (0.1, 0.075, 0.025)))
        o.append(cy("lever", 0.008, 0.16, x * 0.78, 1.09, 0.52, M['chrome'], 6, rz=math.pi / 2))
    steer = o[o0:]; o = o[:o0]
    o.append(cy("exhaust", 0.06, 0.65, 0.22, 0.3, -0.48, M['chrome'], 16, rx=math.pi / 2))
    o.append(cy("exhausttip", 0.045, 0.05, 0.22, 0.3, -0.82, M['rubber'], 14, rx=math.pi / 2))
    o.append(gb("taillamp", 0.19, 0.08, 0.025, 0, 0.6, -0.85, M['tail'], 0.01))
    o.append(gb("plate", 0.16, 0.1, 0.01, 0, 0.48, -0.86, col('#f2f0e6', 0.4, name="plate"), 0.004))
    node("scooter", o)
    # the steering parts go in the front wheel's frame (its axle 0.28 up, 0.65 ahead), so they turn with it
    for p in steer: p.location = (p.location[0], p.location[1] + 0.65, p.location[2] - 0.28)
    node("scooterFront", wheel("fw", M) + steer)
    export("scooter")

if __name__ == "__main__": run()
