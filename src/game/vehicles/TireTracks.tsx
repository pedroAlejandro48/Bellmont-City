// Draws tyre tracks (tireTracks.ts) and lays new ones from every car and bike — your own and, in a room, the other
// players' — and keeps them on the device per world (IndexedDB "bellmont-tracks"): dirt ones for ever, pavement
// ones until they've faded. The world's key is its seed and whose world it is (the account, a guest, or the room),
// so a restored world keeps its tracks and a new world starts clean.
import { useEffect, useMemo } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import type { GameState } from "../state";
import { floorHeight } from "../config";
import { garageGround } from "../garage";
import { waterAt } from "../terrain";
import { setTracksReady, worldReady } from "../loading";
import { carSpec } from "./carModel";
import { bikeWheels } from "./bikeModel";
import { CHUNK, DRIFT_STRENGTH, OFFROAD_STRENGTH, TRACK_DAY, TRACK_FADE, TrackStore, dirtAt, packTracks, strokeStrip, unpackTracks } from "./tireTracks";

/** How dark a full-strength track makes the ground (its own colour, this much darker). */
const DARK = 0.34;
/** Tracks are drawn as far as the land's finest ground reaches (m), thinning away over the last stretch, so they're
 * always already in the ground you drive toward and none ever pops in. */
const DRAW = 380, THIN = 90;

// ---------- the tread ----------
let treadTex: THREE.CanvasTexture | null = null;
function tread() {
  if (treadTex) return treadTex;
  // Across the tyre (u) × one repeat along it (v): white presses the ground (darker), black is a groove.
  const W = 64, H = 64, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const g = cv.getContext("2d")!;
  g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#000";
  // Shoulder blocks with transverse grooves either side, a zig-zag groove each side of a middle rib.
  for (let k = 0; k < 4; k++) { g.fillRect(0, k * 16 + 6, 13, 4); g.fillRect(W - 13, k * 16 + 14 - 8, 13, 4); }
  g.lineWidth = 3.4; g.strokeStyle = "#000";
  for (const cx of [21, 43]) {
    g.beginPath();
    for (let y = -8; y <= H + 8; y += 8) g.lineTo(cx + ((y / 8) % 2 ? 3 : -3), y);
    g.stroke();
  }
  // Sipes: thin slants across the inner blocks.
  g.lineWidth = 1.2;
  for (let k = 0; k < 8; k++) { g.beginPath(); g.moveTo(25, k * 8 + 2); g.lineTo(39, k * 8 + 6); g.stroke(); }
  // Soft edges so the strip's sides fade into the ground.
  const e = g.createLinearGradient(0, 0, W, 0);
  e.addColorStop(0, "rgba(0,0,0,0.85)"); e.addColorStop(0.07, "rgba(0,0,0,0)"); e.addColorStop(0.93, "rgba(0,0,0,0)"); e.addColorStop(1, "rgba(0,0,0,0.85)");
  g.fillStyle = e; g.fillRect(0, 0, W, H);
  treadTex = new THREE.CanvasTexture(cv);
  treadTex.wrapS = THREE.ClampToEdgeWrapping; treadTex.wrapT = THREE.RepeatWrapping; treadTex.anisotropy = 4;
  return treadTex;
}

let mat: THREE.ShaderMaterial | null = null;
function trackMaterial() {
  if (mat) return mat;
  mat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uNow: { value: 0 }, uTread: { value: null } }]),
    vertexShader: `
      #include <common>
      #include <fog_pars_vertex>
      attribute float aBorn; attribute float aDirt; attribute float aStr;
      uniform float uNow;
      varying vec2 vUv; varying float vA;
      void main() {
        vUv = uv;
        float k = clamp((uNow - aBorn - ${TRACK_DAY.toFixed(1)}) / ${TRACK_FADE.toFixed(1)}, 0.0, 1.0);
        vA = aStr * (aDirt > 0.5 ? 1.0 : 1.0 - k * k * (3.0 - 2.0 * k));
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float far = length(mvPosition.xyz);
        vA *= 1.0 - smoothstep(${(DRAW - THIN).toFixed(1)}, ${DRAW.toFixed(1)}, far);
        // (Drawn a hair nearer along the line of sight, more the farther: never swallowed by the ground it lies on.)
        mvPosition.xyz *= 1.0 - min(0.005, far * 0.00002);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D uTread;
      varying vec2 vUv; varying float vA;
      void main() {
        float t = texture2D(uTread, vUv).r;
        float a = vA * (0.3 + 0.7 * t) * ${DARK.toFixed(3)};
        if (a < 0.004) discard;
        gl_FragColor = vec4(0.0, 0.0, 0.0, a);
        #include <fog_fragment>
        #ifdef USE_FOG
          gl_FragColor = vec4(0.0, 0.0, 0.0, a * (1.0 - fogFactor));
        #endif
      }`,
    transparent: true, depthWrite: false, fog: true, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
  });
  mat.uniforms["uTread"]!.value = tread();
  return mat;
}

