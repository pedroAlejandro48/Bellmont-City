"""Venue furniture for Bellmont City (police, hospital, gym, salon, bike shop, lobby, dealer office), built in
Blender in the game's frame (x right, y up, +z the item's front) at the sizes venueRoom.ts gives them, one node per
fixture type in venues.glb. Materials named `front`, `top`, `accent`, `fab1`, `fab2`, `pillow` are swapped by the
game for the venue's own colours; the rest are the models' own."""
from props import *

def G(x, y, z): return (x, -z, y)
def rot(rx=0, ry=0, rz=0): return (rx, -rz, ry)
def gb(name, w, h, d, x, y, z, m, bev=0.0, seg=2, rx=0, ry=0, rz=0):
    return box(name, (w, d, h), G(x, y, z), m, bev, seg, rot(rx, ry, rz))
def cy(name, r, h, x, y, z, m, verts=16, r2=None, rx=0, ry=0, rz=0, cap=True):
    # (three's cylinder: top radius first; here r = bottom, r2 = top)
    return cyl(name, r, h, G(x, y, z), m, verts, r2, rot(rx, ry, rz), cap)
def sp(name, r, x, y, z, m, seg=16, rings=10, scale=(1, 1, 1)):
    o = sphere(name, r, G(x, y, z), m, seg, rings, (scale[0], scale[2], scale[1])); smooth(o, 1.2); return o
def node(name, objs):
    # (A mesh already holding the name would push the node to "name.001": the game finds nodes by name.)
    for o in bpy.data.objects:
        if o.name == name or o.name.startswith(name + "."): o.name = "_" + o.name
    root = empty(name)
    assert root.name == name, root.name
    for o in objs: parent(o, root)
    return root

C = {}
def col(hexs, rough=0.7, metal=0.0, name=None, **kw):
    key = name or f"c{hexs[1:]}_{int(rough * 100)}_{int(metal * 100)}"
    if key not in C: C[key] = mat(key, srgb(hexs), rough, metal, **kw)
    return C[key]

def mats():
    return dict(
        wood=mat("wood", (1, 1, 1), 0.6, image=wood_tex(srgb('#8f6038'), srgb('#b88456'), "vwood")),
        dwood=mat("darkwood", (1, 1, 1), 0.6, image=wood_tex(srgb('#4b2e1b'), srgb('#6a4430'), "vdwood")),
        white=col('#f4f4f2', 0.5, name="white"), grey=col('#8e949c', 0.55, 0.2, name="grey"),
        bench=col('#7c828a', 0.5, 0.35, name="benchgrey"), steel=col('#c4c9cf', 0.3, 0.75, name="steel"),
        black=col('#1d1f24', 0.5, 0.2, name="black"), rubber=col('#25272c', 0.95, name="rubber"),
        leather=mat("leather", (1, 1, 1), 0.45, image=fabric_tex(srgb('#1f1f24'), "leather")),
        screen=mat("screen", srgb('#1c3a52'), 0.3, emit=srgb('#4fc3f7'), estr=0.7),
        lamp=mat("lamp", srgb('#fffaf0'), 0.3, emit=srgb('#fff6e0'), estr=1.3),
        mirror=mat("mirror", srgb('#dbe6ee'), 0.12, 0.35, emit=srgb('#9fb6c6'), estr=0.25),
        brass=col('#c9a24a', 0.35, 0.7, name="brass"),
        front=col('#a47148', 0.6, name="front"), top=col('#5b3a24', 0.6, name="top"), accent=col('#3a8fb7', 0.5, name="accent"),
        fab1=mat("fab1", (1, 1, 1), 0.85, image=fabric_tex(srgb('#5a4a6e'), "fab1")),
        fab2=mat("fab2", (1, 1, 1), 0.9, image=fabric_tex(srgb('#6d5a85'), "fab2")),
        pillow=mat("pillow", (1, 1, 1), 0.9, image=fabric_tex(srgb('#e0c36a'), "vpillow")),
    )

