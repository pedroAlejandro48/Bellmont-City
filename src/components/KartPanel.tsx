// The Go Karts Club's two cabins (state.kartPanel): the ticket office — a ticket to watch ($3, free for members), the
// weekly membership (an invite code from a coworker takes 25% off its first week, once), buying your own kart and
// booking races (members: the next three days, with the spots left; booked races go in the Calendar app) — and the
// paint shop: a new colour and number for your kart standing in the paint bay ($12).
import { useEffect, useState } from "react";
import { Bot, Check, ChevronDown, Globe, Lock, UserPlus, Users, X } from "lucide-react";
import { Avatar } from "./Avatar";
import { useFriends } from "./Friends";
import { LiveName } from "@/platform/liveNames";
import { sendRaceInvite } from "@/platform/chat";
import { cleanCode, newRaceCode, type RaceInvite } from "@/lib/raceInvite";
import { Sure } from "./Sure";
import { timeInfo, formatClock } from "@/game/config";
import { money } from "@/game/food";
import type { GameState } from "@/game/state";
import { KART_PRICES, RACE_HOURS, RACE_NAMES } from "@/game/karting";
import { KART_COLORS } from "@/game/helmet";
import { DRESS_RULES, dressMessage } from "@/game/kartRules";
import { MEMBER_DAYS, SLOTS, upcomingRaces } from "@/game/kartRace";
import { bookedByOthers, buyKart, npcBookedByOthers, rentCode, rentedBy, joinClub, kartInPaintBay, paintKart, setKartRenew, toggleBooking } from "@/game/kartRuntime";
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
 * two people), then for a rented one Public (the globe: anyone in the room may join) or Private (the lock: a
 * 4-character code; only those with it can join). In a room the others see it rented, by whom, public or private,
 * and Join (a private one asks for the code). Booked, Invite drops your friends: each gets a chat message with the
 * race and Join. Non-members confirm the price. */
