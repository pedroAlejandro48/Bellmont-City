import { describe, expect, it } from "vitest";
import { generateCity } from "../game/config";
import { venueLayout } from "../game/venueRoom";
import { mallUpperOf } from "../game/mall";
import { stairGround } from "../game/stairs";
import { floorY } from "../game/apartments";

describe("Bell Mall", () => {
  for (const seed of [1, 2, 3, 7, 42]) it(`keeps its elevator and stairs clear (seed ${seed})`, () => {
    const b = generateCity(seed, 6).buildings.find((x) => x.venue === "clothing")!;
    const L = venueLayout(b), core = L.core!, h = core.hole;
    // Nothing of the shop stands in the core (the shaft and the stairwell) or in front of the elevator's doors.
    for (const f of L.fixtures) {
      const hw = Math.abs(Math.sin(f.rot)) > 0.5 ? f.d / 2 : f.w / 2, hd = Math.abs(Math.sin(f.rot)) > 0.5 ? f.w / 2 : f.d / 2;
      const overlaps = f.x + hw > h.x0 && f.x - hw < h.x1 && f.z - hd < h.z1 + 0.25 && f.z + hd > h.z0;
      expect(overlaps, `${f.type} at ${f.x.toFixed(2)},${f.z.toFixed(2)}`).toBe(false);
    }
    // The elevator is in the middle of the back wall; the stairs reach floor 2.
    expect(Math.abs(core.cx)).toBeLessThan(1e-6);
    expect(core.minZ).toBeCloseTo(L.bounds.minZ, 6);
    const p = core.plan, top = stairGround(p, p.x0 + 0.5, (p.z0 + p.z1) / 2, floorY(2));
    expect(top).toBeCloseTo(floorY(2), 3);
    // Floor 2 is a room with the shaft and the stairwell solid.
    const up = mallUpperOf(L);
    expect(up.key).toBe(`${L.key}#2`);
    expect(up.y).toBeCloseTo(floorY(2), 6);
    expect(up.solids.length).toBeGreaterThan(6);
  });
});
