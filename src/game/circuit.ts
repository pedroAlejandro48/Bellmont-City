// The racing circuit outside the city (pure: no drawing). It stands on a flat pad of dry dirt in the country north of
// the West country road, about a city's width out from the city (terrain.ts levels the land there to circuitBase()
// and brings it down to the road along the access road), so it isn't part of the city: its own club, "Ridgeway Racing
// Club". The very same circuit stands a second time, abandoned, as Valleystop (VALLEY_SITE): turned round, hidden in
// a valley in the mountains east of the river at the end of a dirt road (dirtRoad.ts); open to anyone, nobody there.
//
// Frame: u = x − CIRCUIT.cx (east), v = z − CIRCUIT.cz (south, toward the country road). The pad runs ±hu × ±hv.
// The track is one closed loop (TRACK, every STEP m in driving order from the start of the main straight), TRACK_W
// wide on straights and up to TRACK_W + WIDEN in the sharp bends, its edges only painted (nothing raised, nothing
// solid: a car runs off onto the dirt). Round it is the closed zone (track + RUNOFF of dirt each side) behind a catch
// fence: nobody on foot, and no vehicle except the racers' during a race, ever gets into it.
// Outside the zone: grandstands all round (seats with E, stairs like the go-kart club's), the ticket cabin and the
// paint shop by the entrance, a big parking lot, and one road from the lot to the country road.
import { addFloorDip, addTreeClear, BRIDGE_X, RIVER_W, BRIDGE_PAST, WORLD_HALF } from "./config";

export const CIRCUIT = { cx: -2194, cz: -425, hu: 520, hv: 330, opens: 10, closes: 19, raceHour: 15, name: "Ridgeway Racing Club" } as const;
/** Where a copy of the circuit stands: its middle, half sizes, turned round (rot: its frame is the club frame turned
 * half a turn, so its entrance faces north) and whether it's the abandoned one. */
export type CircuitSite = { id: "ridgeway" | "valley"; cx: number; cz: number; hu: number; hv: number; rot: boolean; abandoned: boolean; name: string };
export const RIDGEWAY_SITE: CircuitSite = { id: "ridgeway", cx: CIRCUIT.cx, cz: CIRCUIT.cz, hu: CIRCUIT.hu, hv: CIRCUIT.hv, rot: false, abandoned: false, name: CIRCUIT.name };
/** Valleystop: the same circuit, long abandoned, east of the river in the mountains south of the East country road. */
export const VALLEY_SITE: CircuitSite = { id: "valley", cx: BRIDGE_X + RIVER_W / 2 + BRIDGE_PAST + 4 * WORLD_HALF + 1110, cz: 2450, hu: CIRCUIT.hu, hv: CIRCUIT.hv, rot: true, abandoned: true, name: "Valleystop" };
export const SITES: CircuitSite[] = [RIDGEWAY_SITE, VALLEY_SITE];
/** World (x, z) → a site's club frame (u, v), and back; club yaws → world yaws. */
export const toSite = (s: CircuitSite, x: number, z: number): [number, number] => (s.rot ? [s.cx - x, s.cz - z] : [x - s.cx, z - s.cz]);
export const fromSite = (s: CircuitSite, u: number, v: number): [number, number] => (s.rot ? [s.cx - u, s.cz - v] : [u + s.cx, v + s.cz]);
export const siteYaw = (s: CircuitSite, yaw: number) => (s.rot ? yaw + Math.PI : yaw);
export const onSite = (s: CircuitSite, x: number, z: number, pad = 0) => Math.abs(x - s.cx) < s.hu + pad && Math.abs(z - s.cz) < s.hv + pad;
/** The site whose pad (x, z) is on (within `pad`), if any. */
export const siteAt = (x: number, z: number, pad = 0) => (onSite(RIDGEWAY_SITE, x, z, pad) ? RIDGEWAY_SITE : onSite(VALLEY_SITE, x, z, pad) ? VALLEY_SITE : null);
/** How far (x, z) is outside a site's pad (0 on it). */
export const siteDist = (s: CircuitSite, x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x - s.cx) - s.hu), Math.max(0, Math.abs(z - s.cz) - s.hv));
/** The pad's flat part; the land blends back to the natural land over PAD_BLEND beyond it. */
export const PAD_BLEND = 110;
export const toCirc = (x: number, z: number): [number, number] => [x - CIRCUIT.cx, z - CIRCUIT.cz];
export const fromCirc = (u: number, v: number): [number, number] => [u + CIRCUIT.cx, v + CIRCUIT.cz];
/** On the pad (world). */
export const onPad = (x: number, z: number, pad = 0) => Math.abs(x - CIRCUIT.cx) < CIRCUIT.hu + pad && Math.abs(z - CIRCUIT.cz) < CIRCUIT.hv + pad;

// ─── The track ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Wide enough for five sports cars side by side on the straights; the sharp bends are wider still. */
export const TRACK_W = 15, WIDEN = 6;
/** Dirt run-off between the track's painted edge and the catch fence. */
export const RUNOFF = 14;
/** Centre line control points in driving order: the main straight east along the south, the first hairpin, a medium
 * left, north, a sharp right, east, a long sweeper, the far hairpin, the back straight west along the north, an
 * S-chicane, a sharp left, south, a medium right, east, the inner hairpin, west, and the long sweeping 180° back onto
 * the main straight. */
