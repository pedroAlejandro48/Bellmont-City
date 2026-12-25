// The dirt road to Valleystop (pure, no drawing): it leaves the East country road two cities' widths past the
// bridge's east end, heads south into the mountains between steep walls, swings east round a ridge and
// finally curves back west to the abandoned circuit's gate, hidden in its own valley. Two cars wide, unpaved, bumpy,
// no painted line. The line is the same in every world except for small seeded bends; its heights come from the
// land (terrain.ts smooths them into the road's own table, dirtRoadHeight).
import { WORLD_HALF, wildernessCenter, BRIDGE_X, RIVER_W, BRIDGE_PAST } from "./config";
import { VALLEY_SITE, fromSite } from "./circuit";

/** Half the road's width (two cars side by side with a little room), and how far apart the line's points are. */
export const DIRT_HALF = 2.9, DIRT_STEP = 4;
/** The city's width (edge to edge), and where the road leaves the East country road: two of them past the bridge's east end. */
const CITY_W = WORLD_HALF * 2;
export const DIRT_JX = BRIDGE_X + RIVER_W / 2 + BRIDGE_PAST + 2 * CITY_W;

export type DirtPath = { seed: number; x: Float32Array; z: Float32Array; s: Float32Array; length: number; coarse: number[]; grid: Map<number, number[]>; x0: number; x1: number; z0: number; z1: number };
let cache: DirtPath | null = null;

function rnd(seed: number, i: number) {
  let h = Math.imul(seed | 0, 2654435761) ^ Math.imul(i + 1, 374761393);
  h = Math.imul(h ^ (h >>> 15), 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917);
  return (((h ^ (h >>> 16)) >>> 0) / 4294967296) * 2 - 1;
}
/** The road's line for this world: every DIRT_STEP m from the country road's middle to the circuit's gate. */
export function dirtPath(seed: number): DirtPath {
  if (cache && cache.seed === seed) return cache;
  const jz = wildernessCenter("x", DIRT_JX, seed);
  // The gate (Valleystop stands turned round: its entrance faces north, toward the road coming in).
  const [gx, gz] = fromSite(VALLEY_SITE, 0, VALLEY_SITE.hv + 8);
  const j = (i: number, a: number) => rnd(seed, i) * a;
  const ctrl: [number, number][] = [
    [DIRT_JX, jz], [DIRT_JX, jz + 40],
    [DIRT_JX + 50 + j(1, 40), jz + 430 + j(2, 50)],
    [DIRT_JX + 300 + j(3, 70), jz + 820 + j(4, 60)],
    [DIRT_JX + 780 + j(5, 80), jz + 1060 + j(6, 60)],
    [DIRT_JX + 1330 + j(7, 80), jz + 1180 + j(8, 70)],
    [gx + 640 + j(9, 40), gz - 380 + j(10, 50)],
    [gx + 420 + j(11, 50), gz - 150 + j(12, 25)],
    [gx + 150 + j(13, 30), gz - 70], [gx + 20, gz - 28], [gx, gz],
  ];
  // Centripetal Catmull-Rom through the points, then evenly resampled.
  const fine: [number, number][] = [];
  const n = ctrl.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)]!, p1 = ctrl[i]!, p2 = ctrl[i + 1]!, p3 = ctrl[Math.min(n - 1, i + 2)]!;
    const d = (a: number[], b: number[]) => Math.max(1e-4, Math.sqrt(Math.hypot(b[0]! - a[0]!, b[1]! - a[1]!)));
    const t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    for (let k = 0; k < 40; k++) {
      const t = t1 + (t2 - t1) * k / 40;
      const L = (a: number[], b: number[], ta: number, tb: number) => [((tb - t) * a[0]! + (t - ta) * b[0]!) / (tb - ta), ((tb - t) * a[1]! + (t - ta) * b[1]!) / (tb - ta)];
      const A1 = L(p0, p1, 0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      fine.push(L(L(A1, A2, 0, t2), L(A2, A3, t1, t3), t1, t2) as [number, number]);
    }
  }
  fine.push(ctrl[n - 1]!);
  const cum = [0];
  for (let i = 1; i < fine.length; i++) cum.push(cum[i - 1]! + Math.hypot(fine[i]![0] - fine[i - 1]![0], fine[i]![1] - fine[i - 1]![1]));
  const length = cum[cum.length - 1]!, count = Math.ceil(length / DIRT_STEP) + 1;
  const x = new Float32Array(count), z = new Float32Array(count), s = new Float32Array(count);
  let k = 0;
  for (let i = 0; i < count; i++) {
    const at = Math.min(length, i * DIRT_STEP);
    while (k < cum.length - 2 && cum[k + 1]! < at) k++;
    const f = (at - cum[k]!) / ((cum[k + 1]! - cum[k]!) || 1);
    x[i] = fine[k]![0] + (fine[k + 1]![0] - fine[k]![0]) * f; z[i] = fine[k]![1] + (fine[k + 1]![1] - fine[k]![1]) * f; s[i] = at;
  }
  // Every 10th point for far distances; a grid of 100 m cells listing the fine points in and round them.
  const coarse: number[] = [];
  for (let i = 0; i < count; i += 10) coarse.push(i);
  if (coarse[coarse.length - 1] !== count - 1) coarse.push(count - 1);
  const grid = new Map<number, number[]>();
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < count; i++) {
    x0 = Math.min(x0, x[i]!); x1 = Math.max(x1, x[i]!); z0 = Math.min(z0, z[i]!); z1 = Math.max(z1, z[i]!);
    const cx = Math.floor(x[i]! / 100), cz = Math.floor(z[i]! / 100);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const key = (cx + a) * 100003 + (cz + b); let l = grid.get(key); if (!l) grid.set(key, l = []); if (l[l.length - 1] !== i) l.push(i); }
  }
  cache = { seed, x, z, s, length, coarse, grid, x0, x1, z0, z1 };
  return cache;
}

