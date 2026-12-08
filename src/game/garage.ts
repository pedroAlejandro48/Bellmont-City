import { APARTMENT_BLOCKS, SIDEWALK_H, addCurbRamp, addDriveClear, blockCenter, blockIndex, blockSpan, generateCity, type Building, type CurbRamp } from "./config";
import { roomKey, toLocal, toWorld, type Frame } from "./restaurantRoom";
import { venueLayout } from "./venueRoom";
import { floorY } from "./apartments";

/**
 * The apartment buildings' underground garages (pure layout). Everything is in the building's full entrance frame
 * (venueLayout(b, true): origin at the middle of its street face, +x to the right seen from the street, inside at
 * z < 0). The right-hand GARAGE_STRIP of the ground floor is the ramp: from the street through an open portal, down
 * to the hall under the block behind the building, past the residents' boom gate into the hall's 20 bays.
 */
export const GARAGE = {
  /** The hall's floor and its ceiling's underside (under the street's ground). */
  G: -2.5, CEIL: -0.3, SLAB: 0.28,
  /** The lane between its two walls (the lobby's right wall, the building's outer wall). */
  laneX0: 3.25, laneX1: 7.05, wallT: 0.2,
  /** The ramp: level with the sidewalk to RAMP_Z0, down to G at RAMP_Z1, eased over EASE at both ends. */
  rampZ0: -0.6, rampZ1: -13.6, ease: 2.5,
  /** Above ground: the strip's ceiling, and the portal's top (a lintel up to the next floor above it). */
  tunnel: 3.0, portal: 2.8,
  /** The hall: from the building's back (z −14.5) back to HALL_Z1, HALF either side of the block's middle. */
  hallZ0: -14.5, hallZ1: -31.5, half: 16.8, wall: 0.3,
  /** The lane's walls go on into the hall to LANE_END; the gate's arm is across the lane at GATE_Z. */
  laneEnd: -16.5, gateZ: -16.0, armY: 1.0,
  spotW: 2.8, spotL: 5.2,
} as const;
const D = 14.5;

export type GWall = { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number };
export type Spot = { n: number; x: number; z: number; yaw: number; wx: number; wz: number; wyaw: number };
export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type Garage = {
  key: string; b: Building; frame: Frame;
  /** The block's middle (local x): the hall is centred on it. */
  xc: number;
  hall: Rect; spots: Spot[]; walls: GWall[]; pillars: [number, number][];
  /** World boxes: the strip (ramp) and the hall, for cutting the ground and finding where you are. */
  stripW: Rect; hallW: Rect; allW: Rect;
  ramp: CurbRamp;
  /** The gate's post (local) and the arm's world middle. */
  gate: { x: number; z: number; wx: number; wz: number };
};

/** The ramp's height (above the street) at local z. */
export function rampY(z: number) {
  const { rampZ0, rampZ1, ease: E, G } = GARAGE, L = rampZ0 - rampZ1, drop = SIDEWALK_H - G, m = drop / (L - E);
  const d = Math.max(0, Math.min(L, rampZ0 - z));
  const f = d < E ? m * d * d / (2 * E) : d < L - E ? m * (d - E / 2) : drop - m * (L - d) ** 2 / (2 * E);
  return SIDEWALK_H - f;
}

function aabb(f: Frame, r: Rect): Rect {
  const pts = [toWorld(f, r.x0, r.z0), toWorld(f, r.x1, r.z0), toWorld(f, r.x0, r.z1), toWorld(f, r.x1, r.z1)];
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) };
}

