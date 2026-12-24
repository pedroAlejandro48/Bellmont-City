// Threads, the clothes store (pure): where everything stands in its wide room (the door in the middle of the long
// front), which piece hangs where (five of each), the carts and how one is pushed (steered like a bike, at walking
// pace), what fits in a cart and in the bags, and the timings of picking a piece and of the clerk's bagging.
// Room frame as everywhere (venueRoom): x across the front, z from the front wall (−0.2) into the room (negative).
import { BAG_ITEMS, CART_ITEMS, CLOTHES, roomTaken, type Piece } from "./clothes";

export type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
/** A straight hanging bar: from (x0, z0) to (x1, z1) at height y; garments hang across it, five of a piece in a row. */
export type Bar = { x0: number; z0: number; x1: number; z1: number; y: number };
/** One piece's place: its bar, where along it (the middle of its five), and the way it faces (yaw of its front). */
export type Slot = { n: number; x: number; z: number; y: number; yaw: number; kind: "hang" | "shelf" | "table" | "peg" | "stand" | "glasses" | "socks" };
export type FittingRoom = { i: number; section: "men" | "women"; x: number; z0: number; z1: number; w: number; curtainZ: number; stand: [number, number]; mirrorZ: number };
export type ThreadsLayout = {
  bars: Bar[]; slots: Slot[]; rooms: FittingRoom[];
  /** Fixtures (for venueRoom): type, x, z, rotation, width, depth, solid. */
  fixtures: { type: string; x: number; z: number; rot: number; w: number; d: number; solid: boolean; tag?: string }[];
  /** The cart line by the door: the carts nested one into the next, facing the front wall (+z) with their handles
   * toward the room; the last (the room end) is the one taken. */
  line: { x: number; z: number }[];
  /** The checkout: the counter, where a customer stands with their cart (facing it), the clerk, where the bags go. */
  counter: { x: number; z: number; w: number; d: number };
  service: { x: number; z: number; yaw: number }; staff: { x: number; z: number; yaw: number };
  /** The bags' places on the counter (by the clerk), where pieces are handed over, where the clerk folds them. */
  bagSpots: [number, number, number][]; handoff: [number, number, number]; fold: [number, number, number];
  /** Where the cart is parked beside the customer while paying (facing the counter). */
  cartSpot: { x: number; z: number; yaw: number };
};

/** Hanging pitch: five copies 3.5 cm apart, then a gap to the next piece. */
/** A double rail's two bars stand this far either side of its middle (wide enough that hung pieces never meet). */
export const RAIL2_BARS = 0.34;
export const COPY_GAP = 0.03, COPIES = 5, PIECE_PITCH = COPY_GAP * (COPIES - 1) + 0.12;
export const CART = { len: 1.05, wide: 0.75, floor: 0.42, top: 0.86, handleY: 1.0, handleBack: 0.1, wheelbase: 0.8 };
/** Where the person pushing stands: behind the handle. */
export const PUSHER_BACK = 0.42;
/** Threads' counter: on the women's side of the door, its back to the front window (room frame; top height). */
export const COUNTER = { x: 3.4, z: -1.3, w: 2.4, d: 0.62, top: 0.92 };
/** Paying: the cart rolled up beside you, a step to the counter, then each piece (last in first) taken from the cart
 * and handed over (ITEM: the clerk takes it, folds it on the counter and puts it in a bag), then each bag handed back
 * and put in the cart (BAG), then hands back on the handle (REGRIP). */
export const PAY = { step: 0.6, item: 2.6, bag: 1.6, regrip: 0.8 };
/** Leaving with a cart: it's pushed back into the line (nested in at NEST m/s), the bags taken out, out of the door. */
export const EXIT = { nest: 1.1, bags: 1.0 };
/** The tie stand: on the men's side, between the front window and the men's double rails, facing into the room;
 * its bar at `bar` m. */
