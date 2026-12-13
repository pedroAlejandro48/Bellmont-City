"""Bellmont City props, built in Blender and exported as GLB (Z-up in Blender, +X forward)."""
import bpy, bmesh, math, random, sys, os
import numpy as np
from mathutils import Vector, Matrix

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "out"
os.makedirs(OUT, exist_ok=True)
FPS = 30

# ---------------------------------------------------------------- helpers
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    bpy.context.preferences.edit.keyframe_new_interpolation_type = 'BEZIER'

def link(o):
    bpy.context.scene.collection.objects.link(o)
    return o

def mesh_obj(name, bm, mat=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    o = link(bpy.data.objects.new(name, me))
    if mat: o.data.materials.append(mat)
    return o

def tex_image(name, arr):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    rgba = np.concatenate([arr, np.ones((h, w, 1))], axis=2).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.file_format = 'PNG'
    img.pack()
    return img

def mat(name, color=(0.8, 0.8, 0.8), rough=0.5, metal=0.0, emit=None, estr=1.0, image=None, alpha=1.0, transmission=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    p = nt.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*color, 1)
    p.inputs["Roughness"].default_value = rough
    p.inputs["Metallic"].default_value = metal
    if emit:
        p.inputs["Emission Color"].default_value = (*emit, 1)
        p.inputs["Emission Strength"].default_value = estr
    if image:
        t = nt.nodes.new("ShaderNodeTexImage"); t.image = image
        nt.links.new(t.outputs["Color"], p.inputs["Base Color"])
    if alpha < 1:
        p.inputs["Alpha"].default_value = alpha
        m.surface_render_method = 'BLENDED'
    return m

def srgb(hexs):
    h = hexs.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)

def box(name, size, loc, m=None, bevel=0.0, seg=2, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    o = mesh_obj(name, bm, m)
    o.location = loc; o.rotation_euler = rot
    if bevel:
        md = o.modifiers.new("b", 'BEVEL'); md.width = bevel; md.segments = seg; md.limit_method = 'NONE'
        apply_mods(o)
    box_uv(o)
    return o

def cyl(name, r, h, loc, m=None, verts=24, r2=None, rot=(0, 0, 0), cap=True):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=cap, segments=verts, radius1=r, radius2=r if r2 is None else r2, depth=h)
    o = mesh_obj(name, bm, m); o.location = loc; o.rotation_euler = rot
    box_uv(o)
    return o

def sphere(name, r, loc, m=None, seg=16, rings=10, scale=(1, 1, 1)):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=bm.verts)
    o = mesh_obj(name, bm, m); o.location = loc
    box_uv(o)
    return o

def apply_mods(o):
    dg = bpy.context.evaluated_depsgraph_get()
    ev = o.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    o.modifiers.clear(); o.data = me

def smooth(o, angle=0.6):
    for p in o.data.polygons: p.use_smooth = True
    try:
        o.data.set_sharp_from_angle(angle=angle)
    except Exception:
        pass

def box_uv(o, s=1.0):
    """Real-size UVs (1 unit = 1 m / s) projected along each face's main axis."""
    me = o.data
    if not me.uv_layers: me.uv_layers.new()
    uv = me.uv_layers.active.data
    sc = o.scale
    for p in me.polygons:
        n = p.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            a, b = [(1, 2), (0, 2), (0, 1)][ax]
            uv[li].uv = (v[a] * sc[a] * s, v[b] * sc[b] * s)

def boolean(target, cutter, op='DIFFERENCE'):
    md = target.modifiers.new("bool", 'BOOLEAN'); md.object = cutter; md.operation = op; md.solver = 'EXACT'
    apply_mods(target)

def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    objs[0].name = name
    return objs[0]

def empty(name, loc=(0, 0, 0), parent=None):
    e = link(bpy.data.objects.new(name, None)); e.location = loc
    if parent: e.parent = parent
    return e

def parent(child, par):
    bpy.context.view_layer.update()
    mw = child.matrix_world.copy(); child.parent = par; child.matrix_parent_inverse = par.matrix_world.inverted(); child.matrix_world = mw

def set_origin(o, point):
    """Move the object's origin to a world point without moving the mesh."""
    d = Vector(point) - o.location
    o.data.transform(Matrix.Translation(-d)); o.location = Vector(point)

def clip(name, objs_keys, interp='BEZIER'):
    """objs_keys: [(obj, path, [(frame, value), ...])]. One NLA track per object named `name` (= one glTF animation)."""
    bpy.context.preferences.edit.keyframe_new_interpolation_type = interp
    for o, path, keys in objs_keys:
        for f, v in keys:
            setattr(o, path, v); o.keyframe_insert(path, frame=f)
    for o in {k[0].id_data for k in objs_keys}:
        act = o.animation_data.action
        tr = o.animation_data.nla_tracks.new(); tr.name = name
        st = tr.strips.new(name, int(act.frame_range[0]), act)
        o.animation_data.action = None
        # rest pose = first key
    for o, path, keys in objs_keys:
        setattr(o, path, keys[0][1])

