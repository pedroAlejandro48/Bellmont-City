"""Bellmont City vehicles, built in Blender from the game's own specs (carModel.ts CAR_SPECS, bikeModel.ts PARAMS).

Every car is hollow: a cabin with a floor, firewall, dashboard, seats that fit under the roof and glass, door cards
inside the doors, and a real boot (a sedan's lid, a hatch/SUV's rear glass, a pickup's bed with a drop tailgate).
Coordinates are written in the game's figure frame (x forward, y up, z right) and turned into Blender's (x forward,
y left, z up) by G().
"""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props import *  # noqa: F401,F403  (helpers: reset, mat, srgb, box, cyl, sphere, clip, export, ...)
import bpy, bmesh
from mathutils import Vector, Matrix, Quaternion

def G(x, y, z):
    return Vector((x, -z, y))

# ---------------------------------------------------------------- the game's car specs (carModel.ts)
SPECS = [
  dict(id="metro", name="Metro", color="#3d6fb6", L=4.4, W=1.85, wb=2.7, r=0.33, sill=0.28, nose=0.72, hood=0.92, belt=0.98, roof=1.5, deck=0.98, tail=0.82, wsB=1.0, rf=0.35, rr=-0.85, rgB=-1.45, df=0.95, dm=0.02, dr=-0.95),
  dict(id="brisa", name="Brisa", color="#c8322b", L=4.1, W=1.8, wb=2.6, r=0.32, sill=0.27, nose=0.7, hood=0.9, belt=0.96, roof=1.48, deck=0.96, tail=0.85, wsB=0.95, rf=0.3, rr=-1.55, rgB=-1.98, df=0.9, dm=0, dr=-0.9),
  dict(id="avenue", name="Avenue LX", color="#b9bec4", L=4.85, W=1.86, wb=2.85, r=0.35, sill=0.29, nose=0.72, hood=0.93, belt=1.0, roof=1.47, deck=1.0, tail=0.84, wsB=1.1, rf=0.4, rr=-0.95, rgB=-1.6, df=1.0, dm=0.05, dr=-1.0),
  dict(id="trailhawk", name="Trailhawk", color="#3f6b4c", L=4.55, W=1.88, wb=2.68, r=0.38, sill=0.42, nose=0.88, hood=1.05, belt=1.12, roof=1.7, deck=1.12, tail=1.0, wsB=1.05, rf=0.45, rr=-2.05, rgB=-2.22, df=0.9, dm=-0.05, dr=-0.88, rails=1),
  dict(id="haul", name="Haul 1500", color="#e9e9e4", L=5.8, W=2.0, wb=3.6, r=0.42, sill=0.5, nose=1.05, hood=1.18, belt=1.25, roof=1.92, deck=1.22, tail=1.05, wsB=1.45, rf=0.9, rr=-0.65, rgB=-0.75, df=1.3, dm=0.3, dr=-0.65, cb=-0.8),
  dict(id="summit", name="Summit XL", color="#1d2126", L=5.2, W=2.0, wb=3.0, r=0.41, sill=0.46, nose=0.98, hood=1.12, belt=1.2, roof=1.88, deck=1.2, tail=1.05, wsB=1.3, rf=0.7, rr=-2.45, rgB=-2.58, df=1.0, dm=0, dr=-1.0, rails=1),
  dict(id="regent", name="Regent", color="#5a1a24", L=5.15, W=1.92, wb=3.1, r=0.37, sill=0.28, nose=0.72, hood=0.94, belt=1.0, roof=1.47, deck=0.99, tail=0.82, wsB=1.2, rf=0.45, rr=-1.05, rgB=-1.75, df=1.1, dm=0.05, dr=-1.08, chrome=1),
  dict(id="dune", name="Dune Runner", color="#c9a76c", L=5.6, W=2.15, wb=3.5, r=0.47, sill=0.58, nose=1.1, hood=1.2, belt=1.28, roof=1.98, deck=1.25, tail=1.1, wsB=1.35, rf=0.85, rr=-0.7, rgB=-0.8, df=1.2, dm=0.25, dr=-0.7, cb=-0.84, scoop=1, lightbar=1),
  dict(id="vento", name="Vento GT", color="#f2b705", L=5.0, W=1.98, wb=3.0, r=0.36, sill=0.22, nose=0.6, hood=0.82, belt=0.92, roof=1.42, deck=0.92, tail=0.8, wsB=1.2, rf=0.3, rr=-0.8, rgB=-2.0, df=1.05, dm=-0.02, dr=-1.08, sh=0.2, lip=1),
  dict(id="apex", name="Apex SR", color="#1f5fff", L=5.05, W=2.04, wb=3.0, r=0.37, sill=0.18, nose=0.52, hood=0.74, belt=0.86, roof=1.38, deck=0.88, tail=0.76, wsB=1.25, rf=0.32, rr=-0.75, rgB=-2.08, df=1.08, dm=-0.02, dr=-1.08, sh=0.16, wing=1, lip=1),
]
class Spec(dict):
    __getattr__ = dict.get

def lerp_pts(pts, x):
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if x0 >= x >= x1:
            t = (x0 - x) / ((x0 - x1) or 1); return y0 + (y1 - y0) * t
    return pts[0][1] if x > pts[0][0] else pts[-1][1]

def roof_line(c):
    def f(x):
        cl = lambda v: max(0.0, min(1.0, v))
        if x >= c.rf: return c.belt + (c.roof - c.belt) * cl((c.wsB - x) / (c.wsB - c.rf))
        if x >= c.rr: return c.roof
        return c.belt + (c.roof - c.belt) * cl((x - c.rgB) / (c.rr - c.rgB))
    return f

def seats_of(c):
    R = c.r + 0.06; fa = c.wb / 2; sx = c.W * 0.23; flo = c.sill - 0.04; sT = flo + (c.sh or 0.22)
    fx = c.dm + 0.33; rx = c.dr + 0.5
    wy = sT + 0.4; wsx = c.wsB - (wy + 0.21 - c.belt) / (c.roof - c.belt) * (c.wsB - c.rf); wcx = min(fx + 0.45, wsx - 0.08)
    dashX = wcx + 0.2; frontMax = min(dashX + 0.05, fa - R - 0.06); rearMax = fx - 0.38
    def one(x, z, maxAx, back):
        hip = Vector((x - 0.17, sT + 0.077, z)); ay = flo + 0.07; kx = hip.x + 0.45; ky = hip.y + 0.03; dy = ky - ay
        ax = min(maxAx, kx + math.sqrt(max(0.0025, 0.46 ** 2 - dy * dy)))
        return Spec(x=x, z=z, back=back, hip=hip, ank=ax, ay=ay, flo=flo, sT=sT)
    return [one(fx, -sx, frontMax, False), one(fx, sx, frontMax, False), one(rx, -sx, rearMax, True), one(rx, sx, rearMax, True)]

def fitted(c0):
    c = Spec(c0)
    if c.cb is not None: c['rr'] = c.cb + 0.08; c['rgB'] = c.cb + 0.06; c['dr'] = c.cb + 0.1
    for _ in range(6):
        s = seats_of(c); ry = roof_line(c)
        clear = min(min(ry(q.hip.x + 0.02) - 0.07 - (q.hip.y + 0.94), ry(q.hip.x + 0.14) - 0.07 - (q.hip.y + 0.94)) for q in s)
        if clear >= 0.04: break
        c['roof'] += 0.04 - clear + 0.005
    return c

def trunk_of(c):
    L2 = c.L / 2; hw = c.W / 2
    if c.cb is not None:
        return Spec(kind="bed", hatch=False, x0=c.cb - 0.06, x1=-L2 + 0.1, hw=hw - 0.13, floor=c.sill + 0.28, rim=c.deck)
    R = c.r + 0.06; ra = -c.wb / 2
    def arch(x):
        y = c.sill; d = x - ra
        if abs(d) < R: y = max(y, c.r + math.sqrt(R * R - d * d))
        return y
    if c.rgB > -L2 + 0.2:
        x0 = c.rgB - 0.14; x1 = -L2 + 0.1
        hi = max(arch(x1 + i * 0.02) for i in range(int((x0 - x1) / 0.02) + 1))
        return Spec(kind="lid", hatch=False, x0=x0, x1=x1, hw=hw - 0.1, floor=min(c.deck - 0.22, max(c.deck - 0.42, hi + 0.06)), hinge=(x0, c.deck), edge=(x1, c.deck), open=1.15)
    x0 = c.dr - 0.04; x1 = -L2 + 0.1
    hi = max(arch(x1 + i * 0.02) for i in range(int((x0 - x1) / 0.02) + 1))
    return Spec(kind="lid", hatch=True, x0=x0, x1=x1, hw=hw - 0.1, floor=min(c.belt - 0.25, hi + 0.04), hinge=(c.rr, c.roof), edge=(c.rgB, c.belt), open=1.6)

# ---------------------------------------------------------------- geometry helpers (game frame)
def dedupe(pts, tol=1e-4):
    out = []
    for p in pts:
        if not out or math.dist(p, out[-1]) > tol: out.append(p)
    if len(out) > 2 and math.dist(out[0], out[-1]) < tol: out.pop()
    return out

def prism(name, pts, z0, z1, m, bev=0.0, seg=3):
    """A side profile (x, y) extruded across from z0 to z1 (game frame)."""
    pts = dedupe(pts)
    bm = bmesh.new()
    a = [bm.verts.new(G(x, y, z0)) for x, y in pts]
    b = [bm.verts.new(G(x, y, z1)) for x, y in pts]
    bm.faces.new(a); bm.faces.new(list(reversed(b)))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # (Concave caps triangulated first so the bevel and the export see clean faces.)
    caps = [f for f in bm.faces if len(f.verts) > 4]
    bmesh.ops.triangulate(bm, faces=caps, quad_method='BEAUTY', ngon_method='EAR_CLIP')
    o = mesh_obj(name, bm, m)
    if bev:
        md = o.modifiers.new("b", 'BEVEL'); md.width = bev; md.segments = seg; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(40)
        apply_mods(o)
    smooth(o, 0.6); box_uv(o)
    return o

def gbox(name, w, h, d, x, y, z, m, bev=0.0, rz=0.0, ry=0.0, seg=2):
    """A box w (along x) × h (up) × d (across) at game (x, y, z), turned rz about the across axis, ry about up."""
    return box(name, (w, d, h), G(x, y, z), m, bev, seg, rot=(0, -rz, ry))

def strut(name, a, b, z, th, wd, m):
    """A bar from side-profile point a to b at across position z."""
    ln = math.dist(a, b); ang = math.atan2(b[1] - a[1], b[0] - a[0])
    return gbox(name, ln, th, wd, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z, m, 0.01, rz=ang)

def quad(name, pts, m):
    bm = bmesh.new(); vs = [bm.verts.new(G(*p)) for p in pts]; bm.faces.new(vs)
    o = mesh_obj(name, bm, m); box_uv(o); return o

def rod(name, a, b, r, m, verts=12):
    """A cylinder between two Blender-space points."""
    a, b = Vector(a), Vector(b); d = b - a
    o = cyl(name, r, d.length, (a + b) / 2, m, verts)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return o

def torus(name, R, r, m, arc=2 * math.pi, segs=32, rsegs=10, loc=(0, 0, 0), start=0.0):
    """A torus (or part of one) round Blender's Z axis."""
    bm = bmesh.new(); closed = arc >= 2 * math.pi - 1e-6
    n = segs if closed else segs + 1; rings = []
    for i in range(n):
        a = start + arc * i / segs; ca, sa = math.cos(a), math.sin(a); ring = []
        for j in range(rsegs):
            b = 2 * math.pi * j / rsegs
            rr = R + r * math.cos(b); ring.append(bm.verts.new((rr * ca, rr * sa, r * math.sin(b))))
        rings.append(ring)
    for i in range(n if closed else n - 1):
        A = rings[i]; B = rings[(i + 1) % n]
        for j in range(rsegs):
            k = (j + 1) % rsegs; bm.faces.new((A[j], B[j], B[k], A[k]))
    if not closed:
        bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj(name, bm, m); o.location = loc; smooth(o, 1.0); box_uv(o); return o

