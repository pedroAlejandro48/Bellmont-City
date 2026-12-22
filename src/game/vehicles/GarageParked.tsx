// Five vehicles left parked for good in every apartment garage: which bays and which cars/bikes (models and paint)
// come from the world's seed and the garage, so a world always shows the same ones (and everyone in a room agrees).
// Drawn like the dealership's displays (lights off, baked), solid to people, traffic boxes, cars and ragdolls.
import { useEffect, useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { GARAGE, type Garage } from "../garage";
import type { GameState } from "../state";
import { Baked } from "../Baked";
import { FOR_SALE } from "./dealer";
import { carHulls, carSpec, trafficCar } from "./carModel";
import { bikeModel } from "./bikeModel";
import { lightsOff } from "./Dealer";

const CAR_GROUPS = (0x0008 << 16) | (0xffff & ~0x0004);
const PAINT = ["#1d2a44", "#8c1c1c", "#d9d9d6", "#2b2b2e", "#6f7378", "#1f4f3a", "#b8892c", "#3a5f8a", "#f2f2ef", "#5b2340"];
export const GARAGE_PARKED = 5;

export type Parked = { kind: "car" | "bike"; id: string; color: string; x: number; z: number; yaw: number };

function hash(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

/** The garage's parked vehicles in this world (world positions on the hall's floor). */
export function parkedIn(g: Garage, seed: number): Parked[] {
  let s = (hash(`${g.key}|${seed}`) % 2147483646) + 1;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  const bays = g.spots.map((_, i) => i);
  for (let i = bays.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [bays[i], bays[j]] = [bays[j]!, bays[i]!]; }
  return bays.slice(0, GARAGE_PARKED).map((b) => {
    const sp = g.spots[b]!, v = FOR_SALE[Math.floor(rnd() * FOR_SALE.length)]!;
    const color = rnd() < 0.4 ? v.color : PAINT[Math.floor(rnd() * PAINT.length)]!;
    return { kind: v.kind, id: v.id, color, x: sp.wx, z: sp.wz, yaw: sp.wyaw };
  });
}

const cache = new Map<string, { list: Parked[]; groups: THREE.Group[] }>();

function parkedOf(g: Garage, seed: number) {
  {
    const key = `${g.key}|${seed}`;
    let c = cache.get(key);
    if (!c) {
      const list = parkedIn(g, seed);
      c = { list, groups: list.map((v) => lightsOff(v.kind === "car" ? trafficCar(v.id, v.color, false).group : bikeModel(v.id, v.color).group)) };
      cache.set(key, c);
    }
    return c;
  }
}

/** The parked vehicles' solids (mounted inside the physics world, with the garage's own). */
export function GarageParkedSolids({ g, seed }: { g: Garage; seed: number }) {
  const built = parkedOf(g, seed);
  const { world, rapier } = useRapier();
  useEffect(() => {
    const bodies = built.list.map((v) => {
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, v.yaw - Math.PI / 2, 0));
      if (v.kind === "car") {
        const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(v.x, GARAGE.G, v.z).setRotation(q));
        for (const h of carHulls(carSpec(v.id))) { const d = rapier.ColliderDesc.convexHull(h); if (d) world.createCollider(d.setCollisionGroups(CAR_GROUPS), body); }
        return body;
      }
      const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(v.x, GARAGE.G + 0.5, v.z).setRotation(q));
      world.createCollider(rapier.ColliderDesc.cuboid(1.0, 0.5, 0.22), body);
      return body;
    });
    return () => { for (const b of bodies) try { if (b.isValid()) world.removeRigidBody(b); } catch { /* the world is gone */ } };
  }, [world, rapier, built]);
  return null;
}

export function GarageParked({ g, state }: { g: Garage; state: GameState }) {
  const seed = state.worldSeed;
  const built = useMemo(() => parkedOf(g, seed), [g, seed]);
  useFrame(() => {
    // (Added after Cars rebuilt the list for this frame.)
    for (const v of built.list) {
      if (v.kind === "car") { const c = carSpec(v.id); state.carBoxes.push({ x: v.x, z: v.z, hx: c.W / 2, hz: c.L / 2 + 0.03, yaw: v.yaw }); }
      else state.carBoxes.push({ x: v.x, z: v.z, hx: 0.25, hz: 1.0, yaw: v.yaw });
    }
  }, -0.97);
  return <Baked deps={[built]}>{built.list.map((v, i) =>
    <group key={i} position={[v.x, GARAGE.G, v.z]} rotation-y={v.yaw - Math.PI / 2}><primitive object={built.groups[i]!} /></group>)}</Baked>;
}
