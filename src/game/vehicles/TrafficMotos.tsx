import { memo, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { bodyColor } from "@/platform/account";
import { CharacterBody, useBodyRig } from "../CharacterBody";
import { NpcOutfit } from "../Outfit";
import { RagdollBody, type RagdollSubject } from "../Ragdoll";
import { rng } from "../config";
import type { Accident, GameState } from "../state";
import { bikeModel, bikeSeats, type BuiltBike } from "./bikeModel";
import { riderSeated } from "./bikeMount";
import { leanLift, groundY, FOOT_LEAN, FOOT_LEAN_MAX } from "./kickstand";
import { poseRig } from "./rigIK";
import { MOTO_FALL, MOTO_LIFT, MOTO_MOUNT, MOTO_TURN, MOTO_WALK, liftLean, liftPose, liftSpot, liftYaw, remountPose, turnPose, walkPose } from "./motoRider";

/**
 * NPC motorcycles in traffic: each is a traffic vehicle of kind "moto" (Traffic drives it like any other) drawn as
 * one of the dealership's bikes, leaning into its turns, with a rider. When it crashes (`MotoDown`, set by Traffic:
 * the host's crash, or the host's "down" flag seen in a room) the bike goes down on its side and the rider is thrown
 * off as a ragdoll; once up again they walk back, lift the bike, get on and ride on (`done` tells Traffic).
 */
export type MotoDown = { at: number; side: 1 | -1; dir: [number, number]; launch: number; done?: boolean };
export type MotoModel = { lean: THREE.Group; built: BuiltBike };

/** A traffic bike's model (its own light materials), inside a group that leans it about its tyres' line. */
export function motoModel(spec: string, color: string): MotoModel {
  const b = bikeModel(spec, color), tail = b.tail.clone(), head = b.head.clone();
  b.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (m.material === b.tail) m.material = tail; else if (m.material === b.head) m.material = head; });
  const lean = new THREE.Group(); lean.add(b.group);
  return { lean, built: { ...b, tail, head } };
}

type MotoLike = { id: number; kind: string; spec: string; x: number; z: number; vx: number; vz: number; brake: boolean };
type Props = { state: GameState; vehicles: readonly MotoLike[]; models: readonly (MotoModel | null)[]; groups: () => readonly (THREE.Group | null)[]; downs: Map<number, MotoDown>; near: (i: number) => boolean };

export function TrafficMotos(p: Props) {
  return <>{p.vehicles.map((v, i) => v.kind === "moto" && p.models[i] ? <MotoRider key={i} index={i} {...p} /> : null)}</>;
}

type Phase = "ride" | "fall" | "away" | "walk" | "turn" | "lift" | "mount";

