// Getting into and out of a car (the approved design page's keys), as poses for rigIK.poseRig in the car's figure
// frame (x forward, y up, z right). Standing just behind the door facing forward, the outer hand takes the handle and
// pulls the door open part way, lets it swing on, steps beside the seat, the inner leg goes in, the body ducks under
// the roof onto the seat, the outer leg follows, sits up, the inner hand takes the door's inside handle and pulls it
// shut (faster than it opened). Getting out is the same backward.

import * as THREE from "three";
import type { Pose } from "./rigIK";
import type { BuiltCar } from "./carModel";
import { IN_KEYS } from "./carDrive";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sm = (k: number) => k * k * (3 - 2 * k);
const lerpV = (a: THREE.Vector3, b: THREE.Vector3, k: number) => a.clone().lerp(b, k);
type Key = { t: number; p: Pose; step?: boolean };

const full = (p: Pose): Required<Pick<Pose, "hip" | "ank">> & Pose => ({
  yaw: 0, lean: 0, head: 0, knee: V(0.3, 1, 0), kneeOut: 0,
  ...p, hand: p.hand ?? [null, null], elb: p.elb ?? [V(-0.3, -1, -0.7), V(-0.3, -1, 0.7)],
});

/** Between keys, eased; a key marked `step` moves the feet one after the other (lifted), never sliding. */
export function posePath(keys: Key[], t: number): Pose {
  if (t <= keys[0]!.t) return keys[0]!.p;
  const last = keys[keys.length - 1]!;
  if (t >= last.t) return last.p;
  let i = 0; while (keys[i + 1]!.t < t) i++;
  const A = full(keys[i]!.p), B = full(keys[i + 1]!.p), raw = (t - keys[i]!.t) / (keys[i + 1]!.t - keys[i]!.t), k = sm(raw);
  const ang = (x = 0, y = 0) => x + (y - x) * k;
  const two = (x: (THREE.Vector3 | null)[], y: (THREE.Vector3 | null)[], def: THREE.Vector3) => [0, 1].map((j) => lerpV(x[j] ?? def, y[j] ?? def, k)) as [THREE.Vector3, THREE.Vector3];
  let ank = two(A.ank, B.ank, A.hip);
  if (keys[i + 1]!.step) {
    const d = [0, 1].map((j) => A.ank[j]!.distanceTo(B.ank[j]!)), first = d[0]! >= d[1]! ? 0 : 1;
    ank = [0, 1].map((j) => { const kj = sm(Math.max(0, Math.min(1, (raw - (j === first ? 0 : 0.48)) / 0.52))), v = lerpV(A.ank[j]!, B.ank[j]!, kj); if (d[j]! > 0.02) v.y += Math.sin(Math.PI * kj) * 0.08; return v; }) as [THREE.Vector3, THREE.Vector3];
  }
  return {
    hip: lerpV(A.hip, B.hip, k), yaw: ang(A.yaw, B.yaw), lean: ang(A.lean, B.lean), head: ang(A.head, B.head), ank,
    hand: two(A.hand!, B.hand!, A.hip), knee: lerpV(A.knee!, B.knee!, k), kneeOut: ang(A.kneeOut, B.kneeOut), elb: two(A.elb!, B.elb!, A.hip),
  };
}

const at = (x: number, z: number, yaw: number, f: number, u: number, r: number) => { const c = Math.cos(yaw), s = Math.sin(yaw); return V(x + f * c + r * s, u, z - f * s + r * c); };
/** Upright, arms hanging straight, facing `yaw` (0 = the car's forward). */
export const stand = (x: number, z: number, yaw: number): Pose => ({
  hip: V(x, 0.985, z), yaw, lean: 0,
  ank: [at(x, z, yaw, 0.03, 0.07, -0.1), at(x, z, yaw, 0.03, 0.07, 0.1)], hand: [at(x, z, yaw, 0.03, 0.835, -0.215), at(x, z, yaw, 0.03, 0.835, 0.215)],
  knee: V(1, 0.1, 0), elb: [V(-1, -0.2, -0.15), V(-1, -0.2, 0.15)],
});

