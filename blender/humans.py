"""The characters' bodies from the owner's two models (blender/humans.py → body.glb, both in one file):

  man   — "Base Male Mesh" by visnik (BlendSwap 18749), CC BY-SA 3.0
  woman — "Woman_model" by Bananaboy (BlendSwap 73627), CC BY 3.0

Each model is scaled to the game's height (1.89 m), remeshed into one closed surface, its face made plain (the
mouth and lips smoothed away, the eye sockets made shallow, the nose and ears kept), cut down to a game's number
of triangles, weighted to the game's bones in its own A-pose (Blender's bone heat) and then put into the game
rig's rest pose (arms hanging at the sides, legs straight down, every joint at the rig's height) bone by bone, so
it runs on CharacterBody's groups through bodyMesh.ts unchanged. Colour is the game's (blue / pink material).

The two source files aren't in the repository (the owner's uploads); run with
  python blender/humans.py -- <outdir> <male .blend> <woman .blend>
"""
import bpy, bmesh, sys, os, math
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props import reset, link, mat, export

ARGS = sys.argv[sys.argv.index("--") + 1:]
SRC = {"m": (ARGS[1], "Base Male Mesh"), "f": (ARGS[2], "womanBody")}
HEIGHT = 1.89
TRIS = int(os.environ.get("TRIS", "7000"))
VOXEL = float(os.environ.get("VOXEL", "0.0045"))

# The game rig (bodyMesh.ts restOf / bodyShape.ts BODY_RIG): keep these in step.
RIG = {"m": {"hipX": 0.09, "inward": 0.065, "armX": 0.22}, "f": {"hipX": 0.095, "inward": 0.1, "armX": 0.18}}
# Every animation stands the legs out by SPLAY (Player, Pedestrians…): the body is fitted in that stance, then
# turned back to the rig's rest.
SPLAY = 0.13
HIP_Y, THIGH, SHIN, SH_Y, UPPER = 0.95, 0.46, 0.46, 1.5, 0.3
WRIST = 0.215      # the wrist below the elbow (the hand's grip is at 0.28)
NECK_Y = 1.6       # the neck's base
TOP_Y = 1.88       # the top of the head
HEAD_CZ = -0.02    # the skull's middle, front to back, from the head joint
SOLE = -0.04       # the sole under the rig's ankle (ankle at 0.03, sole 0.07 under it)

BONES = ["hips", "torso", "head", "thighL", "shinL", "ankleL", "thighR", "shinR", "ankleR", "armL", "foreL", "armR", "foreR"]

def g2b(p):  # game (x, y up, z front) → Blender (x, −z, y)
    p = np.asarray(p, np.float64); return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)
def b2g(p):
    p = np.asarray(p, np.float64); return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)

# ---------------------------------------------------------------- source
def load(g):
    path, name = SRC[g]
    bpy.ops.wm.open_mainfile(filepath=path)
    o = bpy.data.objects[name]
    joints = None
    if g == "f":
        a = bpy.data.objects["woman"]; jw = {}
        for b in a.data.bones:
            jw[b.name] = (np.array(a.matrix_world @ b.head_local), np.array(a.matrix_world @ b.tail_local))
        joints = jw
    for m in list(o.modifiers):
        if m.type == "ARMATURE": o.modifiers.remove(m)
        elif m.type == "SUBSURF": m.levels = 1
    dg = bpy.context.evaluated_depsgraph_get(); e = o.evaluated_get(dg); me = e.to_mesh()
    M = o.matrix_world
    V = np.array([tuple(M @ v.co) for v in me.vertices], np.float64)
    F = [tuple(p.vertices) for p in me.polygons]
    G = b2g(V)
    lo = G[:, 1].min(); k = HEIGHT / (G[:, 1].max() - lo); cx = (G[:, 0].max() + G[:, 0].min()) / 2
    tog = lambda p: (b2g(p) - [cx, lo, 0]) * k
    G = (G - [cx, lo, 0]) * k
    if g == "f":
        J = {n: (tog(h), tog(t)) for n, (h, t) in joints.items()}
        sj = lambda n, i=0: J[n][i] * [1, 1, 1]
        src = {"hip": sj("DEF-thigh.L"), "knee": sj("DEF-shin.01.L"), "ankle": sj("DEF-foot.L"), "toe": sj("DEF-toe.L", 1),
               "shoulder": sj("DEF-upper_arm.L"), "elbow": sj("DEF-forearm.01.L"), "wrist": sj("DEF-hand.L"),
               "neck": sj("DEF-neck"), "head": sj("DEF-head")}
    else:
        # Measured on the model at 1.89 m (front and side views).
        src = {"hip": np.array([0.093, 0.93, 0.0]), "knee": np.array([0.1, 0.52, 0.012]), "ankle": np.array([0.102, 0.085, -0.045]),
               "toe": np.array([0.12, 0.02, 0.12]), "shoulder": np.array([0.225, 1.47, -0.005]), "elbow": np.array([0.52, 1.33, 0.05]),
               "wrist": np.array([0.765, 1.2, 0.1]), "neck": np.array([0.0, 1.58, -0.01]), "head": np.array([0.0, 1.665, -0.005])}
        src = centre_joints(G, src)
    src["ankle"] = np.array([src["ankle"][0], 0.07, src["ankle"][2]])  # the joint 7 cm over the sole (as the rig's)
    bpy.data.objects.remove(o)
    return G, F, src

