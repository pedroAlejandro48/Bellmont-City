// Pure, browser-safe world config + generation (no randomness at module scope).
import { DAY_SECONDS, NIGHT_SECONDS, CYCLE } from "./dayLength";
export { DAY_SECONDS, NIGHT_SECONDS, CYCLE, OLD_CYCLE } from "./dayLength";
export const START_ELAPSED = 45; // early morning

export const BLOCK = 40;
export const STREET = 12;
export const PITCH = BLOCK + STREET;
export const N = 21;
export const HALF = Math.floor(N / 2);
/** Avenues around the park are 12 m wider than streets, pushing every block past them out by that much. */
const AVENUE_EXTRA = 12;
export const WORLD_HALF = HALF * PITCH + PITCH / 2 + AVENUE_EXTRA;
/** The city's street surface: a square reaching the outer edge of the ring road. */
export const CITY_GROUND_SIZE = WORLD_HALF * 2 + 12;
export const SIDEWALK_H = 0.15;

export type TimeInfo = {
  day: number;
  isDay: boolean;
  progress: number; // 0..1 through current day or night
  angle: number;
  elevation: number; // sin(angle) of the visible body (sun by day, moon by night)
  darkness: number; // 0 bright day .. 1 night
  hours: number; // 0..24 clock
};

export function timeInfo(elapsed: number): TimeInfo {
  const t = ((elapsed % CYCLE) + CYCLE) % CYCLE;
  const isDay = t < DAY_SECONDS;
  const progress = isDay ? t / DAY_SECONDS : (t - DAY_SECONDS) / NIGHT_SECONDS;
  const angle = Math.PI * progress;
  const elevation = Math.sin(angle);
  // Twilight straddles both horizons; every light uses this continuous blend.
  const solarElevation = Math.sin(t / CYCLE * Math.PI * 2);
  const daylight = Math.max(0, Math.min(1, (solarElevation + 0.12) / 0.42));
  const darkness = 1 - daylight * daylight * (3 - 2 * daylight);
  const hours = isDay ? 6 + 12 * progress : (18 + 12 * progress) % 24;
  return { day: Math.floor(elapsed / CYCLE) + 1, isDay, progress, angle, elevation, darkness, hours };
}

