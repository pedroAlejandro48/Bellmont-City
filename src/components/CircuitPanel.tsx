// The racing circuit's two cabins (state.circuitPanel): the ticket cabin — a grandstand ticket for today, the weekly
// membership (renewing from the bank), one race without a membership, booking the daily Grand Prix — and the paint
// shop: a new colour for your car standing under its canopy.
import { useEffect, useState } from "react";
import { Check, X } from "lucide-react";
import { Sure } from "./Sure";
import { timeInfo, formatClock } from "@/game/config";
import { money } from "@/game/food";
import type { GameState } from "@/game/state";
import { CIRCUIT, CIRCUIT_PRICES, CIRCUIT_PRIZES, LAPS } from "@/game/circuit";
import { MEMBER_DAYS } from "@/game/circuitRace";
import { bookableDays, buyTicket, carInPaintBay, isMember, joinCircuit, paintCar, setCircuitRenew, toggleCircuitBooking } from "@/game/circuitRuntime";
import { carSpec } from "@/game/vehicles/carModel";

const day = (s: GameState) => timeInfo(s.elapsed).day;
const affords = (s: GameState, amount: number) => s.cash + s.life.bank >= amount - 1e-9;
/** The paint shop's colours. */
export const CAR_PAINTS = ["#d11f2f", "#ff7a00", "#f2b705", "#18a058", "#00a6c8", "#1f5fff", "#2f2f8f", "#8a2be2", "#ff4fa0", "#f4f4f4", "#9aa0a8", "#111317"];

