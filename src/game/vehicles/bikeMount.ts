// Getting on and off a bike, and sitting on it — rider and passenger alike (the vehicle design page's mount).
//
// All in the bike's figure frame (x forward, y up, z right; the left is −z; the ground at y 0). Getting on from the
// bike's side `side` (+1 left, −1 right): standing beside the seat facing the bike, the near foot steps up onto its
// footpeg (the hips rise as high as this bike needs), the far leg goes out straight behind and circles over the tail
// — always above the seats — onto the far peg while the whole body turns to face forward (the torso leading), and the
// body settles into the seat. Off is the same path backward (always on the right). Before that, a short walk from
// wherever E was pressed to the spot beside the seat.

import * as THREE from "three";
import type { Pose } from "./rigIK";
import { bodyDir } from "./rigIK";
import { leanLift } from "./kickstand";

/** One bike's seats, pegs and grips in its figure frame: [x, y] or [x, y, |z|]. */
export type BikeSeats = {
  seat: [number, number]; pass: [number, number];
  feet: [number, number, number]; pfeet: [number, number, number];
  grip: [number, number, number];
  /** The front's steering pivot [x, y] (grips turn about it). */
  pivot: [number, number];
  lean: number; plean: number;
};

/** The moped everyone starts with (Scooter.tsx's model). */
export const SCOOTER_SEATS: BikeSeats = { seat: [-0.05, 0.81], pass: [-0.47, 0.82], feet: [0.22, 0.45, 0.16], pfeet: [-0.2, 0.52, 0.25], grip: [0.46, 1.1, 0.36], pivot: [0.65, 0.28], lean: 0.04, plean: 0.18 };

/** How long getting on takes (the walk up included), and getting off. */
export const MOUNT_WALK = 0.45, MOUNT_MOVE = 1.8, MOUNT_SECONDS = MOUNT_WALK + MOUNT_MOVE, DISMOUNT_SECONDS = MOUNT_MOVE;
/** The passenger's own move (a little slower: a longer swing over the rider's back). */
export const PILLION_MOVE = 2.3, PILLION_SECONDS = MOUNT_WALK + PILLION_MOVE;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const e01 = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const lerp = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);

/** The grips where the steering puts them. */
export function grips(R: BikeSeats, steer: number): [THREE.Vector3, THREE.Vector3] {
  const c = Math.cos(steer), s = Math.sin(steer);
  return [-1, 1].map((k) => {
    const dx = R.grip[0] - R.pivot[0], dz = k * R.grip[2];
    // (A turn about +y: x' = x cos + z sin, z' = −x sin + z cos.)
    return V(R.pivot[0] + dx * c + dz * s, R.grip[1], -dx * s + dz * c);
  }) as [THREE.Vector3, THREE.Vector3];
}

/** The rider seated, hands on the grips (or, backing up, the left hand back on the passenger seat). */
export function riderSeated(R: BikeSeats, steer = 0, back = 0): Pose {
  const g = grips(R, steer);
  if (back > 0) { g[0].lerp(V(-0.5, 0.85, -0.2), back); g[0].y += Math.sin(back * Math.PI) * 0.18; }
  return {
    hip: V(R.seat[0] - 0.02, R.seat[1] + 0.09, 0), lean: R.lean, twist: back * 0.65, headYaw: back * 1.05,
    ank: [V(R.feet[0], R.feet[1], -R.feet[2]), V(R.feet[0], R.feet[1], R.feet[2])], hand: g,
    knee: V(1, 0.5, 0), kneeOut: 0.5, elb: [V(-0.2, -1, -1.2), V(-0.2, -1, 1.2)], reach: back < 0.5,
  };
}