export const TIE_STAND = { x: -7.4, z: -0.6, w: 1.9, bar: 1.55 };
/** The sock table: on the women's side by the front window, across from the tie stand; a stack per kind. */
/** The shoe wall's shelves (heights of their tops): 0.6 m apart, more than the tallest boots (0.53 m). */
export const SHOE_SHELVES = [0.12, 0.72, 1.32, 1.92], SHOE_WALL_H = 2.25;
/** How tall a shoe stands, roughly (for putting the tall ones on the bottom shelf). */
const shoeTall = (p: Piece) => (/knee-high|cowboy|cowgirl|rain boots/i.test(p.name) ? 3 : p.kind === "boots" ? 2 : p.kind === "heels" ? 1 : 0);
export const SOCK_TABLE = { x: 7.4, z: -0.9, w: 1.6, d: 0.7, top: 0.78 }, SOCK_PAIR_H = 0.021;
/** Pairs in each sock stack, and how far apart the colours' stacks stand (front to back). */
export const SOCK_STACK = 6, SOCK_ROW = 0.19;
/** The glasses wall: against the back wall, between the elevator's shaft and the men's fitting rooms; four shelves
 * of five. */
export const GLASSES_WALL = { x: -2.83, w: 2.66, d: 0.32, shelves: [0.95, 1.2, 1.45, 1.7] };
/** The cart line: one row of nested carts left of the door. */
export const LINE = { x: -2.45, z0: -1.35, gap: 0.32, n: 4 };
/** Taking a cart: hands onto the handle (GRAB), then walking backward with it (PULL s) until it's PULL_M clear of
 * the line. */
export const TAKE = { grab: 0.45, pull: 2.2 }, PULL_M = 1.7;

/** The hat table (a long rectangle) and the mannequin heads' height (the middle of the head, where a hat sits). */
export const HAT_TABLE = { z: -7.4, w: 5.2, d: 1.0, top: 0.8 }, HAT_STAND_HEAD = 0.8 + 0.33;

const hangs = (p: Piece) => p.slot === "top" || p.slot === "outer" || p.slot === "bottom" || p.slot === "dress";

/** `stairEnd`: Bell Mall's stairwell runs along the back wall from the elevator (in the middle) to here (x, on the
 * women's side): the women's fitting rooms made way for it, and their shoe wall starts past it. */
