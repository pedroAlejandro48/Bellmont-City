// Puts the worn clothes (clothes3d) on a body: the character rig, and the same outfit on its ragdoll's parts. Rebuilt
// only when what's worn changes; skirts, dresses and long coats are refitted round the legs every frame.
// Long hair swings with the head (hair3d hairSway).
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { BodyRig } from "./CharacterBody";
import { genderOfColor, npcOutfit } from "./npcOutfits";
import { hairSway, type HairSway } from "./hair3d";
import { heightOf } from "./bodyHeight";
import { RAGDOLL_SEG, buildOutfit, fitSkirt, heelLift, footPitch, type Dressed, type SegKey } from "./clothes3d";
import { ankleOf, footHidden, levelFeet, shoesOverFoot } from "./feet";
import { WOMAN_COLOR } from "./bodyShape";
import { bodyOn, fitOutfit, type Fitted } from "./clothFit";

type Worn = { dressed: Dressed; holders: THREE.Object3D[]; sway?: HairSway | null; fitted?: Fitted | null };

function attach(dressed: Dressed, target: (k: SegKey) => THREE.Object3D | null | undefined, dy: (k: SegKey) => number): THREE.Object3D[] {
  const holders: THREE.Object3D[] = [];
  for (const [k, objs] of Object.entries(dressed.parts) as [SegKey, THREE.Object3D[]][]) {
    const parent = target(k);
    if (!parent) continue;
    const h = new THREE.Group(); h.position.y = dy(k); h.name = "outfit";
    // (On the body, what's on the foot hangs from the ankle joint, so it stays flat on the floor: feet.ts.)
    const ankle = k === "shinL" || k === "shinR" ? ankleOf(parent) : null;
    const f = ankle ? new THREE.Group() : null;
    if (f) { f.position.y = 0.46; f.name = "outfit"; }
    for (const o of objs) (f && o.userData["foot"] ? f : h).add(o);
    parent.add(h); holders.push(h);
    if (f && ankle) { ankle.add(f); holders.push(f); shoesOverFoot(ankle, f); }
  }
  return holders;
}

function detach(w: Worn | null) {
  if (!w) return;
  for (const h of w.holders) h.parent?.remove(h);
  w.fitted?.dispose();
  w.sway?.dispose();
  for (const s of w.dressed.skirts) s.mesh.geometry.dispose();
  w.dressed.dispose();
}

/** The body's own material (the first mesh found on that part). */
/** A woman's body (pink) wears the clothes cut for her. */
function femaleSkin(m: THREE.Material | undefined) {
  const c = (m as THREE.MeshStandardMaterial | undefined)?.color;
  return !!c && "#" + c.getHexString() === WOMAN_COLOR;
}
function skinOf(o: THREE.Object3D | null): THREE.Material | undefined {
  let m: THREE.Material | undefined;
  o?.traverse((c) => { if (!m && (c as THREE.Mesh).isMesh && c.name !== "outfit" && !c.parent?.name.includes("outfit")) m = (c as THREE.Mesh).material as THREE.Material; });
  return m;
}

