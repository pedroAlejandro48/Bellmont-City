import { FOR_SALE, financePlan } from "@/game/vehicles/dealer";
import { TRAILER_PRICE, towsTrailer } from "@/game/vehicles/trailer";
import { needFreeHands } from "@/game/handsHeld";
import { DYE_PRICE, HAIR_COLORS, HAIR_STYLES, hairPrice, type Hair } from "@/game/hair";
import { ItemIcon } from "@/components/ItemIcon";
import { Sure } from "@/components/Sure";
import { queueAhead, requestTreatment } from "@/game/Hospital";
import { gymFree, startWorkout } from "@/game/Gym";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { releaseVehiclePictures, vehiclePicture } from "@/game/vehicles/vehiclePicture";
import { timeInfo } from "@/game/config";
import { isDrinkName } from "@/game/food";
import { BILL_DAYS, FINE_DAYS, GYM_PRICE, HEALTH_PLAN, HOME_NAME, applyForJob, canMoveOut, finesOwed, jobStatus, gainSkill, gainXp, moveOut, payFines, record, rentApartment, spend } from "@/game/life";
import { APT_FLOORS, freeFloors, rentFor } from "@/game/apartments";
import { goalEvent, payJob } from "@/game/lifeRuntime";
import { canConsume, consume } from "@/game/needs";
import { GROCERIES, OUTFITS, OUTFIT_PRICE, PAINTS, PAINT_PRICE, SHOPS, TREATMENT_PRICE, clerkPay, foodValue, shopPlaces } from "@/game/shops";
import { toast, type GameState } from "@/game/state";
import { giveItem } from "@/game/invRuntime";
import { GROCERY_PRICE } from "@/game/groceryRun";
import { itemInfo } from "@/game/inventory";

const money = (n: number) => `$${n.toFixed(2)}`;

/**
 * The counter of the shop the player is at (state.shop): slides up from the bottom, closes with ✕, Escape or by
 * walking away. Payment follows life.ts spend (cash for what it covers whole, else the bank).
 */