export function CircuitPanel({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  const refresh = () => tick((n) => n + 1);
  useEffect(() => { const id = window.setInterval(refresh, 300); return () => window.clearInterval(id); }, []);
  const kind = state.circuitPanel;
  if (!kind) return null;
  const close = () => { state.circuitPanel = null; refresh(); };
  return <div className="shop-panel open kart-panel" role="dialog" aria-label={kind === "tickets" ? "Tickets" : "Paint shop"}>
    <div className="shop-head" style={{ background: kind === "tickets" ? "#b3122a" : "#1f56b8" }}>
      <div><b data-no-translate>{CIRCUIT.name}</b><small>{kind === "tickets" ? "Tickets, races and membership" : "Paint shop"}</small></div>
      <button type="button" className="x-red" aria-label="Close" onClick={close}><X size={18} /></button>
    </div>
    <div className="shop-wallet"><span>Cash <b>{money(state.cash)}</b></span><span>Bank <b>{money(state.life.bank)}</b></span></div>
    <div className="phone-body shop-body">
      {kind === "tickets" ? <Tickets state={state} refresh={refresh} /> : <Paint state={state} refresh={refresh} />}
    </div>
  </div>;
}

function Tickets({ state, refresh }: { state: GameState; refresh: () => void }) {
  const c = state.life.circuit, d = day(state), member = isMember(state);
  const days = bookableDays(state, 4);
  return <>
    <p className="phone-label">Watch from the grandstands</p>
    {member ? <p className="phone-note">Members watch for free. Pick any seat.</p>
      : c.ticket === d ? <p className="phone-note"><Check size={14} /> You have today's ticket. Enjoy the race!</p>
        : <Sure cant={!affords(state, CIRCUIT_PRICES.ticket)} onYes={() => { if (buyTicket(state)) refresh(); }}><span>Ticket for today</span> · <span data-no-translate>{money(CIRCUIT_PRICES.ticket)}</span></Sure>}

    <p className="phone-label">Membership</p>
    {member && <p className="phone-note"><Check size={14} /> <span>{`Member until the end of Day ${c.member}`}</span></p>}
    {member && (c.renew
      ? <><p className="phone-note">{`Renews by itself on Day ${c.member + 1}: ${money(CIRCUIT_PRICES.membership)} from your bank every week, like rent.`}</p>
        <Sure danger onYes={() => { setCircuitRenew(state, false); refresh(); }}>Cancel membership</Sure></>
      : <><p className="phone-note">{`Cancelled: your membership ends after Day ${c.member}.`}</p>
        <button type="button" className="phone-btn" onClick={() => { setCircuitRenew(state, true); refresh(); }}>Keep it renewing</button></>)}
    <ul className="kart-perks">
      <li>Race in the Grand Prix every day for free</li>
      <li>Watch from the grandstands for free</li>
      <li><span data-no-translate>{money(CIRCUIT_PRICES.membership)}</span> <span>a week ({MEMBER_DAYS} days)</span></li>
    </ul>
    {!member && <><Sure cant={!affords(state, CIRCUIT_PRICES.membership)} onYes={() => { if (joinCircuit(state)) refresh(); }}><span>Become a member</span> · <span data-no-translate>{money(CIRCUIT_PRICES.membership)}</span></Sure>
      <p className="phone-note">It renews by itself every week from your bank, like rent, until you cancel it.</p></>}

    <p className="phone-label">The Grand Prix</p>
    <p className="phone-note">{`Every day at ${formatClock(CIRCUIT.raceHour)}: 24 cars, ${LAPS} laps. Bring your own car and be at the circuit before it starts. You start from the back row.`}</p>
    <p className="phone-note">{`Prizes: 1st ${money(CIRCUIT_PRIZES[0])}, 2nd ${money(CIRCUIT_PRIZES[1])}, 3rd ${money(CIRCUIT_PRIZES[2])}, 4th to 10th ${money(CIRCUIT_PRIZES[3])}.`}</p>
    {member ? <p className="phone-note kart-check"><Check size={14} /> <span>Members book races for free.</span></p>
      : <p className="phone-note">{`Not a member? Book one race for ${money(CIRCUIT_PRICES.race)} (given back if you cancel it).`}</p>}
    <div className="kart-races">
      {days.map((rd) => {
        const booked = c.booked.some((b) => b.day === rd), free = c.member >= rd;
        return <div key={rd} className={`kart-race ${booked ? "on" : ""}`}>
          <span><b>{rd === d ? "Today" : `Day ${rd}`}</b> · <span data-no-translate>{formatClock(CIRCUIT.raceHour)}</span>{booked && <> · <Check size={13} /> <span>Booked</span></>}</span>
          <span className="circ-race-acts">{booked ? <Sure danger onYes={() => { toggleCircuitBooking(state, rd); refresh(); }}>Cancel</Sure>
            : <Sure cant={!free && !affords(state, CIRCUIT_PRICES.race)} onYes={() => { if (toggleCircuitBooking(state, rd)) refresh(); }}>{free ? "Book" : <><span>Book</span> · <span data-no-translate>{money(CIRCUIT_PRICES.race)}</span></>}</Sure>}</span>
        </div>;
      })}
    </div>
    {c.races > 0 && <p className="phone-note">{`Your record: ${c.races} races, ${c.wins} wins, ${c.podiums} podiums, ${money(c.prize)} won.`}</p>}
  </>;
}

function Paint({ state, refresh }: { state: GameState; refresh: () => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const i = carInPaintBay(state);
  if (i < 0) return <p className="phone-note kart-bad">Drive your car into the paint bay under the canopy first.</p>;
  const model = state.life.cars[i]!.model, now = carSpec(model).color, base = carSpec(model.split("@")[0]!).color;
  const want = pick ?? now;
  const done = () => { if (want === now) return; if (paintCar(state, i, want === base ? null : want)) { setPick(null); refresh(); } };
  return <>
    <p className="phone-note" data-no-translate>{carSpec(model).name}</p>
    <p className="phone-label">Colour</p>
    <div className="swatches">{[base, ...CAR_PAINTS.filter((h) => h !== base)].map((h) => <button key={h} type="button" className={`swatch ${want === h ? "on" : ""}`} style={{ background: h }} aria-label="Colour" onClick={() => setPick(h)} />)}</div>
    <Sure disabled={want === now} cant={!affords(state, CIRCUIT_PRICES.paint)} onYes={done}><span>Done</span> · <span data-no-translate>{money(CIRCUIT_PRICES.paint)}</span></Sure>
    <p className="phone-note">Tap a colour to pick it, then Done to paint your car. The first colour is its own.</p>
  </>;
}