/** The passenger seated behind, hands on the rider's shoulders (given in the figure frame), or on their own lap. */
export function passengerSeated(R: BikeSeats, shoulders: [THREE.Vector3, THREE.Vector3] | null): Pose {
  const hip = V(R.pass[0], R.pass[1] + 0.09, 0);
  const hand: [THREE.Vector3, THREE.Vector3] = shoulders ? [shoulders[0].clone().add(V(-0.03, 0.085, 0)), shoulders[1].clone().add(V(-0.03, 0.085, 0))]
    : [hip.clone().add(V(0.3, 0.05, -0.15)), hip.clone().add(V(0.3, 0.05, 0.15))];
  return {
    hip, lean: R.plean, ank: [V(R.pfeet[0], R.pfeet[1], -R.pfeet[2]), V(R.pfeet[0], R.pfeet[1], R.pfeet[2])], hand,
    knee: V(1, 0.4, 0), kneeOut: 0.9, elb: [V(0, -1, -1.4), V(0, -1, 1.4)], reach: !!shoulders,
  };
}

/** Blends two poses (angles and points). */
export function blendPose(A: Pose, B: Pose, f: number): Pose {
  const n = (x: number | null | undefined) => x ?? 0;
  const two = (a: (THREE.Vector3 | null)[] | undefined, b: (THREE.Vector3 | null)[] | undefined, def: THREE.Vector3[]) =>
    [0, 1].map((j) => lerp(a?.[j] ?? def[j]!, b?.[j] ?? def[j]!, f)) as [THREE.Vector3, THREE.Vector3];
  return {
    hip: lerp(A.hip, B.hip, f), yaw: n(A.yaw) + (n(B.yaw) - n(A.yaw)) * f, lean: n(A.lean) + (n(B.lean) - n(A.lean)) * f,
    twist: n(A.twist) + (n(B.twist) - n(A.twist)) * f, head: n(A.head) + (n(B.head) - n(A.head)) * f,
    headYaw: (A.headYaw ?? -n(A.twist) * 0.7) + ((B.headYaw ?? -n(B.twist) * 0.7) - (A.headYaw ?? -n(A.twist) * 0.7)) * f,
    ank: two(A.ank, B.ank, [A.hip, A.hip]), hand: two(A.hand, B.hand, [A.hip, A.hip]),
    knee: lerp(A.knee ?? V(0.3, 1, 0), B.knee ?? V(0.3, 1, 0), f), kneeOut: n(A.kneeOut) + (n(B.kneeOut) - n(A.kneeOut)) * f,
    reach: !!((A.reach && f < 0.999) || (B.reach && f > 0.001)),
    elb: two(A.elb, B.elb, [V(-0.3, -1, -0.7), V(-0.3, -1, 0.7)]),
  };
}

/** Standing upright at `hip` (ground level), facing `yaw`, arms hanging. */
export function standing(x: number, z: number, yaw: number, feetApart = 0.1): Pose {
  const at = (f: number, u: number, r: number) => V(x, u, z).add(bodyDir(yaw, V(f, 0, r)));
  return {
    hip: V(x, 0.985, z), yaw, lean: 0,
    ank: [at(0.03, 0.07, -feetApart), at(0.03, 0.07, feetApart)], hand: [at(0.03, 0.83, -0.215), at(0.03, 0.83, 0.215)],
    knee: V(1, 0.1, 0), elb: [V(-1, -0.2, -0.15), V(-1, -0.2, 0.15)],
  };
}

/**
 * The move on (k 0..1; off plays it from 1 down to 0) from side `side`, ending in `seated`. `peg` is this seat's
 * footpegs, `hands` where the hands go once on (grips, or the rider's shoulders), `hipX` the body's hip half-width.
 */
