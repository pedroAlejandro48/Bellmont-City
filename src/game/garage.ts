import { APARTMENT_BLOCKS, GARAGE_LANES, addDriveClear, addFloorDip, SIDEWALK_H, blockCenter, blockIndex, blockSpan, generateCity, type Building } from "./config";
import { roomKey, toLocal, toWorld, type Frame } from "./restaurantRoom";
import { LIFT_DOOR, SHAFT, venueLayout } from "./venueRoom";
import { P_Y, floorY } from "./apartments";
import { SW, stairGround, stairPlan, type StairPlan } from "./stairs";
import { P_X1, pHole, pPlan } from "./pstairs";
export { P_X1, P_MID, P_LAND, pHole, pPlan, pStairFrame } from "./pstairs";

/**
 * The apartment buildings' underground garages (pure layout). Everything is in the building's full entrance frame
 * (venueLayout(b, true): origin at the middle of its street face, +x to the right seen from the street, inside at
 * z < 0). The ramp starts down at the kerb, level with the road, cutting straight through the sidewalk (the sidewalk
 * either side stays level, the cut's sides standing walls) and on through the portal, in the building's right-hand GARAGE_STRIP: the left lane (seen from the street) comes out,
 * the right lane goes in, a low divider between them, each behind its own boom gate at the top of the ramp. It runs
 * down under the building and the block behind it to the
 * hall's 20 bays.
 */
export const GARAGE = {
  /** The hall's floor and its ceiling's underside (under the street's ground). */
  G: P_Y, CEIL: -0.3, SLAB: 0.28,
  /**
   * Two lanes from the lobby's door strip (LANE_X0) to the building's outer wall (LANE_X1), ~5.6 m each: seen from the
   * street the left one comes out (LANE_X0..DIV_X0), the right one goes in (DIV_X1..LANE_X1). Between them a divider
   * half a body tall runs down the ramp. They're open from above only as far back as WELL_Z; from there the ramp is
   * deep under the lobby's floor (its ceiling is CEIL).
   */
  ...GARAGE_LANES, divH: 0.9,
  /** The ramp starts down from the road (APRON 0) at the kerb (RAMP_Z0: every apartment building's kerb is 4.75 out
   * from its face) and reaches G at RAMP_Z1 (~40% in its middle), eased over EASE at both ends. */
  apron: 0, rampZ0: 4.75, rampZ1: -9, ease: 3,
  /** Above ground: the strip's ceiling and the portal's top. */
  tunnel: 3.0, portal: 2.8,
  /** The hall: from HALL_Z0 back to HALL_Z1, HALF either side of the block's middle. */
  hallZ0: -14.5, hallZ1: -33.5, half: 21, wall: 0.3,
  /** The divider runs from the face down the ramp's top to LANE_END (below, the way out swings left round the
   * stairs); the gates' arms are across the lanes at GATE_Z. */
  laneEnd: -5.5, gateZ: -0.6, armY: 1.0,
  /** The divider starts DIV_Z0 out from the face (just inside the kerb). */
  divZ0: 0,
  /** The little fences on the sidewalk along both sides of the cut: from the face out to half the sidewalk, FENCE_H tall. */
  fenceH: 1.0,
  spotW: 3.2, spotL: 5.4,
} as const;
const D = 14.5;