def text_mesh(name, s, size, m, loc, rot=(0, 0, 0), extrude=0.004):
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = s; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = extrude
    o = link(bpy.data.objects.new(name, cu)); o.location = loc; o.rotation_euler = rot
    bpy.context.view_layer.objects.active = o; o.select_set(True)
    bpy.ops.object.convert(target='MESH'); o.select_set(False)
    o.data.materials.append(m); return o

def lean(objs, belt, roof, out=0.075):
    """Windows and their frames lean out at the belt to the doors' skin, meeting the roof at the top (game z += out at the belt)."""
    bpy.context.view_layer.update()
    for o in objs:
        mw = o.matrix_world; inv = mw.inverted()
        for v in o.data.vertices:
            w = mw @ v.co; gzv = -w.y
            t = min(1.0, max(0.0, (w.z - belt) / max(0.1, roof - belt)))
            if abs(gzv) > 0.2: w.y = -(gzv + math.copysign(out * (1 - t), gzv))
            v.co = inv @ w

def kids(par, objs):
    for o in objs: parent(o, par)

# ---------------------------------------------------------------- materials
def vmats(color):
    tex = fabric_tex(srgb('#2c2a28'), "seatfab")
    carpet = fabric_tex(srgb('#262625'), "carpet")
    return Spec(
        body=mat("paint", srgb(color), 0.3, 0.45),
        glass=mat("glass", srgb('#9db4c6'), 0.04, 0.1, alpha=0.28),
        tire=mat("tyre", srgb('#1b1c1d'), 0.92),
        rim=mat("rim", srgb('#b9bdc2'), 0.25, 0.9),
        dark=mat("dark", srgb('#232527'), 0.7),
        trim=mat("trim", srgb('#0f1011'), 0.5),
        seat=mat("seat", (1, 1, 1), 0.85, image=tex),
        cabin=mat("cabin", srgb('#3a3936'), 0.9),
        carpet=mat("carpet", (1, 1, 1), 0.95, image=carpet),
        chrome=mat("chrome", srgb('#e4e8ec'), 0.15, 1.0),
        lens=mat("lens", srgb('#cfd8de'), 0.05, 0.3, alpha=0.5),
        head=mat("headlight", srgb('#fffaf0'), 0.2, emit=srgb('#fff1c8'), estr=1.5),
        tail=mat("taillight", srgb('#7a1a16'), 0.4, emit=srgb('#ff1505'), estr=0.5),
        rev=mat("reverse", srgb('#d9dde2'), 0.25),
        cap=mat("fuelcap", srgb('#8a8d90'), 0.35, 0.8),
        plate=mat("plate", srgb('#f2f0e6'), 0.4),
        gauge=mat("gauge", srgb('#0d0f12'), 0.4),
        needle=mat("needle", srgb('#ff3b24'), 0.4, emit=srgb('#ff3b24'), estr=1.0),
    )
for _m in []: pass

# ---------------------------------------------------------------- a car
def wheel_set(name, c, M, x, s, r, width=0.25):
    """A wheel: the steering pivot holding the spinning group (tyre, rim with five spokes, disc, caliper)."""
    hw = c.W / 2 if c else 0
    steer = empty(f"{name}Steer", G(x, r, s * (hw - 0.15)) if c else (0, 0, 0))
    spin = empty(f"{name}Spin", steer.location)
    parent(spin, steer)
    loc = steer.location
    t = torus("tyre", r - 0.085, 0.085, M.tire, segs=40, rsegs=14, loc=loc)
    t.scale = (1, 1, width / 0.17); t.rotation_euler = (math.pi / 2, 0, 0)
    side = -s  # (Blender y of the outer face)
    face = Vector((0, side * 0.11, 0))
    rim = cyl("rim", r * 0.66, 0.2, loc, M.rim, 32, rot=(math.pi / 2, 0, 0))
    lip = torus("rimlip", r * 0.64, 0.018, M.rim, segs=36, rsegs=8, loc=loc + face); lip.rotation_euler = (math.pi / 2, 0, 0)
    dish = cyl("dish", r * 0.6, 0.02, loc + face * 0.9, M.dark, 28, rot=(math.pi / 2, 0, 0))
    parts = [t, rim, lip, dish]
    for k in range(5):
        a = k * 2 * math.pi / 5
        sp = box("spoke", (r * 0.6, 0.03, 0.05), loc + face * 1.02 + Vector((math.cos(a) * r * 0.3, 0, math.sin(a) * r * 0.3)), M.rim, 0.008, rot=(0, -a, 0))
        parts.append(sp)
    hub = cyl("hub", 0.05, 0.05, loc + face * 1.08, M.chrome, 16, rot=(math.pi / 2, 0, 0)); parts.append(hub)
    for k in range(5):
        a = k * 2 * math.pi / 5 + 0.6
        parts.append(cyl("nut", 0.011, 0.03, loc + face * 1.1 + Vector((math.cos(a) * 0.075, 0, math.sin(a) * 0.075)), M.chrome, 6, rot=(math.pi / 2, 0, 0)))
    disc = cyl("disc", r * 0.5, 0.025, loc - face * 0.1, M.rim, 32, rot=(math.pi / 2, 0, 0))
    kids(spin, parts + [disc])
    cal = box("caliper", (0.12, 0.06, 0.08), loc - face * 0.05 + Vector((-r * 0.42, 0, r * 0.15)), mat("caliper", srgb('#9a1d1d'), 0.4), 0.01)
    parent(cal, steer)
    return steer, spin

