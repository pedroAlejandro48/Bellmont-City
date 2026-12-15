"""Bellmont City characters: a man's and a woman's body (one skinned mesh each on the game's own rig, with helper
joints at the hips, knees, shoulders, elbows and the biceps), plus their rigid parts — head with a face, hands,
feet — that ride the rig's head, forearm and ankle joints.

Everything is sculpted as a signed-distance field (round cones along the limbs, ellipsoids for muscles, a lofted
trunk), meshed with marching cubes and remeshed to clean quads. Limbs are sculpted spread out (arms 50°, legs 8°),
weighted there, then un-posed to the rig's rest pose by inverting the blended bone transforms, so the armpits and
the crotch are clean surfaces. Coordinates below are the game's (y up, the character faces +z, L = +x)."""
from props import *
from skimage.measure import marching_cubes

ARM_A = math.radians(50); LEG_A = math.radians(8)
SH_Y = 1.5; ARM_X = 0.18; HIP_Y = 0.95; UPPER = 0.3; THIGH = 0.46; SHIN = 0.46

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
    "m": dict(hipX=0.065, inward=0.0, s=1.0,
              torso=[  # y, half-width, half-depth, depth offset
                  (0.845, 0.060, 0.050, -0.005), (0.88, 0.118, 0.082, -0.008), (0.95, 0.142, 0.094, -0.012),
                  (1.02, 0.140, 0.092, -0.004), (1.10, 0.131, 0.088, 0.004), (1.19, 0.136, 0.092, 0.010),
                  (1.29, 0.146, 0.100, 0.012), (1.37, 0.150, 0.101, 0.008), (1.44, 0.146, 0.092, 0.000),
                  (1.50, 0.122, 0.074, -0.008), (1.545, 0.070, 0.052, -0.012)],
              neck=(0.067, 0.058), arm=[0.060, 0.052, 0.047, 0.042, 0.046, 0.038, 0.028],
              leg=[0.084, 0.089, 0.076, 0.056, 0.050, 0.051, 0.057, 0.044, 0.033, 0.034]),
    "f": dict(hipX=0.05, inward=0.05, s=0.9,
              torso=[
                  (0.845, 0.062, 0.050, -0.006), (0.88, 0.126, 0.086, -0.010), (0.95, 0.152, 0.097, -0.014),
                  (1.02, 0.146, 0.092, -0.006), (1.10, 0.116, 0.080, 0.004), (1.19, 0.120, 0.083, 0.008),
                  (1.27, 0.128, 0.088, 0.010), (1.36, 0.130, 0.089, 0.006), (1.44, 0.126, 0.084, 0.000),
                  (1.50, 0.104, 0.066, -0.008), (1.545, 0.062, 0.048, -0.012)],
              neck=(0.055, 0.049), arm=[0.052, 0.045, 0.040, 0.036, 0.040, 0.032, 0.025],
              leg=[0.086, 0.094, 0.079, 0.055, 0.048, 0.049, 0.053, 0.041, 0.031, 0.032]),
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
    arms = [Limb((s * ARM_X, SH_Y, 0), s, ARM_A) for s in (1, -1)]
    legs = [Limb((s * sp["hipX"], HIP_Y, 0), s, LEG_A, sp["inward"]) for s in (1, -1)]
    return arms, legs