/** One chunk's tracks as one mesh. */
function chunkGeometry(store: TrackStore, ck: string) {
  const list = store.chunks.get(ck) ?? [];
  const strips = list.filter((st) => st.p.length >= 6).map((st) => ({ st, s: strokeStrip(st) }));
  const nv = strips.reduce((a, b) => a + b.s.n * 2, 0), ni = strips.reduce((a, b) => a + (b.s.n - 1) * 6, 0);
  const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), born = new Float32Array(nv), dirt = new Float32Array(nv), str = new Float32Array(nv);
  const idx = new Uint32Array(ni);
  let v = 0, i = 0;
  for (const { st, s } of strips) {
    const tile = Math.max(0.25, st.w * 1.6);
    for (let k = 0; k < s.n * 2; k++) {
      pos[(v + k) * 3] = s.pos[k * 3]!; pos[(v + k) * 3 + 1] = s.pos[k * 3 + 1]! + 0.03; pos[(v + k) * 3 + 2] = s.pos[k * 3 + 2]!;
      uv[(v + k) * 2] = s.side[k]!; uv[(v + k) * 2 + 1] = s.along[k]! / tile;
      born[v + k] = st.born; dirt[v + k] = st.dirt ? 1 : 0; str[v + k] = st.s * s.ends[k]!;
    }
    for (let q = 0; q < s.n - 1; q++) {
      const a = v + q * 2;
      idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], i); i += 6;
    }
    v += s.n * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setAttribute("aBorn", new THREE.BufferAttribute(born, 1));
  geo.setAttribute("aDirt", new THREE.BufferAttribute(dirt, 1));
  geo.setAttribute("aStr", new THREE.BufferAttribute(str, 1));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

// ---------- kept on the device ----------
function idb(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    try {
      const r = indexedDB.open("bellmont-tracks", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("w");
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch { res(null); }
  });
}
async function loadTracks(key: string) {
  const db = await idb(); if (!db) return [];
  return new Promise<ReturnType<typeof unpackTracks>>((res) => {
    try { const r = db.transaction("w").objectStore("w").get(key); r.onsuccess = () => res(unpackTracks(r.result)); r.onerror = () => res([]); } catch { res([]); }
  });
}
async function saveTracks(key: string, store: TrackStore) {
  const db = await idb(); if (!db) return;
  try { db.transaction("w", "readwrite").objectStore("w").put(packTracks(store.all()), key); } catch { /* */ }
}

const ground = (x: number, z: number, y: number) => garageGround(x, z, y) ?? floorHeight(x, z);
const V = new THREE.Vector3();

