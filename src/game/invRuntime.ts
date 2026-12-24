import { aimBox, rayBox, type AimBox } from "./aim";
import { handFree, handsFullMessage } from "./handsHeld";
// The inventory in play: taking things out and putting them away (number keys), storing carried water, using
// (F: eat, drink), putting down (Q) and picking up again. Animations read `state.invAct`.
import * as THREE from "three";
import { floorHeight, timeInfo } from "./config";
import { TABLE } from "./restaurantRoom";
import { DROP_CONTACT, DROP_TIME } from "./food";
import { DRINKS, ITEMS, addItem, asEmpty, itemInfo, isItemKind, isTrashKind, isVehicleKey, kindByName, pressSlot, removeItem, type DrinkKind, type ItemKind } from "./inventory";
import { localKey, worldKey } from "./life";
import { canConsume, consume } from "./needs";
import { foodValue } from "./shops";
import { toast, type GameState } from "./state";
import { isSuitcase, isWearableBag, mallItem } from "./mallShop";
import { letGoCase, movedSlot } from "./bags";
import { takeCase } from "./bagRuntime";

/** Eating or drinking one thing from the hand takes this long (the bites or the sip are timed within it). */
export const USE_SECONDS = 2.4;
export { DROP_CONTACT as INV_CONTACT, DROP_TIME as INV_TIME };
let nextGround = 1;
import { MAX_GROUND } from "./saves";

/** The phone counts as out while it's open; otherwise whatever slot was taken out. */
export const heldSlotOf = (state: GameState) => (state.phone.open ? state.phone.dev ?? 0 : state.heldSlot);
/** Things that open the phone's screen when taken out: a phone bought at Bell Mall, your own laptop. */
export const isDevice = (k: string | null | undefined) => k === "mall:phoneM" || k === "mall:laptop";
/** A Bell Mall bag lying on the ground: worn kind (backpack, purse) or a suitcase. */
function bagOf(k: string): "wear" | "case" | null { const it = k.startsWith("mall:") ? mallItem(k.slice(5)) : null; return !it ? null : isSuitcase(it.kind) ? "case" : isWearableBag(it.kind) ? "wear" : null; }
export const heldKind = (state: GameState): ItemKind | null => { const s = heldSlotOf(state); return s === null ? null : state.life.inventory[s] ?? null; };
const busy = (state: GameState) => !!state.invAct || !!state.accident || state.health <= 0 || !!state.script || !!state.bench || state.scooter.riding || !!state.scooter.action;

/** A restaurant's bottle of water in either hand (unopened), which can go in the inventory. */
function carriedWater(state: GameState) {
  for (const side of ["right", "left"] as const) { const h = state.hands[side]; if (h && h.items?.length === 1 && h.items[0] === "Bottled Water") return h; }
  return null;
}

/** A number key (slot 0..8). */
export function pressInventorySlot(state: GameState, slot: number) {
  if (state.invAct || state.health <= 0) return;
  const inv = state.life.inventory, held = heldSlotOf(state);
  const r = pressSlot(inv, held, slot);
  if (r.kind === "hide") { if (slot === 0 || state.phone.dev === slot) state.phone = { open: false, app: null, atm: false }; state.heldSlot = null; return; }
  if (slot === 0 && !inv[0]) { toast(state, "Your phone isn't with you", "warn", "Pick it up where you put it down."); return; }
  if (r.kind === "show") {
    if (slot === 0) { if (state.heldSlot === 0) state.heldSlot = null; state.phone = { open: true, app: null, atm: false }; state.keys.clear(); return; }
    // (A bought phone or your laptop: out in the hand, it opens the same screen and apps as the phone.)
    if (isDevice(inv[slot])) { state.heldSlot = null; state.phone = { open: true, app: null, atm: false, dev: slot }; state.keys.clear(); return; }
    // (Swapping one inventory thing for another is fine: it goes back in the inventory.) Something else in the right
    // hand: over to the left hand if that's free, or else put down on the floor — then this one comes out.
    if (state.heldSlot === null && !handFree(state, "right")) {
      if (makeRoomRight(state)) { state.invNext = slot; state.phone = { open: false, app: null, atm: false }; if (!state.invAct) takeNext(state); }
      return;
    }
    state.phone = { open: false, app: null, atm: false };
    state.heldSlot = slot;
    return;
  }
  if (r.kind === "store") {
    // An empty bottle or can in a hand goes in (the right hand's first), till it's thrown away.
    const trashSide = state.heldTrash ? "right" : state.heldTrashL ? "left" : null;
    if (trashSide && slot > 0) {
      const t = trashSide === "right" ? state.heldTrash! : state.heldTrashL!, e = asEmpty(t);
      addItem(inv, e, slot);
      if (trashSide === "right") state.heldTrash = null; else state.heldTrashL = null;
      return;
    }
    // (Only what one eats or drinks: canned food and kitchenware stay in the bag for the kitchen.)
    const fromBag = state.groceryBag?.find((k) => k !== "phone" && (itemInfo(k).use === "eat" || itemInfo(k).use === "drink"));
    if (fromBag && state.groceryBag) {
      addItem(inv, fromBag, slot);
      state.groceryBag.splice(state.groceryBag.indexOf(fromBag), 1);
      if (!state.groceryBag.length) state.groceryBag = null;
      return;
    }
    // Pots, pans, plates, bowls, cups, glasses and silverware never go in the inventory: they stay in your hands.
    const kh = state.life.kitchen.hands;
    if ((["right", "left"] as const).some((h) => kh[h])) { toast(state, "Kitchenware stays in your hands", "warn", "Put it down (Q) or put it away in a kitchen."); return; }
    const water = carriedWater(state);
    if (!water) { return; }
    addItem(inv, "water", slot);
    // The bottle leaves the hand: in the food world it's used up (it lives in the inventory now).
    state.foodSend?.({ type: "trash", pack: water.id, x: state.pos.x, y: -5, z: state.pos.z });
  }
}

