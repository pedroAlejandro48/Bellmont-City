// GPS routes (pure). On foot the target is a point on a sidewalk and the route is straight there (through buildings,
// over the park: whatever is shortest); on a vehicle the target is the side of the nearest street and the route
// follows the streets (the shortest way along the grid, intersection to intersection).
import { BLOCK, HALF, MAIN_ROAD_CENTER, WORLD_HALF, blockCenter, blockIndex, streetCenter, streetHalfWidth, wildernessCenter, inKartSquare } from "./config";

/** Every street's centre line across one axis, in order (the outermost two are the ring road). */
export const STREETS = Array.from({ length: 2 * HALF + 2 }, (_, i) => streetCenter(i - HALF - 1));
/** The sidewalk round each block: from SIDEWALK_IN to the block's edge, from its centre. */
const SIDEWALK_IN = BLOCK / 2 - 4.5, SIDEWALK_MID = BLOCK / 2 - 1.8;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const blockOf = (t: number) => clamp(blockIndex(t), -HALF, HALF);

/** The nearest point on a sidewalk (unchanged if it is on one already). */
export function sidewalkPoint(x: number, z: number): [number, number] {
  const bx = blockCenter(blockOf(x)), bz = blockCenter(blockOf(z));
  let lx = x - bx, lz = z - bz;
  const edge = BLOCK / 2;
  if (Math.abs(lx) <= edge && Math.abs(lz) <= edge && Math.max(Math.abs(lx), Math.abs(lz)) >= SIDEWALK_IN) return [x, z];
  lx = clamp(lx, -SIDEWALK_MID, SIDEWALK_MID); lz = clamp(lz, -SIDEWALK_MID, SIDEWALK_MID);
  if (SIDEWALK_MID - Math.abs(lx) < SIDEWALK_MID - Math.abs(lz)) lx = (lx < 0 ? -1 : 1) * SIDEWALK_MID;
  else lz = (lz < 0 ? -1 : 1) * SIDEWALK_MID;
  return [bx + lx, bz + lz];
}

const nearestIndex = (t: number) => STREETS.reduce((best, c, i) => (Math.abs(c - t) < Math.abs(STREETS[best]! - t) ? i : best), 0);
/** The street nearest a point: `x` a street running along z at x = STREETS[i], `z` one along x; `along` where on it. */
function onStreet(x: number, z: number) {
  const i = nearestIndex(x), j = nearestIndex(z);
  const lo = STREETS[0]!, hi = STREETS[STREETS.length - 1]!;
  return Math.abs(x - STREETS[i]!) <= Math.abs(z - STREETS[j]!)
    ? { axis: "x" as const, line: i, along: clamp(z, lo, hi), side: x - STREETS[i]! }
    : { axis: "z" as const, line: j, along: clamp(x, lo, hi), side: z - STREETS[j]! };
}

/** The side of the nearest street (by the kerb), for a vehicle to stop at. */
export function curbPoint(x: number, z: number): [number, number] {
  const s = onStreet(x, z), c = STREETS[s.line]!, off = (s.side < 0 ? -1 : 1) * (streetHalfWidth(c) - 1.6);
  return s.axis === "x" ? [c + off, s.along] : [s.along, c + off];
}

// ---- out of town: the four country roads leave the city along the +MAIN_ROAD_CENTER avenues ----
/** Beyond the city's edge (the ring road and its sidewalk). */
export const outOfTown = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF + 8;
type Country = { axis: "x" | "z"; sign: 1 | -1; along: number; across: number };
/** The country road a point out of town is nearest to (and where along it). */
export function countryRoadOf(x: number, z: number, seed: number): Country {
  const c: Country[] = [];
  for (const axis of ["x", "z"] as const) {
    const along = axis === "x" ? x : z, across = axis === "x" ? z : x;
    if (Math.abs(along) < WORLD_HALF) continue;
    c.push({ axis, sign: along > 0 ? 1 : -1, along, across: wildernessCenter(axis, along, seed) });
  }
  const off = (k: Country) => Math.abs((k.axis === "x" ? z : x) - k.across);
  return c.sort((a, b) => off(a) - off(b))[0] ?? { axis: "x", sign: x > 0 ? 1 : -1, along: x, across: MAIN_ROAD_CENTER };
}
const roadPoint = (axis: "x" | "z", t: number, seed: number): [number, number] => { const c = wildernessCenter(axis, t, seed); return axis === "x" ? [t, c] : [c, t]; };
/** Along a country road from where it leaves the city to `along` (or back), every 25 m. */
function alongRoad(axis: "x" | "z", sign: 1 | -1, along: number, seed: number, outward: boolean): [number, number][] {
  const pts: [number, number][] = [], edge = sign * WORLD_HALF, n = Math.max(1, Math.ceil(Math.abs(along - edge) / 25));
  for (let i = 0; i <= n; i++) { const t = edge + (along - edge) * (i / n); pts.push(roadPoint(axis, t, seed)); }
  return outward ? pts : pts.reverse();
}

