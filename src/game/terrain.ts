// The land outside the city (pure, no WebGL): rolling hills that start a little way out, mountains with snow on
// the horizon (with passes where the country roads go through), one wide river on the +x side, and the country
// roads lying smooth on it. Everything comes from the world's seed, so a place is the same every time it is
// visited — nothing has to be stored — until the world (its seed) is replaced.
//
// The river: RIVER_OFF (about one city) past the city's +x edge, RIVER_W wide, crossing the +x country road at a
// right angle under a bridge, and curving away from the city to either side (always the same way, toward +x), so it
// never meets another road. Its water is at WATER_Y; its bed deepens irregularly to about RIVER_DEPTH in the middle.

import * as THREE from "three";
import { CIRCUIT, PAD_BLEND, ACCESS, ACCESS_X, setCircuitBase, RIDGEWAY_SITE, VALLEY_SITE, siteDist } from "./circuit";
import { DIRT_HALF, DIRT_STEP, dirtNear, dirtPath } from "./dirtRoad";
import { BRIDGE_PAST, BRIDGE_X, MAIN_ROAD_CENTER, MAIN_ROAD_WIDTH, RIVER_OFF, RIVER_W, WORLD_HALF, addTreeClear, outsideChanged, setOutsideHeight, wildernessCenter, type SolidBox } from "./config";
export { RIVER_W, RIVER_OFF, BRIDGE_PAST };

/** The water's surface, and how deep the river gets in the middle (about four people). */
export const WATER_Y = -4, RIVER_DEPTH = 7.2;
/** The bridge: its deck's height over the water. */
export const BRIDGE_CLEAR = 13;
/** Above this the land is white (snow); trees' leaves start whitening SNOW_START below it. */
export const SNOW_LINE = 260, SNOW_START = 120;

let SEED = 1;
let roadCache = new Map<string, Float32Array>();
/** The world's seed (set when a game starts; terrain is the same for the same seed). */
export function setTerrainSeed(seed: number) { if (seed !== SEED) { SEED = seed; roadCache = new Map(); gridCache = new Map(); rockCache = new Map(); dirtTab = null; outsideChanged(); } }
export function terrainSeed() { return SEED; }

// ---- noise ----
function hash(ix: number, iz: number, s: number) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x: number, z: number, s: number) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz, s), b = hash(ix + 1, iz, s), c = hash(ix, iz + 1, s), d = hash(ix + 1, iz + 1, s);
  return (a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz) * 2 - 1;
}
function fbm(x: number, z: number, s: number, oct = 4) {
  let a = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { a += vnoise(x * f, z * f, s + i * 31) * amp; amp *= 0.5; f *= 2.03; }
  return a;
}
function ridged(x: number, z: number, s: number) {
  let a = 0, amp = 0.55, f = 1, w = 1;
  for (let i = 0; i < 5; i++) { const n = 1 - Math.abs(vnoise(x * f, z * f, s + i * 17)); const v = n * n * w; a += v * amp; w = Math.min(1, v * 1.6); amp *= 0.5; f *= 2.1; }
  return a;
}
const sstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How far outside the city square a point is (0 inside). */
export const outside = (x: number, z: number) => Math.max(0, Math.max(Math.abs(x), Math.abs(z)) - WORLD_HALF);

// ---- the river ----
/** Where the +x country road crosses the river (its z there): the road is held straight across it. */
export const bridgeZ = () => MAIN_ROAD_CENTER;
/** The river's middle line: x for a given z. It runs straight north–south (square to the +x country road, which crosses
 * it on the bridge) for ever, wandering from side to side in irregular meanders that fade in away from the bridge. */
export function riverX(z: number) {
  const dz = z - bridgeZ(), far = sstep(250, 900, Math.abs(dz));
  const s = SEED % 997;
  return WORLD_HALF + RIVER_OFF + RIVER_W / 2 + far * (85 * Math.sin(dz / 610 + s) + 45 * Math.sin(dz / 233 + s * 2.3) + 22 * Math.sin(dz / 97 + s * 4.1));
}
/** How fast the river's line moves sideways along z (dx/dz). */
export function riverSlope(z: number) { return (riverX(z + 2) - riverX(z - 2)) / 4; }
/** Signed distance across the river from its middle (+ toward +x), measured square to the line (good enough: it
 * bends slowly). */
