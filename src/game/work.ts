// Jobs at the places with a front desk (pure): who hires, what they pay, the schedules on offer, when shifts fall,
// the hiring manager's message, and the calendar's events. Game time: day N runs from 6 AM to the next 6 AM, one
// in-game hour is CYCLE / 24 seconds of `elapsed`.
import { CYCLE, RESTAURANTS, VENUE_HOURS, clockHour, type RestaurantKind } from "./config";

export const HOUR_S = CYCLE / 24;
export type WorkPlace = RestaurantKind | "grocery";
export const WORK_PLACES: WorkPlace[] = ["cafe", "pizza", "fine", "burger", "grocery"];

/** Each workplace's pay (dollars an in-game hour) and its hiring manager (the same in every world, for good). */
export const WORKPLACE: Record<WorkPlace, { name: string; wage: number; role: string; manager: { first: string; last: string; female: boolean } }> = {
  cafe: { name: RESTAURANTS.cafe.name, wage: 50, role: "Cashier", manager: { first: "Clara", last: "Mendes", female: true } },
  pizza: { name: RESTAURANTS.pizza.name, wage: 50, role: "Cashier", manager: { first: "Marco", last: "Bellini", female: false } },
  fine: { name: RESTAURANTS.fine.name, wage: 50, role: "Cashier", manager: { first: "Kenji", last: "Watanabe", female: false } },
  burger: { name: RESTAURANTS.burger.name, wage: 50, role: "Cashier", manager: { first: "Dana", last: "Brooks", female: true } },
  grocery: { name: "Fresh Market", wage: 55, role: "Checkout clerk", manager: { first: "Samuel", last: "Okafor", female: false } },
};
export const managerName = (p: WorkPlace) => `${WORKPLACE[p].manager.first} ${WORKPLACE[p].manager.last}`;
/** Opening hours (24 h clock; a place open all day counts as 6 AM to midnight for shifts, so they stay in one day). */
export function workHours(p: WorkPlace): { opens: number; closes: number } {
  const h = p === "grocery" ? VENUE_HOURS.grocery! : RESTAURANTS[p];
  return { opens: Math.max(6, h.opens), closes: Math.min(24, h.closes) };
}

export type Pattern = "odd" | "even" | "third";
/** Every other day (odd or even days) or every third day; the old "daily" and "2 on, 1 off" jobs read as odd days. */
export const PATTERNS: Pattern[] = ["odd", "even", "third"];
export const PATTERN_NAME: Record<Pattern, string> = { odd: "Odd days", even: "Even days", third: "Every 3rd day" };

/** A job applied for at a desk: the schedule chosen, when (elapsed) it was sent, the day the schedule counts from,
 *  hired (the manager's message arrived) and read (the shifts then show in the calendar). */
export type WorkJob = {
  place: WorkPlace; pattern: Pattern; hours: 2 | 4; start: number; applied: number; anchor: number; hired: boolean; read: boolean; first?: number;
  /** The shift (its `from`) you clocked in for; the shift being late was last looked at and how far (1 asked, 2 warned
   *  or fired) — workTalk.ts. */
  inFor?: number; lateFor?: number; lateStage?: number;
  /** Sent while that place still won't have you back (fired less than 10 days ago): the answer will be no. */
  banned?: boolean;
};
/** A message in the phone's Messages app from a hiring manager (the hire, or about being late: workTalk.ts). */
export type Mail = { id: string; place: WorkPlace; at: number; text: string; read: boolean; kind?: "hire" | "ask" | "warn" | "fire" | "reject" | "rehire" };
/** Your own calendar event: on `day`, from `start` (hours, 0..24) to `end` if given. */
export type CalEvent = { id: string; day: number; start: number; end?: number; title: string };

/** Whether a pattern works on `day` (odd/even by the day's number, the others counted from `anchor`). */
export function worksOn(pattern: Pattern, anchor: number, day: number) {
  const k = ((day - anchor) % 3 + 3) % 3;
  switch (pattern) {
    case "odd": return day % 2 === 1;
    case "even": return day % 2 === 0;
    case "third": return k === 0;
  }
}
/** `elapsed` at `hours` o'clock on day `day` (hours 6..30: past midnight still belongs to the same day). */
export const atClock = (day: number, hours: number) => (day - 1) * CYCLE + (((hours - 6) % 24 + 24) % 24) * HOUR_S;
export const dayOf = (elapsed: number) => Math.floor(elapsed / CYCLE) + 1;

