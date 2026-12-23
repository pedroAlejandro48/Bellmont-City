import { describe, expect, it } from "vitest";
import { generateCity } from "@/game/config";
import { aptKey } from "@/game/apartments";
import { LiftSystem } from "@/game/liftRiders";

// Only players use the elevators: residents arriving at a building, even with a player in its lobby, go straight
// home (never walk through the lobby or ride the car).
describe("residents and the elevator", () => {
  const b = generateCity(1337, 0, 0).buildings.find((x) => x.venue === "apartments")!;
  const key = aptKey(b);
  it("residents never show in the building", () => {
    const sys = new LiftSystem(new Map([[key, b]]));
    sys.rented = () => [5];
    const me = { b: key, floor: 1, inCar: false, inDoor: false, x: 4, z: -3 };
    for (let id = 1; id <= 6; id++) sys.bridge.arrive(id, key);
    sys.bridge.release(7, key);
    for (let i = 0; i < 300; i++) {
      sys.update(1 / 30, i / 30, null, me, []);
      expect((sys as unknown as { sim: unknown[] }).sim.length).toBe(0);
    }
  });
});
