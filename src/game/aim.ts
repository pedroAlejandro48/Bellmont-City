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
/**
 * Whether the dot is on the thing an E sign at (x, y, z) stands for: the thing is below its sign, so this is the ray
 * passing within `r` of the upright segment from the floor (`down` below the sign) up to just over it. Third person:
 * always.
 */
export function aimedAt(state: GameState, x: number, y: number, z: number, r = 0.32, down = 1.8): boolean {
  if (!state.firstPerson) return true;
  // The closest approach between the ray and the upright segment.
  const o = aimRay.o, d = aimRay.d, lo = y - down, hi = y + 0.15;
  const h = Math.hypot(d.x, d.z);
  let t: number;
  if (h < 1e-4) t = 0; else t = ((x - o.x) * d.x + (z - o.z) * d.z) / (h * h);
  t = Math.max(0.05, Math.min(AIM_REACH, t));
  const py = Math.max(lo, Math.min(hi, o.y + d.y * t)), dx = o.x + d.x * t - x, dz = o.z + d.z * t - z, dy = o.y + d.y * t - py;
  return Math.hypot(dx, dy, dz) < r;
}
/** In first person, E acts only on a sign the dot is on (or when no sign shows at all: the hood). Sitting, riding,
 * a scripted move or a panel: E works as before. */
export function eAllowed(state: GameState): boolean {
  if (!state.firstPerson) return true;
  if (state.seat || state.bench || state.venueSeat || state.script || state.foodScript || state.scooter.riding || state.uiLock) return true;
  return aimCount.lastAimed > 0 || aimCount.lastShown === 0;
}
