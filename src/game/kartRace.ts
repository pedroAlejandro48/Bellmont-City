// The Go Karts Club's races (pure): the schedule, bookings, the NPC racers and their karts' driving, and the order.
//
// Three races a day (RACE_HOURS), each 3 laps for 9 karts on a 3 × 3 grid behind the line. A race runs from `at`
// (the clock at its hour): GRID s on the grid (booked players who are inside the fence, dressed by the code, are put
// in their karts — anyone else, or late, is left out), the countdown (COUNT s: 3, 2, 1, GO), then racing until every
// kart is home or MAX s have passed; the results stay up for RESULTS s, then the karts go back to the parking.
// Players start at the back; NPCs fill the rest from the most skilled down, slower karts ahead of faster ones.

import { atClock, dayOf, HOUR_S } from "./work";
import { KART_SPEC } from "./vehicles/kartBuild";
import { KART_PULL } from "./vehicles/carDrive";
import { CYCLE, rng } from "./config";
import { GRID_ROW, LAPS, RACE_HOURS, START_S, TRACK, TRACK_LENGTH, TRACK_W, ahead, gridSpot, pointAt, type TrackPoint } from "./karting";

export const GRID = 5, COUNT = 3.6, MAX = 180, RESULTS = 30, SLOTS = 9;
/** A race's id: its day and which of the day's three. */
export const raceId = (day: number, slot: number) => `${day}:${slot}`;
export const raceAt = (id: string) => { const [d, s] = id.split(":").map(Number); return atClock(d!, RACE_HOURS[s!] ?? RACE_HOURS[0]); };
export type RacePhase = "grid" | "count" | "race" | "done";
/** The race going on at `elapsed` (or about to start: GRID s before its hour is still before it), and its phase. */
export function raceNow(elapsed: number): { id: string; at: number; phase: RacePhase; t: number } | null {
  const day = dayOf(elapsed);
  for (const d of [day, day - 1]) for (let s = 0; s < RACE_HOURS.length; s++) {
    const at = atClock(d, RACE_HOURS[s]!), t = elapsed - at;
    if (t < 0 || t > GRID + COUNT + MAX + RESULTS) continue;
    const phase: RacePhase = t < GRID ? "grid" : t < GRID + COUNT ? "count" : t < GRID + COUNT + MAX ? "race" : "done";
    return { id: raceId(d, s), at, phase, t };
  }
  return null;
}
/** The races from now on (not started yet), for booking: `days` days ahead. */
export function upcomingRaces(elapsed: number, days = 3) {
  const day = dayOf(elapsed), out: { id: string; day: number; slot: number; hour: number; at: number }[] = [];
  for (let d = day; d < day + days; d++) for (let s = 0; s < RACE_HOURS.length; s++) {
    const at = atClock(d, RACE_HOURS[s]!);
    if (at > elapsed) out.push({ id: raceId(d, s), day: d, slot: s, hour: RACE_HOURS[s]!, at });
  }
  return out;
}
/** Spots left in a race for someone else: 9 less everyone booked (in a room, every player's bookings count). */
export const spotsLeft = (booked: number) => Math.max(0, SLOTS - booked);
export const MEMBER_DAYS = 7;

// ─── The racers ───────────────────────────────────────────────────────────────────────────────────────────────
/** The club's regulars: a name, how good they are (0..1) and the wins they had before you came. */
export const RACERS: { name: string; skill: number; wins: number }[] = [
  { name: "Marco Velli", skill: 0.97, wins: 41 }, { name: "Tasha Okoye", skill: 0.94, wins: 33 }, { name: "Diego Fuentes", skill: 0.91, wins: 27 },
  { name: "Hana Sato", skill: 0.89, wins: 22 }, { name: "Luke Brennan", skill: 0.86, wins: 18 }, { name: "Priya Raman", skill: 0.83, wins: 14 },
  { name: "Oskar Lind", skill: 0.8, wins: 11 }, { name: "Zoe Mercer", skill: 0.77, wins: 9 }, { name: "Andre Silva", skill: 0.74, wins: 7 },
  { name: "Nina Kowalski", skill: 0.7, wins: 5 }, { name: "Theo Grant", skill: 0.66, wins: 4 }, { name: "Maya Chen", skill: 0.62, wins: 3 },
  { name: "Sam Rivers", skill: 0.58, wins: 2 }, { name: "Ivy Duarte", skill: 0.54, wins: 1 }, { name: "Ben Hollis", skill: 0.5, wins: 1 },
  { name: "Clara Moss", skill: 0.46, wins: 0 }, { name: "Jonah Pike", skill: 0.42, wins: 0 }, { name: "Rosa Lindqvist", skill: 0.38, wins: 0 },
];
/** The NPCs in a race: n of the regulars picked by the race (seeded, so a race has quick and slow drivers alike),
 * the most skilled first. */
