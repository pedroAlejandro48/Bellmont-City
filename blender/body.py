"""Bellmont City characters: a man's and a woman's body (one skinned mesh each on the game's own rig, with helper
joints at the hips, knees, shoulders, elbows and the biceps), plus their rigid parts — head with a face, hands,
feet — that ride the rig's head, forearm and ankle joints.

Everything is sculpted as a signed-distance field (round cones along the limbs, ellipsoids for muscles, a lofted
trunk), meshed with marching cubes and remeshed to clean quads. Limbs are sculpted spread out (arms 50°, legs 8°),
weighted there, then un-posed to the rig's rest pose by inverting the blended bone transforms, so the armpits and
the crotch are clean surfaces. Coordinates below are the game's (y up, the character faces +z, L = +x)."""
from props import *
from skimage.measure import marching_cubes

ARM_A = math.radians(28); LEG_A = math.radians(14)
SH_Y = 1.5; HIP_Y = 0.95; UPPER = 0.3; THIGH = 0.46; SHIN = 0.46

# ---------------------------------------------------------------- distance functions (numpy, game coords)
def smin(a, b, k):
    if k <= 0: return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25

def smax(a, b, k):
    return -smin(-a, -b, k)

def ellipsoid(P, c, r):
    q = (P - np.asarray(c, np.float32)) / np.asarray(r, np.float32)
    k0 = np.linalg.norm(q, axis=-1); k1 = np.linalg.norm(q / np.asarray(r, np.float32), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)

def rcone(P, a, b, ra, rb):
    a = np.asarray(a, np.float32); b = np.asarray(b, np.float32); ba = b - a
    pa = P - a
    h = np.clip((pa @ ba) / (ba @ ba), 0, 1)
    return np.linalg.norm(pa - h[..., None] * ba, axis=-1) - (ra + (rb - ra) * h)

def chain(P, pts, k=0.02):
    """Round cones through [(point, radius), ...], smoothly joined."""
    d = None
    for (a, ra), (b, rb) in zip(pts, pts[1:]):
        e = rcone(P, a, b, ra, rb); d = e if d is None else smin(d, e, k)
    return d

class Limb:
    """A limb's frame in the sculpting pose: u down the limb, v forward (+z), w outward."""
    def __init__(self, pivot, side, angle, rest_in=0.0):
        a = side * angle - side * rest_in
        self.p = np.array(pivot, np.float32)
        self.d = np.array([math.sin(a), -math.cos(a), 0], np.float32)
        self.w = (side * np.cross([0, 0, 1], self.d)).astype(np.float32)
        self.v = np.array([0, 0, 1], np.float32); self.side = side
    def at(self, u, v=0, w=0):
        return self.p + u * self.d + v * self.v + w * self.w
    def local(self, P):
        q = P - self.p
        return q @ self.d, q @ self.v, q @ self.w

def muscle(P, L, u, v, w, ru, rv, rw):
    q = P - L.at(u, v, w)
    x = np.stack([q @ L.d, q @ L.v, q @ L.w], -1)
    return ellipsoid(x, (0, 0, 0), (ru, rv, rw))

# ---------------------------------------------------------------- the two bodies
SPEC = {
    "m": dict(armX=0.2, hipX=0.065, inward=0.0, s=1.0,
              torso=[  # y, half-width, half-depth, depth offset
                  (0.84, 0.066, 0.055, -0.010), (0.88, 0.132, 0.092, -0.012), (0.95, 0.150, 0.098, -0.016),
                  (1.02, 0.140, 0.094, -0.006), (1.09, 0.128, 0.090, 0.000), (1.17, 0.136, 0.093, 0.004),
                  (1.25, 0.152, 0.101, 0.005), (1.33, 0.166, 0.105, 0.003), (1.41, 0.168, 0.099, -0.004),
                  (1.47, 0.146, 0.086, -0.011), (1.515, 0.100, 0.068, -0.014), (1.55, 0.062, 0.052, -0.014)],
              neck=(0.062, 0.056), arm=[0.058, 0.050, 0.045, 0.041, 0.045, 0.037, 0.028],
              leg=[0.088, 0.090, 0.077, 0.056, 0.050, 0.051, 0.057, 0.044, 0.033, 0.034]),
    "f": dict(armX=0.185, hipX=0.05, inward=0.05, s=0.9,
              torso=[
                  (0.84, 0.075, 0.058, -0.014), (0.88, 0.15, 0.100, -0.024), (0.95, 0.176, 0.108, -0.032),
                  (1.02, 0.155, 0.095, -0.014), (1.10, 0.104, 0.075, 0.000), (1.18, 0.110, 0.079, 0.004),
                  (1.26, 0.124, 0.084, 0.004), (1.34, 0.132, 0.087, 0.000), (1.42, 0.130, 0.083, -0.006),
                  (1.48, 0.112, 0.071, -0.012), (1.52, 0.075, 0.056, -0.014), (1.55, 0.048, 0.043, -0.014)],
              neck=(0.050, 0.045), arm=[0.050, 0.043, 0.038, 0.034, 0.038, 0.031, 0.024],
              leg=[0.104, 0.106, 0.088, 0.057, 0.048, 0.049, 0.053, 0.041, 0.031, 0.032]),
}

def torso_field(P, prof):
    ys = np.array([t[0] for t in prof], np.float32)
    y = P[..., 1]; yc = np.clip(y, ys[0], ys[-1])
    a = np.interp(yc, ys, [t[1] for t in prof]); b = np.interp(yc, ys, [t[2] for t in prof]); c = np.interp(yc, ys, [t[3] for t in prof])
    x = P[..., 0]; z = P[..., 2] - c
    r = np.sqrt((x / a) ** 2 + (z / b) ** 2)
    lat = (r - 1) * np.minimum(a, b) * 0.5 + (r - 1) * np.sqrt(a * b) * 0.5
    dy = np.abs(y - yc)
    return np.where(dy > 0, np.sqrt(np.maximum(lat, 0) ** 2 + dy ** 2) + np.minimum(lat, 0), lat)

