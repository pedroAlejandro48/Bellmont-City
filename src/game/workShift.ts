// Working a shift (pure parts): the shift's state, and walking a path as one smooth movement — a Catmull-Rom curve
// through the points, eased in at the start and out at the end only, the body turning along it.
import type { RestaurantKind } from "./config";
import type { GameState } from "./state";
import type { WorkPlace } from "./work";

export type ShiftRun = {
  place: WorkPlace; key: string;
  /** The scheduled shift (elapsed), and when you clocked in (late: from then). */
  from: number; to: number; clockIn: number;
  phase: "flashIn" | "walkIn" | "working" | "walkOut" | "flashOut";
  /** When the phase started (simulation time). */
  t0: number;
  uniform: boolean; tips: number; orders: number;
  /** "End shift" pressed (paid for the time worked). */
  endNow: boolean;
  /** The camera as you had it, put back when you leave. */
  cam: { distance: number; first: boolean; yaw: number; pitch: number; orbit: number };
  /** The walk of this phase (room frame), set when it starts. */
  walk: PathWalk | null;
};
/** The restaurant a shift's uniform belongs to (Fresh Market has none). */
export const uniformKind = (state: GameState): RestaurantKind | null => (state.shift && state.shift.place !== "grocery" ? state.shift.place : null);

/** The white flash over the character when the uniform goes on or off (seconds; it changes half way). */
export const FLASH = 0.3;
export const WALK_SPEED = 1.2;

export type PathPose = { x: number; z: number; yaw: number; speed: number };
export type PathWalk = { T: number; at: (t: number) => PathPose };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

/**
 * A walk through `pts` (at least two) starting facing `startYaw` and ending facing `endYaw`: the curve passes through
 * every point, the speed rises from rest and settles back to rest only at the ends (RAMP s each), and the facing
 * turns from the start's onto the curve and, near the end, onto the end's.
 */
export function pathWalk(pts: [number, number][], startYaw: number, endYaw: number, speed = WALK_SPEED): PathWalk {
  // Centripetal Catmull-Rom through the points, sampled finely, with the distance along it.
  const P = [pts[0]!, ...pts, pts[pts.length - 1]!];
  const samples: [number, number][] = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1]!, P[i]!, P[i + 1]!, P[i + 2]!];
    const d = (a: [number, number], b: [number, number]) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])));
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    for (let k = 0; k < 24; k++) {
      const t = t1 + (t2 - t1) * (k / 24);
      const lerp = (a: [number, number], b: [number, number], ta: number, tb: number): [number, number] => { const u = (t - ta) / (tb - ta); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; };
      const A1 = lerp(p0, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3);
      const B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3);
      samples.push(lerp(B1, B2, t1, t2));
    }
  }
  samples.push(pts[pts.length - 1]!);
  const cum = [0];
  for (let i = 1; i < samples.length; i++) cum.push(cum[i - 1]! + Math.hypot(samples[i]![0] - samples[i - 1]![0], samples[i]![1] - samples[i - 1]![1]));
  const L = cum[cum.length - 1]!;
  const RAMP = Math.min(0.5, L / speed / 2);
  // Speed: up from rest over RAMP, steady, down to rest over RAMP (a trapezoid), covering L.
  const T = L > 1e-3 ? L / speed + RAMP : 0.01;
  const v = L > 1e-3 ? speed : 0;
  const dist = (t: number) => {
    if (t <= 0) return 0;
    if (t >= T) return L;
    if (t < RAMP) return v * t * t / (2 * RAMP);
    if (t > T - RAMP) { const r = T - t; return L - v * r * r / (2 * RAMP); }
    return v * (t - RAMP / 2);
  };
  const vel = (t: number) => (t <= 0 || t >= T ? 0 : t < RAMP ? v * t / RAMP : t > T - RAMP ? v * (T - t) / RAMP : v);
  const pointAt = (s: number): { p: [number, number]; dir: number } => {
    let i = 1;
    while (i < cum.length - 1 && cum[i]! < s) i++;
    const a = samples[i - 1]!, b = samples[i]!, seg = cum[i]! - cum[i - 1]!, u = seg > 0 ? (s - cum[i - 1]!) / seg : 0;
    return { p: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], dir: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  };
  const TURN = Math.min(0.6, T / 3);
  return {
    T,
    at: (t) => {
      const { p, dir } = pointAt(dist(t));
      // Facing: from the start's onto the path, then onto the end's over the last stretch.
      let yaw = L > 1e-3 ? dir : endYaw;
      if (L > 1e-3) {
        yaw = wrap(startYaw + wrap(yaw - startYaw) * smooth(t / TURN));
        yaw = wrap(yaw + wrap(endYaw - yaw) * smooth((t - (T - TURN)) / TURN));
      }
      return { x: p[0], z: p[1], yaw, speed: vel(t) };
    },
  };
}
