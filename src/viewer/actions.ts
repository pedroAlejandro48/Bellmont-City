// Moves for the catalog viewer: pulling a hoodie's hood up over the head (and back down), and putting glasses on
// with one hand (and taking them off). Arms reach with a two-bone solve in the shoulder line's frame.
import * as THREE from "three";
import { HOOD_DOWN_ANGLE, HOOD_PIVOT, hoodUpModel } from "../game/clothes3d";
import type { Piece } from "../game/clothes";
import { GLASSES_ON, glassesModel, type Glasses } from "../game/glasses";
import type { Figure } from "./figure";

const UPPER = 0.3, LOWER = 0.31, DOWN = new THREE.Vector3(0, -1, 0);
/** The clock (a test page may drive it through globalThis.__now). */
const now = () => ((globalThis as { __now?: number }).__now ?? performance.now()) / 1000;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const seg01 = (t: number, a: number, b: number) => ease((t - a) / (b - a));

type Arm = { arm: THREE.Group; fore: THREE.Group; side: 1 | -1; restA: THREE.Quaternion; restF: THREE.Quaternion };
function armsOf(f: Figure): { L: Arm; R: Arm; sh: THREE.Object3D } {
  const mk = (s: "L" | "R"): Arm => ({ arm: f.seg[`arm${s}`], fore: f.seg[`fore${s}`], side: s === "L" ? 1 : -1, restA: f.seg[`arm${s}`].quaternion.clone(), restF: f.seg[`fore${s}`].quaternion.clone() });
  return { L: mk("L"), R: mk("R"), sh: f.seg.armL.parent! };
}
/** Puts the hand (the forearm's end) on `target` (shoulder-line frame), blended with the arm's rest pose by w. */
function reach(a: Arm, target: THREE.Vector3, w: number, pole?: THREE.Vector3) {
  const p0 = a.arm.position, v = target.clone().sub(p0), d = Math.min(UPPER + LOWER - 0.002, Math.max(0.06, v.length())), dir = v.normalize();
  const cosA = (UPPER * UPPER + d * d - LOWER * LOWER) / (2 * UPPER * d), A = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const pl = (pole ?? new THREE.Vector3(a.side * 0.5, -0.6, 0.6)).clone().normalize();
  let n = new THREE.Vector3().crossVectors(dir, pl);
  if (n.lengthSq() < 1e-6) n = new THREE.Vector3(1, 0, 0); else n.normalize();
  const u = dir.clone().applyAxisAngle(n, A);
  const elbow = p0.clone().addScaledVector(u, UPPER);
  const qa = new THREE.Quaternion().setFromUnitVectors(DOWN, u);
  const wDir = target.clone().sub(elbow).normalize().applyQuaternion(qa.clone().invert());
  const qf = new THREE.Quaternion().setFromUnitVectors(DOWN, wDir);
  a.arm.quaternion.copy(a.restA).slerp(qa, w);
  a.fore.quaternion.copy(a.restF).slerp(qf, w);
}
/** Where the hand is at rest (shoulder-line frame). */
function restHand(a: Arm) {
  const q = a.restA, p = new THREE.Vector3(0, -LOWER, 0).applyQuaternion(a.restF).add(new THREE.Vector3(0, -UPPER, 0)).applyQuaternion(q);
  return p.add(a.arm.position);
}
const lerp3 = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);

/**
 * The hood, as one timeline played forward to pull it up and backward to push it down (E toggles). The arms move
 * between three fixed poses, blended smoothly (no solving along the way, so nothing jumps):
 *  1. rest → hands on the hood's edges behind the neck (arms up in front, elbows forward and in);
 *  2. → hands at the sides of the head, the hood carried forward over it with them;
 *  3. → back down to rest, the hands coming forward and down in front of the body.
 */
