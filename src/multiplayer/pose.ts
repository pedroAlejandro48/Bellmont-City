import * as THREE from "three";
import type { AvatarRig } from "@/game/state";

/**
 * One player's look at one instant, as sent to room peers in presence (well under its 4 KiB cap).
 * Each transform is 7 numbers: position xyz then quaternion xyzw.
 * - `b`: the animated body, one transform per BODY_PARTS group (root first); `bv` 0 while it is hidden.
 * - `r`: the ragdoll's part transforms, only while it is shown (knocked down / getting up).
 * - `lk`/`ly`: in an elevator car: its building and its height then (others draw the body in their own car).
 * - `pb`/`pm`: riding behind another player (`pb`, their peer id): their bike's transform as drawn here at capture
 *   (others draw the body on that bike as they draw it, so it never lags behind it).
 * - `s`: the controlled bike's root transform, then its front wheel's steering angle; `sf` bits: 1 riding,
 *   2 braking, 4 controls a bike (else `s` is meaningless and no bike is drawn with this player).
 */
export type PoseWire = { ts: number; b: number[]; bv: 0 | 1; r?: number[]; s: number[]; sf: number; lk?: string; ly?: number; pb?: string; pm?: number[] };

export const SEND_HZ = 30;
/** Remote players are drawn this far in the past so there is almost always a newer pose to blend toward. */
export const RENDER_DELAY_MS = 80;

const round = (n: number) => Math.round(n * 1000) / 1000;
const tp = new THREE.Vector3(), tq = new THREE.Quaternion(), tsc = new THREE.Vector3();

function pushTransform(out: number[], o: THREE.Object3D) {
  const p = o.position, q = o.quaternion;
  out.push(round(p.x), round(p.y), round(p.z), round(q.x), round(q.y), round(q.z), round(q.w));
}

export function capturePose(rig: AvatarRig, scooter: { riding: boolean; braking: boolean; id: string | null }, ts: number, car: { b: string; y: number } | null = null, pillion: { peer: string; obj: THREE.Object3D } | null = null): PoseWire | null {
  const root = rig.body[0];
  const bike = rig.scooter[0];
  if (!root || !bike) return null;
  const b: number[] = [];
  for (const part of rig.body) pushTransform(b, part);
  const s: number[] = [];
  pushTransform(s, bike);
  s.push(round(rig.scooter[1]?.rotation.y ?? 0));
  // (Others always see this player's body — it's hidden here only for this player's own view, e.g. the cupboard
  // close-up — unless the ragdoll is shown instead.)
  const ragdollShown = !!rig.ragdoll[1]?.visible;
  const pose: PoseWire = { ts, b, bv: ragdollShown ? 0 : 1, s, sf: (scooter.riding ? 1 : 0) | (scooter.braking ? 2 : 0) | (scooter.id !== null ? 4 : 0) };
  if (car) { pose.lk = car.b; pose.ly = round(car.y); }
  if (pillion) { const m: number[] = []; pillion.obj.updateWorldMatrix(true, false); pillion.obj.matrixWorld.decompose(tp, tq, tsc); m.push(round(tp.x), round(tp.y), round(tp.z), round(tq.x), round(tq.y), round(tq.z), round(tq.w)); pose.pb = pillion.peer; pose.pm = m; }
  if (ragdollShown) {
    const r: number[] = [];
    for (const part of rig.ragdoll) pushTransform(r, part);
    pose.r = r;
  }
  return pose;
}

export function isPoseWire(value: unknown): value is PoseWire {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v["ts"] === "number" && Array.isArray(v["b"]) && Array.isArray(v["s"]) && v["b"].every((n) => typeof n === "number")
    && v["s"].every((n) => typeof n === "number") && (v["lk"] === undefined || typeof v["lk"] === "string") && (v["ly"] === undefined || typeof v["ly"] === "number") && (v["pb"] === undefined || typeof v["pb"] === "string") && (v["pm"] === undefined || (Array.isArray(v["pm"]) && v["pm"].length === 7 && v["pm"].every((n) => typeof n === "number"))) && (v["r"] === undefined || (Array.isArray(v["r"]) && v["r"].every((n) => typeof n === "number")));
}

const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();

/** Blends transform `i` of two packed arrays into `o`. */
function blendTransform(o: THREE.Object3D, a: number[], b: number[], i: number, t: number) {
  const k = i * 7;
  if (b.length < k + 7) return;
  const from = a.length >= k + 7 ? a : b;
  o.position.set(
    THREE.MathUtils.lerp(from[k]!, b[k]!, t),
    THREE.MathUtils.lerp(from[k + 1]!, b[k + 1]!, t),
    THREE.MathUtils.lerp(from[k + 2]!, b[k + 2]!, t),
  );
  qa.set(from[k + 3]!, from[k + 4]!, from[k + 5]!, from[k + 6]!).normalize();
  qb.set(b[k + 3]!, b[k + 4]!, b[k + 5]!, b[k + 6]!).normalize();
  o.quaternion.slerpQuaternions(qa, qb, t);
}

