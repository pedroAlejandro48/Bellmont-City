// A bike delivery's order: a paper bag waiting on the restaurant's counter. Walk in, E at the counter and the left
// hand reaches over and takes it (one smooth reach out and back); it then hangs from that hand until it's handed in
// at the address (jobs.ts jobInteract pays for it).
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { SIDEWALK_H } from "./config";
import { COUNTER } from "./restaurantRoom";
import { handWorld } from "./arms";
import { handFree } from "./handsHeld";
import { aimBox } from "./aim";
import { InteractionPrompt } from "./InteractionPrompt";
import { toast, type GameState } from "./state";

const REACH = 1.0, CONTACT = 0.45;
const BAG = { w: 0.26, h: 0.3, d: 0.16 };
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

export function DeliveryBag({ state }: { state: GameState }) {
  const bag = useRef<THREE.Group>(null);
  const looks = useMemo(() => ({ paper: new THREE.MeshStandardMaterial({ color: "#c8a27a", roughness: 0.9 }), fold: new THREE.MeshStandardMaterial({ color: "#a8835c", roughness: 0.9 }), seal: new THREE.MeshStandardMaterial({ color: "#c62828", roughness: 0.6 }) }), []);
  const v = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const job = state.job, pick = job?.pick, g = bag.current;
    if (!g) return;
    if (!job || !pick || job.stage === "deliver" && pick.bag !== "held") { g.visible = false; return; }
    const counterY = SIDEWALK_H + COUNTER.height;
    const inside = state.interior?.key === pick.key && state.interior.phase === "inside";
    if (pick.bag === "counter") {
      g.visible = Math.hypot(pick.x - state.pos.x, pick.z - state.pos.z) < 40;
      g.position.set(pick.x, counterY, pick.z); g.rotation.set(0, pick.yaw, 0);
      if (state.interactQueued && inside && !state.script && Math.hypot(pick.x - state.pos.x, pick.z - state.pos.z) < 1.25) {
        state.interactQueued = false;
        if (!handFree(state, "left")) { toast(state, "Your hands are full", "warn", "Put down what you're holding (Q) first."); return; }
        pick.bag = "reach"; pick.at = state.simulationTime;
      }
      return;
    }
    if (pick.bag === "reach") {
      const t = (state.simulationTime - pick.at) / REACH;
      // Out over the counter to the bag's handle and back: one smooth movement (the hand takes it at CONTACT).
      const k = t < CONTACT ? smooth(t / CONTACT) : 1 - smooth((t - CONTACT) / (1 - CONTACT));
      v.set(pick.x, counterY + BAG.h + 0.04, pick.z);
      state.foodScript = { x: state.pos.x, z: state.pos.z, yaw: state.rotY, walk: 0, sit: 0, shuffle: 0, lean: 0.25 * k, left: { at: v.clone(), blend: k, pole: "low" }, right: null };
      if (t >= CONTACT && job.stage === "pickup") {
        job.stage = "deliver"; job.startedAt = state.simulationTime;
        state.waypoint = { x: job.to[0], z: job.to[1], label: `Deliver to ${job.label}` };
      }
      if (t < CONTACT) { g.visible = true; g.position.set(pick.x, counterY, pick.z); return; }
      if (t >= 1) { pick.bag = "held"; state.foodScript = null; }
    }
  }, -0.75);
  // (Hung on the hand after the body is posed this frame.)
  useFrame(() => {
    const pick = state.job?.pick, g = bag.current, fore = state.avatar.body[9];
    if (!g || !pick || pick.bag === "counter" || (pick.bag === "reach" && (state.simulationTime - pick.at) / REACH < CONTACT)) return;
    if (!fore) { g.visible = false; return; }
    fore.updateWorldMatrix(true, false);
    handWorld(fore, v);
    g.visible = true;
    g.position.set(v.x, v.y - BAG.h - 0.03, v.z); g.rotation.set(0, state.rotY, 0);
  }, 0.5);
  return <>
    <group ref={bag} visible={false}>
      <mesh material={looks.paper} position={[0, BAG.h / 2, 0]} castShadow><boxGeometry args={[BAG.w, BAG.h, BAG.d]} /></mesh>
      <mesh material={looks.fold} position={[0, BAG.h + 0.012, 0]} castShadow><boxGeometry args={[BAG.w * 0.98, 0.025, BAG.d * 0.55]} /></mesh>
      <mesh material={looks.seal} position={[0, BAG.h - 0.02, BAG.d / 2 + 0.002]}><planeGeometry args={[0.07, 0.05]} /></mesh>
    </group>
    <InteractionPrompt state={state} sample={() => {
      const pick = state.job?.pick;
      const ok = !!pick && pick.bag === "counter" && state.interior?.key === pick.key && state.interior.phase === "inside" && Math.hypot(pick.x - state.pos.x, pick.z - state.pos.z) < 1.25;
      return ok && pick ? { visible: true, x: pick.x, y: SIDEWALK_H + COUNTER.height + BAG.h + 0.12, z: pick.z, time: state.simulationTime, box: aimBox(pick.x, SIDEWALK_H + COUNTER.height, pick.z, BAG.w + 0.1, BAG.h + 0.05, BAG.w + 0.1), label: "E" } : { visible: false, x: 0, y: 0, z: 0, time: 0 };
    }} />
  </>;
}
