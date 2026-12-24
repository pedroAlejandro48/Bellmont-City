// Bell Mall's bags and gadgets on a body (the player's own: BagRig in Player; another player's: RemoteBags):
// - a worn backpack on the back, a worn purse flat under the right arm with its strap over the right shoulder (fitted
//   to the clothes: bagFit.ts), the right arm hanging out over the purse;
// - a suitcase standing upright beside the left leg, its handle drawn out to the left hand, which stays locked on its
//   grip (it rolls along as you walk or run, and rises with a jump); taking hold of one, the hand goes down to the
//   handle and draws it up;
// - Bell Mall things in a hand (a carried bag hangs from it); a watch on the left wrist;
// - putting a carried bag on / taking a worn one off (E): the right hand takes it over the shoulder in one smooth
//   movement (Catmull-Rom through the hand's places), the bag changing from hand to back/shoulder half way.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { MallModel } from "./MallModels";
import { CASE, PACK_BACK, caseExtension, fitBackpack, fitPurse } from "./bagFit";
import { handWorld, reachArm, POLES } from "./arms";
import { isSuitcase, isWearableBag, mallItem } from "./mallShop";
import type { BodyRig } from "./CharacterBody";
import type { GameState } from "./state";
import { ModelPart } from "./Model";
import { floorHeight as floorHeightOf } from "./config";

const PACK_TOP = [0.54, 0.54, 0.54, 0.54, 0.5], PACK_H = [0.42, 0.42, 0.42, 0.42, 0.42 * 0.82];
/** How long the hand takes to draw a suitcase's handle up, and to put a bag on or take it off. */
export const CASE_GRAB = 0.9, BAG_MOVE = 1.5;
/** What a body carries (mall ids): in each hand, the worn bag, the suitcase (and how long it's been held, s), the
 * watch, and a bag move under way (`on`: putting it on; t: seconds in). */
export type BagLook = { r: string | null; l: string | null; bag: string | null; cs: string | null; csT: number; watch: string | null; move: { on: boolean; t: number; id: string } | null; /** The right hand's laptop is open (yours, out of the inventory). */ open?: boolean };
export const NO_BAGS: BagLook = { r: null, l: null, bag: null, cs: null, csT: 9, watch: null, move: null };

const smooth = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
/** Catmull-Rom through points (u 0..1 over the whole path). */
function through(pts: THREE.Vector3[], u: number, out: THREE.Vector3) {
  const n = pts.length - 1, f = Math.min(n - 1e-6, Math.max(0, u * n)), i = Math.floor(f), t = f - i;
  const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(n, i + 2)]!;
  const t2 = t * t, t3 = t2 * t;
  return out.set(0, 0, 0)
    .addScaledVector(p0, -0.5 * t3 + t2 - 0.5 * t).addScaledVector(p1, 1.5 * t3 - 2.5 * t2 + 1)
    .addScaledVector(p2, -1.5 * t3 + 2 * t2 + 0.5 * t).addScaledVector(p3, 0.5 * t3 - 0.5 * t2);
}
/** How far down from the hand a bag carried by its handle hangs (its height). */
const HANG: Record<string, number> = { backpack: 0.47, purseS: 0.34, purseB: 0.36 };