export function riverOffset(x: number, z: number) {
  const slope = riverSlope(z);
  return (x - riverX(z)) / Math.sqrt(1 + slope * slope);
}
/** Depth of the bed under the water at offset `o` from the middle (0 at the banks), irregular, deepest near the middle. */
export function riverDepth(o: number, x: number, z: number) {
  const s = Math.abs(o) / (RIVER_W / 2);
  if (s >= 1) return 0;
  const shape = Math.pow(1 - s * s, 0.7), n = fbm(x / 60, z / 60, SEED + 900, 3), shift = fbm(z / 400, 0, SEED + 77, 2) * 0.35;
  const s2 = Math.min(1, Math.abs(o / (RIVER_W / 2) - shift));
  return RIVER_DEPTH * Math.max(0.05, (0.55 * shape + 0.45 * Math.pow(1 - s2 * s2, 1.4)) * (0.85 + 0.3 * n));
}

// ---- the country roads ----
type RoadKey = "x+" | "x-" | "z+" | "z-";
const STEP = 4, ROAD_REACH = 40000;
/** Height of the natural land (hills, mountains, the river's valley), without the roads' cuts and fills. */
export function naturalHeight(x: number, z: number) {
  const d = outside(x, z);
  if (d <= 0) return 0;
  const hills = sstep(40, 420, d) * (fbm(x / 420, z / 420, SEED + 1, 4) * 26 + fbm(x / 95, z / 95, SEED + 2, 3) * 3.5 + 6);
  // Mountains: a ring far out, with a valley along each country road (passes) and along the river.
  const roadD = distToRoadLine(x, z);
  // (The river runs north–south through the ring for ever: it gets its own pass, mountains rising only well back
  // from its banks.)
  const riverD = Math.max(0, Math.abs(riverOffset(x, z)) - RIVER_W / 2);
  // (The circuits' pads sit in level valleys of their own, and the dirt road to Valleystop runs through a narrow pass.)
  const dn = dirtNear(SEED, x, z), dd = dn.d;
  const pads = sstep(140, 650, siteDist(RIDGEWAY_SITE, x, z)) * sstep(140, 650, siteDist(VALLEY_SITE, x, z));
  const mtn = sstep(1500, 2800, d) * sstep(70, 650, roadD) * sstep(150, 900, riverD) * pads * sstep(DIRT_HALF + 14, 300, dd) * (ridged(x / 1100, z / 1100, SEED + 5) * 720 + fbm(x / 260, z / 260, SEED + 6, 3) * 60);
  // Valleystop is walled in: a ring of high ridges round its valley and steep walls along both sides of its road
  // (past where it leaves the country road), so it can't be seen from any main road.
  let wall = 0;
  if (dd < 1600) {
    const vd = siteDist(VALLEY_SITE, x, z), keepRiver = sstep(60, 420, riverD), rough = 0.75 + 0.35 * fbm(x / 180, z / 180, SEED + 41, 3);
    const ring = sstep(200, 520, vd) * sstep(1400, 900, vd) * sstep(DIRT_HALF + 14, 260, dd);
    const along = sstep(120, 520, dn.s), sides = sstep(DIRT_HALF + 26, 230, dd) * sstep(950, 560, dd) * along * sstep(120, 480, roadD);
    wall = Math.max(ring * 215, sides * 165) * rough * keepRiver;
  }
  let h = hills + Math.max(0, mtn, wall);
  // The river's valley: the land comes down to its banks (wider valley where the land is higher), and the bed
  // goes down from the bank's edge smoothly (no step at the waterline) to its irregular depth.
  const o = riverOffset(x, z), a = Math.abs(o) - RIVER_W / 2;
  if (a < 400) {
    const reach = 60 + Math.min(320, Math.max(0, h) * 1.4);
    const bank = WATER_Y + 0.6;
    if (a >= 0) h = h + (bank - h) * sstep(reach, 0, a);
    else h = bank - (0.6 + riverDepth(o, x, z)) * sstep(0, 30, -a);
  }
  return h;
}
/** How far a point is from the nearest country road's line (only meaningful outside the city). */
function distToRoadLine(x: number, z: number) {
  let best = Infinity;
  if (Math.abs(x) > WORLD_HALF - 50) best = Math.min(best, Math.abs(z - roadCenter("x", x)));
  if (Math.abs(z) > WORLD_HALF - 50) best = Math.min(best, Math.abs(x - roadCenter("z", z)));
  return best;
}
/** The country road's middle (across the axis) at `t` along it (config's wildernessCenter: straight over the river). */
export const roadCenter = (axis: "x" | "z", t: number) => wildernessCenter(axis, t, SEED);
function roadTable(key: RoadKey) {
  let tab = roadCache.get(key);
  if (tab) return tab;
  const axis = key[0] as "x" | "z", sign = key[1] === "+" ? 1 : -1, n = Math.ceil(ROAD_REACH / STEP) + 1;
  const raw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = sign * (WORLD_HALF + i * STEP), c = roadCenter(axis, t);
    raw[i] = axis === "x" ? naturalHeight(t, c) : naturalHeight(c, t);
  }
  // Smoothed (a long moving average twice), never below the water's bridge clearance over the river.
  tab = new Float32Array(n);
  const R = 40;
  const avg = (src: Float32Array, dst: Float32Array) => { let sum = 0; const w = (i: number) => src[Math.max(0, Math.min(n - 1, i))]!; for (let i = -R; i <= R; i++) sum += w(i); for (let i = 0; i < n; i++) { dst[i] = sum / (2 * R + 1); sum += w(i + R + 1) - w(i - R); } };
  const tmp = new Float32Array(n); avg(raw, tmp); avg(tmp, tab);
  // Level with the city at its edge, easing in.
  for (let i = 0; i < n; i++) tab[i] = tab[i]! * sstep(0, 160, i * STEP);
  if (key === "x+") {
    // Over the river and its approaches the road is a level bridge deck.
    const rx = BRIDGE_X, deck = WATER_Y + BRIDGE_CLEAR, half = RIVER_W / 2 + BRIDGE_PAST;
    for (let i = 0; i < n; i++) {
      const t = WORLD_HALF + i * STEP, a = Math.abs(t - rx);
      const k = sstep(half + 420, half, a);
      tab[i] = tab[i]! + (deck - tab[i]!) * k;
    }
  }
  roadCache.set(key, tab);
  return tab;
}
/** The road surface's height at `t` along a country road (0 in the city). */
export function roadHeight(axis: "x" | "z", t: number) {
  const beyond = Math.abs(t) - WORLD_HALF;
  if (beyond <= 0) return 0;
  const tab = roadTable(`${axis}${t > 0 ? "+" : "-"}` as RoadKey), f = beyond / STEP, i = Math.floor(f);
  if (i >= tab.length - 1) return tab[tab.length - 1]!;
  return tab[i]! + (tab[i + 1]! - tab[i]!) * (f - i);
}
/** On the bridge (over the river or its approaches): the deck, not the land, is underfoot. */
export function onBridge(x: number, z: number, margin = 0) {
  if (x < WORLD_HALF + RIVER_OFF - BRIDGE_PAST - 40) return false;
  return Math.abs(x - BRIDGE_X) < RIVER_W / 2 + BRIDGE_PAST && Math.abs(z - bridgeZ()) < BRIDGE_HALF + margin;
}
/** The bridge deck's half-width across the road (four lanes, a strip and the parapet each side; no sidewalks). */
export const BRIDGE_HALF = MAIN_ROAD_WIDTH / 2 + 1.1;
/** The parapet along each edge of the deck: a concrete kerb wall PARA_H tall and PARA_W thick at the deck's edge,
 * with a steel rail on posts over it (RAIL_TOP over the deck). Solid all along (Terrain's BridgePhysics, Player). */
