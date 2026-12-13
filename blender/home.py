"""Home furniture for Bellmont City, built in Blender in the game's own frame (x right, y up, z toward the
viewer of the item's front) and exported as GLB. Sizes match the code-built furniture exactly so the game's
sheets, sitting and walking keep working."""
from props import *

def G(x, y, z): return (x, -z, y)

def gbox(name, x0, x1, y0, y1, z0, z1, m, bevel=0.0, seg=2):
    return box(name, (x1 - x0, z1 - z0, y1 - y0), G((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), m, bevel, seg)

def bed_frame():
    """Single bed, 0.98 wide x 2.05 long, head at -z. Mattress top 0.555, pillow top 0.65 (BedSheet.tsx)."""
    reset()
    w, d = 0.98, 2.05
    MT, PT = 0.555, 0.65
    wood = mat("bedwood", (1, 1, 1), 0.55, image=wood_tex(srgb('#4a2c1a'), srgb('#6e4730'), "bedwood"))
    matt = mat("mattress", (1, 1, 1), 0.92, image=fabric_tex(srgb('#f4f3ef'), "mattressfab"))
    pil = mat("pillow", (1, 1, 1), 0.9, image=fabric_tex(srgb('#f7f6f2'), "pillowfab"))
    piping = mat("piping", srgb('#d9d6cf'), 0.8)
    hw, hd = w / 2, d / 2
    # side rails and foot rail (the bed's box, 0.03..0.33, as the code's frame)
    gbox("rail", -hw, -hw + 0.04, 0.12, 0.33, -hd + 0.06, hd, wood, 0.008)
    gbox("rail", hw - 0.04, hw, 0.12, 0.33, -hd + 0.06, hd, wood, 0.008)
    gbox("footrail", -hw, hw, 0.12, 0.36, hd - 0.045, hd, wood, 0.01)
    gbox("slats", -hw + 0.04, hw - 0.04, 0.29, 0.33, -hd + 0.06, hd - 0.045, wood)
    for x in (-hw + 0.03, hw - 0.03):
        for z in (-hd + 0.09, hd - 0.03):
            gbox("leg", x - 0.03, x + 0.03, 0.0, 0.14, z - 0.03, z + 0.03, wood, 0.006)
    # headboard: posts and a panel, 0.86 tall, at -d/2
    for x in (-hw + 0.03, hw - 0.03):
        gbox("post", x - 0.035, x + 0.035, 0.0, 0.9, -hd, -hd + 0.07, wood, 0.012, 3)
    gbox("headpanel", -hw + 0.06, hw - 0.06, 0.3, 0.84, -hd + 0.015, -hd + 0.055, wood, 0.01)
    gbox("headcap", -hw, hw, 0.84, 0.88, -hd - 0.005, -hd + 0.075, wood, 0.012, 3)
    # mattress: 0.33..MT, rounded edges, piping at the top edge
    m = gbox("mattress", -hw + 0.01, hw - 0.01, 0.33, MT, -hd + 0.06, hd - 0.04, matt, 0.035, 4); smooth(m, 1.2)
    for y in (MT - 0.02, 0.35):
        gbox("piping", -hw + 0.008, hw - 0.008, y - 0.006, y + 0.006, -hd + 0.058, hd - 0.038, piping, 0.005, 2)
    # pillow: MT..PT, centred at -d/2+0.28, 0.32 deep, w-0.25 wide, puffed
    p = gbox("pillow", -hw + 0.125, hw - 0.125, MT, PT, -hd + 0.12, -hd + 0.44, pil, 0.04, 5)
    for v in p.data.vertices:
        cx, cy = v.co.x / 0.37, v.co.y / 0.16
        v.co.z *= 0.75 + 0.25 * (1 - min(1, cx * cx)) * (1 - min(1, cy * cy)) + 0.0
    smooth(p, 3)
    export("bed")


# ---------------------------------------------------------------- shared materials
def M():
    return dict(
        white=mat("white", srgb('#f6f6f4'), 0.45),
        offwhite=mat("cabinet", srgb('#efede8'), 0.5),
        dwood=mat("darkwood", (1, 1, 1), 0.55, image=wood_tex(srgb('#4a2c1a'), srgb('#6e4730'), "darkwood")),
        wood=mat("wood", (1, 1, 1), 0.55, image=wood_tex(srgb('#9a7048'), srgb('#c79a6c'), "lightwood")),
        steel=mat("steel", srgb('#c4c9cf'), 0.3, 0.75),
        black=mat("black", srgb('#1d1f24'), 0.5),
        glossblack=mat("glossblack", srgb('#121316'), 0.15),
        screen=mat("screen", srgb('#10161f'), 0.12, emit=srgb('#2d4f7a'), estr=0.4),
        brass=mat("brass", srgb('#c9a54a'), 0.3, 0.8),
        rubber=mat("rubber", srgb('#2a2724'), 0.9),
    )

def handle(x, y, z, length, m, vertical=False):
    """A bar handle on two stand-offs, sticking out toward +z."""
    if vertical:
        cyl("handle", 0.008, length, G(x, y, z + 0.03), m, 10)
        for k in (-1, 1): cyl("stand", 0.005, 0.03, G(x, y + k * (length / 2 - 0.01), z + 0.015), m, 8, rot=(math.pi / 2, 0, 0))
    else:
        cyl("handle", 0.008, length, G(x, y, z + 0.03), m, 10, rot=(0, math.pi / 2, 0))
        for k in (-1, 1): cyl("stand", 0.005, 0.03, G(x + k * (length / 2 - 0.01), y, z + 0.015), m, 8, rot=(math.pi / 2, 0, 0))

def counter():
    """Kitchen base cabinet 0.8 x 0.62, top at 0.92 (darkwood worktop 0.88..0.92)."""
    reset(); m = M(); w, d = 0.8, 0.62
    gbox("body", -w / 2, w / 2, 0.08, 0.88, -d / 2, d / 2 - 0.02, m['offwhite'])
    gbox("plinth", -w / 2 + 0.01, w / 2 - 0.01, 0.0, 0.08, -d / 2, d / 2 - 0.07, m['rubber'])
    for k in (-1, 1):
        gbox("door", k * 0.2 - 0.195, k * 0.2 + 0.195, 0.09, 0.86, d / 2 - 0.02, d / 2, m['white'], 0.004)
        handle(k * 0.06, 0.74, d / 2, 0.12, m['steel'], True)
    gbox("top", -w / 2 - 0.01, w / 2 + 0.01, 0.88, 0.92, -d / 2 - 0.01, d / 2 + 0.01, m['dwood'], 0.004)
    export("counter")

def oven():
    """Free-standing cooker 0.76 x 0.62 x 0.9: oven below, four burner rings on top (±0.17, ±0.13)."""
    reset(); m = M(); w, d = 0.76, 0.62
    gbox("body", -w / 2, w / 2, 0.0, 0.9, -d / 2, d / 2, m['black'], 0.006)
    gbox("door", -w / 2 + 0.02, w / 2 - 0.02, 0.08, 0.66, d / 2, d / 2 + 0.02, m['glossblack'], 0.004)
    gbox("window", -w / 2 + 0.08, w / 2 - 0.08, 0.2, 0.56, d / 2 + 0.02, d / 2 + 0.024, m['screen'])
    handle(0, 0.62, d / 2 + 0.02, w - 0.2, m['steel'])
    gbox("panel", -w / 2, w / 2, 0.7, 0.86, d / 2 - 0.0, d / 2 + 0.01, m['black'])
    for k in range(4):
        x = -0.24 + k * 0.16
        cyl("knob", 0.022, 0.025, G(x, 0.78, d / 2 + 0.022), m['steel'], 16, rot=(math.pi / 2, 0, 0))
    gbox("hob", -w / 2 + 0.01, w / 2 - 0.01, 0.9, 0.904, -d / 2 + 0.01, d / 2 - 0.01, m['glossblack'])
    for x in (-0.17, 0.17):
        for z in (-0.13, 0.13):
            bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=False, segments=28, radius=0.08)
            inner = bmesh.ops.create_circle(bm, cap_ends=False, segments=28, radius=0.05)
            o = mesh_obj("ring", bm, m['steel']); o.location = G(x, 0.906, z)
            o.modifiers.new("s", 'SOLIDIFY').thickness = 0.004; apply_mods(o)
            cyl("burner", 0.05, 0.006, G(x, 0.905, z), m['steel'], 24)
    export("oven")

