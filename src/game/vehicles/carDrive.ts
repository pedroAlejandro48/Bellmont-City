// Driving a car (pure): speed, steering, the turn, the suspension's tilt and bounce, and the timeline of getting in
// and out (which door, which seat, when the door swings).

import { MPH_TO_MPS } from "../config";
import type { CarSpec } from "./carModel";

/** The front wheels turn at most this far (45°), at walking pace; less as the car goes faster (it would spin). */
export const MAX_STEER = Math.PI / 4;
export const steerLimit = (speed: number) => MAX_STEER / (1 + Math.abs(speed) / 6);
/** Reverse top speed (m/s), braking (m/s²), rolling to a stop with nothing pressed (m/s²). */
export const CAR_REVERSE = 6, CAR_BRAKE = 17, CAR_COAST = 0.9, GRAVITY = 9.8;
/** Rolling resistance (m/s²) on a slope steeper than SLOPE_ROLLS (its sine): gravity wins and it rolls downhill. */
export const CAR_ROLL = 0.3, SLOPE_ROLLS = 0.035, CLIMB = 6;

export type DriveInput = { forward: boolean; back: boolean; steer: number; throttle: number };

/**
 * One step of speed. Forward accelerates (as quick as the car's 0–60, tapering off near its top speed); back brakes
 * while going forward, then reverses. Without the engine, or in Park, it only slows (Park: a firm stop).
 * Returns the new speed and whether the driver is braking (for the brake lights).
 */
export function carSpeed(spec: CarSpec, v: number, inp: DriveInput, engine: boolean, park: boolean, dt: number, grade = 0) {
  const top = spec.mph * MPH_TO_MPS, a0 = (60 * MPH_TO_MPS) / spec.z60 * 1.15;
  const toward = (x: number, target: number, rate: number) => (x < target ? Math.min(target, x + rate * dt) : Math.max(target, x - rate * dt));
  let braking = false;
  if (park) return { v: toward(v, 0, CAR_BRAKE * 1.5), braking: false };
  // (Gravity along a slope: downhill it rolls by itself unless braked; rolling resistance holds it on gentle ones.)
  const brakingNow = inp.forward && inp.back || inp.forward && !inp.back && v < -0.05 || inp.back && !inp.forward && v > 0.05;
  if (!brakingNow) v += -GRAVITY * grade * dt;
  // (Low gear: on the throttle uphill the engine also carries the slope, up to CLIMB m/s² — a steep garage ramp
  // is climbed at the car's usual pull.)
  if (engine && inp.forward && !inp.back && v >= -0.05 && grade > 0) v += Math.min(GRAVITY * grade, CLIMB) * inp.throttle * dt;
  if (engine && inp.back && !inp.forward && v <= 0.05 && grade < 0) v -= Math.min(-GRAVITY * grade, CLIMB) * inp.throttle * dt;
  // (On a slope only the tyres' rolling resistance holds it back, so it keeps rolling downhill.)
  const sloped = Math.abs(grade) > SLOPE_ROLLS;
  if (!engine) return { v: toward(v, 0, sloped ? CAR_ROLL : CAR_COAST * 2), braking: false };
  if (inp.forward && !inp.back) {
    if (v < -0.05) { braking = true; v = toward(v, 0, CAR_BRAKE); }
    else v = Math.min(top, v + a0 * inp.throttle * Math.max(0.05, 1 - (v / top) ** 2) * dt);
  } else if (inp.back && !inp.forward) {
    if (v > 0.05) { braking = true; v = toward(v, 0, CAR_BRAKE * inp.throttle); }
    else v = Math.max(-CAR_REVERSE, v - a0 * 0.6 * inp.throttle * dt);
  } else if (inp.back && inp.forward) { braking = true; v = toward(v, 0, CAR_BRAKE); }
  else v = toward(v, 0, sloped ? CAR_ROLL : CAR_COAST);
  return { v, braking };
}

/** The front wheels' angle eased toward where the driver steers (and back when let go). */
export function carSteer(steer: number, input: number, speed: number, dt: number) {
  const want = input * steerLimit(speed), rate = input === 0 ? 2.6 : 1.9;
  const d = want - steer, step = rate * dt;
  return Math.abs(d) <= step ? want : steer + Math.sign(d) * step;
}