const CTRL: [number, number][] = [
  [-330, 140], [-150, 140], [50, 140], [200, 140], [262, 136], [298, 112], [298, 82], [266, 62], [210, 60], [150, 60],
  [108, 44], [86, 8], [85, -40], [86, -84], [98, -110], [130, -120], [210, -120], [300, -122], [362, -138], [405, -175],
  [438, -206], [444, -240], [424, -266], [390, -270], [250, -268], [100, -266], [-120, -266], [-165, -264], [-198, -252],
  [-232, -254], [-266, -272], [-300, -262], [-330, -238], [-350, -205], [-352, -160], [-350, -118], [-336, -84], [-300, -64],
  [-230, -60], [-150, -60], [-110, -56], [-90, -34], [-100, -8], [-134, 0], [-220, 0], [-300, 4], [-360, 24], [-394, 62],
  [-396, 104], [-372, 132],
];
export type CTrackPoint = { u: number; v: number; s: number; tu: number; tv: number; k: number; w: number };
export const STEP = 1;
function buildTrack(): { pts: CTrackPoint[]; length: number } {
  const n = CTRL.length, fine: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p0 = CTRL[(i - 1 + n) % n]!, p1 = CTRL[i]!, p2 = CTRL[(i + 1) % n]!, p3 = CTRL[(i + 2) % n]!;
    const d = (a: readonly number[], b: readonly number[]) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!)));
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    for (let k = 0; k < 60; k++) {
      const t = t1 + (t2 - t1) * k / 60;
      const L = (a: readonly number[], b: readonly number[], ta: number, tb: number) => [((tb - t) * a[0]! + (t - ta) * b[0]!) / (tb - ta), ((tb - t) * a[1]! + (t - ta) * b[1]!) / (tb - ta)];
      const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      fine.push(L(L(A1, A2, t0, t2), L(A2, A3, t1, t3), t1, t2) as [number, number]);
    }
  }
  const resample = (poly: [number, number][]) => {
    const cum = [0];
    for (let i = 1; i <= poly.length; i++) { const a = poly[i - 1]!, b = poly[i % poly.length]!; cum.push(cum[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const total = cum[poly.length]!, count = Math.round(total / STEP), out: [number, number][] = [];
    let j = 0;
    for (let i = 0; i < count; i++) {
      const s = i * total / count;
      while (cum[j + 1]! < s) j++;
      const a = poly[j]!, b = poly[(j + 1) % poly.length]!, f = (s - cum[j]!) / ((cum[j + 1]! - cum[j]!) || 1);
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
    }
    return { out, total };
  };
  let poly = resample(fine).out;
  for (let pass = 0; pass < 40; pass++) poly = poly.map((p, i) => { const a = poly[(i - 1 + poly.length) % poly.length]!, b = poly[(i + 1) % poly.length]!; return [p[0] * 0.5 + (a[0] + b[0]) * 0.25, p[1] * 0.5 + (a[1] + b[1]) * 0.25] as [number, number]; });
  const { out: even, total: length } = resample(poly), count = even.length;
  const pts: CTrackPoint[] = even.map(([u, v], i) => ({ u, v, s: i * length / count, tu: 0, tv: 0, k: 0, w: TRACK_W }));
  for (let i = 0; i < count; i++) {
    const a = pts[(i - 2 + count) % count]!, b = pts[(i + 2) % count]!, p = pts[i]!;
    const du = b.u - a.u, dv = b.v - a.v, l = Math.hypot(du, dv) || 1;
    p.tu = du / l; p.tv = dv / l;
  }
  for (let i = 0; i < count; i++) {
    const a = pts[(i - 3 + count) % count]!, b = pts[(i + 3) % count]!, p = pts[i]!;
    p.k = (a.tu * b.tv - a.tv * b.tu) / (6 * STEP);
  }
  // Wider where it bends hard (radius under ~45 m), eased in and out over the bend's approach and exit.
  const raw = pts.map((p) => Math.max(0, Math.min(1, (Math.abs(p.k) - 0.012) / 0.014)));
  let wk = raw;
  for (let pass = 0; pass < 3; pass++) wk = wk.map((_, i) => { let m = 0; for (let d = -25; d <= 25; d++) m = Math.max(m, wk[(i + d + count) % count]! * (1 - Math.abs(d) / 26)); return m; });
  for (let i = 0; i < count; i++) { const k = wk[i]!; pts[i]!.w = TRACK_W + WIDEN * k * k * (3 - 2 * k); }
  return { pts, length };
}
const T = buildTrack();
export const TRACK = T.pts;
export const TRACK_LENGTH = T.length;
export const LAPS = 3;
/** The start/finish line: on the main straight at u = 60. */
export const START_S = TRACK.reduce((b, p, i) => (p.v > 120 && Math.abs(p.u - 60) < Math.abs(TRACK[b]!.u - 60) ? i : b), 0) * STEP * TRACK_LENGTH / (TRACK.length * STEP);
export const pointAt = (s: number): CTrackPoint => {
  const n = TRACK.length, f = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH / TRACK_LENGTH * n, i = Math.floor(f) % n, k = f - Math.floor(f);
  const a = TRACK[i]!, b = TRACK[(i + 1) % n]!;
  return { u: a.u + (b.u - a.u) * k, v: a.v + (b.v - a.v) * k, s, tu: a.tu + (b.tu - a.tu) * k, tv: a.tv + (b.tv - a.tv) * k, k: a.k + (b.k - a.k) * k, w: a.w + (b.w - a.w) * k };
};
export const ahead = (a: number, b: number) => (((b - a) % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;

/** A coarse grid of the track's points (every 4th), so the nearest is found quickly. */
const CELL = 40;
const GRIDMAP = (() => {
  const m = new Map<string, number[]>();
  TRACK.forEach((p, i) => {
    if (i % 2) return;
    const k = `${Math.floor(p.u / CELL)},${Math.floor(p.v / CELL)}`;
    let l = m.get(k); if (!l) m.set(k, l = []); l.push(i);
  });
  return m;
})();
/** The nearest centre-line point to (u, v): its index, s, signed offset (+: right of the driving direction) and
 * distance; null if nothing within ~2 cells. `hint`: search only near that index. */
export function nearestOnTrack(u: number, v: number, hint = -1, win = 80) {
  const n = TRACK.length;
  let best = -1, bd = Infinity;
  const test = (i: number) => { const p = TRACK[i]!; const d = (p.u - u) ** 2 + (p.v - v) ** 2; if (d < bd) { bd = d; best = i; } };
  if (hint >= 0) for (let k = -win; k <= win; k++) test(((hint + k) % n + n) % n);
  else {
    const cu = Math.floor(u / CELL), cv = Math.floor(v / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of GRIDMAP.get(`${cu + a},${cv + b}`) ?? []) test(i);
    // (Refined round the coarse pick: every point near it.)
    if (best >= 0) { const c = best; for (let k = -2; k <= 2; k++) test(((c + k) % n + n) % n); }
  }
  if (best < 0) return null;
  const p = TRACK[best]!, du = u - p.u, dv = v - p.v;
  return { i: best, s: p.s, lat: du * -p.tv + dv * p.tu, d: Math.hypot(du, dv), p };
}
/** The closed zone's half width at a point (painted edge + run-off). */
export const zoneHalf = (p: { w: number }) => p.w / 2 + RUNOFF;
/** On the track's asphalt (club frame). */
export function onAsphalt(u: number, v: number, pad = 0) {
  const q = nearestOnTrack(u, v);
  return !!q && Math.abs(q.lat) <= q.p.w / 2 + pad;
}
/** In the closed zone (club frame), with a margin r. */
export function inZone(u: number, v: number, r = 0) {
  const q = nearestOnTrack(u, v);
  return !!q && q.d <= zoneHalf(q.p) + r;
}
/**
 * Keeps something (radius r) on its side of the catch fence: `inside` (a racer during a race) stays in the zone,
 * anything else stays out. Returns the move (du, dv) to just clear it and the fence's normal (nu, nv) pointing to
 * where it belongs, or null when it's fine.
 */
export function fenceSlide(u: number, v: number, r: number, inside: boolean) {
  const q = nearestOnTrack(u, v);
  if (!q) return null;
  const lim = zoneHalf(q.p), a = Math.abs(q.lat), side = q.lat >= 0 ? 1 : -1;
  const ru = -q.p.tv * side, rv = q.p.tu * side;
  if (inside) {
    if (a <= lim - r) return null;
    const push = lim - r - a;
    return { du: ru * push, dv: rv * push, nu: -ru, nv: -rv };
  }
  if (a >= lim + r) return null;
  const push = lim + r - a;
  return { du: ru * push, dv: rv * push, nu: ru, nv: rv };
}

// ─── The grid: six rows of four behind the line ───────────────────────────────────────────────────────────────────
export const GRID_ROWS = 6, GRID_COLS = 4, GRID_ROW = 9, GRID_COL = 3.5;
export const SLOTS = GRID_ROWS * GRID_COLS;
export function gridSpot(slot: number) {
  const row = Math.floor(slot / GRID_COLS), col = slot % GRID_COLS;
  const p = pointAt(START_S - 5 - row * GRID_ROW - (col % 2) * 2);
  const lat = (col - (GRID_COLS - 1) / 2) * GRID_COL;
  return { u: p.u - p.tv * lat, v: p.v + p.tu * lat, s: p.s, lat, tu: p.tu, tv: p.tv };
}

// ─── Grandstands ─────────────────────────────────────────────────────────────────────────────────────────────────
/** A grandstand: its front-middle (club frame), the way its seats face (toward the track), how many seats a row and
 * rows. Rows go back (away from the track) ROW_D deep and ROW_H up each; the stairs are at its left end as you face
 * the track (two big steps a row, walked straight up like the go-kart club's), the step beside each row's walkway
 * level with it. */
export const ROW_D = 1.4, ROW_H = 0.6, SEAT_W = 0.66, STAIR_W = 1.6, STAND_STEPS = 2;
export const STEP_RISE = ROW_H / STAND_STEPS, TREAD = ROW_D / STAND_STEPS;
/** How high a walker steps up on the big steps (each half a row). */
export const STAND_STEP_UP = STEP_RISE + 0.04;
export const SEAT_AT = 1.05, SEAT_FRONT = 0.84;
export type Stand = { u: number; v: number; fu: number; fv: number; seats: number; rows: number };
const st = (u: number, v: number, fu: number, fv: number, seats: number, rows = 8): Stand => ({ u, v, fu, fv, seats, rows });
/** Placed just outside the catch fence all round, facing the track. */
export const STANDS: Stand[] = [
  st(-200, 163, 0, -1, 70), st(-55, 163, 0, -1, 70), st(95, 163, 0, -1, 70),
  st(330, 104, -1, 0, 60), st(-60, -292, 0, 1, 80), st(170, -292, 0, 1, 80),
  st(478, -232, -1, 0, 70), st(-428, 86, 1, 0, 60), st(-382, -170, 1, 0, 60),
];
/** A stand's frame: along (a, from its middle toward its right as you face the track) and back (d, from its front,
 * away from the track) → club (u, v). */
export function standUV(s: Stand, a: number, d: number): [number, number] {
  const ru = -s.fv, rv = s.fu; // (right of the way it faces)
  return [s.u + ru * a - s.fu * d, s.v + rv * a - s.fv * d];
}
export function standLocal(s: Stand, u: number, v: number): [number, number] {
  const du = u - s.u, dv = v - s.v;
  return [du * -s.fv + dv * s.fu, -(du * s.fu + dv * s.fv)];
}
export const standLen = (s: Stand) => s.seats * SEAT_W;
export const standDepth = (s: Stand) => s.rows * ROW_D;
/** The stairs start a tread in front of the stand, beside its left end. */
export const stairsStart = -TREAD;
export function standStep(d: number, rows: number) {
  const n = rows * STAND_STEPS;
  if (d < stairsStart) return 0;
  return Math.min(n, Math.floor(d / TREAD) + 2) * STEP_RISE;
}
/** The height of the stand's step (rows or stairs) under club (u, v), or null off every stand. */
export function standHeight(u: number, v: number): number | null {
  for (const s of STANDS) {
    const [a, d] = standLocal(s, u, v), half = standLen(s) / 2, D = standDepth(s);
    if (d > D || a > half || a < -half - STAIR_W || d < stairsStart - 0.01) continue;
    if (a < -half) return standStep(d, s.rows);
    if (d < 0) return null;
    return (Math.min(s.rows - 1, Math.floor(d / ROW_D)) + 1) * ROW_H;
  }
  return null;
}
/** On some stand's stairs (club frame). */
export function onStairs(u: number, v: number) {
  return STANDS.some((s) => { const [a, d] = standLocal(s, u, v), half = standLen(s) / 2; return a >= -half - STAIR_W && a < -half && d >= stairsStart - 0.3 && d <= standDepth(s); });
}
/** Every seat: its middle (club), height of its row's floor, the spot in front to sit down from, which way it faces. */
export type CSeat = { u: number; v: number; y: number; au: number; av: number; yaw: number; stand: number };
export const SEATS: CSeat[] = STANDS.flatMap((s, si) => {
  const out: CSeat[] = [], yaw = Math.atan2(s.fu, s.fv), half = standLen(s) / 2;
  for (let r = 0; r < s.rows; r++) for (let k = 0; k < s.seats; k++) {
    const a = -half + (k + 0.5) * SEAT_W, d0 = r * ROW_D;
    const [u, v] = standUV(s, a, d0 + SEAT_AT), [au, av] = standUV(s, a, d0 + 0.42);
    out.push({ u, v, y: (r + 1) * ROW_H, au, av, yaw, stand: si });
  }
  return out;
});

// ─── Buildings, parking, the road ─────────────────────────────────────────────────────────────────────────────────
/** The entrance plaza by the road, the parking lot west of it, the ticket cabin and the paint shop east of it. */
export const ENTRANCE = { u: 0, v: 300, gate: 9 } as const;
/** The access road: from the pad's edge straight south to the country road (world x fixed). */
export const ACCESS = { u: 0, half: 6 } as const;
export const ACCESS_X = CIRCUIT.cx + ACCESS.u;
export const LOT = { u0: -330, u1: -30, v0: 214, v1: 300, rows: 4, bayW: 3.2, bayL: 5.6 } as const;
/** The paved ways (club frame): the parking lot, the plaza and the access road within the pad, the paint shop's bay. */
export type Rect = { u0: number; u1: number; v0: number; v1: number };
export const PAVED: Rect[] = [
  { u0: LOT.u0, u1: LOT.u1, v0: LOT.v0, v1: LOT.v1 },
  { u0: -30, u1: 120, v0: 250, v1: 300 },
  { u0: -ACCESS.half, u1: ACCESS.half, v0: 298, v1: CIRCUIT.hv + 1 },
];
export const onPaved = (u: number, v: number) => PAVED.some((r) => u >= r.u0 && u <= r.u1 && v >= r.v0 && v <= r.v1);
/** On the circuit's asphalt (the track, the lot, the plaza, the access road) — world coordinates. */
export function circuitPaved(x: number, z: number) {
  if (onSite(VALLEY_SITE, x, z, 4)) { const [u, v] = toSite(VALLEY_SITE, x, z); return onPaved(u, v) || onAsphalt(u, v, 0.2); }
  if (!onPad(x, z, 4)) return Math.abs(x - ACCESS_X) < ACCESS.half + 0.2 && z > CIRCUIT.cz && z < CIRCUIT.cz + CIRCUIT.hv + 260;
  const [u, v] = toCirc(x, z);
  return onPaved(u, v) || onAsphalt(u, v, 0.2);
}
/** Cabins: a small room with a service window on its south side and a counter, the worker inside. */
export type Cabin = { u0: number; u1: number; v0: number; v1: number; h: number; service: { u: number; v: number }; staff: { u: number; v: number }; title: string };
export const CABINS = {
  tickets: { u0: 30, u1: 38, v0: 258, v1: 264, h: 3.2, service: { u: 34, v: 265.2 }, staff: { u: 34, v: 262.6 }, title: "TICKETS" },
  paint: { u0: 92, u1: 100, v0: 258, v1: 264, h: 3.2, service: { u: 96, v: 265.2 }, staff: { u: 96, v: 262.6 }, title: "PAINT SHOP" },
} as const;
export type CabinKind = keyof typeof CABINS;
/** The paint shop's bay (under a canopy, west of its cabin): a car standing in it can be repainted. */
export const PAINT_BAY: Rect = { u0: 62, u1: 86, v0: 266, v1: 290 };
/** The parking lot's bays: rows across v, nosing north. */
export function lotBays() {
  const out: { u: number; v: number; yaw: number }[] = [];
  const n = Math.floor((LOT.u1 - LOT.u0 - 4) / LOT.bayW);
  for (const v of [LOT.v0 + 4 + LOT.bayL / 2, LOT.v0 + 4 + LOT.bayL * 1.5, LOT.v1 - 4 - LOT.bayL * 1.5, LOT.v1 - 4 - LOT.bayL / 2])
    for (let k = 0; k < n; k++) out.push({ u: LOT.u0 + 2 + (k + 0.5) * LOT.bayW, v, yaw: Math.PI });
  return out;
}
/** The big sign by the entrance (on two pylons, facing the road). */
export const SIGN = { u: -18, v: 318, w: 26, h: 9, top: 14 } as const;
/** Light poles: every ~55 m along the outside of the catch fence on both sides of the track (outer side, where it
 * isn't inside another part of the zone), and over the parking lot. */
export const LIGHT_POLES: { u: number; v: number; h: number }[] = (() => {
  const out: { u: number; v: number; h: number }[] = [];
  const n = TRACK.length;
  for (let i = 0; i < n; i += 55) {
    const p = TRACK[i]!;
    for (const side of [-1, 1]) {
      const off = zoneHalf(p) + 3, u = p.u - p.tv * side * off, v = p.v + p.tu * side * off;
      if (inZone(u, v, 2) || standHeight(u, v) !== null) continue;
      if (Math.abs(u) > CIRCUIT.hu - 4 || Math.abs(v) > CIRCUIT.hv - 4) continue;
      if (out.some((o) => Math.hypot(o.u - u, o.v - v) < 30)) continue;
      out.push({ u, v, h: 16 });
    }
  }
  for (let u = LOT.u0 + 30; u < LOT.u1; u += 60) for (const v of [LOT.v0 + 1, LOT.v1 - 1]) out.push({ u, v, h: 11 });
  out.push({ u: 20, v: 296, h: 11 }, { u: 110, v: 296, h: 11 });
  return out;
})();

/** The posts of the plaza's string of lights (along v = 247.5). */
export const STRING_POSTS = [-24, 13, 50, 87, 124];
/** The posters' boards along the plaza (their middles; both sites). */
export const POSTER_BOARDS = [0, 1, 2, 3].map((i) => ({ u: -12 + i * 30, v: 304 }));

// ─── Solids ───────────────────────────────────────────────────────────────────────────────────────────────────────
export type CBox = { u: number; v: number; hu: number; hv: number; yaw: number; y0: number; y1: number; kind: string; pole?: number };
export function circuitSolids(): CBox[] {
  const out: CBox[] = [];
  const box = (u0: number, u1: number, v0: number, v1: number, y1: number, kind: string, y0 = 0): CBox => ({ u: (u0 + u1) / 2, v: (v0 + v1) / 2, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2, yaw: 0, y0, y1, kind });
  for (const c of Object.values(CABINS)) {
    out.push(box(c.u0, c.u1, c.v0, c.v1, c.h, "cabin"));
    out.push(box(c.u0 + 1.2, c.u1 - 1.2, c.v1, c.v1 + 0.42, 1.05, "counter"));
  }
  // The paint bay's canopy posts.
  for (const u of [PAINT_BAY.u0, PAINT_BAY.u1]) for (const v of [PAINT_BAY.v0, PAINT_BAY.v1]) out.push(box(u - 0.15, u + 0.15, v - 0.15, v + 0.15, 4.6, "canopy"));
  // Grandstands: back wall, the far end, the stairs' outer wall, each row's front and each row's seats.
  for (const s of STANDS) {
    const half = standLen(s) / 2, D = standDepth(s), top = s.rows * ROW_H, yaw = Math.atan2(-s.fv, s.fu) - Math.PI / 2;
    const add = (a0: number, a1: number, d0: number, d1: number, y1: number, kind: string, y0 = 0) => {
      const [u, v] = standUV(s, (a0 + a1) / 2, (d0 + d1) / 2);
      out.push({ u, v, hu: (a1 - a0) / 2, hv: (d1 - d0) / 2, yaw, y0, y1, kind });
    };
    add(-half - STAIR_W, half, D, D + 0.3, top + 1.2, "stand");
    add(half, half + 0.25, 0, D, top + 1.0, "stand");
    add(-half, half, 0.03, 0.13, ROW_H + 1.02, "rail", ROW_H);
    add(-half - STAIR_W - 0.2, -half - STAIR_W, stairsStart, D, top + 1.0, "stand");
    for (let r = 0; r < s.rows; r++) {
      const d0 = r * ROW_D, y = (r + 1) * ROW_H;
      add(-half, half, d0, d0 + ROW_D, y, "standrow");
      add(-half + 0.05, half - 0.05, d0 + SEAT_FRONT, d0 + ROW_D, y + 0.95, "seats", y);
    }
  }
  LIGHT_POLES.forEach((l, i) => out.push({ ...box(l.u - 0.25, l.u + 0.25, l.v - 0.25, l.v + 0.25, l.h, "pole"), pole: i }));
  // The start gantry's towers and its truss.
  {
    const p = pointAt(START_S), half = zoneHalf({ w: p.w }) + 1.5, yaw = Math.atan2(p.tu, p.tv);
    for (const s of [-1, 1]) out.push({ u: p.u - p.tv * half * s, v: p.v + p.tu * half * s, hu: 0.3, hv: 0.3, yaw, y0: 0, y1: 9, kind: "gantry" });
    out.push({ u: p.u, v: p.v, hu: half, hv: 0.35, yaw, y0: 6.6, y1: 9.15, kind: "gantry" });
  }
  // The posts of the plaza's string of lights, the posters' boards on their legs, the big sign's board.
  for (const u of STRING_POSTS) out.push(box(u - 0.1, u + 0.1, 247.4, 247.6, 4.8, "post"));
  for (const b of POSTER_BOARDS) {
    for (const x of [-2.7, 2.7]) out.push(box(b.u + x - 0.1, b.u + x + 0.1, b.v - 0.2, b.v, 4.4, "poster"));
    out.push(box(b.u - 3.1, b.u + 3.1, b.v - 0.12, b.v + 0.06, 4.8, "poster", 1.6));
  }
  out.push(box(SIGN.u - SIGN.w / 2, SIGN.u + SIGN.w / 2, SIGN.v - 0.35, SIGN.v + 0.35, SIGN.top, "sign", SIGN.top - SIGN.h - 0.9));
  // The sign's pylons.
  for (const a of [-1, 1]) out.push(box(SIGN.u + a * SIGN.w / 2 - 0.6, SIGN.u + a * SIGN.w / 2 + 0.6, SIGN.v - 0.6, SIGN.v + 0.6, SIGN.top, "sign"));
  return out;
}
/** A box's yaw is three's (about the up axis); a stand's boxes are turned so their hu runs along the stand. */
export const CIRCUIT_SOLIDS = circuitSolids();
/** At Valleystop some light poles have fallen (the same ones in every world) and others lean. */
export const poleFallen = (i: number) => (Math.imul(i + 3, 2654435761) >>> 0) % 9 === 4;
export const poleLean = (i: number) => { const h = Math.imul(i * 40503 + 17, 2246822519) >>> 0; return { a: ((h % 628) / 100), t: ((h >>> 10) % 100) / 100 * 0.2 }; };
/** A cheap fixed hash (0..1) for Valleystop's wear and tear: the same broken things in every world. */
export const wear = (i: number, k = 0) => (Math.imul(Math.imul(i + 1, 2654435761) ^ Math.imul(k + 7, 40503), 2246822519) >>> 0) / 4294967296;
/** A grandstand seat at Valleystop: 0 still there, 1 gone (only its stump), 2 broken off and lying in front of it. */
export const seatState = (i: number) => { const h = wear(i, 3); return h < 0.13 ? 1 : h < 0.17 ? 2 : 0; };
/** Valleystop's junk (club frame): rusted shells of the two sports cars in the lot (their length along their own x,
 * like every car model), heaps of old tyres, rusty drums, broken pallets. */
export type Junk = { kind: "car" | "tyres" | "drums" | "pallets"; u: number; v: number; yaw: number; hu: number; hv: number; h: number; model?: string };
export const VALLEY_JUNK: Junk[] = [
  { kind: "car", u: -205, v: 232, yaw: 0.35, hu: 2.5, hv: 1.0, h: 0.8, model: "apex" },
  { kind: "car", u: -80, v: 281, yaw: 2.6, hu: 2.48, hv: 0.98, h: 0.84, model: "vento" },
  { kind: "tyres", u: -36, v: 244, yaw: 0, hu: 1.6, hv: 1.6, h: 1.4 },
  { kind: "tyres", u: 118, v: 252, yaw: 0, hu: 1.4, hv: 1.4, h: 1.1 },
  { kind: "tyres", u: -322, v: 210, yaw: 0, hu: 1.5, hv: 1.5, h: 1.2 },
  { kind: "tyres", u: 104, v: 288, yaw: 0, hu: 1.2, hv: 1.2, h: 0.9 },
  { kind: "drums", u: 40, v: 270, yaw: 0.4, hu: 1.1, hv: 0.8, h: 0.9 },
  { kind: "drums", u: -20, v: 292, yaw: 1.2, hu: 1.0, hv: 0.9, h: 0.9 },
  { kind: "drums", u: 88, v: 262, yaw: 2.2, hu: 0.9, hv: 0.9, h: 0.9 },
  { kind: "pallets", u: 24, v: 288, yaw: 0.8, hu: 0.7, hv: 0.6, h: 0.5 },
  { kind: "pallets", u: -300, v: 296, yaw: 0.2, hu: 0.7, hv: 0.6, h: 0.35 },
];
/** Valleystop's old leaderboard (club frame): on the infield just past the start line, turned to whoever waits behind
 * the line; w × h its board, `bottom` its lower edge, `lean` how far it's tipped to one side. The time on it is the
 * quickest lap the track allows from a standing start: the quickest car (the Apex SR) on its best line, always at the
 * limit of its pull, brakes and steering (worked out offline: 77.55 s). */
export const BOARD = { u: 104, v: 111, yaw: -0.62, w: 9.6, h: 5.2, bottom: 3.6, lean: 0.11 } as const;
export const LAP_RECORD = { name: "Orrin Quillfeather", ms: 77550 } as const;

// Valleystop's old catch fence, what's left of it: panels every FENCE_EVERY points of the track along both edges of
// the zone, whole runs gone, others leaning out. The same list draws it and makes it solid.
export const FENCE_EVERY = 3, FENCE_H = 3.2;
/** One run of fence: gone or not, and how far its top leans out (m). A gap by the entrance is always open, so a car can
 * be driven in from the plaza. */
export function fenceWear(k: number, side: number, p: CTrackPoint) {
  const wr = wear(Math.floor(k / (FENCE_EVERY * 4)) * 2 + (side > 0 ? 1 : 0), 1);
  const way = side > 0 && p.v > 120 && p.u > 4 && p.u < 48;
  return { gone: way || wr < 0.42, lean: wr > 0.72 ? (wr - 0.72) * 4.5 : 0 };
}
function oldFenceSolids(): CBox[] {
  const out: CBox[] = [], n = TRACK.length;
  type Run = { a: [number, number]; b: [number, number]; ou: number; ov: number; lean: number; dir: number };
  const flush = (r: Run | null) => {
    if (!r) return;
    const du = r.b[0] - r.a[0], dv = r.b[1] - r.a[1], L = Math.hypot(du, dv);
    if (L < 0.5) return;
    // (As far out as it leans at chest height.)
    const off = r.lean * 0.3;
    out.push({ u: (r.a[0] + r.b[0]) / 2 + r.ou * off, v: (r.a[1] + r.b[1]) / 2 + r.ov * off, hu: L / 2, hv: 0.06 + off, yaw: -Math.atan2(dv, du), y0: 0, y1: FENCE_H - r.lean * 0.45, kind: "fence" });
  };
  for (const side of [-1, 1]) {
    let prev: [number, number] | null = null, run: Run | null = null;
    for (let k = 0; k <= n; k += FENCE_EVERY) {
      const p = TRACK[k % n]!, off = zoneHalf(p) * side, at: [number, number] = [p.u - p.tv * off, p.v + p.tu * off];
      if (inZone(at[0], at[1], -0.6)) { flush(run); run = null; prev = null; continue; }
      const { gone, lean } = fenceWear(k, side, p);
      if (gone) { flush(run); run = null; prev = at; continue; }
      if (prev && Math.hypot(at[0] - prev[0], at[1] - prev[1]) < FENCE_EVERY * 3.5) {
        const dir = Math.atan2(at[1] - prev[1], at[0] - prev[0]);
        // (Straight on from the last panel: one longer box.)
        if (run && run.lean === lean && Math.abs(Math.atan2(Math.sin(dir - run.dir), Math.cos(dir - run.dir))) < 0.03 && Math.hypot(at[0] - run.a[0], at[1] - run.a[1]) < 30) run.b = at;
        else { flush(run); run = { a: prev, b: at, ou: -p.tv * side, ov: p.tu * side, lean, dir }; }
      } else { flush(run); run = null; }
      prev = at;
    }
    flush(run);
  }
  return out;
}
/** What only Valleystop has: its fallen poles lying on the ground, its fence, its junk, the leaderboard, the paint
 * canopy's hanging sheet. (Nothing solid is lower than LOW: a car's body passes over what lies under its sill.) */
const LOW = 0.6;
function valleySolids(): CBox[] {
  const out: CBox[] = [];
  const turned = (j: { u: number; v: number; yaw: number }, a: number, b: number, hu: number, hv: number, y1: number, kind: string, y0 = 0): CBox => {
    const c = Math.cos(j.yaw), s = Math.sin(j.yaw);
    return { u: j.u + a * c + b * s, v: j.v - a * s + b * c, hu, hv, yaw: j.yaw, y0, y1, kind };
  };
  LIGHT_POLES.forEach((l, i) => {
    if (!poleFallen(i)) return;
    const a = poleLean(i).a, du = -Math.sin(a), dv = Math.cos(a);
    out.push({ u: l.u + du * l.h / 2, v: l.v + dv * l.h / 2, hu: 0.25, hv: l.h / 2 + 0.2, yaw: -a, y0: 0, y1: LOW, kind: "fallen" });
  });
  for (const j of VALLEY_JUNK) {
    out.push(turned(j, 0, 0, j.hu, j.hv, Math.max(LOW, j.h), "junk"));
    if (j.kind === "car") out.push(turned(j, -0.35, 0, 1.25, j.hv - 0.18, 1.25, "junk", j.h));
    if (j.kind === "tyres") out.push(turned(j, j.hu + 1.1, 0, 0.85, 1.1, 0.66, "junk"));
    if (j.kind === "drums") out.push(turned(j, 1.4, 0.4, 0.5, 0.5, LOW, "junk"));
  }
  for (const s of [-1, 1]) out.push(turned(BOARD, s * (BOARD.w / 2 - 0.7), 0, 0.2, 0.2, BOARD.bottom + BOARD.h, "board"));
  out.push(turned(BOARD, 0, 0, BOARD.w / 2, 0.25, BOARD.bottom + BOARD.h, "board", BOARD.bottom - 0.5));
  out.push({ u: (PAINT_BAY.u0 + PAINT_BAY.u1) / 2 + 12.65, v: (PAINT_BAY.v0 + PAINT_BAY.v1) / 2 + 3, hu: 0.55, hv: 3, yaw: 0, y0: 1.55, y1: 4.6, kind: "sheet" });
  return [...out, ...oldFenceSolids()];
}
const VALLEY_SOLIDS: CBox[] = [...CIRCUIT_SOLIDS.filter((b) => b.pole === undefined || !poleFallen(b.pole)), ...valleySolids()];
/** A site's solids (club frame). */
export const siteSolids = (s: CircuitSite): CBox[] => (s.abandoned ? VALLEY_SOLIDS : CIRCUIT_SOLIDS);
/** A site's solids in the world (x, z, a three yaw), relative to the pad's height. */
export function siteWorldSolids(s: CircuitSite) {
  return siteSolids(s).map((b) => { const [x, z] = fromSite(s, b.u, b.v); return { x, z, hx: b.hu, hz: b.hv, yaw: siteYaw(s, b.yaw), y0: b.y0, y1: b.y1 }; });
}

// ─── The day ──────────────────────────────────────────────────────────────────────────────────────────────────────
export const circuitOpen = (hours: number) => hours >= CIRCUIT.opens && hours < CIRCUIT.closes;
/** Prices (dollars): a day's ticket to watch from the stands, one race without a membership, a week's membership, a
 * new colour at the paint shop. */
export const CIRCUIT_PRICES = { ticket: 20, race: 75, membership: 150, paint: 250 } as const;
/** Prize money by place (1st, 2nd, 3rd, then 4th–10th). */
export const CIRCUIT_PRIZES = [2000, 1500, 1000, 100, 100, 100, 100, 100, 100, 100] as const;
export const circuitPrize = (place: number) => CIRCUIT_PRIZES[place - 1] ?? 0;

// ─── The ground: the stands' rows and steps (the pad itself is the land, levelled by terrain.ts) ──────────────────
let BASE = () => 0, VBASE = () => 0;
/** terrain.ts tells the circuit how high its pad is (it depends on the world's land), and Valleystop's. */
export function setCircuitBase(f: () => number, valley: () => number) { BASE = f; VBASE = valley; }
export const circuitY = () => BASE();
export const siteY = (s: CircuitSite) => (s.id === "valley" ? VBASE() : BASE());
addFloorDip((x, z) => {
  const s = siteAt(x, z);
  if (!s) return null;
  const [u, v] = toSite(s, x, z);
  const h = standHeight(u, v);
  return h === null ? null : siteY(s) + h;
});
addTreeClear((x, z) => onPad(x, z, 30) || onSite(VALLEY_SITE, x, z, 30) || (Math.abs(x - ACCESS_X) < ACCESS.half + 10 && z > CIRCUIT.cz && z < CIRCUIT.cz + CIRCUIT.hv + 260));