export const PARA_W = 0.5, PARA_H = 0.55, RAIL_TOP = 1.25;
/** Each end of the bridge: a wing wall WING_L long, flared WING_FLARE out from the road, sloping down to the land. */
export const WING_L = 6, WING_FLARE = 0.22;
/** The bridge's towers: TOWER_DX either side of its middle, TOWER over the deck. */
export const TOWER_DX = 130, TOWER = 62;
/** The wing wall's top over the deck's end height, u metres out from the end (the drawn shape's quadratic). */
export function wingTop(u: number) {
  // (Bezier from (0, RAIL_TOP − 0.05) via (WING_L·0.45, 0.4) to (WING_L, 0.3), solved for t at this u.)
  const a = 0, b = WING_L * 0.45, c = WING_L, A = a - 2 * b + c, B = 2 * (b - a);
  const t = Math.abs(A) < 1e-9 ? u / B : (-B + Math.sqrt(Math.max(0, B * B + 4 * A * (u - a)))) / (2 * A);
  const y0 = RAIL_TOP - 0.05, y1 = 0.4, y2 = 0.3, k = Math.max(0, Math.min(1, t));
  return (1 - k) * (1 - k) * y0 + 2 * (1 - k) * k * y1 + k * k * y2 - 0.02;
}
/** How far under the deck's end height (`y`) a wing wall's foot goes: at least 1.2 m, and down past the land all along
 * it (with 0.4 m buried), so it never hangs over a dip in the ground showing a gap under it. */