export type GWall = { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number };
export type Spot = { n: number; x: number; z: number; yaw: number; wx: number; wz: number; wyaw: number };
export type Rect = { x0: number; x1: number; z0: number; z1: number };
export type GateKind = "in" | "out";
export type Garage = {
  key: string; b: Building; frame: Frame;
  /** The block's middle (local x): the hall is centred on it. */
  xc: number;
  /** Local z of the kerb in front of the portal (the ramp in the road meets it there). */
  kerb: number;
  hall: Rect; spots: Spot[]; walls: GWall[];
  /** Yellow wheel stops at the end of every bay (local rects, BUMPER_H tall): the wheels roll up onto them. */
  stops: Rect[];
  /** The sidewalk's two little fences beside the cut (local rects). */
  fences: Rect[]; pillars: [number, number][];
  /** World boxes: the open strip (the sidewalk's cut and the well in the building's front), the tunnel under the
   * lobby and the block behind it and the hall — for cutting the ground and finding where you are. */
  stripW: Rect; tunnelW: Rect; hallW: Rect; allW: Rect;
  /** The stairs down from the lobby: the hole in the lobby's floor (world), and the whole of it with the elevator's
   * shaft at P (world). */
  stairHoleW: Rect; stairW: Rect;
  /** The two gates: post (local), the arm's world middle, the lane's x range. */
  gates: Record<GateKind, { x: number; z: number; wx: number; wz: number; x0: number; x1: number }>;
};

/** The ramp's height (above the street) at local z (inside the portal; the sidewalk's cut is a curb ramp). */
export function rampY(z: number) {
  const { rampZ0, rampZ1, ease: E, G, apron } = GARAGE, L = rampZ0 - rampZ1, drop = apron - G, m = drop / (L - E);
  const d = Math.max(0, Math.min(L, rampZ0 - z));
  const f = d < E ? m * d * d / (2 * E) : d < L - E ? m * (d - E / 2) : drop - m * (L - d) ** 2 / (2 * E);
  return apron - f;
}

// ---------- the stairs down to P and the elevator's stop there ----------
const WALL_IN = 0.2;
/**
 * The elevator's shaft goes down to P, with a second door in its back wall onto the hall (its front stays shut at
 * P). CORE: the shaft at P (the building's full frame). The building's stairwell stops at the lobby; the stairs down
 * to P are their own, narrower, in the strip left of the lanes in front of the shaft (pPlan()), so both lanes stay
 * free all the way to the hall.
 */
export const CORE = (() => {
  const x0 = -D / 2 + WALL_IN, z0 = -D, z1 = -D + WALL_IN + SHAFT;
  return { x0, shaftX1: x0 + SHAFT, liftX: x0 + SHAFT / 2, z0, inZ: z0 + WALL_IN, z1 };
})();
let MAIN: StairPlan | null = null;
/** The building's stairwell (lobby up) in its full frame (the lobby's frame is the same, moved along x). */
export const mainStairs = (): StairPlan => (MAIN ??= stairPlan({ minX: CORE.x0, minZ: CORE.inZ }));

/**
 * The stairs from the lobby down to P: a switchback in the strip between the building's left wall (CORE.x0) and the
 * left lane's wall (P_X1), in front of the shaft, with two turns. From the lobby, by the elevator, the upper flight
 * goes down toward the street on the lanes' side (a hole in the lobby's floor, railed); at the half-way landing it
 * turns back, and the lower flight comes down on the wall side — under the lobby's floor, which is a walkway there —
 * to P's landing in front of the shaft, whose doorway opens onto the left lane by the hall.
 * As a StairPlan in a frame turned a quarter (pStairFrame): plan x = the building's z, plan z = −its x; the lower
 * flight (+1) is on the wall side, the upper (−1) on the lanes' side.
 */
