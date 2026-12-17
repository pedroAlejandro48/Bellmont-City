import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { RigidBody, TrimeshCollider, CuboidCollider } from "@react-three/rapier";
import * as THREE from "three";
import { WORLD_HALF, RIVER_W, BRIDGE_X, BRIDGE_PAST, MAIN_ROAD_CENTER } from "./config";
import { terrainHeight, naturalHeight, setTerrainSeed, terrainSeed, riverOffset, riverX, WATER_Y, SNOW_LINE, outside, roadHeight, BRIDGE_HALF } from "./terrain";
import { worldReady } from "./loading";
import type { GameState } from "./state";
import { quality } from "./quality";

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
    H[j * W + i] = level === 0 ? terrainHeight(x, z) : naturalOrRoad(x, z);
  }
  const verts = (n + 1) * (n + 1), edge = 4 * n;
  const pos = new Float32Array((verts + edge + 4) * 3), nor = new Float32Array((verts + edge + 4) * 3), col = new Float32Array((verts + edge + 4) * 3);
  const c = new THREE.Color();
  const vi = (i: number, j: number) => j * (n + 1) + i;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = x0 + i * step, z = z0 + j * step, h = H[(j + 1) * W + i + 1]!;
    const dx = (H[(j + 1) * W + i + 2]! - H[(j + 1) * W + i]!) / (2 * step), dz = (H[(j + 2) * W + i + 1]! - H[j * W + i + 1]!) / (2 * step);
    const k = vi(i, j) * 3, len = Math.hypot(dx, 1, dz);
    pos[k] = x; pos[k + 1] = h - 0.04; pos[k + 2] = z;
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
/** Coarse rings: the land, with the roads' own height along their lines (so a far road isn't under a hill). */
const naturalOrRoad = (x: number, z: number) => (outside(x, z) <= 0 ? 0 : terrainHeight(x, z));

/** Where a coarser ring must leave the land to the finer one: the finer ring's square of chunks (grid: its corner
 * x, z, the chunk size, how many across) and, per chunk, whether it is built and shown (1) — only those are cut
 * out, so until a near chunk is built the coarse land under it still shows (no hole to see through). */
// (The 49 flags are bits of two ints — a uniform float[49] took 49 uniform slots, more than phones have room for
// beside the lights, so the land's drawing code failed to build there.)
type Hole = { grid: THREE.Vector4; mask: Int32Array };
const HOLE_N = 7; // (2 × ring + 1 of the two finer rings: 49 bits of the shader's uMask)
function terrainMaterial(level: number, hole: Hole, detail: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, map: detail, fog: true });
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
    for (const m of mats) { const u = m.userData["u"] as { uR: { value: number }; uR0: { value: number } }; u.uR.value = far * 0.997; u.uR0.value = far * 0.92; }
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
      const cx = riverX(z), dz = 0.00022 * (z - MAIN_ROAD_CENTER), len = Math.hypot(1, dz);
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
  const geo = useMemo(() => { const g = new THREE.IcosahedronGeometry(1, 1); const p = g.attributes["position"]!;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.22 * Math.sin(x * 5.1 + z * 3.3) * Math.cos(y * 4.2); p.setXYZ(i, x * k, y * k * 0.62, z * k); }
    g.computeVertexNormals(); return g; }, []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#6e6458", roughness: 0.95, flatShading: true }), []);
  const [cell, setCell] = useState<[number, number] | null>(null);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useEffect(() => {
    const m = mesh.current; if (!m || !cell) return;
    const o = new THREE.Object3D(), c = new THREE.Color(); let n = 0;
    for (let gx = cell[0] - 9; gx <= cell[0] + 9 && n < ROCK_MAX; gx++) for (let gz = cell[1] - 9; gz <= cell[1] + 9 && n < ROCK_MAX; gz++) {
      let h = (Math.imul(gx, 73856093) ^ Math.imul(gz, 19349663) ^ terrainSeedHash()) >>> 0;
      const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0; h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0; return ((h ^= h >>> 16) >>> 0) / 4294967296; };
      for (let k = 0; k < 4 && n < ROCK_MAX; k++) {
        const x = gx * 20 + rnd() * 20, z = gz * 20 + rnd() * 20, r = 0.15 + rnd() ** 3 * 1.4;
        const bed = naturalHeight(x, z);
        if (bed > WATER_Y + 0.3 || Math.abs(riverOffset(x, z)) > RIVER_W / 2) continue;
        o.position.set(x, bed - r * 0.25, z); o.rotation.set(rnd() * 0.4, rnd() * 6.28, rnd() * 0.4); o.scale.set(r * (0.8 + rnd() * 0.5), r, r * (0.8 + rnd() * 0.5)); o.updateMatrix();
        m.setMatrixAt(n, o.matrix); c.setHSL(0.08 + rnd() * 0.04, 0.12 + rnd() * 0.1, 0.24 + rnd() * 0.16); m.setColorAt(n, c); n++;
      }
    }
    m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.computeBoundingSphere();
  }, [cell]);
  useFrame(() => {
    const near = Math.abs(riverOffset(state.pos.x, state.pos.z)) < RIVER_W / 2 + 260;
    if (mesh.current) mesh.current.visible = near;
    if (!near) return;
    const cx = Math.round(state.pos.x / 60) * 3, cz = Math.round(state.pos.z / 60) * 3;
    if (!cell || cell[0] !== cx || cell[1] !== cz) setCell([cx, cz]);
  });
  return <instancedMesh ref={mesh} args={[geo, mat, ROCK_MAX]} receiveShadow frustumCulled={false} />;
}
const terrainSeedHash = () => Math.imul(terrainSeed() | 0, 2654435761) | 0;