export type Shift = { place: WorkPlace; day: number; start: number; end: number; from: number; to: number };
/** The shifts of a job from `from` (elapsed) on — the one going on now included — `n` of them. Only once hired:
 *  from its first day on. */
export function nextShifts(job: WorkJob, from: number, n: number): Shift[] {
  const out: Shift[] = [];
  if (!job.hired) return out;
  for (let d = Math.max(job.first ?? job.anchor, dayOf(from) - 1); out.length < n && d < dayOf(from) + 400; d++) {
    if (!worksOn(job.pattern, job.anchor, d)) continue;
    const a = atClock(d, job.start), b = a + job.hours * HOUR_S;
    if (b <= from) continue;
    out.push({ place: job.place, day: d, start: job.start, end: job.start + job.hours, from: a, to: b });
  }
  return out;
}
/** The shift of a job going on at `now`, or starting within `early` seconds. */
export function shiftNow(job: WorkJob, now: number, early = HOUR_S / 6): Shift | null {
  const s = nextShifts(job, now, 1)[0];
  return s && now >= s.from - early && now < s.to ? s : null;
}
/** The first day worked after being hired at `hiredAt`: its shift starts at least an hour later. */
export function firstDay(job: WorkJob, hiredAt: number) {
  for (let d = dayOf(hiredAt); ; d++) if (d >= job.anchor && worksOn(job.pattern, job.anchor, d) && atClock(d, job.start) >= hiredAt + HOUR_S) return d;
}

/**
 * The start times a new job at `place` can have, for this pattern and length: whole hours inside its opening hours,
 * ending by closing time, at least an hour clear of any shift of the jobs already applied for on a day both fall on.
 */
export function freeStarts(jobs: readonly WorkJob[], place: WorkPlace, pattern: Pattern, hours: 2 | 4, anchor: number): number[] {
  const { opens, closes } = workHours(place), out: number[] = [];
  const others = jobs.filter((j) => j.place !== place);
  for (let h = opens; h + hours <= closes; h++) {
    let ok = true;
    for (const j of others) {
      // (Any shared day in the next few weeks: patterns repeat every 6 days.)
      let shared = false;
      for (let d = anchor; d < anchor + 12 && !shared; d++) shared = worksOn(pattern, anchor, d) && worksOn(j.pattern, j.anchor, d);
      if (shared && h < j.start + j.hours + 1 && j.start < h + hours + 1) { ok = false; break; }
    }
    if (ok) out.push(h);
  }
  return out;
}

const pick = <T,>(a: readonly T[], r: () => number) => a[Math.floor(r() * a.length) % a.length]!;
export const shiftTime = (start: number, hours: number) => `${clockHour(start)} – ${clockHour(start + hours)}`;
/** The hiring manager's message, put together fresh from many pieces (so no two read the same). */
export function hireMessage(job: WorkJob, r: () => number = Math.random) {
  const w = WORKPLACE[job.place], m = w.manager, day = job.first ?? job.anchor;
  const hi = pick(["Hi there!", "Hello!", "Hey, good news!", "Hi, it's " + m.first + " here.", "Good news!", "Hello, and congratulations!"], r);
  const got = pick([`I'm happy to tell you you've got the job as our new ${w.role.toLowerCase()} at ${w.name}.`, `We'd love to have you on the team at ${w.name} as our ${w.role.toLowerCase()}.`, `After looking at your application, we're glad to welcome you to ${w.name} as a ${w.role.toLowerCase()}.`, `You're hired! Welcome to ${w.name}, you'll be working with us as a ${w.role.toLowerCase()}.`], r);
  const when = pick([`Your first shift is on Day ${day}, ${shiftTime(job.start, job.hours)}.`, `We'll see you for your first shift on Day ${day}, from ${clockHour(job.start)} to ${clockHour(job.start + job.hours)}.`, `Your first shift will be Day ${day}, starting at ${clockHour(job.start)} and finishing at ${clockHour(job.start + job.hours)}.`], r);
  const sched = `After that you're on ${PATTERN_NAME[job.pattern].toLowerCase()}, ${job.hours === 2 ? "two hours" : "four hours"} a shift, $${w.wage} an hour.`;
  const tip = job.place === "grocery"
    ? pick(["Come to the register and we'll get you set up.", "Just come up to the till when it's time, we'll take it from there.", "Head to the checkout when you arrive and say hi."], r)
    : pick(["Come up to the counter when you get in and we'll get you in uniform.", "When you arrive, come to the counter and you'll take over the register.", "Just walk up to the register when it's time, we'll hand it over to you."], r);
  const bye = pick(["Please be on time!", "Don't be late!", "Looking forward to working with you.", "See you soon!", "Welcome aboard!"], r);
  return `${hi} ${got} ${when} ${sched} ${tip} ${bye}\n— ${m.first} ${m.last}, ${w.name}`;
}

