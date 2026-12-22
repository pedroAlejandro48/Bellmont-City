// Drifting (pure): the sports cars and the buggy can break their rear tyres loose. A tap of the brake while steering
// at speed starts it: the rear wheels lock for a moment, lose grip and the back swings out, so the car points one way
// and slides another. The drift is its slip angle `beta` — how far the body is turned from the way it's going.
//  - The steering turns the body: left turns it left, right turns it right, whichever way it's sliding. Steering into
//    the drift rotates it further (held on, it spins right round); steering against it (counter-steering) brings it
//    back toward straight, quicker — a tap holds the angle, held too long it swings through straight into a drift
//    the other way, and held on from there it spins that way.
//  - The tyres' grip bends the path toward where the body points (the slide carves round), and scrubs speed off by
//    how sideways it is; the gas pushes it on along the body, so it goes forward sideways.
//  - Let go and it holds most of its angle for DRIFT_HOLD seconds (straightening gently), then straightens itself
//    more quickly as the grip returns. Steering into it again keeps it gliding (the hold starts again).

/** Slip angle (rad, + the body turned left of the way it goes), the way it's going (world yaw), its speed (m/s),
 * how long the rear stays loose (until), and when it started. */
export type Drift = { beta: number; dir: number; v: number; until: number; at: number; w?: number; s?: number };
const D = Math.PI / 180;
export type DriftInput = { gas: boolean; brake: boolean; throttle: number; steer: number };
/** `loose`: a sports car sliding on dirt — harder to hold (see LOOSE). */
export type DriftCar = { pull: number; top: number; brake: number; loose?: boolean };
/** On dirt a sports car's slide is hard to hold: the steering does only this share and answers slower, the tail keeps
 * swinging out by itself (OVERSTEER rad/s, more on the gas) and the slide wanders (WANDER rad/s, an uneven wobble). */
export const LOOSE = 0.5, OVERSTEER = 9 * D, WANDER = 14 * D;

/** Slowest a drift starts (m/s, ~18 mph); how long it holds by itself (s). */
export const DRIFT_MIN = 8, DRIFT_HOLD = 3;
/** Steering into the drift keeps it loose at least this long from then (s). */
export const DRIFT_KEEP = 1.5;
/** How fast the steering turns the body in a slide (rad/s): into it, against it (quicker). */
export const INTO = 34 * D, AGAINST = 68 * D;
/** The steering eases in and out of a slide at this rate (share of full lock per second), so it's never a jerk. */
export const STEER_EASE = 2.6;
/** Straightening by itself (rad/s): gently while it holds, quicker once the grip is back. */
export const HOLD_EASE = 4 * D, GRIP_EASE = 26 * D;
/** It's over once it's this straight after the hold. */
export const STRAIGHT = 1.5 * D;
/** The kick that starts it: the back swings out this far over KICK_TIME, easing in and out (smoothstep). */
export const KICK = 30 * D, KICK_TIME = 0.75;
/** On the gas, the rear wheels drive the car along where its body points: the path turns toward it (and the slide
 * straightens by as much, the body keeping its heading) with GAS_PUSH × the car's pull. */
export const GAS_PUSH = 5.5;

/** Past this slip angle it's a spin; how strongly the grip carves the path round and scrubs the speed. */
export const SPIN = 105 * D, CARVE = 1.5, SCRUB = 0.9, ROLL_DRAG = 1.6;

/** Starts a drift: the way it's going and its speed now; the back swings out toward the steering. */
export function startDrift(now: number, yaw: number, v: number, steer: number): Drift & { kick: number } {
  return { beta: 0, dir: yaw, v, until: now + DRIFT_HOLD, at: now, kick: (Math.sign(steer) || 1) * KICK, s: steer };
}
const smooth = (x: number) => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };

/** One step: `inp.steer` is the steering asked for (−1..1, + left). Returns the body's yaw and whether it's still
 * a drift (false: back to driving, along `dir` at `v`). */