export function Outfit({ rig, worn, ragdoll, low }: { rig: BodyRig; worn: () => readonly number[]; ragdoll?: () => readonly (THREE.Object3D | null)[]; low?: () => boolean }) {
  const key = useRef<string | null>(null), onBody = useRef<Worn | null>(null), onRagdoll = useRef<Worn | null>(null), ragdollKey = useRef<string>("");
  useEffect(() => () => { detach(onBody.current); detach(onRagdoll.current); onBody.current = onRagdoll.current = null; key.current = null; }, []);
  useFrame((_, dt) => {
    if (!rig.root.current) return;
    // (Rebuilt once the Blender body is on the rig: the clothes are laid on its shape, clothFit.ts.)
    const body = bodyOn(rig.root.current);
    const lo = !!low?.(), list = worn(), k = `${list.join(",")}|${lo ? "low" : "full"}|${body ? "b" : ""}`;
    // (The character's height: the whole body scaled, from the worn list's height number.)
    const sc = heightOf(list);
    if (rig.root.current.scale.x !== sc) rig.root.current.scale.setScalar(sc);
    if (k !== key.current) {
      key.current = k; detach(onBody.current); detach(onRagdoll.current); onRagdoll.current = null; ragdollKey.current = "";
      const skin = skinOf(rig.torso.current), dressed = buildOutfit(list, skin, { low: lo, female: body ? body.gender === "f" : femaleSkin(skin) });
      const fitted = body ? fitOutfit(dressed, body) : null;
      onBody.current = { dressed, holders: attach(dressed, (s) => rig[s].current, () => 0), sway: hairSway(dressed.parts.head ?? []), fitted };
      // In heels the body's own feet tip toe-down inside the shoes (Player lifts the body by the heel).
      const th = footPitch(list), hide = footHidden(list);
      for (const shin of [rig.shinL.current, rig.shinR.current]) {
        const f = ankleOf(shin)?.children.find((c) => c.name === "foot");
        if (f) { f.rotation.x = th; f.visible = !hide; }
      }
      body?.setShod(hide);
    }
    // Feet flat on the floor (feet.ts).
    levelFeet(rig);
    // The same outfit on the ragdoll (built once its parts exist).
    const parts = ragdoll?.() ?? [];
    const rBody = bodyOn(parts[1]);
    const rk = `${k}|${parts.length}|${rBody ? "b" : ""}`;
    if (parts.length && rk !== ragdollKey.current) {
      ragdollKey.current = rk; detach(onRagdoll.current);
      const skin = skinOf(parts[1] ?? null), dressed = buildOutfit(list, skin, { low: lo, female: rBody ? rBody.gender === "f" : femaleSkin(skin) });
      const fitted = rBody ? fitOutfit(dressed, rBody) : null;
      rBody?.setShod(footHidden(list));
      onRagdoll.current = { dressed, holders: attach(dressed, (s) => parts[RAGDOLL_SEG[s].part], (s) => RAGDOLL_SEG[s].dy), fitted };
    }
    const b = onBody.current;
    // Long hair swings with the head.
    if (b?.sway && rig.head.current && rig.root.current.visible) b.sway.update(rig.head.current, dt);
    if (b?.dressed.skirts.length && rig.hips.current && rig.thighL.current && rig.shinL.current && rig.thighR.current && rig.shinR.current && rig.root.current.visible)
      for (const s of b.dressed.skirts) fitSkirt(s, rig.hips.current, [{ thigh: rig.thighL.current, shin: rig.shinL.current }, { thigh: rig.thighR.current, shin: rig.shinR.current }], rig.torso.current ? { obj: rig.torso.current, dy: 0 } : undefined);
    const r = onRagdoll.current, p = parts;
    if (r?.dressed.skirts.length && p[1]?.visible && p[3] && p[4] && p[5] && p[6])
      for (const s of r.dressed.skirts) fitSkirt(s, s.mesh.parent ?? p[1]!, [{ thigh: p[3], shin: p[4], ragdoll: true }, { thigh: p[5], shin: p[6], ragdoll: true }], p[1] ? { obj: p[1], dy: RAGDOLL_SEG.torso.dy } : undefined);
  }, 0.6);
  return null;
}

/** An NPC's or worker's clothes: their own combination (by gender and id), in full detail whenever they're near the
 * camera and as a lighter copy of the same drawings far off (switching with a little slack so it doesn't flicker). */
export function NpcOutfit({ rig, color, id, ragdoll }: { rig: BodyRig; color: string; id: number; ragdoll?: () => readonly (THREE.Object3D | null)[] }) {
  const worn = npcOutfit(genderOfColor(color), id);
  const camera = useThree((t) => t.camera), far = useRef(true), at = useRef(new THREE.Vector3());
  const low = () => {
    const r = rig.root.current;
    if (!r) return far.current;
    r.getWorldPosition(at.current);
    const d = at.current.distanceTo(camera.position);
    if (far.current && d < 20) far.current = false; else if (!far.current && d > 26) far.current = true;
    return far.current;
  };
  if ((globalThis as { __noNpcOutfit?: boolean }).__noNpcOutfit) return null;
  return <Outfit rig={rig} worn={() => worn} low={low} {...(ragdoll ? { ragdoll } : {})} />;
}
