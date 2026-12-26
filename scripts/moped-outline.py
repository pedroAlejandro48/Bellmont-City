"""The outlines of the Vespetta's parts for the pages' backdrop (src/lib/cityBackdrop.ts drawBike), as the camera of
that drawing sees them: writes src/lib/mopedOutline.ts. The sizes are blender/scooter.py's: change them together.
Needs numpy and shapely: python3 scripts/moped-outline.py"""
import math, os
import numpy as np
from shapely.geometry import LineString, MultiPoint
from shapely.ops import unary_union

# The camera (found from the first drawing's lamp, mirrors, grips and wheel): yaw, pitch, middle, focal length, distance.
YAW, PIT, CX, CY, F, D = 0.854, -0.116, 472.5, 597.0, 2005.4, 4.146
def proj(P):
    P = np.asarray(P, float).reshape(-1, 3) - [0, .75, .1]
    x = P[:, 0] * math.cos(YAW) - P[:, 2] * math.sin(YAW); z = P[:, 0] * math.sin(YAW) + P[:, 2] * math.cos(YAW); y = P[:, 1]
    y2 = y * math.cos(PIT) - z * math.sin(PIT); z2 = y * math.sin(PIT) + z * math.cos(PIT)
    s = F / (D - z2); return np.stack([CX + x * s, CY - y2 * s], 1)
hull = lambda P: MultiPoint(proj(P)).convex_hull
T = np.linspace(0, 2 * math.pi, 72, endpoint=False)

def ball(c, r):
    return hull([[c[0] + r[0] * math.sin(b) * math.cos(a), c[1] + r[1] * math.cos(b), c[2] + r[2] * math.sin(b) * math.sin(a)]
                 for a in T for b in np.linspace(0, math.pi, 40)])
def ring(c, axis, r):
    ax = np.array(axis, float); ax /= np.linalg.norm(ax); u = np.cross(ax, [0.3, 0.9, 0.2]); u /= np.linalg.norm(u); v = np.cross(ax, u)
    return [np.array(c) + r * (math.cos(t) * u + math.sin(t) * v) for t in T]
def rod(a, b, r): d = np.array(b, float) - a; return hull(ring(a, d, r) + ring(b, d, r))
def box(w, h, d, c, e=0.0): return hull([[c[0] + i * w / 2, c[1] + j * h / 2, c[2] + k * d / 2] for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)]).buffer(-e).buffer(e)
def torus(c, axis, R, r):
    ax = np.array(axis, float); ax /= np.linalg.norm(ax)
    return hull([p for t in np.linspace(0, 2 * math.pi, 16) for p in ring(np.array(c) + ax * r * math.sin(t), axis, R + r * math.cos(t))])
def coil(c):
    """The half of a spring's turn that faces the camera, as a bent bar."""
    P = [[c[0] + .028 * math.cos(t), c[1] - .125 / .78 * .028 * math.sin(t), c[2] + .028 * math.sin(t)] for t in np.linspace(math.pi / 2 - YAW - 1.45, math.pi / 2 - YAW + 1.45, 14)]
    return LineString(proj(P)).buffer(3.3)
strip = lambda R: unary_union([hull(np.concatenate([a, b])) for a, b in zip(R, R[1:])])

def shield():
    s = lambda t: max(0., min(1., t)) ** 2 * (3 - 2 * max(0., min(1., t)))
    tuck = lambda x, y: .2 * s((.66 - y) / .27) * (1 - s((abs(x) - .095) / .075))
    W, TOP, FOOT, DD = .175, 1.2, .3, .1; R = []
    for i in range(1, 46):
        e = -math.cos(i / 46 * math.pi); y = (TOP + FOOT) / 2 + e * (TOP - FOOT) / 2
        h = math.sqrt(max(0., 1 - (max(0., y - (TOP - W), (FOOT + W) - y) / W) ** 2)); r = []
        for t in T:
            c, d = math.cos(t), math.sin(t); x = math.copysign(abs(c) ** .8, c) * W * h
            r.append([x, max(y, .345), .42 - .18 * (y - .73) + math.copysign(abs(d) ** .8, d) * DD * h ** .75 - tuck(x, y)])
        R.append(r)
    return R
def guard(inside=False):
    R = []
    for i in range(27):
        a = math.radians(22 + 90 * i / 26); hw = .052 + .03 * math.sqrt(min(1., min(i, 26 - i) / 3)); th = .009 if inside else 0
        R.append([[u * (hw - th / 2), .28 + (.325 - .036 * abs(u) ** 2.6 - th) * math.sin(a), .65 + (.325 - .036 * abs(u) ** 2.6 - th) * math.cos(a)] for u in np.linspace(-1, 1, 21)])
    return R

