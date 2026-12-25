// The pickups' car trailer (pure): its size (blender/trailer.py has the same numbers), how it follows the ball under
// the back of the truck's bed, where its deck and ramp are ground for a car driving up, whether a car fits on the deck,
// and how much the load slows the truck.
//
// The trailer frame: origin on the ground under the middle of its single axle, x forward (toward the truck), y up,
// z right — like a car's figure frame. Its heading `yaw` is the world angle of its x axis (forward = (sin, cos)).

import type { SolidBox } from "../config";
import { carSpec, type CarSpec } from "./carModel";
import { carMass } from "./crash";

export const TRAILER = {
  /** The deck's top surface, its front and back ends (x) and half width to the rails' inner faces (z). */
  DECK: 0.52, DF: 2.9, DR: -2.7, DW: 1.12,
  /** The coupler (on the ball) ahead of the axle, and its height. */
  HX: 4.4, HY: 0.5,
  /** The ramp: length from its hinge at the deck's back edge, width. */
  RAMP: 2.0, RAMP_W: 2.1,
  /** Wheels: radius, half track; the trailer's half width over its fenders. */
  WR: 0.34, WZ: 1.27, HALF_W: 1.4,
} as const;
/** The ramp's angle (rad, + = its far end down): folded up it stands almost upright; down, its lip is on the ground. */
export const RAMP_UP = -1.5, RAMP_DOWN = Math.asin(TRAILER.DECK / TRAILER.RAMP);
/** Raising or lowering the ramp takes this long (s). */
export const RAMP_SECONDS = 1.4;
/** Bought with a pickup; the empty trailer's weight (kg); the trailer turns at most this far from the truck (rad). */
export const TRAILER_PRICE = 4900, TRAILER_MASS = 750, MAX_BEND = Math.PI / 2;

/** Only the pickups (they have a bed) can take one. */
export const towsTrailer = (model: string) => carSpec(model).cb !== undefined;
/** Where the ball sits in the truck's figure frame: just behind its back bumper, under the bed. */
export const hitchOf = (spec: CarSpec) => ({ x: -spec.L / 2 - 0.12, y: TRAILER.HY });

