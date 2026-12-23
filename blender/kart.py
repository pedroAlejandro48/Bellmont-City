"""The Go Karts Club's rental kart (like the owner's photo): a low tube chassis inside a black wraparound plastic
bumper, painted side pods and nose fairing (material "paint", swapped per kart colour), yellow accent stripes, a
white oval number plate on the nose (the game lays the number over it), a small steering wheel, a black bucket seat
with a tall back and headrest, the motor box behind it, and four small slick wheels.

Built in the game's figure frame (x forward, y up, z right; G() turns it into Blender's) like blender/buggy.py, with
the cars' node names (wheelFLSteer/wheelFLSpin…, steeringWheel). Run: python blender/kart.py -- <outdir>
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from vehicles import *  # noqa: F401,F403
import bpy, bmesh
from mathutils import Vector

# Measurements (game frame, metres): length and width over the bumper, wheelbase, wheel radii, track.
K = dict(L=2.0, W=1.42, wb=1.1, rf=0.13, rr=0.14, zf=0.52, zr=0.55, wf=0.12, wr=0.19)

def ring_wall(name, pts, thick, y0, y1, m):
    """A closed wall following the outline `pts` ((x, z), counter-clockwise seen from above), `thick` inward."""
    n = len(pts)
    def inner(i):
        p, a, b = Vector((pts[i][0], pts[i][1])), Vector(pts[i - 1]), Vector(pts[(i + 1) % n])
        e1, e2 = (p - a).normalized(), (b - p).normalized()
        n1, n2 = Vector((-e1.y, e1.x)), Vector((-e2.y, e2.x))
        mid = (n1 + n2).normalized(); d = thick / max(0.3, mid.dot(n1))
        return p + mid * d
    bm = bmesh.new()
    O0 = [bm.verts.new(G(x, y0, z)) for x, z in pts]; O1 = [bm.verts.new(G(x, y1, z)) for x, z in pts]
    ins = [inner(i) for i in range(n)]
    I0 = [bm.verts.new(G(v.x, y0, v.y)) for v in ins]; I1 = [bm.verts.new(G(v.x, y1, v.y)) for v in ins]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((O0[i], O0[j], O1[j], O1[i])); bm.faces.new((I0[j], I0[i], I1[i], I1[j]))
        bm.faces.new((O1[i], O1[j], I1[j], I1[i])); bm.faces.new((I0[i], I0[j], O0[j], O0[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj(name, bm, m)
    md = o.modifiers.new("b", 'BEVEL'); md.width = 0.008; md.segments = 2; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(40)
    apply_mods(o); smooth(o, 0.6); box_uv(o)
    return o

WHEEL = (0.05, 0.56, 0)      # (the steering wheel's middle: upright, its face square to the floor, toward the driver)
WHEEL_TILT = math.pi / 2
PEDAL_Z = 0.27              # (the pedals either side of the nose fairing, ±0.17 wide)
PEDAL_X, PEDAL_Y, PEDAL_TILT = 0.6, 0.26, math.pi / 4   # (= vehicles/kart.ts KART_PEDAL)
PLATE = (0.636, 0.432, 0)  # (the plate's middle, out of the fairing's face)
PLATE_TILT = 1.30           # (its normal from straight up toward the front, radians)

def oval(name, c, a, b, t, m, n=40):
    """A flat oval plate a (across) × b (up the face) half sizes, t thick, its face turned PLATE_TILT toward the front."""
    bm = bmesh.new(); top, bot = [], []
    ct, st = math.cos(PLATE_TILT), math.sin(PLATE_TILT)
    nrm = Vector((st, ct, 0)); upv = Vector((-ct, st, 0))  # (game frame: the face's normal, and up along the face)
    for i in range(n):
        q = 2 * math.pi * i / n
        p = Vector(c) + upv * (b * math.sin(q)) + Vector((0, 0, a * math.cos(q)))
        top.append(bm.verts.new(G(*(p + nrm * t / 2)))); bot.append(bm.verts.new(G(*(p - nrm * t / 2))))
    bm.faces.new(top); bm.faces.new(list(reversed(bot)))
    for i in range(n):
        j = (i + 1) % n; bm.faces.new((top[i], bot[i], bot[j], top[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj(name, bm, m); box_uv(o)
    return [o]

def slick(name, M, x, s, r, w, zc):
    """A kart wheel: a fat slick tyre on a small rim with a hub."""
    steer = empty(f"{name}Steer", G(x, r, s * zc)); spin = empty(f"{name}Spin", G(x, r, s * zc)); parent(spin, steer)
    loc = Vector(G(x, r, s * zc)); parts = []
    t = torus("tyre", r - 0.055, 0.055, M.tire, segs=36, rsegs=14, loc=loc); t.scale = (1, 1, w / 0.11); t.rotation_euler = (math.pi / 2, 0, 0); parts.append(t)
    face = Vector((0, -s * w * 0.42, 0))
    parts.append(cyl("rim", r * 0.6, w * 0.86, loc, M.rim, 28, rot=(math.pi / 2, 0, 0)))
    parts.append(cyl("rimface", r * 0.5, 0.012, loc + face, M.dark, 24, rot=(math.pi / 2, 0, 0)))
    for k in range(6):
        a = k * math.pi / 3
        parts.append(cyl("rimhole", 0.012, 0.014, loc + face * 1.03 + Vector((math.cos(a) * r * 0.32, 0, math.sin(a) * r * 0.32)), M.trim, 10, rot=(math.pi / 2, 0, 0)))
    parts.append(cyl("hub", 0.028, 0.03, loc + face * 1.1, M.chrome, 16, rot=(math.pi / 2, 0, 0)))
    kids(spin, parts)
    return steer, spin

def kart(out_name="kart"):
    reset()
    L2, hw, fa, ra = K['L'] / 2, K['W'] / 2, K['wb'] / 2, -K['wb'] / 2
    M = vmats('#1e9be0')
    black = mat("bumper", srgb('#101112'), 0.62)
    shell = mat("kartseat", srgb('#141517'), 0.5)
    accent = mat("accent", srgb('#f2c418'), 0.4)
    tube_m = mat("chassis", srgb('#8d9298'), 0.35, 0.8)
    plate = mat("kartplate", srgb('#f4f4f0'), 0.45)
    objs = []
    T = lambda n, a, b, r=0.016, m=tube_m: objs.append(rod(n, G(*a), G(*b), r, m, 10))
    # ---- the wraparound bumper: a chamfered ring outside the wheels, taller and deeper at the front
    out = [(L2, -0.5), (L2 - 0.14, -hw), (-L2 + 0.12, -hw), (-L2, -0.55), (-L2, 0.55), (-L2 + 0.12, hw), (L2 - 0.14, hw), (L2, 0.5)]
    objs.append(ring_wall("bumper", out, 0.035, 0.055, 0.25, black))
    # (its top lip and the front's slanted top face)
    objs.append(prism("frontface", [(L2 + 0.005, 0.25), (L2 - 0.16, 0.29), (L2 - 0.2, 0.29), (L2 - 0.2, 0.25)], -0.5, 0.5, black, 0.01))
    for s in (-1, 1):
        objs.append(gbox("sidelip", 1.7, 0.025, 0.09, 0, 0.255, s * (hw - 0.035), black, 0.006))
        # Struts from the chassis out to the bumper.
        for x in (0.25, -0.25, 0.85, -0.8):
            T("bumperstrut", (x, 0.1, s * 0.28), (x, 0.12, s * (hw - 0.03)), 0.014, black)
    objs.append(gbox("rearlip", 0.09, 0.025, 1.0, -L2 + 0.035, 0.255, 0, black, 0.006))
    # ---- the chassis: two rails, cross tubes, axles, the floor tray
    for s in (-1, 1):
        T("rail", (0.88, 0.07, s * 0.2), (-0.82, 0.07, s * 0.3))
    for x in (0.88, 0.55, 0.1, -0.4, -0.82):
        w = 0.2 if x > 0.8 else 0.3 if x < -0.8 else 0.26
        T("cross", (x, 0.07, -w), (x, 0.07, w))
    T("rearaxle", (ra, K['rr'], -K['zr'] + 0.06), (ra, K['rr'], K['zr'] - 0.06), 0.02)
    for s in (-1, 1):
        T("frontstub", (fa, K['rf'], s * 0.22), (fa, K['rf'], s * (K['zf'] - 0.05)), 0.016)
        T("kingpin", (fa, K['rf'] - 0.05, s * (K['zf'] - 0.07)), (fa, K['rf'] + 0.06, s * (K['zf'] - 0.07)), 0.014)
    objs.append(gbox("floortray", 1.25, 0.012, 0.5, 0.1, 0.06, 0, M.dark))
    # ---- painted side pods (between the wheels) with black tops and yellow accents
    for s in (-1, 1):
        z0, z1 = s * 0.31, s * (hw - 0.05)
        objs.append(prism("sidepod", [(0.33, 0.06), (0.27, 0.2), (-0.26, 0.22), (-0.34, 0.06)], min(z0, z1), max(z0, z1), M.body, 0.012))
        zo = s * (hw - 0.05)
        objs.append(prism("podtop", [(0.27, 0.2), (0.25, 0.215), (-0.25, 0.235), (-0.26, 0.22)], min(zo, zo - s * 0.08), max(zo, zo - s * 0.08), black, 0.004))
        za = s * (hw - 0.05) + s * 0.001
        objs.append(gbox("podstripe", 0.42, 0.03, 0.004, -0.02, 0.15, za, accent, rz=0.06))
        objs.append(gbox("podstripe2", 0.18, 0.02, 0.004, 0.12, 0.11, za, accent, rz=0.06))
    # ---- the nose fairing: from the front bumper up to the steering column, the number plate on its face
    objs.append(prism("nose", [(0.92, 0.07), (0.92, 0.18), (0.68, 0.24), (0.58, 0.6), (0.5, 0.66), (0.42, 0.6), (0.46, 0.24), (0.48, 0.07)], -0.17, 0.17, M.body, 0.02))
    objs.append(prism("nosebase", [(0.93, 0.06), (0.93, 0.12), (0.45, 0.12), (0.45, 0.06)], -0.18, 0.18, black, 0.01))
    for s in (-1, 1):
        objs.append(gbox("nosestripe", 0.25, 0.022, 0.004, 0.8, 0.2, s * 0.1705, accent, rz=-0.24))
    # The white oval plate on the fairing's face (leaning back 15.5°), with a black rim: the game lays the number on it.
    objs.extend(oval("numberPlate", PLATE, 0.15, 0.11, 0.006, plate))
    objs.extend(oval("plateRim", (PLATE[0] - 0.003, PLATE[1], 0), 0.162, 0.122, 0.006, black))
    # ---- the steering: column, a small three-spoke wheel
    wc = WHEEL
    objs.append(rod("column", G(wc[0] + 0.02, wc[1], 0), G(0.5, wc[1], 0), 0.016, M.chrome, 10))
    objs.append(rod("columnStrut", G(0.46, wc[1], 0), G(0.55, 0.14, 0), 0.014, M.chrome, 8))
    turn = empty("steeringWheel", G(*wc))
    rim = torus("swrim", 0.14, 0.016, M.trim, segs=30, rsegs=10, loc=G(*wc)); rim.rotation_euler = (0, -WHEEL_TILT, 0)
    rim.scale = (1, 1.12, 1)
    hub = cyl("swhub", 0.035, 0.04, G(*wc), M.dark, 16, rot=(0, -WHEEL_TILT, 0))
    ca, sa = math.cos(WHEEL_TILT), math.sin(WHEEL_TILT)
    spokes = []
    for a in (math.pi / 2, -math.pi / 2, math.pi):
        up = Vector((ca, sa, 0))  # (in the game frame: the rim's own "up" is tilted back toward the driver)
        side = Vector((0, 0, 1))
        p = Vector(wc) + (up * math.cos(a) + side * math.sin(a) * 1.12) * 0.13
        spokes.append(rod("swspoke", G(*wc), G(p.x, p.y, p.z), 0.011, M.trim, 8))
    kids(turn, [rim, hub, *spokes])
    # ---- the pedals (gas right, brake left)
    # (beside the nose fairing, one under each foot — the brake under the left, the gas under the right — each a plate
    # leaning back at PEDAL_TILT (45°) like the driver's soles, its face's middle at (PEDAL_X, PEDAL_Y), on an arm down
    # to the pivot bar on the floor tray; the game puts the soles exactly on those faces: vehicles/kart.ts KART_PEDAL)
    ct, st = math.cos(PEDAL_TILT), math.sin(PEDAL_TILT)
    nx, ny = st, -ct                     # the face's normal into the pedal (the sole's outward normal)
    for dz, nm, w in ((-PEDAL_Z, "brakepedal", 0.12), (PEDAL_Z, "gaspedal", 0.105)):
        cx, cy = PEDAL_X + nx * 0.007, PEDAL_Y + ny * 0.007
        objs.append(gbox(nm, 0.17, 0.014, w, cx, cy, dz, M.chrome, 0.004, rz=PEDAL_TILT))
        # (grip ribs across the face)
        for k in (-0.05, 0, 0.05):
            objs.append(gbox(nm + "rib", 0.012, 0.004, w - 0.02, PEDAL_X + ct * k - nx * 0.001, PEDAL_Y + st * k - ny * 0.001, dz, M.dark, 0, rz=PEDAL_TILT))
        bx, by = PEDAL_X + nx * 0.03 - ct * 0.03, PEDAL_Y + ny * 0.03 - st * 0.03
        objs.append(rod(nm + "arm", G(bx, by, dz), G(PEDAL_X + 0.06, 0.08, dz), 0.012, M.dark, 10))
    objs.append(gbox("pedalbar", 0.04, 0.03, 2 * PEDAL_Z + 0.1, PEDAL_X + 0.06, 0.075, 0, M.dark))
    # ---- the seat: a black bucket with a tall back and headrest (a rollbar behind it); the seatbelt is the game's, worn only in a race
    sx = -0.34
    objs.append(gbox("seatbase", 0.38, 0.05, 0.4, sx + 0.04, 0.1, 0, shell, 0.03))
    for b in (-1, 1):
        objs.append(gbox("seatside", 0.36, 0.17, 0.035, sx + 0.03, 0.18, b * 0.215, shell, 0.012))
        objs.append(gbox("seatwing", 0.05, 0.42, 0.035, sx - 0.2, 0.36, b * 0.2, shell, 0.012, rz=0.22))
    back = gbox("seatback", 0.05, 0.58, 0.4, sx - 0.2, 0.38, 0, shell, 0.02, rz=0.22); objs.append(back)
    # The tall back panel above the shoulders with the headrest (as in the photo), on two tubes.
    objs.append(gbox("headrest", 0.05, 0.34, 0.27, sx - 0.33, 0.86, 0, shell, 0.03, rz=0.1))
    objs.append(cyl("headlogo", 0.06, 0.004, G(sx - 0.30, 0.9, 0), M.trim, 24, rot=(0, math.pi / 2 + 0.1, 0)))
    for b in (-1, 1):
        T("rollbar", (sx - 0.24, 0.1, b * 0.16), (sx - 0.36, 1.0, b * 0.12), 0.016, M.dark)
    T("rollbartop", (sx - 0.36, 1.0, -0.12), (sx - 0.36, 1.0, 0.12), 0.016, M.dark)
    # ---- the motor box behind the seat, the rear bumper's guard
    objs.append(gbox("motorbox", 0.26, 0.2, 0.5, -0.75, 0.2, 0, black, 0.02))
    objs.append(gbox("motorlid", 0.24, 0.02, 0.46, -0.75, 0.31, 0, M.body, 0.008))
    objs.append(gbox("battery", 0.3, 0.1, 0.18, -0.62, 0.12, 0.25, M.dark, 0.01))
    objs.append(cyl("sprocket", 0.07, 0.012, G(ra, K['rr'], -0.3), M.chrome, 24, rot=(math.pi / 2, 0, 0)))
    # ---- wheels
    wheels = []
    for x, r, w, zc in ((fa, K['rf'], K['wf'], K['zf']), (ra, K['rr'], K['wr'], K['zr'])):
        for s in (-1, 1):
            st, sp = slick(f"wheel{'F' if x > 0 else 'R'}{'R' if s > 0 else 'L'}", M, x, s, r, w, zc)
            wheels.append((st, sp, x > 0))
    clip("Drive", [(sp, "rotation_euler", [(1, (0, 0, 0)), (31, (0, 2 * math.pi, 0))]) for st, sp, f in wheels], 'LINEAR')
    st_keys = [(st, "rotation_euler", [(1, (0, 0, 0)), (20, (0, 0, 0.45)), (50, (0, 0, -0.45)), (70, (0, 0, 0))]) for st, sp, f in wheels if f]
    clip("Steer", st_keys)
    export(out_name)

if __name__ == "__main__":
    kart()
