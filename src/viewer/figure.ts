// A plain three.js copy of the game's character (CharacterBody's proportions), dressed with the game's own clothes —
// for the clothes catalog's pictures and 3D viewer, outside the game.
import * as THREE from "three";
import { TORSO_SHAPE, WOMAN_COLOR, shoulderOf, hipsOf } from "../game/bodyShape";
import { footHidden, shoesOverFoot } from "../game/feet";
import { buildOutfit, fitSkirt, heelLift, footPitch, soleContacts, type SegKey } from "../game/clothes3d";
import { heightOf } from "../game/bodyHeight";
import { bodyReady, makeBody, type BodyMesh } from "../game/bodyMesh";
import { fitOutfit } from "../game/clothFit";

export type Figure = { root: THREE.Group; seg: Record<SegKey, THREE.Group>; body?: BodyMesh | null; dispose(): void };

/** `stance`: stand like the game's body (legs apart as in Player, a woman's closer, the height in the worn list, the
 * shoes' soles on the floor) — the starter panel's preview; without it, the catalog's plain upright figure. */
export function makeFigure(worn: readonly number[], colorIn?: string, stance = false): Figure {
  const color = colorIn ?? (globalThis as { __body?: string }).__body ?? "#8fa6c4";
  const body = new THREE.MeshStandardMaterial({ color, roughness: 0.72 }), headMat = new THREE.MeshStandardMaterial({ color, roughness: 0.4 });
  const cap = (r: number, len: number) => new THREE.CapsuleGeometry(r, Math.max(0.01, len), 6, 14);
  // (The game's Blender body once its file is in — in the game; the catalog keeps the capsules.)
  const blender = bodyReady();
  const bone = (g: THREE.Group, len: number, r: number) => { if (blender) return; const m = new THREE.Mesh(cap(r, len - r * 0.5), body); m.position.y = -len / 2; m.castShadow = true; g.add(m); };
  const grp = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
  const root = new THREE.Group(), hips = grp(root, 0, 0.95);
  const seg = { hips } as Record<SegKey, THREE.Group>, ankles = {} as Record<"L" | "R", THREE.Group>;
  const female = color.toLowerCase() === WOMAN_COLOR, SH = shoulderOf(female);
  const woman = stance && female, { x: hx, inward } = hipsOf(female), splay = 0.13;
  for (const [s, x] of [["L", hx], ["R", -hx]] as const) {
    const thigh = grp(hips, x), shin = grp(thigh, 0, -0.46);
    thigh.rotation.z = x > 0 ? splay - inward : inward - splay;
    bone(thigh, 0.46, 0.075); bone(shin, 0.46, 0.075);
    const ankle = grp(shin, 0, -0.46); ankle.name = "ankle";
    if (!blender) { const foot = new THREE.Mesh(cap(0.07, 0.1), body); foot.name = "foot"; foot.position.set(0, 0, 0.06); foot.rotation.x = Math.PI / 2; const fg = grp(ankle); fg.name = "foot"; fg.add(foot); }
    seg[`thigh${s}`] = thigh; seg[`shin${s}`] = shin; ankles[s] = ankle;
  }
  const torso = grp(hips); seg.torso = torso;
  const sh = grp(torso, 0, 0.55);
  if (!blender) {
    const trunk = new THREE.Mesh(cap(0.16, 0.29), body); trunk.position.y = 0.28; trunk.scale.set(TORSO_SHAPE.sx, 1, TORSO_SHAPE.sz); torso.add(trunk);
    const line = new THREE.Mesh(cap(SH.r, SH.len), body); line.rotation.z = Math.PI / 2; sh.add(line);
  }
  for (const [s, x] of [["L", SH.arm], ["R", -SH.arm]] as const) {
    const arm = grp(sh, x), fore = grp(arm, 0, -0.3);
    bone(arm, 0.3, 0.06); bone(fore, 0.28, 0.055);
    arm.rotation.z = s === "L" ? 0.07 : -0.07; fore.rotation.x = -0.06;
    seg[`arm${s}`] = arm; seg[`fore${s}`] = fore;
  }
  const head = grp(sh, 0, 0.25); seg.head = head;
  if (!blender) {
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 12), body); neck.position.y = 0.06; sh.add(neck);
    head.add(new THREE.Mesh(new THREE.SphereGeometry(0.14, 24, 18), headMat));
  }
  const bm = blender ? makeBody(female ? "f" : "m", { root, hips, torso, head, thighL: seg.thighL, shinL: seg.shinL, ankleL: ankles.L, thighR: seg.thighR, shinR: seg.shinR, ankleR: ankles.R, armL: seg.armL, foreL: seg.foreL, armR: seg.armR, foreR: seg.foreR }, body) : null;
  // The clothes.
  const dressed = buildOutfit(worn, body, { female });
  // (On the Blender body, the layers are laid on its own shape and skinned with it: clothFit.ts.)
  const fitted = bm ? fitOutfit(dressed, bm) : null;
  for (const [k, objs] of Object.entries(dressed.parts) as [SegKey, THREE.Object3D[]][]) {
    // (What's on the foot hangs from the ankle, as on the game's bodies, and is fitted round the body's foot.)
    const ank = bm && (k === "shinL" || k === "shinR") ? ankles[k === "shinL" ? "L" : "R"] : null, f = ank ? new THREE.Group() : null;
    if (f) f.position.y = 0.46;
    for (const o of objs) (f && o.userData["foot"] ? f : seg[k]).add(o);
    if (f && ank) { ank.add(f); shoesOverFoot(ank, f); }
  }
  const lift = heelLift(worn), th = footPitch(worn);
  root.position.y = stance ? 0 : lift;
  if (stance) root.scale.setScalar(heightOf(worn));
  for (const s of ["L", "R"] as const) { const f = ankles[s].children.find((c) => c.name === "foot"); if (f) { f.rotation.x = th; f.visible = !footHidden(worn); } }
  bm?.setShod(footHidden(worn));
  root.updateMatrixWorld(true); bm?.update();
  if (stance) {
    // (Shoes on the floor, as Player puts them.)
    let low = Infinity; const v = new THREE.Vector3();
    for (const sh of [seg.shinL, seg.shinR]) for (const [y, z] of soleContacts(worn)) low = Math.min(low, v.set(0, y, z).applyMatrix4(sh.matrixWorld).y);
    root.position.y -= low; root.updateMatrixWorld(true);
  }
  for (const sk of dressed.skirts) fitSkirt(sk, hips, [{ thigh: seg.thighL, shin: seg.shinL }, { thigh: seg.thighR, shin: seg.shinR }]);
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { root, seg, body: bm, dispose: () => { fitted?.dispose(); bm?.dispose(); dressed.dispose(); body.dispose(); headMat.dispose(); } };
}