export function hoodAction(f: Figure, hoodie: Piece) {
  const { L, R, sh } = armsOf(f), { group, rims } = hoodUpModel(hoodie);
  const pivot = new THREE.Group(); pivot.position.set(...HOOD_PIVOT); pivot.add(group); sh.add(pivot);
  const downParts: THREE.Object3D[] = []; f.root.traverse((o) => { if (o.name === "hoodDown") downParts.push(o); });
  // The hood swings out from further back than where it lies (tucked in behind the back, mostly inside the trunk),
  // growing to full size as it comes out, the hood lying on the back still showing until it's well on its way.
  const START = -3.3;
  const show = (a: number, k = a > HOOD_DOWN_ANGLE + 0.001 ? 1 : 0) => {
    pivot.rotation.x = a; pivot.visible = k > 0.001;
    const sc = 0.55 + 0.45 * Math.min(1, k * 1.8); pivot.scale.setScalar(sc);
    for (const o of downParts) o.visible = k < 0.3;
  };
  const rimAt = (i: 0 | 1, a: number) => rims[i].clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), a).add(pivot.position);
  // The two held poses, worked out once: each arm's upper and lower rotation.
  type Pose = { a: THREE.Quaternion; f: THREE.Quaternion };
  const solve = (arm: Arm, target: THREE.Vector3, pole: THREE.Vector3): Pose => { reach(arm, target, 1, pole); const r = { a: arm.arm.quaternion.clone(), f: arm.fore.quaternion.clone() }; arm.arm.quaternion.copy(arm.restA); arm.fore.quaternion.copy(arm.restF); return r; };
  const poses = ([L, R] as const).map((arm, i) => {
    const s = arm.side, back = rimAt(i as 0 | 1, 0); 
    return [
      { a: arm.restA.clone(), f: arm.restF.clone() },
      // (Out by the side of the head, so the hands go round it, never across the face.)
      solve(arm, new THREE.Vector3(s * 0.24, 0.2, 0.0), new THREE.Vector3(s * 0.2, 0.2, 1)),
      // Behind the neck, over the shoulder: elbow up in front, close in.
      solve(arm, new THREE.Vector3(s * 0.085, 0.13, -0.075), new THREE.Vector3(s * 0.2, 0.2, 1)),
      // At the side of the head where the hood's edge is once it's up.
      solve(arm, new THREE.Vector3(s * 0.23, 0.24, -0.04), new THREE.Vector3(s * 0.2, 0.0, 1)),
      solve(arm, new THREE.Vector3(s * Math.min(0.13, Math.abs(back.x)), back.y, Math.max(0.02, back.z)), new THREE.Vector3(s * 0.2, -0.4, 1)),
    ] as Pose[];
  });
  const T = [0.8, 0.9, 0.8], total = T[0]! + T[1]! + T[2]!;
  const smoother = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));
  // Poses: 0 rest, 1 by the side of the head (passed near, not stopped at), 2 behind the neck, 3 out by the ear
  // (passed near), 4 at the sides of the head. Each stage is a smooth curve through its middle pose.
  const curve = (A: Pose, M: Pose, B: Pose, k: number, out: { a: THREE.Quaternion; f: THREE.Quaternion }) => {
    const qa1 = A.a.clone().slerp(M.a, k), qa2 = M.a.clone().slerp(B.a, k), qf1 = A.f.clone().slerp(M.f, k), qf2 = M.f.clone().slerp(B.f, k);
    out.a.copy(qa1.slerp(qa2, k)); out.f.copy(qf1.slerp(qf2, k));
  };
  const pose = (t: number) => {
    const st = t < T[0]! ? 0 : t < T[0]! + T[1]! ? 1 : 2, t0 = st === 0 ? 0 : st === 1 ? T[0]! : T[0]! + T[1]!, k = smoother((t - t0) / T[st]!);
    ([L, R] as const).forEach((arm, i) => {
      const P = poses[i]!, out = { a: arm.arm.quaternion, f: arm.fore.quaternion };
      if (st === 0) curve(P[0]!, P[1]!, P[2]!, k, out);
      else if (st === 1) curve(P[2]!, P[3]!, P[4]!, k, out);
      else { const mid = { a: P[4]!.a.clone().slerp(P[0]!.a, 0.5), f: P[0]!.f.clone() }; curve(P[4]!, mid, P[0]!, k, out); }
    });
    if (st === 0) show(START, 0); else if (st === 1) show(START * (1 - k), k); else show(0, 1);
  };
  let up = false, start = -1;
  show(HOOD_DOWN_ANGLE);
  return {
    press() { if (start >= 0) return; start = now(); },
    label: () => (start >= 0 ? "…" : up ? "Pull the hood down" : "Pull the hood up"),
    update() {
      if (start < 0) return;
      const t = Math.min(total, now() - start);
      pose(up ? total - t : t);
      if (t >= total) { up = !up; start = -1; show(up ? 0 : HOOD_DOWN_ANGLE); for (const arm of [L, R]) { arm.arm.quaternion.copy(arm.restA); arm.fore.quaternion.copy(arm.restF); } }
    },
    dispose() { sh.remove(pivot); },
  };
}

