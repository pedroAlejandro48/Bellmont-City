"""Every menu item (dishes.glb), rebuilt from the game's own part list (blender/dishes.json, dumped from dishes.ts):
each part's shape made in Blender — more segments, bevelled edges, smooth shading — at exactly its place. One node
per item (its name with anything but letters and digits as "_"). Material names carry what the game needs:
"color|rough|metal|opacity|dish|tag" (dish 1 = the plate, saucer or board that stays; tag e.g. nugget#3, one
piece eaten per bite). The game puts its own materials back by that name."""
from props import *
import bmesh, json, re
from mathutils import Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = json.load(open(os.path.join(HERE, "dishes.json")))

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def to_game(v): return Vector((v.x, v.z, -v.y))
def to_blend(v): return Vector((v.x, -v.z, v.y))

def prim(p):
    """The part's shape at the origin in Blender, in three's own local frame (game axes)."""
    t, q = p["type"], p["p"]
    for x in bpy.context.selected_objects: x.select_set(False)
    if t == "BoxGeometry":
        w, h, d = q["width"], q["height"], q["depth"]
        bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.active_object
        o.scale = (w, d, h); bpy.ops.object.transform_apply(scale=True)
        bev = min(w, h, d) * 0.22
        if bev > 0.0004:
            m = o.modifiers.new("b", 'BEVEL'); m.width = min(bev, 0.004); m.segments = 2; apply_mods(o)
        swap = False
    elif t == "CylinderGeometry":
        rt, rb, h = q["radiusTop"], q["radiusBottom"], q["height"]
        seg = 16 if max(rt, rb) < 0.012 else 24 if max(rt, rb) < 0.035 else 32
        bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=max(rb, 1e-5), radius2=max(rt, 1e-5), depth=h,
                                         end_fill_type='NOTHING' if q.get("openEnded") else 'NGON')
        o = bpy.context.active_object
        bev = min(h, max(rt, rb)) * 0.18
        if bev > 0.0004 and not q.get("openEnded"):
            m = o.modifiers.new("b", 'BEVEL'); m.width = min(bev, 0.003); m.segments = 2; m.limit_method = 'ANGLE'; apply_mods(o)
        swap = False
    elif t == "SphereGeometry":
        r = q["radius"]; hemi = q["thetaLength"] < 3.0
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10 if r < 0.01 else 20 if r < 0.03 else 28, ring_count=6 if r < 0.01 else 10 if r < 0.03 else 14, radius=r); o = bpy.context.active_object
        if hemi:
            bm = bmesh.new(); bm.from_mesh(o.data)
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -1e-6], context='VERTS')
            edges = [e for e in bm.edges if e.is_boundary]
            if edges: bmesh.ops.holes_fill(bm, edges=edges, sides=0)
            bm.to_mesh(o.data); bm.free()
        swap = False
    elif t == "TorusGeometry":
        R, r, arc = q["radius"], q["tube"], q["arc"]
        if arc >= 6.28:
            bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=28, minor_segments=10)
            o = bpy.context.active_object
        else:
            cu = bpy.data.curves.new("arc", 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 2; cu.use_fill_caps = True
            n = 32; sp = cu.splines.new('POLY'); sp.points.add(n)
            for i, pt in enumerate(sp.points):
                a = arc * i / n; pt.co = (R * math.cos(a), R * math.sin(a), 0, 1)
            o = bpy.data.objects.new("arc", cu); bpy.context.collection.objects.link(o)
            bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o = bpy.context.active_object
        swap = True     # made in Blender's xy plane = three's torus plane (game xy) after the swap below
    elif t == "CapsuleGeometry":
        r, L = q["radius"], q.get("height", q.get("length", 0.0))
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=r); o = bpy.context.active_object
        for v in o.data.vertices: v.co.z += L / 2 if v.co.z > 0 else -L / 2 if v.co.z < 0 else 0
        swap = False
    else:
        raise RuntimeError(t)
    # The part's transform (three: scale, then rotation XYZ, then position) applied to every vertex in game space.
    rx, ry, rz = p["rot"]
    R = Euler((rx, ry, rz), 'XYZ').to_matrix()
    S = Matrix.Diagonal(Vector(p["scale"])); P = Vector(p["pos"])
    for v in o.data.vertices:
        g = Vector((v.co.x, v.co.y, v.co.z)) if swap else to_game(v.co)
        v.co = to_blend(R @ (S @ g) + P)
    o.data.update()
    for f in o.data.polygons: f.use_smooth = True
    if t == "BoxGeometry" or (t == "CylinderGeometry"):
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    return o

MATS = {}
def part_mat(p, idx):
    tag = p["tag"] or ""
    if tag: tag = f"{tag}#{idx}"
    key = f'{p["color"]}|{round(p["rough"], 3)}|{round(p["metal"], 3)}|{round(p["opacity"], 3)}|{1 if p["dish"] else 0}|{tag}'
    m = MATS.get(key)
    if not m:
        # (Each a hair different in roughness, so the optimizer never merges two and loses a name.)
        m = mat(key, srgb(p["color"]), 0.2 + (len(MATS) % 700) * 0.001, p["metal"], alpha=p["opacity"])
        MATS[key] = m
    return m

def run():
    reset()
    for name, parts in DATA.items():
        objs = []
        for i, p in enumerate(parts):
            o = prim(p); o.name = f"p{i}"
            o.data.materials.clear(); o.data.materials.append(part_mat(p, i)); objs.append(o)
        node("dish_" + re.sub(r"[^A-Za-z0-9]", "_", name), objs)
    export("dishes")

run()
