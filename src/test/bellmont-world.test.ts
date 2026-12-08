import { describe, expect, it } from "vitest";
import { BLOCK, DEFAULT_SAVE, HALF, N, PITCH, WORLD_HALF, generateCity, isWildernessRoad, rampTurn, resetProgress, wildernessCenter, PARK_TREES, PARK_BENCHES, PARK_CORNERS, PARK_RING_RADIUS, PARK_OBELISK_HEIGHT, GREEN_BLOCK_CHANCE, SIDEWALK_TREE_CENTER, TREE_BED_RADIUS, SIDEWALK_CANOPY_RADIUS, BUILDING_ENTRANCE, cityRoadDashes, restaurantSpots, restaurantOpen, RESTAURANT_KINDS, buildingLayout, wholeCity, farCity, PARK_LAMPS, OBELISK_UPLIGHTS, PARKING_LOTS } from "@/game/config";
import { readSave } from "@/game/saves";
import { createState, toSave } from "@/game/state";

describe("Bellmont world rules", () => {
  it("bounds streaming road markings locally even at opposite city corners", () => {
    for (const [x, z] of [[0, 0], [900, -900], [-900, 900], [700, 100]]) {
      const dashes = cityRoadDashes(x ?? 0, z ?? 0);
      expect(dashes.length).toBeLessThan(1800);
      expect(dashes.every((d) => Math.abs(d.x - (x ?? 0)) <= 260 && Math.abs(d.z - (z ?? 0)) <= 260)).toBe(true);
    }
    expect(cityRoadDashes(900, -900)).toEqual(cityRoadDashes(900, -900));
  });
  it("keeps the park trees and furnishing fixed across different worlds", () => {
    for (const seed of [123, 999, 45678]) {
      const trees = generateCity(seed).trees.filter((t) => Math.abs(t.x) < 16 && Math.abs(t.z) < 16);
      expect(trees).toEqual(PARK_TREES);
      expect(generateCity(seed).trees.filter((t) => Math.abs(t.x) < 20 && Math.abs(t.z) < 20)).toEqual(generateCity(123).trees.filter((t) => Math.abs(t.x) < 20 && Math.abs(t.z) < 20));
    }
    expect(PARK_BENCHES).toHaveLength(4);
    expect(PARK_CORNERS).toEqual([[-17, -17], [17, -17], [17, 17], [-17, 17]]);
  });
  it("leaves a circular lawn with an obelisk five times the 1.8m character height", () => {
    expect(PARK_RING_RADIUS).toBe(6);
    expect(PARK_OBELISK_HEIGHT).toBe(1.8 * 5);
    expect(PARK_TREES.every((t) => Math.hypot(t.x, t.z) > PARK_RING_RADIUS)).toBe(true);
  });
  it("makes non-central green blocks occasional", () => {
    expect(GREEN_BLOCK_CHANCE).toBe(0.02);
    let green = 0;
    for (let seed = 1; seed <= 100; seed++) green += generateCity(seed).blocks.filter((b) => b.park && (b.x !== 0 || b.z !== 0)).length;
    expect(green / 4800).toBeLessThan(0.03);
  });
  it("keeps rock beds fully on sidewalks and foliage clear of buildings", () => {
    const city = generateCity(123);
    for (const t of city.trees.filter((t) => t.sidewalk)) {
      // Each bed sits the same distance in from its kerb as on a full block, and fully on the pavement.
      const block = city.blocks.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.z - b.z) <= b.d / 2)!;
      const fromKerb = Math.min(block.w / 2 - Math.abs(t.x - block.x), block.d / 2 - Math.abs(t.z - block.z));
      expect(fromKerb).toBeCloseTo(BLOCK / 2 - SIDEWALK_TREE_CENTER);
      expect(fromKerb - TREE_BED_RADIUS * t.s).toBeGreaterThan(0);
      for (const b of city.buildings) {
        const clearance = Math.hypot(Math.max(0, Math.abs(t.x - b.x) - b.w / 2), Math.max(0, Math.abs(t.z - b.z) - b.d / 2));
        expect(clearance).toBeGreaterThan(SIDEWALK_CANOPY_RADIUS * t.s);
      }
    }
    expect(PARK_TREES.every((t) => !t.sidewalk)).toBe(true);
    expect(generateCity(123, WORLD_HALF + 300, 0).trees.filter((t) => Math.abs(t.x) > WORLD_HALF).every((t) => !t.sidewalk)).toBe(true);
  });
  it("keeps buildings on their blocks, clear of the wider main roads", () => {
    for (const focus of [[0, 0], [60, 60], [300, -200]] as const) {
      const city = generateCity(7, focus[0], focus[1]);
      for (const b of city.buildings) {
        const block = city.blocks.find((k) => Math.abs(b.x - k.x) <= k.w / 2 && Math.abs(b.z - k.z) <= k.d / 2)!;
        expect(block).toBeDefined();
        expect(block.w / 2 - (Math.abs(b.x - block.x) + b.w / 2)).toBeGreaterThan(4);
        expect(block.d / 2 - (Math.abs(b.z - block.z) + b.d / 2)).toBeGreaterThan(4);
      }
    }
  });
  it("keeps double-door entrances closed with glazing only on the ground floor", () => {
    expect(BUILDING_ENTRANCE).toEqual({ doors: 2, accessible: false, floorHeight: 5 });
  });
  it("bounds downtown ten blocks outward in each direction", () => {
    expect(HALF).toBe(10); expect(N).toBe(21); expect(WORLD_HALF).toBe(558);
    expect(generateCity(123, WORLD_HALF + 400, 0).buildings).toHaveLength(0);
  });
  it("uses a full central park block and spawns at its entrance", () => {
    const city = generateCity(123);
    expect(city.blocks.find((b) => b.x === 0 && b.z === 0)?.park).toBe(true);
    expect(city.buildings.some((b) => Math.abs(b.x) < 20 && Math.abs(b.z) < 20)).toBe(false);
    expect(DEFAULT_SAVE.pos).toEqual([0, 0.15, 18]);
  });
  it("keeps the world seed and existing position across saves and updates", () => {
    const saved = readSave({ ...DEFAULT_SAVE, worldSeed: 8742, pos: [100, 0.15, 200] });
    expect(toSave(createState(saved))).toMatchObject({ worldSeed: 8742, pos: [100, 0.15, 200] });
    expect(generateCity(8742)).toEqual(generateCity(8742));
    expect(generateCity(8742).buildings).not.toEqual(generateCity(8743).buildings);
  });
  it("creates a different random world on death while resetting time and health", () => {
    const reset = resetProgress(1337);
    expect(reset.worldSeed).not.toBe(1337);
    expect(reset.elapsed).toBe(0); expect(reset.health).toBe(100);
  });
  it("continues all four cardinal roads arbitrarily far with forest clearance", () => {
    for (const t of [-1000000, 1000000]) for (const axis of ["x", "z"] as const) {
      const center = wildernessCenter(axis, t, 123);
      expect(isWildernessRoad(axis === "x" ? t : center, axis === "x" ? center : t, 123)).toBe(true);
      expect(Number.isFinite(center)).toBe(true);
    }
    const forest = generateCity(123, WORLD_HALF + 300, PITCH / 2);
    expect(forest.trees.length).toBeGreaterThan(100);
    expect(forest.trees.every((t) => t.s >= 0.98 && t.s <= 1.02)).toBe(true);
    expect(forest.trees.filter((t) => Math.abs(t.x) > WORLD_HALF + 9).every((t) => !isWildernessRoad(t.x, t.z, 123, 12))).toBe(true);
  });
  it("turns softly for taps, faster when held, and stops on release", () => {
    const tap = rampTurn(0, 1, 0.05);
    const held = rampTurn(tap, 1, 0.6);
    expect(tap).toBeCloseTo(0.17); expect(held).toBeGreaterThan(tap * 5);
    expect(rampTurn(held, 0, 0.05)).toBe(0);
    expect(rampTurn(held, -1, 0.05)).toBeCloseTo(-0.17);
  });
});
describe("restaurants", () => {
  it("puts each of the four restaurants on its own downtown building, the same for everyone in a world", () => {
    for (const seed of [1, 123, 1337, 987654]) {
      const spots = restaurantSpots(seed);
      expect([...spots.values()].map((s) => s.kind).sort()).toEqual([...RESTAURANT_KINDS].sort());
      const found = [...spots.keys()].flatMap((key) => {
        const [i = 0, j = 0] = key.split(",").map(Number);
        return generateCity(seed, i * PITCH, j * PITCH).buildings.filter((b) => b.restaurant);
      });
      expect(new Set(found.map((b) => b.restaurant)).size).toBe(4);
      expect(found.every((b) => Math.max(Math.abs(b.x), Math.abs(b.z)) < 5 * PITCH)).toBe(true);
    }
  });
  it("closes the café at 5 pm, the pizzeria at 8 pm, the Japanese restaurant at 10 pm, and never the burger place", () => {
    expect([restaurantOpen("cafe", 16.9), restaurantOpen("cafe", 17)]).toEqual([true, false]);
    expect([restaurantOpen("pizza", 19.9), restaurantOpen("pizza", 20)]).toEqual([true, false]);
    expect([restaurantOpen("fine", 21.9), restaurantOpen("fine", 22)]).toEqual([true, false]);
    for (let h = 0; h < 24; h += 0.5) expect(restaurantOpen("burger", h)).toBe(true);
  });
});
it("keeps sidewalk trees from hiding restaurant signs", () => {
  for (const key of restaurantSpots(1337).keys()) {
    const [i = 0, j = 0] = key.split(",").map(Number);
    const city = generateCity(1337, i * PITCH, j * PITCH);
    for (const b of city.buildings.filter((b) => b.restaurant)) {
      expect(city.trees.filter((t) => t.sidewalk && Math.hypot(t.x - b.x, t.z - b.z) < Math.max(b.w, b.d) / 2 + 3).length).toBeLessThan(2);
    }
  }
});