/** The driver's hands on the wheel, turned with it (`turn` radians, + = to the left). */
export function wheelHands(car: BuiltCar, turn: number): [THREE.Vector3, THREE.Vector3] {
  const wc = car.wheelCenter, axis = V(Math.cos(0.38), Math.sin(0.38), 0);
  return [-1, 1].map((k) => V(-0.02, 0, k * 0.17).applyAxisAngle(axis, -turn).add(wc)) as [THREE.Vector3, THREE.Vector3];
}

/** Sitting in seat `i` (0 driver, 1 front right, 2 rear left, 3 rear right). */
export function seatedPose(car: BuiltCar, i: number, turn = 0): Pose {
  const se = car.seats[i]!, hip = se.hip.clone();
  const hand = i === 0 ? wheelHands(car, turn) : [-1, 1].map((k) => hip.clone().add(V(0.3, 0.13, k * 0.13))) as [THREE.Vector3, THREE.Vector3];
  return { hip, lean: -0.08, ank: [se.ank[0].clone(), se.ank[1].clone()], hand, knee: V(0, 1, 0), elb: [V(-0.3, -1, -0.7), V(-0.3, -1, 0.7)] };
}

/** Where someone stands to get in at seat `i` (just behind its door, facing forward), in the figure frame. */
export function outsideSpot(car: BuiltCar, i: number) {
  const d = car.doors[i]!, hw = car.spec.W / 2;
  return V(d.back - 0.3, 0, d.side * (hw + 0.4));
}

/** The keys of getting in at seat `i` (getting out: the same, read backward). Handles are read live off the door. */
export function inKeys(car: BuiltCar, i: number, turn = 0): Key[] {
  const d = car.doors[i]!, s = d.side, se = seatedPose(car, i, turn), hw = car.spec.W / 2, oi = s < 0 ? 0 : 1;
  d.piv.updateMatrix();
  const Ho = d.out.clone().applyMatrix4(d.piv.matrix), Hi = d.inn.clone().applyMatrix4(d.piv.matrix);
  const outside = stand(d.back - 0.3, s * (hw + 0.4), 0);
  const withHand = (p: Pose, h: THREE.Vector3): Pose => ({ ...p, hand: oi === 0 ? [h, p.hand![1]!] : [p.hand![0]!, h] });
  const p1 = withHand(outside, Ho), p2 = outside;
  const door3 = stand(se.hip.x, s * (hw + 0.32), 0);
  const lean4: Pose = { ...door3, hip: V(se.hip.x + 0.02, 0.86, s * (hw + 0.2)), lean: 0.22, head: 0.3, ank: oi === 0 ? [door3.ank[0], se.ank[1]] : [se.ank[0], door3.ank[1]], knee: V(0.6, 1, 0),
    hand: [-1, 1].map((k) => V(se.hip.x + 0.14, 0.74, s * (hw + 0.2) + k * 0.24)) as [THREE.Vector3, THREE.Vector3], elb: [-1, 1].map((k) => V(-0.4, -1, k * 0.25)) as [THREE.Vector3, THREE.Vector3] };
  const outFoot = V(se.ank[oi]!.x - 0.3, 0.07, s * (hw + 0.22));
  const duck: Pose = { ...se, lean: 0.3, head: 0.55, ank: oi === 0 ? [outFoot, se.ank[1]] : [se.ank[0], outFoot], hand: [-1, 1].map((k) => se.hip.clone().add(V(0.28, 0.12, k * 0.15))) as [THREE.Vector3, THREE.Vector3], elb: [-1, 1].map((k) => V(-0.4, -1, k * 0.3)) as [THREE.Vector3, THREE.Vector3], knee: V(0.4, 1, 0) };
  const sitUp: Pose = { ...se, lean: -0.02, head: 0.15, hand: [-1, 1].map((k) => se.hip.clone().add(V(0.25, 0.15, k * 0.15))) as [THREE.Vector3, THREE.Vector3], elb: [-1, 1].map((k) => V(-0.4, -1, k * 0.3)) as [THREE.Vector3, THREE.Vector3] };
  const reach: Pose = { ...sitUp, lean: 0.12, hand: oi === 0 ? [Hi, sitUp.hand![1]!] : [sitUp.hand![0]!, Hi] };
  const T = IN_KEYS;
  return [
    { t: T[0]!, p: outside }, { t: T[1]!, p: p1 }, { t: T[2]!, p: p1 }, { t: T[3]!, p: p2 }, { t: T[4]!, p: door3, step: true }, { t: T[5]!, p: lean4, step: true },
    { t: T[6]!, p: duck, step: true }, { t: T[7]!, p: sitUp, step: true }, { t: T[8]!, p: reach }, { t: T[9]!, p: reach }, { t: T[10]!, p: { ...se, elb: sitUp.elb! } },
  ];
}

