"""Shop fixtures (Threads, Fresh Market, the salon's chandelier) at the sizes venueRoom.ts gives them (game frame:
x right, y up, +z the fixture's front). The garments, shoes, socks, glasses, ties and hats on them stay the game's own
(drawn by Threads). Materials `accent`, `screen`, `mirror`, `lamp` are swapped by the game."""
from props import *
from venues import G, rot, gb, cy, sp, node, col, torus

def M():
    return dict(steel=col('#c4c9cf', 0.3, 0.75, name="steel"), white=col('#f4f4f2', 0.5, name="white"), wood=mat("wood", (1, 1, 1), 0.6, image=wood_tex(srgb('#8f6038'), srgb('#b88456'), "swood")),
                dark=col('#3a2d22', 0.8, name="legs"), black=col('#1d1f24', 0.5, 0.2, name="black"), rubber=col('#25272c', 0.95, name="rubber"),
                band=col('#d6455d', 0.5, name="band"), mirror=col('#dbe6ee', 0.12, 0.35, name="mirror"), accent=col('#3a8fb7', 0.5, name="accent"),
                screen=col('#1c3a52', 0.3, name="screen"), basket=col('#d62f3a', 0.6, name="basket"), brass=col('#c9a24a', 0.35, 0.7, name="brass"),
                lamp=col('#fffaf0', 0.3, name="lamp"), crystal=col('#e8f4ff', 0.05, 0.2, name="crystal"), cream=col('#f3efe8', 0.7, name="cream"),
                walnut=col('#6b4630', 0.45, name="walnut"), unit=col('#f3f0ea', 0.6, name="unit"), unitSide=col('#e6e1d8', 0.6, name="unitside"),
                glass=col('#dfeef0', 0.1, name="glassshelf"), peg=col('#efe7d8', 0.9, name="peg"), skin=col('#ece6dc', 0.6, name="mannequin"),
                foot=col('#2b2b2e', 0.5, name="foot"), floorPaint=col('#c7c2b8', 0.95, name="lanepaint"))

def wall_rail(m, w=9.91, d=0.9):
    o = [cy("bar", 0.014, w, 0, 1.72, 0, m['steel'], 12, rz=math.pi / 2), gb("band", w, 0.12, 0.02, 0, 2.35, -d / 2 + 0.03, m['band'], 0.004)]
    n = max(2, round(w / 1.6) + 1)
    for k in range(n):
        x = -w / 2 + k * w / (n - 1)
        o += [gb("bracket", 0.025, 0.025, d / 2, x, 1.72, -d / 4, m['steel'], 0.004), gb("plate", 0.06, 0.1, 0.01, x, 1.72, -d / 2 + 0.005, m['steel'], 0.003)]
    node("wallRail", o)

def rail2(m, w=1.4, d=2.6, bars=0.34):
    o = []
    for x in (-bars, bars): o.append(cy("bar", 0.013, d - 0.1, x, 1.5, 0, m['steel'], 12, rx=math.pi / 2))
    for sz in (-1, 1):
        z = sz * (d / 2 - 0.06)
        o += [cy("post", 0.016, 1.5, 0, 0.76, z, m['steel'], 12), gb("cross", bars * 2 + 0.04, 0.025, 0.025, 0, 1.5, z, m['steel'], 0.006),
              gb("foot", 0.7, 0.03, 0.05, 0, 0.02, z, m['steel'], 0.008)]
        for x in (-0.33, 0.33): o.append(cy("glide", 0.022, 0.012, x, 0.006, z, m['rubber'], 10))
    node("rail2", o)

def fit_room(m, w=1.4, d=1.55):
    o = []
    for sx in (-1, 1): o.append(gb("panel", 0.04, 2.2, d, sx * (w / 2 - 0.02), 1.1, 0, m['white'], 0.006))
    o += [gb("mirrorframe", 0.62, 1.82, 0.02, 0, 1.15, -d / 2 + 0.03, m['steel'], 0.006), gb("mirror", 0.56, 1.76, 0.002, 0, 1.15, -d / 2 + 0.041, m['mirror']),
          cy("rod", 0.012, w - 0.04, 0, 2.2, d / 2 - 0.02, m['steel'], 10, rz=math.pi / 2),
          gb("stool", 0.3, 0.04, 0.3, w / 2 - 0.2, 0.45, -d / 2 + 0.2, m['wood'], 0.01), gb("hook", 0.05, 0.02, 0.1, -w / 2 + 0.06, 1.7, -0.3, m['steel'], 0.004)]
    for a in (-1, 1):
        for b in (-1, 1): o.append(cy("stoolleg", 0.015, 0.43, w / 2 - 0.2 + a * 0.12, 0.215, -d / 2 + 0.2 + b * 0.12, m['steel'], 8))
    node("fitRoom", o)

