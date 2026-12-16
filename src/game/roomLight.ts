import * as THREE from "three";
import { quality } from "./quality";
import { BODY_ROOTS } from "./bodyRegistry";

/**
 * Room lights that stay in their room. A ceiling light casts shadows (not on Low), so walls, doors and furniture
 * stop it: a living-room light never lights the bedroom through the wall, only through an open door. Its shadows are
 * redrawn by hand (updateRoomShadows), a light at a time, and only while it's on — so a switched-off light costs
 * nothing. castShadow never changes once mounted, so the drawing code never has to be rebuilt.
 */
const OFF_KEY = "bellmont-room-shadows-off";
let caps: boolean | null = null;
/** How many shadowed room lights the GPU has room for (0: none). Most Windows PCs (Chrome/Edge on Direct3D) report
 * 16 texture units: two shadowed lights fit there (each takes one sampler in every lit material); 32+ take the
 * full pool. Without any, lights would shine through walls — LightPool then only lights your own room. */
let tier = 0;
export function roomShadowCount(full: number): number {
  if (!roomShadowsOK()) return 0;
  return tier >= 2 ? full : tier >= 1 ? 2 : 1;
}
/**
 * Whether room lights may cast shadows here. Each shadowed point light takes a cube-map sampler and a block of
 * uniforms in every lit material; phones and small GPUs (16 texture units, a few hundred uniform vectors) run out,
 * and then no lit material builds at all — nothing solid is drawn, only the sky. So only on GPUs with room to
 * spare, and never again on a device where a shader once failed to build (roomShadowsFailed).
 */
export function roomShadowsOK(): boolean {
  if (!quality().shadows) return false;
  return gpuRoom();
}
/** (The GPU's part, checked once: the device speed can change mid-game.) */
function gpuRoom(): boolean {
  if (caps !== null) return caps;
  caps = false;
  try {
    if (localStorage.getItem(OFF_KEY) === "1") return caps;
  } catch { /* no storage: just the check below */ }
  try {
    const c = document.createElement("canvas"), gl = c.getContext("webgl2");
    if (gl) {
      const tex = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) as number, uni = gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS) as number;
      // (Phones: 16 units and a few hundred uniform vectors — room for one shadowed light, the rest plain.)
      tier = tex >= 32 && uni >= 1024 ? 2 : tex >= 16 && uni >= 1024 ? 1 : tex >= 16 && uni >= 200 ? 0.5 : 0;
      // (Audit builds: localStorage bellmont-room-tier forces a tier, to check smaller GPUs' light pools.)
      if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") { const t = localStorage.getItem("bellmont-room-tier"); if (t !== null) tier = Number(t); }
      caps = tier > 0;
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch { caps = false; }
  return caps;
}
/** A shader failed to build while room lights cast shadows: never use them on this device again (true if that's
 * new, so the game can start over without them). */
export function roomShadowsFailed(): boolean {
  if (!roomShadowsOK()) return false;
  try { localStorage.setItem(OFF_KEY, "1"); } catch { /* ignore */ }
  caps = false;
  return true;
}

/** How much of a lamp's light its shadow takes away (1 = all). */
export const ROOM_SHADOW = 0.6;
/** How much of a room's whole lamp light one shadow takes away (LightPool sets each lamp's shadow.intensity from it). */
export const SHADOW_SHARE = 0.3;
export function roomShadow(distance: number) {
  if (!roomShadowsOK()) return { userData: { always: true } };
  return {
    castShadow: true,
    userData: { always: true },
    "shadow-mapSize-width": 512,
    "shadow-mapSize-height": 512,
    "shadow-camera-near": 0.05,
    "shadow-camera-far": distance,
    // (Small bias: the map holds the far faces of walls and slabs, so a bigger one let light past a wall's far
    // face — bright strips along the next room's ceiling where it meets the wall.)
    "shadow-bias": -0.0004,
    "shadow-normalBias": 0.012,
    "shadow-radius": 3,
    // (Each lamp's shadow takes away only part of its light, so where two lamps' shadows meet it's darker still.)
    "shadow-intensity": ROOM_SHADOW,
    "shadow-autoUpdate": false,
  } as const;
}

/** A ceiling light that is on this frame, offered to the light pool (LightPool) — `id` keeps it on the same light
 * from frame to frame. Lights that are off are simply not offered (so switching one off is instant). */