def build_car(spec, variant=None):
    c = fitted(Spec(spec)); M = vmats(c.color if variant != "taxi" else '#f6c216')
    if variant == "taxi": c['color'] = '#f6c216'
    L2 = c.L / 2; hw = c.W / 2; R = c.r + 0.06; fa = c.wb / 2; ra = -c.wb / 2
    tk = trunk_of(c); ry = roof_line(c)
    sport = spec['id'] in ('vento', 'apex')  # (no opening boot)
    ty = c.tail - 0.12; bot = min(tk.floor, ty - 0.22)  # (a hatch opens down to here, its tail lights with it)
    if c.rgB > -L2 + 0.2:
        top = [(L2, c.nose), (L2 - 0.28, c.hood - 0.02), (c.wsB, c.belt), (c.rgB, c.belt), (c.rgB - 0.12, c.deck), (-L2 + 0.22, c.deck), (-L2, c.tail)]
    else:
        top = [(L2, c.nose), (L2 - 0.28, c.hood - 0.02), (c.wsB, c.belt), (-L2 + 0.05, c.belt), (-L2, c.tail)]
    yT = lambda x: lerp_pts(top, x)
    def yB(x):
        y = c.sill + ((abs(x) - (L2 - 0.25)) * 0.45 if abs(x) > L2 - 0.25 else 0)
        for a in (fa, ra):
            d = x - a
            if abs(d) < R: y = max(y, c.r + math.sqrt(R * R - d * d))
        return y
    def side(hi, lo, fy=yT, by=yB, step=0.03):
        n = max(4, math.ceil((hi - lo) / step)); xs = [hi - (hi - lo) * i / n for i in range(n + 1)]
        return [(x, fy(x)) for x in xs] + [(x, by(x)) for x in reversed(xs)]
    TH = 0.05  # (body panel thickness)
    objs = []
    # Front: the nose, bonnet and front wings down to the firewall at df (one piece, full width).
    objs.append(prism("front", side(L2, c.df + 0.006), -hw, hw, M.body, 0.045))
    # Behind the doors: the rear quarters as two panels, the floor and the boot's inside (hollow).
    rearEnd = c.cb if c.cb is not None else -L2
    if tk.kind == "lid":
        for s in (-1, 1):
            z0, z1 = (s * hw - s * TH, s * hw) if s > 0 else (s * hw, s * hw - s * TH)
            objs.append(prism("quarter", side(c.dr - 0.006, -L2), min(z0, z1), max(z0, z1), M.body, 0.02))
        # the tail panel (between the lights) and the boot's floor, sides and front wall
        objs.append(prism("tailpanel", side(-L2 + 0.12, -L2, (lambda x: bot) if tk.hatch else (lambda x: yT(x) - 0.005)), -hw + TH, hw - TH, M.body, 0.02))
        if not sport: objs.append(gbox("bootfloor", tk.x0 - tk.x1, 0.03, 2 * tk.hw, (tk.x0 + tk.x1) / 2, tk.floor, 0, M.carpet))
        objs.append(gbox("bootpan", c.dr - (-L2 + 0.1), tk.floor - c.sill + 0.02, c.W - 2 * TH, (c.dr - L2 + 0.1) / 2, (tk.floor + c.sill) / 2 - 0.01, 0, M.dark))
        for s in ((-1, 1) if not sport else ()):
            objs.append(gbox("bootside", tk.x0 - tk.x1, (yT(tk.x0) if not tk.hatch else c.belt) - tk.floor - 0.06, 0.02, (tk.x0 + tk.x1) / 2, (tk.floor + (yT(tk.x0) if not tk.hatch else c.belt) - 0.06) / 2, s * (tk.hw + 0.01), M.carpet))
        if not tk.hatch:
            # the parcel shelf behind the rear seat, under the rear glass, and the wall between the seat and the boot
            objs.append(prism("parcel", [(c.dr - 0.01, c.belt - 0.02), (tk.x0 + 0.02, c.belt - 0.02), (tk.x0 + 0.02, c.belt - 0.06), (c.dr - 0.01, c.belt - 0.06)], -hw + TH, hw - TH, M.cabin))
            objs.append(gbox("bootwall", 0.03, c.belt - 0.06 - tk.floor, c.W - 2 * TH, tk.x0 + 0.02, (c.belt - 0.06 + tk.floor) / 2, 0, M.carpet))
            # the deck between the rear glass and the lid
            objs.append(prism("deck", [(c.rgB + 0.002, c.belt), (tk.x0 + 0.004, yT(tk.x0)), (tk.x0 + 0.004, yT(tk.x0) - 0.04), (c.rgB + 0.002, c.belt - 0.04)], -hw + 0.02, hw - 0.02, M.body, 0.01))
    else:
        # A pickup: the cab's back wall, the bed's sides, floor, front wall and the tailgate (hinged at its foot).
        objs.append(prism("cabback", side(c.dr - 0.006, c.cb), -hw, hw, M.body, 0.03))
        for s in (-1, 1):
            z = s * (hw - 0.045)
            objs.append(prism("bedside", side(c.cb - 0.01, -L2 + 0.02, lambda x: c.deck, yB), z - 0.045, z + 0.045, M.body, 0.02))
            objs.append(gbox("bedrail", c.cb + L2 - 0.04, 0.03, 0.12, (c.cb - L2) / 2, c.deck + 0.012, s * (hw - 0.06), M.trim, 0.008))
        objs.append(gbox("bedfloor", c.cb + L2 - 0.12, 0.05, c.W - 0.18, (c.cb - L2) / 2, tk.floor - 0.025, 0, M.dark))
        for i in range(7):
            objs.append(gbox("bedrib", c.cb + L2 - 0.2, 0.015, 0.03, (c.cb - L2) / 2, tk.floor + 0.004, -hw + 0.3 + i * (c.W - 0.6) / 6, M.trim))
        objs.append(gbox("bedfront", 0.05, c.deck - tk.floor, c.W - 0.16, c.cb - 0.03, (c.deck + tk.floor) / 2, 0, M.body))
        objs.append(gbox("bedunder", c.cb + L2, tk.floor - 0.05 - c.sill, c.W - 0.2, (c.cb - L2) / 2, (tk.floor - 0.05 + c.sill) / 2, 0, M.dark))
    # The cabin: floor (carpet), the sills, the firewall and the transmission tunnel.
    objs.append(gbox("cabinfloor", c.df - c.dr, 0.06, c.W - 2 * TH, (c.df + c.dr) / 2, c.sill - 0.01, 0, M.carpet))
    objs.append(gbox("underbody", c.df - c.dr, 0.12, c.W - 0.06, (c.df + c.dr) / 2, c.sill - 0.09, 0, M.dark))
    seats = seats_of(c)
    objs.append(gbox("tunnel", c.df - seats[2].x + 0.2, 0.16, 0.26, (c.df + seats[2].x - 0.2) / 2, c.sill + 0.07, 0, M.carpet, 0.04))
    for s in (-1, 1):
        objs.append(gbox("sill", c.df - c.dr, 0.12, 0.1, (c.df + c.dr) / 2, c.sill + 0.02, s * (hw - 0.05), M.body, 0.02))
    # Roof (outside) and headliner (inside); pillars; windscreen, rear glass, quarter glass.
    gz = hw - 0.11; roofW = c.W - 0.26
    objs.append(prism("roof", [(c.rf + 0.03, c.roof - 0.03), (c.rf - 0.05, c.roof + 0.035), (c.rr + 0.05, c.roof + 0.035), (c.rr - 0.03, c.roof - 0.03)], -roofW / 2 - 0.02, roofW / 2 + 0.02, M.body, 0.02))
    objs.append(gbox("headliner", max(0.2, c.rf - c.rr), 0.02, roofW - 0.04, (c.rf + c.rr) / 2, c.roof - 0.045, 0, M.cabin))
    if c.rails:
        for s in (-1, 1): objs.append(gbox("rail", c.rf - c.rr - 0.3, 0.05, 0.05, (c.rf + c.rr) / 2, c.roof + 0.07, s * (roofW / 2 - 0.12), M.trim, 0.01))
    objs.append(quad("windscreen", [(c.wsB, c.belt, -gz), (c.wsB, c.belt, gz), (c.rf, c.roof, gz - 0.06), (c.rf, c.roof, -gz + 0.06)], M.glass))
    for s in (-1, 1):
        objs.append(strut("apillar", (c.wsB, c.belt), (c.rf, c.roof), s * (gz - 0.03), 0.07, 0.06, M.body))
        if not (tk.kind == "lid" and tk.hatch):
            objs.append(strut("cpillar", (c.rr, c.roof), (c.rgB, c.belt), s * (gz - 0.03), 0.08, 0.06, M.body))
        else:
            objs.append(strut("cpillar", (c.rr, c.roof), (c.rgB + 0.02, c.belt), s * (gz - 0.01), 0.06, 0.05, M.body))
        objs.append(gbox("bpillar", 0.09, c.roof - c.belt, 0.06, c.dm, (c.roof + c.belt) / 2, s * (gz - 0.02), M.body))
        objs.append(gbox("bpillarin", 0.1, c.roof - c.sill - 0.1, 0.03, c.dm, (c.roof + c.sill) / 2, s * (gz - 0.07), M.cabin))
        q0 = c.dr - 0.02; q1 = max(c.rgB + 0.05, c.cb + 0.05 if c.cb is not None else -9)
        if q0 - q1 > 0.12 and c.cb is None:
            n = 10; pts = [(q0, c.belt + 0.02)] + [(q0 - (q0 - q1) * i / n, max(c.belt + 0.02, ry(q0 - (q0 - q1) * i / n) - 0.06)) for i in range(n + 1)] + [(q1, c.belt + 0.02)]
            objs.append(prism("quarterglass", pts, s * gz - 0.01, s * gz + 0.01, M.glass))
            # (and its frame inside the car: the quarter trim panel up to the glass)
            objs.append(prism("quartertrim", side(q0 + 0.01, max(tk.x0 if tk.kind == 'lid' else q1, q1 - 0.05), lambda x: c.belt + 0.02, lambda x: c.sill + 0.05), s * (hw - TH) - 0.015, s * (hw - TH) + 0.015, M.cabin))
    if c.cb is not None:
        objs.append(quad("rearglass", [(c.rr, c.roof, -gz + 0.06), (c.rr, c.roof, gz - 0.06), (c.rgB, c.belt, gz), (c.rgB, c.belt, -gz)], M.glass))
    elif not tk.hatch:
        objs.append(quad("rearglass", [(c.rr, c.roof, -gz + 0.06), (c.rr, c.roof, gz - 0.06), (c.rgB, c.belt, gz), (c.rgB, c.belt, -gz)], M.glass))
    # ---- inside: dashboard, instruments, console, seats, steering wheel, pedals, mirror
    s0 = seats[0]; sT = s0.sT; flo = s0.flo
    wy = sT + 0.4; wsx = c.wsB - (wy + 0.21 - c.belt) / (c.roof - c.belt) * (c.wsB - c.rf); wcx = min(s0.x + 0.45, wsx - 0.08)
    dashX = wcx + 0.2
    objs.append(prism("dash", [(c.wsB + 0.02, c.belt - 0.01), (dashX + 0.05, c.belt + 0.03), (dashX - 0.02, c.belt - 0.08), (dashX + 0.04, c.belt - 0.34), (c.wsB + 0.02, c.belt - 0.36)], -hw + TH + 0.01, hw - TH - 0.01, M.trim, 0.02))
    objs.append(prism("firewall", [(c.df + 0.0, c.belt - 0.34), (dashX + 0.04, c.belt - 0.34), (s0.ank + 0.2, flo + 0.04), (c.df, flo + 0.04)], -hw + TH, hw - TH, M.carpet))
    objs.append(gbox("cluster", 0.12, 0.09, 0.4, dashX - 0.01, c.belt + 0.04, s0.z, M.trim, 0.02))
    for k, dz in enumerate((-0.09, 0.09)):
        g = cyl("dial", 0.05, 0.006, G(dashX - 0.07, c.belt + 0.03, s0.z + dz), M.gauge, 24, rot=(0, math.pi / 2 - 0.2, 0))
        objs.append(g)
    objs.append(gbox("screen", 0.02, 0.16, 0.26, dashX - 0.03, c.belt - 0.06, 0, mat("screen", srgb('#0b1420'), 0.2, emit=srgb('#3a6ea8'), estr=0.4), rz=0.15))
    for s in (-1, 1):
        objs.append(gbox("vent", 0.02, 0.05, 0.14, dashX - 0.02, c.belt - 0.12, s * 0.12, M.dark))
    objs.append(gbox("console", seats[0].x - seats[2].x + 0.1, 0.22, 0.22, (seats[0].x + dashX) / 2 - 0.15, flo + 0.2, 0, M.trim, 0.03))
    objs.append(gbox("shifter", 0.04, 0.12, 0.04, seats[0].x + 0.3, flo + 0.37, 0, M.chrome, 0.015))
    objs.append(gbox("armrest", 0.32, 0.06, 0.2, seats[0].x - 0.15, flo + 0.36, 0, M.seat, 0.025))
    ped = []
    for dz, h in ((-0.06, 0.1), (0.1, 0.15)):
        ped.append(gbox("pedal", 0.03, h, 0.07, s0.ank + 0.13, flo + 0.04 + h / 2, -abs(s0.z) + dz, M.dark, 0.005, rz=0.4))
    objs += ped
    seat_objs = []
    for i, q in enumerate(seats):
        # The back's top stays at least 10 cm under the roof (and the rear glass) right above it.
        bx = q.x - 0.28; topY = min(q.sT + 0.66, ry(bx - 0.05) - 0.12, ry(bx + 0.05) - 0.12)
        cush = gbox("cushion", 0.52, 0.13, 0.5, q.x, q.sT - 0.065, q.z, M.seat, 0.04, seg=3)
        bolst = [gbox("bolster", 0.48, 0.05, 0.06, q.x, q.sT + 0.01, q.z + s * 0.22, M.seat, 0.02) for s in (-1, 1)]
        h = topY - q.sT - 0.02
        back = gbox("seatback", 0.12, h, 0.5, bx, q.sT + h / 2 + 0.02, q.z, M.seat, 0.04, rz=0.12, seg=3)
        base = gbox("seatbase", 0.4, q.sT - 0.13 - flo, 0.4, q.x, (q.sT - 0.13 + flo) / 2, q.z, M.dark)
        parts = [cush, back, base] + bolst
        if topY + 0.2 < ry(bx) - 0.06:
            hx = bx - math.sin(0.12) * (h / 2) - 0.02
            parts.append(gbox("headrest", 0.1, 0.17, 0.26, hx, topY + 0.13, q.z, M.seat, 0.04, rz=0.12, seg=3))
            for s in (-1, 1): parts.append(gbox("headpost", 0.012, 0.06, 0.012, hx, topY + 0.03, q.z + s * 0.07, M.chrome))
        seat_objs += parts
    objs += seat_objs
    # steering wheel: the tilt group holds the turning group (the rim, spokes and the hub)
    tilt = empty("steerTilt", G(wcx, wy, s0.z)); tilt.rotation_euler = (0, -0.38, 0)
    turn = empty("steeringWheel", G(wcx, wy, s0.z)); parent(turn, tilt)
    bpy.context.view_layer.update()
    rimw = torus("swrim", 0.17, 0.02, M.trim, segs=36, rsegs=10, loc=G(wcx, wy, s0.z)); rimw.rotation_euler = (0, math.pi / 2 - 0.38, 0)
    hubw = cyl("swhub", 0.06, 0.06, G(wcx + 0.01, wy, s0.z), M.trim, 20, rot=(0, math.pi / 2 - 0.38, 0))
    spk = [box("swspoke", (0.02, 0.3, 0.03), G(wcx + 0.012, wy, s0.z), M.trim, rot=(0, -0.38, 0)),
           box("swspoke", (0.02, 0.03, 0.17), G(wcx + 0.012 + 0.03, wy - 0.08, s0.z), M.trim, rot=(0, -0.38, 0))]
    kids(turn, [rimw, hubw] + spk)
    col = rod("column", G(wcx, wy, s0.z), G(wcx + 0.3, wy - 0.12, s0.z), 0.03, M.trim)
    objs.append(col)
    # rear-view mirror
    my = c.roof - 0.19; mx = c.wsB - (my - c.belt) / (c.roof - c.belt) * (c.wsB - c.rf) - 0.06
    objs.append(gbox("rvmirror", 0.03, 0.065, 0.22, mx, my, 0, M.trim, 0.01, ry=0))
    objs.append(rod("rvstem", G(mx + 0.01, my + 0.03, 0), G(min(c.rf - 0.02, mx + 0.1), c.roof - 0.05, 0), 0.008, M.trim))
    # ---- doors: hinged at their front edge (outer skin, window glass and frame, inner door card, armrest, handles)
    doors = []
    def door(front, back, s, rear):
        piv = empty(f"door{'R' if s > 0 else 'L'}{'r' if rear else 'f'}", G(front, 0, s * hw))
        lo = back + 0.006; hi = front - 0.006
        skin = prism("doorskin", side(hi, lo, yT, lambda x: max(yB(x), c.sill)), s * hw - (TH if s > 0 else 0), s * hw + (0 if s > 0 else TH), M.body, 0.015)
        card = prism("doorcard", side(hi - 0.03, lo + 0.03, lambda x: yT(x) - 0.03, lambda x: max(yB(x), c.sill) + 0.04), s * (hw - TH) - 0.025 if s > 0 else -(hw - TH) + 0.005, s * (hw - TH) - 0.005 if s > 0 else -(hw - TH) + 0.025, M.cabin, 0.01)
        arm = gbox("doorarm", (hi - lo) * 0.6, 0.05, 0.08, (hi + lo) / 2, c.belt - 0.2, s * (hw - TH - 0.05), M.cabin, 0.015)
        pocket = gbox("doorpocket", (hi - lo) * 0.5, 0.1, 0.04, (hi + lo) / 2, c.sill + 0.22, s * (hw - TH - 0.035), M.dark, 0.01)
        # The glass reaches right into the frame all round (it used to stop 5 cm short of each end, leaving open
        # slits beside the pillars); the frame runs along the top and down both ends to the belt.
        a = hi - 0.012; b = lo + 0.012; n = 12
        gp = [(a, c.belt + 0.005)] + [(a - (a - b) * i / n, max(c.belt + 0.02, ry(a - (a - b) * i / n) - 0.03)) for i in range(n + 1)] + [(b, c.belt + 0.005)]
        gl = prism("doorglass", gp, s * (hw - 0.11) - 0.009, s * (hw - 0.11) + 0.009, M.glass)
        fa = hi - 0.004; fb = lo + 0.004
        fr_out = [(fa - (fa - fb) * i / n, max(c.belt + 0.02, ry(fa - (fa - fb) * i / n) - 0.01)) for i in range(n + 1)]
        fr_in = [(x, max(c.belt + 0.01, ry(x) - 0.06)) for x, _ in reversed(fr_out)]
        fr = prism("doorframe", [(fa, c.belt)] + fr_out + fr_in, s * (hw - 0.11) - 0.015, s * (hw - 0.11) + 0.015, M.body)
        posts = [prism("doorframe", [(x0, c.belt), (x1, c.belt), (x1, max(c.belt + 0.03, ry(x1) - 0.03)), (x0, max(c.belt + 0.03, ry(x0) - 0.03))], s * (hw - 0.11) - 0.015, s * (hw - 0.11) + 0.015, M.body)
                 for (x0, x1) in ((fa - 0.035, fa), (fb, fb + 0.035))]
        belt_strip = gbox("beltstrip", hi - lo - 0.04, 0.02, 0.03, (hi + lo) / 2, c.belt + 0.005, s * (hw - 0.03), M.trim)
        hx = lo + 0.2
        han = gbox("handle", 0.16, 0.035, 0.03, hx, c.belt - 0.1, s * (hw + 0.012), M.chrome, 0.01)
        inn = gbox("innerhandle", 0.1, 0.03, 0.02, lo + 0.3, c.belt - 0.08, s * (hw - TH - 0.03), M.chrome, 0.008)
        parts = [skin, card, arm, pocket, gl, fr, *posts, belt_strip, han, inn]
        if not rear:
            parts.append(gbox("mirror", 0.12, 0.1, 0.16, front - 0.1, c.belt + 0.08, s * (hw + 0.09), M.body, 0.03))
            parts.append(gbox("mirrorglass", 0.005, 0.08, 0.14, front - 0.1 - 0.062, c.belt + 0.08, s * (hw + 0.09), M.chrome))
            parts.append(gbox("mirrorarm", 0.05, 0.04, 0.09, front - 0.08, c.belt + 0.04, s * (hw + 0.03), M.trim))
        kids(piv, parts)
        doors.append((piv, s, rear))
    for s in (-1, 1):
        door(c.df, c.dm + 0.01, s, False); door(c.dm - 0.01, c.dr, s, True)
    # ---- the boot lid / hatch / tailgate
    lid = None
    if tk.kind == "lid":
        hx, hy = tk.hinge
        lid = empty("trunkLid", G(hx, hy, 0))
        if tk.hatch:
            gl = quad("hatchglass", [(c.rr, c.roof, -gz + 0.06), (c.rr, c.roof, gz - 0.06), (c.rgB, c.belt, gz), (c.rgB, c.belt, -gz)], M.glass)
            # the hatch's lower panel down to the bumper (the boot's back opening)
            lower = prism("hatchpanel", [(c.rgB + 0.01, c.belt + 0.01), (c.rgB - 0.02, c.belt + 0.01), (-L2 - 0.03, c.tail + 0.02), (-L2 - 0.03, bot + 0.004), (-L2 + 0.02, bot + 0.004), (-L2 + 0.02, c.tail + 0.02)], -hw + 0.05, hw - 0.05, M.body, 0.01)
            pl = gbox("plateR", 0.02, 0.12, 0.5, -L2 - 0.045, ty - 0.06, 0, M.plate)
            rail = gbox("hatchrail", 0.06, 0.07, 2 * gz, c.rgB + 0.01, c.belt + 0.02, 0, M.body, 0.01)
            sides = [strut("hatchside", (c.rr, c.roof), (c.rgB, c.belt), sd * (gz - 0.07), 0.05, 0.05, M.body) for sd in (-1, 1)]
            han = gbox("hatchhandle", 0.025, 0.03, 0.18, c.rgB - 0.03, c.belt - 0.04, 0, M.chrome)
            wiper = gbox("wiper", 0.02, 0.012, 0.42, c.rgB + 0.08, c.belt + 0.06, 0, M.trim, rz=-0.6)
            kids(lid, [gl, lower, rail, han, wiper, pl] + sides)
            # (the hatch's lower part closes the boot down to the tail: no tail panel there)
        else:
            n = 12; xs = [tk.x0 - (tk.x0 - tk.x1) * i / n for i in range(n + 1)]
            pts = [(x, yT(x) + 0.004) for x in xs] + [(x, yT(x) - 0.036) for x in reversed(xs)]
            skin = prism("lid", pts, -hw + 0.03, hw - 0.03, M.body, 0.012)
            if sport:
                objs += [skin, gbox("plateR", 0.02, 0.12, 0.5, -L2 - 0.005, c.deck - 0.1, 0, M.plate)]; bpy.data.objects.remove(lid); lid = None
        if lid is not None and not tk.hatch:
            liner = prism("lidliner", [(x, yT(x) - 0.04) for x in xs] + [(x, yT(x) - 0.06) for x in reversed(xs)], -tk.hw + 0.05, tk.hw - 0.05, M.dark)
            han = gbox("lidhandle", 0.025, 0.03, 0.2, tk.x1 + 0.02, c.deck - 0.07, 0, M.chrome)
            pl = gbox("plateR", 0.02, 0.12, 0.5, -L2 - 0.005, c.deck - 0.1, 0, M.plate)
            kids(lid, [skin, liner, han, pl])
            hinges = [gbox("lidhinge", 0.25, 0.02, 0.03, tk.x0 - 0.1, c.deck - 0.05, sd * (tk.hw - 0.08), M.trim, rz=0.3) for sd in (-1, 1)]
            kids(lid, hinges)
    else:
        lid = empty("tailgate", G(-L2 + 0.02, c.sill + 0.12, 0))
        gate = gbox("tailgatepanel", 0.07, c.deck - c.sill - 0.12, c.W - 0.14, -L2 + 0.04, (c.deck + c.sill + 0.12) / 2, 0, M.body, 0.015)
        han = gbox("gatehandle", 0.03, 0.04, 0.22, -L2 + 0.0, c.deck - 0.08, 0, M.chrome)
        inner = gbox("gateinner", 0.02, c.deck - c.sill - 0.18, c.W - 0.24, -L2 + 0.08, (c.deck + c.sill + 0.12) / 2, 0, M.dark)
        kids(lid, [gate, han, inner])
    # ---- lights, grille, bumpers, plates, fuel cap, extras
    for s in (-1, 1):
        fz = s * (hw - 0.28); ty = c.tail - 0.12; rb = -L2 if c.cb is not None else -L2 - 0.05
        objs.append(gbox("headhousing", 0.06, 0.19, 0.48, L2 + 0.02, c.nose - 0.11, fz, M.trim, 0.02))
        objs.append(gbox("headlamp", 0.03, 0.14, 0.42, L2 + 0.055, c.nose - 0.11, fz, M.head, 0.01))
        objs.append(gbox("headlens", 0.02, 0.17, 0.46, L2 + 0.075, c.nose - 0.11, fz, M.lens, 0.01))
        objs.append(gbox("tailhousing", 0.04, 0.17, 0.5, rb - 0.0, ty, fz, M.trim, 0.01))
        objs.append(gbox("taillamp", 0.03, 0.14, 0.46, rb - 0.02, ty, fz, M.tail, 0.01))
        objs.append(gbox("reverselamp", 0.03, 0.06, 0.16, rb - 0.02, ty - 0.16, s * (hw - 0.5), M.rev, 0.005))
        objs.append(gbox("foglamp", 0.03, 0.05, 0.12, L2 + 0.04, c.sill + 0.14, s * (hw - 0.3), M.head, 0.01))
    objs.append(gbox("grille", 0.05, 0.16, c.W * 0.42, L2 + 0.0, c.nose - 0.2, 0, M.chrome if c.chrome else M.trim, 0.01))
    for k in range(4): objs.append(gbox("grillebar", 0.02, 0.012, c.W * 0.4, L2 + 0.02, c.nose - 0.26 + k * 0.04, 0, M.dark))
    objs.append(gbox("bumperF", 0.14, 0.18, c.W - 0.04, L2 - 0.03, c.sill + 0.13, 0, M.trim, 0.05, seg=3))
    objs.append(gbox("bumperR", 0.14, 0.18, c.W - 0.04, -L2 + 0.03, c.sill + 0.13, 0, M.trim, 0.05, seg=3))
    objs.append(gbox("plateF", 0.02, 0.12, 0.5, L2 + 0.05, c.sill + 0.24, 0, M.plate))
    if c.cb is not None: objs.append(gbox("plateR", 0.02, 0.12, 0.5, -L2 - 0.05, c.sill + 0.24, 0, M.plate))
    capX = ra + 0.1 if c.cb is not None else ra + 0.04
    capY = min(c.belt, yT(capX)) - 0.15
    objs.append(cyl("fuelcap", 0.075, 0.02, G(capX, capY, -hw - 0.004), M.cap, 24, rot=(math.pi / 2, 0, 0)))
    if c.wing:
        objs.append(gbox("wing", 0.32, 0.04, c.W - 0.2, -L2 + 0.25, c.deck + 0.32, 0, M.trim, 0.015))
        for s in (-1, 1): objs.append(gbox("wingpost", 0.12, 0.3, 0.04, -L2 + 0.27, c.deck + 0.16, s * (hw - 0.3), M.trim))
    if c.lip: objs.append(gbox("lip", 0.3, 0.04, c.W - 0.1, L2 - 0.12, c.sill + 0.02, 0, M.trim))
    if c.scoop: objs.append(gbox("scoop", 0.5, 0.08, 0.5, c.wsB + 0.55, c.hood + 0.03, 0, M.trim, 0.02))
    if c.lightbar:
        objs.append(gbox("lightbar", 0.08, 0.08, c.W - 0.5, c.rf - 0.05, c.roof + 0.08, 0, M.trim, 0.01))
        for i in range(-3, 4): objs.append(gbox("barlamp", 0.02, 0.05, 0.1, c.rf, c.roof + 0.08, i * 0.2, M.head))
    objs.append(gbox("wiperF", 0.02, 0.012, 0.5, c.wsB + 0.03, c.belt + 0.02, -0.25, M.trim, ry=0.2))
    # A hatch or a pickup's tailgate carries its tail lights (and the plate) with it, so the back opens right up.
    if lid is not None and (tk.hatch or c.cb is not None):
        back = [o for o in objs if o.name.split('.')[0] in ("tailhousing", "taillamp", "reverselamp", "plateR")]
        kids(lid, back); objs[:] = [o for o in objs if o not in back]
    # Windows sit out at the doors' skin at the belt line, leaning in to the roof.
    GH = ("windscreen", "apillar", "cpillar", "bpillar", "quarterglass", "rearglass", "doorglass", "doorframe", "hatchglass", "hatchside", "hatchrail")
    lean([o for o in bpy.data.objects if o.type == 'MESH' and o.name.split('.')[0] in GH], c.belt, c.roof)
    objs.append(gbox("wiperF", 0.02, 0.012, 0.5, c.wsB + 0.03, c.belt + 0.02, 0.25, M.trim, ry=0.2))
    if variant == "taxi":
        check = mat("check", srgb('#111111'), 0.5); white = mat("white", srgb('#f4f4f0'), 0.5)
        y = c.belt - 0.2
        for s in (-1, 1):
            for k in range(int((c.L - 0.9) / 0.1)):
                for row in (0, 1):
                    x = -L2 + 0.5 + k * 0.1
                    if c.dr - 0.03 < x < c.dr + 0.03 or c.dm - 0.03 < x < c.dm + 0.03 or c.df - 0.03 < x: continue
                    q = gbox("checker", 0.1, 0.05, 0.006, x, y + row * 0.05, s * (hw + 0.004), check if (k + row) % 2 else white)
                    hit = None
                    if c.dr < x < c.df: hit = next(p for p, sd, rear in doors if sd == s and ((x > c.dm) != rear))
                    if hit: parent(q, hit)
                    else: objs.append(q)
        signM = mat("taxisign", srgb('#fff6c9'), 0.5, emit=srgb('#fff3b0'), estr=0.4)
        objs.append(gbox("taxisign", 0.3, 0.22, 0.78, (c.rf + c.rr) / 2, c.roof + 0.035 + 0.11, 0, signM, 0.03))
        objs.append(gbox("taxibase", 0.36, 0.04, 0.84, (c.rf + c.rr) / 2, c.roof + 0.045, 0, check, 0.01))
        for s in (-1, 1):
            t = text_mesh("taxitext", "TAXI", 0.15, check, G((c.rf + c.rr) / 2 + s * 0.152, c.roof + 0.15, 0), rot=(math.pi / 2, 0, math.pi / 2 if s > 0 else -math.pi / 2))
    # ---- wheels
    wheels = []
    for axX in (fa, ra):
        for s in (-1, 1):
            st, sp = wheel_set(f"wheel{'F' if axX > 0 else 'R'}{'R' if s > 0 else 'L'}", c, M, axX, s, c.r)
            wheels.append((st, sp, axX > 0))
    # wheel-arch liners (dark, so the arches read as openings)
    for a in (fa, ra):
        for s in (-1, 1):
            ln = torus("archliner", R - 0.01, 0.012, M.dark, arc=math.pi, segs=20, rsegs=6, loc=G(a, c.r, s * (hw - 0.03)))
            ln.rotation_euler = (math.pi / 2, 0, 0); ln.scale = (1, 1, 10)
    # ---- animations
    keys = []
    for piv, s, rear in doors:
        a = (1.05 if rear else 1.15) * (1 if s > 0 else -1)
        keys.append((piv, "rotation_euler", [(1, (0, 0, 0)), (22, (0, 0, a)), (66, (0, 0, a)), (90, (0, 0, 0))]))
    clip("Doors", keys)
    if tk.kind == "lid" and lid is not None:
        clip("Trunk", [(lid, "rotation_euler", [(1, (0, 0, 0)), (26, (0, tk.open, 0)), (70, (0, tk.open, 0)), (96, (0, 0, 0))])])
    elif lid is not None:
        clip("Tailgate", [(lid, "rotation_euler", [(1, (0, 0, 0)), (20, (0, -math.pi / 2, 0)), (60, (0, -math.pi / 2, 0)), (84, (0, 0, 0))])])
    clip("Drive", [(sp, "rotation_euler", [(1, (0, 0, 0)), (31, (0, 2 * math.pi, 0))]) for st, sp, f in wheels], 'LINEAR')
    st_keys = [(st, "rotation_euler", [(1, (0, 0, 0)), (20, (0, 0, 0.55)), (50, (0, 0, -0.55)), (70, (0, 0, 0))]) for st, sp, f in wheels if f]
    st_keys.append((turn, "rotation_euler", [(1, (0, 0, 0)), (20, (-2.4, 0, 0)), (50, (2.4, 0, 0)), (70, (0, 0, 0))]))
    clip("Steer", st_keys)
    export(f"car_{spec['id']}" if variant != "taxi" else "car_taxi")