/** Draws and poses whatever Bell Mall things the rig carries (`look()` read each frame). */
export function BagRig({ rig, look, hidden }: { rig: BodyRig; look: () => BagLook; hidden?: () => boolean }) {
  const worn = useRef<THREE.Group>(null), wornStraps = useRef<THREE.Group>(null), caseG = useRef<THREE.Group>(null), handle = useRef<THREE.Group>(null);
  const rG = useRef<THREE.Group>(null), lG = useRef<THREE.Group>(null), watchG = useRef<THREE.Group>(null);
  const fit = useRef<{ key: string; arm: number; strap: THREE.Mesh[] } | null>(null);
  const cur = useRef<BagLook>(NO_BAGS), shownKey = useRef("");
  const v = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler() }), []);
  const dropFit = () => { const f = fit.current; if (f) for (const m of f.strap) { m.parent?.remove(m); m.geometry.dispose(); } fit.current = null; };
  useEffect(() => () => dropFit(), []);
  // (What's drawn: re-rendered only when something carried changes.)
  const [, setShown] = useState("");
  useFrame(() => {
    const L = look(); cur.current = L;
    const key = `${L.r}|${L.l}|${L.bag}|${L.cs}|${L.watch}|${L.move?.id}|${L.open}`;
    if (key !== shownKey.current) { shownKey.current = key; setShown(key); }
    const torso = rig.torso.current, root = rig.root.current, armL = rig.armL.current, armR = rig.armR.current, foreL = rig.foreL.current, foreR = rig.foreR.current;
    const off = hidden?.() ?? false;
    if (!torso || !root || !armL || !armR || !foreL || !foreR) return;
    const mv = L.move, half = mv ? mv.t / BAG_MOVE : 0;
    // ---- The worn bag: on the body once a putting-on is half done (and until a taking-off is). ----
    const wornId = mv ? (mv.on ? (half >= 0.5 ? mv.id : null) : (half < 0.5 ? mv.id : null)) : L.bag;
    const it = wornId ? mallItem(wornId) : null, W = worn.current;
    if (W) {
      if (W.parent !== torso) torso.add(W);
      W.visible = !!it && !off;
      const key = it ? `${wornId}|${torso.children.length}` : "";
      if (it && fit.current?.key !== key) {
        dropFit();
        const arms = [armL, armR];
        if (it.kind === "backpack") {
          const i = Number(wornId!.slice(8)) - 1, top = PACK_TOP[i] ?? 0.54;
          const f = fitBackpack(torso, arms, top, top - (PACK_H[i] ?? 0.42));
          W.position.set(0, 0, f.dz); W.rotation.set(0, 0, 0);
          const mat = new THREE.MeshStandardMaterial({ color: it.color, roughness: 0.8 });
          const strap = f.straps.map((g) => { const m = new THREE.Mesh(g, mat); m.castShadow = true; torso.add(m); return m; });
          fit.current = { key, arm: 0, strap };
        } else {
          const size = it.kind === "purseS" ? "S" : "B", f = fitPurse(torso, arms, size);
          W.position.copy(f.pos); W.rotation.set(0, 0, 0);
          const mat = new THREE.MeshStandardMaterial({ color: "#2a2420", roughness: 0.6 });
          const m = new THREE.Mesh(f.strap, mat); m.castShadow = true; torso.add(m);
          fit.current = { key, arm: f.arm, strap: [m] };
        }
      }
      if (!it && fit.current) dropFit();
      if (fit.current) for (const m of fit.current.strap) m.visible = !!it && !off;
      // (A worn purse: the right arm hangs out over it, the forearm straight down.)
      if (it && it.kind !== "backpack" && fit.current && !mv && !L.r) { armR.rotation.z -= fit.current.arm; foreR.rotation.z += fit.current.arm; }
    }
    // ---- Putting a bag on / taking it off: the right hand over the shoulder and back. ----
    if (mv) {
      const pack = mallItem(mv.id)?.kind === "backpack";
      root.updateWorldMatrix(true, true);
      const side = foreR.localToWorld(v.a.set(0, -0.28, 0)).clone();
      const pts = [side, torso.localToWorld(new THREE.Vector3(-0.3, 0.32, 0.12)), torso.localToWorld(new THREE.Vector3(-0.2, pack ? 0.66 : 0.6, pack ? -0.06 : 0.02)), torso.localToWorld(new THREE.Vector3(-0.3, 0.32, 0.12)), side];
      const u = smooth(half), w = Math.sin(Math.PI * Math.min(1, half));
      through(pts, u, v.b);
      reachArm(armR, foreR, v.b, POLES.out(-1), Math.min(1, w * 1.6));
    }
    // ---- In the hands. ----
    const hand = (g: THREE.Group | null, fore: THREE.Object3D, id: string | null) => {
      if (!g) return;
      const show = !!id && !off && !(id && isSuitcase(mallItem(id)?.kind ?? "watch"));
      g.visible = show;
      if (!show || !id) return;
      fore.updateWorldMatrix(true, false); handWorld(fore, g.position);
      const k = mallItem(id)!.kind;
      root.getWorldQuaternion(v.q); v.e.setFromQuaternion(v.q, "YXZ");
      if (k === "laptop" && L.open && g === rG.current) {
        // Your own laptop, open: held up in front like the phone, its screen turned to face you.
        g.position.y -= 0.02;
        g.rotation.set(-0.35, v.e.y + Math.PI, 0, "YXZ");
      } else if (k === "laptop") {
        // Closed, carried at the side like a folder: the hand on its top edge, the laptop hanging down along the leg.
        g.position.y -= 0.135;
        g.rotation.set(0, v.e.y, Math.PI / 2, "YXZ");
      } else {
        g.position.y -= HANG[k] ?? 0.04;
        g.rotation.set(0, v.e.y + (k === "backpack" ? Math.PI / 2 : 0), 0, "YXZ");
      }
    };
    const inR = mv ? (mv.on ? (half < 0.5 ? mv.id : null) : (half >= 0.5 ? mv.id : null)) : L.r;
    hand(rG.current, foreR, inR);
    hand(lG.current, foreL, L.l);
    // ---- The suitcase: upright beside the left leg, the hand locked on its drawn-out handle. ----
    const C = caseG.current, H = handle.current, cs = L.cs ? mallItem(L.cs) : null;
    if (C && H) {
      if (C.parent !== root) root.add(C);
      C.visible = !!cs && !off;
      if (cs) {
        const size = cs.kind === "caseS" ? "S" : "B";
        root.updateWorldMatrix(true, false); armL.updateWorldMatrix(true, false);
        const shY = root.worldToLocal(armL.getWorldPosition(v.a)).y;
        const ext = caseExtension(size, shY) * smooth(L.csT / CASE_GRAB);
        H.position.y = ext;
        C.position.set(CASE.side - CASE.inset, 0, 0); C.rotation.set(0, Math.PI / 2, 0);
        C.updateWorldMatrix(true, false);
        const grip = C.localToWorld(v.b.set(0, CASE[size].grip + ext + 0.035, 0.03));
        reachArm(armL, foreL, grip, new THREE.Vector3(0.1, 0, -1), Math.min(1, L.csT / (CASE_GRAB * 0.45)));
      }
    }
    // ---- The watch on the left wrist. ----
    const Wt = watchG.current;
    if (Wt) { if (Wt.parent !== foreL) foreL.add(Wt); Wt.visible = !!L.watch && !off; }
  }, 0.66);
  const L = cur.current;
  return <>
    <group ref={worn}>{(L.bag ?? L.move?.id) && <WornBag id={(L.move?.id ?? L.bag)!} />}</group>
    <group ref={wornStraps} />
    <group ref={caseG}>{L.cs && <><ModelPart file="mall" node={L.cs} shadow /><group ref={handle}><ModelPart file="mall" node={`${L.cs}Handle`} shadow /></group></>}{!L.cs && <group ref={handle} />}</group>
    <group ref={rG}>{(L.r ?? L.move?.id) && <MallModel id={(L.move?.id ?? L.r)!} lid={L.open ? -1.85 : 0} />}</group>
    <group ref={lG}>{L.l && <MallModel id={L.l} lid={0} />}</group>
    <group ref={watchG} position={[0, -0.215, 0]}>{L.watch && <ModelPart file="mall" node={L.watch} shadow={false} />}</group>
  </>;
}
/** A worn bag's body in the torso's frame (the backpack's panel at PACK_BACK, a purse's top middle at 0). */
function WornBag({ id }: { id: string }) {
  const it = mallItem(id);
  if (!it || !isWearableBag(it.kind)) return null;
  void PACK_BACK;
  return <ModelPart file="mall" node={id} shadow />;
}