export function formatClock(hours: number) {
  const h = Math.floor(hours);
  const m = Math.floor((hours - h) * 60);
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m.toString().padStart(2, "0")} ${ampm}`;
}

export function rng(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const PARK_SEED = 2026;
export const PARK_RING_RADIUS = 6;
export const PARK_PATH_WIDTH = 2;
export const PARK_OBELISK_HEIGHT = 1.8 * 5;
export const GREEN_BLOCK_CHANCE = 0.02;
export const SIDEWALK_TREE_CENTER = 17.65;
export const TREE_BED_RADIUS = 1.5;
export const SIDEWALK_CANOPY_RADIUS = 2.15;
/** The ground floor is taller than the 3 m upper floors, leaving room for a shop sign above the doors. */
export const BUILDING_ENTRANCE = { doors: 2, accessible: false, floorHeight: 5 } as const;
export const PARK_CORNERS: [number, number][] = [[-17, -17], [17, -17], [17, 17], [-17, 17]];
export const PARK_BENCHES = PARK_CORNERS.map(([x, z]) => {
  const angle = Math.atan2(x, z);
  return { x: Math.sin(angle) * 12 + Math.cos(angle) * 2.2, z: Math.cos(angle) * 12 - Math.sin(angle) * 2.2, rot: angle - Math.PI / 2 };
});
export const PARK_TREES = PARK_CORNERS.flatMap(([x, z], i) => [
  { x: Math.sign(x) * 13, z: Math.sign(z) * 6.5, rot: i * 1.4, s: 1, sidewalk: false },
  { x: Math.sign(x) * 6.5, z: Math.sign(z) * 13, rot: i * 1.8, s: 1, sidewalk: false },
]);

export const PARK_ARCH = { z: 14.2, spring: 1.4, inner: 1.65, outer: 2.2, depth: 0.75, height: 3.6 } as const;
export const BENCH_SIT_SECONDS = 0.5;
export const BENCH_STAND_SECONDS = 0.5;
export const BENCH_REACH = 1;
export const BENCH_SEATS = PARK_BENCHES.flatMap((b, bench) => [-0.62, 0.62].map((side, slot) => ({
  id: bench * 2 + slot, bench, slot, x: b.x + Math.cos(b.rot) * side,
  z: b.z - Math.sin(b.rot) * side, yaw: b.rot,
})));
/**
 * Sitting down on a bench seat, sitting, or standing up from it, `t` (0..1) of the way through that phase: where
 * the body is and how seated it is (0 standing .. 1 sat). The seated pelvis rests 10 cm behind the seat's centre
 * (back against the backrest); the stand-off point in front keeps the shins clear of the slats. Shared by players
 * and NPCs so both move the same.
 */
export function benchPose(seat: { x: number; z: number; yaw: number }, phase: "sit" | "seated" | "stand", t: number, origin: { x: number; z: number }, originYaw: number) {
  const smooth = (n: number) => { const v = Math.max(0, Math.min(1, n)); return v * v * (3 - 2 * v); };
  const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
  const fx = Math.sin(seat.yaw), fz = Math.cos(seat.yaw);
  const restX = seat.x - fx * 0.1, restZ = seat.z - fz * 0.1, frontX = seat.x + fx * 0.42, frontZ = seat.z + fz * 0.42;
  if (phase === "sit") {
    const step = smooth(t / 0.35), seated = smooth((t - 0.3) / 0.7);
    const ax = lerp(origin.x, frontX, step), az = lerp(origin.z, frontZ, step);
    const angle = Math.atan2(Math.sin(seat.yaw - originYaw), Math.cos(seat.yaw - originYaw));
    return { x: lerp(ax, restX, seated), z: lerp(az, restZ, seated), yaw: originYaw + angle * smooth(t / 0.3), seated };
  }
  if (phase === "stand") {
    const seated = 1 - smooth(t / 0.75), out = smooth((t - 0.6) / 0.4) * 0.1;
    return { x: lerp(frontX, restX, seated) + fx * out, z: lerp(frontZ, restZ, seated) + fz * out, yaw: seat.yaw, seated };
  }
  return { x: restX, z: restZ, yaw: seat.yaw, seated: 1 };
}
/**
 * How a body sits `seated` (0..1) of the way onto a bench: thighs level on the seat (their undersides on the
 * slats), shins down, a forward lean while lowering, and straight arms from the shoulders to the knees.
 */
export function benchJoints(seated: number) {
  const bend = Math.sin(seated * Math.PI);
  return { hip: -1.57 * seated, knee: 1.57 * seated, lean: 0.42 * bend, riderOffset: (BENCH_SEAT_TOP + 0.077 - 0.95) * seated, shoulder: -0.62 * seated - 0.35 * bend, elbow: -0.06 * seated, hands: seated };
}
export function nearestBenchSeat(x: number, z: number, occupied: ReadonlyMap<number, string>, owner = "player") {
  let nearest: typeof BENCH_SEATS[number] | null = null, distance = BENCH_REACH;
  for (const seat of BENCH_SEATS) {
    if (occupied.has(seat.id) && occupied.get(seat.id) !== owner) continue;
    const d = Math.hypot(x - seat.x - Math.sin(seat.yaw) * 0.45, z - seat.z - Math.cos(seat.yaw) * 0.45);
    if (d <= distance) { distance = d; nearest = seat; }
  }
  return nearest;
}
export type SolidBox = { x: number; z: number; hx: number; hz: number; yaw: number };
/**
 * Vintage lamp posts along the park's paths: two along each diagonal path (on the side away from its bench),
 * two flanking the entrance path, and three around the ring (the entrance side stays open).
 */
export const PARK_LAMPS: { x: number; z: number }[] = [
  ...PARK_CORNERS.flatMap(([cx, cz]) => {
    const a = Math.atan2(cx, cz), off = -1.5;
    return [9.5, 15.5].map((r) => ({ x: Math.sin(a) * r + Math.cos(a) * off, z: Math.cos(a) * r - Math.sin(a) * off }));
  }),
  { x: 1.6, z: 10 }, { x: -1.6, z: 10 },
  ...[Math.PI / 2, Math.PI, -Math.PI / 2].map((a) => ({ x: Math.sin(a) * 7.7, z: Math.cos(a) * 7.7 })),
];
export const PARK_LAMP_HEIGHT = 3.1;
/** Four small floodlights set in the ground around the obelisk's plinth, aimed up at it. */
export const OBELISK_UPLIGHTS = [0, 1, 2, 3].map((i) => { const a = Math.PI / 4 + i * Math.PI / 2; return { x: Math.sin(a) * 2.3, z: Math.cos(a) * 2.3 }; });
export const PARK_SOLIDS: SolidBox[] = [
  ...PARK_BENCHES.map((b) => ({ x: b.x, z: b.z, hx: 1.3, hz: 0.4, yaw: b.rot })),
  { x: 0, z: 0, hx: 1.25, hz: 1.25, yaw: 0 },
  ...PARK_LAMPS.map((l) => ({ x: l.x, z: l.z, hx: 0.12, hz: 0.12, yaw: 0 })),
  ...[-1, 1].map((side) => ({ x: side * (PARK_ARCH.inner + PARK_ARCH.outer) / 2, z: PARK_ARCH.z, hx: (PARK_ARCH.outer - PARK_ARCH.inner) / 2, hz: PARK_ARCH.depth / 2, yaw: 0 })),
];
// Bench geometry is modelled in absolute height on the raised park ground; these are heights above that ground.
export const BENCH_SEAT_TOP = 0.7425 - SIDEWALK_H;
export const BENCH_BACK_TOP = 1.44 - SIDEWALK_H;
/** Height above ground of the bench surface under feet at (x, z) that is at or below feetY (+ small step), else 0. */
export function benchStandHeight(x: number, z: number, feetY: number) {
  let best = 0;
  for (const b of PARK_BENCHES) {
    const c = Math.cos(b.rot), s = Math.sin(b.rot), dx = x - b.x, dz = z - b.z;
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) > 1.25) continue;
    if (Math.abs(lz) < 0.33 && feetY >= BENCH_SEAT_TOP - 0.08) best = Math.max(best, BENCH_SEAT_TOP);
    // Backrest top cap board is 26cm deep: a small forward hop lands on it, one more step drops off.
    if (Math.abs(lz + 0.32) < 0.13 && feetY >= BENCH_BACK_TOP - 0.08) best = Math.max(best, BENCH_BACK_TOP);
  }
  return best;
}
/** Thin backrest walls: solid until the feet are above the backrest top (too high to jump from the ground). */
export const BENCH_BACKRESTS: SolidBox[] = PARK_BENCHES.map((b) => ({ x: b.x - Math.sin(b.rot) * 0.32, z: b.z - Math.cos(b.rot) * 0.32, hx: 1.25, hz: 0.0425, yaw: b.rot }));
/** Minimum translation out of an oriented obstacle, shared by feet and bike. */
export function circleBoxPush(x: number, z: number, radius: number, box: SolidBox): [number, number] {
  // Clearly apart (further than the box's half-diagonal plus the radius on either axis): nothing to do.
  if (Math.abs(x - box.x) > box.hx + box.hz + radius || Math.abs(z - box.z) > box.hx + box.hz + radius) return [0, 0];
  const c = Math.cos(box.yaw), s = Math.sin(box.yaw), dx = x - box.x, dz = z - box.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  const nx = Math.max(-box.hx, Math.min(box.hx, lx)), nz = Math.max(-box.hz, Math.min(box.hz, lz));
  let px = lx - nx, pz = lz - nz;
  const d = Math.hypot(px, pz);
  if (d >= radius) return [0, 0];
  if (d > 0.00001) { px *= (radius - d) / d; pz *= (radius - d) / d; }
  else if (box.hx - Math.abs(lx) < box.hz - Math.abs(lz)) { px = (lx >= 0 ? 1 : -1) * (box.hx - Math.abs(lx) + radius); pz = 0; }
  else { px = 0; pz = (lz >= 0 ? 1 : -1) * (box.hz - Math.abs(lz) + radius); }
  return [px * c + pz * s, -px * s + pz * c];
}
export const PERSON_MASS = 81;
export const SCOOTER_MASS = 110;
export function bikePushShare() { return PERSON_MASS / (PERSON_MASS + SCOOTER_MASS); }

/**
 * Streets are 12 m wide with one 6 m lane each way. Four avenues ring the park (at ±MAIN_ROAD_CENTER on each
 * axis) with two 6 m lanes each way, so they are 24 m wide; every block past them is pushed out 12 m, so all
 * blocks stay full size. The avenues at +MAIN_ROAD_CENTER are the main roads: they carry on into the
 * countryside.
 */
export const ROAD_LANE_WIDTH = 6;
export const MAIN_ROAD_WIDTH = 4 * ROAD_LANE_WIDTH;
export const MAIN_ROAD_CENTER = PITCH / 2 - STREET / 2 + MAIN_ROAD_WIDTH / 2;
/** Free road kept between vehicles placed near each other (m): over two bus lengths, so traffic starts spread out. */
export const TRAFFIC_SPAWN_GAP = 25;
/** The gap a moving vehicle keeps behind the one ahead before it stops (m): one bus length. */
export const TRAFFIC_FOLLOW_GAP = 11.1;
export function roadLaneOffsets(main: boolean) { return main ? [ROAD_LANE_WIDTH / 2, ROAD_LANE_WIDTH * 1.5] : [ROAD_LANE_WIDTH / 2]; }
/** Centre line of street k across one axis (k = 0 and k = -1 are the avenues either side of the park). */
export function streetCenter(k: number) {
  if (k === 0) return MAIN_ROAD_CENTER;
  if (k === -1) return -MAIN_ROAD_CENTER;
  return k * PITCH + PITCH / 2 + (k > 0 ? AVENUE_EXTRA : -AVENUE_EXTRA);
}
/** A four-lane avenue (either side of the park), as opposed to a two-lane street. */
export const isAvenue = (center: number) => Math.abs(Math.abs(center) - MAIN_ROAD_CENTER) < 0.1;
export function streetHalfWidth(center: number) { return isAvenue(center) ? MAIN_ROAD_WIDTH / 2 : STREET / 2; }
/** The grid index of the street (or block) nearest to t, roughly; neighbours cover the rest. */
const gridGuess = (t: number) => Math.round((t - PITCH / 2 - Math.sign(t) * AVENUE_EXTRA) / PITCH);
/** The street centres around coordinate t, in order. */
function streetsNear(t: number) {
  const k = gridGuess(t);
  return [k - 2, k - 1, k, k + 1, k + 2].map(streetCenter);
}
/** The nearest street centre to t across one axis. */
export function nearestStreet(t: number) {
  return streetsNear(t).reduce((best, c) => (Math.abs(c - t) < Math.abs(best - t) ? c : best));
}
/** The next street centre strictly ahead of t when moving in `dir`. */
export function nextStreet(t: number, dir: 1 | -1) {
  const k = gridGuess(t);
  const candidates = [k - 2, k - 1, k, k + 1, k + 2, k + 3].map(streetCenter);
  return dir === 1 ? Math.min(...candidates.filter((c) => c > t + 1e-6)) : Math.max(...candidates.filter((c) => c < t - 1e-6));
}
/** The middle of block i across one axis (block 0 is the park). */
export function blockCenter(i: number) { return i * PITCH + Math.sign(i) * AVENUE_EXTRA; }
/** Where block i spans across one axis: always a full 40 m. */
export function blockSpan(i: number): [number, number] {
  const c = blockCenter(i);
  return [c - BLOCK / 2, c + BLOCK / 2];
}
/** The block whose middle is nearest to t. */
export function blockIndex(t: number) {
  const i = Math.round(t / PITCH);
  return [i - 1, i, i + 1].reduce((best, k) => (Math.abs(blockCenter(k) - t) < Math.abs(blockCenter(best) - t) ? k : best));
}
export function roadLane(axis: "x" | "z", dir: 1 | -1, center: number, slot = 0) {
  const main = isAvenue(center);
  const offset = roadLaneOffsets(main)[slot] ?? 3;
  return center + (axis === "x" ? dir : -dir) * offset;
}
export function isTrafficRoad(x: number, z: number, seed: number) {
  if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF + 6) return isWildernessRoad(x, z, seed, MAIN_ROAD_WIDTH / 2);
  if (inKartSquare(x, z)) return false;
  const onStreet = (v: number) => { const c = nearestStreet(v); return Math.abs(v - c) <= streetHalfWidth(c); };
  return onStreet(x) || onStreet(z) || Math.abs(Math.abs(x) - WORLD_HALF) <= 6 || Math.abs(Math.abs(z) - WORLD_HALF) <= 6;
}
/** (Out on a country road, where traffic is fast, vehicles are placed at least COUNTRY_SPAWN_GAP apart.) */
export const COUNTRY_SPAWN_GAP = 45;
export function trafficSpawnClear(x: number, z: number, length: number, all: { x: number; z: number; kind: VehicleKind; size?: VehicleDims | undefined }[], gap = TRAFFIC_SPAWN_GAP) {
  return all.every((v) => Math.hypot(x - v.x, z - v.z) >= (length + vehicleSize(v)[0]) / 2 + gap);
}

// ---------- traffic lights ----------

/** One in-game minute in real seconds (12 in-game hours of daylight take DAY_SECONDS). */
export const GAME_MINUTE = DAY_SECONDS / (12 * 60);
/** Signal timing, in in-game minutes: green, then yellow, then red for as long as the other road's green and yellow. */
export const SIGNAL = { green: 7, yellow: 3, red: 10 } as const;
export type Signal = "green" | "yellow" | "red";
/**
 * The light for traffic moving along `axis` at a signalled intersection. The two roads alternate: while one has
 * green then yellow, the other has red.
 */
export function signalState(axis: "x" | "z", elapsed: number): Signal {
  const cycle = (SIGNAL.green + SIGNAL.yellow + SIGNAL.red) * GAME_MINUTE;
  const t = (((elapsed + (axis === "z" ? (SIGNAL.green + SIGNAL.yellow) * GAME_MINUTE : 0)) % cycle) + cycle) % cycle;
  return t < SIGNAL.green * GAME_MINUTE ? "green" : t < (SIGNAL.green + SIGNAL.yellow) * GAME_MINUTE ? "yellow" : "red";
}
/** Street indices with lights where they cross an avenue: the avenues themselves, then every third street out. */
export const SIGNAL_STREETS = [0, 3, 6, 9, -1, -4, -7, -10];
const signalStreet = (center: number) => SIGNAL_STREETS.some((k) => Math.abs(streetCenter(k) - center) < 0.1);
/** A signalled intersection: an avenue crossing one of the signal streets (x, z are the two roads' centre lines). */
export function isSignalled(x: number, z: number) {
  return (isAvenue(x) && signalStreet(z)) || (isAvenue(z) && signalStreet(x));
}
/** Every signalled intersection in the city. */
export const SIGNALLED: [number, number][] = SIGNAL_STREETS.flatMap((k) => SIGNAL_STREETS.map((j) => [streetCenter(k), streetCenter(j)] as [number, number]))
  .filter(([x, z]) => isSignalled(x, z));
/** Zebra crossings sit this far out from the crossing road's kerb, and are this wide. */
export const CROSSWALK = { gap: 0.4, width: 3.2 };
/** The four crossings around a signalled intersection, as boxes (centre and half sizes). */
export function crosswalks(x: number, z: number) {
  const hx = streetHalfWidth(x), hz = streetHalfWidth(z);
  const mid = CROSSWALK.gap + CROSSWALK.width / 2, half = CROSSWALK.width / 2;
  return [
    { x: x - hx - mid, z, hx: half, hz, across: "z" as const }, { x: x + hx + mid, z, hx: half, hz, across: "z" as const },
    { x, z: z - hz - mid, hx, hz: half, across: "x" as const }, { x, z: z + hz + mid, hx, hz: half, across: "x" as const },
  ];
}
/** Whether (px, pz) is on a zebra crossing (of the signalled intersections near it). */
export function onCrosswalk(px: number, pz: number) {
  const x = nearestStreet(px), z = nearestStreet(pz);
  for (const cx of [x, nearestStreet(px + 20), nearestStreet(px - 20)]) for (const cz of [z, nearestStreet(pz + 20), nearestStreet(pz - 20)]) {
    if (!isSignalled(cx, cz)) continue;
    if (crosswalks(cx, cz).some((c) => Math.abs(px - c.x) <= c.hx && Math.abs(pz - c.z) <= c.hz)) return true;
  }
  return false;
}
/** Where vehicles on a road crossing at `cross` stop: the near edge of its crossing, from the crossing's centre line. */
export const stopLineFrom = (cross: number) => streetHalfWidth(cross) + CROSSWALK.gap + CROSSWALK.width + 0.4;

/** Signal poles stand this tall; their arm reaches out over the road with a street lamp and the lights under it. */
export const SIGNAL_POLE = { height: 6.6, arm: 6.3, head: 5.75 };
/**
 * The signal for each approach to each signalled intersection: a pole on the far right-hand corner (as the
 * driver sees it), its arm reaching back over the approaching lanes, the lights hung under the lamp at its tip.
 * `fx, fz` is the approaching traffic's direction; the lights face against it.
 */
export const SIGNAL_POLES = SIGNALLED.flatMap(([cx, cz]) => (["x", "z"] as const).flatMap((axis) => ([1, -1] as const).map((dir) => {
  const fx = axis === "x" ? dir : 0, fz = axis === "z" ? dir : 0, rx = -fz, rz = fx;
  const crossHalf = streetHalfWidth(axis === "x" ? cx : cz), roadHalf = streetHalfWidth(axis === "x" ? cz : cx);
  const out = crossHalf + CROSSWALK.gap + CROSSWALK.width + 2.6, side = roadHalf + 1.3, tip = roadHalf * 0.45;
  return { axis, dir, fx, fz, rx, rz, x: cx + fx * out + rx * side, z: cz + fz * out + rz * side, tipX: cx + fx * out + rx * tip, tipZ: cz + fz * out + rz * tip, reach: side - tip };
})));

export type Building = { x: number; z: number; w: number; d: number; h: number; variant: number; restaurant?: RestaurantKind; venue?: VenueKind; door?: "x" | "z" };

/** Places with a room you walk into on the ground floor besides the restaurants: the shops, the police and the
 * hospital. Each is in a fixed block by the park, in its building nearest the park. */
export type VenueKind = "grocery" | "clothing" | "bikes" | "gym" | "hospital" | "police" | "salon" | "dealer" | "apartments";
export const VENUE_BLOCKS: Record<Exclude<VenueKind, "apartments">, [number, number]> = {
  grocery: [0, -1], clothing: [1, 0], bikes: [-1, 0], gym: [0, 1], hospital: [1, 1], police: [-1, -1], salon: [1, -1], dealer: [-1, 1],
};
const VENUE_AT = new Map(Object.entries(VENUE_BLOCKS).map(([k, [i, j]]) => [`${i},${j}`, k as VenueKind]));
/** The six apartment buildings' blocks (one building in each: 15 floors, the lobby on the ground floor). */
/** Every apartment building is this wide and deep. Its garage's two lanes (GARAGE_LANES, in the building's full
 * entrance frame: +x to the right seen from the street) take its ground floor from LANE0 (the left lane wall's outer
 * face) to its right edge, as far back as WELL_Z: there the ramp is deep enough to run on under the lobby, which
 * fills the rest of the ground floor — the strip left of the lanes (its door) and everything behind WELL_Z. */
export const APT_SIZE = 14.5;
export const GARAGE_LANES = { laneX0: -4.4, divX0: 1.2, divX1: 1.45, laneX1: 7.05, wallT: 0.2, wellZ: -7 } as const;
/** The lobby's door: the middle of the strip between the building's left wall and the lanes' wall. */
export const LOBBY_DOOR_X = (-APT_SIZE / 2 + 0.2 + GARAGE_LANES.laneX0 - GARAGE_LANES.wallT) / 2;
export const APARTMENT_BLOCKS: [number, number][] = [[2, -2], [-2, 2], [3, 1], [-3, -1], [1, 3], [-1, -3]];
const APARTMENT_AT = new Set(APARTMENT_BLOCKS.map(([i, j]) => `${i},${j}`));
/**
 * The six free parking lots: each takes the place of its block's outer-corner building (the one farthest from the
 * park). A driveway crosses the sidewalk on the block's x side (away from the park) to a ramp in the road's gutter;
 * an aisle runs in from it with a row of six spots on each side, lit by four tall light poles.
 */
export const PARKING_BLOCKS: [number, number][] = [[2, 0], [-2, 0], [0, 2], [0, -2], [3, -3], [-3, 3]];
export type ParkingSpot = { x: number; z: number; yaw: number };
export type ParkingLot = {
  i: number; j: number; qx: number; qz: number;
  /** The paved lot (world rect, on the block at sidewalk height). */
  x0: number; x1: number; z0: number; z1: number;
  /** The driveway across the sidewalk and the ramp down into the road (world rects). */
  drive: { x0: number; x1: number; z0: number; z1: number };
  ramp: CurbRamp;
  spots: ParkingSpot[];
  poles: { x: number; z: number; face: number }[];
  /** The entrance's middle at the kerb, and the P sign beside the driveway. */
  gate: { x: number; z: number }; sign: { x: number; z: number; yaw: number };
  /** The solid little things on it (world rects, `top` their height): the wheel stops and the kerbs along its
   * sidewalk sides. A wheel rolls up onto them (floorHeight). */
  bumps: LotBump[];
};
export type LotBump = { x0: number; x1: number; z0: number; z1: number; top: number; kind: "stop" | "kerb" };
/** A ramp in the sidewalk from its top down to the road at the kerb line: `top`/`foot` along `axis` (x or z). */
/** A driveway ramp in a sidewalk: from the road (y 0) at `foot` to `h` (the sidewalk's height unless given — an
 * apartment garage's cut goes down instead) at `top`. */
export type CurbRamp = { x0: number; x1: number; z0: number; z1: number; top: number; foot: number; axis?: "x" | "z"; h?: number };
/** How far into the sidewalk a driveway's ramp starts (it ends at the kerb line, level with the road). */
export const CURB_RAMP = 1.5;
/** Lot measurements from the block's middle (block-local, toward the lot's corner): paved 0.5..16 both ways. */
export const LOT = { inner: 0.5, outer: 16, row: 5, aisle0: 5.5, aisle1: 11, spots: 5, pole: 9 };
/** The wheel stops' and the lot kerbs' height above the lot (and their depth across). */
export const LOT_BUMP = { h: 0.12, d: 0.22, stopLen: 1.7 };
export function parkingLot(i: number, j: number): ParkingLot {
  const cx = blockCenter(i), cz = blockCenter(j), qx = Math.sign(i) || 1, qz = Math.sign(j) || 1;
  const X = (u: number) => cx + qx * u, Z = (v: number) => cz + qz * v;
  const rect = (u0: number, u1: number, v0: number, v1: number) => ({ x0: Math.min(X(u0), X(u1)), x1: Math.max(X(u0), X(u1)), z0: Math.min(Z(v0), Z(v1)), z1: Math.max(Z(v0), Z(v1)) });
  const lot = rect(LOT.inner, LOT.outer, LOT.inner, LOT.outer);
  const drive = rect(LOT.outer, BLOCK / 2 - CURB_RAMP, LOT.aisle0, LOT.aisle1);
  const ramp = { ...rect(BLOCK / 2 - CURB_RAMP, BLOCK / 2, LOT.aisle0, LOT.aisle1), top: X(BLOCK / 2 - CURB_RAMP), foot: X(BLOCK / 2) };
  const w = (LOT.outer - LOT.inner) / LOT.spots, spots: ParkingSpot[] = [];
  for (let k = 0; k < LOT.spots; k++) {
    const u = LOT.inner + w * (k + 0.5);
    // Nose in, toward the row's back edge.
    spots.push({ x: X(u), z: Z(LOT.inner + LOT.row / 2), yaw: qz > 0 ? Math.PI : 0 });
    spots.push({ x: X(u), z: Z(LOT.outer - LOT.row / 2), yaw: qz > 0 ? 0 : Math.PI });
  }
  const poles = [LOT.inner + w, LOT.outer - w].flatMap((u) => [
    { x: X(u), z: Z(LOT.inner - 0.25), face: qz > 0 ? 0 : Math.PI },
    { x: X(u), z: Z(LOT.outer + 0.25), face: qz > 0 ? Math.PI : 0 },
  ]);
  const mid = (LOT.aisle0 + LOT.aisle1) / 2;
  // The wheel stops 0.75 m in from each bay's back; kerbs along the lot's two sidewalk sides (not the driveway).
  const top = SIDEWALK_H + LOT_BUMP.h, hd = LOT_BUMP.d / 2, bumps: LotBump[] = [];
  for (const back of [LOT.inner + 0.75, LOT.outer - 0.75])
    for (let k = 0; k < LOT.spots; k++) { const u = LOT.inner + w * (k + 0.5); bumps.push({ ...rect(u - LOT_BUMP.stopLen / 2, u + LOT_BUMP.stopLen / 2, back - hd, back + hd), top, kind: "stop" }); }
  const edge = LOT.outer + 0.11;
  bumps.push({ ...rect(LOT.inner, edge + hd, edge - hd, edge + hd), top, kind: "kerb" });
  bumps.push({ ...rect(edge - hd, edge + hd, LOT.inner, LOT.aisle0), top, kind: "kerb" });
  bumps.push({ ...rect(edge - hd, edge + hd, LOT.aisle1, edge - hd), top, kind: "kerb" });
  return { i, j, qx, qz, ...lot, drive, ramp, spots, poles, gate: { x: X(BLOCK / 2), z: Z(mid) }, sign: { x: X(BLOCK / 2 - 0.8), z: Z(LOT.aisle1 + 0.6), yaw: 0 }, bumps };
}
export const PARKING_LOTS = PARKING_BLOCKS.map(([i, j]) => parkingLot(i, j));
const LOT_AT = new Map(PARKING_LOTS.map((l) => [`${l.i},${l.j}`, l]));
export const parkingLotAt = (i: number, j: number) => LOT_AT.get(`${i},${j}`);
/** Kerb ramps in the road (driveways into lots): their height at (x, z), or null when not on one. */
const CURB_RAMPS: CurbRamp[] = [];
export function addCurbRamp(r: CurbRamp) { CURB_RAMPS.push(r); }
export const curbRamps = (): readonly CurbRamp[] => CURB_RAMPS;
/** More driveways nothing may stand on (the apartment garages' — garage.ts adds them). */
const DRIVE_CLEAR: { x0: number; x1: number; z0: number; z1: number }[] = [];
export function addDriveClear(r: { x0: number; x1: number; z0: number; z1: number }) { DRIVE_CLEAR.push(r); }
for (const l of PARKING_LOTS) addCurbRamp(l.ramp);
/** A ramp's height share 0..1 from its foot (0) to its top (1): eased at both ends, so it rolls smoothly on and off. */
export function rampProfile(k: number) { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); }
/** The top of a parking lot's wheel stop or kerb at (x, z), or null when not on one. */
export function lotBumpHeight(x: number, z: number) {
  for (const l of PARKING_LOTS) {
    if (x < l.x0 - 0.5 || x > l.x1 + 0.5 || z < l.z0 - 0.5 || z > l.z1 + 0.5) continue;
    for (const b of l.bumps) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b.top;
  }
  return null;
}
export function curbRampHeight(x: number, z: number) {
  for (const r of CURB_RAMPS) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return (r.h ?? SIDEWALK_H) * rampProfile(((r.axis === "z" ? z : x) - r.foot) / (r.top - r.foot));
  return null;
}
/**
 * Bellmont Motors, the dealership: the street half of block DEALER_BLOCK (away from the park) — the office (a venue
 * room with the salesperson's desk) in its street corner, a row of ten car bays along the back (one per model,
 * noses to the street), four bike bays by the office, the spot where a bought car is waiting, and a driveway out
 * across the sidewalk with a ramp into the road. Lit by four tall poles like the parking lots.
 */
export const DEALER_BLOCK: [number, number] = [-1, 1];
export type DealerLot = {
  office: { x: number; z: number; w: number; d: number };
  paved: { x0: number; x1: number; z0: number; z1: number }[];
  cars: ParkingSpot[]; bikes: ParkingSpot[]; spawn: ParkingSpot;
  drive: { x0: number; x1: number; z0: number; z1: number }; ramp: CurbRamp;
  poles: { x: number; z: number; face: number }[];
};
export const DEALER: DealerLot = (() => {
  const cx = blockCenter(DEALER_BLOCK[0]), cz = blockCenter(DEALER_BLOCK[1]), q = Math.sign(DEALER_BLOCK[1]) || 1;
  const X = (u: number) => cx + u, Z = (v: number) => cz + q * v, face = q > 0 ? 0 : Math.PI;
  const rect = (u0: number, u1: number, v0: number, v1: number) => ({ x0: Math.min(X(u0), X(u1)), x1: Math.max(X(u0), X(u1)), z0: Math.min(Z(v0), Z(v1)), z1: Math.max(Z(v0), Z(v1)) });
  const officeV = [10.8, 15.9] as const, officeU = [5, 15.6] as const;
  return {
    office: { x: X((officeU[0] + officeU[1]) / 2), z: Z((officeV[0] + officeV[1]) / 2), w: officeU[1] - officeU[0], d: officeV[1] - officeV[0] },
    paved: [rect(-16, officeU[0], 0.5, 16), rect(officeU[0], 16, 0.5, officeV[0])],
    // (The ten cars in a row; the 11th, the buggy, stands beside the bikes.)
    cars: [...Array.from({ length: 10 }, (_, k) => ({ x: X(-14.175 + k * 3.15), z: Z(3.5), yaw: face })), { x: X(1.5), z: Z(13.6), yaw: face }],
    bikes: Array.from({ length: 4 }, (_, k) => ({ x: X(-6.4 + k * 1.9), z: Z(13.4), yaw: face })),
    spawn: { x: X(-12.5), z: Z(10.4), yaw: face },
    drive: rect(-15.6, -9.4, 16, BLOCK / 2 - CURB_RAMP),
    ramp: { ...rect(-15.6, -9.4, BLOCK / 2 - CURB_RAMP, BLOCK / 2), top: Z(BLOCK / 2 - CURB_RAMP), foot: Z(BLOCK / 2), axis: "z" },
    poles: [{ x: X(-10.5), z: Z(0.25), face }, { x: X(0), z: Z(0.25), face }, { x: X(10.5), z: Z(0.25), face }, { x: X(2.6), z: Z(11.2), face: face + Math.PI }],
  };
})();
addCurbRamp(DEALER.ramp);
/**
 * The Go Karts Club (karting.ts holds its layout): four blocks in the northwest and the streets between them, one
 * square at sidewalk height from kerb to kerb. No traffic, no buildings, no NPCs' sidewalk loops in it.
 */
export const KART_BLOCKS: [number, number][] = [[-5, -5], [-4, -5], [-5, -4], [-4, -4]];
export const isKartBlock = (i: number, j: number) => (i === -5 || i === -4) && (j === -5 || j === -4);
export const KART_SQUARE = { cx: (blockCenter(-5) + blockCenter(-4)) / 2, cz: (blockCenter(-5) + blockCenter(-4)) / 2, half: BLOCK + STREET / 2 } as const;
export const inKartSquare = (x: number, z: number, pad = 0) => Math.abs(x - KART_SQUARE.cx) < KART_SQUARE.half + pad && Math.abs(z - KART_SQUARE.cz) < KART_SQUARE.half + pad;
/** An apartment building is 15 floors: the 5 m lobby, then fourteen 3 m floors. */
export const APT_HEIGHT = BUILDING_ENTRANCE.floorHeight + 14 * 3;
/** Blocks that are never parks (they hold places people go into, now or soon). */
const BUILT_BLOCKS = new Set([...VENUE_AT.keys(), ...APARTMENT_AT, ...PARKING_BLOCKS.map(([i, j]) => `${i},${j}`), "1,-1"]);
/** A ground floor that is a room people walk into (drawn and made solid as such). */
/** Bell Mall (the clothes store, mall.ts): two storeys — the shop, and floor 2 (MALL_UP + MALL_CLEAR + its roof). */
export const MALL_HEIGHT = BUILDING_ENTRANCE.floorHeight + 3.4 + 0.4;
export const openGroundFloor = (b: Building) => !!(b.restaurant || b.venue);

export type RestaurantKind = "cafe" | "pizza" | "fine" | "burger";
/** The city's four restaurants, with their opening hours on the 24 h clock (`closes` 24 = open all day). */
export const RESTAURANTS: Record<RestaurantKind, { name: string; food: string; opens: number; closes: number }> = {
  cafe: { name: "Morning Bell Café", food: "Coffee · Pastries · Breakfast", opens: 6, closes: 17 },
  pizza: { name: "Nonna Lucia's", food: "Pizzeria", opens: 11, closes: 20 },
  fine: { name: "Hanami", food: "Japanese Fine Dining", opens: 12, closes: 22 },
  burger: { name: "Big Bell Burgers", food: "Open 24 hours", opens: 0, closes: 24 },
};
export const RESTAURANT_KINDS = Object.keys(RESTAURANTS) as RestaurantKind[];
export function restaurantOpen(kind: RestaurantKind, hours: number) {
  const { opens, closes } = RESTAURANTS[kind];
  return hours >= opens && hours < closes;
}
/** Shops with opening hours (the others are always open). */
export const VENUE_HOURS: Partial<Record<VenueKind, { opens: number; closes: number }>> = { grocery: { opens: 6, closes: 23 } };
/** A business's hours (null: always open): a restaurant by its kind, a shop by its venue. */
export function businessHours(b: { kind: RestaurantKind; venue?: VenueKind | undefined }): { opens: number; closes: number } | null {
  const h = b.venue ? VENUE_HOURS[b.venue] : RESTAURANTS[b.kind];
  return h && !(h.opens === 0 && h.closes === 24) ? h : null;
}
export function businessOpen(b: { kind: RestaurantKind; venue?: VenueKind | undefined }, hours: number) {
  const h = businessHours(b);
  return !h || (hours >= h.opens && hours < h.closes);
}
/** "6 AM", "11 PM". */
export const clockHour = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h % 24 < 12 ? "AM" : "PM"}`;
const blockRandom = (seed: number, i: number, j: number) => rng(i === 0 && j === 0 ? PARK_SEED : seed ^ Math.imul(i + 101, 73856093) ^ Math.imul(j + 101, 19349663));
/** Every block holds a 2×2 of buildings, listed by column (x) then row (z). */
const buildingColumns = (_size: number) => [-8, 8];
/** The blocks across the avenues from the park, one on each side. */
const PARK_NEIGHBOURS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
/**
 * The four restaurants: one in each block across the avenues from the park, in one of its two buildings
 * facing the park, with the door on the park side. Which goes where is shuffled per world (from its seed, so
 * every player in a world, and every streamed piece of it, agrees).
 */