export function racersFor(id: string, n: number) {
  const r = rng([...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)), pool = RACERS.map((x, i) => ({ ...x, i, key: r() }));
  return pool.sort((a, b) => a.key - b.key).slice(0, n).sort((a, b) => b.skill - a.skill).map(({ key: _k, ...x }) => x);
}
/** Kart colours and numbers for NPC i in a race (stable per racer). */
export const npcKart = (i: number) => ({ color: (i * 5 + 1) % 12, num: 10 + ((i * 37) % 89) });

// ─── The racing line and speeds ──────────────────────────────────────────────────────────────────────────────
const N = TRACK.length, STEP = TRACK_LENGTH / N;
const smooth = (a: number[], w: number, passes: number) => { let x = a.slice(); for (let p = 0; p < passes; p++) x = x.map((_, i) => { let s = 0; for (let k = -w; k <= w; k++) s += x[(i + k + N) % N]!; return s / (2 * w + 1); }); return x; };
const kS = smooth(TRACK.map((p) => p.k), 6, 2);
const at = (i: number, ds: number) => kS[((i + Math.round(ds / STEP)) % N + N) % N]!;
/** The racing line: outside before a bend, the apex, outside on the way out (lateral offset, + right). */
export const LINE = smooth(TRACK.map((_, i) => {
  const W = TRACK_W / 2 - 1.0, v = at(i, 0) - 0.8 * at(i, 11) - 0.6 * at(i, -10);
  return W * Math.tanh(v * 9);
}), 5, 3);
const lineK = (() => {
  // The line's own curvature (where karts really drive).
  const pts = TRACK.map((p, i) => [p.u - p.tv * LINE[i]!, p.v + p.tu * LINE[i]!] as const);
  return smooth(pts.map((p, i) => {
    const a = pts[(i - 3 + N) % N]!, b = pts[(i + 3) % N]!, ax = p[0] - a[0], az = p[1] - a[1], bx = b[0] - p[0], bz = b[1] - p[1];
    const ang = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
    return ang / (3 * STEP * 2) * 2;
  }), 2, 2);
})();
const TOP = KART_SPEC.mph * 0.44704;
/** A driver of this skill (0..1) in a club kart, driving it exactly as a player does: the same top speed (45 mph), the
 * same pull on the gas (0–60 in KART z60 s, less near the top) and the same brakes (KART_SPEC.brake, full press). What
 * skill changes is the driving: how hard it dares corner (sideways pull, up to the kart's grip KART_PULL), how late it
 * brakes for a bend (it plans on part of the brakes' strength and then brakes fully), its start and its line. Returns
 * the speed it takes at each point of the racing line, braking in time for the next bend. */
/** The slowest driver's share of a kart's cornering grip (the best use nearly all of it). */
export const GRIP_MIN = 0.28;
export function speedProfile(skill: number) {
  // Every kart is the same as the player's: the same top speed and the same pull (carSpeed's, tapering ^4 near the
  // top). Skill is only how fast they dare take a bend (their cornering grip, up to what a kart can do, KART_PULL)
  // and how late they brake for it — each one brakes just enough to reach the bend at the speed it takes it at.
  const top = TOP, pull = (60 * 0.44704) / KART_SPEC.z60 * 1.15, brake = KART_SPEC.brake ?? 30;
  const grip = KART_PULL * (GRIP_MIN + (1 - GRIP_MIN) * skill), plan = brake * (0.5 + 0.45 * skill);
  const v = lineK.map((k) => Math.min(top, Math.sqrt(grip / Math.max(1e-4, Math.abs(k)))));
  for (let pass = 0; pass < 2; pass++) for (let i = N * 2; i >= 0; i--) { const a = i % N, b = (i + 1) % N; v[a] = Math.min(v[a]!, Math.sqrt(v[b]! ** 2 + 2 * plan * STEP)); }
  return { v, top, pull, brake, grip, plan };
}
const profiles = new Map<number, ReturnType<typeof speedProfile>>();
const profile = (skill: number) => { const k = Math.round(skill * 100) / 100; let p = profiles.get(k); if (!p) { p = speedProfile(k); profiles.set(k, p); } return p; };
const idx = (s: number) => ((Math.round(s / STEP) % N) + N) % N;

