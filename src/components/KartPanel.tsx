// The Go Karts Club's two cabins (state.kartPanel): the ticket office — a ticket to watch ($3, free for members), the
// weekly membership (an invite code from a coworker takes 25% off its first week, once), buying your own kart and
// booking races (members: the next three days, with the spots left; booked races go in the Calendar app) — and the
// paint shop: a new colour and number for your kart standing in the paint bay ($12).
import { useEffect, useState } from "react";
import { Bot, Check, Users, X } from "lucide-react";
import { Sure } from "./Sure";
import { timeInfo, formatClock } from "@/game/config";
import { money } from "@/game/food";
import type { GameState } from "@/game/state";
import { KART_PRICES, RACE_HOURS, RACE_NAMES } from "@/game/karting";
import { KART_COLORS } from "@/game/helmet";
import { DRESS_RULES, dressMessage } from "@/game/kartRules";
import { MEMBER_DAYS, SLOTS, upcomingRaces } from "@/game/kartRace";
import { bookedByOthers, buyKart, npcBookedByOthers, rentedBy, joinClub, kartInPaintBay, paintKart, setKartRenew, toggleBooking } from "@/game/kartRuntime";
import type { ReactNode } from "react";
import { pay } from "@/components/ShopPanel";
import { financePlan } from "@/game/vehicles/carModel";

const day = (s: GameState) => timeInfo(s.elapsed).day;
/** The invite-code discount on a membership's first week. */
export const CODE_OFF = 0.25;