export function ShopPanel({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  const refresh = () => tick((n) => n + 1);
  const shown = useRef<typeof state.shop>(null);
  const places = useMemo(() => shopPlaces(state.worldSeed), [state.worldSeed]);
  useEffect(() => {
    const id = window.setInterval(() => {
      // Leaving the building closes it.
      if (state.shop && state.interior?.phase !== "inside") state.shop = null;
      if (state.shop) shown.current = state.shop;
      // (Leaving the salon's panel without Done: the hair goes back to what it was.)
      if (state.shop !== "salon") state.hairPreview = null;
      refresh();
    }, 200);
    return () => window.clearInterval(id);
  }, [state, places]);
  const kind = state.shop ?? shown.current;
  const close = () => { state.shop = null; refresh(); };
  if (!kind) return null;
  const shop = SHOPS[kind];
  return <div className={`shop-panel ${state.shop ? "open" : ""} ${kind === "salon" ? "salon" : ""}`} role="dialog" aria-label={shop.name} aria-hidden={!state.shop}>
    <div className="shop-head" style={{ background: shop.color === "#ffffff" ? "#d62f3a" : shop.color }}>
      <div><b>{shop.name}</b><small>{shop.blurb}</small></div>
      <button type="button" className="x-red" aria-label="Close" onClick={close}><X size={18} /></button>
    </div>
    <div className="shop-wallet"><span>Cash <b>{money(state.cash)}</b></span><span>Bank <b>{money(state.life.bank)}</b></span></div>
    <div className={`phone-body shop-body ${kind === "grocery" ? "grocery" : ""}`}>
      {kind === "grocery" && <Grocery state={state} refresh={refresh} />}
      {kind === "clothing" && <p className="phone-note">Take a cart by the door and pick from the racks.</p>}
      {kind === "bikes" && <Swatches state={state} refresh={refresh} what="paint" />}
      {kind === "gym" && <Gym state={state} refresh={refresh} />}
      {kind === "hospital" && <Hospital state={state} refresh={refresh} />}
      {kind === "police" && <Police state={state} refresh={refresh} />}
      {kind === "salon" && <Salon state={state} refresh={refresh} />}
      {kind === "apartments" && <Reception state={state} refresh={refresh} />}
      {kind === "dealer" && <Dealership state={state} refresh={refresh} />}
    </div>
  </div>;
}

type Props = { state: GameState; refresh: () => void };
const today = (state: GameState) => timeInfo(state.elapsed).day;
export function pay(state: GameState, amount: number, label: string) {
  const r = spend(state.life, state.cash, amount, today(state), label);
  if (!r.ok) { toast(state, "Not enough money", "warn", `${label} costs ${money(amount)}.`); return false; }
  state.cash = r.cash;
  return true;
}

function Grocery({ state, refresh }: Props) {
  if (state.groceryBasket?.length || handItems(state).length) return <Checkout state={state} refresh={refresh} />;
  return <p className="phone-note">To shop, take a basket by the door, fill it (E), and pay here (E).</p>;
}

/** At the till with things in the basket: each with its price (✕ puts it back), the total, and Pay. */
/** Things taken by hand (no basket) and not paid for yet: left hand, then right. */
const handItems = (state: GameState) => (["left", "right"] as const).flatMap((sd) => { const h = state.storeHands[sd]; return h && !h.paid ? [h.kind] : []; });
const affords = (s: GameState, amount: number) => s.cash + s.life.bank >= amount - 1e-9;
function Checkout({ state, refresh }: Props) {
  const basket = state.groceryBasket?.length ? state.groceryBasket : handItems(state), total = basket.reduce((a, k) => a + (GROCERY_PRICE[k] ?? 1), 0);
  return <>
    <div className="checkout-list">{basket.map((k, i) => <div key={`${i}-${k}`} className="checkout-row">
      <span className="inline-flex items-center gap-1.5"><span className="text-xl"><ItemIcon kind={k} /></span>{itemInfo(k).name}</span><b>{money(GROCERY_PRICE[k] ?? 1)}</b>
      <button type="button" aria-label={`Take the ${itemInfo(k).name} out`} onClick={() => { state.groceryAsk = { remove: i }; window.setTimeout(refresh, 60); }}><X size={14} /></button>
    </div>)}</div>
    <div className="checkout-total"><span>Total</span><b>{money(total)}</b></div>
    <Sure cant={!affords(state, total)} onYes={() => { state.groceryAsk = { pay: true }; state.shop = null; refresh(); }}>Pay {money(total)}</Sure>
  </>;
}

function Swatches({ state, refresh, what }: Props & { what: "outfit" | "paint" }) {
  const life = state.life, list = what === "outfit" ? OUTFITS : PAINTS, price = what === "outfit" ? OUTFIT_PRICE : PAINT_PRICE;
  const current = what === "outfit" ? life.outfit : life.bikePaint;
  // Tapping a colour only picks it; Done (with the price on it) pays and paints.
  const [pick, setPick] = useState<string | null>(null);
  const chosen = pick ?? current;
  const done = () => {
    if (!pick || pick === current) return;
    if (what === "outfit" && !needFreeHands(state, "changing your outfit")) return;
    if (!pay(state, price, what === "outfit" ? "New outfit" : "Bike paint")) return;
    if (what === "outfit") life.outfit = pick; else life.bikePaint = pick;
    setPick(null); refresh();
  };
  return <>
    <p className="phone-label">{what === "outfit" ? "Outfit colour" : "Bike paint"}</p>
    <div className="swatches">{list.map((c) => <button key={c} type="button" className={`swatch ${chosen === c ? "on" : ""}`} style={{ background: c }} aria-label={`Colour ${c}`}
      onClick={() => setPick(c === current ? null : c)} />)}</div>
    <Sure disabled={!pick || pick === current} cant={!!pick && pick !== current && !affords(state, price)} onYes={done}><span>Done</span> · <span data-no-translate>{money(price)}</span></Sure>
    {current && <button type="button" className="phone-btn ghost" onClick={() => { setPick(null); if (what === "outfit") { if (!needFreeHands(state, "changing your outfit")) return; life.outfit = null; } else life.bikePaint = null; refresh(); }}>Back to the original (free)</button>}
    <p className="phone-note">{what === "outfit" ? "Your colour shows on your character everywhere you play." : "Pick a colour, then tap Done to paint your bike."}</p>
  </>;
}

/** Shear Bliss: pick a style (men's or women's) and a colour — tried on at once, seen in a close-up of the face —,
 * and Done pays for it (the cut if the style changes, the dye if the colour does). */
function Salon({ state, refresh }: Props) {
  const life = state.life, current = life.hair;
  // (Only the styles for your own gender: an account's from its profile, a guest's as picked with the starter outfit.)
  const tab: "male" | "female" = state.gender ?? life.gender ?? "male";
  const preview = state.hairPreview, chosen = preview ?? current;
  const price = preview ? hairPrice(current, preview) : 0;
  const changed = !!preview && (!current || preview.style !== current.style || preview.color !== current.color);
  const tryOn = (h: Hair) => { state.hairPreview = h; refresh(); };
  // While choosing: the character turns round to face the room (the desk is behind), and the camera looks at them
  // from the front, framed in the free part of the screen left of the panel (docked at the right), far enough back
  // that the head and shoulders fit there. When the panel closes the lock is let go at once, so the camera eases
  // back to following (it used to stay where it was, in front of the desk).
  useEffect(() => {
    let raf = 0, turned = false, face = 0;
    const tick = () => {
      if (state.shop === "salon") {
        // (Faces the room once; the camera stays on that line while a finger or the mouse turns the body — CameraRig
        // turns state.rotY while the salon panel is open.)
        if (!turned) { turned = true; state.rotY += Math.PI; face = state.rotY; }
        const p = state.pos, y = face, fx = Math.sin(y), fz = Math.cos(y), rx = Math.cos(y), rz = -Math.sin(y);
        const W = window.innerWidth, H = window.innerHeight, aspect = W / Math.max(1, H), FOV = 50, t = Math.tan((FOV / 2) * Math.PI / 180);
        const panel = document.querySelector(".shop-panel.salon") as HTMLElement | null;
        // (Its bottom rests just above the HUD's row — the health bars, money, level and inventory.)
        if (panel) {
          let top = H;
          for (const el of document.querySelectorAll(".hud-square, .needs-panel")) { const r = (el as HTMLElement).getBoundingClientRect(); if (r.height > 0 && r.top > H * 0.5) top = Math.min(top, r.top); }
          const b = `${Math.max(12, Math.round(H - top + 10))}px`;
          if (panel.style.bottom !== b) panel.style.bottom = b;
        }
        const left = panel ? Math.max(W * 0.3, Math.min(W, panel.getBoundingClientRect().left)) : W;
        const free = left / W, ndc = free - 1; // the free part's middle, in -1..1 across the screen
        const D = Math.min(4.4, Math.max(2.4, 1.05 / (2 * free * t * aspect), 0.8 / t));
        const shift = -ndc * D * t * aspect, sx = rx * shift, sz = rz * shift;
        state.camLock = { pos: [p.x + fx * D + sx, p.y + 1.62, p.z + fz * D + sz], at: [p.x + sx, p.y + 1.52, p.z + sz], snap: true, fov: FOV, by: "salon" };
      } else {
        turned = false;
        if (state.camLock?.by === "salon") state.camLock = null;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); if (state.camLock?.by === "salon") state.camLock = null; };
  }, [state]);
  const done = () => {
    if (!preview || !changed) return;
    if (!pay(state, price, "Haircut")) return;
    if (preview.style !== current?.style) goalEvent(state, "haircut");
    life.hair = preview; state.hairPreview = null;
    refresh();
  };
  return <>
    <p className="phone-label">{tab === "male" ? "Men's styles" : "Women's styles"}</p>
    <div className="salon-styles">{HAIR_STYLES.filter((h) => h.gender === tab).map((h) => <button key={h.id} type="button" className={`salon-style ${chosen?.style === h.id ? "on" : ""}`}
      onClick={() => tryOn({ style: h.id, color: chosen?.color ?? 1 })}><span>{h.name}</span><b data-no-translate>{current?.style === h.id ? "✓" : money(h.price)}</b></button>)}</div>
    <p className="phone-label"><span>Colour</span><span data-no-translate> · {money(DYE_PRICE)}</span></p>
    <div className="swatches hair-swatches">{HAIR_COLORS.map((c, i) => <button key={c.hex} type="button" className={`swatch ${chosen?.color === i ? "on" : ""}`} style={{ background: c.hex }} aria-label={c.name}
      onClick={() => tryOn({ style: chosen?.style ?? HAIR_STYLES.find((h) => h.gender === tab)!.id, color: i })} />)}</div>
    <Sure disabled={!changed} cant={changed && !affords(state, price)} onYes={done}><span>Done</span> · <span data-no-translate>{money(price)}</span></Sure>
    {changed && <button type="button" className="phone-btn ghost" onClick={() => { state.hairPreview = null; refresh(); }}>Keep my hair</button>}
    <p className="phone-note">Tap a style or a colour to try it on. You only pay when you tap Done.</p>
  </>;
}

function Gym({ state, refresh }: Props) {
  const life = state.life, day = today(state), done = life.workoutDay === day, member = life.gymDue !== null;
  const key = state.interior?.key ?? "", free = gymFree(state, key), tired = state.hunger < 10 || state.thirst < 10 || state.energy < 20;
  return <>
    <div className="bank-card" style={{ background: "linear-gradient(135deg,#33363f,#5a5f6b)" }}><span>Fitness</span><b>{Math.round(life.skills.fitness)} pts</b><span>Each fitness level makes you run 2.5% faster.</span></div>
    {member ? <>
      {/* (Two already on the benches: the button waits, half faded, until one of them moves on to the next machine.) */}
      <button type="button" className={`phone-btn ${free ? "" : "waiting"}`} aria-disabled={!free} disabled={done || tired} onClick={() => {
        if (!free || state.workout) return;
        if (!needFreeHands(state, "working out")) return;
        if (!startWorkout(state, key)) return;
        refresh();
      }}>{done ? "Come back tomorrow" : "Work out"}</button>
      <p className="phone-note">One session a day. Only workouts here train fitness.</p>
      <div className="phone-job"><div><b>Member</b><p>{`${money(GYM_PRICE)} every 30 days from your bank · ${life.gymDue! - day} days left.`}</p></div>
        <button type="button" className="phone-btn ghost" onClick={() => { life.gymDue = null; refresh(); }}>Cancel</button></div>
    </> : <div className="phone-job"><div><b>Membership</b><p>{`${money(GYM_PRICE)} a month (every 30 days, from your bank after the first). Work out as a member.`}</p></div>
      <Sure cant={!affords(state, GYM_PRICE)} onYes={() => {
        if (!pay(state, GYM_PRICE, "Gym membership (first month)")) return;
        life.gymDue = day + BILL_DAYS; toast(state, "Welcome to Iron Bell Gym", "info", `${money(GYM_PRICE)} every 30 days from your bank.`); refresh();
      }}>{`Join · ${money(GYM_PRICE)}`}</Sure></div>}
  </>;
}

function Hospital({ state, refresh }: Props) {
  const life = state.life, cost = life.insured ? 0 : TREATMENT_PRICE, waiting = state.hospital;
  return <>
    <div className="phone-stat"><span>Health</span><b className={state.health < 50 ? "bad" : "good"}>{Math.round(state.health)}%</b></div>
    {waiting
      ? <p className="phone-note">{waiting.start === null ? (queueAhead(state) > 0 ? `You're on the list (${queueAhead(state)} ahead of you). Take a seat: the nurse will come for you.` : "Take a seat: the nurse will come for you.") : "The nurse is coming for you."}</p>
      : <Sure disabled={state.health >= 99.5} cant={cost > 0 && !affords(state, cost)} onYes={() => {
        if (cost > 0 && !pay(state, cost, "Hospital treatment")) return;
        if (cost === 0) record(life, today(state), "Hospital treatment (insured)", 0);
        requestTreatment(state, state.interior?.key ?? "", cost);
        state.shop = null;
        toast(state, "Take a seat", "info", "A nurse will come for you when it's your turn.");
        refresh();
      }}>Get treated · {cost ? money(cost) : "free with your plan"}</Sure>}
    <p className="phone-label">Health plan (B9)</p>
    <div className="phone-job"><div><b>{life.insured ? "You're covered" : "Bellmont Care"}</b><p>{`${money(HEALTH_PLAN)} a month from your bank (the first month when you sign up). Treatment is free while it's on.`}</p></div>
      <Sure danger={life.insured} cant={!life.insured && !affords(state, HEALTH_PLAN)} onYes={() => {
        if (life.insured) { life.insured = false; refresh(); return; }
        if (!pay(state, HEALTH_PLAN, "Health plan (first month)")) return;
        life.insured = true; life.insuredDay = today(state); life.healthDue = today(state) + BILL_DAYS; toast(state, "Health plan started", "info", `${money(HEALTH_PLAN)} a month from your bank.`); refresh();
      }}>{life.insured ? "Cancel" : "Sign up"}</Sure></div>
  </>;
}

/** The apartment building's reception: which floors are free today (higher ones cost more), renting one. */
function Reception({ state, refresh }: Props) {
  const life = state.life, day = today(state), building = state.interior?.key ?? "";
  // (Free today, and not anyone else's here: one apartment, one tenant, one key.)
  const theirs = new Set((state.liftLink?.homes() ?? []).filter((h) => h.b === building).map((h) => h.floor));
  const free = freeFloors(state.worldSeed, building, day).filter((f) => !theirs.has(f)), home = life.home;
  const mineHere = home?.building === building;
  return <>
    {mineHere && home && <div className="bank-card home"><span>You live here</span><b>Floor {home.floor}</b><span>{money(home.weekly)} every 30 days · next payment on day {home.nextRent}</span></div>}
    {mineHere && <p className="phone-note">Take the elevator (in the corner) to your floor. Your key (its number) locks and unlocks your door; open it with an empty hand. While it's unlocked anyone can come in.</p>}
    <p className="phone-label">{HOME_NAME}s · free floors today</p>
    <p className="phone-note">The first 30 days are paid when you rent; then the rent comes out of your bank every 30 days. Higher floors cost more. Which floors are free changes every two days.</p>
    <ul className="phone-list">{Array.from({ length: APT_FLOORS - 1 }, (_, k) => APT_FLOORS - k).map((f) => {
      const open = free.includes(f) && !(mineHere && home?.floor === f);
      return <li key={f} className={open ? "" : "taken"}>
        <span>Floor {f}<small>{money(rentFor(f))} / 30 days{mineHere && home?.floor === f ? " · yours" : open ? "" : " · taken"}</small></span>
        <Sure disabled={!open || (!!home && !canMoveOut(life))} cant={open && !affords(state, rentFor(f))} onYes={() => {
          const r = rentApartment(life, state.cash, building, f, rentFor(f), day);
          if (r.result === "full") { toast(state, "No room for the key", "warn", "Make space in your inventory first."); return; }
          if (r.result === "money") return;
          state.cash = r.cash;
          toast(state, "Welcome home!", "money", `Floor ${f}. Your key is in your inventory. The first 30 days are paid.`);
          refresh();
        }}>Rent</Sure>
      </li>;
    })}</ul>
    {mineHere && (canMoveOut(life)
      ? <Sure danger onYes={() => { moveOut(life, day); refresh(); }}>Move out</Sure>
      : <p className="phone-note">You can move out once you've paid your first rent (day {home?.nextRent}). If the rent can't be paid from your bank, you'll be evicted and lose everything in the apartment.</p>)}
  </>;
}

function Police({ state, refresh }: Props) {
  const life = state.life, owed = finesOwed(life), day = today(state);
  return <>
    <div className="phone-stat"><span>Criminal record</span><b className={life.record ? "bad" : "good"}>{life.record ? `${life.record} conviction${life.record > 1 ? "s" : ""}` : "Clean"}</b></div>
    <p className="phone-label">Unpaid tickets</p>
    {life.fines.length === 0 ? <p className="phone-note">Nothing to pay. Ride under 30 mph and stop at red lights to keep it that way.</p> :
      <ul className="phone-list">{life.fines.map((f, i) => <li key={i}><span>{f.reason}<small>Day {f.day} · due by day {f.day + FINE_DAYS}</small></span><b className="bad">{money(f.amount)}</b></li>)}</ul>}
    <Sure disabled={owed <= 0} cant={owed > 0 && !affords(state, owed)} onYes={() => { state.cash = payFines(life, state.cash, day).cash; refresh(); }}>Pay {money(owed)}</Sure>
    <p className="phone-note">Tickets not paid within {FINE_DAYS} days go on your loan with 25% extra and on your record, which lowers what the bank will lend.</p>
  </>;
}

/** Bellmont Motors' desk: every model with its numbers; pay in full, or finance it (a fixed payment every 30 days
 * from the bank, about $500, the first one now). Buying hands over the key; the car waits by the driveway. */
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

function Dealership({ state, refresh }: Props) {
  const [kind, setKind] = useState<"car" | "bike">("car");
  const [at, setAt] = useState({ car: 0, bike: 0 });
  useEffect(() => () => releaseVehiclePictures(), []);
  const list = FOR_SALE.filter((v) => v.kind === kind), i = Math.min(at[kind], list.length - 1), v = list[i]!;
  const owned = new Set([...state.life.cars.map((c) => c.model), state.life.bike, ...state.life.bikes.map((b) => b.model)]);
  // (A pickup can come with a car trailer: on for good once bought, its price added to the truck's.)
  const [trailer, setTrailer] = useState(false);
  const tows = v.kind === "car" && towsTrailer(v.id), withT = tows && trailer;
  const buy = (id: string, finance: boolean) => { if (state.dealerDeal) return; state.dealerAsk = { id, finance, ...(withT ? { trailer: true } : {}) }; refresh(); };
  const go = (d: number) => setAt((a) => ({ ...a, [kind]: Math.max(0, Math.min(list.length - 1, i + d)) }));
  const price = v.price + (withT ? TRAILER_PRICE : 0), plan = financePlan(price), have = state.cash + state.life.bank;
  // (Each way of paying is only offered if it can be paid now: in full from cash and the bank, or the first payment.)
  const canCash = have >= price - 1e-9, canPlan = have >= plan.each - 1e-9;
  const pic = useMemo(() => vehiclePicture(v.id, v.kind, v.color), [v.id, v.kind, v.color]);
  return <>
    <div className="dealer-tabs"><button type="button" className={kind === "car" ? "on" : ""} onClick={() => setKind("car")}>Cars</button><button type="button" className={kind === "bike" ? "on" : ""} onClick={() => setKind("bike")}>Motorcycles</button></div>
    <div className="dealer-show">
      {i > 0 && <button type="button" className="dealer-arrow left" aria-label="Previous" onClick={() => go(-1)}><ChevronLeft size={26} /></button>}
      <img className="dealer-pic" src={pic} alt="" draggable={false} />
      {i < list.length - 1 && <button type="button" className="dealer-arrow right" aria-label="Next" onClick={() => go(1)}><ChevronRight size={26} /></button>}
    </div>
    <div className="dealer-info">
      <b data-no-translate>{v.name}</b>
      <small>{v.cls}{owned.has(v.id) ? " · " : ""}{owned.has(v.id) && <em>You own one</em>}</small>
      <small data-no-translate>{`${v.mph} mph · 0–60 ${v.z60 ?? "—"} s · ${v.hp} hp`}</small>
      <small className="dealer-count" data-no-translate>{`${i + 1} / ${list.length}`}</small>
    </div>
    {tows && <label className="dealer-option">
      <input type="checkbox" checked={trailer} onChange={(e) => setTrailer(e.target.checked)} />
      <span><span>Car trailer</span> <span data-no-translate>{`+${dollars(TRAILER_PRICE)}`}</span><small>Carries another car. It can't be taken off.</small></span>
    </label>}
    <div className="dealer-buy">
      <Sure cant={!canCash} onYes={() => buy(v.id, false)}><span>Buy</span> · <span data-no-translate>{dollars(price)}</span></Sure>
      <Sure className="phone-btn ghost" cant={!canPlan} onYes={() => buy(v.id, true)}><span data-no-translate>{`${money(plan.each)} × ${plan.n}`}</span></Sure>
    </div>
    <p className="phone-note">Pay in full, or finance it: a fixed payment every 30 days from your bank until it's paid off (the first one today).</p>
    {kind === "bike" && <p className="phone-note">Your other motorcycles stay yours, each with its own key.</p>}
  </>;
}
