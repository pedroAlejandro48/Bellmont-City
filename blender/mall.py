"""Bell Mall's second floor goods (mall.glb): bags, suitcases, watches, electronics and wall clocks.

All in the game's frame (x right, y up, z front — G() turns it into Blender's). Node names (the game looks them up):
  backpack1..5          the bag, in the torso's frame as worn (back panel at z -0.11, top ~0.56; the torso group's
                        origin), its grab handle at BACKPACK_GRIP
  backpack1Straps..5    the shoulder straps, over the torso's shoulders (only drawn while worn)
  purseS1..5            small shoulder purses: origin at the top of the strap's loop (on the shoulder / in the hand),
  purseB1..5            big purses (totes)        the bag hanging below, its thickness along x
  caseS1..5, caseB1..5  suitcases: origin on the floor under the middle of the back wheels' axle, the case in front
                        (+z), its handle side at the back; caseS1Handle.. the telescopic handle, retracted (the game
                        lifts it by CASE_EXT)
  watch1..10            round the wrist: ring round the y axis (the forearm's), the face on +x; watchPillow (display)
  phoneM, laptop + laptopLid (hinged at the back edge), buds_<c>, headset_<c>, speaker_<c>  (c: white black blue pink)
  clock_<c> (rim colours red blue black wood) + clockHour / clockMinute / clockSecond (pivot at the middle, pointing up)
Run: python blender/mall.py -- <outdir>
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props import *  # noqa: F401,F403
import bmesh

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def G(x, y, z): return (x, -z, y)

def bc(name, c, size, m, bev=0.0, seg=2):
    return box(name, (size[0], size[2], size[1]), G(*c), m, bevel=bev, seg=seg)

def tube(name, pts, r, m, res=3, flat=1.0):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = res; cu.use_fill_caps = True
    sp = cu.splines.new('POLY'); sp.points.add(len(pts) - 1)
    for p, q in zip(sp.points, pts): p.co = (*G(*q), 1)
    o = bpy.data.objects.new(name, cu); bpy.context.collection.objects.link(o)
    for x in bpy.context.selected_objects: x.select_set(False)
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.convert(target='MESH')
    o = bpy.context.active_object; o.data.materials.clear(); o.data.materials.append(m); smooth(o); box_uv(o, 8); return o

def smooth_path(pts, n=6):
    """Catmull-Rom through the points, n samples a span: straps run in smooth curves."""
    P = [Vector(p) for p in pts]; out = []
    for i in range(len(P) - 1):
        p0, p1, p2, p3 = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
        for k in range(n):
            t = k / n
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-1]); return [tuple(v) for v in out]

def strap(name, pts, w, t, m, n=6):
    """A flat band (w wide, t thick) along the points, its width square to the path and to `side` (the band's normal
    points away from the body: taken as the horizontal direction out from the middle line x=0, z~0)."""
    path = [Vector(p) for p in smooth_path(pts, n)]
    bm = bmesh.new(); rows = []
    for i, p in enumerate(path):
        tg = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        out = Vector((p.x * 0.3, 0, p.z)); out = out - tg * out.dot(tg)
        if out.length < 1e-4: out = Vector((0, 0, 1))
        out.normalize(); side = tg.cross(out).normalized()
        row = []
        for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            q = p + side * (a * w / 2) + out * (b * t / 2)
            row.append(bm.verts.new(G(*q)))
        rows.append(row)
    for i in range(len(rows) - 1):
        A, B = rows[i], rows[i + 1]
        for k in range(4): bm.faces.new((A[k], A[(k + 1) % 4], B[(k + 1) % 4], B[k]))
    bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj(name, bm, m); smooth(o, 0.9); box_uv(o, 8); return o

def soft(name, size, c, m, bev=0.02, bulge=0.0, tile=0.25, taper=0.0):
    """A soft bag body: a rounded box, its big faces bulged out a little (front/back along z), `taper` narrowing the top."""
    o = bc(name, c, size, m, bev, 4)
    md = o.modifiers.new("s", 'SUBSURF'); md.levels = 1; apply_mods(o)
    sx, sy, sz = size; cx, cy, cz = G(*c)
    for v in o.data.vertices:
        gx, gy, gz = v.co.x - 0, v.co.z, -v.co.y          # local game coords (object at its centre)
        u = gx / (sx / 2); w = gy / (sy / 2)
        k = (1 - min(1, u * u)) * (1 - min(1, w * w))
        gz *= 1 + bulge * k
        gx *= 1 - taper * (w * 0.5 + 0.5)
        v.co = Vector((gx, -gz, gy))
    smooth(o, 1.0); box_uv(o, 1 / tile); return o

# ---------------------------------------------------------------- pictures
def lin(hexs):
    h = hexs.lstrip('#'); return np.array([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])

def pattern(kind, a, b, n=256, c=None):
    """n×n tiling pictures (linear RGB): solid, stripes, dots, check, plaid, camo, leopard, quilt, herring, ridge."""
    A, B = lin(a), lin(b); C = lin(c) if c else B
    yy, xx = np.mgrid[0:n, 0:n] / n
    img = np.ones((n, n, 3)) * A
    def put(mask, col): img[mask] = col
    if kind == "stripes": put(((xx * 6) % 1) < 0.5, B)
    elif kind == "pin": put(((xx * 10) % 1) < 0.12, B)
    elif kind == "dots":
        for ox in (0, 0.5):
            d = ((xx * 4 + ox) % 1 - 0.5) ** 2 + ((yy * 4 + ox) % 1 - 0.5) ** 2
            put(d < 0.03, B)
    elif kind == "check": put((np.floor(xx * 8) + np.floor(yy * 8)) % 2 == 1, B)
    elif kind == "plaid":
        h = ((xx * 4) % 1) < 0.28; v = ((yy * 4) % 1) < 0.28
        img[h | v] = (A + B) / 2; img[h & v] = B
        put((((xx * 4) % 1 > 0.62) & ((xx * 4) % 1 < 0.66)) | (((yy * 4) % 1 > 0.62) & ((yy * 4) % 1 < 0.66)), C)
    elif kind == "camo":
        f = noise2(n, n, 48, 3); g = noise2(n, n, 36, 3)
        img[f > 0.55] = B; img[g > 0.6] = C; img[(f < 0.35)] = (A * 0.6)
    elif kind == "leopard":
        rng = np.random.default_rng(3)
        for _ in range(42):
            cx, cy, r = rng.random(), rng.random(), 0.03 + rng.random() * 0.03
            for ox in (-1, 0, 1):
                for oy in (-1, 0, 1):
                    d = np.sqrt((xx - cx - ox) ** 2 + ((yy - cy - oy) * 1.3) ** 2)
                    ring = (d < r) & (d > r * 0.55); img[ring] = B
                    img[d <= r * 0.55] = A * 0.78 + B * 0.22
    elif kind == "quilt":
        u = (xx + yy) * 5 % 1; v = (xx - yy) * 5 % 1
        img = img * (0.82 + 0.18 * np.minimum(1, np.minimum(u, 1 - u)[..., None] * 8 * np.minimum(v, 1 - v)[..., None] * 8))
        put((u < 0.04) | (v < 0.04), A * 0.55)
    elif kind == "herring":
        put(((xx * 8 + np.abs(((yy * 8) % 1) - 0.5) * 2) % 1) < 0.5, B)
    # (a little weave so no fabric is flat colour)
    img = img * (0.94 + 0.06 * noise2(n, n, 40, 2)[..., None])
    return img

_imgs = {}
def pmat(name, kind, a, b="#000000", rough=0.75, metal=0.0, c=None):
    if kind == "solid": return mat(name, srgb(a), rough, metal)
    img = tex_image(name + "_pic", pattern(kind, a, b, c=c))
    return mat(name, (1, 1, 1), rough, metal, image=img)

# ---------------------------------------------------------------- shared materials
def shared():
    M = {}
    M["gold"] = mat("m_gold", srgb('#d8b45a'), 0.25, 1.0)
    M["rose"] = mat("m_rose", srgb('#d9a090'), 0.25, 1.0)
    M["steel"] = mat("m_steel", srgb('#c5c9d0'), 0.22, 1.0)
    M["black"] = mat("m_blackPlastic", srgb('#1b1c1f'), 0.45)
    M["zip"] = mat("m_zip", srgb('#2a2b2e'), 0.5, 0.3)
    M["rubber"] = mat("m_rubber", srgb('#1a1a1a'), 0.85)
    M["glass"] = mat("m_watchGlass", srgb('#ffffff'), 0.05, 0.0, alpha=0.18)
    M["screen"] = mat("m_screen", srgb('#0d1016'), 0.15)
    M["white"] = mat("m_whiteFace", srgb('#f6f6f2'), 0.5)
    M["hand"] = mat("m_hands", srgb('#111111'), 0.4)
    M["red"] = mat("m_secondHand", srgb('#c4282b'), 0.4)
    return M

# ---------------------------------------------------------------- backpacks
BACKPACKS = [
    # (name, body kind, a, b, c, trim, style)
    ("classic", "solid", "#24345c", None, None, "#9aa3ad", "pocket"),
    ("sport", "solid", "#c3282e", None, None, "#151515", "sport"),
    ("camo", "camo", "#5c6a3a", "#3b3a26", "#8a8456", "#2d2a1f", "pocket"),
    ("rolltop", "solid", "#c8992e", None, None, "#6b4426", "rolltop"),
    ("mini", "dots", "#f2a7c3", "#ffffff", None, "#ffffff", "mini"),
]
def backpack(i, spec, M):
    name, kind, a, b, c, trim, style = spec
    body = pmat(f"bp{i}_body", kind, a, b or "#000000", 0.8, c=c)
    tr = mat(f"bp{i}_trim", srgb(trim), 0.7)
    s = 0.82 if style == "mini" else 1.0
    W, H, D = 0.31 * s, 0.42 * s, 0.15 * s
    top = 0.54 if style != "mini" else 0.50
    cy = top - H / 2; cz = -0.11 - D / 2 - 0.005
    parts = [soft("bpBody", (W, H, D), (0, cy, cz), body, 0.045 * s, 0.18, 0.2, 0.08)]
    # a back panel (padded, darker) and the top grab handle
    parts.append(soft("bpBack", (W * 0.92, H * 0.9, 0.025), (0, cy, -0.112), tr, 0.012, 0.3))
    parts.append(tube("bpGrip", smooth_path([(-0.04 * s, top - 0.01, cz + 0.02), (-0.03 * s, top + 0.04, cz + 0.02), (0.03 * s, top + 0.04, cz + 0.02), (0.04 * s, top - 0.01, cz + 0.02)], 5), 0.008, tr))
    if style in ("pocket", "sport", "mini"):
        pw, ph = W * 0.78, H * 0.42
        parts.append(soft("bpPocket", (pw, ph, 0.05 * s), (0, cy - H * 0.2, cz - D / 2 - 0.01), body, 0.02, 0.3))
        parts.append(bc("bpZip", (0, cy - H * 0.2 + ph / 2 - 0.02, cz - D / 2 - 0.036), (pw * 0.9, 0.008, 0.006), M["zip"]))
        parts.append(bc("bpPull", (pw * 0.3, cy - H * 0.2 + ph / 2 - 0.035, cz - D / 2 - 0.04), (0.012, 0.028, 0.004), tr))
    # the main zip round the top
    if style != "rolltop":
        parts.append(tube("bpMainZip", smooth_path([(-W / 2 + 0.01, cy - H * 0.05, cz - D * 0.2), (-W * 0.35, top - 0.005, cz - D * 0.25), (W * 0.35, top - 0.005, cz - D * 0.25), (W / 2 - 0.01, cy - H * 0.05, cz - D * 0.2)], 6), 0.005, M["zip"]))
    if style == "sport":
        parts.append(soft("bpBottom", (W * 1.01, H * 0.22, D * 1.02), (0, top - H + H * 0.1, cz), tr, 0.04, 0.15))
        for k in (-1, 1):
            parts.append(bc("bpStripe", (k * 0.035, cy - H * 0.2, cz - D / 2 - 0.037), (0.012, H * 0.38, 0.004), mat(f"bp{i}_white", srgb('#f4f4f4'), 0.6)))
    if style == "rolltop":
        parts.append(tube("bpRoll", [(-W / 2, top + 0.025, cz), (W / 2, top + 0.025, cz)], 0.03, body))
        for k in (-1, 1):
            parts.append(bc("bpBuckleStrap", (k * 0.08, top - 0.1, cz - D / 2 - 0.006), (0.022, 0.22, 0.006), tr))
            parts.append(bc("bpBuckle", (k * 0.08, top - 0.19, cz - D / 2 - 0.012), (0.03, 0.022, 0.008), M["gold"]))
    if style == "mini":
        parts.append(sphere("bpCharm", 0.018, G(W * 0.35, cy - H * 0.2 + 0.08, cz - D / 2 - 0.045), mat(f"bp{i}_charm", srgb('#ffffff'), 0.9)))
    node(f"backpack{i}", parts)
    # the straps: from the top of the back panel over the shoulders, down the chest, under the arms to the bottom corners
    straps = []
    for k in (-1, 1):
        pts = [(k * 0.065, top - 0.03, -0.12), (k * 0.075, 0.6, -0.075), (k * 0.08, 0.632, 0.0), (k * 0.083, 0.6, 0.075),
               (k * 0.09, 0.5, 0.105), (k * 0.1, 0.33, 0.108), (k * 0.125, 0.2, 0.075), (k * 0.14, 0.15, -0.02), (k * 0.12 * s, top - H + 0.03, -0.12)]
        straps.append(strap("bpStrap", pts, 0.05, 0.012, tr))
        straps.append(bc("bpAdjust", (k * 0.12, 0.215, 0.08), (0.03, 0.012, 0.012), M["black"]))
    node(f"backpack{i}Straps", straps)

# ---------------------------------------------------------------- purses
PURSE_S = [
    ("flap", "solid", "#141414", None, "#141414", "gold"),
    ("saddle", "solid", "#b07a4a", None, "#7a4e2c", "gold"),
    ("quilted", "quilt", "#b3242c", None, "#b3242c", "chain"),
    ("stripe", "stripes", "#f4f1ea", "#1f2e5a", "#1f2e5a", "steel"),
    ("leopard", "leopard", "#d4a35a", "#2a1c12", "#3a281a", "gold"),
]
PURSE_B = [
    ("tote", "solid", "#6b4329", None, "#4c2e1c"),
    ("check", "check", "#d9c7a3", "#7a5c3b", "#7a5c3b"),
    ("canvas", "stripes", "#f1ede2", "#23345e", "#c8a46a"),
    ("emerald", "solid", "#1d6a4a", None, "#124432"),
    ("plaid", "plaid", "#8e1d22", "#1b1b1b", "#1b1b1b"),
]
def split_strap(name, parts, drop, strap_names):
    """The bag (origin: the middle of its top) and its strap loop (name + "Strap": ends on the bag's top, its top at
    y = drop) as two nodes: worn, the game lays its own strap over the clothes; loose or in the hand it shows this one."""
    for o in parts: o.location.z += drop
    strap = [o for o in parts if o.name.split(".")[0] in strap_names]
    node(name, [o for o in parts if o not in strap]); node(name + "Strap", strap)

def purse_small(i, spec, M):
    name, kind, a, b, strapc, hw = spec
    body = pmat(f"ps{i}_body", kind, a, b or "#000000", 0.55)
    sm = mat(f"ps{i}_strap", srgb(strapc), 0.6)
    W, H, D = 0.22, 0.15, 0.055           # (width along z, height, thickness along x)
    drop = 0.4                              # (from the strap's top to the bag's top)
    bt = -drop
    if name == "saddle":
        o = soft("psBody", (D, H, W), (0, bt - H / 2, 0), body, 0.06, 0.15, 0.25)
        for v in o.data.vertices:          # rounded bottom: a half moon
            gy, gz = v.co.z, -v.co.y
            k = max(0.0, (-(gy - (bt - H / 2)) / (H / 2)))
            v.co.y = -gz * (1 - 0.35 * k * k)
        parts = [o]
    else:
        parts = [soft("psBody", (D, H, W), (0, bt - H / 2, 0), body, 0.018, 0.12, 0.2 if kind != "quilt" else 0.12)]
    if name in ("flap", "quilted", "leopard"):
        parts.append(soft("psFlap", (0.012, H * 0.62, W * 1.01), (D / 2 + 0.004, bt - H * 0.3, 0), body, 0.006, 0.0, 0.2))
        clasp = M["gold"] if hw in ("gold", "chain") else M["steel"]
        parts.append(bc("psClasp", (D / 2 + 0.012, bt - H * 0.55, 0), (0.008, 0.022, 0.03), clasp, 0.003))
    if name == "stripe":
        parts.append(bc("psZip", (0, bt - 0.002, 0), (D * 0.6, 0.006, W * 0.9), M["zip"]))
    if name == "saddle":
        parts.append(bc("psBuckle", (D / 2 + 0.004, bt - H * 0.45, 0), (0.006, 0.03, 0.03), M["gold"], 0.002))
    # the strap: a loop from the bag's top corners up to its top (the origin)
    ends = [(0, bt + 0.005, -W / 2 + 0.02), (0, bt * 0.55, -0.08), (0, -0.03, -0.045), (0, 0.0, 0.0), (0, -0.03, 0.045), (0, bt * 0.55, 0.08), (0, bt + 0.005, W / 2 - 0.02)]
    if hw == "chain":
        pts = smooth_path(ends, 10)
        for k, p in enumerate(pts[:-1]):
            q = pts[k + 1]; mid = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)
            bpy.ops.mesh.primitive_torus_add(major_radius=0.008, minor_radius=0.0024, major_segments=10, minor_segments=5, location=G(*mid))
            t = bpy.context.active_object; t.name = "psLink"
            d = Vector(G(*q)) - Vector(G(*p)); t.rotation_mode = 'QUATERNION'
            qq = Vector((1, 0, 0)).rotation_difference(d.normalized())
            t.rotation_quaternion = qq
            if k % 2: t.rotation_quaternion = qq @ Quaternion((1, 0, 0), math.pi / 2)
            t.data.materials.append(M["gold"]); parts.append(t)
    else:
        parts.append(strap("psStrap", ends, 0.02, 0.005, sm))
    for k in (-1, 1):
        parts.append(bc("psRing", (0, bt + 0.006, k * (W / 2 - 0.02)), (0.012, 0.014, 0.014), M["gold"] if hw != "steel" else M["steel"], 0.003))
    split_strap(f"purseS{i}", parts, drop, ("psStrap", "psLink"))

def purse_big(i, spec, M):
    name, kind, a, b, hc = spec
    body = pmat(f"pb{i}_body", kind, a, b or "#000000", 0.6)
    hm = mat(f"pb{i}_handle", srgb(hc), 0.55)
    W, H, D = 0.38, 0.29, 0.09
    drop = 0.24; bt = -drop
    parts = [soft("pbBody", (D, H, W), (0, bt - H / 2, 0), body, 0.02, 0.06, 0.18 if kind != "solid" else 0.25, -0.12)]
    if name == "emerald":
        parts.append(bc("pbPlate", (D / 2 + 0.003, bt - 0.06, 0), (0.004, 0.025, 0.06), M["gold"], 0.002))
    if name == "canvas":
        parts.append(bc("pbTrim", (0, bt - 0.018, 0), (D * 1.04, 0.035, W * 1.02), hm, 0.004))
    # two handles, one each side of the opening, meeting at the top (the origin) when held or over the shoulder
    for s in (-1, 1):
        pts = [(s * D * 0.25, bt + 0.004, -W * 0.28), (s * D * 0.12, bt * 0.45, -0.07), (s * 0.006, -0.008, -0.025), (s * 0.006, 0.0, 0.0),
               (s * 0.006, -0.008, 0.025), (s * D * 0.12, bt * 0.45, 0.07), (s * D * 0.25, bt + 0.004, W * 0.28)]
        parts.append(strap("pbHandle", pts, 0.024, 0.007, hm))
        for k in (-1, 1): parts.append(bc("pbTab", (s * D * 0.25, bt - 0.02, k * W * 0.28), (0.006, 0.05, 0.03), hm, 0.002))
    split_strap(f"purseB{i}", parts, drop, ("pbHandle",))

# ---------------------------------------------------------------- suitcases
CASE_S = [
    ("silver", "hard", "#b8bec6", None),
    ("red", "hard", "#c2262f", None),
    ("navy", "soft", "#22325a", None),
    ("mint", "hard", "#8fd6bf", None),
    ("plaid", "softp", "#2c5b3a", "#d6c17a"),
]
CASE_B = [
    ("graphite", "hard", "#4a4e55", None),
    ("orange", "hard", "#e2702a", None),
    ("olive", "soft", "#5e6a3b", None),
    ("lilac", "hard", "#b9a3d8", None),
    ("vintage", "vintage", "#9b6a3e", None),
]
def suitcase(tag, i, spec, M, big):
    name, kind, a, b = spec
    W, H, D = (0.46, 0.74, 0.29) if big else (0.37, 0.56, 0.23)   # (width along x, height, depth along z)
    wr = 0.035 if big else 0.03
    body = pmat(f"{tag}{i}_body", "plaid" if kind == "softp" else "solid", a, b or "#000000", 0.35 if kind in ("hard",) else 0.8, 0.0, c="#d6c17a" if kind == "softp" else None)
    y0 = wr * 1.25; cz = 0.02 + D / 2       # (the back wheels' axle at z 0: the case in front of it)
    yc = y0 + H / 2
    parts = []
    if kind == "hard":
        o = soft("caseShell", (W, H, D), (0, yc, cz), body, 0.05, 0.05, 0.3)
        parts.append(o)
        for k in range(-2, 3):           # ridges down both faces
            for f in (-1, 1):
                parts.append(bc("caseRidge", (k * W * 0.16, yc, cz + f * (D / 2 + 0.002)), (0.022, H * 0.86, 0.008), body, 0.004))
        parts.append(bc("caseSeam", (0, yc, cz), (W * 1.012, H * 1.012, 0.012), M["black"], 0.01))
    else:
        o = soft("caseShell", (W, H, D), (0, yc, cz), body, 0.06, 0.08, 0.22)
        parts.append(o)
        if kind != "vintage":
            parts.append(soft("casePocket", (W * 0.82, H * 0.55, 0.04), (0, yc - H * 0.08, cz + D / 2 + 0.01), body, 0.02, 0.2, 0.22))
            parts.append(bc("caseZip", (0, yc + H * 0.19, cz + D / 2 + 0.032), (W * 0.74, 0.006, 0.006), M["zip"]))
        parts.append(tube("casePiping", smooth_path([(-W / 2, y0 + 0.04, cz), (-W / 2, y0 + H - 0.04, cz), (W / 2, y0 + H - 0.04, cz), (W / 2, y0 + 0.04, cz)], 3), 0.006, M["black"]))
    if kind == "vintage":
        strapm = mat(f"{tag}{i}_strap", srgb('#4a2e1a'), 0.6)
        for k in (-1, 1):
            parts.append(bc("caseStrap", (k * W * 0.27, yc, cz), (0.035, H * 1.02, D * 1.03), strapm, 0.006))
            parts.append(bc("caseBuckle", (k * W * 0.27, yc + H * 0.18, cz + D / 2 + 0.012), (0.045, 0.035, 0.008), M["gold"], 0.003))
    # side carry handle, feet, the wheels (two at the back; four spinners on big ones), the handle's housing
    parts.append(tube("caseSideGrip", smooth_path([(W / 2 + 0.002, yc - 0.04, cz - 0.06), (W / 2 + 0.03, yc - 0.03, cz - 0.04), (W / 2 + 0.03, yc - 0.03, cz + 0.04), (W / 2 + 0.002, yc - 0.04, cz + 0.06)], 4), 0.01, M["black"]))
    wheels = [(-W / 2 + 0.05, 0.0), (W / 2 - 0.05, 0.0)] + ([(-W / 2 + 0.05, D + 0.0), (W / 2 - 0.05, D + 0.0)] if big else [])
    for wx, wz in wheels:
        parts.append(bc("caseWheelHouse", (wx, y0 + 0.01, wz + 0.02), (0.06, 0.05, 0.06), M["black"], 0.012))
        o = cyl("caseWheel", wr, 0.024, G(wx, wr, wz + 0.005), M["rubber"], 20, rot=(0, math.pi / 2, 0)); smooth(o); parts.append(o)
    if not big:
        for k in (-1, 1): parts.append(bc("caseFoot", (k * (W / 2 - 0.05), y0 - 0.008, cz + D / 2 - 0.03), (0.04, 0.02, 0.03), M["black"], 0.006))
    parts.append(bc("caseTopGrip", (0, y0 + H + 0.01, cz), (0.12, 0.018, 0.028), M["black"], 0.008))
    parts.append(bc("caseHousing", (0, y0 + H - 0.005, 0.03), (W * 0.62, 0.02, 0.04), M["black"], 0.006))
    node(f"{tag}{i}", parts)
    # the telescopic handle, retracted: two rods inside the back, the grip just over the top
    h = []
    for k in (-1, 1): h.append(cyl("caseRod", 0.008, H * 0.95, G(k * W * 0.26, y0 + H - H * 0.95 / 2 + 0.02, 0.03), M["steel"], 12))
    h.append(bc("caseHandleGrip", (0, y0 + H + 0.035, 0.03), (W * 0.62, 0.028, 0.032), M["black"], 0.012))
    node(f"{tag}{i}Handle", h)

# ---------------------------------------------------------------- watches
WATCHES = [
    # (name, case, dial, band kind, band a, band b, shape, size)
    ("diver", "steel", "#101215", "links", "steel", None, "round", 1.0),
    ("heritage", "gold", "#efe3c6", "leather", "#6b3f22", None, "round", 1.0),
    ("field", "black", "#1a1c1a", "canvas", "#55603a", "#3e4729", "round", 1.0),
    ("chrono", "steel", "#1f3c78", "leather", "#151515", None, "round", 1.05),
    ("digital", "black", "#7d8b7a", "rubber", "#141414", None, "square", 1.05),
    ("petite", "rose", "#fbfaf6", "mesh", "rose", None, "round", 0.78),
    ("slim", "steel", "#e9eef2", "links", "steel", None, "round", 0.74),
    ("blush", "gold", "#f2c1cc", "leather", "#e9a7b8", None, "round", 0.8),
    ("tank", "gold", "#eadcb8", "leather", "#141414", None, "rect", 0.82),
    ("smart", "white", "#0c0e12", "rubber", "#9fe0c9", None, "square", 0.9),
]
WRIST_R = 0.058
def watch(i, spec, M):
    name, case, dial, bk, ba, bb, shape, sz = spec
    cm = M[case] if case in M else (M["black"] if case == "black" else mat(f"w{i}_case", srgb('#f2f2f0'), 0.35))
    if case == "black": cm = mat(f"w{i}_case", srgb('#1d1e20'), 0.35, 0.6)
    dm = mat(f"w{i}_dial", srgb(dial), 0.4)
    parts = []
    bw = 0.02 * sz + 0.004
    # the band: a flat ring round the wrist (y axis), slightly oval
    if bk in ("links", "mesh"):
        bandm = M[ba]
    elif bk == "canvas":
        bandm = pmat(f"w{i}_band", "stripes", ba, bb, 0.9)
    else:
        bandm = mat(f"w{i}_band", srgb(ba), 0.85 if bk == "leather" else 0.7)
    bm = bmesh.new(); n = 48; rows = []
    for k in range(n):
        a = 2 * math.pi * k / n
        r0 = WRIST_R + 0.002; r1 = r0 + (0.003 if bk == "mesh" else 0.004)
        ring = []
        for (r, yy) in ((r0, -bw / 2), (r1, -bw / 2), (r1, bw / 2), (r0, bw / 2)):
            x, z = r * math.cos(a) * 1.0, r * math.sin(a) * 0.86
            ring.append(bm.verts.new(G(x, yy, z)))
        rows.append(ring)
    for k in range(n):
        A, B = rows[k], rows[(k + 1) % n]
        for j in range(4): bm.faces.new((A[j], A[(j + 1) % 4], B[(j + 1) % 4], B[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = mesh_obj("watchBand", bm, bandm); smooth(o, 0.5); box_uv(o, 30); parts.append(o)
    if bk == "links":
        for k in range(0, n, 2):
            a = 2 * math.pi * (k + 0.5) / n
            x, z = (WRIST_R + 0.0065) * math.cos(a), (WRIST_R + 0.0065) * math.sin(a) * 0.86
            if x > WRIST_R * 0.7: continue
            parts.append(bc("watchLink", (x, 0, z), (0.004, bw * 0.92, 0.0012), M["steel"] if ba == "steel" else M[ba]))
    # the case on the outside (+x): round, square or rectangular, with the dial, hands, crown and glass
    X = WRIST_R + 0.011
    if shape == "round":
        r = 0.021 * sz
        c = cyl("watchCase", r, 0.011, G(X, 0, 0), cm, 40, rot=(0, math.pi / 2, 0)); smooth(c); parts.append(c)
        d = cyl("watchDial", r * 0.86, 0.002, G(X + 0.0055, 0, 0), dm, 40, rot=(0, math.pi / 2, 0)); parts.append(d)
        g = cyl("watchGlass", r * 0.9, 0.0015, G(X + 0.0068, 0, 0), M["glass"], 40, rot=(0, math.pi / 2, 0)); parts.append(g)
        dial_r = r * 0.86
    else:
        w, hh = (0.034 * sz, 0.04 * sz) if shape == "square" else (0.022 * sz, 0.034 * sz)
        c = bc("watchCase", (X, 0, 0), (0.011, hh, w), cm, 0.006 if shape == "square" else 0.002, 3); parts.append(c)
        d = bc("watchDial", (X + 0.0055, 0, 0), (0.002, hh * 0.82, w * 0.8), dm, 0.004 if shape == "square" else 0.001); parts.append(d)
        dial_r = min(w, hh) * 0.4
    mk = M["hand"] if dial not in ("#101215", "#1a1c1a", "#1f3c78", "#0c0e12") else M["white"]
    if name in ("digital", "smart"):
        seg = mat(f"w{i}_digits", srgb('#1a1a1a' if name == "digital" else '#7ff0c8'), 0.3, emit=None)
        for k, zz in enumerate((-0.009, -0.003, 0.004, 0.01)):
            parts.append(bc("watchDigit", (X + 0.0068, 0.002, zz * sz), (0.0005, 0.012 * sz, 0.004 * sz), seg))
    else:
        for k in range(12):
            a = 2 * math.pi * k / 12; L = 0.004 if k % 3 == 0 else 0.0022
            parts.append(bc("watchMark", (X + 0.0068, math.cos(a) * dial_r * 0.82, math.sin(a) * dial_r * 0.82), (0.0004, L, 0.0012), mk))
        parts.append(bc("watchHourHand", (X + 0.0072, dial_r * 0.22, 0), (0.0004, dial_r * 0.5, 0.0018), mk))
        parts.append(bc("watchMinHand", (X + 0.0074, 0, dial_r * 0.3), (0.0004, 0.0014, dial_r * 0.7), mk))
        if name == "chrono":
            for zz, yy in ((-dial_r * 0.45, 0), (dial_r * 0.45, 0), (0, -dial_r * 0.45)):
                parts.append(cyl("watchSub", dial_r * 0.22, 0.0006, G(X + 0.0068, yy, zz), M["white"], 20, rot=(0, math.pi / 2, 0)))
    crown = cyl("watchCrown", 0.0028, 0.004, G(X, 0, -0.026 * sz if shape != "rect" else -0.016 * sz), cm, 12, rot=(math.pi / 2, 0, 0)); parts.append(crown)
    node(f"watch{i}", parts)

# ---------------------------------------------------------------- electronics, clocks
GADGET = {"white": "#f2f2f0", "black": "#1c1d20", "blue": "#2f6fd6", "pink": "#f08fb4"}
CLOCK_RIMS = {"red": "#c32c2f", "blue": "#2552a8", "black": "#18191c", "wood": "#9a6a3e"}

def gadgets(M):
    # the phone (sold upstairs): a slab with a camera bump, screen on +z
    pm = mat("phoneM_body", srgb('#2b2e34'), 0.3, 0.6)
    p = [bc("phoneBody", (0, 0.0775, 0), (0.074, 0.155, 0.008), pm, 0.0035, 3),
         bc("phoneScreen", (0, 0.0775, 0.0041), (0.068, 0.147, 0.0005), M["screen"], 0.003),
         bc("phoneBump", (-0.018, 0.13, -0.0052), (0.028, 0.028, 0.003), pm, 0.005),
         cyl("phoneLens", 0.005, 0.002, G(-0.023, 0.135, -0.0068), M["screen"], 16, rot=(math.pi / 2, 0, 0)),
         cyl("phoneLens", 0.005, 0.002, G(-0.013, 0.125, -0.0068), M["screen"], 16, rot=(math.pi / 2, 0, 0))]
    node("phoneM", p)
    # the laptop: base (keys, trackpad) and the lid hinged at the back edge (lid closed down flat, screen inside)
    lm = mat("laptop_body", srgb('#b9bdc3'), 0.3, 0.8)
    base = [bc("lapBase", (0, 0.008, 0), (0.32, 0.016, 0.22), lm, 0.004, 3),
            bc("lapKeys", (0, 0.0165, -0.02), (0.27, 0.001, 0.1), mat("laptop_keys", srgb('#26272b'), 0.6)),
            bc("lapPad", (0, 0.0165, 0.06), (0.1, 0.0008, 0.06), mat("laptop_pad", srgb('#a8acb2'), 0.35, 0.6))]
    node("laptop", base)
    lid = [bc("lapLid", (0, 0.022, 0.11 - 0.11), (0.32, 0.008, 0.22), lm, 0.004, 3),
           bc("lapScreen", (0, 0.0177, 0), (0.3, 0.0008, 0.2), M["screen"])]
    for o in lid: o.location.y -= 0.11 * 1  # (the lid built round its hinge: x right, z from the hinge forward)
    root = node("laptopLid", lid)
    root.location = G(0, 0, -0.11)
    for c_name, hexs in GADGET.items():
        cm = mat(f"gadget_{c_name}", srgb(hexs), 0.35)
        # earbuds: the pill case with its lid line and two buds beside it
        e = [soft("budsCase", (0.06, 0.048, 0.026), (0, 0.024, 0), cm, 0.02, 0.0, 0.2),
             bc("budsSeam", (0, 0.036, 0), (0.061, 0.0012, 0.0265), M["black"] if c_name != "black" else M["steel"], 0.0005),
             bc("budsLight", (0, 0.024, 0.0131), (0.004, 0.0016, 0.0006), mat(f"buds_led_{c_name}", srgb('#3fdc70'), 0.3))]
        for k in (-1, 1):
            e.append(sphere("bud", 0.0095, G(k * 0.045, 0.012, 0), cm, 16, 10, scale=(1, 0.85, 1)))
            e.append(cyl("budStem", 0.004, 0.02, G(k * 0.045, 0.012, -0.012), cm, 12, rot=(0, 0, 0)))
        node(f"buds_{c_name}", e)
        # the headset: a padded band over the top, sliders, two big cups with cushions (worn: ears at ±0.09)
        h = []
        arc = [(math.cos(t) * 0.095, 0.07 + math.sin(t) * 0.11, 0) for t in [math.pi * (0.05 + 0.9 * k / 16) for k in range(17)]]
        h.append(tube("hsBand", arc, 0.011, cm))
        h.append(tube("hsPad", [(math.cos(t) * 0.085, 0.07 + math.sin(t) * 0.098, 0) for t in [math.pi * (0.3 + 0.4 * k / 10) for k in range(11)]], 0.012, M["black"]))
        for k in (-1, 1):
            h.append(cyl("hsCup", 0.042, 0.03, G(k * 0.098, 0.05, 0), cm, 32, rot=(0, math.pi / 2, 0)))
            h.append(cyl("hsCushion", 0.038, 0.018, G(k * 0.08, 0.05, 0), M["black"], 32, rot=(0, math.pi / 2, 0)))
            h.append(bar_(f"hsSlider", (k * 0.096, 0.1, 0), (k * 0.1, 0.075, 0), 0.004, M["steel"]))
        node(f"headset_{c_name}", h)
        # the speaker: a round cylinder with a fabric grille and a rubber top with buttons
        grille = mat(f"speaker_grille_{c_name}", tuple(c * 0.72 for c in srgb(hexs)), 0.97)
        s = [cyl("spkBody", 0.04, 0.1, G(0, 0.05, 0), grille, 40), cyl("spkTop", 0.041, 0.012, G(0, 0.104, 0), cm, 40), cyl("spkFoot", 0.041, 0.01, G(0, 0.005, 0), cm, 40)]
        for k in (-1, 0, 1): s.append(cyl("spkBtn", 0.006, 0.003, G(k * 0.016, 0.111, 0), M["black"] if c_name != "black" else M["white"], 16))
        for o in s: smooth(o)
        node(f"speaker_{c_name}", s)
    for c_name, hexs in CLOCK_RIMS.items():
        rm = mat(f"clock_rim_{c_name}", srgb(hexs), 0.45 if c_name != "wood" else 0.7, 0.3 if c_name in ("red", "blue") else 0.0)
        c = []
        bpy.ops.mesh.primitive_torus_add(major_radius=0.165, minor_radius=0.018, major_segments=64, minor_segments=12, location=G(0, 0, 0.02))
        t = bpy.context.active_object; t.name = "clockRim"; t.rotation_euler = (math.pi / 2, 0, 0)
        t.data.materials.append(rm); smooth(t, 1.2); c.append(t)
        c.append(cyl("clockBack", 0.17, 0.02, G(0, 0, 0.01), rm, 64, rot=(math.pi / 2, 0, 0)))
        c.append(cyl("clockFace", 0.152, 0.002, G(0, 0, 0.0215), M["white"], 64, rot=(math.pi / 2, 0, 0)))
        for k in range(60):
            a = 2 * math.pi * k / 60; big = k % 5 == 0
            L = 0.02 if big else 0.008
            o = bc("clockTick", (math.sin(a) * (0.138 - L / 2), math.cos(a) * (0.138 - L / 2), 0.0235), (0.005 if big else 0.0018, L, 0.0008), M["hand"])
            o.rotation_euler = (0, a, 0)
            c.append(o)
        c.append(cyl("clockGlass", 0.153, 0.001, G(0, 0, 0.034), M["glass"], 64, rot=(math.pi / 2, 0, 0)))
        node(f"clock_{c_name}", c)
    # the hands: pivots at the middle, pointing up (+y); the game turns them about z
    node("clockHour", [bc("clockHourHand", (0, 0.035, 0.026), (0.008, 0.09, 0.0015), M["hand"])])
    node("clockMinute", [bc("clockMinHand", (0, 0.05, 0.028), (0.005, 0.125, 0.0015), M["hand"])])
    node("clockSecond", [bc("clockSecHand", (0, 0.045, 0.03), (0.0018, 0.14, 0.001), M["red"]),
                         cyl("clockPin", 0.007, 0.012, G(0, 0, 0.028), M["hand"], 16, rot=(math.pi / 2, 0, 0))])
    # the display cushion a watch sits round on the table
    node("watchPillow", [soft("pillow", (0.06, 0.07, 0.11), (0, 0.035, 0), mat("watch_pillow", srgb('#2c2f36'), 0.95), 0.02, 0.0, 0.2)])

def bar_(name, a, b, r, m, seg=12):
    A = Vector(G(*a)); B = Vector(G(*b)); d = B - A
    o = cyl(name, r, d.length, (A + B) / 2, m, seg)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    smooth(o); return o

from mathutils import Quaternion

def run():
    reset()
    M = shared()
    for i, s in enumerate(BACKPACKS, 1): backpack(i, s, M)
    for i, s in enumerate(PURSE_S, 1): purse_small(i, s, M)
    for i, s in enumerate(PURSE_B, 1): purse_big(i, s, M)
    for i, s in enumerate(CASE_S, 1): suitcase("caseS", i, s, M, False)
    for i, s in enumerate(CASE_B, 1): suitcase("caseB", i, s, M, True)
    for i, s in enumerate(WATCHES, 1): watch(i, s, M)
    gadgets(M)
    export("mall")

run()