def limbs(g):
    sp = SPEC[g]
    arms = [Limb((s * sp["armX"], SH_Y, 0), s, ARM_A) for s in (1, -1)]
    legs = [Limb((s * sp["hipX"], HIP_Y, 0), s, LEG_A, sp["inward"]) for s in (1, -1)]
    return arms, legs

def trunk_field(P, g):
    sp = SPEC[g]; f = g == "f"
    d = torso_field(P, sp["torso"])
    # Chest / bust, belly, back.
    if f:
        for s in (1, -1):
            d = smin(d, ellipsoid(P, (s * 0.064, 1.31, 0.056), (0.07, 0.07, 0.074)), 0.02)  # bust
        d = smin(d, ellipsoid(P, (0, 1.0, 0.03), (0.105, 0.07, 0.06)), 0.03)  # lower belly
    else:
        for s in (1, -1):
            d = smin(d, ellipsoid(P, (s * 0.072, 1.37, 0.054), (0.088, 0.058, 0.046)), 0.025)  # pecs
            d = smin(d, ellipsoid(P, (s * 0.105, 1.29, -0.035), (0.062, 0.13, 0.062)), 0.04)  # lats
            d = smin(d, ellipsoid(P, (s * 0.118, 1.0, -0.002), (0.04, 0.075, 0.07)), 0.03)  # obliques
        d = smin(d, ellipsoid(P, (0, 1.13, 0.045), (0.085, 0.12, 0.05)), 0.03)  # abdomen
    # Glutes and hips.
    for s in (1, -1):
        d = smin(d, ellipsoid(P, (s * 0.066, 0.91, -0.066), (0.095, 0.1, 0.08) if f else (0.072, 0.08, 0.058)), 0.04)
        if f: d = smin(d, ellipsoid(P, (s * 0.126, 0.92, -0.012), (0.05, 0.095, 0.08)), 0.05)
    # Shoulder girdle and trapezius.
    for s in (1, -1):
        d = smin(d, rcone(P, (s * 0.03, 1.565, -0.03), (s * (sp["armX"] - 0.04), 1.505, -0.012), 0.047 if not f else 0.038, 0.04 if not f else 0.032), 0.05)
        d = smin(d, rcone(P, (s * 0.02, 1.475, 0.03), (s * (sp["armX"] - 0.035), 1.505, 0.005), 0.026, 0.034), 0.03)  # collarbone line
    # Neck.
    n0, n1 = sp["neck"]
    d = smin(d, rcone(P, (0, 1.47, -0.012), (0, 1.71, -0.004), n0, n1), 0.03)
    return d

def arm_field(P, L, g):
    sp = SPEC[g]; s_ = sp["s"]; ar = sp["arm"]
    us = [0.0, 0.10, 0.20, 0.30, 0.36, 0.44, 0.515]
    a = chain(P, [(L.at(u), r) for u, r in zip(us, ar)], 0.004)
    a = smin(a, muscle(P, L, 0.075, 0.0, 0.008, 0.085 * s_, 0.056 * s_, 0.05 * s_), 0.025)  # deltoid
    a = smin(a, muscle(P, L, 0.155, 0.006, 0.004, 0.085, 0.032 * s_, 0.034 * s_), 0.02)  # biceps
    a = smin(a, muscle(P, L, 0.150, -0.018, 0.004, 0.095, 0.036 * s_, 0.039 * s_), 0.02)  # triceps
    a = smin(a, muscle(P, L, 0.370, 0.004, 0.010, 0.075, 0.036 * s_, 0.041 * s_), 0.02)  # forearm
    return a

def leg_field(P, L, g):
    sp = SPEC[g]; f = g == "f"; lr = sp["leg"]
    us = [0.0, 0.08, 0.22, 0.40, 0.46, 0.52, 0.60, 0.75, 0.88, 0.935]
    a = chain(P, [(L.at(u), r) for u, r in zip(us, lr)], 0.004)
    a = smin(a, muscle(P, L, 0.20, 0.022, 0.006, 0.17, 0.056, 0.060), 0.03)  # quads
    a = smin(a, muscle(P, L, 0.24, -0.020, 0.0, 0.16, 0.052, 0.056), 0.03)  # hamstrings
    a = smin(a, muscle(P, L, 0.615, -0.022, 0.0, 0.10, 0.038 if not f else 0.034, 0.042 if not f else 0.038), 0.025)  # calf
    a = smin(a, ellipsoid(P, L.at(0.455, 0.036), (0.026, 0.024, 0.026)), 0.015)  # kneecap
    return a

# ---------------------------------------------------------------- the low-poly mesh: rings of rays like a base mesh
def cast(field, O, D, tmax=0.4, step=0.0015):
    """Where each ray (origin O inside, direction D) first leaves the surface: distance along it."""
    O = np.asarray(O, np.float32); D = np.asarray(D, np.float32)
    D = D / np.linalg.norm(D, axis=-1, keepdims=True)
    ts = np.arange(0, tmax, step, dtype=np.float32)
    pts = O[:, None, :] + ts[None, :, None] * D[:, None, :]
    v = field(pts)
    out = v > 0
    i = np.argmax(out, axis=1); i = np.where(out.any(1), np.maximum(i, 1), len(ts) - 1)
    r = np.arange(len(O))
    a, b = v[r, i - 1], v[r, i]
    t = ts[i - 1] + step * np.clip(a / np.minimum(a - b, -1e-9), 0, 1)
    return O + t[:, None] * D

def orient(V, F, f0):
    """Turn the faces from f0 on outward (positive enclosed volume)."""
    V = np.asarray(V); vol = 0.0
    for f in F[f0:]:
        for i in range(1, len(f) - 1):
            vol += np.dot(V[f[0]], np.cross(V[f[i]], V[f[i + 1]]))
    if vol < 0:
        for i in range(f0, len(F)): F[i] = tuple(F[i][::-1])

