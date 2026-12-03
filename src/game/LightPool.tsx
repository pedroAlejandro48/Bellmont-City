import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { GameState } from "./state";
import { quality } from "./quality";
import { poolSizes, roomShadow, takeFixtures, updateRoomShadows, type Fixture } from "./roomLight";
import { LIGHT_CUTS, setLightCut } from "./lightCut";

/** How many real ceiling lights there are (shadowed + plain): a fixed number, so drawing code never rebuilds. */
export const POOL = () => poolSizes(quality().shadowMap >= 4096 ? 6 : 5);
export const POOL_SIZE = () => { const p = POOL(); return p.shadowed + p.plain; };

/**
 * The real ceiling lights: apartment rooms and hallways, the stairwells' landings, the elevator car, the little room
 * on the roof all offer their lit fixtures each frame (lightFixture); the pool's lights take them.
 *
 * Two kinds: shadowed lights stay in their rooms by their shadows, so they may take any fixture; plain ones (no
 * shadow) only take fixtures in the room you're in, or ones cut at a doorway (lightCut: a room seen through an open
 * door, the elevator through its open doors), which they light only on the far side of that doorway. The room you're
 * in and the room beyond a door being opened are always taken (`must`); then the nearest. Each light keeps its
 * fixture while it's still taken.
 */
export function LightPool({ state }: { state: GameState }) {
  const { shadowed: S, plain: P } = useMemo(() => POOL(), []);
  const n = S + P;
  const refs = useRef<(THREE.PointLight | null)[]>([]);
  const held = useRef<(string | null)[]>(Array.from({ length: n }, () => null));
  const frame = useRef(0);
  useFrame(() => {
    const all0 = takeFixtures(), p = state.pos, pk = state.lightPeek;
    // Opening a door: the room beyond is lit from the start of the move, cut at the doorway (its light stays on
    // that side, coming through the opening only).
    const fx: Fixture[] = all0.map((f) => (pk && f.room === pk.room ? { ...f, must: true, plainOK: true, cut: { x: pk.x, z: pk.z, nx: pk.nx, nz: pk.nz } } : f));
    const local = (f: Fixture) => !f.room || f.room === state.lightRoom;
    const plainOK = (f: Fixture) => local(f) || !!f.plainOK;
    const must = (f: Fixture) => !!f.must || (!!f.room && f.room === state.lightRoom);
    const score = (f: Fixture) => Math.hypot(f.x - p.x, (f.y - p.y - 1) * 1.6, f.z - p.z) - f.distance * 0.25 - (must(f) ? 100 : 0);
    const sorted = [...fx].sort((a, b) => score(a) - score(b));
    // Which kind of light each takes: in your room a plain one (shadowed ones are for what's seen through doors),
    // a peeked or doorway-cut one a shadowed one if any is free, the rest only shadowed.
    const want = new Map<string, { f: Fixture; kind: "s" | "p" }>();
    let s = S, q = P;
    for (const f of sorted) {
      if (s + q === 0) break;
      if (local(f)) { if (q > 0) { q--; want.set(f.id, { f, kind: "p" }); } else if (s > 0) { s--; want.set(f.id, { f, kind: "s" }); } }
      else if (plainOK(f)) { if (s > 0) { s--; want.set(f.id, { f, kind: "s" }); } else if (q > 0) { q--; want.set(f.id, { f, kind: "p" }); } }
      else if (s > 0) { s--; want.set(f.id, { f, kind: "s" }); }
    }
    // Lights keep what they have (if it's still wanted of their kind); the rest take what's left.
    const slots = held.current, fresh = new Set<number>(), taken = new Set<string>();
    for (let i = 0; i < n; i++) {
      const id = slots[i], w = id ? want.get(id) : undefined;
      if (w && w.kind === (i < S ? "s" : "p")) taken.add(id!); else slots[i] = null;
    }
    for (const [id, w] of want) {
      if (taken.has(id)) continue;
      for (let i = w.kind === "s" ? 0 : S, e = w.kind === "s" ? S : n; i < e; i++) if (!slots[i]) { slots[i] = id; fresh.add(i); break; }
    }
    const list: { light: THREE.PointLight; fresh: boolean }[] = [];
    let cut = 0;
    for (let i = 0; i < n; i++) {
      const L = refs.current[i]; if (!L) continue;
      const f = slots[i] ? want.get(slots[i]!)?.f : undefined;
      // (A shadow-casting light whose shadow map has never been drawn breaks every lit material — nothing lit gets
      // drawn at all — so each light's map is drawn once even while it's off, parked far below the city.)
      if (L.castShadow && !L.shadow.map) L.shadow.needsUpdate = true;
      if (!f) { L.intensity = 0; L.position.set(0, -1000, 0); continue; }
      let farChanged = false;
      const moved = L.position.distanceToSquared(new THREE.Vector3(f.x, f.y, f.z)) > 1e-6;
      L.position.set(f.x, f.y, f.z); L.intensity = f.power; L.distance = f.distance; L.decay = f.decay ?? 1.4;
      // A plain light outside your room keeps to the far side of its doorway.
      if (i >= S && !local(f) && f.cut && cut < LIGHT_CUTS) setLightCut(cut++, L.position, f.cut);
      // (Its shadow reaches as far as its light: past the shadow camera's far plane everything counts as in shadow.)
      const cam = L.shadow.camera as THREE.PerspectiveCamera;
      if (L.castShadow && cam.far !== f.distance + 0.5) { cam.far = f.distance + 0.5; cam.updateProjectionMatrix(); farChanged = true; }
      L.color.set(f.color ?? "#fff1dc");
      if (L.castShadow) list.push({ light: L, fresh: fresh.has(i) || moved || farChanged });
    }
    for (; cut < LIGHT_CUTS; cut++) setLightCut(cut, null);
    updateRoomShadows(list, new THREE.Vector3(p.x, p.y + 1, p.z), frame.current++, performance.now());
  }, 0.4);
  return <>{Array.from({ length: n }, (_, i) => <pointLight key={i} ref={(l) => { refs.current[i] = l; }} intensity={0} distance={8} decay={1.4} position={[0, -1000, 0]} {...(i < S ? roomShadow(9) : { userData: { always: true } })} />)}</>;
}