def cars(ids=None):
    for sp in SPECS:
        if ids and sp['id'] not in ids: continue
        reset(); build_car(sp)

def taxi():
    reset(); build_car(SPECS[0], "taxi")

# ---------------------------------------------------------------- motorcycles (bikeModel.ts buildBike, the same parts)
BIKES = {
  "corsa": dict(color="#c22f2f", rz=-0.66, fz=0.68, r=0.31, rw=0.31, tw=0.05, sp=0, hy=0.98, hz=0.5, tank=[0.15, 0.12, 0.26, 0.9, 0.18], seat=[0.15, 0.05, 0.34, 0.9, -0.24], bar=[0.33, 1.12, 0.42], eng=[0.26, 0.3, 0.34, 0.47, 0.08], head="round"),
  "ridge": dict(color="#e8e4da", rz=-0.74, fz=0.8, r=0.34, rw=0.37, tw=0.06, sp=18, hy=1.17, hz=0.58, tank=[0.19, 0.15, 0.3, 1.07, 0.17], seat=[0.16, 0.06, 0.42, 1.04, -0.3], bar=[0.4, 1.3, 0.48], eng=[0.3, 0.34, 0.4, 0.56, 0.08], head="beak"),
  "vandal": dict(color="#2d4a3a", rz=-0.7, fz=0.72, r=0.31, rw=0.31, tw=0.065, sp=20, hy=0.96, hz=0.53, tank=[0.15, 0.11, 0.36, 0.92, 0.12], seat=[0.14, 0.045, 0.28, 0.88, -0.3], bar=[0.3, 0.9, 0.52], eng=[0.3, 0.32, 0.38, 0.52, 0.1], head="cafe"),
  "strada": dict(color="#d9121f", rz=-0.7, fz=0.72, r=0.31, rw=0.31, tw=0.075, sp=0, hy=0.98, hz=0.5, tank=[0.17, 0.12, 0.3, 0.96, 0.1], seat=[0.13, 0.04, 0.26, 0.98, -0.34], bar=[0.32, 0.93, 0.46], eng=[0.26, 0.3, 0.36, 0.5, 0.12], head="fair"),
}