/** E with something to eat or drink out: starts using it. True if it did. */
/** What's in hand to drink (out of the inventory, or bought and held), if anything: the DRINK button shows for it. */
/** What the DRINK/EAT button (F) would do with what's in hand: drink it, eat it, or nothing (nothing on the bike). */
export function inHandUse(state: GameState): "drink" | "eat" | null {
  if (state.scooter.riding || state.scooter.action) return null;
  const use = (k: ItemKind | null | undefined) => (k ? itemInfo(k).use : null);
  if (state.heldSlot !== null) { const u = use(state.life.inventory[state.heldSlot]); return u === "drink" || u === "eat" ? u : null; }
  for (const h of ["right", "left"] as const) { const x = state.storeHands[h]; const u = x?.paid ? use(x.kind) : null; if (u === "drink" || u === "eat") return u; }
  return null;
}
export function drinkInHand(state: GameState): boolean {
  if (state.heldSlot !== null) { const k = state.life.inventory[state.heldSlot]; return !!k && itemInfo(k).use === "drink"; }
  return (["right", "left"] as const).some((h) => { const x = state.storeHands[h]; return !!x?.paid && itemInfo(x.kind).use === "drink"; });
}
/** How long passing a thing from the right hand to the left takes (it changes hands halfway). */
export const PASS_TIME = 0.7;
/**
 * The right hand freed for a thing out of the inventory: what's in it passed over to the left hand (if that's free),
 * or put down on the floor in front (if not). False (and told why) when it can't be: food in a pot, a restaurant's
 * food, the store basket, something not paid for yet.
 */
