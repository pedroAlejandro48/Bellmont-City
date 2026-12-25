// Life while playing: daily bills and goals, distances walked and ridden, pay for work, and what each earns in
// experience and skill, with a message on screen for each.
import { CYCLE, timeInfo } from "./config";
import { JOBS, dailyBills, settleApplications, gainSkill, gainXp, payslip, record, type JobId } from "./life";
import { HOUR_S, WORKPLACE, managerName, settleWork } from "./work";
import { chatOf, coworkerName, recOf, rehireText, rejectMail, stepWorkTalk } from "./workTalk";
import { reachedGoals, todaysGoals, type GoalEvent } from "./goals";
import { toast, type GameState } from "./state";
import { addWeekly, plusTidy } from "./plus";
import { plusActive, plusOf, plusSure } from "@/platform/plus";

const money = (n: number) => `$${n.toFixed(2)}`;

function levelUp(state: GameState, level: number | null) {
  if (level) toast(state, `Level ${level}!`, "level", "New jobs and homes may be open to you.");
}
/** Something that counts for a goal happened (a meal at a restaurant, groceries bought...). */
export function goalEvent(state: GameState, ev: GoalEvent) { checkGoals(state, ev); }

/** Pays for every goal reached now (seen from the life, or by `ev`), with a notice. */
export function checkGoals(state: GameState, ev?: GoalEvent) {
  const life = state.life, day = timeInfo(state.elapsed).day;
  const car = state.inAuto !== null ? state.cars[state.inAuto] : undefined;
  for (const g of reachedGoals({ life, x: state.pos.x, driving: !!car && car.seat === 0 }, life.goalsDone, ev)) {
    life.goalsDone.push(g.id);
    if (g.reward) { life.bank = Math.round((life.bank + g.reward) * 100) / 100; record(life, day, `Goal: ${g.text}`, g.reward); }
    toast(state, "Goal done", "quest", `${g.text}: +$${g.reward}${g.xp ? `, +${g.xp} XP` : ""}`);
    levelUp(state, gainXp(life, g.xp));
  }
}

/** Pay for a finished job: taxed, paid into the bank (the tip in cash), with experience and work skill. */
export function payJob(state: GameState, job: JobId, label: string, base: number, tip: number) {
  const day = timeInfo(state.elapsed).day, life = state.life;
  const slip = payslip(base, life.skills.work);
  life.bank = Math.round((life.bank + slip.net) * 100) / 100;
  record(life, day, `${label} (after ${money(slip.tax)} tax)`, slip.net);
  if (tip > 0) { state.cash = Math.round((state.cash + tip) * 100) / 100; record(life, day, `${label}: tip (cash)`, tip); }
  life.earned += slip.net + tip; life.jobsDone += 1;
  toast(state, `Paid ${money(slip.net + tip)}`, "money", `${money(slip.net)} into your bank (${money(slip.gross)} − ${money(slip.tax)} tax)${tip > 0 ? ` · ${money(tip)} tip in cash` : ""}`);
  levelUp(state, gainXp(state.life, 30 + Math.round(base / 2)));
  gainSkill(life, "work", 20);
  void job;
  checkGoals(state);
}

/** A job application's wait: one game day (24 in-game hours), in real milliseconds. */
export const APPLY_WAIT_MS = CYCLE * 1000;

let goalClock = 0;
/** Bellmont Plus: the weekly rewards given since this life last had one; anything no longer theirs comes off (only once
 *  the server has said so, never from an old copy on the device). */