def desk(M):
    """Reception desk body at 2.4 x 0.8 (the game scales it along x); the computer and box are separate nodes."""
    w, d = 2.4, 0.8
    o = [gb("deskbody", w, 1.04, d, 0, 0.52, 0, M['front'], 0.01),
         gb("desktop", w + 0.06, 0.05, d + 0.06, 0, 1.06, 0, M['top'], 0.012, 3),
         gb("deskband", w, 0.12, 0.012, 0, 0.6, d / 2 + 0.004, M['accent']),
         gb("deskplinth", w - 0.04, 0.08, d - 0.04, 0, 0.04, 0.02, M['black'])]
    node("desk", o)
    # the computer (faces the staff side, -z): base, neck, screen with its bezel, keyboard
    c = [gb("pcbase", 0.2, 0.02, 0.16, 0, 0.03, 0, M['black'], 0.005), gb("pcneck", 0.04, 0.22, 0.04, 0, 0.14, 0, M['black']),
         gb("pcmon", 0.52, 0.32, 0.03, 0, 0.33, -0.02, M['black'], 0.006), gb("pcscreen", 0.48, 0.28, 0.004, 0, 0.33, -0.036, M['screen']),
         gb("keyboard", 0.42, 0.02, 0.14, 0, 0.012, -0.3, M['grey'], 0.004)]
    node("deskComputer", c)
    node("deskTray", [gb("tray", 0.36, 0.1, 0.3, 0, 0.05, 0, M['black'], 0.008)])

def chair_office(M):
    o = [gb("seat", 0.48, 0.07, 0.46, 0, 0.47, 0, M['leather'], 0.025, 3), gb("back", 0.46, 0.55, 0.06, 0, 0.82, -0.21, M['leather'], 0.025, 3),
         cy("post", 0.03, 0.42, 0, 0.24, 0, M['steel'], 12)]
    for k in range(5):
        a = k * 1.256
        o.append(gb("leg", 0.04, 0.04, 0.4, math.sin(a) * 0.2, 0.04, math.cos(a) * 0.2, M['black'], 0.008, ry=a))
        o.append(cy("castor", 0.025, 0.03, math.sin(a) * 0.38, 0.025, math.cos(a) * 0.38, M['black'], 10, rz=math.pi / 2))
    node("chairOffice", o)

def bench(M):
    w = 2.6; o = []
    for z in (-0.12, 0, 0.12): o.append(gb("slat", w, 0.04, 0.1, 0, 0.45, z + 0.02, M['bench'], 0.008))
    for y in (0.62, 0.78): o.append(gb("backslat", w, 0.1, 0.035, 0, y, -0.2, M['bench'], 0.008))
    for x in (-w / 2 + 0.15, 0, w / 2 - 0.15):
        o += [gb("leg", 0.05, 0.44, 0.05, x, 0.22, 0.12, M['steel'], 0.006), gb("upright", 0.05, 0.9, 0.05, x, 0.45, -0.2, M['steel'], 0.006),
              gb("arm", 0.05, 0.04, 0.34, x, 0.43, -0.04, M['steel'], 0.006)]
    node("bench", o)

def wait_chair(M):
    blue = col('#3a8fb7', 0.5)
    o = [gb("seat", 0.46, 0.05, 0.44, 0, 0.45, 0, blue, 0.015), gb("back", 0.46, 0.5, 0.05, 0, 0.75, -0.2, blue, 0.015)]
    for a in (-1, 1):
        for b in (-1, 1): o.append(gb("leg", 0.03, 0.44, 0.03, a * 0.19, 0.22, b * 0.18, M['steel']))
    node("waitChair", o)

def flag(M):
    gold = col('#d9b44a', 0.3, 0.85)
    node("flagPole", [cy("pole", 0.02, 2.3, 0, 1.15, 0, gold, 10), sp("finial", 0.04, 0, 2.33, 0, gold, 10, 6), cy("foot", 0.18, 0.06, 0, 0.03, 0, M['black'], 16, r2=0.16)])

def hospital_bed(M):
    w, d = 1.0, 2.05
    sheet = mat("hospsheet", (1, 1, 1), 0.9, image=fabric_tex(srgb('#f4f4f2'), "hospsheet"))
    blanket = mat("blanket", (1, 1, 1), 0.9, image=fabric_tex(srgb('#a7d3df'), "blanket"))
    o = [gb("frame", w, 0.1, d, 0, 0.35, 0, M['steel'], 0.01), gb("mattress", w - 0.08, 0.2, d - 0.08, 0, 0.5, 0, sheet, 0.04, 3),
         gb("pillow", w - 0.3, 0.12, 0.35, 0, 0.65, -d / 2 + 0.3, sheet, 0.04, 3), gb("blanket", w - 0.06, 0.04, d * 0.6, 0, 0.62, 0.25, blanket, 0.015),
         gb("headboard", w, 0.6, 0.04, 0, 0.8, -d / 2 + 0.03, M['steel'], 0.01)]
    for a in (-1, 1):
        for b in (-1, 1):
            o.append(gb("leg", 0.04, 0.3, 0.04, a * (w / 2 - 0.05), 0.15, b * (d / 2 - 0.05), M['steel']))
            o.append(cy("wheel", 0.04, 0.03, a * (w / 2 - 0.05), 0.04, b * (d / 2 - 0.05), M['black'], 12, rz=math.pi / 2))
        o.append(gb("rail", 0.03, 0.03, d * 0.5, a * (w / 2 + 0.01), 0.78, -0.1, M['steel']))
    node("hospitalBed", o)

