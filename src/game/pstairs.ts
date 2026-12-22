// The apartment buildings' stairs down to the garage (P), pure. Everything lazy (computed on first use): this module
// sits between venueRoom, stairs and garage, which import each other.
import { GARAGE_LANES } from "./config";
import { P_Y, floorY } from "./apartments";
import { SW, TREAD, type StairPlan } from "./stairs";
import { SHAFT } from "./venueRoom";
import type { Frame } from "./restaurantRoom";

/**
 * The stairs from the lobby down to P: a switchback in the strip between the building's left wall and the left
 * lane's wall (P_X1), in front of the elevator's shaft, with two turns — so both lanes stay free. From the lobby,
 * by the elevator, the upper flight goes down toward the street on the lanes' side (a hole in the lobby's floor,
 * railed); at the half-way landing it turns back, and the lower flight comes down on the wall side — under the
 * lobby's floor, a walkway there — to P's landing in front of the shaft, whose doorway opens onto the left lane.
 * A StairPlan in a frame turned a quarter (pStairFrame): plan x = the building's z, plan z = −its x (the building's
 * full entrance frame); the lower flight (+1) is on the wall side, the upper (−1) on the lanes' side.
 */
export const P_X1 = GARAGE_LANES.laneX0 - GARAGE_LANES.wallT;
/** P's landing's depth in front of the shaft. */
export const P_LAND = 1.3;
/** The half-way landing's height: low enough to walk under the lobby's floor over it and over the lower flight. */
export const P_MID = -2.45;
const D = 14.5, WALL_IN = 0.2;
let PLAN: StairPlan | null = null;
export function pPlan(): StairPlan {
  if (PLAN) return PLAN;
  const x0 = -D + WALL_IN + SHAFT, xa = x0 + P_LAND, lobby = floorY(1);
  const low = { y: P_Y, rise: P_MID - P_Y, dir: 1 as const, n: 12, run: 11 * TREAD };
  const high = { y: P_MID, rise: lobby - P_MID, dir: -1 as const, n: 15, run: 14 * TREAD };
  const xb = xa + high.run, z0 = -P_X1, z1 = D / 2 - WALL_IN;
  return (PLAN = { x0, xa, xb, xe: xb + 1.05, z0, zm: (z0 + z1) / 2, z1, flights: [low, high], west: [P_Y, lobby], east: [{ y: P_MID, x: xa + low.run }] });
}
/** pPlan's frame for a building whose full frame is f. */
export const pStairFrame = (f: Frame): Frame => ({ ox: f.ox, oz: f.oz, c: f.s, s: -f.c, rot: f.rot - Math.PI / 2 });
/** The hole in the lobby's floor over the upper flight (the building's full frame). */
export function pHole() { const p = pPlan(); return { x0: -p.zm + SW / 2, x1: P_X1, z0: p.xa, z1: p.xb }; }
/** The lobby's rails round the hole (the building's full frame, x/z boxes): the wall between the flights' top, the
 * lane side, across its far end. */
export function pHoleRails() {
  const h = pHole(), p = pPlan();
  return [{ x0: h.x0 - SW, x1: h.x0, z0: p.xa, z1: p.xb }, { x0: P_X1 - 0.1, x1: P_X1, z0: p.xa, z1: Math.min(p.xb, GARAGE_LANES.wellZ) }, { x0: h.x0, x1: P_X1, z0: p.xb, z1: p.xb + 0.1 }];
}
