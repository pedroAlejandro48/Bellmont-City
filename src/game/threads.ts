// Threads, the clothes store (pure): where everything stands in its wide room (the door in the middle of the long
// front), which piece hangs where (five of each), the carts and how one is pushed (steered like a bike, at walking
// pace), what fits in a cart and in the bags, and the timings of picking a piece and of the clerk's bagging.
// Room frame as everywhere (venueRoom): x across the front, z from the front wall (−0.2) into the room (negative).
import { CART_ITEMS, CLOTHES, roomTaken, type Piece } from "./clothes";

export type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
/** A straight hanging bar: from (x0, z0) to (x1, z1) at height y; garments hang across it, five of a piece in a row. */
export type Bar = { x0: number; z0: number; x1: number; z1: number; y: number };
/** One piece's place: its bar, where along it (the middle of its five), and the way it faces (yaw of its front). */
export type Slot = { n: number; x: number; z: number; y: number; yaw: number; kind: "hang" | "shelf" | "table" | "peg" | "stand" };
export type FittingRoom = { i: number; section: "men" | "women"; x: number; z0: number; z1: number; w: number; curtainZ: number; stand: [number, number]; mirrorZ: number };
export type ThreadsLayout = {
  bars: Bar[]; slots: Slot[]; rooms: FittingRoom[];
  /** Fixtures (for venueRoom): type, x, z, rotation, width, depth, solid. */
  fixtures: { type: string; x: number; z: number; rot: number; w: number; d: number; solid: boolean; tag?: string }[];
  /** The cart lanes: each lane's carts from the front (the one you take) back. Carts face into the room (−z). */
  lanes: { x: number; z: number }[][];
  /** The checkout: the counter, where a customer stands with their cart (facing it), the clerk, where the bags go. */
  counter: { x: number; z: number; w: number; d: number };
  service: { x: number; z: number; yaw: number }; staff: { x: number; z: number; yaw: number };
  bagSpot: [number, number, number];
};

/** Hanging pitch: five copies 3.5 cm apart, then a gap to the next piece. */
export const COPY_GAP = 0.035, COPIES = 5, PIECE_PITCH = COPY_GAP * (COPIES - 1) + 0.15;
export const CART = { len: 1.05, wide: 0.75, floor: 0.42, top: 0.86, handleY: 1.0, handleBack: 0.1, wheelbase: 0.8 };
/** Where the person pushing stands: behind the handle. */
export const PUSHER_BACK = 0.42;

/** The hat table (a long rectangle) and the mannequin heads' height (the middle of the head, where a hat sits). */
export const HAT_TABLE = { z: -7.4, w: 4.2, d: 1.0, top: 0.8 }, HAT_STAND_HEAD = 1.52;

const hangs = (p: Piece) => p.slot === "top" || p.slot === "outer" || p.slot === "bottom" || p.slot === "dress";

