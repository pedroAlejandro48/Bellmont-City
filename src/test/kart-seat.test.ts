import { expect, it } from "vitest";
import { stepKartRace } from "@/game/kartRuntime";
import { createState } from "@/game/state";
import { DEFAULT_SAVE } from "@/game/config";
import { KART_CLUB } from "@/game/karting";
import type { CarRun } from "@/game/state";
import * as THREE from "three";

// Without a kart of your own the race lends you one, added to your cars the moment you're put in it: it has to have
// you in its seat, or you'd stand beside it and couldn't drive.
it("seats you in the club kart you're lent", () => {
  const s = createState({ ...DEFAULT_SAVE });
  s.pos.set(KART_CLUB.cx, KART_CLUB.base, KART_CLUB.cz + 36);
  s.life.kart.booked = [{ id: "1:0", ev: "" }];
  s.elapsed = 400;
  for (let i = 0; i < 120; i++) {
    s.elapsed += 1 / 60; s.simulationTime += 1 / 60;
    stepKartRace(s, 1 / 60);
    // (As vehicles/Car.tsx does each frame: a car newly in the list gets its running state, nobody in it.)
    while (s.cars.length < s.life.cars.length) s.cars.push({ pos: new THREE.Vector3(), yaw: 0, speed: 0, gear: 0, seat: null, act: null, susp: {} } as unknown as CarRun);
  }
  const run = s.kartRace!;
  expect(run.car).not.toBeNull();
  expect(s.inAuto).toBe(run.car);
  expect(s.cars[run.car!]!.seat).toBe(0);
});
