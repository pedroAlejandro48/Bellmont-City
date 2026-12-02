import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { GameState } from "./state";
import { quality } from "./quality";
import { roomShadow, roomShadowsOK, takeFixtures, updateRoomShadows, type Fixture } from "./roomLight";

/** How many real (shadow-casting) ceiling lights there are: a fixed number, so drawing code never rebuilds. */
export const POOL_SIZE = () => (roomShadowsOK() ? (quality().shadowMap >= 4096 ? 6 : 5) : 3);

/**
 * The real ceiling lights: apartment rooms and hallways, the stairwells' landings, the little room on the roof all
 * offer their lit fixtures each frame (lightFixture); the lights nearest you take them, each keeping the fixture it
 * had while it's still among the nearest. Room lights stay in their rooms through their shadows (not on Low).
 */
export function LightPool({ state }: { state: GameState }) {
  const n = useMemo(() => POOL_SIZE(), []);
  const refs = useRef<(THREE.PointLight | null)[]>([]);
  const held = useRef<(string | null)[]>(Array.from({ length: n }, () => null));
  const frame = useRef(0);
  useFrame(() => {
    const fx = takeFixtures(), p = state.pos;
    // The nearest lit fixtures (a light that reaches you counts closer than one that doesn't).
    const score = (f: Fixture) => Math.hypot(f.x - p.x, (f.y - p.y - 1) * 1.6, f.z - p.z) - f.distance * 0.25;
    const chosen = [...fx].sort((a, b) => score(a) - score(b)).slice(0, n);
    const byId = new Map(chosen.map((f) => [f.id, f]));
    const slots = held.current, free: number[] = [];
    for (let i = 0; i < n; i++) { const id = slots[i]; if (id && byId.has(id)) byId.delete(id); else { slots[i] = null; free.push(i); } }
    const fresh = new Set<number>();
    for (const f of byId.values()) { const i = free.shift(); if (i === undefined) break; slots[i] = f.id; fresh.add(i); }
    const all = new Map(chosen.map((f) => [f.id, f]));
    const list: { light: THREE.PointLight; fresh: boolean }[] = [];
    for (let i = 0; i < n; i++) {
      const L = refs.current[i]; if (!L) continue;
      const f = slots[i] ? all.get(slots[i]!) : undefined;
      // (A shadow-casting light whose shadow map has never been drawn breaks every lit material — nothing lit gets
      // drawn at all — so each light's map is drawn once even while it's off, parked far below the city.)
      if (L.castShadow && !L.shadow.map) L.shadow.needsUpdate = true;
      if (!f) { L.intensity = 0; L.position.set(0, -1000, 0); continue; }
      const moved = L.position.distanceToSquared(new THREE.Vector3(f.x, f.y, f.z)) > 1e-6;
      L.position.set(f.x, f.y, f.z); L.intensity = f.power; L.distance = f.distance; L.decay = f.decay ?? 1.4;
      L.color.set(f.color ?? "#fff1dc");
      list.push({ light: L, fresh: fresh.has(i) || moved });
    }
    updateRoomShadows(list, new THREE.Vector3(p.x, p.y + 1, p.z), frame.current++, performance.now());
  }, 0.4);
  return <>{Array.from({ length: n }, (_, i) => <pointLight key={i} ref={(l) => { refs.current[i] = l; }} intensity={0} distance={8} decay={1.4} position={[0, -1000, 0]} {...roomShadow(9)} />)}</>;
}