export function wingFoot(ex: number, dir: number, s: number, y: number) {
  const zc = MAIN_ROAD_CENTER, z = zc + s * (BRIDGE_HALF - PARA_W / 2);
  const yaw = dir > 0 ? -s * WING_FLARE : Math.PI + s * WING_FLARE, c = Math.cos(yaw), sn = Math.sin(yaw);
  let low = Infinity;
  for (let u = 0; u <= WING_L + 0.01; u += 0.5) for (const w of [-0.3, 0, 0.3]) low = Math.min(low, landHeight(ex + c * u + sn * w, z - sn * u + c * w));
  return Math.max(1.2, y - low + 0.4);
}
/** Everything solid of the bridge as upright boxes: its footprint (`box`), bottom `y0` and top `y1`; `deck` pieces'
 * top is the road's height wherever you are on them; `stand`: its top can be stood on (else, like the parapet with
 * its rail, it's only a wall up to its top). The same list makes the bridge's physics colliders and keeps people on
 * foot (and swimming) out of the deck, parapets, pillars, wing walls, abutments, piers and towers. */
export type BridgeSolid = { box: SolidBox; y0: number; y1: number; stand: boolean; deck?: boolean };
let solidsCache: { seed: number; list: BridgeSolid[] } | null = null;
export function bridgeSolids(): BridgeSolid[] {
  if (solidsCache && solidsCache.seed === SEED) return solidsCache.list;
  const list: BridgeSolid[] = [];
  const half = RIVER_W / 2 + BRIDGE_PAST, x0 = BRIDGE_X - half, x1 = BRIDGE_X + half, zc = MAIN_ROAD_CENTER, W = BRIDGE_HALF, pz = W - PARA_W / 2;
  const deckY = (x: number) => roadHeight("x", x);
  const add = (x: number, z: number, hx: number, hz: number, y0: number, y1: number, stand = true, yaw = 0, deck = false) => list.push({ box: { x, z, hx, hz, yaw }, y0, y1, stand, ...(deck ? { deck } : {}) });
  for (let x = x0; x < x1 - 0.01; x += 10) {
    const w = Math.min(10, x1 - x), y = deckY(x + w / 2);
    add(x + w / 2, zc, w / 2 + 0.01, W, y - 1.42, y, true, 0, true);
    for (const s of [-1, 1]) add(x + w / 2, zc + s * pz, w / 2 + 0.01, PARA_W / 2, y - 1.42, y + RAIL_TOP, false);
  }
  for (const [ex, dir] of [[x0, -1], [x1, 1]] as const) {
    const y = deckY(ex);
    for (const s of [-1, 1]) {
      const z = zc + s * pz;
      add(ex - dir * 0.45, z, 0.525, 0.525, y - 1.42, y + RAIL_TOP + 0.25);
      const yaw = dir > 0 ? -s * WING_FLARE : Math.PI + s * WING_FLARE, c = Math.cos(yaw), sn = Math.sin(yaw);
      // (In 0.25 m pieces, each as tall as the curve over its middle, from the wall's foot: its real shape.)
      const n = 24, seg = WING_L / n, foot = wingFoot(ex, dir, s, y);
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) * seg, top = y + wingTop(u) + 0.01;
        add(ex + c * u, z - sn * u, seg / 2 + 0.01, PARA_W / 2, y - foot, top, true, yaw);
      }
    }
    add(ex - dir * 1.4, zc, 1.4, W + 0.6, y - 7, y - 1.42);
  }
  for (let x = x0 + 30; x < x1 - 20; x += 60) {
    if (Math.abs(x - BRIDGE_X) < 150) continue;
    const top = deckY(x) - 1.4, ground = Math.min(landHeight(x, zc - W + 3), landHeight(x, zc), landHeight(x, zc + W - 3)), bottom = Math.min(ground, WATER_Y) - 3;
    if (top - ground < 1.5) continue;
    for (const s of [-1, 1]) add(x, zc + s * (W - 3), 0.9, 0.9, bottom, top);
    add(x, zc, 1.2, W - 0.5, top - 1.2, top);
  }
  for (const tx of [BRIDGE_X - TOWER_DX, BRIDGE_X + TOWER_DX]) {
    const base = landHeight(tx, zc) - 3, y = deckY(tx), top = y + TOWER;
    for (const s of [-1, 1]) add(tx, zc + s * (W + 1.6), 1.3, 1.3, base, top);
    for (const by of [y - 2.2, y + TOWER * 0.55, top - 3]) add(tx, zc, 1.2, W + 1.6, by - 1, by + 1);
  }
  solidsCache = { seed: SEED, list };
  return list;
}
/** The bridge's solids near (x, z) (within `r` of their footprint's middle plus its reach). */
export function bridgeSolidsNear(x: number, z: number, r: number) {
  if (Math.abs(x - BRIDGE_X) > RIVER_W / 2 + BRIDGE_PAST + 20 || Math.abs(z - MAIN_ROAD_CENTER) > BRIDGE_HALF + 20) return [];
  return bridgeSolids().filter((s) => Math.abs(s.box.x - x) < s.box.hx + s.box.hz + r && Math.abs(s.box.z - z) < s.box.hx + s.box.hz + r);
}

