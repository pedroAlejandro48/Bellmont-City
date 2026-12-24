// The shopping lists on screen: at Threads, what's in your cart (a picture of each piece, its price, ✕ to put it
// back), the fitting room's try-on list (tap a piece to put it on or take it off, ✕ to put it back, Leave), and the
// checkout (the total, Pay); at Fresh Market, what's in your basket or hands, each with ✕.
import { X } from "lucide-react";
import { Sure } from "@/components/Sure";
import { useEffect, useState } from "react";
import { CART_ITEMS, pieceByN, roomTaken } from "@/game/clothes";
import { clothSvg } from "@/game/clothIcon";
import { GROCERY_PRICE } from "@/game/groceryRun";
import { itemInfo, type ItemKind } from "@/game/inventory";
import type { GameState } from "@/game/state";
import { ItemIcon } from "./ItemIcon";

const money = (n: number) => `$${n.toFixed(2)}`;
function Pic({ n, size = 40 }: { n: number; size?: number }) {
  const p = pieceByN(n);
  return p ? <span className="cloth-pic" style={{ width: size, height: size }} dangerouslySetInnerHTML={{ __html: clothSvg(p, size) }} /> : null;
}

export function ThreadsPanels({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 150); return () => window.clearInterval(id); }, []);
  const thr = state.thr, cart = thr.cart, fitting = state.uiLock === "fitting" && thr.fit?.phase === "inside";
  const ask = (a: NonNullable<GameState["thr"]["ask"]>) => { thr.ask = a; tick((n) => n + 1); };
  const total = cart ? cart.items.reduce((a, n) => a + (pieceByN(n)?.price ?? 0), 0) : 0;
  // Fresh Market: the basket's things, or what the hands hold unpaid.
  const basket = state.groceryBasket as string[] | null, handsUnpaid = (["right", "left"] as const).filter((sd) => state.storeHands[sd] && !state.storeHands[sd]!.paid && !state.storeHands[sd]!.kind.startsWith("mall:"));
  const groceries: string[] = basket ? basket : handsUnpaid.map((sd) => state.storeHands[sd]!.kind);
  // (Held pieces, and held ones on right now in the fitting room: still yours to try or put back.)
  const carried = (["right", "left"] as const).flatMap((side) => { const n = thr.carry[side] ?? thr.fit?.worn?.[side]; return n !== null && n !== undefined ? [{ side, n }] : []; });
  // (Checkout without a cart: the pieces in your hands.)
  const handPay = (["right", "left"] as const).flatMap((side) => { const n = thr.carry[side]; return n !== null ? [{ side, n }] : []; });
  const payTotal = cart?.items.length ? total : handPay.reduce((a, { n }) => a + (pieceByN(n)?.price ?? 0), 0);
  const own = fitting ? (thr.fit?.saved ?? []).filter((n) => !(cart?.items ?? []).includes(n) && !carried.some((c) => c.n === n)) : [];
  return <>
    {(cart || carried.length > 0) && !fitting && !thr.checkout && ((cart?.items.length ?? 0) > 0 || (cart?.bags.length ?? 0) > 0 || carried.length > 0) && <aside className="shop-list" aria-label="Your cart">
      {cart && <header><b>Cart</b><small>{roomTaken(cart.items)}/{CART_ITEMS}</small></header>}
      <ul>{(cart?.items ?? []).map((n, i) => <li key={`${n}-${i}`}><Pic n={n} /><span className="shop-list-name">{pieceByN(n)?.name}<small>{money(pieceByN(n)?.price ?? 0)}</small></span>
        {!thr.pay && <button type="button" aria-label="Put back" onClick={() => ask({ remove: i })}><X size={14} /></button>}</li>)}</ul>
      {cart && cart.items.length > 0 && <footer><span>Total</span><b>{money(total)}</b></footer>}
      {carried.length > 0 && <><header><b>In your hands</b></header>
        <ul>{carried.map(({ side, n }) => <li key={side}><Pic n={n} /><span className="shop-list-name">{pieceByN(n)?.name}<small>{money(pieceByN(n)?.price ?? 0)}</small></span>
          <button type="button" aria-label="Put back" onClick={() => ask({ drop: side })}><X size={14} /></button></li>)}</ul></>}
      {thr.pay && <p className="shop-list-note">Bagging…</p>}
      {cart && cart.bags.length > 0 && <p className="shop-list-note">{cart.bags.length === 1 ? "1 bag in your cart" : `${cart.bags.length} bags in your cart`}</p>}
    </aside>}
    {fitting && <aside className="fit-panel" aria-label="Fitting room">
      <header><b>Fitting room</b></header>
      <ul>{(cart?.items ?? []).map((n, i) => <li key={`${n}-${i}`} className={state.life.wearing.includes(n) ? "on" : ""}>
        <button type="button" className="fit-try" onClick={() => ask({ tryOn: n })}><Pic n={n} size={48} /><span>{pieceByN(n)?.name}</span></button>
        <button type="button" className="fit-x" aria-label="Put back" onClick={() => ask({ remove: i })}><X size={14} /></button></li>)}
        {carried.map(({ side, n }) => <li key={side} className={state.life.wearing.includes(n) ? "on" : ""}>
        <button type="button" className="fit-try" onClick={() => ask({ tryOn: n })}><Pic n={n} size={48} /><span>{pieceByN(n)?.name}</span></button>
        <button type="button" className="fit-x" aria-label="Put back" onClick={() => ask({ drop: side })}><X size={14} /></button></li>)}
        {!(cart?.items.length) && !carried.length && !own.length && <li className="fit-empty">Your cart is empty.</li>}
        {/* (What you came in wearing — your own: tap to take it off or put it back on.) */}
        {own.length > 0 && <li className="fit-head">Your clothes</li>}
        {own.map((n) => <li key={`own-${n}`} className={state.life.wearing.includes(n) ? "on" : ""}>
        <button type="button" className="fit-try" onClick={() => ask({ tryOn: n })}><Pic n={n} size={48} /><span>{pieceByN(n)?.name}</span></button></li>)}</ul>
      <button type="button" className="phone-btn fit-leave" onClick={() => ask({ leaveFit: true })}>Leave</button>
    </aside>}
    {thr.checkout && (!!cart?.items.length || handPay.length > 0) && <div className="fridge-wrap"><div className="home-panel" role="dialog" aria-label="Checkout">
      <div className="home-panel-head"><b>Bell Mall · Checkout</b><button type="button" aria-label="Close" onClick={() => { thr.checkout = false; tick((n) => n + 1); }}>✕</button></div>
      <ul className="phone-list">{cart?.items.length ? cart.items.map((n, i) => <li key={`${n}-${i}`}><span className="checkout-row"><Pic n={n} size={32} />{pieceByN(n)?.name}</span><span className="checkout-price">{money(pieceByN(n)?.price ?? 0)}<button type="button" aria-label="Put back" onClick={() => ask({ remove: i })}><X size={14} /></button></span></li>)
        : handPay.map(({ side, n }) => <li key={side}><span className="checkout-row"><Pic n={n} size={32} />{pieceByN(n)?.name}</span><span className="checkout-price">{money(pieceByN(n)?.price ?? 0)}<button type="button" aria-label="Put back" onClick={() => ask({ drop: side })}><X size={14} /></button></span></li>)}</ul>
      <div className="phone-stat"><span>Total</span><b>{money(payTotal)}</b></div>
      <Sure disabled={!payTotal} cant={payTotal > state.cash + state.life.bank + 1e-9} onYes={() => ask({ pay: true })}>Pay {money(payTotal)}</Sure>
    </div></div>}
    {groceries.length > 0 && state.shop !== "grocery" && <aside className="shop-list" aria-label="Your basket">
      <header><b>{basket ? "Basket" : "In your hands"}</b><small>{groceries.length}</small></header>
      <ul>{groceries.map((k, i) => <li key={`${k}-${i}`}><span className="cloth-pic"><ItemIcon kind={k as ItemKind} /></span><span className="shop-list-name">{itemInfo(k as ItemKind).name}<small>{money(GROCERY_PRICE[k as ItemKind] ?? 1)}</small></span>
        <button type="button" aria-label="Put back" onClick={() => { state.groceryAsk = { remove: i }; tick((n) => n + 1); }}><X size={14} /></button></li>)}</ul>
    </aside>}
  </>;
}