/** Where a route to (x, z) ends: on the sidewalk on foot, at the kerb on a vehicle (out of town: the place itself,
 * or for a vehicle its country road beside it). */
export function routeTarget(x: number, z: number, vehicle: boolean, seed = 0): [number, number] {
  if (outOfTown(x, z)) { if (!vehicle) return [x, z]; const k = countryRoadOf(x, z, seed); return roadPoint(k.axis, k.along, seed); }
  return vehicle ? curbPoint(x, z) : sidewalkPoint(x, z);
}

/** The way from `from` to the target for (x, z), as points to draw a line through (on a vehicle, out of town along
 * the country roads to the city's edge and back out along another). */
export function routeTo(from: [number, number], to: [number, number], vehicle: boolean, seed = 0): [number, number][] {
  if (!vehicle) return [from, routeTarget(to[0], to[1], false, seed)];
  const fromOut = outOfTown(from[0], from[1]), toOut = outOfTown(to[0], to[1]);
  if (fromOut || toOut) {
    const a = fromOut ? countryRoadOf(from[0], from[1], seed) : null, b = toOut ? countryRoadOf(to[0], to[1], seed) : null;
    // (Both out on the same road: just along it.)
    if (a && b && a.axis === b.axis && a.sign === b.sign) {
      const pts: [number, number][] = [from], n = Math.max(1, Math.ceil(Math.abs(b.along - a.along) / 25));
      for (let i = 0; i <= n; i++) pts.push(roadPoint(a.axis, a.along + (b.along - a.along) * (i / n), seed));
      return pts;
    }
    const gate = (k: Country): [number, number] => (k.axis === "x" ? [k.sign * (WORLD_HALF - 2), MAIN_ROAD_CENTER] : [MAIN_ROAD_CENTER, k.sign * (WORLD_HALF - 2)]);
    const head: [number, number][] = a ? [from, ...alongRoad(a.axis, a.sign, a.along, seed, false)] : [];
    const tail: [number, number][] = b ? alongRoad(b.axis, b.sign, b.along, seed, true) : [];
    const mid = routeTo(a ? gate(a) : from, b ? gate(b) : to, true, seed);
    return [...(a ? head : []), ...(a ? mid.slice(1) : mid), ...tail];
  }
  const end = routeTarget(to[0], to[1], vehicle);
  const n = STREETS.length, a = onStreet(from[0], from[1]), b = onStreet(end[0], end[1]);
  const at = (s: ReturnType<typeof onStreet>): [number, number] => (s.axis === "x" ? [STREETS[s.line]!, s.along] : [s.along, STREETS[s.line]!]);
  const p0 = at(a), p1 = at(b);
  // The two intersections either side of a point on a street (node = i * n + j: streets x = STREETS[i], z = STREETS[j]).
  const ends = (s: ReturnType<typeof onStreet>) => {
    let k = STREETS.findIndex((c) => c >= s.along);
    if (k < 0) k = n - 1;
    const ks = [...new Set([Math.max(0, k - 1), k])];
    return ks.map((m) => ({ node: s.axis === "x" ? s.line * n + m : m * n + s.line, d: Math.abs(STREETS[m]! - s.along) }));
  };
  const nodeXZ = (v: number): [number, number] => [STREETS[Math.floor(v / n)]!, STREETS[v % n]!];
  // The same stretch of the same street: straight along it.
  const sameStretch = a.axis === b.axis && a.line === b.line && ends(a).map((e) => e.node).join() === ends(b).map((e) => e.node).join();
  if (sameStretch) return [from, p0, p1, end];
  const dist = new Float64Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n);
  for (const e of ends(a)) if (e.d < dist[e.node]!) dist[e.node] = e.d;
  const goal = new Map(ends(b).map((e) => [e.node, e.d] as [number, number]));
  let best = Infinity, bestNode = -1;
  for (;;) {
    let u = -1, du = Infinity;
    for (let v = 0; v < n * n; v++) if (!done[v] && dist[v]! < du) { du = dist[v]!; u = v; }
    if (u < 0 || du >= best) break;
    done[u] = 1;
    const g = goal.get(u);
    if (g !== undefined && du + g < best) { best = du + g; bestNode = u; }
    const i = Math.floor(u / n), j = u % n;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const i2 = i + di, j2 = j + dj;
      if (i2 < 0 || j2 < 0 || i2 >= n || j2 >= n) continue;
      // (Not through the Go Karts Club: the streets it took are gone.)
      if (inKartSquare((STREETS[i]! + STREETS[i2]!) / 2, (STREETS[j]! + STREETS[j2]!) / 2)) continue;
      const v = i2 * n + j2, w = du + Math.abs(STREETS[i2]! - STREETS[i]!) + Math.abs(STREETS[j2]! - STREETS[j]!);
      if (w < dist[v]!) { dist[v] = w; prev[v] = u; }
    }
  }
  const path: [number, number][] = [];
  for (let v = bestNode; v >= 0; v = prev[v]!) path.unshift(nodeXZ(v));
  return [from, p0, ...path, p1, end];
}

