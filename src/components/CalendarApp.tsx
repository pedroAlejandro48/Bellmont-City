import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { clockHour, formatClock, timeInfo } from "@/game/config";
import { addEvent, busyDay, eventsOn } from "@/game/calendar";
import { removeEvent } from "@/game/calendar";
import type { GameState } from "@/game/state";

/** Times for your own events: every quarter hour of the day. */
const TIMES = Array.from({ length: 96 }, (_, i) => i / 4);
const DAYS_SHOWN = 21;

/**
 * Calendar: a strip of days (Day N … ) with a dot under busy ones; the picked day's events in time order — shifts,
 * bills due and your own — and a form to add your own (title, start, optional end) to that day.
 */
export function CalendarApp({ state }: { state: GameState }) {
  const { day: today } = timeInfo(state.elapsed);
  const [day, setDay] = useState(today);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState(""), [start, setStart] = useState(12), [end, setEnd] = useState<number | null>(null);
  const [, redraw] = useState(0);
  const life = state.life, now = state.elapsed, list = eventsOn(life, day, now);
  const save = () => {
    const t = title.trim();
    if (!t) return;
    addEvent(life, { day, start, ...(end !== null && end > start ? { end } : {}), title: t });
    setTitle(""); setEnd(null); setAdding(false); redraw((n) => n + 1);
  };
  return <div className="cal">
    <div className="cal-days">{Array.from({ length: DAYS_SHOWN }, (_, i) => today + i).map((d) =>
      <button key={d} type="button" className={`cal-day ${d === day ? "on" : ""} ${d === today ? "today" : ""}`} onClick={() => { setDay(d); setAdding(false); }}>
        <small>Day</small><b data-no-translate>{d}</b>{busyDay(life, d, now) && <i />}
      </button>)}</div>
    <div className="cal-head"><b>{day === today ? `Today · Day ${day}` : `Day ${day}`}</b>
      <button type="button" className="phone-btn" onClick={() => setAdding((a) => !a)}><Plus size={14} /> Add event</button></div>
    {adding && <div className="cal-form">
      <input type="text" maxLength={80} placeholder="What's planned?" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") save(); }} />
      <label><span>Starts</span><select value={start} onChange={(e) => setStart(Number(e.target.value))}>{TIMES.map((t) => <option key={t} value={t}>{formatClock(t)}</option>)}</select></label>
      <label><span>Ends</span><select value={end ?? ""} onChange={(e) => setEnd(e.target.value === "" ? null : Number(e.target.value))}>
        <option value="">No end time</option>{TIMES.filter((t) => t > start).map((t) => <option key={t} value={t}>{formatClock(t)}</option>)}</select></label>
      <button type="button" className="phone-btn" disabled={!title.trim()} onClick={save}>Save</button>
    </div>}
    {list.length === 0 && !adding && <p className="phone-note">Nothing planned.</p>}
    <ul className="cal-list">{list.map((e) => <li key={e.id} className={`cal-ev ${e.kind}${e.booked ? " booked" : ""}`}>
      <span className="cal-time">{e.kind === "bill" ? clockHour(6) : formatClock(e.start)}{e.end !== undefined && <small>{formatClock(e.end)}</small>}</span>
      <span className="cal-what"><b>{e.title}</b>{e.info && <small>{e.info}</small>}</span>
      {e.kind === "mine" && <button type="button" className="x-red" aria-label="Delete event" onClick={() => { removeEvent(life, e.id); redraw((n) => n + 1); }}><Trash2 size={14} /></button>}
    </li>)}</ul>
  </div>;
}
