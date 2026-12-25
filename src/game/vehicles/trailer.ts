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
/**
 * The ramp folds in half like an accordion: its outer half is hinged RAMP_FOLD under the inner half's end and turns
 * (rad, about the trailer's cross axis like rampAngle) from straight on (down) to π, swung round underneath so it
 * hangs flat behind the inner half standing up. Both move together, so the ramp never stands taller than its half.
 */
export const RAMP_FOLD = -0.08;
export const foldAngle = (k: number) => Math.PI * (1 - smooth(Math.max(0, Math.min(1, k))));
/** The ramp in the trailer frame (x along, y up from the axle's ground, before pitch): the inner half's angle and
 * the outer half's (a + fold), the fold's hinge, and the top surface's points — the inner half's end, the outer
 * half's start and its lip. */
export function rampShape(k: number) {
  const a = rampAngle(k), f = foldAngle(k), b = a + f, half = TRAILER.RAMP / 2;
  const rot = (th: number, x: number, y: number) => [x * Math.cos(th) - y * Math.sin(th), x * Math.sin(th) + y * Math.cos(th)] as const;
  const at = (ox: number, oy: number, th: number, x: number, y: number) => { const [dx, dy] = rot(th, x, y); return [ox + dx, oy + dy] as const; };
  const mid = at(TRAILER.DR, TRAILER.DECK, a, -half, RAMP_FOLD);
  return {
    a, b, mid,
    innerEnd: at(TRAILER.DR, TRAILER.DECK, a, -half, 0),
    outerStart: at(mid[0], mid[1], b, 0, -RAMP_FOLD),
    tip: at(mid[0], mid[1], b, -half, -RAMP_FOLD),
    /** A point in either half's frame (from its hinge; the outer one's from the fold) in the trailer frame. */
    inner: (x: number, y: number) => at(TRAILER.DR, TRAILER.DECK, a, x, y),
    outer: (x: number, y: number) => at(mid[0], mid[1], b, x, y),
  };
}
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
  // (Along its two halves: the inner one from the hinge to the fold, then the outer one to the lip.)
  const r = rampShape(t.ramp);
  if (r.a > 0.02 && lx < TRAILER.DR && Math.abs(lz) <= TRAILER.RAMP_W / 2) {
    const top = deckY(t, TRAILER.DR, lz) - TRAILER.DECK * Math.cos(t.pitch), seg = (x0: number, y0: number, x1: number, y1: number) => (lx <= x0 && lx >= x1 && x0 - x1 > 1e-6 ? y0 + (y1 - y0) * (x0 - lx) / (x0 - x1) : null);
    const hy = seg(TRAILER.DR, TRAILER.DECK, r.innerEnd[0], r.innerEnd[1]) ?? seg(r.outerStart[0], r.outerStart[1], r.tip[0], r.tip[1]);
    if (hy !== null) return top + hy * Math.cos(t.pitch);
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
  // (A little slack past where keepOnDeck stops a car, so one pushed right up to the headboard or a rail still fits.)
  return at.lx - L / 2 >= TRAILER.DR - 0.07 && at.lx + L / 2 <= TRAILER.DF + 0.17 && Math.abs(at.lz) + W / 2 <= TRAILER.DW + 0.1;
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

/** The lowered (or lowering) ramp's footprint behind the deck, or null while it stands folded up. */
export function rampBox(t: TrailerState): SolidBox | null {
  const r = rampShape(t.ramp), ext = TRAILER.DR - Math.min(TRAILER.DR, r.mid[0], r.innerEnd[0], r.outerStart[0], r.tip[0]);
  if (ext < 0.25) return null;
  const [x, z] = fromTrailer(t, TRAILER.DR - ext / 2, 0);
  return { x, z, hx: TRAILER.RAMP_W / 2, hz: ext / 2, yaw: t.yaw };
}
/** A point in the trailer's lane: on its deck or its ramp (where a car driving onto it has its middle). */
export function inLane(t: TrailerState, x: number, z: number) {
  const [lx, lz] = toTrailer(t, x, z);
  return lx > TRAILER.DR - TRAILER.RAMP - 0.4 && lx < TRAILER.DF + 0.4 && Math.abs(lz) < TRAILER.DW + 0.15;
}
/**
 * The trailer's solid parts for a physics test, each a box (middle, half sizes along its length / up / across, and
 * its turn about the trailer's cross axis): the body over the deck (rails, headboard, fenders' tops) and, unless
 * it stands folded, the ramp at its angle (stopping short of its lip, which rests on the ground).
 */
export type TrailerSolid = { x: number; y: number; z: number; hl: number; hh: number; hw: number; yaw: number; tilt: number };
export function trailerSolids(t: TrailerState): TrailerSolid[] {
  const mid = (TRAILER.DF + TRAILER.DR) / 2, sp = Math.sin(t.pitch), cp = Math.cos(t.pitch);
  const [bx, bz] = fromTrailer(t, mid, 0);
  const out: TrailerSolid[] = [{ x: bx, y: t.y + 0.62 * cp + mid * sp, z: bz, hl: (TRAILER.DF - TRAILER.DR) / 2, hh: 0.3, hw: TRAILER.HALF_W, yaw: t.yaw, tilt: t.pitch }];
  // (Each half of the ramp: its plate's middle, a little in from its ends — the outer one stops short of its lip,
  // which rests on the ground.)
  const r = rampShape(t.ramp), put = (lx: number, ly: number, hl: number, ang: number) => {
    const [x, z] = fromTrailer(t, lx, 0);
    out.push({ x, y: t.y + ly * cp + lx * sp, z, hl, hh: 0.035, hw: TRAILER.RAMP_W / 2, yaw: t.yaw, tilt: t.pitch + ang });
  };
  const ci = r.inner(-0.5, -0.025), co = r.outer(-0.45, -RAMP_FOLD - 0.025);
  put(ci[0], ci[1], 0.45, r.a);
  put(co[0], co[1], 0.4, r.b);
  return out;
}
/** A trailer as others see it: "x,z,y,yaw,pitch,roll,ramp,spin,want" (CarWire [19]). */
export const trailerWire = (t: TrailerState) => [t.x, t.z, t.y, t.yaw, t.pitch, t.roll, t.ramp, t.spin % (Math.PI * 2), t.want].map((n) => Math.round(n * 1000) / 1000).join(",");
export function readTrailerWire(v: unknown): TrailerState | null {
  if (typeof v !== "string" || !v) return null;
  const n = v.split(",").map(Number);
  if (n.length < 8 || n.some((x) => !Number.isFinite(x))) return null;
  const [x, z, y, yaw, pitch, roll, ramp, spin, want] = n as [number, number, number, number, number, number, number, number, number?];
  return { x, z, y, yaw, pitch, roll, ramp, want: (want ?? (ramp > 0.5 ? 1 : 0)) >= 0.5 ? 1 : 0, spin };
}
/** Where a car carried on a trailer is: "carrier gid|lx|lz|ryaw" (CarWire [20]). */
export function readCarried(v: unknown): { gid: string; lx: number; lz: number; ryaw: number } | null {
  if (typeof v !== "string" || !v) return null;
  const [gid, ...n] = v.split("|"), [lx, lz, ryaw] = n.map(Number);
  return gid && Number.isFinite(lx) && Number.isFinite(lz) && Number.isFinite(ryaw) ? { gid, lx: lx!, lz: lz!, ryaw: ryaw! } : null;
}