/**
 * Glasses: two movements between two fixed arm poses, blended smoothly. Putting them on: they appear in the right
 * hand, which comes up to the face (elbow tucked in at the side, the upper arm lifting a little) and sets them there,
 * then goes back down. Taking them off is the same: up to the face, then down with them in the hand, where they're
 * gone once it's at rest.
 */
export function glassesAction(f: Figure, g: Glasses, startOn = false) {
  const { R, sh } = armsOf(f), model = glassesModel(g);
  sh.add(model);
  const head = f.seg.head.position, onFace = new THREE.Vector3(head.x + GLASSES_ON[0], head.y + GLASSES_ON[1], head.z + GLASSES_ON[2]);
  // (The right hand holds the right side of the frame, by the hinge.)
  const grip = new THREE.Vector3(-0.145, -0.012, -0.01);
  reach(R, onFace.clone().add(grip), 1, new THREE.Vector3(-0.15, -1, 0.35));
  const face = { a: R.arm.quaternion.clone(), f: R.fore.quaternion.clone() }, rest = { a: R.restA.clone(), f: R.restF.clone() };
  R.arm.quaternion.copy(rest.a); R.fore.quaternion.copy(rest.f);
  const hand = () => new THREE.Vector3(0, -LOWER, 0).applyQuaternion(R.fore.quaternion).add(new THREE.Vector3(0, -UPPER, 0)).applyQuaternion(R.arm.quaternion).add(R.arm.position);
  const blend = (k: number) => { R.arm.quaternion.copy(rest.a).slerp(face.a, k); R.fore.quaternion.copy(rest.f).slerp(face.f, k); };
  blend(1); const handAtFace = hand(); blend(0);
  // Glasses in the hand: where the hand is, less the grip, nudged so they land exactly on the face; tipped a little
  // while carried low.
  const inHand = (k: number) => { model.visible = true; model.position.copy(hand()).sub(grip).add(onFace.clone().sub(handAtFace.clone().sub(grip)).multiplyScalar(k)); model.rotation.set(-0.7 * (1 - k), 0, 0); };
  const smoother = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));
  const T = 0.9;
  let on = startOn, start = -1;
  if (on) { model.position.copy(onFace); } else model.visible = false;
  return {
    press() { if (start >= 0) return; start = now(); },
    label: () => (start >= 0 ? "…" : on ? "Take the glasses off" : "Put the glasses on"),
    update() {
      if (start < 0) return;
      const t = now() - start, up = t < T, k = up ? smoother(t / T) : smoother(1 - (t - T) / T);
      blend(k);
      // Putting on: carried up, then left on the face. Taking off: left on the face going up, carried down.
      if (on ? !up : up) inHand(k); else { model.visible = true; model.position.copy(onFace); model.rotation.set(0, 0, 0); }
      if (t >= 2 * T) { on = !on; start = -1; blend(0); model.visible = on; if (on) { model.position.copy(onFace); model.rotation.set(0, 0, 0); } }
    },
    dispose() { sh.remove(model); },
  };
}