def treadmill(M):
    w, d = 0.8, 1.8
    front = -d / 2; deck0 = front + 0.32; ln = d / 2 - deck0
    o = [gb("deck", w, 0.16, ln, 0, 0.08, deck0 + ln / 2, M['black'], 0.012), gb("belt", w - 0.16, 0.05, ln - 0.04, 0, 0.185, deck0 + ln / 2, M['rubber'], 0.01)]
    for s in (-1, 1): o.append(gb("rail", 0.08, 0.016, ln, s * (w / 2 - 0.04), 0.168, deck0 + ln / 2, M['grey']))
    o += [gb("hood", w, 0.3, 0.32, 0, 0.15, front + 0.16, M['black'], 0.03, 3), gb("hoodtop", w - 0.06, 0.004, 0.28, 0, 0.302, front + 0.16, M['grey'])]
    for s in (-1, 1):
        x = s * (w / 2 - 0.05); a = Vector((x, 0.26, front + 0.17)); b = Vector((x, 1.2, front + 0.4)); dv = b - a
        o.append(cy("post", 0.026, dv.length, x, (a.y + b.y) / 2, (a.z + b.z) / 2, M['steel'], 12, r2=0.022, rx=math.atan2(dv.z, dv.y)))
        o += [gb("handrail", 0.034, 0.034, 0.46, x, 1.0, front + 0.58, M['steel'], 0.006), gb("grip", 0.042, 0.042, 0.03, x, 1.0, front + 0.825, M['rubber'])]
    con = [gb("console", w + 0.04, 0.06, 0.34, 0, 0, 0, M['black'], 0.012), gb("conscreen", 0.34, 0.004, 0.2, 0, 0.031, 0.01, M['screen'])]
    cn = empty("treadConsole", G(0, 1.24, front + 0.42)); cn.rotation_euler = rot(rx=0.6)
    for c in con: c.location = (Vector(c.location) + Vector(cn.location)); parent(c, cn)
    root = node("treadmill", o); parent(cn, root)

def weight_bench(M):
    d = 1.4
    o = [gb("pad", 0.32, 0.1, d, 0, 0.45, 0, M['leather'], 0.03, 3)]
    for z in (-d / 2 + 0.1, d / 2 - 0.1): o.append(gb("support", 0.28, 0.44, 0.05, 0, 0.22, z, M['steel'], 0.006))
    for s in (-1, 1):
        x = s * 0.3; z = -d / 2 + 0.2
        o += [gb("upright", 0.05, 1.3, 0.05, x, 0.65, z, M['steel'], 0.006), gb("hook", 0.05, 0.03, 0.08, x, 1.12, z + 0.04, M['steel']),
              gb("foot", 0.12, 0.04, 0.4, x, 0.02, z, M['steel'], 0.006)]
    node("weightBench", o)

def pullup(M):
    w, d, barY, grip = 1.4, 0.9, 2.35, 0.32
    o = []
    for s in (-1, 1):
        x = s * (w / 2 - 0.04)
        o += [gb("post", 0.07, 2.44, 0.07, x, 1.22, 0, M['black'], 0.008), gb("foot", 0.1, 0.05, d, x, 0.025, 0, M['black'], 0.008),
              gb("brace", 0.06, 0.06, d / 2, x, 2.38, -d / 4, M['black'], 0.006)]
        o.append(cy("grip", 0.022, 0.16, s * grip, barY, 0, M['rubber'], 12, rz=math.pi / 2))
    o.append(cy("bar", 0.017, w - 0.02, 0, barY, 0, M['steel'], 12, rz=math.pi / 2))
    node("pullupBar", o)