class Tube:
    """Rings of `n` points round an axis, capped at both ends: quads between rings, fans at the caps."""
    def __init__(self):
        self.V = []; self.F = []; self.S = []  # vertices, faces, the parameter along the tube per vertex
    def build(self, field, rings, n, top, bottom, phase=0.0, flat_top=False):
        # rings: [(centre, e1 (angle 0), e2, s)]; top/bottom: (origin, direction, s) for the cap points.
        base = len(self.V); idx = []; f0 = len(self.F)
        o = np.asarray(top[0], np.float32) if flat_top else cast(field, [top[0]], [top[1]])[0]
        self.V.append(o); self.S.append(top[2]); t0 = base
        for c, e1, e2, sv in rings:
            ang = phase + np.arange(n) * 2 * math.pi / n
            D = np.cos(ang)[:, None] * np.asarray(e1)[None] + np.sin(ang)[:, None] * np.asarray(e2)[None]
            pts = cast(field, np.repeat(np.asarray(c, np.float32)[None], n, 0), D)
            idx.append(list(range(len(self.V), len(self.V) + n)))
            self.V.extend(pts); self.S.extend([sv] * n)
        o = cast(field, [bottom[0]], [bottom[1]])[0]; b0 = len(self.V); self.V.append(o); self.S.append(bottom[2])
        for k in range(n): self.F.append((t0, idx[0][(k + 1) % n], idx[0][k]))
        for A, B in zip(idx, idx[1:]):
            for k in range(n): self.F.append((A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]))
        for k in range(n): self.F.append((b0, idx[-1][k], idx[-1][(k + 1) % n]))
        orient(self.V, self.F, f0)
        return list(range(base, len(self.V)))

def lowpoly_body(g):
    """The body as a base mesh: the trunk and neck, each arm, each leg — rings of faces round each, the limbs'
    tops inside the trunk (no armpit or crotch to tear), in the rest pose. Returns vertices, faces and, per vertex,
    which part it's on and how far along it."""
    sp = SPEC[g]; T = Tube(); part = []
    prof = sp["torso"]; ys_p = [t[0] for t in prof]; zc = lambda y: float(np.interp(y, ys_p, [t[3] for t in prof]))
    tf = lambda P: trunk_field(P, g)
    ys = [0.86, 0.89, 0.93, 0.98, 1.04, 1.1, 1.17, 1.24, 1.31, 1.38, 1.44, 1.48, 1.515, 1.545, 1.58, 1.64, 1.7]
    rings = []
    for y in ys:
        z = zc(y) if y < 1.5 else -0.012 + (y - 1.47) / 0.24 * 0.008
        rings.append(((0, y, z), (0, 0, 1), (1, 0, 0), y))
    vs = T.build(tf, rings, 12, ((0, 1.66, -0.006), (0, 1, 0), 1.75), ((0, 0.9, -0.01), (0, -1, 0), 0.8))
    part += [("trunk", 0)] * len(vs)
    for side in (1, -1):
        L = Limb((side * sp["armX"], SH_Y, 0), side, 0.0)
        af = lambda P, L=L: arm_field(P, L, g)
        us = [-0.03, 0.0, 0.05, 0.1, 0.16, 0.22, 0.27, 0.3, 0.33, 0.38, 0.44, 0.5]
        rings = [(L.at(u), L.v, L.w, u) for u in us]
        vs = T.build(af, rings, 8, (L.at(-0.05), -L.d, -0.05), (L.at(0.48), L.d, 0.53), flat_top=True)
        part += [("arm", side)] * len(vs)
        L = Limb((side * sp["hipX"], HIP_Y, 0), side, 0.0, sp["inward"])
        lf = lambda P, L=L: leg_field(P, L, g)
        us = [0.0, 0.05, 0.11, 0.18, 0.26, 0.34, 0.41, 0.46, 0.51, 0.58, 0.66, 0.75, 0.84, 0.9]
        rings = [(L.at(u), L.v, L.w, u) for u in us]
        vs = T.build(lf, rings, 8, (L.at(0.03), -L.d, -0.09), (L.at(0.88), L.d, 0.94))
        part += [("leg", side)] * len(vs)
    return np.array(T.V, np.float32), T.F, part, np.array(T.S, np.float32)

def tube_weights(P, part, S, g):
    sp = SPEC[g]; n = len(P); W = np.zeros((n, len(BONES)), np.float32)
    y = P[:, 1]
    up = sstep(y, 0.875, 0.935); headw = sstep(y, 1.575, 1.665)
    trunk = np.stack([1 - up, up * (1 - headw), up * headw], -1)
    kind = np.array([k for k, _ in part]); side = np.array([s for _, s in part])
    rest = (kind == "trunk").astype(np.float32)
    for sd, sfx in ((1, "L"), (-1, "R")):
        L = Limb((sd * sp["armX"], SH_Y, 0), sd, 0.0)
        m = ((kind == "arm") & (side == sd)).astype(np.float32); s = S
        _, v, _ = L.local(P)
        b0, h0, a0 = joint3(s, 0.0, 0.09)
        b1, h1, a1 = joint3(s, UPPER, 0.055)
        arm = a0 * b1; elbow = a0 * h1; fore = a0 * a1
        bic = 0.55 * sstep(s, 0.05, 0.12) * (1 - sstep(s, 0.20, 0.27)) * sstep(v, -0.005, 0.03) * arm
        W[:, BI["shoulderH" + sfx]] += m * h0
        W[:, BI["arm" + sfx]] += m * (arm - bic)
        W[:, BI["biceps" + sfx]] += m * bic
        W[:, BI["elbowH" + sfx]] += m * elbow
        W[:, BI["fore" + sfx]] += m * fore
        rest += m * b0
        m = ((kind == "leg") & (side == sd)).astype(np.float32)
        b0, h0, a0 = joint3(s, 0.03, 0.10)
        b1, h1, a1 = joint3(s, THIGH, 0.06)
        W[:, BI["hipH" + sfx]] += m * h0
        W[:, BI["thigh" + sfx]] += m * a0 * b1
        W[:, BI["kneeH" + sfx]] += m * a0 * h1
        W[:, BI["shin" + sfx]] += m * a0 * a1
        rest += m * b0
    for j, b in enumerate(("hips", "torso", "head")): W[:, BI[b]] += rest * trunk[:, j]
    idx = np.argsort(-W, axis=1)[:, :4]
    top = np.take_along_axis(W, idx, 1); top = top / np.maximum(top.sum(1, keepdims=True), 1e-6)
    return idx, top