// ─── The karts on the track ──────────────────────────────────────────────────────────────────────────────────
/** One kart in a race (an NPC's, simulated here; a player's, followed from where their kart is). */
export type RaceKart = {
  key: string; name: string; npc: boolean; skill: number; color: number; num: number;
  /** Along the track (s), across it (lat, + right), speed along it and across it. */
  s: number; lat: number; v: number; vl: number;
  /** Distance covered since the start line (negative on the grid); finished at LAPS × length (elapsed when). */
  dist: number; finished: number | null; grid: number;
  /** A player in a room: heard from in this race (presence `krun`). */
  seen?: boolean;
  /** Knocked: a sideways slide and spin to scrub away. */
  kick: number;
  /** Where across the track an NPC is heading (its chosen lane). */
  tgt?: number;
  /** Off the track: an NPC that's done its laps and stopped, or a player who quit. Not drawn, not solid. */
  out?: boolean;
};
/** NPCs past the line brake at this rate (m/s²) and leave the track once stopped (or this many s after finishing). */
const STOP_AFTER = 8, GONE_AFTER = 3.5;
export function gridKarts(id: string, players: { key: string; name: string; color: number; num: number }[], withNpcs = true) {
  // (A rented track — players only — has no NPCs.)
  const np = Math.min(SLOTS, players.length), npcs = withNpcs ? racersFor(id, SLOTS - np) : [];
  // Slower NPCs ahead, faster ones behind them, the players at the back.
  const order: Omit<RaceKart, "s" | "lat" | "v" | "vl" | "dist" | "finished" | "grid" | "kick">[] = [
    ...[...npcs].sort((a, b) => a.skill - b.skill).map((n) => ({ key: `npc${n.i}`, name: n.name, npc: true, skill: n.skill, ...npcKart(n.i) })),
    ...players.slice(0, np).map((p) => ({ key: p.key, name: p.name, npc: false, skill: 1, color: p.color, num: p.num })),
  ];
  return order.map((o, slot): RaceKart => {
    const g = gridSpot(slot), lat = (slot % 3 - 1) * 2.7;
    return { ...o, s: g.s, lat, v: 0, vl: 0, dist: -ahead(g.s, START_S), finished: null, grid: slot, kick: 0 };
  });
}
/** Where a kart is (club frame) and which way it faces. */
export function kartPlace(k: RaceKart) {
  const p = pointAt(k.s), yaw = Math.atan2(-p.tv, p.tu) - Math.atan2(k.vl, Math.max(1, k.v)) + k.kick * 0.3;
  return { u: p.u - p.tv * k.lat, v: p.v + p.tu * k.lat, h: p.h, yaw };
}
/** Signed distance along the track from a to b (−L/2..L/2). */
const along = (a: number, b: number) => { let d = ahead(a, b); if (d > TRACK_LENGTH / 2) d -= TRACK_LENGTH; return d; };
/** A kart's length and width as the drivers judge gaps (a little over the real ones). */
const KL = 2.3, KW = 1.55;
/**
 * Moves the NPC karts `dt` s of a race that's `go` s past the start (≤ 0: still on the grid). Each drives like a
 * player: on the gas it speeds up at the kart's pull (less near the top), on the brake it slows at its braking, never
 * more. Where it wants to be across the track is chosen every step from lanes a little apart: the racing line costs
 * nothing, straying from it costs more the further; a kart ahead in a lane costs that lane more the closer it is and
 * the faster we're closing on it (so a faster kart pulls out to pass on the side with room, the one the next bend
 * favours), and a lane on the far side of a kart alongside is out of reach (never drives through it). The speed it
 * wants is the line's (braking for the bends in time), and never more than lets it stop behind the kart in its lane.
 */
