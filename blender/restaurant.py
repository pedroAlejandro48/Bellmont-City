"""Restaurant furniture for Bellmont City in Blender (game frame, sizes as Restaurants.tsx): the dining table and chair
(each place paints them its own colours: materials `top`, `legs`, `frame`, `seat` are swapped by the game) and the
potted plants (`pot`, `soil`, `leaves` swapped)."""
from props import *
from venues import G, rot, gb, cy, sp, node

def run():
    reset()
    top = mat("top", srgb('#8f6038'), 0.6); legs = mat("legs", srgb('#2b2d33'), 0.5); frame = mat("frame", srgb('#2b2d33'), 0.5)
    seat = mat("seat", srgb('#8f6038'), 0.6); pot = mat("pot", srgb('#c46a3a'), 0.8); soil = mat("soil", srgb('#4a3526'), 0.95); leaves = mat("leaves", srgb('#3d8a4a'), 0.8)
    # table: 0.9 square top 0.74..0.78, apron, four tapered legs
    t = [gb("top", 0.9, 0.04, 0.9, 0, 0.76, 0, top, 0.008)]
    for s in (-1, 1):
        t += [gb("apron", 0.74, 0.06, 0.02, 0, 0.71, s * 0.37, legs), gb("apron", 0.02, 0.06, 0.74, s * 0.37, 0.71, 0, legs)]
    for a in (-1, 1):
        for b in (-1, 1): t.append(gb("leg", 0.05, 0.74, 0.05, a * 0.39, 0.37, b * 0.39, legs, 0.006))
    node("table", t)
    # chair: seat 0.41..0.46, legs, back posts and a curved rail
    c = [gb("seat", 0.44, 0.05, 0.44, 0, 0.435, 0, seat, 0.012, 3)]
    for a in (-1, 1):
        for b in (-1, 1): c.append(gb("leg", 0.035, 0.41, 0.035, a * 0.19, 0.205, b * 0.19, frame, 0.004))
        c.append(gb("post", 0.035, 0.5, 0.035, a * 0.19, 0.69, -0.2, frame, 0.004))
        c.append(gb("stretcher", 0.02, 0.02, 0.36, a * 0.19, 0.14, 0, frame))
    c += [gb("backrail", 0.44, 0.22, 0.035, 0, 0.83, -0.2, frame, 0.01), gb("midrail", 0.4, 0.04, 0.025, 0, 0.62, -0.2, frame)]
    node("chair", c)
    for name, bonsai in (("plant", False), ("bonsai", True)):
        h = 0.4 if bonsai else 0.6
        p = [cy("pot", 0.2, h, 0, h / 2, 0, pot, 18, r2=0.26), cy("rim", 0.265, 0.04, 0, h - 0.02, 0, pot, 18), cy("soil", 0.24, 0.02, 0, h + 0.005, 0, soil, 16)]
        p.append(cy("trunk", 0.05, 0.7 if bonsai else 0.8, 0, (0.75 if bonsai else 1.0), 0, soil, 8, r2=0.04))
        for x, y, z, r in ([[0, 1.1, 0, 0.32], [0.2, 0.95, 0.1, 0.2]] if bonsai else [[0, 1.55, 0, 0.45], [0.18, 1.3, 0.1, 0.3], [-0.16, 1.35, -0.12, 0.3]]):
            o = sp("foliage", r, x, y, z, leaves, 12, 8, (1, 0.85, 1))
            md = o.modifiers.new("d", 'DISPLACE'); tx = bpy.data.textures.new("n", 'CLOUDS'); tx.noise_scale = 0.12; md.texture = tx; md.strength = r * 0.25; apply_mods(o)
            p.append(o)
        node(name, p)
    export("restaurant")

run()