function makeRoomRight(state: GameState): boolean {
  if (busy(state)) return false;
  const kh = state.life.kitchen.hands, sh = state.storeHands, thr = state.thr, food = state.hands.right;
  const leftFree = handFree(state, "left");
  const pass = (item: GameState["invAct"] extends infer A ? A extends { item: infer I } ? I : never : never) => { state.invAct = { kind: "pass", at: state.simulationTime, item, target: null, done: false }; return true; };
  const f = new THREE.Vector3(Math.sin(state.rotY), 0, Math.cos(state.rotY)), l = new THREE.Vector3(Math.cos(state.rotY), 0, -Math.sin(state.rotY));
  const floorAt = state.pos.clone().addScaledVector(f, 0.36).addScaledVector(l, -0.24);
  // Restaurant food: to the left hand, or down on the floor in front.
  if (food) {
    if (leftFree) { state.foodHandOff = { id: food.id, to: "left" }; return pass("bottle"); }
    state.invAct = { kind: "drop", at: state.simulationTime, item: "bottle", target: floorAt, done: false, food: food.id }; return true;
  }
  // A piece of clothing from Threads (not paid for): to the left hand, or back on its rack.
  if (thr.carry.right !== null) {
    if (leftFree) { thr.carry.left = thr.carry.right; thr.carry.right = null; return pass("bottle"); }
    thr.carry.right = null; return true;
  }
  // A Threads shopping bag: to the left hand — into the bag already there if there is one.
  if (state.thrBags[0]) {
    const b0 = state.thrBags[0]!, b1 = state.thrBags[1];
    if (!b1 && !leftFree) return quiet();
    // (A sparse list: nothing in the right hand's place.)
    const bags: number[][] = []; bags[1] = b1 ? [...b1, ...b0] : b0; state.thrBags = bags; return pass("bottle");
  }
  const what: "trash" | "store" | "kitchen" | null = state.heldTrash ? "trash" : sh.right ? "store" : kh.right && !state.groceryBasket ? "kitchen" : null;
  if (!what) return quiet();
  if (leftFree) return pass(state.heldTrash ?? (sh.right?.kind ?? (kh.right!.ware as ItemKind)));
  // The left hand's full too: what's in the right goes down on the floor in front. (Something from the store not
  // paid for goes back on its shelf instead.)
  if (what === "store" && !sh.right!.paid) { sh.right = null; return true; }
  if (what === "kitchen" && kh.right!.food) return quiet();
  const kind = what === "trash" ? state.heldTrash! : what === "store" ? sh.right!.kind : (kh.right!.ware as ItemKind);
  state.invAct = { kind: "drop", at: state.simulationTime, item: kind, target: floorAt, done: false, ...(what === "store" ? { fromHand: "right" as const } : what === "kitchen" ? { kitchenHand: "right" as const } : {}) };
  return true;
  // (What can't change hands or go on the floor — the store basket, a pot with food in it: nothing happens.)
  function quiet() { return false; }
}
/** E (eating) or the DRINK button (drinking) with that in hand: starts it. True if the press was used. */
export function consumeHeld(state: GameState, only: "eat" | "drink" = "eat") {
  // (Not riding: both hands are on the handlebars.)
  if (state.scooter.riding || state.scooter.action) return false;
  if (state.heldSlot === null) return consumeFromHand(state, only);
  const slot = state.heldSlot, kind = slot === null ? null : state.life.inventory[slot];
  if (!kind || busy(state)) return false;
  const use = itemInfo(kind).use;
  if (use !== only) return false;
  const name = itemInfo(kind).name;
  // (Something in the other hand is fine, eating or drinking.)
  if (!canConsume(state, name)) { toast(state, use === "drink" ? "Not thirsty" : "You're full", "warn"); return true; }
  state.invAct = { kind: use, at: state.simulationTime, item: kind, target: null, done: false };
  return true;
}

/** A thing bought and held (it didn't fit in the inventory): F eats or drinks it, from the right hand (one in the left
 * moves over to the right first, if that's free). */
function consumeFromHand(state: GameState, only: "eat" | "drink") {
  if (busy(state)) return false;
  const sh = state.storeHands, fits = (h: "left" | "right") => !!sh[h]?.paid && itemInfo(sh[h]!.kind).use === only;
  if (!fits("right") && fits("left") && !sh.right && handFree(state, "right")) { sh.right = sh.left; sh.left = null; }
  const side = fits("right") ? "right" : fits("left") ? "left" : null;
  if (!side) return false;
  const kind = sh[side]!.kind, use = itemInfo(kind).use, name = itemInfo(kind).name;
  if (use !== only) return false;
  if (!canConsume(state, name)) { toast(state, use === "drink" ? "Not thirsty" : "You're full", "warn"); return true; }
  state.invAct = { kind: use, at: state.simulationTime, item: kind, target: null, done: false, fromHand: side };
  return true;
}