def table():
    """Dining table 0.9 x 0.9, top at 0.78 (TABLE)."""
    reset(); m = M(); h = 0.45; top = 0.78
    gbox("top", -h, h, top - 0.04, top, -h, h, m['wood'], 0.008, 3)
    for a in (-1, 1):
        gbox("apron", a * (h - 0.07) - 0.01, a * (h - 0.07) + 0.01, top - 0.14, top - 0.04, -h + 0.07, h - 0.07, m['dwood'])
        gbox("apron", -h + 0.07, h - 0.07, top - 0.14, top - 0.04, a * (h - 0.07) - 0.01, a * (h - 0.07) + 0.01, m['dwood'])
        for c in (-1, 1):
            cyl("leg", 0.022, top - 0.04, G(a * (h - 0.05), (top - 0.04) / 2, c * (h - 0.05)), m['dwood'], 12, r2=0.017)
    export("table")

def chair():
    """Seat 0.42 at 0.45, back up to 1.0 at -z."""
    reset(); m = M()
    gbox("seat", -0.21, 0.21, 0.43, 0.47, -0.21, 0.21, m['wood'], 0.01, 3)
    for a in (-1, 1):
        for c in (-1, 1):
            hgt = 0.43 if c > 0 else 1.0
            cyl("leg", 0.016, hgt, G(a * 0.18, hgt / 2, c * 0.18), m['dwood'], 10, r2=0.013 if c > 0 else 0.016)
        gbox("rung", -0.17, 0.17, 0.16, 0.18, a * 0.18 - 0.008, a * 0.18 + 0.008, m['dwood'])
    for y in (0.62, 0.78, 0.94):
        gbox("slat", -0.17, 0.17, y - 0.035, y + 0.035, -0.2, -0.18, m['wood'], 0.006)
    export("chair")