mid = lambda y: .65 - .125 * (y - .28) / .78
at = lambda x, y: [x, y, mid(y)]
Z, A = .65, .28
o = {}
o["rearTyre"] = torus([0, A, -Z], [1, 0, 0], .21, .065); o["rearHub"] = hull(ring([.05, A, -Z], [1, 0, 0], .15))
o["pipe"] = rod([.22, .3, -.805], [.22, .3, -.155], .06); o["pipeEnd"] = hull(ring([.22, .3, -.155], [0, 0, 1], .06))
o["cowl"] = ball([0, .47, -.42], [.3, .26, .5])
o["floor"] = unary_union([box(.44, .08, .76, [0, .36, -.05]), box(.11, .08, .3, [.165, .36, .32]), box(.11, .08, .3, [-.165, .36, .32])]).buffer(-6).buffer(6)
o["floorSide"] = hull([[.22, y, z] for y in (.32, .4) for z in (-.43, .33)])
o["seat"] = ball([0, .78, -.27], [.29, .09, .46]).union(ball([0, .74, -.27], [.27, .04, .44])).buffer(14).buffer(-14)
R = shield(); o["shield"] = strip(R)
# (The side of the shield, from its front corner round to the back: what the light from the right falls on.)
o["shieldSide"] = strip([[p for p, t in zip(r, T) if math.cos(t) > .72 or (math.cos(t) > 0 and math.sin(t) < 0)] for r in R])
o["tyre"] = torus([0, A, Z], [1, 0, 0], .21, .065); o["hub"] = hull(ring([.05, A, Z], [1, 0, 0], .15)); o["cap"] = rod([.05, A, Z], [.065, A, Z], .05)
o["guard"] = strip(guard()); o["guardIn"] = strip(guard(True)).buffer(-5).buffer(5)
for n, x in (("far", -.095), ("near", .095)):
    s = 1 if x > 0 else -1
    o[n + "Tube"] = rod(at(x, .5), at(x, 1.06), .021)
    o[n + "Collar"] = rod(at(x, .765), at(x, .825), .036); o[n + "Cup"] = rod(at(x, .748), at(x, .768), .034)
    for k in range(7): o[f"{n}Coil{k}"] = coil(at(x, .612 + k * .021))
    o[n + "Seal"] = rod(at(x, .566), at(x, .598), .034)
    o[n + "Slider"] = rod(at(x, A), at(x, .575), .031); o[n + "Lug"] = rod([x - .026, A, Z], [x + .026, A, Z], .043)
    o[n + "Nut"] = rod([x + s * .024, A, Z], [x + s * .04, A, Z], .025)
o["yoke"] = box(.19, .05, .05, [0, .795, mid(.795)]); o["stem"] = rod(at(0, .79), at(0, 1.06), .034); o["neck"] = rod(at(0, .965), at(0, 1.03), .05)
o["headset"] = ball([0, 1.1, .51], [.19, .11, .15])
o["ring"] = torus([0, 1.1, .675], [0, 0, 1], .1, .012); o["lens"] = hull(ring([0, 1.1, .676], [0, 0, 1], .092))
for n, s in (("far", -1), ("near", 1)):
    x = .35 * s
    o[n + "Bar"] = rod([.1 * s, 1.1, .46], [x, 1.1, .46], .025); o[n + "Grip"] = rod([x - .075, 1.1, .46], [x + .075, 1.1, .46], .04)
    o[n + "Lever"] = rod([x * .78 - .08, 1.09, .52], [x * .78 + .08, 1.09, .52], .009)
    o[n + "Stem"] = rod([x - s * .058, 1.112, .48], [x + s * .058, 1.388, .48], .012); o[n + "Mirror"] = ball([x * 1.2, 1.39, .48], [.1, .075, .025])
o["nearGripEnd"] = hull(ring([.425, 1.1, .46], [1, 0, 0], .04))

L = ["/** The moped's parts as the backdrop's camera sees them (x, y, x, y…, in drawBike's 1024 × 840 frame).",
     " *  Made by scripts/moped-outline.py from the model's own sizes: don't edit by hand. */", "export const MOPED = {"]
for n, g in o.items():
    if g.geom_type != "Polygon": g = max(g.geoms, key=lambda q: q.area)
    P = list(g.simplify(0.3).exterior.coords)[:-1]
    L.append(f"  {n}: [" + ", ".join(f"{v:.1f}".rstrip("0").rstrip(".") for p in P for v in p) + "],")
L.append("} satisfies Record<string, number[]>;")
open(os.path.join(os.path.dirname(__file__), "../src/lib/mopedOutline.ts"), "w").write("\n".join(L) + "\n")
for n in ("rearTyre", "pipe", "cowl", "floor", "seat", "shield", "tyre", "guard", "headset", "lens", "nearMirror"): print(n, [round(v) for v in o[n].bounds])