export function stepRace(karts: RaceKart[], go: number, dt: number, now: number) {
  const W = TRACK_W / 2 - 0.8;
  for (const k of karts) {
    if (!k.npc || k.out) continue;
    if (go <= 0) { k.v = 0; continue; }
    // Done its laps: it brakes to a stop in its lane and then leaves the track (it isn't drawn or solid any more).
    if (k.finished !== null) {
      k.v = Math.max(0, k.v - STOP_AFTER * dt); k.vl *= Math.exp(-4 * dt);
      advance(k, k.v * dt, now);
      if (k.v === 0 || now - k.finished > GONE_AFTER) { k.out = true; k.v = 0; }
      continue;
    }
    const pr = profile(k.skill), i = idx(k.s);
    // The start: a reaction by skill.
    if (go < 0.12 + (1 - k.skill) * 0.45) { k.v = 0; continue; }
    const look = idx(k.s + 2 + 0.3 * k.v), seed = (k.grid * 1.7 + k.skill * 13) % 6.28;
    // (Less skilled drivers wander a little off the line.)
    const line = Math.max(-W, Math.min(W, LINE[look]! + (1 - k.skill) * 0.55 * Math.sin(go * 0.37 + seed)));
    const bend = Math.sign(kS[look] ?? 0);
    // Lanes.
    let best = k.tgt ?? k.lat, bestC = Infinity;
    for (let c = -W; c <= W + 1e-6; c += 0.35) {
      let cost = 0.32 * Math.abs(c - line) + 0.12 * Math.abs(c - (k.tgt ?? k.lat)) - 0.04 * bend * c;
      for (const o of karts) {
        if (o === k || o.out) continue;
        const g = along(k.s, o.s);
        if (g > -KL && g < KL) {
          // Alongside: its lane, and anything past it, is out of reach.
          if (Math.abs(c - o.lat) < KW) cost += 40;
          else if ((o.lat - k.lat) * (c - o.lat) > 0 && Math.abs(o.lat - k.lat) < KW + 0.4) cost += 40;
        } else if (g >= KL && g < 30) {
          const closing = k.v - o.v, near = Math.max(0, KW + 0.25 - Math.abs(c - o.lat));
          if (near > 0 && (closing > -1 || g < 6)) cost += near * (2 + Math.max(0, closing) * 0.8) * (10 / Math.max(2, g));
        }
      }
      if (cost < bestC) { bestC = cost; best = c; }
    }
    k.tgt = (k.tgt ?? k.lat) + (best - (k.tgt ?? k.lat)) * Math.min(1, dt * 6);
    // Speed: the line's (a little less off it in a bend), and never more than stops it behind the kart in its lane.
    let want = k.finished !== null ? Math.min(9, pr.v[i]!) : pr.v[i]! * (1 - Math.min(0.18, Math.abs(k.lat - LINE[i]!) * Math.abs(kS[i]!) * 0.6));
    for (const o of karts) {
      if (o === k || o.out) continue;
      const g = along(k.s, o.s);
      if (g <= 0 || g > 25) continue;
      const inLane = Math.abs(o.lat - k.lat) < KW || Math.abs(o.lat - k.tgt) < KW && g > KL;
      if (!inLane) continue;
      const room = g - KL - 0.4;
      want = Math.min(want, room <= 0 ? Math.max(0, o.v - 1) : Math.sqrt(Math.max(0, o.v) ** 2 + 2 * pr.plan * room));
    }
    // Pedals, like a player's: gas (the kart's pull, less near the top), brake (its braking), or lift and coast.
    if (k.v < want - 0.15) k.v = Math.min(want, k.v + pr.pull * Math.max(0.05, 1 - (k.v / pr.top) ** 4) * dt);
    else if (k.v > want + 0.15) k.v = Math.max(want, k.v - pr.brake * dt);
    else k.v = Math.max(0, k.v - 0.9 * dt);
    // Across the track: steered toward the lane chosen, no quicker than its grip allows at this speed — and never
    // into a kart alongside.
    const maxVl = Math.min(4.5, 1.2 + 0.16 * k.v);
    let wantVl = Math.max(-maxVl, Math.min(maxVl, (k.tgt - k.lat) * 2.6));
    for (const o of karts) {
      if (o === k || o.out) continue;
      const g = along(k.s, o.s), dl = o.lat - k.lat;
      if (Math.abs(g) < KL && Math.abs(dl) < KW + 0.15 && Math.sign(wantVl) === Math.sign(dl)) wantVl = 0;
    }
    k.vl += Math.max(-pr.grip * 0.5 * dt, Math.min(pr.grip * 0.5 * dt, wantVl - k.vl));
    k.lat = Math.max(-W, Math.min(W, k.lat + k.vl * dt));
    k.kick *= Math.exp(-3 * dt);
    advance(k, k.v * dt, now);
  }
  separate(karts, now);
}
function advance(k: RaceKart, ds: number, now: number, v = k.v) {
  k.s = ((k.s + ds) % TRACK_LENGTH + TRACK_LENGTH) % TRACK_LENGTH;
  k.dist += ds;
  // (The moment it crossed the line, not the end of the step: how far past it, at the speed it was going.)
  if (k.finished === null && k.dist >= LAPS * TRACK_LENGTH) k.finished = now - Math.min(0.2, (k.dist - LAPS * TRACK_LENGTH) / Math.max(0.5, v));
}
/** When the race started (GO: the start shot), in the clock's seconds, for a race at `at`. */
export const goAt = (at: number) => at + GRID + COUNT;
/** Karts are solid: two closer than a kart's size are pushed apart along and across the track; the one behind gives
 * its extra speed to the one in front (NPCs only move here; a player's kart is moved by its own driving). */