/** Height of the land at (x, z) outside the city (never the bridge's deck): the natural land, cut and filled to lie
 * flat beside the country roads. Under the bridge the valley stays a valley, except at the bridge's two ends, where
 * an embankment comes down from under the deck (no cliff where the road leaves the land). */
export function landHeight(x: number, z: number) {
  if (outside(x, z) <= 0) return 0;
  let h = naturalHeight(x, z);
  // Beside a road the land meets it: flat across the road and its shoulders, blending out over 30 m.
  const fit = (d: number, rh: number) => { const k = sstep(MAIN_ROAD_WIDTH / 2 + 34, MAIN_ROAD_WIDTH / 2 + 4, d); h = h + (rh - h) * k; };
  // The racing circuit's pad (circuit.ts): levelled flat at the height of the country road where its access road
  // joins it, blending back to the natural land over PAD_BLEND; its access road runs level from the pad to the road.
  const pd = padDist(x, z);
  if (pd < PAD_BLEND) { const k = sstep(PAD_BLEND, 0, pd); h = h + (circuitBase() - h) * k; }
  const ax = Math.abs(x - ACCESS_X);
  if (ax < ACCESS.half + 24 && z > CIRCUIT.cz && z < roadCenter("x", ACCESS_X) + 4) h = h + (circuitBase() - h) * sstep(ACCESS.half + 24, ACCESS.half + 3, ax);
  // Valleystop's pad and its dirt road: level at the road's end height, the road lying on its own bumpy table.
  const vd = siteDist(VALLEY_SITE, x, z);
  if (vd < PAD_BLEND) h = h + (valleyBase() - h) * sstep(PAD_BLEND, 0, vd);
  const dn = dirtNear(SEED, x, z, 60);
  if (dn.d < DIRT_HALF + 26) {
    const k = sstep(DIRT_HALF + 26, DIRT_HALF + 2.5, dn.d);
    h = h + (dirtRoadHeight(dn.s) + dirtBumps(dn.s, dn.lat) * sstep(DIRT_HALF + 1.5, DIRT_HALF - 0.5, dn.d) - h) * k;
  }
  if (Math.abs(x) > WORLD_HALF) {
    const d = Math.abs(z - roadCenter("x", x));
    if (d < MAIN_ROAD_WIDTH / 2 + 34) {
      const rh = roadHeight("x", x), e = x > 0 ? RIVER_W / 2 + BRIDGE_PAST - Math.abs(x - BRIDGE_X) : -1;
      // (Under the bridge: an embankment from just under the deck at its ends, sloping down to the valley; never
      // up into the deck.)
      if (e > 0) fit(d, Math.min(rh - DECK_UNDER, Math.max(h, rh - DECK_UNDER - EMBANK * e)));
      else fit(d, rh);
    }
  }
  if (Math.abs(z) > WORLD_HALF) {
    const d = Math.abs(x - roadCenter("z", z));
    if (d < MAIN_ROAD_WIDTH / 2 + 34) fit(d, roadHeight("z", z));
  }
  return h;
}
/** How far (x, z) is outside the circuit's pad (0 on it). */
function padDist(x: number, z: number) {
  const dx = Math.max(0, Math.abs(x - CIRCUIT.cx) - CIRCUIT.hu), dz = Math.max(0, Math.abs(z - CIRCUIT.cz) - CIRCUIT.hv);
  return Math.hypot(dx, dz);
}
/** The circuit's pad height: the West country road's height where the access road meets it. */
export const circuitBase = () => roadHeight("x", ACCESS_X);
// ---- the dirt road to Valleystop ----
let dirtTab: Float32Array | null = null;
/** The dirt road's smoothed height every DIRT_STEP along it: the land's, averaged out, starting level with the country
 * road it leaves (and ending at Valleystop's pad, which takes its height from the road's end). */