def export(name):
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/{name}.glb", export_format='GLB', export_animation_mode='NLA_TRACKS',
                              export_image_format='JPEG', export_image_quality=85, export_apply=True, export_yup=True, export_extras=True)
    print("exported", name, os.path.getsize(f"{OUT}/{name}.glb") // 1024, "KB")

# ---------------------------------------------------------------- textures
R = np.random.default_rng(7)

def noise2(h, w, scale, octaves=4):
    out = np.zeros((h, w))
    for o in range(octaves):
        s = scale * 2 ** o
        g = R.random((int(h / s) + 2, int(w / s) + 2))
        ys = np.arange(h) / s; xs = np.arange(w) / s
        y0 = ys.astype(int); x0 = xs.astype(int); fy = (ys - y0)[:, None]; fx = (xs - x0)[None, :]
        fy = fy * fy * (3 - 2 * fy); fx = fx * fx * (3 - 2 * fx)
        a = g[y0][:, x0]; b = g[y0][:, x0 + 1]; c = g[y0 + 1][:, x0]; d = g[y0 + 1][:, x0 + 1]
        out += ((a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy) / 2 ** o
    return out / out.max()

def colorize(t, c0, c1):
    c0 = np.array(c0); c1 = np.array(c1)
    return c0[None, None] * (1 - t[..., None]) + c1[None, None] * t[..., None]

def wood_tex(c0, c1, name):
    n = noise2(256, 256, 64)
    y = np.arange(256)[:, None] / 256
    grain = (0.5 + 0.5 * np.sin((y * 14 + n * 3) * math.pi)) ** 3
    t = np.clip(0.3 + grain * 0.25 + noise2(256, 256, 4, 2) * 0.3 + n * 0.15, 0, 1)
    return tex_image(name, colorize(t, c0, c1))

def bark_tex():
    n = noise2(256, 256, 32)
    x = np.arange(256)[None, :] / 256
    streak = 0.5 + 0.5 * np.sin((x * 28 + n * 4) * math.pi)
    t = np.clip(streak ** 3 * 0.7 + noise2(256, 256, 8, 3) * 0.3, 0, 1)
    return tex_image("bark", colorize(t, srgb('#2a1d14'), srgb('#6b5443')))

def leaf_tex():
    t = noise2(256, 256, 6, 4)
    t2 = noise2(256, 256, 20, 2)
    c = colorize(np.clip(t * 0.7 + t2 * 0.3, 0, 1), srgb('#2f6a26'), srgb('#7fb556'))
    return tex_image("leaves", c)

def fabric_tex(base, name):
    x = np.arange(256); weave = ((x[None, :] // 2 + x[:, None] // 2) % 2) * 0.06
    t = noise2(256, 256, 16, 2) * 0.08 + weave
    c = np.array(base)[None, None] * (0.94 + t[..., None])
    return tex_image(name, np.clip(c, 0, 1))

# ---------------------------------------------------------------- 1. Metro car
def car():
    reset()
    L, W, r = 4.4, 1.85, 0.33
    blue = mat("paint", srgb('#3d6fb6'), 0.25, 0.4)
    glass = mat("glass", srgb('#1c2530'), 0.05, 0.3)
    black = mat("trim", srgb('#141414'), 0.6)
    rubber = mat("tyre", srgb('#1b1b1b'), 0.85)
    rim = mat("rim", srgb('#c8ccd2'), 0.25, 1.0)
    cabin_in = mat("interior", srgb('#2b2b2e'), 0.8)
    seat = mat("seat", srgb('#3a3a40'), 0.9, image=fabric_tex(srgb('#3a3a40'), "seatfab"))
    head = mat("headlight", srgb('#ffffff'), 0.1, emit=srgb('#fff6dc'), estr=2.0)
    tail = mat("taillight", srgb('#8c0c0c'), 0.2, emit=srgb('#ff2020'), estr=0.6)
    chrome = mat("chrome", srgb('#e0e0e0'), 0.1, 1.0)

    def profile(name, pts, width, m, bev):
        bm = bmesh.new()
        vs = [bm.verts.new((x, -width / 2, z)) for x, z in pts]
        f = bm.faces.new(vs)
        bmesh.ops.extrude_face_region(bm, geom=[f])
        for v in bm.verts:
            if abs(v.co.y + width / 2) < 1e-6 and v not in vs: pass
        ext = [v for v in bm.verts if v not in vs]
        for v in ext: v.co.y = width / 2
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = mesh_obj(name, bm, m)
        md = o.modifiers.new("b", 'BEVEL'); md.width = bev; md.segments = 4; md.limit_method = 'ANGLE'
        apply_mods(o); smooth(o, 0.7); box_uv(o)
        return o

    lower = profile("body", [(-2.2, 0.32), (2.2, 0.32), (2.22, 0.55), (2.18, 0.72), (2.0, 0.84), (1.0, 0.95), (-1.45, 0.98), (-2.15, 0.96), (-2.22, 0.82)], W, blue, 0.07)
    cab = profile("cabin", [(1.0, 0.94), (0.35, 1.47), (-0.85, 1.49), (-1.45, 0.97)], W * 0.86, glass, 0.06)
    roofp = profile("roof", [(0.32, 1.45), (0.3, 1.51), (-0.86, 1.53), (-0.88, 1.47)], W * 0.87, blue, 0.03)
    pillars = []
    for y in (-1, 1):
        for a, b in [((1.0, 0.95), (0.35, 1.47)), ((-0.02, 0.97), (-0.02, 1.47)), ((-1.45, 0.97), (-0.86, 1.48))]:
            mid = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); ln = math.dist(a, b)
            ang = math.atan2(b[1] - a[1], b[0] - a[0])
            pillars.append(box("pillar", (ln, 0.02, 0.07), (mid[0], y * W * 0.43, mid[1]), blue, rot=(0, -ang, 0)))
    # wheel arches
    for x in (1.35, -1.35):
        c = cyl("arch", r + 0.06, W + 0.4, (x, 0, r), None, 32, rot=(math.pi / 2, 0, 0))
        boolean(lower, c); bpy.data.objects.remove(c)
    # interior tub, seats, wheel
    box("floor", (3.0, W * 0.8, 0.4), (-0.3, 0, 0.55), cabin_in)
    for x in (0.15, -0.95):
        for y in (-0.42, 0.42):
            box("seat", (0.5, 0.5, 0.14), (x, y, 0.76), seat, 0.04)
            box("seatback", (0.12, 0.48, 0.6), (x - 0.27, y, 1.08), seat, 0.04, rot=(0, -0.2, 0))
    box("dash", (0.4, W * 0.8, 0.2), (0.75, 0, 0.98), cabin_in, 0.05)
    sw = link(bpy.data.objects.new("wheel", bpy.data.meshes.new("w")))
    bm = bmesh.new(); bmesh.ops.create_circle(bm, segments=24, radius=0.18); bm.to_mesh(sw.data); bm.free()
    md = sw.modifiers.new("s", 'SCREW'); md.angle = 0; md.steps = 1
    sk = sw.modifiers.new("sk", 'SKIN')
    tor = bpy.data.objects.new("swheel", bpy.data.meshes.new("swm")); bpy.data.objects.remove(sw)
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=False, segments=24, radius1=0.18, radius2=0.18, depth=0.03)
    me = bpy.data.meshes.new("sw"); bm.to_mesh(me); bm.free()
    swo = link(bpy.data.objects.new("steering", me)); swo.data.materials.append(cabin_in)
    swo.location = (0.52, -0.42, 1.05); swo.rotation_euler = (0, math.radians(-65), 0)
    sol = swo.modifiers.new("t", 'SOLIDIFY'); sol.thickness = 0.03; apply_mods(swo)
    # lights, bumpers, grille, plates, mirrors
    for y in (-0.62, 0.62):
        h = box("headlight", (0.06, 0.36, 0.12), (2.17, y, 0.72), head, 0.02); h.rotation_euler = (0, -0.35, 0)
        box("taillight", (0.05, 0.34, 0.12), (-2.2, y, 0.84), tail, 0.02)
        m = box("mirror", (0.12, 0.14, 0.09), (0.85, y * 1.62, 1.05), blue, 0.02)
    box("grille", (0.05, 0.7, 0.14), (2.2, 0, 0.58), black, 0.02)
    box("bumperF", (0.16, W + 0.02, 0.16), (2.18, 0, 0.38), black, 0.05)
    box("bumperR", (0.16, W + 0.02, 0.16), (-2.18, 0, 0.4), black, 0.05)
    box("plateF", (0.02, 0.5, 0.12), (2.27, 0, 0.45), mat("plate", (0.9, 0.9, 0.85), 0.4))
    # doors (front pair, hinged at their front edge) cut out of the body + glass
    door_parts = {}
    for side in (-1, 1):
        cutter = box("cut", (1.02, 0.5, 1.2), (0.49, side * (W / 2), 0.92), None)
        pieces = []
        for src in (lower, cab):
            d = src.copy(); d.data = src.data.copy(); link(d)
            boolean(d, cutter, 'INTERSECT'); pieces.append(d)
        door = join(pieces, f"door{'L' if side > 0 else 'R'}")
        set_origin(door, (1.0, side * W / 2, 0.6))
        box("handle", (0.16, 0.03, 0.03), (0.15, side * (W / 2 + 0.02), 0.9), chrome).parent = None
        h = bpy.data.objects["handle"] if "handle" in bpy.data.objects else None
        door_parts[side] = (door, cutter)
    for side, (door, cutter) in door_parts.items():
        boolean(lower, cutter); boolean(cab, cutter); bpy.data.objects.remove(cutter)
    for o in list(bpy.data.objects):
        if o.name.startswith("handle"):
            side = 1 if o.location.y > 0 else -1
            parent(o, door_parts[side][0])
    # boot lid cut, hinged at its front edge (by the rear window)
    cutter = box("cut", (0.8, W * 0.86, 0.4), (-1.83, 0, 0.95), None)
    lid = lower.copy(); lid.data = lower.data.copy(); link(lid); boolean(lid, cutter, 'INTERSECT'); boolean(lower, cutter)
    bpy.data.objects.remove(cutter); lid.name = "boot"; set_origin(lid, (-1.44, 0, 0.98))
    box("bootfloor", (0.72, W * 0.82, 0.04), (-1.82, 0, 0.62), cabin_in)
    # wheels
    wheels = []
    for x in (1.35, -1.35):
        for y in (-0.78, 0.78):
            piv = empty(f"wheel{'F' if x > 0 else 'R'}{'L' if y > 0 else 'R'}", (x, y, r))
            t = cyl("tyre", r, 0.22, (x, y, r), rubber, 32, rot=(math.pi / 2, 0, 0))
            bev = t.modifiers.new("b", 'BEVEL'); bev.width = 0.05; bev.segments = 3; apply_mods(t); smooth(t)
            rm = cyl("rim", r * 0.62, 0.23, (x, y, r), rim, 10, rot=(math.pi / 2, 0, 0))
            hub = cyl("hub", 0.06, 0.24, (x, y, r), chrome, 12, rot=(math.pi / 2, 0, 0))
            for o in (t, rm, hub): parent(o, piv)
            wheels.append(piv)
    # animations
    clip("Doors", [(door_parts[1][0], "rotation_euler", [(1, (0, 0, 0)), (24, (0, 0, -1.15)), (60, (0, 0, -1.15)), (84, (0, 0, 0))]),
                   (door_parts[-1][0], "rotation_euler", [(1, (0, 0, 0)), (24, (0, 0, 1.15)), (60, (0, 0, 1.15)), (84, (0, 0, 0))])])
    clip("Boot", [(lid, "rotation_euler", [(1, (0, 0, 0)), (24, (0, 1.25, 0)), (60, (0, 1.25, 0)), (84, (0, 0, 0))])])
    clip("Drive", [(w, "rotation_euler", [(1, (0, 0, 0)), (31, (0, -2 * math.pi, 0))]) for w in wheels], 'LINEAR')
    export("car_metro")

# ---------------------------------------------------------------- 2. scooter
def scooter():
    reset()
    paint = mat("paint", srgb('#d8483c'), 0.3, 0.2)
    cream = mat("cream", srgb('#efe6d2'), 0.5)
    black = mat("black", srgb('#161616'), 0.7)
    rubber = mat("tyre", srgb('#1b1b1b'), 0.85)
    chrome = mat("chrome", srgb('#dcdcdc'), 0.12, 1.0)
    head = mat("lamp", (1, 1, 1), 0.1, emit=srgb('#fff4d6'), estr=2)
    r = 0.24
    rear = sphere("cowl", 0.36, (-0.42, 0, 0.5), paint, 32, 16, (1.4, 0.82, 0.78)); smooth(rear)
    cut = box("c", (2, 2, 1), (0, 0, -0.2), None); boolean(rear, cut); bpy.data.objects.remove(cut)
    box("floorboard", (0.62, 0.36, 0.05), (0.14, 0, 0.3), black, 0.02)
    box("tunnel", (0.5, 0.18, 0.18), (0.18, 0, 0.36), paint, 0.06)
    # leg shield: a bent slab
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=12, y_segments=6, size=0.5)
    for v in bm.verts:
        y, z = v.co.x * 0.46, 0.66 + v.co.y * 0.7
        v.co = Vector((0.46 - 0.1 * (y / 0.23) ** 2 + 0.06 * (z - 0.3), y, z))
    shield = mesh_obj("legshield", bm, paint); s = shield.modifiers.new("s", 'SOLIDIFY'); s.thickness = 0.025; apply_mods(shield); smooth(shield)
    seat = box("seat", (0.6, 0.28, 0.09), (-0.36, 0, 0.82), black, 0.04); smooth(seat)
    box("rack", (0.22, 0.22, 0.02), (-0.78, 0, 0.78), chrome)
    tl = box("taillight", (0.04, 0.12, 0.06), (-0.92, 0, 0.6), mat("tail", srgb('#8c0c0c'), 0.2, emit=srgb('#ff2020'), estr=0.6), 0.01)
    # rear wheel
    rw = empty("wheelR", (-0.55, 0, r))
    for o in (cyl("tyre", r, 0.1, (-0.55, 0, r), rubber, 28, rot=(math.pi / 2, 0, 0)), cyl("rim", r * 0.6, 0.11, (-0.55, 0, r), chrome, 10, rot=(math.pi / 2, 0, 0))):
        parent(o, rw)
    # steering assembly (tilted fork)
    steer = empty("steer", (0.62, 0, 0.3)); steer.rotation_euler = (0, -0.38, 0)
    fork = cyl("fork", 0.03, 0.75, (0.62, 0, 0.62), chrome, 12)
    fork.rotation_euler = (0, -0.38, 0)
    fender = sphere("fender", 0.2, (0.72, 0, 0.32), paint, 24, 12, (1.1, 0.55, 0.7)); smooth(fender)
    cutf = box("c", (1, 1, 0.4), (0.72, 0, 0.08), None); boolean(fender, cutf); bpy.data.objects.remove(cutf)
    hs = sphere("headset", 0.12, (0.5, 0, 1.0), paint, 24, 12, (1.0, 1.1, 0.7)); smooth(hs)
    lamp = sphere("headlamp", 0.07, (0.6, 0, 1.0), head, 20, 10, (0.5, 1, 1))
    bar = cyl("handlebar", 0.016, 0.7, (0.48, 0, 1.05), chrome, 12, rot=(math.pi / 2, 0, 0))
    grips = [cyl("grip", 0.022, 0.12, (0.48, y, 1.05), black, 12, rot=(math.pi / 2, 0, 0)) for y in (-0.3, 0.3)]
    mirrors = [sphere("mirror", 0.04, (0.46, y, 1.22), chrome, 12, 8, (0.4, 1, 1)) for y in (-0.26, 0.26)]
    stems = [cyl("stem", 0.007, 0.17, (0.47, y, 1.13), chrome, 6) for y in (-0.26, 0.26)]
    fw = empty("wheelF", (0.72, 0, r))
    for o in (cyl("tyre", r, 0.1, (0.72, 0, r), rubber, 28, rot=(math.pi / 2, 0, 0)), cyl("rim", r * 0.6, 0.11, (0.72, 0, r), chrome, 10, rot=(math.pi / 2, 0, 0))):
        parent(o, fw)
    steer.rotation_euler = (0, 0, 0)
    for o in [fork, fender, hs, lamp, bar, fw, *grips, *mirrors, *stems]: parent(o, steer)
    steer.rotation_euler = (0, 0, 0)
    for o in (rear, shield, seat, fender, hs): box_uv(o)
    clip("Ride", [(fw, "rotation_euler", [(1, (0, 0, 0)), (21, (0, -2 * math.pi, 0))]), (rw, "rotation_euler", [(1, (0, 0, 0)), (21, (0, -2 * math.pi, 0))])], 'LINEAR')
    clip("Steer", [(steer, "rotation_euler", [(1, (0, 0, 0)), (20, (0, 0, 0.45)), (50, (0, 0, -0.45)), (70, (0, 0, 0))])])
    export("scooter")

# ---------------------------------------------------------------- 3. tree
def tree():
    reset()
    random.seed(4)
    bark = mat("bark", (1, 1, 1), 0.95, image=bark_tex())
    leaves = mat("leaves", (1, 1, 1), 0.85, image=leaf_tex())
    wood = []
    def seg(a, b, r0, r1, sides=10):
        a, b = Vector(a), Vector(b); d = b - a
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=False, segments=sides, radius1=r0, radius2=r1, depth=d.length)
        o = mesh_obj("branch", bm, bark)
        o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
        o.location = (a + b) / 2
        wood.append(o)
    seg((0, 0, 0), (0, 0, 4.4), 0.38, 0.2, 14)
    crown = empty("crown", (0, 0, 2.8))
    canopies = []
    cl = bpy.data.textures.new("n", 'CLOUDS'); cl.noise_scale = 0.45
    for i in range(7):
        ang = i * 2 * math.pi / 7 + random.random() * 0.5
        reach = 1.5 + random.random() * 1.0; hgt = 4.3 + random.random() * 1.3
        end = Vector((math.cos(ang) * reach, math.sin(ang) * reach, hgt))
        fork = end * 0.72; fork.z = 3.7 + random.random() * 0.5
        seg((0, 0, 2.7 + random.random()), fork, 0.15, 0.1, 8); seg(fork, end, 0.08, 0.04, 6)
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=1)
        c = mesh_obj("leaves", bm, leaves)
        c.scale = (1.4 + random.random() * 0.5, 1.4 + random.random() * 0.4, 1.15 + random.random() * 0.4)
        c.location = (end.x, end.y, end.z + 0.45)
        d = c.modifiers.new("d", 'DISPLACE'); d.texture = cl; d.strength = 0.55; d.mid_level = 0.5
        apply_mods(c); smooth(c, 3); box_uv(c, 0.6)
        canopies.append(c)
    trunk = join(wood, "wood"); smooth(trunk, 3)
    # UV the bark around the trunk (cylindrical)
    me = trunk.data; uv = me.uv_layers.new().data if not me.uv_layers else me.uv_layers.active.data
    for p in me.polygons:
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = (math.atan2(v.y, v.x) / math.pi, v.z * 0.6)
    leafy = join(canopies, "canopy"); parent(leafy, crown)
    bpy.ops.object.select_all(action='DESELECT')
    clip("Wind", [(crown, "rotation_euler", [(1, (0, 0, 0)), (30, (0.035, 0.02, 0)), (60, (-0.02, -0.03, 0)), (90, (0.025, -0.01, 0)), (120, (0, 0, 0))])])
    export("tree")

