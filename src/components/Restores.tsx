// Restores on the pages before the game: the choice for a world left after dying (Restore progress / Create new
// world), the home page's restore count button and its full-screen shop (four deals, then paying: Google Play's sheet in its copy of the app, Stripe's page everywhere else).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, CreditCard, Loader2, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBack } from "@/lib/useBack";
import type { Account } from "@/platform/account";
import { useRestores } from "@/platform/restores";
import { PLUS_TEXT, PlusCard, PlusPage } from "@/components/Plus";
import { syncPlus } from "@/platform/plus";
import { DEALS, ONE_PRICE, buyWithPlay, checkPayment, finishPlayPurchases, forgetPayment, pendingPayment, playPlusPrice, playPrices, startPayment, type Deal, type PendingPayment, type PlusPay } from "@/platform/payments";
import { playStoreApp } from "@/lib/appKind";

/** Your world, opened after dying there and choosing Continue: restore it, or start a new world. */
export function DeadWorldChoice({ restores, onRestore, onNew, onBack }: { restores: number; onRestore: () => void; onNew: () => void; onBack: () => void }) {
  const [sure, setSure] = useState(false), [sureRestore, setSureRestore] = useState(false);
  return <div className="auth-bg fit-screen flex items-center justify-center p-4 text-foreground">
    <div className="hud-panel restore-choice">
      <h1 className="font-display text-3xl">You died in this world</h1>
      <p className="text-sm text-muted-foreground">Restore it to carry on where you died with everything you had, or start a new world.</p>
      {sureRestore ? <div className="friend-actions restore-sure">
        <span>Are you sure?</span>
        <span className="sure-row"><button type="button" className="pill grey" onClick={() => setSureRestore(false)}>No</button>
        <button type="button" className="pill ok" onClick={() => { setSureRestore(false); onRestore(); }}>Yes</button></span>
      </div> : <button type="button" className="death-restore" disabled={restores <= 0} onClick={() => { setSure(false); setSureRestore(true); }}><RotateCcw size={20} strokeWidth={2.4} /> <span>Restore progress</span> <span className="death-count" data-no-translate>{restores}</span></button>}
      {restores <= 0 && <p className="death-out">You're out of restores. The only way to move forward is a new world.</p>}
      {/* Asks first (a new world can't be undone): the question, then No (grey) / Yes (red) side by side. */}
      {sure ? <div className="friend-actions restore-sure">
        <span>Are you sure?</span>
        <span className="sure-row"><button type="button" className="pill grey" onClick={() => setSure(false)}>No</button>
        <button type="button" className="pill red" onClick={() => { setSure(false); onNew(); }}>Yes</button></span>
      </div> : <Button type="button" variant="outline" className="w-full" onClick={() => { setSureRestore(false); setSure(true); }}>Create new world</Button>}
      <button type="button" className="restore-back" onClick={onBack}>Back</button>
    </div>
  </div>;
}

const money = (n: number) => `$${n.toFixed(2)}`;
/** Opens the shop on Bellmont Plus's page (from the Profile); Back there closes it again. */
export const openPlus = () => { window.dispatchEvent(new Event("bellmont-open-plus")); };
/** The home page's restore button: the count, opening the shop. */
export function RestoreButton({ account }: { account: Account }) {
  const n = useRestores(account);
  // (Back from Stripe's page: the shop opens again and says how the payment went.)
  const [open, setOpen] = useState(() => !!pendingPayment(account) && new URLSearchParams(location.search).has("pay"));
  const [toPlus, setToPlus] = useState(false);
  useEffect(() => {
    const show = () => { setToPlus(true); setOpen(true); };
    window.addEventListener("bellmont-open-plus", show);
    return () => window.removeEventListener("bellmont-open-plus", show);
  }, []);
  return <>
    <Button type="button" variant="outline" className="restore-pill" aria-label="Restores" onClick={() => setOpen(true)}><RotateCcw className="h-4 w-4" /> <span data-no-translate>{n}</span></Button>
    {open && createPortal(<RestoreShop account={account} count={n} toPlus={toPlus} onClose={() => { setOpen(false); setToPlus(false); }} />, document.body)}
  </>;
}

/** Full screen: four deals in a 2 × 2 grid, each with its price, what it would cost one by one and the
 *  saving; a deal → the payment page; paying waits for the payment to be authorized before the restores are added. */
function RestoreShop({ account, count, toPlus, onClose }: { account: Account; count: number; toPlus: boolean; onClose: () => void }) {
  const [deal, setDeal] = useState<Deal | null>(null);
  // (Bellmont Plus's own page.)
  const [plus, setPlus] = useState(() => toPlus || !!pendingPayment(account)?.plus);
  const [plusPrice, setPlusPrice] = useState(PLUS_TEXT);
  const [busy, setBusy] = useState(false), [checking, setChecking] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  useBack(true, () => { if (deal || plus) leaveDeal(); else onClose(); });
  // The Play copy of the app: Google Play's own prices (in the player's money), tapping a deal opens Google Play's
  // purchase sheet straight away, and purchases left unfinished last time are added on opening.
  const play = playStoreApp();
  const [prices, setPrices] = useState<Map<number, { text: string; value: number; currency: string }>>(new Map());
  const [playBusy, setPlayBusy] = useState<number | null>(null);
  useEffect(() => {
    if (!play) return;
    void playPrices().then(setPrices);
    void playPlusPrice().then((t) => { if (t) setPlusPrice(t); });
    void finishPlayPurchases().then((n) => { if (n) setResult({ ok: true, text: "Restores you'd already paid for were added to your account." }); });
  }, [play]);
  const fmt = (v: number, currency: string) => { try { return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(v); } catch { return `${currency} ${v.toFixed(2)}`; } };
  const buyPlay = (d: Deal) => {
    if (playBusy !== null) return;
    setPlayBusy(d.restores); setResult(null);
    void buyWithPlay(d).then((r) => {
      setPlayBusy(null);
      if (r.ok) setResult({ ok: true, text: `Payment authorized. ${d.restores} restores were added to your account.` });
      else if (!("cancelled" in r && r.cancelled)) setResult({ ok: false, text: r.error });
    });
  };
  // Everywhere else: Stripe's own page. In a browser it opens in this tab and comes back here; from the Windows app it
  // opens in the computer's browser, and this asks how it went every few seconds until it's paid.
  const [waiting, setWaiting] = useState<PendingPayment | null>(null);
  const paid = (p: PendingPayment) => setResult({ ok: true, text: p.plus === "month" ? "Payment authorized. Welcome to Bellmont Plus!" : p.plus ? "Payment authorized. Your next month is paid." : `Payment authorized. ${p.restores} restores were added to your account.` });
  const processing = () => setResult({ ok: true, text: "The payment is still being processed. It's added to your account as soon as it goes through." });
  /** Bellmont Plus: its first month, or the next one ahead. */
  const payPlus = async (what: PlusPay) => {
    if (busy) return;
    setBusy(true); setResult(null);
    if (play) {
      const r = await buyWithPlay(what);
      if (r.ok) paid({ id: "", uid: account.id, restores: 0, at: 0, plus: what });
      else if (!("cancelled" in r && r.cancelled)) setResult({ ok: false, text: r.error });
      setBusy(false); return;
    }
    const r = await startPayment(account, what);
    if (r.ok && !r.away) return;
    setBusy(false);
    if (r.ok) setWaiting(pendingPayment(account)); else { setResult({ ok: false, text: r.error }); void syncPlus(); }
  };
  const pay = async () => {
    if (!deal || busy) return;
    setBusy(true); setResult(null);
    const r = await startPayment(account, deal);
    if (r.ok && !r.away) return; // (this tab is on its way to Stripe's page)
    setBusy(false);
    if (r.ok) setWaiting(pendingPayment(account)); else setResult({ ok: false, text: r.error });
  };
  // Back from Stripe's page, or a payment left under way last time.
  useEffect(() => {
    const p = pendingPayment(account), back = new URLSearchParams(location.search).get("pay");
    if (back) { const u = new URL(location.href); u.searchParams.delete("pay"); history.replaceState(history.state, "", u); }
    let gone = false;
    if (p) {
      setChecking(true);
      void checkPayment(p).then((st) => {
        if (gone) return;
        setChecking(false);
        if (st === "paid") paid(p);
        else if (st === "processing") processing();
        else if (st === "open") { forgetPayment(); if (back) setResult({ ok: false, text: "The payment was cancelled. Nothing was charged." }); }
        else if (st === "unknown" && back === "done") setResult({ ok: true, text: "The payment is still being processed. It's added to your account as soon as it goes through." });
      });
    }
    // (Back pressed on Stripe's page: the browser may bring this page back just as it was left.)
    const shown = (e: PageTransitionEvent) => { if (e.persisted) setBusy(false); };
    window.addEventListener("pageshow", shown);
    return () => { gone = true; window.removeEventListener("pageshow", shown); };
  }, [account]);
  useEffect(() => {
    if (!waiting) return;
    let gone = false, timer = 0;
    const look = async () => {
      const st = await checkPayment(waiting);
      if (gone) return;
      if (st === "paid") { setWaiting(null); paid(waiting); }
      else if (st === "processing") { setWaiting(null); processing(); }
      else if (st === "expired") { setWaiting(null); setResult({ ok: false, text: "The payment was cancelled. Nothing was charged." }); }
      else timer = window.setTimeout(() => void look(), 4000);
    };
    timer = window.setTimeout(() => void look(), 4000);
    return () => { gone = true; window.clearTimeout(timer); };
  }, [waiting]);
  const leaveDeal = () => { if (toPlus) { onClose(); return; } setDeal(null); setPlus(false); setResult(null); setWaiting(null); };
  return <div className="restore-shop" role="dialog" aria-label="Restores">
    <div className="restore-shop-head">
      {deal || plus ? <button type="button" className="restore-icon-btn" aria-label="Back" onClick={leaveDeal}><ChevronLeft size={22} /></button> : <span />}
      <b>Restores</b>
      <button type="button" className="restore-icon-btn x-red" aria-label="Close" onClick={onClose}><X size={18} /></button>
    </div>
    <p className="restore-have"><RotateCcw size={16} /> <span>You have</span> <b data-no-translate>{count}</b></p>
    {plus ? <>
      {waiting ? <p className="restore-wait"><Loader2 size={18} className="restore-spin inline-block align-middle" /> <span>Waiting for the payment to be authorized…</span></p>
        : <PlusPage account={account} price={plusPrice} play={play} busy={busy} onPay={(w) => void payPlus(w)} />}
      {checking && <p className="restore-wait">Waiting for the payment to be authorized…</p>}
      {result && <p className={`restore-result ${result.ok ? "ok" : "bad"}`}>{result.text}</p>}
    </> : !deal ? <>
      <p className="restore-note">A restore brings back a world where you died: everything you had, and full health, hunger, thirst and energy.</p>
      <div className="restore-deals">
        {DEALS.map((d) => {
          // (In the Play copy: Google's price in the player's money, the rest worked out from it at the same rate.)
          const local = play ? prices.get(d.restores) : undefined;
          const price = d.price;
          const rate = local ? local.value / price : 1;
          const show = (v: number) => (local ? fmt(v * rate, local.currency) : money(v));
          const full = d.restores * ONE_PRICE, save = full - price;
          return <button key={d.restores} type="button" className="restore-deal" disabled={playBusy !== null} onClick={() => { if (play) buyPlay(d); else { setResult(null); setDeal(d); } }}>
            <span className="restore-deal-n" data-no-translate>{d.restores}</span>
            <span className="restore-deal-label">restores</span>
            <span className="restore-deal-price" data-no-translate>{local ? local.text : money(price)}</span>
            <s className="restore-deal-was" data-no-translate>{show(full)}</s>
            <span className="restore-deal-save"><span>Save</span> <span data-no-translate>{show(save)}</span></span>
            <small className="restore-deal-each"><span data-no-translate>{show(price / d.restores)}</span> <span>each</span></small>
            {playBusy === d.restores && <Loader2 size={18} className="restore-spin restore-deal-spin" />}
          </button>;
        })}
      </div>
      <PlusCard account={account} price={plusPrice} onOpen={() => { setResult(null); setPlus(true); }} />
      {(playBusy !== null || checking) && <p className="restore-wait">Waiting for the payment to be authorized…</p>}
      {result && <p className={`restore-result ${result.ok ? "ok" : "bad"}`}>{result.text}</p>}
    </> : <div className="restore-pay">
      <p className="restore-pay-deal"><b data-no-translate>{deal.restores}</b> <span>restores</span> · <b data-no-translate>{money(deal.price)}</b></p>
      {waiting ? <>
        <p className="restore-note">Finish paying in your browser. The restores are added here as soon as the payment is authorized.</p>
        <p className="restore-wait"><Loader2 size={18} className="restore-spin inline-block align-middle" /> <span>Waiting for the payment to be authorized…</span></p>
      </> : result?.ok !== true && <>
        <p className="restore-note">You pay on Stripe's secure page. The restores are added as soon as the payment is authorized.</p>
        <button type="button" className="restore-method" disabled={busy} onClick={() => void pay()}>
          <CreditCard size={20} /> <span>Continue to payment</span>{busy && <Loader2 size={18} className="restore-spin" />}
        </button>
      </>}
      {result && <p className={`restore-result ${result.ok ? "ok" : "bad"}`}>{result.text}</p>}
      <a className="restore-terms" href="/terms.html" target="_blank" rel="noreferrer">Purchases and refunds</a>
    </div>}
  </div>;
}