export type Fixture = { id: string; x: number; y: number; z: number; distance: number; power: number; color?: string; decay?: number;
  /** The room it's in (an apartment's "hall" / "main" / "bed" / "bath", the car…): without shadows only the room
   * you're in (state.lightRoom) is lit, so no light comes through a wall. */
  room?: string;
  /** Lit even without shadows from outside its room (a room seen through an open door, the elevator through its
   * doors) — then only on the `cut` side of that doorway (lightCut.ts). */
  plainOK?: boolean; cut?: { x: number; z: number; nx: number; nz: number };
  /** Always among the lights taken (the room you're in, the room beyond a door being opened). */
  must?: boolean;
  /** Taken before other fixtures (metres of nearness added when the pool chooses). */
  pri?: number };
/** Every ceiling light's brightness and reach (the bedroom's, which looked right, with more reach). */
export const LAMP = { power: 2.6, distance: 10, decay: 1.0 } as const;
/** The pool: shadowed lights (they stay in their rooms by their shadows) and plain ones (only for lights in the
 * room you're in, or cut at a doorway). */
export function poolSizes(full: number): { shadowed: number; plain: number } {
  if (!roomShadowsOK()) return { shadowed: 0, plain: 4 };
  // (Low: at most two shadowed lights, the rest plain.)
  if (quality().shadowMap <= 1024 && tier >= 1) return { shadowed: 2, plain: 3 };
  // (Phones: two — a room's two lamps, ceiling and bedside or the living room's pair, each cast their own shadow;
  // Low keeps one.)
  return tier >= 2 ? { shadowed: full, plain: 0 } : tier >= 1 ? { shadowed: 2, plain: 3 } : quality().shadowMap <= 1024 ? { shadowed: 1, plain: 3 } : { shadowed: 2, plain: 3 };
}
let offered: Fixture[] = [];
/** Offer a lit ceiling light for this frame. */
export function lightFixture(f: Fixture) { offered.push(f); }
/** Everything offered since the last call (one frame's worth from each source, whatever order they run in). */
export function takeFixtures(): Fixture[] { const out = offered; offered = []; return out; }

/**
 * Which of the pool's lights get their shadows redrawn this frame. Static things only need a redraw now and then,
 * but your own shadow on a wall has to move with you: a light that reaches the player is redrawn every frame (the
 * two nearest; any others every other frame), one that has just come on or moved at once, and the rest about once
 * a second (one a frame at most).
 */
export function updateRoomShadows(lights: { light: THREE.PointLight; fresh: boolean }[], player: THREE.Vector3, frame: number, now: number, busy = false) {
  const on = lights.filter((l) => l.light.castShadow && l.light.intensity > 0);
  // Every lit light is asked for every frame; installShadowSkip drops the ones where nothing in reach moved, so a
  // swinging door's shadow and the light round it are always live (characters cast none: they never force a redraw).
  void player; void frame; void busy;
  for (const l of on) { l.light.shadow.needsUpdate = true; l.light.userData["drawnAt"] = now; }
}

/** Whether a mesh may block light: not see-through glass, not a glowing lamp or a sign drawn unlit. */
function solid(m: THREE.Material): boolean {
  if (m.transparent || m.opacity < 1 || !m.visible) return false;
  if ((m as THREE.MeshBasicMaterial).isMeshBasicMaterial) return false;
  const e = m as THREE.MeshStandardMaterial;
  if (e.emissive && e.emissiveIntensity > 0.3 && (e.emissive.r + e.emissive.g + e.emissive.b) > 1.2) return false;
  return true;
}

/** Every solid thing under `root` casts and takes shadows (from the sun, the moon and the room lights). */
export function shadowEverything(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData["noShadow"]) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const ok = mats.every(solid);
    mesh.receiveShadow = true;
    if (ok) mesh.castShadow = quality().objectShadows || wallLike(mesh);
  });
}

const wallScale = new THREE.Vector3(), wallAxis = new THREE.Vector3();
/** A wall, a strip of wall over a doorway, a floor or ceiling slab, or a door leaf: thin one way (≤ 0.3 m). Upright
 *  ones at least 0.9 m long and 0.25 m the other way; lying ones (slabs) at least 2 m both ways — so table tops,
 *  shelves and posts don't count. On Low only these cast shadows, so a room's light stays in its room and comes in
 *  round an opening door. */
