// Pickups' open beds you can jump into and ride (pure helpers). A bed is kept each frame by whatever moves its truck
// (vehicles/Car.tsx for yours and others' in a room, Traffic for traffic's) in state.carBeds; Player stands you in
// it, carries you along with it, and gives a jump out of it the truck's speed.

import type { CarBed, GameState } from "../state";
import type { SolidBox } from "../config";
import { carSpec, fittedSpec, trunkOf } from "./carModel";

/** Jumping out of a bed going at least this fast (m/s, 15 mph) throws you down: a ragdoll fall and −20 health. */
export const BED_FALL_SPEED = 15 / 2.236936;
export const BED_FALL_HURT = 20;

const bedSpecs = new Map<string, ReturnType<typeof trunkOf> | null>();
/** A model's bed (figure frame), or null if it has a boot instead. */
export function bedOf(model: string) {
  let t = bedSpecs.get(model);
  if (t === undefined) { const b = trunkOf(fittedSpec(carSpec(model))); t = b.kind === "bed" ? b : null; bedSpecs.set(model, t); }
  return t;
}

/** Keeps a truck's bed for this frame: where it is now, and its speed from where it was last frame (eased). */
export function keepBed(state: GameState, key: string, model: string, x: number, z: number, yaw: number, y: number, box: SolidBox | null, traffic?: number, vel?: [number, number]) {
  const t = bedOf(model); if (!t) return;
  const now = state.simulationTime, old = state.carBeds.get(key);
  let vx = vel?.[0] ?? 0, vz = vel?.[1] ?? 0;
  if (!vel && old && now > old.seen) {
    const dt = now - old.seen, k = Math.min(1, dt * 10);
    vx = old.vx + ((x - old.x) / dt - old.vx) * k; vz = old.vz + ((z - old.z) / dt - old.vz) * k;
    if (Math.hypot(x - old.x, z - old.z) > 6) { vx = 0; vz = 0; }
  }
  if (old && old.seen === now) return;
  const b: CarBed = { x, z, yaw, y, x0: t.x0, x1: t.x1, hw: t.hw, floor: t.floor, rim: t.rim, vx, vz, seen: now, box, ...(traffic !== undefined ? { traffic } : {}) };
  state.carBeds.set(key, b);
}

/** A world point in a bed's frame: [along the truck (forward +), across (right +)]. */
export function bedLocal(b: CarBed, x: number, z: number): [number, number] {
  const dx = x - b.x, dz = z - b.z, fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  return [dx * fx + dz * fz, -dx * fz + dz * fx];
}
export function bedWorld(b: CarBed, lx: number, lz: number): [number, number] {
  const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw);
  return [b.x + fx * lx - fz * lz, b.z + fz * lx + fx * lz];
}
/** Whether a point is over a bed's floor (shrunk by `m` from its sides; a negative `m` grows it). */
export function overBed(b: CarBed, x: number, z: number, m = 0) {
  const [lx, lz] = bedLocal(b, x, z);
  return lx < b.x0 - m && lx > b.x1 + m && Math.abs(lz) < b.hw - m;
}
/** Kept inside the bed's sides (a body of radius r). */
export function clampInBed(b: CarBed, x: number, z: number, r: number): [number, number] {
  const [lx, lz] = bedLocal(b, x, z);
  return bedWorld(b, Math.max(b.x1 + r, Math.min(b.x0 - r, lx)), Math.max(-b.hw + r, Math.min(b.hw - r, lz)));
}
/** Drops beds nobody has kept for a while (the truck went, or was drawn no more). */
export function pruneBeds(state: GameState) {
  for (const [k, b] of state.carBeds) if (state.simulationTime - b.seen > 0.3) state.carBeds.delete(k);
}
