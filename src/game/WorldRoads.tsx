import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { BRIDGE_PAST, BRIDGE_X, RIVER_W, CITY_GROUND_SIZE, DOUBLE_LINE_GAP, MAIN_ROAD_CENTER, MAIN_ROAD_WIDTH, ROAD_LANE_WIDTH, WORLD_HALF, wildernessCenter } from "./config";
import { cityAsphalt } from "./textures";
import { landTri, roadHeight } from "./terrain";
import { edgeGeometry, fadeWidth, softEdge } from "./softEdge";
import { shadeByMountains } from "./mountainShadow";

/** Centre-line samples every STEP metres; short enough that the ribbon's curves look smooth. */
const STEP = 2;
const REACH = 1100;
const ANCHOR = 250;
/** The countryside road starts just inside the city's own street surface, so the two overlap seamlessly. */
const START = WORLD_HALF + 6 - 1;

type Ribbon = { positions: number[]; uvs: number[]; indices: number[] };

/**
 * A strip `width` wide following the curve `centerAt(t)` (t along the axis), sampled every STEP, with
 * texture coordinates in world space matching the city's ground plane, so its asphalt lines up with the city's.
 */
function ribbon(axis: "x" | "z", from: number, to: number, offset: number, width: number, y: number, centerAt: (t: number) => number, out: Ribbon) {
  const at = (t: number): [number, number] => {
    const c = centerAt(t) + offset;
    return axis === "x" ? [t, c] : [c, t];
  };
  const base = out.positions.length / 3;
  let rows = 0;
  for (let t = from; ; t = Math.min(to, t + STEP)) {
    const [px, pz] = at(t);
    const [ax, az] = at(t - 0.5), [bx, bz] = at(t + 0.5);
    const len = Math.hypot(bx - ax, bz - az) || 1;
    const nx = -(bz - az) / len, nz = (bx - ax) / len;
    for (const side of [-1, 1]) {
      const x = px + nx * side * width / 2, z = pz + nz * side * width / 2;
      // (On the land's smooth road height outside the city — over the bridge too.)
      // (Each edge at the road's height where that edge is — on a curve the edges sit metres further along or
      // back than the middle, and on a slope the middle's height left one edge under the land, which covered it.)
      out.positions.push(x, y + roadHeight(axis, axis === "x" ? x : z) + (y > 0.005 ? 0.04 : 0.03), z);
      out.uvs.push(0.5 + x / CITY_GROUND_SIZE, 0.5 - z / CITY_GROUND_SIZE);
    }
    if (rows > 0) {
      const i = base + (rows - 1) * 2;
      // Counter-clockwise seen from above, so the surface faces up.
      out.indices.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    }
    rows++;
    if (t >= to) break;
  }
}

/** Dashes along a curve: `dash` metres painted, then the same gap. */
function dashes(axis: "x" | "z", from: number, to: number, offset: number, width: number, y: number, centerAt: (t: number) => number, dash: number, out: Ribbon) {
  for (let t = Math.ceil(from / (dash * 2)) * dash * 2; t < to; t += dash * 2) ribbon(axis, t, Math.min(to, t + dash), offset, width, y, centerAt, out);
}

