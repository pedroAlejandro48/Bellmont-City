// Bell Mall's bags at play (runtime glue for bags.ts): E puts a carried backpack/purse on or takes the worn one off
// (state.bagMove, BAG_MOVE s; the swap half way), E with a watch out puts it on the left wrist; what a body carries
// for BagRig; paying for things at the counter.
import { BAG_MOVE, type BagLook } from "./BagWorld";
import { holdCase, movedSlot, takeOffBag, wearBag } from "./bags";
import { holding } from "./handsHeld";
import { heldKind } from "./invRuntime";
import { isSuitcase, mallItem } from "./mallShop";
import { toast, type GameState } from "./state";
import type { ItemKind } from "./inventory";

const mallId = (k: string | null | undefined) => (k && k.startsWith("mall:") ? k.slice(5) : null);

/** What the player carries, for BagRig. */
export function myBagLook(state: GameState): BagLook {
  const sr = mallId(state.storeHands.right?.kind), sl = mallId(state.storeHands.left?.kind);
  const slCase = sl && isSuitcase(mallItem(sl)!.kind) ? sl : null;
  const mv = state.bagMove;
  return {
    r: sr ?? state.life.carried?.id ?? (heldKind(state) === "mall:phoneM" ? null : mallId(heldKind(state))),
    open: !sr && !state.life.carried && state.phone.open && heldKind(state) === "mall:laptop",
    l: slCase ? null : sl,
    bag: state.life.bag?.id ?? null,
    cs: state.life.suitcase?.id ?? slCase,
    csT: state.simulationTime - state.caseT0,
    watch: state.life.watch,
    move: mv ? { on: mv.on, t: Math.min(BAG_MOVE, state.simulationTime - mv.t0), id: mv.id } : null,
  };
}
/** The same, as sent to a room (presence `held` field `ml`): ids only. */
export const bagWire = (l: BagLook): [string | null, string | null, string | null, string | null, string | null] => [l.r && l.open ? `${l.r}+` : l.r, l.l, l.bag, l.cs, l.watch];

/** E with nothing else to do: a watch out → on the wrist; a carried bag → put on; a worn one with the right hand
 * free → taken off. True when it did something. */
export function bagE(state: GameState) {
  if (state.bagMove || state.invAct) return false;
  const life = state.life, out = heldKind(state), wid = mallId(out);
  if (wid && mallItem(wid)?.kind === "watch" && state.heldSlot !== null) {
    const slot = state.heldSlot, old = life.watch;
    life.inventory[slot] = old ? (`mall:${old}` as ItemKind) : null;
    life.watch = wid; state.heldSlot = null;
    return true;
  }
  if (life.carried && holding(state, "right") === "a bag") {
    if (life.bag) { toast(state, "You're already wearing a bag", "warn"); return true; }
    state.bagMove = { t0: state.simulationTime, on: true, id: life.carried.id };
    return true;
  }
  if (life.bag && holding(state, "right") === null) {
    state.bagMove = { t0: state.simulationTime, on: false, id: life.bag.id };
    return true;
  }
  return false;
}
/** Each frame: a bag move finishing swaps the bag between the hand and the body (and its slots in or out). */
export function stepBags(state: GameState) {
  const mv = state.bagMove, life = state.life;
  if (!mv || state.simulationTime - mv.t0 < BAG_MOVE * 0.5) return;
  if (mv.on && life.carried?.id === mv.id) {
    const { at, n } = wearBag(life, mv.id, life.carried.items);
    life.carried = null; state.heldSlot = movedSlot(state.heldSlot, at, n);
  } else if (!mv.on && life.bag?.id === mv.id) {
    const off = takeOffBag(life)!;
    life.carried = { id: off.id, items: off.items }; state.heldSlot = movedSlot(state.heldSlot, off.at, -off.n);
  }
  if (state.simulationTime - mv.t0 >= BAG_MOVE) state.bagMove = null;
}
/** Taking hold of a suitcase (bought or picked up) with its contents: its slots come in, the hand draws the handle up. */
export function takeCase(state: GameState, id: string, items: ItemKind[]) {
  const { at, n } = holdCase(state.life, id, items);
  state.heldSlot = movedSlot(state.heldSlot, at, n);
  state.caseT0 = state.simulationTime;
}