/** Q (key or button): put down what's in the hands — the phone too, while it's open (it's in the hand then). */
export function queueDrop(state: GameState) {
  const dev = state.phone.dev ?? 0;
  if (state.phone.open && !state.phone.atm && (dev === 0 ? state.life.inventory[0] === "phone" : isDevice(state.life.inventory[dev])) && !state.invAct) { state.phone = { open: false, app: null, atm: false }; state.heldSlot = dev; }
  state.dropQueued = true; state.kitchenQ = true;
}
/** Q with something out: put it down on the ground in front. True if it did. */
export function dropHeld(state: GameState) {
  if (busy(state)) return false;
  const kh = state.life.kitchen.hands, kSide = (["right", "left"] as const).find((h) => kh[h] && !kh[h]!.food);
  // (A pot or plate with food in it isn't put down this way.)
  if (!state.heldTrash && state.heldSlot === null && !kSide && (kh.left || kh.right)) return false;
  // (Things from the grocery store not paid for yet can't be put down: only back where they came from.)
  const sh = state.storeHands, hSide = !state.heldTrash && state.heldSlot === null ? (sh.right?.paid ? "right" : sh.left?.paid ? "left" : null) : null;
  // (Bell Mall: a carried bag first when the right hand holds nothing else; the suitcase when nothing else is held.)
  const life = state.life;
  if (life.carried && !state.heldTrash && state.heldSlot === null && !sh.right && !kh.right) {
    const f = new THREE.Vector3(Math.sin(state.rotY), 0, Math.cos(state.rotY)), l = new THREE.Vector3(Math.cos(state.rotY), 0, -Math.sin(state.rotY));
    state.invAct = { kind: "drop", at: state.simulationTime, item: `mall:${life.carried.id}` as ItemKind, target: state.pos.clone().addScaledVector(f, 0.36).addScaledVector(l, -0.24), done: false, bag: "carried" };
    return true;
  }
  let kind: NonNullable<GameState["invAct"]>["item"] | null = state.heldTrash ?? (state.heldSlot !== null ? state.life.inventory[state.heldSlot] : null) ?? (hSide ? sh[hSide]!.kind : null) ?? (kSide ? kh[kSide]!.ware : null) ?? (state.groceryBag && !state.groceryBasket ? "groceryBag" : null);
  // (An empty in the left hand, nothing else to put down: that.)
  const leftTrash = !kind && !!state.heldTrashL;
  if (leftTrash) kind = state.heldTrashL;
  if (!kind && life.suitcase) {
    // (Let go of where it stands, beside the left leg.)
    const l = new THREE.Vector3(Math.cos(state.rotY), 0, -Math.sin(state.rotY));
    state.invAct = { kind: "drop", at: state.simulationTime, item: `mall:${life.suitcase.id}` as ItemKind, target: state.pos.clone().addScaledVector(l, 0.27), done: false, bag: "case" };
    return true;
  }
  if (!kind) return false;
  const f = new THREE.Vector3(Math.sin(state.rotY), 0, Math.cos(state.rotY)), l = new THREE.Vector3(Math.cos(state.rotY), 0, -Math.sin(state.rotY));
  let at = state.pos.clone().addScaledVector(f, 0.36).addScaledVector(l, kind === "groceryBag" || leftTrash ? 0.26 : -0.24), topY: number | undefined;
  // A table within reach in front: onto it instead (its near edge, toward you).
  const table = kind !== "groceryBag" ? tableNear(state) : null;
  if (table) { at = new THREE.Vector3(table.x, state.pos.y, table.z); topY = table.y; }
  state.invAct = { kind: "drop", at: state.simulationTime, item: kind, target: at, done: false, ...(leftTrash ? { left: true } : hSide ? { fromHand: hSide } : state.heldTrash || state.heldSlot !== null || !kSide ? {} : { kitchenHand: kSide }), ...(topY !== undefined ? { topY } : {}) };
  return true;
}
/** The table in front within reach (a room's tables, the apartment's dining table and desk): where on it. */
function tableNear(state: GameState): { x: number; z: number; y: number } | null {
  const room = state.interior?.phase === "inside" ? state.rooms.get(state.interior.key) : undefined;
  if (!room) return null;
  const f = room.frame, c = Math.cos(state.rotY), sn = Math.sin(state.rotY);
  let best: { x: number; z: number; y: number } | null = null, bd = 1.25;
  for (const it of room.items) {
    if (it.kind !== "table") continue;
    const wx = f.ox + it.x * f.c + it.z * f.s, wz = f.oz - it.x * f.s + it.z * f.c, dx = wx - state.pos.x, dz = wz - state.pos.z, d = Math.hypot(dx, dz);
    if (d > bd || (sn * dx + c * dz) / (d || 1) < 0.4) continue;
    // A little in from the edge nearest you.
    const k = Math.max(0, d - 0.3) / (d || 1);
    best = { x: state.pos.x + dx * k, z: state.pos.z + dz * k, y: (state.level?.y ?? floorHeight(wx, wz)) + TABLE.top }; bd = d;
  }
  return best;
}