export function restaurantSpots(seed: number) {
  const r = rng(seed ^ 0x7e57a0);
  const kinds = [...RESTAURANT_KINDS];
  for (let i = kinds.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!]; }
  const spots = new Map<string, { index: number; kind: RestaurantKind; door: "x" | "z" }>();
  PARK_NEIGHBOURS.forEach(([i, j], n) => {
    // Building index = column * 2 + row; the park-facing pair is the column (or row) nearer the park.
    const facing = i === 1 ? [0, 1] : i === -1 ? [2, 3] : j === 1 ? [0, 2] : [1, 3];
    spots.set(`${i},${j}`, { index: facing[Math.floor(r() * 2)]!, kind: kinds[n]!, door: i !== 0 ? "x" : "z" });
  });
  return spots;
}
export type Prop = { x: number; z: number; rot: number; s: number; sidewalk?: boolean; /** Ground height (lamps on the country roads). */ y?: number };
export type City = {
  /** Block centres and sizes (w across x, d across z). */
  blocks: { x: number; z: number; w: number; d: number; park: boolean; /** One of the Go Karts Club's four (drawn as the club). */ club?: boolean }[];
  buildings: Building[];
  trees: Prop[];
  lamps: Prop[];
};

/** Spacing between the two stripes of a main road's double yellow centre line (m). */
export const DOUBLE_LINE_GAP = 0.34;