# ---------------------------------------------------------------- 4. traffic light
def traffic_light():
    reset()
    pole_m = mat("pole", srgb('#2f3336'), 0.45, 0.6)
    head_m = mat("housing", srgb('#1d2022'), 0.5, 0.3)
    cyl("pole", 0.08, 3.4, (0, 0, 1.7), pole_m, 20)
    cyl("base", 0.16, 0.3, (0, 0, 0.15), pole_m, 20)
    box("arm", (0.06, 0.06, 0.4), (0.1, 0, 3.25), pole_m)
    box("head", (0.28, 0.36, 1.0), (0.26, 0, 3.0), head_m, 0.04)
    box("backplate", (0.02, 0.56, 1.2), (0.11, 0, 3.0), head_m)
    cols = [('#ff2b1c', 3.31), ('#ffb21c', 3.0), ('#2bff6a', 2.69)]
    lit = []
    for i, (c, z) in enumerate(cols):
        dim = mat(f"lens{i}", tuple(x * 0.12 for x in srgb(c)), 0.2)
        cyl(f"lens{i}", 0.12, 0.03, (0.41, 0, z), dim, 28, rot=(0, math.pi / 2, 0))
        vis = cyl(f"visor{i}", 0.145, 0.22, (0.5, 0, z + 0.01), head_m, 28, rot=(0, math.pi / 2, 0), cap=False)
        cutv = box("c", (0.4, 0.4, 0.2), (0.5, 0, z - 0.12), None); boolean(vis, cutv); bpy.data.objects.remove(cutv)
        s = vis.modifiers.new("s", 'SOLIDIFY'); s.thickness = 0.01; apply_mods(vis)
        on = cyl(f"lit{i}", 0.118, 0.035, (0.415, 0, z), mat(f"on{i}", srgb(c), 0.2, emit=srgb(c), estr=6), 28, rot=(0, math.pi / 2, 0))
        lit.append(on)
    z0 = (0.001, 0.001, 0.001); one = (1, 1, 1)
    # green 0-70, yellow 70-100, red 100-190 frames
    clip("Cycle", [(lit[2], "scale", [(1, one), (70, z0), (190, z0)]), (lit[1], "scale", [(1, z0), (70, one), (100, z0), (190, z0)]),
                   (lit[0], "scale", [(1, z0), (100, one), (190, one)])], 'CONSTANT')
    export("traffic_light")