def dumbbell_rack(M):
    w, d = 2.4, 0.5
    o = [gb("shelf", w - 0.08, 0.04, d - 0.1, 0, y, 0, M['black'], 0.006) for y in (0.3, 0.65)]
    o += [gb("end", 0.04, 0.8, d - 0.1, s * (w / 2 - 0.02), 0.4, 0, M['steel'], 0.006) for s in (-1, 1)]
    node("dumbbells", o)

def sofa(M, name, w=2.2, d=0.85):
    o = [gb("base", w, 0.28, d - 0.1, 0, 0.22, 0.05, M['fab1'], 0.04, 3), gb("cushion", w - 0.3, 0.14, d - 0.25, 0, 0.42, 0.08, M['fab2'], 0.05, 4),
         gb("back", w, 0.6, 0.22, 0, 0.62, -d / 2 + 0.12, M['fab1'], 0.05, 4)]
    for s in (-1, 1): o.append(gb("arm", 0.2, 0.36, d - 0.1, s * (w / 2 - 0.1), 0.45, 0.02, M['fab1'], 0.05, 4))
    for x in (-0.5, 0.5): o.append(gb("pillow", 0.4, 0.36, 0.1, x, 0.62, -d / 2 + 0.3, M['pillow'], 0.045, 4, rx=-0.3))
    for a in (-1, 1):
        for b in (-1, 1): o.append(cy("foot", 0.025, 0.08, a * (w / 2 - 0.08), 0.04, 0.05 + b * (d / 2 - 0.12), M['dwood'], 10, r2=0.03))
    for x in o: smooth(x, 0.8)
    node(name, o)

def armchair(M):
    w, d = 0.85, 0.8
    b1 = mat("arm1", (1, 1, 1), 0.85, image=fabric_tex(srgb('#8a6f5a'), "arm1")); b2 = mat("arm2", (1, 1, 1), 0.9, image=fabric_tex(srgb('#a3876f'), "arm2"))
    o = [gb("base", w, 0.3, d - 0.06, 0, 0.22, 0.03, b1, 0.04, 3), gb("cushion", w - 0.25, 0.12, d - 0.25, 0, 0.42, 0.06, b2, 0.045, 4),
         gb("back", w, 0.62, 0.18, 0, 0.66, -d / 2 + 0.1, b1, 0.05, 4)]
    for s in (-1, 1): o.append(gb("arm", 0.16, 0.34, d - 0.1, s * (w / 2 - 0.08), 0.46, 0.02, b1, 0.05, 4))
    for a in (-1, 1):
        for b in (-1, 1): o.append(cy("foot", 0.025, 0.08, a * (w / 2 - 0.08), 0.04, b * (d / 2 - 0.1), M['dwood'], 10, r2=0.03))
    for x in o: smooth(x, 0.8)
    node("armchair", o)

def coffee_table(M):
    w, d = 1.1, 0.6
    o = [gb("top", w, 0.05, d, 0, 0.42, 0, M['dwood'], 0.01)]
    for a in (-1, 1):
        for b in (-1, 1): o.append(gb("leg", 0.05, 0.4, 0.05, a * (w / 2 - 0.05), 0.2, b * (d / 2 - 0.05), M['dwood']))
    o += [gb("magazine", 0.22, 0.03, 0.3, 0.1, 0.46, -0.2, col('#ffb547', 0.85)), cy("cup", 0.04, 0.1, -0.05, 0.5, 0.25, M['white'], 14, r2=0.05)]
    node("coffeeTable", o)

def cooler(M):
    w = d = 0.36
    water = mat("water", srgb('#7fc4ec'), 0.1, alpha=0.6)
    o = [gb("body", w, 1.0, d, 0, 0.5, 0, M['white'], 0.02, 3), gb("tray", w * 0.9, 0.04, d * 0.9, 0, 1.02, 0, M['grey'], 0.006),
         cy("bottle", 0.13, 0.46, 0, 1.27, 0, water, 20), gb("tapblue", 0.05, 0.05, 0.05, 0, 0.75, d / 2 + 0.02, col('#2b6fd6', 0.4), 0.008),
         gb("tapred", 0.05, 0.05, 0.05, 0.07, 0.75, d / 2 + 0.02, col('#d62f3a', 0.4), 0.008), gb("drip", 0.2, 0.02, 0.1, 0, 0.6, d / 2 + 0.03, M['grey'])]
    smooth(o[2], 1.0)
    node("cooler", o)

