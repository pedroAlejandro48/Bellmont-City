import * as THREE from "three";
import { useSyncExternalStore } from "react";
import { modelReady, onModels } from "./models";
import { SHOULDER } from "./bodyShape";

/**
 * The stick figure's parts, modelled in Blender (blender/stickman.py → stickman.glb): capsules, the neck and the
 * head, each centred on its own origin. Until the file is in, the same shapes made by three stand in (one shared copy
 * of each for every character).
 */
export type StickName = "leg" | "arm" | "fore" | "foot" | "torso" | "shoulder" | "neck" | "head"
  | "rPelvis" | "rTorso" | "rLeg" | "rArm" | "rFore";

const cap = (r: number, len: number, rad = 12, seg = 6) => new THREE.CapsuleGeometry(r, len, seg, rad);
const FALLBACK: Record<StickName, () => THREE.BufferGeometry> = {
  leg: () => cap(0.075, 0.46),
  arm: () => cap(0.06, 0.3),
  fore: () => cap(0.055, 0.28),
  foot: () => cap(0.07, 0.1),
  torso: () => cap(0.16, 0.29, 16, 8),
  shoulder: () => cap(SHOULDER.r, SHOULDER.len),
  neck: () => new THREE.CylinderGeometry(0.07, 0.07, 0.12, 12),
  head: () => new THREE.SphereGeometry(0.14, 24, 18),
  rPelvis: () => cap(0.115, 0.26 - 0.08),
  rTorso: () => cap(0.16, 0.56 - 0.22, 16, 8),
  rLeg: () => cap(0.075, 0.46),
  rArm: () => cap(0.06, 0.3),
  rFore: () => cap(0.055, 0.28),
};
const made = new Map<StickName, THREE.BufferGeometry>();

/** A stick part's geometry: Blender's once loaded, else the shared stand-in. Never dispose it. */
export function stick(name: StickName): THREE.BufferGeometry {
  // Always three's own shapes, as the stick figure first had them: stickman.glb's parts came out inside out (every
  // face wound inward), so with front faces drawn the body looked see-through — clothes behind it and the elbows'
  // capsule ends showed — and its neck was smoothed into a cone. The file stays only as a model source.
  let f = made.get(name);
  if (!f) { f = FALLBACK[name](); f.userData["shared"] = true; made.set(name, f); }
  return f;
}

/** React: re-render when the Blender parts come in (they then replace the stand-ins). */
export function useStickReady() { return useSyncExternalStore(onModels, () => modelReady("stickman")); }

/** The characters' skin: plain matte plastic — no shine, weak reflections, the colour a little toned down. */
export function skinMaterial(color: string) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0, envMapIntensity: 0.35 });
  m.color.multiplyScalar(0.88);
  return m;
}
