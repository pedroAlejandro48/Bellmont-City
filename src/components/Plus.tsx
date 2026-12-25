// Bellmont Plus, the monthly membership: its card and page in the restore shop (subscribe, cancel, renew, pay next
// month ahead; the details behind an ⓘ), and the phone's Plus app (its clothes and car colours, the weekly reward).
import { useState } from "react";
import { BadgeCheck, CreditCard, Info, Loader2, Lock } from "lucide-react";
import { currentLang } from "@/i18n";
import { serverNow } from "@/lib/serverTime";
import type { Account } from "@/platform/account";
import { PLUS_PRICE, PLUS_RESTORES, changePlus, plusActive, usePlus, type Plus } from "@/platform/plus";
import { PLAY_SUBSCRIPTION, type PlusPay } from "@/platform/payments";
import { clothSvg } from "@/game/clothIcon";
import { LOYAL_CLOTHES, PLUS_CLOTHES, pieceByN, wear } from "@/game/clothes";
import { PLUS_PAINTS, plusPieceOpen, plusUnlocked } from "@/game/plus";
import { carSpec, paintedModel } from "@/game/vehicles/carModel";
import type { GameState } from "@/game/state";

export const dateText = (ms: number) => new Intl.DateTimeFormat(currentLang(), { month: "long", day: "numeric", year: "numeric" }).format(ms);
export const PLUS_TEXT = `$${PLUS_PRICE.toFixed(2)}`;
const AHEAD_WINDOW = 32 * 864e5;

/** Everything about it, behind the ⓘ. */
function PlusInfo() {
  return <ul className="plus-info">
    <li><b>Monthly restores</b><span>They go back to 10 on each payment day and don't add up. They're used before your own, which never run out by themselves.</span></li>
    <li><b>Weekly $500</b><span>A loyalty reward for staying subscribed: every 7 days, $500 goes into the bank of your city and of each room you're in. Worlds you start later get the next one. Canceling stops it.</span></li>
    <li><b>New starts</b><span>Every new city or room life begins with $500 more cash, until your paid month ends, even if you cancel.</span></li>
    <li><b>Clothes and car colors</b><span>In the Plus app on your phone in the game. Yours to keep after 3 months in a row.</span></li>
    <li><b>Loyalty items</b><span>One more piece of clothing for every 3 months in a row, yours for good.</span></li>
    <li><b>Canceling</b><span>Cancel any time: nothing more is charged and everything but the weekly $500 stays until your paid month ends. A canceled month isn't refunded. If a payment fails, the subscription ends and you can subscribe again.</span></li>
  </ul>;
}
function InfoButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return <button type="button" className={`plus-info-btn${open ? " on" : ""}`} aria-label="About Bellmont Plus" aria-expanded={open} onClick={onClick}><Info size={18} /></button>;
}
const statusOf = (p: Plus) => (p.renew ? `Renews on ${dateText(p.paid)}` : `Ends on ${dateText(p.paid)}`);

/** In the shop, under the deals. */
export function PlusCard({ account, price, onOpen }: { account: Account; price: string; onOpen: () => void }) {
  const p = usePlus(account), on = plusActive(p);
  return <button type="button" className="plus-card" onClick={onOpen}>
    <BadgeCheck size={26} className="plus-badge" />
    <span><b data-no-translate>Bellmont Plus</b><small>{on && p ? statusOf(p) : `${PLUS_RESTORES} restores every month, in-game money every week and more`}</small></span>
    {!on && <span className="plus-card-price"><b data-no-translate>{price}</b><small>a month</small></span>}
  </button>;
}