# ---------------------------------------------------------------- 5. park bench
def bench():
    reset()
    wood = mat("wood", (1, 1, 1), 0.7, image=wood_tex(srgb('#5a3a22'), srgb('#9a6a42'), "benchwood"))
    iron = mat("iron", srgb('#1f2a22'), 0.5, 0.7)
    for i in range(5): box("slat", (2.5, 0.11, 0.045), (0, (i - 2) * 0.13, 0.7), wood, 0.012)
    for i in range(4):
        box("back", (2.5, 0.085, 0.11), (0, -0.33 - i * 0.025, 0.94 + i * 0.15), wood, 0.012, rot=(0.17, 0, 0))
    for x in (-0.98, 0.98):
        # side frame from a polygon
        bm = bmesh.new()
        pts = [(0.28, 0), (0.22, 0), (0.18, 0.62), (-0.26, 0.62), (-0.3, 0), (-0.36, 0), (-0.32, 0.66), (-0.42, 1.48), (-0.36, 1.5), (-0.27, 0.72), (0.3, 0.72), (0.34, 0.66)]
        vs = [bm.verts.new((x - 0.035, y, z)) for y, z in pts]
        f = bm.faces.new(vs); r = bmesh.ops.extrude_face_region(bm, geom=[f])
        for v in r['geom']:
            if isinstance(v, bmesh.types.BMVert): v.co.x += 0.07
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = mesh_obj("frame", bm, iron); b = o.modifiers.new("b", 'BEVEL'); b.width = 0.012; b.segments = 2; apply_mods(o); smooth(o)
        arm = box("armrest", (0.07, 0.6, 0.05), (x * 1.16 / 0.98 * 0.98 + (0.1 if x > 0 else -0.1), 0.0, 0.98), iron, 0.02)
        box("armpost", (0.05, 0.05, 0.28), (arm.location.x, 0.24, 0.84), iron, 0.01)
        box("armback", (0.05, 0.05, 0.3), (arm.location.x, -0.28, 0.85), iron, 0.01)
        box("foot", (0.1, 0.7, 0.03), (x, -0.04, 0.015), iron, 0.01)
    export("bench")

