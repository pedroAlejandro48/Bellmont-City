// The Go Karts Club's kart (public/models/kart.glb, from blender/kart.py): its measurements in the figure frame
// (x forward, y up, z right, the ground at y 0), the seated driver's pose, and dressing a loaded model in a kart's
// colour (its "paint" parts) with its number on the nose plate.

import * as THREE from "three";
import type { Pose } from "./rigIK";
import { KART_COLORS } from "../helmet";
import { soleContacts } from "../clothes3d";

/** Length, width (over the bumper), wheelbase, wheel radii and tracks (as blender/kart.py builds it). */
export const KART = { L: 2.0, W: 1.42, wb: 1.1, rf: 0.13, rr: 0.14, zf: 0.52, zr: 0.55, mass: 160 } as const;
/** The steering wheel's middle and its face's tilt from flat (π/2: upright, square to the kart's floor). */
export const KART_WHEEL = { center: new THREE.Vector3(0.05, 0.56, 0), tilt: Math.PI / 2, r: 0.14, rz: 0.157 } as const;
/** The number plate's middle and its face's tilt (its normal from straight up toward the front). */
export const KART_PLATE = { center: new THREE.Vector3(0.636, 0.432, 0), tilt: 1.3, w: 0.3, h: 0.22 } as const;
/** The driver's seat: hips just over the seat base, legs almost straight to the pedals, leaning back on the tall seat. */
export const KART_HIP = new THREE.Vector3(-0.32, 0.2, 0);

/** Where the hands hold the wheel (left, right) turned `turn` radians, in the figure frame. */
export function kartHands(turn = 0): [THREE.Vector3, THREE.Vector3] {
  const c = KART_WHEEL.center, t = KART_WHEEL.tilt, up = new THREE.Vector3(Math.cos(t), Math.sin(t), 0), side = new THREE.Vector3(0, 0, 1);
  const at = (a: number) => c.clone().addScaledVector(up, Math.sin(a) * KART_WHEEL.r).addScaledVector(side, Math.cos(a) * KART_WHEEL.rz)
    // (the hands hold the rim from behind it)
    .add(new THREE.Vector3(-Math.sin(t) * 0.025, Math.cos(t) * 0.025, 0));
  return [at(Math.PI + 0.25 - turn), at(-0.25 - turn)];
}
/** The pedals' faces (as blender/kart.py builds them): the middle of each face, ±z (the brake on the left, the gas
 * on the right), tipped `tilt` up from level toward the front — the soles rest on them at that angle. */
export const KART_PEDAL = { x: 0.6, y: 0.26, z: 0.27, tilt: Math.PI / 4 } as const;
/**
 * Where each ankle goes so the sole of what's worn (soleContacts: bare feet, flat shoes, thick soles, heels) lies on
 * its pedal's face at the pedal's angle, the ball of the foot on the face's middle.
 */
export function kartAnkles(worn: readonly number[]): [THREE.Vector3, THREE.Vector3] {
  const c = soleContacts(worn);
  // (How far the sole is below the ankle joint, and where along the foot its middle is, in the ankle's frame.)
  const depth = -Math.min(...c.map(([y]) => y)) - 0.46, mid = c.reduce((a, [, z]) => a + z, 0) / c.length;
  const t = KART_PEDAL.tilt, f = new THREE.Vector3(Math.cos(t), Math.sin(t), 0), n = new THREE.Vector3(Math.sin(t), -Math.cos(t), 0);
  // (f along the foot, toes up at the pedal's angle; n out of the sole into the pedal.)
  const at = (z: number) => new THREE.Vector3(KART_PEDAL.x, KART_PEDAL.y, z).addScaledVector(f, -(mid + 0.02)).addScaledVector(n, -depth);
  return [at(-KART_PEDAL.z), at(KART_PEDAL.z)];
}
/** The driver seated, hands on the wheel turned `turn`, feet on the pedals (`worn`: what's on the feet). */
export function kartSeated(turn = 0, worn: readonly number[] = []): Pose {
  return {
    hip: KART_HIP.clone(), lean: -0.22, head: 0.18,
    // (Feet either side of the nose fairing, on the pedals: brake under the left, gas under the right, toes up at the
    // pedals' angle — footTilt sets each sole along its pedal.)
    ank: kartAnkles(worn), footTilt: KART_PEDAL.tilt,
    knee: new THREE.Vector3(0.2, 1, 0), kneeOut: 0.12,
    hand: kartHands(turn), elb: [new THREE.Vector3(-0.4, -0.6, -0.8), new THREE.Vector3(-0.4, -0.6, 0.8)],
  };
}

const numbers = new Map<number, THREE.CanvasTexture>();
/** The number painted for the plate (black digits, transparent round them). */
export function numberTexture(n: number) {
  let t = numbers.get(n);
  if (t) return t;
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 188;
  const g = cv.getContext("2d")!, s = String(Math.max(0, Math.min(99, Math.round(n))));
  g.fillStyle = "#101113"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = `900 ${s.length > 1 ? 136 : 150}px Arial, Helvetica, sans-serif`;
  g.fillText(s, 128, 100);
  t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  numbers.set(n, t);
  return t;
}
const plateGeo = new THREE.PlaneGeometry(KART_PLATE.w * 0.86, KART_PLATE.h * 0.86);
const paints = new Map<string, THREE.Material>();

/**
 * Puts a kart's colour (index in KART_COLORS, or a hex) on a loaded kart model's painted parts and its number on the
 * plate; returns the number's mesh (to change it later with setKartNumber).
 */
export function dressKart(root: THREE.Object3D, color: number | string, number: number) {
  const hex = typeof color === "number" ? KART_COLORS[((color % KART_COLORS.length) + KART_COLORS.length) % KART_COLORS.length]! : color;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    if (mat?.name === "paint" || mat?.userData?.["kartPaint"]) {
      let p = paints.get(hex);
      if (!p) { const c = mat.clone(); c.color.set(hex); c.userData = { kartPaint: true }; c.name = "kartPaint"; paints.set(hex, c); p = c; }
      m.material = p;
    }
  });
  let num = root.getObjectByName("kartNumber") as THREE.Mesh | undefined;
  if (!num) {
    num = new THREE.Mesh(plateGeo, new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
    num.name = "kartNumber";
    const t = KART_PLATE.tilt, n = new THREE.Vector3(Math.sin(t), Math.cos(t), 0);
    num.position.copy(KART_PLATE.center).addScaledVector(n, 0.0045);
    num.lookAt(num.position.clone().add(n));
    root.add(num);
  }
  setKartNumber(num, number);
  return num;
}
export function setKartNumber(num: THREE.Mesh, n: number) {
  const m = num.material as THREE.MeshStandardMaterial;
  const t = numberTexture(n);
  if (m.map !== t) { m.map = t; m.needsUpdate = true; }
}
