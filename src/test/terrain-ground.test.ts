import { describe, expect, it } from "vitest";
import { BRIDGE_PAST, BRIDGE_X, MAIN_ROAD_CENTER, RIVER_W, countryLamps, floorHeight } from "../game/config";
import { DECK_UNDER, GRID, gridHeight, landHeight, landTri, riverX, roadHeight, setTerrainSeed, WATER_Y } from "../game/terrain";

describe("countryside ground", () => {
  it("has no cliff where the bridge meets the land (embankments)", () => {
    setTerrainSeed(4242);
    const half = RIVER_W / 2 + BRIDGE_PAST;
    for (const end of [BRIDGE_X - half, BRIDGE_X + half]) for (const dz of [0, 6, 14, 24]) {
      let prev = landHeight(end - 30, MAIN_ROAD_CENTER + dz);
      for (let x = end - 30; x <= end + 30; x += 1) {
        const h = landHeight(x, MAIN_ROAD_CENTER + dz);
        // (Right under the deck's end the land steps down DECK_UNDER, inside the abutment; elsewhere no cliff.)
        expect(Math.abs(h - prev)).toBeLessThan(Math.abs(x - end) < 1.01 ? DECK_UNDER + 0.7 : 1.2);
        prev = h;
      }
    }
    // Under the deck the land never comes up into it.
    for (let x = BRIDGE_X - half + 1; x < BRIDGE_X + half; x += 3) expect(landHeight(x, MAIN_ROAD_CENTER)).toBeLessThan(roadHeight("x", x) - 1.5);
  });
  it("comes down to the river smoothly (no step at the waterline)", () => {
    setTerrainSeed(4242);
    for (const z of [-3000, -800, 900, 2600]) {
      const rx = riverX(z);
      let prev = landHeight(rx - RIVER_W / 2 - 80, z);
      for (let x = rx - RIVER_W / 2 - 80; x < rx - RIVER_W / 2 + 80; x += 0.5) {
        const h = landHeight(x, z);
        expect(Math.abs(h - prev)).toBeLessThan(0.35);
        prev = h;
      }
      expect(landHeight(rx, z)).toBeLessThan(WATER_Y);
    }
  });
  it("stands everyone on the drawn triangles", () => {
    setTerrainSeed(4242);
    for (const [x, z] of [[1400, 300], [2210, -480], [-1300, 777]] as const) {
      const i = Math.round(x / GRID), j = Math.round(z / GRID);
      expect(landTri(i * GRID, j * GRID)).toBeCloseTo(gridHeight(i, j), 5);
      const mid = (gridHeight(i + 1, j) + gridHeight(i, j + 1)) / 2;
      expect(landTri(i * GRID + GRID / 2, j * GRID + GRID / 2)).toBeCloseTo(mid, 5);
    }
  });
  it("puts country lamps on the ground of the world they're in", () => {
    setTerrainSeed(17);
    const a = countryLamps(99);
    setTerrainSeed(99);
    const b = countryLamps(99);
    expect(b).not.toBe(a);
    for (const l of b) expect(Math.abs((l.y ?? 0) - floorHeight(l.x, l.z))).toBeLessThan(1e-6);
  });
});
