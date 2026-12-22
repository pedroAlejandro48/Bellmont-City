import { useEffect, useState } from "react";
import { Briefcase, X } from "lucide-react";
import { clockHour, timeInfo } from "@/game/config";
import { HOUR_S, PATTERNS, PATTERN_NAME, WORKPLACE, freeStarts, managerName, nextShifts, shiftNow, type Pattern, type WorkPlace } from "@/game/work";
import { toast, type GameState } from "@/game/state";

const useTick = (ms: number) => { const [, set] = useState(0); useEffect(() => { const id = window.setInterval(() => set((n) => n + 1), ms); return () => window.clearInterval(id); }, [ms]); };

/**
 * At a front desk you can work at (state.workDesk): "Work here" if you haven't applied, a note while the
 * application is out, "Start shift" from ten in-game minutes before your shift until it ends. Work here opens the
 * application: the wage, the days (a pattern), one or two hours, and the start times you're free for.
 */
export function WorkDesk({ state }: { state: GameState }) {
  useTick(200);
  const place = state.workApply ?? state.workDesk;
  if (state.workApply) return <ApplyPanel state={state} place={state.workApply} />;
  if (!place || state.shift) return null;
  const job = state.life.work.find((j) => j.place === place);
  if (!job) return <button type="button" className="work-desk pointer-events-auto" onClick={() => { state.workApply = place; state.uiLock = "work"; state.keys.clear(); }}><Briefcase size={16} /> Work here</button>;
  if (!job.hired) return <div className="work-desk note">{`Application sent · ${managerName(place)} will message you`}</div>;
  if (!job.read) return <div className="work-desk note">{`You got the job! Read ${WORKPLACE[place].manager.first}'s message`}</div>;
  if (shiftNow(job, state.elapsed)) return <button type="button" className="work-desk start pointer-events-auto" onClick={() => { state.shiftStart = true; }}>Start shift</button>;
  const next = nextShifts(job, state.elapsed, 1)[0];
  return next ? <div className="work-desk note">{`Next shift: Day ${next.day}, ${clockHour(next.start)}`}</div> : null;
}

function ApplyPanel({ state, place }: { state: GameState; place: WorkPlace }) {
  const w = WORKPLACE[place], { day } = timeInfo(state.elapsed), anchor = day + 1;
  const [pattern, setPattern] = useState<Pattern>("daily");
  const [hours, setHours] = useState<1 | 2>(2);
  const [start, setStart] = useState<number | null>(null);
  const starts = freeStarts(state.life.work, place, pattern, hours, anchor);
  const chosen = start !== null && starts.includes(start) ? start : null;
  const close = () => { state.workApply = null; if (state.uiLock === "work") state.uiLock = null; };
  // (Walked away or the desk's gone: closed.)
  useEffect(() => { const id = window.setInterval(() => { if (state.workApply && state.workDesk !== state.workApply) close(); }, 300); return () => window.clearInterval(id); });
  const apply = () => {
    if (chosen === null) return;
    state.life.work.push({ place, pattern, hours, start: chosen, applied: state.elapsed, anchor, hired: false, read: false });
    toast(state, "Application sent", "info", `${managerName(place)} from ${w.name} will message you within 24 in-game hours.`);
    close();
  };
  return <div className="work-apply hud-panel pointer-events-auto" role="dialog" aria-label="Job application">
    <div className="work-apply-head"><b>{`Work at ${w.name}`}</b><button type="button" className="x-red" aria-label="Close" onClick={close}><X size={16} /></button></div>
    <p className="work-apply-wage"><span>{w.role}</span><b>{`$${w.wage} an hour`}</b></p>
    <p className="work-label">Days</p>
    <div className="work-chips">{PATTERNS.map((p) => <button key={p} type="button" className={pattern === p ? "on" : ""} onClick={() => setPattern(p)}>{PATTERN_NAME[p]}</button>)}</div>
    <p className="work-label">Hours a shift</p>
    <div className="work-chips">{([1, 2] as const).map((h) => <button key={h} type="button" className={hours === h ? "on" : ""} onClick={() => setHours(h)}>{`${h === 1 ? "1 hour" : "2 hours"} · $${w.wage * h}`}</button>)}</div>
    <p className="work-label">Starts at</p>
    {starts.length ? <div className="work-chips times">{starts.map((h) => <button key={h} type="button" className={chosen === h ? "on" : ""} onClick={() => setStart(h)}>{clockHour(h)}</button>)}</div>
      : <p className="phone-note">No free times for this: your other jobs take them (an hour is kept between shifts).</p>}
    <button type="button" className="phone-btn work-apply-go" disabled={chosen === null} onClick={apply}>Apply</button>
    <small className="muted">You'll get an answer by message 24 in-game hours after applying.</small>
  </div>;
}

/** Under the day: the shift going on now, counting down in game time (from its start, there or not). */
export function ShiftTimer({ state }: { state: GameState }) {
  useTick(250);
  const now = state.elapsed;
  const run = state.shift;
  const job = state.life.work.find((j) => j.hired && j.read && (run ? j.place === run.place : !!shiftNow(j, now, 0)));
  const s = job ? nextShifts(job, now, 1)[0] : null;
  if (!s || now < s.from) return null;
  const left = Math.max(0, (s.to - now) / HOUR_S), h = Math.floor(left), m = Math.floor((left - h) * 60);
  return <div className="shift-timer hud-panel pointer-events-auto">
    <span>{WORKPLACE[s.place].name}</span><b>{h}:{String(m).padStart(2, "0")}</b>
    {run?.phase === "working" && <button type="button" onClick={() => { run.endNow = true; }}>End shift</button>}
  </div>;
}
