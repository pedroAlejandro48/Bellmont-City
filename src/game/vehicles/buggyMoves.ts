// Getting into and out of the Sandviper buggy (the approved design page's move, v34): no doors — the driver steps
// in from the left, the passenger from the right (the same move mirrored), lifting each leg by its knee over the side
// rail while one hand holds the roof bar. One continuous movement (Catmull-Rom through the keys, eased only at the
// start and the end); each hand goes from A to B in one move. Poses for rigIK.poseRig in the buggy's figure frame
// (x forward, y up, z right). Getting out plays the same backward.

import * as THREE from "three";
import type { Pose } from "./rigIK";
import type { BuiltCar } from "./carModel";
import { wheelHands } from "./carMoves";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sm = (k: number) => k * k * (3 - 2 * k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));
type Two = [THREE.Vector3, THREE.Vector3];
type BPose = Pose & { hand: Two; elb: Two };
type Key = { t: number; p: BPose };

/** The whole move plays 1.75× faster than it was keyed (4 s keyed). */
const PACE = 1.75, PD = 0.4;
/** Seconds getting in (and out). */
export const BUGGY_IN = 4.0 / PACE;

/** One continuous movement through the keys (the design page's posePathFlow). */
function flow(keys: Key[], t: number): BPose {
  const T0 = keys[0]!.t, T1 = keys[keys.length - 1]!.t;
  const copy = (p: BPose): BPose => ({ ...p, hip: p.hip.clone(), ank: [p.ank[0].clone(), p.ank[1].clone()], hand: [p.hand[0].clone(), p.hand[1].clone()], elb: [p.elb[0].clone(), p.elb[1].clone()] });
  if (t <= T0) return copy(keys[0]!.p);
  if (t >= T1) return copy(keys[keys.length - 1]!.p);
  const x = (t - T0) / (T1 - T0), e = T0 + (T1 - T0) * (0.45 * x + 0.55 * sm(x));
  let i = 0; while (keys[i + 1]!.t < e) i++;
  const u = (e - keys[i]!.t) / (keys[i + 1]!.t - keys[i]!.t);
  const P = [keys[Math.max(0, i - 1)]!, keys[i]!, keys[i + 1]!, keys[Math.min(keys.length - 1, i + 2)]!].map((k) => k.p);
  const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  const cv = (f: (q: BPose) => THREE.Vector3) => { const [a, b, c, d] = P.map(f) as THREE.Vector3[]; return V(cr(a!.x, b!.x, c!.x, d!.x), cr(a!.y, b!.y, c!.y, d!.y), cr(a!.z, b!.z, c!.z, d!.z)); };
  const cn = (f: (q: BPose) => number) => { const [a, b, c, d] = P.map(f) as number[]; return cr(a!, b!, c!, d!); };
  const two = (f: (q: BPose) => Two): Two => [cv((q) => f(q)[0]), cv((q) => f(q)[1])];
  const o: BPose = { hip: cv((q) => q.hip), yaw: 0, lean: cn((q) => q.lean ?? 0), head: cn((q) => q.head ?? 0), ank: two((q) => q.ank as Two), hand: two((q) => q.hand), knee: cv((q) => q.knee!), elb: two((q) => q.elb) };
  if (P.every((q) => q.kneeP)) { o.kneeP = two((q) => q.kneeP as Two); o.kneePW = 1; }
  return o;
}

// ---- the driver's keys (left side; the passenger's are these mirrored) ----
const Z = -0.37, TOP = 1.74, SX = -0.38;
const roofR = V(0.02, TOP - 0.02, -0.6), roofP = V(0.02, TOP - 0.02, 0.6);
const fwd = V(1, 0.1, 0);
const ELB: Two = [V(-1, -0.2, -0.15), V(-0.6, 0.3, 0.8)];
const hands = (hip: THREE.Vector3, lean = 0): Two => [hip.clone().add(V(0.03 + 0.38 * Math.sin(lean), -0.15 + 0.06 * lean, -0.215)), roofR.clone()];
const P = (hip: THREE.Vector3, lean: number, head: number, ankL: THREE.Vector3, ankR: THREE.Vector3, kL: THREE.Vector3, kR: THREE.Vector3): BPose =>
  ({ hip, lean, head, ank: [ankL, ankR], hand: hands(hip, lean), elb: ELB, knee: V(0.3, 1, 0), kneeP: [kL, kR], kneePW: 1 });
