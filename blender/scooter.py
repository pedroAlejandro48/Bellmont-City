"""The Vespetta scooter (Scooter.tsx ScooterModel) in Blender, in the game's frame (x right, y up, +z forward):
node `scooter` = everything but the front wheel, node `scooterFront` = the front wheel in its steering group's frame
(origin at the axle, 0.28 up, 0.65 ahead). Materials paint/rubber/chrome/seat/light/taillight are swapped by the game."""
from props import *
from venues import G, rot, gb, cy, sp, node, col, torus

def wheel(name, M):
    o = [torus(name + "tyre", 0.21, 0.065, M['rubber'], 28, 10, G(0, 0, 0)),
         cy(name + "hub", 0.15, 0.1, 0, 0, 0, M['chrome'], 20, rz=math.pi / 2),
         cy(name + "cap", 0.05, 0.13, 0, 0, 0, M['seat'], 12, rz=math.pi / 2)]
    o[0].rotation_euler = rot(0, 0, math.pi / 2)
    return o

def run():
    reset()
    M = dict(paint=col('#27877b', 0.3, 0.45, name="paint"), rubber=col('#202622', 0.95, name="rubber"),
             chrome=col('#bac4be', 0.22, 0.85, name="chrome"), seat=mat("seat", (1, 1, 1), 0.85, image=fabric_tex(srgb('#353d39'), "vseat")),
             light=col('#fff0cb', 0.3, name="light"), tail=col('#b93429', 0.4, name="taillight"))
    o = []
    rw = wheel("rw", M)
    for p in rw: p.location = (p.location[0], p.location[1] + 0.65, p.location[2] + 0.28)
    o += rw
    # rear body: a rounded shell over the engine, the side cowl, the floorboard and the leg shield
    o.append(sp("cowl", 1, 0, 0.47, -0.42, M['paint'], 28, 16, (0.3, 0.26, 0.5)))
    o.append(sp("cowlside", 1, 0.06, 0.42, -0.5, M['paint'], 20, 12, (0.26, 0.2, 0.36)))
    o.append(gb("floorboard", 0.44, 0.08, 0.9, 0, 0.36, 0.02, M['paint'], 0.03, 3))
    o.append(gb("mat", 0.36, 0.012, 0.6, 0, 0.405, 0.05, M['rubber'], 0.004))
    o.append(sp("legshield", 1, 0, 0.73, 0.42, M['paint'], 28, 16, (0.29, 0.48, 0.1)))
    o[-1].rotation_euler = rot(-0.18, 0, 0)
    o.append(gb("mudguard", 0.16, 0.05, 0.36, 0, 0.53, 0.64, M['paint'], 0.02, rx=0.25))
    o.append(sp("seatpad", 1, 0, 0.78, -0.27, M['seat'], 24, 12, (0.29, 0.09, 0.46)))
    o.append(sp("seatbase", 1, 0, 0.74, -0.27, M['rubber'], 24, 8, (0.27, 0.04, 0.44)))
    o0 = len(o)  # from here on: the steering parts (fork, mudguard, headset, lamp, bar, grips, mirrors, levers)
    o.insert(o0, o.pop([p.name for p in o].index("mudguard")))
    for x in (-0.1, 0.1):
        o.append(cy("forkleg", 0.025, 0.67, x, 0.59, 0.64, M['chrome'], 10, rx=-0.18))
    # headset with the round lamp, the bar, grips, mirrors
    o.append(sp("headset", 1, 0, 1.1, 0.51, M['paint'], 20, 12, (0.19, 0.11, 0.15)))
    o.append(cy("lamp", 0.095, 0.03, 0, 1.1, 0.66, M['light'], 24, rx=math.pi / 2))
    o.append(torus("lampring", 0.1, 0.012, M['chrome'], 24, 6, G(0, 1.1, 0.675))); o[-1].rotation_euler = rot(math.pi / 2, 0, 0)
    o.append(cy("bar", 0.025, 0.8, 0, 1.1, 0.46, M['chrome'], 12, rz=math.pi / 2))
    for x in (-0.35, 0.35):
        o.append(cy("grip", 0.04, 0.15, x, 1.1, 0.46, M['rubber'], 12, rz=math.pi / 2))
        o.append(cy("mirrorstem", 0.012, 0.3, x, 1.25, 0.48, M['chrome'], 8, rz=-0.4 if x > 0 else 0.4))
        o.append(sp("mirror", 1, x * 1.2, 1.39, 0.48, M['chrome'], 16, 8, (0.1, 0.075, 0.025)))
        o.append(cy("lever", 0.008, 0.16, x * 0.78, 1.09, 0.52, M['chrome'], 6, rz=math.pi / 2))
    steer = o[o0 - 1:]; o = o[:o0 - 1]
    o.append(cy("exhaust", 0.06, 0.65, 0.22, 0.3, -0.48, M['chrome'], 16, rx=math.pi / 2))
    o.append(cy("exhausttip", 0.045, 0.05, 0.22, 0.3, -0.82, M['rubber'], 14, rx=math.pi / 2))
    o.append(gb("taillamp", 0.19, 0.08, 0.025, 0, 0.6, -0.85, M['tail'], 0.01))
    o.append(gb("plate", 0.16, 0.1, 0.01, 0, 0.48, -0.86, col('#f2f0e6', 0.4, name="plate"), 0.004))
    o.append(gb("stand", 0.3, 0.03, 0.05, 0, 0.12, -0.2, M['chrome'], 0.01))
    node("scooter", o)
    # the steering parts go in the front wheel's frame (its axle 0.28 up, 0.65 ahead), so they turn with it
    for p in steer: p.location = (p.location[0], p.location[1] + 0.65, p.location[2] - 0.28)
    node("scooterFront", wheel("fw", M) + steer)
    export("scooter")

if __name__ == "__main__": run()