export type DirtNear = { d: number; s: number; lat: number; i: number };
const segDist = (P: DirtPath, i: number, px: number, pz: number, out: DirtNear) => {
  const ax = P.x[i]!, az = P.z[i]!, bx = P.x[i + 1]!, bz = P.z[i + 1]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / l2)), qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(px - qx, pz - qz);
  if (d < out.d) { out.d = d; out.i = i; out.s = P.s[i]! + (P.s[i + 1]! - P.s[i]!) * t; const l = Math.sqrt(l2); out.lat = ((px - ax) * -dz + (pz - az) * dx) / l; }
};
const NEAR: DirtNear = { d: 0, s: 0, lat: 0, i: 0 };
/** The nearest point of the road to (x, z), exact within ~100 m (`d` its distance, `s` how far along, `lat` the
 * signed offset across it), or roughly (from every 10th point) farther out; d = Infinity far away. The result is
 * reused: copy what you keep. */
export function dirtNear(seed: number, x: number, z: number, reach = 1500): DirtNear {
  const P = dirtPath(seed), o = NEAR;
  o.d = Infinity; o.s = 0; o.lat = 0; o.i = 0;
  if (x < P.x0 - reach || x > P.x1 + reach || z < P.z0 - reach || z > P.z1 + reach) return o;
  const l = P.grid.get(Math.floor(x / 100) * 100003 + Math.floor(z / 100));
  if (l) { for (const i of l) if (i < P.x.length - 1) segDist(P, i, x, z, o); if (o.d < 100) return o; }
  // (Farther out: the coarse line, which bends slowly enough to be within a metre or so of the real one.)
  const C = P.coarse;
  for (let k = 0; k < C.length - 1; k++) {
    const a = C[k]!, b = C[k + 1]!, ax = P.x[a]!, az = P.z[a]!, bx = P.x[b]!, bz = P.z[b]!, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < o.d) { o.d = d; o.s = P.s[a]! + (P.s[b]! - P.s[a]!) * t; o.i = a; o.lat = ((x - ax) * -dz + (z - az) * dx) / Math.sqrt(l2); }
  }
  return o;
}
/** Just how far (x, z) is from the road's middle line. */
export const dirtDist = (seed: number, x: number, z: number, reach = 1500) => dirtNear(seed, x, z, reach).d;