def cabinet(M):
    w, d = 0.9, 0.45
    glass = mat("cabglass", srgb('#b9d7e6'), 0.1, alpha=0.55)
    red = col('#d62f3a', 0.4)
    o = [gb("body", w, 1.8, d, 0, 0.9, 0, M['white'], 0.01)]
    for s in (-1, 1): o.append(gb("pane", w / 2 - 0.06, 1.0, 0.004, s * w / 4, 1.2, d / 2 + 0.004, glass))
    o += [gb("crossh", 0.16, 0.04, 0.005, 0, 1.2, d / 2 + 0.012, red), gb("crossv", 0.04, 0.16, 0.005, 0, 1.2, d / 2 + 0.013, red)]
    for y in (0.85, 1.25, 1.6): o.append(gb("shelf", w - 0.06, 0.02, d - 0.06, 0, y, 0, M['white']))
    node("cabinet", o)

def workbench(M):
    w, d = 2.2, 0.7
    o = [gb("top", w, 0.06, d, 0, 0.9, 0, M['dwood'], 0.008), gb("undershelf", w - 0.12, 0.03, d - 0.1, 0, 0.25, 0, M['dwood'])]
    for a in (-1, 1):
        for b in (-1, 1): o.append(gb("leg", 0.05, 0.88, 0.05, a * (w / 2 - 0.06), 0.44, b * (d / 2 - 0.06), M['steel']))
    o += [gb("vice", 0.2, 0.14, 0.16, -w / 2 + 0.3, 1.0, 0.1, col('#3a5a8a', 0.4, 0.5), 0.01), gb("toolbox", 0.5, 0.24, 0.26, w / 2 - 0.45, 1.05, 0, col('#d62f3a', 0.5, 0.3), 0.012),
          gb("toolhandle", 0.3, 0.02, 0.02, w / 2 - 0.45, 1.19, 0, M['black'])]
    node("workbench", o)

def tire_rack(M):
    w, d = 1.6, 0.5
    tire = col('#18191c', 0.9, name="tire")
    o = [gb("end", 0.04, 1.1, d, s * w / 2, 0.55, 0, M['steel']) for s in (-1, 1)]
    o.append(cy("rod", 0.015, w, 0, 0.9, 0, M['steel'], 8, rz=math.pi / 2))
    for x in (-0.55, -0.18, 0.18, 0.55):
        t = torus("tire", 0.24, 0.06, tire, segs=28, rsegs=10, loc=G(x, 0.66, 0)); t.rotation_euler = rot(ry=math.pi / 2); o.append(t)
    node("tireRack", o)

def torus(name, R, r, m, segs=32, rsegs=10, loc=(0, 0, 0)):
    bm = bmesh.new()
    for i in range(segs):
        for j in range(rsegs):
            a = i / segs * 2 * math.pi; b = j / rsegs * 2 * math.pi
            bm.verts.new(((R + r * math.cos(b)) * math.cos(a), (R + r * math.cos(b)) * math.sin(a), r * math.sin(b)))
    bm.verts.ensure_lookup_table()
    for i in range(segs):
        for j in range(rsegs):
            a = i * rsegs + j; b = ((i + 1) % segs) * rsegs + j; c = ((i + 1) % segs) * rsegs + (j + 1) % rsegs; d = i * rsegs + (j + 1) % rsegs
            bm.faces.new([bm.verts[a], bm.verts[b], bm.verts[c], bm.verts[d]])
    o = mesh_obj(name, bm, m); o.location = loc; smooth(o, 1.5); box_uv(o); return o

