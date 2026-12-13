"""Street extras for Bellmont City: the cash machine, the park bin, the parking lots' LED pole and the billboard's
frame, at the game's sizes (game frame: x right, y up, +z front). Materials `body`, `band`, `screen`, `keys`, `outer`,
`inside`, `rim`, `floor`, `kerb`, `pole`, `head`, `led`, `frame` are swapped by the game for its own."""
from props import *
from venues import G, rot, gb, cy, sp, node, col, torus

def atm():
    w, d, h = 0.7, 0.55, 1.75
    body, band = col('#c9ced3', 0.35, 0.6, name="body"), col('#1f5fbf', 0.5, name="band")
    screen, keys = col('#0a2a4a', 0.2, name="screen"), col('#2b2f33', 0.6, name="keys")
    o = [gb("cab", w, h - 0.02, d, 0, h / 2 - 0.01, 0, body, 0.02, 3),
         gb("plinth", w - 0.04, 0.06, d - 0.04, 0, 0.03, 0, keys, 0.005),
         gb("bandtop", w + 0.02, 0.2, d + 0.02, 0, h - 0.12, 0, band, 0.01),
         gb("hood", w - 0.06, 0.04, 0.16, 0, 1.55, d / 2 + 0.06, body, 0.01),
         gb("bezel", 0.5, 0.38, 0.02, 0, 1.3, d / 2 + 0.006, keys, 0.006, rx=-0.25),
         gb("screen", 0.42, 0.3, 0.004, 0, 1.3, d / 2 + 0.019, screen, 0, rx=-0.25),
         gb("shelf", w - 0.08, 0.05, 0.12, 0, 0.98, d / 2 + 0.05, body, 0.01, rx=-0.9),
         gb("keypad", 0.36, 0.2, 0.05, 0, 1.0, d / 2 + 0.04, keys, 0.008, rx=-0.9),
         gb("cardslot", 0.12, 0.025, 0.02, 0.2, 1.14, d / 2 + 0.01, keys, 0.003),
         gb("cashslot", 0.34, 0.035, 0.02, 0, 0.82, d / 2 + 0.01, keys, 0.004)]
    node("atm", o)

def park_bin():
    r, h = 0.24, 0.88
    outer = col('#1b1d1f', 0.55, 0.35, name="outer"); inside = col('#050505', 1.0, name="inside")
    rim = col('#2a2d30', 0.4, 0.5, name="rim"); floor = col('#080808', 1.0, name="floor")
    o = [cy("wall", r * 0.9, h, 0, h / 2, 0, outer, 28, r, cap=False),
         cy("inwall", r * 0.9 - 0.012, h - 0.02, 0, h / 2 + 0.01, 0, inside, 28, r - 0.012, cap=False),
         cy("binfloor", r * 0.9 - 0.01, 0.01, 0, 0.035, 0, floor, 28),
         torus("rimring", r, 0.014, rim, 32, 8, G(0, h, 0)),
         cy("foot", r * 0.9 + 0.01, 0.05, 0, 0.025, 0, rim, 28)]
    # The rim ring's middle would close the bin's mouth: cut it with an inner wall (a tube, open).
    for k, y in enumerate((0.25, 0.55)):
        o.append(cy("hoop", r * 0.9 + (r - r * 0.9) * y / h + 0.006, 0.03, 0, y, 0, rim, 28, cap=False))
    node("parkBin", o)

def lot_pole():
    H = 9.0
    kerb, pole = col('#a9a59c', 0.9, name="kerb"), col('#3a3f45', 0.35, 0.7, name="pole")
    head, led = col('#2c3035', 0.4, 0.6, name="head"), col('#f4f7ff', 0.5, name="led")
    o = [cy("base", 0.32, 0.5, 0, 0.25, 0, kerb, 14, 0.28),
         cy("mast", 0.13, H, 0, H / 2, 0, pole, 12, 0.07),
         cy("flange", 0.16, 0.06, 0, 0.53, 0, pole, 14),
         gb("arm", 0.08, 0.08, 1.1, 0, H - 0.1, 0.55, pole, 0.01)]
    for sx in (-0.55, 0.55):
        o += [gb("bracket", 0.55, 0.06, 0.06, sx / 2, H - 0.1, 1.1, pole, 0.008),
              gb("lamphead", 0.5, 0.09, 0.32, sx, H - 0.2, 1.1, head, 0.015, 3),
              gb("ledpanel", 0.44, 0.012, 0.26, sx, H - 0.25, 1.1, led)]
    node("lotPole", o)

def billboard():
    W, H = 9.0, 4.2
    frame = col('#3b3f47', 0.6, 0.5, name="frame")
    o = []
    for x in (-W / 3, W / 3):
        o += [gb("post", 0.18, 2.0, 0.18, x, 1.0, -0.3, frame, 0.01), gb("postback", 0.12, H, 0.12, x, 2 + H / 2, -0.3, frame, 0.01),
              gb("brace", 0.08, 0.08, 0.3, x, 2.6, -0.2, frame)]
    o += [gb("frame", W + 0.4, H + 0.4, 0.15, 0, 2 + H / 2, -0.08, frame, 0.02),
          gb("catwalk", W, 0.08, 0.6, 0, 2.0, 0.35, frame, 0.01),
          gb("rail", W, 0.04, 0.04, 0, 2.95, 0.63, frame)]
    for k in range(7):
        o.append(gb("railpost", 0.04, 0.95, 0.04, -W / 2 + 0.05 + k * (W - 0.1) / 6, 2.47, 0.63, frame))
    for k in range(3):
        o.append(gb("lampbar", 0.05, 0.05, 0.6, -W / 3 + k * W / 3, 2 + H + 0.32, 0.12, frame))
    node("billboardFrame", o)

def run():
    reset(); atm(); park_bin(); lot_pole(); billboard(); export("streetprops")

if __name__ == "__main__": run()
