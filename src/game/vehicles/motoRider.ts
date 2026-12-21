// NPC motorcycles in traffic (pure, testable): the rider's moves after a crash, in the fallen bike's own upright
// frame (the figure frame: x forward, y up, z right; origin on the ground under the bike's middle).
//
// The crash throws the rider off as a ragdoll (RagdollBody, its usual fall and get-up); then they walk back to the
// bike, crouch beside it on its upper side, take the handlebar and the seat and lift it upright, step on and ride.

import * as THREE from "three";
import { bodyDir, type Pose } from "./rigIK";
import { blendPose, e01, grips, mountPose, riderSeated, standing, type BikeSeats } from "./bikeMount";
import { leanLift } from "./kickstand";

/** Walking pace back to the bike (m/s), how long the lift and the step on take (s). */
export const MOTO_WALK = 1.35, MOTO_LIFT = 1.9, MOTO_MOUNT = 1.8, MOTO_TURN = 0.45;
/** How long the bike takes to go down onto its side when it crashes (s). */
export const MOTO_FALL = 0.55;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Where the rider stands to lift a bike lying on side `side` (+1 its right): beside the seat on the upper side. */
export function liftSpot(R: BikeSeats, side: 1 | -1) {
  return V(R.seat[0] + 0.015, 0, side * -0.5);
}
/** Which way they face there (rig yaw in the bike's frame): toward the bike. */
export const liftYaw = (side: 1 | -1) => -side * Math.PI / 2;

/** A point of the bike (figure frame, upright) where it is with the bike leaning `lean` (+ = onto its right). */
export function leanPoint(p: THREE.Vector3, lean: number) {
  const c = Math.cos(lean), s = Math.sin(lean);
  return V(p.x, p.y * c - p.z * s + leanLift(lean), p.y * s + p.z * c);
}

/** The bike's lean while it's lifted (u 0..1 of the lift): lying on `side`, then up as the rider straightens. */
export function liftLean(u: number, side: 1 | -1) {
  return side * Math.PI / 2 * (1 - e01((u - 0.28) / 0.72));
}

/** Walking from `from` to `to` (bike frame), `d` metres along: hips glide, feet step in turn, arms swing. */
export function walkPose(from: THREE.Vector3, to: THREE.Vector3, d: number): Pose {
  const total = Math.max(0.001, from.distanceTo(to)), k = Math.min(1, d / total);
  const at = from.clone().lerp(to, k);
  const yaw = Math.atan2(-(to.z - from.z), to.x - from.x);
  const p = standing(at.x, at.z, yaw);
  // (A stride of 0.7 m: each foot swings from behind to ahead while the other is planted.)
  const ph = d / 0.7 * Math.PI, fade = Math.min(1, d / 0.3, (total - d) / 0.3);
  p.ank = [0, 1].map((j) => {
    const s = Math.sin(ph + j * Math.PI), lift = Math.max(0, Math.cos(ph + j * Math.PI));
    return V(at.x, 0.07 + lift * 0.08 * fade, at.z).add(bodyDir(yaw, V(0.03 + s * 0.26 * fade, 0, j ? 0.1 : -0.1)));
  }) as [THREE.Vector3, THREE.Vector3];
  p.hand = [0, 1].map((j) => {
    const s = -Math.sin(ph + j * Math.PI);
    return V(at.x, 0.84, at.z).add(bodyDir(yaw, V(0.03 + s * 0.18 * fade, 0, j ? 0.215 : -0.215)));
  }) as [THREE.Vector3, THREE.Vector3];
  p.hip.y = 0.975 - Math.abs(Math.cos(ph)) * 0.025 * fade;
  p.lean = 0.06 * fade;
  return p;
}

/** Turning on the spot (k 0..1) from yaw a to yaw b at `at`, small steps. */
export function turnPose(at: THREE.Vector3, a: number, b: number, k: number): Pose {
  const yaw = a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * e01(k);
  const p = standing(at.x, at.z, yaw);
  p.ank[0]!.y += Math.sin(Math.PI * Math.min(1, k * 2)) * 0.05;
  p.ank[1]!.y += Math.sin(Math.PI * Math.max(0, k * 2 - 1)) * 0.05;
  return p;
}

/**
 * The lift (u 0..1): crouching beside the bike, the front hand on the near grip, the other under the seat's edge;
 * the bike comes up with them and they straighten, ending as mountPose begins (standing beside it, hands on the bars).
 */
export function liftPose(R: BikeSeats, side: 1 | -1, u: number, hipX: number): Pose {
  const lean = liftLean(u, side), spot = liftSpot(R, side), yaw = liftYaw(side);
  const g = grips(R, 0), front = side > 0 ? 0 : 1, back = 1 - front;
  const seatEdge = V(R.seat[0] - 0.22, R.seat[1] - 0.06, side * -0.16);
  const hand: [THREE.Vector3, THREE.Vector3] = [V(0, 0, 0), V(0, 0, 0)];
  hand[front] = leanPoint(g[front]!, lean); hand[back] = leanPoint(seatEdge, lean);
  // (Low at first — the bike is on the ground —, rising as it comes up.)
  const up = e01((u - 0.2) / 0.8), reachIn = e01(u / 0.18);
  const crouch = standing(spot.x, spot.z, yaw, 0.17);
  crouch.hip.y = 0.62 + 0.33 * up; crouch.lean = 0.75 * (1 - up) + 0.25 * up;
  crouch.hip.add(bodyDir(yaw, V(-0.12 * (1 - up), 0, 0)));
  crouch.knee = V(1, 0.4, 0); crouch.kneeOut = 0.25;
  const hang = standing(spot.x, spot.z, yaw).hand!;
  crouch.hand = [hang[0]!.clone().lerp(hand[0], reachIn), hang[1]!.clone().lerp(hand[1], reachIn)];
  crouch.reach = reachIn > 0.5;
  crouch.elb = [V(-0.3, -1, -0.8), V(-0.3, -1, 0.8)];
  // (The last moment blends into the mount's first pose, hands staying on the bars.)
  const end = mountPose(R, riderSeated(R), R.feet, g, 0, side, hipX);
  end.hand = [g[0]!.clone(), g[1]!.clone()]; end.reach = true;
  const out = blendPose(crouch, end, e01((u - 0.82) / 0.18));
  if (u > 0.82) out.hand = [hand[0].clone().lerp(g[0]!, e01((u - 0.82) / 0.18)), hand[1].clone().lerp(g[1]!, e01((u - 0.82) / 0.18))];
  return out;
}

/** Getting back on (k 0..1) from `side`: the usual mount, hands on the bars throughout. */
export function remountPose(R: BikeSeats, side: 1 | -1, k: number, hipX: number): Pose {
  const g = grips(R, 0), p = mountPose(R, riderSeated(R), R.feet, g, k, side, hipX);
  p.hand = [g[0]!.clone(), g[1]!.clone()]; p.reach = true;
  return p;
}