def shoe_wall(m, w=3.98, d=0.45, H=2.25, shelves=(0.12, 0.72, 1.32, 1.92)):
    o = [gb("back", w, H, 0.04, 0, H / 2, -d / 2 + 0.02, m['wood'], 0.004)]
    for y in shelves: o += [gb("shelf", w, 0.025, d - 0.04, 0, y - 0.0125, 0, m['white'], 0.004), gb("lip", w, 0.04, 0.012, 0, y, d / 2 - 0.03, m['steel'])]
    for sx in (-1, 1): o.append(gb("side", 0.03, H, d, sx * (w / 2 - 0.015), H / 2, 0, m['wood'], 0.004))
    o.append(gb("cap", w, 0.04, d, 0, H, 0, m['wood'], 0.006))
    node("shoeWall", o)

def pegboard(m, w=1.3):
    o = [gb("board", w, 1.3, 0.03, 0, 1.25, 0, m['peg'], 0.004)]
    for k in range(10): o.append(cy("peg", 0.005, 0.12, -w / 2 + 0.15 + (k % 5) * 0.25, 1.62 - (k // 5) * 0.45, 0.06, m['steel'], 6, rx=math.pi / 2))
    for x in (-w / 2, w / 2): o.append(gb("frame", 0.03, 1.32, 0.04, x, 1.25, 0, m['wood'], 0.004))
    node("pegboard", o)

def table(m, name, w, d, top):
    o = [gb("top", w, 0.06, d, 0, top - 0.03, 0, m['wood'], 0.012, 3), gb("base", w - 0.16, top - 0.06, d - 0.16, 0, (top - 0.06) / 2, 0, m['dark'], 0.01),
         gb("kick", w - 0.2, 0.06, d - 0.2, 0, 0.03, 0, m['black'], 0.004)]
    node(name, o)

def hat_stand(m, top=0.8, head=1.13):
    o = [cy("foot", 0.1, 0.024, 0, top + 0.012, 0, m['foot'], 24, 0.09), cy("neck", 0.062, 0.18, 0, top + 0.11, 0, m['skin'], 18, 0.048),
         sp("head", 0.13, 0, head - 0.02, 0, m['skin'], 24, 16, (0.92, 1.12, 1))]
    node("hatStand", o)

def tie_stand(m, w=1.9, bar=1.55):
    o = []
    for sx in (-1, 1):
        x = sx * (w / 2 - 0.05)
        o += [cy("foot", 0.16, 0.024, x, 0.012, 0, m['black'], 24), cy("post", 0.016, bar, x, bar / 2, 0, m['steel'], 12), sp("knob", 0.022, x, bar + 0.01, 0, m['steel'], 10, 6)]
    o += [cy("tiebar", 0.012, w - 0.1, 0, bar, 0.05, m['steel'], 10, rz=math.pi / 2), gb("card", 0.5, 0.16, 0.02, 0, bar + 0.14, 0, m['band'], 0.004)]
    for sx in (-1, 1): o.append(gb("arm", 0.025, 0.025, 0.06, sx * (w / 2 - 0.05), bar, 0.025, m['steel']))
    node("tieStand", o)

def glasses_wall(m, w=3.2, d=0.32, shelves=(0.95, 1.2, 1.45, 1.7)):
    o = [gb("back", w, 2.2, 0.04, 0, 1.1, -d / 2 + 0.02, m['unit'], 0.004), gb("cabinet", w, 0.84, d, 0, 0.42, 0, m['unit'], 0.008),
         gb("band", w - 0.4, 0.22, 0.02, 0, 2.05, -d / 2 + 0.05, m['band'], 0.004), gb("mirrorstrip", w - 0.6, 0.16, 0.006, 0, 0.6, d / 2 + 0.003, m['mirror'])]
    for sx in (-1, 1): o.append(gb("side", 0.04, 2.2, d, sx * (w / 2 - 0.02), 1.1, 0, m['unitSide'], 0.004))
    for y in shelves: o.append(gb("shelf", w - 0.08, 0.015, d - 0.04, 0, y, 0.02, m['glass']))
    for k in range(4): o.append(gb("drawerline", 0.004, 0.7, 0.004, -w / 2 + (k + 1) * w / 5, 0.42, d / 2 + 0.002, m['unitSide']))
    node("glassesWall", o)

def cart_lane(m, w=1.0, d=2.31):
    o = []
    for x in (-w / 2, 0, w / 2):
        o.append(gb("rail", 0.03, 0.03, d, x, 0.3, 0, m['steel'], 0.006))
        for z in (-d / 2 + 0.05, d / 2 - 0.05): o.append(cy("post", 0.015, 0.3, x, 0.15, z, m['steel'], 8))
    node("cartLane", o)

def counter_side(m, w=0.08, d=0.81):
    node("counterSide", [gb("body", w, 0.88, d, 0, 0.46, 0, m['cream'], 0.006), gb("top", w + 0.04, 0.04, d, 0, 0.9, 0, m['walnut'], 0.006)])

def checkout(m, w=2.6, d=0.7):
    o = [gb("body", w, 0.9, d, 0, 0.45, 0, m['accent'], 0.01), gb("top", w + 0.04, 0.04, d + 0.04, 0, 0.92, 0, m['steel'], 0.006),
         gb("belt", w * 0.6, 0.01, d * 0.6, 0.25, 0.945, 0.05, m['rubber'], 0.003), gb("kick", w - 0.04, 0.06, 0.02, 0, 0.03, d / 2 + 0.002, m['black'])]
    for x in (0.25 - w * 0.3, 0.25 + w * 0.3): o.append(cy("roller", 0.012, d * 0.6, x, 0.946, 0.05, m['steel'], 10, rx=math.pi / 2))
    rx, rz = -w / 2 + 0.35, -0.12
    # (the register faces the clerk: turned round, as in the game)
    o += [gb("register", 0.42, 0.12, 0.36, rx, 1.0, rz, m['black'], 0.01), gb("screenbox", 0.34, 0.24, 0.04, rx, 1.14, rz + 0.08, m['black'], 0.008, rx=0.35),
          gb("screen", 0.3, 0.2, 0.004, rx, 1.14, rz + 0.057, m['screen'], 0, rx=0.35), gb("scanner", 0.24, 0.02, 0.2, rx, 0.95, 0.22, m['black'], 0.004),
          gb("scanglass", 0.16, 0.004, 0.12, rx, 0.962, 0.22, m['glass'])]
    node("checkout", o)

def baskets(m):
    o = []
    for k in range(6):
        y = k * 0.07
        o.append(gb("base", 0.46, 0.04, 0.32, 0, y + 0.06, 0, m['basket'], 0.006))
        for s in (-1, 1):
            o += [gb("end", 0.02, 0.16, 0.32, s * 0.22, y + 0.14, 0, m['basket'], 0.004), gb("side", 0.46, 0.16, 0.02, 0, y + 0.14, s * 0.15, m['basket'], 0.004)]
    for s in (-1, 1):
        t = torus("handle", 0.12, 0.008, m['black'], 20, 6, G(0, 0.43, s * 0.06)); t.rotation_euler = rot(0, 0, 0); t.scale = (1, 0.25, 1)
        o.append(t)
    node("baskets", o)

def chandelier(m, w=0.9):
    r = w / 2
    o = [cy("chain", 0.008, 0.7, 0, -0.35, 0, m['brass'], 8), cy("canopy", 0.07, 0.04, 0, -0.02, 0, m['brass'], 16, 0.05),
         torus("ring", r, 0.02, m['brass'], 40, 8, G(0, -0.72, 0))]
    for k in range(8):
        a = k / 8 * 2 * math.pi; x, z = math.cos(a) * r, math.sin(a) * r
        o += [cy("cup", 0.03, 0.03, x, -0.7, z, m['brass'], 10, 0.04), sp("bulb", 0.045, x, -0.65, z, m['lamp'], 12, 8),
              sp("drop", 0.035, x, -0.82, z, m['crystal'], 6, 4, (0.7, 1.3, 0.7))]
    for k, y in enumerate((0.6, 0.85)): o.append(torus("inner", r * (0.55 - k * 0.2), 0.012, m['brass'], 30, 6, G(0, -y - 0.1, 0)))
    for k in range(4):
        a = k / 4 * 2 * math.pi
        o.append(cy("spoke", 0.006, r, math.cos(a) * r / 2, -0.72, math.sin(a) * r / 2, m['brass'], 6, rz=math.pi / 2, ry=-a))
    node("chandelier", o)

def run():
    reset(); m = M()
    wall_rail(m); rail2(m); fit_room(m); shoe_wall(m); pegboard(m)
    table(m, "sockTable", 1.6, 0.7, 0.78); table(m, "hatTable", 5.2, 1.0, 0.8)
    hat_stand(m); tie_stand(m); glasses_wall(m); cart_lane(m); counter_side(m); checkout(m); baskets(m); chandelier(m)
    export("shop")

if __name__ == "__main__": run()