/** Its page in the shop. `onPay` starts a payment; `busy` while one is starting. */
export function PlusPage({ account, price, play, busy, onPay }: { account: Account; price: string; play: boolean; busy: boolean; onPay: (what: PlusPay) => void }) {
  const p = usePlus(account), on = plusActive(p);
  const [info, setInfo] = useState(false), [sure, setSure] = useState(false), [wait, setWait] = useState(false), [msg, setMsg] = useState<string | null>(null);
  const change = async (act: "cancel" | "renew") => { setSure(false); setWait(true); setMsg(null); setMsg(await changePlus(act)); setWait(false); };
  // (Bought in the other place — Google Play or the website: it's changed there.)
  const here = !!p && (p.src === "play") === play;
  const openPlay = () => window.open(PLAY_SUBSCRIPTION, "_blank");
  const canAhead = !!p && p.renew && p.paid - serverNow() <= AHEAD_WINDOW;
  return <div className="restore-pay plus-page">
    <div className="plus-head"><BadgeCheck size={30} className="plus-badge" /><b data-no-translate>Bellmont Plus</b><InfoButton open={info} onClick={() => setInfo((v) => !v)} /></div>
    {info ? <PlusInfo /> : <ul className="plus-perks">
      <li>{`${PLUS_RESTORES} restores every month`}</li>
      <li>$500 of in-game money every week</li>
      <li>$500 more in-game money on every new start</li>
      <li>Exclusive clothes and car colors</li>
      <li>A gold badge by your name</li>
      <li>A loyalty item every 3 months</li>
    </ul>}
    {on && p ? <>
      <p className="plus-status">{statusOf(p)}</p>
      <p className="restore-note">{`Restores left this month: ${p.left}`}</p>
      {p.renew && p.nextDrop < p.paid && <p className="restore-note">{`Next $500: ${dateText(p.nextDrop)}`}</p>}
      {!here ? <p className="restore-note">You subscribed outside this copy of the game. Manage it where you subscribed.</p>
        : p.renew ? <>
          {canAhead ? <button type="button" className="restore-method" disabled={busy || wait} onClick={() => onPay("ahead")}><CreditCard size={20} /> <span>Pay next month now</span>{busy && <Loader2 size={18} className="restore-spin" />}</button>
            : <p className="restore-note">Next month is already paid.</p>}
          {sure ? <div className="friend-actions restore-sure"><span>Are you sure?</span><span className="sure-row">
            <button type="button" className="pill grey" onClick={() => setSure(false)}>No</button>
            <button type="button" className="pill red" onClick={() => void change("cancel")}>Yes</button></span></div>
            : <button type="button" className="plus-link" disabled={wait || busy} onClick={() => (play ? openPlay() : setSure(true))}>Cancel subscription</button>}
        </> : <>
          <button type="button" className="restore-method plus-go" disabled={wait} onClick={() => (play ? openPlay() : void change("renew"))}><span>Renew subscription</span>{wait && <Loader2 size={18} className="restore-spin" />}</button>
          <p className="restore-note">{`Nothing is charged now. ${price} is charged on ${dateText(p.paid)}, then every month until you cancel.`}</p>
        </>}
    </> : <>
      {p?.failed && <p className="restore-result bad">Your last payment didn't go through, so your subscription ended. Subscribe again with a card that works.</p>}
      <button type="button" className="restore-method plus-go" disabled={busy} onClick={() => onPay("month")}><span>{`Subscribe for ${price} a month`}</span>{busy && <Loader2 size={18} className="restore-spin" />}</button>
      <p className="restore-note">Renews by itself every month until you cancel. Cancel any time here; months already paid aren't refunded.</p>
    </>}
    {msg && <p className="restore-result bad">{msg}</p>}
    <a className="restore-terms" href="/terms.html#plus" target="_blank" rel="noreferrer">Terms and refunds</a>
  </div>;
}

/** Whether the phone has the Plus app: a member, or someone who kept something. */
export const hasPlusApp = (p: Plus | null) => plusActive(p) || (p?.loyal ?? 0) > 0;
/** The phone's Plus app. */
export function PlusApp({ state }: { state: GameState }) {
  const p = usePlus(state.account ?? null), on = plusActive(p), loyal = p?.loyal ?? 0, life = state.life;
  const [, tick] = useState(0), [info, setInfo] = useState(false);
  const cars = life.cars.filter((c) => !c.from && !c.race && !carSpec(c.model).kart);
  const [at, setAt] = useState(0), car = cars[Math.min(at, cars.length - 1)];
  const paint = (hex: string | null) => {
    if (!car) return;
    if (hex) { car.unplus ??= car.model; car.model = paintedModel(car.model, hex); } else if (car.unplus !== undefined) { car.model = car.unplus; delete car.unplus; }
    const run = state.cars[life.cars.indexOf(car)]; if (run) run.model = car.model;
    tick((n) => n + 1);
  };
  const row = (ns: readonly number[]) => <ul className="wardrobe-grid plus-clothes">{ns.map((n) => {
    const pc = pieceByN(n)!, open = plusPieceOpen(n, on, loyal);
    return <li key={n}><button type="button" className={life.wearing.includes(n) ? "on" : ""} disabled={!open} onClick={() => { life.wearing = wear(life.wearing, n); tick((x) => x + 1); }}>
      <span className="cloth-pic" style={{ width: 52, height: 52 }} dangerouslySetInnerHTML={{ __html: clothSvg(pc, 52) }} /><span>{pc.name}</span>{!open && <Lock size={14} className="plus-lock" />}</button></li>;
  })}</ul>;
  return <div className="plus-app">
    <div className="plus-head"><BadgeCheck size={24} className="plus-badge" /><b>{on && p ? statusOf(p) : "Kept from your membership"}</b><InfoButton open={info} onClick={() => setInfo((v) => !v)} /></div>
    {info && <PlusInfo />}
    {on && p?.renew && p.nextDrop < p.paid && <p className="phone-note">{`Next $500: ${dateText(p.nextDrop)}`}</p>}
    {plusUnlocked(on, loyal) && <>
      <p className="phone-label">Exclusive clothes</p>{row(PLUS_CLOTHES)}
      {car && <><p className="phone-label">Car colors</p>
        {cars.length > 1 && <div className="plus-cars">{cars.map((c, i) => <button key={c.id ?? "first"} type="button" className={`pill ${c === car ? "ok" : "grey"}`} onClick={() => setAt(i)} data-no-translate>{carSpec(c.model).name}</button>)}</div>}
        <div className="swatches">{PLUS_PAINTS.map((h) => <button key={h} type="button" className={`swatch ${carSpec(car.model).color === h ? "on" : ""}`} style={{ background: h }} aria-label="Color" onClick={() => paint(h)} />)}</div>
        {car.unplus !== undefined && <button type="button" className="phone-btn ghost" onClick={() => paint(null)}>Back to its own color</button>}</>}
    </>}
    <p className="phone-label">Loyalty items</p>
    {on && p && loyal < LOYAL_CLOTHES.length && p.nextLoyal > 0 && <p className="phone-note">{`Next one: ${dateText(p.nextLoyal)}`}</p>}
    {row(LOYAL_CLOTHES)}
  </div>;
}
