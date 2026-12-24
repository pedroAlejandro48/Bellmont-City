// The racing circuit's daily race (pure): the schedule, the field of 24 cars, the NPC drivers' driving and the order.
//
// One race a day at CIRCUIT.raceHour, 3 laps, 24 cars on a 6 × 4 grid behind the line; players always start in the
// back row. A race runs from `at` (the clock at its hour): GRID s on the grid (booked players on the circuit's
// grounds are put in their car there), the countdown (COUNT s: 3, 2, 1, GO), racing until every car is home or MAX s
// have passed; the results stay up for RESULTS s, then everyone is back in the parking lot.
// NPCs drive the dealership's quick cars as a player does: the same top speed, pull and brakes as that model; skill
// only sets how hard they dare corner and how late they brake.

import { atClock, dayOf } from "./work";
import { CAR_SPECS } from "./vehicles/carModel";
import { CAR_BRAKE, STEER_PULL } from "./vehicles/carDrive";
import { rng } from "./config";
import { CIRCUIT, GRID_COLS, LAPS, SLOTS, START_S, TRACK, TRACK_LENGTH, ahead, circuitPrize, gridSpot, pointAt } from "./circuit";

export const GRID = 6, COUNT = 3.6, MAX = 480, RESULTS = 40;
export type RacePhase = "grid" | "count" | "race" | "done";
/** The race going on at `elapsed` (from GRID s before its start until its results are over), and its phase. */
export function circuitRaceNow(elapsed: number): { day: number; at: number; phase: RacePhase; t: number } | null {
  const day = dayOf(elapsed);
  for (const d of [day, day - 1]) {
    const at = atClock(d, CIRCUIT.raceHour), t = elapsed - at;
    if (t < 0 || t > GRID + COUNT + MAX + RESULTS) continue;
    const phase: RacePhase = t < GRID ? "grid" : t < GRID + COUNT ? "count" : t < GRID + COUNT + MAX ? "race" : "done";
    return { day: d, at, phase, t };
  }
  return null;
}
export const raceStart = (day: number) => atClock(day, CIRCUIT.raceHour);
export const MEMBER_DAYS = 7;

// ─── The field ─────────────────────────────────────────────────────────────────────────────────────────────────
/** The circuit's regulars: a name, how good they are (0..1), the car they bring (a dealership model) and its paint. */
export const DRIVERS: { name: string; skill: number; car: string; paint: string }[] = [
  { name: "Elena Vasquez", skill: 0.98, car: "apex", paint: "#d11f2f" }, { name: "Jack Harlow-Reed", skill: 0.96, car: "apex", paint: "#1f5fff" },
  { name: "Kenta Morimoto", skill: 0.94, car: "vento", paint: "#f2b705" }, { name: "Sofia Brandt", skill: 0.93, car: "apex", paint: "#f4f4f4" },
  { name: "Rafael Costa", skill: 0.91, car: "vento", paint: "#18a058" }, { name: "Amelia Wright", skill: 0.9, car: "vento", paint: "#ff7a00" },
  { name: "Viktor Novak", skill: 0.88, car: "regent", paint: "#111317" }, { name: "Lina Haddad", skill: 0.86, car: "vento", paint: "#8a2be2" },
  { name: "Owen McKay", skill: 0.84, car: "apex", paint: "#00a6c8" }, { name: "Chiara Romano", skill: 0.82, car: "vento", paint: "#c8102e" },
  { name: "Darius King", skill: 0.8, car: "regent", paint: "#5a1a24" }, { name: "Mei Tanaka", skill: 0.78, car: "vento", paint: "#ff4fa0" },
  { name: "Lucas Moreau", skill: 0.76, car: "regent", paint: "#2f4f8f" }, { name: "Freya Olsen", skill: 0.74, car: "vento", paint: "#e8e8e8" },
  { name: "Mateo Ruiz", skill: 0.72, car: "avenue", paint: "#b9bec4" }, { name: "Grace Kim", skill: 0.7, car: "regent", paint: "#d4af37" },
  { name: "Noah Fischer", skill: 0.68, car: "vento", paint: "#3d6fb6" }, { name: "Aisha Bello", skill: 0.66, car: "avenue", paint: "#7a1f1f" },
  { name: "Tom Baxter", skill: 0.64, car: "brisa", paint: "#c8322b" }, { name: "Ines Carvalho", skill: 0.62, car: "regent", paint: "#2b2b2b" },
  { name: "Pavel Sokolov", skill: 0.6, car: "avenue", paint: "#4a6b3f" }, { name: "Hannah Price", skill: 0.58, car: "brisa", paint: "#f2d0a4" },
  { name: "Ravi Menon", skill: 0.56, car: "avenue", paint: "#556070" }, { name: "Chloe Martin", skill: 0.54, car: "brisa", paint: "#1d7f8c" },
  { name: "Erik Johansson", skill: 0.52, car: "metro", paint: "#3d6fb6" }, { name: "Yara Nasser", skill: 0.5, car: "brisa", paint: "#e05a2b" },
];
/** NPCs in a day's race: n of the regulars (seeded by the day), the best first. */
export function driversFor(day: number, n: number) {
  const r = rng(day * 7919 + 1301), pool = DRIVERS.map((x, i) => ({ ...x, i, key: r() }));
  return pool.sort((a, b) => a.key - b.key).slice(0, n).sort((a, b) => b.skill - a.skill).map(({ key: _k, ...x }) => x);
}
/** An NPC's car model id (with its paint). */
export const npcModel = (d: { car: string; paint: string }) => `${d.car}@${d.paint}`;

