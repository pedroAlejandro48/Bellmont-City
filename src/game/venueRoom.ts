// Venue rooms (pure): the shops, the hospital and the police station as rooms you walk into, in the entrance's own
// frame like the restaurants (origin at the middle of the entrance wall, +z out to the street, +x to the right of
// someone looking at the door from outside, so also to the right of someone walking in). Each room is a list of
// fixtures; the solid ones are what people bump into, and the renderer draws each by its type.
import { threadsLayout } from "./threads";
import { GARAGE_LANES, LOBBY_DOOR_X, buildingLayout, type Building, type VenueKind } from "./config";
import { LEAF, WALL, roomKey, type Box, type Frame, type RoomLayout } from "./restaurantRoom";
import { SW, landingOpening, lobbyStairWall, stairPlan, stairWalls } from "./stairs";

export type FixtureType =
  | "desk" | "chairOffice" | "bench" | "waitChair" | "flag" | "board" | "redCross" | "bed" | "curtain"
  | "treadmill" | "weightBench" | "dumbbells" | "pullupBar" | "mirror" | "mats"
  | "wallRail" | "rail2" | "fitRoom" | "shoeWall" | "pegboard" | "hatTable" | "hatStand" | "cartLane" | "thrCounter" | "counterSide" | "tieStand" | "glassesWall" | "sockTable"
  | "rack" | "shelfClothes" | "fittingRoom"
  | "bikeDisplay" | "toolWall" | "tireRack" | "workbench"
  | "shelf" | "crate" | "baskets" | "checkout"
  | "shaft" | "sofa" | "armchair" | "coffeeTable" | "rug" | "mailboxes" | "painting"
  | "mural" | "cooler" | "cabinet"
  | "salonStation" | "salonChair" | "washBasin" | "salonCart" | "hoodDryer" | "productShelf" | "plant" | "salonSign" | "hairPoster" | "coatRack" | "sideTable" | "nailTable" | "roundRug" | "chandelier";
/** A fixture: centre (x, z), its front facing local yaw `rot` (0 = toward the entrance, +z), its size across (`w`,
 * along its front) and deep (`d`), and whether people bump into it. `tag` picks a variant (a fruit, a paint…). */
export type Fixture = { type: FixtureType; x: number; z: number; rot: number; w: number; d: number; solid: boolean; tag?: string };
export type VenueLayout = RoomLayout & {
  /** Apartments' lobby: the elevator doorway's box (solid while the doors are shut). */
  liftDoor?: Box;
  /** Apartments' lobby: the stairs' opening's gate (shut while up the stairs; its `home` is where it goes). */
  stairGate?: Box;
  /** Apartments' lobby: the shaft's walls (the camera stays in front of them). */
  walls?: Box[];
  /** Apartments' lobby: the garage's open well in its front-right corner (local x from `x0` to the right wall, z from
   * `z0` to the front): not part of the room — no floor, walls round it. */
  well?: { x0: number; z0: number };
  venue: VenueKind;
  fixtures: Fixture[];
  /** Where a customer stands to be served (the counter or the desk), facing `yaw` (local). */
  service: { x: number; z: number; yaw: number };
  /** Where the staff member stands or sits, facing the customer. */
  staff: { x: number; z: number; yaw: number; sit: boolean };
  /** The hospital: the wall across the room (at `z`) with its door (`doorX`, `doorW` wide), the reception in front
   * of it and the treatment room behind; the bed (its middle, along z), where the nurse waits. */
  ward?: HospitalWard;
};
export type HospitalWard = { z: number; doorX: number; doorW: number; bed: { x: number; z: number }; nurse: [number, number] };

/** Where a venue room's customer is served (its layout keeps it; a room from it too). */
export const venueService = (room: RoomLayout) => (room as VenueLayout).service;

