// First-person aiming: a white dot in the middle of the view is what you're looking at, and in first person E only
// works on a thing the dot is on (its E sign only shows then). In third person nothing changes.
import * as THREE from "three";
import type { GameState } from "./state";

/** The view's ray this frame (set from the camera before anything else runs). */
export const aimRay = { o: new THREE.Vector3(), d: new THREE.Vector3(0, 0, -1) };
/** E signs counted this frame (and last frame's, which a key press uses): shown at all, and with the dot on them. */
export const aimCount = { shown: 0, aimed: 0, lastShown: 0, lastAimed: 0 };
/** How far the dot reaches. */
export const AIM_REACH = 4.5;

const tmp = new THREE.Vector3();
/** How far the view's ray passes from point p (m), and how far along it that is; null if behind or out of reach. */
export function rayGap(x: number, y: number, z: number): { gap: number; along: number } | null {
  tmp.set(x, y, z).sub(aimRay.o);
  const along = tmp.dot(aimRay.d);
  if (along < 0.05 || along > AIM_REACH) return null;
  return { gap: tmp.addScaledVector(aimRay.d, -along).length(), along };
}
/** A thing's whole shape for aiming: a box (world), its middle (x, y, z), half sizes, turned `yaw` about the upright
 * (three's rotation.y: its local x runs along (cos yaw, 0, −sin yaw)). */
export type AimBox = { x: number; y: number; z: number; hx: number; hy: number; hz: number; yaw?: number };
/** A box from its footprint's middle (x, z), its bottom y0, full width (local x), height and depth (local z). */
export const aimBox = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw = 0): AimBox => ({ x, y: y0 + h / 2, z, hx: w / 2, hy: h / 2, hz: d / 2, yaw });
/** A box over a footprint (SolidBox-like: middle, half sizes, yaw) from y0, h tall. */
export const footBox = (f: { x: number; z: number; hx: number; hz: number; yaw?: number }, y0: number, h: number): AimBox => ({ x: f.x, y: y0 + h / 2, z: f.z, hx: f.hx, hy: h / 2, hz: f.hz, yaw: f.yaw ?? 0 });
/** How far along the view's ray it first meets the box (null: it misses, or beyond reach). */
export function rayBox(b: AimBox): number | null {
  const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0);
  // Into the box's frame: local x = (c, 0, −s), local z = (s, 0, c).
  const ox = aimRay.o.x - b.x, oy = aimRay.o.y - b.y, oz = aimRay.o.z - b.z, d = aimRay.d;
  const o = [ox * c - oz * s, oy, ox * s + oz * c], v = [d.x * c - d.z * s, d.y, d.x * s + d.z * c], h = [b.hx, b.hy, b.hz];
  let t0 = 0, t1 = AIM_REACH;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(v[i]!) < 1e-9) { if (Math.abs(o[i]!) > h[i]!) return null; continue; }
    let a = (-h[i]! - o[i]!) / v[i]!, e = (h[i]! - o[i]!) / v[i]!;
    if (a > e) [a, e] = [e, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, e);
    if (t0 > t1) return null;
  }
  return t0;
}
/** Whether the dot is on the thing an E sign stands for: anywhere on its whole shape (`box`, corner to corner) — the
 * sign itself isn't part of it. Without a box (none known), within a small radius of the sign. Third person: always. */
export function aimedAt(state: GameState, x: number, y: number, z: number, box?: AimBox | readonly AimBox[] | null): boolean {
  if (!state.firstPerson) return true;
  if (box) return (Array.isArray(box) ? (box as readonly AimBox[]) : [box as AimBox]).some((b) => rayBox(b) !== null);
  const g = rayGap(x, y, z);
  return !!g && g.gap < 0.3;
}
/** In first person, E acts only on a sign the dot is on (or when no sign shows at all: the hood). Sitting, riding,
 * a scripted move or a panel: E works as before. */
export function eAllowed(state: GameState): boolean {
  if (!state.firstPerson) return true;
  if (state.seat || state.bench || state.venueSeat || state.script || state.foodScript || state.scooter.riding || state.uiLock) return true;
  return aimCount.lastAimed > 0 || aimCount.lastShown === 0;
}
