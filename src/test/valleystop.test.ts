import { describe, expect, it } from "vitest";
import { setTerrainSeed, landHeight, dirtRoadHeight, valleyBase, roadCenter } from "@/game/terrain";
import { dirtPath, dirtNear, DIRT_HALF } from "@/game/dirtRoad";
import { VALLEY_SITE, fromSite, siteSolids, onSite } from "@/game/circuit";

// Valleystop: the dirt road reaches its gate gently, and the place can't be seen from the main country roads.
describe("Valleystop", () => {
  for (const seed of [1, 4242]) {
    it(`road and hiding place (world ${seed})`, () => {
      setTerrainSeed(seed);
      const P = dirtPath(seed), n = P.x.length;
      // The road ends at the pad's gate and is never steep.
      const [gx, gz] = fromSite(VALLEY_SITE, 0, VALLEY_SITE.hv + 8);
      expect(Math.hypot(P.x[n - 1]! - gx, P.z[n - 1]! - gz)).toBeLessThan(1);
      for (let s = 0; s < P.length - 12; s += 10) expect(Math.abs(dirtRoadHeight(s + 10) - dirtRoadHeight(s)) / 10).toBeLessThan(0.1);
      // On the road the land is the road's height (± its bumps).
      for (let i = 20; i < n; i += 37) expect(Math.abs(landHeight(P.x[i]!, P.z[i]!) - dirtRoadHeight(P.s[i]!))).toBeLessThan(0.4);
      expect(dirtNear(seed, P.x[100]!, P.z[100]!).d).toBeLessThan(DIRT_HALF);
      // No line from the East or South country roads reaches the pad.
      const pads = [[0, 0], [300, 200], [-300, -200], [0, 330]].map(([u, v]) => fromSite(VALLEY_SITE, u!, v!));
      const py = valleyBase() + 6;
      const blocked = (x: number, z: number) => pads.every(([px, pz]) => { const ey = landHeight(x, z) + 1.6; for (let k = 1; k < 200; k++) { const f = k / 200; if (landHeight(x + (px - x) * f, z + (pz - z) * f) > ey + (py - ey) * f) return true; } return false; });
      for (let x = 1400; x < 9000; x += 400) expect(blocked(x, roadCenter("x", x))).toBe(true);
      for (let z = 700; z < 9000; z += 600) expect(blocked(roadCenter("z", z), z)).toBe(true);
    });
  }
  it("its solids stay on its pad", () => {
    for (const b of siteSolids(VALLEY_SITE)) { const [x, z] = fromSite(VALLEY_SITE, b.u, b.v); expect(onSite(VALLEY_SITE, x, z)).toBe(true); }
  });
});
