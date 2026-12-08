import { describe, expect, it } from "vitest";
import { GARAGE, garageAt, garageGround, garages, rampY, wantsGate } from "../game/garage";
import { floorHeight, generateCity, blockCenter, APARTMENT_BLOCKS } from "../game/config";
import { toWorld } from "../game/restaurantRoom";

describe("apartment garages", () => {
  it("one per apartment building, 20 bays each, inside its block", () => {
    expect(garages()).toHaveLength(6);
    for (const g of garages()) {
      expect(g.spots).toHaveLength(20);
      for (const s of g.spots) {
        expect(s.x - GARAGE.spotW / 2).toBeGreaterThanOrEqual(g.hall.x0 - 1e-6);
        expect(s.x + GARAGE.spotW / 2).toBeLessThanOrEqual(g.hall.x1 + 1e-6);
      }
      // No two bays overlap.
      for (const a of g.spots) for (const b of g.spots) if (a !== b && Math.abs(a.z - b.z) < 1) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(GARAGE.spotW - 1e-6);
    }
  });
  it("the same buildings as the city has", () => {
    for (const [i, j] of APARTMENT_BLOCKS) {
      const b = generateCity(99, blockCenter(i), blockCenter(j), 0).buildings.find((x) => x.venue === "apartments")!;
      expect(garages().some((g) => g.b.x === b.x && g.b.z === b.z && g.b.w === b.w)).toBe(true);
    }
  });
  it("ramp runs smoothly from the portal down to the hall", () => {
    expect(rampY(0)).toBeCloseTo(GARAGE.apron, 5);
    expect(rampY(GARAGE.rampZ1)).toBeCloseTo(GARAGE.G, 5);
    let max = 0;
    for (let z = GARAGE.rampZ0; z > GARAGE.rampZ1; z -= 0.05) max = Math.max(max, (rampY(z) - rampY(z - 0.05)) / 0.05);
    expect(max).toBeLessThan(0.25);
    // Room for the tallest pickup (1.98 m) where the ramp leaves the building for the tunnel under the next one.
    expect(GARAGE.CEIL - rampY(-14.5)).toBeGreaterThan(2.2);
    const g = garages()[0]!, [x, z] = toWorld(g.frame, 5, -7);
    expect(garageGround(x, z, 3)).toBeCloseTo(rampY(-7), 5);
    const [hx, hz] = toWorld(g.frame, g.hall.x0 + 3, GARAGE.hallZ0 - 2);
    expect(garageGround(hx, hz, -2)).toBe(GARAGE.G);
    expect(garageGround(hx, hz, 0.15)).toBeNull();
    expect(garageAt(hx, hz, -2)?.part).toBe("hall");
  });
  it("the cut in the sidewalk starts at road level at the kerb and goes down to the portal", () => {
    for (const g of garages()) {
      const [x, z] = toWorld(g.frame, 5, g.kerb - 0.01), [x2, z2] = toWorld(g.frame, 5, 0.01), [x3, z3] = toWorld(g.frame, 5, g.kerb / 2);
      expect(floorHeight(x, z)).toBeCloseTo(0, 2);
      expect(floorHeight(x2, z2)).toBeCloseTo(GARAGE.apron, 2);
      expect(floorHeight(x3, z3)).toBeLessThan(0);
    }
  });
  it("no other building stands in a garage's annex", () => {
    for (const g of garages()) {
      const city = generateCity(5, g.b.x, g.b.z, 0);
      const pts = [[GARAGE.laneX1 + 0.3, -0.5], [GARAGE.laneX1 + 0.3, -14], [GARAGE.laneX1 + 0.6, -7]].map(([x, z]) => toWorld(g.frame, x!, z!));
      for (const o of city.buildings) if (o.venue !== "apartments") for (const [px, pz] of pts) expect(Math.abs(px - o.x) < o.w / 2 && Math.abs(pz - o.z) < o.d / 2).toBe(false);
    }
  });
  it("gates: in for residents stopped outside in the right lane, out for anyone stopped inside in the left lane", () => {
    const inX = (GARAGE.divX1 + GARAGE.laneX1) / 2, outX = (GARAGE.laneX0 + GARAGE.divX0) / 2;
    expect(wantsGate("in", inX, GARAGE.gateZ + 3, 0, true, false)).toBe(true);
    expect(wantsGate("in", inX, GARAGE.gateZ + 3, 0, false, false)).toBe(false);
    expect(wantsGate("in", inX, GARAGE.gateZ - 3, 0, true, false)).toBe(false);
    expect(wantsGate("in", outX, GARAGE.gateZ + 3, 0, true, false)).toBe(false);
    expect(wantsGate("out", outX, GARAGE.gateZ - 3, 0, false, false)).toBe(true);
    expect(wantsGate("out", outX, GARAGE.gateZ + 3, 0, false, false)).toBe(false);
    expect(wantsGate("out", inX, GARAGE.gateZ - 3, 0, false, false)).toBe(false);
    expect(wantsGate("in", inX, GARAGE.gateZ + 3, 5, true, false)).toBe(false);
    // Kept up while passing, down once the car is through.
    expect(wantsGate("in", inX, GARAGE.gateZ - 1, 3, true, true)).toBe(true);
    expect(wantsGate("in", inX, GARAGE.gateZ - 4, 3, true, true)).toBe(false);
    expect(wantsGate("out", outX, GARAGE.gateZ + 4, 3, false, true)).toBe(false);
  });
});
