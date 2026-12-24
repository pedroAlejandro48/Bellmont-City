// Bell Mall (pure): the clothes store's building has a second floor. The elevator stands in the middle of the back
// wall (one car, one door, the apartments' car rules: liftCar.ts), the stairwell beside it on the women's side (the
// apartments' stairs: two flights round a half-way landing, stairs.ts). Floor 1 is the shop (threads.ts), floor 2
// the accessories floor (its own Room, in state.rooms under `<key>#2`; state.level while up there).
// Room frame as everywhere (venueRoom): x across the front, z from the front wall into the room (negative).
import { BUILDING_ENTRANCE, type Building } from "./config";
import { floorY } from "./apartments";
import { roomKey, type Box, type Room } from "./restaurantRoom";
import { lobbyStairWall, landingOpening, stairPlan, stairWalls, SW, type StairPlan } from "./stairs";
import { mallUpLayout, type MallUpLayout } from "./mallShop";
import { SHAFT, shaftSolids, type VenueLayout } from "./venueRoom";

/** The store's name (shown on its sign, panels and the map). */
export const MALL_NAME = "Bell Mall";
/** The upstairs floor's height above the street floor (the ground floor's height), its clear height to the ceiling,
 * and the building's height (its roof). */
export const MALL_UP = BUILDING_ENTRANCE.floorHeight, MALL_CLEAR = 3.4;
/** The top of the elevator's shaft and the stairwell (the upstairs ceiling), above the street floor. */
export const MALL_TOP = MALL_UP + MALL_CLEAR;
/** The lift key a mall's car has in the shared LiftSystem (apartment buildings use their own key). */
export const mallLiftKey = (b: { x: number; z: number }) => `mall:${roomKey(b)}`;
export const isMallLift = (k: string) => k.startsWith("mall:");
/** The upstairs room's key. */
export const upKey = (b: { x: number; z: number }) => `${roomKey(b)}#2`;
export const isMall = (b: Building) => b.venue === "clothing";

/** The core in the room frame: the shaft's corner (its middle on the back wall's middle), the stairs beside it. */
export function mallCore(bounds: { minX: number; minZ: number }) {
  const minX = -SHAFT / 2, minZ = bounds.minZ;
  const full = stairPlan({ minX, minZ });
  // (Only the first storey of the apartments' stairwell: street floor → half-way landing → floor 2.)
  const plan: StairPlan = { ...full, flights: full.flights.slice(0, 2), west: full.west.slice(0, 2), east: full.east.slice(0, 1) };
  const shaft = shaftSolids(minX, minZ);
  return {
    minX, minZ, cx: 0, front: minZ + SHAFT, plan, shaft,
    /** The hole in the floor between the storeys (the shaft and the stairwell, to their outer faces). */
    hole: { x0: minX - 0.01, x1: plan.xe + 0.15, z0: minZ - 0.2, z1: plan.z1 + SW },
    opening: landingOpening(plan),
  };
}
export type MallCore = ReturnType<typeof mallCore>;
/** Where a cart may never go (room frame): the elevator and the stairwell, their doorways included, on either floor. */
export function cartKeepOut(c: MallCore): Box[] {
  const z1 = c.front + 0.05, h = c.hole;
  return [{ x: (h.x0 + h.x1) / 2, z: (c.minZ + z1) / 2, hx: (h.x1 - h.x0) / 2 + 0.05, hz: (z1 - c.minZ) / 2 }];
}

/** The ground floor's extra solids and camera walls (venueLayout adds them): the shaft (its doorway a box moved
 * away while the doors are open), the stairwell's walls, its landing's gate (shut while you're up the stairs). */
export function mallGroundSolids(bounds: { minX: number; minZ: number }) {
  const c = mallCore(bounds), sw = [...stairWalls(c.plan), lobbyStairWall(c.plan)];
  const [a, b] = c.opening;
  const stairGate = { x: 1e6, z: 1e6, hx: (b - a) / 2, hz: SW / 2, home: [(a + b) / 2, c.plan.z1 + SW / 2] } as Box;
  return { solids: [...c.shaft.walls, c.shaft.door, c.shaft.back, ...sw, stairGate], liftDoor: c.shaft.door, stairGate, walls: [...c.shaft.walls, c.shaft.back, ...sw].map((w) => ({ ...w })), core: c };
}

export type MallUpper = Room & VenueLayout & { shop: MallUpLayout; upper: 2; y: number; stairs: StairPlan; liftDoor: Box; core: MallCore; walls: Box[] };

/** The upstairs floor as a Room (made once per building: mallUpperOf). */
function mallUpper(L: VenueLayout): MallUpper {
  const c = mallCore(L.bounds), sw = stairWalls(c.plan, true, true);
  const door = { ...c.shaft.door };
  const shop = mallUpLayout(L.bounds, c.front, c.opening[1], c.plan.xe + 0.15);
  // (Every fixture up there stands square to the walls: its box is its width × depth.)
  const solids: Box[] = [...c.shaft.walls, door, c.shaft.back, ...sw, ...shop.fixtures.filter((f) => f.solid).map((f) => ({ x: f.x, z: f.z, hx: f.w / 2, hz: f.d / 2 }))];
  return {
    ...L, key: `${L.key}#2`, upper: 2, y: floorY(2), fixtures: [], plants: [], frontWindows: [], sideWindows: [],
    items: [], doors: { left: 0, right: 0 }, solids, liftDoor: door, stairs: c.plan, core: c, shop,
    walls: [...c.shaft.walls, c.shaft.back, ...sw].map((w) => ({ ...w })),
  } as MallUpper;
}
const uppers = new Map<string, MallUpper>();
export function mallUpperOf(L: VenueLayout): MallUpper {
  let u = uppers.get(L.key);
  if (!u) { u = mallUpper(L); uppers.set(L.key, u); }
  return u;
}

/** Windows upstairs (a along the wall, sill height): the front (either side of where the door is below) and the
 * window side, like the shop's. */
export function upperWindows(L: { width: number; depth: number; bounds: { minZ: number } }) {
  const front: [number, number][] = [];
  for (let a = -L.width / 2 + 1.0; a + 2.2 < L.width / 2 - 0.8; a += 3.2) front.push([a, a + 2.2]);
  const side: [number, number][] = [];
  for (let z = L.bounds.minZ + 3.4; z + 2.0 < -0.8; z += 3.0) side.push([z, z + 2.0]);
  return { front, side, y0: 0.9, y1: 2.6 };
}