export function threadsLayout(b: Bounds, windowSide: 1 | -1): ThreadsLayout {
  const { minX, maxX, minZ } = b, hw = Math.min(-minX, maxX);
  const fixtures: ThreadsLayout["fixtures"] = [], bars: Bar[] = [], slots: Slot[] = [], rooms: FittingRoom[] = [];
  const add = (type: string, x: number, z: number, rot: number, w: number, d: number, solid = true, tag?: string) => fixtures.push({ type, x, z, rot, w, d, solid, ...(tag ? { tag } : {}) });
  void windowSide;
  const front = -1.9, backFree = minZ + 1.75;
  for (const section of ["men", "women"] as const) {
    const sg = section === "men" ? -1 : 1;
    // Along the side wall: one long rail, garments sticking out from the wall.
    const wx = sg * (hw - 0.45), wz0 = front, wz1 = backFree - 0.4;
    add("wallRail", wx, (wz0 + wz1) / 2, -sg * Math.PI / 2, wz0 - wz1, 0.9, true);
    bars.push({ x0: wx, z0: wz0 - 0.15, x1: wx, z1: wz1 + 0.15, y: 1.72 });
    // Four free-standing double rails, two across and two deep, with aisles a cart passes along.
    for (const fx of [5.9, 8.9]) for (const fz of [-3.7, -7.1]) {
      add("rail2", sg * fx, fz, 0, 1.0, 2.6, true);
      for (const dx of [-0.24, 0.24]) bars.push({ x0: sg * fx + dx, z0: fz + 1.2, x1: sg * fx + dx, z1: fz - 1.2, y: 1.5 });
    }
    // The back wall: four fitting rooms, then the shoe wall.
    const w = 1.4, depth = 1.55;
    for (let k = 0; k < 4; k++) {
      const x = sg * (4.4 + w / 2 + k * w), i = rooms.length;
      add("fitRoom", x, minZ + depth / 2, 0, w, depth, true, String(i));
      rooms.push({ i, section, x, z0: minZ, z1: minZ + depth, w, curtainZ: minZ + depth, stand: [x, minZ + 0.55], mirrorZ: minZ + 0.04 });
    }
    const sx0 = sg * (4.4 + 4 * w + 0.2), sx1 = sg * (hw - 0.1), shoeW = Math.abs(sx1 - sx0);
    add("shoeWall", (sx0 + sx1) / 2, minZ + 0.25, 0, shoeW, 0.45, true);
    // Pieces in order: the wall first, then the rails (bar by bar).
    const list = CLOTHES.filter((p) => p.section === section);
    const hanging = list.filter(hangs), shoes = list.filter((p) => p.slot === "shoes"), small = list.filter((p) => p.slot === "socks" || p.slot === "belt");
    const myBars = bars.slice(bars.length - 9);
    let bi = 0, used = 0;
    for (const p of hanging) {
      let bar = myBars[bi]!;
      const len = Math.hypot(bar.x1 - bar.x0, bar.z1 - bar.z0);
      if (used + PIECE_PITCH > len + 0.02 && bi < myBars.length - 1) { bi++; used = 0; bar = myBars[bi]!; }
      const L = Math.hypot(bar.x1 - bar.x0, bar.z1 - bar.z0), t = (used + PIECE_PITCH / 2) / L;
      // (A piece's face turns across the bar: its front looks along the bar, toward the room's front.)
      slots.push({ n: p.n, x: bar.x0 + (bar.x1 - bar.x0) * t, z: bar.z0 + (bar.z1 - bar.z0) * t, y: bar.y, yaw: Math.atan2(bar.x0 - bar.x1, bar.z0 - bar.z1), kind: "hang" });
      used += PIECE_PITCH;
    }
    // Shoes on the shoe wall's four shelves, side on, toes into the room.
    const perShelf = Math.ceil(shoes.length / 4), pitch = shoeW / perShelf;
    shoes.forEach((p, i) => {
      const shelf = Math.floor(i / perShelf), k = i % perShelf;
      slots.push({ n: p.n, x: Math.min(sx0, sx1) + pitch * (k + 0.5), z: minZ + 0.28, y: 0.32 + shelf * 0.42, yaw: 0, kind: "shelf" });
    });
    // Socks and belts on a pegboard by the shoe wall, at the end of the side wall.
    const px = sg * (hw - 0.05), pz = backFree + 0.35;
    add("pegboard", px, pz, sg * -Math.PI / 2, 1.3, 0.06, false);
    small.forEach((p, i) => slots.push({ n: p.n, x: px - sg * 0.06, z: pz + 0.5 - (i % 5) * 0.25, y: 1.55 - Math.floor(i / 5) * 0.45, yaw: sg * -Math.PI / 2, kind: "peg" }));
  }
  // Hats on a long table in the middle, two rows of five well apart (one facing each way, so the E sign picks the
  // one in front of you), and the two dearest on mannequin heads at its ends.
  const hats = CLOTHES.filter((p) => p.section === "hats"), best = [...hats].sort((a, b) => b.price - a.price).slice(0, 2);
  const onTable = hats.filter((p) => !best.includes(p));
  add("hatTable", 0, HAT_TABLE.z, 0, HAT_TABLE.w, HAT_TABLE.d, true);
  onTable.forEach((p, i) => {
    const row = i < 5 ? 0 : 1, k = row ? i - 5 : i, pitch = (HAT_TABLE.w - 0.6) / 4;
    slots.push({ n: p.n, x: -HAT_TABLE.w / 2 + 0.3 + k * pitch, z: HAT_TABLE.z + (row ? -0.25 : 0.25), y: HAT_TABLE.top + 0.02, yaw: row ? Math.PI : 0, kind: "table" });
  });
  best.forEach((p, i) => {
    const x = (i ? 1 : -1) * (HAT_TABLE.w / 2 + 0.75);
    add("hatStand", x, HAT_TABLE.z, 0, 0.42, 0.42, true);
    slots.push({ n: p.n, x, z: HAT_TABLE.z, y: HAT_STAND_HEAD, yaw: 0, kind: "stand" });
  });
  // The carts: two lanes on the left of the door, the checkout on its right.
  const lanes = [-2.0, -2.9].map((x) => Array.from({ length: 4 }, (_, k) => ({ x, z: -1.5 - k * 0.32 })));
  add("cartLane", -2.45, -2.0, 0, 1.9, 2.2, false);
  const counter = { x: 3.3, z: -3.2, w: 0.75, d: 2.4 };
  add("checkout", counter.x, counter.z, 0, counter.w, counter.d, true);
  return {
    bars, slots, rooms, fixtures, lanes, counter,
    service: { x: counter.x - counter.w / 2 - 0.95, z: counter.z + 0.2, yaw: 0 },
    staff: { x: counter.x + counter.w / 2 + 0.45, z: counter.z, yaw: -Math.PI / 2 },
    bagSpot: [counter.x, 0.92, counter.z - 0.8],
  };
}