// ─── The racing line and speeds ──────────────────────────────────────────────────────────────────────────────
const N = TRACK.length, STEP = TRACK_LENGTH / N;
const smooth = (a: number[], w: number, passes: number) => { let x = a.slice(); for (let p = 0; p < passes; p++) x = x.map((_, i) => { let s = 0; for (let k = -w; k <= w; k++) s += x[(i + k + N) % N]!; return s / (2 * w + 1); }); return x; };
const kS = smooth(TRACK.map((p) => p.k), 10, 2);
const at = (i: number, ds: number) => kS[((i + Math.round(ds / STEP)) % N + N) % N]!;
/** The racing line: outside before a bend, the apex, outside on the way out (lateral offset, + right). */
export const LINE = smooth(TRACK.map((p, i) => {
  const W = p.w / 2 - 2.0, v = at(i, 0) - 0.8 * at(i, 28) - 0.6 * at(i, -25);
  return W * Math.tanh(v * 40);
}), 8, 3);
const lineK = (() => {
  const pts = TRACK.map((p, i) => [p.u - p.tv * LINE[i]!, p.v + p.tu * LINE[i]!] as const);
  return smooth(pts.map((p, i) => {
    const a = pts[(i - 4 + N) % N]!, b = pts[(i + 4) % N]!, ax = p[0] - a[0], az = p[1] - a[1], bx = b[0] - p[0], bz = b[1] - p[1];
    return Math.atan2(ax * bz - az * bx, ax * bx + az * bz) / (4 * STEP);
  }), 3, 2);
})();
/** The speed an NPC of this skill takes at each point of the line in a car of this model, braking in time. */
export function speedProfile(model: string, skill: number) {
  const spec = CAR_SPECS.find((c) => c.id === model.split("@")[0]) ?? CAR_SPECS[0]!;
  const top = spec.mph * 0.44704, pull = (60 * 0.44704) / spec.z60 * 1.1, brake = spec.brake ?? CAR_BRAKE;
  const grip = STEER_PULL * (0.62 + 0.38 * skill), plan = brake * (0.45 + 0.45 * skill);
  const v = lineK.map((k) => Math.min(top, Math.sqrt(grip / Math.max(1e-5, Math.abs(k)))));
  for (let pass = 0; pass < 2; pass++) for (let i = N * 2; i >= 0; i--) { const a = i % N, b = (i + 1) % N; v[a] = Math.min(v[a]!, Math.sqrt(v[b]! ** 2 + 2 * plan * STEP)); }
  return { v, top, pull, brake, grip, plan, L: spec.L, W: spec.W };
}
const profiles = new Map<string, ReturnType<typeof speedProfile>>();
const profile = (model: string, skill: number) => { const k = `${model}|${Math.round(skill * 100)}`; let p = profiles.get(k); if (!p) { p = speedProfile(model, skill); profiles.set(k, p); } return p; };
const idx = (s: number) => ((Math.round(s / STEP) % N) + N) % N;