/** Local marking window: each orientation is bounded independently. */
export function cityRoadDashes(x: number, z: number) {
  // Streets: a dashed yellow centre line. Main roads: a double solid yellow centre line (`solid`, one entry per
  // stripe, each covering a full 6 m step) and dashed white lane dividers (`divider`).
  const dashes: { x: number; z: number; rot: number; divider?: boolean; solid?: boolean }[] = [];
  for (const axis of ["x", "z"] as const) {
    const along = axis === "x" ? x : z, across = axis === "x" ? z : x;
    const cell = blockIndex(across);
    for (let k = Math.max(-HALF - 1, cell - 4); k <= Math.min(HALF, cell + 4); k++) {
      const street = streetCenter(k);
      for (let p = Math.ceil(Math.max(-WORLD_HALF, along - 220) / 6) * 6; p < Math.min(WORLD_HALF, along + 220); p += 6) {
        // No markings inside intersections (nor over the zebra crossings around signalled ones).
        const cross = nearestStreet(p);
        const signalled = axis === "x" ? isSignalled(cross, street) : isSignalled(street, cross);
        if (Math.abs(p - cross) < streetHalfWidth(cross) + (signalled ? CROSSWALK.gap + CROSSWALK.width + 0.8 : 1)) continue;
        if (axis === "x" ? inKartSquare(p, street, 1) : inKartSquare(street, p, 1)) continue;
        const main = isAvenue(street);
        if (main) for (const offset of [-DOUBLE_LINE_GAP / 2, DOUBLE_LINE_GAP / 2]) dashes.push({ x: axis === "x" ? p : street + offset, z: axis === "x" ? street + offset : p, rot: axis === "x" ? 0 : Math.PI / 2, solid: true });
        else dashes.push({ x: axis === "x" ? p : street, z: axis === "x" ? street : p, rot: axis === "x" ? 0 : Math.PI / 2 });
        if (main) for (const offset of [-ROAD_LANE_WIDTH, ROAD_LANE_WIDTH]) dashes.push({ x: axis === "x" ? p : street + offset, z: axis === "x" ? street + offset : p, rot: axis === "x" ? 0 : Math.PI / 2, divider: true });
      }
    }
  }
  return dashes;
}