/** In the stairs down to P (their footprint, walls included; the building's full frame). */
export function inPStairs(lx: number, lz: number) { return lx > CORE.x0 - 0.01 && lx < P_X1 + 0.01 && lz > pPlan().x0 - 0.01 && lz < pPlan().xe + 0.15; }
/** P's doorway onto the left lane (the building's z from–to) and its height. */
export const pDoorway = (): [number, number] => [pPlan().x0 + 0.12, pPlan().xa - 0.08];
export const P_DOOR_H = 2.25;
/** Near the elevator at P (its shaft, or in the hall just behind it): the garage, else null. */
export function pAt(x: number, z: number, y: number): Garage | null {
  if (y > P_Y + 1.2 || y < P_Y - 1) return null;
  for (const g of garages()) {
    if (!inR(g.allW, x, z, 3)) continue;
    const [lx, lz] = toLocal(g.frame, x, z);
    if (lx > CORE.x0 - 0.2 && lx < CORE.shaftX1 + 0.2 && lz > CORE.z0 - 2.6 && lz < CORE.z1) return g;
  }
  return null;
}
/** Whether each building's elevator doors at P are open (set by the elevators' runtime; shut, they're a wall). */
export const pDoorOpen = new Map<string, boolean>();
/** The walls of the shaft at P and of the stairs down to it, with their heights (the building's full frame). */
function coreWalls(): GWall[] {
  const G = P_Y, h = LIFT_DOOR / 2, { x0, shaftX1, liftX, z0, inZ, z1 } = CORE;
  return [
    // The elevator's shaft at P: its back wall with the doors, its sides (the building's wall; the lane's) and its
    // front (shut at P: the stairs' landing in front of it).
    { x0: x0 - WALL_IN, x1: x0, z0, z1, y0: G, y1: 0 },
    { x0, x1: liftX - h, z0, z1: inZ + 0.15, y0: G, y1: 0 }, { x0: liftX + h, x1: shaftX1, z0, z1: inZ + 0.15, y0: G, y1: 0 },
    { x0: liftX - h, x1: liftX + h, z0, z1: inZ + 0.15, y0: G + 2.32, y1: 0 },
    { x0: shaftX1 - 0.15, x1: GARAGE_LANES.laneX0, z0, z1, y0: G, y1: CEIL_P },
    { x0, x1: shaftX1, z0: z1 - 0.15, z1, y0: G, y1: 0 },
    ...pStairWalls(),
  ];
}
/** The stairs down to P's walls (drawn by the garage too). */
export function pStairWalls(): GWall[] {
  const G = P_Y, lobby = floorY(1), { x0, z1 } = CORE, p = pPlan(), [d0, d1] = pDoorway();
  const xm0 = -p.zm - SW / 2, xm1 = -p.zm + SW / 2, RAIL = lobby + 1.0;
  return [
    // The stairs: the building's wall, the lane's wall with P's doorway, the end wall, the wall between the flights
    // (on up as a parapet beside the lobby's hole), a wall across under the upper flight at P; at the lobby the
    // parapet on the hole's lane side and across its end.
    { x0: x0 - WALL_IN, x1: x0, z0: z1, z1: p.xe + 0.15, y0: G, y1: lobby },
    { x0: P_X1, x1: GARAGE_LANES.laneX0, z0: z1, z1: d0, y0: G, y1: CEIL_P }, { x0: P_X1, x1: GARAGE_LANES.laneX0, z0: d1, z1: GARAGE_LANES.wellZ, y0: G, y1: CEIL_P },
    { x0: P_X1, x1: GARAGE_LANES.laneX0, z0: d0, z1: d1, y0: G + P_DOOR_H, y1: CEIL_P },
    { x0, x1: P_X1, z0: p.xe, z1: p.xe + 0.15, y0: G, y1: lobby },
    { x0: xm0, x1: xm1, z0: p.xa, z1: p.xb, y0: G, y1: RAIL },
    { x0: xm1, x1: P_X1, z0: p.xa, z1: p.xa + SW, y0: G, y1: p.flights[1]!.y + p.flights[1]!.rise - 0.25 },
    { x0: P_X1 - 0.1, x1: P_X1, z0: p.xa, z1: Math.min(p.xb, GARAGE_LANES.wellZ), y0: lobby, y1: RAIL },
    { x0: xm1, x1: P_X1, z0: p.xb, z1: p.xb + 0.1, y0: lobby, y1: RAIL },
  ];
}
const CEIL_P = -0.3;
/** The ceiling over the stairs down to P (under the lobby's walkway beside the hole): its underside. */
export const P_CEIL = -0.2;

