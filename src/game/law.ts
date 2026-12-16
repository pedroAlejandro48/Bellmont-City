// Traffic law (pure): the speed limit and red lights for anyone riding, and what each ticket costs.
import { COUNTRY_ROAD_MPH, MAIN_ROAD_CENTER, MAIN_ROAD_MPH, WORLD_HALF, MAIN_ROAD_WIDTH, MPH_TO_MPS, SIGNALLED, signalState, streetHalfWidth } from "./config";

/** Tickets are written only when this is on (off for now: the rules are kept, ready). */
export const LAW_ENABLED = false;
export const SPEED_LIMIT_MPH = 30;
/** A ticket only past this (a little grace over the limit), held for SPEEDING_HOLD seconds. */
export const SPEEDING_MPH = 37;
/** On the main roads (the avenues) the limit is 55 mph; on the country roads past the city 70. */
export const onMainRoad = (x: number, z: number) => Math.abs(Math.abs(x) - MAIN_ROAD_CENTER) < MAIN_ROAD_WIDTH / 2 || Math.abs(Math.abs(z) - MAIN_ROAD_CENTER) < MAIN_ROAD_WIDTH / 2;
export const limitAt = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF + 10 ? COUNTRY_ROAD_MPH : onMainRoad(x, z) ? MAIN_ROAD_MPH : SPEED_LIMIT_MPH;
export const SPEEDING_HOLD = 1.5;
/** At most one ticket of each kind this often (seconds). */
export const TICKET_COOLDOWN = 45;
export const FINE = { speeding: 35, redLight: 50 } as const;

/** The signalled intersection (its index in SIGNALLED) whose box (x, z) is inside, or -1. */
export function intersectionAt(x: number, z: number) {
  for (let i = 0; i < SIGNALLED.length; i++) {
    const [ix, iz] = SIGNALLED[i]!;
    if (Math.abs(x - ix) <= streetHalfWidth(ix) && Math.abs(z - iz) <= streetHalfWidth(iz)) return i;
  }
  return -1;
}

/**
 * Whether riding into intersection `i` moving (vx, vz) runs its red light. Moving along x is governed by the
 * light for x; a near-standstill (or turning slowly) never counts.
 */
export function runsRed(i: number, vx: number, vz: number, elapsed: number) {
  if (i < 0 || Math.hypot(vx, vz) < 3) return false;
  return signalState(Math.abs(vx) >= Math.abs(vz) ? "x" : "z", elapsed) === "red";
}

/** Tracks one rider over time; returns the ticket to write this step, if any. */
export type Watch = { over: number; lastSpeeding: number; lastRed: number; inside: number };
export const newWatch = (): Watch => ({ over: 0, lastSpeeding: -1e9, lastRed: -1e9, inside: -1 });
export function watchRider(w: Watch, now: number, dt: number, x: number, z: number, vx: number, vz: number, elapsed: number): { kind: "speeding" | "redLight"; mph: number } | null {
  const mph = Math.hypot(vx, vz) / MPH_TO_MPS;
  w.over = mph > limitAt(x, z) + (SPEEDING_MPH - SPEED_LIMIT_MPH) ? w.over + dt : 0;
  const i = intersectionAt(x, z), entered = i >= 0 && i !== w.inside;
  w.inside = i;
  if (entered && runsRed(i, vx, vz, elapsed) && now - w.lastRed > TICKET_COOLDOWN) { w.lastRed = now; return { kind: "redLight", mph }; }
  if (w.over >= SPEEDING_HOLD && now - w.lastSpeeding > TICKET_COOLDOWN) { w.lastSpeeding = now; w.over = 0; return { kind: "speeding", mph }; }
  return null;
}
