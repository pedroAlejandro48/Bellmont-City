// Handing something to another player in a room. Facing them (or, in first person, with the dot on them) with
// something in the right hand, Q offers it: presence `give` {id, to, item, at}. They get a card (components in
// GameCanvas: HandOverCards) "<name> wants to give you <item>" with ✅ / ❌. ✅ sends `take` {id, to} and starts their
// reach; the giver, seeing it, reaches too and lets go at the moment the hands meet (presence `gave` {id, to}), and
// the receiver's hand closes on it. Both bodies play the move (Player's hand-over reach, state.handOver) and their
// poses stream as always, so each sees the other's. ❌ just drops the card.
import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { InteractionPrompt } from "../game/InteractionPrompt";
import { aimBox, rayBox } from "../game/aim";
import { handFree } from "../game/handsHeld";
import { addItem, itemInfo, isItemKind, isTrashKind, removeItem, type ItemKind, type TrashKind } from "../game/inventory";
import { keyVehicleName, localKey, worldKey } from "../game/life";
import { WARES, WARE_INFO, type WareKind } from "../game/pantry";
import { toast, type GameState } from "../game/state";
import type { NamedRoom } from "../platform/realtime";

/** The hand-over's length (s), and when the thing changes hands. */
export const HANDOVER = { total: 1.3, meet: 0.6 };
const OFFER_MS = 25000;

/** What's in the right hand that can be handed over, as a wire string ("inv:apple", "trash:can", "store:apple", "ware:plate"). */
export function giveable(s: GameState): string | null {
  if (s.invAct || s.scooter.riding || s.scooter.action || s.inAuto !== null || s.script || s.seat || s.bench) return null;
  // (A vehicle key goes out carrying your account, so it opens your vehicle and not their own first car.)
  if (s.heldSlot !== null) { const k = s.life.inventory[s.heldSlot]; return k ? `inv:${worldKey(k, s.myUid)}` : null; }
  if (s.heldTrash) return `trash:${s.heldTrash}`;
  if (s.storeHands.right?.paid) return `store:${s.storeHands.right.kind}`;
  const w = s.life.kitchen.hands.right;
  if (w && !w.food && !w.dirty) return `ware:${w.ware}`;
  return null;
}
const split = (w: string) => { const i = w.indexOf(":"); return [w.slice(0, i), w.slice(i + 1)] as const; };
/** The thing's name, for the card ("Car key (Metro)" for a vehicle's key). */
export function giveName(s: GameState, w: string, keyName?: string | null) {
  const [kind, k] = split(w);
  if (kind === "ware") return (WARE_INFO as Record<string, { name: string } | undefined>)[k]?.name ?? k;
  if (!isItemKind(k) && !isTrashKind(k)) return k;
  const base = itemInfo(k as ItemKind).name, v = keyName ?? keyVehicleName(s.life, k as ItemKind);
  return v ? `${base} (${v})` : base;
}
/** Still holding it (the giver, at the moment of letting go): take it out of the hand. */
function letGo(s: GameState, w: string): boolean {
  const [kind, k] = split(w);
  const held = s.heldSlot !== null ? s.life.inventory[s.heldSlot] : null;
  if (kind === "inv" && s.heldSlot !== null && held && worldKey(held, s.myUid) === k) { removeItem(s.life.inventory, s.heldSlot); s.heldSlot = null; if (s.phone.open && k === "phone") s.phone = { open: false, app: null, atm: false }; return true; }
  if (kind === "trash" && s.heldTrash === k) { s.heldTrash = null; return true; }
  if (kind === "store" && s.storeHands.right?.paid && s.storeHands.right.kind === k) { s.storeHands.right = null; return true; }
  if (kind === "ware" && s.life.kitchen.hands.right?.ware === k && !s.life.kitchen.hands.right.food) { s.life.kitchen.hands.right = null; return true; }
  return false;
}
/** Room for it (the receiver, before saying yes): why not, or null. */
function cannotTake(s: GameState, w: string): string | null {
  const [kind, k] = split(w);
  if (kind === "inv") {
    if (k === "phone") return s.life.inventory[0] === null ? null : "You already have a phone";
    if (!s.life.inventory.some((x, i) => i > 0 && x === null)) return "Your inventory is full";
    return handFree(s, "right") || s.heldSlot !== null ? null : "Your hands are full";
  }
  return handFree(s, "right") ? null : "Your hands are full";
}
/** Into the receiver's right hand. */
function receive(s: GameState, w: string, keyName: string | null) {
  const [kind, k] = split(w);
  if (kind === "inv" && isItemKind(k)) {
    // (Your own vehicle's key coming back is your plain key again.)
    const mine = localKey(k, s.myUid), slot = addItem(s.life.inventory, mine);
    if (slot < 0) return false;
    if (keyName && mine === k) s.life.keyNames = { ...(s.life.keyNames ?? {}), [k]: keyName };
    if (slot > 0 && (handFree(s, "right") || s.heldSlot !== null)) s.heldSlot = slot;
    return true;
  }
  if (kind === "trash" && isTrashKind(k)) { s.heldTrash = k as TrashKind; return true; }
  if (kind === "store" && isItemKind(k)) { s.storeHands.right = { kind: k, paid: true }; return true; }
  if (kind === "ware" && (WARES as readonly string[]).includes(k)) { s.life.kitchen.hands.right = { ware: k as WareKind, food: null, dirty: false }; return true; }
  return false;
}

type Give = { id: string; to: string; item: string; key?: string | null; at: number };
const readJson = <T,>(v: unknown): T | null => { if (typeof v !== "string" || !v) return null; try { return JSON.parse(v) as T; } catch { return null; } };

