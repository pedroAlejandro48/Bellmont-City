import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { RigidBody, TrimeshCollider, CuboidCollider, ConvexHullCollider } from "@react-three/rapier";
import * as THREE from "three";
import { WORLD_HALF, RIVER_W, BRIDGE_X, BRIDGE_PAST, MAIN_ROAD_CENTER, MAIN_ROAD_WIDTH, RIVER_OFF } from "./config";
import { landHeight, gridHeight, GRID, setTerrainSeed, terrainSeed, riverOffset, riverX, riverSlope, WATER_Y, SNOW_LINE, outside, roadHeight, roadCenter, BRIDGE_HALF, PARA_W, PARA_H, RAIL_TOP, WING_L, WING_FLARE, wingFoot, TOWER, TOWER_DX, bridgeSolids, rocksInCell, rockShape, ROCK_CELL, type Rock } from "./terrain";
import { worldReady } from "./loading";
import { SITES, siteDist } from "./circuit";
import { dirtNear, dirtDist } from "./dirtRoad";
import type { GameState } from "./state";
import { quality } from "./quality";
import { mountainShade } from "./mountainShadow";

// The land outside the city (terrain.ts), drawn as square chunks in three rings round the character — fine near
// (128 m chunks every 4 m), coarser out to the mountains (512 m every 16 m, 2 km every 85 m). Each ring covers its
// whole square and cuts out (discards in its shader) only the finer ring's chunks that are already built, so nothing
// overlaps and nothing is ever missing; each chunk hangs a skirt down from its edges so no crack shows between rings. Chunks are built one or two a frame, in the background, nearest first,
// and kept (the same place always comes out the same from the seed). Far land is drawn pulled in to just inside the
// camera's far plane (same direction, so it looks the same) and hazed less than the city's fog, so the snowy
// mountains show on the horizon.

const LEVELS = [{ size: 128, seg: 32, ring: 3, skirt: 3 }, { size: 512, seg: 32, ring: 3, skirt: 25 }, { size: 2048, seg: 24, ring: 4, skirt: 120 }] as const;
const CITY_EDGE = WORLD_HALF + 5.5;

type Chunk = { key: string; level: number; mesh: THREE.Mesh };

function colorAt(x: number, z: number, h: number, slope: number, out: THREE.Color) {
  const n = Math.sin(x * 0.051 + Math.sin(z * 0.037) * 2) * 0.5 + Math.sin(z * 0.043 - x * 0.021) * 0.5;
  // Grass (two greens), drier with height.
  out.setRGB(0.27 + n * 0.03, 0.42 + n * 0.05, 0.2);
  const dry = Math.max(0, Math.min(1, (h - 40) / 160));
  out.lerp(TMP.setRGB(0.42, 0.44, 0.27), dry * 0.6);
  // The river: wet brown dirt on the banks (a gradient out of the grass), darker under the water.
  const o = Math.abs(riverOffset(x, z)) - RIVER_W / 2;
  if (o < 40) {
    const k = Math.max(0, Math.min(1, (40 - o) / 40)), kk = k * k * (3 - 2 * k);
    out.lerp(TMP.setRGB(0.4, 0.3, 0.2), kk);
    if (h < WATER_Y) out.lerp(TMP.setRGB(0.3, 0.23, 0.16), Math.min(1, (WATER_Y - h) / 2));
  }
  // The racing circuit: dry brown dirt over its pad and along its access road, fading out into the grass.
  // (Valleystop's too, and the dirt road to it: its shoulders brown, fading into the grass.)
  const pd = Math.min(...SITES.map((st) => siteDist(st, x, z)));
  const dd = dirtNear(terrainSeed(), x, z, 30).d;
  if (dd < 16) { const k = Math.max(0, Math.min(1, (16 - dd) / 11)), kk = k * k * (3 - 2 * k); out.lerp(TMP.setRGB(0.47 + n * 0.03, 0.36 + n * 0.02, 0.23), kk * 0.85); }
  if (pd < 60) {
    const k = Math.max(0, Math.min(1, (60 - pd) / 50)), kk = k * k * (3 - 2 * k);
    out.lerp(TMP.setRGB(0.52 + n * 0.03, 0.39 + n * 0.025, 0.24), kk);
  }
  // Rock on steep slopes, snow high up (less on the steepest faces).
  const rock = Math.max(0, Math.min(1, (slope - 0.55) / 0.35)) * (h > WATER_Y + 1 ? 1 : 0);
  out.lerp(TMP.setRGB(0.45, 0.43, 0.41), rock);
  const snowLine = SNOW_LINE + n * 35;
  const snow = Math.max(0, Math.min(1, (h - snowLine) / 45)) * (1 - Math.max(0, Math.min(1, (slope - 1.0) / 0.5)) * 0.7);
  out.lerp(TMP.setRGB(0.93, 0.95, 0.98), snow);
  return out;
}
const TMP = new THREE.Color();