export function KartPanel({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  const refresh = () => tick((n) => n + 1);
  useEffect(() => { const id = window.setInterval(refresh, 300); return () => window.clearInterval(id); }, []);
  const kind = state.kartPanel;
  if (!kind) return null;
  const close = () => { state.kartPanel = null; refresh(); };
  return <div className="shop-panel open kart-panel" role="dialog" aria-label={kind === "tickets" ? "Tickets" : "Kart paint shop"}>
    <div className="shop-head" style={{ background: kind === "tickets" ? "#c0392b" : "#2b6cb0" }}>
      <div><b>{kind === "tickets" ? "Go Karts Club · Tickets" : "Go Karts Club · Paint shop"}</b><small>{kind === "tickets" ? "Watch, join, race" : "Make your kart yours"}</small></div>
      <button type="button" className="x-red" aria-label="Close" onClick={close}><X size={18} /></button>
    </div>
    <div className="shop-wallet"><span>Cash <b>{money(state.cash)}</b></span><span>Bank <b>{money(state.life.bank)}</b></span></div>
    <div className="phone-body shop-body">
      {kind === "tickets" ? <Tickets state={state} refresh={refresh} /> : <Paint state={state} refresh={refresh} />}
    </div>
  </div>;
}

/** Whether cash and bank together cover `amount`. */
const affords = (s: GameState, amount: number) => s.cash + s.life.bank >= amount - 1e-9;
/** A button that asks first: "Are you sure?" with No / Yes in its place. `cant` (can't afford it): grey, 50%, disabled. */

function Tickets({ state, refresh }: { state: GameState; refresh: () => void }) {
  const k = state.life.kart, d = day(state), member = k.member >= d;
  const firstWeek = k.member === 0;
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const price = KART_PRICES.membership * (applied ? 1 - CODE_OFF : 1);
  const tryCode = () => {
    const c = code.trim().toUpperCase();
    if (!c) return;
    if (!firstWeek) { setNote("Invite codes only work on your first membership week."); return; }
    if (!(state.life.kartCodes ?? []).includes(c)) { setNote("That code isn't valid, or it's already been used."); setApplied(null); return; }
    setApplied(c); setNote(null);
  };
  const join = () => {
    if (!pay(state, price, firstWeek ? "Go Karts Club membership (first week)" : "Go Karts Club membership")) return;
    joinClub(state, applied);
    setApplied(null); setCode(""); refresh();
  };
  const ticket = () => {
    if (!pay(state, KART_PRICES.ticket, "Go Karts Club ticket")) return;
    k.ticket = d; refresh();
  };
  const races = upcomingRaces(state.elapsed, 3), plan = financePlan(KART_PRICES.kart);
  return <>
    <p className="phone-label">Watch a race</p>
    {member ? <p className="phone-note">Members watch for free. Go on up to the grandstand.</p>
      : k.ticket === d ? <p className="phone-note"><Check size={14} /> You have today's ticket. Enjoy the races!</p>
        : <Sure cant={!affords(state, KART_PRICES.ticket)} onYes={ticket}><span>Ticket for today</span> · <span data-no-translate>{money(KART_PRICES.ticket)}</span></Sure>}

    <p className="phone-label">Membership</p>
    {member && <p className="phone-note"><Check size={14} /> <span>{`Member until the end of Day ${k.member}`}</span></p>}
    {member && (k.renew
      ? <><p className="phone-note">{`Renews by itself on Day ${k.member + 1}: ${money(KART_PRICES.membership)} from your bank every week, like rent.`}</p>
        <Sure danger onYes={() => { setKartRenew(state, false); refresh(); }}>Cancel membership</Sure></>
      : <><p className="phone-note">{`Cancelled: your membership ends after Day ${k.member}.`}</p>
        <button type="button" className="phone-btn" onClick={() => { setKartRenew(state, true); refresh(); }}>Keep it renewing</button></>)}
    <ul className="kart-perks">
      <li>Race in any of the three daily races</li>
      <li>Watch from the grandstand for free</li>
      <li>A parking spot for your own kart</li>
      <li><span data-no-translate>{`${money(KART_PRICES.membership)}`}</span> <span>a week ({MEMBER_DAYS} days)</span></li>
    </ul>
    {!member && firstWeek && <div className="kart-code">
      <label htmlFor="kart-code">Invitation code</label>
      <div>
        <input id="kart-code" value={code} maxLength={4} autoCapitalize="characters" autoComplete="off" spellCheck={false}
          onChange={(e) => { setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "")); setNote(null); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") tryCode(); }} />
        <button type="button" className="phone-btn" disabled={code.length !== 4} onClick={tryCode}>Apply</button>
      </div>
      {applied && <small className="kart-ok"><Check size={13} /> <span>Code applied: 25% off your first week</span></small>}
      {note && <small className="kart-bad">{note}</small>}
    </div>}
    {!member && <>
      <div className="kart-sum">
        <span>{firstWeek ? "First week" : "One week"}</span>
        {applied && <s data-no-translate>{money(KART_PRICES.membership)}</s>}
        <b data-no-translate>{money(price)}</b>
      </div>
      <Sure cant={!affords(state, price)} onYes={join}>Become a member</Sure>
      <p className="phone-note">It renews by itself every week from your bank, like rent, until you cancel it.</p>
    </>}

    {member && <>
      <p className="phone-label">Your own kart</p>
      {k.own ? <p className="phone-note">{`Your kart (#${k.own.num}) is in the kart parking, bay ${k.own.bay + 1}. Paint it at the paint shop.`}</p>
        : <>
          <p className="phone-note">Your own kart, kept in the club's parking. Drive it on the track or out into the city, and race in it.</p>
          <Sure cant={!affords(state, KART_PRICES.kart)} onYes={() => { if (buyKart(state)) refresh(); }}><span>Buy a kart</span> · <span data-no-translate>{money(KART_PRICES.kart)}</span></Sure>
          <Sure cant={!affords(state, plan.each)} onYes={() => { if (buyKart(state, true)) refresh(); }}><span>Finance it</span> · <span data-no-translate>{`${money(plan.each)} × ${plan.n}`}</span></Sure>
          <p className="phone-note">{`Financed like the dealership's cars: ${money(plan.each)} today, then ${money(plan.each)} every 30 days from your bank (${plan.n} payments in all). It shows in the Bills app.`}</p>
        </>}
    </>}

    <p className="phone-label">Book a race</p>
    <p className="phone-note">Three laps, up to nine karts. Be inside the club before it starts.</p>
    <p className="phone-note">Race the club's regulars for prizes, or rent the track: only players race (alone, or with the friends who join).</p>
    {member ? <p className="phone-note kart-check"><Check size={14} /> <span>Members book races for free.</span></p>
      : <p className="phone-note">{`Not a member? Book just one race for ${money(KART_PRICES.race)} (given back if you cancel it).`}</p>}
    <div className="kart-races">
      {races.map((r) => <RaceRow key={r.id} state={state} r={r} member={member} refresh={refresh} />)}
    </div>

    <p className="phone-label">What to wear to race</p>
    <ul className="kart-perks rules">{DRESS_RULES.map((t) => <li key={t}>{t}</li>)}</ul>
    {(() => { const m = dressMessage(state.life.wearing, false); return m ? <p className="phone-note kart-bad">{m}</p> : null; })()}
    <p className="phone-note">{`Races every day at ${RACE_HOURS.map((h) => formatClock(h)).join(", ")}. Prizes: $80, $60 and $40 for the podium.`}</p>
  </>;
}

/** One race to book. Book asks how: with the club's racers (the robot) or renting the track for players only (the
 * two people) — in a room, the others then see it rented, by whom, and can Join. Non-members confirm the price. */
function RaceRow({ state, r, member, refresh }: { state: GameState; r: { id: string; day: number; slot: number; hour: number }; member: boolean; refresh: () => void }) {
  const [pick, setPick] = useState(false), [mode, setMode] = useState<"npc" | "rent" | null>(null);
  const k = state.life.kart, b = k.booked.find((x) => x.id === r.id), others = bookedByOthers(state, r.id), left = SLOTS - others - (b ? 1 : 0);
  const full = !b && left <= 0, renter = rentedBy(state, r.id), npcTaken = npcBookedByOthers(state, r.id);
  const can = affords(state, KART_PRICES.race);
  const book = (rent: boolean) => {
    if (!member && !can) return;
    if (toggleBooking(state, r.id, r.day, r.hour, !member, rent)) { setPick(false); setMode(null); refresh(); }
  };
  const choose = (m: "npc" | "rent") => { if (member) book(m === "rent"); else setMode(m); };
  const tag = b ? (b.rent ? <span className="kart-tag rent"><Users size={12} /> <span>Track rented</span></span> : <span className="kart-tag npc"><Bot size={12} /> <span>With the club's racers</span></span>)
    : renter ? <span className="kart-tag rent"><Users size={12} /> <span>Rented by</span> <b data-no-translate>{renter}</b></span> : null;
  return <div className={`kart-race picker ${b ? "on" : ""} ${pick ? "picking" : ""}`}>
    <span><b>{`Day ${r.day}`}</b> <span>{RACE_NAMES[r.slot]}</span> · <span data-no-translate>{formatClock(r.hour)}</span></span>
    <small>{full ? "Full" : `${left} of ${SLOTS} spots left`}</small>
    {tag}
    {b ? <Sure danger onYes={() => { toggleBooking(state, r.id, r.day, r.hour); refresh(); }}>Cancel</Sure>
      : renter ? (member ? <button type="button" className="phone-btn" disabled={full} onClick={() => book(true)}>Join</button>
        : <Sure disabled={full} cant={!can} onYes={() => book(true)}><span>Join</span> · <span data-no-translate>{money(KART_PRICES.race)}</span></Sure>)
      : <>
        {/* (Book stays in place, fading out while the choices are open, so nothing jumps.) */}
        <button type="button" className={`phone-btn kart-book ${pick ? "away" : ""} ${!member && !can ? "cant" : ""}`} disabled={pick || full || (!member && !can)} tabIndex={pick ? -1 : 0} onClick={() => setPick(true)}>{member ? "Book" : <><span>Book</span> · <span data-no-translate>{money(KART_PRICES.race)}</span></>}</button>
        <button type="button" className={`kart-mode-back x-red ${pick ? "shown" : ""}`} aria-label="Back" tabIndex={pick ? 0 : -1} onClick={() => { setPick(false); setMode(null); }}><X size={14} /></button>
        {/* The two choices slide open under the race and fold away again. */}
        <div className={`kart-pick ${pick ? "open" : ""}`} aria-hidden={!pick}>
          <div className="kart-pick-in">
            {mode ? <span className="phone-sure sure-ask kart-pick-sure"><span>Are you sure?</span>
              <span className="sure-row"><button type="button" className="phone-btn ghost" onClick={() => setMode(null)}>No</button>
                <button type="button" className="phone-btn" onClick={() => book(mode === "rent")}>Yes</button></span></span>
              : <div className="kart-modes" role="group" aria-label="How to race">
                <button type="button" className="kart-mode" tabIndex={pick ? 0 : -1} onClick={() => choose("npc")}><Bot size={26} strokeWidth={1.8} /><span>Race the club's racers</span></button>
                <button type="button" className="kart-mode" tabIndex={pick ? 0 : -1} disabled={npcTaken} onClick={() => choose("rent")}><Users size={26} strokeWidth={1.8} /><span>Rent the track</span></button>
              </div>}
          </div>
        </div>
      </>}
  </div>;
}

function Paint({ state, refresh }: { state: GameState; refresh: () => void }) {
  const own = state.life.kart.own;
  const [color, setColor] = useState<number | null>(null);
  const [num, setNum] = useState("");
  if (!own) return <p className="phone-note">You don't have a kart yet. Members can buy one at the ticket cabin.</p>;
  const here = kartInPaintBay(state);
  const c = color ?? own.color, n = num === "" ? own.num : Math.max(0, Math.min(99, Number(num)));
  const changed = c !== own.color || n !== own.num;
  const done = () => {
    if (!changed || !here) return;
    if (!pay(state, KART_PRICES.paint, "Kart paint job")) return;
    paintKart(state, c, n);
    setColor(null); setNum(""); refresh();
  };
  return <>
    {!here && <p className="phone-note kart-bad">Drive your kart into the paint bay under the canopy first.</p>}
    <p className="phone-label">Colour</p>
    <div className="swatches">{KART_COLORS.map((h, i) => <button key={h} type="button" className={`swatch ${c === i ? "on" : ""}`} style={{ background: h }} aria-label={`Colour ${i + 1}`} onClick={() => setColor(i === own.color ? null : i)} />)}</div>
    <p className="phone-label">Number</p>
    <input className="kart-num" inputMode="numeric" value={num === "" ? String(own.num) : num} maxLength={2}
      onChange={(e) => setNum(e.target.value.replace(/\D/g, "").slice(0, 2))} onKeyDown={(e) => e.stopPropagation()} />
    <Sure disabled={!changed || !here} cant={!affords(state, KART_PRICES.paint)} onYes={done}><span>Done</span> · <span data-no-translate>{money(KART_PRICES.paint)}</span></Sure>
    <p className="phone-note">Pick a colour and a number, then tap Done to paint your kart. Your helmet matches it in races.</p>
  </>;
}