# ---------------------------------------------------------------- 6. park bin
def trash_bin():
    reset()
    green = mat("binmetal", srgb('#2d4a35'), 0.45, 0.6)
    dark = mat("liner", srgb('#121212'), 0.6)
    canm = mat("can", srgb('#c8282b'), 0.25, 0.8)
    R0, H = 0.24, 0.88
    n = 22
    for i in range(n):
        a = i / n * 2 * math.pi
        box("bar", (0.022, 0.05, H - 0.12), (math.cos(a) * R0, math.sin(a) * R0, H / 2 + 0.02), green, 0.006, rot=(0, 0, a))
    for z in (0.1, H * 0.55, H):
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=False, segments=36, radius1=R0 + 0.012, radius2=R0 + 0.012, depth=0.05)
        o = mesh_obj("band", bm, green); o.location = (0, 0, z); s = o.modifiers.new("s", 'SOLIDIFY'); s.thickness = 0.012; apply_mods(o); smooth(o)
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=False, segments=36, radius1=R0 - 0.015, radius2=R0 - 0.03, depth=H - 0.05)
    lin = mesh_obj("bag", bm, dark); lin.location = (0, 0, H / 2 + 0.01); smooth(lin)
    cyl("bottom", R0 - 0.02, 0.03, (0, 0, 0.03), dark, 36)
    for i in range(3):
        a = i / 3 * 2 * math.pi
        box("leg", (0.05, 0.05, 0.06), (math.cos(a) * R0 * 0.8, math.sin(a) * R0 * 0.8, 0.0), green)
    # a can thrown in
    can = cyl("can", 0.033, 0.12, (0.0, 0, H + 0.6), canm, 20)
    clip("Toss", [(can, "location", [(1, (-0.5, 0, H + 0.55)), (14, (-0.1, 0, H + 0.35)), (24, (0, 0, H + 0.05)), (34, (0, 0, 0.12)), (70, (0, 0, 0.12))]),
                  (can, "rotation_euler", [(1, (0, 0, 0)), (34, (0, 2.6, 0)), (70, (0, 2.6, 0))])])
    export("trash_bin")