def body_field(P, g):
    sp = SPEC[g]; f = g == "f"; arms, legs = limbs(g)
    d = torso_field(P, sp["torso"])
    # Chest / bust, belly, back.
    if f:
        for s in (1, -1):
            d = smin(d, ellipsoid(P, (s * 0.060, 1.30, 0.046), (0.06, 0.058, 0.05)), 0.03)
        d = smin(d, ellipsoid(P, (0, 1.02, 0.030), (0.11, 0.08, 0.06)), 0.03)  # lower belly
    else:
        for s in (1, -1):
            d = smin(d, ellipsoid(P, (s * 0.068, 1.355, 0.050), (0.072, 0.05, 0.038)), 0.025)  # pecs
            d = smin(d, ellipsoid(P, (s * 0.085, 1.30, -0.04), (0.06, 0.12, 0.06)), 0.04)  # lats
        d = smin(d, ellipsoid(P, (0, 1.13, 0.040), (0.085, 0.12, 0.052)), 0.03)  # abdomen
    # Glutes and hips.
    for s in (1, -1):
        d = smin(d, ellipsoid(P, (s * 0.062, 0.925, -0.055), (0.078, 0.085, 0.062) if f else (0.068, 0.075, 0.055)), 0.04)
        if f: d = smin(d, ellipsoid(P, (s * 0.115, 0.93, -0.01), (0.05, 0.09, 0.075)), 0.05)
    # Shoulder girdle and trapezius.
    for s in (1, -1):
        d = smin(d, rcone(P, (s * 0.03, 1.56, -0.03), (s * 0.16, 1.505, -0.012), 0.052 if not f else 0.044, 0.046 if not f else 0.038), 0.045)
        d = smin(d, rcone(P, (s * 0.02, 1.47, 0.02), (s * 0.15, 1.50, 0.0), 0.03, 0.04), 0.03)  # collarbone line
    # Neck.
    n0, n1 = sp["neck"]
    d = smin(d, rcone(P, (0, 1.47, -0.012), (0, 1.69, 0.004), n0, n1), 0.035)
    if not f: d = smin(d, ellipsoid(P, (0, 1.605, 0.045), (0.014, 0.018, 0.014)), 0.012)  # Adam's apple
    # Arms.
    s_ = sp["s"]; ar = sp["arm"]
    for L in arms:
        us = [0.0, 0.10, 0.20, 0.30, 0.36, 0.44, 0.515]
        a = chain(P, [(L.at(u), r) for u, r in zip(us, ar)], 0.004)
        a = smin(a, muscle(P, L, 0.06, 0.0, 0.012, 0.085 * s_, 0.06 * s_, 0.052 * s_), 0.02)  # deltoid
        a = smin(a, muscle(P, L, 0.155, 0.006, 0.004, 0.085, 0.032 * s_, 0.034 * s_), 0.02)  # biceps
        a = smin(a, muscle(P, L, 0.150, -0.018, 0.004, 0.095, 0.036 * s_, 0.039 * s_), 0.02)  # triceps
        a = smin(a, muscle(P, L, 0.370, 0.004, 0.010, 0.075, 0.036 * s_, 0.041 * s_), 0.02)  # forearm
        d = smin(d, a, 0.035)
    # Legs.
    lr = sp["leg"]
    for L in legs:
        us = [0.0, 0.08, 0.22, 0.40, 0.46, 0.52, 0.60, 0.75, 0.88, 0.935]
        a = chain(P, [(L.at(u), r) for u, r in zip(us, lr)], 0.004)
        a = smin(a, muscle(P, L, 0.20, 0.022, 0.006, 0.17, 0.056, 0.060), 0.03)  # quads
        a = smin(a, muscle(P, L, 0.24, -0.020, 0.0, 0.16, 0.052, 0.056), 0.03)  # hamstrings
        a = smin(a, muscle(P, L, 0.615, -0.022, 0.0, 0.10, 0.038 if not f else 0.034, 0.042 if not f else 0.038), 0.025)  # calf
        a = smin(a, ellipsoid(P, L.at(0.455, 0.036), (0.026, 0.024, 0.026)), 0.015)  # kneecap
        d = smin(d, a, 0.03)
    return d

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

def remesh(o, faces, vox):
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
        print("islands", len(bpy.context.view_layer.objects), "nonmanifold edges", sum(1 for e in bm.edges if not e.is_manifold), "verts", sum(1 for v in bm.verts if not v.is_manifold), "loose", sum(1 for v in bm.verts if not v.link_edges)); bm.free()
        o.data.transform(Matrix.Scale(100, 4))
        r = bpy.ops.object.quadriflow_remesh(target_faces=faces, use_preserve_sharp=False, use_mesh_symmetry=False, seed=3)
        o.data.transform(Matrix.Scale(0.01, 4))
        print(o.name, "quadriflow:", r, len(o.data.polygons), "faces")
        if r != {'FINISHED'}: raise RuntimeError("quadriflow")
    except Exception as e:
        print("quadriflow failed", e)
        md = o.modifiers.new("d", "DECIMATE"); md.ratio = faces / max(1, len(o.data.polygons)); apply_mods(o); print("decimated", len(o.data.polygons))
    md = o.modifiers.new("s", 'SMOOTH'); md.factor = 0.3; md.iterations = 1; apply_mods(o)
    for p in o.data.polygons: p.use_smooth = True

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
        S = (side * ARM_X, SH_Y, 0); full = rot_about(S, side * ARM_A); half = rot_about(S, side * ARM_A / 2)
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
                  "arm" + sfx: (s * ARM_X, SH_Y, 0), "shoulderH" + sfx: (s * ARM_X, SH_Y, 0),
                  "fore" + sfx: (s * ARM_X, SH_Y - UPPER, 0), "elbowH" + sfx: (s * ARM_X, SH_Y - UPPER, 0),
                  "biceps" + sfx: (s * ARM_X, SH_Y - 0.15, 0.03)})
    return h


def shirt_r(ly):
    """The game's top layer (clothes3d shellProfile, r 0.176) at torso height ly, less 7 mm."""
    r = 0.176
    pts = [(r + 0.004, -0.2), (r + 0.002, 0.1), (r, 0.4), (r, 0.48), (r * 0.97, 0.53), (r * 0.88, 0.57), (r * 0.7, 0.6), (r * 0.5, 0.615)]
    return np.interp(ly, [p[1] for p in pts], [p[0] for p in pts]) - 0.007

