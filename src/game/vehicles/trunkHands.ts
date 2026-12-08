// Carried things and the boot (see trunkThings.ts): what the hands hold that can go in, taking it out of the hand,
// and putting a carried thing back into a free hand.
import { asEmpty } from "../inventory";
import { holding } from "../handsHeld";
import type { GameState } from "../state";
import { clothesOf, encThing, foodOf, groceryOf, type TrunkThing } from "./trunkThings";

/** Which hand a carried thing goes back into (null: neither is free). */
export function handFor(state: GameState, t: TrunkThing): "left" | "right" | null {
  if (t.startsWith("gbag:")) return state.groceryBag || holding(state, "left") ? null : "left";
  if (t.startsWith("tbag:") || t.startsWith("food:")) return !holding(state, "right") ? "right" : !holding(state, "left") ? "left" : null;
  return null;
}

/** What the hands hold that can go in the boot: one entry per hand (and what taking it would put in). */
export function handThings(state: GameState): { hand: "left" | "right"; thing: TrunkThing }[] {
  const out: { hand: "left" | "right"; thing: TrunkThing }[] = [];
  for (const hand of ["left", "right"] as const) {
    const pack = state.hands[hand];
    if (pack) { out.push({ hand, thing: `food:${encThing({ kind: pack.kind, bags: pack.bags, cups: pack.cups, items: pack.items ?? [] })}` }); continue; }
    if (hand === "left" && state.groceryBag) { out.push({ hand, thing: `gbag:${encThing(state.groceryBag)}` }); continue; }
    const tb = state.thrBags[hand === "right" ? 0 : 1];
    if (tb) { out.push({ hand, thing: `tbag:${encThing(tb)}` }); continue; }
    const trash = hand === "right" ? state.heldTrash : state.heldTrashL;
    if (trash) out.push({ hand, thing: asEmpty(trash) });
  }
  return out;
}
/** Takes that hand's thing out of the hand (it's on its way into the boot). */
export function takeFromHand(state: GameState, hand: "left" | "right") {
  const pack = state.hands[hand];
  if (pack) { state.foodSend?.({ type: "trash", pack: pack.id, x: state.pos.x, y: -5, z: state.pos.z }); state.hands[hand] = null; return; }
  if (hand === "left" && state.groceryBag) { state.groceryBag = null; return; }
  const i = hand === "right" ? 0 : 1;
  if (state.thrBags[i]) { const b: number[][] = []; const o = state.thrBags[1 - i]; if (o) b[1 - i] = o; state.thrBags = b; return; }
  if (hand === "right") state.heldTrash = null; else state.heldTrashL = null;
}
/** Puts a carried thing (taken from the boot) into a hand; false if neither is free for it. */
export function giveToHand(state: GameState, t: TrunkThing): boolean {
  const hand = handFor(state, t);
  if (!hand) return false;
  const g = groceryOf(t);
  if (g) { state.groceryBag = g; return true; }
  const c = clothesOf(t);
  if (c) { const b: number[][] = []; const i = hand === "right" ? 0 : 1, o = state.thrBags[1 - i]; if (o) b[1 - i] = o; b[i] = c; state.thrBags = b; return true; }
  const f = foodOf(t);
  if (f) {
    state.foodRestore = [...(state.foodRestore ?? []), { where: "held", hand, key: "", kind: f.kind, bags: f.bags, cups: f.cups, items: f.items, x: state.pos.x, y: 0, z: state.pos.z, yaw: 0 }];
    return true;
  }
  return false;
}
