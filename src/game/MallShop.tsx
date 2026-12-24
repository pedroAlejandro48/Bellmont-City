// Bell Mall's floor 2 shop (mallShop.ts layout): the tables, board, platform, shelf and counter with everything on
// show (MallModel), the clerk behind the counter; E on a thing takes it into a free hand (a suitcase: the left),
// E at the counter with things not paid for opens the checkout (components/MallCheckout.tsx, uiLock "mallPay").
// Leaving floor 2 with them puts them back.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { InteractionPrompt } from "./InteractionPrompt";
import { aimBox, rayBox, type AimBox } from "./aim";
import { facesAt } from "./Apartments";
import { BODY_PARTS, CharacterBody, useBodyRig } from "./CharacterBody";
import { Outfit } from "./Outfit";
import { genderOfColor, npcOutfit } from "./npcOutfits";
import { MallModel } from "./MallModels";
import { isSuitcase, mallItem, type MallUpLayout } from "./mallShop";
import { MallCartsView, mallCartUnpaid, stepMallCarts } from "./MallCarts";
import { toLocal, toWorld } from "./restaurantRoom";
import { holding } from "./handsHeld";
import { npcGender } from "./pedestrians";
import { bodyColor } from "@/platform/account";
import type { MallUpper } from "./mall";
import { toast, type GameState } from "./state";

/** Things not paid for yet in your hands (`mall:<id>`), by hand. */
export function mallUnpaid(state: GameState) {
  const out: { side: "left" | "right"; id: string }[] = [];
  for (const side of ["right", "left"] as const) { const h = state.storeHands[side]; if (h && !h.paid && h.kind.startsWith("mall:")) out.push({ side, id: h.kind.slice(5) }); }
  return out;
}