function build(b: Building): Garage {
  const L = venueLayout(b, true), f = L.frame;
  // The block's middle in the building's frame: the hall is centred on it, across the block.
  const [xc] = toLocal(f, blockCenter(blockIndex(b.x)), blockCenter(blockIndex(b.z)));
  const g = GARAGE, hall: Rect = { x0: xc - g.half, x1: xc + g.half, z0: g.hallZ1, z1: g.hallZ0 };
  const lane0 = g.laneX0 - g.wallT, lane1 = g.laneX1 + g.wallT, top = floorY(2);
  const walls: GWall[] = [
    // The lane's two walls, from the street face down the ramp and on into the hall.
    { x0: lane0, x1: g.laneX0, z0: g.laneEnd, z1: 0, y0: g.G, y1: top },
    { x0: g.laneX1, x1: lane1, z0: g.laneEnd, z1: 0, y0: g.G, y1: top },
    // Above ground: the strip's back wall (the hall's opening is under it) and the lintel over the portal.
    { x0: g.laneX0, x1: g.laneX1, z0: -D, z1: -D + 0.2, y0: g.CEIL, y1: top },
    { x0: g.laneX0, x1: g.laneX1, z0: -0.2, z1: 0, y0: g.portal, y1: top },
    // The hall's walls (the front one open where the lane comes in).
    // (Back wall, sides, and the front either side of where the lane comes in under the building.)
    { x0: hall.x0 - g.wall, x1: hall.x1 + g.wall, z0: hall.z0 - g.wall, z1: hall.z0, y0: g.G, y1: g.CEIL },
    { x0: hall.x0 - g.wall, x1: hall.x0, z0: hall.z0, z1: hall.z1, y0: g.G, y1: g.CEIL },
    { x0: hall.x1, x1: hall.x1 + g.wall, z0: hall.z0, z1: hall.z1, y0: g.G, y1: g.CEIL },
    ...(lane0 > hall.x0 ? [{ x0: hall.x0, x1: lane0, z0: hall.z1, z1: hall.z1 + g.wall, y0: g.G, y1: g.CEIL }] : []),
    ...(lane1 < hall.x1 ? [{ x0: lane1, x1: hall.x1, z0: hall.z1, z1: hall.z1 + g.wall, y0: g.G, y1: g.CEIL }] : []),
  ];
  // Bays: a row along the back wall (facing it) and a row along the front (beside the lane), 20 in all.
  const spots: Spot[] = [], W = g.spotW, Lg = g.spotL;
  const add = (x: number, z: number, yaw: number) => { const [wx, wz] = toWorld(f, x, z); spots.push({ n: spots.length + 1, x, z, yaw, wx, wz, wyaw: yaw + f.rot }); };
  const backZ = hall.z0 + Lg / 2, frontZ = hall.z1 - Lg / 2;
  const back = Math.floor((hall.x1 - hall.x0) / W);
  for (let k = 0; k < back && spots.length < 20; k++) add(hall.x0 + W * (k + 0.5) + (hall.x1 - hall.x0 - back * W) / 2, backZ, Math.PI);
  // (The front row skips the lane and a car's width either side of it, to turn in and out.)
  const free: [number, number][] = [[hall.x0, lane0 - 0.6], [lane1 + 0.6, hall.x1]];
  for (const [a, c] of free) { const n = Math.floor((c - a) / W); for (let k = 0; k < n && spots.length < 20; k++) add(a + W * (k + 0.5), frontZ, 0); }
  // Square pillars along the back wall between every second pair of bays.
  const pillars: [number, number][] = [];
  for (let k = 2; k < back; k += 3) pillars.push([hall.x0 + W * k + (hall.x1 - hall.x0 - back * W) / 2, hall.z0 + 0.25]);
  const stripW = aabb(f, { x0: lane0, x1: lane1, z0: -D, z1: g.rampZ0 });
  const hallW = aabb(f, { x0: hall.x0 - g.wall, x1: hall.x1 + g.wall, z0: hall.z0 - g.wall, z1: hall.z1 + g.wall });
  const allW = { x0: Math.min(stripW.x0, hallW.x0), x1: Math.max(stripW.x1, hallW.x1), z0: Math.min(stripW.z0, hallW.z0), z1: Math.max(stripW.z1, hallW.z1) };
  // The driveway's ramp in the sidewalk, from the kerb CURB 1.5 m in.
  const kerb = kerbOf(f, b), [rx0, rz0] = toWorld(f, g.laneX0, kerb), [rx1, rz1] = toWorld(f, g.laneX1, kerb - 1.5);
  const alongZ = Math.abs(f.c) > 0.5;
  const [fx, fz] = toWorld(f, 0, kerb), [tx, tz] = toWorld(f, 0, kerb - 1.5);
  const ramp: CurbRamp = { x0: Math.min(rx0, rx1), x1: Math.max(rx0, rx1), z0: Math.min(rz0, rz1), z1: Math.max(rz0, rz1), foot: alongZ ? fz : fx, top: alongZ ? tz : tx, axis: alongZ ? "z" : "x" };
  const [gx, gz] = toWorld(f, (g.laneX0 + g.laneX1) / 2, g.gateZ);
  return { key: roomKey(b), b, frame: f, xc, hall, spots, walls, pillars, stripW, hallW, allW, ramp, gate: { x: g.laneX1 - 0.2, z: g.gateZ, wx: gx, wz: gz } };
}
/** Local z of the kerb in front of the building (where its block's sidewalk ends). */
function kerbOf(f: Frame, b: Building) {
  const [x0, x1] = blockSpan(blockIndex(b.x)), [z0, z1] = blockSpan(blockIndex(b.z));
  // The block's edge straight out from the facade: the largest local z of its corners.
  return Math.max(...[[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => toLocal(f, x!, z!)[1]));
}

let ALL: Garage[] | null = null;
/** Every apartment building's garage (the buildings don't depend on the world's seed). */
export function garages(): Garage[] {
  if (ALL) return ALL;
  ALL = [];
  for (const [i, j] of APARTMENT_BLOCKS) {
    const city = generateCity(1, blockCenter(i), blockCenter(j), 0);
    const b = city.buildings.find((x) => x.venue === "apartments");
    if (b) ALL.push(build(b));
  }
  return ALL;
}
for (const g of garages()) {
  addCurbRamp(g.ramp);
  // Nothing stands on the driveway (trees, lamps): its ramp and the sidewalk in front of the portal.
  const [ax, az] = toWorld(g.frame, GARAGE.laneX0 - 1, 0), [bx, bz] = toWorld(g.frame, GARAGE.laneX1 + 1, 6);
  addDriveClear({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) });
}
export const garageByKey = (key: string) => garages().find((g) => g.key === key);