/** A fixture's footprint as a box in the room (turns are multiples of 90°). */
/** The gym's mirror: its middle along the wall without windows, and its width (the dumbbell rack stands in front). */
export const GYM_MIRROR = { z: -3.6, w: 4.0 };
/** Where along the side walls the gym's machines stand (z): two of each. */
export const GYM_LANES = { treadmills: [-2.7, -4.0], benches: [-6.4, -9.0], bars: [-7.0, -8.9] };

export function fixtureBox(f: Fixture): Box {
  const across = Math.abs(Math.sin(f.rot)) > 0.5;
  return { x: f.x, z: f.z, hx: (across ? f.d : f.w) / 2, hz: (across ? f.w : f.d) / 2 };
}

/** The elevator's shaft (a square of walls in the back-left corner, the same on every floor). */
export const SHAFT = 2.6;
/** The elevator doorway's width (two doors, each folding into its side of the frame). */
export const LIFT_DOOR = 1.2;
/** The stairs down to the garage (P) in an apartment lobby's left strip: the landing in front of the elevator (P_LAND
 * deep, at the lobby's floor and again at P), the flights' risers and the half-way landing at the front. */
export const P_LAND = 1.4, P_RISERS = 13, P_HALF = 1.0;
/** The hole in an apartment lobby's floor for those stairs (the lobby's frame): x from the outer wall to the garage's
 * well's side, z from in front of the elevator to the half-way landing's front. */
export function pHole(bounds: { minX: number; minZ: number }, wellX: number) {
  const z0 = bounds.minZ + SHAFT + P_LAND, run = (P_RISERS - 1) * 0.28;
  return { x0: bounds.minX, x1: wellX, mid: (bounds.minX + wellX) / 2, z0, z1: z0 + run + P_HALF, run };
}
/** The shaft's wall thickness: inside it is a car SHAFT − 2 × this across. */
export const SHAFT_WALL = 0.15;
/**
 * The shaft as solids (corner at minX, minZ; its front at minZ + SHAFT): back, sides and the front either side of
 * the doorway — and the doorway itself as one more box (`door`) that blocks it while the doors are shut (moved out
 * of the way while they're open).
 */
export function shaftSolids(minX: number, minZ: number): { walls: Box[]; door: Box } {
  const w = SHAFT_WALL, cx = minX + SHAFT / 2, front = minZ + SHAFT, half = LIFT_DOOR / 2;
  const box = (x0: number, x1: number, z0: number, z1: number): Box => ({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 });
  return {
    walls: [box(minX, minX + SHAFT, minZ, minZ + w), box(minX, minX + w, minZ, front), box(minX + SHAFT - w, minX + SHAFT, minZ, front), box(minX, cx - half, front - w, front), box(cx + half, minX + SHAFT, front - w, front)],
    door: box(cx - half, cx + half, front - w, front + 0.02),
  };
}
/** Puts the doorway's box where it blocks (shut) or far away (open). */
export function setLiftDoor(door: Box & { home?: [number, number] }, shut: boolean) {
  door.home ??= [door.x, door.z];
  door.x = shut ? door.home[0] : 1e6; door.z = shut ? door.home[1] : 1e6;
}
const FRUITS = ["apple", "banana", "orange", "pear", "kiwi", "plum", "grape", "peach"];
const PAINTS = ["#c9281f", "#1f5fbf", "#ffb547", "#2b2d33", "#27877b"];

/**
 * A venue's room. An apartment building's lobby is the whole ground floor but the garage's well (its front-right
 * corner, where the ramp goes down): its door is in the strip left of the well, so its frame's origin (the door's
 * middle) is LOBBY_DOOR_X from the building's middle and its bounds aren't centred on it; it has no side or front
 * windows. `full`: the whole building in its entrance frame, centred (the apartment floors, the roof and the outside
 * walls above the lobby use that).
 */