/** Whether block (i, j) is a park in this world (the same rule as generateCity, kept per seed). */
const PARK_MEMO = new Map<string, boolean>();
export function isParkBlock(seed: number, i: number, j: number): boolean {
  if (Math.abs(i) > HALF || Math.abs(j) > HALF) return false;
  const key = `${seed}|${i},${j}`;
  let v = PARK_MEMO.get(key);
  if (v === undefined) {
    const green = blockRandom(seed, i, j)() < GREEN_BLOCK_CHANCE;
    v = !isKartBlock(i, j) && ((i === 0 && j === 0) || (green && !restaurantSpots(seed).has(`${i},${j}`) && !BUILT_BLOCKS.has(`${i},${j}`)));
    if (PARK_MEMO.size > 4000) PARK_MEMO.clear();
    PARK_MEMO.set(key, v);
  }
  return v;
}
/** On a park's lawn in the city (the grass inside its 3.5 m paved margin; City.tsx grassMatrices). */
export function onParkLawn(x: number, z: number, seed: number): boolean {
  const i = blockIndex(x), j = blockIndex(z);
  if (!isParkBlock(seed, i, j)) return false;
  const [x0, x1] = blockSpan(i), [z0, z1] = blockSpan(j);
  return x > x0 + 3.5 && x < x1 - 3.5 && z > z0 + 3.5 && z < z1 - 3.5;
}
/** The streamed neighbourhood: every block within `radius` blocks of the focus (3 → 7 × 7 blocks). */
export function generateCity(seed = 1337, focusX = 0, focusZ = 0, radius = 3): City {
  const fi = blockIndex(focusX);
  const fj = blockIndex(focusZ);
  const city: City = { blocks: [], buildings: [], trees: [], lamps: [] };
  const restaurants = restaurantSpots(seed);
  for (let i = Math.max(-HALF, fi - radius); i <= Math.min(HALF, fi + radius); i++) {
    for (let j = Math.max(-HALF, fj - radius); j <= Math.min(HALF, fj + radius); j++) {
      const r = blockRandom(seed, i, j);
      const restaurant = restaurants.get(`${i},${j}`);
      const [x0, x1] = blockSpan(i), [z0, z1] = blockSpan(j);
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, bw = x1 - x0, bd = z1 - z0;
      const center = i === 0 && j === 0;
      // The blocks holding the restaurants are never parks.
      const green = r() < GREEN_BLOCK_CHANCE;
      const club = isKartBlock(i, j);
      const park = !club && (center || (green && !restaurant && !BUILT_BLOCKS.has(`${i},${j}`)));
      city.blocks.push({ x: cx, z: cz, w: bw, d: bd, park, ...(club ? { club } : {}) });
      const dist = Math.hypot(i, j);
      const first = city.buildings.length;
      if (club) { /* (the Go Karts Club: no buildings) */ }
      else if (!park) {
        for (const sx of buildingColumns(bw))
          for (const sz of buildingColumns(bd)) {
            const w = 11 + r() * 3.5;
            const d = 11 + r() * 3.5;
            const floors = Math.floor(3 + r() * (dist < 1.5 ? 18 : dist < 3 ? 10 : 6));
            // A taller ground floor, then 3 m floors above it.
            const building: Building = { x: cx + sx, z: cz + sz, w, d, h: floors * 3 + BUILDING_ENTRANCE.floorHeight - 3, variant: Math.floor(r() * 4) };
            if (restaurant && restaurant.index === city.buildings.length - first) { building.restaurant = restaurant.kind; building.door = restaurant.door; }
            city.buildings.push(building);
          }
        // A venue in this block: its building nearest the park (never the restaurant), the door toward the park.
        const venue = VENUE_AT.get(`${i},${j}`);
        if (venue === "dealer") {
          // The dealership takes the block's street half: its two buildings there give way to the lot and its office.
          const q = Math.sign(j) || 1;
          for (const b of city.buildings.slice(first).filter((b) => Math.sign(b.z - cz) === q)) city.buildings.splice(city.buildings.indexOf(b), 1);
          city.buildings.push({ x: DEALER.office.x, z: DEALER.office.z, w: DEALER.office.w, d: DEALER.office.d, h: BUILDING_ENTRANCE.floorHeight + 0.2, variant: 1, venue: "dealer", door: "z" });
        } else if (venue === "clothing") {
          // Threads takes the block's whole back side (away from the park): its two buildings there become one wide
          // building with the door in the middle of its long front, facing the street behind the block.
          const alongX = i !== 0, sign = alongX ? Math.sign(i) : Math.sign(j);
          const back = city.buildings.slice(first).filter((b) => (alongX ? b.x - cx : b.z - cz) * sign > 0 && !b.restaurant);
          if (back.length === 2) {
            const [a, b] = back as [Building, Building];
            const merged: Building = alongX
              ? { x: a.x, z: cz, w: Math.max(a.w, b.w), d: Math.abs(a.z - b.z) + Math.max(a.d, b.d), h: MALL_HEIGHT, variant: a.variant, venue: "clothing", door: "x" }
              : { x: cx, z: a.z, w: Math.abs(a.x - b.x) + Math.max(a.w, b.w), d: Math.max(a.d, b.d), h: MALL_HEIGHT, variant: a.variant, venue: "clothing", door: "z" };
            city.buildings.splice(city.buildings.indexOf(b), 1);
            city.buildings[city.buildings.indexOf(a)] = merged;
          }
        } else if (venue) {
          const own = city.buildings.slice(first).filter((b) => !b.restaurant).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
          if (own) { own.venue = venue; own.door = i !== 0 ? "x" : "z"; }
        }
        // A parking lot: the block's outer-corner building gives way to it (and the sidewalk props on its driveway).
        const lot = parkingLotAt(i, j);
        if (lot) {
          const gone = city.buildings.slice(first).find((b) => Math.sign(b.x - cx) === lot.qx && Math.sign(b.z - cz) === lot.qz);
          if (gone) city.buildings.splice(city.buildings.indexOf(gone), 1);
        }
        // An apartment building: the block's building nearest the park, 15 floors tall.
        if (APARTMENT_AT.has(`${i},${j}`)) {
          const own = city.buildings.slice(first).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
          if (own) { own.venue = "apartments"; own.h = APT_HEIGHT; own.w = APT_SIZE; own.d = APT_SIZE; }
        }
      } else if (!center) {
        const reach = (size: number) => Math.floor((size / 2 - 8) / 6);
        for (let a = -reach(bw); a <= reach(bw); a++)
          for (let b = -reach(bd); b <= reach(bd); b++)
            if (r() < 0.7)
              city.trees.push({ x: cx + a * 6 + (r() - 0.5) * 2, z: cz + b * 6 + (r() - 0.5) * 2, rot: r() * 6, s: 0.98 + r() * 0.04 });
      }
      // sidewalk props on each of the four edges
      const edges: [number, number, number][] = [
        [0, 1, 0],
        [0, -1, Math.PI],
        [1, 0, Math.PI / 2],
        [-1, 0, -Math.PI / 2],
      ];
      // Props sit the same distance in from each kerb, however wide the block.
      const inset = (size: number, fromEdge: number) => size / 2 - (BLOCK / 2 - fromEdge);
      for (const [ex, ez, rot] of edges) {
        // (The club's blocks have sidewalks only on its outside: the streets between them are the club's ground.)
        if (club && (ex !== 0 ? isKartBlock(i + ex, j) : isKartBlock(i, j + ez))) continue;
        const along = ex !== 0 ? bd : bw;
        for (const k of [-1, 1].map((sign) => sign * Math.min(15, along / 2 - 5))) {
          const px = ex !== 0 ? cx + ex * inset(bw, 19.2) : cx + k;
          const pz = ez !== 0 ? cz + ez * inset(bd, 19.2) : cz + k;
          city.lamps.push({ x: px, z: pz, rot, s: 1 });
        }
        for (const k of [-6, 6]) {
          // Center the full bed in the pavement between buildings and curb.
          const px = ex !== 0 ? cx + ex * inset(bw, SIDEWALK_TREE_CENTER) : cx + k;
          const pz = ez !== 0 ? cz + ez * inset(bd, SIDEWALK_TREE_CENTER) : cz + k;
          city.trees.push({ x: px, z: pz, rot: r() * 6, s: 0.98 + r() * 0.04, sidewalk: true });
        }
      }
    }
  }
  // Stable, individually generated forest cells, streamed around the player.
  if (Math.max(Math.abs(focusX), Math.abs(focusZ)) > WORLD_HALF - 300) {
    const gx = Math.floor(focusX / 14), gz = Math.floor(focusZ / 14);
    for (let i = gx - 18; i <= gx + 18; i++) for (let j = gz - 18; j <= gz + 18; j++) {
      const r = rng(seed ^ Math.imul(i, 83492791) ^ Math.imul(j, 2971215073));
      const x = i * 14 + (r() - 0.5) * 8, z = j * 14 + (r() - 0.5) * 8;
      if (Math.max(Math.abs(x), Math.abs(z)) < WORLD_HALF + 9 || isWildernessRoad(x, z, seed, MAIN_ROAD_WIDTH / 2 + 3.2) || TREE_CLEAR.some((f) => f(x, z))) continue;
      // (On the land: none in or by the river, on the bridge's line, on cliffs, or past the tree line high up.)
      const y = floorHeight(x, z), slope = Math.hypot(floorHeight(x + 2, z) - floorHeight(x - 2, z), floorHeight(x, z + 2) - floorHeight(x, z - 2)) / 4;
      if (y < -2.6 || y > 430 || slope > 0.85 || (Math.abs(x - BRIDGE_X) < RIVER_W / 2 + BRIDGE_PAST + 20 && Math.abs(z - MAIN_ROAD_CENTER) < 30)) continue;
      const rot = r() * Math.PI * 2, sz = 0.98 + r() * 0.04;
      // Thick by the roads and on the low land, thinning out up the mountains (and on steep slopes).
      if (r() > forestDensity(y, slope)) continue;
      city.trees.push({ x, z, rot, s: sz });
    }
  }
  // Nothing stands on a parking lot's (or the dealership's) driveway (it crosses the sidewalk).
  for (const d of DRIVE_CLEAR) { const clear = (p: { x: number; z: number }) => !(p.x > d.x0 && p.x < d.x1 && p.z > d.z0 && p.z < d.z1); city.trees = city.trees.filter(clear); city.lamps = city.lamps.filter(clear); }
  for (const l of [...PARKING_LOTS, DEALER]) {
    const d = l.drive, clear = (p: { x: number; z: number }) => !(p.x > d.x0 - 2 && p.x < d.x1 + 2 && p.z > d.z0 - 1.7 && p.z < d.z1 + 1.7);
    city.trees = city.trees.filter(clear); city.lamps = city.lamps.filter(clear);
  }
  // No sidewalk tree hides a restaurant's (or a venue's) sign.
  for (const b of city.buildings) {
    if (!openGroundFloor(b)) continue;
    const L = buildingLayout(b);
    const ex = L.door === "x" ? b.x + L.sx * b.w / 2 : b.x, ez = L.door === "z" ? b.z + L.sz * b.d / 2 : b.z;
    city.trees = city.trees.filter((t) => !t.sidewalk || Math.hypot(t.x - ex, t.z - ez) > 7);
  }
  if (city.blocks.some((b) => b.x === 0 && b.z === 0)) city.trees.push(...PARK_TREES);
  // The country roads' lamps within reach (so they're solid and light the road like the city's).
  const reachM = (radius + 0.5) * PITCH;
  for (const l of countryLamps(seed)) if (Math.abs(l.x - blockCenter(fi)) <= reachM && Math.abs(l.z - blockCenter(fj)) <= reachM) city.lamps.push(l);
  // The same building is the same object every time the neighbourhood is generated (as you move from block to
  // block), so what's worked out from one (a shop's layout, its displays) isn't worked out again each block.
  city.buildings = city.buildings.map((b) => internBuilding(seed, b));
  return city;
}
const buildingIntern = new Map<string, Building>();
function internBuilding(seed: number, b: Building) {
  const key = `${seed}|${b.x.toFixed(3)}|${b.z.toFixed(3)}`, sig = `${b.w}|${b.d}|${b.h}|${b.variant}|${b.venue ?? ""}|${b.restaurant ?? ""}|${b.door ?? ""}`;
  const old = buildingIntern.get(key);
  if (old && (old as Building & { sig?: string }).sig === sig) return old;
  if (buildingIntern.size > 20000) buildingIntern.clear();
  Object.defineProperty(b, "sig", { value: sig, enumerable: false });
  buildingIntern.set(key, b);
  return b;
}
/** The share of forest cells that keep their tree at height `y` on a slope: all on the low land, fewer and fewer
 * up the mountains (a sixth by 260 m), fewer on steep slopes. */
export function forestDensity(y: number, slope: number) {
  const up = Math.min(1, Math.max(0, (y - 25) / 235));
  return (1 - 0.83 * up * (2 - up)) * (1 - 0.5 * Math.min(1, slope / 0.85));
}
/** The same list as last time when it holds the very same things (keeps what's worked out from it). */
export function sameList<T>(prev: T[] | null, next: T[]): T[] {
  return prev && prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next;
}

/** Lamps along the country roads (where the + avenues leave the city): every COUNTRY_LAMP_GAP m on alternate
 * sides, just off the road's edge, arms over the road, out to COUNTRY_LAMP_REACH past the city. */
export const COUNTRY_LAMP_GAP = 42, COUNTRY_LAMP_REACH = 640;
const countryCache = new Map<string, Prop[]>();
export function countryLamps(seed: number): Prop[] {
  // (Heights from the land as it is now: the cache is keyed by the land's version too — bumped when a world's seed
  // is set — so lamps placed before the land was known, or on another world's land, are never reused: they stood
  // in the air.)
  const key = `${seed}:${outsideVersion}`;
  let out = countryCache.get(key);
  if (out) return out;
  if (countryCache.size > 8) countryCache.clear();
  out = [];
  for (const axis of ["x", "z"] as const) for (const sgn of [1, -1]) {
    let k = 0;
    for (let t = WORLD_HALF + 24; t < WORLD_HALF + COUNTRY_LAMP_REACH; t += COUNTRY_LAMP_GAP, k++) {
      const d = sgn * t, c = wildernessCenter(axis, d, seed), side = k % 2 ? 1 : -1, off = c + side * (MAIN_ROAD_WIDTH / 2 + 1.1);
      // (The arm reaches out over the road: toward −side across it.)
      // (Not on the bridge: its railings line it.)
      if (axis === "x" && d > 0 && Math.abs(d - BRIDGE_X) < RIVER_W / 2 + BRIDGE_PAST + 10) continue;
      // (Standing on the ground where the post is.)
      if (axis === "x") out.push({ x: d, z: off, rot: side > 0 ? Math.PI : 0, s: 1, y: floorHeight(d, off) });
      else out.push({ x: off, z: d, rot: -side * Math.PI / 2, s: 1, y: floorHeight(off, d) });
    }
  }
  countryCache.set(key, out);
  return out;
}
/** Every street lamp (city and country roads) within `blocks` blocks of (x, z). */
export function lampsAround(seed: number, x: number, z: number, blocks: number, whole: Prop[]): Prop[] {
  const r = (blocks + 0.5) * PITCH, seen = new Set<string>(), out: Prop[] = [];
  // (The country lamps first, fresh for the land as it is now: a copy kept in `whole` may be older.)
  for (const l of [...countryLamps(seed), ...whole]) {
    if (Math.abs(l.x - x) > r || Math.abs(l.z - z) > r) continue;
    const k = `${l.x}:${l.z}`; if (seen.has(k)) continue; seen.add(k); out.push(l);
  }
  return out;
}

/**
 * The whole city's buildings, street lamps and trees, for drawing the parts beyond the streamed neighbourhood:
 * lit windows and lamps on the horizon, the parks' and streets' trees. The same ones generateCity makes, block by
 * block (~30 ms for the whole city: it's made on the device from the seed, never downloaded).
 */