export function threadsLayout(b: Bounds, windowSide: 1 | -1, stairEnd = 7.4, stairFront = -Infinity): ThreadsLayout {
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
    // (On the women's side the back two stop short of Bell Mall's stairwell, an aisle's width in front of it.)
    for (const fx of [5.9, 8.9]) for (const fz0 of [-3.7, -7.1]) {
      const back = fz0 - 1.3, cut = section === "women" && fz0 < -5 ? Math.max(back, stairFront + 0.3) : back;
      const len = fz0 + 1.3 - cut, fz = (fz0 + 1.3 + cut) / 2;
      add("rail2", sg * fx, fz, 0, 1.4, len, true);
      for (const dx of [-RAIL2_BARS, RAIL2_BARS]) bars.push({ x0: sg * fx + dx, z0: fz + len / 2 - 0.1, x1: sg * fx + dx, z1: fz - len / 2 + 0.1, y: 1.5 });
    }
    // The back wall: four fitting rooms (the men's side only: the women's side has the stairs up), then the shoe wall.
    const w = 1.4, depth = 1.55;
    for (let k = 0; k < (section === "men" ? 4 : 0); k++) {
      const x = sg * (4.4 + w / 2 + k * w), i = rooms.length;
      add("fitRoom", x, minZ + depth / 2, 0, w, depth, true, String(i));
      rooms.push({ i, section, x, z0: minZ, z1: minZ + depth, w, curtainZ: minZ + depth, stand: [x, minZ + 0.55], mirrorZ: minZ + 0.04 });
    }
    const sx0 = section === "men" ? sg * (4.4 + 4 * w + 0.2) : stairEnd + 0.25, sx1 = sg * (hw - 0.1), shoeW = Math.abs(sx1 - sx0);
    add("shoeWall", (sx0 + sx1) / 2, minZ + 0.25, 0, shoeW, 0.45, true);
    // Pieces in order: the wall first, then the rails (bar by bar).
    const list = CLOTHES.filter((p) => p.section === section);
    const hanging = list.filter(hangs), shoes = list.filter((p) => p.slot === "shoes"), small = list.filter((p) => p.slot === "belt");
    // Spread over every bar of this side (none left empty, none overfilled): each bar takes a share by its length,
    // its pieces evenly along it — in catalogue order, the wall first, then the rails.
    const myBars = bars.slice(bars.length - 9), lens = myBars.map((b) => Math.hypot(b.x1 - b.x0, b.z1 - b.z0)), total = lens.reduce((a, b) => a + b, 0);
    const counts = lens.map((L) => Math.floor((L / total) * hanging.length));
    for (let left = hanging.length - counts.reduce((a, b) => a + b, 0), i = 0; left > 0; left--, i = (i + 1) % counts.length) counts[i]!++;
    let next = 0;
    myBars.forEach((bar, bi) => {
      const c = counts[bi]!, L = lens[bi]!;
      for (let j = 0; j < c; j++) {
        const p = hanging[next++]!, t = (j + 0.5) / c;
        // (A piece's face turns across the bar: its front looks along the bar, toward the room's front.)
        slots.push({ n: p.n, x: bar.x0 + (bar.x1 - bar.x0) * t, z: bar.z0 + (bar.z1 - bar.z0) * t, y: bar.y, yaw: Math.atan2(bar.x0 - bar.x1, bar.z0 - bar.z1), kind: "hang" });
      }
      void L;
    });
    // Shoes on the shoe wall's four shelves (SHOE_SHELVES, far enough apart for knee-high boots), side on, toes into
    // the room; the tallest on the lowest shelf.
    const perShelf = Math.ceil(shoes.length / SHOE_SHELVES.length), pitch = shoeW / perShelf;
    [...shoes].sort((a, b) => shoeTall(b) - shoeTall(a)).forEach((p, i) => {
      const shelf = Math.floor(i / perShelf), k = i % perShelf;
      slots.push({ n: p.n, x: Math.min(sx0, sx1) + pitch * (k + 0.5), z: minZ + 0.28, y: SHOE_SHELVES[shelf]! + 0.008, yaw: 0, kind: "shelf" });
    });
    // Belts on a pegboard by the shoe wall, at the end of the side wall.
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
    const row = i < 5 ? 0 : 1, k = row ? i - 5 : i, pitch = (HAT_TABLE.w - 1.5) / 4;
    slots.push({ n: p.n, x: -HAT_TABLE.w / 2 + 0.75 + k * pitch, z: HAT_TABLE.z + (row ? -0.25 : 0.25), y: HAT_TABLE.top + 0.02, yaw: row ? Math.PI : 0, kind: "table" });
  });
  // (The heads stand on the table itself, at its two ends: only a neck and a head.)
  best.forEach((p, i) => {
    const x = (i ? 1 : -1) * (HAT_TABLE.w / 2 - 0.3);
    add("hatStand", x, HAT_TABLE.z, 0, 0.3, 0.3, false);
    slots.push({ n: p.n, x, z: HAT_TABLE.z, y: HAT_STAND_HEAD, yaw: 0, kind: "stand" });
  });
  // Ties on a stand on the men's side, by the front window, facing into the room: one row, a hand's width apart.
  const ties = CLOTHES.filter((p) => p.section === "ties");
  add("tieStand", TIE_STAND.x, TIE_STAND.z, Math.PI, TIE_STAND.w, 0.4, true);
  ties.forEach((p, i) => slots.push({ n: p.n, x: TIE_STAND.x + TIE_STAND.w / 2 - 0.16 - i * ((TIE_STAND.w - 0.32) / Math.max(1, ties.length - 1)), z: TIE_STAND.z - 0.05, y: TIE_STAND.bar, yaw: Math.PI, kind: "peg" }));
  // Glasses on a wall of shelves at the back, between the elevator (in the middle) and the men's fitting rooms,
  // facing into the room.
  const gl = CLOTHES.filter((p) => p.section === "glasses"), gz = minZ + GLASSES_WALL.d / 2;
  add("glassesWall", GLASSES_WALL.x, gz, 0, GLASSES_WALL.w, GLASSES_WALL.d, true);
  gl.forEach((p, i) => { const row = Math.floor(i / 5), k = i % 5; slots.push({ n: p.n, x: GLASSES_WALL.x - GLASSES_WALL.w / 2 + 0.3 + k * ((GLASSES_WALL.w - 0.6) / 4), z: gz + 0.06, y: GLASSES_WALL.shelves[row]! + 0.035, yaw: 0, kind: "glasses" }); });
  // Socks on a table on the women's side by the front window (across from the ties): a column per kind — ankle,
  // crew, knee, thigh-high — side by side; in each, a stack per colour (SOCK_STACK pairs of the same socks, each
  // lying folded on the one below), the colours one behind the other from the front of the table.
  const socks = CLOTHES.filter((p) => p.slot === "socks"), kinds = ["ankle", "crew", "knee", "thigh"] as const;
  add("sockTable", SOCK_TABLE.x, SOCK_TABLE.z, 0, SOCK_TABLE.w, SOCK_TABLE.d, true);
  kinds.forEach((h, c) => socks.filter((p) => p.shape.height === h).forEach((p, k) => slots.push({ n: p.n, x: SOCK_TABLE.x - SOCK_TABLE.w / 2 + (c + 0.5) * (SOCK_TABLE.w / kinds.length), z: SOCK_TABLE.z - SOCK_ROW + k * SOCK_ROW, y: SOCK_TABLE.top + 0.002, yaw: 0, kind: "socks" })));
  // The carts: two lanes on the left of the door, the checkout on its right.
  const line = Array.from({ length: LINE.n }, (_, k) => ({ x: LINE.x, z: LINE.z0 - k * LINE.gap }));
  add("cartLane", LINE.x, LINE.z0 - (LINE.n - 1) * LINE.gap / 2, 0, 1.0, (LINE.n - 1) * LINE.gap + CART.len + 0.3, false);
  // The checkout: a long counter on the women's side of the door, the clerk behind it with their back to the front
  // window, customers facing it from the room.
  const counter = { x: COUNTER.x, z: COUNTER.z, w: COUNTER.w, d: COUNTER.d };
  add("thrCounter", counter.x, counter.z, 0, counter.w, counter.d, true);
  // Low side panels from each end of the counter back to the front wall: nobody walks round behind it.
  const back = counter.z + counter.d / 2, wallZ = b.maxZ;
  if (wallZ > back) for (const sx of [-1, 1]) add("counterSide", counter.x + sx * (counter.w / 2 - 0.04), (back + wallZ) / 2, 0, 0.08, wallZ - back + 0.02, true);
  const cFront = counter.z - counter.d / 2, top = COUNTER.top;
  const service = { x: counter.x + 0.35, z: cFront - 0.5, yaw: 0 };
  return {
    bars, slots, rooms, fixtures, line, counter,
    service,
    staff: { x: counter.x + 0.1, z: counter.z + counter.d / 2 + 0.42, yaw: Math.PI },
    bagSpots: [[counter.x + 0.62, top, counter.z + 0.06], [counter.x + 0.98, top, counter.z + 0.06]],
    handoff: [service.x - 0.12, top + 0.22, cFront + 0.12],
    fold: [counter.x + 0.15, top + 0.012, counter.z + 0.04],
    cartSpot: { x: service.x - 1.05, z: service.z - 0.05, yaw: 0 },
  };
}

