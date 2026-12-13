"""Apartment kitchen pieces at the game's sizes (aptRoom.ts): the sink cabinet 0.8 x 0.62 (its doors stay in the game:
they open), the fridge's cabinet 0.78 x 0.7 (its door too), the microwave. Game frame: x right, y up, +z front.
Materials white/worktop/steel/black/inside/glass/screen are swapped for the apartment's own."""
from props import *
from venues import G, rot, gb, cy, sp, node, col, torus

def run():
    reset()
    white, wood, steel = col('#f2f2ee', 0.5, name="white"), col('#5b3a24', 0.6, name="worktop"), col('#c4c9cf', 0.25, 0.8, name="steel")
    black, inside, glass = col('#151515', 0.6, name="black"), col('#f4f8fa', 0.4, name="inside"), col('#cfe3ea', 0.1, name="glass")
    shelf, plinth = col('#d9d3c8', 0.85, name="shelf"), col('#2a2724', 0.9, name="plinth")
    # ---- sink
    w, d = 0.8, 0.62; hw, hd, cz, top = 0.25, 0.19, 0.03, 0.9
    o = [gb("back", w, 0.88, 0.02, 0, 0.44, -d / 2 + 0.01, white)]
    for s in (-1, 1): o.append(gb("side", 0.02, 0.88, d - 0.04, s * (w / 2 - 0.01), 0.44, -0.02, white))
    o += [gb("floor", w - 0.04, 0.02, d - 0.04, 0, 0.06, -0.02, shelf), gb("shelf", w - 0.04, 0.02, d - 0.08, 0, 0.4, -0.02, shelf),
          gb("plinth", w, 0.05, 0.02, 0, 0.025, d / 2 - 0.06, plinth)]
    # worktop round the basin's hole, a rounded front edge
    side = w / 2 - hw
    for s in (-1, 1): o.append(gb("top", side, 0.04, d + 0.02, s * (w / 2 + hw) / 2, top, 0, wood, 0.004))
    za, zb = -d / 2 - 0.01, cz - hd
    o.append(gb("top", hw * 2, 0.04, zb - za, 0, top, (za + zb) / 2, wood, 0.004))
    za, zb = cz + hd, d / 2 + 0.01
    o.append(gb("top", hw * 2, 0.04, zb - za, 0, top, (za + zb) / 2, wood, 0.004))
    # basin with a rolled rim, rounded inner corners, drain
    o.append(gb("basinfloor", hw * 2 - 0.01, 0.01, hd * 2 - 0.01, 0, top - 0.17, cz, steel, 0.004))
    for s in (-1, 1):
        o.append(gb("basinx", 0.01, 0.17, hd * 2, s * (hw - 0.005), top - 0.085, cz, steel, 0.003))
        o.append(gb("basinz", hw * 2, 0.17, 0.01, 0, top - 0.085, cz + s * (hd - 0.005), steel, 0.003))
        o.append(gb("rimx", 0.025, 0.006, hd * 2 + 0.03, s * (hw + 0.002), top + 0.023, cz, steel, 0.002))
        o.append(gb("rimz", hw * 2 + 0.03, 0.006, 0.025, 0, top + 0.023, cz + s * (hd + 0.002), steel, 0.002))
    o.append(cy("drain", 0.03, 0.004, 0, top - 0.163, cz, black, 18))
    o.append(cy("drainring", 0.033, 0.003, 0, top - 0.162, cz, steel, 18))
    # gooseneck tap
    tz = -d / 2 + 0.07
    o.append(cy("tapbase", 0.028, 0.02, 0, top + 0.03, tz, steel, 16))
    o.append(cy("tapcol", 0.02, 0.26, 0, top + 0.13, tz, steel, 14, 0.016))
    from mathutils import Matrix
    t = torus("tapneck", 0.08, 0.014, steel, 24, 8, (0, 0, 0))
    t.data.transform(Matrix.Rotation(math.pi / 2, 4, 'Y'))  # the ring stands up in the front-back plane
    import bmesh
    bm = bmesh.new(); bm.from_mesh(t.data)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.002], context='VERTS'); bm.to_mesh(t.data); bm.free()
    t.location = G(0, top + 0.26, tz + 0.08)
    o.append(t)
    o.append(cy("spout", 0.016, 0.05, 0, top + 0.235, tz + 0.16, steel, 12, 0.014))
    o.append(gb("lever", 0.09, 0.012, 0.016, 0.05, top + 0.2, tz, steel, 0.004, rz=-0.5))
    node("sink", o)
    # ---- fridge cabinet (door in the game), shelves and a crisper drawer
    w, d = 0.78, 0.7; tt = 0.04; front, back = d / 2 - 0.06, -d / 2; inner = front - back - tt
    o = [gb("back", w, 1.86, tt, 0, 0.93, back + tt / 2, white, 0.005)]
    o.append(gb("backin", w - 2 * tt, 1.74, 0.004, 0, 0.93, back + tt + 0.002, inside))
    for s in (-1, 1):
        o.append(gb("side", tt, 1.86, front - back - tt, s * (w / 2 - tt / 2), 0.93, (front + back + tt) / 2, white, 0.005))
        o.append(gb("sidein", 0.004, 1.74, inner - 0.01, s * (w / 2 - tt - 0.002), 0.93, back + tt + inner / 2, inside))
    o.append(gb("bottom", w - 2 * tt, 0.06, front - back - tt, 0, 0.03, (front + back + tt) / 2, white))
    o.append(gb("top", w - 2 * tt, 0.06, front - back - tt, 0, 1.83, (front + back + tt) / 2, white))
    for y in (0.42, 0.78, 1.14, 1.5):
        o.append(gb("shelf", w - 2 * tt, 0.012, inner, 0, y, back + tt + inner / 2, glass))
        o.append(gb("shelftrim", w - 2 * tt, 0.02, 0.012, 0, y, front - 0.006, steel))
    o.append(gb("crisper", w - 2 * tt - 0.02, 0.26, inner - 0.04, 0, 0.2, back + tt + inner / 2, col('#dfe7ea', 0.4, name="crisper"), 0.01))
    o.append(gb("feet", w - 0.04, 0.02, 0.04, 0, 0.01, front - 0.04, black))
    node("fridge", o)
    # ---- microwave (its middle at 1.55, as in the game)
    w, d = 0.5, 0.36
    o = [gb("box", w, 0.3, d, 0, 1.55, 0, white, 0.012, 3), gb("window", w * 0.6, 0.22, 0.01, -0.05, 1.55, d / 2 + 0.005, col('#202a30', 0.2, name="screen"), 0.006),
         gb("panel", 0.12, 0.24, 0.008, w / 2 - 0.08, 1.55, d / 2 + 0.004, black, 0.004), gb("handle", 0.02, 0.18, 0.02, w * 0.25 + 0.02, 1.55, d / 2 + 0.015, steel, 0.005)]
    for k in range(3): o.append(cy("knob", 0.012, 0.01, w / 2 - 0.08, 1.62 - k * 0.05, d / 2 + 0.012, steel, 12, rx=math.pi / 2))
    node("microwave", o)
    export("kitchen")

if __name__ == "__main__": run()