export function wholeCity(seed: number) {
  const buildings: Building[] = [], lamps: Prop[] = [], trees: Prop[] = [], seen = new Set<string>();
  // Each call covers 7 × 7 blocks around its focus; these foci cover every block.
  const foci = [-7, 0, 7, HALF - 3];
  for (const fi of foci) for (const fj of foci) {
    const part = generateCity(seed, blockCenter(fi), blockCenter(fj));
    for (const b of part.buildings) { const key = `b${b.x}:${b.z}`; if (!seen.has(key)) { seen.add(key); buildings.push(b); } }
    // (Only the city's own: the country roads' lamps come from countryLamps, with the land's current heights.)
    for (const l of part.lamps) { const key = `l${l.x}:${l.z}`; if (Math.max(Math.abs(l.x), Math.abs(l.z)) > WORLD_HALF) continue; if (!seen.has(key)) { seen.add(key); lamps.push(l); } }
    for (const t of part.trees) { const key = `t${t.x}:${t.z}`; if (!seen.has(key)) { seen.add(key); trees.push(t); } }
  }
  return { buildings, lamps, trees };
}
/** The part of the whole city outside the neighbourhood streamed around (x, z) (which is drawn in full). */
export function farCity(all: { buildings: Building[]; lamps: Prop[]; trees: Prop[] }, x: number, z: number) {
  const fi = blockIndex(x), fj = blockIndex(z);
  const near = (px: number, pz: number) => Math.abs(blockIndex(px) - fi) <= 3 && Math.abs(blockIndex(pz) - fj) <= 3;
  return { buildings: all.buildings.filter((b) => !near(b.x, b.z)), lamps: all.lamps.filter((l) => !near(l.x, l.z)), trees: all.trees.filter((t) => !near(t.x, t.z)) };
}

/** Places where the floor dips below the sidewalk (the apartment garages' ramps through it; garage.ts adds them). */
const FLOOR_DIPS: ((x: number, z: number) => number | null)[] = [];
/** Places outside the city where no forest tree grows (the racing circuit's pad and access road). */
const TREE_CLEAR: ((x: number, z: number) => boolean)[] = [];
export function addTreeClear(f: (x: number, z: number) => boolean) { TREE_CLEAR.push(f); }
export function addFloorDip(f: (x: number, z: number) => number | null) { FLOOR_DIPS.push(f); }
/** The land outside the city (terrain.ts registers it: hills, mountains, the river, the bridge — `y` says where
 * the asker is, so someone under the bridge stands on the river's bed, not its deck). */
let OUTSIDE: (x: number, z: number, y?: number) => number = () => 0;
/** Bumped whenever the land's heights change (registered, or a new world's seed): cached heights are stale then. */
let outsideVersion = 0;
export function setOutsideHeight(f: (x: number, z: number, y?: number) => number) { OUTSIDE = f; outsideVersion++; }
export function outsideChanged() { outsideVersion++; }

export function floorHeight(x: number, z: number, y?: number) {
  for (const f of FLOOR_DIPS) { const h = f(x, z); if (h !== null) return h; }
  if (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF) return OUTSIDE(x, z, y);
  const i = blockIndex(x);
  const j = blockIndex(z);
  if (Math.abs(i) > HALF || Math.abs(j) > HALF) return 0;
  const [x0, x1] = blockSpan(i), [z0, z1] = blockSpan(j);
  const ramp = curbRampHeight(x, z);
  if (ramp !== null) return ramp;
  const bump = lotBumpHeight(x, z);
  if (bump !== null) return bump;
  return x >= x0 && x <= x1 && z >= z0 && z <= z1 ? SIDEWALK_H : 0;
}

export type SaveData = {
  health: number;
  elapsed: number;
  /** CYCLE when this was saved (older saves: OLD_CYCLE): elapsed and life timestamps are rescaled on load. */
  cycle?: number;
  pos: [number, number, number];
  rotY: number;
  camYaw: number;
  accident?: SavedAccident | null;
  worldSeed?: number;
  camPitch?: number;
  scooter?: SavedScooter | null;
  benchSeat?: number | null;
  cash?: number;
  /** 0..100: how fed and how watered the character is. */
  hunger?: number;
  thirst?: number;
  energy?: number;
  /** Bank, loans, levels, skills, goals, home and jobs (life.ts `Life`; read with readLife). */
  life?: unknown;
  /** Saved up in an apartment building (floor 2 or higher: the hallway, an apartment, the elevator): the game comes
   * back there (`pos` is then the building's door outside, for anything that can't use this). */
  apt?: SavedApt | null;
  /** Things put down anywhere (the ground, a floor, a table): they stay where they were left, for good. */
  ground?: SavedGround[];
  /** What was in the hands: the inventory slot that was out, trash, a bag of groceries. */
  held?: SavedHeld | null;
  /** Restaurant food (to go) in the hands or left lying about: it comes back with you. */
  food?: SavedPack[];
};
export type SavedGround = { kind: string; x: number; z: number; y?: number; yaw: number; contents?: string[] };
export type SavedHeld = { slot: number | null; trash: import("./inventory").TrashKind | null; trashL?: import("./inventory").TrashKind | null; bag: string[] | null; left?: string | null; right?: string | null };
export type SavedPack = { where: "held" | "ground"; hand: "left" | "right"; key: string; kind: "bag" | "cup" | "big"; bags: number; cups: number; items: string[]; bottle?: boolean; x: number; y: number; z: number; yaw: number };
export type SavedApt = { building: string; floor: number; x: number; z: number; yaw: number; outside: [number, number]; outsideYaw: number; v?: number };
/** For a while (saves marked v 2) two apartment buildings were turned round to face the other street; a place saved
 * in one of them then is moved back with it (same spot in the building's own frame). Other saves are as they are. */
export function migrateApt(a: SavedApt): SavedApt {
  if (a.v !== 2) return a.v === 3 ? a : { ...a, v: 3 };
  const [bx, bz] = a.building.split(":").map(Number) as [number, number];
  if (!Number.isFinite(bx) || !Number.isFinite(bz)) return { ...a, v: 3 };
  const sx = bx - blockCenter(blockIndex(bx)) >= 0 ? 1 : -1, sz = bz - blockCenter(blockIndex(bz)) >= 0 ? 1 : -1;
  const before: "x" | "z" = sx * sz > 0 ? "x" : "z", h = APT_SIZE / 2;
  const now = buildingLayout({ x: bx, z: bz }).door;
  if (before === now) return { ...a, v: 3 };
  const frame = (door: "x" | "z") => door === "x" ? { ox: bx + sx * h, oz: bz, rot: sx * Math.PI / 2 } : { ox: bx, oz: bz + sz * h, rot: sz === 1 ? 0 : Math.PI };
  const f0 = frame(before), f1 = frame(now), d = f1.rot - f0.rot;
  const move = (x: number, z: number): [number, number] => {
    const c0 = Math.cos(f0.rot), s0 = Math.sin(f0.rot), dx = x - f0.ox, dz = z - f0.oz, lx = dx * c0 - dz * s0, lz = dx * s0 + dz * c0;
    const c1 = Math.cos(f1.rot), s1 = Math.sin(f1.rot);
    return [f1.ox + lx * c1 + lz * s1, f1.oz - lx * s1 + lz * c1];
  };
  const [x, z] = move(a.x, a.z);
  return { ...a, x, z, yaw: a.yaw + d, outside: move(a.outside[0], a.outside[1]), outsideYaw: a.outsideYaw + d, v: 3 };
}
/** Every character starts with this much money. */
export const STARTING_CASH = 200;

export type SavedScooter = { pos: [number, number, number]; yaw: number; fallen: boolean; riding: boolean };

export type SavedAccident = { phase: "down" | "rising"; remaining: number; direction: [number, number]; seed: number };

export const DEFAULT_SAVE: SaveData = {
  health: 100,
  elapsed: START_ELAPSED,
  cycle: CYCLE,
  pos: [0, SIDEWALK_H, 18],
  rotY: 0,
  camYaw: 0,
  camPitch: 0.22,
  worldSeed: 1337,
  scooter: null,
  benchSeat: null,
  cash: STARTING_CASH,
  hunger: 100,
  thirst: 100,
  energy: 100,
};

export const VEHICLE_DAMAGE = 20;
export const DEATH_SCREEN_SECONDS = 5;
export const TURN_SPEED = 2.4;

export function healthAfterImpact(health: number, damage = VEHICLE_DAMAGE) {
  return Math.max(0, health - damage);
}
/** A car crash's damage (health %) by the speed it hit at: none up to 25 mph, rising evenly to all of it at 70+. */
export function carCrashDamage(mph: number) { return Math.max(0, Math.min(100, (mph - 25) / 45 * 100)); }
/** A bike crash's damage: the usual knock (VEHICLE_DAMAGE) up to 40 mph, then rising evenly to all of it at 70+. */
export function bikeCrashDamage(mph: number) { return mph <= 40 ? VEHICLE_DAMAGE : Math.min(100, VEHICLE_DAMAGE + (mph - 40) / 30 * (100 - VEHICLE_DAMAGE)); }

export function deathScreenFinished(startedAt: number, now: number) {
  return now - startedAt >= DEATH_SCREEN_SECONDS * 1000;
}

export function resetProgress(previousSeed = 1337): SaveData {
  let worldSeed = Math.floor(Math.random() * 2147483646) + 1;
  if (worldSeed === previousSeed) worldSeed = (worldSeed % 2147483646) + 1;
  return { ...DEFAULT_SAVE, elapsed: 0, worldSeed, pos: [...DEFAULT_SAVE.pos] };
}

export function groundedHeading(yaw: number, left: boolean, right: boolean, dt: number) {
  return yaw + (Number(left) - Number(right)) * TURN_SPEED * dt;
}

export function headingVelocity(yaw: number, speed: number): [number, number] {
  return [Math.sin(yaw) * speed, Math.cos(yaw) * speed];
}

// camYaw is the target-to-camera azimuth; walking faces the opposite direction.
export function cameraRelativeVelocity(camYaw: number, forward: number, right: number, speed: number): [number, number] {
  const length = Math.hypot(forward, right);
  if (length === 0) return [0, 0];
  const yaw = camYaw + Math.PI;
  return [(Math.sin(yaw) * forward - Math.cos(yaw) * right) * speed / length,
    (Math.cos(yaw) * forward + Math.sin(yaw) * right) * speed / length];
}

export function cameraRecenterReady(forwardSince: number | null, lastMouseLookAt: number, now: number) {
  return forwardSince !== null && now - forwardSince > 1000 && now - lastMouseLookAt > 1000;
}

export type VehicleKind = "car" | "taxi" | "bus" | "truck" | "moto";
export const VEHICLE_SIZE: Record<VehicleKind, [number, number, number]> = {
  car: [4.4, 1.75, 1.9], taxi: [4.4, 2.05, 1.9], bus: [11.1, 3.4, 2.55], truck: [8.8, 3.5, 2.5], moto: [2.15, 1.4, 0.8],
};

/** Length, height, width (m). */
export type VehicleDims = [number, number, number];
/** A vehicle's own size: traffic cars are the dealership's models, each its own length and width (`size`);
 * otherwise the kind's. */
export function vehicleSize(v: { kind: VehicleKind; size?: VehicleDims | undefined }): VehicleDims { return v.size ?? VEHICLE_SIZE[v.kind]; }

export const PLAYER_HEIGHT = 1.95;
export const THROW_DISTANCE = PLAYER_HEIGHT * 2;
export const ACCIDENT_STOP_SECONDS = 5;
export const QUEUE_RELEASE_SECONDS = 5;
export const KNOCKDOWN_SECONDS = 2;
export const GET_UP_SECONDS = 2.6;
export const CRASH_STOP_SECONDS = 3.5;
export const VEHICLE_MASS: Record<VehicleKind, number> = { car: 1400, taxi: 1400, bus: 11000, truck: 19000, moto: 260 };