function buildChunk(level: number, cx: number, cz: number) {
  const L = LEVELS[level]!, n = L.seg, step = L.size / n, x0 = cx * L.size, z0 = cz * L.size;
  const W = n + 3; // a ring of samples one step outside for the normals
  const H = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
    const x = x0 + (i - 1) * step, z = z0 + (j - 1) * step;
    // (The near ring is the shared grid — the same heights physics and feet use.)
    H[j * W + i] = level === 0 ? gridHeight(Math.round(x / GRID), Math.round(z / GRID)) : naturalOrRoad(x, z, step);
  }
  const verts = (n + 1) * (n + 1), edge = 4 * n;
  const pos = new Float32Array((verts + edge + 4) * 3), nor = new Float32Array((verts + edge + 4) * 3), col = new Float32Array((verts + edge + 4) * 3);
  const c = new THREE.Color();
  const vi = (i: number, j: number) => j * (n + 1) + i;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = x0 + i * step, z = z0 + j * step, h = H[(j + 1) * W + i + 1]!;
    const dx = (H[(j + 1) * W + i + 2]! - H[(j + 1) * W + i]!) / (2 * step), dz = (H[(j + 2) * W + i + 1]! - H[j * W + i + 1]!) / (2 * step);
    const k = vi(i, j) * 3, len = Math.hypot(dx, 1, dz);
    pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
    nor[k] = -dx / len; nor[k + 1] = 1 / len; nor[k + 2] = -dz / len;
    colorAt(x, z, h, Math.hypot(dx, dz), c); col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
  }
  const idx: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = vi(i, j), b = vi(i + 1, j), d = vi(i, j + 1), e = vi(i + 1, j + 1); idx.push(a, d, b, b, d, e); }
  // The skirt: every edge vertex again, hanging down, joined to the edge.
  const ring: number[] = [];
  for (let i = 0; i < n; i++) ring.push(vi(i, 0));
  for (let j = 0; j < n; j++) ring.push(vi(n, j));
  for (let i = n; i > 0; i--) ring.push(vi(i, n));
  for (let j = n; j > 0; j--) ring.push(vi(0, j));
  ring.forEach((v, r) => {
    const k = (verts + r) * 3;
    pos[k] = pos[v * 3]!; pos[k + 1] = pos[v * 3 + 1]! - L.skirt; pos[k + 2] = pos[v * 3 + 2]!;
    nor[k] = nor[v * 3]!; nor[k + 1] = nor[v * 3 + 1]!; nor[k + 2] = nor[v * 3 + 2]!;
    col[k] = col[v * 3]!; col[k + 1] = col[v * 3 + 1]!; col[k + 2] = col[v * 3 + 2]!;
  });
  for (let r = 0; r < ring.length; r++) {
    const a = ring[r]!, b = ring[(r + 1) % ring.length]!, sa = verts + r, sb = verts + (r + 1) % ring.length;
    idx.push(a, b, sa, b, sb, sa, a, sa, b, b, sa, sb);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}
/** Coarse rings: the land, kept at or under the road's height within a cell and a half of a country road — their
 * long triangles would otherwise reach from the hillside beside a cutting over the road's edges and cover them (the
 * road looked narrower, then jumped back as the near land came in). */
function naturalOrRoad(x: number, z: number, step: number) {
  if (outside(x, z) <= 0) return 0;
  let h = landHeight(x, z);
  const reach = MAIN_ROAD_WIDTH / 2 + step * 1.5;
  if (Math.abs(x) > WORLD_HALF && Math.abs(z - roadCenter("x", x)) < reach) h = Math.min(h, roadHeight("x", x) - 0.2);
  if (Math.abs(z) > WORLD_HALF && Math.abs(x - roadCenter("z", z)) < reach) h = Math.min(h, roadHeight("z", z) - 0.2);
  return h;
}

/** Where a coarser ring must leave the land to the finer one: the finer ring's square of chunks (grid: its corner
 * x, z, the chunk size, how many across) and, per chunk, whether it is built and shown (1) — only those are cut
 * out, so until a near chunk is built the coarse land under it still shows (no hole to see through). */