function separate(karts: RaceKart[], now: number) {
  const LEN = 2.05, WID = 1.45;
  for (let a = 0; a < karts.length; a++) for (let b = a + 1; b < karts.length; b++) {
    const A = karts[a]!, B = karts[b]!;
    if (A.out || B.out) continue;
    let ds = ahead(A.s, B.s); if (ds > TRACK_LENGTH / 2) ds -= TRACK_LENGTH;
    const dl = B.lat - A.lat;
    if (Math.abs(ds) >= LEN || Math.abs(dl) >= WID) continue;
    // (On the bridge and under it the same s never meets: they're far apart in s anyway.)
    const ox = LEN - Math.abs(ds), oy = WID - Math.abs(dl);
    const [back, front] = ds >= 0 ? [A, B] : [B, A];
    if (ox < oy * 1.6) {
      const push = ox / (back.npc && front.npc ? 2 : 1);
      if (back.npc) advance(back, -push, now);
      if (front.npc) advance(front, push * (back.npc ? 1 : 2), now);
      if (back.v > front.v) { const m = (back.v + front.v) / 2; if (back.npc) back.v = m; if (front.npc) front.v = m + 0.3; }
    } else {
      const sgn = dl >= 0 ? 1 : -1, push = oy / 2 + 0.01;
      if (A.npc) { A.lat -= sgn * push; A.vl = -sgn * 1.5; A.kick += -sgn * 0.3; }
      if (B.npc) { B.lat += sgn * push; B.vl = sgn * 1.5; B.kick += sgn * 0.3; }
    }
  }
}
/** Places: finished first by time, then by distance covered. */
export function order(karts: RaceKart[]) {
  return [...karts].sort((a, b) => (a.finished !== null && b.finished !== null ? a.finished - b.finished : a.finished !== null ? -1 : b.finished !== null ? 1 : b.dist - a.dist));
}
/** A player's kart followed from where it is: its s (picking the right level at the crossing) and distance. */
export function followKart(k: RaceKart, u: number, v: number, y: number, speed: number, now: number) {
  let best = 0, bd = Infinity;
  for (let d = -40; d <= 40; d++) {
    const i = (idx(k.s) + d + N) % N, p = TRACK[i]!;
    const e = (p.u - u) ** 2 + (p.v - v) ** 2 + ((p.h - y) * 3) ** 2;
    if (e < bd) { bd = e; best = i; }
  }
  const p: TrackPoint = TRACK[best]!;
  let ds = ahead(k.s, p.s); if (ds > TRACK_LENGTH / 2) ds -= TRACK_LENGTH;
  // (Off the track by a long way, or a jump in s: kept where it was, so cutting across never counts.)
  if (Math.abs(ds) < 12) advance(k, ds, now, speed);
  k.lat = (u - p.u) * -p.tv + (v - p.v) * p.tu;
  k.v = speed;
}
/** How long the race lasts at most: every lap of every kart well under 3 minutes (checked in the tests). */
export const raceLength = () => GRID + COUNT + MAX;
void GRID_ROW; void CYCLE; void HOUR_S;

/** The best racer on the board: the regulars' wins plus everything won in this save (`board`: name → wins). */
export function bestOf(board: Record<string, number>, you?: { name: string; wins: number }) {
  const all = RACERS.map((r) => ({ name: r.name, wins: r.wins + (board[r.name] ?? 0) }));
  if (you && you.wins > 0) all.push(you);
  return all.sort((a, b) => b.wins - a.wins)[0]!;
}