function RaceRow({ state, r, member, refresh }: { state: GameState; r: { id: string; day: number; slot: number; hour: number }; member: boolean; refresh: () => void }) {
  const [pick, setPick] = useState<null | "how" | "who">(null), [mode, setMode] = useState<"npc" | "pub" | "priv" | null>(null);
  const [inviting, setInviting] = useState(false), [entering, setEntering] = useState(false), [typed, setTyped] = useState(""), [wrong, setWrong] = useState(false);
  const k = state.life.kart, b = k.booked.find((x) => x.id === r.id), others = bookedByOthers(state, r.id), left = SLOTS - others - (b ? 1 : 0);
  const full = !b && left <= 0, renter = rentedBy(state, r.id), npcTaken = npcBookedByOthers(state, r.id), theirCode = renter ? rentCode(state, r.id) : null;
  const can = affords(state, KART_PRICES.race);
  const close = () => { setPick(null); setMode(null); };
  const book = (m: "npc" | "pub" | "priv") => {
    if (!member && !can) return;
    if (toggleBooking(state, r.id, r.day, r.hour, !member, m !== "npc", m === "priv" ? newRaceCode() : undefined)) { close(); refresh(); }
  };
  const choose = (m: "npc" | "pub" | "priv") => { if (member) book(m); else setMode(m); };
  // Joining someone's rented race (a private one only with its code).
  const join = () => {
    if (theirCode && cleanCode(typed) !== theirCode) { setWrong(true); return; }
    if (!member && !can) return;
    if (toggleBooking(state, r.id, r.day, r.hour, !member, true, theirCode ?? undefined)) { setEntering(false); setTyped(""); refresh(); }
  };
  const tag = b ? (b.rent ? <span className="kart-tag rent">{b.code ? <><Lock size={12} /> <span>Private</span> · <span>Code</span> <b className="kart-code" data-no-translate>{b.code}</b></> : <><Globe size={12} /> <span>Public</span> · <span>Track rented</span></>}</span>
    : <span className="kart-tag npc"><Bot size={12} /> <span>With the club's racers</span></span>)
    : renter ? <span className="kart-tag rent">{theirCode ? <Lock size={12} /> : <Globe size={12} />} <span>Rented by</span> <b data-no-translate>{renter}</b></span> : null;
  const joinBtn = (onClick: () => void, disabled: boolean) => member ? <button type="button" className="phone-btn" disabled={disabled} onClick={onClick}>Join</button>
    : <Sure disabled={disabled} cant={!can} onYes={onClick}><span>Join</span> · <span data-no-translate>{money(KART_PRICES.race)}</span></Sure>;
  const canInvite = !!state.account && !!state.roomCode;
  return <div className={`kart-race picker ${b ? "on" : ""} ${pick ? "picking" : ""}`}>
    <span><b>{`Day ${r.day}`}</b> <span>{RACE_NAMES[r.slot]}</span> · <span data-no-translate>{formatClock(r.hour)}</span></span>
    <small>{full ? "Full" : `${left} of ${SLOTS} spots left`}</small>
    {tag}
    {b ? <>
      <span className="kart-race-acts">
        {canInvite && <button type="button" className={`phone-btn ghost kart-invite ${inviting ? "on" : ""}`} onClick={() => setInviting((v) => !v)}><UserPlus size={14} /> <span>Invite</span> <ChevronDown size={14} className="kart-chev" /></button>}
        <Sure danger onYes={() => { toggleBooking(state, r.id, r.day, r.hour); setInviting(false); refresh(); }}>Cancel</Sure>
      </span>
      {canInvite && <div className={`kart-pick ${inviting ? "open" : ""}`} aria-hidden={!inviting}>
        <div className="kart-pick-in">{inviting && <InviteList state={state} inv={{ room: state.roomCode!, id: r.id, ...(b.code ? { code: b.code } : {}) }} />}</div>
      </div>}
    </>
      : renter ? <span className="kart-join">
        <span className="kart-join-kind" title={theirCode ? "Private" : "Public"}>{theirCode ? <Lock size={16} /> : <Globe size={16} />}</span>
        {theirCode && entering ? <>
          <input className={`kart-code-box ${wrong ? "wrong" : ""}`} value={typed} placeholder="Code" maxLength={4} autoFocus autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            onChange={(e) => { setTyped(cleanCode(e.target.value)); setWrong(false); }} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && typed.length === 4) join(); }} />
          {joinBtn(join, full || typed.length !== 4)}
        </> : joinBtn(theirCode ? () => setEntering(true) : join, full)}
        {wrong && <small className="kart-wrong">Wrong code</small>}
      </span>
      : <>
        {/* (Book stays in place, fading out while the choices are open, so nothing jumps.) */}
        <button type="button" className={`phone-btn kart-book ${pick ? "away" : ""} ${!member && !can ? "cant" : ""}`} disabled={!!pick || full || (!member && !can)} tabIndex={pick ? -1 : 0} onClick={() => setPick("how")}>{member ? "Book" : <><span>Book</span> · <span data-no-translate>{money(KART_PRICES.race)}</span></>}</button>
        <button type="button" className={`kart-mode-back x-red ${pick ? "shown" : ""}`} aria-label="Back" tabIndex={pick ? 0 : -1} onClick={close}><X size={14} /></button>
        {/* The choices slide open under the race and fold away again. */}
        <div className={`kart-pick ${pick ? "open" : ""}`} aria-hidden={!pick}>
          <div className="kart-pick-in">
            {mode ? <span className="phone-sure sure-ask kart-pick-sure"><span>Are you sure?</span>
              <span className="sure-row"><button type="button" className="phone-btn ghost" onClick={() => setMode(null)}>No</button>
                <button type="button" className="phone-btn" onClick={() => book(mode)}>Yes</button></span></span>
              : pick === "who" ? <div key="who" className="kart-modes kart-modes-in" role="group" aria-label="Who can join">
                <button type="button" className="kart-mode" onClick={() => choose("pub")}><Globe size={26} strokeWidth={1.8} /><span>Public</span></button>
                <button type="button" className="kart-mode" onClick={() => choose("priv")}><Lock size={26} strokeWidth={1.8} /><span>Private</span></button>
              </div>
              : <div key="how" className="kart-modes" role="group" aria-label="How to race">
                <button type="button" className="kart-mode" tabIndex={pick ? 0 : -1} onClick={() => choose("npc")}><Bot size={26} strokeWidth={1.8} /><span>Race the club's racers</span></button>
                <button type="button" className="kart-mode" tabIndex={pick ? 0 : -1} disabled={npcTaken} onClick={() => setPick("who")}><Users size={26} strokeWidth={1.8} /><span>Rent the track</span></button>
              </div>}
          </div>
        </div>
      </>}
  </div>;
}

/** Your friends, each with Invite: sends them a chat message with this race and a Join button. */
function InviteList({ state, inv }: { state: GameState; inv: RaceInvite }) {
  const data = useFriends(state.account);
  const [sent, setSent] = useState<Record<string, "sending" | "sent" | "failed">>({});
  const send = (uid: string) => {
    if (!state.account || sent[uid] === "sending" || sent[uid] === "sent") return;
    setSent((v) => ({ ...v, [uid]: "sending" }));
    sendRaceInvite(state.account, uid, inv).then(() => setSent((v) => ({ ...v, [uid]: "sent" })), () => setSent((v) => ({ ...v, [uid]: "failed" })));
  };
  if (!data.friends.length) return <p className="phone-note kart-invite-none">{data.ready ? "No friends yet." : "Loading…"}</p>;
  return <ul className="kart-invite-list">
    {data.friends.map((f) => <li key={f.uid}>
      <Avatar uid={f.uid} photo={f.photo} name={f.name} size={26} />
      <b data-no-translate><LiveName uid={f.uid} fallback={f.name} /></b>
      {sent[f.uid] === "sent" ? <span className="kart-invited"><Check size={13} /> <span>Invited</span></span>
        : <button type="button" className="phone-btn" disabled={sent[f.uid] === "sending"} onClick={() => send(f.uid)}>{sent[f.uid] === "failed" ? "Try again" : "Invite"}</button>}
    </li>)}
  </ul>;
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
