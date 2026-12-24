// What each hand is holding, whatever it is (pure): food from a restaurant, a thing out of the inventory or an
// empty bottle, the grocery basket or bag, kitchen things. A hand holding one thing can't take another until it's
// let go of (Q puts it down).
import { trashShape } from "./inventory";
import { toast, type GameState } from "./state";

/** What's in a hand (a word for it), or null when it's free. */
export function holding(s: GameState, side: "left" | "right"): string | null {
  const k = s.life.kitchen.hands[side];
  // (Bell Mall: a carried backpack or purse in the right hand, a suitcase rolling by the left.)
  if (side === "right" && s.life.carried) return "a bag";
  if (side === "left" && s.life.suitcase) return "a suitcase";
  if (s.storeHands[side]) return "something from the store";
  // (Threads' shopping bags: the first in the right hand, the second in the left; and a cart takes both hands.)
  if (s.thr.cart?.held || s.thr.take || s.thr.regrip || s.mallPush) return "a shopping cart";
  if (s.thr.carry[side] !== null) return "clothes";
  if (s.thrBags[side === "right" ? 0 : 1]) return "a shopping bag";
  if (side === "left") {
    if (s.job?.pick && s.job.pick.bag !== "counter") return "the delivery";
    if (s.hands.left) return "food";
    if (s.groceryBag) return "the grocery bag";
    if (s.heldTrashL) return trashShape(s.heldTrashL) === "can" ? "an empty can" : "an empty bottle";
    if (k) return k.ware;
    return null;
  }
  if (s.hands.right) return "food";
  if (s.heldSlot !== null) return "something";
  if (s.heldTrash) return trashShape(s.heldTrash) === "can" ? "an empty can" : "an empty bottle";
  if (s.groceryBasket) return "the basket";
  if (k) return k.ware;
  return null;
}
export const handFree = (s: GameState, side: "left" | "right") => holding(s, side) === null;
/** Something other than kitchen things in a hand. */
export function holdingOther(s: GameState, side: "left" | "right") {
  const k = s.life.kitchen.hands[side];
  return !k && holding(s, side) !== null || (!!k && (side === "left" ? !!(s.hands.left || s.groceryBag || s.heldTrashL) : !!(s.hands.right || s.heldSlot !== null || s.heldTrash || s.groceryBasket)));
}
/** Anything in either hand. */
export const handsBusy = (s: GameState) => holding(s, "left") !== null || holding(s, "right") !== null;
/** Things you can't do holding something (showering, the toilet, washing hands, sleeping, changing clothes,
 * cooking, eating): told, and false, when a hand is full. */
export function needFreeHands(s: GameState, what: string) {
  if (!handsBusy(s)) return true;
  toast(s, "Your hands are full", "warn", `Put down what you're holding (Q) before ${what}.`);
  return false;
}
/** The hands both full (or the one needed): "put it down first". */
export function handsFullMessage(side?: "left" | "right") {
  // (Never which hand: always "your hands are full".)
  void side;
  return { title: "Your hands are full", body: "Let go of what you're holding first (Q puts it down)." };
}