def salon_station(M):
    w, d, CEIL = 1.3, 0.45, 3.2
    o = [gb("counter", w, 0.06, d, 0, 0.82, 0, M['white'], 0.01), gb("drawers", w - 0.1, 0.6, 0.2, 0, 0.5, -d / 2 + 0.1, col('#2b2d33', 0.5), 0.01),
         gb("mframe", 0.95, 1.25, 0.03, 0, 1.55, -d / 2 + 0.02, M['black'], 0.008), gb("mirror", 0.85, 1.15, 0.004, 0, 1.55, -d / 2 + 0.036, M['mirror']),
         gb("lampstrip", 0.95, 0.05, 0.05, 0, 2.22, -d / 2 + 0.06, col('#fff6e0', 0.3), 0.01)]
    for k, x in enumerate((-0.42, -0.34, 0.38)): o.append(cy("bottle", 0.028, 0.14 + k * 0.03, x, 0.92 + k * 0.015, 0.05, col(['#b0478f', '#3a8fb7', '#f2c94c'][k], 0.3), 12))
    o.append(cy("dryer", 0.03, 0.18, 0.15, 0.88, 0.08, M['black'], 12, r2=0.035, rz=math.pi / 2))
    o += [cy("cord", 0.006, CEIL - 2.75, 0, (CEIL + 2.75) / 2, 0.9, M['black'], 6), cy("shade", 0.2, 0.16, 0, 2.68, 0.9, M['brass'], 20, r2=0.05, cap=False),
          sp("bulb", 0.055, 0, 2.62, 0.9, M['lamp'], 12, 8)]
    node("salonStation", o)

def salon_chair(M):
    o = [cy("foot", 0.3, 0.04, 0, 0.02, 0, M['steel'], 24, r2=0.28), cy("column", 0.06, 0.34, 0, 0.2, 0, M['steel'], 14, r2=0.05),
         gb("seat", 0.56, 0.12, 0.52, 0, 0.42, 0, M['leather'], 0.04, 3), gb("back", 0.52, 0.8, 0.1, 0, 0.85, -0.24, M['leather'], 0.04, 3, rx=-0.12),
         gb("headrest", 0.26, 0.14, 0.08, 0, 1.33, -0.29, M['leather'], 0.03, 3)]
    for s in (-1, 1): o += [gb("arm", 0.08, 0.06, 0.46, s * 0.3, 0.62, 0.02, M['leather'], 0.02), gb("armpost", 0.03, 0.14, 0.03, s * 0.3, 0.53, 0.2, M['steel'])]
    o.append(cy("footrest", 0.018, 0.4, 0, 0.16, 0.34, M['steel'], 10, rz=math.pi / 2))
    node("salonChair", o)

def wash_basin(M):
    w = 0.7
    o = [gb("cabinet", w, 0.84, 0.35, 0, 0.42, -0.2, M['white'], 0.01), cy("basin", 0.17, 0.14, 0, 0.9, -0.18, M['black'], 20, r2=0.24),
         cy("tap", 0.015, 0.16, 0, 1.05, -0.33, M['steel'], 8), gb("seat", 0.55, 0.1, 0.5, 0, 0.45, 0.15, M['leather'], 0.03, 3),
         gb("back", 0.52, 0.55, 0.08, 0, 0.72, -0.05, M['leather'], 0.03, 3, rx=0.5), gb("base", 0.3, 0.4, 0.3, 0, 0.2, 0.15, M['steel'], 0.01)]
    node("washBasin", o)

def salon_cart(M):
    w, d = 0.36, 0.4
    o = [gb("tray", w, 0.03, d, 0, y, 0, M['black'], 0.006) for y in (0.22, 0.52, 0.82)]
    for a in (-1, 1):
        for b in (-1, 1):
            o += [cy("post", 0.01, 0.8, a * (w / 2 - 0.02), 0.48, b * (d / 2 - 0.02), M['steel'], 6), cy("castor", 0.03, 0.025, a * (w / 2 - 0.02), 0.035, b * (d / 2 - 0.02), M['black'], 10, rz=math.pi / 2)]
    o += [gb("comb", 0.18, 0.025, 0.04, -0.06, 0.85, 0.05, col('#b0478f', 0.4)), gb("clipper", 0.05, 0.04, 0.14, 0.08, 0.86, -0.06, col('#2b2d33', 0.5), ry=0.4),
          cy("brush", 0.03, 0.2, 0.06, 0.88, 0.08, col('#8a5a3a', 0.6), 10, rx=math.pi / 2)]
    for k, x in enumerate((-0.08, 0.0, 0.08)): o.append(cy("bottle", 0.025, 0.13, x, 0.6, 0, col(['#f2c94c', '#3a8fb7', '#f2f3f7'][k], 0.35), 10))
    node("salonCart", o)