function dirtTable() {
  if (dirtTab) return dirtTab;
  const P = dirtPath(SEED), n = P.x.length, raw = new Float32Array(n);
  for (let i = 0; i < n; i++) raw[i] = Math.max(WATER_Y + 3, naturalHeight(P.x[i]!, P.z[i]!));
  const tab = new Float32Array(n), tmp = new Float32Array(n), R = 22;
  const avg = (src: Float32Array, dst: Float32Array) => { for (let i = 0; i < n; i++) { let sum = 0, c = 0; for (let k = -R; k <= R; k++) { const j = i + k; if (j < 0 || j >= n) continue; sum += src[j]!; c++; } dst[i] = sum / c; } };
  avg(raw, tmp); avg(tmp, tab);
  const start = roadHeight("x", P.x[0]!);
  for (let i = 0; i < n; i++) tab[i] = start + (tab[i]! - start) * sstep(0, 90, i * DIRT_STEP);
  dirtTab = tab;
  return tab;
}
/** The dirt road's height `s` metres along it (smooth: its bumps are dirtBumps). */
export function dirtRoadHeight(s: number) {
  const t = dirtTable(), f = Math.max(0, s / DIRT_STEP), i = Math.floor(f);
  if (i >= t.length - 1) return t[t.length - 1]!;
  return t[i]! + (t[i + 1]! - t[i]!) * (f - i);
}
/** The dirt road's unevenness: humps, dips and ruts (none where it leaves the country road or comes onto Valleystop's level pad). */
export function dirtBumps(s: number, lat: number) {
  const rut = Math.exp(-(((Math.abs(lat) - 0.95) / 0.35) ** 2)) * -0.07;
  return (vnoise(s / 9, lat / 4, SEED + 61) * 0.2 + vnoise(s / 3.1, lat / 1.7, SEED + 62) * 0.07 + rut) * sstep(15, 60, s) * sstep(10, 55, dirtPath(SEED).length - s);
}
/** Valleystop's pad height: where its dirt road ends. */
export const valleyBase = () => dirtRoadHeight(1e9);
setCircuitBase(circuitBase, valleyBase);
// No tree grows on the dirt road or close enough for its crown to reach over it (rocks may lie on its shoulders).
addTreeClear((x, z) => x > WORLD_HALF + RIVER_OFF && dirtNear(SEED, x, z, 40).d < DIRT_HALF + 4);
/** How far under the deck's surface the land stays, and the embankment's slope (rise per metre) at the bridge's ends. */
export const DECK_UNDER = 1.6, EMBANK = 0.6;
/** Height of the ground at (x, z) outside the city: the land, or the bridge deck over the river. */
export function terrainHeight(x: number, z: number) {
  if (outside(x, z) <= 0) return 0;
  if (onBridge(x, z)) return roadHeight("x", x);
  return landHeight(x, z);
}

// ---- the land as drawn: a 4 m grid of triangles ----
/** The near land is drawn (and is solid in physics) as triangles on a GRID m grid, each square split along the same
 * diagonal; feet stand on exactly those triangles (landTri), so nobody floats over (or sinks into) the ground drawn. */
export const GRID = 4;
let gridCache = new Map<number, number>();
/** The land's height at grid point (ix, iz) (x = ix · GRID), kept once worked out. */
export function gridHeight(ix: number, iz: number) {
  const key = (ix + 60000) * 120001 + (iz + 60000);
  let h = gridCache.get(key);
  if (h === undefined) {
    if (gridCache.size > 400000) gridCache = new Map();
    h = landHeight(ix * GRID, iz * GRID);
    gridCache.set(key, h);
  }
  return h;
}
/** The drawn land's height at (x, z): the grid square's triangle (split from (i+1, j) to (i, j+1)). */
export function landTri(x: number, z: number) {
  const fx0 = x / GRID, fz0 = z / GRID, i = Math.floor(fx0), j = Math.floor(fz0), fx = fx0 - i, fz = fz0 - j;
  const b = gridHeight(i + 1, j), d = gridHeight(i, j + 1);
  if (fx + fz <= 1) { const a = gridHeight(i, j); return a + (b - a) * fx + (d - a) * fz; }
  const e = gridHeight(i + 1, j + 1);
  return e + (d - e) * (1 - fx) + (b - e) * (1 - fz);
}
/** The road's surface lies ROAD_TOP over the land under it (WorldRoads' ribbons). */
export const ROAD_TOP = 0.03;
function onCountryRoad(x: number, z: number) {
  if (Math.abs(x) > WORLD_HALF && Math.abs(z - roadCenter("x", x)) < MAIN_ROAD_WIDTH / 2) return true;
  return Math.abs(z) > WORLD_HALF && Math.abs(x - roadCenter("z", z)) < MAIN_ROAD_WIDTH / 2;
}
/** Is (x, z) in the river (under its surface)? And how deep is the water there. */
export function waterDepth(x: number, z: number) {
  if (x < WORLD_HALF + RIVER_OFF - 400) return 0;
  return Math.max(0, WATER_Y - naturalHeight(x, z));
}
/** How deep the water is at (x, z) for someone (or something) at height `y`: only in the river itself — land
 * elsewhere may lie lower than the river's surface (a valley far from it is dry). On the bridge's deck, none. */
