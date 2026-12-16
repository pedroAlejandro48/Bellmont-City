// Motorcycles you own but aren't using: each stands (or lies) where it was left, drawn as its own model and paint,
// solid for walking, riding and traffic (state.ownBikes). Walking up to one of yours makes it the bike you use: the
// one you had is parked where it stands, and the E there is this bike's (mount / pick up). In a room every player's
// parked bikes go out in presence `obk` (state.remoteOwnBikes), so everyone sees them where they are.
import { PARK_LEAN } from "./kickstand";
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { canInteractScooter, scooterFootprint, scooterInteractionDistance, SCOOTER_COLLISION_PARTS, SCOOTER_COLLISION_GROUPS } from "../config";
import { ScooterModel, type ScooterLook } from "../Scooter";
import type { ParkedBike } from "../life";
import type { GameState, OtherBike } from "../state";

/** Make `p` (index into life.bikes) the bike in use; the one in use takes its place in the list, where it stands. */
export function swapOwnBike(state: GameState, i: number) {
  const L = state.life, bike = state.scooter, p = L.bikes[i];
  if (!p) return;
  L.bikes[i] = { id: L.bikeId, model: L.bike, paint: L.bikePaint, x: bike.pos.x, y: bike.pos.y, z: bike.pos.z, yaw: bike.yaw, ...(bike.fallen ? { fallen: true, side: bike.fallSide } : {}), ...(L.bikeKeyIn ? { keyIn: true } : {}) };
  L.bikeId = p.id; L.bike = p.model; L.bikePaint = p.paint; L.bikeKeyIn = !!p.keyIn;
  bike.pos.set(p.x, p.y, p.z); bike.yaw = p.yaw; bike.fallen = !!p.fallen; bike.fallSide = p.side ?? 1;
  bike.fallenAt = p.fallen ? state.simulationTime - 10 : null; bike.speed = 0; bike.engine = false; bike.park = false;
  bike.tip = 0; bike.tipVel = 0; bike.throwRemaining = 0; bike.pushVelocity.set(0, 0, 0); bike.steering = 0;
  delete bike.susp; delete bike.pitch; bike.roll = 0; bike.snapLean = true;
}

const sig = (list: ParkedBike[]) => list.map((b) => `${b.id}|${b.model}|${b.paint ?? ""}|${b.x.toFixed(2)}|${b.y.toFixed(2)}|${b.z.toFixed(2)}|${b.yaw.toFixed(3)}|${b.fallen ? b.side ?? 1 : 0}`).join(";");

export function OwnBikes({ state }: { state: GameState }) {
  const [shown, setShown] = useState<{ key: string; bike: ParkedBike }[]>([]);
  const last = useRef("");
  // Before the bike's own E and engine handling (Scooter, −0.965): the nearest of your bikes is the one you use.
  useFrame(() => {
    const L = state.life, bike = state.scooter;
    if (bike.id === "own" && L.bikes.length && !bike.riding && !bike.action && bike.throwRemaining <= 0 && !state.accident && state.health > 0 && !state.inAuto) {
      const me: [number, number] = [state.pos.x, state.pos.z];
      const mine = canInteractScooter(me, [bike.pos.x, bike.pos.z], bike.yaw, bike.fallen, bike.fallSide) ? scooterInteractionDistance(me, [bike.pos.x, bike.pos.z], bike.yaw) : Infinity;
      let best = -1, bd = Infinity;
      L.bikes.forEach((p, i) => {
        if (!canInteractScooter(me, [p.x, p.z], p.yaw, !!p.fallen, p.side ?? 1)) return;
        const d = scooterInteractionDistance(me, [p.x, p.z], p.yaw);
        if (d < bd) { bd = d; best = i; }
      });
      if (best >= 0 && bd < mine - 0.05) swapOwnBike(state, best);
    }
    const all = [...L.bikes.map((b) => ({ key: `me:${b.id}`, bike: b })), ...[...state.remoteOwnBikes].flatMap(([peer, list]) => list.map((b) => ({ key: `${peer}:${b.id}`, bike: b })))];
    const boxes: OtherBike[] = all.map(({ key, bike: b }) => ({ id: `own:${key}`, box: scooterFootprint(b.x, b.z, b.yaw, !!b.fallen, b.side ?? 1), fallen: !!b.fallen }));
    state.ownBikes = boxes;
    const s = all.map((a) => a.key).join(",") + "#" + sig(all.map((a) => a.bike));
    if (s !== last.current) { last.current = s; setShown(all.map((a) => ({ key: a.key, bike: { ...a.bike } }))); }
  }, -0.97);
  useEffect(() => () => { state.ownBikes = []; }, [state]);
  return <>{shown.map(({ key, bike }) => <ParkedOwnBike key={key} state={state} bike={bike} />)}</>;
}

function ParkedOwnBike({ state, bike }: { state: GameState; bike: ParkedBike }) {
  const { world, rapier } = useRapier();
  const look = useMemo<ScooterLook>(() => ({ darkness: 0, scooter: { riding: false, steering: 0, braking: false, speed: 0, engine: false }, life: { bike: bike.model, bikePaint: bike.paint } }), [bike.model, bike.paint]);
  const g = useRef<THREE.Group>(null);
  useFrame(() => { look.darkness = state.darkness; });
  const lean = bike.fallen ? -Math.PI / 2 * (bike.side ?? 1) : PARK_LEAN, lift = bike.fallen ? 0.3 : 0;
  useEffect(() => {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, bike.yaw, lean, "YXZ"));
    const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(bike.x, bike.y + lift, bike.z).setRotation(q));
    body.userData = "scooter";
    for (const part of SCOOTER_COLLISION_PARTS) world.createCollider(rapier.ColliderDesc.cuboid(part.half[0], part.half[1], part.half[2]).setTranslation(part.center[0], part.center[1], part.center[2]).setCollisionGroups(SCOOTER_COLLISION_GROUPS), body);
    return () => { try { if (body.isValid()) world.removeRigidBody(body); } catch { /* world gone */ } };
  }, [world, rapier, bike.x, bike.y, bike.z, bike.yaw, lean, lift]);
  return <group ref={g} position={[bike.x, bike.y + lift, bike.z]} rotation={[0, bike.yaw, lean, "YXZ"]}>
    <ScooterModel state={look} headlight={false} />
  </group>;
}
