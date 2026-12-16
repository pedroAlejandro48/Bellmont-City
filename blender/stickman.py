"""The characters' stick-figure body parts (stickman.glb), in game coordinates (y up, z front), each part a node
centred on its own origin exactly as CharacterBody / Ragdoll / the starter picture place them:
capsules (radius r, straight middle L, along y — the same shapes as three's CapsuleGeometry), the neck (a cylinder)
and the head (a sphere). Smooth normals set exactly from each surface. One material "stickSkin" — the game puts its
own body colour on every part, so only the shapes come from here."""
from props import *
import bmesh

# name: (radius, straight length). Limbs' straight part is the whole bone, so each rounded end is centred on its
# joint: a bent knee or elbow turns round the ball's middle and stays smooth (no corner sticking out).
CAPS = {
    "leg": (0.075, 0.46),
    "arm": (0.06, 0.3),
    "fore": (0.055, 0.28),
    "foot": (0.07, 0.1),
    "torso": (0.16, 0.29),
    "shoulder": (0.07, 0.22),
    # the ragdoll's parts
    "rPelvis": (0.115, 0.26 - 0.08),
    "rTorso": (0.16, 0.56 - 0.22),
    "rLeg": (0.075, 0.46),
    "rArm": (0.06, 0.3),
    "rFore": (0.055, 0.28),
}

def G(x, y, z): return (x, -z, y)
def GN(x, y, z): return (x, -z, y)

def build(name, verts, normals, faces, m):
    me = bpy.data.meshes.new(name)
    me.from_pydata([G(*v) for v in verts], [], faces)
    me.update()
    for p in me.polygons: p.use_smooth = True
    me.normals_split_custom_set_from_vertices([GN(*n) for n in normals])
    o = link(bpy.data.objects.new(name, me))
    o.data.materials.append(m)
    return o

def capsule(name, r, L, m, radial=16, cap=8):
    """Rings from the top pole down: a hemisphere, the straight middle, a hemisphere."""
    rings = []  # (y, ring radius, normal y, normal radial)
    for i in range(cap + 1):
        a = (math.pi / 2) * (i / cap)
        rings.append((L / 2 + r * math.cos(a), r * math.sin(a), math.cos(a), math.sin(a)))
    for i in range(cap + 1):
        a = math.pi / 2 + (math.pi / 2) * (i / cap)
        rings.append((-L / 2 + r * math.cos(a), r * math.sin(a), math.cos(a), math.sin(a)))
    return lathe(name, rings, m, radial)

def lathe(name, rings, m, radial):
    verts, normals, faces = [], [], []
    top = rings[0]; verts.append((0, top[0], 0)); normals.append((0, 1, 0))
    for (y, rr, ny, nr) in rings[1:-1]:
        for k in range(radial):
            t = 2 * math.pi * k / radial
            verts.append((rr * math.sin(t), y, rr * math.cos(t))); normals.append((nr * math.sin(t), ny, nr * math.cos(t)))
    bot = rings[-1]; verts.append((0, bot[0], 0)); normals.append((0, -1, 0))
    n = len(rings) - 2; last = len(verts) - 1
    ring = lambda j, k: 1 + j * radial + (k % radial)
    for k in range(radial): faces.append((0, ring(0, k + 1), ring(0, k)))
    for j in range(n - 1):
        for k in range(radial): faces.append((ring(j, k), ring(j, k + 1), ring(j + 1, k + 1), ring(j + 1, k)))
    for k in range(radial): faces.append((last, ring(n - 1, k), ring(n - 1, k + 1)))
    return build(name, verts, normals, faces, m)

def sphere_part(name, r, m, radial=24, rings=18):
    rs = []
    for i in range(rings + 1):
        a = math.pi * i / rings
        rs.append((r * math.cos(a), r * math.sin(a), math.cos(a), math.sin(a)))
    return lathe(name, rs, m, radial)

def cylinder_part(name, r, h, m, radial=16):
    """A plain upright cylinder with flat ends (the neck)."""
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=radial, radius1=r, radius2=r, depth=h)
    o = mesh_obj(name, bm, m)
    o.rotation_euler = (math.pi / 2, 0, 0)  # Blender z → game y
    for p in o.data.polygons: p.use_smooth = len(p.vertices) == 4
    return o

def node(name, obj):
    for o in bpy.data.objects:
        if o is not obj and (o.name == name or o.name.startswith(name + ".")): o.name = "_" + o.name
    root = empty(name)
    obj.name = name + "Mesh"
    parent(obj, root)

def run():
    reset()
    skin = mat("stickSkin", srgb('#ffffff'), 0.72)
    for n, (r, L) in CAPS.items():
        big = n in ("torso", "rTorso")
        node(n, capsule(n + "_m", r, L, skin, 16 if big else 12, 8 if big else 6))
    node("neck", cylinder_part("neck_m", 0.07, 0.12, skin, 12))
    node("head", sphere_part("head_m", 0.14, skin))
    export("stickman")

run()
