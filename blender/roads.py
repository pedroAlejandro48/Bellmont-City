"""Road paint (roads.glb): thin painted pieces lying on the asphalt, worn (a picture of scuffed paint, see-through
where it's worn away). In the game's frame, centred, 1 cm thick from y 0: dashY (a yellow centre dash 2.5 x 0.18),
solidY (6.04 x 0.12, laid end to end in pairs), dashW (a white lane dash 2.5 x 0.12), paintW (a white 1 x 1 piece
the game stretches: zebra stripes, stop lines)."""
from props import *
import bmesh

def G(x, y, z): return (x, -z, y)

def worn(color, seed):
    S = 256
    n = noise2(S, S, 6, 4); f = noise2(S, S, 1.5, 2)
    a = np.clip((n * 0.6 + f * 0.4 - 0.18) * 6, 0, 1)            # worn patches
    c = np.array(srgb(color))[None, None] * (0.9 + 0.12 * noise2(S, S, 2, 2)[..., None])
    return np.concatenate([np.clip(c, 0, 1), a[..., None]], axis=2)

def tex_rgba(name, arr):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=True)
    img.pixels.foreach_set(arr.astype(np.float32).ravel()); img.file_format = 'PNG'; img.pack()
    return img

def paint_mat(name, color, seed):
    m = mat(name, (1, 1, 1), 0.75)
    nt = m.node_tree; p = nt.nodes.get("Principled BSDF")
    t = nt.nodes.new("ShaderNodeTexImage"); t.image = tex_rgba(name, worn(color, seed))
    nt.links.new(t.outputs["Color"], p.inputs["Base Color"]); nt.links.new(t.outputs["Alpha"], p.inputs["Alpha"])
    m.blend_method = 'CLIP' if hasattr(m, 'blend_method') else None
    try: m.surface_render_method = 'DITHERED'
    except Exception: pass
    return m

def piece(name, L, W, m, uvL):
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new()
    y = 0.01
    vs = [bm.verts.new(G(*p)) for p in ((-L / 2, y, W / 2), (L / 2, y, W / 2), (L / 2, y, -W / 2), (-L / 2, y, -W / 2))]
    f = bm.faces.new(vs)
    for lp, uv in zip(f.loops, ((0, 0), (uvL, 0), (uvL, W / 1.0), (0, W / 1.0))): lp[uvl].uv = uv
    f.normal_update()
    if f.normal.z < 0: f.normal_flip()
    return mesh_obj(name, bm, m)

def node(name, objs):
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    for o in objs: parent(o, root)
    return root

def run():
    reset()
    Y = paint_mat("paintYellow", '#e8c547', 1); Wm = paint_mat("paintWhite", '#e6e8e3', 2)
    node("dashY", [piece("dy", 2.5, 0.18, Y, 1.25)])
    node("solidY", [piece("sy", 6.04, 0.12, Y, 3.0)])
    node("dashW", [piece("dw", 2.5, 0.12, Wm, 1.25)])
    node("paintW", [piece("pw", 1.0, 1.0, Wm, 0.5)])
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/roads.glb", export_format='GLB', export_image_format='AUTO', export_apply=True, export_yup=True)
    print("exported roads", os.path.getsize(f"{OUT}/roads.glb") // 1024, "KB")

if __name__ == "__main__": run()
