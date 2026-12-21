import { expect, test } from "vitest";
import { BRIDGE_X } from "../game/config";
import { groundUnder, landTri, rocksInCell, rockTop, ROCK_CELL, setTerrainSeed } from "../game/terrain";

test("river rocks lift the ground exactly where they're drawn, every size", () => {
  setTerrainSeed(12345);
  const cx = Math.floor(BRIDGE_X / ROCK_CELL);
  let found = 0, small = 0, big = 0;
  for (let gz = -60; gz < 60; gz++) for (const r of rocksInCell(cx, gz)) {
    found++;
    // (The rock's top vertex: the ground there is the rock's top, up from the riverbed.)
    let ti = 0; for (let i = 1; i < r.tris.length; i += 3) if (r.tris[i]! > r.tris[ti * 3 + 1]!) ti = (i - 1) / 3;
    const tx = r.tris[ti * 3]!, tz = r.tris[ti * 3 + 2]!;
    const g = groundUnder(tx, tz);
    expect(g).toBeGreaterThan(landTri(tx, tz));
    expect(rockTop(tx, tz)).toBeGreaterThan(r.top - 1e-3); // (another rock may lie over it)
    // Different rocks, different heights.
    if (r.top - landTri(r.x, r.z) < 0.2) small++; else big++;
  }
  expect(found).toBeGreaterThan(20);
  expect(small).toBeGreaterThan(0); expect(big).toBeGreaterThan(0);
});