# ---------------------------------------------------------------- 7. apartment door
def door():
    reset()
    paint = mat("doorpaint", srgb('#ece7dc'), 0.45)
    frame_m = mat("casing", srgb('#f6f3ec'), 0.4)
    brass = mat("brass", srgb('#c7a34f'), 0.25, 1.0)
    wall = mat("wall", srgb('#cfc5b4'), 0.9)
    W, H, T = 0.92, 2.05, 0.045
    box("wallL", (0.6, 0.14, 2.6), (-W / 2 - 0.3 - 0.06, 0, 1.3), wall)
    box("wallR", (0.6, 0.14, 2.6), (W / 2 + 0.3 + 0.06, 0, 1.3), wall)
    box("wallT", (W + 0.12, 0.14, 2.6 - H - 0.06), (0, 0, H + 0.06 + (2.6 - H - 0.06) / 2), wall)
    for x in (-W / 2 - 0.03, W / 2 + 0.03): box("jamb", (0.07, 0.18, H + 0.06), (x, 0, (H + 0.06) / 2), frame_m, 0.008)
    box("head", (W + 0.13, 0.18, 0.07), (0, 0, H + 0.035), frame_m, 0.008)
    hinge = empty("leaf", (-W / 2, 0.03, 0))
    parts = [box("leafslab", (W - 0.01, T, H - 0.01), (0, 0.03, H / 2), paint, 0.006)]
    for z, h in ((0.55, 0.75), (1.48, 0.85)):
        for side in (-1, 1):
            parts.append(box("panel", (W * 0.66, 0.012, h), (0, 0.03 + side * (T / 2 + 0.004), z), paint, 0.01))
    knobp = empty("handle", (W / 2 - 0.08, 0.03, 1.0))
    for side in (-1, 1):
        rose = cyl("rose", 0.03, 0.01, (W / 2 - 0.08, 0.03 + side * (T / 2 + 0.006), 1.0), brass, 20, rot=(math.pi / 2, 0, 0))
        lever = box("lever", (0.13, 0.018, 0.022), (W / 2 - 0.14, 0.03 + side * (T / 2 + 0.035), 1.0), brass, 0.008)
        nk = cyl("neck", 0.01, 0.04, (W / 2 - 0.08, 0.03 + side * (T / 2 + 0.02), 1.0), brass, 10, rot=(math.pi / 2, 0, 0))
        parts.append(rose); parent(lever, knobp); parent(nk, knobp)
        parts.append(box("lockplate", (0.03, 0.004, 0.08), (W / 2 - 0.08, 0.03 + side * (T / 2 + 0.003), 0.86), brass))
    for z in (0.25, 1.0, 1.8):
        parts.append(cyl("hinge", 0.012, 0.09, (-W / 2, 0.03 + T / 2, z), brass, 10))
    for p in parts: parent(p, hinge)
    parent(knobp, hinge)
    clip("Open", [(knobp, "rotation_euler", [(1, (0, 0, 0)), (8, (0, -0.6, 0)), (16, (0, 0, 0)), (80, (0, 0, 0)), (86, (0, -0.6, 0)), (92, (0, 0, 0))]),
                  (hinge, "rotation_euler", [(1, (0, 0, 0)), (10, (0, 0, 0)), (40, (0, 0, 1.6)), (60, (0, 0, 1.6)), (88, (0, 0, 0))])])
    export("door")