// ─── The cars on the track ───────────────────────────────────────────────────────────────────────────────────
export type RaceCar = {
  key: string; name: string; npc: boolean; skill: number; model: string;
  s: number; lat: number; v: number; vl: number;
  dist: number; finished: number | null; grid: number; kick: number; tgt?: number; out?: boolean;
};
export function gridCars(day: number, players: { key: string; name: string; model: string }[]) {
  const np = Math.min(SLOTS, players.length), npcs = driversFor(day, SLOTS - np);
  // The NPCs from the slowest at the front to the quickest, the players in the back row.
  const order = [
    ...[...npcs].sort((a, b) => a.skill - b.skill).map((n) => ({ key: `npc${n.i}`, name: n.name, npc: true, skill: n.skill, model: npcModel(n) })),
    ...players.slice(0, np).map((p) => ({ key: p.key, name: p.name, npc: false, skill: 1, model: p.model })),
  ];
  return order.map((o, slot): RaceCar => {
    const g = gridSpot(slot);
    return { ...o, s: g.s, lat: g.lat, v: 0, vl: 0, dist: -ahead(g.s, START_S), finished: null, grid: slot, kick: 0 };
  });
}
/** The slot a player gets: the back row first (the last 4), then forward. */
export const playerSlot = (k: number) => SLOTS - GRID_COLS + (k % GRID_COLS) - Math.floor(k / GRID_COLS) * GRID_COLS;
/** Where a car is (circuit frame) and which way it faces. */
export function carPlace(k: RaceCar) {
  const p = pointAt(k.s), yaw = Math.atan2(p.tu, p.tv) - Math.atan2(k.vl, Math.max(1, k.v)) + k.kick * 0.25;
  return { u: p.u - p.tv * k.lat, v: p.v + p.tu * k.lat, yaw };
}
const along = (a: number, b: number) => { let d = ahead(a, b); if (d > TRACK_LENGTH / 2) d -= TRACK_LENGTH; return d; };
const STOP_AFTER = 7, GONE_AFTER = 6;
/** Moves the NPC cars `dt` s of a race `go` s past the start (≤ 0: on the grid). The same lane choice and stopping
 * rules as the go-kart club's drivers, at car sizes and speeds. */