const hang = (x: number, z: number): Two => [V(x + 0.03, 0.83, z - 0.215), V(x + 0.03, 0.83, z + 0.215)];
const outside: BPose = { hip: V(SX, 0.985, -1.15), ank: [V(SX + 0.03, 0.07, -1.25), V(SX + 0.03, 0.07, -1.05)], hand: hang(SX, -1.15), knee: fwd, kneeP: [fwd, fwd], kneePW: 1, elb: [V(-1, -0.2, -0.15), V(-1, -0.2, 0.15)] };
const groundL = V(SX + 0.03, 0.07, -1.1), floorR = V(0.42, 0.5, Z + 0.1), floorL = V(0.42, 0.5, Z - 0.1);
const kR = V(0.85, 0.4, 0.3), kRin = V(0.9, 0.45, 0.2), kL = V(0.85, 0.4, -0.3);
const grab = P(V(SX, 0.97, -1.0), 0.05, 0, groundL, V(SX + 0.03, 0.07, -0.9), fwd, fwd);
const kneeR = P(V(SX, 0.97, -0.99), 0.1, 0.15, groundL, V(SX + 0.7, 0.87, -0.86), fwd, kR);
const overR = P(V(SX, 0.94, -0.92), 0.15, 0.2, groundL, V(0.47, 0.87, -0.66), fwd, kR);
const onRail = P(V(SX, 0.82, -0.76), 0.5, 0.45, groundL, V(0.28, 0.56, -0.38), fwd, kRin);
const kneeL = P(V(SX, 0.86, -0.64), 0.72, 0.5, V(SX + 0.68, 0.87, -0.88), V(0.42, 0.52, -0.3), kL, kRin);
const overL = P(V(SX, 0.82, -0.54), 0.66, 0.45, V(0.47, 0.87, -0.66), floorR, kL, kRin);
const KS = 0.14, seatHip = V(-0.38, 0.71, Z);
const sit: BPose = { hip: seatHip, lean: 0.14, ank: [V(0.42, 0.5, Z - 0.1), V(0.42, 0.5, Z + 0.1)], hand: [seatHip.clone().add(V(0.3, 0.13, -0.15)), seatHip.clone().add(V(0.3, 0.13, 0.15))], knee: V(0.3, 1, 0), kneeP: [V(0.3, 1, -KS), V(0.3, 1, KS)], kneePW: 1, elb: [V(-0.3, -1, -0.7), V(-0.3, -1, 0.7)] };
const duck: BPose = { ...sit, hip: V(SX, 0.76, -0.42), lean: 0.4, head: 0.4, ank: [floorL, floorR], hand: [V(-0.05, 0.7, Z - 0.25), roofR], elb: ELB };
const drive: BPose = { ...sit, lean: 0.14 };
const KEYS: Key[] = [{ t: 0, p: outside }, { t: 0.6, p: grab }, { t: 1.1, p: kneeR }, { t: 1.45, p: overR }, { t: 1.85, p: onRail }, { t: 2.3, p: kneeL }, { t: 2.65, p: overL }, { t: 3.05, p: duck }, { t: 3.45, p: sit }, { t: 4.0, p: drive }];
const mz = (v: THREE.Vector3) => V(v.x, v.y, -v.z);
const sw = (a: Two): Two => [mz(a[1]), mz(a[0])];
const mirror = (p: BPose): BPose => ({ ...p, hip: mz(p.hip), ank: sw(p.ank as Two), hand: sw(p.hand), elb: sw(p.elb), knee: mz(p.knee!), ...(p.kneeP ? { kneeP: sw(p.kneeP) } : {}) });
const PKEYS: Key[] = KEYS.slice(0, -1).map((k) => ({ t: k.t + PD, p: mirror(k.p) }));

