import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { GameState } from "./state";
import { quality } from "./quality";
import { roomShadow, roomShadowCount, roomShadowsOK, takeFixtures, updateRoomShadows, type Fixture } from "./roomLight";

/** How many real (shadow-casting) ceiling lights there are: a fixed number, so drawing code never rebuilds. */
export const POOL_SIZE = () => (roomShadowsOK() ? roomShadowCount(quality().shadowMap >= 4096 ? 6 : 5) : 3);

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
    const all0 = takeFixtures(), p = state.pos;
    // (No shadows: a light would shine through every wall, so only fixtures in the room you're in.)
    // Opening a door: the room beyond is lit from the start of the move, its lights taken first. Without shadows
    // its lights only reach as far as the doorway's plane (a light's reach is a sphere: nothing on this side of the
    // wall is lit through it), filling the room more evenly meanwhile.
    const pk = state.lightPeek, shadows = roomShadowsOK();
    const peeked = (f: Fixture): Fixture | null => {
      if (!pk || f.room !== pk.room) return null;
      if (shadows) return f;
      const len = Math.hypot(pk.nx, pk.nz) || 1, d = ((f.x - pk.x) * pk.nx + (f.z - pk.z) * pk.nz) / len - 0.03;
      return d > 0.6 ? { ...f, distance: Math.min(f.distance, d), decay: Math.min(f.decay ?? 1.4, 0.7) } : null;
    };
    const fx: Fixture[] = [];
    for (const f of all0) {
      const q = peeked(f);
      if (q) fx.push(q);
      else if (shadows || !f.room || f.room === state.lightRoom) fx.push(f);
    }
    // The nearest lit fixtures (a light that reaches you counts closer than one that doesn't).
    // (Only the room beyond's lamp nearest the doorway goes first: the room you're in keeps its own lights.)
    let first: string | null = null, best = Infinity;
    if (pk) for (const f of fx) if (f.room === pk.room) { const d = Math.hypot(f.x - pk.x, f.z - pk.z); if (d < best) { best = d; first = f.id; } }
    const score = (f: Fixture) => Math.hypot(f.x - p.x, (f.y - p.y - 1) * 1.6, f.z - p.z) - f.distance * 0.25 - (f.id === first ? 100 : 0);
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
      let farChanged = false;
      const moved = L.position.distanceToSquared(new THREE.Vector3(f.x, f.y, f.z)) > 1e-6;
      L.position.set(f.x, f.y, f.z); L.intensity = f.power; L.distance = f.distance; L.decay = f.decay ?? 1.4;
      // (Its shadow reaches as far as its light: past the shadow camera's far plane everything counts as in shadow —
      // a stair light reaching 11 m with a 9 m shadow left the far end of the stair wall cut off dark.)
      const cam = L.shadow.camera as THREE.PerspectiveCamera;
      if (L.castShadow && cam.far !== f.distance + 0.5) { cam.far = f.distance + 0.5; cam.updateProjectionMatrix(); farChanged = true; }
      L.color.set(f.color ?? "#fff1dc");
      list.push({ light: L, fresh: fresh.has(i) || moved || farChanged });
    }
    updateRoomShadows(list, new THREE.Vector3(p.x, p.y + 1, p.z), frame.current++, performance.now());
  }, 0.4);
  return <>{Array.from({ length: n }, (_, i) => <pointLight key={i} ref={(l) => { refs.current[i] = l; }} intensity={0} distance={8} decay={1.4} position={[0, -1000, 0]} {...roomShadow(9)} />)}</>;
}
