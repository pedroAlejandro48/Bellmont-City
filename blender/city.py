"""City buildings (city.glb), built in Blender in the game's frame (x right, y up, z toward the street).

Every ordinary building is one of 12 looks (4 wall finishes x 3 window styles) on a 13 x 13 m reference footprint
(the game scales it to the building's real 11-14.5 m sides), made of slices stacked to its real height:
  bld{v}_ground_x / bld{v}_ground_z  the 5 m shop floor, its door on the +x or the +z street face
  bld{v}{s}_floor                     one 3 m upper floor (stacked as many times as the building has floors)
  bld{v}{s}_top                       cornice, parapet and the roof with its plant
The +x and +z faces are the street faces (the game turns each building so they face its two streets); -x and -z
are the plain party walls. `backDoor` is the wooden service door some buildings have on a party wall.
For buildings far off (hundreds of them to the horizon) the game draws a plain box with Blender-painted pictures
of the same faces: materials far{v}{s} (upper floors, with a lit-window map), blank{v}, roof, farground{v}{d}.
Window glass carries a lit-window map (8 x 8 cells, about 60% lit): each pane's UVs pick a cell, the game moves
them per floor and building so the lit windows differ."""
from props import *
import bmesh

def G(x, y, z): return (x, -z, y)

SIZE = 13.0
H_FLOOR, H_GROUND = 3.0, 5.0
FACADES = [('#c9c0b1', '#2c3c4d'), ('#8a5442', '#1e2830'), ('#dde0e2', '#3f5f7a'), ('#59636d', '#8fb0c8')]
# window styles: columns per 8 m, pane width and height (m), sill height
STYLES = [dict(per8=4, w=0.82, h=1.42, sill=0.8), dict(per8=3, w=0.7, h=1.78, sill=0.6), dict(per8=4, w=1.06, h=1.04, sill=1.0)]
TEX = 512

# ------------------------------------------------------------------ textures (numpy, real size)
def stucco(base, seed):
    n = noise2(TEX, TEX, 18, 4) * 0.6 + noise2(TEX, TEX, 3, 2) * 0.4
    c = np.array(base)[None, None] * (0.9 + 0.16 * n[..., None])
    return np.clip(c, 0, 1)

def bricks(base):
    # 2 m square: bricks 0.25 x 0.0625 with 1 cm mortar
    img = np.zeros((TEX, TEX, 3)); px = TEX / 2.0
    y, x = np.mgrid[0:TEX, 0:TEX] / px
    row = np.floor(y / 0.0675).astype(int)
    xo = x + (row % 2) * 0.125
    mortar = ((y % 0.0675) < 0.01) | ((xo % 0.25) < 0.01)
    rng = np.random.default_rng(5)
    tint = rng.uniform(0.82, 1.12, (row.max() + 2, 12))
    t = tint[row, (np.floor(xo / 0.25).astype(int)) % 12]
    n = noise2(TEX, TEX, 4, 2)
    c = np.array(base)[None, None] * (t * (0.92 + 0.12 * n))[..., None]
    c[mortar] = np.array(srgb('#b7ada0'))
    return np.clip(c, 0, 1)