/** A vehicle's ground footprint as a solid box (yaw is its body rotation about Y; it drives along local +x). */
export function vehicleFootprint(x: number, z: number, yaw: number, kind: VehicleKind, size?: VehicleDims | undefined): SolidBox {
  const [length, , width] = size ?? VEHICLE_SIZE[kind];
  return { x, z, hx: width / 2, hz: length / 2, yaw: yaw + Math.PI / 2 };
}
/** Resolves a bike (three circles along its length) out of solid boxes. Returns how far it moved and the
 * first box it touched (-1 when clear). */
export function bikeOutOfBoxes(x: number, z: number, yaw: number, boxes: readonly SolidBox[]): { dx: number; dz: number; hit: number } {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  let dx = 0, dz = 0, hit = -1;
  for (const [i, box] of boxes.entries()) {
    for (const along of [0.6, 0, -0.6]) {
      const [px, pz] = circleBoxPush(x + dx + fx * along, z + dz + fz * along, 0.3, box);
      if (px || pz) { dx += px; dz += pz; if (hit < 0) hit = i; }
    }
  }
  return { dx, dz, hit };
}

/**
 * A bike lying on its side (its whole footprint, see scooterFootprint) pushed clear of vehicles' boxes, so it never
 * ends up under or inside one and can always be reached and picked up. Returns how far to move it.
 */
export function fallenBikeOutOfBoxes(x: number, z: number, yaw: number, side: 1 | -1, boxes: readonly SolidBox[]): { dx: number; dz: number } {
  const foot = scooterFootprint(x, z, yaw, true, side);
  let dx = 0, dz = 0;
  // Exact box against box, a few times over so a push off one vehicle into another is resolved too.
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    for (const box of boxes) {
      const [px, pz] = boxBoxPush({ ...foot, x: foot.x + dx, z: foot.z + dz }, box, 0.04);
      if (px || pz) { dx += px; dz += pz; moved = true; }
    }
    if (!moved) break;
  }
  return { dx, dz };
}
/**
 * How far to move box `a` so it no longer overlaps box `b` (plus `gap`), by the shortest way (separating axes);
 * [0, 0] if they are already apart.
 */
export function boxBoxPush(a: SolidBox, b: SolidBox, gap = 0): [number, number] {
  const axes = (box: SolidBox): [number, number][] => [[Math.cos(box.yaw), -Math.sin(box.yaw)], [Math.sin(box.yaw), Math.cos(box.yaw)]];
  const reach = (box: SolidBox, ax: number, az: number) => {
    const c = Math.cos(box.yaw), sn = Math.sin(box.yaw);
    return box.hx * Math.abs(c * ax - sn * az) + box.hz * Math.abs(sn * ax + c * az);
  };
  const cx = a.x - b.x, cz = a.z - b.z;
  let best = Infinity, bx = 0, bz = 0;
  for (const [ax, az] of [...axes(a), ...axes(b)]) {
    const d = cx * ax + cz * az, overlap = reach(a, ax, az) + reach(b, ax, az) + gap - Math.abs(d);
    if (overlap <= 0) return [0, 0];
    if (overlap < best) { best = overlap; const sgn = d >= 0 ? 1 : -1; bx = ax * sgn * overlap; bz = az * sgn * overlap; }
  }
  return [bx, bz];
}
/**
 * Where to stand a newly brought bike beside someone at (x, z) facing `yaw`: just to their right, unless another
 * bike (or a person) is there already; then the next free place alongside, a bike's width further each time,
 * on the right and then the left.
 */
export function freeBikeSpot(x: number, z: number, yaw: number, bikes: readonly SolidBox[], people: readonly { x: number; z: number; r: number }[] = []): [number, number] {
  const rx = Math.cos(yaw), rz = -Math.sin(yaw), fx = Math.sin(yaw), fz = Math.cos(yaw);
  const tries: [number, number][] = [];
  for (let k = 0; k < 8; k++) for (const side of [1, -1]) tries.push([side * (0.75 + k * 0.8), 0]);
  // Then a row in front and one behind.
  for (let k = 0; k < 6; k++) for (const ahead of [2.3, -2.3]) for (const side of [1, -1]) tries.push([side * (0.75 + k * 0.8), ahead]);
  for (const [across, ahead] of tries) {
    const px = x + rx * across + fx * ahead, pz = z + rz * across + fz * ahead;
    const box = scooterFootprint(px, pz, yaw, false);
    const grown = { ...box, hx: box.hx + 0.08, hz: box.hz + 0.08 };
    if (!footprintBlocked(grown, people, bikes)) return [px, pz];
  }
  return [x + rx * 0.75, z + rz * 0.75];
}
/** Whether a bike (three circles along its length) overlaps a round body such as a person. */
export function bikeTouchesCircle(x: number, z: number, yaw: number, body: { x: number; z: number; r: number }) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return [0.6, 0, -0.6].some((along) => Math.hypot(x + fx * along - body.x, z + fz * along - body.z) < 0.3 + body.r);
}

/** Whether a bike's footprint would overlap any of these round bodies (people) or boxes (vehicles, bikes). */
export function footprintBlocked(box: SolidBox, bodies: readonly { x: number; z: number; r: number }[], boxes: readonly SolidBox[]) {
  if (bodies.some((b) => { const [dx, dz] = circleBoxPush(b.x, b.z, b.r, box); return dx !== 0 || dz !== 0; })) return true;
  // A box is checked as circles along its length, each as wide as the box.
  return boxes.some((other) => {
    const fx = Math.sin(other.yaw), fz = Math.cos(other.yaw);
    const steps = Math.max(1, Math.ceil(other.hz / Math.max(0.2, other.hx)));
    for (let i = -steps; i <= steps; i++) {
      const along = (i / steps) * Math.max(0, other.hz - other.hx);
      const [dx, dz] = circleBoxPush(other.x + fx * along, other.z + fz * along, other.hx, box);
      if (dx !== 0 || dz !== 0) return true;
    }
    return false;
  });
}

/** Only cars and taxis give way to a bike pushing them; buses and trucks are too heavy to move. */
export function bikeCanPushVehicle(kind: VehicleKind) { return kind === "car" || kind === "taxi"; }
/** Rapier collision groups: traffic and bikes never touch through physics; the game resolves those contacts
 * itself (bikes push cars slowly, buses and trucks not at all). Format: membership << 16 | filter. */
export const VEHICLE_COLLISION_GROUPS = (0x0004 << 16) | 0xffff;
export const SCOOTER_COLLISION_GROUPS = (0x0002 << 16) | (0xffff & ~0x0004);
/** How fast a bike can shove a car (m/s): a slow, heavy push. */
export const BIKE_PUSH_SPEED = 0.5;
/** How fast a slow bike shoves another bike (fallen or parked) along: walking pace. */
export const BIKE_SHOVE_SPEED = 2.2;

export type RoadPath = { axis: "x" | "z"; dir: 1 | -1; lane: number };
export function roadForward(path: RoadPath): [number, number] { return path.axis === "x" ? [path.dir, 0] : [0, path.dir]; }
export function roadLeft(path: RoadPath): [number, number] { return path.axis === "x" ? [0, -path.dir] : [path.dir, 0]; }
export function forwardDistance(path: RoadPath, from: [number, number], to: [number, number]) {
  return path.dir * (path.axis === "x" ? to[0] - from[0] : to[1] - from[1]);
}
export function sameRoad(a: RoadPath, b: RoadPath) { return a.axis === b.axis && a.dir === b.dir && Math.abs(a.lane - b.lane) < 0.2; }
export function queueMayResume(stoodUpAt: number | null, now: number) { return stoodUpAt !== null && now >= stoodUpAt + QUEUE_RELEASE_SECONDS; }
export function brakingGap(speed: number) { return 2.5 + speed * 0.55 + speed * speed / 16; }
export function collisionVelocity(massA: number, massB: number, velocityA: number, velocityB: number, restitution = 0.12): [number, number] {
  const momentum = massA * velocityA + massB * velocityB;
  return [(momentum - massB * restitution * (velocityA - velocityB)) / (massA + massB), (momentum + massA * restitution * (velocityA - velocityB)) / (massA + massB)];
}

// Ramp to full turn speed in ~0.7s; releasing stops steering immediately.
export function rampTurn(rate: number, input: number, dt: number) {
  if (!input) return 0;
  const start = Math.sign(rate) === Math.sign(input) ? rate : 0;
  return Math.sign(input) * Math.min(TURN_SPEED, Math.abs(start) + 3.4 * dt);
}
/** The river past the city's +x edge (terrain.ts): how wide it is (about half the city), how far past the edge its
 * near bank is (about one city), and how far the bridge reaches past each bank. */
export const RIVER_W = 540, RIVER_OFF = 1100, BRIDGE_PAST = 70;
/** Where the +x country road crosses the river's middle (x), and the road's line there (z): held straight across. */
export const BRIDGE_X = WORLD_HALF + RIVER_OFF + RIVER_W / 2;
export function wildernessCenter(axis: "x" | "z", distance: number, seed: number) {
  const beyond = Math.max(0, Math.abs(distance) - WORLD_HALF);
  const phase = (seed % 1000) * 0.01 + (axis === "x" ? 0 : 2);
  // (Eased in from zero slope: the road leaves the city square to its edge, straight on from the avenue — with a
  // plain exponential it left at an angle and its first edge left a triangle of grass at the ring road.)
  const fade = 1 - Math.exp(-(beyond / 150) * (beyond / 150));
  const c = MAIN_ROAD_CENTER + fade * (45 * Math.sin(beyond / 240 + phase) + 20 * Math.sin(beyond / 97 + phase));
  if (axis !== "x" || distance <= 0) return c;
  // (Straight across the river and well past both banks, square to it.)
  const span = RIVER_W / 2 + BRIDGE_PAST + 260, a = Math.abs(distance - BRIDGE_X);
  const t = Math.max(0, Math.min(1, (span + 300 - a) / 300)), k = t * t * (3 - 2 * t);
  return c + (MAIN_ROAD_CENTER - c) * k;
}
export function isWildernessRoad(x: number, z: number, seed: number, halfWidth = MAIN_ROAD_WIDTH / 2) {
  return (Math.abs(x) >= WORLD_HALF && Math.abs(z - wildernessCenter("x", x, seed)) < halfWidth) ||
    (Math.abs(z) >= WORLD_HALF && Math.abs(x - wildernessCenter("z", z, seed)) < halfWidth);
}

