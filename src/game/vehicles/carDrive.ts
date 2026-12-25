// Driving a car (pure): speed, steering, the turn, the suspension's tilt and bounce, and the timeline of getting in
// and out (which door, which seat, when the door swings).

import { MPH_TO_MPS, CITY_GROUND_SIZE, WORLD_HALF, RIVER_OFF, MAIN_ROAD_WIDTH, isWildernessRoad } from "../config";
import type { CarSpec } from "./carModel";
import { circuitPaved } from "../circuit";

/** The front wheels turn at most this far (45°), at walking pace; less as the car goes faster (it would spin). */
export const MAX_STEER = Math.PI / 4;
/** Above ~15 mph the lock is also kept to a gentle sideways pull (STEER_PULL m/s² on a 2.6 m wheelbase), so fast steering is soft. */
export const STEER_PULL = 11;
export const steerLimit = (speed: number, kart = false) => {
  // (A kart: short, low, light — its lock stays big much longer and it corners at KART_PULL.)
  const v = Math.abs(speed), base = MAX_STEER / (1 + v / (kart ? 16 : 6));
  return v < 1 ? base : Math.min(base, Math.atan((kart ? 1.05 : 2.6) * (kart ? KART_PULL : STEER_PULL) / (v * v)));
};
/** A kart's sideways grip in a turn (m/s²) and how fast its wheel turns (rad/s): sharp, quick steering. */
export const KART_PULL = 24, KART_STEER_RATE = 5.5;
/** Reverse top speed (m/s), braking (m/s²), rolling to a stop with nothing pressed (m/s²). */
export const CAR_REVERSE = 6, CAR_BRAKE = 22, CAR_COAST = 0.9, GRAVITY = 9.8;
/** Rolling resistance (m/s²) on a slope steeper than SLOPE_ROLLS (its sine): gravity wins and it rolls downhill. */
export const CAR_ROLL = 0.3, SLOPE_ROLLS = 0.035, CLIMB = 6;

/** The automatic's selector, top to bottom: Park, Reverse, Neutral, Drive. */
export const GEARS = ["P", "R", "N", "D"] as const;
export type Gear = 0 | 1 | 2 | 3;
export const PARK: Gear = 0, REVERSE: Gear = 1, NEUTRAL: Gear = 2, DRIVE: Gear = 3;
/** In R or D with the engine running and no pedal pressed, the car creeps at 2 mph. */
export const CREEP = 2 * MPH_TO_MPS, CREEP_PULL = 1.5;
/** Moving the selector: a step (−1 up toward P, +1 down toward D) or straight to a place. Into P only nearly stopped. */
export function shiftGear(now: Gear, want: number, speed: number): Gear {
  let g = Math.max(0, Math.min(3, Math.round(want)));
  if (g === PARK && Math.abs(speed) >= 2 && now !== PARK) g = REVERSE;
  return g as Gear;
}

/** The pedals: gas (with how far it's pushed) and the brake (with how hard). */
export type DriveInput = { gas: boolean; brake: boolean; steer: number; throttle: number };

/**
 * One step of speed in an automatic. P holds it (a firm stop). In D the gas speeds it up forward (as quick as the
 * car's 0–60, tapering off near its top speed), in R backward; with no pedal it creeps at 2 mph that way. N: the gas
 * does nothing, it rolls. The brake brakes in every gear. Without the engine it only rolls.
 * Returns the new speed and whether it's braking (for the brake lights).
 */
/**
 * How much of the engine's pull reaches the ground on a slope off the city's roads (1 = all of it): snowy,
 * loose mountainsides — from a 22% grade the tyres slip, and past ~45% nothing climbs (it slides back down).
 */
