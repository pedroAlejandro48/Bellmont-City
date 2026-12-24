// Getting into and out of a kart (no doors): standing beside the seat on the left, the right foot steps over the
// side pod onto the floor pan, then the left; the hands go down onto the pod and the seat's edge and the body lowers
// itself into the seat, the legs sliding forward to the pedals and the hands up to the wheel. One continuous
// movement (Catmull-Rom through the keys, eased only at the whole move's start and end); getting out is the same
// backward. Poses for rigIK.poseRig in the kart's figure frame (x forward, y up, z right).

import * as THREE from "three";
import type { Pose } from "./rigIK";
import { kartSeated } from "./kart";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sm = (k: number) => k * k * (3 - 2 * k);
type Two = [THREE.Vector3, THREE.Vector3];
type KPose = { hip: THREE.Vector3; lean: number; head: number; ank: Two; hand: Two; elb: Two; kneeP: Two };
type Key = { t: number; p: KPose };

/** Seconds getting in (and out). */
export const KART_IN = 2.6;
/** Where someone stands to get in (beside the seat; side 1 the left, −1 the right), in the figure frame. */
export const kartOutside = (side = 1) => V(-0.32, 0, -1.0 * side);

const fwd = V(1, 0.15, 0), out = V(0.6, 0.2, -0.8), elbDown: Two = [V(-0.3, -1, -0.5), V(-0.3, -1, 0.5)];
const hang = (h: THREE.Vector3): Two => [h.clone().add(V(0.03, -0.15, -0.215)), h.clone().add(V(0.03, -0.15, 0.215))];
const KEYS: Key[] = [
  // Standing beside the seat, facing forward.
  { t: 0, p: { hip: V(-0.32, 0.95, -1.0), lean: 0, head: 0, ank: [V(-0.29, 0.07, -1.1), V(-0.29, 0.07, -0.9)], hand: hang(V(-0.32, 0.95, -1.0)), elb: elbDown, kneeP: [fwd, fwd] } },
  // The right foot up over the side pod, the left hand down onto it.
  { t: 0.55, p: { hip: V(-0.3, 0.93, -0.82), lean: 0.22, head: 0.2, ank: [V(-0.29, 0.07, -1.08), V(-0.12, 0.42, -0.45)], hand: [V(-0.2, 0.42, -0.7), V(-0.05, 0.55, -0.55)], elb: elbDown, kneeP: [fwd, out] } },
  // The right foot on the floor pan beside the seat.
  { t: 1.0, p: { hip: V(-0.3, 0.9, -0.5), lean: 0.3, head: 0.25, ank: [V(-0.28, 0.07, -1.0), V(-0.05, 0.15, -0.12)], hand: [V(-0.3, 0.36, -0.62), V(-0.25, 0.42, -0.05)], elb: elbDown, kneeP: [fwd, fwd] } },
  // The left foot over the pod and in.
  { t: 1.45, p: { hip: V(-0.28, 0.88, -0.22), lean: 0.35, head: 0.3, ank: [V(-0.1, 0.42, -0.6), V(-0.05, 0.15, 0.1)], hand: [V(-0.35, 0.36, -0.55), V(-0.32, 0.42, 0.25)], elb: elbDown, kneeP: [out, fwd] } },
  // Standing in it, then lowering down onto the seat by the hands.
  { t: 1.8, p: { hip: V(-0.26, 0.78, 0), lean: 0.45, head: 0.3, ank: [V(0.02, 0.15, -0.2), V(0.02, 0.15, 0.2)], hand: [V(-0.36, 0.36, -0.33), V(-0.36, 0.36, 0.33)], elb: elbDown, kneeP: [fwd, fwd] } },
  { t: 2.2, p: { hip: V(-0.32, 0.3, 0), lean: 0.1, head: 0.2, ank: [V(0.3, 0.2, -0.22), V(0.3, 0.2, 0.22)], hand: [V(-0.3, 0.32, -0.3), V(-0.3, 0.32, 0.3)], elb: elbDown, kneeP: [V(0.4, 1, -0.2), V(0.4, 1, 0.2)] } },
];

/** The same move from the right: every point across (z) flipped and left/right swapped. */
function mirror(p: KPose): KPose {
  const m = (v: THREE.Vector3) => V(v.x, v.y, -v.z), sw = (t: Two): Two => [m(t[1]), m(t[0])];
  return { hip: m(p.hip), lean: p.lean, head: p.head, ank: sw(p.ank), hand: sw(p.hand), elb: sw(p.elb), kneeP: sw(p.kneeP) };
}

function flow(keys: Key[], t: number): KPose {
  const T0 = keys[0]!.t, T1 = keys[keys.length - 1]!.t, x = Math.max(0, Math.min(1, (t - T0) / (T1 - T0)));
  const e = T0 + (T1 - T0) * (0.45 * x + 0.55 * sm(x));
  let i = 0; while (i < keys.length - 2 && keys[i + 1]!.t < e) i++;
  const u = Math.max(0, Math.min(1, (e - keys[i]!.t) / (keys[i + 1]!.t - keys[i]!.t)));
  const P = [keys[Math.max(0, i - 1)]!, keys[i]!, keys[i + 1]!, keys[Math.min(keys.length - 1, i + 2)]!].map((k) => k.p);
  const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  const cv = (f: (q: KPose) => THREE.Vector3) => { const [a, b, c, d] = P.map(f) as THREE.Vector3[]; return V(cr(a!.x, b!.x, c!.x, d!.x), cr(a!.y, b!.y, c!.y, d!.y), cr(a!.z, b!.z, c!.z, d!.z)); };
  const cn = (f: (q: KPose) => number) => { const [a, b, c, d] = P.map(f) as number[]; return cr(a!, b!, c!, d!); };
  const two = (f: (q: KPose) => Two): Two => [cv((q) => f(q)[0]), cv((q) => f(q)[1])];
  return { hip: cv((q) => q.hip), lean: cn((q) => q.lean), head: cn((q) => q.head), ank: two((q) => q.ank), hand: two((q) => q.hand), elb: two((q) => q.elb), kneeP: two((q) => q.kneeP) };
}

/** The pose `t` seconds (0..KART_IN) into getting in (`worn`: what's on the feet, for the pedals). The last stretch
 * blends into sitting with the hands on the wheel and the feet on the pedals. */
export function kartInPose(t: number, worn: readonly number[] = [], turn = 0, side = 1): Pose {
  const last = KEYS[KEYS.length - 1]!.t, f0 = flow(KEYS, Math.min(t, last)), f = side < 0 ? mirror(f0) : f0;
  const seated = kartSeated(turn, worn), k = sm(Math.max(0, Math.min(1, (t - last) / (KART_IN - last))));
  if (k <= 0) return { hip: f.hip, lean: f.lean, head: f.head, ank: f.ank, hand: f.hand, elb: f.elb, knee: V(0.3, 1, 0), kneeP: f.kneeP, kneePW: 1 };
  const L = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().lerp(b, k);
  return {
    ...seated,
    hip: L(f.hip, seated.hip), lean: f.lean + ((seated.lean ?? 0) - f.lean) * k, head: f.head + ((seated.head ?? 0) - f.head) * k,
    ank: [L(f.ank[0], seated.ank[0]), L(f.ank[1], seated.ank[1])],
    hand: [L(f.hand[0], seated.hand![0]!), L(f.hand[1], seated.hand![1]!)],
    elb: [L(f.elb[0], seated.elb![0]), L(f.elb[1], seated.elb![1])],
    kneeP: f.kneeP, kneePW: 1 - k,
    ...(k > 0.6 ? { footTilt: seated.footTilt! } : {}),
  };
}
