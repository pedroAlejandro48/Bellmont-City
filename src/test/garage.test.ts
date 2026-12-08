import { describe, expect, it } from "vitest";
import { GARAGE, garageAt, garageGround, garages, rampY, wantsGate } from "../game/garage";
import { SIDEWALK_H, floorHeight, generateCity, blockCenter, APARTMENT_BLOCKS } from "../game/config";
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
    expect(rampY(GARAGE.rampZ0)).toBeCloseTo(GARAGE.apron, 5);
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
  it("the ramp starts down from the road at the kerb, straight through the sidewalk", () => {
    for (const g of garages()) {
      expect(g.kerb).toBeCloseTo(GARAGE.rampZ0, 5);
      const at = (lx: number, lz: number) => { const [x, z] = toWorld(g.frame, lx, lz); return floorHeight(x, z); };
      expect(at(5, g.kerb - 0.001)).toBeCloseTo(0, 2);
      expect(at(5, g.kerb + 0.3)).toBeCloseTo(0, 5);
      // Going in, it only ever goes down.
      let last = at(5, g.kerb - 0.001);
      for (let z = g.kerb - 0.001; z >= 0; z -= 0.25) { const y = at(5, z); expect(y).toBeLessThanOrEqual(last + 1e-9); last = y; }
      expect(at(5, 0.01)).toBeLessThan(-0.3);
      // Beside the cut, the sidewalk is level.
      expect(at(GARAGE.laneX0 - GARAGE.wallT - 0.3, 2)).toBeCloseTo(SIDEWALK_H, 5);
    }
  });
  it("the lanes keep the lobby's stairwell and elevator as they were", () => {
    const stairWall = 1.64;
    expect(GARAGE.laneX0 - GARAGE.wallT).toBeGreaterThanOrEqual(stairWall);
    expect(GARAGE.laneX1 + GARAGE.wallT).toBeCloseTo(7.25, 5);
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