def I(x, y, z):
    """The bike's inner frame (x across, y up, z forward) in Blender (x forward, y left, z up)."""
    return Vector((z, x, y))

# The Strada RR's nose (z, top, bottom, half width) and its one headlight: a wide, low V wrapped round it
# (bikeModel.ts has the same: noseZ, vee).
NOSE = [[0.8, 0.82, 0.7, 0.03], [0.78, 0.87, 0.64, 0.1], [0.72, 0.93, 0.59, 0.165], [0.63, 0.98, 0.56, 0.2], [0.53, 1.0, 0.57, 0.21], [0.44, 0.99, 0.63, 0.19], [0.41, 0.96, 0.68, 0.14]]

def nose_z(x, y):
    """How far forward the nose's surface is at (x, y)."""
    def inside(z):
        for a, b in zip(NOSE, NOSE[1:]):
            if a[0] >= z >= b[0]:
                k = (a[0] - z) / (a[0] - b[0]); t, u, hw = (a[i] + (b[i] - a[i]) * k for i in (1, 2, 3))
                return abs(x / hw) ** 2.4 + abs((y - (t + u) / 2) / ((t - u) / 2)) ** 2.4 <= 1
        return False
    lo, hi = 0.5, 0.8
    if inside(hi): return hi
    for _ in range(24):
        m = (lo + hi) / 2
        if inside(m): lo = m
        else: hi = m
    return lo

def vee(grow, out):
    """The V's points and faces: `grow` wider all round, `out` metres off the nose (its back sunk into it)."""
    N, H = 32, 4; pts, faces = [], []
    for back in (0, 1):
        for i in range(N + 1):
            u = i / N * 2 - 1; a = abs(u); x = u * (0.172 + grow * 0.6)
            mid = 0.738 + 0.145 * a; half = 0.032 * (1 - a) + 0.005 * a + grow * (1 - 0.35 * a)
            for j in range(H + 1):
                y = mid + (j / H * 2 - 1) * half; e = 0.004
                z = nose_z(x, y); n = Vector((-(nose_z(x + e, y) - nose_z(x - e, y)) / (2 * e), -(nose_z(x, y + e) - nose_z(x, y - e)) / (2 * e), 1)).normalized()
                d = -0.012 if back else out
                pts.append((x + n.x * d, y + n.y * d, z + n.z * d))
    at = lambda b, i, j: b * (N + 1) * (H + 1) + i * (H + 1) + j
    for i in range(N):
        for j in range(H):
            faces.append((at(0, i, j), at(0, i + 1, j), at(0, i + 1, j + 1), at(0, i, j + 1)))
        faces.append((at(0, i, 0), at(1, i, 0), at(1, i + 1, 0), at(0, i + 1, 0)))
        faces.append((at(0, i, H), at(0, i + 1, H), at(1, i + 1, H), at(1, i, H)))
    for j in range(H):
        faces.append((at(0, 0, j), at(0, 0, j + 1), at(1, 0, j + 1), at(1, 0, j)))
        faces.append((at(0, N, j), at(1, N, j), at(1, N, j + 1), at(0, N, j + 1)))
    return pts, faces