export function readWork(v: unknown): WorkJob[] {
  if (!Array.isArray(v)) return [];
  const num = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  return (v as WorkJob[]).map((j) => (j && ((j.pattern as string) === "daily" || (j.pattern as string) === "twoOne") ? { ...j, pattern: "odd" as Pattern } : j))
    .filter((j) => j && WORK_PLACES.includes(j.place) && PATTERNS.includes(j.pattern) && [1, 2, 4].includes(j.hours as number) && num(j.start) && num(j.applied) && num(j.anchor))
    .map((j) => ({ place: j.place, pattern: j.pattern, hours: (j.hours === 4 ? 4 : 2) as 2 | 4, start: j.start, applied: j.applied, anchor: j.anchor, hired: !!j.hired, read: !!j.read, ...(num(j.first) ? { first: j.first } : {}),
      ...(num(j.inFor) ? { inFor: j.inFor } : {}), ...(num(j.lateFor) ? { lateFor: j.lateFor, lateStage: num(j.lateStage) ? j.lateStage : 0 } : {}), ...(j.banned ? { banned: true } : {}) }));
}
export function readMail(v: unknown): Mail[] {
  if (!Array.isArray(v)) return [];
  return (v as Mail[]).filter((m) => m && typeof m.id === "string" && WORK_PLACES.includes(m.place) && typeof m.text === "string" && typeof m.at === "number").slice(-120)
    .map((m) => ({ id: m.id, place: m.place, at: m.at, text: m.text.slice(0, 1200), read: !!m.read, ...(typeof m.kind === "string" ? { kind: m.kind } : {}) }));
}
export function readEvents(v: unknown): CalEvent[] {
  if (!Array.isArray(v)) return [];
  const num = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  return (v as CalEvent[]).filter((e) => e && typeof e.id === "string" && num(e.day) && num(e.start) && typeof e.title === "string").slice(-300)
    .map((e) => ({ id: e.id, day: e.day, start: e.start, ...(num(e.end) ? { end: e.end } : {}), title: e.title.slice(0, 80) }));
}

/** Jobs whose hire time has come (24 in-game hours after applying): hired, with the manager's message. */
export function settleWork(jobs: WorkJob[], mail: Mail[], now: number, r: () => number = Math.random, text: (j: WorkJob) => string | null = () => null): WorkJob[] {
  const got: WorkJob[] = [];
  for (const j of jobs) {
    if (j.hired || j.banned || now < j.applied + CYCLE) continue;
    j.hired = true; j.first = firstDay(j, now);
    const again = text(j);
    mail.push({ id: `hire-${j.place}-${Math.round(j.applied)}`, place: j.place, at: now, text: again ?? hireMessage(j, r), read: false, kind: again ? "rehire" : "hire" });
    got.push(j);
  }
  return got;
}

/** Pay for a shift: the wage for the minutes worked inside the scheduled time (late or overtime earns nothing). */
export function shiftPay(place: WorkPlace, from: number, to: number, clockIn: number, clockOut: number) {
  const worked = Math.max(0, Math.min(to, clockOut) - Math.max(from, clockIn));
  return Math.round(WORKPLACE[place].wage * worked / HOUR_S * 100) / 100;
}
/** A tip for an order typed in quickly (NPC customers only): whole dollars, $1–10, more the faster. None after 25 s. */
export function orderTip(seconds: number, r: () => number = Math.random) {
  if (seconds > 25) return 0;
  const base = 10 - (seconds / 25) * 9; // 10 at once … 1 at 25 s
  return Math.max(1, Math.min(10, Math.round(base - r() * 2)));
}
