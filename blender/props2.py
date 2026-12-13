"""Round 2 props: the bed with a character (like the game's) getting in and out, and the fruit crate with its apples
settled by a rigid-body simulation (each apple's own shape against the crate's real slats)."""
import sys, os, math, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props import *  # noqa: F401,F403
import bpy, bmesh
from mathutils import Vector, Matrix

# ---------------------------------------------------------------- the game's character (CharacterBody.tsx)
def C(x, y, z):
    """Character frame (x left, y up, z forward) → Blender (the figure faces −Y)."""
    return Vector((x, -z, y))

def R(ax=0.0, ay=0.0, az=0.0):
    """A rotation about the character's own axes as a Blender Euler."""
    return (ax, -az, ay)

def capsule(name, r, length, loc, m, axis='Z', scale=(1, 1, 1), seg=20, rings=12):
    """three.js CapsuleGeometry(r, length): a cylinder `length` long with round ends, along `axis`."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    for v in bm.verts:
        if v.co.z > 1e-6: v.co.z += length / 2
        elif v.co.z < -1e-6: v.co.z -= length / 2
    if axis == 'X': bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    if axis == 'Y': bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    o = mesh_obj(name, bm, m); o.location = loc; smooth(o, 3); box_uv(o)
    return o

def character(color='#a6cdf2'):
    body = mat("body", srgb(color), 0.72)
    head = mat("head", srgb(color), 0.4)
    J = {}
    J['root'] = empty("root", (0, 0, 0))
    def joint(name, par, at):
        e = empty(name, C(*at)); parent(e, J[par]); J[name] = e; return e
    joint('hips', 'root', (0, 0.95, 0))
    for side, x in (('L', 0.065), ('R', -0.065)):
        joint('thigh' + side, 'hips', (x, 0.95, 0))
        parent(capsule('thigh', 0.075, 0.46 - 0.0375, C(x, 0.95 - 0.23, 0), body), J['thigh' + side])
        joint('shin' + side, 'thigh' + side, (x, 0.49, 0))
        parent(capsule('shin', 0.075, 0.46 - 0.0375, C(x, 0.49 - 0.23, 0), body), J['shin' + side])
        parent(capsule('foot', 0.07, 0.1, C(x, 0.03, 0.06), body, axis='Y'), J['shin' + side])
    joint('torso', 'hips', (0, 0.95, 0))
    parent(capsule('trunk', 0.16, 0.29, C(0, 1.23, 0), body, scale=(0.9, 0.64, 1), seg=28, rings=16), J['torso'])
    parent(capsule('shoulders', 0.07, 0.22, C(0, 1.5, 0), body, axis='X'), J['torso'])
    parent(cyl('neck', 0.07, 0.12, C(0, 1.56, 0), body, 16), J['torso'])
    joint('head', 'torso', (0, 1.75, 0))
    hs = sphere('head', 0.14, C(0, 1.75, 0), head, 32, 20); smooth(hs, 3); parent(hs, J['head'])
    for side, x in (('L', 0.18), ('R', -0.18)):
        joint('arm' + side, 'torso', (x, 1.5, 0))
        parent(capsule('arm', 0.06, 0.3 - 0.03, C(x, 1.35, 0), body), J['arm' + side])
        joint('fore' + side, 'arm' + side, (x, 1.2, 0))
        parent(capsule('fore', 0.055, 0.28 - 0.0275, C(x, 1.06, 0), body), J['fore' + side])
    return J

# The joints a pose sets (rotations about the character's own axes), and the root's place and yaw.
REST = dict(hips=0.0, torso=0.0, head=0.0, thighL=(0, 0, 0), thighR=(0, 0, 0), shinL=0.0, shinR=0.0,
            armL=(0, 0, 0.06), armR=(0, 0, -0.06), foreL=0.0, foreR=0.0)

def animate(J, name, frames, sheet_keys):
    """frames: [(frame, pose)] — pose: REST overrides plus 'at' (root x, y, z) and 'yaw'."""
    keys = {}
    def add(obj, path, f, v):
        keys.setdefault((obj, path), []).append((f, v))
    for f, p in frames:
        q = dict(REST); q.update(p)
        add(J['root'], 'location', f, Vector(q['at']))
        add(J['root'], 'rotation_euler', f, (0, 0, q.get('yaw', 0.0)))
        add(J['hips'], 'rotation_euler', f, R(q['hips']))
        add(J['torso'], 'rotation_euler', f, R(q['torso']))
        add(J['head'], 'rotation_euler', f, R(q['head']))
        for s in 'LR':
            t = q['thigh' + s]; a = q['arm' + s]
            add(J['thigh' + s], 'rotation_euler', f, R(*t))
            add(J['shin' + s], 'rotation_euler', f, R(q['shin' + s]))
            add(J['arm' + s], 'rotation_euler', f, R(*a))
            add(J['fore' + s], 'rotation_euler', f, R(q['fore' + s]))
    clip(name, [(o, p, v) for (o, p), v in keys.items()] + sheet_keys)

# ---------------------------------------------------------------- bed with the character
def bed_char():
    reset()
    wood = mat("bedwood", (1, 1, 1), 0.6, image=wood_tex(srgb('#6b4a32'), srgb('#a5784f'), "bedwood"))
    mattress_m = mat("mattress", srgb('#f2f0ea'), 0.9)
    sheet_m = mat("sheet", (1, 1, 1), 0.85, image=fabric_tex(srgb('#7fa6c9'), "sheetfab"))
    pillow_m = mat("pillow", (1, 1, 1), 0.9, image=fabric_tex(srgb('#f7f5f0'), "pillowfab"))
    floor_m = mat("floor", (1, 1, 1), 0.7, image=wood_tex(srgb('#8a6a4a'), srgb('#b08a62'), "floorwood"))
    wall_m = mat("wall", srgb('#e9e4da'), 0.9)
    L, W, top = 2.0, 1.4, 0.58
    box("frame", (L + 0.06, W + 0.06, 0.22), (0, 0, 0.25), wood, 0.02)
    for x, y in ((-1, -1), (-1, 1), (1, -1), (1, 1)): box("leg", (0.07, 0.07, 0.16), (x * (L / 2 - 0.02), y * (W / 2 - 0.02), 0.08), wood)
    box("headboard", (0.06, W + 0.1, 0.75), (L / 2 + 0.04, 0, 0.72), wood, 0.02)
    box("mattress", (L, W, 0.22), (0, 0, top - 0.11), mattress_m, 0.05, 4)
    pl = box("pillow", (0.38, 0.62, 0.12), (L / 2 - 0.27, 0, top + 0.06), pillow_m, 0.05, 4); smooth(pl)
    # the room's corner: floor, the wall on the bed's closed side and behind its head
    box("floor", (4.2, 3.4, 0.02), (-0.4, 0.35, -0.01), floor_m)
    # The sheet in its own coordinates: s along the bed (head +L/2 .. foot −L/2 − drop), t across (wall −W/2 .. open
    # +W/2 + drop); it hangs over the open side and the foot, never the wall side.
    drop = 0.3; nx, ny = 48, 34
    s0, s1 = -L / 2 - drop, L / 2 - 0.45; t0, t1 = -W / 2, W / 2 + drop
    def to3d(s, t, lift=0.0):
        z = top + 0.004 + lift; x, y = s, t
        if s < -L / 2: z -= (-L / 2 - s); x = -L / 2 - 0.01 - lift
        if t > W / 2: z -= (t - W / 2); y = W / 2 + 0.01 + lift
        return Vector((x, y, z))
    C_ = Vector((s1, t1)); T_ = Vector((s1 - 1.1, -0.1))
    mid = (C_ + T_) / 2; n = (C_ - T_).normalized()
    bm = bmesh.new(); grid = []
    S = lambda i: s0 + (s1 - s0) * i / nx
    Tt = lambda j: t0 + (t1 - t0) * j / ny
    for i in range(nx + 1):
        grid.append([bm.verts.new(to3d(S(i), Tt(j))) for j in range(ny + 1)])
    for i in range(nx):
        for j in range(ny): bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    sheet = mesh_obj("sheet", bm, sheet_m)
    me = sheet.data; uvl = me.uv_layers.new().data
    for p in me.polygons:
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index]; i, j = divmod(v.index, ny + 1)
            uvl[li].uv = (i / nx * 2, j / ny * 1.6)
    sheet.shape_key_add(name="Basis")
    turned = sheet.shape_key_add(name="Turned")
    cover = sheet.shape_key_add(name="Covering")
    # Turned: the open-side head corner folded back over the bisector between it and a spot down the bed.
    for i in range(nx + 1):
        for j in range(ny + 1):
            P = Vector((S(i), Tt(j))); d = (P - mid).dot(n)
            k = i * (ny + 1) + j
            if d > 0:
                Q = P - 2 * d * n; turned.data[k].co = to3d(Q.x, Q.y, 0.012 + 0.02 * min(d, 0.3))
            elif d > -0.06:
                turned.data[k].co = to3d(P.x, P.y, 0.02 * (1 + d / 0.06))
    # Covering: the made sheet laid over the lying body (shoulders at its top edge, toes up under it), draping down
    # beside it; the body lies along the bed at YC.
    YC = 0.1
    def body_h(s):
        # (height of the body's top above the mattress, and its half-width, along the bed)
        if s > 0.62: return 0.0, 0.0
        if s > -0.12: return 0.27 + 0.03 * math.cos((s - 0.25) / 0.4 * math.pi / 2), 0.24
        if s > -0.86: return 0.21, 0.2
        if s > -1.06: return 0.34, 0.18   # (toes up)
        return 0.0, 0.0
    def sm(a): a = max(0.0, min(1.0, a)); return a * a * (3 - 2 * a)
    for i in range(nx + 1):
        for j in range(ny + 1):
            s, t = S(i), Tt(j); k = i * (ny + 1) + j
            if s < -L / 2 or t > W / 2: continue
            hs = []
            for ds in (-0.06, 0.0, 0.06): hs.append(body_h(s + ds))
            h = sum(a for a, _ in hs) / 3; w = max(b for _, b in hs) or 0.2
            d = abs(t - YC)
            if d < w: lift = h * math.sqrt(max(0.0, 1 - (d / (w + 0.08)) ** 2))
            else: lift = h * math.sqrt(max(0.0, 1 - (w / (w + 0.08)) ** 2)) * (1 - sm((d - w) / 0.3))
            cover.data[k].co = to3d(s, t, lift)
    sheet_m.use_backface_culling = False
    smooth(sheet, 3)
    J = character()
    # ---- Get in (the game's bedIn): fold the corner back with the left hand, turn round, sit on the bared edge, swing
    # the legs up one after the other, lie back, then both hands pull the sheet up to the shoulders.
    FL, LY = -0.29, -0.26   # (root heights: sitting, lying)
    stand = dict(at=(0.12, 1.08, 0), yaw=0.0)
    reach = dict(at=(0.12, 1.02, 0), torso=0.62, thighL=(-0.15, 0, 0), thighR=(-0.15, 0, 0), shinL=0.25, shinR=0.25,
                 armL=(-1.05, 0, 0.42), foreL=-0.25, armR=(-0.2, 0, -0.1))
    fold = dict(reach, torso=0.75, armL=(-1.15, 0, -0.05), foreL=-0.45)
    turn = dict(at=(0.22, 0.98, 0), yaw=math.pi)
    sit = dict(at=(0.22, 0.47, FL), yaw=math.pi, thighL=(-1.5, 0, 0), thighR=(-1.5, 0, 0), shinL=1.55, shinR=1.55,
               armL=(-0.35, 0, 0.12), armR=(-0.35, 0, -0.12), foreL=-0.5, foreR=-0.5, torso=0.1)
    legL = dict(sit, at=(0.12, 0.3, FL), yaw=math.pi * 1.25, thighL=(-1.6, 0, 0), shinL=0.6, thighR=(-1.45, 0, 0), shinR=1.3)
    legs = dict(sit, at=(0.02, YC, FL + 0.01), yaw=math.pi * 1.5, thighL=(-1.5, 0, 0), thighR=(-1.5, 0, 0), shinL=0.0, shinR=0.0,
                armL=(0.2, 0, 0.35), armR=(0.2, 0, -0.35), foreL=-0.2, foreR=-0.2, torso=-0.05)
    lean = -1.45
    lying = dict(at=(0.02, YC, LY), yaw=math.pi * 1.5, hips=lean, thighL=(-math.pi / 2 - lean, 0, 0), thighR=(-math.pi / 2 - lean, 0, 0),
                 armL=(0, 0, 0.18), armR=(0, 0, -0.18), head=0.15)
    grab = dict(lying, armL=(-0.25, 0, 0.3), armR=(-0.25, 0, -0.3), foreL=-0.2, foreR=-0.2)
    pulled = dict(lying, armL=(-0.3, -1.1, 0.1), armR=(-0.3, 1.1, -0.1), foreL=-1.3, foreR=-1.3)
    rest = dict(lying, armL=(-0.2, -1.15, 0.08), armR=(-0.2, 1.15, -0.08), foreL=-1.35, foreR=-1.35)
    tk = turned; ck = cover
    animate(J, "Get in", [(1, stand), (16, reach), (44, fold), (54, stand), (70, turn), (92, sit), (100, sit), (114, legL), (128, legs),
                          (150, lying), (160, grab), (182, pulled), (192, rest), (220, rest)],
            [(tk, "value", [(1, 0.0), (20, 0.0), (44, 1.0), (160, 1.0), (182, 0.0)]),
             (ck, "value", [(1, 0.0), (160, 0.0), (182, 1.0), (220, 1.0)])])
    # ---- Get out (bedOut): push the sheet down, sit up, legs down off the side, stand, step aside, bend over and lay
    # the sheet out with the left hand at the head and the right at the foot.
    lay0 = dict(at=(-0.05, 1.12, 0), yaw=0.0, torso=0.85, thighL=(-0.2, 0, 0), thighR=(-0.2, 0, 0), shinL=0.3, shinR=0.3,
                armL=(-1.25, 0, 0.6), armR=(-1.25, 0, -0.55), foreL=-0.15, foreR=-0.15)
    lay1 = dict(lay0, armL=(-1.2, 0, 0.35), armR=(-1.2, 0, -0.3))
    animate(J, "Get out", [(1, rest), (10, pulled), (30, grab), (40, lying), (62, legs), (76, legL), (90, sit), (110, turn),
                           (126, dict(stand, at=(-0.05, 1.12, 0))), (140, lay0), (166, lay1), (184, dict(stand, at=(-0.05, 1.12, 0))), (200, dict(stand, at=(-0.05, 1.12, 0)))],
            [(tk, "value", [(1, 0.0), (10, 0.0), (30, 1.0), (140, 1.0), (166, 0.0), (200, 0.0)]),
             (ck, "value", [(1, 1.0), (10, 1.0), (30, 0.0), (200, 0.0)])])
    export("bed")

# ---------------------------------------------------------------- fruit crate, apples settled by physics
def crate():
    reset()
    sc = bpy.context.scene
    wood = mat("cratewood", (1, 1, 1), 0.8, image=wood_tex(srgb('#9b7a52'), srgb('#d1b184'), "cratewood"))
    L, W, H = 1.0, 0.6, 0.32
    parts = []
    for y in (-1, 1):
        for k in range(3): parts.append(box("sideslat", (L, 0.02, 0.085), (0, y * (W / 2 - 0.01), 0.06 + k * 0.105), wood, 0.004))
    for x in (-1, 1):
        for k in range(3): parts.append(box("endslat", (0.02, W, 0.085), (x * (L / 2 - 0.01), 0, 0.06 + k * 0.105), wood, 0.004))
    for k in range(5): parts.append(box("floor", (L - 0.04, 0.1, 0.015), (0, -0.24 + k * 0.12, 0.0255), wood))
    for x in (-1, 1):
        for y in (-1, 1): parts.append(box("corner", (0.04, 0.04, H), (x * (L / 2 - 0.04), y * (W / 2 - 0.04), H / 2), wood))
    for x in (-1, 1): parts.append(box("runner", (0.06, W - 0.04, 0.018), (x * (L / 2 - 0.08), 0, 0.009), wood))
    ground = box("ground", (6, 6, 0.1), (0, 0, -0.05), None)
    rnd = random.Random(5)
    reds = [mat(f"apple{i}", srgb(c), 0.35) for i, c in enumerate(['#b8211f', '#c9302a', '#9e1c1c', '#d0452c', '#8fb53a'])]
    stem_m = mat("stem", srgb('#4b3621'), 0.8)
    # Dropped in from above, a heap rising toward the middle.
    apples = []
    r = 0.042
    for layer in range(5):
        nxn, nyn = [10, 10, 8, 6, 3][layer], [6, 6, 5, 3, 2][layer]
        for i in range(nxn):
            for j in range(nyn):
                x = (i - (nxn - 1) / 2) * 0.094 + rnd.uniform(-0.01, 0.01)
                y = (j - (nyn - 1) / 2) * 0.094 + rnd.uniform(-0.01, 0.01)
                z = 0.08 + layer * 0.1 + rnd.uniform(0, 0.02)
                a = sphere("apple", r, (x, y, z), rnd.choice(reds), 16, 10, (1, 1, 0.88)); smooth(a, 3)
                a.rotation_euler = (rnd.uniform(-0.6, 0.6), rnd.uniform(-0.6, 0.6), rnd.uniform(0, 6.28))
                apples.append(a)
    bpy.context.view_layer.objects.active = ground
    bpy.ops.rigidbody.world_add()
    rw = sc.rigidbody_world; rw.point_cache.frame_start = 1; rw.point_cache.frame_end = 200
    rw.substeps_per_frame = 20; rw.solver_iterations = 20
    def rb(o, kind, shape):
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.rigidbody.object_add(type=kind)
        o.rigid_body.collision_shape = shape; o.rigid_body.collision_margin = 0.001
        o.rigid_body.friction = 0.7; o.rigid_body.restitution = 0.05
        if kind == 'ACTIVE': o.rigid_body.mass = 0.18; o.rigid_body.linear_damping = 0.35; o.rigid_body.angular_damping = 0.6
    for p in parts: rb(p, 'PASSIVE', 'MESH')
    rb(ground, 'PASSIVE', 'BOX')
    for a in apples: rb(a, 'ACTIVE', 'CONVEX_HULL')
    for f in range(1, 201): sc.frame_set(f)
    final = {a: a.matrix_world.copy() for a in apples}
    bpy.ops.rigidbody.world_remove()
    for a in apples:
        bpy.ops.object.select_all(action='DESELECT'); a.select_set(True); bpy.context.view_layer.objects.active = a
        if a.rigid_body: bpy.ops.rigidbody.object_remove()
        a.matrix_world = final[a]
    for p in parts:
        if p.rigid_body:
            bpy.ops.object.select_all(action='DESELECT'); p.select_set(True); bpy.context.view_layer.objects.active = p; bpy.ops.rigidbody.object_remove()
    bpy.data.objects.remove(ground)
    bpy.context.view_layer.update()
    kept, out = [], 0
    for a in apples:
        p = a.matrix_world.translation
        if abs(p.x) < L / 2 and abs(p.y) < W / 2 and p.z > 0.03: kept.append(a)
        else: bpy.data.objects.remove(a); out += 1
    print("apples kept", len(kept), "rolled out", out)
    stems = []
    for a in kept:
        up = a.matrix_world.to_3x3() @ Vector((0, 0, 1))
        st = cyl("stem", 0.003, 0.02, a.matrix_world.translation + up * (r * 0.88 + 0.006), stem_m, 5)
        st.rotation_mode = 'QUATERNION'; st.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(up)
        stems.append(st)
    join(kept + stems, "apples")
    join(parts, "crate")
    export("fruit_crate")

if __name__ == "__main__":
    for name in sys.argv[sys.argv.index('--') + 2:] or ["bed_char", "crate"]:
        try: globals()[name]()
        except Exception:
            import traceback; traceback.print_exc(); print("FAILED", name)