function aabb(f: Frame, r: Rect): Rect {
  const pts = [toWorld(f, r.x0, r.z0), toWorld(f, r.x1, r.z0), toWorld(f, r.x0, r.z1), toWorld(f, r.x1, r.z1)];
  return { x0: Math.min(...pts.map((p) => p[0])), x1: Math.max(...pts.map((p) => p[0])), z0: Math.min(...pts.map((p) => p[1])), z1: Math.max(...pts.map((p) => p[1])) };
}

/** The divider's pieces down the ramp (local z ranges): it starts at the portal and goes on into the hall. */
export function dividerSegs(n = 16): [number, number][] {
  const out: [number, number][] = [], z0 = GARAGE.divZ0, z1 = GARAGE.laneEnd;
  for (let k = 0; k < n; k++) out.push([z0 + (z1 - z0) * k / n, z0 + (z1 - z0) * (k + 1) / n]);
  return out;
}

function build(b: Building): Garage {
  const L = venueLayout(b, true), f = L.frame;
  // The block's middle in the building's frame: the hall is centred on it, across the block.
  const [xc] = toLocal(f, blockCenter(blockIndex(b.x)), blockCenter(blockIndex(b.z)));
  const g = GARAGE, hall: Rect = { x0: xc - g.half, x1: xc + g.half, z0: g.hallZ1, z1: g.hallZ0 };
  const lane0 = g.laneX0 - g.wallT, lane1 = g.laneX1 + g.wallT, top = floorY(2);
  const walls: GWall[] = [
    // The lobby's side of the open well (up to the floors above), then the lanes' sides under the lobby — the left
    // one up to the stairs' wall (the stairs and the shaft go down to P behind it), the right one to the hall.
    { x0: lane0, x1: g.laneX0, z0: g.wellZ, z1: 0, y0: g.G, y1: top },
    ...coreWalls(),
    // The building's outer wall, and on under the lobby.
    { x0: g.laneX1, x1: lane1, z0: g.wellZ, z1: 0, y0: g.G, y1: top },
    { x0: g.laneX1, x1: lane1, z0: g.hallZ0, z1: g.wellZ, y0: g.G, y1: g.CEIL },
    // The well's back wall (the lobby behind it; the ramp goes on under it) and the lintel over the portal.
    { x0: lane0, x1: lane1, z0: g.wellZ, z1: g.wellZ + 0.2, y0: g.CEIL, y1: top },
    { x0: g.laneX0, x1: g.laneX1, z0: -0.2, z1: 0, y0: g.portal, y1: top },
    // The hall's walls: back, sides, and the front either side of the building (under it: the core's walls, the way
    // in from the ramp).
    { x0: hall.x0 - g.wall, x1: hall.x1 + g.wall, z0: hall.z0 - g.wall, z1: hall.z0, y0: g.G, y1: g.CEIL },
    { x0: hall.x0 - g.wall, x1: hall.x0, z0: hall.z0, z1: hall.z1, y0: g.G, y1: g.CEIL },
    { x0: hall.x1, x1: hall.x1 + g.wall, z0: hall.z0, z1: hall.z1, y0: g.G, y1: g.CEIL },
    ...(CORE.x0 - WALL_IN > hall.x0 ? [{ x0: hall.x0, x1: CORE.x0 - WALL_IN, z0: hall.z1, z1: hall.z1 + g.wall, y0: g.G, y1: g.CEIL }] : []),
    ...(lane1 < hall.x1 ? [{ x0: lane1, x1: hall.x1, z0: hall.z1, z1: hall.z1 + g.wall, y0: g.G, y1: g.CEIL }] : []),
  ];
  // The divider (in pieces down the slope).
  for (const [za, zb] of dividerSegs()) {
    const ya = rampY(za), yb = rampY(zb);
    walls.push({ x0: g.divX0, x1: g.divX1, z0: zb, z1: za, y0: Math.min(ya, yb) - 0.05, y1: Math.max(ya, yb) + g.divH });
  }
  // Bays: a row along the back wall (facing it) and a row along the front (beside the lanes), 20 in all.
  const spots: Spot[] = [], W = g.spotW, Lg = g.spotL;
  const add = (x: number, z: number, yaw: number) => { const [wx, wz] = toWorld(f, x, z); spots.push({ n: spots.length + 1, x, z, yaw, wx, wz, wyaw: yaw + f.rot }); };
  const backZ = hall.z0 + Lg / 2, frontZ = hall.z1 - Lg / 2;
  const back = Math.floor((hall.x1 - hall.x0) / W);
  for (let k = 0; k < back && spots.length < 20; k++) add(hall.x0 + W * (k + 0.5) + (hall.x1 - hall.x0 - back * W) / 2, backZ, Math.PI);
  // (The front row: never in front of the elevator's or the stairs' doors, nor the way in from the ramp — a car's
  // width clear of each.)
  const free: [number, number][] = [[hall.x0, CORE.x0 - 0.6], [lane1 + 0.8, hall.x1]];
  for (const [a, c] of free) { const n = Math.floor((c - a) / W); for (let k = 0; k < n && spots.length < 20; k++) add(a + W * (k + 0.5), frontZ, 0); }
  // Square pillars along the back wall between every third pair of bays.
  const pillars: [number, number][] = [];
  for (let k = 2; k < back; k += 3) pillars.push([hall.x0 + W * k + (hall.x1 - hall.x0 - back * W) / 2, hall.z0 + 0.25]);
  const kerb = kerbOf(f, b);
  const stripW = aabb(f, { x0: lane0, x1: lane1, z0: g.wellZ, z1: kerb });
  const tunnelW = aabb(f, { x0: lane0, x1: lane1, z0: g.hallZ0, z1: g.wellZ });
  const hallW = aabb(f, { x0: hall.x0 - g.wall, x1: hall.x1 + g.wall, z0: hall.z0 - g.wall, z1: hall.z1 + g.wall });
  const stairHoleW = aabb(f, pHole());
  const stairW = aabb(f, { x0: CORE.x0 - WALL_IN, x1: GARAGE_LANES.laneX0, z0: CORE.z0 - 0.3, z1: pPlan().xe + 0.15 });
  const allW = { x0: Math.min(stripW.x0, hallW.x0, tunnelW.x0, stairW.x0), x1: Math.max(stripW.x1, hallW.x1, tunnelW.x1, stairW.x1), z0: Math.min(stripW.z0, hallW.z0, tunnelW.z0, stairW.z0), z1: Math.max(stripW.z1, hallW.z1, tunnelW.z1, stairW.z1) };
  const gate = (x: number, x0: number, x1: number) => { const [wx, wz] = toWorld(f, (x0 + x1) / 2, g.gateZ); return { x, z: g.gateZ, wx, wz, x0, x1 }; };
  const gates = { out: gate(g.laneX0 + 0.2, g.laneX0, g.divX0), in: gate(g.laneX1 - 0.2, g.divX1, g.laneX1) };
  // The little fences along the cut's sides on the sidewalk, from the face to half way to the kerb (the street half
  // stays open); solid to everyone (garageWalls, the physics, NPCs through fenceBoxes).
  const fences: Rect[] = [{ x0: lane0 - 0.07, x1: lane0 - 0.01, z0: 0.05, z1: kerb / 2 }, { x0: lane1 + 0.01, x1: lane1 + 0.07, z0: 0.05, z1: kerb / 2 }];
  for (const r of fences) walls.push({ ...r, y0: SIDEWALK_H, y1: SIDEWALK_H + g.fenceH });
  const stops: Rect[] = spots.map((sp) => { const z = sp.z + (sp.yaw === 0 ? 1 : -1) * (Lg / 2 - 0.55); return { x0: sp.x - 0.85, x1: sp.x + 0.85, z0: z - 0.11, z1: z + 0.11 }; });
  return { key: roomKey(b), b, frame: f, xc, kerb, hall, spots, stops, fences, walls, pillars, stripW, tunnelW, hallW, allW, stairHoleW, stairW, gates };
}
/** Local z of the kerb in front of the building (where its block's sidewalk ends). */
function kerbOf(f: Frame, b: Building) {
  const [x0, x1] = blockSpan(blockIndex(b.x)), [z0, z1] = blockSpan(blockIndex(b.z));
  // The block's edge straight out from the facade: the largest local z of its corners.
  return Math.max(...[[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => toLocal(f, x!, z!)[1]));
}

/** Every garage's sidewalk fences as world boxes (for NPCs to walk round). */
let FENCES: { x: number; z: number; hx: number; hz: number; yaw: number }[] | null = null;
export function fenceBoxes() {
  if (FENCES) return FENCES;
  FENCES = [];
  for (const g of garages()) for (const w of g.fences) { const [x, z] = toWorld(g.frame, (w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2); FENCES.push({ x, z, hx: (w.x1 - w.x0) / 2, hz: (w.z1 - w.z0) / 2, yaw: g.frame.rot }); }
  return FENCES;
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
  // Nothing stands on the driveway (trees, lamps): the sidewalk in front of the portal.
  const [ax, az] = toWorld(g.frame, GARAGE.laneX0 - 1, -0.5), [bx, bz] = toWorld(g.frame, GARAGE.laneX1 + 1, g.kerb + 1);
  addDriveClear({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) });
}
// (Where the ramp cuts through the sidewalk, the floor everyone else reads — NPCs, things dropped — is the ramp.)
addFloorDip((x, z) => {
  for (const g of garages()) {
    const r = g.stripW;
    if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) continue;
    const [lx, lz] = toLocal(g.frame, x, z);
    if (lz >= 0 && lz <= g.kerb && lx >= GARAGE.laneX0 - GARAGE.wallT && lx <= GARAGE.laneX1 + GARAGE.wallT) return rampY(lz);
  }
  return null;
});
/** The gates' arms stand on the ramp here (their pivots' height). */
export const GATE_Y = rampY(GARAGE.gateZ);
export const garageByKey = (key: string) => garages().find((g) => g.key === key);

