// Bell Mall's floor 2 (pure): what's sold up there — bags (backpacks, small and big purses, small and big
// suitcases), watches, a phone, a laptop, earbuds, headphones, speakers and wall clocks — what each costs and adds
// (bags: extra inventory slots), and where each stands on floor 2 (the room frame, like threads.ts). Every model is
// a node of public/models/mall.glb (blender/mall.py), named by the item's id.
/** The elevator shaft's width (venueRoom SHAFT; not imported: inventory.ts reads this file). */
const SHAFT = 2.6;

export type MallKind = "backpack" | "purseS" | "purseB" | "caseS" | "caseB" | "watch" | "phone" | "laptop" | "buds" | "headset" | "speaker" | "clock";
export type MallItem = { id: string; name: string; kind: MallKind; price: number; color: string; men?: boolean };
const COLORS = { white: "#f2f2f0", black: "#1d1f24", blue: "#2c63c9", pink: "#f08bb3" } as const;
const C4 = ["white", "black", "blue", "pink"] as const;
const CLOCKS = { red: "#c8262e", blue: "#2c63c9", black: "#1d1f24", wood: "#9a6a3e" } as const;

export const MALL_ITEMS: MallItem[] = [
  ...([["Classic Backpack", 45, "#24345c"], ["Sport Backpack", 55, "#c3282e"], ["Camo Backpack", 50, "#5c6a3a"], ["Roll-top Backpack", 65, "#c8992e"], ["Mini Dot Backpack", 40, "#f2a7c3"]] as const)
    .map(([name, price, color], i) => ({ id: `backpack${i + 1}`, name, kind: "backpack" as const, price, color })),
  ...([["Black Flap Purse", 40, "#141414"], ["Tan Saddle Purse", 45, "#b07a4a"], ["Quilted Chain Purse", 60, "#b3242c"], ["Striped Purse", 38, "#1f2e5a"], ["Leopard Purse", 50, "#d4a35a"]] as const)
    .map(([name, price, color], i) => ({ id: `purseS${i + 1}`, name, kind: "purseS" as const, price, color })),
  ...([["Leather Tote", 75, "#6b4329"], ["Check Shopper", 80, "#d9c7a3"], ["Canvas Tote", 55, "#23345e"], ["Emerald Shoulder Bag", 85, "#1d6a4a"], ["Plaid Shoulder Bag", 70, "#8e1d22"]] as const)
    .map(([name, price, color], i) => ({ id: `purseB${i + 1}`, name, kind: "purseB" as const, price, color })),
  ...([["Silver Carry-on", 110, "#b8bec6"], ["Red Carry-on", 115, "#c2262f"], ["Navy Soft Carry-on", 95, "#22325a"], ["Mint Carry-on", 115, "#8fd6bf"], ["Plaid Soft Carry-on", 100, "#2c5b3a"]] as const)
    .map(([name, price, color], i) => ({ id: `caseS${i + 1}`, name, kind: "caseS" as const, price, color })),
  ...([["Graphite Suitcase", 170, "#4a4e55"], ["Orange Suitcase", 175, "#e2702a"], ["Olive Soft Suitcase", 150, "#5e6a3b"], ["Lilac Suitcase", 175, "#b9a3d8"], ["Vintage Trunk Case", 210, "#9b6a3e"]] as const)
    .map(([name, price, color], i) => ({ id: `caseB${i + 1}`, name, kind: "caseB" as const, price, color })),
  ...([["Diver Watch", 260, "#101215"], ["Heritage Watch", 340, "#c9a54a"], ["Field Watch", 150, "#55603a"], ["Chronograph", 290, "#1f3c78"], ["Digital Watch", 60, "#141414"],
    ["Petite Watch", 180, "#e0b3a0"], ["Slim Watch", 160, "#c4c9cf"], ["Blush Watch", 140, "#e9a7b8"], ["Tank Watch", 320, "#c9a54a"], ["Smart Watch", 250, "#9fe0c9"]] as const)
    .map(([name, price, color], i) => ({ id: `watch${i + 1}`, name, kind: "watch" as const, price, color, men: i < 5 })),
  { id: "phoneM", name: "Smartphone", kind: "phone", price: 420, color: "#2b2d33" },
  { id: "laptop", name: "Laptop", kind: "laptop", price: 780, color: "#9aa0a8" },
  ...C4.map((c) => ({ id: `buds_${c}`, name: `${c[0]!.toUpperCase()}${c.slice(1)} Earbuds`, kind: "buds" as const, price: 70, color: COLORS[c] })),
  ...C4.map((c) => ({ id: `headset_${c}`, name: `${c[0]!.toUpperCase()}${c.slice(1)} Headphones`, kind: "headset" as const, price: 110, color: COLORS[c] })),
  ...C4.map((c) => ({ id: `speaker_${c}`, name: `${c[0]!.toUpperCase()}${c.slice(1)} Speaker`, kind: "speaker" as const, price: 55, color: COLORS[c] })),
  ...(Object.keys(CLOCKS) as (keyof typeof CLOCKS)[]).map((c) => ({ id: `clock_${c}`, name: `${c === "wood" ? "Wooden" : `${c[0]!.toUpperCase()}${c.slice(1)}`} Wall Clock`, kind: "clock" as const, price: 30, color: CLOCKS[c] })),
];
export const MALL_BY_ID = new Map(MALL_ITEMS.map((i) => [i.id, i]));
export const mallItem = (id: string) => MALL_BY_ID.get(id) ?? null;