# ---------------------------------------------------------------- meshing
def mesh_field(fn, lo, hi, step, name):
    lo = np.array(lo, np.float32); hi = np.array(hi, np.float32)
    n = np.ceil((hi - lo) / step).astype(int) + 1
    xs, ys, zs = [lo[i] + np.arange(n[i], dtype=np.float32) * step for i in range(3)]
    vol = np.empty(n, np.float32)
    for i in range(0, n[0], 16):  # in slabs (memory)
        X, Y, Z = np.meshgrid(xs[i:i + 16], ys, zs, indexing="ij")
        vol[i:i + 16] = fn(np.stack([X, Y, Z], -1))
    for ax in range(3):  # closed at the box's sides
        sl = [slice(None)] * 3
        for e in (0, -1): sl[ax] = e; vol[tuple(sl)] = np.maximum(vol[tuple(sl)], step)
    v, f, _, _ = marching_cubes(vol, 0.0, spacing=(step, step, step))
    v = v + lo
    print(name, "marching cubes:", len(v), "verts", len(f), "tris")
    return v, f

def to_blender(name, v, f):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, -z, y) for x, y, z in v], [], [tuple(t[::-1]) for t in f])
    me.update()
    o = link(bpy.data.objects.new(name, me))
    return o

LOW_BODY = 900

def remesh(o, faces, vox, quads=True):
    bpy.context.view_layer.objects.active = o
    for x in bpy.context.view_layer.objects: x.select_set(x == o)
    o.data.remesh_voxel_size = vox; bpy.ops.object.voxel_remesh()
    try:
        bm = bmesh.new(); bm.from_mesh(o.data)
        # Keep only the biggest piece (stray specks make QuadriFlow refuse).
        seen = set(); isl = []
        for f0 in bm.faces:
            if f0.index in seen: continue
            st = [f0]; cur = []; seen.add(f0.index)
            while st:
                f1 = st.pop(); cur.append(f1)
                for e in f1.edges:
                    for f2 in e.link_faces:
                        if f2.index not in seen: seen.add(f2.index); st.append(f2)
            isl.append(cur)
        isl.sort(key=len, reverse=True)
        if len(isl) > 1:
            print("dropping", [len(i) for i in isl[1:]])
            bmesh.ops.delete(bm, geom=[f for i in isl[1:] for f in i], context='FACES')
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data)
        if False: print("islands", len(bpy.context.view_layer.objects), "nonmanifold edges", sum(1 for e in bm.edges if not e.is_manifold), "verts", sum(1 for v in bm.verts if not v.is_manifold), "loose", sum(1 for v in bm.verts if not v.link_edges)); bm.free()
        if not quads: raise RuntimeError("kept as triangles")
        o.data.transform(Matrix.Scale(100, 4))
        r = bpy.ops.object.quadriflow_remesh(target_faces=faces, use_preserve_sharp=False, use_mesh_symmetry=False, seed=3)
        o.data.transform(Matrix.Scale(0.01, 4))
        print(o.name, "quadriflow:", r, len(o.data.polygons), "faces")
        if r != {'FINISHED'}: raise RuntimeError("quadriflow")
    except Exception as e:
        print("quadriflow failed", e)
        md = o.modifiers.new("d", "DECIMATE"); md.ratio = faces / max(1, len(o.data.polygons)); apply_mods(o); print("decimated", len(o.data.polygons))
    md = o.modifiers.new("s", 'SMOOTH'); md.factor = 0.2; md.iterations = 1; apply_mods(o)
    for p in o.data.polygons: p.use_smooth = False  # faceted, like a base mesh

def gco(o):
    """Vertex positions back in game coords."""
    a = np.empty(len(o.data.vertices) * 3, np.float32); o.data.vertices.foreach_get("co", a); a = a.reshape(-1, 3)
    return np.stack([a[:, 0], a[:, 2], -a[:, 1]], -1)

def set_gco(o, P):
    o.data.vertices.foreach_set("co", np.stack([P[:, 0], -P[:, 2], P[:, 1]], -1).ravel().astype(np.float32)); o.data.update()

# ---------------------------------------------------------------- weights
BONES = ["hips", "torso", "head", "thighL", "shinL", "ankleL", "thighR", "shinR", "ankleR", "armL", "foreL", "armR", "foreR",
         "hipHL", "hipHR", "kneeHL", "kneeHR", "shoulderHL", "shoulderHR", "elbowHL", "elbowHR", "bicepsL", "bicepsR"]
BI = {b: i for i, b in enumerate(BONES)}

