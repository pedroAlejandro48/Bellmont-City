// Feet flat on the floor.
//
// Each shin has an "ankle" joint (CharacterBody) holding the foot and the foot part of a shoe or sock (clothes3d
// marks them userData.foot; Outfit hangs them on the ankle). levelFeet turns each ankle so the sole lies level with
// the body's ground (the root's own orientation: upright, facing where the body faces) however the leg leans — a
// leg turned in, a stride's back leg, a bent knee — so a shoe never rolls onto its side or tips with the shin. A leg
// held well away from straight down (lying in bed, legs up on the bike's seat) keeps its foot in line with it.

import * as THREE from "three";
import type { BodyRig } from "./CharacterBody";

const SHIN = 0.46;
const qShin = new THREE.Quaternion(), qRoot = new THREE.Quaternion(), qWant = new THREE.Quaternion(), ID = new THREE.Quaternion();
const vA = new THREE.Vector3(), vB = new THREE.Vector3();
const POINTED = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, 0, 0));

export const ankleOf = (shin: THREE.Object3D | null | undefined) => shin?.children.find((c) => c.name === "ankle") ?? null;

/** Turns both ankles so the feet lie flat in the body's frame (see the top of the file). */
/** (`tilt`, in the body's own frame: the ground's slope, so soles lie along a hillside instead of level.) */
export function levelFeet(rig: BodyRig, tilt?: THREE.Quaternion | null, only?: THREE.Object3D | null) {
  const root = rig.root.current;
  if (!root) return;
  root.getWorldQuaternion(qRoot);
  vB.set(0, -1, 0).applyQuaternion(qRoot);
  for (const shin of [rig.shinL.current, rig.shinR.current]) {
    const ankle = ankleOf(shin);
    if (!shin || !ankle || (only && shin !== only)) continue;
    // (Posed onto a vehicle — rigIK sets pointFeet — a raised leg's foot points along it, toes down a little.)
    const rest = root.userData["pointFeet"] ? POINTED : ID;
    ankle.quaternion.copy(rest);
    shin.getWorldQuaternion(qShin);
    // How near straight down (in the body's frame) the shin points: fully level within 45°, none past 75°.
    const c = vA.set(0, -1, 0).applyQuaternion(qShin).dot(vB);
    const w = THREE.MathUtils.smoothstep(c, 0.26, 0.71);
    if (w <= 0) continue;
    qWant.copy(qShin).invert().multiply(qRoot);
    if (tilt) qWant.multiply(tilt);
    ankle.quaternion.copy(rest).slerp(qWant, w);
  }
}