// ---------- the cart ----------
/** `w`: how fast it's turning (rad/s). */
export type CartPose = { x: number; z: number; yaw: number; v: number; w?: number };
/** The back wheels' axle: this far behind the cart's middle. The back wheels are fixed (they only roll along the
 * cart), the front ones are casters that swivel to wherever they're pushed — so the cart can only turn about a
 * point on the back axle's line, and its back never slides sideways. */
export const REAR_AXLE = CART.len / 2 - 0.08;
/** The tightest turn: turning on the spot about the middle of the back axle, at most this fast (rad/s). */
export const CART_SPIN = 1.7;
/** The cart turned to `yaw` about the middle of its back axle (where it pivots). */
export function cartPivot(c: { x: number; z: number; yaw: number }, yaw: number) {
  const rx = c.x - Math.sin(c.yaw) * REAR_AXLE, rz = c.z - Math.cos(c.yaw) * REAR_AXLE;
  return { x: rx + Math.sin(yaw) * REAR_AXLE, z: rz + Math.cos(yaw) * REAR_AXLE, yaw };
}
/** How far the front casters are swung from straight ahead (rad): they trail the way the front axle moves. */
export function casterAngle(c: CartPose) {
  const along = c.v, across = (c.w ?? 0) * CART.wheelbase;
  return Math.hypot(along, across) < 0.03 ? 0 : Math.atan2(across, Math.abs(along) < 1e-4 ? 1e-4 : along);
}
/** Pushed at walking pace: `want` is the way to go (yaw, room frame) and how fast. The back axle only rolls along
 * the cart; turning is a turn about the back axle's middle, and it goes on whether the cart rolls or not — so it
 * turns on the spot, turns while rolling forward, or while being pulled back, all at once. Asked to go the way
 * behind it (more than ~110°), it's pulled backward, its back swung round toward where you want to go. */