def slab_centre(G, p, d, r):
    """The middle of the body's cross-section through p across direction d (points within r of p, on p's side)."""
    d = d / np.linalg.norm(d)
    q = G - p
    sel = (np.abs(q @ d) < 0.02) & (np.linalg.norm(q, axis=1) < r) & (G[:, 0] * np.sign(p[0] or 1) > 0.01)
    if sel.sum() < 6: print("few points at", np.round(p, 3), sel.sum()); return p
    a = np.cross(d, [0, 0, 1.0]); a /= np.linalg.norm(a); b = np.cross(d, a)
    pa, pb = q[sel] @ a, q[sel] @ b
    return p + a * (pa.max() + pa.min()) / 2 + b * (pb.max() + pb.min()) / 2

def centre_joints(G, s):
    """Hand-measured joints moved onto the middle of the limbs (each joint where its limb's cross-section centres)."""
    s = {k: v.copy() for k, v in s.items()}
    up = np.array([0, 1.0, 0])
    for _ in range(3):
        s["knee"] = slab_centre(G, s["knee"], up, 0.1)
        c = slab_centre(G, np.array([s["ankle"][0], 0.14, s["ankle"][2]]), up, 0.08); s["ankle"][[0, 2]] = c[[0, 2]]
        c = slab_centre(G, np.array([s["hip"][0], 0.8, s["hip"][2]]), up, 0.12); s["hip"][2] = c[2]
        d = s["wrist"] - s["elbow"]; s["wrist"] = slab_centre(G, s["wrist"], d, 0.06)
        d = s["wrist"] - s["shoulder"]; s["elbow"] = slab_centre(G, s["elbow"], d, 0.09)
        d = s["elbow"] - s["shoulder"]; dn = d / np.linalg.norm(d)
        s["shoulder"] = slab_centre(G, s["shoulder"] + dn * 0.08, d, 0.1) - dn * 0.08
    print("joints:", {k: np.round(v, 3).tolist() for k, v in s.items()})
    return s

# ---------------------------------------------------------------- mesh helpers
def obj_from(name, G, F):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(p) for p in g2b(G)], [], F); me.update()
    o = link(bpy.data.objects.new(name, me))
    return o

def select_only(o):
    for x in bpy.context.view_layer.objects: x.select_set(x == o)
    bpy.context.view_layer.objects.active = o

def apply_mod(o, m):
    select_only(o); bpy.ops.object.modifier_apply(modifier=m.name)

def arrays(o):
    me = o.data
    V = np.zeros(len(me.vertices) * 3); me.vertices.foreach_get("co", V); V = V.reshape(-1, 3)
    E = np.zeros(len(me.edges) * 2, np.int64); me.edges.foreach_get("vertices", E); E = E.reshape(-1, 2)
    return b2g(V), E

def set_co(o, G):
    o.data.vertices.foreach_set("co", g2b(G).ravel().astype(np.float32)); o.data.update()

def smoothed(G, E, idx, iters, shrink=False):
    """Taubin-smoothed copy (λ/μ, no shrinking — or plain Laplacian, which flattens bumps, with shrink) of the
    vertices in idx (the others held)."""
    n = len(G); P = G.copy(); on = np.zeros(n, bool); on[idx] = True
    deg = np.bincount(E.ravel(), minlength=n).astype(np.float64)[:, None]
    for it in range(iters):
        for f in ((0.5,) if shrink else (0.5, -0.53)):
            S = np.zeros_like(P); np.add.at(S, E[:, 0], P[E[:, 1]]); np.add.at(S, E[:, 1], P[E[:, 0]])
            L = S / np.maximum(deg, 1) - P
            P[on] += f * L[on]
    return P

