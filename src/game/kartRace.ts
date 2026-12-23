// The Go Karts Club's races (pure): the schedule, bookings, the NPC racers and their karts' driving, and the order.
//
// Three races a day (RACE_HOURS), each 3 laps for 9 karts on a 3 × 3 grid behind the line. A race runs from `at`
// (the clock at its hour): GRID s on the grid (booked players who are inside the fence, dressed by the code, are put
// in their karts — anyone else, or late, is left out), the countdown (COUNT s: 3, 2, 1, GO), then racing until every
// kart is home or MAX s have passed; the results stay up for RESULTS s, then the karts go back to the parking.
// Players start at the back; NPCs fill the rest from the most skilled down, slower karts ahead of faster ones.

import { atClock, dayOf, HOUR_S } from "./work";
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
/** The NPCs in a race: n of them, the most skilled first (a few regulars sit some races out, seeded by the race). */
export function racersFor(id: string, n: number) {
  const r = rng([...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)), pool = RACERS.map((x, i) => ({ ...x, i, out: r() < 0.25 }));
  return pool.filter((x) => !x.out).concat(pool.filter((x) => x.out)).slice(0, n).sort((a, b) => b.skill - a.skill);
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
const G = 9.81, TOP = 90 * 0.44704;
/** How fast a kart of this skill can go round the line at each point (grip μ by skill), braking in time. */
export function speedProfile(skill: number) {
  const mu = 1.05 + 0.45 * skill, top = TOP * (0.8 + 0.2 * skill), brake = 9 + 5 * skill;
  const v = lineK.map((k) => Math.min(top, Math.sqrt(mu * G / Math.max(1e-4, Math.abs(k)))));
  for (let pass = 0; pass < 2; pass++) for (let i = N * 2; i >= 0; i--) { const a = i % N, b = (i + 1) % N; v[a] = Math.min(v[a]!, Math.sqrt(v[b]! ** 2 + 2 * brake * STEP)); }
  return { v, top, pull: 5 + 3 * skill };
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
  /** Knocked: a sideways slide and spin to scrub away. */
  kick: number;
};
export function gridKarts(id: string, players: { key: string; name: string; color: number; num: number }[]) {
  const np = Math.min(SLOTS, players.length), npcs = racersFor(id, SLOTS - np);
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
/**
 * Moves the NPC karts `dt` s of a race that's `go` s past the start (≤ 0: still on the grid). Each follows the
 * racing line at its skill's speeds, brakes for slower karts close ahead and pulls out to pass them on whichever side
 * has room (the players' karts included), and never drives through another: close karts are pushed apart and the one
 * behind loses its speed into the one in front.
 */
export function stepRace(karts: RaceKart[], go: number, dt: number, now: number) {
  const W = TRACK_W / 2 - 0.75;
  for (const k of karts) {
    if (!k.npc) continue;
    if (go <= 0) { k.v = 0; continue; }
    const pr = profile(k.skill), i = idx(k.s);
    let want = k.finished !== null ? Math.min(8, pr.v[i]!) : pr.v[i]!, target = LINE[i]!;
    // The start: a small reaction delay by skill.
    if (go < 0.15 + (1 - k.skill) * 0.5) want = 0;
    // Traffic ahead.
    let side = 0;
    for (const o of karts) {
      if (o === k) continue;
      const gap = ahead(k.s, o.s);
      if (gap > 14 || gap < 0.2) continue;
      const dl = o.lat - k.lat;
      if (Math.abs(dl) < 1.7) {
        if (o.v < k.v + 0.5 || gap < 3) {
          // Slower or close ahead: pass on the side with more room, else follow.
          const room = (sd: number) => (sd > 0 ? W - o.lat : o.lat + W);
          side = room(1) > room(-1) ? 1 : -1;
          if (room(side) < 1.9) { side = 0; want = Math.min(want, o.v - (gap < 4 ? 1.5 : 0)); }
        }
      }
    }
    if (side) target = Math.max(-W, Math.min(W, karts.reduce((t, o) => (o !== k && ahead(k.s, o.s) < 14 && ahead(k.s, o.s) > 0.2 && Math.abs(o.lat - k.lat) < 1.9 ? o.lat + side * 1.9 : t), target)));
    // Speed: pull toward what it wants (less pull near the top), brake hard if over.
    const acc = want > k.v ? pr.pull * (1 - k.v / (pr.top * 1.02)) : -Math.min(14, (k.v - want) * 4);
    k.v = Math.max(0, k.v + acc * dt);
    // Steering across: toward the target, no faster than the speed allows.
    const maxVl = 1.2 + 0.12 * k.v, dLat = target - k.lat;
    k.vl += (Math.max(-maxVl, Math.min(maxVl, dLat * 2.2)) - k.vl) * Math.min(1, dt * 5);
    k.lat = Math.max(-W, Math.min(W, k.lat + k.vl * dt));
    k.kick *= Math.exp(-3 * dt);
    advance(k, k.v * dt, now);
  }
  separate(karts, now);
}
function advance(k: RaceKart, ds: number, now: number) {
  k.s = ((k.s + ds) % TRACK_LENGTH + TRACK_LENGTH) % TRACK_LENGTH;
  k.dist += ds;
  if (k.finished === null && k.dist >= LAPS * TRACK_LENGTH) k.finished = now;
}
/** Karts are solid: two closer than a kart's size are pushed apart along and across the track; the one behind gives
 * its extra speed to the one in front (NPCs only move here; a player's kart is moved by its own driving). */
function separate(karts: RaceKart[], now: number) {
  const LEN = 2.05, WID = 1.45;
  for (let a = 0; a < karts.length; a++) for (let b = a + 1; b < karts.length; b++) {
    const A = karts[a]!, B = karts[b]!;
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
  if (Math.abs(ds) < 12) advance(k, ds, now);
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