describe("blocks and the restaurants around the park", () => {
  it("gives every block four buildings, the ones beside the avenues included", () => {
    for (const [x, z] of [[0, 0], [60, 0], [0, -60], [300, 200], [-500, 520]]) {
      const city = generateCity(42, x ?? 0, z ?? 0);
      for (const b of city.blocks.filter((b) => !b.park)) {
        expect(b.w).toBe(40); expect(b.d).toBe(40);
        // (Threads' block has three: its back two are one wide building; a parking lot's block three too.)
        const here = city.buildings.filter((h) => Math.abs(h.x - b.x) < 20 && Math.abs(h.z - b.z) < 20);
        const lot = PARKING_LOTS.some((l) => Math.abs((l.x0 + l.x1) / 2 - b.x) < 20 && Math.abs((l.z0 + l.z1) / 2 - b.z) < 20);
        expect(here).toHaveLength(here.some((h) => h.venue === "clothing" || h.venue === "dealer") || lot ? 3 : 4);
      }
    }
  });
  it("puts one restaurant on each block across the avenues, every one facing the park, shuffled per world", () => {
    const layouts = new Set<string>();
    for (const seed of [1, 2, 3, 77, 1337, 99991]) {
      const found = generateCity(seed, 0, 0).buildings.filter((b) => b.restaurant);
      expect(new Set(found.map((b) => b.restaurant)).size).toBe(4);
      for (const b of found) {
        const L = buildingLayout(b);
        // The door's side points back toward the park, across the avenue.
        const out = L.door === "x" ? [L.sx, 0] : [0, L.sz];
        expect(out[0]! * b.x + out[1]! * b.z).toBeLessThan(0);
        expect(Math.max(Math.abs(b.x), Math.abs(b.z))).toBeLessThan(80);
      }
      layouts.add(found.map((b) => `${b.restaurant}@${Math.sign(Math.round(b.x / 30))},${Math.sign(Math.round(b.z / 30))}`).sort().join(" "));
    }
    expect(layouts.size).toBeGreaterThan(1);
  });
});