def gauss(G, c, r):
    d = (G - np.asarray(c)) / np.asarray(r)
    return np.exp(-(d * d).sum(1))

# ---------------------------------------------------------------- the plain face
def plain_face(o, g, src):
    """A plain face: the mouth, lips, eyelids and wrinkles smoothed away, then two shallow, smooth eye sockets
    pressed in; the nose and the ears are the model's own."""
    G, E = arrays(o)
    top = G[:, 1].max()
    head = np.where(G[:, 1] > src["neck"][1] + 0.02)[0]
    H = G[head]
    mid = H[np.abs(H[:, 0]) < 0.012]
    band = mid[(mid[:, 1] > top - 0.2) & (mid[:, 1] < top - 0.1)]
    nose = band[band[:, 2].argmax()]
    f = g == "f"
    eyeY = nose[1] + (0.03 if not f else 0.032)
    mouth = (0, nose[1] - (0.042 if not f else 0.04), nose[2] - 0.025)
    S = smoothed(G, E, head, 100)
    w = np.full(len(G), 0.5)
    face = (G[:, 2] > nose[2] - 0.1) & (G[:, 1] > nose[1] - 0.12) & (G[:, 1] < nose[1] + 0.08)
    nosek = gauss(G, (0, nose[1] + 0.012, nose[2] - 0.012), (0.014, 0.032, 0.03))
    w[face] = 0.8
    lower = (G[:, 2] > nose[2] - 0.09) & (G[:, 1] < nose[1] - 0.012) & (G[:, 1] > nose[1] - 0.12)
    w[lower] = 1.0
    w = np.maximum(w, gauss(G, mouth, (0.04, 0.03, 0.05)))
    for s_ in (1, -1):
        w = np.maximum(w, gauss(G, (s_ * 0.033, eyeY, nose[2] - 0.03), (0.03, 0.022, 0.04)))
    w *= 1 - nosek
    ears = np.abs(G[:, 0]) > 0.064
    w[ears & (G[:, 2] < nose[2] - 0.07)] = 0
    keep = np.zeros(len(G), bool); keep[head] = True
    w[~keep] = 0
    out = G + w[:, None] * (S - G)
    # The lips stand out: flattened (a plain, shrinking smoothing) round the mouth.
    S2 = smoothed(G, E, head, 40, True)
    wm = gauss(G, mouth, (0.03, 0.022, 0.05)) * (1 - nosek)
    out = out + wm[:, None] * (S2 - out)
    # …and the front of the mouth pressed back onto a straight line from under the nose to the chin.
    y0, y1 = nose[1] - 0.018, nose[1] - (0.088 if not f else 0.082)
    def front(y):
        m = (np.abs(out[:, 0]) < 0.01) & (np.abs(out[:, 1] - y) < 0.004) & keep_h
        return out[m, 2].max()
    keep_h = np.zeros(len(G), bool); keep_h[head] = True
    z0, z1 = front(y0), front(y1)
    t = np.clip((out[:, 1] - y1) / (y0 - y1), 0, 1)
    line = z1 + (z0 - z1) * t - 2.2 * out[:, 0] ** 2
    inside = (out[:, 1] > y1 - 0.01) & (out[:, 1] < y0 + 0.01) & keep_h & (out[:, 2] > line)
    fall = np.clip(1 - np.abs(out[:, 0]) / 0.05, 0, 1) * np.clip(np.minimum(out[:, 1] - (y1 - 0.01), (y0 + 0.01) - out[:, 1]) / 0.01, 0, 1)
    out[inside, 2] += (line[inside] - out[inside, 2]) * fall[inside]
    out = out + (smoothed(out, E, head, 6) - out) * gauss(G, mouth, (0.04, 0.035, 0.06))[:, None]
    # The sockets: pressed in toward the head's middle, deepest under the brow.
    c = np.array([0, eyeY, nose[2] - 0.1])
    d = out - c; d /= np.linalg.norm(d, axis=1, keepdims=True)
    depth = 0.0
    for s_ in (1, -1):
        depth = depth + (0.0085 if not f else 0.008) * gauss(out, (s_ * (0.032 if not f else 0.031), eyeY - 0.002, nose[2] - 0.035), (0.017, 0.011, 0.03))
    depth = depth * keep
    out = out - d * depth[:, None]
    set_co(o, out)
    print(g, "nose", nose.round(3), "eyes y", round(eyeY, 3))
    return nose[1]

