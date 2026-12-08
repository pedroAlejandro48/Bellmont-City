import { describe, expect, it } from "vitest";
import { CREEP, DRIVE, NEUTRAL, PARK, REVERSE, carSpeed, shiftGear } from "../game/vehicles/carDrive";
import { carSpec } from "../game/vehicles/carModel";

const spec = carSpec("metro"), none = { gas: false, brake: false, steer: 0, throttle: 1 };
const run = (gear: 0 | 1 | 2 | 3, inp = none, secs = 6, v0 = 0, engine = true) => { let v = v0; for (let t = 0; t < secs; t += 1 / 60) v = carSpeed(spec, v, inp, engine, gear, 1 / 60).v; return v; };

describe("the automatic", () => {
  it("creeps at 2 mph in D and R, not in N or P", () => {
    expect(run(DRIVE)).toBeCloseTo(CREEP, 2);
    expect(run(REVERSE)).toBeCloseTo(-CREEP, 2);
    expect(run(NEUTRAL)).toBe(0);
    expect(run(PARK)).toBe(0);
    expect(run(DRIVE, none, 6, 0, false)).toBe(0);
  });
  it("the gas drives the gear's way; N ignores it; the brake stops", () => {
    const gas = { ...none, gas: true };
    expect(run(DRIVE, gas, 3)).toBeGreaterThan(5);
    expect(run(REVERSE, gas, 3)).toBeLessThan(-3);
    expect(run(NEUTRAL, gas, 3)).toBe(0);
    expect(run(DRIVE, { ...none, brake: true }, 2, 10)).toBe(0);
  });
  it("shifts a place at a time, into P only nearly stopped", () => {
    expect(shiftGear(DRIVE, DRIVE - 1, 0)).toBe(NEUTRAL);
    expect(shiftGear(PARK, PARK - 1, 0)).toBe(PARK);
    expect(shiftGear(DRIVE, PARK, 10)).toBe(REVERSE);
    expect(shiftGear(NEUTRAL, PARK, 0.5)).toBe(PARK);
  });
});