def fit_inside(P, idx, wt):
    """Keep the trunk inside the clothes' trunk layer (squeezed 0.9 x 0.64): softly pulled in toward its axis."""
    trunkw = np.zeros(len(P), np.float32)
    for b in ("hips", "torso", "head"):
        trunkw += (wt * (idx == BI[b])).sum(1)
    ly = P[:, 1] - 0.95
    R = shirt_r(ly); a = R * 0.9; b = R * 0.64
    q = np.sqrt((P[:, 0] / a) ** 2 + (P[:, 2] / b) ** 2)
    k0 = 0.86
    q2 = np.where(q > k0, k0 + (1 - k0) * np.tanh((q - k0) / (1 - k0)), q)
    on = sstep(P[:, 1], 0.99, 1.04) * (1 - sstep(P[:, 1], 1.49, 1.53)) * sstep(trunkw, 0.35, 0.7)
    f = 1 + on * (q2 / np.maximum(q, 1e-6) - 1)
    out = P.copy(); out[:, 0] *= f; out[:, 2] *= f
    return out

def make_body(g, skin):
    v, f = mesh_field(lambda P: body_field(P, g), (-0.64, -0.02, -0.17), (0.64, 1.72, 0.18), 0.0055, "body_" + g)
    o = to_blender("body_" + g, v, f)
    remesh(o, 5200, 0.005)
    P = gco(o)
    idx, wt = weights(P, g)
    R = fit_inside(unpose(P, idx, wt, g), idx, wt)
    set_gco(o, R)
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
    f = g == "f"
    d = ellipsoid(P, (0, 0.0, 0.0), (0.134, 0.136, 0.136))  # cranium (inside the 0.14 sphere hair sits on)
    jaw = ellipsoid(P, (0, -0.045, 0.035), (0.092, 0.085, 0.10) if not f else (0.084, 0.078, 0.094))
    d = smin(d, jaw, 0.05)
    d = smin(d, ellipsoid(P, (0, -0.092, 0.084), (0.038, 0.032, 0.03) if not f else (0.032, 0.028, 0.026)), 0.035)  # chin
    for s in (1, -1):
        d = smin(d, ellipsoid(P, (s * 0.062, -0.035, 0.085), (0.034, 0.03, 0.03)), 0.03)  # cheeks
        d = smin(d, ellipsoid(P, (s * 0.075, -0.07, 0.04), (0.028, 0.03, 0.05) if not f else (0.022, 0.025, 0.045)), 0.03)  # jaw angle
    # Brow ridge, eye sockets, eyes.
    d = smin(d, rcone(P, (-0.05, 0.028, 0.122), (0.05, 0.028, 0.122), 0.017 if not f else 0.013, 0.017 if not f else 0.013), 0.025)
    for s in (1, -1):
        d = smax(d, -ellipsoid(P, (s * 0.044, 0.004, 0.142), (0.03, 0.02, 0.026)), 0.016)
        d = smin(d, ellipsoid(P, (s * 0.044, 0.004, 0.112), (0.0185, 0.0185, 0.0185)), 0.004)
    # Nose.
    d = smin(d, rcone(P, (0, 0.02, 0.128), (0, -0.026, 0.158 if not f else 0.152), 0.008, 0.013 if not f else 0.011), 0.012)
    for s in (1, -1): d = smin(d, ellipsoid(P, (s * 0.012, -0.03, 0.142), (0.011, 0.009, 0.011)), 0.008)
    # Mouth: lips and the line between them.
    lip = 1.0 if not f else 1.2
    d = smin(d, ellipsoid(P, (0, -0.052, 0.128), (0.026, 0.007 * lip, 0.012)), 0.01)
    d = smin(d, ellipsoid(P, (0, -0.066, 0.124), (0.023, 0.0075 * lip, 0.012)), 0.01)
    d = smax(d, -ellipsoid(P, (0, -0.059, 0.142), (0.024, 0.0018, 0.014)), 0.003)
    # Ears.
    for s in (1, -1):
        ear = ellipsoid(P, (s * 0.126, -0.005, -0.008), (0.011, 0.031, 0.02))
        ear = smax(ear, -ellipsoid(P, (s * 0.136, -0.002, -0.006), (0.006, 0.02, 0.012)), 0.004)
        d = smin(d, ear, 0.012)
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

def rigid(name, fn, lo, hi, step, faces, skin):
    v, f = mesh_field(fn, lo, hi, step, name)
    o = to_blender(name, v, f)
    remesh(o, faces, step)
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
    rigid("head_" + g, lambda P: head_field(P, g), (-0.16, -0.16, -0.16), (0.16, 0.16, 0.19), 0.0025, 1500, skin)
    for side, sfx in ((1, "L"), (-1, "R")):
        rigid(f"hand{sfx}_{g}", lambda P: hand_field(P, g, side), (-0.06, -0.38, -0.06), (0.06, -0.19, 0.07), 0.0012, 1100, skin)
        rigid(f"foot{sfx}_{g}", lambda P: foot_field(P, g, side), (-0.07, -0.085, -0.09), (0.07, 0.04, 0.21), 0.002, 500, skin)
export("body")
