import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { bodyColor } from "@/platform/account";
import { CharacterBody, useBodyRig } from "../CharacterBody";
import { NpcOutfit } from "../Outfit";
import { quality } from "../quality";
import { rng } from "../config";
import type { GameState } from "../state";
import { buildCar, carSpec } from "./carModel";
import { seatedPose } from "./carMoves";
import { poseRig, type Pose } from "./rigIK";
import { bakeStatic } from "../bake";

/**
 * The people in traffic cars: every car and taxi has a driver (taxis carry nobody else yet), and some carry passengers — the
 * front seat first, then the back — fixed per vehicle by the world's seed, so everyone in a room sees the same.
 * Only the nearest cars (drawn in full) have bodies: a small pool, each body posed once in its seat and then
 * moved with the car's own frame every frame, so it's one with the car.
 */
type Occupied = { veh: number; seat: number };
type CarLike = { id: number; kind: string; spec: string; x: number; z: number };

const posesBySpec = new Map<string, Pose[]>();
function seatPoses(specId: string): Pose[] {
  let p = posesBySpec.get(specId);
  if (!p) {
    const built = buildCar(carSpec(specId));
    p = [0, 1, 2, 3].map((i) => seatedPose(built, i));
    built.dispose();
    posesBySpec.set(specId, p);
  }
  return p;
}

/** How many sit in a traffic car (driver included): mostly alone, sometimes one or two more, rarely full. */
export function occupantsOf(worldSeed: number, v: { id: number; kind: string }): number {
  // (A taxi has its driver and no passengers yet.)
  if (v.kind === "taxi") return 1;
  if (v.kind !== "car") return 0;
  const r = rng(worldSeed * 7 + v.id * 131 + 17)();
  return r < 0.58 ? 1 : r < 0.84 ? 2 : r < 0.95 ? 3 : 4;
}
/** Who that is: gender and a look (outfit) of their own. */
function personOf(worldSeed: number, veh: number, seat: number) {
  const r = rng(worldSeed * 13 + veh * 977 + seat * 31 + 5);
  return { color: bodyColor(r() < 0.5 ? "female" : "male"), id: 10000 + veh * 4 + seat };
}


export function TrafficOccupants({ state, vehicles, models, shown }: { state: GameState; vehicles: readonly CarLike[]; models: readonly (THREE.Group | null)[]; shown: (i: number) => boolean }) {
  const size = Math.max(4, Math.round(22 * quality().detail));
  const [slots, setSlots] = useState<(Occupied | null)[]>(() => Array(size).fill(null));
  const timer = useRef(0);
  const off = (globalThis as { __noOccupants?: boolean }).__noOccupants;
  useFrame((_, dt) => {
    if (off) return;
    timer.current -= dt;
    if (timer.current > 0) return;
    timer.current = 0.35;
    // The cars drawn in full, nearest first: their drivers before anyone's passengers.
    const p = state.pos, near: { i: number; d: number; n: number }[] = [];
    vehicles.forEach((v, i) => {
      if (!models[i] || !shown(i)) return;
      const n = occupantsOf(state.worldSeed, v);
      if (n) near.push({ i, d: Math.hypot(v.x - p.x, v.z - p.z), n });
    });
    near.sort((a, b) => a.d - b.d);
    const want: Occupied[] = [];
    for (const c of near) if (want.length < size) want.push({ veh: c.i, seat: 0 });
    for (const c of near) for (let s = 1; s < c.n && want.length < size; s++) want.push({ veh: c.i, seat: s });
    const key = (o: Occupied) => o.veh * 4 + o.seat, wanted = new Set(want.map(key));
    const next = slots.map((o) => (o && wanted.has(key(o)) ? o : null));
    const have = new Set(next.filter((o): o is Occupied => !!o).map(key));
    for (const o of want) {
      if (have.has(key(o))) continue;
      const free = next.indexOf(null);
      if (free < 0) break;
      next[free] = o; have.add(key(o));
    }
    if (next.some((o, k) => o !== slots[k])) setSlots(next);
  });
  return <>{slots.map((o, k) => <Occupant key={k} state={state} at={o} vehicles={vehicles} models={models} shown={shown} />)}</>;
}

const Occupant = memo(function Occupant({ state, at, vehicles, models, shown }: { state: GameState; at: Occupied | null; vehicles: readonly CarLike[]; models: readonly (THREE.Group | null)[]; shown: (i: number) => boolean }) {
  const rig = useBodyRig();
  const holder = useRef<THREE.Group>(null);
  const posed = useRef<string | null>(null);
  const inner = useRef<THREE.Group>(null), tick = useRef(0), baked = useRef<{ sig: string; undo: () => void } | null>(null);
  useEffect(() => () => { baked.current?.undo(); baked.current = null; }, []);
  const person = useMemo(() => (at ? personOf(state.worldSeed, at.veh, at.seat) : null), [state.worldSeed, at]);
  useFrame(() => {
    const h = holder.current;
    if (!h) return;
    const model = at ? models[at.veh] : null, v = at ? vehicles[at.veh] : null;
    h.visible = !!model && !!v && shown(at!.veh);
    if (!h.visible || !model || !v || !at) return;
    // In the car's frame, every frame (after Traffic has placed it): one with it.
    model.updateWorldMatrix(true, false);
    h.matrix.copy(model.matrixWorld); h.matrixWorldNeedsUpdate = true;
    h.updateMatrixWorld(true);
    const k = `${at.veh}:${at.seat}:${v.spec}`;
    if (posed.current !== k) { poseRig(rig, h.matrixWorld, seatPoses(v.kind === "taxi" ? "metro" : v.spec)[at.seat]!); posed.current = k; }
    // Seated and still, so the body and clothes are baked into one mesh per material (hair left out: it sways).
    // Checked every few frames: a new seat, person or outfit (clothes are rebuilt near/far) bakes again.
    // (Never while the body is culled out of view: its matrices aren't kept up to date then, and baking them caught
    // the body standing — head out through the roof — and kept it so.)
    let culled = false;
    inner.current?.traverse((o) => { if (o.userData['culled']) culled = true; });
    if (inner.current && !culled && ++tick.current % 12 === 0) {
      inner.current.updateWorldMatrix(false, true);
      let sig = k;
      inner.current.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.name !== "baked") sig += `|${m.id}:${(m.material as THREE.Material).uuid}`; });
      if (sig !== baked.current?.sig) { baked.current?.undo(); baked.current = { sig, undo: bakeStatic(inner.current, { skip: (o) => o.name === "hair" }) }; }
    }
  // After Traffic has moved the cars this frame (children's frame callbacks would otherwise run first, a frame
  // behind: the people slid back as the car sped up), before the frame is drawn (RenderGate, priority 1).
  }, 0.55);
  return <group ref={holder} matrixAutoUpdate={false} visible={false}><group ref={inner}>
    {person && <>
      <CharacterBody rig={rig} color={person.color} />
      <NpcOutfit key={person.id} rig={rig} color={person.color} id={person.id} />
    </>}
  </group></group>;
});

