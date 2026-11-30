import { describe, expect, it } from "vitest";
import { aimBox, aimRay, rayBox } from "@/game/aim";

const look = (o: [number, number, number], at: [number, number, number]) => { aimRay.o.set(...o); aimRay.d.set(at[0] - o[0], at[1] - o[1], at[2] - o[2]).normalize(); };

describe("first-person aiming at a thing's whole shape", () => {
  const box = aimBox(0, 0, 2, 1.0, 2.0, 0.2); // a door 2 m ahead: 1 m wide, 2 m tall
  it("any part of it counts, corner to corner", () => {
    for (const p of [[0, 1, 2], [0.48, 0.02, 2], [-0.48, 1.98, 2], [0.4, 1.9, 2]] as [number, number, number][]) { look([0, 1.6, 0], p); expect(rayBox(box)).not.toBeNull(); }
  });
  it("just past its edge doesn't", () => {
    for (const p of [[0.56, 1, 2], [0, 2.08, 2], [-0.6, 0.5, 2]] as [number, number, number][]) { look([0, 1.6, 0], p); expect(rayBox(box)).toBeNull(); }
  });
  it("a small thing: the sign above it isn't part of it", () => {
    const cup = aimBox(0, 0.9, 1.2, 0.1, 0.15, 0.1);
    look([0, 1.6, 0], [0, 0.98, 1.2]); expect(rayBox(cup)).not.toBeNull();
    look([0, 1.6, 0], [0, 1.2, 1.2]); expect(rayBox(cup)).toBeNull(); // where its sign sits
  });
  it("turned boxes", () => {
    const b = aimBox(0, 0, 2, 2.0, 1.0, 0.1, Math.PI / 2); // turned a quarter: long along z
    look([0, 0.5, 0], [0, 0.5, 2.9]); expect(rayBox(b)).not.toBeNull();
    look([0, 0.5, 0], [0.5, 0.5, 2]); expect(rayBox(b)).toBeNull();
  });
  it("out of reach doesn't count", () => { look([0, 1, -10], [0, 1, 2]); expect(rayBox(box)).toBeNull(); });
});