/** A thing on the ground as a box (its whole shape, for the first-person dot). */
export function groundAimBox(g: GameState["groundItems"][number]): AimBox {
  const y0 = g.y ?? floorHeight(g.x, g.z), bag = g.kind === "groceryBag";
  // (Bell Mall's bags: a suitcase stands tall, a backpack or purse lies about as big as the grocery bag.)
  const mb = bagOf(g.kind);
  if (mb) return aimBox(g.x, y0, g.z, mb === "case" ? 0.45 : 0.4, mb === "case" ? 0.8 : 0.45, 0.35, g.yaw);
  return aimBox(g.x, y0, g.z, bag ? 0.36 : 0.16, bag ? 0.42 : 0.24, bag ? 0.3 : 0.16);
}
/** What E picks up: in first person the thing the dot is on (within reach); else the nearest within 1 m. */
export function groundTarget(state: GameState): GameState["groundItems"][number] | null {
  let best: GameState["groundItems"][number] | null = null, bd = 1.0;
  if (state.firstPerson) {
    bd = Infinity;
    for (const g of state.groundItems) { if (Math.hypot(g.x - state.pos.x, g.z - state.pos.z) > 1.6) continue; const t = rayBox(groundAimBox(g)); if (t !== null && t < bd) { bd = t; best = g; } }
    return best;
  }
  for (const g of state.groundItems) { const d = Math.hypot(g.x - state.pos.x, g.z - state.pos.z) + Math.max(0, Math.abs((g.y ?? 0) - (state.level?.y ?? 0)) - 1.0) * 10; if (d < bd) { bd = d; best = g; } }
  return best;
}

/** E near something lying on the ground: squat and pick it up (into the inventory, or trash into the hand). */
export function pickUpNear(state: GameState) {
  if (busy(state)) return false;
  const best = groundTarget(state);
  if (!best) return false;
  // Can't take it (hand or inventory full): the press is left for something else (eating what's in the hand).
  const trash = isTrashKind(best.kind);
  // (An empty bottle or can: in the right hand, or the left if the right's full.)
  const intoLeft = trash && !handFree(state, "right") && handFree(state, "left");
  const bk = bagOf(best.kind);
  const blocked = bk === "wear" ? !handFree(state, "right") || !!state.life.carried : bk === "case" ? !!state.life.suitcase || !handFree(state, "left") : best.kind === "groceryBag" ? !handFree(state, "left") : trash ? !handFree(state, "right") && !intoLeft : best.kind === "phone" ? state.life.inventory[0] !== null : !state.life.inventory.some((x, i) => i > 0 && x === null);
  if (blocked) {
    if (state.heldSlot === null) { toast(state, best.kind === "groceryBag" || trash ? "Your hands are full" : "Your inventory is full", "warn"); return true; }
    return false;
  }
  state.invAct = { kind: "pickup", at: state.simulationTime, item: best.kind, target: new THREE.Vector3(best.x, state.pos.y, best.z), done: false, ground: best.id, ...(intoLeft ? { left: true } : {}) };
  return true;
}