export const slopeGrip = (grade: number, climb = false) => {
  // (The off-road pickup's tyres hold on much steeper ground — full grip to 34%, nothing past 62% — but the
  // steepest faces still beat it.)
  const g = Math.abs(grade), lo = climb ? 0.34 : 0.22, hi = climb ? 0.62 : 0.45;
  return g <= lo ? 1 : g >= hi ? 0 : 1 - (g - lo) / (hi - lo);
};
/** Paved: the city and the country roads, right up to their edges — a tyre past the edge is on the dirt at once. */
export function paved(x: number, z: number, seed: number) {
  // (The city's asphalt reaches CITY_GROUND_SIZE / 2: the ring road round the city's edge is paved all across.)
  return Math.max(Math.abs(x), Math.abs(z)) <= CITY_GROUND_SIZE / 2 || isWildernessRoad(x, z, seed, MAIN_ROAD_WIDTH / 2 + 0.2) || circuitPaved(x, z);
}
/** Off the paved roads an ordinary car is slow (OFFROAD_MPH at most, OFFROAD_PULL of its pull); pickups aren't. */
export const OFFROAD_MPH = 38, OFFROAD_PULL = 0.55, OFFROAD_DRAG = 3.5;
/** Grip for the engine on a slope at (x, z): full in the city and anywhere on (or just beside) a country road —
 * the roads are paved, however they climb; only loose mountainsides off them slip (slopeGrip). */
export function offRoadGrip(x: number, z: number, grade: number, seed: number, climb = false) {
  if (paved(x, z, seed)) return 1;
  return slopeGrip(grade, climb);
}

export function carSpeed(spec: CarSpec, v: number, inp: DriveInput, engine: boolean, gear: Gear, dt: number, grade = 0, grip = 1, dirt = false, load = 1) {
  // (`load`: the share of the engine's push left to speed the car itself up — a trailer, and a car on it, take the
  // rest (trailer.ts towPull). Its brakes and top speed are unchanged.)
  // (On dirt an ordinary car tops out at OFFROAD_MPH with less pull, and anything faster is dragged down to it;
  // pickups (spec.offroad) go as fast as on the road.)
  const slow = dirt && !spec.offroad;
  const top = slow ? Math.min(spec.mph, OFFROAD_MPH) * MPH_TO_MPS : spec.mph * MPH_TO_MPS, a0 = (60 * MPH_TO_MPS) / spec.z60 * 1.15 * (slow ? OFFROAD_PULL : 1) * load;
  const BRAKE = spec.brake ?? CAR_BRAKE;
  if (slow && Math.abs(v) > top) v -= Math.sign(v) * Math.min(Math.abs(v) - top, OFFROAD_DRAG * dt);
  const toward = (x: number, target: number, rate: number) => (x < target ? Math.min(target, x + rate * dt) : Math.max(target, x - rate * dt));
  if (gear === PARK) return { v: toward(v, 0, BRAKE * 1.5), braking: false };
  // (Gravity along a slope: downhill it rolls by itself unless braked; rolling resistance holds it on gentle ones.)
  // (v0: before this frame's gravity — standing on a steep ramp one frame's pull back is more than the 5 cm/s the
  // low gear allows, so pressing the gas from a stop used to do nothing until it had rolled back.)
  const v0 = v;
  if (!inp.brake) v += -GRAVITY * grade * dt;
  const dir = !engine ? 0 : gear === DRIVE ? 1 : gear === REVERSE ? -1 : 0;
  // (Low gear: on the gas up a slope the engine also carries the slope, up to CLIMB m/s² — a steep garage ramp
  // is climbed at the car's usual pull.)
  if (dir !== 0 && inp.gas && !inp.brake && dir * v0 >= -0.05 && dir * grade > 0) v += dir * Math.min(GRAVITY * Math.abs(grade), (spec.grip ? GRAVITY : CLIMB) * load) * inp.throttle * grip * dt;
  // (On a slope only the tyres' rolling resistance holds it back, so it keeps rolling downhill.)
  const sloped = Math.abs(grade) > SLOPE_ROLLS, coast = sloped ? CAR_ROLL : CAR_COAST;
  // (The brake bites at once: even a light pull on the stick brakes at least half as hard as a full press.)
  if (inp.brake) return { v: toward(v, 0, BRAKE * (inp.gas ? 1 : Math.max(0.5, inp.throttle))), braking: true };
  if (dir === 0) return { v: toward(v, 0, engine ? coast : sloped ? CAR_ROLL : CAR_COAST * 2), braking: false };
  if (inp.gas) {
    // (Rolling the other way: the engine pulls it to a stop first.)
    if (dir * v < -0.05) return { v: toward(v, 0, CAR_BRAKE * 0.6 * grip), braking: false };
    return { v: dir > 0 ? Math.min(top, v + a0 * inp.throttle * Math.max(0.05, 1 - (v / top) ** (spec.kart ? 4 : 2)) * (dir * grade > 0 ? grip : 1) * dt) : Math.max(-CAR_REVERSE, v - a0 * 0.6 * inp.throttle * (dir * grade > 0 ? grip : 1) * dt), braking: false };
  }
  // Creeping: up to 2 mph that way (faster, it rolls down to it).
  if (dir * v < CREEP) return { v: toward(v, dir * CREEP, CREEP_PULL), braking: false };
  return { v: toward(v, dir * CREEP, coast), braking: false };
}