# ---------------------------------------------------------------- 8. bed with a sheet that turns down
def bed():
    reset()
    wood = mat("bedwood", (1, 1, 1), 0.6, image=wood_tex(srgb('#6b4a32'), srgb('#a5784f'), "bedwood"))
    mattress_m = mat("mattress", srgb('#f2f0ea'), 0.9)
    sheet_m = mat("sheet", (1, 1, 1), 0.85, image=fabric_tex(srgb('#7fa6c9'), "sheetfab"))
    pillow_m = mat("pillow", (1, 1, 1), 0.9, image=fabric_tex(srgb('#f7f5f0'), "pillowfab"))
    L, W, top = 2.0, 1.4, 0.58
    box("frame", (L + 0.06, W + 0.06, 0.22), (0, 0, 0.25), wood, 0.02)
    for x, y in ((-1, -1), (-1, 1), (1, -1), (1, 1)): box("leg", (0.07, 0.07, 0.16), (x * (L / 2 - 0.02), y * (W / 2 - 0.02), 0.08), wood)
    box("headboard", (0.06, W + 0.1, 0.75), (L / 2 + 0.04, 0, 0.72), wood, 0.02)
    mt = box("mattress", (L, W, 0.22), (0, 0, top - 0.11), mattress_m, 0.05, 4)
    pl = box("pillow", (0.38, 0.62, 0.12), (L / 2 - 0.27, 0, top + 0.06), pillow_m, 0.05, 4); smooth(pl)
    # the sheet in its own 2D coords: s along the bed (head +L/2 .. foot -L/2 - drop), t across (wall -W/2 .. open +W/2 + drop)
    drop = 0.3; nx, ny = 44, 32
    s0, s1 = -L / 2 - drop, L / 2 - 0.45; t0, t1 = -W / 2, W / 2 + drop
    def to3d(s, t, lift=0.0):
        z = top + 0.004 + lift
        x, y = s, t
        if s < -L / 2: z -= (-L / 2 - s); x = -L / 2 - 0.01 - lift
        if t > W / 2: z -= (t - W / 2); y = W / 2 + 0.01 + lift
        return Vector((x, y, z))
    # fold line: the corner at (head, open) folded back over the bisector between it and a point down the bed
    C = Vector((s1, t1)); T = Vector((s1 - 1.1, -0.1))
    mid = (C + T) / 2; n = (C - T).normalized()
    bm = bmesh.new(); grid = []
    for i in range(nx + 1):
        row = []
        for j in range(ny + 1):
            s = s0 + (s1 - s0) * i / nx; t = t0 + (t1 - t0) * j / ny
            row.append(bm.verts.new(to3d(s, t)))
        grid.append(row)
    for i in range(nx):
        for j in range(ny): bm.faces.new((grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1]))
    sheet = mesh_obj("sheet", bm, sheet_m)
    me = sheet.data; uvl = me.uv_layers.new().data
    for p in me.polygons:
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index]; i, j = divmod(v.index, ny + 1)
            uvl[li].uv = (i / nx * 2, j / ny * 1.6)
    sheet.shape_key_add(name="Basis")
    k = sheet.shape_key_add(name="Turned")
    for i in range(nx + 1):
        for j in range(ny + 1):
            s = s0 + (s1 - s0) * i / nx; t = t0 + (t1 - t0) * j / ny; P = Vector((s, t))
            d = (P - mid).dot(n)
            if d > 0:
                Q = P - 2 * d * n
                k.data[i * (ny + 1) + j].co = to3d(Q.x, Q.y, 0.012 + 0.02 * min(d, 0.3))
            elif d > -0.06:
                k.data[i * (ny + 1) + j].co = to3d(s, t, 0.02 * (1 + d / 0.06))
    sheet_m.use_backface_culling = False
    smooth(sheet, 3)
    sheet.data.shape_keys.use_relative = True
    clip("Turn down", [(k, "value", [(1, 0.0), (30, 1.0), (70, 1.0), (100, 0.0)])])
    export("bed")