/** A → B in one move (x never goes back), eased in and out; going up it heads forward first, coming down it drops in front. */
function arcTo(A: THREE.Vector3, B: THREE.Vector3, k: number) {
  const e = sm(k), u = 1 - e, down = B.y < A.y - 0.1;
  const C = down ? V(B.x, A.y + (B.y - A.y) * 0.35, B.z) : V(B.x, A.y, A.z + (B.z - A.z) * 0.3);
  return A.clone().multiplyScalar(u * u).add(C.multiplyScalar(2 * u * e)).add(B.clone().multiplyScalar(e * e));
}
/** A whole-arm swing round the shoulder through the front (down ↔ forward ↔ up), the reach easing between A's and B's. */
function swing(S: THREE.Vector3, A: THREE.Vector3, B: THREE.Vector3, k: number) {
  const e = sm(k), a = A.clone().sub(S), b = B.clone().sub(S);
  const fa = Math.atan2(a.x, -a.y), fb = Math.atan2(b.x, -b.y), ra = Math.hypot(a.x, a.y), rb = Math.hypot(b.x, b.y);
  const f = fa + (fb - fa) * e, r = ra + (rb - ra) * e;
  return V(S.x + r * Math.sin(f), S.y - r * Math.cos(f), S.z + a.z + (b.z - a.z) * e);
}
const hangHands = (o: BPose): Two => { const f = 0.38 * Math.sin(o.lean ?? 0), dy = -0.15 + 0.06 * (o.lean ?? 0); return [o.hip.clone().add(V(0.03 + f, dy, -0.215)), o.hip.clone().add(V(0.03 + f, dy, 0.215))]; };
const elbFor = (): Two => [V(0.55, -0.85, -0.12), V(0.55, -0.85, 0.12)];
const reachUp = (o: BPose, t0: number, i: 0 | 1, B: THREE.Vector3) => { const k = clamp01(t0 / 0.6); if (k > 0) o.hand[i] = arcTo(o.hand[i], B, k); };
/** The shoulders of a body posed as `o` (the rig: hips 0.95 up, shoulder line 0.55 above them, arms 0.18 out). */
const shouldersOf = (o: BPose): Two => { const l = o.lean ?? 0, up = V(0.55 * Math.sin(l), 0.55 * Math.cos(l), 0); return [o.hip.clone().add(up).add(V(0, 0, -0.18)), o.hip.clone().add(up).add(V(0, 0, 0.18))]; };

const REL = 1.85;
function driverAt(t: number, wheel: Two): BPose {
  const o = flow(KEYS, t), k = sm(clamp01((t - REL) / 0.7));
  o.hand = hangHands(o); reachUp(o, t, 1, roofR);
  if (k > 0) o.hand = [arcTo(o.hand[0], wheel[0], k), arcTo(o.hand[1], wheel[1], k)];
  o.elb = elbFor();
  return o;
}
const UP0 = REL + PD, UP = 1.0, pThigh = mz(seatHip).add(V(0.4, 0.16, -0.065)), ELBZ = -0.2;
function passengerAt(t: number): BPose {
  const o = flow(PKEYS, t), k = clamp01((t - UP0) / UP);
  o.hand = hangHands(o);
  reachUp(o, t - PD, 0, mz(roofR));
  if (k > 0) {
    const kl = clamp01((t - UP0) / 0.8), S = shouldersOf(o);
    o.hand[0] = swing(S[0], o.hand[0], pThigh, kl);
    o.hand[1] = swing(S[1], o.hand[1], roofP, k);
  }
  o.elb = elbFor();
  if (k > 0) { const kl = sm(clamp01((t - UP0) / 0.8)); o.elb[0] = o.elb[0].clone().lerp(V(0.05, -1, ELBZ), kl); }
  return o;
}

/** The pose `t` seconds (real time, 0..BUGGY_IN) into getting into seat `seat` (0 driver, 1 passenger). */
export function buggyPose(car: BuiltCar, seat: number, t: number, turn = 0): Pose {
  const k = t * PACE;
  return seat === 0 ? driverAt(k, wheelHands(car, turn)) : passengerAt(k + PD);
}
/** Sitting: the driver's hands on the wheel, the passenger's right hand on the roof bar, the left on the thigh. */
export const buggySeated = (car: BuiltCar, seat: number, turn = 0): Pose => buggyPose(car, seat, BUGGY_IN, turn);
/** Where someone stands to get in at seat `seat` (beside it, in line with the seat), in the figure frame. */
export const buggyOutside = (seat: number) => V(SX, 0, seat === 0 ? -1.15 : 1.15);
