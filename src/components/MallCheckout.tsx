// Bell Mall floor 2's checkout (uiLock "mallPay", opened by E at the counter with things not paid for in hand):
// each thing with its price and ✕ to put it back, the total and Pay (Are you sure?). Paid: small things go into the
// inventory (or stay in the hand when it's full); bags stay in the hand, a suitcase in the left.
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { Sure } from "@/components/Sure";
import { ItemIcon } from "./ItemIcon";
import { addItem, type ItemKind } from "@/game/inventory";
import { isBagKind, isSuitcase, mallItem } from "@/game/mallShop";
import { takeCase } from "@/game/bagRuntime";
import { CASE_GRAB } from "@/game/BagWorld";
import { mallUnpaid } from "@/game/MallShop";
import { mallCartUnpaid, pushedCartItems } from "@/game/MallCarts";
import { spend } from "@/game/life";
import { timeInfo } from "@/game/config";
import { toast, type GameState } from "@/game/state";

const money = (n: number) => `$${n.toFixed(2)}`;

export function MallCheckout({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 200); return () => window.clearInterval(id); }, []);
  // (What's in your hands, then what's in the cart you're pushing.)
  const inCart = mallCartUnpaid(state), cartItems = pushedCartItems(state);
  const things: { key: string; id: string; side?: "left" | "right"; i?: number }[] = [...mallUnpaid(state).map((t) => ({ key: t.side, id: t.id, side: t.side })), ...inCart.map((t) => ({ key: `c${t.i}`, id: t.id, i: t.i }))];
  const total = things.reduce((a, t) => a + (mallItem(t.id)?.price ?? 0), 0);
  const putBack = (t: (typeof things)[number]) => { if (t.side) state.storeHands[t.side] = null; else if (cartItems && t.i !== undefined) cartItems.splice(t.i, 1); tick((n) => n + 1); };
  // (Not paying yet: what's in your hands to pay for, at the left like the other shops' lists.)
  if (state.uiLock !== "mallPay") return things.length ? <aside className="shop-list" aria-label={inCart.length ? "In your cart" : "In your hands"}>
    <header><b>{inCart.length ? "In your cart" : "In your hands"}</b><small>{things.length}</small></header>
    <ul>{things.map((t) => <li key={t.key}><span className="cloth-pic"><ItemIcon kind={`mall:${t.id}` as ItemKind} /></span><span className="shop-list-name">{mallItem(t.id)?.name}<small>{money(mallItem(t.id)?.price ?? 0)}</small></span>
      <button type="button" aria-label="Put back" onClick={() => putBack(t)}><X size={14} /></button></li>)}</ul>
  </aside> : null;
  const close = () => { state.uiLock = null; tick((n) => n + 1); };
  if (!things.length) { state.uiLock = null; return null; }
  const pay = () => {
    const r = spend(state.life, state.cash, total, timeInfo(state.elapsed).day, "Bell Mall");
    if (!r.ok) { toast(state, "Not enough money", "warn"); return; }
    state.cash = r.cash;
    for (const t of things) {
      const it = mallItem(t.id)!;
      if (t.side) {
        const h = state.storeHands[t.side]!;
        h.paid = true;
        // (Bags are carried — a backpack or purse in the right hand, a suitcase by the left, its slots in the
        // inventory at once; everything else goes in a pocket when there's room. Otherwise it stays in the hand,
        // paid for.)
        if (isSuitcase(it.kind)) { if (!state.life.suitcase && t.side === "left") { state.storeHands.left = null; takeCase(state, t.id, []); state.caseT0 = state.simulationTime - CASE_GRAB; } }
        else if (isBagKind(it.kind)) { if (!state.life.carried && t.side === "right") { state.storeHands.right = null; state.life.carried = { id: t.id, items: [] }; } }
        else if (addItem(state.life.inventory, `mall:${t.id}` as ItemKind) >= 0) state.storeHands[t.side] = null;
      } else if (cartItems && t.i !== undefined) {
        // In the cart: small things into the pockets; the rest (and what doesn't fit) stays in it, paid for — taken
        // out with E at its handle once you let go of it.
        const row = cartItems[t.i]!; row.paid = true;
        if (!isBagKind(it.kind) && addItem(state.life.inventory, `mall:${t.id}` as ItemKind) >= 0) row.id = "";
      }
    }
    if (cartItems) for (let i = cartItems.length - 1; i >= 0; i--) if (!cartItems[i]!.id) cartItems.splice(i, 1);
    close();
  };
  return <div className="fridge-wrap"><div className="home-panel" role="dialog" aria-label="Checkout">
    <div className="home-panel-head"><b>Bell Mall · Checkout</b><button type="button" aria-label="Close" onClick={close}>✕</button></div>
    <ul className="phone-list">{things.map((t) => <li key={t.key}>
      <span className="checkout-row"><span className="cloth-pic"><ItemIcon kind={`mall:${t.id}` as ItemKind} /></span>{mallItem(t.id)?.name}</span>
      <span className="checkout-price">{money(mallItem(t.id)?.price ?? 0)}<button type="button" className="x-red" aria-label="Put back" onClick={() => putBack(t)}><X size={14} /></button></span>
    </li>)}</ul>
    <div className="phone-stat"><span>Total</span><b>{money(total)}</b></div>
    <Sure cant={total > state.cash + state.life.bank + 1e-9} onYes={pay}>Pay {money(total)}</Sure>
  </div></div>;
}