# ---------------------------------------------------------------- 9. fridge
def fridge():
    reset()
    steel = mat("steel", srgb('#eef0f2'), 0.28, 0.25)
    liner = mat("liner", srgb('#f4f5f6'), 0.5)
    glassm = mat("shelfglass", srgb('#cfe4ea'), 0.05, alpha=0.35)
    light = mat("light", (1, 1, 1), 0.2, emit=srgb('#eef6ff'), estr=1.5)
    W, D, H = 0.72, 0.68, 1.82
    # cabinet: back, sides, top, bottom (hollow)
    box("back", (0.04, W, H), (-D / 2 + 0.02, 0, H / 2), steel)
    for y in (-1, 1): box("side", (D - 0.04, 0.04, H), (0.02, y * (W / 2 - 0.02), H / 2), steel)
    box("top", (D - 0.04, W - 0.08, 0.04), (0.02, 0, H - 0.02), steel)
    box("bottom", (D - 0.04, W - 0.08, 0.1), (0.02, 0, 0.05), steel)
    box("inner", (0.01, W - 0.1, H - 0.2), (-D / 2 + 0.045, 0, H / 2), liner)
    box("lamp", (0.08, 0.2, 0.02), (0.0, 0, H - 0.05), light)
    for z in (0.55, 0.95, 1.35): box("shelf", (D - 0.12, W - 0.1, 0.01), (0.0, 0, z), glassm)
    box("crisper", (D - 0.14, W - 0.12, 0.3), (0.0, 0, 0.26), mat("crisper", srgb('#e9f2f4'), 0.2, alpha=0.6), 0.01)
    rnd = random.Random(3)
    cols = ['#d8362e', '#f1b52b', '#3f8f3a', '#e86a2a', '#2f6fbf']
    for z in (0.56, 0.96, 1.36):
        for k in range(4):
            y = -0.25 + k * 0.17
            if rnd.random() < 0.5:
                cyl("jar", 0.045, 0.14, (rnd.uniform(-0.15, 0.1), y, z + 0.075), mat("jar", srgb(rnd.choice(cols)), 0.3), 16)
            else:
                sphere("fruit", 0.04, (rnd.uniform(-0.15, 0.1), y, z + 0.045), mat("fruit", srgb(rnd.choice(cols)), 0.4), 14, 8)
    # door, hinged on its right edge (seen from the front)
    hinge = empty("door", (D / 2, -W / 2, 0))
    parts = [box("doorslab", (0.05, W, H - 0.02), (D / 2 + 0.025, 0, H / 2), steel, 0.012)]
    parts.append(box("doorliner", (0.02, W - 0.08, H - 0.12), (D / 2 - 0.01, 0, H / 2), liner))
    parts.append(box("handle", (0.04, 0.025, 0.7), (D / 2 + 0.08, W / 2 - 0.07, 1.15), steel, 0.01))
    for z in (0.6, 1.05, 1.45):
        parts.append(box("bin", (0.1, W - 0.12, 0.08), (D / 2 - 0.07, 0, z), glassm, 0.005))
        for k in range(3):
            parts.append(cyl("bottle", 0.035, 0.22, (D / 2 - 0.07, -0.2 + k * 0.2, z + 0.1), mat("bottle", srgb(cols[k + 1]), 0.15), 14))
    for p in parts: parent(p, hinge)
    clip("Open", [(hinge, "rotation_euler", [(1, (0, 0, 0)), (24, (0, 0, -1.9)), (60, (0, 0, -1.9)), (84, (0, 0, 0))])])
    export("fridge")

# ---------------------------------------------------------------- 10. grocery fruit crate
def crate():
    reset()
    wood = mat("cratewood", (1, 1, 1), 0.8, image=wood_tex(srgb('#9b7a52'), srgb('#d1b184'), "cratewood"))
    L, W, H = 1.0, 0.6, 0.32
    for y in (-1, 1):
        for k in range(3): box("sideslat", (L, 0.02, 0.085), (0, y * W / 2, 0.06 + k * 0.105), wood, 0.004)
    for x in (-1, 1):
        for k in range(3): box("endslat", (0.02, W, 0.085), (x * L / 2, 0, 0.06 + k * 0.105), wood, 0.004)
    for k in range(5): box("floor", (L, 0.1, 0.015), (0, -0.24 + k * 0.12, 0.03), wood)
    for x in (-1, 1):
        for y in (-1, 1): box("corner", (0.04, 0.04, H), (x * (L / 2 - 0.02), y * (W / 2 - 0.02), H / 2), wood)
    rnd = random.Random(5)
    reds = [mat(f"apple{i}", srgb(c), 0.35) for i, c in enumerate(['#b8211f', '#c9302a', '#9e1c1c', '#d0452c', '#8fb53a'])]
    stem = mat("stem", srgb('#4b3621'), 0.8)
    apples = []
    for layer in range(4):
        n = [40, 30, 18, 8][layer]
        for k in range(n):
            ax = rnd.uniform(-0.42 + layer * 0.06, 0.42 - layer * 0.06); ay = rnd.uniform(-0.24 + layer * 0.04, 0.24 - layer * 0.04)
            z = 0.08 + layer * 0.07 + rnd.uniform(0, 0.02) + (0.2 - abs(ax) * 0.2) * layer * 0.1
            a = sphere("apple", 0.042, (ax, ay, z), rnd.choice(reds), 14, 9, (1, 1, 0.88)); smooth(a, 3)
            a.rotation_euler = (rnd.uniform(-0.5, 0.5), rnd.uniform(-0.5, 0.5), 0)
            st = cyl("stem", 0.003, 0.02, (ax, ay, z + 0.042), stem, 5)
            apples += [a, st]
    join(apples, "apples")
    export("fruit_crate")

if __name__ == '__main__':
  for f in [globals()[n] for n in (sys.argv[sys.argv.index('--') + 2:] or ['car','scooter','tree','traffic_light','bench','trash_bin','door','bed','fridge','crate'])]:
    try:
        f()
    except Exception as e:
        import traceback; traceback.print_exc(); print("FAILED", f.__name__)
