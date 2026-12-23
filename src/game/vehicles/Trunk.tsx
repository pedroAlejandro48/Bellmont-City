// A car's boot (and a pickup's open bed), yours or someone else's in a room. A shut lid opens only for whoever has
// that car's key (yours: the car key in your inventory): E behind the car walks you up to it, the right hand takes
// the lid's edge and lifts it (a sedan's boot lid, a hatchback's or SUV's rear glass). An open lid (it can be left
// open, even driving) or a pickup's bed can be used by anyone. Its panel (components/TrunkPanel.tsx, uiLock
// "trunk") lists what's in it and what you carry: each thing put in or taken out is moved by the right hand, one at
// a time, to or from its place (up to TRUNK_MAX). ✕ just leaves; E leaves too, and the key holder's E pulls the lid
// down by its edge. Someone else's boot: what you put in or take goes to its owner as a request (presence
// `trunkOps`, RoomScene), who applies it — their boot's contents go out with their cars (CarWire).

import { createPortal, useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { aimBox } from "../aim";
import { handWorld } from "../arms";
import { addItem, itemInfo, type ItemKind } from "../inventory";
import { GroceryBagModel, useLooks } from "../InventoryWorld";
import { bagModel } from "../threadsModels";
import { carried, foodOf, groceryOf, isTrunkThing, type TrunkThing } from "./trunkThings";
import { giveToHand } from "./trunkHands";
import { handsFullMessage } from "../handsHeld";
import { toast, type GameState, type Script, type WorldReach } from "../state";
import { FridgeThing } from "../Apartments";
import { lidEdge, TRUNK_MAX, trunkSlot, type BuiltCar, type Trunk } from "./carModel";

const smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** The timings (s): taking the lid's edge, lifting it / pulling it down, letting go; each thing moved by hand. */
const REACH = 0.35, LIFT = 0.8, PULL = 0.6, LET_GO = 0.3, EACH = 1.3;
/** How near the spot behind the car E reaches (m). */
export const TRUNK_REACH = 1.4;
/** A lid this far up (0..1) is open: anyone may use the boot. */
export const LID_OPEN = 0.95;

/** A boot as the trunk code needs it: where the car is, its lid, what's in it and how to change that. */
export type TrunkCar = {
  pos: THREE.Vector3; yaw: number; speed: number; lid: number;
  /** Yours (you hold its key): the lid can be lifted and shut. */
  mine: boolean;
  setLid: (k: number) => void;
  items: () => TrunkThing[];
  put: (k: TrunkThing) => void;
  take: (k: TrunkThing) => void;
};

/** Where you stand at the boot (figure frame x; facing the car). */
export const standX = (t: Trunk) => t.x1 - (t.hatch ? 0.72 : 0.6);
const toWorld = (c: { pos: THREE.Vector3; yaw: number }, x: number, y: number, z: number, out = new THREE.Vector3()) => {
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = -Math.cos(c.yaw), rz = Math.sin(c.yaw);
  return out.set(c.pos.x + fx * x + rx * z, c.pos.y + y, c.pos.z + fz * x + rz * z);
};
/** How far you are from the boot's standing spot (m). */
export function trunkDistance(state: GameState, c: { pos: THREE.Vector3; yaw: number }, built: BuiltCar) {
  const w = toWorld(c, standX(built.trunk), 0, 0);
  return Math.hypot(w.x - state.pos.x, w.z - state.pos.z);
}
/**
 * Whether you're at the boot: within TRUNK_REACH of its standing spot, or anywhere just behind the car (from its
 * back bumper to 1.8 m back, as wide as the car plus 0.5 m a side) — `behind` then wins over the rear doors.
 */
export function atBoot(state: GameState, c: { pos: THREE.Vector3; yaw: number }, built: BuiltCar) {
  const dx = state.pos.x - c.pos.x, dz = state.pos.z - c.pos.z, along = dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw);
  const across = dx * -Math.cos(c.yaw) + dz * Math.sin(c.yaw), back = -built.spec.L / 2;
  const behind = along < back + 0.15 && along > back - 1.8 && Math.abs(across) < built.spec.W / 2 + 0.5;
  return { near: behind || trunkDistance(state, c, built) < TRUNK_REACH, behind };
}
/** Whether you may use this boot now: it's open (or a bed), or you hold the key and it's standing still. */
export const trunkUsable = (c: TrunkCar, built: BuiltCar) => !built.spec.buggy && !built.spec.kart && !built.spec.noBoot && (built.trunk.kind === "bed" || c.lid >= LID_OPEN || c.mine);

