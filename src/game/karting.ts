// The Go Karts Club (pure): where it is, the track, the bridge, and everything standing on its grounds.
//
// The club takes four blocks in the city's northwest (KART_BLOCKS: blocks −5 and −4 on both axes) and the streets
// between them, so its ground is one 92 m square at sidewalk height (KART_CLUB.half to the kerb). A sidewalk runs
// round it; inside, a tall fence (KART_CLUB.fence from the middle) with the main entrance on the south side (+z),
// open (no gate). Everything below is in the club's own frame: u = x − cx (east), v = z − cz (south).
//
// The track is a figure eight: the main straight runs east along the south (v ≈ 14) to the start/finish line, then
// the track runs level north-east (D1) through the middle, under the bridge, round the east loop, climbs onto the
// bridge along the other diagonal (D2, heading north-west) over D1, round the west loop (with its inward C-bend and
// hairpin) and onto the main straight again. It is TRACK_W wide with low barriers along both edges, red/white curbs on the bends, a grandstand
// (10 seats × 5 rows, stairs on its west side) behind the main straight, the starter's platform beside the line,
// the kart parking (10 bays), the ticket cabin by the entrance and the paint bay with its own cabin.

import { KART_SQUARE, SIDEWALK_H, addCurbRamp, addDriveClear, addFloorDip, inKartSquare, type CurbRamp } from "./config";
export { KART_BLOCKS, isKartBlock } from "./config";

/** The club: its middle, the kerb (half of the square), the fence, the entrance gap's half width. */
export const KART_CLUB = { cx: KART_SQUARE.cx, cz: KART_SQUARE.cz, half: KART_SQUARE.half, fence: 40.8, gate: 3.2, base: SIDEWALK_H, opens: 7, closes: 23 } as const;
/** Whether world (x, z) is on the club's square (kerb to kerb). */
export const inKartClub = inKartSquare;
/** Inside its fence. */
export const insideKartFence = (x: number, z: number, pad = 0) => Math.abs(x - KART_CLUB.cx) < KART_CLUB.fence - pad && Math.abs(z - KART_CLUB.cz) < KART_CLUB.fence - pad;
export const toClub = (x: number, z: number): [number, number] => [x - KART_CLUB.cx, z - KART_CLUB.cz];
export const fromClub = (u: number, v: number): [number, number] => [u + KART_CLUB.cx, v + KART_CLUB.cz];

// ─── The track ──────────────────────────────────────────────────────────────────────────────────────────────────
export const TRACK_W = 8.5;
/** The barriers' middle line from the track's centre line, their thickness and height. */
export const BARRIER = { off: TRACK_W / 2 + 0.65, t: 0.45, h: 0.8 } as const;
/** The bridge: its deck's top above the ground, how far either side of the crossing it spans open (piers there), and
 * how long the ramps up to it and down from it are (along the track). */