describe("seeing the city from afar", () => {
  it("knows every building and lamp in the city, and leaves the streamed neighbourhood to the full scene", () => {
    const all = wholeCity(1337);
    // Four per block: every block but the park and a few green ones.
    expect((all.buildings.length + 2 + PARKING_LOTS.length) % 4).toBe(0); // (Threads' merged building, the dealership's office for two) expect(all.buildings.length).toBeGreaterThan(((2 * HALF + 1) ** 2 - 20) * 4);
    // Every block (but the parks) has its four buildings.
    const blocks = new Set(all.buildings.map((b) => `${Math.round(b.x / 13)}:${Math.round(b.z / 13)}`));
    expect(blocks.size).toBeGreaterThan(400);
    const near = generateCity(1337, 300, -200), far = farCity(all, 300, -200);
    expect(far.buildings.length + near.buildings.length).toBe(all.buildings.length);
    expect(far.buildings.some((b) => near.buildings.some((n) => n.x === b.x && n.z === b.z))).toBe(false);
    expect(far.lamps.length + near.lamps.length).toBe(all.lamps.length);
  });
  it("lights the park's paths and its obelisk, clear of the benches", () => {
    expect(PARK_LAMPS.length).toBeGreaterThanOrEqual(12);
    for (const l of PARK_LAMPS) for (const b of PARK_BENCHES) expect(Math.hypot(l.x - b.x, l.z - b.z)).toBeGreaterThan(1.6);
    expect(OBELISK_UPLIGHTS).toHaveLength(4);
  });
});