const inR = (r: Rect, x: number, z: number, m = 0) => x >= r.x0 - m && x <= r.x1 + m && z >= r.z0 - m && z <= r.z1 + m;
export type Where = { g: Garage; lx: number; lz: number; part: "ramp" | "hall" | "stairs" };
/** Which garage (x, z) at height y is in, and where: on the ramp (any height in the open well; under the lobby's floor behind it), or in the hall (below ground). */
export function garageAt(x: number, z: number, y: number): Where | null {
  for (const g of garages()) {
    if (!inR(g.allW, x, z)) continue;
    const [lx, lz] = toLocal(g.frame, x, z);
    // The stairs down to P and their landing (below the lobby's floor; from the lobby's height only over the hole).
    if (inPStairs(lx, lz) && (y < -0.6 || inR(pHole(), lx, lz))) return { g, lx, lz, part: "stairs" };
    // (Behind the well the ramp is under the lobby's floor: only what's below that floor is in it.)
    if (lx >= GARAGE.laneX0 - GARAGE.wallT && lx <= GARAGE.laneX1 + GARAGE.wallT && lz <= g.kerb && lz >= GARAGE.hallZ0 && (lz >= GARAGE.wellZ || y < -1)) return { g, lx, lz, part: "ramp" };
    if (y < -1 && lx >= g.hall.x0 - GARAGE.wall && lx <= g.hall.x1 + GARAGE.wall && lz >= g.hall.z0 - GARAGE.wall && lz <= g.hall.z1) return { g, lx, lz, part: "hall" };
  }
  return null;
}
/** The ground's height at (x, z) for something at height y, in a garage (the ramp, the hall's floor), or null. */
export function garageGround(x: number, z: number, y: number): number | null {
  const w = garageAt(x, z, y);
  if (!w) return null;
  if (w.part === "ramp") return rampY(w.lz);
  if (w.part === "stairs") return stairGround(pPlan(), w.lz, -w.lx, y) ?? GARAGE.G;
  return w.g.stops.some((r) => inR(r, w.lx, w.lz)) ? GARAGE.G + BUMPER_H : GARAGE.G;
}
/** How tall the bays' wheel stops are. */
export const BUMPER_H = 0.12;
/** Whether something at (x, z, y) is under the street (in the hall or the ramp's lower part): the city's buildings,
 * trees and the park don't apply there, only the garage's walls. */