def couch():
    """Sofa 2.0 x 0.85: seat cushions to 0.49, back to 0.92 at -z, arms to 0.63."""
    reset(); m = M(); w, d = 2.0, 0.85
    fab = mat("couchfab", (1, 1, 1), 0.92, image=fabric_tex(srgb('#5d7a9a'), "couchfab"))
    fab2 = mat("cushionfab", (1, 1, 1), 0.92, image=fabric_tex(srgb('#d8cdbd'), "cushfab"))
    gbox("base", -w / 2, w / 2, 0.08, 0.36, -d / 2 + 0.05, d / 2, fab, 0.03, 3)
    for x in (-0.82, 0.82):
        for z in (-0.3, 0.36): cyl("foot", 0.025, 0.08, G(x, 0.04, z), m['dwood'], 10, r2=0.018)
    for k in (-1, 1):
        c = gbox("cushion", k * 0.4 - 0.39, k * 0.4 + 0.39, 0.36, 0.49, -d / 2 + 0.25, d / 2 - 0.02, fab, 0.05, 4); smooth(c, 1.0)
        b = gbox("backcushion", k * 0.4 - 0.39, k * 0.4 + 0.39, 0.45, 0.88, -d / 2 + 0.1, -d / 2 + 0.28, fab, 0.06, 4); smooth(b, 1.0)
        a = gbox("arm", k * (w / 2 - 0.1) - 0.1, k * (w / 2 - 0.1) + 0.1, 0.27, 0.63, -d / 2 + 0.05, d / 2 - 0.0, fab, 0.06, 4); smooth(a, 1.0)
    gbox("back", -w / 2, w / 2, 0.36, 0.92, -d / 2 + 0.01, -d / 2 + 0.12, fab, 0.04, 3)
    p = gbox("pillow", 0.3, 0.7, 0.48, 0.84, -d / 2 + 0.26, -d / 2 + 0.36, fab2, 0.05, 4); p.rotation_euler = (0.3, 0, 0); smooth(p, 1.2)
    export("couch")

def tv_table():
    """Low media unit 1.1 x 0.42 x 0.5."""
    reset(); m = M(); w, d = 1.1, 0.42
    gbox("body", -w / 2, w / 2, 0.04, 0.5, -d / 2, d / 2, m['dwood'], 0.006)
    gbox("plinth", -w / 2 + 0.03, w / 2 - 0.03, 0.0, 0.04, -d / 2 + 0.03, d / 2 - 0.03, m['black'])
    for k in (-1, 1):
        gbox("drawer", k * 0.275 - 0.26, k * 0.275 + 0.26, 0.08, 0.46, d / 2, d / 2 + 0.012, m['wood'], 0.004)
        gbox("pull", k * 0.275 - 0.08, k * 0.275 + 0.08, 0.4, 0.412, d / 2 + 0.012, d / 2 + 0.03, m['black'])
    export("tvTable")

def tv():
    """Flat TV 1.0 wide, 0.6 tall, centred at 0.85, on a small foot."""
    reset(); m = M()
    gbox("body", -0.5, 0.5, 0.55, 1.15, -0.03, 0.02, m['black'], 0.006)
    gbox("screen", -0.47, 0.47, 0.58, 1.12, 0.02, 0.025, m['screen'])
    gbox("neck", -0.03, 0.03, 0.5, 0.6, -0.02, 0.01, m['black'])
    gbox("foot", -0.1, 0.1, 0.5, 0.52, -0.09, 0.09, m['black'], 0.006)
    export("tv")

