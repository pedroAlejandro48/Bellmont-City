import { it, expect } from "vitest";
import { carSpeed, DRIVE } from "@/game/vehicles/carDrive";
import { CAR_SPECS } from "@/game/vehicles/carModel";
it("starts up a steep ramp", () => {
  for (const spec of CAR_SPECS) {
    let v = 0;
    for (let i = 0; i < 60; i++) v = carSpeed(spec, v, { gas: true, brake: false, throttle: 1 } as never, true, DRIVE, 1 / 60, 0.4).v;
    
    expect(v).toBeGreaterThan(1);
  }
});