export function venueLayout(b: Building, full = false): VenueLayout {
  const venue = b.venue!;
  const L = buildingLayout(b);
  const alongX = L.door === "x";
  const lobby = venue === "apartments" && !full, shift = lobby ? -LOBBY_DOOR_X : 0;
  const rot = alongX ? L.sx * Math.PI / 2 : L.sz === 1 ? 0 : Math.PI;
  const c0 = Math.cos(rot), s0 = Math.sin(rot);
  const ox = (alongX ? b.x + L.sx * b.w / 2 : b.x) - shift * c0, oz = (alongX ? b.z : b.z + L.sz * b.d / 2) + shift * s0;
  const frame: Frame = { ox, oz, c: c0, s: s0, rot };
  const width = alongX ? b.d : b.w, depth = alongX ? b.w : b.d;
  const [nx, nz] = alongX ? [0, L.sz] : [L.sx, 0];
  const windowSide = (lobby ? -1 : nx * frame.c - nz * frame.s > 0 ? 1 : -1) as 1 | -1;
  const bounds = { minX: -width / 2 + shift + WALL, maxX: width / 2 + shift - WALL, minZ: -depth + WALL, maxZ: -WALL };
  const well = lobby ? { x0: GARAGE_LANES.laneX0 - GARAGE_LANES.wallT + shift, z0: GARAGE_LANES.wellZ } : undefined;
  const { minX, maxX, minZ } = bounds;
  const F: Fixture[] = [];
  const add = (type: FixtureType, x: number, z: number, rot: number, w: number, d: number, solid = true, tag?: string) => F.push({ type, x, z, rot, w, d, solid, ...(tag ? { tag } : {}) });
  // The desk (or counter) at the back, in the middle: staff behind it, the customer in front.
  const backDesk = (w = 2.6) => {
    const z = minZ + 2.1;
    add("desk", 0, z, 0, w, 0.8);
    return { service: { x: 0, z: z + 0.4 + 0.5, yaw: Math.PI }, staff: { x: 0, z: z - 0.4 - 0.45, yaw: 0, sit: false } };
  };
  let service = { x: 0, z: -3, yaw: Math.PI }, staff = { x: 0, z: -4, yaw: 0, sit: false };
  let ward: HospitalWard | undefined;
  const midZ = (minZ + -WALL) / 2;

  if (venue === "police") {
    ({ service, staff } = backDesk(2.8));
    staff.sit = true; staff.z += 0.1;
    add("chairOffice", staff.x, staff.z, 0, 0.55, 0.55, false);
    // Two long grey benches for waiting, one on each side wall, facing across the room.
    add("bench", minX + 0.35, midZ + 0.4, Math.PI / 2, 2.6, 0.5);
    add("bench", maxX - 0.35, midZ + 0.4, -Math.PI / 2, 2.6, 0.5);
    add("flag", -1.9, minZ + 0.45, 0, 0.3, 0.3, true, "us");
    add("flag", 1.9, minZ + 0.45, 0, 0.3, 0.3, true, "city");
    add("board", minX + 0.03, midZ - 2.4, Math.PI / 2, 1.8, 0.05, false, "wanted");
    add("board", maxX - 0.03, midZ - 2.4, -Math.PI / 2, 1.8, 0.05, false, "notices");
  } else if (venue === "hospital") {
    // A wall across the room: the reception in front (the desk brought forward, couches either side, a plant, a
    // water cooler, a mural on the wall without windows), the treatment room behind it through a door.
    const wz = minZ + 4.4, doorW = 1.0, doorX = Math.min(maxX - 1.5, 2.7);
    const z = wz + 2.3;
    add("desk", -0.7, z, 0, 2.6, 0.8);
    service = { x: -0.7, z: z + 0.4 + 0.5, yaw: Math.PI }; staff = { x: -0.7, z: z - 0.4 - 0.45, yaw: 0, sit: false };
    add("redCross", -0.7, wz + 0.09, 0, 1.0, 0.05, false);
    const front = (wz + -WALL) / 2 + 0.3, plainSide = -windowSide;
    add("sofa", windowSide * (maxX - 0.48), front, windowSide * -Math.PI / 2, 2.2, 0.85, true, "teal");
    add("sofa", plainSide * (maxX - 0.48), front, plainSide * -Math.PI / 2, 2.2, 0.85, true, "teal");
    add("mural", plainSide * (maxX - 0.03), front, plainSide * -Math.PI / 2, 3.4, 0.05, false);
    add("cooler", windowSide * (maxX - 0.35), wz + 0.55, 0, 0.36, 0.36);
    // The treatment room: the bed along the back wall's middle, a cabinet by it, the nurse waiting beside the bed.
    const bed = { x: -1.3, z: minZ + 1.12 };
    add("bed", bed.x, bed.z, 0, 1.0, 2.05);
    add("cabinet", bed.x - 1.35, minZ + 0.3, 0, 0.9, 0.45);
    ward = { z: wz, doorX, doorW, bed, nurse: [bed.x + 1.6, bed.z - 0.3] };
  } else if (venue === "gym") {
    // Two of each machine (two people work out together, each on their own one), all along the two side walls so
    // the middle of the room stays open: the window wall has the two treadmills (runners' backs to it, facing the
    // room) and then the two benches (heads toward the wall); the wall without windows has the big mirror with the
    // dumbbell rack in front of it, then the two pull-up bars facing the room.
    ({ service, staff } = backDesk(2.4));
    const w = windowSide, p = -windowSide;
    for (const z of GYM_LANES.treadmills) add("treadmill", w * (maxX - 1.05), z, w * Math.PI / 2, 0.8, 1.8, false);
    for (const z of GYM_LANES.benches) add("weightBench", w * (maxX - 1.0), z, -w * Math.PI / 2, 0.5, 1.4);
    add("mirror", p * (maxX - 0.03), GYM_MIRROR.z, p * -Math.PI / 2, GYM_MIRROR.w, 0.04, false, "gym");
    add("dumbbells", p * (maxX - 0.35), GYM_MIRROR.z, p * -Math.PI / 2, 2.4, 0.5);
    for (const z of GYM_LANES.bars) add("pullupBar", p * (maxX - 0.5), z, -p * Math.PI / 2, 1.4, 0.9);
    // A water cooler in the back corner by the windows.
    add("cooler", w * (maxX - 0.35), minZ + 1.0, 0, 0.36, 0.36);
  } else if (venue === "clothing") {
    // Threads (threads.ts): the side walls' rails, the double rails, the fitting rooms and shoe walls at the back,
    // the hat table, the carts and the checkout by the door.
    const T = threadsLayout(bounds, windowSide);
    for (const f of T.fixtures) add(f.type as FixtureType, f.x, f.z, f.rot, f.w, f.d, f.solid, f.tag);
    service = T.service; staff = { ...T.staff, sit: false };
  } else if (venue === "bikes") {
    const z = minZ + 1.9;
    add("desk", minX + 1.9, z, 0, 2.2, 0.75);
    service = { x: minX + 1.9, z: z + 0.38 + 0.5, yaw: Math.PI }; staff = { x: minX + 1.9, z: z - 0.38 - 0.45, yaw: 0, sit: false };
    [-2.4, 0, 2.4].forEach((x, k) => add("bikeDisplay", x, -6.2, 0, 0.75, 1.7, true, PAINTS[k]));
    add("toolWall", maxX - 0.03, -4.2, -Math.PI / 2, 2.6, 0.04, false);
    add("tireRack", maxX - 0.35, -7.6, -Math.PI / 2, 1.6, 0.5);
    add("workbench", maxX - 1.4, minZ + 0.45, 0, 2.2, 0.7);
  } else if (venue === "dealer") {
    // Bellmont Motors' office: the salesperson standing behind a desk at the back (the panel opens in front of it), an
    // armchair by each side wall to wait in, and the models' posters on the wall without windows.
    ({ service, staff } = backDesk(2.4));
    add("armchair", minX + 0.7, -1.7, Math.PI / 2, 0.8, 0.8);
    add("armchair", maxX - 0.7, -1.7, -Math.PI / 2, 0.8, 0.8);
    add("board", -windowSide * (maxX - 0.03), midZ - 0.4, windowSide * Math.PI / 2, 1.8, 0.05, false, "cars");
  } else if (venue === "salon") {
    // Shear Bliss: the reception desk at the back (the stylist behind it, the panel opens in front of it), styling
    // stations along the wall without windows — a counter with a big mirror and a barber's chair facing it —, two
    // wash basins in the back corner by the windows, and a sofa to wait on by the front window.
    ({ service, staff } = backDesk(2.2));
    const p = -windowSide, w = windowSide;
    for (let z = -2.4; z > minZ + 3.3; z -= 2.0) {
      add("salonStation", p * (maxX - 0.25), z, p * -Math.PI / 2, 1.3, 0.45);
      add("salonChair", p * (maxX - 1.15), z, p * Math.PI / 2, 0.62, 0.62);
    }
    add("washBasin", w * (maxX - 0.4), minZ + 1.0, w * -Math.PI / 2, 0.7, 0.75);
    add("washBasin", w * (maxX - 0.4), minZ + 1.9, w * -Math.PI / 2, 0.7, 0.75);
    add("sofa", w * (maxX - 0.48), -3.0, w * -Math.PI / 2, 2.2, 0.85);
    // Filling it out: a trolley of tools between the stations, a rug and a magazine table by the sofa, two hood
    // dryers on the window side, product shelves either side of the desk with the salon's sign over the desk and
    // style posters over the shelves, plants in the corners and a coat stand by the door.
    for (let z = -2.4; z > minZ + 3.3; z -= 2.0) add("salonCart", p * (maxX - 0.3), z - 1.0, p * -Math.PI / 2, 0.36, 0.4);
    add("rug", w * (maxX - 1.25), -3.0, w * -Math.PI / 2, 2.8, 2.0, false, "#c98fb0");
    add("sideTable", w * (maxX - 0.35), -1.55, w * -Math.PI / 2, 0.5, 0.5);
    for (const z of [-5.3, -6.7]) if (z - 0.45 > minZ + 2.35) add("hoodDryer", w * (maxX - 0.5), z, w * -Math.PI / 2, 0.66, 0.8);
    const shelfX = Math.min(maxX - 1.2, 2.9);
    for (const s of [-1, 1]) {
      add("productShelf", s * shelfX, minZ + 0.2, 0, 1.4, 0.34);
      add("hairPoster", s * shelfX, minZ + 0.03, 0, 0.8, 0.04, false, s === p ? "m" : "f");
      add("plant", s * 1.62, minZ + 0.35, 0, 0.44, 0.44);
    }
    add("salonSign", 0, minZ + 0.03, 0, 2.0, 0.04, false);
    add("plant", w * (maxX - 0.35), -0.55, 0, 0.44, 0.44);
    add("plant", p * (maxX - 0.35), -0.55, 0, 0.44, 0.44);
    add("coatRack", p * 1.55, -0.5, 0, 0.4, 0.4);
    // A manicure table with a chair either side on the window side, and in the middle a round rug under a chandelier.
    add("nailTable", w * (maxX - 2.4), -6.0, 0, 1.5, 0.6);
    add("roundRug", 0, (minZ + 3.4 - 0.8) / 2, 0, 2.8, 2.8, false);
    add("chandelier", 0, (minZ + 3.4 - 0.8) / 2, 0, 0.9, 0.9, false);
  } else if (venue === "apartments") {
    // The lobby (behind the garage's well and the door's strip beside it): the elevator's shaft in the back-left
    // corner with the stairwell beside it, the reception desk at the back on the right (past the stairwell), a
    // sitting corner along the right wall (a sofa and two armchairs round a rug, all to sit on), mailboxes by the door.
    const w0 = well ? well.z0 : GARAGE_LANES.wellZ, hall = (minZ + w0) / 2;
    const dx = Math.min(maxX - 1.9, stairPlan(bounds).xe + 2.6), dz = minZ + 2.1;
    add("desk", dx, dz, 0, 2.6, 0.8);
    service = { x: dx, z: dz + 0.4 + 0.5, yaw: Math.PI }; staff = { x: dx, z: dz - 0.4 - 0.45, yaw: 0, sit: false };
    add("shaft", minX + SHAFT / 2, minZ + SHAFT / 2, 0, SHAFT, SHAFT);
    // (The armchairs stand well clear of the sofa's ends, so every seat can be walked up to and sat on.)
    const sz = hall + 1.2;
    add("rug", maxX - 1.7, sz, 0, 3.2, 3.6, false);
    add("sofa", maxX - 0.48, sz, -Math.PI / 2, 2.2, 0.85);
    add("armchair", maxX - 1.95, sz - 1.8, 0, 0.85, 0.8);
    add("armchair", maxX - 1.95, sz + 1.8, Math.PI, 0.85, 0.8);
    add("mailboxes", minX + 0.03, -2.2, Math.PI / 2, 1.6, 0.05, false);
    // (The painting on the back wall over the desk.)
    add("painting", dx, minZ + 0.03, 0, 1.6, 0.05, false);
  } else {
    // The grocery: the checkout on the right, its register at its left end; fruit crates along the left wall,
    // shelving aisles in the middle, the baskets by the door.
    const cz = -4.6;
    add("checkout", maxX - 0.95, cz, -Math.PI / 2, 2.6, 0.7);
    // The register is at the counter's left end as the customer faces it (deeper in the store): pay there.
    service = { x: maxX - 0.95 - 0.35 - 0.5, z: cz - 0.85, yaw: Math.PI / 2 }; staff = { x: maxX - 0.25, z: cz - 0.85, yaw: -Math.PI / 2, sit: false };
    // Big crates heaped with fruit; one shelf of drinks at the back (the middle aisles are the pantry).
    FRUITS.forEach((tag, k) => add("crate", minX + 0.42, -2.55 - k * 0.88, Math.PI / 2, 0.82, 0.62, true, tag));
    // The pantry shelf (cans on the front, candy on the back) and the kitchenware shelf.
    add("shelf", -1.2, -7.2, 0, 3.2, 0.6, true, "pantry");
    // (Butted against the pantry shelf: one panel between them, the pantry's — no narrow slot.)
    add("shelf", 1.9, -7.2, 0, 3.0, 0.6, true, "kitchenware");
    add("shelf", 0, minZ + 0.35, 0, Math.min(6, width - 4), 0.6, true, "bottles");
    add("baskets", -1.9, -1.0, 0, 0.5, 0.4, true);
  }

  const solids: Box[] = F.filter((f) => f.solid && f.type !== "shaft").map(fixtureBox);
  for (const f of F) if (f.type === "treadmill") {
    const c = Math.cos(f.rot), sn = Math.sin(f.rot), lz = -f.d / 2 + 0.16, across = Math.abs(sn) > 0.5;
    solids.push({ x: f.x + lz * sn, z: f.z + lz * c, hx: across ? 0.16 : f.w / 2, hz: across ? f.w / 2 : 0.16 });
  }
  // The hospital's wall across the room (either side of its door), and the door's opening — always closed to
  // walking through: only the nurse and the patient she takes in go through it.
  if (ward) {
    const t = 0.06, a = ward.doorX - ward.doorW / 2, c = ward.doorX + ward.doorW / 2;
    solids.push({ x: (minX + a) / 2, z: ward.z, hx: (a - minX) / 2, hz: t }, { x: (c + maxX) / 2, z: ward.z, hx: (maxX - c) / 2, hz: t }, { x: ward.doorX, z: ward.z, hx: ward.doorW / 2, hz: t });
  }
  // The lobby's elevator shaft: walls you can't pass, a doorway you walk through while the doors are open.
  let liftDoor: Box | undefined, walls: Box[] | undefined;
  let stairGate: Box | undefined;
  if (venue === "apartments") {
    const sh = shaftSolids(minX, minZ); solids.push(...sh.walls, sh.door); liftDoor = sh.door;
    // The stairwell beside the shaft (open onto the lobby at its landing); its opening has a gate that shuts while
    // you're up on the stairs (the lobby's landings in between are open to nothing).
    const st = stairPlan(bounds), sw = [...stairWalls(st), lobbyStairWall(st)];
    solids.push(...sw);
    const [a, c] = landingOpening(st);
    stairGate = { x: 1e6, z: 1e6, hx: (c - a) / 2, hz: SW / 2, home: [(a + c) / 2, st.z1 + SW / 2] } as Box;
    solids.push(stairGate);
    walls = [...sh.walls, ...sw].map((w) => ({ ...w }));
    // The stairs down to the garage beside the well: a rail over the drop in front of the elevator (left of the way
    // down), the wall between the flights, a parapet along the well's side and across the front.
    if (well) {
      const h = pHole(bounds, well.x0), t = SW / 2;
      solids.push({ x: (h.x0 + h.mid - t) / 2, z: h.z0 - 0.02, hx: (h.mid - t - h.x0) / 2, hz: 0.02 }, { x: h.mid, z: h.z0 + h.run / 2, hx: t, hz: h.run / 2 },
        { x: well.x0 + 0.1, z: (h.z0 + h.z1) / 2, hx: 0.1, hz: (h.z1 - h.z0) / 2 }, { x: (h.x0 + well.x0 + 0.2) / 2, z: h.z1 + 0.05, hx: (well.x0 + 0.2 - h.x0) / 2, hz: 0.05 });
    }
    // (The camera stays out of the garage's well too.)
    if (well) walls.push({ x: (well.x0 + maxX + WALL) / 2, z: well.z0 / 2, hx: (maxX + WALL - well.x0) / 2, hz: -well.z0 / 2 });
  }
  // (The garage's well is a block in the lobby: its walls are the room's there.)
  if (well) solids.push({ x: (well.x0 + maxX + WALL) / 2, z: well.z0 / 2, hx: (maxX + WALL - well.x0) / 2, hz: -well.z0 / 2 });
  const plants: [number, number][] = well ? [[maxX - 0.4, well.z0 - 0.45]] : venue === "grocery" ? [[windowSide * (maxX - 0.4), -0.65]] : venue === "gym" ? [[windowSide * (maxX - 0.4), -0.65], [-windowSide * (maxX - 0.4), -0.65], [-windowSide * (maxX - 0.45), minZ + 0.45]] : [[maxX - 0.4, -0.65], [minX + 0.4, -0.65]];
  // (The hospital's reception has another, in its corner by the wall and the door.)
  if (ward) plants.push([-windowSide * (maxX - 0.45), ward.z + 0.5]);
  for (const [x, z] of plants) solids.push({ x, z, hx: 0.28, hz: 0.28 });
  const counterFix = F.find((f) => f.type === "desk" || f.type === "checkout" || f.type === "thrCounter")!;
  const frontWindows: [number, number][] = well ? [] : [[-width / 2 + 0.7, -LEAF - 0.75], [LEAF + 0.75, width / 2 - 0.7]];
  const from = minZ + 0.6, to = -WALL - 0.6, half = (to - from - 0.6) / 2;
  // (The hospital's: one in the treatment room and one in the reception, each its own side of the wall between.)
  const sideWindows: [number, number][] = venue === "apartments" ? [] : ward ? [[from, ward.z - 0.5], [ward.z + 0.5, to]] : [[from, from + half], [to - half, to]];
  return {
    key: roomKey(b), kind: "cafe", venue, frame, width, depth, bounds, counter: fixtureBox(counterFix), windowSide,
    // No divider: the lights hang over the front and back halves.
    divider: { z: midZ, doorX: 0 }, frontWindows, sideWindows, solids, plants, fixtures: F, service, staff, ...(liftDoor ? { liftDoor } : {}), ...(stairGate ? { stairGate } : {}), ...(walls ? { walls } : {}), ...(well ? { well } : {}), ...(ward ? { ward } : {}),
  };
}