const inR = (r: Rect, x: number, z: number, m = 0) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;
export type Where = { g: Garage; lx: number; lz: number; part: "ramp" | "hall" };
/** Which garage (x, z) at height y is in, and where: on the ramp (any height in the strip), or in the hall (below ground). */
export function garageAt(x: number, z: number, y: number): Where | null {
  for (const g of garages()) {
    if (!inR(g.allW, x, z)) continue;
    const [lx, lz] = toLocal(g.frame, x, z);
    if (lx >= GARAGE.laneX0 - GARAGE.wallT && lx <= GARAGE.laneX1 + GARAGE.wallT && lz <= GARAGE.rampZ0 && lz >= GARAGE.hallZ0) return { g, lx, lz, part: "ramp" };
    if (y < -1 && lx >= g.hall.x0 - GARAGE.wall && lx <= g.hall.x1 + GARAGE.wall && lz >= g.hall.z0 - GARAGE.wall && lz <= g.hall.z1) return { g, lx, lz, part: "hall" };
  }
  return null;
}
/** The ground's height at (x, z) for something at height y, in a garage (the ramp, the hall's floor), or null. */
export function garageGround(x: number, z: number, y: number): number | null {
  const w = garageAt(x, z, y);
  if (!w) return null;
  return w.part === "ramp" ? rampY(w.lz) : GARAGE.G;
}
/** Whether something at (x, z, y) is under the street (in the hall or the ramp's lower part): the city's buildings,
 * trees and the park don't apply there, only the garage's walls. */
export function underground(x: number, z: number, y: number) { const w = garageAt(x, z, y); return !!w && (w.part === "hall" || y < -0.2); }