def desk():
    """Desk 1.1 x 0.55, top at 0.78, two panel legs."""
    reset(); m = M(); w, d = 1.1, 0.55; top = 0.78
    gbox("top", -w / 2, w / 2, top - 0.04, top, -d / 2, d / 2, m['wood'], 0.006)
    for a in (-1, 1): gbox("side", a * (w / 2 - 0.03) - 0.02, a * (w / 2 - 0.03) + 0.02, 0, top - 0.04, -d / 2 + 0.01, d / 2 - 0.01, m['wood'])
    gbox("modesty", -w / 2 + 0.05, w / 2 - 0.05, 0.4, top - 0.04, -d / 2 + 0.03, -d / 2 + 0.05, m['wood'])
    gbox("drawer", 0.08, 0.5, top - 0.15, top - 0.05, -d / 2 + 0.05, d / 2 - 0.02, m['wood'], 0.004)
    gbox("pull", 0.24, 0.34, top - 0.105, top - 0.095, d / 2 - 0.02, d / 2, m['brass'])
    export("desk")

def closet():
    """Wardrobe carcass 1.6 x 0.7 x 2.0, open at the front (the doors are moved by the game), rail at 1.78."""
    reset(); m = M(); w, d = 1.6, 0.7; t = 0.03; front = d / 2 - 0.03
    gbox("back", -w / 2, w / 2, 0, 2.0, -d / 2, -d / 2 + t, m['wood'])
    for k in (-1, 1): gbox("side", k * (w / 2 - t / 2) - t / 2, k * (w / 2 - t / 2) + t / 2, 0, 2.0, -d / 2, front, m['wood'])
    gbox("top", -w / 2, w / 2, 2.0 - t, 2.0, -d / 2, front, m['wood'])
    gbox("cornice", -w / 2 - 0.01, w / 2 + 0.01, 2.0, 2.03, -d / 2, front + 0.04, m['dwood'], 0.005)
    gbox("base", -w / 2, w / 2, 0, 0.12, -d / 2, front, m['wood'])
    gbox("kick", -w / 2, w / 2, 0, 0.1, front, front + 0.02, m['dwood'])
    cyl("rail", 0.012, w - 0.08, G(0, 1.78, -0.02), m['steel'], 10, rot=(0, math.pi / 2, 0))
    for k in (-1, 1): cyl("railcup", 0.02, 0.01, G(k * (w / 2 - t - 0.005), 1.78, -0.02), m['steel'], 12, rot=(0, math.pi / 2, 0))
    export("closet")

def trash():
    """Pedal bin r 0.165 / 0.15, 0.6 tall (its lid is the game's)."""
    reset(); m = M()
    st = mat("bin", srgb('#d6dadf'), 0.3, 0.42)
    bm = bmesh.new()
    # open-topped tapered shell with a thin wall
    bmesh.ops.create_cone(bm, cap_ends=True, segments=40, radius1=0.15, radius2=0.165, depth=0.6)
    top = [f for f in bm.faces if f.normal.z > 0.9]
    bmesh.ops.delete(bm, geom=top, context='FACES')
    b = mesh_obj("body", bm, st); b.location = G(0, 0.3, 0)
    md = b.modifiers.new("s", 'SOLIDIFY'); md.thickness = 0.006; apply_mods(b); smooth(b, 0.5); box_uv(b)
    cyl("rim", 0.168, 0.016, G(0, 0.6, 0), mat("rim2", srgb('#c4c9ce'), 0.25, 0.45), 40)
    cyl("foot", 0.152, 0.02, G(0, 0.01, 0), m['black'], 40)
    gbox("pedal", -0.06, 0.06, 0.005, 0.025, 0.13, 0.21, m['black'], 0.004)
    export("trash")

def lamp():
    """Floor lamp: base, brass stem, switch knob at 1.25, open shade (named lampShade) 1.34..1.56."""
    reset(); m = M()
    cyl("base", 0.12, 0.03, G(0, 0.015, 0), m['brass'], 32, r2=0.11)
    cyl("stem", 0.012, 1.4, G(0, 0.72, 0), m['brass'], 12)
    gbox("switch", -0.015, 0.015, 1.225, 1.275, -0.02, 0.02, m['black'], 0.004)
    cyl("socket", 0.02, 0.06, G(0, 1.4, 0), m['brass'], 12)
    sh = cyl("lampShade", 0.18, 0.22, G(0, 1.45, 0), mat("shade", srgb('#d8cdbd'), 0.9), 32, r2=0.12, cap=False)
    sh["noShadow"] = True; sh["shade"] = True
    export("lamp")

if __name__ == '__main__':
    for n in (sys.argv[sys.argv.index('--') + 2:] or ['bed_frame','counter','oven','table','chair','couch','tv_table','tv','desk','closet','trash','lamp']):
        try: globals()[n]()
        except Exception:
            import traceback; traceback.print_exc(); print("FAILED", n)
