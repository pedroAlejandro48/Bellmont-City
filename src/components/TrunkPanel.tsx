import { useEffect, useState } from "react";
import { freeSlots, isVehicleKey, removeItem, type ItemKind } from "@/game/inventory";
import { carried, thingName, type TrunkThing } from "@/game/vehicles/trunkThings";
import { handFor, handThings, takeFromHand } from "@/game/vehicles/trunkHands";
import { handsFullMessage } from "@/game/handsHeld";
import { toast, type GameState } from "@/game/state";
import { TRUNK_MAX } from "@/game/vehicles/carModel";
import { ItemIcon } from "./ItemIcon";

/**
 * A car's boot (or a pickup's bed), like the fridge's panel: what's in it (Take puts it in your inventory) and what
 * you carry in the inventory (Put in) — up to TRUNK_MAX things. Each one is moved by hand (vehicles/Trunk.tsx).
 */
/** A carried thing's picture (bags, food to go); anything else is the inventory's own. */
function ThingIcon({ k }: { k: TrunkThing }) {
  const svg = (c: React.ReactNode) => <svg viewBox="0 0 48 48" width="1em" height="1em" aria-hidden style={{ display: "block" }}>{c}</svg>;
  if (k.startsWith("gbag:")) return svg(<><path d="M10 18 Q8 42 24 43 Q40 42 38 18 Z" fill="#f4f4f1" stroke="#9aa0a6" strokeWidth="2" /><path d="M17 19 Q17 6 24 6 Q31 6 31 19" fill="none" stroke="#9aa0a6" strokeWidth="3" /></>);
  if (k.startsWith("tbag:")) return svg(<><rect x="10" y="16" width="28" height="28" rx="2" fill="#d6455d" /><rect x="18" y="24" width="12" height="4" fill="#f6f2ea" /><path d="M18 17 Q18 7 24 7 Q30 7 30 17" fill="none" stroke="#f6f2ea" strokeWidth="2.5" /></>);
  if (k.startsWith("food:")) return k.includes("%22cup%22") ? svg(<><path d="M15 12 L33 12 L30 44 L18 44 Z" fill="#f4f1ea" stroke="#b9b2a4" strokeWidth="2" /><rect x="13" y="9" width="22" height="4" rx="1.5" fill="#d33" /><path d="M27 9 L31 2" stroke="#d33" strokeWidth="2.5" /></>)
    : svg(<><path d="M12 14 L36 14 L38 44 L10 44 Z" fill="#b98b56" /><path d="M12 14 L16 8 L32 8 L36 14" fill="#9c7243" /><rect x="18" y="24" width="12" height="8" rx="2" fill="#f3e3c3" /></>);
  return <ItemIcon kind={k as ItemKind} />;
}

export function TrunkPanel({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 150); return () => window.clearInterval(id); }, []);
  // Escape closes it like ✕: the panel goes and, if you hold the key, the lid is pulled shut.
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape" && state.uiLock === "trunk") { if (state.trunk) state.trunk.shut = true; state.uiLock = null; tick((n) => n + 1); } }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [state]);
  if (state.uiLock !== "trunk" || !state.trunk || !state.trunkView) return null;
  const items = state.trunkView.items;
  const pendingIn = state.trunkLoad.filter((q) => q.dir === "in").length, pendingOut = state.trunkLoad.filter((q) => q.dir === "out").length;
  const inv = state.life.inventory;
  const close = () => { if (state.trunk) state.trunk.shut = true; state.uiLock = null; tick((n) => n + 1); };
  const take = (i: number) => {
    const k = items[i]!;
    // (Room in the inventory for it and everything else already on its way out.)
    if (freeSlots(inv) - pendingOut <= 0) { toast(state, "Your inventory is full", "warn", "Make room for it first."); return; }
    if (state.trunkLoad.filter((q) => q.dir === "out" && q.kind === k).length >= items.filter((x) => x === k).length) return;
    state.trunkLoad.push({ kind: k, dir: "out" }); tick((n) => n + 1);
  };
  const pendingCarried = state.trunkLoad.filter((q) => q.dir === "out" && carried(q.kind)).length;
  const takeOut = (i: number) => {
    const k = items[i]!;
    if (!carried(k)) return take(i);
    if (state.trunkLoad.filter((q) => q.dir === "out" && q.kind === k).length >= items.filter((x) => x === k).length) return;
    // (A free hand for it — counting what's already on its way out.)
    if (!handFor(state, k) || pendingCarried > 0) { const m = handsFullMessage(); toast(state, m.title, "warn", m.body); return; }
    state.trunkLoad.push({ kind: k, dir: "out" }); tick((n) => n + 1);
  };
  const putHand = (hand: "left" | "right", k: TrunkThing) => {
    if (items.length + pendingIn >= TRUNK_MAX) { toast(state, "The trunk is full", "warn", `It holds ${TRUNK_MAX} things.`); return; }
    takeFromHand(state, hand);
    state.trunkLoad.push({ kind: k, dir: "in" }); tick((n) => n + 1);
  };
  const inHands = handThings(state);
  const put = (slot: number) => {
    if (items.length + pendingIn >= TRUNK_MAX) { toast(state, "The trunk is full", "warn", `It holds ${TRUNK_MAX} things.`); return; }
    if (state.heldSlot === slot) state.heldSlot = null;
    const k = removeItem(inv, slot); if (!k) return;
    state.trunkLoad.push({ kind: k, dir: "in" }); tick((n) => n + 1);
  };
  const inInv = inv.map((k, i) => ({ k, i })).filter((e) => e.i > 0 && e.k && !isVehicleKey(e.k));
  const loading = state.trunkLoad.length > 0;
  return <div className="fridge-wrap"><div className="home-panel" role="dialog" aria-label="Trunk">
    <div className="home-panel-head"><b>{state.trunkView.bed ? "Truck bed ·" : "Trunk ·"} {items.length}/{TRUNK_MAX}</b><button type="button" onClick={close} aria-label="Close">✕</button></div>
    {items.length === 0 ? <p className="phone-note">Empty.</p> :
      <ul className="phone-list">{items.map((k, i) => <li key={i}><span className="trunk-row"><ThingIcon k={k} />{thingName(k)}</span><button type="button" className="phone-btn" onClick={() => takeOut(i)}>Take</button></li>)}</ul>}
    {inHands.length > 0 && <>
      <p className="phone-label">In your hands</p>
      <ul className="phone-list">{inHands.map(({ hand, thing }) => <li key={hand}><span className="trunk-row"><ThingIcon k={thing} />{thingName(thing)}</span><button type="button" className="phone-btn" onClick={() => putHand(hand, thing)}>Put in</button></li>)}</ul>
    </>}
    <p className="phone-label">Your inventory</p>
    {inInv.length === 0 ? <p className="phone-note">Nothing to put in.</p> :
      <ul className="phone-list">{inInv.map(({ k, i }) => <li key={i}><span className="trunk-row"><ThingIcon k={k!} />{thingName(k!)}</span><button type="button" className="phone-btn" onClick={() => put(i)}>Put in</button></li>)}</ul>}
    {loading && <p className="phone-note">Putting it away…</p>}
  </div></div>;
}