export const BRIDGE = { h: 2.4, span: 12.2, up: 24, down: 24, deck: 0.45 } as const;
const X = [8, -12] as const;
/** The control points of the centre line (club frame), in driving order from the start of the main straight. */
const CTRL: [number, number][] = [
  [-22, 14], [-12, 14], [-6.5, 11.5], [-3, 7.05], [X[0], X[1]], [18, -29.3], [24, -34.6], [29.5, -35.3], [34.8, -30.5], [35.6, -22], [35.5, -8], [35, 4], [31.5, 12], [25.5, 14.4],
  [20.4, 12.2], [17, 3.59], [X[0], X[1]], [-2, -29.3], [-8, -34.6], [-16, -35.5], [-28, -35.4], [-34.4, -30.5], [-35.5, -22], [-34.6, -17], [-30.6, -13.4], [-23.5, -13], [-16.5, -13], [-11.55, -10.95], [-9.5, -6], [-11.55, -1.05], [-16.5, 0.9], [-23.5, 0.8], [-28.6, 0.8], [-33.4, 2.8], [-35.4, 7.6], [-33.4, 12.4], [-28.6, 14.2],
];
export type TrackPoint = { u: number; v: number; s: number; tu: number; tv: number; h: number; k: number };
const STEP = 0.5;
function buildTrack(): { pts: TrackPoint[]; length: number; crossS: [number, number] } {
  // A closed centripetal Catmull-Rom through the control points, sampled finely, then resampled every STEP metres.
  const n = CTRL.length, fine: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p0 = CTRL[(i - 1 + n) % n]!, p1 = CTRL[i]!, p2 = CTRL[(i + 1) % n]!, p3 = CTRL[(i + 2) % n]!;
    const d = (a: readonly number[], b: readonly number[]) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!)));
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    for (let k = 0; k < 40; k++) {
      const t = t1 + (t2 - t1) * k / 40;
      const L = (a: readonly number[], b: readonly number[], ta: number, tb: number) => [((tb - t) * a[0]! + (t - ta) * b[0]!) / (tb - ta), ((tb - t) * a[1]! + (t - ta) * b[1]!) / (tb - ta)];
      const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
      fine.push(L(B1, B2, t1, t2) as [number, number]);
    }
  }
  // Resampled every STEP metres, smoothed (the bends' curvature evened out — Catmull-Rom's changes at the control
  // points would make kinks), and resampled again.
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
  for (let pass = 0; pass < 60; pass++) poly = poly.map((p, i) => { const a = poly[(i - 1 + poly.length) % poly.length]!, b = poly[(i + 1) % poly.length]!; return [p[0] * 0.5 + (a[0] + b[0]) * 0.25, p[1] * 0.5 + (a[1] + b[1]) * 0.25] as [number, number]; });
  const { out: even, total: length } = resample(poly), count = even.length;
  const pts: TrackPoint[] = even.map(([u, v], i) => ({ u, v, s: i * length / count, tu: 0, tv: 0, h: 0, k: 0 }));
  for (let i = 0; i < count; i++) {
    const a = pts[(i - 1 + count) % count]!, b = pts[(i + 1) % count]!, p = pts[i]!;
    const du = b.u - a.u, dv = b.v - a.v, l = Math.hypot(du, dv) || 1;
    p.tu = du / l; p.tv = dv / l;
  }
  for (let i = 0; i < count; i++) {
    const a = pts[(i - 1 + count) % count]!, b = pts[(i + 1) % count]!, p = pts[i]!;
    // Signed curvature (+: turning right in the club frame, i.e. clockwise seen from above with v south).
    p.k = (a.tu * b.tv - a.tv * b.tu) / (2 * STEP);
  }
  // Where the centre line passes the crossing (first on D1, then on D2).
  const near = pts.map((p, i) => [Math.hypot(p.u - X[0], p.v - X[1]), i] as const).filter(([d]) => d < 0.6).map(([, i]) => i);
  const groups: number[][] = [];
  for (const i of near) { const g = groups.find((x) => Math.abs(x[x.length - 1]! - i) <= 3); if (g) g.push(i); else groups.push([i]); }
  const mid = (g: number[]) => g.reduce((b, i) => (Math.hypot(pts[i]!.u - X[0], pts[i]!.v - X[1]) < Math.hypot(pts[b]!.u - X[0], pts[b]!.v - X[1]) ? i : b), g[0]!);
  // (CROSS_S[0] is the bridge's crossing — the second diagonal, D2, so the main straight and D1 after the start stay
  // level — and CROSS_S[1] the lower track's.)
  const crossS: [number, number] = [pts[mid(groups[1] ?? groups[0]!)]!.s, pts[mid(groups[0]!)]!.s];
  // The bridge's height along D1: up the ramp, level over the span, down again (eased at both ends of each ramp).
  const sm = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
  for (const p of pts) {
    const d = p.s - crossS[0];
    p.h = BRIDGE.h * (d < 0 ? sm((d + BRIDGE.span + BRIDGE.up) / BRIDGE.up) : sm((BRIDGE.span + BRIDGE.down - d) / BRIDGE.down));
  }
  return { pts, length, crossS };
}
const T = buildTrack();
/** The centre line every STEP metres, in driving order (s from the start of the main straight). */
export const TRACK = T.pts;
export const TRACK_LENGTH = T.length;
/** Where along the track (s) it crosses itself: on the bridge (D1), then underneath (D2). */
export const CROSS_S = T.crossS;
/** The start/finish line's s (on the main straight, at u = −17, the bridge's ramp starting well after it). */
export const START_S = TRACK.reduce((b, p) => (p.v > 10 && Math.abs(p.u + 17) < Math.abs(TRACK[b]!.u + 17) && p.s < 40 ? TRACK.indexOf(p) : b), 0) * STEP;
export const LAPS = 3;
export const pointAt = (s: number): TrackPoint => {
  const n = TRACK.length, f = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH / TRACK_LENGTH * n, i = Math.floor(f) % n, k = f - Math.floor(f);
  const a = TRACK[i]!, b = TRACK[(i + 1) % n]!;
  return { u: a.u + (b.u - a.u) * k, v: a.v + (b.v - a.v) * k, s, tu: a.tu + (b.tu - a.tu) * k, tv: a.tv + (b.tv - a.tv) * k, h: a.h + (b.h - a.h) * k, k: a.k + (b.k - a.k) * k };
};
/** How far along the track a gap from a to b is going forward (0..length). */
export const ahead = (a: number, b: number) => (((b - a) % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;

/** The nearest centre-line point to club (u, v): its index, s, the signed lateral offset (+: right of the driving
 * direction) and distance. `hint` (an index) searches only near it (±`win` points) — for following a kart. At the
 * crossing both diagonals are near: `y` (height above the ground) picks the bridge's or the one under it. */
export function nearestOnTrack(u: number, v: number, hint = -1, win = 60, y?: number) {
  const n = TRACK.length;
  let best = -1, bd = Infinity;
  const test = (i: number) => {
    const p = TRACK[i]!;
    let d = (p.u - u) ** 2 + (p.v - v) ** 2;
    if (y !== undefined) d += ((p.h - y) * 3) ** 2;
    if (d < bd) { bd = d; best = i; }
  };
  if (hint >= 0) for (let k = -win; k <= win; k++) test(((hint + k) % n + n) % n);
  else for (let i = 0; i < n; i++) test(i);
  const p = TRACK[best]!, du = u - p.u, dv = v - p.v;
  // Right of the driving direction (tu, tv) in the club frame (v south): (−tv, tu).
  return { i: best, s: p.s, lat: du * -p.tv + dv * p.tu, d: Math.hypot(du, dv), p };
}

// ─── The ground: the bridge and its ramps ─────────────────────────────────────────────────────────────────────────
const RAMPED = TRACK.filter((p) => p.h > 0.005);
/** Where the bridge and its ramps are (club frame), with room for the deck's width: a quick test before the search.
 * (Worked out from the ramps themselves — a fixed box once cut off the foot of a ramp, leaving a hole.) */
const RAMP_BOX = (() => {
  const pad = BARRIER.off + BARRIER.t / 2 + 1;
  return { u0: Math.min(...RAMPED.map((p) => p.u)) - pad, u1: Math.max(...RAMPED.map((p) => p.u)) + pad, v0: Math.min(...RAMPED.map((p) => p.v)) - pad, v1: Math.max(...RAMPED.map((p) => p.v)) + pad };
})();
/** The bridge's deck (or ramp) height above the club's ground under club (u, v), or null off it. On the open span
 * (over D2) it only counts as ground for someone above it (`y`, height above the club's ground). */
export function bridgeHeight(u: number, v: number, y?: number): number | null {
  if (u < RAMP_BOX.u0 || u > RAMP_BOX.u1 || v < RAMP_BOX.v0 || v > RAMP_BOX.v1) return null;
  let best: TrackPoint | null = null, bd = Infinity;
  for (const p of RAMPED) { const d = (p.u - u) ** 2 + (p.v - v) ** 2; if (d < bd) { bd = d; best = p; } }
  if (!best || bd > (TRACK_W / 2 + BARRIER.off - TRACK_W / 2 + BARRIER.t / 2) ** 2) return null;
  const lat = Math.abs((u - best.u) * -best.tv + (v - best.v) * best.tu);
  if (lat > BARRIER.off + BARRIER.t / 2) return null;
  const open = Math.abs(best.s - CROSS_S[0]) < BRIDGE.span;
  if (open && (y === undefined || y < best.h - 0.9)) return null;
  return best.h;
}
/** The club's ground under world (x, z) for someone at height y (world): the bridge's deck when above it, the
 * ramps' tops, else its level ground; null off the club. */
export function clubGround(x: number, z: number, y?: number): number | null {
  if (!inKartClub(x, z)) return null;
  const [u, v] = toClub(x, z);
  const h = bridgeHeight(u, v, y === undefined ? undefined : y - KART_CLUB.base);
  return KART_CLUB.base + (h ?? 0);
}

/** Keeps someone on foot (radius r, feet y above the club's ground) off the track: if they're on its surface between
 * its barriers (at their level — the bridge's deck from above, the road under it from below), the way and distance
 * (club frame) to the nearer edge, just past its barrier; else null. Nobody walks, or jumps, onto the track. */
export function offTrack(u: number, v: number, y: number, r: number): [number, number] | null {
  let best: TrackPoint | null = null, bd = Infinity;
  for (let i = 0; i < TRACK.length; i += 2) {
    const p = TRACK[i]!;
    if (y < p.h - 0.9 || y > p.h + 2.2) continue;
    const d = (p.u - u) ** 2 + (p.v - v) ** 2;
    if (d < bd) { bd = d; best = p; }
  }
  const lim = BARRIER.off + BARRIER.t / 2 + r;
  if (!best || bd > (lim + 1.2) ** 2) return null;
  const lat = (u - best.u) * -best.tv + (v - best.v) * best.tu;
  if (Math.abs(lat) >= lim) return null;
  const want = (lat >= 0 ? 1 : -1) * lim - lat;
  return [-best.tv * want, best.tu * want];
}

/** A kart (W × L, turned `yaw` as three's — forward (sin, cos) —, its middle at club (u, v), y above the club's
 * ground) against the barriers: if it's
 * into one — from the track's side or from outside — how far to move it (du, dv) to just clear it, and the barrier's
 * outward normal (nu, nv: away from the barrier, toward where the kart belongs) and its direction along the track
 * (tu, tv). null when clear (or in the pit lane's gap). */
export function barrierSlide(u: number, v: number, y: number, yaw: number, W: number, L: number, closed = false) {
  const q = nearestOnTrack(u, v, -1, 60, y);
  const p = q.p;
  // (How far it reaches across the track: its half width straight along it, its half length turned square to it.)
  const along = Math.sin(yaw) * p.tu + Math.cos(yaw) * p.tv, half = W / 2 * Math.abs(along) + L / 2 * Math.sqrt(Math.max(0, 1 - along * along)) + 0.05;
  if (y < p.h - 0.9 || y > p.h + 1.5) return null;
  const side = q.lat >= 0 ? 1 : -1, a = Math.abs(q.lat);
  const inner = BARRIER.off - BARRIER.t / 2 - half, outer = BARRIER.off + BARRIER.t / 2 + half;
  // (`closed`: a race is on and this kart isn't in it — the whole track, barriers and all, keeps it out, the pit
  // lane's gap too.)
  if (a >= outer || !closed && a <= inner) return null;
  // (The pit lane's gap in the south barrier of the main straight.)
  const bu = p.u - p.tv * side * BARRIER.off, bv = p.v + p.tu * side * BARRIER.off;
  if (!closed && bv > 16 && bu > PIT_GAP.u0 - 0.5 && bu < PIT_GAP.u1 + 0.5) return null;
  // Right of the track is (−tv, tu): inside the track the normal points back toward the middle, outside away from it.
  const into = !closed && a < BARRIER.off;
  const want = into ? inner : outer, push = (want - a) * side, n = into ? -side : side;
  return { du: -p.tv * push, dv: p.tu * push, nu: -p.tv * n, nv: p.tu * n, tu: p.tu, tv: p.tv };
}

// ─── What stands on the grounds ───────────────────────────────────────────────────────────────────────────────
export type Rect = { u0: number; u1: number; v0: number; v1: number };
/** A solid upright box (club frame): its middle, half sizes along u and v, turned `yaw` (about the up axis, from u
 * toward −v as three's yaw), from y0 to y1 above the club's ground. */
export type ClubBox = { u: number; v: number; hu: number; hv: number; yaw: number; y0: number; y1: number; kind: string };
/** The barriers as short straight pieces along both edges (and up the ramps, on the bridge). Gaps: the way in from the pit lane (10 m wide, so people walk and drive onto the track whenever no race is on). */
export const PIT_GAP = { u0: -28, u1: -18 } as const;
function barriers(): ClubBox[] {
  const out: ClubBox[] = [], n = TRACK.length, every = 4; // (a piece every 2 m)
  for (const side of [-1, 1]) {
    for (let i = 0; i < n; i += every) {
      const a = TRACK[i]!, b = TRACK[(i + every) % n]!;
      const ua = a.u - a.tv * side * BARRIER.off, va = a.v + a.tu * side * BARRIER.off;
      const ub = b.u - b.tv * side * BARRIER.off, vb = b.v + b.tu * side * BARRIER.off;
      const um = (ua + ub) / 2, vm = (va + vb) / 2, len = Math.hypot(ub - ua, vb - va);
      // (Nothing where the pit lane joins the main straight, on its south side.)
      if (vm > 16 && um > PIT_GAP.u0 && um < PIT_GAP.u1) continue;
      const h = (a.h + b.h) / 2;
      out.push({ u: um, v: vm, hu: len / 2 + 0.06, hv: BARRIER.t / 2, yaw: Math.atan2(-(vb - va), ub - ua), y0: h > 0.05 ? h - 0.3 : 0, y1: h + BARRIER.h, kind: "barrier" });
    }
  }
  // (The ground-level barriers of the two diagonals cross under the bridge: a ground barrier piece inside the other
  // diagonal's lanes there would block them — those belong to the deck and stand on it, so they're fine; a ground
  // piece of D2 never reaches D1's deck.)
  return out;
}
export const BARRIERS = barriers();

/** The grandstand behind the main straight: 10 seats a row, 5 rows rising toward the back (each row deep enough to
 * walk along in front of its seats), and big steps on its west side (two a row, each half a row high: walked straight
 * up, STAND_STEP_UP, no stair climbing). */
export const STAND = { u0: -11.4, u1: -4.8, v0: 21.4, rows: 5, seats: 10, rowD: 1.4, rowH: 0.6, seatW: 0.66, stairW: 1.25 } as const;
export const STAND_STEPS = 2, STAND_TREAD = STAND.rowD / STAND_STEPS, STAND_RISER = STAND.rowH / STAND_STEPS;
/** How high a walker steps up on the grandstand's big steps (each half a row: 0.3 m) — more than a kerb. */
export const STAND_STEP_UP = STAND_RISER + 0.04;
/** A seat: its middle (club frame), the row's floor under it (y), the spot in front to sit down from (av). Seats face
 * the track (−v). */
export const SEAT_AT = 1.05, SEAT_FRONT = 0.84;
export const standSeats = () => {
  const out: { u: number; v: number; y: number; av: number; row: number; seat: number }[] = [];
  for (let r = 0; r < STAND.rows; r++) for (let k = 0; k < STAND.seats; k++) {
    const v0 = STAND.v0 + r * STAND.rowD;
    out.push({ u: STAND.u0 + (k + 0.5) * STAND.seatW, v: v0 + SEAT_AT, y: (r + 1) * STAND.rowH, av: v0 + 0.42, row: r, seat: k });
  }
  return out;
};
/** The stairs' step under v (0 before them, STAND.rows × STAND_STEPS at the top): its height. The stairs start half a
 * row (a tread) in front of the stand, so the step beside each row's walkway (the front half of the row, in front of
 * its seats) is level with it — you walk straight off the stairs along the row. `ramp`: the slope through the treads'
 * middles instead (where a climbing body is carried). */
export const STAIRS_V0 = STAND.v0 - STAND_TREAD;
export function standStep(v: number, ramp = false) {
  const n = STAND.rows * STAND_STEPS, along = v - STAND.v0;
  if (ramp) return Math.max(0, Math.min(n, (along + 1.5 * STAND_TREAD) / STAND_TREAD)) * STAND_RISER;
  if (along < -STAND_TREAD) return 0;
  return Math.min(n, Math.floor(along / STAND_TREAD) + 2) * STAND_RISER;
}
/** The stairs as boxes (club frame): each tread's v range and height (the last, beside the top row's seats, as high
 * as the top step). */
export const standStairBoxes = () => Array.from({ length: STAND.rows * STAND_STEPS + 1 }, (_, k) => ({ v0: STAIRS_V0 + k * STAND_TREAD, v1: STAIRS_V0 + (k + 1) * STAND_TREAD, h: Math.min(k + 1, STAND.rows * STAND_STEPS) * STAND_RISER }));
/** On the grandstand's stairs (club frame). */
export const onStandStairs = (u: number, v: number) => u >= STAND.u0 - STAND.stairW && u < STAND.u0 && v >= STAIRS_V0 - 0.3 && v <= STAND.v0 + STAND.rows * STAND.rowD;
/** The top of the grandstand's step under club (u, v) (people walk up its stairs and along its rows), or null. */
export function standHeight(u: number, v: number): number | null {
  const sx0 = STAND.u0 - STAND.stairW;
  if (u < sx0 || u > STAND.u1 || v > STAND.v0 + STAND.rows * STAND.rowD) return null;
  if (u < STAND.u0) return v < STAIRS_V0 ? null : standStep(v);
  if (v < STAND.v0) return null;
  return (Math.min(STAND.rows - 1, Math.floor((v - STAND.v0) / STAND.rowD)) + 1) * STAND.rowH;
}
/** The starter's platform beside the start line, outside the track (a ladder up its south side). */
export const PLATFORM = { u: -15.4, v: 21.2, half: 0.8, h: 2.6 } as const;
/** The cabins: the ticket office by the entrance, the paint shop by its bay. Each is a small room (four walls, a roof)
 * with a service window facing west and a counter under it outside (the spot to stand at), and a back door on its east
 * side the worker comes and goes by. CABIN_WALL thick walls; the window's opening. */
export const CABIN_WALL = 0.14, CABIN_WIN = { half: 1.2, y0: 1.05, y1: 2.15 } as const, COUNTER = { d: 0.42, half: 1.3, h: 1.05 } as const;
export const CABINS = {
  tickets: { u0: 4.6, u1: 9.6, v0: 29.8, v1: 35.2, h: 3.0, service: { u: 3.6, v: 32.5 }, door: { u: 9.6, v: 34.1 }, staff: { u: 5.45, v: 32.5 } },
  paint: { u0: 33.2, u1: 38.6, v0: 29.8, v1: 35.2, h: 3.0, service: { u: 32.2, v: 32.5 }, door: { u: 38.6, v: 34.1 }, staff: { u: 34.05, v: 32.5 } },
} as const;
export type CabinKind = keyof typeof CABINS;
/** The paint bay (under a canopy): a kart standing in it can be painted. */
export const PAINT_BAY: Rect = { u0: 19.5, u1: 28.5, v0: 28.6, v1: 38.6 };
/** The kart parking: ten bays in a row, karts nose north toward the track. */
export const PARKING = { u0: -37.2, bayW: 2.6, v0: 34.4, v1: 38.6, count: 10 } as const;
/** The kart parking's sign: behind the bays (between them and the fence), facing the lot — never in a kart's way. */
export const PARK_SIGN = { u: PARKING.u0 + PARKING.count * PARKING.bayW / 2, v: PARKING.v1 + 0.9 } as const;
export const parkingBay = (k: number) => ({ u: PARKING.u0 + (k + 0.5) * PARKING.bayW, v: (PARKING.v0 + PARKING.v1) / 2 - 0.2, yaw: Math.PI / 2 });
/** The club's own karts in the parking (the other bays are free for members' karts). */
export const CLUB_KARTS = [{ bay: 0, color: 1, number: 7 }, { bay: 1, color: 0, number: 12 }, { bay: 2, color: 2, number: 23 }, { bay: 4, color: 3, number: 31 }, { bay: 5, color: 4, number: 44 }, { bay: 7, color: 5, number: 58 }];
export const freeBays = (taken: number[]) => Array.from({ length: PARKING.count }, (_, k) => k).filter((k) => !CLUB_KARTS.some((c) => c.bay === k) && !taken.includes(k));
/** The light poles round the track (club frame) and the way each head faces (toward the track). */
export const LIGHT_POLES = [[-39.4, -39.4], [0, -39.6], [39.4, -39.4], [39.6, -6], [39.4, 24], [-39.6, 24], [-39.6, -6], [12, 22.5]].map(([u, v]) => ({ u: u!, v: v!, h: 10, face: Math.atan2(-u!, -v!) }));
/** The main entrance's sign over the gap, and the driveway out to the street (a kerb ramp). */
export const ENTRANCE = { u: 0, v: KART_CLUB.fence, postH: 5.6 } as const;
/** The driveway: from the gate out to the kerb it slopes gently down to the road (asphalt, level with the road at the
 * kerb — no step). */
export const kartRamp = (): CurbRamp => {
  const z0 = KART_CLUB.cz + KART_CLUB.fence, z1 = KART_CLUB.cz + KART_CLUB.half;
  return { x0: KART_CLUB.cx - KART_CLUB.gate, x1: KART_CLUB.cx + KART_CLUB.gate, z0, z1, top: z0, foot: z1, axis: "z" };
};
/** The paved ways (asphalt, club frame): the pit lane from the parking up to the main straight (under the track's
 * edge, so no grass shows between them), the kart parking, a lane joining the parking, the main entrance and the paint
 * bay, and the entrance up to the gate. One surface (same height, world-space texture), so nothing shows where they
 * meet. */
export const PAVED: Rect[] = [
  { u0: -28, u1: -18, v0: 17.6, v1: 34.6 },
  { u0: -37.2, u1: -11.2, v0: 32.15, v1: 38.85 },
  { u0: -11.4, u1: 19.7, v0: 35.5, v1: 39.5 },
  { u0: -3.2, u1: 3.2, v0: 29, v1: 40.8 },
];

/** Every solid upright box on the grounds (club frame): barriers, the cabins, the grandstand's back and sides, the
 * platform's legs, the bridge's piers, the canopy's and the light poles' posts, the entrance posts and the fence. */
export function clubSolids(): ClubBox[] {
  const box = (u0: number, u1: number, v0: number, v1: number, y1: number, kind: string, y0 = 0): ClubBox => ({ u: (u0 + u1) / 2, v: (v0 + v1) / 2, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2, yaw: 0, y0, y1, kind });
  const out: ClubBox[] = [...BARRIERS];
  // The cabins (their whole footprint: nobody climbs in through the window) and the counter under each window.
  for (const c of Object.values(CABINS)) {
    out.push(box(c.u0, c.u1, c.v0, c.v1, c.h, "cabin"));
    const m = (c.v0 + c.v1) / 2;
    out.push(box(c.u0 - COUNTER.d, c.u0, m - COUNTER.half, m + COUNTER.half, COUNTER.h, "counter"));
  }
  // The grandstand: its back wall, its east side, the stairs' west wall; each row's front (only someone level with a
  // row walks onto it — from the stairs' step at its height) and each row's seats (walked past in front of them).
  const sv1 = STAND.v0 + STAND.rows * STAND.rowD, top = STAND.rows * STAND.rowH;
  out.push(box(STAND.u0 - STAND.stairW, STAND.u1, sv1, sv1 + 0.25, top + 1.1, "stand"));
  out.push(box(STAND.u1, STAND.u1 + 0.2, STAND.v0, sv1, top + 1.0, "stand"));
  out.push(box(STAND.u0 - STAND.stairW - 0.12, STAND.u0 - STAND.stairW, STAIRS_V0, sv1, top + 1.0, "stand"));
  for (let r = 0; r < STAND.rows; r++) {
    const v0 = STAND.v0 + r * STAND.rowD, y = (r + 1) * STAND.rowH;
    out.push(box(STAND.u0, STAND.u1, v0, v0 + STAND.rowD, y, "standrow"));
    out.push(box(STAND.u0 + 0.05, STAND.u1 - 0.05, v0 + SEAT_FRONT, v0 + STAND.rowD, y + 0.95, "seats", y));
  }
  // The starter's platform (its whole footprint, up to its railing) and the ladder up its south side.
  // Only its four legs reach the ground (walked under, between them); the deck and its railing from its underside up.
  for (const a of [-1, 1]) for (const b of [-1, 1]) { const lu = PLATFORM.u + a * (PLATFORM.half - 0.08), lv = PLATFORM.v + b * (PLATFORM.half - 0.08); out.push(box(lu - 0.06, lu + 0.06, lv - 0.06, lv + 0.06, PLATFORM.h, "platform")); }
  out.push(box(PLATFORM.u - PLATFORM.half, PLATFORM.u + PLATFORM.half, PLATFORM.v - PLATFORM.half, PLATFORM.v + PLATFORM.half, PLATFORM.h + 1.1, "platform", PLATFORM.h - 0.1));
  out.push(box(PLATFORM.u - 0.34, PLATFORM.u + 0.34, PLATFORM.v + PLATFORM.half, PLATFORM.v + PLATFORM.half + 0.16, PLATFORM.h + 1.0, "ladder"));
  // The bunting's pole by the grandstand's east end (KartClub BUNT_POLE).
  out.push(box(-4.3 - 0.07, -4.3 + 0.07, 20.45 - 0.07, 20.45 + 0.07, 3.75, "pole"));
  // The paint bay's canopy posts, the light poles, the entrance's posts.
  for (const u of [PAINT_BAY.u0, PAINT_BAY.u1]) for (const v of [PAINT_BAY.v0, PAINT_BAY.v1]) out.push(box(u - 0.1, u + 0.1, v - 0.1, v + 0.1, 3.4, "canopy"));
  for (const l of LIGHT_POLES) out.push(box(l.u - 0.18, l.u + 0.18, l.v - 0.18, l.v + 0.18, l.h, "pole"));
  // The kart parking's sign: its two posts and the board between them (walked under).
  const pu = PARK_SIGN.u, pv = PARK_SIGN.v;
  for (const dx of [-1.4, 1.4]) out.push(box(pu + dx - 0.07, pu + dx + 0.07, pv - 0.07, pv + 0.07, 2.8, "pole"));
  out.push(box(pu - 1.5, pu + 1.5, pv - 0.05, pv + 0.06, 2.8, "sign", 2.2));
  for (const s of [-1, 1]) out.push(box(s * (KART_CLUB.gate + 0.4) - 0.3, s * (KART_CLUB.gate + 0.4) + 0.3, ENTRANCE.v - 0.3, ENTRANCE.v + 0.3, ENTRANCE.postH, "post"));
  // The perimeter fence (with the entrance gap on the south side).
  const F = KART_CLUB.fence, t = 0.08, g = KART_CLUB.gate;
  out.push(box(-F, F, -F - t, -F + t, 3.2, "fence"), box(-F - t, -F + t, -F, F, 3.2, "fence"), box(F - t, F + t, -F, F, 3.2, "fence"));
  out.push(box(-F, -g, F - t, F + t, 3.2, "fence"), box(g, F, F - t, F + t, 3.2, "fence"));
  return out;
}
export const CLUB_SOLIDS = clubSolids();

/** The solid boxes in world space (centre, half sizes, three's yaw) with their height range in the world. */
export const clubSolidsWorld = () => CLUB_SOLIDS.map((b) => ({ x: b.u + KART_CLUB.cx, z: b.v + KART_CLUB.cz, hx: b.hu, hz: b.hv, yaw: b.yaw, y0: KART_CLUB.base + b.y0, y1: KART_CLUB.base + b.y1, kind: b.kind }));

// ─── The day: opening hours and the races ─────────────────────────────────────────────────────────────────────────
/** Three races a day: morning, afternoon, evening (clock hours). */
export const RACE_HOURS = [10, 15, 20] as const;
export const RACE_NAMES = ["Morning race", "Afternoon race", "Evening race"] as const;
export const kartOpen = (hours: number) => hours >= KART_CLUB.opens && hours < KART_CLUB.closes;
/** Prices (dollars): a ticket to watch, a week's membership, a kart of your own, repainting it, one race without a
 * membership. */
export const KART_PRICES = { ticket: 3, membership: 25, kart: 3000, paint: 12, race: 15 } as const;
export const PRIZES = [80, 60, 40] as const;
/** The grid: 3 rows of 3 behind the start line, slot 0 on pole (front row, left), slot 8 last (back row, right). */
export const GRID_ROW = 3.6, GRID_COL = 2.7;
export function gridSpot(slot: number) {
  const row = Math.floor(slot / 3), col = slot % 3;
  const p = pointAt(START_S - 2.2 - row * GRID_ROW);
  const lat = (col - 1) * GRID_COL;
  return { u: p.u - p.tv * lat, v: p.v + p.tu * lat, yaw: Math.atan2(-p.tv, p.tu), s: p.s };
}

// The ground: the club's square is at sidewalk height everywhere (over the streets it took), the ramps up to the
// bridge rise from it (the open span only counts as ground from above: clubGround, through garageGround), and the
// grandstand's steps; a kerb ramp takes the driveway out of the entrance down to the street.
addFloorDip((x, z) => {
  if (!inKartClub(x, z)) return null;
  const [u, v] = toClub(x, z);
  if (v > KART_CLUB.fence && Math.abs(u) < KART_CLUB.gate) return null; // (the driveway's ramp down to the road)
  return KART_CLUB.base + (bridgeHeight(u, v) ?? standHeight(u, v) ?? 0);
});
addCurbRamp(kartRamp());
addDriveClear({ x0: KART_CLUB.cx - KART_CLUB.gate - 1, x1: KART_CLUB.cx + KART_CLUB.gate + 1, z0: KART_CLUB.cz + KART_CLUB.fence - 1, z1: KART_CLUB.cz + KART_CLUB.half + 0.5 });
