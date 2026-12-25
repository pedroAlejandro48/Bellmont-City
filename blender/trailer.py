"""The pickups' car-carrier trailer (Haul 1500, Dune Runner): a single-axle flat deck with short rails along its sides,
a headboard, a fold-up ramp at the back, an A-frame tongue to a coupler that sits on the truck's ball, fenders over
its two wheels and a light bar with brake lights. Also the truck's part of the hitch (receiver, drawbar, ball).

Written in the game's trailer frame (vehicles/trailer.ts): origin on the ground under the middle of the axle, x forward
(toward the truck), y up, z right — turned into Blender's frame by G(). The numbers match trailer.ts (deck, ramp,
hitch, wheels), so the game can drive cars up it.

Nodes the game moves: trailerRamp (origin on its hinge, lying flat along −x) with its outer half trailerRamp2 (origin on the fold's hinge), trailerWheelL / trailerWheelR (origin on
the hub, spun about z), trailerJack; trailerHitch is drawn on the truck (origin at the ball's middle).
usage: python blender/trailer.py -- <outdir>   then blender/optimize.sh <outdir> trailer
"""
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from props import *  # noqa: F401,F403
import bpy, bmesh
import numpy as np
from mathutils import Vector

def G(x, y, z):
    return Vector((x, -z, y))

# ---- the same numbers as vehicles/trailer.ts
DECK_TOP, DECK_T = 0.52, 0.07         # the deck's top surface and its thickness
DF, DR, DW = 2.9, -2.7, 1.12          # deck front / rear (x) and half width (z) to the rails' inner faces
HX, HY = 4.4, 0.5                     # the coupler (on the ball) ahead of the axle, its height
RAMP_L, RAMP_W = 2.0, 2.1             # the ramp: length from its hinge, width
RAMP_FOLD = -0.08                     # the fold's hinge axis under the ramp's top surface
WR, WZ, WW = 0.34, 1.27, 0.2          # wheels: radius, half track, tyre width
RAIL_H = 0.34                         # the side rails above the deck

def gbox(name, w, h, d, x, y, z, m, bev=0.0, ry=0.0, rz=0.0):
    """A box of size (w along x, h up, d along z) centred at (x, y, z) in the trailer frame."""
    return box(name, (w, d, h), G(x, y, z), m, bev, rot=(0, -rz, ry))

def rod(name, a, b, r, m, verts=12):
    a, b = Vector(a), Vector(b)
    d = b - a
    o = cyl(name, r, d.length, (a + b) / 2, m, verts)
    o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(d.normalized())
    return o

def torus(name, R, r, m, segs=36, rsegs=10, loc=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=segs, minor_segments=rsegs, location=loc)
    o = bpy.context.active_object; o.name = name; o.data.materials.append(m)
    return o

def kids(par, objs):
    for o in objs: parent(o, par)

def diamond_tex():
    """Diamond plate: raised lozenges in rows, a little wear."""
    n = 256
    y, x = np.mgrid[0:n, 0:n] / n
    u = (x * 8) % 1; v = (y * 8) % 1
    row = ((y * 8).astype(int) % 2)
    u = (u + row * 0.5) % 1
    d = np.maximum(np.abs(u - 0.5) * 3.2 - 0.25 + np.abs(v - 0.5) * 0.6, 0)
    ridge = np.clip(1 - d * 4, 0, 1)
    base = 0.5 + 0.12 * noise2(n, n, 32)
    t = np.clip(base + ridge * 0.35, 0, 1)
    return tex_image("diamondplate", colorize(t, srgb('#6d7175'), srgb('#d4d8dc')))