export const MPH_TO_MPS = 0.44704;
export const TRAFFIC_MPH = 30;
export const SCOOTER_MAX_MPH = 45;
export const SCOOTER_REVERSE_MPH = 8;
export const TRAFFIC_SPEED = TRAFFIC_MPH * MPH_TO_MPS;
/** The main roads in the city (the avenues): 55 mph; the country roads past the city: 70 mph. */
export const MAIN_ROAD_MPH = 55, MAIN_ROAD_SPEED = MAIN_ROAD_MPH * MPH_TO_MPS;
export const COUNTRY_ROAD_MPH = 70, COUNTRY_ROAD_SPEED = COUNTRY_ROAD_MPH * MPH_TO_MPS;
export const SCOOTER_MAX_SPEED = SCOOTER_MAX_MPH * MPH_TO_MPS;
export const SCOOTER_REVERSE_SPEED = SCOOTER_REVERSE_MPH * MPH_TO_MPS;
/** Vehicles at or below this speed only nudge people (on foot or on a bike); faster ones cause an accident. */
export const HARMLESS_CONTACT_MPH = 10;
export const HARMLESS_CONTACT_SPEED = HARMLESS_CONTACT_MPH * MPH_TO_MPS;
export function vehicleContactHurts(vehicleSpeed: number) { return vehicleSpeed > HARMLESS_CONTACT_SPEED; }
/** A bike going faster than this crashes into whatever it hits (and both people crash if it hits a person). */
export const BIKE_CRASH_MPH = 20;
export const BIKE_CRASH_SPEED = BIKE_CRASH_MPH * MPH_TO_MPS;
export function bikeImpactCrashes(bikeSpeed: number) { return Math.abs(bikeSpeed) > BIKE_CRASH_SPEED; }
export const SCOOTER_INTERACT_METERS = 0.5;
export const SCOOTER_PROMPT_FADE_SECONDS = 0.2;
export const SCOOTER_BYPASS_WAIT_SECONDS = 15;
export const SCOOTER_MOUNT_SECONDS = 1.6;
export const SCOOTER_PICKUP_SECONDS = 2;
export const TRAFFIC_CORNER_SPEED = 6;
// Local compound bounds hug visible wheels and leave the air below the chassis empty.
export const SCOOTER_COLLISION_PARTS = [
  { half: [0.075, 0.275, 0.275], center: [0, 0.28, -0.65] },
  { half: [0.075, 0.275, 0.275], center: [0, 0.28, 0.65] },
  { half: [0.24, 0.05, 0.475], center: [0, 0.36, 0] },
  { half: [0.3, 0.26, 0.5], center: [0, 0.47, -0.42] },
  { half: [0.29, 0.48, 0.1], center: [0, 0.73, 0.42] },
  { half: [0.4, 0.05, 0.075], center: [0, 1.1, 0.46] },
] as const;
export function scooterFootprint(x: number, z: number, yaw: number, fallen: boolean, side: 1 | -1 = 1): SolidBox {
  const offset = fallen ? 0.6 * side : 0;
  return { x: x + Math.cos(yaw) * offset, z: z - Math.sin(yaw) * offset, hx: fallen ? 0.65 : 0.3, hz: 0.925, yaw };
}

/** The park's four bins, one on each side, on the sidewalk beside a tree: black, round, open at the top. */
export const BIN = { r: 0.24, h: 0.88 } as const;
export const PARK_BINS: { x: number; z: number }[] = [
  { x: 7.8, z: SIDEWALK_TREE_CENTER }, { x: -7.8, z: -SIDEWALK_TREE_CENTER },
  { x: SIDEWALK_TREE_CENTER, z: -7.8 }, { x: -SIDEWALK_TREE_CENTER, z: 7.8 },
];

/** How high a bike lying on its side reaches: what someone standing on it stands at. */
export const FALLEN_BIKE_TOP = 0.5;
/** Standing on a fallen bike: its top, if (x, z) is over the solid middle of it and the feet are up there already. */
export function fallenBikeStandHeight(x: number, z: number, feetY: number, box: SolidBox) {
  if (feetY < FALLEN_BIKE_TOP - 0.12) return 0;
  const c = Math.cos(box.yaw), sn = Math.sin(box.yaw), dx = x - box.x, dz = z - box.z;
  const lx = dx * c - dz * sn, lz = dx * sn + dz * c;
  return Math.abs(lx) < box.hx - 0.05 && Math.abs(lz) < box.hz - 0.1 ? FALLEN_BIKE_TOP : 0;
}

// Distance to the scooter's side/seat footprint, not its distant front wheel.
export function scooterInteractionDistance(player: [number, number], bike: [number, number], yaw: number) {
  const dx = player[0] - bike[0], dz = player[1] - bike[1];
  const forward = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  return Math.hypot(Math.max(0, Math.abs(forward) - 0.55), Math.max(0, Math.abs(side) - 0.3));
}
// Parked scooter tipping: a stand-like restoring spring holds small tilts; past the
// critical angle gravity wins and it falls on that side.
export const SCOOTER_TIP = { stiffness: 40, damping: 3, critical: 0.35, impulsePerSpeed: 0.7 } as const;
export function scooterTipStep(angle: number, vel: number, dt: number): { angle: number; vel: number; fallen: 0 | 1 | -1 } {
  const acc = -SCOOTER_TIP.stiffness * angle - SCOOTER_TIP.damping * vel;
  vel += acc * dt; angle += vel * dt;
  if (Math.abs(angle) >= SCOOTER_TIP.critical) return { angle, vel, fallen: angle > 0 ? 1 : -1 };
  return { angle, vel, fallen: 0 };
}
export function canInteractScooter(player: [number, number], bike: [number, number], yaw: number, fallen = false, side: 1 | -1 = 1) {
  if (fallen) {
    // A fallen bike is lifted only from the side it fell toward.
    if (scooterSide(player, bike, yaw) !== side) return false;
    const box = scooterFootprint(...bike, yaw, true, side), dx = player[0] - box.x, dz = player[1] - box.z;
    return Math.hypot(Math.max(0, Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) - box.hx), Math.max(0, Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw)) - box.hz)) <= SCOOTER_INTERACT_METERS;
  }
  return scooterInteractionDistance(player, bike, yaw) <= SCOOTER_INTERACT_METERS;
}
/** +1 = scooter's left (local +x), -1 = right. Dismounting always uses the right. */
export function scooterSide(player: [number, number], bike: [number, number], yaw: number): 1 | -1 {
  return (player[0] - bike[0]) * Math.cos(yaw) - (player[1] - bike[1]) * Math.sin(yaw) >= 0 ? 1 : -1;
}
export function scooterNextAction(fallen: boolean, riding: boolean): "pickup" | "mount" | "dismount" {
  return riding ? "dismount" : fallen ? "pickup" : "mount";
}
export function scooterBypassReady(startedAt: number, now: number) { return now - startedAt >= SCOOTER_BYPASS_WAIT_SECONDS; }
/** Stopped enough to get off: under DISMOUNT_SPEED (a slope's or the idling engine's creep never blocks it). */
export const DISMOUNT_SPEED = 0.35;
export function scooterCanDismount(speed: number) { return Math.abs(speed) < DISMOUNT_SPEED; }
/** Fixed-radius steering: tightest at or below 10 mph, a clean 90° street corner at 25 mph, wider above. */
export const SCOOTER_MIN_RADIUS = 4;
export const SCOOTER_CORNER_RADIUS = 9;
export function scooterTurnRadius(speed: number) {
  const mph = Math.abs(speed) / MPH_TO_MPS;
  if (mph <= 10) return SCOOTER_MIN_RADIUS;
  if (mph <= 25) return SCOOTER_MIN_RADIUS + (mph - 10) / 15 * (SCOOTER_CORNER_RADIUS - SCOOTER_MIN_RADIUS);
  // Above 25 mph the turn is kept to a gentle sideways pull (BIKE_PULL m/s²), so fast steering is soft.
  const v = Math.abs(speed);
  return Math.max(SCOOTER_CORNER_RADIUS + (mph - 25) * 0.6, v * v / bikePull(v));
}
/** steer is -1..1 (smoothed key input); the bike only rotates while it rolls forward/back. */
export function scooterTurn(yaw: number, steer: number, speed: number, dt: number) {
  return speed === 0 ? yaw : yaw + Math.max(-1, Math.min(1, steer)) * speed / scooterTurnRadius(speed) * dt;
}
/**
 * Driving with the on-screen joystick, at any angle: how far it is pushed is the throttle; its sideways part steers
 * in proportion (a slight tilt, a slight turn; right over, full lock); pushed back past a little, it brakes and then
 * reverses. Null when it is barely touched.
 */
export function stickDrive(stick: { x: number; y: number } | null) {
  if (!stick) return null;
  const push = Math.min(1, Math.hypot(stick.x, stick.y));
  if (push < 0.12) return { forward: false, reverse: false, throttle: 0, steer: 0 };
  const side = Math.abs(stick.x) < 0.04 ? 0 : stick.x;
  const steer = -Math.max(-1, Math.min(1, side * 1.15));
  const reverse = stick.y < -0.3 * push;
  return { forward: !reverse, reverse, throttle: Math.min(1, (push - 0.12) / 0.8), steer };
}
export const BIKE_PULL = 11;
/** The sideways pull a bike may turn with at speed v (m/s): BIKE_PULL up to 27 mph, rising to BIKE_PULL + 7 by 90 mph,
 * so a fast bike turns a little sharper than a car would. */
export function bikePull(v: number) {
  return BIKE_PULL + 7 * Math.max(0, Math.min(1, (Math.abs(v) - 12) / 28));
}
/** The bars ease toward the input, as quickly at any speed (like a car's wheel: easy to steer fast). The turn itself
 * is held to the same sideways pull as a car's (scooterTurnRadius ≥ v² / BIKE_PULL, BIKE_PULL = STEER_PULL). */
export function smoothSteer(steer: number, input: number, dt: number, _speed = 0) {
  return steer + (input - steer) * (1 - Math.exp(-10 * dt));
}
export function recenterOrbit(orbit: number, movingForward: boolean, dt: number) {
  if (!movingForward) return orbit;
  const shortest = Math.atan2(Math.sin(orbit), Math.cos(orbit));
  return shortest * Math.exp(-4 * dt);
}
/** `throttle` (0..1, the joystick's push): how much of full speed is asked for. Keys always ask for all of it. */
/** `max` (m/s) and `accel` (m/s²) are the bike's own (a bought motorcycle's top speed and pull); the scooter's by default. */
/** Braking (m/s²): the same as the cars' (vehicles/carDrive.ts CAR_BRAKE). */
export const BIKE_BRAKE = 22;
export function scooterSpeed(current: number, forward: boolean, reverse: boolean, dt: number, throttle = 1, max = SCOOTER_MAX_SPEED, accel = 3.8) {
  const t = Math.max(0, Math.min(1, throttle));
  const requested = forward === reverse ? 0 : reverse ? -SCOOTER_REVERSE_SPEED * t : max * t;
  // Brake completely before changing direction; never jump across zero in one step.
  const braking = current * requested < 0;
  const target = braking ? 0 : requested;
  // (Bikes brake as hard as cars: BIKE_BRAKE = carDrive's CAR_BRAKE.)
  const acceleration = braking || (forward && reverse) ? BIKE_BRAKE : reverse ? 2.4 : forward ? accel : 1.8;
  return Math.max(-SCOOTER_REVERSE_SPEED, Math.min(max, current + Math.sign(target - current) * Math.min(Math.abs(target - current), acceleration * dt)));
}

/** Facade styles (window size/shape families) available per wall colour. */
export const FACADE_STYLES = 3;
export type BuildingLayout = {
  /** Street-facing directions on each axis (buildings sit in block corners). */
  sx: 1 | -1; sz: 1 | -1;
  /** Y rotation that maps local +X/+Z faces onto the two street sides. */
  rot: number; swap: boolean;
  /** Which street side carries the single main door. */
  door: "x" | "z";
  /** Optional single wooden back door on one interior side. */
  backDoor: "x" | "z" | null;
  style: number;
  /** Ground-floor interior lights on at night (random per building). */
  groundLit: boolean;
};
/** Deterministic per-building facade layout derived from its position only (keeps world RNG unchanged). */
export function buildingLayout(b: { x: number; z: number; door?: "x" | "z" | undefined }): BuildingLayout {
  const sx = b.x - blockCenter(blockIndex(b.x)) >= 0 ? 1 : -1;
  const sz = b.z - blockCenter(blockIndex(b.z)) >= 0 ? 1 : -1;
  let h = (Math.imul(Math.round(b.x * 10), 73856093) ^ Math.imul(Math.round(b.z * 10), 19349663)) >>> 0;
  // Avalanche-mix so low bits (door side, style) are not tied to coordinate parity.
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; h = (h ^ (h >>> 16)) >>> 0;
  const rot = sx === 1 ? (sz === 1 ? 0 : Math.PI / 2) : sz === 1 ? -Math.PI / 2 : Math.PI;
  const back = (h >>> 3) % 8;
  return { sx, sz, rot, swap: sx !== sz, door: b.door ?? (h % 2 ? "x" : "z"), backDoor: back === 0 ? "x" : back === 1 ? "z" : null, style: (h >>> 7) % FACADE_STYLES, groundLit: ((h >>> 11) & 1) === 1 };
}
