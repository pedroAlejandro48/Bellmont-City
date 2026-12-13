"""Doors group (doors.glb). Each leaf is a named object whose origin is the hinge (or the place the game's leaf
group sits), in the game's frame. Materials are named so the game can put its own on (frame, glass, closer)."""
from props import *
from home import G, gbox
from street import parent_all

def panel_leaf(name, m, inset, x0, x1, y0, y1, z0, z1, panels=True):
    parts = [gbox("slab", x0, x1, y0, y1, z0, z1, m, 0.004)]
    if panels:
        for y in (0.6, 1.5):
            for side in (-1, 1):
                zf = z1 if side > 0 else z0
                # a raised panel with a bevelled edge, standing 4 mm proud of each face
                parts.append(gbox("panel", 0.17, 0.83, y - 0.35, y + 0.35, min(zf, zf + side * 0.004), max(zf, zf + side * 0.004), inset, 0.003))
                parts.append(gbox("panelin", 0.22, 0.78, y - 0.3, y + 0.3, min(zf, zf + side * 0.008), max(zf, zf + side * 0.008), inset, 0.008, 2))
    return parts

def doors():
    reset()
    wood = mat("door", (1, 1, 1), 0.55, image=wood_tex(srgb('#7a4f30'), srgb('#9a6a45'), "doorwood"))
    white = mat("doorWhite", srgb('#f2efe8'), 0.5)
    inset = mat("panel", srgb('#e6e1d7'), 0.5)
    brass = mat("brass", srgb('#c9a54a'), 0.3, 0.8)
    steel = mat("steel", srgb('#c4c9cf'), 0.3, 0.75)
    # --- apartment front door: leaf from the hinge (x 0) to x 1, 2.1 tall, 4.5 cm thick centred at z -0.024
    z0, z1 = -0.0465, -0.0015
    p = [gbox("slab", 0.002, 0.998, 0.002, 2.098, z0, z1, wood, 0.004)]
    for zf, s in ((z1, 1), (z0, -1)):
        for (a, b, c, d) in ((0.12, 0.88, 1.2, 1.95), (0.12, 0.88, 0.12, 1.08)):
            # moulded frame round two tall panels
            for (xa, xb, ya, yb) in ((a, b, d - 0.03, d), (a, b, c, c + 0.03), (a, a + 0.03, c, d), (b - 0.03, b, c, d)):
                p.append(gbox("moulding", xa, xb, ya, yb, min(zf, zf + s * 0.008), max(zf, zf + s * 0.008), wood, 0.003))
        # lever handle on a rose
        p.append(cyl("rose", 0.028, 0.01, G(0.88, 1.02, zf + s * 0.005), brass, 20, rot=(math.pi / 2, 0, 0)))
        p.append(cyl("neck", 0.009, 0.04, G(0.88, 1.02, zf + s * 0.025), brass, 10, rot=(math.pi / 2, 0, 0)))
        lever = gbox("lever", 0.76, 0.89, 1.01, 1.03, zf + s * 0.04 - 0.009, zf + s * 0.04 + 0.009, brass, 0.006)
        p.append(lever)
        p.append(cyl("keyplate", 0.016, 0.008, G(0.88, 1.12, zf + s * 0.004), brass, 16, rot=(math.pi / 2, 0, 0)))
    p.append(gbox("peephole", 0.495, 0.505, 1.55, 1.56, z0 - 0.006, z1 + 0.006, brass))
    for y in (0.25, 1.05, 1.85): p.append(gbox("hinge", -0.005, 0.02, y - 0.05, y + 0.05, -0.03, -0.018, brass))
    parent_all("aptDoor", p)
    # --- interior door (bedroom, bathroom): white, panelled, round knobs; 4 cm thick
    z0, z1 = -0.044, -0.004
    p = panel_leaf("int", white, inset, 0.002, 0.998, 0.002, 2.098, z0, z1)
    for zf, s in ((z1, 1), (z0, -1)):
        p.append(cyl("rose", 0.03, 0.008, G(0.88, 1.02, zf + s * 0.004), steel, 20, rot=(math.pi / 2, 0, 0)))
        p.append(cyl("neck", 0.01, 0.03, G(0.88, 1.02, zf + s * 0.02), steel, 10, rot=(math.pi / 2, 0, 0)))
        k = sphere("knob", 0.03, G(0.88, 1.02, zf + s * 0.045), steel, 16, 10, (1, 0.8, 1)); smooth(k, 3); p.append(k)
    for y in (0.25, 1.85): p.append(gbox("hinge", -0.005, 0.02, y - 0.05, y + 0.05, -0.03, -0.018, steel))
    parent_all("intDoor", p)
    # --- restaurant glass leaf (side +1: hinge at x 0, leaf toward -x, 1 m wide, 2.45 tall)
    L, H = 1.0, 2.45
    frame = mat("frame", srgb('#2a2a2a'), 0.4, 0.5)
    glass = mat("glass", srgb('#a9c7d3'), 0.05, alpha=0.25)
    closer = mat("closer", srgb('#9aa0a6'), 0.3, 0.8)
    p = [gbox("stile", -0.06, 0.0, 0, H, -0.025, 0.025, frame, 0.004), gbox("stile", -L, -L + 0.06, 0, H, -0.025, 0.025, frame, 0.004),
         gbox("top", -L, 0, H - 0.08, H, -0.025, 0.025, frame, 0.004), gbox("kick", -L, 0, 0, 0.16, -0.025, 0.025, frame, 0.004)]
    gl = gbox("pane", -L + 0.06, -0.06, 0.16, H - 0.08, -0.006, 0.006, glass); p.append(gl)
    for zf, s in ((0.025, 1), (-0.025, -1)):
        for (y0, y1) in ((0.16, 0.19), (H - 0.11, H - 0.08)):
            p.append(gbox("bead", -L + 0.06, -0.06, y0, y1, min(zf, zf + s * 0.004) - 0.0, max(zf, zf + s * 0.004), frame))
    # pull handle outside (+z), push bar inside (-z)
    hx = -0.88
    p.append(cyl("pull", 0.016, 0.42, G(hx, 1.05, 0.07), closer, 12))
    for y in (-0.15, 0.15): p.append(cyl("standoff", 0.01, 0.05, G(hx, 1.05 + y, 0.045), closer, 8, rot=(math.pi / 2, 0, 0)))
    p.append(cyl("pushbar", 0.018, L * 0.7, G(-L / 2, 1.05, -0.06), closer, 12, rot=(0, math.pi / 2, 0)))
    for x in (-L / 2 - L * 0.3, -L / 2 + L * 0.3): p.append(cyl("barpost", 0.01, 0.04, G(x, 1.05, -0.04), closer, 8, rot=(math.pi / 2, 0, 0)))
    p.append(gbox("closerbody", -0.43, -0.11, H - 0.115, H - 0.045, 0.03, 0.1, closer, 0.01))
    parent_all("glassLeaf", p)
    export("doors")

if __name__ == '__main__':
    doors()
