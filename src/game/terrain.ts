// The land outside the city (pure, no WebGL): rolling hills that start a little way out, mountains with snow on
// the horizon (with passes where the country roads go through), one wide river on the +x side, and the country
// roads lying smooth on it. Everything comes from the world's seed, so a place is the same every time it is
// visited — nothing has to be stored — until the world (its seed) is replaced.
//
// The river: RIVER_OFF (about one city) past the city's +x edge, RIVER_W wide, crossing the +x country road at a
// right angle under a bridge, and curving away from the city to either side (always the same way, toward +x), so it
// never meets another road. Its water is at WATER_Y; its bed deepens irregularly to about RIVER_DEPTH in the middle.

import { BRIDGE_PAST, BRIDGE_X, MAIN_ROAD_CENTER, MAIN_ROAD_WIDTH, RIVER_OFF, RIVER_W, WORLD_HALF, setOutsideHeight, wildernessCenter } from "./config";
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
export function setTerrainSeed(seed: number) { if (seed !== SEED) { SEED = seed; roadCache = new Map(); } }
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
/** The river's middle line: x for a given z (bending away from the city on both sides, with slow meanders that
 * fade in away from the bridge, so it crosses the road square). */
export function riverX(z: number) {
  const dz = z - bridgeZ(), far = sstep(250, 900, Math.abs(dz));
  const s = SEED % 997;
  return WORLD_HALF + RIVER_OFF + RIVER_W / 2 + dz * dz * 0.00011 + far * (90 * Math.sin(dz / 610 + s) + 40 * Math.sin(dz / 230 + s * 2.3));
}
/** Signed distance across the river from its middle (+ toward +x), measured square to the line (good enough: it
 * bends slowly). */
export function riverOffset(x: number, z: number) {
  const dz = z - bridgeZ(), slope = 2 * dz * 0.00011;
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
  const mtn = sstep(1500, 2800, d) * sstep(70, 650, roadD) * (ridged(x / 1100, z / 1100, SEED + 5) * 720 + fbm(x / 260, z / 260, SEED + 6, 3) * 60);
  let h = hills + Math.max(0, mtn);
  // The river's valley: the land comes down to its banks (wider valley where the land is higher).
  const o = riverOffset(x, z), a = Math.abs(o) - RIVER_W / 2;
  if (a < 400) {
    const reach = 60 + Math.min(320, Math.max(0, h) * 1.4);
    const k = sstep(reach, 0, a);
    const bank = WATER_Y + 0.6;
    h = h + (bank - h) * k;
    if (a < 0) h = WATER_Y - riverDepth(o, x, z);
    else if (a < 18) h = Math.min(h, WATER_Y + 0.6 + a * 0.08);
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
/** The bridge deck's half-width across the road (four lanes, two sidewalks). */
export const BRIDGE_HALF = MAIN_ROAD_WIDTH / 2 + 2.6;

/** Height of the ground at (x, z) outside the city: the land, cut and filled to lie flat beside the country roads,
 * the road itself (smooth), and the bridge deck over the river. */
export function terrainHeight(x: number, z: number) {
  if (outside(x, z) <= 0) return 0;
  if (onBridge(x, z)) return roadHeight("x", x);
  let h = naturalHeight(x, z);
  // Beside a road the land meets it: flat across the road and its shoulders, blending out over 30 m.
  const fit = (d: number, rh: number) => { const k = sstep(MAIN_ROAD_WIDTH / 2 + 34, MAIN_ROAD_WIDTH / 2 + 4, d); h = h + (rh - h) * k; };
  if (Math.abs(x) > WORLD_HALF) {
    const d = Math.abs(z - roadCenter("x", x));
    // (Not under the bridge: the valley stays a valley.)
    const underBridge = x > 0 && Math.abs(x - BRIDGE_X) < RIVER_W / 2 + BRIDGE_PAST;
    if (d < MAIN_ROAD_WIDTH / 2 + 34 && !underBridge) fit(d, roadHeight("x", x));
  }
  if (Math.abs(z) > WORLD_HALF) {
    const d = Math.abs(x - roadCenter("z", z));
    if (d < MAIN_ROAD_WIDTH / 2 + 34) fit(d, roadHeight("z", z));
  }
  return h;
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

/** The ground under someone at height `y`: on the bridge only from above its deck (under it, the river's valley). */
export function groundUnder(x: number, z: number, y?: number) {
  if (y !== undefined && onBridge(x, z) && y < roadHeight("x", x) - 1.2) return naturalHeight(x, z);
  return terrainHeight(x, z);
}
setOutsideHeight(groundUnder);
