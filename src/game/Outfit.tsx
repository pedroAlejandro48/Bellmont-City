// Puts the worn clothes (clothes3d) on a body: the character rig, and the same outfit on its ragdoll's parts. Rebuilt
// only when what's worn changes; skirts, dresses and long coats are refitted round the legs every frame.
// Long hair swings with the head (hair3d hairSway).
import { withHelmet } from "./helmet";
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { BodyRig } from "./CharacterBody";
import { genderOfColor, npcOutfit, npcOutfitNoHat } from "./npcOutfits";
import { hairSway, type HairSway } from "./hair3d";
import { heightOf, withHeight } from "./bodyHeight";
import type { RestaurantKind } from "./config";
import { canDressUniform, dressUniform, uniformOf, withUniform } from "./uniformDress";
import { RAGDOLL_SEG, buildOutfit, fitSkirt, heelLift, footPitch, layerSkirts, type Dressed, type SegKey } from "./clothes3d";
/** A long coat's tail kept over a skirt or a dress worn under it (after both are fitted). */
export function layerAll(skirts: Dressed["skirts"]) {
  const coat = skirts.find((s) => s.coat);
  if (coat) for (const s of skirts) if (s !== coat) layerSkirts(coat, s);
}
import { ankleOf, levelFeet } from "./feet";

/** One NPC outfit build a frame (the frame told by the clock's time, the same for every callback in it). */
let buildFrame = -1;
// (At most one NPC outfit is built a frame, and none within BUILD_GAP ms of the last: right after loading dozens of
// people come into view at once, and one each frame kept a phone's every frame long for many seconds.)
const BUILD_GAP = 120;
let buildAt = 0;
function takeBuild(t: number) { const now = performance.now(); if (t === buildFrame || now - buildAt < BUILD_GAP) return false; buildFrame = t; buildAt = now; return true; }

type Worn = { dressed: Dressed; holders: THREE.Object3D[]; sway?: HairSway | null };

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
    if (f && ankle) { ankle.add(f); holders.push(f); }
  }
  return holders;
}
function detach(w: Worn | null) {
  if (!w) return;
  for (const h of w.holders) h.parent?.remove(h);
  w.sway?.dispose();
  for (const s of w.dressed.skirts) s.mesh.geometry.dispose();
  w.dressed.dispose();
}

/** The body's own material (the first mesh found on that part). */
function skinOf(o: THREE.Object3D | null): THREE.Material | undefined {
  let m: THREE.Material | undefined;
  o?.traverse((c) => { if (!m && (c as THREE.Mesh).isMesh && c.name !== "outfit" && !c.parent?.name.includes("outfit")) m = (c as THREE.Mesh).material as THREE.Material; });
  return m;
}

