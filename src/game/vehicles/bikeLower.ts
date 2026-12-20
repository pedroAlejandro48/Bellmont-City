// Bikes lowered so a rider's foot reaches the ground flat when stopped.
//
// The motorcycles were modelled with their seats 0.93–1.10 m up — higher than the character's own hips (0.985) —
// so no leg could reach the ground beside them. Rather than re-sculpt each bike, everything above the wheels is
// let down by the bike's DROP (the seat, tank, tail and fairings fully; the steering head, lamp and bars half as
// much), easing in from 0.5 m up so the engine, frame and swingarm stretch to meet it. The wheels and mudguards are
// left as they are. The same warp moves the rider's seat, grips and pegs (bikeModel bikeRider), so the riding pose
// follows the new shape. Coordinates: the bike's build frame — x across, y up (ground 0), z forward.

import * as THREE from "three";
import { plainGeometry } from "../models";

/** How far each bike's seat comes down (m). Seats end up ~0.80–0.85 m from the ground. */
export const BIKE_DROP: Record<string, number> = { corsa: 0.15, vandal: 0.125, strada: 0.2, ridge: 0.26, scooter: 0.06 };

const sm = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

/** How far the point at height `y`, `z` forward comes down on bike `id`. */
export function bikeDrop(id: string, y: number, z: number) {
  const D = BIKE_DROP[id] ?? 0;
  if (!D) return 0;
  if (id === "scooter") return D * sm((y - 0.58) / 0.14) * sm((0.2 - z) / 0.2); // only the seat and the body under it
  return D * sm((y - 0.5) / 0.3) * (0.5 + 0.5 * sm((0.35 - z) / 0.6));
}

const v = new THREE.Vector3(), M = new THREE.Matrix4(), Mi = new THREE.Matrix4();
const done = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry>>();

/**
 * A copy of `geo` (a mesh's geometry) with the warp applied, given the matrix from the mesh's frame to the bike's
 * build frame. Cached per geometry, bike and placement, so copies of the same bike share it.
 */
export function lowerGeometry(geo: THREE.BufferGeometry, toBike: THREE.Matrix4, id: string): THREE.BufferGeometry {
  const key = `${id}|${toBike.elements.map((e) => e.toFixed(4)).join(",")}`;
  let per = done.get(geo);
  const have = per?.get(key);
  if (have) return have;
  // (A loaded model's positions are quantized — normalized integers whose range is the part's own box — so moving
  // them in place clamps anything that leaves that box: warp a float copy.)
  const g = plainGeometry(geo).clone(), pos = g.getAttribute("position") as THREE.BufferAttribute;
  M.copy(toBike); Mi.copy(toBike).invert();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(M);
    v.y -= bikeDrop(id, v.y, v.z);
    v.applyMatrix4(Mi);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  g.computeBoundingSphere(); g.computeBoundingBox();
  g.userData["shared"] = true;
  if (!per) { per = new Map(); done.set(geo, per); }
  per.set(key, g);
  return g;
}

/** Parts that keep their shape (wheels and mudguards). */
const KEEP = /^(rear)?fender|tyre|tire|rim|hub|spoke|disc|wheel/i;
const inKeep = (o: THREE.Object3D, stop: THREE.Object3D) => {
  for (let p: THREE.Object3D | null = o; p && p !== stop; p = p.parent) if (KEEP.test(p.name) || p.userData["wheel"]) return true;
  return false;
};

/** Lowers every mesh under `root` (but wheels and mudguards), `frame` being the bike's build frame's object. */
export function lowerBike(root: THREE.Object3D, frame: THREE.Object3D, id: string) {
  if (!BIKE_DROP[id]) return;
  root.updateMatrixWorld(true); frame.updateMatrixWorld(true);
  const inv = frame.matrixWorld.clone().invert();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || inKeep(m, root)) return;
    m.geometry = lowerGeometry(m.geometry, inv.clone().multiply(m.matrixWorld), id);
  });
}