/** How far the car turns this step (bicycle model: the rear axle follows the front wheels). Left is +. */
export const carYawStep = (speed: number, steer: number, wheelbase: number, dt: number) => speed * Math.tan(steer) / wheelbase * dt;

/**
 * The tilt from speeding up and braking (radians, + = nose up), at most 3°: speeding up lifts the nose only on
 * cars quicker than acc 5; braking dips it by how hard.
 */
export function pitchFromForces(spec: CarSpec, accel: number, braking: boolean) {
  const max = 3 * Math.PI / 180;
  if (braking || accel < -0.5) return -max * Math.min(1, Math.max(0, -accel) / 8.5);
  if (accel > 0 && spec.acc > 5) return max * Math.min(1, accel / ((60 * MPH_TO_MPS) / spec.z60 * 1.15)) * Math.min(1, (spec.acc - 5) / 5);
  return 0;
}

/** A spring with damping, for the body's height, pitch and roll (a little bounce, then settled). */
export function spring(x: number, v: number, target: number, dt: number, k = 170, c = 11) {
  const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
  for (let i = 0; i < steps; i++) { v += (k * (target - x) - c * v) * h; x += v * h; }
  return { x, v };
}

/**
 * Getting in (the design page's keys, at its speed): seconds into the move at which each key is reached, and when
 * the door swings — opened by the hand 0.48–1.2 s, shut by the inside hand 3.56–4.0 s (faster than it opened).
 * Getting out plays the same backward.
 */
export const CAR_SPEED_K = 0.8;
export const IN_KEYS = [0, 0.6, 1.0, 1.5, 2.1, 2.8, 3.5, 4.1, 4.45, 5.0, 5.5].map((t) => t * CAR_SPEED_K);
export const IN_SECONDS = IN_KEYS[IN_KEYS.length - 1]!;
/** Walking up to the spot behind the door first (from where E was pressed). */
export const CAR_WALK = 0.5;
const ramp = (t: number, a: number, b: number) => { const k = t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a); return k * k * (3 - 2 * k); };
/** How open the door is (0..1) at t seconds into getting in. */
export const doorDrive = (t: number) => ramp(t, 0.6 * CAR_SPEED_K, 1.5 * CAR_SPEED_K) * (1 - ramp(t, 4.45 * CAR_SPEED_K, 5.0 * CAR_SPEED_K));

/**
 * Where a round wheel rests on uneven ground: the lowest the wheel's centre can be (returned as the height of its
 * bottom) without the tyre's circle going into the ground — sampled along the tread (a kerb ahead lifts the wheel
 * as it rolls up its edge instead of the wheel sinking into it) and across the tyre (three lines, half a tyre
 * apart). Up on something with less than half the tyre (only one edge line on it) the wheel doesn't sit on it:
 * it rests on the lower part and `slide` says which way across (−1 / +1 along (fz, −fx)) it rolls off.
 * `fx, fz`: the car's forward; `r` the wheel's radius.
 */
export function wheelGround(g: (x: number, z: number) => number, x: number, z: number, fx: number, fz: number, r: number, half = 0.1): { h: number; slide: -1 | 0 | 1 } {
  const ax = fz, az = -fx, lane = (c: number) => {
    let best = -Infinity;
    for (let i = -3; i <= 3; i++) {
      const d = (i / 3) * r * 0.85, lift = Math.sqrt(r * r - d * d) - r;
      best = Math.max(best, g(x + fx * d + ax * c, z + fz * d + az * c) + lift);
    }
    return best;
  };
  const l = lane(-half), m = lane(0), h = lane(half), hi = Math.max(l, m, h);
  const on = [l, m, h].filter((v) => v > hi - 0.03).length;
  if (on >= 2) return { h: hi, slide: 0 };
  // (Just one edge line up on it: the middle (lower) carries the wheel, rolling off toward the low side.)
  return { h: m, slide: l > m + 0.03 ? 1 : h > m + 0.03 ? -1 : 0 };
}
