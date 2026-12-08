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
  it("ramp runs smoothly from the sidewalk down to the hall", () => {
    expect(rampY(GARAGE.rampZ0)).toBeCloseTo(0.15, 5);
    expect(rampY(GARAGE.rampZ1)).toBeCloseTo(GARAGE.G, 5);
    let max = 0;
    for (let z = GARAGE.rampZ0; z > GARAGE.rampZ1; z -= 0.05) max = Math.max(max, (rampY(z) - rampY(z - 0.05)) / 0.05);
    expect(max).toBeLessThan(0.45);
    const g = garages()[0]!, [x, z] = toWorld(g.frame, 5, -7);
    expect(garageGround(x, z, 3)).toBeCloseTo(rampY(-7), 5);
    const [hx, hz] = toWorld(g.frame, g.hall.x0 + 3, -25);
    expect(garageGround(hx, hz, -2)).toBe(GARAGE.G);
    expect(garageGround(hx, hz, 0.15)).toBeNull();
    expect(floorHeight(hx, hz)).toBeCloseTo(0.15, 5);
    expect(garageAt(hx, hz, -2)?.part).toBe("hall");
  });
  it("driveway ramp at the kerb", () => {
    const g = garages()[0]!, [x, z] = toWorld(g.frame, 5, 0), [x2, z2] = toWorld(g.frame, 5, 6);
    expect(floorHeight(x, z)).toBeCloseTo(0.15, 3);
    expect(floorHeight(x2, z2)).toBe(0);
  });
  it("gate: residents stopped in front, anyone stopped behind", () => {
    expect(wantsGate(5, GARAGE.gateZ + 3, 0, true, false)).toBe(true);
    expect(wantsGate(5, GARAGE.gateZ + 3, 0, false, false)).toBe(false);
    expect(wantsGate(5, GARAGE.gateZ - 3, 0, false, false)).toBe(true);
    expect(wantsGate(5, GARAGE.gateZ + 3, 5, true, false)).toBe(false);
  });
});