/** Bags: how many inventory slots each adds (a row is nine), and how it's carried. */
export const BAG_SLOTS: Partial<Record<MallKind, number>> = { purseS: 4, purseB: 9, backpack: 18, caseS: 18, caseB: 27 };
export const isBagKind = (k: MallKind) => k in BAG_SLOTS;
/** Worn (a backpack on the back, a purse on the right shoulder) — one at a time; or rolled (a suitcase, left hand). */
export const isWearableBag = (k: MallKind) => k === "backpack" || k === "purseS" || k === "purseB";
export const isSuitcase = (k: MallKind) => k === "caseS" || k === "caseB";

/** One thing on display on floor 2: the item, where it stands (room frame; y above floor 2) and which way it faces. */
export type MallSlot = { id: string; x: number; z: number; y: number; yaw: number };
export type MallFixture = { type: "mallTable" | "mallShelf" | "mallCounter" | "mallCaseRow" | "mallWallBoard" | "mallStand"; x: number; z: number; rot: number; w: number; d: number; h: number; solid: boolean };
export const UP_TABLE = { top: 0.8, d: 1.0 };
/** Floor 2's counter (by the elevator's front, on the side away from the stairs) and the clerk behind it. */
export function mallUpLayout(b: { minX: number; maxX: number; minZ: number; maxZ: number }, coreFront: number, _stairEnd: number) {
  const fx: MallFixture[] = [], slots: MallSlot[] = [];
  const hw = Math.min(-b.minX, b.maxX), add = (f: MallFixture) => fx.push(f);
  const byKind = (k: MallKind) => MALL_ITEMS.filter((i) => i.kind === k);
  // Everything stands on the −x half (the stairs' side, +x, is left empty for later). Along the back wall, from the
  // elevator outward: the backpacks' board, the wall clocks (on their own stretch of wall, low enough to reach —
  // never above anything else, so facing one picks it), the speakers' shelf, then the suitcases' low platform. In
  // the room: two rows of tables (watches and the purses nearer the elevator side, the gadgets beyond), the counter
  // in front of the elevator.
  const backZ = b.minZ, edge = -(hw - 0.4);
  const bx1 = -(SHAFT / 2 + 0.35), bw = 3.0, bx0 = bx1 - bw;
  add({ type: "mallWallBoard", x: (bx0 + bx1) / 2, z: backZ + 0.05, rot: 0, w: bw, d: 0.1, h: 2.2, solid: false });
  byKind("backpack").forEach((it, i) => slots.push({ id: it.id, x: bx1 - 0.38 - i * ((bw - 0.76) / 4), z: backZ + 0.27, y: 0.95, yaw: 0 }));
  const kx1 = bx0 - 0.35, kw = 2.2;
  byKind("clock").forEach((it, i) => slots.push({ id: it.id, x: kx1 - 0.3 - i * ((kw - 0.6) / 3), z: backZ + 0.045, y: 1.55, yaw: 0 }));
  const sx1 = kx1 - kw - 0.35, sw = 2.4, sx = sx1 - sw / 2;
  add({ type: "mallShelf", x: sx, z: backZ + 0.25, rot: 0, w: sw, d: 0.45, h: 1.0, solid: true });
  byKind("speaker").forEach((it, i) => slots.push({ id: it.id, x: sx - sw / 2 + 0.35 + i * ((sw - 0.7) / 3), z: backZ + 0.25, y: 1.0, yaw: 0 }));
  const cx0 = sx1 - sw - 0.35, cx1 = edge;
  add({ type: "mallCaseRow", x: (cx0 + cx1) / 2, z: backZ + 0.85, rot: 0, w: cx0 - cx1, d: 1.6, h: 0.06, solid: true });
  [...byKind("caseB"), ...byKind("caseS")].forEach((it, i) => {
    const row = i < 5 ? 0 : 1, k = i % 5, pitch = (cx0 - cx1 - 0.6) / 4;
    slots.push({ id: it.id, x: cx1 + 0.3 + k * pitch, z: backZ + (row ? 1.3 : 0.45), y: 0.06, yaw: 0 });
  });
  // The tables: near column (by the elevator's side) and far column (by the side wall).
  const nearX = -(SHAFT / 2 + 2.6), farX = edge + 3.0;
  const table = (x: number, z: number, w: number) => add({ type: "mallTable", x, z, rot: 0, w, d: UP_TABLE.d, h: UP_TABLE.top, solid: true });
  // Small purses (near, front row), big purses (far, back row).
  for (const [k, x, z] of [["purseS", nearX, -2.6], ["purseB", farX, -8.2]] as const) {
    const w = 3.2; table(x, z, w);
    byKind(k).forEach((it, i) => slots.push({ id: it.id, x: x - w / 2 + 0.36 + i * ((w - 0.72) / 4), z, y: UP_TABLE.top + 0.002, yaw: 0 }));
  }
  // Watches (far, front row): two rows of five, the front row facing the front, the back row the back.
  const wt = { x: farX, z: -2.6, w: 5.2 };
  table(wt.x, wt.z, wt.w);
  byKind("watch").forEach((it, i) => {
    const row = i < 5 ? 0 : 1, k = row ? i - 5 : i, pitch = (wt.w - 1.5) / 4;
    slots.push({ id: it.id, x: wt.x - wt.w / 2 + 0.75 + k * pitch, z: wt.z + (row ? -0.25 : 0.25), y: UP_TABLE.top + 0.002, yaw: row ? Math.PI : 0 });
  });
  // The phone, laptop, earbuds and the headphones (lying on their side) on the gadgets' table (far, middle row).
  const gt = { x: farX, z: -5.4, w: 5.2 };
  table(gt.x, gt.z, gt.w);
  const front = ["phoneM", "laptop", "buds_white", "buds_black", "buds_blue", "buds_pink"], back = ["headset_white", "headset_black", "headset_blue", "headset_pink"];
  front.forEach((id, i) => slots.push({ id, x: gt.x - gt.w / 2 + 0.45 + i * ((gt.w - 0.9) / 5), z: gt.z + 0.25, y: UP_TABLE.top + 0.002, yaw: 0 }));
  back.forEach((id, i) => slots.push({ id, x: gt.x - gt.w / 2 + 0.75 + i * ((gt.w - 1.5) / 3), z: gt.z - 0.25, y: UP_TABLE.top + 0.002, yaw: Math.PI }));
  // ---- The counter: in front of the elevator, on the near column; the clerk behind it facing the room ----
  const counter = { x: nearX, z: Math.min(-5.6, coreFront + 3.4), w: 2.2, d: 0.62, top: 0.92 };
  add({ type: "mallCounter", x: counter.x, z: counter.z, rot: Math.PI, w: counter.w, d: counter.d, h: counter.top, solid: true });
  const service = { x: counter.x, z: counter.z + counter.d / 2 + 0.5, yaw: Math.PI };
  const staff = { x: counter.x, z: counter.z - counter.d / 2 - 0.42, yaw: 0 };
  return { fixtures: fx, slots, counter, service, staff };
}
export type MallUpLayout = ReturnType<typeof mallUpLayout>;