/** Each frame, on floor 2 of a mall (`up`; null elsewhere): E on things and at the counter. */
export function stepMallShop(state: GameState, up: MallUpper | null, pr: { visible: boolean; x: number; y: number; z: number; box?: AimBox | null }, dt = 1 / 60) {
  pr.visible = false; pr.box = null;
  if (import.meta.env['VITE_TRAFFIC_AUDIT']) (window as unknown as { __mallDbg: unknown }).__mallDbg = { up: up?.key, lvl: state.level?.floor, inCar: state.inCar, key: state.interior?.key, ui: state.uiLock, script: !!state.script, fs: !!state.foodScript, e: state.interactQueued };
  const pushing = state.mallPush?.phase === "push";
  const onFloor = !!up && state.level?.floor === 2 && !state.inCar && state.interior?.key === up.key;
  // The carts first (taking hold, pushing, laying things in, taking paid things out).
  if (up && stepMallCarts(state, up, onFloor, pr, dt) && state.mallPush?.phase !== "push") return;
  if (!onFloor) {
    // Gone from floor 2 with things not paid for: they're put back.
    for (const { side } of mallUnpaid(state)) state.storeHands[side] = null;
    if (state.uiLock === "mallPay") state.uiLock = null;
    return;
  }
  if (state.uiLock || ((state.script || state.foodScript) && !pushing) || state.accident || state.health <= 0) return;
  const L = up!, S = L.shop, f = L.frame, y0 = L.y, p = state.pos, [lx, lz] = toLocal(f, p.x, p.z), yaw = state.rotY - f.rot;
  const unpaid = [...mallUnpaid(state), ...mallCartUnpaid(state)];
  // The counter: standing in front of it (or the dot on it) with things to pay for.
  const c = S.counter, [cwx, cwz] = toWorld(f, c.x, c.z), cBox = aimBox(cwx, y0, cwz, c.w, c.top, c.d, f.rot);
  const atCounter = Math.abs(lx - c.x) < c.w / 2 + 0.4 && lz > c.z && lz < c.z + c.d / 2 + (pushing ? 2.9 : 1.4) && (state.firstPerson ? rayBox(cBox) !== null : facesAt(yaw, lx, lz, c.x, c.z, 1.2));
  if (atCounter && unpaid.length) {
    const [wx, wz] = toWorld(f, c.x, c.z + c.d / 2);
    Object.assign(pr, { visible: true, x: wx, y: y0 + c.top + 0.15, z: wz, box: cBox });
    if (state.interactQueued) { state.interactQueued = false; state.uiLock = "mallPay"; state.keys.clear(); }
    return;
  }
  if (pushing) return;
  // A thing on show within reach that you're facing (first person: the one the dot is on).
  const mine = new Set([state.storeHands.left?.kind, state.storeHands.right?.kind, ...Object.values(state.mallCarts).flat().flatMap((c) => c.items.map((t) => `mall:${t.id}`))]);
  let best: { i: number; d: number; box: AimBox } | null = null;
  S.slots.forEach((s, i) => {
    if (mine.has(`mall:${s.id}`)) return;
    const d = Math.hypot(s.x - lx, s.z - lz);
    if (d > 1.7) return;
    const it = mallItem(s.id)!, big = it.kind === "caseB" || it.kind === "caseS", [wx, wz] = toWorld(f, s.x, s.z);
    const box = aimBox(wx, y0 + s.y - (it.kind === "clock" ? 0.18 : 0), wz, big ? 0.5 : 0.3, big ? 0.75 : it.kind === "clock" ? 0.36 : 0.3, big ? 0.35 : 0.3, f.rot + s.yaw);
    const ok = state.firstPerson ? rayBox(box) !== null : facesAt(yaw, lx, lz, s.x, s.z, 0.75);
    if (ok && (!best || d < best.d)) best = { i, d, box };
  });
  if (import.meta.env['VITE_TRAFFIC_AUDIT']) Object.assign((window as unknown as { __mallDbg: object }).__mallDbg, { best: best ? (best as { i: number }).i : null, lx, lz, yaw });
  if (!best) return;
  const b = best as { i: number; d: number; box: AimBox }, s = S.slots[b.i]!, it = mallItem(s.id)!;
  const [wx, wz] = toWorld(f, s.x, s.z);
  Object.assign(pr, { visible: true, x: wx, y: y0 + s.y + (it.kind === "clock" ? 0.25 : isSuitcase(it.kind) ? 0.85 : 0.35), z: wz, box: b.box });
  if (!state.interactQueued) return;
  state.interactQueued = false;
  // Suitcases go in the left hand (they roll beside you); anything else the right, else the left.
  if (isSuitcase(it.kind) && (state.life.suitcase || mallUnpaid(state).some((u) => isSuitcase(mallItem(u.id)!.kind)))) { toast(state, "One suitcase at a time", "warn"); return; }
  // (A backpack or purse is carried in the right hand.)
  // (One thing a hand, like Fresh Market: the right first, else the left — a suitcase only ever rolls by the left.)
  const side = isSuitcase(it.kind) ? (holding(state, "left") === null ? "left" : null)
    : holding(state, "right") === null ? "right" : holding(state, "left") === null ? "left" : null;
  if (!side) { toast(state, "Your hands are full", "warn"); return; }
  state.storeHands[side] = { kind: `mall:${s.id}` as never, paid: false };
}