def sstep(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def joint3(s, c, w):
    """Weights before / helper / after across a joint at c (half-width w): quadratic Bernstein."""
    u = np.clip((s - c) / (2 * w) + 0.5, 0, 1)
    return (1 - u) ** 2, 2 * u * (1 - u), u * u

def weights(P, g):
    n = len(P); W = np.zeros((n, len(BONES)), np.float32)
    arms, legs = limbs(g)
    y = P[:, 1]
    # The trunk: the torso joint, the pelvis's bottom on the hips, the neck's top on the head.
    up = sstep(y, 0.875, 0.935)
    headw = sstep(y, 1.575, 1.665)
    trunk = np.stack([1 - up, up * (1 - headw), up * headw], -1)  # hips, torso, head
    def put_trunk(mask_w):
        for j, b in enumerate(("hips", "torso", "head")): W[:, BI[b]] += mask_w * trunk[:, j]
    rest = np.ones(n, np.float32)
    for L, sfx in zip(arms, "LR"):
        s, v, w = L.local(P)
        perp = np.sqrt(v * v + w * w)
        m = (1 - sstep(perp, 0.085, 0.125)) * (P[:, 0] * L.side > 0.04)
        b0, h0, a0 = joint3(s, 0.0, 0.09)
        b1, h1, a1 = joint3(s, UPPER, 0.055)
        arm = a0 * b1; elbow = a0 * h1; fore = a0 * a1
        bic = 0.55 * sstep(s, 0.05, 0.12) * (1 - sstep(s, 0.20, 0.27)) * sstep(v, -0.005, 0.03) * arm
        W[:, BI["shoulderH" + sfx]] += m * h0
        W[:, BI["arm" + sfx]] += m * (arm - bic)
        W[:, BI["biceps" + sfx]] += m * bic
        W[:, BI["elbowH" + sfx]] += m * elbow
        W[:, BI["fore" + sfx]] += m * fore
        rest -= m * (1 - b0)
    for L, sfx in zip(legs, "LR"):
        s, v, w = L.local(P)
        perp = np.sqrt(v * v + w * w)
        m = (1 - sstep(perp, 0.115, 0.16)) * ((P[:, 0] * L.side) > -0.002)
        m = np.where(np.abs(P[:, 0]) < 0.002, 0.5 * (1 - sstep(perp, 0.115, 0.16)), m)
        b0, h0, a0 = joint3(s, 0.03, 0.10)
        b1, h1, a1 = joint3(s, THIGH, 0.06)
        W[:, BI["hipH" + sfx]] += m * h0
        W[:, BI["thigh" + sfx]] += m * a0 * b1
        W[:, BI["kneeH" + sfx]] += m * a0 * h1
        W[:, BI["shin" + sfx]] += m * a0 * a1
        rest -= m * (1 - b0)
    put_trunk(np.maximum(rest, 0))
    # Four strongest, normalised.
    idx = np.argsort(-W, axis=1)[:, :4]
    top = np.take_along_axis(W, idx, 1); top = top / np.maximum(top.sum(1, keepdims=True), 1e-6)
    return idx, top

def rot_about(p, axis_z_angle):
    c, s = math.cos(axis_z_angle), math.sin(axis_z_angle)
    R = np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], np.float32)
    M = np.eye(4, dtype=np.float32); M[:3, :3] = R; p = np.asarray(p, np.float32); M[:3, 3] = p - R @ p
    return M

def build_mats(g):
    """Each bone's transform from the rest pose to the sculpting pose."""
    sp = SPEC[g]; M = {b: np.eye(4, dtype=np.float32) for b in BONES}
    for side, sfx in ((1, "L"), (-1, "R")):
        S = (side * sp["armX"], SH_Y, 0); full = rot_about(S, side * ARM_A); half = rot_about(S, side * ARM_A / 2)
        for b in ("arm", "fore", "elbowH", "biceps"): M[b + sfx] = full
        M["shoulderH" + sfx] = half
        H = (side * sp["hipX"], HIP_Y, 0); full = rot_about(H, side * LEG_A); half = rot_about(H, side * LEG_A / 2)
        for b in ("thigh", "shin", "kneeH", "ankle"): M[b + sfx] = full
        M["hipH" + sfx] = half
    return M

def unpose(P, idx, wt, g):
    M = build_mats(g); stack = np.stack([M[b] for b in BONES])
    Mv = (stack[idx] * wt[..., None, None]).sum(1)  # n,4,4
    Ph = np.concatenate([P, np.ones((len(P), 1), np.float32)], 1)
    return np.einsum("nij,nj->ni", np.linalg.inv(Mv), Ph)[:, :3]

# Rest positions (game coords) of the bones' heads, for the armature (the game uses its own rig).
def bone_heads(g):
    sp = SPEC[g]; h = {"hips": (0, HIP_Y, 0), "torso": (0, HIP_Y, 0), "head": (0, 1.75, 0)}
    for s, sfx in ((1, "L"), (-1, "R")):
        x = s * sp["hipX"]
        h.update({"thigh" + sfx: (x, HIP_Y, 0), "hipH" + sfx: (x, HIP_Y, 0), "shin" + sfx: (x, HIP_Y - THIGH, 0),
                  "kneeH" + sfx: (x, HIP_Y - THIGH, 0), "ankle" + sfx: (x, HIP_Y - THIGH - SHIN, 0),
                  "arm" + sfx: (s * sp["armX"], SH_Y, 0), "shoulderH" + sfx: (s * sp["armX"], SH_Y, 0),
                  "fore" + sfx: (s * sp["armX"], SH_Y - UPPER, 0), "elbowH" + sfx: (s * sp["armX"], SH_Y - UPPER, 0),
                  "biceps" + sfx: (s * sp["armX"], SH_Y - 0.15, 0.03)})
    return h


SX, SZ = 1.03, 0.78  # the clothes' TORSO_SHAPE (bodyShape.ts)

def shirt_r(ly):
    """The game's top layer (clothes3d shellProfile, r 0.176) at torso height ly, less 7 mm."""
    r = 0.176
    pts = [(r + 0.004, -0.2), (r + 0.002, 0.1), (r, 0.4), (r, 0.48), (r * 0.97, 0.53), (r * 0.88, 0.57), (r * 0.7, 0.6), (r * 0.5, 0.615)]
    return np.interp(ly, [p[1] for p in pts], [p[0] for p in pts]) - 0.005

LEGTOP = 0.098

