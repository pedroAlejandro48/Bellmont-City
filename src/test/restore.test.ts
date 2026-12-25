import { describe, expect, it } from "vitest";
import { BLOCK, DEFAULT_SAVE, WORLD_HALF, blockCenter, blockIndex, floorHeight, streetCenter, wildernessCenter, MAIN_ROAD_WIDTH } from "@/game/config";
import { restoredSave, safeSpot } from "@/game/restore";
import { DEALS } from "@/platform/payments";

const inBlock = (x: number, z: number) => Math.abs(x - blockCenter(blockIndex(x))) <= BLOCK / 2 && Math.abs(z - blockCenter(blockIndex(z))) <= BLOCK / 2;

describe("restores", () => {
  it("a sidewalk stays where it is, on the ground", () => {
    const x = blockCenter(1) + BLOCK / 2 - 1, z = blockCenter(1);
    const [sx, sy, sz] = safeSpot(x, 30, z, 1337);
    expect([sx, sz]).toEqual([x, z]);
    expect(sy).toBe(floorHeight(x, z));
  });
  it("a street moves to the nearest sidewalk", () => {
    const x = streetCenter(1), z = blockCenter(2);
    const [sx, , sz] = safeSpot(x, 0, z, 1337);
    expect(inBlock(sx, sz)).toBe(true);
    expect(Math.hypot(sx - x, sz - z)).toBeLessThan(12);
  });
  it("a country road moves to its shoulder", () => {
    const x = WORLD_HALF + 300, c = wildernessCenter("x", x, 1337);
    const [, , sz] = safeSpot(x, 0, c, 1337);
    expect(Math.abs(sz - c)).toBeGreaterThan(MAIN_ROAD_WIDTH / 2);
  });
  it("restored saves are alive with full bars and keep everything else", () => {
    const s = restoredSave({ ...DEFAULT_SAVE, health: 0, hunger: 3, thirst: 0, energy: 10, cash: 77, life: { x: 1 }, pos: [streetCenter(0), 9, blockCenter(0)] });
    expect([s.health, s.hunger, s.thirst, s.energy]).toEqual([100, 100, 100, 100]);
    expect(s.cash).toBe(77);
    expect(s.life).toEqual({ x: 1 });
    expect(s.accident).toBeNull();
  });
  it("deals: 5 for 4 and so on, at $0.25 a restore", () => {
    expect(DEALS.map((d) => [d.restores, d.price])).toEqual([[5, 2.96], [10, 5.78], [15, 8.44], [20, 10.8]]);
    expect(DEALS.map((d) => Math.round((1 - d.price / (d.restores * 0.75)) * 100))).toEqual([21, 23, 25, 28]);
  });
});

describe("restored time", () => {
  it("keeps the day and time of day as they were", () => {
    const save = { ...DEFAULT_SAVE, worldSeed: 42, elapsed: 2400 * 5 + 777, health: 0 };
    expect(restoredSave(save).elapsed).toBe(save.elapsed);
  });
});