export type TrailerState = {
  /** The axle's middle on the ground, its height, the trailer's heading, its pitch (+ nose up) and roll. */
  x: number; z: number; y: number; yaw: number; pitch: number; roll: number;
  /** How far down the ramp is (0 up … 1 down), and which way it's going. */
  ramp: number; want: 0 | 1;
  /** The wheels' turn (rad). */
  spin: number;
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (k: number) => k * k * (3 - 2 * k);
export const rampAngle = (k: number) => RAMP_UP + (RAMP_DOWN - RAMP_UP) * smooth(Math.max(0, Math.min(1, k)));

/** A new trailer straight behind its truck (truck middle x, z, heading yaw). */
export function trailerBehind(spec: CarSpec, x: number, z: number, yaw: number, y = 0, bend = 0, ramp: 0 | 1 = 0): TrailerState {
  const h = hitchOf(spec), hx = x + Math.sin(yaw) * h.x, hz = z + Math.cos(yaw) * h.x, ty = yaw + Math.max(-MAX_BEND, Math.min(MAX_BEND, bend));
  return { x: hx - Math.sin(ty) * TRAILER.HX, z: hz - Math.cos(ty) * TRAILER.HX, y, yaw: ty, pitch: 0, roll: 0, ramp, want: ramp, spin: 0 };
}

/**
 * The trailer follows the ball (hx, hz) as a real one does: its axle can only roll along its own heading, so it's
 * dragged toward the ball's new place (a tractrix) — cutting inside a turn going forward, swinging out (and folding,
 * jackknifing) backing up. The bend is stopped at MAX_BEND either way from the truck's heading.
 * Returns how far the axle rolled (m, + forward), for the wheels.
 */
export function followHitch(t: TrailerState, hx: number, hz: number, truckYaw: number): number {
  const dx = hx - t.x, dz = hz - t.z;
  let yaw = Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : t.yaw;
  const bend = wrap(yaw - truckYaw);
  if (Math.abs(bend) > MAX_BEND) yaw = truckYaw + Math.sign(bend) * MAX_BEND;
  const nx = hx - Math.sin(yaw) * TRAILER.HX, nz = hz - Math.cos(yaw) * TRAILER.HX;
  const rolled = (nx - t.x) * Math.sin(yaw) + (nz - t.z) * Math.cos(yaw);
  t.x = nx; t.z = nz; t.yaw = yaw;
  return rolled;
}

/** A world point in the trailer's frame: [along (x), across (z, + right)]. */
export function toTrailer(t: { x: number; z: number; yaw: number }, x: number, z: number): [number, number] {
  const dx = x - t.x, dz = z - t.z, s = Math.sin(t.yaw), c = Math.cos(t.yaw);
  return [dx * s + dz * c, -dx * c + dz * s];
}
/** A trailer-frame point in the world (ignoring pitch and roll). */
export function fromTrailer(t: { x: number; z: number; yaw: number }, lx: number, lz: number): [number, number] {
  const s = Math.sin(t.yaw), c = Math.cos(t.yaw);
  return [t.x + s * lx - c * lz, t.z + c * lx + s * lz];
}
/** Height of the deck's top at lx along it (the trailer pitched about its axle). */
export const deckY = (t: TrailerState, lx: number, lz = 0) => t.y + TRAILER.DECK * Math.cos(t.pitch) + lx * Math.sin(t.pitch) - lz * Math.sin(t.roll);

/**
 * The deck and the ramp as ground: the height of the surface at a world point, or null off it. The ramp counts only
 * while it's down at least part of the way (and then by its real slope), so a car rolls up it as it's lowered.
 */
export function trailerSurface(t: TrailerState, x: number, z: number): number | null {
  const [lx, lz] = toTrailer(t, x, z);
  if (lx >= TRAILER.DR && lx <= TRAILER.DF && Math.abs(lz) <= TRAILER.DW + 0.04) return deckY(t, lx, lz);
  const a = rampAngle(t.ramp);
  if (a > 0.02 && lx < TRAILER.DR && Math.abs(lz) <= TRAILER.RAMP_W / 2) {
    const back = TRAILER.DR - lx, reach = TRAILER.RAMP * Math.cos(a);
    if (back <= reach) return deckY(t, TRAILER.DR, lz) - back * Math.tan(a);
  }
  return null;
}

/** Its footprint (deck, rails and fenders; not the tongue), for people on foot, traffic and other cars. */
export function trailerBox(t: TrailerState): SolidBox {
  const mid = (TRAILER.DF + TRAILER.DR) / 2, [x, z] = fromTrailer(t, mid, 0);
  return { x, z, hx: TRAILER.HALF_W, hz: (TRAILER.DF - TRAILER.DR) / 2, yaw: t.yaw };
}

/** Where a car stands on the deck (its middle in the trailer frame, its heading relative to the trailer's), or null. */
export function onDeck(t: TrailerState, x: number, z: number, yaw: number) {
  const [lx, lz] = toTrailer(t, x, z);
  if (lx < TRAILER.DR - 0.3 || lx > TRAILER.DF + 0.3 || Math.abs(lz) > TRAILER.DW) return null;
  return { lx, lz, ryaw: wrap(yaw - t.yaw) };
}
/**
 * Whether a car of this size, standing there, is wholly on the deck so the ramp can fold up behind it: inside the
 * rails, between the headboard and the ramp's hinge, lined up with the trailer (either way round).
 */
export function fitsDeck(at: { lx: number; lz: number; ryaw: number }, L: number, W: number) {
  const along = Math.abs(Math.cos(at.ryaw));
  if (along < Math.cos(0.3)) return false;
  return at.lx - L / 2 >= TRAILER.DR - 0.05 && at.lx + L / 2 <= TRAILER.DF + 0.15 && Math.abs(at.lz) + W / 2 <= TRAILER.DW + 0.08;
}
/**
 * A car on the deck kept inside it: the rails at its sides, the headboard ahead and — while it's up — the ramp
 * behind. Returns the corrected middle (trailer frame) and whether it was stopped along its length.
 */
export function keepOnDeck(t: TrailerState, at: { lx: number; lz: number; ryaw: number }, L: number, W: number) {
  const half = Math.abs(Math.cos(at.ryaw)) * L / 2 + Math.abs(Math.sin(at.ryaw)) * W / 2;
  const across = Math.abs(Math.sin(at.ryaw)) * L / 2 + Math.abs(Math.cos(at.ryaw)) * W / 2;
  let lx = at.lx, lz = at.lz, stop = false;
  const front = TRAILER.DF + 0.15 - half, back = TRAILER.DR - 0.05 + half;
  if (lx > front) { lx = front; stop = true; }
  if (t.ramp < 0.5 && lx < back && at.lx >= TRAILER.DR - 0.3) { lx = back; stop = true; }
  const side = Math.max(0, TRAILER.DW + 0.08 - across);
  lz = Math.max(-side, Math.min(side, lz));
  return { lx, lz, stop };
}

/**
 * How much of the truck's pull is left to speed it up (F = m·a: the engine's push shared by everything it moves) —
 * the truck's own weight over the truck, the trailer and the car on it.
 */
export function towPull(truck: string, load: string | null) {
  const s = carSpec(truck), m = carMass(s.L, s.W);
  const l = load ? carSpec(load) : null;
  return m / (m + TRAILER_MASS + (l ? carMass(l.L, l.W) : 0));
}