export function mountPose(R: BikeSeats, seated: Pose, peg: [number, number, number], hands: [THREE.Vector3, THREE.Vector3], k: number, side: number, hipX: number): Pose {
  const sx = seated.hip.x, lat = (v: number) => -side * v, near = side > 0 ? 0 : 1, far = 1 - near;
  const topY = Math.max(R.seat[1], R.pass[1]) + 0.05, H = topY + 0.14, raise = Math.max(0, H - 0.95);
  const step = e01(k / 0.25), u = e01((k - 0.18) / 0.52), f = e01((k - 0.62) / 0.38);
  const yaw0 = -side * Math.PI / 2, turnK = e01((u - 0.04) / 0.72), bodyYaw = yaw0 * (1 - turnK);
  const nearGround = V(sx + 0.15, 0.07, lat(0.5)), farGround = V(sx - 0.12, 0.07, lat(0.5));
  const nearPeg = V(peg[0], peg[1], lat(peg[2])), farPeg = V(peg[0], peg[1], lat(-peg[2]));
  const nearFoot = lerp(nearGround, nearPeg, step); nearFoot.y += Math.sin(Math.PI * step) * 0.12;
  const hipUp = V(sx, 0.95 + raise, lat(0.3));
  const hip = lerp(lerp(V(sx + 0.015, 0.985, lat(0.5)), hipUp, step), V(sx, 0.95 + raise, lat(0)), u);
  const path = new THREE.CatmullRomCurve3([farGround, V(sx - 0.55, H - 0.5, lat(0.6)), V(sx - 0.85, H, lat(0.12)), V(sx - 0.6, H - 0.05, lat(-0.4)), farPeg], false, "centripetal");
  let farFoot = u <= 0 ? farGround.clone() : u >= 1 ? farPeg.clone() : path.getPoint(u);
  // (The swinging leg kept straight: the foot held at almost the leg's full length from its own hip joint.)
  if (u > 0 && u < 1) {
    const hj = hip.clone().add(bodyDir(bodyYaw, V(0, 0, (far ? 1 : -1) * hipX)));
    const from = farFoot.clone().sub(hj), len = from.length(), k2 = e01(u / 0.05) * (1 - e01((u - 0.9) / 0.1));
    farFoot = hj.addScaledVector(from.divideScalar(len), len + (0.917 - len) * k2);
  }
  const ank: [THREE.Vector3, THREE.Vector3] = [V(0, 0, 0), V(0, 0, 0)];
  ank[near] = nearFoot; ank[far] = farFoot;
  const tw = -yaw0 * 0.32 * Math.sin(Math.PI * e01((u - 0.02) / 0.8));
  const w = e01(k / 0.3);
  const hang = [-1, 1].map((s2) => V(sx + 0.015, 0.83, lat(0.5)).add(bodyDir(yaw0, V(0.03, 0, s2 * 0.215))));
  const mnt: Pose = {
    hip, yaw: bodyYaw, twist: tw, headYaw: tw * 0.5, lean: 0.22 * e01(k / 0.3), head: 0, ank,
    hand: [lerp(hang[0]!, hands[0], w), lerp(hang[1]!, hands[1], w)],
    knee: V(1, 0.15, 0), kneeOut: 0.08, elb: [V(-0.3, -1, -0.6), V(-0.3, -1, 0.6)],
  };
  return blendPose(mnt, seated, f);
}

/** Walking up from `from` (a standing pose) to the spot beside the seat (`to`), w 0..1: two steps, the far foot first. */
export function walkUp(from: Pose, to: Pose, w: number): Pose {
  const k = e01(w), out = blendPose(from, to, k);
  // Real steps: each foot lifts and lands in turn while the hips glide.
  out.ank = [0, 1].map((j) => {
    const kj = e01((w - (j === 0 ? 0 : 0.45)) / 0.55), v = lerp(from.ank[j]!, to.ank[j]!, kj);
    if (from.ank[j]!.distanceTo(to.ank[j]!) > 0.03) v.y += Math.sin(Math.PI * kj) * 0.07;
    return v;
  }) as [THREE.Vector3, THREE.Vector3];
  // (Turning the shorter way round.)
  const a = from.yaw ?? 0, b = to.yaw ?? 0;
  out.yaw = a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
  return out;
}

/** The figure frame's matrix for a bike drawn with this world matrix (its model's +z forward). */
export function bikeFrame(bikeWorld: THREE.Matrix4, out = new THREE.Matrix4()) {
  return out.copy(bikeWorld).multiply(TURN);
}
const TURN = new THREE.Matrix4().makeRotationY(-Math.PI / 2);

/** A bike's world matrix from where it is, which way it faces and how far it leans (Scooter.tsx draws it so). */
export function bikeWorld(pos: THREE.Vector3, yaw: number, lean: number, out = new THREE.Matrix4(), pitch = 0) {
  return out.compose(new THREE.Vector3(pos.x, pos.y + leanLift(lean), pos.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitch, yaw, lean, "YXZ")), new THREE.Vector3(1, 1, 1));
}