def hood_dryer(M):
    pink = col('#b0478f', 0.6); pink2 = col('#8f3673', 0.6)
    o = [gb("frame", 0.5, 0.04, 0.5, 0, 0.22, 0.05, M['steel'])]
    for a in (-1, 1):
        for b in (-1, 1): o.append(gb("leg", 0.03, 0.22, 0.03, a * 0.22, 0.11, 0.05 + b * 0.2, M['steel']))
    o += [gb("seat", 0.58, 0.16, 0.52, 0, 0.34, 0.06, pink, 0.04, 3), gb("back", 0.58, 0.66, 0.12, 0, 0.72, -0.22, pink, 0.04, 3, rx=-0.1)]
    for s in (-1, 1): o.append(gb("arm", 0.07, 0.06, 0.46, s * 0.3, 0.52, 0.04, pink2, 0.02))
    o += [cy("stand", 0.025, 1.5, 0, 0.75, -0.34, M['steel'], 10), gb("arm2", 0.04, 0.04, 0.32, 0, 1.42, -0.2, M['steel'], rx=0.6)]
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=0.24)
    for v in [v for v in bm.verts if v.co.z < -1e-4]: bm.verts.remove(v)
    dome = mesh_obj("dome", bm, M['white']); dome.location = G(0, 1.38, 0); dome.rotation_euler = rot(rx=0.45); smooth(dome, 1.2)
    sd = md = dome.modifiers.new("s", 'SOLIDIFY'); md.thickness = 0.012; apply_mods(dome)
    o += [dome, cy("rim", 0.245, 0.05, 0, 1.38, 0, col('#d8d8dc', 0.4), 24, rx=0.45, cap=False)]
    node("hoodDryer", o)

def product_shelf(M):
    w, d = 1.4, 0.34
    o = [gb("side", 0.04, 1.8, d, s * (w / 2 - 0.02), 0.9, 0, M['white']) for s in (-1, 1)]
    o.append(gb("backpanel", w - 0.08, 1.8, 0.02, 0, 0.9, -d / 2 + 0.01, col('#efe4ea', 0.8)))
    o += [gb("shelf", w - 0.08, 0.03, d - 0.02, 0, y, 0.01, M['white']) for y in (0.08, 0.5, 0.92, 1.34, 1.76)]
    for r, y in enumerate((0.5, 0.92, 1.34)):
        for k in range(8):
            x = -w / 2 + 0.16 + k * (w - 0.32) / 7; tall = 0.1 + ((k * 7 + r * 3) % 5) * 0.03
            c = ['#b0478f', '#f2f3f7', '#2b2d33', '#f2c94c', '#3a8fb7', '#d9b8c8'][(k + r * 2) % 6]
            rr = 0.045 if k % 3 == 0 else 0.03
            o.append(cy("product", rr if k % 3 == 0 else 0.032, tall, x, y + 0.015 + tall / 2, 0.03, col(c, 0.35), 12, r2=rr))
    node("productShelf", o)

def plant(M):
    o = [cy("pot", 0.15, 0.44, 0, 0.22, 0, M['white'], 18, r2=0.2), cy("soil", 0.18, 0.02, 0, 0.43, 0, col('#4a3526', 0.95), 18),
         cy("stem", 0.025, 0.65, 0, 0.75, 0, col('#5a4030', 0.9), 6, r2=0.02)]
    for k in range(9):
        a = k * 2.4; y = 0.75 + (k % 3) * 0.22; r = 0.16 + (k % 2) * 0.05
        l = sp("leaf", 0.16, math.cos(a) * r, y, math.sin(a) * r, col('#2e7d4a' if k % 2 else '#3d9a5a', 0.7), 10, 6, (1, 0.55, 1)); o.append(l)
    node("plant", o)

def coat_rack(M):
    o = [cy("base", 0.22, 0.04, 0, 0.02, 0, M['dwood'], 18, r2=0.2), cy("pole", 0.026, 1.76, 0, 0.9, 0, M['dwood'], 10, r2=0.022), sp("knob", 0.04, 0, 1.8, 0, M['dwood'], 10, 8)]
    for k in range(4):
        a = k * math.pi / 2
        o.append(cy("hook", 0.01, 0.18, math.cos(a) * 0.08, 1.68, math.sin(a) * 0.08, M['dwood'], 6, rx=math.sin(a) * 0.8, rz=-math.cos(a) * 0.8))
    o += [gb("coat", 0.08, 0.7, 0.36, 0.13, 1.3, 0, col('#6d6446', 0.9), 0.03), gb("bag", 0.06, 0.26, 0.22, -0.12, 1.42, 0, col('#b0478f', 0.6), 0.02)]
    node("coatRack", o)