# ---------------------------------------------------------------- weights in the A-pose
def armature(name, heads, tails):
    arm = bpy.data.armatures.new(name); ao = link(bpy.data.objects.new(name, arm))
    select_only(ao); bpy.ops.object.mode_set(mode='EDIT')
    eb = {}
    for b in BONES:
        e = arm.edit_bones.new(b); e.head = tuple(g2b(heads[b])); e.tail = tuple(g2b(tails[b])); eb[b] = e
    for b in BONES:
        if b != "hips": eb[b].parent = eb["hips"]
    bpy.ops.object.mode_set(mode='OBJECT')
    return ao

def mirror(p): return np.array([-p[0], p[1], p[2]])

def source_bones(src, top):
    h, t = {}, {}
    hipC = np.array([0, src["hip"][1], src["hip"][2]])
    h["hips"], t["hips"] = hipC + [0, 0.12, 0], hipC + [0, -0.04, 0]
    h["torso"], t["torso"] = hipC + [0, 0.12, 0], src["neck"]
    h["head"], t["head"] = src["neck"], np.array([0, top, src["head"][2]])
    for k, f in (("L", lambda p: p), ("R", mirror)):
        h["thigh" + k], t["thigh" + k] = f(src["hip"]), f(src["knee"])
        h["shin" + k], t["shin" + k] = f(src["knee"]), f(src["ankle"])
        h["ankle" + k], t["ankle" + k] = f(src["ankle"]), f(src["toe"])
        h["arm" + k], t["arm" + k] = f(src["shoulder"]), f(src["elbow"])
        hand = src["wrist"] + (src["wrist"] - src["elbow"]) / np.linalg.norm(src["wrist"] - src["elbow"]) * 0.1
        h["fore" + k], t["fore" + k] = f(src["elbow"]), f(hand)
    return h, t

def weights(o):
    """n × bones weights from the vertex groups (bone heat)."""
    n = len(o.data.vertices); W = np.zeros((n, len(BONES)))
    gi = {vg.index: BONES.index(vg.name) for vg in o.vertex_groups if vg.name in BONES}
    for v in o.data.vertices:
        for ge in v.groups:
            if ge.group in gi: W[v.index, gi[ge.group]] = ge.weight
    s = W.sum(1)
    bad = s < 1e-6
    print("unweighted", int(bad.sum()))
    return W, bad

# ---------------------------------------------------------------- into the rig's rest pose
def rot_between(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b)
    v = np.cross(a, b); c = float(a @ b)
    if np.linalg.norm(v) < 1e-9: return np.eye(3)
    K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + K + K @ K / (1 + c)

def rz(a):
    c, s = math.cos(a), math.sin(a); return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]])

def target_joints(g, splay=0.0):
    r = RIG[g]; T = {}
    for s, k in ((1, "L"), (-1, "R")):
        hip = np.array([s * r["hipX"], HIP_Y, 0]); R = rz(-s * (r["inward"] - splay))
        knee = hip + R @ [0, -THIGH, 0]; ankle = knee + R @ [0, -SHIN, 0]
        sh = np.array([s * r["armX"], SH_Y, 0]); el = sh + [0, -UPPER, 0]; wr = el + [0, -WRIST, 0]
        T.update({"hip" + k: hip, "knee" + k: knee, "ankle" + k: ankle, "shoulder" + k: sh, "elbow" + k: el, "wrist" + k: wr})
    return T

def segment(P, a0, a1, b0, b1, stretch_end=True):
    """Points of a limb segment a0→a1 moved onto b0→b1: turned with it, stretched along it (only up to a1 when
    stretch_end — the hand or foot past the end keeps its size)."""
    da = a1 - a0; La = np.linalg.norm(da); u = da / La
    Lb = np.linalg.norm(b1 - b0); R = rot_between(da, b1 - b0)
    rel = P - a0; t = rel @ u
    t2 = np.where(t <= La, t * Lb / La, Lb + (t - La)) if stretch_end else t * Lb / La
    rel2 = rel + (t2 - t)[:, None] * u
    return b0 + rel2 @ R.T