export function wallLike(mesh: THREE.Mesh): boolean {
  const g = mesh.geometry;
  if (!g || (mesh as THREE.InstancedMesh).isInstancedMesh || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return false;
  // (Baked walls — many wall pieces fused into one mesh, bake.ts — keep the answer their pieces had.)
  if (typeof mesh.userData["bakedWall"] === "boolean") return mesh.userData["bakedWall"] as boolean;
  const e = mesh.matrixWorld.elements;
  wallScale.set(Math.hypot(e[0]!, e[1]!, e[2]!), Math.hypot(e[4]!, e[5]!, e[6]!), Math.hypot(e[8]!, e[9]!, e[10]!));
  // (The answer is kept with the mesh while its shape, size and tilt stay the same — a plain number compare: this runs
  // over every mesh in the scene every so often, and building a text key for each was a hitch on phones.)
  const key = g.id * 7.31 + Math.round(wallScale.x * 1000) * 1.13 + Math.round(wallScale.y * 1000) * 2.71 + Math.round(wallScale.z * 1000) * 3.37 + Math.round(e[1]! * 100) * 5.03 + Math.round(e[5]! * 100) * 6.17 + Math.round(e[9]! * 100) * 7.93;
  if (mesh.userData["wallKey"] === key) return mesh.userData["wallLike"] as boolean;
  if (!g.boundingBox) g.computeBoundingBox();
  const bb = g.boundingBox!;
  const d = [0, 1, 2].map((i) => ({ i, n: Math.abs((bb.max.getComponent(i) - bb.min.getComponent(i)) * wallScale.getComponent(i)) })).sort((a, b) => a.n - b.n);
  const thin = d[0]!, mid = d[1]!, big = d[2]!;
  // Which way the thin side points in the world: across (an upright wall or door) or up (a slab).
  wallAxis.set(e[thin.i * 4]!, e[thin.i * 4 + 1]!, e[thin.i * 4 + 2]!).normalize();
  const lying = Math.abs(wallAxis.y) > 0.7;
  const ok = thin.n <= 0.3 && (lying ? mid.n >= 2 : big.n >= 0.9 && mid.n >= 0.25);
  mesh.userData["wallKey"] = key; mesh.userData["wallLike"] = ok;
  return ok;
}

/** Every so often over the whole scene: every solid wall-like piece casts shadows (also ones drawn outside the
 *  floors' groups: the hallway's long wall, strips over doorways — light came over doors), and on Low nothing else
 *  does (characters, furniture, props stop). */
export function wallShadowPass(root: THREE.Object3D) {
  const objects = quality().objectShadows;
  // (Only what's shown: something hidden draws no shadow, and is seen to at the next pass once it shows.)
  root.traverseVisible((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData["noShadow"]) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cast = wallLike(mesh) && mats.every(solid);
    if (cast && !mesh.castShadow) mesh.castShadow = true;
    else if (!cast && !objects && mesh.castShadow) mesh.castShadow = false;
  });
}


/**
 * Room-light shadows redrawn only when they'd come out different. A light's shadow map is a picture of what's
 * within its reach; while none of that has moved, changed shape, been hidden or shown since it was last drawn, a
 * redraw makes the very same picture. So just before the frame's shadows are drawn (the scene's onBeforeRender:
 * every matrix is up to date by then), each map asked for is checked against a fingerprint of the things in its
 * reach — their place, turn, size, shape version and whether they're shown — and dropped if nothing changed.
 * The list of what's within reach (with REACH_MARGIN to spare) is rebuilt every LIST_FRAMES frames.
 */
const REACH_MARGIN = 3, LIST_FRAMES = 12;
type Watch = { cands: THREE.Mesh[]; listedAt: number; at: THREE.Vector3; drawnSig: number | null; force: boolean };
const watched = new Map<THREE.PointLight, Watch>();
let skipFrame = 0;
const wsC = new THREE.Vector3();

/** The pool's shadowed lights; `force` makes the next redraw happen whatever (moved, new fixture, new reach). */
export function watchShadow(light: THREE.PointLight, force = false) {
  let w = watched.get(light);
  if (!w) watched.set(light, (w = { cands: [], listedAt: -1e9, at: new THREE.Vector3(1e9, 0, 0), drawnSig: null, force: true }));
  if (force) w.force = true;
}

/** Characters (players, NPCs, staff, the ragdoll) cast no room-light shadows: a point light's shadow draws each mesh
 *  with its customDistanceMaterial, and this one writes nothing (the sun's and moon's use customDepthMaterial, so
 *  they still shadow characters). Marked just before any room-light shadow is drawn, so new clothes and hair count. */
const NO_LAMP = new THREE.MeshDistanceMaterial({ colorWrite: false, depthWrite: false });
function markCharacters() {
  for (const r of BODY_ROOTS) r.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.customDistanceMaterial !== NO_LAMP) { m.customDistanceMaterial = NO_LAMP; m.userData["noLamp"] = true; }
  });
}

