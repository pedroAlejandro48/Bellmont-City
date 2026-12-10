// The desk in your apartment's bedroom keeps things from the inventory (keys, the phone, anything): close to it and
// facing it, a Q sign shows on the desk and Q opens its panel (components/AptPanels DeskPanel, uiLock "desk") with
// the inventory on one side and the desk on the other; tapping a thing moves it across, and the character puts it
// down on the desk or picks it up from it (the inventory's own put-down / pick-up move, state.invAct with `desk`).
// Kept in life.desk (saved), drawn lying on the desk. Runs before the inventory's Q (−0.8).
import { useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { aimBox } from "./aim";
import { InteractionPrompt } from "./InteractionPrompt";
import { ItemModel, useLooks, type Thing } from "./InventoryWorld";
import type { ItemKind } from "./inventory";
import { DESK_MAX } from "./life";
import { TABLE, toLocal, toWorld } from "./restaurantRoom";
import { toast, type GameState } from "./state";
import type { AptFloor } from "./aptRoom";

/** Where the i-th thing lies on the desk, in the desk's own frame (x along it, z toward its back). */
export const deskSpot = (i: number): [number, number] => [-0.42 + (i % 6) * 0.168, i < 6 ? 0.1 : -0.1];

type Desk = { room: AptFloor; x: number; z: number; rot: number; y: number };
/** Your apartment's desk, when you're on its floor. */
function homeDesk(state: GameState): Desk | null {
  const home = state.life.home, lv = state.level, key = state.interior?.key;
  if (!home || !lv || !key || lv.building !== home.building || lv.floor !== home.floor) return null;
  const room = state.rooms.get(key) as AptFloor | undefined, d = room?.furniture?.find((f) => f.type === "desk");
  if (!room || !d) return null;
  return { room, x: d.x, z: d.z, rot: d.rot, y: lv.y + TABLE.top };
}
/** A spot on the desk (desk frame) in the world. */
function onDesk(desk: Desk, sx: number, sz: number): [number, number] {
  const c = Math.cos(desk.rot), s = Math.sin(desk.rot);
  return toWorld(desk.room.frame, desk.x + sx * c + sz * s, desk.z - sx * s + sz * c);
}
/** Close to the desk, on its side of the wall, and facing it. */
function nearDesk(state: GameState, desk: Desk) {
  const [lx, lz] = toLocal(desk.room.frame, state.pos.x, state.pos.z);
  if (lx > desk.room.divX - 0.1) return false;
  const [wx, wz] = toWorld(desk.room.frame, desk.x, desk.z), dx = wx - state.pos.x, dz = wz - state.pos.z, d = Math.hypot(dx, dz);
  if (d > 1.35 || Math.abs(lz - desk.z) > 1.3) return false;
  return (Math.sin(state.rotY) * dx + Math.cos(state.rotY) * dz) / (d || 1) > 0.45;
}

export function DeskStorage({ state }: { state: GameState }) {
  const looks = useLooks();
  const [shown, setShown] = useState<{ sig: string; items: ItemKind[]; desk: Desk | null }>({ sig: "", items: [], desk: null });
  const near = useRef(false);
  useFrame(() => {
    const desk = homeDesk(state);
    near.current = !!desk && !state.uiLock && !state.invAct && !state.script && !state.seat && nearDesk(state, desk);
    // Q at the desk: its panel.
    if (near.current && state.dropQueued) { state.dropQueued = false; state.kitchenQ = false; state.uiLock = "desk"; state.keys.clear(); }
    if (state.uiLock === "desk" && !desk) state.uiLock = null;
    // A thing tapped in the panel: put down or picked up, one at a time.
    const q = state.deskQueue;
    if (desk && q.length && !state.invAct && state.health > 0 && !state.accident) {
      const ask = q.shift()!, inv = state.life.inventory;
      if ("put" in ask) {
        const k = inv[ask.put];
        if (k && state.life.desk.length >= DESK_MAX) toast(state, "The desk is full", "warn");
        else if (k) {
          const [x, z] = onDesk(desk, ...deskSpot(state.life.desk.length));
          state.invAct = { kind: "drop", at: state.simulationTime, item: k, target: new THREE.Vector3(x, desk.y, z), done: false, topY: desk.y, slot: ask.put, desk: {} };
        }
      } else {
        const i = state.life.desk.indexOf(ask.take);
        const room = ask.take === "phone" ? inv[0] === null : inv.some((x, j) => j > 0 && x === null);
        if (i >= 0 && !room) toast(state, "Your inventory is full", "warn");
        else if (i >= 0) {
          const [x, z] = onDesk(desk, ...deskSpot(i));
          state.invAct = { kind: "pickup", at: state.simulationTime, item: ask.take, target: new THREE.Vector3(x, desk.y, z), done: false, topY: desk.y, desk: { index: i } };
        }
      }
    }
    if (!desk) state.deskQueue.length = 0;
    // What's drawn on the desk: what's there (a thing picked up goes once it's in the hand).
    const a = state.invAct, items = state.life.desk.filter((_, i) => !(a?.kind === "pickup" && a.desk?.index === i && a.done));
    const sig = `${desk ? `${desk.room.key}` : ""}|${items.join(",")}`;
    if (sig !== shown.sig) setShown({ sig, items, desk });
  }, -0.85);
  const box = useMemo(() => ({ x: 0, y: 0, z: 0, hx: 0.55, hy: 0.4, hz: 0.3, yaw: 0 }), []);
  const desk = shown.desk;
  return <>
    {desk && <group position={[...onDeskV(desk)]} rotation-y={desk.room.frame.rot + desk.rot}>
      {shown.items.map((k, i) => { const [sx, sz] = deskSpot(i); return <group key={`${i}${k}`} position={[sx, 0.005, sz]} rotation-x={k === "phone" ? -Math.PI / 2 : 0} rotation-y={0.3 * ((i * 7) % 3 - 1)}>
        <ItemModel kind={k as Thing} looks={looks} />
      </group>; })}
    </group>}
    <InteractionPrompt state={state} sample={() => {
      const d = homeDesk(state);
      if (!d) return { visible: false, x: 0, y: 0, z: 0, time: state.simulationTime };
      const [x, z] = toWorld(d.room.frame, d.x, d.z);
      Object.assign(box, aimBox(x, d.y - TABLE.top, z, 1.1, TABLE.top + 0.1, 0.55, d.room.frame.rot + d.rot));
      return { visible: near.current, x, y: d.y + 0.12, z, time: state.simulationTime, label: "Q", box };
    }} />
  </>;
}
const onDeskV = (desk: Desk): [number, number, number] => { const [x, z] = toWorld(desk.room.frame, desk.x, desk.z); return [x, desk.y, z]; };