def side_table(M):
    w = 0.5
    o = [cy("top", w / 2, 0.03, 0, 0.55, 0, M['white'], 24), cy("stem", 0.025, 0.54, 0, 0.27, 0, M['brass'], 8), cy("base", 0.17, 0.03, 0, 0.015, 0, M['brass'], 18, r2=0.16)]
    for k in range(3): o.append(gb("magazine", 0.2, 0.01, 0.27, -0.05 + k * 0.01, 0.575 + k * 0.012, 0.03, col(['#d6455d', '#ffb547', '#8a5cd6'][k], 0.85), ry=k * 0.35))
    o.append(cy("vase", 0.03, 0.13, 0.13, 0.63, -0.1, col('#3a8fb7', 0.2), 12, r2=0.035))
    node("sideTable", o)

def nail_table(M):
    w, d = 1.5, 0.6
    o = [gb("top", 0.62, 0.04, d, 0, 0.74, 0, M['white'], 0.008), gb("cab", 0.5, 0.72, d - 0.1, 0, 0.36, 0, col('#d9b8c8', 0.7), 0.01)]
    for k, x in enumerate((-0.12, -0.06, 0, 0.06)): o.append(cy("polish", 0.02, 0.06, x, 0.79, 0.15, col(['#d62f3a', '#b0478f', '#f2c94c', '#3a8fb7'][k], 0.25), 10, r2=0.018))
    o += [cy("lampstem", 0.01, 0.38, 0.18, 0.95, -0.15, M['black'], 6), cy("lampshade", 0.07, 0.1, 0.18, 1.12, -0.06, M['white'], 14, r2=0.0, rx=0.8, cap=False),
          gb("towel", 0.22, 0.02, 0.16, -0.1, 0.77, -0.12, col('#f2f3f7', 0.9))]
    for s in (-1, 1):
        x = s * (w / 2 - 0.22)
        o += [cy("stem", 0.03, 0.42, x, 0.25, 0, M['steel'], 10), cy("foot", 0.2, 0.03, x, 0.02, 0, M['steel'], 18, r2=0.18), cy("stool", 0.2, 0.12, x, 0.5, 0, col('#b0478f', 0.6), 20)]
    node("nailTable", o)

def mailboxes(M):
    w = 1.6
    o = [gb("box", w, 0.9, 0.16, 0, 1.2, 0.08, col('#8f8a80', 0.4, 0.6), 0.01)]
    for k in range(15):
        x = -w / 2 + 0.18 + (k % 5) * (w - 0.36) / 4; y = 1.2 + 0.28 - (k // 5) * 0.28
        o += [gb("door", 0.24, 0.2, 0.01, x, y, 0.165, col('#b9b3a8', 0.35, 0.7), 0.003), gb("lock", 0.03, 0.03, 0.01, x + 0.08, y, 0.172, M['black'])]
    node("mailboxes", o)

def fruit_crate(M):
    """Grocery fruit crate, 0.82 x 0.62 (Venues' Crate): slatted pine sides on four legs, the bed at 0.35."""
    w, d = 0.82, 0.62
    pine = mat("crate", (1, 1, 1), 0.85, image=wood_tex(srgb('#b98a55'), srgb('#d2a56e'), "pine"))
    o = [gb("bed", w, 0.04, d, 0, 0.35, 0, pine, 0.004)]
    for s in (-1, 1):
        for y in (0.4, 0.5): o += [gb("sideslat", 0.03, 0.08, d, s * w / 2, y, 0, pine, 0.004), gb("endslat", w, 0.08, 0.03, 0, y, s * d / 2, pine, 0.004)]
    for a in (-1, 1):
        for b in (-1, 1): o.append(gb("leg", 0.05, 0.56, 0.05, a * (w / 2 - 0.03), 0.28, b * (d / 2 - 0.03), pine, 0.004))
    node("fruitCrate", o)

def run():
    reset(); M = mats()
    fruit_crate(M)
    for f in (desk, chair_office, bench, wait_chair, flag, hospital_bed, treadmill, weight_bench, pullup, dumbbell_rack, armchair, coffee_table, cooler, cabinet,
              workbench, tire_rack, salon_station, salon_chair, wash_basin, salon_cart, hood_dryer, product_shelf, plant, coat_rack, side_table, nail_table, mailboxes):
        f(M)
    sofa(M, "sofa")
    export("venues")

if __name__ == "__main__": run()