// (The 49 flags are bits of two ints — a uniform float[49] took 49 uniform slots, more than phones have room for
// beside the lights, so the land's drawing code failed to build there.)
type Hole = { grid: THREE.Vector4; mask: Int32Array };
const HOLE_N = 7; // (2 × ring + 1 of the two finer rings: 49 bits of the shader's uMask)
function terrainMaterial(level: number, hole: Hole, detail: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, map: detail, fog: true });
  // (Drawn exactly where feet stand; the roads' ribbons, a few cm over it, win the depth test by this offset.)
  // (Only the near ring: coarser rings already lie under the roads (naturalOrRoad), and an offset on far, steep
  // faces pushes them past the sky's sun, moon and stars, which must stay behind the mountains.)
  if (level === 0) { m.polygonOffset = true; m.polygonOffsetFactor = 1; m.polygonOffsetUnits = 2; }
  m.userData["noShadow"] = true;
  const u = { uGrid: { value: hole.grid }, uMask: { value: hole.mask }, uR: { value: 1000 }, uR0: { value: 900 }, uCity: { value: CITY_EDGE } };
  m.userData["u"] = u;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uR;\nuniform float uR0;\nvarying vec3 vTerr;\nvarying float vTerrD;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTerr = transformed;\n{ vec3 rc = transformed - cameraPosition; float dc = length(rc); vTerrD = dc; if (dc > uR0) { float nd = uR0 + (uR - uR0) * (1.0 - exp(-(dc - uR0) / 4000.0)); transformed = cameraPosition + rc * (nd / dc); } }")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = position.xz / 9.0;\n#endif");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec4 uGrid;\nuniform ivec2 uMask;\nuniform float uCity;\nvarying vec3 vTerr;\nvarying float vTerrD;\nbool maskBit(int i) { return i < 32 ? ((uMask.x >> i) & 1) == 1 : ((uMask.y >> (i - 32)) & 1) == 1; }")
      .replace("void main() {", "void main() {\n  if (max(abs(vTerr.x), abs(vTerr.z)) < uCity) discard;\n  { vec2 gc = floor((vTerr.xz - uGrid.xy) / uGrid.z); if (gc.x >= 0.0 && gc.y >= 0.0 && gc.x < uGrid.w && gc.y < uGrid.w && maskBit(int(gc.y * uGrid.w + gc.x))) discard; }")
      // (The far land hazes less than the city's fog — aerial perspective — so the mountains stay on the horizon.)
      .replace("#include <fog_fragment>", "#ifdef USE_FOG\n  float fogK = smoothstep(fogNear, fogFar, vTerrD);\n  float farK = 0.62 + 0.3 * smoothstep(800.0, 9000.0, vTerrD);\n  fogK = min(fogK, mix(1.0, farK, smoothstep(fogFar * 0.5, fogFar, vTerrD)));\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogK);\n#endif");
    // (Its sunlight and moonlight follow the mountains' shade.)
    mountainShade(sh, "vTerr");
  };
  m.customProgramCacheKey = () => `terrain${level}`;
  return m;
}

function detailTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d")!; g.fillStyle = "#d8d8d8"; g.fillRect(0, 0, 256, 256);
  let s = 7; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 9000; i++) { const v = 150 + r() * 105 | 0; g.fillStyle = `rgb(${v},${v},${v})`; g.globalAlpha = 0.35; g.fillRect(r() * 256, r() * 256, 1 + r() * 2, 1 + r() * 2); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function Terrain({ state }: { state: GameState }) {
  setTerrainSeed(state.worldSeed);
  const camera = useThree((t) => t.camera);
  const group = useRef<THREE.Group>(null);
  const detail = useMemo(detailTexture, []);
  const holes = useMemo<Hole[]>(() => LEVELS.map(() => ({ grid: new THREE.Vector4(1e9, 1e9, 1, 0), mask: new Int32Array(2) })), []);
  const mats = useMemo(() => LEVELS.map((_, i) => terrainMaterial(i, holes[i]!, detail)), [holes, detail]);
  const cache = useRef(new Map<string, Chunk>());
  useEffect(() => () => { for (const c of cache.current.values()) c.mesh.geometry.dispose(); cache.current.clear(); mats.forEach((m) => m.dispose()); detail.dispose(); }, [mats, detail]);
  useFrame(() => {
    const g = group.current; if (!g) return;
    const px = state.pos.x, pz = state.pos.z;
    const far = (camera as THREE.PerspectiveCamera).far;
    // Land past 92% of the far plane is drawn pulled in — every point along its own line of sight, so it looks the
    // same — into the last bit before the far plane, keeping its order by distance (a ridge in front of a mountain
    // stays in front). (Pulling it all onto one sphere put every far face at the same depth: they flickered.)
    for (const m of mats) { const u = m.userData["u"] as { uR: { value: number }; uR0: { value: number } }; u.uR.value = far * 0.994; u.uR0.value = far * 0.92; }
    // What each ring should hold: every chunk of its square round the character — the coarse ones under the
    // finer ring too, so wherever a fine chunk isn't built yet (driving fast) the coarse land is there instead of a
    // hole; where the fine one is built, the coarse one is cut away (the masks below).
    const want = new Set<string>(), todo: [number, number, number, number][] = [];
    const corner: [number, number][] = [];
    LEVELS.forEach((L, li) => {
      const ccx = Math.floor(px / L.size), ccz = Math.floor(pz / L.size);
      corner[li] = [ccx - L.ring, ccz - L.ring];
      for (let i = ccx - L.ring; i <= ccx + L.ring; i++) for (let j = ccz - L.ring; j <= ccz + L.ring; j++) {
        const x0 = i * L.size, z0 = j * L.size, x1 = x0 + L.size, z1 = z0 + L.size;
        // (Wholly inside the city: nothing to draw.)
        if (Math.max(Math.abs(x0), Math.abs(x1)) < CITY_EDGE && Math.max(Math.abs(z0), Math.abs(z1)) < CITY_EDGE) continue;
        const key = `${li}:${i}:${j}`; want.add(key);
        if (!cache.current.has(key)) todo.push([li, i, j, Math.hypot(x0 + L.size / 2 - px, z0 + L.size / 2 - pz)]);
      }
    });
    // Build the nearest missing chunks (more while the loading sign is up).
    todo.sort((a, b) => a[3] - b[3]);
    const budget = worldReady() ? 1 : 6;
    for (const [li, i, j] of todo.slice(0, budget)) {
      const geo = buildChunk(li, i, j), mesh = new THREE.Mesh(geo, mats[li]!);
      mesh.receiveShadow = li === 0; mesh.castShadow = false; mesh.frustumCulled = li === 0; mesh.userData["noShadow"] = true;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      const key = `${li}:${i}:${j}`; cache.current.set(key, { key, level: li, mesh }); g.add(mesh);
    }
    for (const c of cache.current.values()) c.mesh.visible = want.has(c.key);
    // Each coarser ring cuts out exactly the finer ring's chunks that are built (shown).
    for (let li = 1; li < LEVELS.length; li++) {
      const k = li - 1, F = LEVELS[k]!, [ci, cj] = corner[k]!, h = holes[li]!;
      h.grid.set(ci * F.size, cj * F.size, F.size, HOLE_N);
      h.mask[0] = 0; h.mask[1] = 0;
      for (let a = 0; a < HOLE_N; a++) for (let b = 0; b < HOLE_N; b++) {
        if (!cache.current.has(`${k}:${ci + a}:${cj + b}`)) continue;
        const i = b * HOLE_N + a;
        if (i < 32) h.mask[0] |= 1 << i; else h.mask[1] |= 1 << (i - 32);
      }
    }
    // Forget chunks far out of use.
    if (cache.current.size > 260) for (const c of [...cache.current.values()]) if (!want.has(c.key)) { g.remove(c.mesh); c.mesh.geometry.dispose(); cache.current.delete(c.key); if (cache.current.size <= 200) break; }
  });
  return <group ref={group} name="perf:terrain">
    <River state={state} />
    <Bridge />
    <RiverRocks state={state} />
  </group>;
}

// ---- the river's water ----
const WATER_VERT = `
varying vec3 vW; varying float vD;
#include <fog_pars_vertex>
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mvPosition = viewMatrix * w; vD = length(w.xyz - cameraPosition); gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`;
const SKY_BLUE = new THREE.Color("#5d8fb8");
const WATER_FRAG = `
uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform vec3 uSun; uniform vec3 uSunDir;
varying vec3 vW; varying float vD;
#include <fog_pars_fragment>
float h(vec2 p) { return sin(p.x) * cos(p.y); }
vec2 wave(vec2 p, float t) {
  // A few travelling waves (the river flows along its length, z) for the surface's slope.
  vec2 g = vec2(0.0);
  g += vec2(cos(p.x * 0.31 + p.y * 0.17 + t * 1.1), cos(p.y * 0.23 - t * 1.6)) * 0.06;
  g += vec2(cos(p.x * 0.83 - p.y * 0.61 + t * 1.7), cos(p.x * 0.47 + p.y * 0.91 - t * 2.3)) * 0.035;
  g += vec2(cos(p.x * 2.1 + p.y * 1.7 - t * 2.9), cos(p.x * 1.9 - p.y * 2.3 + t * 3.1)) * 0.018;
  g += vec2(cos(p.x * 5.3 - p.y * 4.1 + t * 4.3), cos(p.x * 4.7 + p.y * 5.9 - t * 4.1)) * 0.008;
  return g;
}
void main() {
  vec2 p = vW.xz + vec2(0.0, uTime * 0.6);
  vec2 g = wave(p, uTime);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 v = normalize(cameraPosition - vW);
  float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 5.0);
  vec3 r = reflect(-v, n);
  vec3 refl = mix(uSky * 0.85, uSky, clamp(r.y * 2.0, 0.0, 1.0));
  float spec = pow(max(dot(r, normalize(uSunDir)), 0.0), 180.0) * 2.5;
  // See-through close by, more and more opaque with distance (and at grazing angles).
  float clear = 1.0 - smoothstep(2.0, 45.0, vD);
  vec3 body = mix(uDeep, uShallow, clear * 0.6);
  vec3 col = mix(body, refl, fres * 0.75) + uSun * spec;
  float a = mix(0.97, 0.42, clear * (1.0 - fres));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

function River({ state }: { state: GameState }) {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uDeep: { value: new THREE.Color("#173a48") }, uShallow: { value: new THREE.Color("#3f6b6a") }, uSky: { value: new THREE.Color("#9cc3e6") }, uSun: { value: new THREE.Color("#fff3d6") }, uSunDir: { value: new THREE.Vector3(0.3, 0.8, 0.2) } }]),
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG, transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
  }), []);
  // A strip along the river round the character (rebuilt as it moves along it).
  const [center, setCenter] = useState(() => Math.round(state.pos.z / 200) * 200);
  const geo = useMemo(() => {
    const zs: number[] = [];
    for (let z = center - 6000; z <= center + 6000; z += z - center > -400 && z - center < 400 ? 10 : 60) zs.push(z);
    const pos: number[] = [], idx: number[] = [], half = RIVER_W / 2 + 16, ACROSS = 24;
    zs.forEach((z, r) => {
      const cx = riverX(z), dz = riverSlope(z), len = Math.hypot(1, dz);
      for (let a = 0; a <= ACROSS; a++) { const o = -half + (2 * half * a) / ACROSS; pos.push(cx + o / len, WATER_Y, z - o * dz / len); }
      if (r > 0) for (let a = 0; a < ACROSS; a++) { const i0 = (r - 1) * (ACROSS + 1) + a, i1 = r * (ACROSS + 1) + a; idx.push(i0, i0 + 1, i1, i0 + 1, i1 + 1, i1); }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeBoundingSphere();
    return g;
  }, [center]);
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(({ scene }) => {
    mat.uniforms["uTime"]!.value = state.simulationTime;
    const fog = scene.fog as THREE.Fog | null;
    if (fog) { mat.uniforms["fogColor"]!.value.copy(fog.color); mat.uniforms["fogNear"]!.value = fog.near; mat.uniforms["fogFar"]!.value = fog.far * 1.6; mat.uniforms["uSky"]!.value.copy(fog.color).lerp(SKY_BLUE, 0.45); }
    const sun = (state as unknown as { sunDir?: THREE.Vector3 }).sunDir;
    if (sun) mat.uniforms["uSunDir"]!.value.copy(sun);
    mat.uniforms["uSun"]!.value.setScalar(Math.max(0, 1 - state.darkness * 1.2));
    const c = Math.round(state.pos.z / 200) * 200;
    if (Math.abs(c - center) >= 1000) setCenter(c);
    // (Only drawn anywhere near: it's a long way out.)
    if (mesh.current) mesh.current.visible = state.pos.x > WORLD_HALF - 200;
  });
  return <mesh ref={mesh} geometry={geo} material={mat} frustumCulled={false} renderOrder={2} />;
}

// ---- rocks on the riverbed ----
const ROCK_MAX = 900;
/** Rocks lying on the river's brown bed round the character (seeded per 20 m cell: the same rocks every visit),
 * from pebbles to boulders, half sunk into the mud; rebuilt every 60 m moved. */
function RiverRocks({ state }: { state: GameState }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  // (rockShape: the very triangles terrain.ts lifts the ground with.)
  const geo = useMemo(() => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(rockShape().slice(), 3)); g.computeVertexNormals(); return g; }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#6e6458", roughness: 0.95, flatShading: true }), []);
  const [cell, setCell] = useState<[number, number] | null>(null);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useEffect(() => {
    const m = mesh.current; if (!m || !cell) return;
    const c = new THREE.Color(); let n = 0;
    for (let gx = cell[0] - 9; gx <= cell[0] + 9 && n < ROCK_MAX; gx++) for (let gz = cell[1] - 9; gz <= cell[1] + 9 && n < ROCK_MAX; gz++)
      for (const r of rocksInCell(gx, gz)) { if (n >= ROCK_MAX) break; m.setMatrixAt(n, r.m); c.setHSL(r.h, r.s, r.l); m.setColorAt(n, c); n++; }
    m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
  }, [cell]);
  useFrame(() => {
    const near = Math.abs(riverOffset(state.pos.x, state.pos.z)) < RIVER_W / 2 + 260 || dirtDist(terrainSeed(), state.pos.x, state.pos.z, 300) < 260;
    if (mesh.current) mesh.current.visible = near;
    if (!near) return;
    const cx = Math.round(state.pos.x / 60) * 3, cz = Math.round(state.pos.z / 60) * 3;
    if (!cell || cell[0] !== cx || cell[1] !== cz) setCell([cx, cz]);
  });
  return <instancedMesh ref={mesh} args={[geo, mat, ROCK_MAX]} receiveShadow frustumCulled={false} />;
}

// ---- the bridge ----
/** At each end: a concrete pillar, then a wing wall sloping down to the ground, flared out from the road. */
/** The cable-stayed bridge carrying the +x road over the river: a deck with a parapet each side (no sidewalks), two
 * towers in the river with fans of cables, abutments where it meets the embankments at its ends, and piers under the
 * approaches standing on the land. One mesh per material. */
function Bridge() {
  const parts = useMemo(() => {
    const half = RIVER_W / 2 + BRIDGE_PAST, x0 = BRIDGE_X - half, x1 = BRIDGE_X + half, zc = MAIN_ROAD_CENTER, W = BRIDGE_HALF;
    const concrete: THREE.BufferGeometry[] = [], steel: THREE.BufferGeometry[] = [], cable: THREE.BufferGeometry[] = [];
    const box = (list: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0) => { const b = new THREE.BoxGeometry(w, h, d); if (yaw) b.rotateY(yaw); b.translate(x, y, z); list.push(b); };
    const deckY = (x: number) => roadHeight("x", x);
    const pz = W - PARA_W / 2;
    // The deck in 10 m pieces (it follows the road's height at the approaches), the parapet's kerb wall on each edge.
    for (let x = x0; x < x1 - 0.01; x += 10) {
      const w = Math.min(10, x1 - x), y = deckY(x + w / 2);
      box(concrete, w + 0.02, 1.4, 2 * W, x + w / 2, y - 0.72, zc);
      for (const s of [-1, 1]) {
        box(concrete, w + 0.02, PARA_H, PARA_W, x + w / 2, y + PARA_H / 2 - 0.02, zc + s * pz);
        // A drip edge under the deck's side.
        box(concrete, w + 0.02, 0.25, 0.3, x + w / 2, y - 1.5, zc + s * (W - 0.15));
      }
    }
    // The steel rail on the parapet: posts every 2.5 m, a round-ish top rail and a middle rail (each piece follows
    // the deck between posts).
    for (const s of [-1, 1]) {
      const z = zc + s * pz;
      for (let x = x0 + 1.2; x <= x1 - 1.2 + 0.01; x += 2.5) box(steel, 0.09, RAIL_TOP - PARA_H, 0.09, x, deckY(x) + (RAIL_TOP + PARA_H) / 2, z);
      for (let x = x0 + 1.2; x < x1 - 1.2 - 0.01; x += 2.5) {
        const xb = Math.min(x + 2.5, x1 - 1.2), len = xb - x, ya = deckY(x), yb = deckY(xb), tilt = Math.atan2(yb - ya, len);
        for (const [ry, t] of [[RAIL_TOP, 0.11], [(RAIL_TOP + PARA_H) / 2, 0.05]] as const) {
          const g = new THREE.BoxGeometry(Math.hypot(len, yb - ya) + 0.02, t * 0.7, t); g.rotateZ(tilt); g.translate((x + xb) / 2, (ya + yb) / 2 + ry, z); steel.push(g);
        }
      }
    }
    // Each end: a pillar where the rail ends, and a wing wall flared out from it, sloping down to the ground.
    for (const [ex, dir] of [[x0, -1], [x1, 1]] as const) {
      const y = deckY(ex);
      for (const s of [-1, 1]) {
        const z = zc + s * pz, px = ex - dir * 0.45;
        box(concrete, 0.9, RAIL_TOP + 0.15, 0.9, px, y + (RAIL_TOP + 0.15) / 2 - 0.02, z);
        box(concrete, 1.05, 0.12, 1.05, px, y + RAIL_TOP + 0.19, z);
        const shape = new THREE.Shape();
        const foot = -wingFoot(ex, dir, s, y);
        shape.moveTo(0, foot); shape.lineTo(WING_L, foot); shape.lineTo(WING_L, 0.3); shape.quadraticCurveTo(WING_L * 0.45, 0.4, 0, RAIL_TOP - 0.05); shape.lineTo(0, foot);
        const g = new THREE.ExtrudeGeometry(shape, { depth: PARA_W, bevelEnabled: false, curveSegments: 8 });
        g.translate(0, 0, -PARA_W / 2);
        // (Out from the end along the road, turned a little away from it.)
        g.rotateY(dir > 0 ? -s * WING_FLARE : Math.PI + s * WING_FLARE);
        g.translate(ex + dir * 0.0, y - 0.02, z);
        concrete.push(g.toNonIndexed()); g.dispose();
      }
      // The abutment: a concrete wall under the deck's end, down into the embankment.
      const ab = ex - dir * 1.4, top = y - 1.42, bottom = y - 7;
      box(concrete, 2.8, top - bottom, 2 * W + 1.2, ab, (top + bottom) / 2, zc);
    }
    // Piers under the approaches and the main span (down to the land or the river's bed), every 60 m.
    for (let x = x0 + 30; x < x1 - 20; x += 60) {
      if (Math.abs(x - BRIDGE_X) < 150) continue;
      const top = deckY(x) - 1.4, ground = Math.min(landHeight(x, zc - W + 3), landHeight(x, zc), landHeight(x, zc + W - 3)), bottom = Math.min(ground, WATER_Y) - 3;
      if (top - ground < 1.5) continue;
      for (const s of [-1, 1]) box(concrete, 1.8, top - bottom, 1.8, x, (top + bottom) / 2, zc + s * (W - 3));
      box(concrete, 2.4, 1.2, 2 * W - 1, x, top - 0.6, zc);
    }
    // Two towers (an H of two legs and cross-beams), each in the river, with cables fanning to the deck's edges.
    for (const tx of [BRIDGE_X - TOWER_DX, BRIDGE_X + TOWER_DX]) {
      const base = landHeight(tx, zc) - 3, y = deckY(tx), top = y + TOWER;
      for (const s of [-1, 1]) box(concrete, 2.6, top - base, 2.6, tx, (top + base) / 2, zc + s * (W + 1.6));
      for (const by of [y - 2.2, y + TOWER * 0.55, top - 3]) box(concrete, 2.4, 2, 2 * W + 3.2, tx, by, zc);
      for (const s of [-1, 1]) for (const dir of [-1, 1]) for (let k = 1; k <= 12; k++) {
        const ax = tx + dir * (8 + k * 9.5), ay = deckY(ax) + PARA_H, az = zc + s * (W - 0.05);
        const bx = tx + dir * 0.6, by = top - 4 - k * 1.6, bz = zc + s * (W + 1.6);
        const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), len = a.distanceTo(b);
        const c = new THREE.CylinderGeometry(0.06, 0.06, len, 5); c.translate(0, len / 2, 0);
        c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())); c.translate(ax, ay, az);
        cable.push(c);
      }
    }
    const merge = (l: THREE.BufferGeometry[]) => { const g = mergeAll(l); l.forEach((x) => x.dispose()); return g; };
    return { concrete: merge(concrete), steel: merge(steel), cable: merge(cable) };
  }, []);
  useEffect(() => () => { Object.values(parts).forEach((g) => g.dispose()); }, [parts]);
  const mats = useMemo(() => ({
    concrete: new THREE.MeshStandardMaterial({ color: "#a9a59b", roughness: 0.9 }),
    steel: new THREE.MeshStandardMaterial({ color: "#5d6770", roughness: 0.5, metalness: 0.6 }),
    cable: new THREE.MeshStandardMaterial({ color: "#e4e6e8", roughness: 0.4, metalness: 0.5 }),
  }), []);
  const lowQ = quality().far < 800;
  return <group name="perf:bridge">
    <mesh geometry={parts.concrete} material={mats.concrete} castShadow={!lowQ} receiveShadow />
    <mesh geometry={parts.steel} material={mats.steel} castShadow={!lowQ} />
    <mesh geometry={parts.cable} material={mats.cable} />
  </group>;
}

function mergeAll(list: THREE.BufferGeometry[]) {
  let n = 0, m = 0;
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of flat) n += g.attributes["position"]!.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3);
  for (const g of flat) { pos.set(g.attributes["position"]!.array as Float32Array, m * 3); nor.set(g.attributes["normal"]!.array as Float32Array, m * 3); m += g.attributes["position"]!.count; }
  flat.forEach((g, i) => { if (g !== list[i]) g.dispose(); });
  const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.BufferAttribute(pos, 3)); out.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); out.computeBoundingSphere();
  return out;
}

// ---- physics: the land round the character, and the bridge deck ----
/** The land within ~100 m of the character as a fixed triangle mesh (cars, ragdolls, the camera and traffic stand on
 * it), rebuilt every 48 m; and the bridge deck, solid near it. Only outside (or at the edge of) the city. */
export function TerrainPhysics({ state }: { state: GameState }) {
  const [at, setAt] = useState<[number, number] | null>(null);
  useFrame(() => {
    const px = state.pos.x, pz = state.pos.z;
    const near = Math.max(Math.abs(px), Math.abs(pz)) > WORLD_HALF - 120;
    const c: [number, number] | null = near ? [Math.round(px / 48) * 48, Math.round(pz / 48) * 48] : null;
    if ((c?.[0] ?? null) !== (at?.[0] ?? null) || (c?.[1] ?? null) !== (at?.[1] ?? null)) setAt(c);
  });
  const mesh = useMemo(() => {
    if (!at) return null;
    // (The very triangles the land is drawn with — the same grid points, split the same way — so feet, wheels and
    // the drawn ground meet exactly.)
    const R = 104, n = (2 * R) / GRID, verts: number[] = [], idx: number[] = [], i0 = (at[0] - R) / GRID, j0 = (at[1] - R) / GRID;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) verts.push((i0 + i) * GRID, Math.max(-50, gridHeight(i0 + i, j0 + j)), (j0 + j) * GRID);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    return { v: new Float32Array(verts), i: new Uint32Array(idx) };
  }, [at]);
  const nearBridge = !!at && Math.abs(at[0] - BRIDGE_X) < RIVER_W / 2 + BRIDGE_PAST + 150;
  return <>
    {mesh && <RigidBody key={`t${at![0]}:${at![1]}`} type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "ground"; }}>
      <TrimeshCollider args={[mesh.v, mesh.i]} friction={1.1} />
    </RigidBody>}
    {nearBridge && <BridgePhysics />}
    <RockPhysics state={state} />
  </>;
}
/** Every river rock within ~40 m of the character is solid as its own convex hull (tagged "ground": wheels and feet
 *  already ride over them by rockTop, as over a kerb; ragdolls, dropped bikes and the camera meet them here). */
function RockPhysics({ state }: { state: GameState }) {
  const [at, setAt] = useState<[number, number] | null>(null);
  useFrame(() => {
    const px = state.pos.x, pz = state.pos.z;
    const near = px > WORLD_HALF + RIVER_OFF - 400 && (Math.abs(riverOffset(px, pz)) < RIVER_W / 2 + 80 || dirtDist(terrainSeed(), px, pz, 80) < 60);
    const c: [number, number] | null = near ? [Math.floor(px / ROCK_CELL), Math.floor(pz / ROCK_CELL)] : null;
    if ((c?.[0] ?? null) !== (at?.[0] ?? null) || (c?.[1] ?? null) !== (at?.[1] ?? null)) setAt(c);
  });
  const rocks = useMemo(() => { const out: Rock[] = []; if (at) for (let gx = at[0] - 2; gx <= at[0] + 2; gx++) for (let gz = at[1] - 2; gz <= at[1] + 2; gz++) out.push(...rocksInCell(gx, gz)); return out; }, [at]);
  if (!rocks.length) return null;
  return <RigidBody key={`r${at![0]}:${at![1]}`} type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "ground"; }}>
    {rocks.map((r, i) => <ConvexHullCollider key={i} args={[r.tris]} friction={0.9} />)}
  </RigidBody>;
}
function BridgePhysics() {
  // (Every solid part of the bridge — deck, parapets up to the rail's top, end pillars, wing walls, abutments, piers,
  // towers — from the same list that keeps people on foot out of them. Tagged "bridge", not "ground": cars' and bikes'
  // wall tests skip the ground, so a car used to drive straight through the parapets, pillars and wing walls. The
  // deck is laid in tilted pieces following the road's height, so a car driving on it never meets its top as a wall.)
  const seed = terrainSeed();
  const { solids, deck } = useMemo(() => {
    const all = bridgeSolids(), half = RIVER_W / 2 + BRIDGE_PAST, x0 = BRIDGE_X - half, x1 = BRIDGE_X + half;
    const deck: { x: number; y: number; hx: number; tilt: number }[] = [];
    for (let x = x0; x < x1 - 0.01; x += 10) {
      const w = Math.min(10, x1 - x), ya = roadHeight("x", x), yb = roadHeight("x", x + w), tilt = Math.atan2(yb - ya, w);
      deck.push({ x: x + w / 2, y: (ya + yb) / 2, hx: Math.hypot(w, yb - ya) / 2 + 0.02, tilt });
    }
    return { solids: all.filter((s) => !s.deck), deck };
  }, [seed]);
  return <RigidBody type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "bridge"; }}>
    {solids.map((s, i) => <CuboidCollider key={`s${i}`} args={[s.box.hx, (s.y1 - s.y0) / 2, s.box.hz]} position={[s.box.x, (s.y0 + s.y1) / 2, s.box.z]} rotation={[0, s.box.yaw, 0]} />)}
    {deck.map((d, i) => {
      // (A tilted box's top through the deck's surface at both ends: its middle sits 0.71 below, square to the tilt.)
      const c = Math.cos(d.tilt), sn = Math.sin(d.tilt);
      return <CuboidCollider key={`d${i}`} args={[d.hx, 0.71, BRIDGE_HALF]} position={[d.x + 0.71 * sn, d.y - 0.71 * c, MAIN_ROAD_CENTER]} rotation={[0, 0, d.tilt]} />;
    })}
  </RigidBody>;
}