export function steerCart(c: CartPose, want: { yaw: number; speed: number } | null, dt: number): CartPose {
  const diff = want ? Math.atan2(Math.sin(want.yaw - c.yaw), Math.cos(want.yaw - c.yaw)) : 0;
  const backing = !!want && (Math.cos(diff) < -0.35 || (c.v < -0.05 && Math.cos(diff) < 0.2));
  const aim = backing ? Math.atan2(Math.sin(diff - Math.PI), Math.cos(diff - Math.PI)) : diff;
  // (Rolls on only as much as it points the way asked: square to it, it just turns.)
  const target = !want ? 0 : backing ? -0.6 * want.speed * Math.max(0, -Math.cos(diff)) : want.speed * Math.max(0, Math.cos(diff));
  const wTarget = want ? Math.max(-CART_SPIN, Math.min(CART_SPIN, aim * 3.2)) : 0;
  const v = c.v + (target - c.v) * (1 - Math.exp(-5 * dt)), w0 = c.w ?? 0, w = w0 + (wTarget - w0) * (1 - Math.exp(-8 * dt));
  // The back axle's middle rolls along the cart (heading half way through the turn); the cart hangs ahead of it.
  const rx = c.x - Math.sin(c.yaw) * REAR_AXLE, rz = c.z - Math.cos(c.yaw) * REAR_AXLE, mid = c.yaw + (w * dt) / 2, yaw = c.yaw + w * dt;
  const nx = rx + Math.sin(mid) * v * dt, nz = rz + Math.cos(mid) * v * dt;
  return { x: nx + Math.sin(yaw) * REAR_AXLE, z: nz + Math.cos(yaw) * REAR_AXLE, yaw, v, w };
}
/** Moves a cart from `c` to `n` as far as `clear` allows, sliding along whatever it meets instead of stopping: the
 * whole move, else only across x, else only along z, else only the turn. A cart already stuck in something may move
 * any way (so it can always get out). */