def fit_inside(P, idx, wt):
    """Keep the trunk inside the clothes' trunk layer (squeezed 0.9 x 0.64): softly pulled in toward its axis."""
    trunkw = np.zeros(len(P), np.float32)
    for b in ("hips", "torso", "head"):
        trunkw += (wt * (idx == BI[b])).sum(1)
    ly = P[:, 1] - 0.95
    R = shirt_r(ly); a = R * SX; b = R * SZ
    q = np.sqrt((P[:, 0] / a) ** 2 + (P[:, 2] / b) ** 2)
    k0 = 0.94
    q2 = np.where(q > k0, k0 + (1 - k0) * np.tanh((q - k0) / (1 - k0)), q)
    on = sstep(P[:, 1], 0.99, 1.04) * (1 - sstep(P[:, 1], 1.49, 1.53)) * sstep(trunkw, 0.35, 0.7)
    f = 1 + on * (q2 / np.maximum(q, 1e-6) - 1)
    out = P.copy(); out[:, 0] *= f; out[:, 2] *= f
    # The seat: glutes inside trousers' seat (above 0.915) and the tops of their legs (r 0.098, a woman's 0.11).
    armw = np.zeros(len(P), np.float32)
    for b in ("armL", "armR", "foreL", "foreR", "elbowHL", "elbowHR"):
        armw += (wt * (idx == BI[b])).sum(1)
    back = np.interp(P[:, 1], [0.76, 0.88, 0.93, 1.0], [0.098, LEGTOP - 0.004, 0.176 * SZ - 0.006, 0.176 * SZ - 0.006])
    z = out[:, 2]; lim = -back; k1 = 0.012
    zc = np.where(z < lim + k1, lim + k1 - k1 * np.tanh((lim + k1 - z) / k1), z)
    on2 = (1 - sstep(P[:, 1], 0.98, 1.02)) * sstep(P[:, 1], 0.74, 0.8) * (1 - sstep(armw, 0.1, 0.4))
    out[:, 2] = z + on2 * (zc - z)
    # Below the seat (under 0.915) everything between the legs stays inside the trouser legs (round each thigh's
    # axis, r LEGTOP at the top): pulled softly toward the nearer one.
    hx = 0.05 if LEGTOP > 0.1 else 0.065
    for it in range(2):
        x = out[:, 0]; z = out[:, 2]; ax = np.where(x >= 0, hx, -hx)
        dx = x - ax; r = np.sqrt(dx * dx + z * z)
        lim = np.interp(P[:, 1], [0.5, 0.75, 0.9], [0.075, 0.088, LEGTOP]) - 0.008
        rc = np.where(r > lim * 0.94, lim * 0.94 + lim * 0.06 * np.tanh((r - lim * 0.94) / (lim * 0.06)), r)
        on3 = (1 - sstep(P[:, 1], 0.92, 0.945)) * sstep(P[:, 1], 0.6, 0.7) * (1 - sstep(armw, 0.1, 0.4)) * (1 - sstep(np.abs(x), hx + 0.02, hx + 0.06))
        f3 = 1 + on3 * (rc / np.maximum(r, 1e-6) - 1)
        out[:, 0] = ax + dx * f3; out[:, 2] = z * f3
    return out

def mesh_obj(name, V, F):
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, -z, y) for x, y, z in V], [], [tuple(int(i) for i in f) for f in F]); me.update()
    o = link(bpy.data.objects.new(name, me))
    for p in me.polygons: p.use_smooth = False
    return o

def make_body(g, skin):
    V, F, part, S = lowpoly_body(g)
    idx, wt = tube_weights(V, part, S, g)
    global LEGTOP; LEGTOP = 0.11 if g == "f" else 0.098
    R = fit_inside(V, idx, wt)
    o = mesh_obj("body_" + g, R, F); P = R
    # Armature + vertex groups.
    arm = bpy.data.armatures.new("rig_" + g); ao = link(bpy.data.objects.new("rig_" + g, arm))
    bpy.context.view_layer.objects.active = ao
    for x in bpy.context.view_layer.objects: x.select_set(x == ao)
    bpy.ops.object.mode_set(mode='EDIT')
    heads = bone_heads(g); eb = {}
    for b in BONES:
        e = arm.edit_bones.new(b); x, y, z = heads[b]
        e.head = (x, -z, y); e.tail = (x, -z, y + 0.05)
        eb[b] = e
    for b in BONES:
        if b != "hips": eb[b].parent = eb["hips"]
    bpy.ops.object.mode_set(mode='OBJECT')
    groups = [o.vertex_groups.new(name=b) for b in BONES]
    for i in range(len(P)):
        for j in range(4):
            if wt[i, j] > 1e-4: groups[idx[i, j]].add([i], float(wt[i, j]), 'ADD')
    o.parent = ao
    md = o.modifiers.new("arm", 'ARMATURE'); md.object = ao
    o.data.materials.append(skin)
    print("body", g, len(o.data.polygons), "faces")
    return o

