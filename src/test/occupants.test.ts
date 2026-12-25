import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { BODY_PARTS, type BodyRig } from "@/game/CharacterBody";
import { CAR_SPECS, buildCar, carSpec, fittedSpec, roofLine } from "@/game/vehicles/carModel";
import { seatedPose } from "@/game/vehicles/carMoves";
import { poseRig } from "@/game/vehicles/rigIK";
import { heightScale } from "@/game/bodyHeight";
import { bodyReady, seatKey, sizeIn } from "@/game/vehicles/TrafficOccupants";

// (No canvas drawing here: whatever is painted doesn't matter.)
vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation((() => new Proxy({}, { get: (_t, k) => (k === "canvas" ? null : () => ({ addColorStop() {} })), set: () => true })) as never);
const g = (p: THREE.Object3D, x: number, y: number) => { const o = new THREE.Group(); o.position.set(x, y, 0); p.add(o); return o; };
/** A body as CharacterBody mounts it: standing. */
function body(): BodyRig {
  const rig = Object.fromEntries(BODY_PARTS.map((p) => [p, { current: null }])) as unknown as BodyRig;
  const root = new THREE.Group(), hips = g(root, 0, 0.95), torso = g(hips, 0, 0), sh = g(torso, 0, 0.55);
  Object.assign(rig.root, { current: root }); rig.hips.current = hips; rig.torso.current = torso; rig.head.current = g(sh, 0, 0.25);
  for (const [th, shin, arm, fore, x] of [["thighL", "shinL", "armL", "foreL", 1], ["thighR", "shinR", "armR", "foreR", -1]] as const) {
    rig[th].current = g(hips, 0.065 * x, 0); rig[shin].current = g(rig[th].current!, 0, -0.46);
    rig[arm].current = g(sh, 0.18 * x, 0); rig[fore].current = g(rig[arm].current!, 0, -0.3);
  }
  return rig;
}
describe("people in traffic cars", () => {
  it("sit with their heads under the roof, in every seat of every car", () => {
    for (const { id } of CAR_SPECS) {
      const spec = fittedSpec(carSpec(id)), roof = roofLine(spec); // (as the game builds it: its roof raised to clear a seated head)
      if (spec.cb || spec.buggy) continue;
      const car = buildCar(spec);
      for (let i = 0; i < 4; i++) {
        const rig = body(), sc = heightScale(sizeIn(i)); rig.root.current!.scale.setScalar(sc); poseRig(rig, new THREE.Matrix4(), seatedPose(car, i));
        const h = rig.head.current!.getWorldPosition(new THREE.Vector3());
        // (The tallest haircut stands 10.7 cm over the head; nobody wears a hat in a car.)
        expect(h.y + (0.14 + 0.107) * sc, `${id} seat ${i}`).toBeLessThan(Math.min(roof(h.x), roof(h.x + 0.1), roof(h.x - 0.05)) + 0.001);
      }
    }
  });
  it("a new body in the same seat of the same car is seated again", () => {
    const a = body(), b = body();
    expect(seatKey(a, 3, 0, "apex")).toBe(seatKey(a, 3, 0, "apex"));
    expect(seatKey(a, 3, 0, "apex")).not.toBe(seatKey(b, 3, 0, "apex"));
    b.shinR.current = null; expect(bodyReady(a)).toBe(true); expect(bodyReady(b)).toBe(false);
  });
});