/** Floor 2's shop as drawn, in the building's room frame at floor 2's height (inside Mall's upper group). */
export function MallShopView({ S, up, state }: { S: MallUpLayout; up: MallUpper; state: GameState }) {
  const mats = useMemo(() => ({
    table: new THREE.MeshStandardMaterial({ color: "#efe9e1", roughness: 0.55 }),
    top: new THREE.MeshStandardMaterial({ color: "#3b2f2a", roughness: 0.45 }),
    board: new THREE.MeshStandardMaterial({ color: "#e7dfd3", roughness: 0.8 }),
    peg: new THREE.MeshStandardMaterial({ color: "#9aa0a8", roughness: 0.35, metalness: 0.6 }),
    platform: new THREE.MeshStandardMaterial({ color: "#2f3238", roughness: 0.7 }),
    counter: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.5 }),
    band: new THREE.MeshStandardMaterial({ color: "#b3242c", roughness: 0.6 }),
  }), []);
  const clerk = useBodyRig(), color = useMemo(() => bodyColor(npcGender(state.worldSeed, 5151)), [state.worldSeed]);
  // (Dressed at full detail straight away: one clerk, not queued behind the street's crowd.)
  const clerkWorn = useMemo(() => npcOutfit(genderOfColor(color), 5151), [color]);
  const hidden = useRef(new Set<string>()), groups = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    hidden.current.clear();
    for (const h of [state.storeHands.left, state.storeHands.right]) if (h && !h.paid && h.kind.startsWith("mall:")) hidden.current.add(h.kind.slice(5));
    for (const c of state.mallCarts[up.key] ?? []) for (const t of c.items) hidden.current.add(t.id);
    const mp = state.mallPush; if (mp?.phase === "put" && mp.key === up.key && state.simulationTime - mp.t0 > 0.55) { const s = S.slots[mp.slot]; if (s) hidden.current.add(s.id); }
    S.slots.forEach((s, i) => { const g = groups.current[i]; if (g) g.visible = !hidden.current.has(s.id); });
    // The clerk: standing still behind the counter, arms down at the sides.
    const r = clerk.root.current;
    if (import.meta.env['VITE_TRAFFIC_AUDIT']) (window as unknown as { __mallClerk: unknown }).__mallClerk = r;
    if (r) { r.position.set(S.staff.x, 0, S.staff.z); r.rotation.y = S.staff.yaw; }
    for (const part of BODY_PARTS) { const g = clerk[part].current; if (g && part !== "root") g.rotation.set(0, 0, 0); }
  });
  const B = (w: number, h: number, d: number) => <boxGeometry args={[w, h, d]} />;
  return <group>
    {S.fixtures.map((x, i) => <group key={`fx${i}`} position={[x.x, 0, x.z]} rotation-y={x.rot}>
      {x.type === "mallTable" && <>
        <mesh position-y={x.h - 0.03} material={mats.top} castShadow receiveShadow>{B(x.w, 0.06, x.d)}</mesh>
        <mesh position-y={(x.h - 0.06) / 2} material={mats.table} castShadow receiveShadow>{B(x.w - 0.3, x.h - 0.06, x.d - 0.3)}</mesh>
      </>}
      {x.type === "mallWallBoard" && <>
        <mesh position-y={0.4 + x.h / 2} material={mats.board} receiveShadow>{B(x.w, x.h, x.d)}</mesh>
      </>}
      {x.type === "mallCounterSide" && <mesh position-y={x.h / 2} material={mats.counter} castShadow receiveShadow>{B(x.w, x.h, x.d)}</mesh>}
      {x.type === "mallCaseRow" && <mesh position-y={x.h / 2} material={mats.platform} receiveShadow>{B(x.w, x.h, x.d)}</mesh>}
      {x.type === "mallShelf" && <>
        <mesh position-y={x.h - 0.02} material={mats.top} castShadow receiveShadow>{B(x.w, 0.04, x.d)}</mesh>
        <mesh position-y={(x.h - 0.04) / 2} material={mats.table} castShadow receiveShadow>{B(x.w, x.h - 0.04, x.d - 0.04)}</mesh>
      </>}
      {x.type === "mallCounter" && <>
        <mesh position-y={x.h - 0.025} material={mats.top} castShadow receiveShadow>{B(x.w + 0.06, 0.05, x.d + 0.06)}</mesh>
        <mesh position-y={(x.h - 0.05) / 2} material={mats.counter} castShadow receiveShadow>{B(x.w, x.h - 0.05, x.d)}</mesh>
        <mesh position={[0, x.h * 0.62, -x.d / 2 - 0.003]} material={mats.band}>{B(x.w, 0.12, 0.005)}</mesh>
      </>}
    </group>)}
    {/* The backpacks hang on pegs from the board. */}
    {S.slots.map((s, i) => { const it = mallItem(s.id)!; return <group key={s.id} ref={(g) => { groups.current[i] = g; }} position={[s.x, s.y, s.z]} rotation-y={s.yaw}>
      {it.kind === "backpack" && <mesh position={[0, 0.5, -0.12]} rotation-x={Math.PI / 2} material={mats.peg}><cylinderGeometry args={[0.008, 0.008, 0.2, 6]} /></mesh>}
      <MallModel id={s.id} shown />
    </group>; })}
    <MallCartsView up={up} state={state} />
    <group><CharacterBody rig={clerk} color={color} /><Outfit rig={clerk} worn={() => clerkWorn} /></group>
  </group>;
}
