import { expect, test } from "vitest";
import { wheelGround } from "../game/vehicles/carDrive";
import { LOT, PARKING_LOTS, SIDEWALK_H, floorHeight } from "../game/config";

const kerb = (x: number) => (x > 0 ? 0.15 : 0);
test("a round wheel rolls up onto a kerb instead of sinking into it", () => {
  // Well before the edge: on the road. Touching the edge: lifted already. Its middle over it: up on it.
  expect(wheelGround((x) => kerb(x), -0.5, 0, 1, 0, 0.33).h).toBe(0);
  const touching = wheelGround((x) => kerb(x), -0.12, 0, 1, 0, 0.33).h;
  expect(touching).toBeGreaterThan(0.03);
  expect(touching).toBeLessThan(0.15);
  expect(wheelGround((x) => kerb(x), 0.05, 0, 1, 0, 0.33).h).toBeCloseTo(0.15);
});
test("less than half a tyre on an edge rolls off it; half or more stays up", () => {
  const side = (_x: number, z: number) => (z > 0 ? 0.15 : 0);
  const off = wheelGround(side, 0, -0.05, 1, 0, 0.33);
  expect(off.h).toBe(0);
  expect(off.slide).not.toBe(0);
  // (The slide is across (fz, −fx) = (0, −1): toward −z, the low side.)
  expect(off.slide).toBe(1);
  const on = wheelGround(side, 0, 0.05, 1, 0, 0.33);
  expect(on.h).toBeCloseTo(0.15);
  expect(on.slide).toBe(0);
});
test("a lot has five bays a row, and its wheel stops and kerbs are solid", () => {
  const l = PARKING_LOTS[0]!;
  expect(LOT.spots).toBe(5);
  expect(l.spots.length).toBe(10);
  const stop = l.bumps.find((b) => b.kind === "stop")!, kerbBox = l.bumps.find((b) => b.kind === "kerb")!;
  expect(floorHeight((stop.x0 + stop.x1) / 2, (stop.z0 + stop.z1) / 2)).toBeCloseTo(SIDEWALK_H + 0.12);
  expect(floorHeight((kerbBox.x0 + kerbBox.x1) / 2, (kerbBox.z0 + kerbBox.z1) / 2)).toBeCloseTo(SIDEWALK_H + 0.12);
  expect(floorHeight(l.spots[0]!.x, l.spots[0]!.z)).toBeCloseTo(SIDEWALK_H);
});