export function stepRace(cars: RaceCar[], go: number, dt: number, now: number) {
  for (const k of cars) {
    if (!k.npc || k.out) continue;
    if (go <= 0) { k.v = 0; continue; }
    const pr = profile(k.model, k.skill), i = idx(k.s), KL = pr.L + 0.6, KW = pr.W + 0.6, W = TRACK[i]!.w / 2 - pr.W / 2 - 0.3;
    if (k.finished !== null) {
      k.v = Math.max(0, k.v - STOP_AFTER * dt); k.vl *= Math.exp(-3 * dt);
      advance(k, k.v * dt, now);
      if (k.v === 0 || now - k.finished > GONE_AFTER + 10) { k.out = true; k.v = 0; }
      continue;
    }
    if (go < 0.15 + (1 - k.skill) * 0.5) { k.v = 0; continue; }
    const look = idx(k.s + 4 + 0.35 * k.v), seed = (k.grid * 1.7 + k.skill * 13) % 6.28;
    const line = Math.max(-W, Math.min(W, LINE[look]! + (1 - k.skill) * 1.2 * Math.sin(go * 0.23 + seed)));
    const bend = Math.sign(kS[look] ?? 0);
    let best = k.tgt ?? k.lat, bestC = Infinity;
    for (let c = -W; c <= W + 1e-6; c += 0.6) {
      let cost = 0.2 * Math.abs(c - line) + 0.08 * Math.abs(c - (k.tgt ?? k.lat)) - 0.03 * bend * c;
      for (const o of cars) {
        if (o === k || o.out) continue;
        const g = along(k.s, o.s);
        if (g > -KL && g < KL) {
          if (Math.abs(c - o.lat) < KW) cost += 40;
          else if ((o.lat - k.lat) * (c - o.lat) > 0 && Math.abs(o.lat - k.lat) < KW + 0.5) cost += 40;
        } else if (g >= KL && g < 60) {
          const closing = k.v - o.v, near = Math.max(0, KW + 0.4 - Math.abs(c - o.lat));
          if (near > 0 && (closing > -1 || g < 10)) cost += near * (1.5 + Math.max(0, closing) * 0.5) * (18 / Math.max(3, g));
        }
      }
      if (cost < bestC) { bestC = cost; best = c; }
    }
    k.tgt = (k.tgt ?? k.lat) + (best - (k.tgt ?? k.lat)) * Math.min(1, dt * 4);
    let want = pr.v[i]! * (1 - Math.min(0.15, Math.abs(k.lat - LINE[i]!) * Math.abs(kS[i]!) * 0.5));
    for (const o of cars) {
      if (o === k || o.out) continue;
      const g = along(k.s, o.s);
      if (g <= 0 || g > 60) continue;
      if (!(Math.abs(o.lat - k.lat) < KW || Math.abs(o.lat - k.tgt) < KW && g > KL)) continue;
      const room = g - KL - 0.8;
      want = Math.min(want, room <= 0 ? Math.max(0, o.v - 1) : Math.sqrt(Math.max(0, o.v) ** 2 + 2 * pr.plan * room));
    }
    if (k.v < want - 0.2) k.v = Math.min(want, k.v + pr.pull * Math.max(0.04, 1 - (k.v / pr.top) ** 3) * dt);
    else if (k.v > want + 0.2) k.v = Math.max(want, k.v - pr.brake * dt);
    else k.v = Math.max(0, k.v - 0.6 * dt);
    const maxVl = Math.min(5, 1 + 0.12 * k.v);
    let wantVl = Math.max(-maxVl, Math.min(maxVl, (k.tgt - k.lat) * 1.6));
    for (const o of cars) {
      if (o === k || o.out) continue;
      const g = along(k.s, o.s), dl = o.lat - k.lat;
      if (Math.abs(g) < KL && Math.abs(dl) < KW + 0.2 && Math.sign(wantVl) === Math.sign(dl)) wantVl = 0;
    }
    k.vl += Math.max(-pr.grip * 0.4 * dt, Math.min(pr.grip * 0.4 * dt, wantVl - k.vl));
    k.lat = Math.max(-W, Math.min(W, k.lat + k.vl * dt));
    k.kick *= Math.exp(-3 * dt);
    advance(k, k.v * dt, now);
  }
  separate(cars, now);
}
export function advance(k: RaceCar, ds: number, now: number, v = k.v) {
  k.s = ((k.s + ds) % TRACK_LENGTH + TRACK_LENGTH) % TRACK_LENGTH;
  k.dist += ds;
  if (k.finished === null && k.dist >= LAPS * TRACK_LENGTH) k.finished = now - Math.min(0.2, (k.dist - LAPS * TRACK_LENGTH) / Math.max(0.5, v));
}
export const goAt = (at: number) => at + GRID + COUNT;
/** Cars are solid to each other (NPCs only move here). */
function separate(cars: RaceCar[], now: number) {
  for (let a = 0; a < cars.length; a++) for (let b = a + 1; b < cars.length; b++) {
    const A = cars[a]!, B = cars[b]!;
    if (A.out || B.out) continue;
    const ds = along(A.s, B.s), dl = B.lat - A.lat, LEN = 4.9, WID = 2.05;
    if (Math.abs(ds) >= LEN || Math.abs(dl) >= WID) continue;
    const ox = LEN - Math.abs(ds), oy = WID - Math.abs(dl);
    const [back, front] = ds >= 0 ? [A, B] : [B, A];
    if (ox < oy * 1.6) {
      const push = ox / (back.npc && front.npc ? 2 : 1);
      if (back.npc) advance(back, -push, now);
      if (front.npc) advance(front, push * (back.npc ? 1 : 2), now);
      if (back.v > front.v) { const m = (back.v + front.v) / 2; if (back.npc) back.v = m; if (front.npc) front.v = m + 0.3; }
    } else {
      const sgn = dl >= 0 ? 1 : -1, push = oy / 2 + 0.01;
      if (A.npc) { A.lat -= sgn * push; A.vl = -sgn * 1.5; A.kick += -sgn * 0.2; }
      if (B.npc) { B.lat += sgn * push; B.vl = sgn * 1.5; B.kick += sgn * 0.2; }
    }
  }
}
/** Places: finished first by time, then by distance covered. */
export function order(cars: RaceCar[]) {
  return [...cars].sort((a, b) => (a.finished !== null && b.finished !== null ? a.finished - b.finished : a.finished !== null ? -1 : b.finished !== null ? 1 : b.dist - a.dist));
}
/** A player's car followed from where it is (a jump in s — cutting across the infield — never counts). */
export function followCar(k: RaceCar, u: number, v: number, speed: number, now: number) {
  let best = 0, bd = Infinity;
  for (let d = -60; d <= 60; d++) {
    const i = (idx(k.s) + d + N) % N, p = TRACK[i]!;
    const e = (p.u - u) ** 2 + (p.v - v) ** 2;
    if (e < bd) { bd = e; best = i; }
  }
  const p = TRACK[best]!;
  const ds = along(k.s, p.s);
  if (Math.abs(ds) < 25) advance(k, ds, now, speed);
  k.lat = (u - p.u) * -p.tv + (v - p.v) * p.tu;
  k.v = speed;
}
export { circuitPrize };
