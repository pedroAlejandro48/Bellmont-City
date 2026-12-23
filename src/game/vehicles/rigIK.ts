// Posing a CharacterBody by where its parts should be (the vehicle design page's rig.pose, on the game's body).
//
// Everything is given in a "figure frame" (a vehicle's own frame: x forward, y up, z to the right — so the left is
// −z), passed as that frame's matrix to the world. The body's root is placed (hips at `hip`, turned `yaw` from facing
// +x), the torso leans (and twists), the head nods (and turns), then each leg is bent by two-bone IK so its ankle
// reaches `ank[i]` with the knee toward `knee` (+ `kneeOut` to its own side), and each arm so its hand reaches
// `hand[i]` with the elbow toward `elb[i]` (both hints in the body's own frame: x forward, y up, z right).
// Index 0 is the left leg/arm, 1 the right — as in CharacterBody (thighL is the one at +x of the hips).

import * as THREE from "three";
import type { BodyRig } from "../CharacterBody";
import { ankleOf } from "../feet";

export type Pose = {
  hip: THREE.Vector3;
  yaw?: number; lean?: number; twist?: number; head?: number; headYaw?: number | null;
  ank: [THREE.Vector3, THREE.Vector3];
  hand?: [THREE.Vector3 | null, THREE.Vector3 | null];
  knee?: THREE.Vector3; kneeOut?: number;
  /** Each knee's own direction (figure frame), blended over the shared `knee` hint by `kneePW` (default 1). */
  kneeP?: [THREE.Vector3, THREE.Vector3]; kneePW?: number;
  elb?: [THREE.Vector3, THREE.Vector3];
  /** The hands must get there (grips, a rider's shoulders): the torso leans further forward until both reach. */
  reach?: boolean;
  /** The torso bent sideways about the frame's forward axis (radians, + toward the right): −the bike's lean keeps it
   * upright in the world while the bike leans onto the foot. */
  side?: number;
  /** The soles turned toes-up this far from level (radians, in the frame) whatever the legs do — feet on pedals. */
  footTilt?: number;
};

const DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), q1 = new THREE.Quaternion(), qPar = new THREE.Quaternion();
const vS = new THREE.Vector3(), vP = new THREE.Vector3(), vQ = new THREE.Vector3();

/** Two-bone IK: from a joint at `a` to reach `c` with bones l1, l2, bending toward `hint`; returns [middle joint, end]. */
export function ik(a: THREE.Vector3, c0: THREE.Vector3, l1: number, l2: number, hint: THREE.Vector3): [THREE.Vector3, THREE.Vector3] {
  const dir = c0.clone().sub(a);
  let d = dir.length();
  dir.normalize();
  let c = c0;
  if (d > l1 + l2 - 0.002) { d = l1 + l2 - 0.002; c = a.clone().addScaledVector(dir, d); }
  d = Math.max(d, Math.abs(l1 - l2) + 0.01);
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const side = hint.clone().addScaledVector(dir, -hint.dot(dir));
  if (side.lengthSq() < 1e-8) side.set(0, 1, 0).addScaledVector(dir, -dir.y);
  side.normalize();
  const mid = a.clone().addScaledVector(dir, along).addScaledVector(side, h);
  return [mid, a.clone().addScaledVector(dir, d)];
}

/** The figure frame's direction for a vector given in the body's own frame (x forward, y up, z right) at `yaw`. */
export function bodyDir(yaw: number, v: THREE.Vector3) {
  const f = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), rt = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  return f.multiplyScalar(v.x).addScaledVector(UP, v.y).addScaledVector(rt, v.z);
}

const POINTED = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.75, 0, 0));

/**
 * Poses `rig` (see the top of the file). `frame` maps the figure frame to the world. The body's height scale (its
 * root's scale, set by Outfit) is kept: bone lengths and the hips' height scale with it.
 */