type Load = { kind: TrunkThing; dir: "in" | "out"; t0: number; slot: number; done: boolean };
const loads = new Map<string, Load | null>();
const owned = new Map<string, boolean>();

/** Something taken out of the boot: a carried thing into a hand, anything else into the inventory (false: no room). */
function receive(state: GameState, k: TrunkThing) {
  return carried(k) ? giveToHand(state, k) : addItem(state.life.inventory, k as ItemKind) >= 0;
}

/** Starts the walk up to the boot of car `key`. */
export function openTrunk(state: GameState, key: string) {
  state.trunk = { car: key, phase: "open", t0: state.simulationTime, from: [state.pos.x, state.pos.z], yaw0: state.rotY, shut: false };
  state.trunkLoad = []; state.trunkHand = null; loads.set(key, null);
  state.keys.clear(); state.jumpQueued = false;
}

/** E at a car's boot (from its view): starts on it if you're nearer it than `doorD` and may use it. */
export function trunkE(state: GameState, c: TrunkCar, built: BuiltCar, key: string, doorD = Infinity) {
  if (!state.interactQueued || state.trunk || state.inAuto !== null) return false;
  const d = trunkDistance(state, c, built), at = atBoot(state, c, built);
  if (!at.near || (d >= doorD && !at.behind) || !trunkUsable(c, built) || Math.abs(c.speed) > 0.3) return false;
  state.interactQueued = false; openTrunk(state, key); return true;
}