function toGeometry(r: Ribbon) {
  if (!r.indices.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(r.positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(r.uvs, 2));
  g.setIndex(r.indices);
  g.computeVertexNormals();
  return g;
}

type Rows = Parameters<typeof edgeGeometry>[0];
const roadUv = (x: number, z: number) => [0.5 + x / CITY_GROUND_SIZE, 0.5 - z / CITY_GROUND_SIZE] as const;
/** Where a road's asphalt breaks up into the grass: a strip along both edges (none on the bridge: its parapets). */
function roadEdges(axis: "x" | "z", from: number, to: number, centerAt: (t: number) => number, rows: Rows) {
  for (const side of [-1, 1]) {
    for (let t = Math.ceil(from / STEP) * STEP; t <= to; t += STEP) {
      if (axis === "x" && Math.abs(t - BRIDGE_X) < RIVER_W / 2 + BRIDGE_PAST + 8) { rows.push(null); continue; }
      const c = centerAt(t), slope = centerAt(t + 0.5) - centerAt(t - 0.5), len = Math.hypot(1, slope), at = (o: number, dy: number): readonly [number, number, number] => {
        const a = t - side * slope / len * o, b = c + side * o / len;
        return axis === "x" ? [a, roadHeight("x", a) + dy, b] : [b, roadHeight("z", a) + dy, a];
      };
      rows.push([at(MAIN_ROAD_WIDTH / 2, 0.032), at(MAIN_ROAD_WIDTH / 2 + fadeWidth(t, side), 0.025)]);
    }
    rows.push(null);
  }
}
/** The city's own outer edge, the same way, all round its square of asphalt. */
function cityEdge() {
  const S = CITY_GROUND_SIZE / 2, rows: Rows = [], corner = [[-S, -S], [S, -S], [S, S], [-S, S]] as const, out = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
  for (let s = 0; s <= 4; s++) {
    const [ax, az] = corner[s % 4]!, [bx, bz] = corner[(s + 1) % 4]!, [nx, nz] = out[s % 4]!, n = Math.ceil(2 * S / STEP);
    for (let k = 0; k <= (s === 4 ? 0 : n); k++) {
      const f = k / n, x = ax + (bx - ax) * f, z = az + (bz - az) * f, w = fadeWidth(f * 2 * S, s % 4), ox = x + nx * w, oz = z + nz * w;
      rows.push([[x, Math.max(0.002, landTri(x + nx * 0.05, z + nz * 0.05) + 0.03), z], [ox, landTri(ox, oz) + 0.03, oz]]);
    }
  }
  return edgeGeometry(rows, roadUv);
}

/**
 * The four-lane main roads continuing from the city into the countryside, in both directions on both axes,
 * as continuous strips with the city's asphalt and markings. (The ring road around the city is part of the
 * city's own street surface.)
 */
export function WorldRoads({ x: bx, z: bz, seed }: { x: number; z: number; seed: number }) {
  // (Rebuilt only every ANCHOR m moved, not every block: at 70 mph a block is crossed in under two seconds, and
  // rebuilding ~2 km of ribbons each time stuttered the drive. REACH − ANCHOR is still well past the fog.)
  const x = Math.round(bx / ANCHOR) * ANCHOR, z = Math.round(bz / ANCHOR) * ANCHOR;
  const assets = useMemo(() => {
    const road: Ribbon = { positions: [], uvs: [], indices: [] };
    const yellow: Ribbon = { positions: [], uvs: [], indices: [] };
    const white: Ribbon = { positions: [], uvs: [], indices: [] };
    const edges: Rows = [];
    for (const axis of ["x", "z"] as const) {
      const along = axis === "x" ? x : z;
      const across = axis === "x" ? z : x;
      const centerAt = (t: number) => wildernessCenter(axis, t, seed);
      // Only build what is near the player: a road swings at most ~65 m from the main road's line.
      if (Math.abs(across - MAIN_ROAD_CENTER) > REACH + 70) continue;
      for (const sign of [-1, 1]) {
        const lo = Math.max(START, sign * along - REACH), hi = sign * along + REACH;
        if (hi <= lo) continue;
        const span = (from: number, to: number): [number, number] => (sign === 1 ? [from, to] : [-to, -from]);
        const [a, b] = span(lo, hi);
        ribbon(axis, a, b, 0, MAIN_ROAD_WIDTH, 0.002, centerAt, road);
        roadEdges(axis, a, b, centerAt, edges);
        // Same markings as the city's main roads: a double solid yellow centre line and white lane dividers.
        for (const offset of [-DOUBLE_LINE_GAP / 2, DOUBLE_LINE_GAP / 2]) ribbon(axis, a, b, offset, 0.12, 0.012, centerAt, yellow);
        for (const offset of [-ROAD_LANE_WIDTH, ROAD_LANE_WIDTH]) dashes(axis, a, b, offset, 0.12, 0.012, centerAt, 2.5, white);
      }
    }
    return { road: toGeometry(road), yellow: toGeometry(yellow), white: toGeometry(white), edges: edges.length ? edgeGeometry(edges, roadUv) : null };
  }, [x, z, seed]);
  const outer = useMemo(() => { void seed; return cityEdge(); }, [seed]);
  useEffect(() => () => outer.dispose(), [outer]);
  useEffect(() => () => { assets.road?.dispose(); assets.yellow?.dispose(); assets.white?.dispose(); assets.edges?.dispose(); }, [assets]);
  const textures = useMemo(() => ({ asphalt: cityAsphalt() }), []);
  // (In the mountains' shade like the land around them.)
  const mats = useMemo(() => {
    const road = shadeByMountains(new THREE.MeshStandardMaterial({ map: textures.asphalt, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -1 }), "road");
    return {
    road, edge: softEdge(road, "road"),
    yellow: shadeByMountains(new THREE.MeshStandardMaterial({ color: "#e8c547", roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }), "paint"),
    white: shadeByMountains(new THREE.MeshStandardMaterial({ color: "#d8dcd7", roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 }), "paint"),
  }; }, [textures]);
  useEffect(() => () => { mats.road.dispose(); mats.edge.dispose(); mats.yellow.dispose(); mats.white.dispose(); }, [mats]);
  // (The countryside's ground is Terrain.tsx's land.)
  return <>
    {assets.road && <mesh geometry={assets.road} receiveShadow material={mats.road} />}
    {assets.edges && <mesh geometry={assets.edges} receiveShadow material={mats.edge} renderOrder={1} />}
    <mesh geometry={outer} receiveShadow material={mats.edge} renderOrder={1} />
    {assets.yellow && <mesh geometry={assets.yellow} material={mats.yellow} />}
    {assets.white && <mesh geometry={assets.white} material={mats.white} />}
  </>;
}