function stepPlus(state: GameState) {
  const p = plusOf(state.account);
  if (p) {
    const got = addWeekly(state.life, p.drops, timeInfo(state.elapsed).day);
    if (got) toast(state, `Weekly reward: $${got}`, "money", "Thanks for staying with Bellmont Plus. It's in your bank.");
  }
  if (state.account ? plusSure(state.account) : true) if (plusTidy(state.life, plusActive(p), p?.loyal ?? 0)) for (const [i, c] of state.life.cars.entries()) if (state.cars[i]) state.cars[i]!.model = c.model;
}
/** Called every frame: the daily roll-over, distances, skills. */
export function stepLife(state: GameState, dt: number, moved: { walked: number; ridden: number; ran: boolean }) {
  const { day } = timeInfo(state.elapsed), life = state.life;
  if (day > life.billedDay) {
    const lines = dailyBills(life, day);
    const evicted = lines.find((l) => l.label.startsWith("Evicted"));
    if (evicted) toast(state, "You've been evicted", "warn", "Your rent couldn't be paid from the bank. The key was taken and everything in the apartment is gone.");
    const paid = lines.filter((l) => l.amount < 0).reduce((s, l) => s - l.amount, 0), unpaid = lines.some((l) => l.label.includes("unpaid"));
    if (paid > 0 || unpaid) toast(state, unpaid ? "Some bills went unpaid" : `Bills paid: ${money(paid)}`, unpaid ? "warn" : "money", unpaid ? "They were added to your loan and your credit score dropped." : "Rent and your health plan, from your bank.");
  }
  // Job applications: accepted one game day (24 in-game hours) after applying, with a notice.
  for (const id of settleApplications(life, Date.now(), APPLY_WAIT_MS)) toast(state, "Application accepted!", "money", `You got the job: ${JOBS[id].name}. Start it from the phone's Jobs app.`);
  // Desk jobs: a game day (24 in-game hours) after applying, the hiring manager's message arrives.
  // (Applied while that place still won't have you back: a no, two in-game hours later.)
  for (const j of [...life.work]) if (j.banned && state.elapsed >= j.applied + 2 * HOUR_S) {
    life.work.splice(life.work.indexOf(j), 1);
    life.mail.push(rejectMail(life, j, state.elapsed));
    toast(state, `${managerName(j.place)} answered`, "warn", `About your application at ${WORKPLACE[j.place].name}.`);
  }
  for (const j of settleWork(life.work, life.mail, state.elapsed, Math.random, (j) => ((life.workRec[j.place]?.fired ?? 0) > 0 ? rehireText(life, j) : null))) {
    recOf(life, j.place).strikes = 0;
    toast(state, "You got the job!", "money", `${managerName(j.place)} from ${WORKPLACE[j.place].name} sent you a message.`);
  }
  // Late for a shift: the manager's messages (asking, warning, firing), and the coworkers' check-ins and replies.
  for (const e of stepWorkTalk(life, state.elapsed, Date.now())) {
    if (e.kind === "reply") { if (state.phone.open && state.phoneChat === `co:${e.place}`) chatOf(life, e.place).unread = 0; continue; }
    const who = e.kind === "check" ? coworkerName(e.place) : managerName(e.place);
    toast(state, e.kind === "fire" ? "You were fired" : `${who} sent you a message`, e.kind === "warn" || e.kind === "fire" ? "warn" : "info", e.kind === "fire" ? `${managerName(e.place)} let you go from ${WORKPLACE[e.place].name}.` : "Open Messages on your phone.");
  }
  // A new game day (or a save from before goals): the next goals not yet done become today's.
  if (day !== life.questDay || !life.goalsToday.length) { life.goalsToday = todaysGoals(life.goalsDone); life.questDay = day; }
  // Driving skill: only time behind the wheel of a car, moving (a point every 10 s; level 1 after ~4 minutes).
  const car = state.inAuto !== null ? state.cars[state.inAuto] : undefined;
  if (car && car.seat === 0 && Math.abs(car.speed) > 2) gainSkill(life, "driving", dt / 10);
  // (Goals seen from the life itself: checked a few times a second.)
  goalClock += dt;
  if (goalClock > 0.4) { goalClock = 0; stepPlus(state); checkGoals(state); }
  void moved;
}