export function slideCart(c: CartPose, n: CartPose, clear: (p: { x: number; z: number; yaw: number }) => boolean): CartPose {
  if (!clear(c)) return n;
  for (const t of [n, { ...n, z: c.z }, { ...n, x: c.x }, { ...cartPivot(c, n.yaw), v: n.v, w: n.w ?? 0 }]) if (clear(t)) {
    // (Sliding loses only the speed that went into what it met.)
    const moved = Math.hypot(t.x - c.x, t.z - c.z), want = Math.hypot(n.x - c.x, n.z - c.z);
    return { ...t, v: want > 1e-6 ? n.v * Math.max(0.3, moved / want) : n.v };
  }
  return { ...c, v: c.v * 0.3, w: 0 };
}
/** A cart blocked where it's being steered (its nose against something): it's swung round toward the way asked
 * (on the spot, as a pusher would) and edged that way, whichever of those is clear — so it never just sits stuck. */
export function nudgeCart(c: CartPose, want: { yaw: number; speed: number }, dt: number, clear: (p: { x: number; z: number; yaw: number }) => boolean): CartPose | null {
  const diff = Math.atan2(Math.sin(want.yaw - c.yaw), Math.cos(want.yaw - c.yaw));
  const aim = Math.cos(diff) >= 0 ? diff : Math.atan2(Math.sin(diff - Math.PI), Math.cos(diff - Math.PI));
  const turn = Math.sign(aim) * Math.min(Math.abs(aim), 1.1 * dt), s = 0.45 * want.speed * dt, wx = Math.sin(want.yaw) * s, wz = Math.cos(want.yaw) * s;
  const P = cartPivot(c, c.yaw + turn);
  const tries = [{ x: P.x + wx, z: P.z + wz, yaw: P.yaw }, { x: P.x + wx, z: P.z, yaw: P.yaw }, { x: P.x, z: P.z + wz, yaw: P.yaw },
    P, { x: c.x + wx, z: c.z, yaw: c.yaw }, { x: c.x, z: c.z + wz, yaw: c.yaw }];
  for (const t of tries) if ((t.x !== c.x || t.z !== c.z || t.yaw !== c.yaw) && clear(t)) return { ...t, v: Math.max(Math.abs(c.v), 0.45 * want.speed) * Math.sign(c.v || 1), w: (t.yaw - c.yaw) / Math.max(dt, 1e-3) };
  return null;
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
/** Into a fitting room: walk up to the front of it (APPROACH m/s), turn to the curtain (TURN), the right hand draws
 * it back (OPEN), walk in turning round (WALK) while the left hand draws it shut (CLOSE, from CLOSE_AT of the walk),
 * turn round again to the mirror (FACE). Out: turn to the curtain, the left hand opens it, walk out turning round, the
 * right hand draws it half shut behind. */
export const FIT = { approach: 1.15, turn: 0.4, open: 0.9, walk: 1.5, closeAt: 0.55, close: 0.9, face: 0.7 };
/** Where you stand in front of a fitting room (its curtain FIT_FRONT m ahead), and how far a free one's curtain is
 * drawn back (half). */
export const FIT_FRONT = 0.5, CURTAIN_FREE = 0.5;
/** The curtain's free edge (the +x side), drawn back k (0 shut … 1 open), in the room frame. */
export const curtainEdge = (r: { x: number }, k: number) => r.x - 0.66 + 1.32 * (1 - 0.82 * k);
export type FitPose = { x: number; z: number; yaw: number; walk: number; curtain: number; hand: "left" | "right" | null; reach: number; done: boolean };

const sm = (k: number) => { const u = Math.max(0, Math.min(1, k)); return u * u * (3 - 2 * u); };
/** A hand on the curtain's edge over a span u (0..1): it reaches it, draws it (k 0..1), lets go. */
function draw(u: number): { k: number; reach: number } {
  return { k: sm((u - 0.3) / 0.55), reach: u < 0.3 ? sm(u / 0.3) : u > 0.85 ? 1 - sm((u - 0.85) / 0.15) : 1 };
}
function along(pts: [number, number][], k: number): [number, number, number] {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i]![0], q[1] - pts[i]![1])), total = lens.reduce((a, b) => a + b, 0);
  let d = Math.max(0, Math.min(1, k)) * total;
  for (let i = 0; i < lens.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, L = lens[i]!;
    if (d <= L || i === lens.length - 1) { const u = L ? Math.min(1, d / L) : 1; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, Math.atan2(b[0] - a[0], b[1] - a[1])]; }
    d -= L;
  }
  return [pts[0]![0], pts[0]![1], 0];
}
const pathLen = (pts: [number, number][]) => pts.slice(1).reduce((a, q, i) => a + Math.hypot(q[0] - pts[i]![0], q[1] - pts[i]![1]), 0);
const turnTo = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Going into fitting room `r` along `path` (from where you were to the spot in front of it), t s in. */
export function fitInPose(r: FittingRoom, path: [number, number][], t: number): FitPose {
  const F: [number, number] = [r.x, r.curtainZ + FIT_FRONT], S = r.stand, L = pathLen(path), A = L > 0.05 ? Math.max(0.25, L / FIT.approach) : 0;
  const base = { curtain: CURTAIN_FREE, hand: null, reach: 0, done: false } as const;
  if (t < A) { const [x, z, h] = along(path, t / A); return { ...base, x, z, yaw: h, walk: FIT.approach }; }
  const h0 = L > 0.05 ? along(path, 1)[2] : Math.PI, face = turnTo(h0, Math.PI);
  let u = t - A;
  if (u < FIT.turn) return { ...base, x: F[0], z: F[1], yaw: h0 + (face - h0) * sm(u / FIT.turn), walk: 0 };
  u -= FIT.turn;
  if (u < FIT.open) { const d = draw(u / FIT.open); return { ...base, x: F[0], z: F[1], yaw: face, walk: 0, curtain: CURTAIN_FREE + (1 - CURTAIN_FREE) * d.k, hand: "right", reach: d.reach }; }
  u -= FIT.open;
  // Walking in, turning round on the way (the last steps backward), the curtain drawn shut behind.
  const k = sm(u / FIT.walk), yaw = face + Math.PI * k, x = F[0] + (S[0] - F[0]) * k, z = F[1] + (S[1] - F[1]) * k;
  const moving = u < FIT.walk ? 1.1 * Math.cos(yaw - Math.PI) : 0;
  const cu = (u - FIT.walk * FIT.closeAt) / FIT.close;
  const closing = cu > 0 && cu < 1 ? draw(cu) : null, curtain = cu <= 0 ? 1 : cu >= 1 ? 0 : 1 - closing!.k;
  const end = FIT.walk * FIT.closeAt + FIT.close;
  if (u < Math.max(FIT.walk, end)) return { x, z, yaw, walk: moving, curtain, hand: closing ? "left" : null, reach: closing?.reach ?? 0, done: false };
  const f = (u - Math.max(FIT.walk, end)) / FIT.face;
  return { x: S[0], z: S[1], yaw: face + Math.PI + Math.PI * sm(f), walk: 0, curtain: 0, hand: null, reach: 0, done: f >= 1 };
}
/** Coming out of fitting room `r` (facing `yaw0`, the mirror's way give or take how you've turned), t s in. */
export function fitOutPose(r: FittingRoom, yaw0: number, t: number): FitPose {
  const F: [number, number] = [r.x, r.curtainZ + FIT_FRONT], S = r.stand, toCurtain = turnTo(yaw0, 0);
  if (t < FIT.face) return { x: S[0], z: S[1], yaw: yaw0 + (toCurtain - yaw0) * sm(t / FIT.face), walk: 0, curtain: 0, hand: null, reach: 0, done: false };
  let u = t - FIT.face;
  if (u < FIT.open) { const d = draw(u / FIT.open); return { x: S[0], z: S[1], yaw: toCurtain, walk: 0, curtain: d.k, hand: "left", reach: d.reach, done: false }; }
  u -= FIT.open;
  const k = sm(u / FIT.walk), yaw = toCurtain - Math.PI * k, x = S[0] + (F[0] - S[0]) * k, z = S[1] + (F[1] - S[1]) * k;
  const cu = (u - FIT.walk * FIT.closeAt) / FIT.close, closing = cu > 0 && cu < 1 ? draw(cu) : null;
  const curtain = cu <= 0 ? 1 : cu >= 1 ? CURTAIN_FREE : 1 - (1 - CURTAIN_FREE) * closing!.k;
  const end = Math.max(FIT.walk, FIT.walk * FIT.closeAt + FIT.close);
  return { x, z, yaw, walk: u < FIT.walk ? 1.1 * Math.cos(yaw) : 0, curtain, hand: closing ? "right" : null, reach: closing?.reach ?? 0, done: u >= end };
}
/** The clerk's bagging: per piece, from the cart (last in, first out) into the bag. */
export const BAG_PER = 1.3;