// ---- the bridge ----
/** The cable-stayed bridge carrying the +x road over the river: a deck with sidewalks and railings, two towers in
 * the river with fans of cables to both edges, and piers under the approaches. One mesh per material. */
function Bridge() {
  const parts = useMemo(() => {
    const half = RIVER_W / 2 + BRIDGE_PAST, x0 = BRIDGE_X - half, x1 = BRIDGE_X + half, zc = MAIN_ROAD_CENTER, W = BRIDGE_HALF;
    const concrete: THREE.BufferGeometry[] = [], steel: THREE.BufferGeometry[] = [], cable: THREE.BufferGeometry[] = [], walk: THREE.BufferGeometry[] = [];
    const box = (list: THREE.BufferGeometry[], w: number, h: number, d: number, x: number, y: number, z: number) => { const b = new THREE.BoxGeometry(w, h, d); b.translate(x, y, z); list.push(b); };
    const deckY = (x: number) => roadHeight("x", x);
    // The deck in 10 m pieces (it follows the road's height at the approaches), sidewalks either side.
    for (let x = x0; x < x1; x += 10) {
      const y = deckY(x + 5);
      box(concrete, 10.02, 1.4, 2 * W, x + 5, y - 0.72, zc);
      for (const s of [-1, 1]) {
        box(walk, 10.02, 0.2, 2.4, x + 5, y + 0.1, zc + s * (W - 1.2));
        // The railing: posts, a top rail and two lower rails.
        box(steel, 0.08, 1.1, 0.08, x + 5, y + 0.75, zc + s * (W - 0.08));
        for (const ry of [0.45, 0.8, 1.25]) box(steel, 10.02, ry === 1.25 ? 0.07 : 0.04, ry === 1.25 ? 0.1 : 0.04, x + 5, y + 0.2 + ry, zc + s * (W - 0.08));
      }
    }
    // Piers under the approaches and the main span (down to the land or the river's bed).
    for (let x = x0 + 20; x < x1; x += 60) {
      if (Math.abs(x - BRIDGE_X) < 150) continue;
      const top = deckY(x) - 1.4, bottom = Math.min(naturalHeight(x, zc), WATER_Y) - 3;
      if (top - bottom < 1) continue;
      for (const s of [-1, 1]) box(concrete, 1.6, top - bottom, 1.6, x, (top + bottom) / 2, zc + s * (W - 3));
      box(concrete, 2.2, 1.2, 2 * W - 2, x, top - 0.6, zc);
    }
    // Two towers (an H of two legs and cross-beams), each in the river, with cables fanning to the deck.
    const TOWER = 62;
    for (const tx of [BRIDGE_X - 130, BRIDGE_X + 130]) {
      const base = naturalHeight(tx, zc) - 3, y = deckY(tx), top = y + TOWER;
      for (const s of [-1, 1]) box(concrete, 2.6, top - base, 2.6, tx, (top + base) / 2, zc + s * (W + 1.6));
      for (const by of [y - 2.2, y + TOWER * 0.55, top - 3]) box(concrete, 2.4, 2, 2 * W + 3.2, tx, by, zc);
      for (const s of [-1, 1]) for (const dir of [-1, 1]) for (let k = 1; k <= 12; k++) {
        const ax = tx + dir * (8 + k * 9.5), ay = deckY(ax) + 1.25, az = zc + s * (W - 0.1);
        const bx = tx + dir * 0.6, by = top - 4 - k * 1.6, bz = zc + s * (W + 1.6);
        const a = new THREE.Vector3(ax, ay, az), b = new THREE.Vector3(bx, by, bz), len = a.distanceTo(b);
        const c = new THREE.CylinderGeometry(0.06, 0.06, len, 5); c.translate(0, len / 2, 0);
        c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())); c.translate(ax, ay, az);
        cable.push(c);
      }
    }
    const merge = (l: THREE.BufferGeometry[]) => { const g = mergeAll(l); l.forEach((x) => x.dispose()); return g; };
    return { concrete: merge(concrete), steel: merge(steel), cable: merge(cable), walk: merge(walk) };
  }, []);
  useEffect(() => () => { Object.values(parts).forEach((g) => g.dispose()); }, [parts]);
  const mats = useMemo(() => ({
    concrete: new THREE.MeshStandardMaterial({ color: "#a9a59b", roughness: 0.9 }),
    steel: new THREE.MeshStandardMaterial({ color: "#5d6770", roughness: 0.5, metalness: 0.6 }),
    cable: new THREE.MeshStandardMaterial({ color: "#e4e6e8", roughness: 0.4, metalness: 0.5 }),
    walk: new THREE.MeshStandardMaterial({ color: "#8f8c86", roughness: 0.95 }),
  }), []);
  const lowQ = quality().far < 800;
  return <group name="perf:bridge">
    <mesh geometry={parts.concrete} material={mats.concrete} castShadow={!lowQ} receiveShadow />
    <mesh geometry={parts.walk} material={mats.walk} receiveShadow />
    <mesh geometry={parts.steel} material={mats.steel} />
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
    const R = 104, S = 4, n = (2 * R) / S, verts: number[] = [], idx: number[] = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = at[0] - R + i * S, z = at[1] - R + j * S; verts.push(x, Math.max(-50, naturalUnderDeck(x, z)), z); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, d = a + n + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    return { v: new Float32Array(verts), i: new Uint32Array(idx) };
  }, [at]);
  const nearBridge = !!at && Math.abs(at[0] - BRIDGE_X) < RIVER_W / 2 + BRIDGE_PAST + 150;
  return <>
    {mesh && <RigidBody key={`t${at![0]}:${at![1]}`} type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "ground"; }}>
      <TrimeshCollider args={[mesh.v, mesh.i]} friction={1.1} />
    </RigidBody>}
    {nearBridge && <BridgePhysics />}
  </>;
}
/** The land itself under the bridge (the deck is its own collider). */
const naturalUnderDeck = (x: number, z: number) => (Math.abs(x - BRIDGE_X) < RIVER_W / 2 + BRIDGE_PAST && Math.abs(z - MAIN_ROAD_CENTER) < BRIDGE_HALF + 1 ? naturalHeight(x, z) : terrainHeight(x, z));
function BridgePhysics() {
  const half = RIVER_W / 2 + BRIDGE_PAST, pieces = useMemo(() => {
    const out: { x: number; y: number }[] = [];
    for (let x = BRIDGE_X - half; x < BRIDGE_X + half; x += 20) out.push({ x: x + 10, y: roadHeight("x", x + 10) });
    return out;
  }, [half]);
  return <RigidBody type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "ground"; }}>
    {pieces.map((p) => <CuboidCollider key={p.x} args={[10.05, 0.7, BRIDGE_HALF]} position={[p.x, p.y - 0.7, MAIN_ROAD_CENTER]} />)}
    {pieces.map((p) => [-1, 1].map((s) => <CuboidCollider key={`${p.x}r${s}`} args={[10.05, 0.65, 0.06]} position={[p.x, p.y + 0.65, MAIN_ROAD_CENTER + s * (BRIDGE_HALF - 0.08)]} />))}
  </RigidBody>;
}