# ---------------------------------------------------------------- the rigid parts
def head_field(P, g):
    """A plain low-poly head like an artist's base mesh: a skull, a flat-planed face, shallow eye sockets under the
    brow, a wedge nose, a hint of lips, the jaw to the chin. His: squarer, stronger jaw and nose. Hers: an oval
    skull, a small pointed chin, a small nose, larger eye sockets."""
    f = g == "f"
    d = ellipsoid(P, (0, 0.026, -0.016), (0.074, 0.096, 0.098) if not f else (0.07, 0.096, 0.096))  # skull
    if not f:  # flatter sides
        d = smax(d, np.abs(P[..., 0]) - 0.071, 0.02)
    face = ellipsoid(P, (0, -0.018, 0.032), (0.062, 0.074, 0.06) if not f else (0.056, 0.07, 0.058))
    d = smin(d, face, 0.025)
    # Jaw to the chin.
    jw = 0.056 if not f else 0.046
    cy, cz = (-0.104, 0.06) if not f else (-0.098, 0.055)
    for s in (1, -1):
        d = smin(d, rcone(P, (s * jw, -0.05, -0.012), (s * (0.02 if not f else 0.01), cy, cz), 0.017, 0.015 if not f else 0.011), 0.025)
    d = smin(d, ellipsoid(P, (0, cy + 0.002, cz + 0.004), (0.026, 0.016, 0.016) if not f else (0.016, 0.013, 0.013)), 0.02)
    # Brow, then the eye sockets under it.
    d = smin(d, ellipsoid(P, (0, 0.03, 0.08), (0.06, 0.013 if not f else 0.01, 0.018)), 0.015)
    for s in (1, -1):
        ex, ey = (0.028, 0.008) if not f else (0.027, 0.01)
        d = smax(d, -ellipsoid(P, (s * ex, ey, 0.104), (0.021, 0.011, 0.016) if not f else (0.022, 0.013, 0.016)), 0.01)
    # Nose: a wedge from between the eyes to the tip.
    nt = (0, -0.026, 0.112) if not f else (0, -0.022, 0.104)
    d = smin(d, rcone(P, (0, 0.012, 0.088), nt, 0.004, 0.01 if not f else 0.0075), 0.008)
    # Lips: a small mound, a groove between them.
    ly = -0.055 if not f else -0.05
    d = smin(d, ellipsoid(P, (0, ly, 0.086), (0.022 if not f else 0.019, 0.012, 0.012)), 0.01)
    d = smax(d, -ellipsoid(P, (0, ly, 0.1), (0.02 if not f else 0.017, 0.0016, 0.012)), 0.003)
    for s in (1, -1):  # ears
        d = smin(d, ellipsoid(P, (s * 0.072, 0.0, -0.012), (0.011, 0.026 if not f else 0.022, 0.016)), 0.01)
    d = smin(d, rcone(P, (0, -0.07, -0.02), (0, -0.12, -0.012), 0.046 if not f else 0.036, 0.046 if not f else 0.036), 0.03)
    return d

def hand_field(P, g, side):
    """In the forearm's frame (origin at the elbow, down -y). Palm toward the body (-x for the left hand), thumb
    forward (+z); fingers relaxed and curled toward the palm, round the grip point (0, -0.28, 0)."""
    k = 1.0 if g == "m" else 0.9
    P = P * np.array([side, 1, 1], np.float32)  # sculpt the left hand; mirror for the right
    def bend(p0, dirs, lens, rads):
        d = None; p = np.array(p0, np.float32)
        for dv, ln, r0, r1 in zip(dirs, lens, rads, rads[1:]):
            q = p + np.array(dv, np.float32) * ln * k
            e = rcone(P, p, q, r0 * k, r1 * k); d = e if d is None else smin(d, e, 0.006)
            p = q
        return d
    d = ellipsoid(P, (0.014, -0.258, 0.0), (0.018 * k, 0.05 * k, 0.041 * k))  # palm
    d = smin(d, rcone(P, (0.004, -0.205, 0), (0.012, -0.23, 0), 0.028 * k, 0.03 * k), 0.015)  # wrist
    d = smin(d, ellipsoid(P, (0.0, -0.245, 0.03), (0.016, 0.03, 0.02)), 0.012)  # thenar
    def curl(a):
        return [(-math.sin(a[0]), -math.cos(a[0]), 0), (-math.sin(a[1]), -math.cos(a[1]), 0), (-math.sin(a[2]), -math.cos(a[2]), 0)]
    fingers = [(0.0315, 0.044, (0.45, 1.05, 1.6), 0.0088), (0.0105, 0.048, (0.5, 1.1, 1.65), 0.009),
               (-0.0105, 0.045, (0.55, 1.15, 1.7), 0.0086), (-0.031, 0.036, (0.62, 1.25, 1.8), 0.0074)]
    fd = None
    for z, ln, ang, r in fingers:
        base = (0.012, -0.298 + (0.004 if abs(z) > 0.02 else 0), z * k)
        dirs = [(-math.sin(a), -math.cos(a), 0) for a in ang]
        e = bend(base, dirs, [ln, ln * 0.62, ln * 0.5], [r * 1.05, r * 0.95, r * 0.88, r * 0.78])
        e = smin(e, ellipsoid(P, (0.0165, base[1] + 0.004, z * k), (0.0095, 0.012, 0.0095)), 0.006)  # knuckle
        fd = e if fd is None else np.minimum(fd, e)
    d = smin(d, fd, 0.006)
    # Thumb: out of the heel of the palm, down the palm's front edge, its tip curling in toward the fingers.
    th = bend((0.006, -0.236, 0.032), [(-0.25, -0.62, 0.74), (-0.35, -0.86, 0.36), (-0.5, -0.85, 0.12)], [0.036, 0.03, 0.025], [0.013, 0.0112, 0.0098, 0.0086])
    d = smin(d, th, 0.01)
    return d

def foot_field(P, g, side):
    """In the ankle's frame: the ankle at the origin, sole at y −0.07, heel −0.055 to the toes +0.18 (z)."""
    k = 1.0 if g == "m" else 0.92
    P = P * np.array([side, 1, 1], np.float32)
    P = P / k
    d = ellipsoid(P, (0.0, -0.038, -0.022), (0.03, 0.034, 0.036))  # heel
    d = smin(d, rcone(P, (0, 0.0, 0), (0, -0.035, 0.01), 0.033, 0.035), 0.02)  # ankle
    d = smin(d, ellipsoid(P, (-0.004, -0.04, 0.07), (0.041, 0.03, 0.075)), 0.03)  # arch / instep
    for s in (1, -1):
        d = smin(d, ellipsoid(P, (s * 0.024, -0.005, 0.0), (0.012, 0.016, 0.014)), 0.01)  # ankle bones
    toes = [(-0.024, 0.165, 0.0135), (-0.004, 0.16, 0.011), (0.012, 0.152, 0.0105), (0.026, 0.142, 0.0095), (0.038, 0.128, 0.0088)]
    for x, z, r in toes:
        d = smin(d, rcone(P, (x * 0.8, -0.05, z - 0.04), (x, -0.058, z), r * 1.15, r), 0.012)
    d = smax(d, -(P[..., 1] + 0.07), 0.008)  # flat sole
    return d * k