def build_bike(bid):
    P = Spec(BIKES[bid]); M = vmats(P.color); p = M.body
    gold = mat("gold", srgb('#d4a53a'), 0.3, 0.8)
    fork = empty("fork", I(0, 0, P.hz))
    parts, fparts = [], []
    def rodI(a, b, r, m, front=False):
        o = rod("rod", I(*a), I(*b), r, m); (fparts if front else parts).append(o); return o
    def ball(sx, sy, sz, m, x, y, z, rx=0.0, front=False):
        o = sphere("ball", 1.0, I(x, y, z), m, 28, 18, scale=(sz, sx, sy)); o.rotation_euler = (0, rx, 0); smooth(o, 3)
        (fparts if front else parts).append(o); return o
    def bx(w, h, d, m, x, y, z, rx=0.0, front=False, bev=0.01):
        o = box("part", (d, w, h), I(x, y, z), m, bev, rot=(0, rx, 0)); (fparts if front else parts).append(o); return o
    def loft(st, m, n=28, e=2.4):
        bm = bmesh.new(); rings = []
        for z, t, b, hw in st:
            my, hh = (t + b) / 2, (t - b) / 2; ring = []
            for j in range(n):
                a = j / n * 2 * math.pi; ca, sa = math.cos(a), math.sin(a)
                x = math.copysign(abs(ca) ** (2 / e), ca) * hw; y = my + math.copysign(abs(sa) ** (2 / e), sa) * hh
                ring.append(bm.verts.new(I(x, y, z)))
            rings.append(ring)
        for A, B in zip(rings, rings[1:]):
            for j in range(n):
                k = (j + 1) % n; bm.faces.new((A[j], A[k], B[k], B[j]))
        bm.faces.new(rings[0]); bm.faces.new(list(reversed(rings[-1])))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = mesh_obj("loft", bm, m); smooth(o, 1.2); box_uv(o); parts.append(o); return o
    def wheel(z, r, tw, spokes, front):
        h = empty("wheelFSpin" if front else "wheelRSpin", I(0, r, z))
        loc = h.location; ws = []
        t = torus("tyre", r - tw, tw, M.tire, segs=48, rsegs=14, loc=loc); t.rotation_euler = (math.pi / 2, 0, 0); ws.append(t)
        rim = torus("rim", r - tw * 2, 0.018, M.rim, segs=40, rsegs=8, loc=loc); rim.rotation_euler = (math.pi / 2, 0, 0); ws.append(rim)
        ws.append(cyl("hub", 0.06, 0.16, loc, M.rim, 16, rot=(math.pi / 2, 0, 0)))
        rr = r - tw * 2
        if spokes:
            for k in range(spokes):
                an = k * 2 * math.pi / spokes; side = 0.05 if k % 2 else -0.05
                ws.append(rod("spoke", loc + Vector((0, side, 0)), loc + Vector((math.sin(an) * rr, 0, math.cos(an) * rr)), 0.005, M.rim, 5))
        else:
            for k in range(5):
                an = k * 2 * math.pi / 5
                ws.append(box("spoke", (0.035, 0.03, rr), loc + Vector((math.sin(an) * rr / 2, 0, math.cos(an) * rr / 2)), M.rim, 0.006, rot=(0, an, 0)))
        ws.append(cyl("disc", r * 0.5, 0.008, loc + Vector((0, 0.07, 0)), M.chrome, 32, rot=(math.pi / 2, 0, 0)))
        kids(h, ws); return h
    wr = wheel(P.rz, P.r, P.tw * (1.35 if bid == "strada" else 1), P.sp, False)
    wf = wheel(P.fz, P.rw, P.tw, P.sp, True)
    for x in (-0.085, 0.085): rodI((x, P.rw, P.fz), (x, P.hy, P.hz), 0.03, M.chrome if bid == "vandal" else gold if bid == "strada" else M.dark, True)
    bx(0.24, 0.04, 0.08, M.rim, 0, P.hy, P.hz, front=True)
    piv = (0, 0.46, -0.12)
    for x in (-0.11, 0.11): rodI((x, P.r, P.rz), (x, piv[1], piv[2]), 0.03, M.dark)
    rodI((0, P.hy - 0.04, P.hz - 0.04), (0, P.tank[3] - 0.08, -0.22), 0.035, M.dark)
    rodI((0, P.hy - 0.12, P.hz - 0.02), (0, 0.36, 0.08), 0.035, M.dark); rodI((0, 0.36, 0.08), piv, 0.035, M.dark)
    rodI((0, P.seat[3] - 0.05, -0.25), (0, P.seat[3] - 0.05, -0.62), 0.025, M.dark)
    for x in (-0.09, 0.09):
        rodI((x, P.seat[3] - 0.05, -0.55), (x, P.r + 0.12, P.rz + 0.05), 0.03, M.chrome if bid == "vandal" else M.dark)
        # the shock's spring
        a, b = I(x, P.seat[3] - 0.1, -0.53), I(x, P.r + 0.2, P.rz + 0.08)
        sp = torus("spring", 0.04, 0.007, mat("spring", srgb('#e0a020'), 0.4, 0.6), segs=24, rsegs=6, loc=(a + b) / 2)
        sp.rotation_mode = 'QUATERNION'; sp.rotation_quaternion = Vector((0, 0, 1)).rotation_difference((b - a).normalized()); sp.scale = (1, 1, 4); parts.append(sp)
    ew, eh, ed, ey, ez = P.eng
    bx(ew, eh, ed, M.dark, 0, ey, ez)
    for i in range(4): bx(ew + 0.04, 0.018, ed * 0.8, M.chrome if bid == "vandal" else M.trim, 0, ey + 0.04 + i * 0.06, ez + 0.02, bev=0.004)
    parts.append(cyl("crankcase", 0.08, ew + 0.06, I(0, ey - eh * 0.35, ez + ed * 0.25), M.chrome, 16, rot=(math.pi / 2, 0, 0)))
    tx, ty, tz, tyy, tzz = P.tank
    if bid != "strada":
        ball(tx, ty, tz, p, 0, tyy, tzz)
        parts.append(cyl("tankcap", 0.03, 0.02, I(0, tyy + ty - 0.005, tzz + 0.04), M.chrome, 16))
    sx, sy, sz, syy, szz = P.seat
    if bid != "strada": ball(sx, sy, sz, M.seat, 0, syy, szz)
    bw, by, bz = P.bar
    rodI((-bw, by, bz), (bw, by, bz), 0.02, M.chrome, True)
    for s in (-1, 1): rodI((s * bw * 0.75, by, bz), (s * bw, by, bz), 0.032, M.tire, True)
    if by > P.hy:
        for s in (-1, 1): rodI((s * 0.085, P.hy, P.hz), (s * 0.1, by, bz), 0.018, M.chrome, True)
    for s in (-1, 1):
        rodI((s * bw * 0.7, by + 0.03, bz), (s * bw * 0.8, by + 0.2, bz - 0.02), 0.008, M.chrome, True)
        ball(0.06, 0.04, 0.015, M.trim, s * bw * 0.82, by + 0.22, bz - 0.02, front=True)
        rodI((s * bw * 0.72, by + 0.01, bz + 0.02), (s * bw * 0.9, by - 0.01, bz + 0.1), 0.006, M.chrome, True)  # levers
    ex = None if bid == "strada" else ((0.16, 0.42, 0.1), (0.18, 0.7, -0.58)) if bid == "ridge" else ((0.16, 0.36, 0.15), (0.17, 0.42, -0.78)) if bid == "vandal" else ((0.15, 0.34, 0.12), (0.16, 0.4, -0.6))
    if ex:
        rodI(ex[0], ex[1], 0.045, M.chrome)
        a = Vector(ex[1]) + Vector((0, -0.02, 0.18)); b = Vector(ex[1]) + Vector((0, 0.03, -0.12))
        rodI(tuple(a), tuple(b), 0.06, M.dark if bid == "ridge" else M.chrome)
    if bid != "strada": bx(0.12, 0.04, 0.02, M.tail, 0, P.seat[3] + 0.02, -0.78)
    if bid != "strada":  # (the superbike has none)
        fen = torus("fender", P.rw + 0.03, 0.04, p if bid == "ridge" else M.dark, arc=math.pi * 0.55, segs=16, rsegs=6, loc=I(0, P.rw, P.fz), start=math.pi * 0.25)
        fen.rotation_euler = (math.pi / 2, 0, 0); fen.scale = (1, 1, 1.4); fparts.append(fen)
    if bid != "strada":
        rf = torus("rearfender", P.r + 0.035, 0.045, p if bid == "ridge" else M.dark, arc=math.pi * 0.62, segs=18, rsegs=6, loc=I(0, P.r, P.rz), start=math.pi * 0.45)
        rf.rotation_euler = (math.pi / 2, 0, 0); rf.scale = (1, 1, 1.5); parts.append(rf)
        bx(0.12, 0.16, 0.015, M.tire, 0, P.r * 0.55, P.rz - P.r - 0.05)
        bx(0.18, 0.1, 0.01, M.plate, 0, P.seat[3] - 0.15, -0.8, rx=0.3)
    if P.head in ("round", "cafe"):
        ball(0.11, 0.11, 0.09, M.chrome if bid == "vandal" else M.dark, 0, P.hy - 0.06, P.hz + 0.12, front=True)
        fparts.append(cyl("headlamp", 0.085, 0.02, I(0, P.hy - 0.06, P.hz + 0.205), M.head, 24, rot=(0, math.pi / 2, 0)))
        fparts.append(torus("headring", 0.088, 0.01, M.chrome, segs=24, rsegs=6, loc=I(0, P.hy - 0.06, P.hz + 0.21)))
        fparts[-1].rotation_euler = (0, math.pi / 2, 0)
    if bid == "vandal": bx(0.2, 0.1, 0.32, p, 0, P.seat[3] + 0.04, -0.56)
    if bid == "corsa": bx(0.18, 0.06, 0.36, p, 0, P.seat[3] - 0.01, -0.6); bx(0.08, 0.16, 0.26, p, 0.13, 0.66, -0.18)
    if bid == "ridge":
        bx(0.24, 0.24, 0.16, p, 0, P.hy + 0.02, P.hz + 0.08, -0.35, True); bx(0.15, 0.07, 0.02, M.head, 0, P.hy, P.hz + 0.17, -0.35, True)
        bx(0.32, 0.34, 0.015, M.glass, 0, P.hy + 0.3, P.hz + 0.04, -0.5, True)
        bx(0.22, 0.06, 0.4, p, 0, P.rw * 2 + 0.05, P.fz - 0.02, -0.2, True)
        for s in (-1, 1): bx(0.13, 0.28, 0.3, M.dark, s * 0.27, P.seat[3] - 0.3, -0.66, bev=0.02)
        bx(0.36, 0.04, 0.3, M.dark, 0, P.seat[3], -0.62); bx(0.34, 0.07, 0.5, M.dark, 0, 0.38, 0.06)
    if bid == "strada":
        loft(NOSE, p)
        for grow, out, m in ((0.015, 0.006, M.trim), (0.0, 0.013, M.head)):  # the headlight: a dark housing, the V in it
            bm = bmesh.new()
            vs = [bm.verts.new(I(*q)) for q in vee(grow, out)[0]]
            for f in vee(grow, out)[1]: bm.faces.new([vs[i] for i in f])
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            o = mesh_obj("vee", bm, m); smooth(o, 0.8); box_uv(o); parts.append(o)
        loft([[0.38, 0.97, 0.8, 0.13], [0.31, 1.05, 0.76, 0.185], [0.17, 1.1, 0.74, 0.2], [0.02, 1.08, 0.76, 0.19], [-0.08, 1.02, 0.8, 0.155], [-0.13, 0.98, 0.85, 0.1]], p)
        loft([[0.5, 0.66, 0.5, 0.15], [0.45, 0.79, 0.4, 0.205], [0.32, 0.82, 0.35, 0.215], [0.16, 0.8, 0.35, 0.21], [0.04, 0.74, 0.41, 0.19], [-0.03, 0.66, 0.49, 0.12]], p)
        loft([[0.3, 0.36, 0.3, 0.06], [0.24, 0.37, 0.22, 0.13], [0.08, 0.38, 0.19, 0.14], [-0.08, 0.4, 0.23, 0.12], [-0.14, 0.42, 0.3, 0.05]], M.trim)
        loft([[-0.08, 0.99, 0.9, 0.08], [-0.14, 0.995, 0.9, 0.12], [-0.36, 1.0, 0.9, 0.125], [-0.46, 1.03, 0.92, 0.1], [-0.5, 1.04, 0.95, 0.05]], M.seat)
        loft([[-0.38, 0.99, 0.8, 0.06], [-0.46, 1.01, 0.74, 0.12], [-0.62, 1.03, 0.74, 0.115], [-0.8, 1.07, 0.86, 0.085], [-0.93, 1.09, 0.98, 0.045], [-0.97, 1.08, 1.03, 0.01]], p)
        loft([[-0.2, 0.84, 0.6, 0.08], [-0.28, 0.86, 0.52, 0.11], [-0.46, 0.82, 0.56, 0.115], [-0.58, 0.8, 0.66, 0.09], [-0.64, 0.8, 0.74, 0.04]], M.trim)
        loft([[-0.52, 1.02, 0.99, 0.04], [-0.56, 1.035, 1.0, 0.08], [-0.74, 1.065, 1.03, 0.075], [-0.78, 1.065, 1.04, 0.03]], M.seat)
        loft([[0.6, 1.0, 0.985, 0.17], [0.52, 1.06, 1.045, 0.16], [0.44, 1.12, 1.105, 0.13], [0.4, 1.14, 1.125, 0.08]], M.glass, 20, 2.2)
        loft([[-0.02, 0.9, 0.6, 0.1], [-0.08, 0.92, 0.54, 0.13], [-0.24, 0.9, 0.56, 0.13], [-0.36, 0.86, 0.62, 0.11], [-0.42, 0.84, 0.7, 0.06]], p)
        for s in (-1, 1):
            rodI((s * 0.1, 0.66, -0.22), (s * 0.17, 0.58, -0.4), 0.018, M.dark); rodI((s * 0.17, 0.58, -0.4), (s * 0.24, 0.58, -0.4), 0.014, M.rim)
            rodI((s * 0.18, 0.99, 0.5), (s * 0.27, 1.04, 0.48), 0.008, M.trim); ball(0.05, 0.028, 0.012, M.trim, s * 0.29, 1.04, 0.48)
        bx(0.11, 0.04, 0.025, M.tail, 0, 1.055, -0.962, -0.5)
        rodI((0.1, 0.3, 0.12), (0.13, 0.36, -0.22), 0.04, M.chrome); rodI((0.13, 0.36, -0.22), (0.15, 0.42, -0.5), 0.07, M.dark)
    # footpegs and the side stand
    for s in (-1, 1):
        rodI((s * 0.12, 0.42, -0.02), (s * 0.2, 0.42, -0.02), 0.012, M.trim)
        rodI((s * 0.12, 0.5, -0.4), (s * 0.22, 0.5, -0.4), 0.012, M.trim)
    stand = empty("sidestand", I(-0.13, 0.3, -0.1))
    st = rod("stand", I(-0.13, 0.3, -0.1), I(-0.3, 0.02, -0.18), 0.012, M.dark)
    kids(stand, [st])
    kids(fork, fparts + [wf])
    clip("Ride", [(wr, "rotation_euler", [(1, (0, 0, 0)), (25, (0, 2 * math.pi, 0))]), (wf, "rotation_euler", [(1, (0, 0, 0)), (25, (0, 2 * math.pi, 0))])], 'LINEAR')
    clip("Steer", [(fork, "rotation_euler", [(1, (0, 0, 0)), (20, (0, 0, 0.5)), (50, (0, 0, -0.5)), (70, (0, 0, 0))])])
    clip("Stand", [(stand, "rotation_euler", [(1, (0, 1.35, 0)), (16, (0, 0, 0)), (50, (0, 0, 0)), (66, (0, 1.35, 0))])])
    export(f"bike_{bid}")