export type RemoteRig = { body: (THREE.Object3D | null)[]; ragdoll: (THREE.Object3D | null)[]; scooter: THREE.Object3D | null; front: THREE.Object3D | null };

/** Poses the remote player's scene objects between two received poses. */
export function applyPose(rig: RemoteRig, a: PoseWire, b: PoseWire, t: number) {
  // (Put somewhere else at once — the gym's machines one after another — the body jumps there rather than sliding
  // across the room: on foot, without a bike, nobody moves 1.2 m between two poses.)
  const jump = (b.sf & 4) === 0 && a.b.length >= 3 && b.b.length >= 3 && Math.hypot(a.b[0]! - b.b[0]!, a.b[2]! - b.b[2]!) > 1.2;
  rig.body.forEach((o, i) => { if (o) blendTransform(o, jump ? b.b : a.b, b.b, i, jump ? 1 : t); });
  const root = rig.body[0];
  if (root) root.visible = b.bv === 1;
  const ragdoll = b.r;
  rig.ragdoll.forEach((o, i) => {
    if (!o) return;
    o.visible = !!ragdoll;
    if (ragdoll) blendTransform(o, a.r ?? ragdoll, ragdoll, i, t);
  });
  if (rig.scooter) {
    rig.scooter.visible = (b.sf & 4) === 4;
    // Never slide a bike across the map when its rider swaps bikes: snap instead.
    blendTransform(rig.scooter, (a.sf & 4) === 4 && Math.hypot(a.s[0]! - b.s[0]!, a.s[2]! - b.s[2]!) < 3 ? a.s : b.s, b.s, 0, t);
  }
  if (rig.front) rig.front.rotation.y = THREE.MathUtils.lerp(a.s[7] ?? 0, b.s[7] ?? 0, t);
}

/**
 * The last few poses from one peer, drawn RENDER_DELAY_MS behind. The sender's timestamps keep the
 * spacing true; the smallest recent arrival-minus-send gap absorbs clock skew and the base latency.
 */
export class PoseBuffer {
  private samples: PoseWire[] = [];
  private gaps: { at: number; gap: number }[] = [];

  push(pose: PoseWire, arrivedAt: number) {
    const last = this.samples[this.samples.length - 1];
    if (last && pose.ts <= last.ts) return;
    this.samples.push(pose);
    if (this.samples.length > 12) this.samples.shift();
    this.gaps.push({ at: arrivedAt, gap: arrivedAt - pose.ts });
    while (this.gaps.length > 1 && arrivedAt - this.gaps[0]!.at > 3000) this.gaps.shift();
  }

  latest() { return this.samples[this.samples.length - 1] ?? null; }

  /** The two poses around the render instant and the blend between them, or null before any pose. */
  sample(now: number): { a: PoseWire; b: PoseWire; t: number } | null {
    const newest = this.latest();
    if (!newest) return null;
    const offset = Math.min(...this.gaps.map((g) => g.gap));
    const at = now - offset - RENDER_DELAY_MS;
    for (let i = this.samples.length - 1; i > 0; i--) {
      const a = this.samples[i - 1]!, b = this.samples[i]!;
      if (a.ts <= at && at <= b.ts) return { a, b, t: b.ts === a.ts ? 1 : (at - a.ts) / (b.ts - a.ts) };
    }
    const oldest = this.samples[0]!;
    return at < oldest.ts ? { a: oldest, b: oldest, t: 1 } : { a: newest, b: newest, t: 1 };
  }
}

const pmA = new THREE.Matrix4(), pmB = new THREE.Matrix4(), pq = new THREE.Quaternion(), pq2 = new THREE.Quaternion(), pv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);

/**
 * A passenger's body (`root`, posed from `b`) moved from the bike as the passenger drew it to the same bike as drawn
 * here (`bike`): everyone sees them sitting on it, whatever the delays.
 */
export function onBikeHere(root: THREE.Object3D, a: PoseWire, b: PoseWire, t: number, bike: THREE.Object3D) {
  const m = b.pm;
  if (!m) return;
  const n = a.pb === b.pb && a.pm ? a.pm : m;
  pv.set(THREE.MathUtils.lerp(n[0]!, m[0]!, t), THREE.MathUtils.lerp(n[1]!, m[1]!, t), THREE.MathUtils.lerp(n[2]!, m[2]!, t));
  pq.slerpQuaternions(pq2.set(n[3]!, n[4]!, n[5]!, n[6]!).normalize(), new THREE.Quaternion(m[3]!, m[4]!, m[5]!, m[6]!).normalize(), t);
  pmA.compose(pv, pq, one).invert();
  bike.updateWorldMatrix(true, false);
  pmB.multiplyMatrices(bike.matrixWorld, pmA);
  root.updateMatrix();
  const sc = root.scale.clone();
  pmA.multiplyMatrices(pmB, root.matrix).decompose(root.position, root.quaternion, pv);
  root.scale.copy(sc);
}