const MotoRider = memo(function MotoRider({ index, state, vehicles, models, groups, downs, near }: Props & { index: number }) {
  const rig = useBodyRig();
  const ragParts = useRef<THREE.Group[]>([]);
  const person = useMemo(() => {
    const r = rng(state.worldSeed * 17 + index * 613 + 9);
    return { color: bodyColor(r() < 0.35 ? "female" : "male"), id: 20000 + index };
  }, [state.worldSeed, index]);
  const hipX = person.color.toLowerCase() === "#f5b3cc" ? 0.05 : 0.065;
  const run = useRef<{ key: number; phase: Phase; t0: number; acc: Accident | null; from: THREE.Vector3; yaw: number; posed: boolean; spin: number; lean: number; yawV: number; steer: number; foot: number; footLean: number }>(
    { key: NaN, phase: "ride", t0: 0, acc: null, from: new THREE.Vector3(), yaw: 0, posed: false, spin: 0, lean: 0, yawV: NaN, steer: 0, foot: 0, footLean: FOOT_LEAN });
  const tmp = useMemo(() => ({ F: new THREE.Matrix4(), G: new THREE.Matrix4(), q: new THREE.Quaternion(), v: new THREE.Vector3(), one: new THREE.Vector3(1, 1, 1), X: new THREE.Vector3(1, 0, 0) }), []);
  const subject = useMemo<RagdollSubject>(() => ({
    accident: () => run.current.acc,
    pos: new THREE.Vector3(),
    yaw: () => run.current.yaw,
    time: () => state.simulationTime,
    canRise: () => true,
    vehicles: () => state.vehicles.filter((o) => o.index !== index).map((o) => o.box),
    stoodUp: (_a, yaw) => {
      const r = run.current;
      r.acc = null; r.phase = "walk"; r.t0 = state.simulationTime;
      // (Where they got up, in the bike's frame: the walk back starts there.)
      r.from.copy(subject.pos).applyMatrix4(tmp.G.copy(tmp.F).invert()); r.from.y = 0;
      r.yaw = yaw;
    },
  }), [state, index, tmp]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), now = state.simulationTime;
    const v = vehicles[index], m = models[index], g = groups()[index], root = rig.root.current;
    if (!v || !m || !g || !root) return;
    const R = bikeSeats(v.spec), r = run.current, built = m.built;
    // The bike's upright frame (the vehicle's: x forward, z right; on the road).
    const child = g.children[0];
    const qy = child ? child.quaternion : tmp.q.identity();
    const yawV = 2 * Math.atan2(qy.y, qy.w);
    tmp.F.compose(g.position, qy, tmp.one);
    const fwd = v.vx * Math.cos(yawV) - v.vz * Math.sin(yawV);
    const rate = Number.isNaN(r.yawV) || dt <= 0 ? 0 : Math.atan2(Math.sin(yawV - r.yawV), Math.cos(yawV - r.yawV)) / dt;
    r.yawV = yawV;
    const down = downs.get(index);
    // ----- what's happening -----
    if (!down) { if (r.phase !== "ride") { r.phase = "ride"; r.acc = null; r.posed = false; } }
    else if (r.key !== down.at) {
      r.key = down.at; r.t0 = now; r.posed = false;
      if (near(index)) {
        r.phase = "fall";
        // Thrown off from the seat, the way the bike was going.
        subject.pos.set(R.seat[0], 0, 0).applyMatrix4(tmp.F);
        r.yaw = Math.atan2(Math.cos(yawV), -Math.sin(yawV));
        r.acc = { phase: "down", startedAt: now, riseStartedAt: null, vehicleId: null, direction: down.dir, launchSpeed: down.launch, seed: (index * 7919 + Math.floor(now * 10)) >>> 0 };
      } else r.phase = "away";
    }
    if (down) {
      const t = now - r.t0;
      // (Never stuck down for good: lying on something, they're stood up after a while anyway.)
      if (r.phase === "fall" && t > 18 && r.acc) subject.stoodUp(r.acc, r.yaw);
      if (r.phase === "away" && t > 12) { down.done = true; }
      if (r.phase === "walk" && t >= r.from.distanceTo(liftSpot(R, down.side)) / MOTO_WALK) { r.phase = "turn"; r.t0 = now; }
      else if (r.phase === "turn" && t >= MOTO_TURN) { r.phase = "lift"; r.t0 = now; }
      else if (r.phase === "lift" && t >= MOTO_LIFT) { r.phase = "mount"; r.t0 = now; }
      else if (r.phase === "mount" && t >= MOTO_MOUNT) { down.done = true; }
    }
    // ----- the bike -----
    let lean: number;
    const t = now - r.t0;
    if (!down) {
      // Into its turns by how hard it's turning (gently), out of them as it straightens.
      const want = Math.max(-0.35, Math.min(0.35, -rate * fwd / 9.8 * 0.55));
      r.lean += (want - r.lean) * (1 - Math.exp(-3 * dt));
      // Stopped (a red light, a queue), the right foot goes down and the bike leans onto it, like a player's.
      const stopped = Math.abs(fwd) < 0.6;
      r.foot += ((stopped ? 1 : 0) - r.foot) * (1 - Math.exp(-(stopped ? 7 : 10) * dt));
      lean = r.lean * (1 - r.foot) + r.footLean * r.foot;
    } else if (r.phase === "fall" || r.phase === "away") lean = r.lean + (down.side * Math.PI / 2 - r.lean) * Math.min(1, t / MOTO_FALL) ** 2;
    else if (r.phase === "walk" || r.phase === "turn") lean = down.side * Math.PI / 2;
    else if (r.phase === "lift") lean = liftLean(t / MOTO_LIFT, down.side);
    else { lean = 0; r.lean = 0; }
    m.lean.rotation.set(lean, 0, 0); m.lean.position.y = leanLift(lean);
    if (built.steer) { r.steer += ((down ? 0 : Math.abs(fwd) > 0.5 ? Math.max(-0.4, Math.min(0.4, Math.atan(1.4 * rate / fwd))) : 0) - r.steer) * Math.min(1, dt * 8); built.steer.rotation.y = r.steer; }
    r.spin += (down && r.phase !== "ride" ? 0 : fwd) * dt / 0.32;
    for (const w of built.wheels) w.spin.rotation.x = r.spin;
    built.tail.emissiveIntensity = v.brake ? 2.5 : 0.5 + state.darkness;
    built.head.emissiveIntensity = down && r.phase !== "mount" ? 0.2 : 1.2 + state.darkness * 3;
    // ----- the rider -----
    const shown = near(index);
    root.visible = shown && r.phase !== "fall" && r.phase !== "away";
    if (!root.visible) return;
    if (r.phase === "ride") {
      // Seated, in the leaning bike's frame.
      tmp.G.makeRotationX(lean).setPosition(0, leanLift(lean), 0).premultiply(tmp.F);
      let pose = riderSeated(R); const ankR = pose.ank[1];
      if (r.foot > 0.001) {
        // (As Player: down ahead of the seat and out to the side, flat on the ground; the lean is what the
        // straightened leg needs, up to FOOT_LEAN_MAX.)
        const e = r.foot * r.foot * (3 - 2 * r.foot), fz = 0.38, fx = Math.max(R.seat[0] + 0.26, R.feet[0] + 0.04);
        const joint = pose.hip.clone().add(tmp.v.set(0, 0, hipX)), reach = 0.92 * 0.985;
        const footAt = (l: number) => new THREE.Vector3(fx, groundY(-fz, l) + 0.075, fz);
        let need = FOOT_LEAN;
        while (need < FOOT_LEAN_MAX && joint.distanceTo(footAt(need)) > reach) need += 0.01;
        r.footLean = Math.min(FOOT_LEAN_MAX, need);
        ankR.lerp(footAt(lean), e);
        pose = { ...pose, lean: (pose.lean ?? 0) * (1 - e), reach: e < 0.5 && !!pose.reach, rest: e };
      }
      poseRig(rig, tmp.G, pose);
      // (The foot on the ground lies flat, not pointed as on the peg.)
      if (r.foot > 0.5) root.userData["pointFeet"] = false;
      return;
    }
    const side = down!.side;
    const pose = r.phase === "walk" ? walkPose(r.from, liftSpot(R, side), t * MOTO_WALK)
      : r.phase === "turn" ? turnPose(liftSpot(R, side), Math.atan2(-(liftSpot(R, side).z - r.from.z), liftSpot(R, side).x - r.from.x), liftYaw(side), t / MOTO_TURN)
      : r.phase === "lift" ? liftPose(R, side, Math.min(1, t / MOTO_LIFT), hipX)
      : remountPose(R, side, Math.min(1, t / MOTO_MOUNT), hipX);
    poseRig(rig, tmp.F, pose);
    // (On foot the feet are flat; only on the bike are they pointed on the pegs.)
    if (r.phase !== "mount") root.userData["pointFeet"] = false;
  }, 0.56);

  return <>
    <CharacterBody rig={rig} color={person.color} />
    <NpcOutfit rig={rig} color={person.color} id={person.id} ragdoll={() => ragParts.current} />
    <RagdollBody subject={subject} color={person.color} onMeshes={(m) => { ragParts.current = m; }} />
  </>;
});