/** The front wheels' angle eased toward where the driver steers (and back when let go). */
/** The drawn front-wheel angle for a steering share: at speed the grip limit is small (a few degrees), so the wheels
 * are drawn turned by the share of the lock asked for, at least SHOW_LOCK — you can see them turn. */
export const SHOW_LOCK = 0.42;
export function shownSteer(steer: number, speed: number, kart = false) {
  const lim = steerLimit(speed, kart);
  return lim < 1e-4 ? 0 : (steer / lim) * Math.max(lim, SHOW_LOCK);
}

export function carSteer(steer: number, input: number, speed: number, dt: number, kart = false) {
  // Slow: as quick as ever; faster, the wheel turns more slowly (smoother) — letting go still recentres it briskly.
  // (A kart's is direct: quick at every speed.)
  const v = Math.abs(speed), soft = kart ? 1 : 1 + Math.max(0, v - 6) / 18;
  const want = input * steerLimit(speed, kart), rate = kart ? KART_STEER_RATE : input === 0 ? 2.8 : 2.3 / soft;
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

/** Body roll in a turn (radians about the car's length, + raises its −z / left side): the body leans out of the
 * turn by the sideways pull (speed² · tan(steer) / wheelbase), ROLL_PER rad per m/s², at most ROLL_MAX (~3.7°). */
export const ROLL_PER = 0.009, ROLL_MAX = 0.065;
export const cornerRoll = (speed: number, steer: number, wheelbase: number) =>
  Math.max(-ROLL_MAX, Math.min(ROLL_MAX, ROLL_PER * speed * speed * Math.tan(steer) / wheelbase));

/** A spring with damping, for the body's height, pitch and roll (a little bounce, then settled). */
export function spring(x: number, v: number, target: number, dt: number, k = 170, c = 11, vt = 0) {
  // (vt: how fast the target itself is moving — the ground rising or falling under a vehicle on a slope — so the
  // spring follows it with no lag instead of trailing above a downhill or below an uphill.)
  const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
  for (let i = 0; i < steps; i++) { v += (k * (target + vt * i * h - x) - c * (v - vt)) * h; x += v * h; }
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
  // (Out by the river there are no kerbs, only rocks: any rock under any part of the tyre lifts the wheel onto it.)
  if (on >= 2 || x > WORLD_HALF + RIVER_OFF - 400) return { h: hi, slide: 0 };
  // (Just one edge line up on it: the middle (lower) carries the wheel, rolling off toward the low side.)
  return { h: m, slide: l > m + 0.03 ? 1 : h > m + 0.03 ? -1 : 0 };
}
