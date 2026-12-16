import { describe, expect, it } from "vitest";
import { carMass, crash } from "../game/vehicles/crash";
import { bikeCrashDamage, carCrashDamage } from "../game/config";

describe("vehicle crashes", () => {
  const car = (x: number, vx: number, m = carMass(4.3, 1.8)) => ({ m, L: 4.3, W: 1.8, x, z: 0, vx, vz: 0 });
  it("a truck pushes a small car on; a small car barely moves a truck", () => {
    const r = crash({ ...car(0, 20), m: 19000 }, car(5, 0))!;
    expect(r.dv2[0]).toBeGreaterThan(15);
    expect(Math.abs(r.dv1[0])).toBeLessThan(3);
    const s = crash(car(0, 20), { ...car(5, 0), m: 19000 })!;
    expect(s.dv2[0]).toBeLessThan(3);
    expect(s.dv1[0]).toBeLessThan(-15);
  });
  it("moving apart is no crash; an off-centre knock spins", () => {
    expect(crash(car(0, 0), car(5, 5))).toBeNull();
    const r = crash(car(0, 10), { ...car(4, 0), z: 1.2 })!;
    expect(Math.abs(r.spin2)).toBeGreaterThan(0.05);
  });
  it("damage by speed", () => {
    expect(carCrashDamage(25)).toBe(0);
    expect(carCrashDamage(70)).toBe(100);
    expect(carCrashDamage(47.5)).toBeCloseTo(50);
    expect(bikeCrashDamage(30)).toBe(bikeCrashDamage(40));
    expect(bikeCrashDamage(70)).toBe(100);
  });
});
