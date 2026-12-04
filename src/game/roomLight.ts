import * as THREE from "three";
import { quality } from "./quality";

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
  const near = on.filter((l) => l.light.position.distanceTo(player) < l.light.distance + 0.5)
    .sort((a, b) => a.light.position.distanceToSquared(player) - b.light.position.distanceToSquared(player));
  const redraw = (l: THREE.PointLight) => { l.shadow.needsUpdate = true; l.userData["drawnAt"] = now; };
  // (While a door swings — busy — every lit light is redrawn every frame: a map a frame behind put the moving leaf's
  // shadow where it was, so the door and the walls by it flickered between lit and dark.)
  if (busy) { for (const l of on) redraw(l.light); return; }
  near.forEach((l, i) => { if (i < 2 || (frame + i) % 2 === 0) redraw(l.light); });
  let slow = false;
  for (const l of on) {
    if (l.fresh) { redraw(l.light); continue; }
    if (near.includes(l) || slow) continue;
    if (now - ((l.light.userData["drawnAt"] as number | undefined) ?? -1e9) > 1000) { redraw(l.light); slow = true; }
  }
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
  const e = mesh.matrixWorld.elements;
  wallScale.set(Math.hypot(e[0]!, e[1]!, e[2]!), Math.hypot(e[4]!, e[5]!, e[6]!), Math.hypot(e[8]!, e[9]!, e[10]!));
  const key = `${g.uuid}|${wallScale.x.toFixed(3)},${wallScale.y.toFixed(3)},${wallScale.z.toFixed(3)}|${e[1]!.toFixed(2)},${e[5]!.toFixed(2)},${e[9]!.toFixed(2)}`;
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
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData["noShadow"]) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cast = wallLike(mesh) && mats.every(solid);
    if (cast && !mesh.castShadow) mesh.castShadow = true;
    else if (!cast && !objects && mesh.castShadow) mesh.castShadow = false;
  });
}