export function driftStep(car: DriftCar, d: Drift & { kick?: number }, inp: DriftInput, now: number, dt: number, dirt = false): { yaw: number; on: boolean } {
  const mu = dirt ? 0.7 : 1, g = 9.8;
  // The opening kick: the back swings out.
  if (d.kick) {
    // (Smoothly: it starts swinging gently, fastest half way, and settles — no snap from gripping to sliding.)
    const t = now - d.at, dir = Math.sign(d.kick), total = KICK * dir;
    const step = total * (smooth(t / KICK_TIME) - smooth((t - dt) / KICK_TIME));
    d.beta += step; d.kick -= step;
    if (t >= KICK_TIME || Math.sign(d.kick) !== dir) { d.beta += d.kick; d.kick = 0; }
  }
  const want = Math.max(-1, Math.min(1, inp.steer)), sc = d.s ?? want, se = STEER_EASE * (car.loose ? 0.6 : 1) * dt;
  d.s = Math.abs(want - sc) <= se ? want : sc + Math.sign(want - sc) * se;
  const s = d.s, side = Math.sign(d.beta), b0 = d.beta;
  if (Math.abs(d.beta) > SPIN) {
    // Turned more than SPIN from the way it's going: a spin — the steering no longer does anything, it whirls on
    // (slowing) as the tyres scrub it to a stop.
    d.w = (d.w ?? 0) * Math.exp(-1.2 * dt);
    if (Math.abs(d.w) < 0.6) d.w = Math.sign(d.w || d.beta) * 0.6;
    d.beta += d.w * dt;
  } else if (Math.abs(s) > 0.05) {
    const into = Math.sign(s) === side || side === 0;
    if (into) d.until = Math.max(d.until, now + DRIFT_KEEP);
    d.beta += s * (into ? INTO * (inp.gas ? 1.3 : 1) : AGAINST) * (car.loose ? LOOSE : 1) * dt;
  } else if (!d.kick) {
    // Let go: it straightens — hardly at all on the gas while it holds, gently otherwise, then quicker.
    const ease = now < d.until ? (inp.gas ? 0 : HOLD_EASE) : GRIP_EASE;
    d.beta -= Math.sign(d.beta) * Math.min(Math.abs(d.beta), ease * dt);
  }
  if (car.loose && Math.abs(d.beta) <= SPIN && !d.kick) {
    // (Dirt: the tail keeps stepping out and the slide wobbles — it takes work to hold.)
    const side2 = Math.sign(d.beta) || 1, t = now - d.at;
    d.beta += side2 * OVERSTEER * (inp.gas ? 1.6 : 1) * dt;
    d.beta += WANDER * (Math.sin(t * 2.3 + d.at) * 0.6 + Math.sin(t * 5.1 + d.at * 1.7) * 0.4) * dt;
  }
  // Braking in the slide locks the rear: it swings a little further and slows hard.
  if (inp.brake && Math.abs(d.beta) > 0.02) d.beta += Math.sign(d.beta) * 8 * D * dt;
  if (Math.abs(b0) <= SPIN) d.w = (d.beta - b0) / Math.max(dt, 1e-4);
  d.beta = Math.atan2(Math.sin(d.beta), Math.cos(d.beta));
  // The tyres bend the path toward where the body points and scrub speed off; the gas pushes along the body.
  const sb = Math.sin(d.beta), cb = Math.cos(d.beta);
  d.dir += CARVE * mu * g * sb * Math.max(0, cb) / Math.max(d.v, 4) * dt;
  const sideways = Math.min(1, Math.abs(sb) + Math.max(0, -cb));
  if (inp.gas && Math.abs(d.beta) <= SPIN && !d.kick) {
    // (The push along the body: its sideways part swings the path toward where the car faces.)
    const turn = Math.min(Math.abs(d.beta), GAS_PUSH * (car.loose ? 0.5 : 1) * car.pull * inp.throttle * Math.abs(sb) / Math.max(d.v, 4) * dt) * Math.sign(d.beta);
    d.dir += turn; d.beta -= turn;
  }
  // (A slide loses speed fast — ~6 m/s² at 30° off the gas; the gas is what keeps it going, about holding it.)
  let dv = -(Math.abs(d.beta) > SPIN ? 0.75 : SCRUB) * mu * g * sideways - ROLL_DRAG;
  // (On the gas the spinning rear wheels drive it on — about holding its speed at a usual angle, less when deeper.)
  if (inp.gas) dv += (car.pull * 1.25 + SCRUB * mu * g * sideways * 0.55) * inp.throttle * Math.max(0, 0.3 + 0.7 * cb) * Math.max(0.05, 1 - (d.v / car.top) ** 2);
  if (inp.brake) dv -= car.brake * 0.6;
  d.v = Math.max(0, d.v + dv * dt);
  const over = (now >= d.until && Math.abs(d.beta) < STRAIGHT && !d.kick) || d.v < 2.5;
  return { yaw: d.dir + d.beta, on: !over };
}