// ---------- paying: the timeline ----------
/** The bags a paid order goes into: last in first, four places a bag (socks count one per four pairs). */
export function bagsOf(order: readonly number[]): number[][] {
  const bags: number[][] = [];
  for (const n of order) { let bag = bags[bags.length - 1]; if (!bag || roomTaken([...bag, n]) > BAG_ITEMS) bags.push((bag = [])); bag.push(n); }
  return bags;
}
/** When each part of paying starts (s from Pay): rolling the cart up (`park` long), the step to the counter, the
 * pieces, the bags, hands back on the cart, the end. */
export function payTimes(park: number, pieces: number, bags: number) {
  const step = park, items = step + PAY.step, bagsAt = items + pieces * PAY.item, regrip = bagsAt + bags * PAY.bag;
  return { step, items, bags: bagsAt, regrip, end: regrip + PAY.regrip };
}
/** Where paying is at `t`: the part, which piece or bag (k) and how far into it (u, s). */
export function payAt(t: number, park: number, pieces: number, bags: number): { part: "park" | "step" | "item" | "bag" | "regrip" | "done"; k: number; u: number } {
  const T = payTimes(park, pieces, bags);
  if (t < T.step) return { part: "park", k: 0, u: t };
  if (t < T.items) return { part: "step", k: 0, u: t - T.step };
  if (t < T.bags) { const k = Math.floor((t - T.items) / PAY.item); return { part: "item", k, u: t - T.items - k * PAY.item }; }
  if (t < T.regrip) { const k = Math.floor((t - T.bags) / PAY.bag); return { part: "bag", k, u: t - T.bags - k * PAY.bag }; }
  if (t < T.end) return { part: "regrip", k: 0, u: t - T.regrip };
  return { part: "done", k: 0, u: 0 };
}
/** Within a piece's hand-over (u s in): the customer takes it from the cart (TAKE), carries it over the counter
 * (GIVE, the clerk's hand there by then), the clerk has it (HAS), folds it on the counter (FOLD), puts it in the bag
 * (IN, gone into it by DONE). */
export const ITEM = { take: 0.5, give: 1.0, has: 1.15, fold: 1.5, folded: 2.1, into: 2.5 };
/** Within a bag's hand-over: the clerk lifts it to the counter's edge (by LIFT), the customer takes it (HAND) and puts
 * it in the cart (IN), hand back (BACK). */
export const BAGGING = { lift: 0.5, hand: 0.65, into: 1.2, back: 1.6 };