def repose(G, W, g, src):
    T = target_joints(g, SPLAY)
    top = G[:, 1].max()
    out = {}
    # Trunk (hips, torso): straight up the middle, heights mapped joint to joint; across unchanged.
    ys = [src["hip"][1] - 1, src["hip"][1], src["shoulder"][1], src["neck"][1], src["neck"][1] + 1]
    yt = [HIP_Y - 1, HIP_Y, SH_Y, NECK_Y, NECK_Y + 1]
    tr = G.copy(); tr[:, 1] = np.interp(G[:, 1], ys, yt); tr[:, 2] = G[:, 2] - src["hip"][2] * 0
    out["hips"] = out["torso"] = tr
    # The head straight over the neck: its skull's middle (above the eyes) HEAD_CZ from the head joint, front to back,
    # as the hair, hats and glasses are fitted (the woman's model held hers well forward).
    band = (G[:, 1] > top - 0.07) & (G[:, 1] < top - 0.03)
    cz = (G[band, 2].min() + G[band, 2].max()) / 2
    print(g, "skull middle z", round(cz, 3), "→", HEAD_CZ)
    out["head"] = G + [0, TOP_Y - top, HEAD_CZ - cz]
    for s, k in ((1, "L"), (-1, "R")):
        f = (lambda p: p) if s > 0 else mirror
        hip, knee, ank, toe = f(src["hip"]), f(src["knee"]), f(src["ankle"]), f(src["toe"])
        sh, el, wr = f(src["shoulder"]), f(src["elbow"]), f(src["wrist"])
        out["thigh" + k] = segment(G, hip, knee, T["hip" + k], T["knee" + k], False)
        out["shin" + k] = segment(G, knee, ank, T["knee" + k], T["ankle" + k])
        # The foot: moved with the ankle, kept level and pointing forward.
        out["ankle" + k] = G - ank + T["ankle" + k]
        out["arm" + k] = segment(G, sh, el, T["shoulder" + k], T["elbow" + k], False)
        out["fore" + k] = segment(G, el, wr, T["elbow" + k], T["wrist" + k])
    # Standing, then the legs turned back in by SPLAY about the hips (the rig's rest).
    for s, k in ((1, "L"), (-1, "R")):
        R = rz(-s * SPLAY); hip = T["hip" + k]
        for b in ("thigh", "shin", "ankle"):
            out[b + k] = hip + (out[b + k] - hip) @ R.T
    P = np.zeros_like(G); ws = W.sum(1, keepdims=True)
    for i, b in enumerate(BONES):
        P += W[:, i:i + 1] * out[b]
    return P / np.maximum(ws, 1e-9)

def limit4(W):
    idx = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, idx, 1)
    w /= np.maximum(w.sum(1, keepdims=True), 1e-9)
    return idx, w