export function HandOver({ state, channel }: { state: GameState; channel: NamedRoom }) {
  const sent = useRef({ give: "", take: "", gave: "" });
  const handled = useRef(new Set<string>());
  const send = (k: "give" | "take" | "gave", v: string) => { if (sent.current[k] !== v) { sent.current[k] = v; void channel.presence({ [k]: v }).catch(() => {}); } };
  useEffect(() => () => { state.giveTarget = null; state.giveIn = []; state.giveOut = null; state.handOver = null; }, [state]);
  // Before the desk (−0.85) and the inventory's Q (−0.8): Q at a player offers.
  useFrame(() => {
    const me = state.myPeer, now = Date.now(), t = state.simulationTime;
    const peers = channel.peers().filter((p) => p.kind === "viewer" && !p.sameTab);
    // Who the right hand's thing would go to: facing someone close (third person), or the dot on them (first).
    const item = state.handOver ? null : giveable(state);
    let target: string | null = null;
    if (item && me && state.health > 0 && !state.accident && !state.uiLock) {
      let best = Infinity;
      for (const o of state.others) {
        if (!o.id) continue;
        const dx = o.x - state.pos.x, dz = o.z - state.pos.z, d = Math.hypot(dx, dz);
        if (d > 2.2 || d < 0.2) continue;
        if (state.firstPerson) { const hit = rayBox(aimBox(o.x, state.pos.y, o.z, 0.6, 1.85, 0.6)); if (hit !== null && hit < best) { best = hit; target = o.id!; } }
        else if ((Math.sin(state.rotY) * dx + Math.cos(state.rotY) * dz) / d > 0.75 && d < best) { best = d; target = o.id!; }
      }
    }
    state.giveTarget = target;
    if (target && item && state.dropQueued) {
      state.dropQueued = false; state.kitchenQ = false;
      const [kind, k] = split(item);
      state.giveOut = { id: Math.random().toString(36).slice(2, 10), to: target, item, key: kind === "inv" && state.heldSlot !== null ? keyVehicleName(state.life, state.life.inventory[state.heldSlot]) : null, at: now };
      toast(state, "Offered", "info", `Waiting for ${state.peerNames.get(target) ?? "them"} to take it.`);
    }
    const out = state.giveOut;
    if (out && (now - out.at > OFFER_MS || !peers.some((p) => p.peer === out.to))) state.giveOut = null;
    send("give", state.giveOut ? JSON.stringify(state.giveOut) : "");

    // Offers to me: a card each (gone when the offer is).
    const offers: GameState["giveIn"] = [];
    for (const p of peers) {
      const g = readJson<Give>(p.presence["give"]);
      if (!g || g.to !== me || handled.current.has(g.id) || now - g.at > OFFER_MS + 5000) continue;
      offers.push({ id: g.id, from: p.peer, item: g.item, key: g.key ?? null, name: giveName(state, g.item, g.key) });
    }
    state.giveIn = offers;
    // ✅ / ❌ on a card.
    const ans = state.giveAnswer;
    if (ans) {
      state.giveAnswer = null;
      handled.current.add(ans.id);
      const offer = offers.find((o) => o.id === ans.id);
      if (ans.yes && offer && !state.handOver) {
        const why = cannotTake(state, offer.item);
        if (why) toast(state, why, "warn");
        else { state.handOver = { role: "take", id: offer.id, peer: offer.from, item: offer.item, key: offer.key ?? null, start: t, done: false }; send("take", JSON.stringify({ id: offer.id, to: offer.from, at: now })); }
      }
    }
    // The giver: they said yes.
    const mine = state.giveOut;
    if (mine && !state.handOver) for (const p of peers) {
      const tk = readJson<{ id: string; to: string }>(p.presence["take"]);
      if (tk && tk.id === mine.id && tk.to === me && p.peer === mine.to) {
        state.giveOut = null;
        state.handOver = { role: "give", id: mine.id, peer: mine.to, item: mine.item, key: mine.key ?? null, start: t, done: false };
        break;
      }
    }
    const h = state.handOver;
    if (h) {
      const ht = t - h.start;
      if (h.role === "give" && !h.done && ht >= HANDOVER.meet) {
        h.done = true;
        const ok = letGo(state, h.item);
        send("gave", JSON.stringify({ id: h.id, to: h.peer, ok, at: now }));
        if (!ok) toast(state, "You're not holding it any more", "warn");
      }
      if (h.role === "take" && !h.done && ht >= HANDOVER.meet) {
        const from = peers.find((p) => p.peer === h.peer), gv = readJson<{ id: string; to: string; ok: boolean }>(from?.presence["gave"]);
        if (gv && gv.id === h.id && gv.to === me) {
          h.done = true;
          if (gv.ok && receive(state, h.item, h.key)) toast(state, `${state.peerNames.get(h.peer) ?? "Someone"} gave you ${giveName(state, h.item, h.key)}`, "info");
        } else if (ht > 5) { h.done = true; }
      }
      if (ht >= HANDOVER.total && h.done) state.handOver = null;
    }
    if (!state.handOver) { send("take", ""); if (sent.current.gave && now - (readJson<{ at: number }>(sent.current.gave)?.at ?? 0) > 6000) send("gave", ""); }
  }, -0.87);
  // Third person: "Q" over the player it would go to (first person shows no sign: the dot is on them).
  return <InteractionPrompt state={state} sample={() => {
    const o = state.giveTarget ? state.others.find((x) => x.id === state.giveTarget) : undefined;
    return { visible: !!o && !state.firstPerson, x: o?.x ?? 0, y: state.pos.y + 2.05, z: o?.z ?? 0, time: state.simulationTime, label: "Q", always: true };
  }} />;
}