/** Each frame: the effect of what's being done lands at the right moment, and ends it. */
export function stepInventory(state: GameState) {
  const a = state.invAct;
  if (!a) return;
  const t = state.simulationTime - a.at;
  if (a.kind === "eat" || a.kind === "drink") {
    if (!a.done && t >= USE_SECONDS * 0.85) {
      a.done = true;
      const kind = a.item as ItemKind, name = itemInfo(kind).name;
      const after = consume(state, name, itemInfo(kind).value ?? foodValue(name));
      state.hunger = after.hunger; state.thirst = after.thirst; state.energy = after.energy; state.health = after.health;
      if (a.fromHand) state.storeHands[a.fromHand] = null;
      else if (state.heldSlot !== null) removeItem(state.life.inventory, state.heldSlot);
      state.heldSlot = null;
      // The bottle is empty now: trash in the hand, to put down (Q).
      // (Its own empty: a juice bottle still looks like that juice's bottle, a can like that can.)
      if (a.kind === "drink" && itemInfo(kind).trash) { const e = (DRINKS as readonly string[]).includes(kind) ? asEmpty(`empty:${kind as DrinkKind}`) : itemInfo(kind).trash!; if (a.fromHand === "left") state.heldTrashL = e; else state.heldTrash = e; }
    }
    if (t >= USE_SECONDS) state.invAct = null;
    return;
  }
  if (a.kind === "pass") {
    // Halfway: it's in the left hand now.
    if (!a.done && t >= PASS_TIME * 0.5) {
      a.done = true;
      const kh = state.life.kitchen.hands, sh = state.storeHands;
      if (state.heldTrash) { state.heldTrashL = state.heldTrash; state.heldTrash = null; }
      else if (sh.right) { sh.left = sh.right; sh.right = null; }
      else if (kh.right) { kh.left = kh.right; kh.right = null; }
    }
    if (t >= PASS_TIME) { state.invAct = null; takeNext(state); }
    return;
  }
  if (a.kind === "drop") {
    if (!a.done && t >= DROP_CONTACT && a.target) {
      a.done = true;
      if (a.food !== undefined) { state.foodHandOff = { id: a.food, to: "floor", x: a.target.x, z: a.target.z }; }
      else if (a.desk && a.slot !== undefined) {
        // Onto the apartment's desk, out of its inventory slot.
        const k = removeItem(state.life.inventory, a.slot);
        if (k) state.life.desk.push(k);
        if (state.heldSlot === a.slot) state.heldSlot = null;
      }
      else {
      let contents: ItemKind[] | undefined = a.item === "groceryBag" ? state.groceryBag ?? [] : undefined;
      // (A bag goes down with what's in it: its slots leave the inventory.)
      if (a.bag === "carried" && state.life.carried) { contents = state.life.carried.items; state.life.carried = null; }
      if (a.bag === "case" && state.life.suitcase) { const c = letGoCase(state.life)!; contents = c.items; state.heldSlot = movedSlot(state.heldSlot, c.at, -c.n); }
      state.groundItems.push({ id: Math.max(nextGround++, ...state.groundItems.map((g) => g.id + 1)), kind: isVehicleKey(a.item) ? worldKey(a.item as ItemKind, state.myUid) : a.item, x: a.target.x, z: a.target.z, ...(a.topY !== undefined ? { y: a.topY } : state.level ? { y: state.level.y } : {}), yaw: state.rotY, at: state.simulationTime, ...(contents ? { contents } : {}) });
      if (a.bag) { /* (done above) */ }
      else if (a.fromHand) state.storeHands[a.fromHand] = null;
      else if (a.kitchenHand) state.life.kitchen.hands[a.kitchenHand] = null;
      else if (a.left) state.heldTrashL = null;
      else if (isTrashKind(a.item) && state.heldTrash === a.item) state.heldTrash = null;
      else if (a.item === "groceryBag") state.groceryBag = null;
      else if (state.heldSlot !== null) { removeItem(state.life.inventory, state.heldSlot); state.heldSlot = null; }
      // Things put down stay where they are, for good (only past MAX_GROUND does the oldest go).
      if (state.groundItems.length > MAX_GROUND) state.groundItems.shift();
      }
    }
  } else if (a.kind === "pickup") {
    if (!a.done && t >= DROP_CONTACT) {
      a.done = true;
      if (a.desk?.index !== undefined) {
        // Off the desk, into the inventory (the phone back in its slot).
        const k = state.life.desk[a.desk.index];
        if (k && addItem(state.life.inventory, k) >= 0) state.life.desk.splice(a.desk.index, 1);
      }
      const g = a.desk ? undefined : state.groundItems.find((x) => x.id === a.ground);
      if (g) {
        state.groundItems = state.groundItems.filter((x) => x !== g);
        if (isTrashKind(g.kind)) { if (a.left) state.heldTrashL = g.kind; else state.heldTrash = g.kind; }
        else if (g.kind === "groceryBag") state.groceryBag = g.contents ?? [];
        else if (bagOf(g.kind) === "wear") state.life.carried = { id: g.kind.slice(5), items: g.contents ?? [] };
        else if (bagOf(g.kind) === "case") takeCase(state, g.kind.slice(5), g.contents ?? []);
        else addItem(state.life.inventory, isVehicleKey(g.kind) ? localKey(g.kind as ItemKind, state.myUid) : g.kind);
      }
    }
  }
  if (t >= DROP_TIME) { state.invAct = null; takeNext(state); }
}
/** The thing waiting to come out of the inventory, now the right hand's free. */
function takeNext(state: GameState) {
  const slot = state.invNext;
  state.invNext = null;
  if (slot !== null && handFree(state, "right") && state.life.inventory[slot]) state.heldSlot = slot;
}

/** Buying something that keeps (fruit, water) puts it in the inventory: false when there's no room. */
export function giveItem(state: GameState, kind: ItemKind) {
  const slot = addItem(state.life.inventory, kind);
  if (slot < 0) { toast(state, "Your inventory is full", "warn"); return false; }
  void timeInfo;
  return true;
}