/** Swimming out of a sunk car: when the inner hand reaches the door's inside handle, when the door starts to open,
 *  when it's done (s). The body ends floating as Player swims: feet SWIM_OUT_FLOAT under the surface. */
export const SWIM_OUT = { reach: 0.5, open: 0.55, end: 2.9 };
export const SWIM_OUT_FLOAT = 1.42;
/** Where the swimmer ends up beside seat `i` (feet, figure frame; y left to the caller). */
export function swimOutSpot(car: BuiltCar, i: number) {
  const se = car.seats[i]!, s = car.doors[i]!.side;
  return V(se.hip.x, 0, s * (car.spec.W / 2 + 0.8));
}
/** The pose at `t` s into swimming out of seat `i`; `surf` is the hip's height afloat in the figure frame, `keys`
 *  `reach` the pose reaching for the door's inside handle (inKeys' 9th key; it follows the door as it opens). */
export function swimOutPose(car: BuiltCar, i: number, t: number, surf: number, reach: Pose): Pose {
  const se = seatedPose(car, i), s = car.doors[i]!.side, hw = car.spec.W / 2;
  const face = -s * Math.PI / 2, fw = V(Math.cos(face), 0, -Math.sin(face)), side = V(-fw.z, 0, fw.x);
  const body = (hip: THREE.Vector3, lean: number, stroke: number): Pose => ({
    hip, yaw: face, lean, head: -0.25,
    hand: [-1, 1].map((k) => hip.clone().addScaledVector(fw, 0.28 + 0.22 * stroke).addScaledVector(side, k * (0.2 + 0.18 * (1 - stroke))).add(V(0, 0.42, 0))) as [THREE.Vector3, THREE.Vector3],
    elb: [-1, 1].map((k) => V(-0.3, -0.6, k * 0.8)) as [THREE.Vector3, THREE.Vector3],
    ank: [-1, 1].map((k) => hip.clone().addScaledVector(fw, -0.35).addScaledVector(side, k * 0.12).add(V(0, -0.72, 0))) as [THREE.Vector3, THREE.Vector3],
    knee: V(0.6, 1, 0), kneeOut: 0.2,
  });
  const out = swimOutSpot(car, i);
  const mid = body(V(se.hip.x, (se.hip.y + surf) / 2, s * (hw + 0.05)), 0.75, 1);
  const end = body(V(out.x, surf, out.z), 0.35, 0.3);
  return posePath([
    { t: 0, p: { ...se, lean: 0, head: 0.15 } }, { t: SWIM_OUT.reach, p: reach }, { t: SWIM_OUT.open + 0.6, p: reach },
    { t: SWIM_OUT.open + 1.25, p: mid }, { t: SWIM_OUT.end, p: end },
  ], t);
}