/** Bell Mall things lying on the ground (the 16 nearest; the inventory's ground drawing leaves them out). */
export function MallGround({ state }: { state: GameState }) {
  const [items, setItems] = useState<{ id: number; m: string; x: number; y: number; z: number; yaw: number }[]>([]);
  const sig = useRef("");
  useFrame(() => {
    const px = state.pos.x, pz = state.pos.z;
    const all = state.groundItems.filter((g) => g.kind.startsWith("mall:"));
    const near = all.length <= 16 ? all : [...all].sort((a, b) => Math.hypot(a.x - px, a.z - pz) - Math.hypot(b.x - px, b.z - pz)).slice(0, 16);
    // (Picked up: gone once the hand gets there.)
    const act = state.invAct, gone = act?.kind === "pickup" && act.done ? act.ground : undefined;
    const shown = near.filter((g) => g.id !== gone), s = shown.map((g) => g.id).join(",");
    if (s !== sig.current) { sig.current = s; setItems(shown.map((g) => ({ id: g.id, m: g.kind.slice(5), x: g.x, y: g.y ?? floorHeightOf(g.x, g.z), z: g.z, yaw: g.yaw }))); }
  });
  return <>{items.map((g) => <group key={g.id} position={[g.x, g.y, g.z]} rotation-y={g.yaw}><MallModel id={g.m} /></group>)}</>;
}