def build():
    reset()
    paint = mat("trailerPaint", srgb('#24272b'), 0.45, 0.3)
    galv = mat("galvanized", srgb('#b4b9be'), 0.35, 0.85)
    plate = mat("diamond", (1, 1, 1), 0.35, 0.8, image=diamond_tex())
    tyre = mat("tyre", srgb('#1b1c1d'), 0.92)
    rim = mat("rim", srgb('#b9bdc2'), 0.25, 0.9)
    dark = mat("dark", srgb('#232527'), 0.7)
    chrome = mat("chrome", srgb('#e4e8ec'), 0.15, 1.0)
    tail = mat("trailerTail", srgb('#7a1a16'), 0.4, emit=srgb('#ff1505'), estr=0.5)
    amber = mat("marker", srgb('#d98a1a'), 0.35, emit=srgb('#ff9a1c'), estr=0.4)
    plateM = mat("plate", srgb('#f2f0e6'), 0.4)
    rubber = mat("rubber", srgb('#141414'), 0.9)
    objs = []
    # ---- the frame: two main beams under the deck, cross members, side beams carrying the rails
    for s in (-1, 1):
        objs.append(gbox("beam", DF - DR, 0.14, 0.08, (DF + DR) / 2, DECK_TOP - DECK_T - 0.07, s * 0.55, paint, 0.01))
        objs.append(gbox("sidebeam", DF - DR, 0.1, 0.07, (DF + DR) / 2, DECK_TOP - DECK_T - 0.05, s * (DW + 0.02), paint, 0.01))
    for k in range(9):
        x = DR + 0.15 + k * (DF - DR - 0.3) / 8
        objs.append(gbox("crossmember", 0.06, 0.09, 2 * DW, x, DECK_TOP - DECK_T - 0.045, 0, paint))
    # ---- the deck: diamond plate between the rails, with a darker rub strip at each edge
    d = gbox("deck", DF - DR, DECK_T, 2 * DW + 0.06, (DF + DR) / 2, DECK_TOP - DECK_T / 2, 0, plate)
    box_uv(d, 0.5); objs.append(d)
    # ---- rails: posts, a top rail and a middle rail along both sides (short fences), stake pockets
    n = 9
    for s in (-1, 1):
        z = s * (DW + 0.03)
        for k in range(n):
            x = DR + 0.06 + k * (DF - DR - 0.12) / (n - 1)
            objs.append(gbox("post", 0.05, RAIL_H, 0.05, x, DECK_TOP + RAIL_H / 2, z, galv, 0.008))
        objs.append(rod("toprail", G(DR + 0.04, DECK_TOP + RAIL_H, z), G(DF - 0.04, DECK_TOP + RAIL_H, z), 0.025, galv))
        objs.append(rod("midrail", G(DR + 0.04, DECK_TOP + RAIL_H * 0.5, z), G(DF - 0.04, DECK_TOP + RAIL_H * 0.5, z), 0.016, galv))
        for k in range(6): objs.append(gbox("tiering", 0.06, 0.02, 0.04, DR + 0.5 + k * 1.0, DECK_TOP + 0.012, s * (DW - 0.04), chrome))
    # ---- the headboard: a stone guard across the front, a frame and mesh bars
    hb = DECK_TOP + 0.62
    for s in (-1, 1): objs.append(gbox("hbpost", 0.06, hb - DECK_TOP + 0.03, 0.06, DF - 0.03, (hb + DECK_TOP) / 2, s * (DW + 0.03), galv, 0.008))
    objs.append(rod("hbtop", G(DF - 0.03, hb, -DW - 0.03), G(DF - 0.03, hb, DW + 0.03), 0.028, galv))
    objs.append(rod("hbmid", G(DF - 0.03, DECK_TOP + 0.3, -DW - 0.03), G(DF - 0.03, DECK_TOP + 0.3, DW + 0.03), 0.018, galv))
    for k in range(13):
        z = -DW + 0.08 + k * (2 * DW - 0.16) / 12
        objs.append(rod("hbbar", G(DF - 0.03, DECK_TOP + 0.02, z), G(DF - 0.03, hb, z), 0.009, galv, 8))
    # ---- fenders over the two wheels, a step plate on top of each
    for s in (-1, 1):
        z0, z1 = s * (DW + 0.06), s * (DW + 0.06 + WW + 0.1)
        zc, zw = (z0 + z1) / 2, abs(z1 - z0)
        arc = [(math.cos(a) * (WR + 0.1), WR + math.sin(a) * (WR + 0.1)) for a in [math.pi * i / 18 for i in range(19)]]
        for i in range(18):
            (xa, ya), (xb, yb) = arc[i], arc[i + 1]
            L = math.hypot(xb - xa, yb - ya)
            objs.append(gbox("fender", L + 0.004, 0.012, zw, (xa + xb) / 2, (ya + yb) / 2, zc, dark, 0, rz=math.atan2(yb - ya, xb - xa)))
        objs.append(gbox("fenderside", 2 * (WR + 0.1), 0.012, 0.004, 0, DECK_TOP - 0.05, z1, dark))
        objs.append(gbox("fendertop", 0.32, 0.015, zw, 0, WR * 2 + 0.105, zc, plate))
    # ---- the axle and its springs (leaf springs on hangers)
    objs.append(rod("axle", G(0, WR, -WZ + 0.06), G(0, WR, WZ - 0.06), 0.035, paint))
    for s in (-1, 1):
        z = s * 0.55
        objs.append(gbox("leafspring", 1.1, 0.06, 0.06, 0, WR + 0.05, z, dark, 0.01))
        for x in (-0.55, 0.55): objs.append(gbox("hanger", 0.05, DECK_TOP - DECK_T - 0.14 - WR - 0.02, 0.05, x, (DECK_TOP - DECK_T - 0.14 + WR + 0.02) / 2, z, paint))
    # ---- the tongue: an A-frame from the deck's front to the coupler, the jack, safety chains
    for s in (-1, 1):
        objs.append(rod("tongue", G(DF - 0.05, DECK_TOP - DECK_T - 0.07, s * 0.55), G(HX - 0.42, HY - 0.02, s * 0.06), 0.045, paint, 8))
    objs.append(gbox("tonguebrace", 0.08, 0.08, 0.6, DF + 0.45, DECK_TOP - DECK_T - 0.08, 0, paint))
    objs.append(gbox("couplerbody", 0.5, 0.1, 0.14, HX - 0.2, HY + 0.02, 0, paint, 0.02))
    cup = sphere("couplercup", 0.07, G(HX, HY + 0.03, 0), paint) if "sphere" in globals() else cyl("couplercup", 0.07, 0.08, G(HX, HY + 0.05, 0), paint, 16)
    objs.append(cup)
    objs.append(gbox("couplerlatch", 0.18, 0.03, 0.05, HX - 0.12, HY + 0.1, 0, chrome, 0.01))
    for s in (-1, 1):
        prev = G(HX - 0.45, HY - 0.04, s * 0.09)
        for k in range(7):
            t = (k + 1) / 7
            p = G(HX - 0.45 + 0.5 * t, HY - 0.04 - math.sin(math.pi * t) * 0.18, s * (0.09 - 0.05 * t))
            objs.append(torus("chainlink", 0.022, 0.006, chrome, 12, 6, (prev + p) / 2))
            prev = p
    jack = empty("trailerJack", G(DF + 0.85, HY, 0.2))
    jparts = [cyl("jacktube", 0.035, 0.5, G(DF + 0.85, HY - 0.05, 0.2), galv, 14),
              cyl("jackfoot", 0.08, 0.02, G(DF + 0.85, HY - 0.3, 0.2), galv, 16),
              rod("jackhandle", G(DF + 0.85, HY + 0.2, 0.2), G(DF + 0.85, HY + 0.2, 0.36), 0.01, chrome)]
    kids(jack, jparts)
    # ---- the light bar under the back of the deck: brake/tail lights, amber markers, the plate
    yb = DECK_TOP - DECK_T - 0.09
    objs.append(gbox("lightbar", 0.08, 0.12, 2 * DW + 0.06, DR - 0.03, yb, 0, paint, 0.01))
    for s in (-1, 1):
        objs.append(gbox("taillamp", 0.03, 0.1, 0.22, DR - 0.075, yb, s * (DW - 0.18), tail, 0.012))
        objs.append(gbox("tailbezel", 0.02, 0.12, 0.24, DR - 0.065, yb, s * (DW - 0.18), chrome, 0.008))
        objs.append(gbox("marker", 0.02, 0.04, 0.07, DR + 0.6, DECK_TOP - DECK_T - 0.05, s * (DW + 0.06), amber, 0.008))
        objs.append(gbox("marker", 0.02, 0.04, 0.07, DF - 0.4, DECK_TOP - DECK_T - 0.05, s * (DW + 0.06), amber, 0.008))
    objs.append(gbox("plate", 0.01, 0.15, 0.3, DR - 0.075, yb - 0.02, 0, plateM))
    # ---- the ramp: full width, hinged at the deck's back edge, lying flat along −x from its hinge (the game tilts it).
    # It folds in half like an accordion: the outer half (trailerRamp2, a child of trailerRamp) is hinged to the inner
    # one RAMP_FOLD under its top, so folded it swings round underneath and hangs flat behind the inner half, which
    # stands up — the whole ramp then only stands HALF above the deck.
    HALF = RAMP_L / 2
    ramp = empty("trailerRamp", G(DR, DECK_TOP, 0))
    ramp2 = empty("trailerRamp2", G(DR - HALF, DECK_TOP + RAMP_FOLD, 0))
    def half(x0, n, lip):
        parts = []
        r = gbox("rampdeck", HALF - 0.01, 0.05, RAMP_W, x0 - HALF / 2, DECK_TOP - 0.025, 0, plate)
        box_uv(r, 0.5); parts.append(r)
        for k in range(n): parts.append(gbox("rampcleat", 0.03, 0.02, RAMP_W - 0.1, x0 - 0.12 - k * (HALF - 0.24) / (n - 1), DECK_TOP + 0.01, 0, galv))
        for s in (-1, 1): parts.append(gbox("rampedge", HALF - 0.01, 0.09, 0.05, x0 - HALF / 2, DECK_TOP - 0.03, s * (RAMP_W / 2 + 0.02), paint, 0.01))
        if lip: parts.append(gbox("ramplip", 0.12, 0.02, RAMP_W, x0 - HALF + 0.06, DECK_TOP - 0.06, 0, galv))
        return parts
    rp = half(DR, 4, False)
    for s in (-1, 1):
        rp.append(cyl("hinge", 0.03, 0.2, G(DR, DECK_TOP - 0.02, s * 0.75), chrome, 12, rot=(math.pi / 2, 0, 0)))
        # (The fold's hinge: knuckles under the joint, on straps down from each half's edge.)
        rp.append(gbox("foldstrap", 0.06, -RAMP_FOLD, 0.04, DR - HALF + 0.04, DECK_TOP + RAMP_FOLD / 2, s * (RAMP_W / 2 - 0.12), galv))
    kids(ramp, rp)
    rp2 = half(DR - HALF, 4, True)
    for s in (-1, 1):
        rp2.append(gbox("foldstrap", 0.06, -RAMP_FOLD, 0.04, DR - HALF - 0.04, DECK_TOP + RAMP_FOLD / 2, s * (RAMP_W / 2 - 0.12), galv))
        rp2.append(cyl("foldhinge", 0.022, 0.22, G(DR - HALF, DECK_TOP + RAMP_FOLD, s * (RAMP_W / 2 - 0.12)), chrome, 12, rot=(math.pi / 2, 0, 0)))
    kids(ramp2, rp2)
    parent(ramp2, ramp)
    # ---- wheels: tyre, rim, hub; each its own node spun about z
    wheels = []
    for s, nm in ((-1, "trailerWheelL"), (1, "trailerWheelR")):
        w = empty(nm, G(0, WR, s * WZ))
        loc = w.location
        t = torus("tyre", WR - 0.075, 0.075, tyre, 40, 14, loc); t.scale = (1, 1, WW / 0.15); t.rotation_euler = (math.pi / 2, 0, 0)
        face = Vector((0, -s * 0.09, 0))
        parts = [t, cyl("rim", WR * 0.66, 0.17, loc, rim, 32, rot=(math.pi / 2, 0, 0)),
                 cyl("dish", WR * 0.58, 0.02, loc + face, chrome, 28, rot=(math.pi / 2, 0, 0)),
                 cyl("hub", 0.055, 0.05, loc + face * 1.1, chrome, 16, rot=(math.pi / 2, 0, 0))]
        for k in range(5):
            a = k * 2 * math.pi / 5
            parts.append(cyl("nut", 0.012, 0.03, loc + face * 1.15 + Vector((math.cos(a) * 0.07, 0, math.sin(a) * 0.07)), chrome, 6, rot=(math.pi / 2, 0, 0)))
        kids(w, parts); wheels.append(w)
    root = empty("trailer")
    for o in objs: parent(o, root)
    # ---- the truck's part: a receiver under the bumper, the drawbar and the ball (origin: the ball's middle)
    hitch = empty("trailerHitch", G(0, 0, 0))
    hp = [gbox("receiver", 0.3, 0.07, 0.07, 0.32, 0.0, 0, paint, 0.006),
          gbox("drawbar", 0.3, 0.05, 0.05, 0.12, -0.0, 0, chrome, 0.004),
          cyl("ballneck", 0.022, 0.05, G(0, -0.01, 0), chrome, 14)]
    ball = cyl("ball", 0.045, 0.07, G(0, 0.03, 0), chrome, 20)
    hp.append(ball)
    kids(hitch, hp)
    # (About Blender's y, + lifts the ramp's far end: raised it stands up at +1.5, down it slopes to the ground.)
    down = -math.asin(DECK_TOP / RAMP_L)
    clip("Ramp", [(ramp, "rotation_euler", [(1, (0, 1.5, 0)), (40, (0, down, 0)), (90, (0, down, 0)), (130, (0, 1.5, 0))]),
                  (ramp2, "rotation_euler", [(1, (0, -math.pi, 0)), (40, (0, 0, 0)), (90, (0, 0, 0)), (130, (0, -math.pi, 0))])])
    clip("Drive", [(w, "rotation_euler", [(1, (0, 0, 0)), (41, (0, 2 * math.pi, 0))]) for w in wheels], 'LINEAR')
    export("trailer")

if __name__ == "__main__":
    build()