export function TireTracks({ state }: { state: GameState }) {
  const scene = useThree((s) => s.scene);
  const store = useMemo(() => new TrackStore(), []);
  const meshes = useMemo(() => new Map<string, THREE.Mesh>(), []);
  const io = useMemo(() => ({ key: "", loaded: false, savedAt: 0, prunedAt: 0, liveAt: 0, prev: new Map<string, { x: number; z: number; t: number }>() }), []);
  const material = useMemo(trackMaterial, []);
  // (One tiny mesh always in the scene, so the tracks' drawing code is built with everything else while loading.)
  const warm = useMemo(() => {
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    for (const n of ["aBorn", "aDirt", "aStr"]) g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(3), 1));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2));
    const m = new THREE.Mesh(g, material); m.position.y = -1000; m.frustumCulled = false; return m;
  }, [material]);
  useEffect(() => () => { for (const m of meshes.values()) { scene.remove(m); m.geometry.dispose(); } meshes.clear(); }, [meshes, scene]);
  useEffect(() => {
    const flush = () => { if (io.loaded && store.changed) { store.changed = false; void saveTracks(io.key, store); } };
    const vis = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", vis); window.addEventListener("pagehide", flush);
    return () => { flush(); document.removeEventListener("visibilitychange", vis); window.removeEventListener("pagehide", flush); };
  }, [io, store]);

  if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __tracks?: unknown }).__tracks = store;
  useFrame(({ camera, clock }) => {
    const now = state.elapsed, seed = state.worldSeed, t = clock.elapsedTime;
    material.uniforms["uNow"]!.value = now;
    // ----- which world's tracks -----
    const key = `${state.roomCode ? `room:${state.roomCode}` : state.account?.id ?? "guest"}:${seed}`;
    if (key !== io.key) {
      if (io.loaded && store.changed) void saveTracks(io.key, store);
      const old = io.key; io.key = key; io.loaded = false;
      if (old) { store.chunks.clear(); for (const ck of meshes.keys()) store.dirty.add(ck); }
      void loadTracks(key).then((list) => { if (io.key !== key) return; store.merge(list); store.prune(state.elapsed); io.loaded = true; });
    }
    if (io.loaded && store.changed && t - io.savedAt > 10) { io.savedAt = t; store.changed = false; void saveTracks(io.key, store); }
    if (t - io.prunedAt > 30) { io.prunedAt = t; store.prune(now); }

    // ----- laying them -----
    const lay = (k: string, x: number, y: number, z: number, drifting: boolean, width: number, touching: boolean) => {
      const dirt = touching && waterAt(x, z, y) < 0.05 && dirtAt(x, z, y, seed);
      const s = !touching || waterAt(x, z, y) >= 0.05 ? 0 : drifting ? DRIFT_STRENGTH : dirt ? OFFROAD_STRENGTH : 0;
      store.tyre(k, x, y, z, s, width, dirt, now);
    };
    const seen = new Set<string>();
    /** A car's four tyres: its middle, heading, wheel places (along, across), the height its body rides at. */
    const car = (k: string, px: number, py: number, pz: number, yaw: number, wheels: { x: number; z: number }[], width: number, drifting: boolean, air: boolean, body: (x: number, z: number) => number) => {
      seen.add(k);
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
      wheels.forEach((w, n) => {
        const x = px + fx * w.x + rx * w.z, z = pz + fz * w.x + rz * w.z, g = ground(x, z, py);
        // (A tyre leaves a track only while it's on the ground: in the air, or hanging over a drop, it doesn't.)
        lay(`${k}#${n}`, x, g, z, drifting, width, !air && body(w.x, w.z) - g <= 0.17);
      });
    };
    state.cars.forEach((run, i) => {
      const spec = carSpec(run.model), hw = spec.W / 2 - 0.15, fa = spec.wb / 2;
      const wheels = run.view?.built.wheels.map((w) => ({ x: w.x, z: w.z })) ?? [{ x: fa, z: -hw }, { x: fa, z: hw }, { x: -fa, z: -hw }, { x: -fa, z: hw }];
      const drifting = !!run.drift && Math.abs(run.drift.beta) > 0.06;
      car(`c${i}`, run.pos.x, run.pos.y, run.pos.z, run.yaw, wheels, Math.max(0.14, spec.W * 0.12), drifting, !!run.air,
        (x, z) => run.susp.h + x * Math.sin(run.susp.p) - z * Math.sin(run.susp.r));
    });
    // Other players' cars: drifting is seen as sliding (moving well off the way the car points).
    for (const [peer, list] of state.remoteCars) list.forEach((w, i) => {
      if (!w[0]) return;
      const spec = carSpec(w[0]), k = `r${peer}|${i}`, hw = spec.W / 2 - 0.15, fa = spec.wb / 2;
      const pv = io.prev.get(k), x = w[1], y = w[2], z = w[3], yaw = w[4];
      io.prev.set(k, { x, z, t });
      let drifting = false;
      if (pv && t > pv.t) {
        const dx = x - pv.x, dz = z - pv.z, v = Math.hypot(dx, dz) / (t - pv.t);
        if (v > 5) drifting = Math.abs(dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.hypot(dx, dz) > 0.2;
      }
      const g = ground(x, z, y);
      car(k, x, y, z, yaw, [{ x: fa, z: -hw }, { x: fa, z: hw }, { x: -fa, z: -hw }, { x: -fa, z: hw }], Math.max(0.14, spec.W * 0.12), drifting, Math.abs(y - g) > 0.3, () => g);
    });
    /** A bike's two tyres, one behind the other. */
    const bike = (k: string, x: number, y: number, z: number, yaw: number, model: string | null | undefined, touching: boolean) => {
      seen.add(k);
      const w = bikeWheels(model), fx = Math.sin(yaw), fz = Math.cos(yaw);
      for (const [n, along, r] of [[0, w.rz, w.rr], [1, w.fz, w.fr]] as const) {
        const wx = x + fx * along, wz = z + fz * along, g = ground(wx, wz, y);
        lay(`${k}#${n}`, wx, g, wz, false, Math.max(0.09, r * 0.55), touching && y - g < 0.35);
      }
    };
    const b = state.scooter;
    if (b.id !== null && !b.fallen) bike("b", b.pos.x, b.pos.y, b.pos.z, b.yaw, state.life.bike, !b.susp?.air);
    for (const [peer, rb] of state.remoteBikes) {
      if (rb.down) continue;
      const p = rb.obj.getWorldPosition(V), k = `rb${peer}`, pv = io.prev.get(k);
      io.prev.set(k, { x: p.x, z: p.z, t });
      if (!pv || Math.hypot(p.x - pv.x, p.z - pv.z) < 0.02) { seen.add(k); continue; }
      bike(k, p.x, p.y, p.z, Math.atan2(p.x - pv.x, p.z - pv.z), rb.model, true);
    }
    // (A vehicle gone this frame ends its tracks.)
    for (const k of io.prev.keys()) if (!seen.has(k)) io.prev.delete(k);

    // ----- drawing: every chunk the land's fine ground reaches is part of it, built long before you get there -----
    const px = camera.position.x / CHUNK - 0.5, pz = camera.position.z / CHUNK - 0.5, reach = DRAW / CHUNK + 1;
    const away = (ck: string) => { const c = ck.indexOf(","); return Math.max(Math.abs(Number(ck.slice(0, c)) - px), Math.abs(Number(ck.slice(c + 1)) - pz)); };
    for (const [ck, m] of meshes) if (!store.chunks.has(ck) || away(ck) > reach + 1) { scene.remove(m); m.geometry.dispose(); meshes.delete(ck); }
    const build = (ck: string) => {
      store.dirty.delete(ck);
      const old = meshes.get(ck);
      if (!store.chunks.has(ck)) { if (old) { scene.remove(old); old.geometry.dispose(); meshes.delete(ck); } return; }
      const geo = chunkGeometry(store, ck);
      if (old) { old.geometry.dispose(); old.geometry = geo; }
      else { const m = new THREE.Mesh(geo, material); m.renderOrder = 2; m.name = "tyre-tracks"; meshes.set(ck, m); scene.add(m); }
    };
    // Chunks not drawn yet (nearest first, a few milliseconds a frame; all of them at once behind the loading sign).
    const wait: { ck: string; d: number }[] = [];
    for (const ck of store.chunks.keys()) if (!meshes.has(ck)) { const d = away(ck); if (d <= reach) wait.push({ ck, d }); }
    if (wait.length) {
      wait.sort((a, b) => a.d - b.d);
      const until = performance.now() + (worldReady() ? 3 : 60);
      for (const w of wait) { build(w.ck); if (performance.now() > until) break; }
    }
    if (io.loaded && !wait.length) setTracksReady();
    // The chunks being laid in: rebuilt ~7 times a second.
    if (t - io.liveAt >= 0.14 && store.dirty.size) {
      io.liveAt = t;
      for (const ck of [...store.dirty]) { if (meshes.has(ck) || !store.chunks.has(ck)) build(ck); else if (away(ck) > reach) store.dirty.delete(ck); }
    }
  });
  return <primitive object={warm} />;
}