def panels(base):
    # big concrete panels (2 m) with fine joints
    n = noise2(TEX, TEX, 10, 3)
    y, x = np.mgrid[0:TEX, 0:TEX]
    joint = ((x % (TEX // 2)) < 3) | ((y % (TEX // 2)) < 3)
    c = np.array(base)[None, None] * (0.93 + 0.1 * n[..., None])
    c[joint] *= 0.78
    return np.clip(c, 0, 1)

def stone(base):
    n = noise2(TEX, TEX, 6, 4)
    y, x = np.mgrid[0:TEX, 0:TEX]
    joint = ((y % (TEX // 4)) < 3) | (((x + (y // (TEX // 4)) % 2 * TEX // 4) % (TEX // 2)) < 3)
    c = np.array(base)[None, None] * (0.85 + 0.25 * n[..., None])
    c[joint] *= 0.7
    return np.clip(c, 0, 1)

def wall_mat(v):
    base = srgb(FACADES[v][0])
    return mat(f"wall{v}", (1, 1, 1), 0.88, image=tex_image(f"wall{v}", wall_img(v)))

def lit_cells():
    """8 x 8 cells, about 60% lit in warm tones (a little brighter in the middle), the rest dark."""
    S = 256; c = S // 8
    img = np.zeros((S, S, 3)); rng = np.random.default_rng(21)
    y, x = np.mgrid[0:c, 0:c] / c
    fall = 1 - 0.35 * ((x - 0.5) ** 2 + (y - 0.6) ** 2) * 4
    for i in range(8):
        for j in range(8):
            if rng.random() < 0.6:
                col = np.array(srgb('#ffcf73' if rng.random() < 0.5 else '#fff0c2')) * rng.uniform(0.7, 1.0)
                img[i * c:(i + 1) * c, j * c:(j + 1) * c] = col[None, None] * np.clip(fall, 0.4, 1)[..., None]
    return img

def glass_mat(v, lit):
    m = mat(f"glass{v}", srgb(FACADES[v][1]), 0.12, 0.35)
    nt = m.node_tree; p = nt.nodes.get("Principled BSDF")
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = lit
    nt.links.new(t.outputs["Color"], p.inputs["Emission Color"]); p.inputs["Emission Strength"].default_value = 1.0
    return m

# ------------------------------------------------------------------ mesh building
class Mesh:
    """Quads per material in game coordinates, then one Blender object per material."""
    def __init__(self): self.q = {}
    def quad(self, m, pts, n, uv=None):
        self.q.setdefault(m.name, (m, []))[1].append((pts, n, uv))
    def box(self, m, x0, x1, y0, y1, z0, z1, skip=()):
        P = lambda x, y, z: (x, y, z)
        faces = {
            '+x': ([P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1)], (1, 0, 0)),
            '-x': ([P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)], (-1, 0, 0)),
            '+y': ([P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)], (0, 1, 0)),
            '-y': ([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], (0, -1, 0)),
            '+z': ([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], (0, 0, 1)),
            '-z': ([P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0)], (0, 0, -1)),
        }
        for k, (pts, n) in faces.items():
            if k not in skip: self.quad(m, pts, n)
    def build(self, name):
        objs = []
        for mname, (m, quads) in self.q.items():
            bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
            for pts, n, uv in quads:
                vs = [bm.verts.new(G(*p)) for p in pts]
                f = bm.faces.new(vs)
                f.normal_update()
                want = Vector(G(*n))
                if f.normal.dot(want) < 0: f.normal_flip()
                for i, lp in enumerate(f.loops):
                    if uv: lp[uvl].uv = uv_for(lp.vert.co, uv, pts)
                    else:
                        x, y, z = G_inv(lp.vert.co); ax = max(range(3), key=lambda a: abs(n[a]))
                        a, b = [(z, y), (x, z), (x, y)][ax]
                        lp[uvl].uv = (a * 0.5, b * 0.5)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
            objs.append(mesh_obj(f"{name}_{mname}", bm, m))
        return objs

def G_inv(co): return (co.x, co.z, -co.y)

def uv_for(co, uv, pts):
    g = G_inv(co)
    best = min(range(4), key=lambda i: sum((g[k] - pts[i][k]) ** 2 for k in range(3)))
    return uv[best]

FACES = {  # name: origin(on the face plane, centre), tangent (a axis), normal
    '+x': ((SIZE / 2, 0, 0), (0, 0, -1), (1, 0, 0)),
    '+z': ((0, 0, SIZE / 2), (1, 0, 0), (0, 0, 1)),
    '-x': ((-SIZE / 2, 0, 0), (0, 0, 1), (-1, 0, 0)),
    '-z': ((0, 0, -SIZE / 2), (-1, 0, 0), (0, 0, -1)),
}

def P(face, a, y, d=0.0):
    o, t, n = FACES[face]
    return (o[0] + t[0] * a + n[0] * d, y, o[2] + t[2] * a + n[2] * d)

def wall_rect(M, m, face, a0, a1, y0, y1, d=0.0):
    M.quad(m, [P(face, a0, y0, d), P(face, a1, y0, d), P(face, a1, y1, d), P(face, a0, y1, d)], FACES[face][2])

def window(M, mats, face, a0, a1, y0, y1, cell, mullion=False, rd=0.14, fr=0.05):
    """A recessed window in the face: reveals, a frame round the pane, the pane (its UVs one lit-cell), a sill."""
    wall, frame, glass, sill = mats
    n = FACES[face][2]; o, t, _ = FACES[face]
    tn = t; up = (0, 1, 0)
    # reveals (wall material), facing into the opening
    M.quad(wall, [P(face, a0, y0, 0), P(face, a0, y0, -rd), P(face, a0, y1, -rd), P(face, a0, y1, 0)], tn)
    M.quad(wall, [P(face, a1, y0, -rd), P(face, a1, y0, 0), P(face, a1, y1, 0), P(face, a1, y1, -rd)], tuple(-c for c in tn))
    M.quad(wall, [P(face, a0, y1, 0), P(face, a0, y1, -rd), P(face, a1, y1, -rd), P(face, a1, y1, 0)], (0, -1, 0))
    M.quad(wall, [P(face, a0, y0, -rd), P(face, a0, y0, 0), P(face, a1, y0, 0), P(face, a1, y0, -rd)], up)
    # frame ring and pane at the back of the reveal
    d = -rd
    wall_rect(M, frame, face, a0, a1, y1 - fr, y1, d); wall_rect(M, frame, face, a0, a1, y0, y0 + fr * 1.4, d)
    wall_rect(M, frame, face, a0, a0 + fr, y0 + fr * 1.4, y1 - fr, d); wall_rect(M, frame, face, a1 - fr, a1, y0 + fr * 1.4, y1 - fr, d)
    cu, cv = cell; e = 0.004
    uv = [(cu / 8 + e, cv / 8 + e), ((cu + 1) / 8 - e, cv / 8 + e), ((cu + 1) / 8 - e, (cv + 1) / 8 - e), (cu / 8 + e, (cv + 1) / 8 - e)]
    gx0, gx1, gy0, gy1 = a0 + fr, a1 - fr, y0 + fr * 1.4, y1 - fr
    if mullion:
        mid = (gx0 + gx1) / 2
        wall_rect(M, frame, face, mid - fr / 2, mid + fr / 2, gy0, gy1, d + 0.002)
    M.quad(glass, [P(face, gx0, gy0, d - 0.01), P(face, gx1, gy0, d - 0.01), P(face, gx1, gy1, d - 0.01), P(face, gx0, gy1, d - 0.01)], n, uv)
    # sill: stone, sticking out 6 cm under the opening
    s0, s1, sy0, sy1, out = a0 - 0.07, a1 + 0.07, y0 - 0.07, y0, 0.07
    M.quad(sill, [P(face, s0, sy1, 0), P(face, s1, sy1, 0), P(face, s1, sy1, out), P(face, s0, sy1, out)], up)
    M.quad(sill, [P(face, s0, sy0, out), P(face, s1, sy0, out), P(face, s1, sy1, out), P(face, s0, sy1, out)], n)
    M.quad(sill, [P(face, s0, sy0, 0), P(face, s0, sy0, out), P(face, s0, sy1, out), P(face, s0, sy1, 0)], tuple(-c for c in tn))
    M.quad(sill, [P(face, s1, sy0, out), P(face, s1, sy0, 0), P(face, s1, sy1, 0), P(face, s1, sy1, out)], tn)

def face_with_openings(M, wall, face, H, openings):
    """The wall of one face, cut round rectangular openings [(a0, a1, y0, y1)] (all inside one band each)."""
    L = SIZE / 2
    xs = sorted({-L, L, *[a for o in openings for a in o[:2]]})
    ys = sorted({0, H, *[y for o in openings for y in o[2:]]})
    for i in range(len(xs) - 1):
        for j in range(len(ys) - 1):
            a0, a1, y0, y1 = xs[i], xs[i + 1], ys[j], ys[j + 1]
            ca, cy = (a0 + a1) / 2, (y0 + y1) / 2
            if any(o[0] <= ca <= o[1] and o[2] <= cy <= o[3] for o in openings): continue
            wall_rect(M, wall, face, a0, a1, y0, y1)

def floor_slice(v, s, mats, rng):
    st = STYLES[s]; M = Mesh(); wall = mats['wall']
    n = max(1, round(SIZE / (8 / st['per8'])))
    step = SIZE / n
    for face in ('+x', '+z'):
        ops = []
        for i in range(n):
            c = -SIZE / 2 + (i + 0.5) * step
            ops.append((c - st['w'] / 2, c + st['w'] / 2, st['sill'], st['sill'] + st['h']))
        face_with_openings(M, wall, face, H_FLOOR, ops)
        for k, (a0, a1, y0, y1) in enumerate(ops):
            window(M, (wall, mats['frame'], mats['glass'], mats['sill']), face, a0, a1, y0, y1, (rng.randrange(8), rng.randrange(8)), mullion=st['w'] > 0.95)
    for face in ('-x', '-z'): wall_rect(M, wall, face, -SIZE / 2, SIZE / 2, 0, H_FLOOR)
    # a thin string course at the top of the floor on the street faces (style 1 only: the tall-window look)
    if s == 1:
        for face in ('+x', '+z'):
            a0, a1 = -SIZE / 2, SIZE / 2
            M.quad(mats['sill'], [P(face, a0, H_FLOOR - 0.1, 0.05), P(face, a1, H_FLOOR - 0.1, 0.05), P(face, a1, H_FLOOR, 0.05), P(face, a0, H_FLOOR, 0.05)], FACES[face][2])
            M.quad(mats['sill'], [P(face, a0, H_FLOOR, 0), P(face, a1, H_FLOOR, 0), P(face, a1, H_FLOOR, 0.05), P(face, a0, H_FLOOR, 0.05)], (0, 1, 0))
            M.quad(mats['sill'], [P(face, a0, H_FLOOR - 0.1, 0.05), P(face, a1, H_FLOOR - 0.1, 0.05), P(face, a1, H_FLOOR - 0.1, 0), P(face, a0, H_FLOOR - 0.1, 0)], (0, -1, 0))
    return M

def ground_slice(v, door_face, mats):
    """The 5 m shop floor: big shop windows, a glazed double door under an empty sign panel on the door face,
    a stone plinth and a stone band on top; party walls plain."""
    M = Mesh(); wall = mats['wall']; shop = mats['shopglass']; frame = mats['shopframe']; stone_m = mats['sill']
    for face in ('+x', '+z'):
        if face == door_face:
            wins = [(-5.3, -1.6, 0.8, 3.0), (1.6, 5.3, 0.8, 3.0)]; door = (-1.1, 1.1, 0.0, 2.7)
            ops = wins + [door]
        else:
            wins = [(-5.6, -2.3, 0.8, 3.0), (-1.65, 1.65, 0.8, 3.0), (2.3, 5.6, 0.8, 3.0)]; door = None; ops = wins
        face_with_openings(M, wall, face, H_GROUND, ops)
        for (a0, a1, y0, y1) in wins:
            window(M, (wall, frame, shop, stone_m), face, a0, a1, y0, y1, (0, 0), mullion=True, rd=0.2, fr=0.07)
        if door:
            a0, a1, y0, y1 = door; rd = 0.2; n = FACES[face][2]; t = FACES[face][1]
            M.quad(wall, [P(face, a0, y0, 0), P(face, a0, y0, -rd), P(face, a0, y1, -rd), P(face, a0, y1, 0)], t)
            M.quad(wall, [P(face, a1, y0, -rd), P(face, a1, y0, 0), P(face, a1, y1, 0), P(face, a1, y1, -rd)], tuple(-c for c in t))
            M.quad(wall, [P(face, a0, y1, 0), P(face, a0, y1, -rd), P(face, a1, y1, -rd), P(face, a1, y1, 0)], (0, -1, 0))
            # two glazed leaves in a dark frame, push bars
            for (l0, l1) in ((a0, 0.0), (0.0, a1)):
                fr = 0.08
                wall_rect(M, frame, face, l0, l1, y1 - fr, y1, -rd); wall_rect(M, frame, face, l0, l1, 0, 0.18, -rd)
                wall_rect(M, frame, face, l0, l0 + fr, 0.18, y1 - fr, -rd); wall_rect(M, frame, face, l1 - fr, l1, 0.18, y1 - fr, -rd)
                M.quad(shop, [P(face, l0 + fr, 0.18, -rd - 0.01), P(face, l1 - fr, 0.18, -rd - 0.01), P(face, l1 - fr, y1 - fr, -rd - 0.01), P(face, l0 + fr, y1 - fr, -rd - 0.01)], n, [(0.01, 0.01), (0.12, 0.01), (0.12, 0.12), (0.01, 0.12)])
                M.box(mats['steel'], *box_on(face, (l0 + l1) / 2 - 0.25, (l0 + l1) / 2 + 0.25, 1.0, 1.05, -rd + 0.02, -rd + 0.06))
            # sign panel over the door: a shallow box
            M.box(mats['panel'], *box_on(face, -3.25, 3.25, 3.3, 4.65, 0, 0.06), skip=('-y',))
        # plinth and band, all along the street face
        M.box(stone_m, *box_on(face, -SIZE / 2, SIZE / 2, 4.72, 5.0, 0, 0.1))
    for face in ('-x', '-z'): wall_rect(M, wall, face, -SIZE / 2, SIZE / 2, 0, H_GROUND)
    return M

def box_on(face, a0, a1, y0, y1, d0, d1):
    """A box on a face (along a, up y, out d) as world x0..z1."""
    ps = [P(face, a, 0, d) for a in (a0, a1) for d in (d0, d1)]
    xs = [p[0] for p in ps]; zs = [p[2] for p in ps]
    return (min(xs), max(xs), y0, y1, min(zs), max(zs))

def top_slice(v, s, mats, rng):
    """Cornice, parapet, the roof, and its plant: an AC unit, a vent, a stair bulkhead (style 2: a water tank)."""
    M = Mesh(); L = SIZE / 2; cor = mats['sill']; wall = mats['wall']; roof = mats['roof']; metal = mats['steel']
    # cornice sticking out 0.25, 0.35 thick
    M.box(cor, -L - 0.25, L + 0.25, 0, 0.35, -L - 0.25, L + 0.25)
    # parapet 0.25 thick, 0.75 above the cornice
    for (x0, x1, z0, z1) in ((-L, L, L - 0.25, L), (-L, L, -L, -L + 0.25), (-L, -L + 0.25, -L + 0.25, L - 0.25), (L - 0.25, L, -L + 0.25, L - 0.25)):
        M.box(wall, x0, x1, 0.35, 1.1, z0, z1, skip=('-y',))
    for (x0, x1, z0, z1) in ((-L - 0.03, L + 0.03, L - 0.28, L + 0.03), (-L - 0.03, L + 0.03, -L - 0.03, -L + 0.28), (-L - 0.03, -L + 0.28, -L + 0.28, L - 0.28), (L - 0.28, L + 0.03, -L + 0.28, L - 0.28)):
        M.box(cor, x0, x1, 1.1, 1.18, z0, z1, skip=('-y',))
    M.quad(roof, [(-L + 0.25, 0.36, L - 0.25), (L - 0.25, 0.36, L - 0.25), (L - 0.25, 0.36, -L + 0.25), (-L + 0.25, 0.36, -L + 0.25)], (0, 1, 0))
    # plant
    ax, az = rng.uniform(-3, 1), rng.uniform(-3, 1)
    M.box(metal, ax, ax + 1.6, 0.36, 1.3, az, az + 1.1, skip=('-y',))
    M.box(mats['frame'], ax + 0.1, ax + 1.5, 1.3, 1.34, az + 0.1, az + 1.0, skip=('-y',))
    bx, bz = -L + 1.0, -L + 1.0
    M.box(wall, bx, bx + 2.6, 0.36, 2.6, bz, bz + 2.4, skip=('-y',))
    M.box(cor, bx - 0.08, bx + 2.68, 2.6, 2.72, bz - 0.08, bz + 2.48, skip=('-y',))
    M.box(mats['door'], bx + 2.6, bx + 2.62, 0.4, 2.4, bz + 0.7, bz + 1.6, skip=('-y', '+y', '-x', '+z', '-z'))
    if s == 2:
        tx, tz = rng.uniform(1, 3), rng.uniform(1, 3)
        for (x, z) in ((tx - 0.8, tz - 0.8), (tx + 0.8, tz - 0.8), (tx - 0.8, tz + 0.8), (tx + 0.8, tz + 0.8)):
            M.box(metal, x - 0.06, x + 0.06, 0.36, 2.2, z - 0.06, z + 0.06, skip=('-y',))
        objs = M
        tank = cyl("tank", 1.1, 2.0, G(tx, 3.2, tz), mats['wood'], 14)
        roofc = cyl("tankroof", 1.18, 0.5, G(tx, 4.45, tz), mats['frame'], 14, r2=0.1)
        return M, [tank, roofc]
    return M, []

def back_door(mats):
    M = Mesh()
    M.box(mats['frame'], -0.62, 0.62, 0, 2.22, 0, 0.05, skip=('-z',))
    M.box(mats['door'], -0.55, 0.55, 0, 2.12, 0.04, 0.08, skip=('-z',))
    M.box(mats['steel'], 0.35, 0.47, 1.0, 1.05, 0.08, 0.12)
    return M

# ------------------------------------------------------------------ far pictures
_walls = {}
def wall_img(v):
    if v not in _walls:
        base = srgb(FACADES[v][0]); _walls[v] = [lambda b: stucco(b, v), bricks, panels, stone][v](base)
    return _walls[v]

def tiled(v, ppm, W, H):
    """The wall's 2 m texture laid at ppm pixels a metre over a W x H picture."""
    t = wall_img(v); k = TEX / (2 * ppm)
    yi = (np.arange(H)[:, None] * k).astype(int) % TEX; xi = (np.arange(W)[None, :] * k).astype(int) % TEX
    return t[yi, xi].copy()

def far_facade(v, s):
    """The upper floors as a picture: 8 m across x 12 m up (4 floors), the same windows as the model."""
    st = STYLES[s]; W, H = 256, 384; px = W / 8
    base = srgb(FACADES[v][0])
    img = tiled(v, px, W, H)
    emi = np.zeros((H, W, 3)); rng = np.random.default_rng(v * 13 + s)
    cols = st['per8']; cell = 8 / cols
    for row in range(4):
        for c in range(cols):
            cx = (c + 0.5) * cell
            x0, x1 = int((cx - st['w'] / 2) * px), int((cx + st['w'] / 2) * px)
            yb = row * 3 + st['sill']; y0, y1 = int(H - (yb + st['h']) * px), int(H - yb * px)
            img[y0 - 3:y1 + 3, x0 - 3:x1 + 3] *= 0.72
            img[y0:y1, x0:x1] = np.array(srgb(FACADES[v][1]))
            img[y0:y0 + 4, x0:x1] = img[y0:y0 + 4, x0:x1] * 0.6 + 0.4 * np.array(srgb('#9fb6c4'))
            img[y1:y1 + 3, x0 - 3:x1 + 3] = np.array(srgb('#b6b1a8'))
            if rng.random() < 0.6: emi[y0:y1, x0:x1] = np.array(srgb('#ffcf73' if rng.random() < 0.5 else '#fff0c2'))
    return img, emi

def far_ground(v, door):
    W, H = 1024, 384; px = H / 5
    base = srgb(FACADES[v][0])
    img = tiled(v, px, W, H); emi = np.zeros((H, W, 3))
    Y = lambda m: int(H - m * px)
    wins = [(90, 320), (704, 934)] if door else [(80, 320), (392, 632), (704, 944)]
    for (x0, x1) in wins:
        img[Y(3.0):Y(0.8), x0:x1] = np.array(srgb('#456374')); img[Y(3.0) - 5:Y(3.0), x0 - 5:x1 + 5] = np.array(srgb('#293738'))
        emi[Y(3.0):Y(0.8), x0:x1] = np.array(srgb('#ffd48a'))
    if door:
        img[Y(2.7):H, 400:624] = np.array(srgb('#3f5d6a')); emi[Y(2.7):H, 400:624] = np.array(srgb('#ffd48a'))
        img[Y(4.65):Y(3.3), 262:762] *= 0.85
    img[0:10] *= 0.75
    return img, emi

def pic_mat(name, img, emi=None, rough=0.85):
    m = mat(name, (1, 1, 1), rough, image=tex_image(name, img))
    if emi is not None:
        nt = m.node_tree; p = nt.nodes.get("Principled BSDF")
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = tex_image(name + "e", emi)
        nt.links.new(t.outputs["Color"], p.inputs["Emission Color"]); p.inputs["Emission Strength"].default_value = 1.0
    return m

def holder(name, m):
    """A tiny plane carrying a material the game takes by name (the far pictures)."""
    bm = bmesh.new(); vs = [bm.verts.new(c) for c in ((0, 0, 0), (0.01, 0, 0), (0.01, 0, 0.01), (0, 0, 0.01))]
    f = bm.faces.new(vs); uvl = bm.loops.layers.uv.new()
    for lp, uv in zip(f.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): lp[uvl].uv = uv
    o = mesh_obj(name + "_m", bm, m); return o

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    assert root.name == name, root.name
    for o in objs: parent(o, root)
    return root

def run():
    reset()
    rng = random.Random(7)
    lit = tex_image("litcells", lit_cells())
    common = dict(frame=mat("frame", srgb('#2a2e31'), 0.5, 0.4), sill=mat("sill", (1, 1, 1), 0.9, image=tex_image("sillstone", stone(srgb('#b9b4aa')))),
                  shopframe=mat("shopframe", srgb('#1f2426'), 0.45, 0.5), steel=mat("steel", srgb('#8f969b'), 0.4, 0.7),
                  panel=mat("panel", srgb('#3a3f42'), 0.7), door=mat("door", (1, 1, 1), 0.7, image=wood_tex(srgb('#4a3424'), srgb('#6d4d34'), "doorwood")),
                  roof=mat("roof", (1, 1, 1), 1.0, image=tex_image("roofgravel", colorize(noise2(TEX, TEX, 2, 3), srgb('#3d3d3f'), srgb('#6a6a6c')))),
                  wood=mat("tankwood", (1, 1, 1), 0.8, image=wood_tex(srgb('#5a4330'), srgb('#7a5c42'), "tankwood")))
    shop = mat("shopglass", srgb('#456374'), 0.1, 0.3, emit=srgb('#ffd48a'), estr=1.0)
    for v in range(4):
        mats = dict(common, wall=wall_mat(v), glass=glass_mat(v, lit), shopglass=shop)
        for s in range(3):
            node(f"bld{v}{s}_floor", floor_slice(v, s, mats, rng).build(f"f{v}{s}"))
            M, extra = top_slice(v, s, mats, rng)
            node(f"bld{v}{s}_top", M.build(f"t{v}{s}") + extra)
            img, emi = far_facade(v, s)
            node(f"far{v}{s}", [holder(f"far{v}{s}", pic_mat(f"far{v}{s}", img, emi))])
        for d in ('x', 'z'):
            node(f"bld{v}_ground_{d}", ground_slice(v, '+' + d, mats).build(f"g{v}{d}"))
        node(f"blank{v}", [holder(f"blank{v}", pic_mat(f"blank{v}", wall_img(v)))])
        for door in (0, 1):
            img, emi = far_ground(v, door)
            node(f"farground{v}{door}", [holder(f"farground{v}{door}", pic_mat(f"farground{v}{door}", img, emi, 0.6))])
    node("backDoor", back_door(common).build("bd"))
    node("farroof", [holder("farroof", common['roof'])])
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/city.glb", export_format='GLB', export_image_format='JPEG', export_image_quality=88, export_apply=True, export_yup=True)
    print("exported city", os.path.getsize(f"{OUT}/city.glb") // 1024, "KB")

if __name__ == "__main__": run()