export function Outfit({ rig, worn, ragdoll, low }: { rig: BodyRig; worn: () => readonly number[]; ragdoll?: () => readonly (THREE.Object3D | null)[]; low?: () => boolean }) {
  const uni = useRef<{ kind: string | null; off: () => void }>({ kind: null, off: () => {} });
  useEffect(() => () => { uni.current.off(); uni.current = { kind: null, off: () => {} }; }, []);
  const key = useRef<string | null>(null), onBody = useRef<Worn | null>(null), onRagdoll = useRef<Worn | null>(null), ragdollKey = useRef<string>("");
  useEffect(() => () => { detach(onBody.current); detach(onRagdoll.current); onBody.current = onRagdoll.current = null; key.current = null; }, []);
  const tick = useRef(Math.floor(Math.random() * 4));
  useFrame((state, dt) => {
    const lo = !!low?.(), list = worn(), k = `${list.join(",")}|${lo ? "low" : "full"}`;
    if (!rig.root.current) return;
    // (The character's height: the whole body scaled, from the worn list's height number.)
    const sc = heightOf(list);
    if (rig.root.current.scale.x !== sc) rig.root.current.scale.setScalar(sc);
    // (A restaurant's uniform, worn while working a shift there.)
    const u = uniformOf(list);
    if (u !== uni.current.kind && canDressUniform()) { uni.current.off(); uni.current = { kind: u, off: u ? dressUniform(rig, u) : () => {} }; }
    // (NPCs and workers dress one at a time — at most one outfit built a frame — so a crowd walking into full detail
    // together, or appearing at once, never stalls a frame building all of theirs.)
    if (k !== key.current && low && !takeBuild(state.clock.elapsedTime)) { /* next frame */ }
    else if (k !== key.current) {
      key.current = k; detach(onBody.current); detach(onRagdoll.current); onRagdoll.current = null; ragdollKey.current = "";
      const dressed = buildOutfit(list, skinOf(rig.torso.current), { low: lo });
      onBody.current = { dressed, holders: attach(dressed, (s) => rig[s].current, () => 0), sway: hairSway(dressed.parts.head ?? []) };
      // In heels the body's own feet tip toe-down inside the shoes (Player lifts the body by the heel).
      const th = footPitch(list);
      for (const shin of [rig.shinL.current, rig.shinR.current]) {
        const f = ankleOf(shin)?.children.find((c) => c.name === "foot");
        if (f) { f.position.set(0, -0.06 * Math.sin(th), 0.06 * Math.cos(th)); f.rotation.x = Math.PI / 2 + th; }
      }
    }
    // Out of view (CharacterBody's cull): nothing below needs doing until it's seen again.
    const culled = !!rig.root.current.userData["culled"];
    // Feet flat on the floor (feet.ts).
    if (!culled) levelFeet(rig);
    // The same outfit on the ragdoll (built once its parts exist).
    const parts = ragdoll?.() ?? [];
    const rk = `${k}|${parts.length}`;
    // (Its ragdoll is dressed only while it's down — the waiting ragdolls are hidden — and, for NPCs, within the
    // same one-a-frame budget.)
    if (parts.length && rk !== ragdollKey.current && parts[1]?.visible && (!low || takeBuild(state.clock.elapsedTime))) {
      ragdollKey.current = rk; detach(onRagdoll.current);
      const dressed = buildOutfit(list, skinOf(parts[1] ?? null), { low: lo });
      onRagdoll.current = { dressed, holders: attach(dressed, (s) => parts[RAGDOLL_SEG[s].part], (s) => RAGDOLL_SEG[s].dy) };
    }
    const b = onBody.current;
    // Long hair swings with the head.
    if (!culled && b?.sway && rig.head.current && rig.root.current.visible) b.sway.update(rig.head.current, dt);
    // (Skirts are refitted round the legs every frame for the player; people in the street every other frame, and
    // every fourth once they're far enough for the low-detail outfit — a crowd coming into view as you drive used
    // to spend most of the frame on this.)
    const every = low ? (lo ? 4 : 2) : 1;
    if (!culled && (tick.current++ % every) === 0 && b?.dressed.skirts.length && rig.hips.current && rig.thighL.current && rig.shinL.current && rig.thighR.current && rig.shinR.current && rig.root.current.visible)
      { for (const s of b.dressed.skirts) fitSkirt(s, rig.hips.current, [{ thigh: rig.thighL.current, shin: rig.shinL.current }, { thigh: rig.thighR.current, shin: rig.shinR.current }], rig.torso.current ? { obj: rig.torso.current, dy: 0 } : undefined); layerAll(b.dressed.skirts); }
    const r = onRagdoll.current, p = parts;
    if (r?.dressed.skirts.length && p[1]?.visible && p[3] && p[4] && p[5] && p[6])
      { for (const s of r.dressed.skirts) fitSkirt(s, s.mesh.parent ?? p[1]!, [{ thigh: p[3], shin: p[4], ragdoll: true }, { thigh: p[5], shin: p[6], ragdoll: true }], p[1] ? { obj: p[1], dy: RAGDOLL_SEG.torso.dy } : undefined); layerAll(r.dressed.skirts); }
  }, 0.6);
  return null;
}

/** An NPC's or worker's clothes: their own combination (by gender and id), in full detail whenever they're near the
 * camera and as a lighter copy of the same drawings far off (switching with a little slack so it doesn't flicker). */
export function NpcOutfit({ rig, color, id, ragdoll, uniform, helmet, noHat, size }: { rig: BodyRig; color: string; id: number; ragdoll?: () => readonly (THREE.Object3D | null)[]; uniform?: RestaurantKind; /** A racer's helmet (and seatbelt): its colour index. */ helmet?: number; /** In a car: a hat would go through the roof. */ noHat?: boolean; /** Their height (bodyHeight.ts index; as modelled if left out). */ size?: number | undefined }) {
  // (A restaurant worker's uniform rides in the worn list, so Outfit puts it on and the hair sits under its hat.)
  const worn = withHeight(withHelmet(withUniform(noHat ? npcOutfitNoHat(genderOfColor(color), id) : npcOutfit(genderOfColor(color), id), uniform), helmet), size);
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