export function poseRig(rig: BodyRig, frame: THREE.Matrix4, o: Pose) {
  const root = rig.root.current, hips = rig.hips.current, torso = rig.torso.current, head = rig.head.current;
  if (!root || !hips || !torso || !head) return;
  const sc = root.scale.y || 1, yaw = o.yaw ?? 0;
  const thigh = [rig.thighL.current, rig.thighR.current], shin = [rig.shinL.current, rig.shinR.current];
  const arm = [rig.armL.current, rig.armR.current], fore = [rig.foreL.current, rig.foreR.current];
  const inv = m2.copy(frame).invert();
  const toFrame = (obj: THREE.Object3D, out = new THREE.Vector3()) => obj.getWorldPosition(out).applyMatrix4(inv);
  const aim = (bone: THREE.Object3D, target: THREE.Vector3) => {
    const w = target.clone().applyMatrix4(frame), d = w.sub(bone.getWorldPosition(vP));
    bone.parent!.getWorldQuaternion(qPar);
    d.applyQuaternion(qPar.invert()).normalize();
    bone.quaternion.setFromUnitVectors(DOWN, d);
    bone.updateMatrixWorld(true);
  };
  // The root: its world transform is the frame's times (hips at `hip`, turned to face `yaw`).
  m1.compose(vS.set(o.hip.x, o.hip.y - 0.95 * sc, o.hip.z), q1.setFromAxisAngle(UP, yaw + Math.PI / 2), vQ.setScalar(1));
  m1.premultiply(frame);
  if (root.parent) { root.parent.updateMatrixWorld(true); m1.premultiply(m2.copy(root.parent.matrixWorld).invert()); }
  m1.decompose(root.position, root.quaternion, vQ);
  inv.copy(frame).invert();
  hips.position.y = 0.95;
  const qSide = new THREE.Quaternion().setFromAxisAngle(FWD, o.side ?? 0);
  const setTorso = (lean: number) => { torso.rotation.set(lean, o.twist ?? 0, 0); if (o.side) torso.quaternion.premultiply(qSide); };
  setTorso(o.lean ?? 0);
  head.rotation.set(-(o.lean ?? 0) * 0.5 + (o.head ?? 0), o.headYaw != null ? o.headYaw : -(o.twist ?? 0) * 0.7, 0);
  root.updateMatrixWorld(true);
  // (Hands that must hold on: lean on until both shoulders are within an arm's length — 0.3 + 0.28 less a little —
  // of their hands, whatever the bike, the rider's height or the steering.)
  if (o.reach && o.hand) {
    const reach = 0.565 * sc;
    for (let n = 0, lean = o.lean ?? 0; n < 30; n++) {
      let short = 0;
      for (let i = 0; i < 2; i++) { const up = arm[i], h = o.hand[i]; if (up && h) short = Math.max(short, toFrame(up).distanceTo(h) - reach); }
      if (short <= 0) break;
      lean += Math.min(0.08, Math.max(0.015, short * 1.6));
      if (lean > 1.25) break;
      setTorso(lean);
      head.rotation.x = -lean * 0.5 + (o.head ?? 0);
      torso.updateMatrixWorld(true);
    }
  }
  const kneeHint = o.knee ?? new THREE.Vector3(0.3, 1, 0);
  for (let i = 0; i < 2; i++) {
    const s = i ? 1 : -1, th = thigh[i], sh = shin[i];
    if (th && sh) {
      const hj = toFrame(th);
      let kh = bodyDir(yaw, kneeHint.clone().add(new THREE.Vector3(0, 0, s * (o.kneeOut ?? 0))));
      const kp = o.kneeP?.[i];
      if (kp) kh = kh.normalize().lerp(kp.clone().normalize(), o.kneePW ?? 1);
      const [kn, an] = ik(hj, o.ank[i]!, 0.46 * sc, 0.46 * sc, kh);
      aim(th, kn); aim(sh, an);
    }
    const up = arm[i], lo = fore[i];
    if (up && lo) {
      const sp = toFrame(up);
      const hand = o.hand?.[i] ?? o.hip.clone().add(bodyDir(yaw, new THREE.Vector3(0.3, 0.2, s * 0.13)));
      const eh = bodyDir(yaw, o.elb?.[i] ?? new THREE.Vector3(-0.3, -1, s * 0.7));
      const [el, hp] = ik(sp, hand, 0.3 * sc, 0.28 * sc, eh);
      aim(up, el); aim(lo, hp);
    }
  }
  root.userData["pointFeet"] = true;
  root.userData["footTilt"] = o.footTilt ?? null;
}

/** Where a body part is, in the figure frame. */
export function partAt(obj: THREE.Object3D | null, frame: THREE.Matrix4, out = new THREE.Vector3()) {
  if (!obj) return out.set(0, 0, 0);
  return obj.getWorldPosition(out).applyMatrix4(m1.copy(frame).invert());
}

export { ankleOf, POINTED };