# ---------------------------------------------------------------- build
def build(g, G0, F, src, skin):
    o = obj_from("src_" + g, G0, F)
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.holes_fill(bm, edges=bm.edges, sides=200)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    print(g, "open edges left", sum(1 for e in bm.edges if e.is_boundary), "non-manifold", sum(1 for e in bm.edges if not e.is_manifold))
    bm.to_mesh(o.data); bm.free()
    # One closed surface (the open mouth and eyes, inner parts gone), then the plain face, then fewer triangles.
    rm = o.modifiers.new("remesh", 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = VOXEL; rm.adaptivity = 0
    apply_mod(o, rm)
    # Keep only the biggest piece (the remesher may leave specks).
    select_only(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    bm = bmesh.new(); bm.from_mesh(o.data); bm.verts.ensure_lookup_table()
    comp = {}; label = [-1] * len(bm.verts); c = 0
    for v in bm.verts:
        if label[v.index] >= 0: continue
        stack = [v]; label[v.index] = c; size = 0
        while stack:
            x = stack.pop(); size += 1
            for e in x.link_edges:
                y = e.other_vert(x)
                if label[y.index] < 0: label[y.index] = c; stack.append(y)
        comp[c] = size; c += 1
    big = max(comp, key=comp.get)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if label[v.index] != big], context='VERTS')
    bm.to_mesh(o.data); bm.free()
    print(g, "remeshed", len(o.data.vertices), "verts, pieces", len(comp))
    plain_face(o, g, src)
    # Fewer triangles — the head keeps more of them (decimated less) so the face stays smooth.
    Gd, _ = arrays(o)
    vg = o.vertex_groups.new(name="dense")
    wv = 1 - (1 - float(os.environ.get("HEADW", "0.4"))) * np.clip((Gd[:, 1] - (src["neck"][1] - 0.02)) / 0.06, 0, 1)
    for i in range(len(wv)): vg.add([i], float(wv[i]), 'REPLACE')
    n = len(o.data.polygons) * 2 if len(o.data.polygons[0].vertices) == 4 else len(o.data.polygons)
    dm = o.modifiers.new("dec", 'DECIMATE'); dm.ratio = min(1, TRIS / n); dm.use_collapse_triangulate = True
    dm.vertex_group = "dense"; dm.vertex_group_factor = float(os.environ.get("HEADK", "1"))
    apply_mod(o, dm)
    o.vertex_groups.clear()
    # (Decimation leaves small crinkles: a light smoothing over everything, and the normals put right.)
    Gd, Ed = arrays(o); set_co(o, smoothed(Gd, Ed, np.arange(len(Gd)), 3))
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    Gd, _ = arrays(o); fy = np.array([Gd[list(p.vertices), 1].mean() for p in o.data.polygons]); print(g, "head tris", int((fy > src["neck"][1]).sum()))
    print(g, "faces", len(o.data.polygons))
    # Weights in the source pose.
    top = arrays(o)[0][:, 1].max()
    heads, tails = source_bones(src, top)
    ao = armature("srcrig_" + g, heads, tails)
    select_only(o); ao.select_set(True); bpy.context.view_layer.objects.active = ao
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    W, bad = weights(o)
    G, E = arrays(o)
    if bad.any():  # nearest weighted neighbour
        for it in range(20):
            if not bad.any(): break
            S = np.zeros_like(W); cnt = np.zeros(len(W))
            for a, b in ((0, 1), (1, 0)):
                ok = ~bad[E[:, b]]; np.add.at(S, E[ok, a], W[E[ok, b]]); np.add.at(cnt, E[ok, a], 1)
            fill = bad & (cnt > 0); W[fill] = S[fill] / cnt[fill, None]; bad = bad & ~fill
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    # Round the shoulders the weights change gently from the trunk to the arm, so the top of the shoulder follows
    # the arm down a little instead of standing up like a pad.
    near = np.zeros(len(G))
    for f_ in (lambda p: p, mirror):
        near = np.maximum(near, np.clip(1 - np.linalg.norm(G - f_(src["shoulder"]), axis=1) / float(os.environ.get("SHR", "0.16")), 0, 1))
    deg = np.bincount(E.ravel(), minlength=len(G)).astype(float)[:, None]
    for it in range(int(os.environ.get("SHIT", "25"))):
        S_ = np.zeros_like(W); np.add.at(S_, E[:, 0], W[E[:, 1]]); np.add.at(S_, E[:, 1], W[E[:, 0]])
        W = W + near[:, None] * (S_ / np.maximum(deg, 1) - W)
    W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
    P = repose(G, W, g, src)
    o.parent = None; o.modifiers.clear(); o.vertex_groups.clear()
    set_co(o, P)
    o.name = o.data.name = "body_" + g
    for p in o.data.polygons: p.use_smooth = True
    # The game's armature (stub bones at the rig's joints; the game uses its own rest places) and the weights.
    T = target_joints(g)
    h = {"hips": [0, HIP_Y, 0], "torso": [0, HIP_Y, 0], "head": [0, 1.75, 0]}
    for k in "LR":
        h.update({"thigh" + k: T["hip" + k], "shin" + k: T["knee" + k], "ankle" + k: T["ankle" + k],
                  "arm" + k: T["shoulder" + k], "fore" + k: T["elbow" + k]})
    h = {b: np.asarray(v, float) for b, v in h.items()}
    rig = armature("rig_" + g, h, {b: v + [0, 0.05, 0] for b, v in h.items()})
    idx, w = limit4(W)
    groups = [o.vertex_groups.new(name=b) for b in BONES]
    for i in range(len(P)):
        for j in range(4):
            if w[i, j] > 1e-3: groups[idx[i, j]].add([i], float(w[i, j]), 'REPLACE')
    o.parent = rig
    md = o.modifiers.new("arm", 'ARMATURE'); md.object = rig
    o.data.materials.clear(); o.data.materials.append(skin)
    return o

loaded = {g: load(g) for g in ("m", "f")}
reset()
skin = mat("skin", (0.8, 0.8, 0.8), 0.62)
for g in ("m", "f"):
    G, F, src = loaded[g]
    build(g, G, F, src, skin)
for o in list(bpy.data.objects):
    if o.name.startswith("srcrig_"): bpy.data.objects.remove(o)
export("body")