export function underground(x: number, z: number, y: number) { const w = garageAt(x, z, y); return !!w && (w.part === "hall" || y < -0.6); }

/** The walls (as world boxes with their heights) that apply to someone at (x, z) with their feet at y (a person
 * `tall` high): only those beside them in height. */
export function garageWalls(g: Garage, y: number, tall: number): { x: number; z: number; hx: number; hz: number; yaw: number }[] {
  const out: { x: number; z: number; hx: number; hz: number; yaw: number }[] = [];
  const box = (w: { x0: number; x1: number; z0: number; z1: number }) => { const [x, z] = toWorld(g.frame, (w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2); out.push({ x, z, hx: (w.x1 - w.x0) / 2, hz: (w.z1 - w.z0) / 2, yaw: g.frame.rot }); };
  for (const w of g.walls) if (y < w.y1 - 0.05 && y + tall > w.y0 + 0.05) box(w);
  // (The elevator's doors at P, while they're shut.)
  if (!pDoorOpen.get(g.key) && y < GARAGE.G + 2.3) box({ x0: CORE.liftX - LIFT_DOOR / 2, x1: CORE.liftX + LIFT_DOOR / 2, z0: CORE.z0, z1: CORE.inZ + 0.15 });
  for (const [px, pz] of g.pillars) box({ x0: px - 0.22, x1: px + 0.22, z0: pz - 0.22, z1: pz + 0.22 });
  return out;
}

/** The boom gate: how far up (0 down, 1 up) — it rises in RISE s and comes down twice as fast. */
export const GATE = { rise: 2.5, zone: 7, stopSpeed: 1.2 };
export function stepGate(k: number, open: boolean, dt: number) { return open ? Math.min(1, k + dt / GATE.rise) : Math.max(0, k - 2 * dt / GATE.rise); }
/** The arm's angle (raised by `k`, eased). */
export const gateAngle = (k: number) => { const e = k * k * (3 - 2 * k); return e * Math.PI * 0.47; };
/**
 * Whether a car at local (lx, lz) moving at `speed` wants gate `kind` up. The right gate ("in") opens only for a
 * resident's car stopped in front of it in the right lane, coming in; the left one ("out") only for a car stopped
 * behind it in the left lane, going out. Once up it stays up while that car is near, and comes down as soon as the
 * car is through (its back clear of the arm) — never for anyone the wrong way.
 */
export function wantsGate(kind: GateKind, lx: number, lz: number, speed: number, resident: boolean, already: boolean) {
  const g = GARAGE, [x0, x1] = kind === "in" ? [g.divX1, g.laneX1] : [g.laneX0, g.divX0];
  if (lx < x0 - 0.4 || lx > x1 + 0.4) return false;
  // How far the car still is from the gate on its way (> 0: before it).
  const d = kind === "in" ? lz - g.gateZ : g.gateZ - lz;
  if (already) return d > -3.6 && d < 8;
  if (Math.abs(speed) > GATE.stopSpeed) return false;
  return d > 0 && d < 6.5 && (kind === "out" || resident);
}

/** The underground parts of the ground to leave out (world boxes) — the ramp's strip and the hall. */
export const groundHoles = (g: Garage): Rect[] => [g.stripW, g.tunnelW, g.hallW, g.stairHoleW];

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

