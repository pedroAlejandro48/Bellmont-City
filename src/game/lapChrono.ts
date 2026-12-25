// Valleystop's chronometer. Standing still on the track for a second behind the start line, facing down the straight,
// arms it (00:00:00 shows,
// with your best lap under it); it starts the moment the brake is let go (or the vehicle moves off), and stops
// when the vehicle's nose crosses the finish line after a whole lap. Going more than two car lengths off the track
// makes it (and the best) disappear until it's armed again. The best lap is kept in the save (life.circuit.lap, ms).
// Timed in the same clamped steps the vehicles move in, so a slow device's lap isn't counted longer than it was driven.
import { START_S, TRACK, TRACK_LENGTH, VALLEY_SITE, ahead, pointAt, nearestOnTrack, onSite, siteYaw, toSite } from "./circuit";
import { carSpec } from "./vehicles/carModel";
import type { GameState } from "./state";

/** How far behind the line it can be armed, how long standing there takes, and how far off the track's edge ends it
 * (two car lengths). */
export const ARM_BACK = 60, ARM_SECONDS = 1, OFF_TRACK = 9;
export type Lap = {
  phase: "ready" | "running" | "done"; ms: number;
  /** Where on the track (index), how far it has gone since the line it armed behind (− before it), last brake state. */
  i: number; dist: number; brake: boolean; newBest: boolean;
};
/** What drives: its middle (club frame), heading (club), speed, half length, whether the brake's held. */
export type LapInput = { u: number; v: number; yaw: number; speed: number; half: number; brake: boolean } | null;
export type LapTimer = { still: number };

/** Behind the start line, on the asphalt, facing the way the race goes: how far the nose is from the line, or null. */
export function behindLine(d: NonNullable<LapInput>): number | null {
  const q = nearestOnTrack(d.u, d.v);
  if (!q || Math.abs(q.lat) > q.p.w / 2) return null;
  const gap = ahead(q.s, START_S) - d.half;
  if (gap < -0.3 || gap > ARM_BACK) return null;
  return Math.sin(d.yaw) * q.p.tu + Math.cos(d.yaw) * q.p.tv > 0.5 ? gap : null;
}
/** One step: the lap before → after. `best` is the best so far (ms, 0 none). */
export function lapStep(lap: Lap | null, t: LapTimer, d: LapInput, dt: number, best: number): Lap | null {
  if (!d) { t.still = 0; return null; }
  // Standing behind the line for a second arms it (again).
  const gap = Math.abs(d.speed) < 0.15 ? behindLine(d) : null;
  t.still = gap === null ? 0 : t.still + dt;
  if (gap !== null && t.still >= ARM_SECONDS && lap?.phase !== "ready") { const q = nearestOnTrack(d.u, d.v)!; return { phase: "ready", ms: 0, i: q.i, dist: -gap, brake: d.brake, newBest: false }; }
  if (!lap) return null;
  // Followed along the track from where it was (never jumping to another part of it).
  const q = nearestOnTrack(d.u, d.v, lap.i, 40)!;
  if (q.d > q.p.w / 2 + OFF_TRACK) { t.still = 0; return null; }
  const n = TRACK.length;
  let di = q.i - lap.i; if (di > n / 2) di -= n; if (di < -n / 2) di += n;
  const next: Lap = { ...lap, i: q.i, dist: lap.dist + di * TRACK_LENGTH / n, brake: d.brake };
  if (lap.phase === "ready") {
    if ((lap.brake && !d.brake) || Math.abs(d.speed) > 0.25) next.phase = "running";
    return next;
  }
  if (lap.phase === "running") {
    next.ms = lap.ms + dt * 1000;
    // The nose's distance past the line (exact; `dist` only says a whole lap has been driven, to a metre or two).
    const line = (d.u - START.u) * START.tu + (d.v - START.v) * START.tv + d.half;
    if (next.dist >= TRACK_LENGTH - 4 && line >= 0) {
      // (To the moment it crossed: the bit since then taken off.)
      next.ms = Math.round(next.ms - Math.max(0, Math.min(dt, line / Math.max(1, d.speed))) * 1000);
      next.phase = "done"; next.newBest = best <= 0 || next.ms < best;
    }
  }
  return next;
}
const START = pointAt(START_S);

const timer: LapTimer = { still: 0 };
export function stepLap(state: GameState, dt: number) {
  const p = state.pos;
  if (!onSite(VALLEY_SITE, p.x, p.z, 10) || state.health <= 0) { state.lap = null; timer.still = 0; return; }
  const run = state.inAuto !== null ? state.cars[state.inAuto] : undefined, bike = state.scooter;
  let d: LapInput = null;
  if (run && run.seat === 0 && !run.act) {
    const [u, v] = toSite(VALLEY_SITE, run.pos.x, run.pos.z);
    // (Held on the brake pedal, or in Park, it's braked.)
    d = { u, v, yaw: siteYaw(VALLEY_SITE, run.yaw), speed: run.speed, half: carSpec(run.model).L / 2, brake: run.braking || run.gear === 0 };
  } else if (bike.riding && !bike.fallen && !bike.action) {
    const [u, v] = toSite(VALLEY_SITE, bike.pos.x, bike.pos.z);
    const held = state.keys.has("KeyS") || state.keys.has("ArrowDown") || (state.stick?.y ?? 0) < -0.2;
    d = { u, v, yaw: siteYaw(VALLEY_SITE, bike.yaw), speed: bike.speed, half: 1, brake: held || !!bike.park };
  }
  const before = state.lap, c = state.life.circuit;
  state.lap = lapStep(before, timer, d, dt, c.lap);
  if (state.lap?.phase === "done" && before?.phase === "running" && state.lap.newBest) c.lap = state.lap.ms;
}
/** 00:00:00 — minutes, seconds, hundredths (the milliseconds' first two digits). */
export function lapTime(ms: number) {
  const cs = Math.floor(Math.max(0, ms) / 10), two = (n: number) => String(n).padStart(2, "0");
  return `${two(Math.floor(cs / 6000))}:${two(Math.floor(cs / 100) % 60)}:${two(cs % 100)}`;
}