/** Each frame for the car `key` (from its view): the walk, the lid, the hand moving things, the script for the body. */
export function stepTrunk(state: GameState, c: TrunkCar, built: BuiltCar, key: string) {
  const tr = state.trunk?.car === key ? state.trunk : null;
  const t = built.trunk, now = state.simulationTime;
  if (!tr) { if (owned.get(key)) { state.foodScript = null; owned.set(key, false); } return; }
  state.trunkView = { items: c.items(), mine: c.mine, bed: t.kind === "bed" };
  // Knocked down, or the car moving off: what's on its way lands where it was going; the lid stays as it is.
  if (state.accident || state.health <= 0 || Math.abs(c.speed) > 0.5) {
    const L = loads.get(key);
    // (Things on their way in go in; on their way out, back to you, or into the boot again if there's no room.)
    if (L && L.dir === "in" && !L.done) c.put(L.kind);
    if (L && L.done && L.dir === "out" && now - L.t0 < EACH && !receive(state, L.kind)) c.put(L.kind);
    for (const q of state.trunkLoad) if (q.dir === "in") { if (c.items().length < TRUNK_MAX) c.put(q.kind); else if (!receive(state, q.kind)) c.put(q.kind); }
    state.trunkLoad = []; state.trunkHand = null; loads.set(key, null);
    if (state.uiLock === "trunk") state.uiLock = null;
    state.trunk = null; state.trunkView = null; if (owned.get(key)) { state.foodScript = null; owned.set(key, false); }
    return;
  }
  const yaw = c.yaw, fwd: [number, number] = [Math.sin(yaw), Math.cos(yaw)];
  const stand = toWorld(c, standX(t), 0, 0);
  const tt = now - tr.t0;
  const walkT = Math.max(0.35, Math.hypot(stand.x - tr.from[0], stand.z - tr.from[1]) / 1.3);
  // The lid's edge, a little in from its back and on the right, where the right hand holds it.
  const edgeAt = (k: number) => { const [ex, ey] = lidEdge(t, k); return toWorld(c, ex + 0.04, ey - (t.hatch ? 0.06 : 0.03), 0.16); };
  const base = (): Script => ({ x: stand.x, z: stand.z, yaw, walk: 0, sit: 0, shuffle: 0, lean: 0, left: null, right: null });
  const held = () => { tr.phase = "held"; tr.t0 = now; state.uiLock = "trunk"; state.pos.x = stand.x; state.pos.z = stand.z; state.rotY = yaw; };
  let script: Script | null = null;
  if (tr.phase === "open") {
    if (tt < walkT) {
      const k = smooth(tt / walkT), d = Math.atan2(Math.sin(yaw - tr.yaw0), Math.cos(yaw - tr.yaw0));
      script = { ...base(), x: tr.from[0] + (stand.x - tr.from[0]) * k, z: tr.from[1] + (stand.z - tr.from[1]) * k, yaw: tr.yaw0 + d * k, walk: 1.3 };
    } else if (t.kind === "bed" || c.lid >= LID_OPEN || !c.mine) { held(); script = base(); }
    else {
      const a = tt - walkT, k = smooth((a - REACH) / LIFT);
      c.setLid(Math.max(c.lid, k));
      const blend = a < REACH ? smooth(a / REACH) : 1 - smooth((a - REACH - LIFT) / LET_GO);
      script = { ...base(), lean: 0.12 * blend * (1 - k), right: blend > 0 ? { at: edgeAt(k), blend, pole: "out" } : null };
      if (a >= REACH + LIFT + LET_GO) held();
    }
  } else if (tr.phase === "held") {
    // The panel's ✕ (or Escape) closes it, and the key holder shuts the lid once everything on its way has been
    // moved (TrunkPanel sets tr.shut); E does nothing while it's open.
    if (state.interactQueued) state.interactQueued = false;
    if (tr.shut && !(c.mine && t.kind === "lid")) tr.shut = false;
    let L = loads.get(key) ?? null;
    const items = c.items();
    if (!L && state.trunkLoad.length) {
      const q = state.trunkLoad.shift()!;
      const slot = q.dir === "in" ? items.length : items.lastIndexOf(q.kind);
      if (q.dir === "in" && items.length >= TRUNK_MAX) { if (!receive(state, q.kind)) c.put(q.kind); }
      else if (slot >= 0) { L = { kind: q.kind, dir: q.dir, t0: now, slot, done: false }; loads.set(key, L); }
    }
    const right: { r: WorldReach | null } = { r: null };
    let lean = 0;
    if (L) {
      const a = now - L.t0;
      const [sx, sy, sz] = trunkSlot(t, Math.min(L.slot, TRUNK_MAX - 1)), slot = toWorld(c, sx, sy + 0.07, sz);
      const from = new THREE.Vector3(stand.x + fwd[0] * 0.3 + Math.cos(yaw) * 0.12, c.pos.y + 1.0, stand.z + fwd[1] * 0.3 - Math.sin(yaw) * 0.12);
      // In: up from the waist, over and down into its place, let go. Out: down to it, take it, back up.
      const go = L.dir === "in" ? smooth((a - 0.3) / 0.6) : smooth(a / 0.5) * (1 - smooth((a - 0.55) / 0.5));
      const blend = smooth(a / 0.3) * (1 - smooth((a - 1.0) / 0.3));
      right.r = { at: from.clone().lerp(slot, go), blend, pole: "out" };
      lean = 0.38 * go;
      if (L.dir === "in") {
        state.trunkHand = a < 0.9 ? L.kind : null;
        if (!L.done && a >= 0.9) { L.done = true; c.put(L.kind); }
      } else {
        if (!L.done && a >= 0.5) { L.done = true; c.take(L.kind); }
        state.trunkHand = a >= 0.5 && a < EACH ? L.kind : null;
        if (a >= EACH && !receive(state, L.kind)) {
          c.put(L.kind);
          if (carried(L.kind)) { const m = handsFullMessage(); toast(state, m.title, "warn", m.body); } else toast(state, "Your inventory is full", "warn", "Make room for it first.");
        }
      }
      if (a >= EACH) { loads.set(key, null); state.trunkHand = null; }
    }
    script = { ...base(), lean, right: right.r };
    const busy = state.trunkLoad.length > 0 || !!loads.get(key);
    if (state.uiLock !== "trunk" && !busy) { if (tr.shut && c.lid > 0) { tr.phase = "close"; tr.t0 = now; } else { state.trunk = null; state.trunkView = null; script = null; } }
  } else {
    const k = 1 - smooth((tt - REACH) / PULL);
    c.setLid(Math.min(c.lid, k));
    const blend = tt < REACH ? smooth(tt / REACH) : 1 - smooth((tt - REACH - PULL) / LET_GO);
    script = { ...base(), lean: 0.12 * blend * (1 - k), right: blend > 0 ? { at: edgeAt(k), blend, pole: "out" } : null };
    if (tt >= REACH + PULL + LET_GO) { c.setLid(0); state.trunk = null; state.trunkView = null; script = null; }
  }
  if (script) { state.foodScript = script; owned.set(key, true); }
  else if (owned.get(key)) { state.foodScript = null; owned.set(key, false); }
}

