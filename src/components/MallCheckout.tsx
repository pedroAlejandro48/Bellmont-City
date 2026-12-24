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
import { spend } from "@/game/life";
import { timeInfo } from "@/game/config";
import { toast, type GameState } from "@/game/state";

const money = (n: number) => `$${n.toFixed(2)}`;

export function MallCheckout({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 200); return () => window.clearInterval(id); }, []);
  const things = mallUnpaid(state), total = things.reduce((a, t) => a + (mallItem(t.id)?.price ?? 0), 0);
  // (Not paying yet: what's in your hands to pay for, at the left like the other shops' lists.)
  if (state.uiLock !== "mallPay") return things.length ? <aside className="shop-list" aria-label="In your hands">
    <header><b>In your hands</b><small>{things.length}</small></header>
    <ul>{things.map(({ side, id }) => <li key={side}><span className="cloth-pic"><ItemIcon kind={`mall:${id}` as ItemKind} /></span><span className="shop-list-name">{mallItem(id)?.name}<small>{money(mallItem(id)?.price ?? 0)}</small></span>
      <button type="button" aria-label="Put back" onClick={() => { state.storeHands[side] = null; tick((n) => n + 1); }}><X size={14} /></button></li>)}</ul>
  </aside> : null;
  const close = () => { state.uiLock = null; tick((n) => n + 1); };
  if (!things.length) { state.uiLock = null; return null; }
  const pay = () => {
    const r = spend(state.life, state.cash, total, timeInfo(state.elapsed).day, "Bell Mall");
    if (!r.ok) { toast(state, "Not enough money", "warn"); return; }
    state.cash = r.cash;
    for (const { side, id } of things) {
      const it = mallItem(id)!, h = state.storeHands[side]!;
      h.paid = true;
      // (Bags are carried — a backpack or purse in the right hand, a suitcase by the left, its slots in the
      // inventory at once; everything else goes in a pocket when there's room.)
      if (isSuitcase(it.kind)) { state.storeHands[side] = null; if (!state.life.suitcase) takeCase(state, id, []); state.caseT0 = state.simulationTime - CASE_GRAB; }
      else if (isBagKind(it.kind)) { state.storeHands[side] = null; if (!state.life.carried) state.life.carried = { id, items: [] }; }
      else if (addItem(state.life.inventory, `mall:${id}` as ItemKind) >= 0) state.storeHands[side] = null;
    }
    close();
  };
  return <div className="fridge-wrap"><div className="home-panel" role="dialog" aria-label="Checkout">
    <div className="home-panel-head"><b>Bell Mall · Checkout</b><button type="button" aria-label="Close" onClick={close}>✕</button></div>
    <ul className="phone-list">{things.map(({ side, id }) => <li key={side}>
      <span className="checkout-row"><span className="cloth-pic"><ItemIcon kind={`mall:${id}` as ItemKind} /></span>{mallItem(id)?.name}</span>
      <span className="checkout-price">{money(mallItem(id)?.price ?? 0)}<button type="button" className="x-red" aria-label="Put back" onClick={() => { state.storeHands[side] = null; tick((n) => n + 1); }}><X size={14} /></button></span>
    </li>)}</ul>
    <div className="phone-stat"><span>Total</span><b>{money(total)}</b></div>
    <Sure cant={total > state.cash + state.life.bank + 1e-9} onYes={pay}>Pay {money(total)}</Sure>
  </div></div>;
}
