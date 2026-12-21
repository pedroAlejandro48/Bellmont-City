// The side stand every bike has (the Vespetta and the bought motorcycles alike), on the bike's right side.
//
// In the bike's model frame (x across — the right is −x —, y up, z forward; the ground under the wheels at y 0).
// One end is bolted to the frame (`pivot`) and the stand turns about it: down, it points out to the right and down
// at a slant, long enough that with the bike leaning PARK_LEAN onto it its foot is on the ground; up, it lies along
// the bike pointing backward. `k` is 1 down, 0 up; in between it swings through the shortest turn about the pivot.

import * as THREE from "three";

/** How far a parked bike leans onto its stand (to the right: the model's +z roll). */
export const PARK_LEAN = 0.14;
/** How far a stopped rider leans the bike onto the right foot. */
export const FOOT_LEAN = 0.16;

export type StandSpec = { pivot: THREE.Vector3; down: THREE.Vector3; up: THREE.Vector3; len: number };

/** The most a stopped rider leans the bike to get the foot flat on the ground from the seat. */
export const FOOT_LEAN_MAX = 0.32;
/**
 * How far a leaning bike's origin is raised: nothing while it's ridden or stood (it leans about its tyres' contact,
 * so the wheels stay on the ground), only as it goes over toward lying on its side (its width holds it up).
 */
export function leanLift(lean: number) {
  const t = Math.max(0, Math.min(1, (Math.abs(lean) - 0.6) / (Math.PI / 2 - 0.6)));
  return 0.3 * t * t * (3 - 2 * t);
}
/** Where the ground is (model y) at model x `x` with the bike leaning `lean` (raised as bikeWorld raises it). */
export function groundY(x: number, lean: number) {
  const lift = leanLift(lean);
  return (-lift - x * Math.sin(lean)) / Math.cos(lean);
}

function spec(pivot: [number, number, number], footX: number, footZ: number): StandSpec {
  const p = new THREE.Vector3(...pivot);
  const foot = new THREE.Vector3(footX, groundY(footX, PARK_LEAN) + 0.012, footZ);
  const d = foot.clone().sub(p), len = d.length();
  return { pivot: p, down: d.normalize(), up: new THREE.Vector3(0.04, 0.1, -1).normalize(), len };
}

/** The Vespetta's (under the floorboard's right edge) and the motorcycles' (under the frame by the footpeg). */
export const SCOOTER_STAND = spec([-0.17, 0.3, -0.08], -0.4, -0.18);
export const MOTO_STAND = spec([-0.13, 0.3, -0.1], -0.42, -0.2);
export const standOf = (bike: string | null | undefined) => (!bike || bike === "scooter" ? SCOOTER_STAND : MOTO_STAND);

const Y_DOWN = new THREE.Vector3(0, -1, 0);
/** The stand's turn (its rod along local −y) at `k`. */
export function standQuat(s: StandSpec, k: number, out = new THREE.Quaternion()) {
  const qd = new THREE.Quaternion().setFromUnitVectors(Y_DOWN, s.down), qu = new THREE.Quaternion().setFromUnitVectors(Y_DOWN, s.up);
  return out.slerpQuaternions(qu, qd, Math.max(0, Math.min(1, k)));
}
/** Where the stand's foot is (model frame) at `k`. */
export function standFoot(s: StandSpec, k: number, out = new THREE.Vector3()) {
  return out.set(0, -s.len, 0).applyQuaternion(standQuat(s, k)).add(s.pivot);
}

/** The stand as meshes: a group at the pivot to turn with standQuat (a bolt, the rod, a little foot plate). */
export function buildStand(s: StandSpec, mat: THREE.Material) {
  const g = new THREE.Group(); g.position.copy(s.pivot); g.name = "kickstand";
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.016, s.len, 10), mat); rod.position.y = -s.len / 2; g.add(rod);
  const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.04, 12), mat); bolt.rotation.z = Math.PI / 2; g.add(bolt);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.04), mat); foot.position.y = -s.len + 0.004; g.add(foot);
  g.traverse((o) => { o.castShadow = true; o.userData["noBake"] = true; });
  g.quaternion.copy(standQuat(s, 1));
  return g;
}

const e01 = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
/**
 * The kick (q 0..1): the right foot goes from its peg to the stand's foot plate (w rising), pushes it — the stand
 * turning up with it — and comes back to the peg. Returns the stand's k and how far the foot is on the plate.
 * `down` true plays it the other way (pushing the stand down off the peg).
 */
export function kick(q: number, down = false) {
  const w = e01(q / 0.35) * (1 - e01((q - 0.72) / 0.28));
  const push = e01((q - 0.3) / 0.42);
  return { k: down ? push : 1 - push, w };
}