/** The E behind the car (shown standing near a boot you may use). */
export function trunkSign(state: GameState, c: TrunkCar, built: BuiltCar, ok: boolean) {
  const t = built.trunk, w = toWorld(c, t.x1 + 0.25, t.rim + 0.12, 0);
  const show = ok && !state.trunk && trunkUsable(c, built) && atBoot(state, c, built).near && (Math.abs(c.speed) < 0.3);
  const mid = toWorld(c, (t.x0 + t.x1) / 2, 0, 0);
  return { visible: show, x: w.x, y: w.y, z: w.z, time: state.simulationTime, box: aimBox(mid.x, c.pos.y + t.floor - 0.1, mid.z, 2 * t.hw + 0.2, t.rim - t.floor + 0.3, t.x0 - t.x1 + 0.1, c.yaw) };
}

/** One thing as it lies in a boot or in the hand (origin at its bottom; `fit`: the size it's shrunk to). */
function ThingModel({ thing, fit }: { thing: TrunkThing; fit: number }) {
  const looks = useLooks();
  const tbag = useMemo(() => (thing.startsWith("tbag:") ? bagModel() : null), [thing]);
  const g = groceryOf(thing), f = foodOf(thing);
  if (g) return <group scale={fit / 0.3} position-y={0.43 * fit / 0.3}><GroceryBagModel items={g.length} looks={looks} /></group>;
  if (tbag) return <group scale={fit / 0.36}><primitive object={tbag} /></group>;
  if (f) return f.kind === "cup"
    ? <mesh position-y={0.08} castShadow><cylinderGeometry args={[0.045, 0.035, 0.16, 14]} /><meshStandardMaterial color="#f4f1ea" roughness={0.6} /></mesh>
    : <mesh position-y={0.13} castShadow><boxGeometry args={[0.16, 0.26, 0.11]} /><meshStandardMaterial color="#b98b56" roughness={0.9} /></mesh>;
  return <FridgeThing name={itemInfo(thing as ItemKind).name} fit={fit} />;
}

/** What's in a boot (drawn in the car's own frame), and the thing in your hand on its way in or out of it. */
export function TrunkItems({ built, kinds, state, hand: showHand }: { built: BuiltCar; kinds: () => TrunkThing[]; state: GameState; hand: boolean }) {
  const [list, setList] = useState<TrunkThing[]>(() => kinds().slice());
  const [handKind, setHandKind] = useState<TrunkThing | null>(null);
  const hand = useRef<THREE.Group>(null);
  useFrame(() => {
    const now = kinds();
    if (now.join("|") !== list.join("|")) setList(now.slice());
    if (showHand && state.trunkHand !== handKind) setHandKind(state.trunkHand);
    const g = hand.current, fore = state.avatar.body[11];
    if (!g) return;
    g.visible = !!state.trunkHand && !!fore;
    if (g.visible && fore) handWorld(fore, g.position);
  }, 0.6);
  return <>
    {createPortal(<>{list.slice(0, TRUNK_MAX).map((k, i) => { const [x, y, z] = trunkSlot(built.trunk, i); return <group key={`${i}:${k}`} position={[x, y, z]} rotation-y={Math.PI / 2}><ThingModel thing={k} fit={0.24} /></group>; })}</>, built.items)}
    {showHand && <group ref={hand}>{handKind && <group position-y={carried(handKind) ? -0.2 : 0}><ThingModel thing={handKind} fit={0.2} /></group>}</group>}
  </>;
}

/** Requests to change someone else's boot: sent in presence (`trunkOps`) for a few seconds, applied once by its owner. */
export type TrunkOp = { id: string; to: string; car: number; op: "in" | "out"; kind: TrunkThing; at: number };
let opN = 0;
export function sendTrunkOp(state: GameState, to: string, car: number, op: "in" | "out", kind: TrunkThing) {
  state.trunkOps.push({ id: `${Date.now().toString(36)}${(opN++).toString(36)}${Math.random().toString(36).slice(2, 6)}`, to, car, op, kind, at: Date.now() });
}
export function isTrunkOp(o: unknown): o is TrunkOp {
  const r = o as TrunkOp;
  return !!r && typeof r.id === "string" && typeof r.to === "string" && typeof r.car === "number" && (r.op === "in" || r.op === "out") && isTrunkThing(r.kind);
}
/** The owner's side: someone's request applied to the boot (once each). */
const applied = new Set<string>();
export function applyTrunkOp(state: GameState, op: TrunkOp) {
  if (applied.has(op.id)) return; applied.add(op.id);
  const car = state.life.cars[op.car]; if (!car) return;
  const items = (car.trunk ??= []);
  if (op.op === "in") { if (items.length < TRUNK_MAX) items.push(op.kind); }
  else { const i = items.lastIndexOf(op.kind); if (i >= 0) items.splice(i, 1); }
}