function relist(scene: THREE.Object3D, lights: [THREE.PointLight, Watch][]) {
  for (const [, w] of lights) w.cands = [];
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.castShadow || m.userData["noLamp"]) return;
    let c: THREE.Vector3, r: number;
    const inst = m as THREE.InstancedMesh;
    if (inst.isInstancedMesh) {
      if (!inst.boundingSphere) inst.computeBoundingSphere();
      c = wsC.copy(inst.boundingSphere!.center).applyMatrix4(m.matrixWorld); r = inst.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis();
    } else {
      const g = m.geometry; if (!g) return;
      if (!g.boundingSphere) g.computeBoundingSphere();
      c = wsC.copy(g.boundingSphere!.center).applyMatrix4(m.matrixWorld); r = g.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis();
    }
    // (Skinned or morphing shapes can reach past their sphere: always listed.)
    const anyway = (m as THREE.SkinnedMesh).isSkinnedMesh || !!m.morphTargetInfluences;
    for (const [L, w] of lights) if (anyway || c.distanceTo(L.position) < L.distance + 0.5 + r + REACH_MARGIN) w.cands.push(m);
  });
  for (const [L, w] of lights) { w.listedAt = skipFrame; w.at.copy(L.position); }
}

function fingerprint(cands: THREE.Mesh[]): number {
  let h = cands.length;
  for (let i = 0; i < cands.length; i++) {
    const m = cands[i]!, e = m.matrixWorld.elements;
    let shown = 1;
    for (let o: THREE.Object3D | null = m; o; o = o.parent) if (!o.visible) { shown = 0; break; }
    const g = m.geometry, inst = m as THREE.InstancedMesh;
    const pos = g?.attributes["position"] as THREE.BufferAttribute | undefined;
    const k = i + 1.618;
    h += k * (e[0]! * 0.37 + e[1]! * 0.71 + e[2]! * 1.13 + e[4]! * 1.31 + e[5]! * 1.79 + e[6]! * 2.03 + e[8]! * 2.39 + e[9]! * 2.71 + e[10]! * 3.07
      + e[12]! * 3.37 + e[13]! * 3.83 + e[14]! * 4.19 + shown * 5.03 + (m.castShadow ? 5.77 : 0) + (pos?.version ?? 0) * 0.0117 + (g?.index?.version ?? 0) * 0.0131
      + (Number.isFinite(g.drawRange.count) ? g.drawRange.count * 1e-7 : 0) + (inst.isInstancedMesh ? inst.instanceMatrix.version * 0.0173 + inst.count * 0.0191 : 0))
      + (Array.isArray(m.material) ? 0 : (m.material as THREE.Material).visible ? 6.11 : 0) + (g ? g.id * 1e-4 : 0);
  }
  return h;
}

/** Hooked onto the scene once: drops the redraws that would change nothing. */
export function installShadowSkip(scene: THREE.Scene) {
  if (scene.userData["shadowSkip"]) return;
  scene.userData["shadowSkip"] = true;
  const before = scene.onBeforeRender.bind(scene);
  scene.onBeforeRender = (...a: Parameters<THREE.Scene["onBeforeRender"]>) => {
    before(...a);
    // (Mirrors draw the scene again inside a frame: only the first drawing of a frame decides.)
    const live = [...watched].filter(([L]) => L.castShadow && L.parent);
    for (const [L] of watched) if (!L.parent) watched.delete(L);
    const asked = live.filter(([L]) => L.shadow.needsUpdate);
    if (!asked.length) return;
    markCharacters();
    skipFrame++;
    const stale = asked.filter(([L, w]) => skipFrame - w.listedAt >= LIST_FRAMES || w.at.distanceToSquared(L.position) > 1e-6);
    if (stale.length) relist(scene, stale);
    const st = (scene.userData["shadowStats"] ??= { asked: 0, skipped: 0, forced: 0, why: {} as Record<string, number> }) as { asked: number; skipped: number; forced: number; why: Record<string, number> };
    for (const [L, w] of asked) {
      st.asked++;
      const sig = fingerprint(w.cands);
      if (!w.force && !!L.shadow.map && Number.isFinite(sig) && w.drawnSig === sig) { L.shadow.needsUpdate = false; st.skipped++; continue; }
      if (w.force) st.forced++;
      else if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") {
        // (Audit builds: which things changed since the last drawing.)
        const prev = (w as Watch & { parts?: Map<THREE.Mesh, number> }).parts, now = new Map<THREE.Mesh, number>();
        for (const m of w.cands) now.set(m, fingerprint([m]));
        if (prev) for (const [m, v] of now) if (prev.get(m) !== v) { let n = m.name || ""; for (let o = m.parent; o && n.split("/").length < 4; o = o.parent) if (o.name) n = o.name + "/" + n; n += m.geometry.type + (m.userData["noLamp"] ? '!' : '') + '@' + Math.round(wsC.setFromMatrixPosition(m.matrixWorld).distanceTo(L.position)); st.why[n] = (st.why[n] ?? 0) + 1; }
        (w as Watch & { parts?: Map<THREE.Mesh, number> }).parts = now;
      }
      w.drawnSig = sig; w.force = false;
    }
  };
}
