// Riding behind another player on their bike (rooms only): E beside a ridden bike that has nobody behind its rider
// gets on its passenger seat (the same move as the rider's, onto the back seat and pegs, hands on the rider's
// shoulders — Player.tsx poses it); E or Space gets off on the right. If the rider wants off, the passenger gets
// off first (the rider asks in presence: `pillionOff`); if the rider crashes, the passenger is knocked down too.
// The body is carried by the rider's bike as drawn here, and sent relative to it (pose `pb`/`pm`).

import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { aimBox } from "../aim";
import { InteractionPrompt } from "../InteractionPrompt";
import { knockedByPlayer, type GameState } from "../state";
import { bikeFrame, PILLION_MOVE, PILLION_SECONDS } from "./bikeMount";
import { bikeSeats } from "./bikeModel";

/** How near the passenger seat (m) E reaches, and how slowly the bike must be going (m/s). */
const REACH = 1.25, STILL = 0.8;
const F = new THREE.Matrix4(), INV = new THREE.Matrix4(), v = new THREE.Vector3(), e = new THREE.Euler(), q = new THREE.Quaternion();

/** The passenger seat in the world for a remote bike, and which side of it (+1 left, −1 right) `at` is on. */
function seatOf(obj: THREE.Object3D, at: THREE.Vector3, model: string) {
  obj.updateWorldMatrix(true, false);
  bikeFrame(obj.matrixWorld, F);
  const pass = bikeSeats(model).pass[0];
  const seat = new THREE.Vector3(pass, 0, 0).applyMatrix4(F);
  const local = v.copy(at).applyMatrix4(INV.copy(F).invert());
  return { seat, side: local.z < 0 ? 1 : -1, dist: Math.hypot(local.x - pass, local.z) };
}

const why = (...a: unknown[]) => { if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __pilWhy?: unknown[] }).__pilWhy = a; };

function yawOf(obj: THREE.Object3D) { return e.setFromQuaternion(obj.getWorldQuaternion(q), "YXZ").y; }

export function Pillion({ state }: { state: GameState }) {
  const candidate = () => {
    if (state.pillion || state.scooter.riding || state.scooter.action || state.accident || state.health <= 0 || state.bench || state.script || state.seat || state.interior || state.level) return null;
    let best: { peer: string; side: number; seat: THREE.Vector3; dist: number; obj: THREE.Object3D } | null = null;
    for (const [peer, b] of state.remoteBikes) {
      if (!b.riding || b.passenger || b.down || b.speed > STILL || !b.obj.visible) continue;
      const s = seatOf(b.obj, state.pos, b.model);
      if (s.dist < REACH && (!best || s.dist < best.dist)) best = { peer, ...s, obj: b.obj };
    }
    return best;
  };
  useFrame(() => {
    const now = state.simulationTime, pl = state.pillion;
    if (pl) {
      const b = state.remoteBikes.get(pl.peer), t = now - pl.at;
      // (The rider left the room, or got off some other way: stand up where the body is.)
      if (!b || (!b.riding && pl.phase !== "off")) { why("gone", !!b); state.pillion = null; return; }
      // The rider crashed: down goes the passenger too, thrown the way the bike was going.
      if (b.down || state.accident) {
        why("down", b.down, !!state.accident); state.pillion = null;
        if (!state.accident) { const y = yawOf(b.obj); knockedByPlayer(state, [Math.sin(y), Math.cos(y)], 6, Math.floor(Math.random() * 1e8)); }
        return;
      }
      if (pl.phase === "on" && t >= PILLION_SECONDS) { pl.phase = "seated"; pl.at = now; pl.since = Date.now(); }
      const askedOff = b.askOff !== null && b.askOff > pl.since;
      if (pl.phase === "seated" && (askedOff || state.interactQueued || state.jumpQueued)) { why("off", askedOff, state.interactQueued, state.jumpQueued); pl.phase = "off"; pl.at = now; }
      if (pl.phase === "off" && t >= PILLION_MOVE) {
        // Off on the right, beside the back seat facing the bike (where the move off ends).
        state.rotY = yawOf(b.obj) + Math.PI / 2;
        state.pillion = null;
      }
      state.interactQueued = false; state.jumpQueued = false; state.keys.clear();
      return;
    }
    if (!state.interactQueued) return;
    const c = candidate();
    if (!c) return;
    state.interactQueued = false; state.jumpQueued = false; state.keys.clear();
    state.pillion = { peer: c.peer, phase: "on", at: now, side: c.side, origin: state.pos.clone(), yaw: state.rotY, since: Date.now() };
  }, -0.52);
  return <InteractionPrompt state={state} sample={() => {
    const c = candidate(), pl = state.pillion;
    if (pl?.phase === "seated") { const b = state.remoteBikes.get(pl.peer); if (b) { const s = seatOf(b.obj, state.pos, b.model); return { visible: true, x: s.seat.x, y: 1.7, z: s.seat.z, time: state.simulationTime }; } }
    return { visible: !!c, x: c?.seat.x ?? 0, y: 1.0, z: c?.seat.z ?? 0, time: state.simulationTime, box: c ? aimBox(c.seat.x, c.seat.y, c.seat.z, 0.6, 1.0, 1.6, yawOf(c.obj)) : null };
  }} />;
}
