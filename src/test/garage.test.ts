import { describe, expect, it } from "vitest";
import { GARAGE, garageAt, garageGround, garages, rampY, wantsGate } from "../game/garage";
import { LOBBY_DOOR_X, SIDEWALK_H, floorHeight, generateCity, blockCenter, APARTMENT_BLOCKS } from "../game/config";
import { LEAF, toWorld } from "../game/restaurantRoom";
import { venueLayout } from "../game/venueRoom";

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
    expect(max).toBeLessThan(0.45);
    // Room for the tallest pickup (1.98 m) where the ramp goes under the lobby's floor, and on under the stairs.
    expect(GARAGE.CEIL - rampY(GARAGE.wellZ)).toBeGreaterThan(2.5);
    expect(rampY(-11.9)).toBeCloseTo(GARAGE.G, 5);
    const g = garages()[0]!, [x, z] = toWorld(g.frame, 5, -3);
    expect(garageGround(x, z, 3)).toBeCloseTo(rampY(-3), 5);
    // Over the tunnel, the lobby's floor is the lobby's, not the ramp under it.
    const [lx, lz] = toWorld(g.frame, 3, -9);
    expect(garageGround(lx, lz, 0.15)).toBeNull();
    expect(garageGround(lx, lz, -3.5)).toBeCloseTo(rampY(-9), 5);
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
  it("two wide lanes to the building's edge, the lobby's door beside them", () => {
    expect(GARAGE.divX0 - GARAGE.laneX0).toBeGreaterThan(5.5);
    expect(GARAGE.laneX1 - GARAGE.divX1).toBeGreaterThan(5.5);
    expect(GARAGE.laneX1 + GARAGE.wallT).toBeCloseTo(7.25, 5);
    // The door (two leaves and their frame) fits in the strip between the building's wall and the lanes' wall.
    expect(GARAGE.laneX0 - GARAGE.wallT - (-7.25 + 0.2)).toBeGreaterThanOrEqual(2 * LEAF + 0.16);
    for (const g of garages()) {
      const L = venueLayout(g.b), full = venueLayout(g.b, true);
      // The lobby's shaft and stairs stand where the floors above have them.
      const [ax, az] = toWorld(L.frame, L.bounds.minX, L.bounds.minZ), [bx, bz] = toWorld(full.frame, full.bounds.minX, full.bounds.minZ);
      expect(Math.hypot(ax - bx, az - bz)).toBeLessThan(1e-6);
      // The door's in the strip, and the well's edge is the lanes' wall.
      const [dx, dz] = toWorld(L.frame, 0, 0), [ex, ez] = toWorld(g.frame, LOBBY_DOOR_X, 0);
      expect(Math.hypot(dx - ex, dz - ez)).toBeLessThan(1e-6);
      const [wx, wz] = toWorld(L.frame, L.well!.x0, 0), [vx, vz] = toWorld(g.frame, GARAGE.laneX0 - GARAGE.wallT, 0);
      expect(Math.hypot(wx - vx, wz - vz)).toBeLessThan(1e-6);
    }
  });
  it("gates: in for residents stopped outside in the right lane, out for anyone stopped inside in the left lane", () => {
    const inX = (GARAGE.divX1 + GARAGE.laneX1) / 2, outX = (GARAGE.laneX0 + GARAGE.divX0) / 2;
    expect(wantsGate("in", inX, GARAGE.gateZ + 3, 0, true, false)).toBe(true);
    expect(wantsGate("in", inX, GARAGE.gateZ + 3, 0, false, false)).toBe(false);
    expect(wantsGate("in", inX, GARAGE.gateZ - 3, 0, true, false)).toBe(false);
    expect(wantsGate("in", outX, GARAGE.gateZ + 3, 0, true, false)).toBe(false);
    expect(wantsGate("out", outX, GARAGE.outGateZ - 3, 0, false, false)).toBe(true);
    expect(wantsGate("out", outX, GARAGE.outGateZ + 3, 0, false, false)).toBe(false);
    expect(wantsGate("out", inX, GARAGE.outGateZ - 3, 0, false, false)).toBe(false);
    expect(wantsGate("in", inX, GARAGE.gateZ + 3, 5, true, false)).toBe(false);
    // Kept up while passing, down once the car is through.
    expect(wantsGate("in", inX, GARAGE.gateZ - 1, 3, true, true)).toBe(true);
    expect(wantsGate("in", inX, GARAGE.gateZ - 4, 3, true, true)).toBe(false);
    expect(wantsGate("out", outX, GARAGE.outGateZ + 4, 3, false, true)).toBe(false);
  });
});