export function waterAt(x: number, z: number, y?: number) {
  if (x < WORLD_HALF + RIVER_OFF - 400) return 0;
  if (Math.abs(riverOffset(x, z)) > RIVER_W / 2 + 20) return 0;
  return Math.max(0, WATER_Y - groundUnder(x, z, y));
}
/** The slope of the land at (x, z): rise over run (for vehicles that can't climb mountains). */
export function terrainSlope(x: number, z: number) {
  const e = 1.5, hx = terrainHeight(x + e, z) - terrainHeight(x - e, z), hz = terrainHeight(x, z + e) - terrainHeight(x, z - e);
  return Math.hypot(hx, hz) / (2 * e);
}

/** The ground under someone at height `y` (as drawn): on the bridge only from above its deck (under it, the land),
 * else the land's triangles (and the road's surface on a road). */
export function groundUnder(x: number, z: number, y?: number) {
  if (outside(x, z) <= 0) return 0;
  if (onBridge(x, z) && (y === undefined || y >= roadHeight("x", x) - 1.2)) return roadHeight("x", x) + ROAD_TOP;
  const g = landTri(x, z) + (onCountryRoad(x, z) ? ROAD_TOP : 0);
  return x > WORLD_HALF + RIVER_OFF - 400 ? Math.max(g, rockTop(x, z)) : g;
}

