// Feet flat on the floor.
//
// Each shin has an "ankle" joint (CharacterBody) holding the foot and the foot part of a shoe or sock (clothes3d
// marks them userData.foot; Outfit hangs them on the ankle). levelFeet turns each ankle so the sole lies level with
// the body's ground (the root's own orientation: upright, facing where the body faces) however the leg leans — a
// leg turned in, a stride's back leg, a bent knee — so a shoe never rolls onto its side or tips with the shin. A leg
// held well away from straight down (lying in bed, legs up on the bike's seat) keeps its foot in line with it.

import * as THREE from "three";
import { wornBySlot } from "./clothes";
import type { BodyRig } from "./CharacterBody";

const SHIN = 0.46;
const qShin = new THREE.Quaternion(), qRoot = new THREE.Quaternion(), qWant = new THREE.Quaternion(), ID = new THREE.Quaternion();
const vA = new THREE.Vector3(), vB = new THREE.Vector3();
const POINTED = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, 0, 0));

export const ankleOf = (shin: THREE.Object3D | null | undefined) => shin?.children.find((c) => c.name === "ankle") ?? null;

/** Turns both ankles so the feet lie flat in the body's frame (see the top of the file). */
export function levelFeet(rig: BodyRig) {
  const root = rig.root.current;
  if (!root) return;
  root.getWorldQuaternion(qRoot);
  vB.set(0, -1, 0).applyQuaternion(qRoot);
  for (const shin of [rig.shinL.current, rig.shinR.current]) {
    const ankle = ankleOf(shin);
    if (!shin || !ankle) continue;
    // (Posed onto a vehicle — rigIK sets pointFeet — a raised leg's foot points along it, toes down a little.)
    const rest = root.userData["pointFeet"] ? POINTED : ID;
    ankle.quaternion.copy(rest);
    shin.getWorldQuaternion(qShin);
    // How near straight down (in the body's frame) the shin points: fully level within 45°, none past 75°.
    const c = vA.set(0, -1, 0).applyQuaternion(qShin).dot(vB);
    const w = THREE.MathUtils.smoothstep(c, 0.26, 0.71);
    if (w <= 0) continue;
    qWant.copy(qShin).invert().multiply(qRoot);
    ankle.quaternion.copy(rest).slerp(qWant, w);
  }
}

/** The shoes were made for the old, smaller foot: widened and lengthened (never shrunk, never taller) round the
 * body's own foot so its toes and sides never poke out of them. */
export function shoesOverFoot(ankle: THREE.Object3D, f: THREE.Group) {
  const foot = ankle.children.find((c) => c.name === "foot") as THREE.Mesh | undefined;
  if (!foot?.geometry || !f.children.length) return;
  const g = foot.geometry; if (!g.boundingBox) g.computeBoundingBox();
  foot.updateMatrix();
  const fb = g.boundingBox!.clone().applyMatrix4(foot.matrix);
  const sb = new THREE.Box3(), m = new THREE.Matrix4(), b = new THREE.Box3();
  f.updateMatrix(); f.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(f.matrixWorld).invert();
  f.traverse((o) => {
    const mesh = o as THREE.Mesh; if (!mesh.isMesh) return;
    const gg = mesh.geometry; if (!gg.boundingBox) gg.computeBoundingBox();
    m.multiplyMatrices(inv, mesh.matrixWorld).premultiply(f.matrix);
    sb.union(b.copy(gg.boundingBox!).applyMatrix4(m));
  });
  if (sb.isEmpty()) return;
  const sx = Math.max(1, (fb.max.x - fb.min.x + 0.014) / (sb.max.x - sb.min.x)), sz = Math.max(1, (fb.max.z - fb.min.z + 0.018) / (sb.max.z - sb.min.z));
  if (sx === 1 && sz === 1) return;
  const cx = (sb.min.x + sb.max.x) / 2, cz = (sb.min.z + sb.max.z) / 2, fx = (fb.min.x + fb.max.x) / 2, fz = (fb.min.z + fb.max.z) / 2;
  f.scale.set(sx, 1, sz);
  f.position.x += (sx > 1 ? fx : cx) - cx * sx; f.position.z += (sz > 1 ? fz : cz) - cz * sz;
}

/** Whether the body's own foot is hidden in this outfit: closed shoes and socks are drawn foot-shaped themselves
 * (the real foot, a different shape, would poke through them); sandals and bare feet show it. */
export function footHidden(worn: readonly number[]) {
  const by = wornBySlot(worn);
  return (!!by.shoes && by.shoes.kind !== "sandals") || (!by.shoes && !!by.socks);
}