// ---------- the cart ----------
export type CartPose = { x: number; z: number; yaw: number; v: number };
/** Pushed like a bike at walking pace: the throttle sets the speed (forward or back), the steering only turns it
 * while it rolls (more the faster it goes), about its back wheels. */
export function stepCart(c: CartPose, throttle: number, steer: number, dt: number, top = 1.35): CartPose {
  const want = Math.max(-0.6, Math.min(1, throttle)) * top;
  const v = c.v + (want - c.v) * (1 - Math.exp(-6 * dt));
  const yaw = c.yaw - (v * Math.max(-1, Math.min(1, steer)) * 1.15 / CART.wheelbase) * dt;
  return { x: c.x + Math.sin(yaw) * v * dt, z: c.z + Math.cos(yaw) * v * dt, yaw, v };
}
/** Where the pusher stands for a cart (behind its handle) and where the cart's handle ends are. */
export function pusherAt(c: { x: number; z: number; yaw: number }): [number, number] {
  const back = CART.len / 2 + CART.handleBack + PUSHER_BACK;
  return [c.x - Math.sin(c.yaw) * back, c.z - Math.cos(c.yaw) * back];
}
export function handleEnds(c: { x: number; z: number; yaw: number }): [[number, number], [number, number]] {
  const back = CART.len / 2 + CART.handleBack, rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw), bx = c.x - Math.sin(c.yaw) * back, bz = c.z - Math.cos(c.yaw) * back;
  return [[bx + rx * 0.2, bz + rz * 0.2], [bx - rx * 0.2, bz - rz * 0.2]];
}
/** The cart's footprint as a box (its own frame: x across, z along). */
export const cartBox = { hx: CART.wide / 2 + 0.03, hz: CART.len / 2 + CART.handleBack / 2 };

/** Whether one more piece fits in the cart (eight places; socks only take one every four pairs). */
export const cartFits = (items: readonly number[], n: number) => roomTaken([...items, n]) <= CART_ITEMS;
/** Where the k-th piece lies in the cart (its own frame): laid flat on the floor, one on top of the other. */
export const stackY = (k: number) => CART.floor + 0.02 + k * 0.035;

// ---------- picking, fitting, paying ----------
/** Picking a piece: the near hand reaches it (REACH), lifts it off and carries it over the cart (CARRY), lays it
 * down on the pile (LAY), and goes back to the handle (BACK). */
export const PICK = { reach: 0.55, carry: 0.6, lay: 0.4, back: 0.35 };
export const PICK_T = PICK.reach + PICK.carry + PICK.lay + PICK.back;
/** Into a fitting room: the curtain opens, the walk in, it shuts. Out the same way. */
export const FIT = { open: 0.6, walk: 2.6, close: 0.5 };
/** The clerk's bagging: per piece, from the cart (last in, first out) into the bag. */
export const BAG_PER = 1.3;