def bikes(ids=None):
    for b in BIKES:
        if ids and b not in ids: continue
        reset(); build_bike(b)

# ---------------------------------------------------------------- the city bus (11 m, two doors, rows of seats inside)
def bus():
    reset()
    red = mat("busred", srgb('#c8102e'), 0.35, 0.3); blue = mat("busblue", srgb('#1f3f9a'), 0.35, 0.3)
    M = vmats('#c8102e'); L, W, H = 11.0, 2.5, 3.3; L2 = L / 2; hw = W / 2
    fl = 0.42  # low floor
    objs = []
    # floor, roof, ends, side panels below and above the windows (hollow), window pillars
    objs.append(gbox("busfloor", L - 0.1, 0.1, W - 0.1, 0, fl - 0.05, 0, M.carpet))
    objs.append(gbox("busunder", L - 0.2, fl - 0.3, W - 0.06, 0, (fl + 0.3) / 2 - 0.05, 0, M.dark))
    objs.append(gbox("busroof", L, 0.12, W, 0, H - 0.06, 0, blue, 0.04))
    objs.append(gbox("busceiling", L - 0.2, 0.02, W - 0.12, 0, H - 0.13, 0, mat("ceiling", srgb('#e8e6df'), 0.8)))
    win_lo, win_hi = 1.35, 2.75
    doors_x = [(L2 - 0.95, 1.2), (0.2, 1.2)]  # (centre, width) of the front and middle doors (right side, +z)
    for s in (-1, 1):
        z = s * (hw - 0.03)
        cuts = [(-L2, L2)] if s < 0 else [(-L2, doors_x[1][0] - 0.6), (doors_x[1][0] + 0.6, doors_x[0][0] - 0.6), (doors_x[0][0] + 0.6, L2)]
        for a, b in cuts:
            if b - a < 0.05: continue
            objs.append(gbox("lowside", b - a, win_lo - 0.3, 0.06, (a + b) / 2, (win_lo + 0.3) / 2, z, red, 0.01))
            objs.append(gbox("skirt", b - a, 0.25, 0.07, (a + b) / 2, 0.42, z, blue, 0.01))
        objs.append(gbox("topside", L, H - 0.12 - win_hi, 0.06, 0, (H - 0.12 + win_hi) / 2, z, red, 0.01))
        x = -L2 + 0.05; k = 0
        while x < L2 - 0.6:
            inside_door = s > 0 and any(abs(x - dx) < w / 2 + 0.05 for dx, w in doors_x)
            if not inside_door:
                objs.append(gbox("pillar", 0.08, win_hi - win_lo, 0.07, x, (win_hi + win_lo) / 2, z, M.trim))
            x += 1.15
        objs.append(gbox("busglass", L - 1.2, win_hi - win_lo, 0.02, -0.6, (win_hi + win_lo) / 2, z, M.glass))
        # sign band under the roof
        objs.append(gbox("signband", 6.4, 0.32, 0.01, 0.2, H - 0.32, s * (hw + 0.002), mat("signband", srgb('#101418'), 0.3, emit=srgb('#ffb000'), estr=0.25)))
    # front: windscreen, dashboard, driver seat, wheel; back: engine cover with window
    objs.append(gbox("frontlow", 0.08, 1.0, W, L2 - 0.04, 0.85, 0, red, 0.02))
    objs.append(gbox("windscreen", 0.04, 1.75, W - 0.16, L2 - 0.02, 2.25, 0, M.glass))
    objs.append(gbox("destination", 0.03, 0.26, 1.6, L2 - 0.0, 3.05, 0, mat("dest", srgb('#101418'), 0.3, emit=srgb('#ffb000'), estr=0.6)))
    objs.append(gbox("busdash", 0.5, 0.4, W - 0.2, L2 - 0.3, 1.1, 0, M.trim, 0.04))
    objs.append(gbox("back", 0.08, H - 0.14, W, -L2 + 0.04, (H - 0.14) / 2 + 0.02, 0, red, 0.02))
    objs.append(gbox("backglass", 0.03, 0.7, W - 0.4, -L2 - 0.005, 2.3, 0, M.glass))
    for s in (-1, 1):
        objs.append(gbox("headlamp", 0.03, 0.18, 0.4, L2 + 0.01, 0.75, s * 0.85, M.head, 0.01))
        objs.append(gbox("taillamp", 0.03, 0.3, 0.2, -L2 - 0.01, 0.95, s * 0.95, M.tail, 0.01))
    objs.append(gbox("bumperF", 0.12, 0.25, W, L2 + 0.02, 0.4, 0, M.trim, 0.03))
    objs.append(gbox("bumperR", 0.12, 0.25, W, -L2 - 0.02, 0.4, 0, M.trim, 0.03))
    seatM = mat("busseat", (1, 1, 1), 0.85, image=fabric_tex(srgb('#2a4a8a'), "busfab"))
    # driver
    objs.append(gbox("driverseat", 0.5, 0.12, 0.5, L2 - 1.0, fl + 0.45, -0.7, M.seat, 0.04))
    objs.append(gbox("driverback", 0.12, 0.7, 0.5, L2 - 1.28, fl + 0.85, -0.7, M.seat, 0.04, rz=0.12))
    tilt = empty("steerTilt", G(L2 - 0.6, 1.25, -0.7)); tilt.rotation_euler = (0, -0.9, 0)
    turn = empty("steeringWheel", tilt.location); parent(turn, tilt)
    rw = torus("swrim", 0.24, 0.022, M.trim, segs=36, rsegs=8, loc=tilt.location); rw.rotation_euler = (0, math.pi / 2 - 0.9, 0)
    kids(turn, [rw, box("swspoke", (0.02, 0.46, 0.03), tilt.location, M.trim, rot=(0, -0.9, 0))])
    # passenger rows (two a side, an aisle between) and grab poles
    x = L2 - 2.4
    while x > -L2 + 0.8:
        if not (abs(x - doors_x[1][0]) < 0.9):
            for s in (-1, 1):
                if s > 0 and abs(x - doors_x[1][0]) < 1.1: continue
                zc = s * 0.72
                objs.append(gbox("seat", 0.44, 0.1, 0.84, x, fl + 0.42, zc, seatM, 0.03))
                objs.append(gbox("seatback", 0.08, 0.6, 0.84, x - 0.24, fl + 0.75, zc, seatM, 0.03, rz=0.1))
                objs.append(gbox("seatleg", 0.3, 0.37, 0.06, x, fl + 0.18, zc - s * 0.3, M.chrome))
        x -= 0.82
    for xx in (L2 - 1.6, doors_x[1][0] - 0.8, doors_x[1][0] + 0.8, -2.5):
        for s in (-1, 1): objs.append(cyl("pole", 0.018, H - fl - 0.15, G(xx, (H + fl) / 2 - 0.07, s * 0.32), mat("pole", srgb('#e9b417'), 0.3, 0.4), 12))
    for s in (-1, 1): objs.append(cyl("rail", 0.016, L - 1.4, G(-0.4, H - 0.35, s * 0.32), M.chrome, 10, rot=(0, math.pi / 2, 0)))
    # doors: two folding leaves each, on the right side
    door_leaves = []
    for dx, w in doors_x:
        for k, sgn in enumerate((-1, 1)):
            hx = dx + sgn * w / 2
            piv = empty("busdoor", G(hx, 0, hw - 0.04))
            lw = w / 2 - 0.02
            leaf = [gbox("leaf", lw, win_hi - 0.45, 0.04, hx - sgn * lw / 2, (win_hi + 0.45) / 2 + 0.05, hw - 0.04, M.trim, 0.01),
                    gbox("leafglass", lw - 0.1, win_hi - 0.7, 0.045, hx - sgn * lw / 2, (win_hi + 0.45) / 2 + 0.1, hw - 0.04, M.glass)]
            kids(piv, leaf); door_leaves.append((piv, sgn))
    # mirrors
    for s in (-1, 1):
        objs.append(rod("mirrorarm", G(L2 - 0.1, 2.6, s * hw), G(L2 + 0.25, 2.6, s * (hw + 0.25)), 0.015, M.trim))
        objs.append(gbox("mirror", 0.06, 0.4, 0.2, L2 + 0.27, 2.35, s * (hw + 0.27), M.trim, 0.02))
    wheels = []
    for x in (3.6, -3.4):
        for s in (-1, 1):
            st, sp = wheel_set(f"wheel{'F' if x > 0 else 'R'}{'R' if s > 0 else 'L'}", None, M, 0, s, 0.5, 0.3)
            st.location = G(x, 0.5, s * (hw - 0.18)); wheels.append((st, sp, x > 0))
    clip("Doors", [(p, "rotation_euler", [(1, (0, 0, 0)), (18, (0, 0, sgn * 1.45)), (70, (0, 0, sgn * 1.45)), (88, (0, 0, 0))]) for p, sgn in door_leaves])
    clip("Drive", [(sp, "rotation_euler", [(1, (0, 0, 0)), (41, (0, 2 * math.pi, 0))]) for st, sp, f in wheels], 'LINEAR')
    export("bus")