/** The walls (as world boxes with their heights) that apply to someone at (x, z) with their feet at y (a person
 * `tall` high): only those beside them in height. */
export function garageWalls(g: Garage, y: number, tall: number): { x: number; z: number; hx: number; hz: number; yaw: number }[] {
  const out: { x: number; z: number; hx: number; hz: number; yaw: number }[] = [];
  const box = (w: { x0: number; x1: number; z0: number; z1: number }) => { const [x, z] = toWorld(g.frame, (w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2); out.push({ x, z, hx: (w.x1 - w.x0) / 2, hz: (w.z1 - w.z0) / 2, yaw: g.frame.rot }); };
  for (const w of g.walls) if (y < w.y1 - 0.05 && y + tall > w.y0 + 0.05) box(w);
  for (const [px, pz] of g.pillars) box({ x0: px - 0.22, x1: px + 0.22, z0: pz - 0.22, z1: pz + 0.22 });
  return out;
}

/** The boom gate: how far up (0 down, 1 up) — it rises in RISE s and comes down twice as fast. */
export const GATE = { rise: 2.5, zone: 7, stopSpeed: 1.2 };
export function stepGate(k: number, open: boolean, dt: number) { return open ? Math.min(1, k + dt / GATE.rise) : Math.max(0, k - 2 * dt / GATE.rise); }
/** The arm's angle (raised by `k`, eased). */
export const gateAngle = (k: number) => { const e = k * k * (3 - 2 * k); return e * Math.PI * 0.47; };
/**
 * Whether a car at local (lx, lz) moving at `speed` with yaw (local) wants the gate up: stopped in front of it
 * coming in (a resident), or behind it going out (anyone), or still in the zone after it rose (until it's past).
 */
export function wantsGate(lx: number, lz: number, speed: number, resident: boolean, already: boolean) {
  const inLane = lx > GARAGE.laneX0 - 0.3 && lx < GARAGE.laneX1 + 0.3;
  if (!inLane) return false;
  const d = lz - GARAGE.gateZ;
  if (Math.abs(d) > GATE.zone) return false;
  if (already) return Math.abs(d) < 6;
  if (Math.abs(speed) > GATE.stopSpeed) return false;
  return d > 0 ? resident && d < 5 : d > -5;
}

/** The underground parts of the ground to leave out (world boxes) — the ramp's strip and the hall. */
export const groundHoles = (g: Garage): Rect[] => [g.stripW, g.hallW];

/** A rectangle less some holes, as rectangles (rows of the holes' edges, cells merged along each row). */
export function rectMinus(o: Rect, holes: Rect[]): Rect[] {
  const hs = holes.filter((h) => h.x1 > o.x0 && h.x0 < o.x1 && h.z1 > o.z0 && h.z0 < o.z1);
  if (!hs.length) return [o];
  const cut = (lo: number, hi: number, v: number[]) => [...new Set([lo, hi, ...v.filter((x) => x > lo && x < hi)])].sort((a, b) => a - b);
  const xs = cut(o.x0, o.x1, hs.flatMap((h) => [h.x0, h.x1])), zs = cut(o.z0, o.z1, hs.flatMap((h) => [h.z0, h.z1]));
  const out: Rect[] = [];
  for (let j = 0; j < zs.length - 1; j++) {
    const z0 = zs[j]!, z1 = zs[j + 1]!, zm = (z0 + z1) / 2;
    let run: number | null = null;
    for (let i = 0; i < xs.length; i++) {
      const x0 = xs[i]!, x1 = xs[i + 1];
      const holed = x1 === undefined || hs.some((h) => (x0 + x1) / 2 > h.x0 && (x0 + x1) / 2 < h.x1 && zm > h.z0 && zm < h.z1);
      if (!holed && run === null) run = x0;
      if (holed && run !== null) { out.push({ x0: run, x1: x0, z0, z1 }); run = null; }
    }
  }
  return out;
}