/** How long a route is (metres). */
export const routeLength = (pts: [number, number][]) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - pts[i - 1]![0], p[1] - pts[i - 1]![1]) : 0), 0);

export type Turn = "straight" | "right" | "left" | "uturn" | "arrive";
/** Which block a point is in (both axes). */
const blockOf2 = (x: number, z: number) => `${blockIndex(x)},${blockIndex(z)}`;
/**
 * What to do next on the way: once in the destination's block (the last street crossed), arrived (✓). On a vehicle,
 * what to do at the next corner of the route (a U-turn first if it runs back the way you're heading); on foot (the
 * route is straight), which way the destination lies from the way you face.
 */
export function nextTurn(pts: [number, number][], heading: number, vehicle: boolean, target: [number, number]): Turn {
  const here = pts[0]!;
  if (outOfTown(target[0], target[1]) ? Math.hypot(target[0] - here[0], target[1] - here[1]) < 30 : blockOf2(here[0], here[1]) === blockOf2(target[0], target[1])) return "arrive";
  const fx = Math.sin(heading), fz = Math.cos(heading);
  const side = (dx: number, dz: number): Turn => {
    const l = Math.hypot(dx, dz) || 1, ahead = (dx * fx + dz * fz) / l, cross = (fx * dz - fz * dx) / l;
    if (ahead < -0.7) return "uturn";
    if (Math.abs(cross) < 0.5 && ahead > 0) return "straight";
    return cross > 0 ? "right" : "left";
  };
  if (!vehicle || pts.length < 5) return side(target[0] - here[0], target[1] - here[1]);
  // pts: here, on the street, the corners…, the end on the street, the target.
  const a = pts[1]!, c = pts[2]!, d = pts[3]!;
  const d1x = c[0] - a[0], d1z = c[1] - a[1], l1 = Math.hypot(d1x, d1z);
  if (l1 > 0.5 && (d1x * fx + d1z * fz) / l1 < -0.5) return "uturn";
  const d2x = d[0] - c[0], d2z = d[1] - c[1], l2 = Math.hypot(d2x, d2z);
  if (l1 < 0.5 || l2 < 0.5) return "straight";
  const turn = (d1x * d2z - d1z * d2x) / (l1 * l2), along = (d1x * d2x + d1z * d2z) / (l1 * l2);
  if (along < -0.7) return "uturn";
  if (Math.abs(turn) < 0.5) return "straight";
  return turn > 0 ? "right" : "left";
}

/** Riding a bike or driving a car (the route follows the streets). */
export const inVehicle = (state: { scooter: { riding: boolean }; cars: { seat: number | null }[] }) => state.scooter.riding || state.cars.some((c) => c.seat === 0);
/** Which way you're heading: the bike's, the car's you drive, or your own. */
export function heading(state: { scooter: { riding: boolean; yaw: number }; cars: { seat: number | null; yaw: number }[]; rotY: number }) {
  if (state.scooter.riding) return state.scooter.yaw;
  const c = state.cars.find((k) => k.seat === 0);
  return c ? c.yaw : state.rotY;
}