# ---------------------------------------------------------------- the box truck (cab with an inside, a cargo box with rear doors)
def truck():
    reset()
    M = vmats('#d7dde3'); cab = M.body; cargoM = mat("cargo", srgb('#f2f2ee'), 0.5)
    hw = 1.15
    objs = []
    # chassis
    objs.append(gbox("chassis", 8.4, 0.3, 1.0, 0.3, 0.6, 0, M.dark))
    # cab: hollow (floor, back wall, roof, front, windscreen), two doors, seats, dash, wheel
    cx0, cx1, cfl, croof = 2.3, 4.3, 1.0, 2.6
    xb_, xf_ = 2.62, 3.85
    objs.append(gbox("cabfloor", cx1 - cx0, 0.08, 2.2, (cx0 + cx1) / 2, cfl, 0, M.carpet))
    objs.append(gbox("cabback", 0.08, croof + 0.05 - 0.72, 2.38, cx0 + 0.04, (croof + 0.05 + 0.72) / 2, 0, cab, 0.02))
    # The cab's front is closed all round: the roof runs out to the windscreen's top, the nose's top meets its
    # bottom, the A-pillars and a header frame it, so nothing of the cab is open to the outside but through glass.
    WB, WT = (cx1 - 0.04, 1.5), (cx1 - 0.16, 2.52)   # the windscreen's bottom and top (side profile), raked back
    objs.append(prism("cabroof", [(cx0, 2.52), (WT[0] + 0.06, 2.52), (WT[0] + 0.1, croof + 0.05), (cx0, croof + 0.05)], -1.19, 1.19, cab, 0.03))
    objs.append(prism("cabnose", [(4.09, 0.72), (cx1, 0.72), (cx1, WB[1]), (3.82, WB[1]), (3.82, 1.12), (4.09, 1.12)], -1.19, 1.19, cab, 0.04))
    wg = [(WB[0] - 0.035, WB[1]), (WB[0], WB[1]), (WT[0], WT[1]), (WT[0] - 0.035, WT[1])]
    objs.append(prism("windscreen", wg, -1.03, 1.03, M.glass))
    pil = [(WB[0] - 0.09, WB[1]), (WB[0] + 0.01, WB[1]), (WT[0] + 0.01, WT[1]), (WT[0] - 0.09, WT[1])]
    for s in (-1, 1):
        objs.append(prism("apillar", pil, *sorted((s * 1.02, s * 1.19)), cab, 0.01))
        # (over the door: the strip between the door's top and the roof)
        objs.append(gbox("doorheader", xf_ - xb_ + 0.02, 0.1, 0.045, (xb_ + xf_) / 2, 2.52, s * (hw + 0.0245), cab))
        objs.append(prism("doorcorner", [(xf_ - 0.11, 2.5), (xf_, 2.37), (xf_, 2.5)], *sorted((s * (hw + 0.002), s * (hw + 0.047))), cab))
    objs.append(prism("header", [(WT[0] - 0.09, WT[1] - 0.04), (WT[0] + 0.02, WT[1] - 0.04), (WT[0] + 0.06, 2.53), (WT[0] - 0.09, 2.53)], -1.19, 1.19, cab, 0.01))
    objs.append(gbox("cowl", 0.14, 0.03, 2.2, WB[0] - 0.05, WB[1] + 0.012, 0, M.trim))
    objs.append(gbox("grille", 0.04, 0.4, 1.4, cx1 + 0.01, 0.95, 0, M.chrome, 0.01))
    objs.append(gbox("bumper", 0.12, 0.3, 2.3, cx1 + 0.06, 0.6, 0, M.chrome, 0.03))
    objs.append(gbox("dash", 0.4, 0.35, 2.1, cx1 - 0.35, 1.45, 0, M.trim, 0.03))
    for s in (-1, 1):
        objs.append(gbox("headlamp", 0.03, 0.18, 0.3, cx1 + 0.02, 1.0, s * 0.85, M.head, 0.01))
        objs.append(gbox("seat", 0.5, 0.12, 0.5, cx0 + 0.7, cfl + 0.45, s * 0.55, M.seat, 0.04))
        objs.append(gbox("seatback", 0.12, 0.7, 0.5, cx0 + 0.42, cfl + 0.85, s * 0.55, M.seat, 0.04, rz=0.12))
    tilt = empty("steerTilt", G(cx1 - 0.65, 1.6, -0.55)); tilt.rotation_euler = (0, -0.7, 0)
    turn = empty("steeringWheel", tilt.location); parent(turn, tilt)
    rw = torus("swrim", 0.22, 0.022, M.trim, segs=36, rsegs=8, loc=tilt.location); rw.rotation_euler = (0, math.pi / 2 - 0.7, 0)
    kids(turn, [rw, box("swspoke", (0.02, 0.42, 0.03), tilt.location, M.trim, rot=(0, -0.7, 0))])
    cab_doors = []
    # Cab doors: behind the front wheel, their bottom cut round the wheel arch, a window with a frame, hinged at the front.
    WX, AR = 3.4, 0.62; xb, xf, yb, yt = 2.62, 3.85, 0.72, 2.5
    def arch_y(x): return 0.48 + math.sqrt(max(0.0, AR * AR - (x - WX) ** 2))
    xa = WX - math.sqrt(AR * AR - (yb - 0.48) ** 2)
    prof = [(xb, yt), (xb, yb), (xa, yb)] + [(xa + (xf - xa) * i / 14, arch_y(xa + (xf - xa) * i / 14)) for i in range(1, 15)] + [(xf, yt - 0.12), (xf - 0.1, yt)]
    wy0, wy1 = 1.72, 2.4; wb_, wf0, wf1 = xb + 0.12, xf - 0.12, xf - 0.2
    for s in (-1, 1):
        z0 = s * hw; zo = s * (hw + 0.05)
        piv = empty("cabdoor", G(xf, 0, s * hw))
        skin_lo = [(xb, wy0), (xb, yb), (xa, yb)] + [(xa + (xf - xa) * i / 14, arch_y(xa + (xf - xa) * i / 14)) for i in range(1, 15)] + [(xf, wy0)]
        zz = sorted((s * (hw + 0.004), zo))
        parts = [prism("doorskin", skin_lo, zz[0], zz[1], cab, 0.012),
                 prism("doorframe", [(xb, wy0 - 0.01), (wb_, wy0 - 0.01), (wb_, wy1), (wf1, wy1), (wf0, wy0 - 0.01), (xf, wy0 - 0.01), (xf, yt - 0.12), (xf - 0.1, yt), (xb, yt)], zz[0], zz[1], cab, 0.01),
                 prism("doorglass", [(wb_ - 0.01, wy0 - 0.005), (wb_ - 0.01, wy1 + 0.01), (wf1 + 0.01, wy1 + 0.01), (wf0 + 0.01, wy0 - 0.005)], *sorted((s * (hw + 0.02), s * (hw + 0.03))), M.glass),
                 prism("doorcard", [(xb + 0.06, wy0 - 0.03), (xb + 0.06, yb + 0.08), (xa, yb + 0.08)] + [(x, y + 0.08) for x, y in skin_lo[3:-1] if y + 0.08 < wy0 - 0.03] + [(xf - 0.06, wy0 - 0.03)], *sorted((s * (hw - 0.02), s * (hw - 0.002))), M.cabin),
                 gbox("beltstrip", wf0 - wb_ + 0.05, 0.03, 0.02, (wf0 + wb_) / 2, wy0 - 0.02, s * (hw + 0.058), M.trim),
                 gbox("handle", 0.2, 0.04, 0.03, xb + 0.22, wy0 - 0.2, s * (hw + 0.07), M.chrome, 0.01),
                 gbox("keyhole", 0.03, 0.03, 0.01, xb + 0.38, wy0 - 0.2, s * (hw + 0.058), M.chrome),
                 rod("mirrorarm", G(xf - 0.05, wy0 + 0.05, s * (hw + 0.05)), G(xf - 0.12, wy0 + 0.1, s * (hw + 0.26)), 0.015, M.trim),
                 rod("mirrorarm", G(xf - 0.05, yt - 0.2, s * (hw + 0.05)), G(xf - 0.12, wy0 + 0.6, s * (hw + 0.26)), 0.015, M.trim),
                 gbox("mirror", 0.06, 0.42, 0.18, xf - 0.12, wy0 + 0.35, s * (hw + 0.3), M.trim, 0.02),
                 gbox("mirrorglass", 0.005, 0.38, 0.14, xf - 0.155, wy0 + 0.35, s * (hw + 0.3), M.chrome)]
        kids(piv, parts); cab_doors.append((piv, s))
        # the cab's side behind the door and in front of it (round the arch), the wheel's fender, a step behind the wheel
        objs.append(prism("cabside", [(cx0, yt + 0.05), (cx0, 0.75), (xb - 0.006, 0.75), (xb - 0.006, yt + 0.05)], *sorted((s * (hw + 0.004), s * (hw + 0.045))), cab, 0.01))
        fx = [xf + 0.006 + (cx1 - xf - 0.006) * i / 6 for i in range(7)]
        objs.append(prism("cabside", [(xf + 0.006, yt - 0.12), (xf + 0.006, arch_y(xf + 0.006))] + [(x, arch_y(x) if x < WX + AR else 1.0) for x in fx[1:]] + [(WB[0] + 0.01, WB[1]), (WT[0] + 0.01, WT[1]), (xf + 0.006, 2.53)], *sorted((s * (hw + 0.004), s * (hw + 0.045))), cab, 0.01))
        outer = [(WX + (AR + 0.06) * math.cos(a), 0.48 + (AR + 0.06) * math.sin(a)) for a in [math.pi * i / 20 for i in range(21)]]
        inner = [(WX + AR * math.cos(a), 0.48 + AR * math.sin(a)) for a in [math.pi * i / 20 for i in reversed(range(21))]]
        objs.append(prism("fender", outer + inner, *sorted((s * (hw - 0.35), s * (hw + 0.07))), M.dark, 0.01))
        objs.append(gbox("step", 0.34, 0.04, 0.22, xb + 0.12, 0.45, s * (hw + 0.02), M.chrome))
        objs.append(gbox("stepbracket", 0.04, 0.3, 0.04, xb + 0.12, 0.6, s * (hw - 0.05), M.dark))
    # cargo box: floor, walls, roof (hollow), two rear doors
    bx0, bx1, bfl, btop = -4.1, 2.1, 1.0, 3.45
    objs.append(gbox("boxfloor", bx1 - bx0, 0.08, 2.4, (bx0 + bx1) / 2, bfl, 0, mat("plank", (1, 1, 1), 0.8, image=wood_tex(srgb('#5b4632'), srgb('#7d6246'), "plank"))))
    objs.append(gbox("boxfront", 0.06, btop - bfl, 2.45, bx1 - 0.03, (btop + bfl) / 2, 0, cargoM, 0.02))
    objs.append(gbox("boxroof", bx1 - bx0, 0.06, 2.45, (bx0 + bx1) / 2, btop, 0, cargoM, 0.02))
    for s in (-1, 1):
        objs.append(gbox("boxwall", bx1 - bx0, btop - bfl, 0.05, (bx0 + bx1) / 2, (btop + bfl) / 2, s * 1.2, cargoM, 0.01))
        for k in range(7): objs.append(gbox("rib", 0.05, btop - bfl - 0.1, 0.02, bx0 + 0.3 + k * 0.9, (btop + bfl) / 2, s * 1.235, M.rim))
        objs.append(gbox("taillamp", 0.03, 0.2, 0.15, bx0 - 0.02, 0.85, s * 1.0, M.tail, 0.01))
    objs.append(gbox("rearframe", 0.08, 0.1, 2.45, bx0 + 0.04, bfl, 0, M.rim))
    objs.append(gbox("underride", 0.1, 0.12, 2.0, bx0 - 0.05, 0.5, 0, M.dark))
    rear = []
    for s in (-1, 1):
        piv = empty("cargodoor", G(bx0, 0, s * 1.22))
        parts = [gbox("cargoleaf", 0.04, btop - bfl - 0.06, 1.2, bx0 - 0.02, (btop + bfl) / 2, s * 0.62, cargoM, 0.01),
                 rod("lockbar", G(bx0 - 0.05, bfl + 0.1, s * 0.15), G(bx0 - 0.05, btop - 0.1, s * 0.15), 0.015, M.rim)]
        kids(piv, parts); rear.append((piv, s))
    # boxes inside the cargo hold
    cardboard = mat("cardboard", srgb('#b9925e'), 0.9)
    rnd = random.Random(4)
    for k in range(8):
        w = rnd.uniform(0.4, 0.7)
        objs.append(gbox("parcel", w, w * 0.8, w, rnd.uniform(-1.5, 1.6), bfl + 0.04 + w * 0.4, rnd.uniform(-0.8, 0.8), cardboard, 0.01, ry=rnd.uniform(-0.2, 0.2)))
    wheels = []
    for x in (3.4, -2.2, -3.4):
        for s in (-1, 1):
            st, sp = wheel_set(f"wheel{'F' if x > 0 else 'R'}", None, M, 0, s, 0.48, 0.3)
            st.location = G(x, 0.48, s * 1.0); wheels.append((st, sp, x > 0))
    clip("Doors", [(p, "rotation_euler", [(1, (0, 0, 0)), (22, (0, 0, s * 1.1)), (66, (0, 0, s * 1.1)), (90, (0, 0, 0))]) for p, s in cab_doors])
    clip("Cargo doors", [(p, "rotation_euler", [(1, (0, 0, 0)), (30, (0, 0, s * 2.6)), (80, (0, 0, s * 2.6)), (110, (0, 0, 0))]) for p, s in rear])
    clip("Drive", [(sp, "rotation_euler", [(1, (0, 0, 0)), (41, (0, 2 * math.pi, 0))]) for st, sp, f in wheels], 'LINEAR')
    clip("Steer", [(st, "rotation_euler", [(1, (0, 0, 0)), (20, (0, 0, 0.5)), (50, (0, 0, -0.5)), (70, (0, 0, 0))]) for st, sp, f in wheels if f] +
         [(turn, "rotation_euler", [(1, (0, 0, 0)), (20, (-2.6, 0, 0)), (50, (2.6, 0, 0)), (70, (0, 0, 0))])])
    export("truck")

if __name__ == "__main__":
    args = sys.argv[sys.argv.index('--') + 2:]
    todo = args or ["cars", "taxi", "bikes", "bus", "truck"]
    for name in todo:
        try:
            if name.startswith("car_"): cars([name[4:]])
            elif name.startswith("bike_"): bikes([name[5:]])
            else: globals()[name]()
        except Exception:
            import traceback; traceback.print_exc(); print("FAILED", name)
