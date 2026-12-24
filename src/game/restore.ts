// Restores: a world where you died comes back as it was — everything you had, wore and carried — with health,
// hunger, thirst and energy at 100%, standing on safe ground as close as possible to where you died: a sidewalk,
// a park, a parking lot, a garage, inside a building (an apartment floor comes back as saved) are safe; a road, the
// go-kart track, the river or the air aren't.
import { BLOCK, MAIN_ROAD_WIDTH, WORLD_HALF, blockCenter, blockIndex, floorHeight, inKartSquare, type SaveData } from "./config";
import { sidewalkPoint, countryRoadOf } from "./route";
import { garageAt, garageGround } from "./garage";
import { riverX, waterAt } from "./terrain";
import { besideTrack } from "./kartRuntime";

/** A safe place to stand at, closest to (x, y, z). */
export function safeSpot(x: number, y: number, z: number, seed: number): [number, number, number] {
  // In a garage (its hall, ramp or stairs): stay, on its floor.
  if (garageAt(x, z, y)) { const g = garageGround(x, z, y); if (g !== null) return [x, g, z]; }
  if (Math.max(Math.abs(x), Math.abs(z)) <= WORLD_HALF) {
    if (inKartSquare(x, z)) {
      const off = besideTrack(x, floorHeight(x, z), z);
      if (off) return [off.x, floorHeight(off.x, off.z), off.z];
      return [x, floorHeight(x, z), z];
    }
    // Inside a block (sidewalk, park, parking lot, a building's grounds) is safe; on a street, the nearest sidewalk.
    const lx = x - blockCenter(blockIndex(x)), lz = z - blockCenter(blockIndex(z));
    if (Math.abs(lx) <= BLOCK / 2 - 0.3 && Math.abs(lz) <= BLOCK / 2 - 0.3) return [x, floorHeight(x, z), z];
    const [sx, sz] = sidewalkPoint(x, z);
    return [sx, floorHeight(sx, sz), sz];
  }
  // Out of town: off a country road onto its shoulder, then out of the river onto its nearer bank.
  let px = x, pz = z;
  const road = countryRoadOf(x, z, seed), half = MAIN_ROAD_WIDTH / 2 + 2.5;
  const across = road.axis === "x" ? z : x, off = across - road.across;
  if (Math.abs(off) < half) {
    const to = road.across + (off < 0 ? -1 : 1) * half;
    if (road.axis === "x") pz = to; else px = to;
  }
  if (waterAt(px, pz) > 0.2) {
    const dir = px >= riverX(pz) ? 1 : -1;
    for (let i = 0; i < 400 && waterAt(px, pz) > 0.05; i++) px += dir * 2;
    px += dir * 3;
  }
  return [px, floorHeight(px, pz), pz];
}

/** The save as restored: the same in every way, but alive, with full bars, standing (no accident, off any bike or
 *  bench) at a safe spot near where you died. */
export function restoredSave(save: SaveData): SaveData {
  const seed = save.worldSeed ?? 1337;
  const [x, y, z] = save.apt ? save.pos : safeSpot(save.pos[0], save.pos[1], save.pos[2], seed);
  return {
    ...save,
    health: 100, hunger: 100, thirst: 100, energy: 100,
    pos: [x, y, z],
    accident: null,
    benchSeat: null,
    ...(save.scooter ? { scooter: { ...save.scooter, riding: false } } : {}),
  };
}