// ---- rocks on the riverbed ----
// Seeded per ROCK_CELL (20 m) cell, from pebbles to boulders, half sunk into the mud, only in and just beside the
// water. Each rock is the drawn shape itself (a lumpy, flattened icosahedron turned and stretched), kept as its
// triangles in the world: the ground under anything (feet, wheels, dropped things) is the rock's real surface where
// one lies (rockTop), and the physics uses its convex hull — so every rock, the tiniest pebble and those under the
// water too, lifts what goes over it exactly as high as it's drawn.
export const ROCK_CELL = 20;
export type Rock = { x: number; z: number; r: number; m: THREE.Matrix4; tris: Float32Array; x0: number; x1: number; z0: number; z1: number; top: number; h: number; s: number; l: number };
let rockGeo: Float32Array | null = null;
/** The rock shape's vertices (unit size, non-indexed triangles), the same as Terrain's drawn rocks. */
export function rockShape() {
  if (rockGeo) return rockGeo;
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes["position"]!;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.22 * Math.sin(x * 5.1 + z * 3.3) * Math.cos(y * 4.2); p.setXYZ(i, x * k, y * k * 0.62, z * k); }
  rockGeo = new Float32Array(p.array as ArrayLike<number>); g.dispose();
  return rockGeo;
}
let rockCache = new Map<number, Rock[]>();
const rockSeedHash = () => Math.imul(SEED | 0, 2654435761) | 0;
/** The rocks of cell (gx, gz). */
export function rocksInCell(gx: number, gz: number): Rock[] {
  const key = gx * 100003 + gz;
  let list = rockCache.get(key);
  if (list) return list;
  list = [];
  const cx = gx * ROCK_CELL + ROCK_CELL / 2, cz = gz * ROCK_CELL + ROCK_CELL / 2;
  const road = cx > WORLD_HALF + RIVER_OFF - 400 ? dirtNear(SEED, cx, cz, 40).d : Infinity;
  if (road < 30) {
    // Rocks and boulders along the dirt road's shoulders, never on the road itself.
    let h = (Math.imul(gx, 83492791) ^ Math.imul(gz, 29765723) ^ rockSeedHash()) >>> 0;
    const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0; return ((h ^= h >>> 16) >>> 0) / 4294967296; };
    const shape = rockShape(), o = new THREE.Object3D(), v = new THREE.Vector3();
    for (let k = 0; k < 5; k++) {
      const x = gx * ROCK_CELL + rnd() * ROCK_CELL, z = gz * ROCK_CELL + rnd() * ROCK_CELL, big = rnd() < 0.12, r = big ? 0.9 + rnd() * 1.1 : 0.18 + rnd() ** 2 * 0.7;
      const q = dirtNear(SEED, x, z, 40), a = Math.abs(q.lat);
      if (q.d > 40 || a < DIRT_HALF + 0.6 + r || a > (big ? 16 : 9) || q.s < 30 || siteDist(VALLEY_SITE, x, z) < 10) continue;
      const bed = landTri(x, z);
      o.position.set(x, bed - r * 0.3, z); o.rotation.set(rnd() * 0.5, rnd() * 6.28, rnd() * 0.5); o.scale.set(r * (0.8 + rnd() * 0.6), r * (0.7 + rnd() * 0.4), r * (0.8 + rnd() * 0.6)); o.updateMatrix();
      const tris = new Float32Array(shape.length);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
      for (let i = 0; i < shape.length; i += 3) {
        v.set(shape[i]!, shape[i + 1]!, shape[i + 2]!).applyMatrix4(o.matrix); tris[i] = v.x; tris[i + 1] = v.y; tris[i + 2] = v.z;
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); top = Math.max(top, v.y);
      }
      list.push({ x, z, r, m: o.matrix.clone(), tris, x0, x1, z0, z1, top, h: 0.07 + rnd() * 0.03, s: 0.1 + rnd() * 0.12, l: 0.36 + rnd() * 0.16 });
    }
  } else if (cx > WORLD_HALF + RIVER_OFF - 400 && Math.abs(riverOffset(cx, cz)) < RIVER_W / 2 + 30) {
    let h = (Math.imul(gx, 73856093) ^ Math.imul(gz, 19349663) ^ rockSeedHash()) >>> 0;
    const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0; return ((h ^= h >>> 16) >>> 0) / 4294967296; };
    const shape = rockShape(), o = new THREE.Object3D(), v = new THREE.Vector3();
    for (let k = 0; k < 4; k++) {
      const x = gx * ROCK_CELL + rnd() * ROCK_CELL, z = gz * ROCK_CELL + rnd() * ROCK_CELL, r = 0.15 + rnd() ** 3 * 1.4;
      const bed = landTri(x, z);
      if (bed > WATER_Y + 0.3 || Math.abs(riverOffset(x, z)) > RIVER_W / 2) continue;
      o.position.set(x, bed - r * 0.25, z); o.rotation.set(rnd() * 0.4, rnd() * 6.28, rnd() * 0.4); o.scale.set(r * (0.8 + rnd() * 0.5), r, r * (0.8 + rnd() * 0.5)); o.updateMatrix();
      const tris = new Float32Array(shape.length);
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = -Infinity;
      for (let i = 0; i < shape.length; i += 3) {
        v.set(shape[i]!, shape[i + 1]!, shape[i + 2]!).applyMatrix4(o.matrix); tris[i] = v.x; tris[i + 1] = v.y; tris[i + 2] = v.z;
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); z0 = Math.min(z0, v.z); z1 = Math.max(z1, v.z); top = Math.max(top, v.y);
      }
      list.push({ x, z, r, m: o.matrix.clone(), tris, x0, x1, z0, z1, top, h: 0.08 + rnd() * 0.04, s: 0.12 + rnd() * 0.1, l: 0.24 + rnd() * 0.16 });
    }
  }
  if (rockCache.size > 20000) rockCache = new Map();
  rockCache.set(key, list);
  return list;
}
/** The rocks whose footprint is within `pad` of (x, z). */
export function rocksNear(x: number, z: number, pad: number, out: Rock[] = []) {
  const g0 = Math.floor((x - pad - 3) / ROCK_CELL), g1 = Math.floor((x + pad + 3) / ROCK_CELL), h0 = Math.floor((z - pad - 3) / ROCK_CELL), h1 = Math.floor((z + pad + 3) / ROCK_CELL);
  for (let gx = g0; gx <= g1; gx++) for (let gz = h0; gz <= h1; gz++) for (const r of rocksInCell(gx, gz))
    if (x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad) out.push(r);
  return out;
}
const nearRocks: Rock[] = [];
/** The highest rock surface straight above or below (x, z), or −Infinity where no rock lies. */
export function rockTop(x: number, z: number) {
  nearRocks.length = 0; rocksNear(x, z, 0, nearRocks);
  let best = -Infinity;
  for (const r of nearRocks) {
    const t = r.tris;
    for (let i = 0; i < t.length; i += 9) {
      const ax = t[i]!, az = t[i + 2]!, bx = t[i + 3]!, bz = t[i + 5]!, cx = t[i + 6]!, cz = t[i + 8]!;
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, q = 1 - u - w;
      if (u < -1e-6 || w < -1e-6 || q < -1e-6) continue;
      const y = u * t[i + 1]! + w * t[i + 4]! + q * t[i + 7]!;
      if (y > best) best = y;
    }
  }
  return best;
}
setOutsideHeight(groundUnder);