# A hand-laid low-poly head (half of it; mirrored): per row its height and, round from the front middle to the
# back middle, (x, z) of each column — nose line, eye, outer eye / cheek, temple, side, back side, back.
HEAD_M = [
    (0.117, [(0, .03), (.02, .027), (.034, .016), (.042, -.002), (.044, -.025), (.034, -.055), (0, -.068)]),
    (0.100, [(0, .055), (.028, .05), (.05, .035), (.062, .01), (.066, -.025), (.05, -.075), (0, -.095)]),
    (0.064, [(0, .084), (.03, .08), (.055, .064), (.071, .03), (.076, -.02), (.06, -.085), (0, -.11)]),
    (0.032, [(0, .094), (.03, .092), (.056, .076), (.072, .036), (.077, -.02), (.06, -.086), (0, -.108)]),
    (0.010, [(0, .093), (.028, .074), (.054, .072), (.071, .034), (.075, -.02), (.058, -.082), (0, -.1)]),
    (-0.026, [(0, .12), (.016, .097), (.05, .078), (.067, .038), (.071, -.02), (.053, -.072), (0, -.086)]),
    (-0.040, [(0, .099), (.018, .094), (.048, .074), (.063, .036), (.067, -.024), (.049, -.062), (0, -.072)]),
    (-0.058, [(0, .097), (.022, .09), (.046, .07), (.06, .034), (.062, -.028), (.046, -.055), (0, -.062)]),
    (-0.090, [(0, .09), (.024, .084), (.043, .062), (.055, .026), (.052, -.028), (.042, -.05), (0, -.056)]),
    (-0.108, [(0, .07), (.02, .066), (.035, .042), (.045, .006), (.045, -.028), (.038, -.05), (0, -.055)]),
    (-0.130, [(0, .033), (.032, .022), (.045, -.004), (.045, -.012), (.045, -.03), (.032, -.052), (0, -.057)]),
]
HEAD_F = [
    (0.116, [(0, .032), (.02, .029), (.035, .018), (.043, -.002), (.046, -.026), (.036, -.058), (0, -.072)]),
    (0.100, [(0, .055), (.027, .05), (.048, .035), (.06, .01), (.064, -.025), (.049, -.075), (0, -.095)]),
    (0.064, [(0, .082), (.029, .078), (.053, .063), (.068, .03), (.073, -.02), (.058, -.085), (0, -.108)]),
    (0.032, [(0, .09), (.029, .088), (.054, .074), (.069, .036), (.074, -.02), (.058, -.085), (0, -.106)]),
    (0.008, [(0, .089), (.028, .068), (.052, .068), (.067, .032), (.071, -.02), (.056, -.08), (0, -.098)]),
    (-0.024, [(0, .109), (.013, .092), (.047, .074), (.062, .034), (.066, -.02), (.05, -.07), (0, -.084)]),
    (-0.037, [(0, .094), (.015, .09), (.044, .07), (.057, .032), (.062, -.024), (.046, -.06), (0, -.07)]),
    (-0.054, [(0, .094), (.019, .087), (.04, .066), (.052, .03), (.056, -.028), (.043, -.053), (0, -.06)]),
    (-0.084, [(0, .084), (.016, .078), (.032, .056), (.044, .022), (.046, -.028), (.038, -.048), (0, -.052)]),
    (-0.100, [(0, .064), (.012, .06), (.026, .038), (.036, .006), (.038, -.028), (.032, -.046), (0, -.05)]),
    (-0.125, [(0, .03), (.026, .02), (.037, -.004), (.037, -.012), (.037, -.03), (.026, -.046), (0, -.05)]),
]

def lowpoly_head(g, skin):
    rows = HEAD_M if g == "m" else HEAD_F
    V = [(0, 0.127 if g == "m" else 0.126, -0.02)]; F = []; R = []
    for y, cols in rows:
        ring = [(x, y, z) for x, z in cols] + [(-x, y, z) for x, z in cols[-2:0:-1]]
        R.append(list(range(len(V), len(V) + len(ring)))); V.extend(ring)
    n = len(R[0]); V.append((0, rows[-1][0] - 0.004, -0.012)); bot = len(V) - 1
    for k in range(n): F.append((0, R[0][k], R[0][(k + 1) % n]))
    for A, B in zip(R, R[1:]):
        for k in range(n): F.append((A[k], B[k], B[(k + 1) % n], A[(k + 1) % n]))
    for k in range(n): F.append((bot, R[-1][(k + 1) % n], R[-1][k]))
    orient(V, F, 0)
    o = mesh_obj("head_" + g, np.array(V, np.float32), F); o.data.materials.append(skin)
    # Ears: small wedges on the sides.
    return o

def rigid(name, fn, lo, hi, step, faces, skin, quads=True):
    v, f = mesh_field(fn, lo, hi, step, name)
    o = to_blender(name, v, f)
    remesh(o, faces, step, quads)
    o.data.materials.append(skin)
    return o

# ---------------------------------------------------------------- go
reset()
if os.environ.get("ONLY") == "hand":
    skin = mat("skin")
    rigid("handL_m", lambda P: hand_field(P, "m", 1), (-0.06, -0.38, -0.06), (0.06, -0.19, 0.07), 0.0012, 1100, skin)
    export("handtest"); raise SystemExit
skin = mat("skin", (0.8, 0.8, 0.8), 0.62)
for g in ("m", "f"):
    make_body(g, skin)
    lowpoly_head(g, skin)
    for side, sfx in ((1, "L"), (-1, "R")):
        rigid(f"hand{sfx}_{g}", lambda P: hand_field(P, g, side), (-0.06, -0.38, -0.06), (0.06, -0.19, 0.07), 0.0012, 420, skin)
        rigid(f"foot{sfx}_{g}", lambda P: foot_field(P, g, side), (-0.07, -0.085, -0.09), (0.07, 0.04, 0.21), 0.002, 120, skin)
export("body")
