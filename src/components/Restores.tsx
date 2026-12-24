// Restores on the pages before the game: the choice for a world left after dying (Restore progress / Create new
// world), the home page's restore count button and its full-screen shop (six deals, then how to pay).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, CreditCard, Loader2, RotateCcw, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useBack } from "@/lib/useBack";
import type { Account } from "@/platform/account";
import { useRestores } from "@/platform/restores";
import { DEALS, ONE_PRICE, PLAY_USD, buyRestores, buyWithPlay, finishPlayPurchases, playPrices, type Deal, type PayMethod } from "@/platform/payments";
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
/** The home page's restore button: the count, opening the shop. */
export function RestoreButton({ account }: { account: Account }) {
  const n = useRestores(account);
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" variant="outline" className="restore-pill" aria-label="Restores" onClick={() => setOpen(true)}><RotateCcw className="h-4 w-4" /> <span data-no-translate>{n}</span></Button>
    {open && createPortal(<RestoreShop account={account} count={n} onClose={() => setOpen(false)} />, document.body)}
  </>;
}

const METHODS: { id: PayMethod; name: string }[] = [
  { id: "card", name: "Credit or debit card" }, { id: "google", name: "Google Pay" }, { id: "apple", name: "Apple Pay" },
  { id: "paypal", name: "PayPal" }, { id: "cashapp", name: "Cash App Pay" },
];

/** Full screen: four deals in a 2 × 2 grid, each with its price, what it would cost one by one and the
 *  saving; a deal → how to pay; paying waits for the payment to be authorized before the restores are added. */
function RestoreShop({ account, count, onClose }: { account: Account; count: number; onClose: () => void }) {
  const [deal, setDeal] = useState<Deal | null>(null);
  const [busy, setBusy] = useState<PayMethod | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  useBack(true, () => { if (deal) { setDeal(null); setResult(null); } else onClose(); });
  // The Play copy of the app: Google Play's own prices (in the player's money), tapping a deal opens Google Play's
  // purchase sheet straight away, and purchases left unfinished last time are added on opening.
  const play = playStoreApp();
  const [prices, setPrices] = useState<Map<number, { text: string; value: number; currency: string }>>(new Map());
  const [playBusy, setPlayBusy] = useState<number | null>(null);
  useEffect(() => {
    if (!play) return;
    void playPrices().then(setPrices);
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
  const pay = async (m: PayMethod) => {
    if (!deal || busy) return;
    setBusy(m); setResult(null);
    const r = await buyRestores(account, deal, m);
    setBusy(null);
    setResult(r.ok ? { ok: true, text: `Payment authorized. ${deal.restores} restores were added to your account.` } : { ok: false, text: r.error });
  };
  return <div className="restore-shop" role="dialog" aria-label="Restores">
    <div className="restore-shop-head">
      {deal ? <button type="button" className="restore-icon-btn" aria-label="Back" onClick={() => { setDeal(null); setResult(null); }}><ChevronLeft size={22} /></button> : <span />}
      <b>Restores</b>
      <button type="button" className="restore-icon-btn x-red" aria-label="Close" onClick={onClose}><X size={18} /></button>
    </div>
    <p className="restore-have"><RotateCcw size={16} /> <span>You have</span> <b data-no-translate>{count}</b></p>
    {!deal ? <>
      <p className="restore-note">A restore brings back a world where you died: everything you had, and full health, hunger, thirst and energy.</p>
      <div className="restore-deals">
        {DEALS.map((d) => {
          // (In the Play copy: Google's price in the player's money, the rest worked out from it at the same rate.)
          const local = play ? prices.get(d.restores) : undefined;
          const price = play ? PLAY_USD[d.restores] ?? d.price : d.price;
          const rate = local ? local.value / price : 1;
          const show = (v: number) => (local ? fmt(v * rate, local.currency) : money(v));
          const full = d.restores * ONE_PRICE, save = full - price;
          return <button key={d.restores} type="button" className="restore-deal" disabled={playBusy !== null} onClick={() => (play ? buyPlay(d) : setDeal(d))}>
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
      {play && playBusy !== null && <p className="restore-wait">Waiting for the payment to be authorized…</p>}
      {play && result && <p className={`restore-result ${result.ok ? "ok" : "bad"}`}>{result.text}</p>}
    </> : <div className="restore-pay">
      <p className="restore-pay-deal"><b data-no-translate>{deal.restores}</b> <span>restores</span> · <b data-no-translate>{money(deal.price)}</b></p>
      <p className="restore-note">Choose how to pay. The restores are added as soon as the payment is authorized.</p>
      {METHODS.map((m) => <button key={m.id} type="button" className="restore-method" disabled={!!busy || result?.ok === true} onClick={() => void pay(m.id)}>
        {m.id === "card" ? <CreditCard size={20} /> : <Wallet size={20} />} <span>{m.name}</span>
        {busy === m.id && <Loader2 size={18} className="restore-spin" />}
      </button>)}
      {busy && <p className="restore-wait">Waiting for the payment to be authorized…</p>}
      {result && <p className={`restore-result ${result.ok ? "ok" : "bad"}`}>{result.text}</p>}
    </div>}
  </div>;
}
