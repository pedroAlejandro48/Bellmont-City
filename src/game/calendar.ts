// The phone's calendar (pure): every event on a day — your own, the shifts of jobs you've been hired for (once the
// manager's message has been read: every one on the days the calendar shows), and the bills that fall due (charged at 6 AM).
import { FINE_DAYS, GYM_PRICE, HEALTH_PLAN, type Life } from "./life";
import { PATTERN_NAME, WORKPLACE, nextShifts, type CalEvent } from "./work";
import { KART_PRICES, RACE_HOURS, RACE_NAMES } from "./karting";
import { CIRCUIT, CIRCUIT_PRICES } from "./circuit";

export type DayEvent = { id: string; kind: "mine" | "shift" | "bill" | "race"; start: number; end?: number; title: string; info?: string; /** A race you've booked. */ booked?: boolean };
/** How many of each job's coming shifts are looked through: more than the calendar's 21 days can hold (one at most a
 * day), so every day shown has its shifts. */
export const SHIFTS_SHOWN = 40;
const money = (n: number) => `$${n.toFixed(2)}`;

export function eventsOn(life: Life, day: number, now: number): DayEvent[] {
  const out: DayEvent[] = [];
  // Booked races used to be added as your own events: they're shown as races now.
  const raceEvs = new Set(life.kart.booked.map((b) => b.ev));
  for (const e of life.events) if (e.day === day && !raceEvs.has(e.id)) out.push({ id: e.id, kind: "mine", start: e.start, ...(e.end !== undefined ? { end: e.end } : {}), title: e.title });
  for (const j of life.work) {
    if (!j.hired || !j.read) continue;
    for (const s of nextShifts(j, now, SHIFTS_SHOWN)) if (s.day === day)
      out.push({ id: `shift-${j.place}-${day}`, kind: "shift", start: s.start, end: s.end, title: `Shift at ${WORKPLACE[j.place].name}`, info: `${money(WORKPLACE[j.place].wage * j.hours)} pay · ${PATTERN_NAME[j.pattern]}` });
  }
  // The Go Karts Club's three races of the day, at their start times; the ones you've booked say so.
  RACE_HOURS.forEach((h, s) => {
    const b = life.kart.booked.find((x) => x.id === `${day}:${s}`), booked = !!b;
    out.push({ id: `race-${day}-${s}`, kind: "race", start: h, title: `Go-kart race · ${RACE_NAMES[s]}`, info: b?.rent ? "Track rented (players only) · be at the Go Karts Club before it starts" : booked ? "Booked · be at the Go Karts Club before it starts" : "Book at the Go Karts Club's ticket cabin" , ...(booked ? { booked: true } : {}) });
  });
  // The racing circuit's afternoon race.
  {
    const booked = life.circuit.booked.some((b) => b.day === day);
    out.push({ id: `circuit-${day}`, kind: "race", start: CIRCUIT.raceHour, title: "Ridgeway Grand Prix", info: booked ? "Booked · be at the Ridgeway circuit before it starts" : "Book at the Ridgeway circuit's ticket cabin", ...(booked ? { booked: true } : {}) });
  }
  const bill = (id: string, title: string, info: string) => out.push({ id, kind: "bill", start: 6, title, info });
  if (life.home?.nextRent === day) bill("rent", "Rent due", `${money(life.home.weekly)} from your bank · floor ${life.home.floor}`);
  if (life.insured && life.healthDue === day) bill("health", "Health plan due", `${money(HEALTH_PLAN)} from your bank`);
  if (life.gymDue === day) bill("gym", "Gym membership due", `${money(GYM_PRICE)} from your bank`);
  life.cars.forEach((c, i) => { if (c.loan?.due === day) bill(`car${i}`, `${c.loan.name} due`, `${money(c.loan.each)} · ${c.loan.left} payment${c.loan.left === 1 ? "" : "s"} left`); });
  if (life.bikeLoan?.due === day) bill("bike", `${life.bikeLoan.name} due`, `${money(life.bikeLoan.each)} · ${life.bikeLoan.left} left`);
  if (life.circuit.renew && life.circuit.member + 1 === day) bill("circuit", "Ridgeway Racing Club membership renews", `${money(CIRCUIT_PRICES.membership)} from your bank`);
  if (life.kart.renew && life.kart.member + 1 === day) bill("kart", "Go Karts Club membership renews", `${money(KART_PRICES.membership)} from your bank`);
  const fines = life.fines.filter((f) => f.day + FINE_DAYS === day);
  if (fines.length) bill("fines", "Tickets go on the loan", `${money(fines.reduce((a, f) => a + f.amount, 0))} unpaid · +25% if not paid by then`);
  return out.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
}
/** Whether a day has anything on it (for the dots under the day strip). */
export const busyDay = (life: Life, day: number, now: number) => eventsOn(life, day, now).some((e) => e.kind !== "race" || e.booked);

export function addEvent(life: Life, e: Omit<CalEvent, "id">) {
  life.events.push({ ...e, id: `e${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}` });
}
export const removeEvent = (life: Life, id: string) => { life.events = life.events.filter((e) => e.id !== id); };
