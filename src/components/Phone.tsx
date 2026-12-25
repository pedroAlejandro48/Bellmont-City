import { confirmFriend } from "@/lib/friendRisk";
import { Fragment, useEffect, useRef, useState } from "react";
import { PlusApp, hasPlusApp } from "./Plus";
import { plusOf } from "@/platform/plus";
import { Sure } from "@/components/Sure";
import { cachedLasts, prefetchChat, watchLast, type ChatMessage } from "@/platform/chat";
import { tr } from "@/i18n";
import { ArrowLeft, BadgeCheck, Banknote, Briefcase, CalendarDays, Check, ChevronLeft, Copy, ListChecks, Map as MapIcon, MapPin, Maximize2, MessageCircle, Minimize2, ReceiptText, Send, X } from "lucide-react";
import { MapApp } from "@/components/MapApp";
import { CalendarApp } from "@/components/CalendarApp";
import { PATTERN_NAME, WORKPLACE, WORK_PLACES, managerName, nextShifts, shiftTime, type WorkPlace } from "@/game/work";
import { GHOST_TYPING, chatOf, coworkerName, chooseOption, ghostTyping, type CoMsg } from "@/game/workTalk";
import { Chat } from "@/components/Chat";
import { ChatBadge, ChatPopup, phoneScreen, useFriends } from "@/components/Friends";
import { acceptRequest, discardRequest } from "@/platform/friends";
import type { Account } from "@/platform/account";
import { pay } from "@/components/ShopPanel";
import { BILL_DAYS, LOAN_RATE, bills, canPayAhead, payAhead, payCarAhead, payBikeAhead, type BillId } from "@/game/life";
import { CYCLE, formatClock, timeInfo } from "@/game/config";
import { FINE_DAYS, finesOwed, payFines, JOBS, SKILLS, SKILL_NAMES, applyForJob, borrow, deposit, jobStatus, levelOf, loanLimit, repay, skillLevel, withdraw, type JobId } from "@/game/life";
import { canStart, quitJob, startJob } from "@/game/jobs";
import { APPLY_WAIT_MS } from "@/game/lifeRuntime";
import { GOALS, futureGoals, futureLabel, goalOf } from "@/game/goals";
import { createPortal } from "react-dom";
import { toast, type GameState } from "@/game/state";
import { Avatar } from "@/components/Avatar";
import { LiveName } from "@/platform/liveNames";
import { MAX_TRANSFER } from "@/platform/transfers";
import { moneyText } from "@/multiplayer/RoomMoney";
import { WEATHER_NAME } from "@/game/weather";

const money = (n: number) => `$${n.toFixed(2)}`;
const APPS = [
  { id: "bank", name: "Bank", icon: Banknote, color: "#1f5fbf" },
  { id: "bills", name: "Bills", icon: ReceiptText, color: "#7a4fd1" },
  { id: "jobs", name: "Jobs", icon: Briefcase, color: "#e07a1f" },
  { id: "map", name: "Map", icon: MapIcon, color: "#2e9d5b" },
  { id: "messages", name: "Messages", icon: MessageCircle, color: "#25a35a" },
  { id: "calendar", name: "Calendar", icon: CalendarDays, color: "#e0533d" },
  { id: "plus", name: "Plus", icon: BadgeCheck, color: "#b8860b" },
  { id: "goals", name: "Goals", icon: ListChecks, color: "#d6455d" },
] as const;

/** The phone is drawn at 360 × 640 (9:16) and scaled: the whole screen's height on a phone held sideways, half the
 * height on a computer or a phone held upright. */
export const PHONE_SIZE = { w: 360, h: 640 };
function usePhoneScale() {
  const pick = () => {
    const touch = window.matchMedia("(pointer: coarse)").matches, sideways = window.innerWidth > window.innerHeight;
    const height = touch && sideways ? window.innerHeight - 16 : window.innerHeight * 0.5;
    return Math.max(0.3, height / PHONE_SIZE.h);
  };
  const [s, setS] = useState(pick);
  useEffect(() => { const on = () => setS(pick()); window.addEventListener("resize", on); return () => window.removeEventListener("resize", on); }, []);
  return s;
}

/**
 * The in-game phone: opened with P (or the phone button), or by walking up to an ATM (the Bank app, with cash).
 * It slides up; each app slides in over the home screen. Everything reads and changes `state` directly, and the
 * phone redraws a few times a second.
 */
export function Phone({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 250); return () => window.clearInterval(id); }, []);
  const ph = state.phone, open = ph.open;
  const close = () => { state.phone = { open: false, app: null, atm: false }; state.phoneFull = false; state.phoneChat = null; tick((n) => n + 1); };
  const go = (app: string | null) => { state.phone = { ...state.phone, app }; state.phoneChat = null; tick((n) => n + 1); };
  // (Closed some other way — Escape, P, putting it down — it comes back at its own size next time.)
  useEffect(() => { if (!open && (state.phoneFull || state.phoneChat)) { state.phoneFull = false; state.phoneChat = null; } }, [open, state]);
  const vvh = useVisibleHeight();
  const { hours, day } = timeInfo(state.elapsed);
  const app = APPS.find((a) => a.id === ph.app);
  const scale = usePhoneScale();
  const asks = state.roomMoney ? state.roomMoney.list.filter((t) => t.kind === "request" && t.to === state.roomMoney!.uid && t.status === "pending").length : 0;
  const unread = state.life.mail.filter((m) => !m.read).length + Object.values(state.life.cowork).reduce((n, c) => n + (c?.unread ?? 0), 0);
  const full = state.phoneFull, chatting = ph.app === "messages" && !!state.phoneChat;
  // Full screen keeps the phone's proportions inside: everything grows with it (the screen's width or height over
  // the phone's own 360 × 640, whichever is reached first; never smaller than the phone was).
  const fullScale = Math.max(scale, Math.min(window.innerWidth / 360, vvh / 640));
  return <div className={`phone ${open ? "open" : ""} ${full ? "full" : ""}`} style={{ "--phone-scale": full ? fullScale : scale } as React.CSSProperties} aria-hidden={!open} role="dialog" aria-label="Phone">
    <div className="phone-status"><span>{formatClock(hours)}</span><span>Day {day} · {WEATHER_NAME[state.weather.kind]}</span><span>{money(state.cash)} cash</span></div>
    <div className="phone-screen">
      <div className={`phone-page phone-home ${ph.app ? "behind" : ""}`}>
        {(() => { const g = nextGoal(state); return g && <button type="button" className="phone-guide" onClick={() => go("goals")}>
          <span className="phone-guide-step">Today</span>
          <span>{g.text}</span>
        </button>; })()}
        <div className="phone-grid">
          {APPS.filter((a) => a.id !== "plus" || hasPlusApp(plusOf(state.account))).map((a) => <button key={a.id} type="button" className="phone-app" onClick={() => go(a.id)}>
            <span className="phone-icon" style={{ background: a.color }}><a.icon size={26} />{a.id === "bank" && asks > 0 && <i className="phone-badge">{asks}</i>}{a.id === "messages" && unread > 0 && <i className="phone-badge">{unread}</i>}</span><span>{a.name}</span>
          </button>)}
        </div>
        {state.job && <div className="phone-card"><b>{JOBS[state.job.id].name}</b><span>{state.waypoint?.label ?? ""}</span><QuitButton label="Quit job" onYes={() => { quitJob(state); tick((n) => n + 1); }} /></div>}
      </div>
      <div className={`phone-page phone-appview ${ph.app ? "in" : ""}`}>
        {app && <>
          {!chatting && <div className="phone-appbar"><button type="button" aria-label="Back" onClick={() => go(null)}><ArrowLeft size={18} /></button><b>{app.name}</b><span /></div>}
          <div className={`phone-body ${ph.app === "map" ? "map-body" : ""} ${chatting ? "chat-body" : ""}`}>
            {ph.app === "bank" && <BankApp state={state} atm={ph.atm} />}
            {ph.app === "bills" && <BillsApp state={state} />}
            {ph.app === "jobs" && <JobsApp state={state} onDone={close} />}
            {ph.app === "map" && <MapApp state={state} onPick={close} />}
            {ph.app === "messages" && <MessagesApp state={state} redraw={() => tick((n) => n + 1)} />}
            {ph.app === "plus" && <PlusApp state={state} />}
            {ph.app === "goals" && <GoalsApp state={state} />}
            {ph.app === "calendar" && <CalendarApp state={state} />}
          </div>
        </>}
      </div>
    </div>
    {/* ⤢ makes the phone fill the screen, ⤡ brings it back (0.5 s either way); ✕ puts it away. */}
    <button type="button" className="phone-full-btn" aria-label={full ? "Make the phone smaller" : "Make the phone fill the screen"} onClick={() => { state.phoneFull = !full; tick((n) => n + 1); }}>{full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
    <button type="button" className="phone-close" aria-label="Close phone" onClick={close}><X size={18} /></button>
  </div>;
}

/** Full screen follows the visible part of the screen (above a phone's keyboard): --vvh on the page's root. */
function useVisibleHeight() {
  const [h, setH] = useState(() => window.visualViewport?.height ?? window.innerHeight);
  useEffect(() => {
    const vv = window.visualViewport;
    const set = () => { const v = Math.round(vv ? vv.height : window.innerHeight); document.documentElement.style.setProperty("--vvh", `${v}px`); setH(v); };
    set();
    vv?.addEventListener("resize", set); window.addEventListener("resize", set);
    return () => { vv?.removeEventListener("resize", set); window.removeEventListener("resize", set); };
  }, []);
  return h;
}

/**
 * Messages: your friends (requests to answer on top), each with the count of messages you haven't seen; tapping one
 * opens your chat with them — the same chat as on the menu — and the phone grows to fill the screen (0.5 s); back
 * out of it and it goes back to the size it was.
 */
function MessagesApp({ state, redraw }: { state: GameState; redraw: () => void }) {
  const [open, setOpen] = useState<WorkPlace | null>(null);
  const life = state.life;
  // A coworker's chat (state.phoneChat "co:<place>"): full screen like a friend's chat.
  const co = state.phoneChat?.startsWith("co:") ? state.phoneChat.slice(3) as WorkPlace : null;
  const back = () => { state.phoneChat = null; state.phoneFull = coWasFull; redraw(); };
  // (A location in the chat opens the Map app on it.)
  const toMap = () => { state.phoneChat = null; state.phoneFull = coWasFull; state.phone.app = "map"; redraw(); };
  if (co && life.cowork[co]) return phoneScreen() ? <ChatPopup lift={10}><CoworkerChat state={state} place={co} onBack={back} onMap={toMap} /></ChatPopup> : <CoworkerChat state={state} place={co} onBack={back} onMap={toMap} />;
  if (open) return <MailThread state={state} place={open} onBack={() => setOpen(null)} />;
  // The game's own chats (hiring managers, one thread each, and coworkers), latest first, above the friends.
  const rows: { at: number; el: React.ReactNode }[] = [];
  for (const p of WORK_PLACES) {
    const mails = life.mail.filter((m) => m.place === p);
    if (mails.length) {
      const last = mails.reduce((a, b) => (b.at > a.at ? b : a)), unread = mails.some((m) => !m.read);
      rows.push({ at: last.at, el: <li key={`m${p}`} className={`friends-row tap ${unread ? "unread" : ""}`} onClick={() => { readMail(state, p); setOpen(p); redraw(); }}>
        <InitialsPic name={managerName(p)} />
        <span><b data-no-translate>{managerName(p)}</b><small className="one-line" data-no-translate>{last.text.replace(/\s+/g, " ")}</small></span>
        {unread && <i className="mail-dot" />}
      </li> });
    }
    const c = life.cowork[p];
    if (c?.msgs.length) {
      const last = c.msgs[c.msgs.length - 1]!;
      rows.push({ at: last.at, el: <li key={`c${p}`} className={`friends-row tap ${c.unread ? "unread" : ""}`} onClick={() => { coWasFull = state.phoneFull; c.unread = 0; state.phoneChat = `co:${p}`; state.phoneFull = true; redraw(); }}>
        <InitialsPic name={coworkerName(p)} />
        <span><b data-no-translate>{coworkerName(p)}</b><small className="one-line" data-no-translate>{last.me ? `${tr("You")}: ` : ""}{last.text.replace(/\s+/g, " ")}</small></span>
        {c.unread > 0 && <span className="chat-count">{c.unread > 99 ? "99+" : c.unread}</span>}
      </li> });
    }
  }
  const mailRows = rows.sort((a, b) => b.at - a.at).map((r) => r.el);
  if (state.account) return <Messages state={state} account={state.account} redraw={redraw} mailRows={mailRows} />;
  return mailRows.length ? <ul className="friends-list phone-friends mail-list">{mailRows}</ul> : <p className="phone-note">Sign in to message your friends.</p>;
}
let coWasFull = false;
/** Opening a hiring manager's thread: all of it is read, and that job's coming shifts go in the calendar. */
function readMail(state: GameState, place: WorkPlace) {
  for (const m of state.life.mail) if (m.place === place) m.read = true;
  for (const j of state.life.work) if (j.place === place && j.hired) j.read = true;
}
function InitialsPic({ name }: { name: string }) {
  // A colour of its own per person (the same every time), initials in a circle like the friends' letters.
  const hue = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7), [a, b] = name.split(" ");
  return <span className="mail-pic" style={{ background: `hsl(${hue} 55% 42%)` }} data-no-translate>{a?.[0]}{b?.[0]}</span>;
}
/** A hiring manager's messages, oldest first (no replies: it's their work number). */
function MailThread({ state, place, onBack }: { state: GameState; place: WorkPlace; onBack: () => void }) {
  const mails = state.life.mail.filter((m) => m.place === place).sort((a, b) => a.at - b.at);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => { log.current?.scrollTo(0, log.current.scrollHeight); }, [mails.length]);
  return <div className="mail-view">
    <button type="button" className="mail-back" aria-label="Back" onClick={onBack}><ArrowLeft size={16} /></button>
    <div className="mail-from"><InitialsPic name={managerName(place)} /><span><b data-no-translate>{managerName(place)}</b><small>{`Manager · ${WORKPLACE[place].name}`}</small></span></div>
    <div className="mail-thread" ref={log}>
      {mails.map((m) => { const { day, hours } = timeInfo(m.at); return <div key={m.id} className="mail-item">
        <small className="mail-when">{`Day ${day} · ${formatClock(hours)}`}</small>
        <p className="mail-text" data-no-translate>{m.text}</p>
      </div>; })}
    </div>
  </div>;
}
/**
 * A coworker's chat: their messages and yours, four answers to pick from, and the trust bar under their name. Your
 * answer counts at once (trust moves); theirs comes a few seconds later, "typing…" meanwhile.
 */
function CoworkerChat({ state, place, onBack, onMap }: { state: GameState; place: WorkPlace; onBack: () => void; onMap: () => void }) {
  const c = chatOf(state.life, place);
  c.unread = 0;
  const [, bump] = useState(0);
  const log = useRef<HTMLDivElement>(null);
  // (Messages there when the chat opened just show; new ones, theirs and yours, pop in.)
  const seen = useRef(c.msgs.length);
  const [copied, setCopied] = useState<string | null>(null);
  const now = Date.now();
  const typing = c.mean >= 2 ? ghostTyping(c, now) : c.waiting.length > 0 && now > c.replyAt - 1600;
  // (Redrawn while they type or are about to, and through the last time they start typing and give up.)
  const live = c.waiting.length > 0 || (!!c.ghost && now - c.ghost < GHOST_TYPING[GHOST_TYPING.length - 1]![1] + 300);
  useEffect(() => { if (!live) return; const t = window.setInterval(() => bump((n) => n + 1), 200); return () => window.clearInterval(t); }, [live]);
  const opts = c.mean < 2 && !c.waiting.length ? c.options ?? [] : [];
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" }); }, [c.msgs.length, typing, opts.length]);
  const choose = (i: number) => { chooseOption(c, i, state.elapsed, Date.now()); bump((n) => n + 1); };
  const copy = (code: string) => {
    void navigator.clipboard?.writeText(code).catch(() => {});
    setCopied(code); window.setTimeout(() => setCopied((x) => (x === code ? null : x)), 1600);
  };
  const text = (m: CoMsg) => {
    if (!m.code || !m.text.includes(m.code)) return <span data-no-translate>{m.text}</span>;
    const [a, b] = m.text.split(m.code);
    return <span data-no-translate>{a}<button type="button" className="co-code" onClick={() => copy(m.code!)}>{m.code}<Copy size={12} strokeWidth={2.4} /></button>{b}</span>;
  };
  let lastDay = -1;
  return <div className="chat co-chat">
    <div className="chat-head">
      <button type="button" className="chat-back" aria-label="Back" onClick={onBack}><ChevronLeft size={22} strokeWidth={2.6} /></button>
      <InitialsPic name={coworkerName(place)} />
      <span className="co-who">
        <b data-no-translate>{coworkerName(place)}</b>
        <span className="co-trust" aria-label={`Trust ${c.trust}%`}><small>Trust</small><i><em style={{ width: `${c.trust}%` }} /></i><small data-no-translate>{`${c.trust}%`}</small></span>
      </span>
    </div>
    <div className="chat-log" ref={log}>
      {c.msgs.map((m, i) => { const { day, hours } = timeInfo(m.at), sep = day !== lastDay; lastDay = day; return <Fragment key={i}>
        {sep && <p className="chat-date">{`Day ${day}`}</p>}
        {m.loc ? <button type="button" className={`chat-bubble theirs co-loc ${i >= seen.current ? "pop" : ""}`} onClick={() => { state.mapFocus = "karts"; onMap(); }}>
          <span className="co-loc-map"><MapPin size={22} strokeWidth={2.4} /></span>
          <span className="co-loc-text"><b data-no-translate>{m.text}</b><small>Tap to see it on the map</small></span>
          <span className="chat-time" data-no-translate>{formatClock(hours)}</span>
        </button>
          : <div className={`chat-bubble ${m.me ? "mine" : "theirs"} ${i >= seen.current ? "pop" : ""}`}>
            {text(m)}
            <span className="chat-time-room" aria-hidden data-no-translate>{formatClock(hours)}</span>
            <span className="chat-time" data-no-translate>{formatClock(hours)}</span>
          </div>}
      </Fragment>; })}
      {typing && <div className="chat-bubble theirs co-typing pop" aria-label="typing…"><span className="co-dots"><i /><i /><i /></span></div>}
    </div>
    {copied && <p className="co-copied">Code copied</p>}
    {opts.length > 0 && <div className="co-options">
      {opts.map((o, i) => <button type="button" key={`${i}:${o.text}`} style={{ animationDelay: `${i * 60}ms` }} onClick={() => choose(i)}><span data-no-translate>{o.text}</span><Send size={15} strokeWidth={2.3} /></button>)}
    </div>}
  </div>;
}
function Messages({ state, account, redraw, mailRows }: { state: GameState; account: Account; redraw: () => void; mailRows: React.ReactNode[] }) {
  const data = useFriends(account);
  // Each friend's latest message: the row's one-line preview, and the friends ordered by it (latest first).
  const [last, setLast] = useState<Record<string, ChatMessage | null>>(() => cachedLasts(account));
  const uids = data.friends.map((f) => f.uid).join(",");
  useEffect(() => {
    const stops = data.friends.map((f) => watchLast(account, f.uid, (m) => setLast((o) => ({ ...o, [f.uid]: m }))));
    // (Every chat is loaded onto the device in the background, so opening one shows its messages at once.)
    const pre = data.friends.map((f, i) => { let st: (() => void) | null = null; const t = window.setTimeout(() => { st = prefetchChat(account, f.uid); }, 300 + i * 150); return () => { window.clearTimeout(t); st?.(); }; });
    return () => { stops.forEach((st) => st()); pre.forEach((p) => p()); };
  }, [account, uids]);
  const friends = [...data.friends].sort((a, b) => (last[b.uid]?.at ?? 0) - (last[a.uid]?.at ?? 0));
  const wasFull = useRef(false);
  const open = (uid: string) => { wasFull.current = state.phoneFull; state.phoneChat = uid; state.phoneFull = true; redraw(); };
  const back = () => { state.phoneChat = null; state.phoneFull = wasFull.current; redraw(); };
  const friend = state.phoneChat ? data.friends.find((f) => f.uid === state.phoneChat) : null;
  // (On a phone the chat is the home page's own full-screen chat — the same keyboard handling — not squeezed into
  // the in-game phone, whose screen follows the visible height and halved when the keyboard came up.)
  if (friend) return phoneScreen() ? <ChatPopup lift={10}><Chat account={account} friend={friend} friends={data.friends} onBack={back} /></ChatPopup> : <Chat account={account} friend={friend} friends={data.friends} onBack={back} />;
  return <ul className="friends-list phone-friends mail-list">
    {data.requests.map((r) => <li key={`r${r.uid}`} className="friends-row request">
      <Avatar uid={r.uid} photo={r.photo} name={r.name} />
      <span><b><LiveName uid={r.uid} fallback={r.name} /></b><small>wants to be friends</small></span>
      <button type="button" className="ok" aria-label={`Accept ${r.name}`} onClick={() => void confirmFriend(r.name).then(async (go) => { if (go) await acceptRequest(account, r); }).catch(() => {})}><Check size={15} /></button>
      <button type="button" className="x-red" aria-label={`Discard ${r.name}'s request`} onClick={() => void discardRequest(account, r.uid).catch(() => {})}><X size={15} /></button>
    </li>)}
    {mailRows}
    {friends.map((f) => { const m = last[f.uid]; return <li key={f.uid} className="friends-row tap" onClick={() => open(f.uid)}>
      <Avatar uid={f.uid} photo={f.photo} name={f.name} />
      <span><b><LiveName uid={f.uid} fallback={f.name} /></b>{m && <small className="one-line" data-no-translate>{m.from === account.id ? `${tr("You")}: ` : ""}{m.text.replace(/\s+/g, " ")}</small>}</span>
      <ChatBadge account={account} friend={f} />
    </li>; })}
    {data.ready && !data.friends.length && !data.requests.length && !mailRows.length && <li className="friends-empty">No friends yet. Add friends from the main menu.</li>}
  </ul>;
}

/** Rooms only: the room's people with Send / Request, requests waiting for your answer, and the number pad. */
function RoomTransfers({ state }: { state: GameState }) {
  const [pad, setPad] = useState<{ to: string; name: string; kind: "send" | "request" } | null>(null);
  const [amt, setAmt] = useState(""), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [answerErr, setAnswerErr] = useState<{ id: string; text: string } | null>(null);
  const rm = state.roomMoney;
  if (!rm) return null;
  const cents = Math.round(Number(amt || "0") * 100);
  const key = (k: string) => {
    setErr(null);
    if (k === "⌫") { setAmt((a) => a.slice(0, -1)); return; }
    let next = amt;
    if (k === ".") { if (amt.includes(".")) return; next = (amt || "0") + "."; }
    else {
      if (amt.includes(".") && amt.split(".")[1]!.length >= 2) return;
      next = amt === "0" ? k : amt + k;
    }
    if (Number(next) * 100 > MAX_TRANSFER + 1e-6) { setErr(`Up to ${moneyText(MAX_TRANSFER)}.`); return; }
    setAmt(next);
  };
  const go = async () => {
    if (!pad || busy) return;
    if (pad.kind === "send" && cents > Math.round(state.life.bank * 100)) { setErr(`You don't have enough money. Your bank has ${moneyText(Math.max(0, Math.round(state.life.bank * 100)))}.`); return; }
    setBusy(true);
    const e = await (pad.kind === "send" ? rm.send(pad.to, cents) : rm.request(pad.to, cents));
    setBusy(false);
    if (e) setErr(e); else { setPad(null); setAmt(""); }
  };
  if (pad) return <div className="money-pad">
    <p className="phone-label">{pad.kind === "send" ? "Send to" : "Request from"} <span data-no-translate>{pad.name}</span></p>
    <div className="money-amount"><span>$</span>{amt || "0"}</div>
    {pad.kind === "send" && <p className="phone-note">{`In your bank: ${money(state.life.bank)}`}</p>}
    {err && <p className="money-error">{err}</p>}
    <div className="money-keys">{["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "⌫"].map((k) => <button key={k} type="button" className="money-key" aria-label={k === "⌫" ? "Delete" : k} onClick={() => key(k)}>{k}</button>)}</div>
    <div className="phone-row">
      <button type="button" className="phone-btn ghost" onClick={() => { setPad(null); setAmt(""); setErr(null); }}>Cancel</button>
      <button type="button" className="phone-btn" disabled={cents <= 0 || busy} onClick={() => void go()}>{pad.kind === "send" ? `Send ${moneyText(cents)}` : `Request ${moneyText(cents)}`}</button>
    </div>
  </div>;
  const others = rm.members.filter((m) => m.uid !== rm.uid);
  const asked = rm.list.filter((t) => t.kind === "request" && t.to === rm.uid && t.status === "pending");
  const mine = rm.list.filter((t) => t.kind === "request" && t.from === rm.uid && t.status === "pending");
  const answer = async (id: string, accept: boolean) => {
    setAnswerErr(null);
    const e = await rm.answer(id, accept);
    if (e) setAnswerErr({ id, text: e });
  };
  return <>
    {asked.length > 0 && <>
      <p className="phone-label">Money requests</p>
      {asked.map((t) => <div key={t.id} className="money-req">
        <div className="money-req-top"><Avatar uid={t.from} photo={rm.members.find((m) => m.uid === t.from)?.photo} name={t.fromName} size={30} /><span><LiveName uid={t.from} fallback={t.fromName} /> <span>requested</span></span><b>{moneyText(t.amount)}</b></div>
        {answerErr?.id === t.id && <p className="money-error">{answerErr.text}</p>}
        <div className="phone-row">
          <button type="button" className="phone-btn ghost" onClick={() => void answer(t.id, false)}>Deny</button>
          <button type="button" className="phone-btn" onClick={() => void answer(t.id, true)}>Accept</button>
        </div>
      </div>)}
    </>}
    <p className="phone-label">Send or request money</p>
    {others.length === 0 && <p className="phone-note">Nobody else has this room yet.</p>}
    {others.map((m) => {
      const waiting = mine.filter((t) => t.to === m.uid).reduce((a, t) => a + t.amount, 0);
      return <div key={m.uid} className="money-person">
        <Avatar uid={m.uid} photo={m.photo} name={m.name} size={32} />
        <span className="money-person-name"><LiveName uid={m.uid} fallback={m.name} />{rm.online.has(m.uid) ? <i className="money-online" /> : null}{waiting > 0 && <small>{`Requested ${moneyText(waiting)}`}</small>}</span>
        <button type="button" className="phone-btn money-small" onClick={() => setPad({ to: m.uid, name: m.name, kind: "send" })}>Send</button>
        <button type="button" className="phone-btn ghost money-small" onClick={() => setPad({ to: m.uid, name: m.name, kind: "request" })}>Request</button>
      </div>;
    })}
  </>;
}

function BankApp({ state, atm }: { state: GameState; atm: boolean }) {
  const [, tick] = useState(0), life = state.life, day = timeInfo(state.elapsed).day;
  const refresh = () => tick((n) => n + 1);
  const limit = loanLimit(life);
  return <>
    <div className="bank-card"><span>Bellmont Bank · Checking</span><b>{money(life.bank)}</b><span>Cash on you: {money(state.cash)}</span></div>
    {atm ? <>
      <p className="phone-label">ATM</p>
      <div className="phone-row">{[20, 50, 100].map((a) => <button key={a} type="button" className="phone-btn" disabled={life.bank < 0.01} onClick={() => { state.cash = withdraw(life, state.cash, a, day).cash; refresh(); }}>Take {money(a)}</button>)}</div>
      <div className="phone-row">
        <button type="button" className="phone-btn ghost" disabled={state.cash < 0.01} onClick={() => { state.cash = deposit(life, state.cash, state.cash, day).cash; refresh(); }}>Deposit all cash</button>
      </div>
    </> : <p className="phone-note">For cash, use an ATM (they're on the park's sidewalks; see the Map).</p>}
    <RoomTransfers state={state} />
    {life.fines.length > 0 && <>
      <p className="phone-label">Tickets</p>
      <div className="phone-stat"><span>{life.fines.length} unpaid (due within {FINE_DAYS} days)</span><b className="bad">{money(finesOwed(life))}</b></div>
      <Sure cant={state.cash + life.bank < finesOwed(life)} onYes={() => { state.cash = payFines(life, state.cash, day).cash; refresh(); }}>Pay all tickets</Sure>
    </>}
    <p className="phone-label">Credit and loans</p>
    <div className="phone-stat"><span>Credit score</span><b className={life.credit >= 700 ? "good" : life.credit < 580 ? "bad" : ""}>{life.credit}</b></div>
    <div className="phone-stat"><span>Loan</span><b>{money(life.loan)}</b></div>
    <div className="phone-stat"><span>You can borrow up to</span><b>{money(Math.max(0, limit - life.loan))}</b></div>
    <div className="phone-row">
      <button type="button" className="phone-btn ghost" disabled={limit - life.loan < 50} onClick={() => { if (borrow(life, 100, day)) toast(state, "Loan approved", "money", "Repay soon: 2% interest a day."); refresh(); }}>Borrow $100</button>
      <button type="button" className="phone-btn ghost" disabled={life.loan <= 0 || life.bank <= 0} onClick={() => { repay(life, life.loan, day); refresh(); }}>Repay</button>
    </div>
    <p className="phone-label">Recent</p>
    <ul className="phone-list">{life.ledger.slice(0, 12).map((t, i) => <li key={i}><span>{t.label}<small>Day {t.day}</small></span><b className={t.amount >= 0 ? "good" : "bad"}>{t.amount >= 0 ? "+" : "−"}{money(Math.abs(t.amount))}</b></li>)}
      {life.ledger.length === 0 && <li className="phone-note">Nothing yet.</li>}</ul>
  </>;
}

/** Each bill's look: its name and a small picture on a coloured tile. */
const BILL_LOOK: Record<BillId | "fines" | "loan" | "car", { name: string; color: string }> = {
  rent: { name: "Rent", color: "#2f7d5b" },
  health: { name: "Health plan", color: "#ffffff" },
  gym: { name: "Gym membership", color: "#33363f" },
  fines: { name: "Traffic tickets", color: "#2c3e66" },
  loan: { name: "Loan interest", color: "#b5832a" },
  car: { name: "Car payment", color: "#c8102e" },
};
function BillIcon({ id }: { id: keyof typeof BILL_LOOK }) {
  const art = {
    // A house: roof, walls, a door and a window.
    rent: <><path d="M5 15.5 16 6l11 9.5" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /><path d="M8.5 14v11.5h15V14" fill="#e9f6ef" /><rect x="14" y="18.5" width="4.4" height="7" rx="0.8" fill="#2f7d5b" /><rect x="9.8" y="16" width="3.2" height="3.2" rx="0.5" fill="#7cc4a1" /></>,
    // A red cross on white.
    health: <path d="M12.8 6.5h6.4v6.3h6.3v6.4h-6.3v6.3h-6.4v-6.3H6.5v-6.4h6.3z" fill="#e23b3b" stroke="#b81f2a" strokeWidth="0.8" strokeLinejoin="round" />,
    // A dumbbell: two plates either side of a handle.
    gym: <><rect x="10" y="14.6" width="12" height="2.8" rx="1.2" fill="#c9ccd2" /><rect x="6.2" y="9.5" width="3.8" height="13" rx="1.4" fill="#ffb547" /><rect x="22" y="9.5" width="3.8" height="13" rx="1.4" fill="#ffb547" /><rect x="3.4" y="12" width="2.8" height="8" rx="1" fill="#e09a2f" /><rect x="25.8" y="12" width="2.8" height="8" rx="1" fill="#e09a2f" /></>,
    // A ticket with a perforated tear-off.
    fines: <><path d="M5 10h22v4a2 2 0 0 0 0 4v4H5v-4a2 2 0 0 0 0-4z" fill="#f2c94c" /><path d="M20 10.5v11" stroke="#2c3e66" strokeWidth="1.3" strokeDasharray="1.6 1.4" /><path d="M8.5 14h8M8.5 17.5h6" stroke="#2c3e66" strokeWidth="1.6" strokeLinecap="round" /></>,
    // A coin stack.
    // A car from the side: body, cabin, two wheels.
    car: <><path d="M4 20.5v-3.2l3-1.3 3.4-4.2h9.4l4.4 4.2 3.8 1v3.5z" fill="#fff" /><path d="M11.8 12.9h3.6v3.2H9.4zM17 12.9h2.4l3.2 3.2H17z" fill="#c8102e" opacity="0.55" /><circle cx="10" cy="21" r="2.7" fill="#2a2d33" /><circle cx="22.5" cy="21" r="2.7" fill="#2a2d33" /></>,
    loan: <><ellipse cx="16" cy="22" rx="8" ry="3" fill="#f2d27a" /><rect x="8" y="12" width="16" height="10" fill="#f2d27a" /><ellipse cx="16" cy="12" rx="8" ry="3" fill="#ffe7a3" /><path d="M8 16c0 1.7 3.6 3 8 3s8-1.3 8-3" fill="none" stroke="#c99a35" strokeWidth="1.1" /></>,
  }[id];
  return <span className="bill-icon" style={{ background: BILL_LOOK[id].color }}><svg viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">{art}</svg></span>;
}

/** Every bill that comes round: how much, how many days until it's paid again, and Pay (a month ahead, once). */
function BillsApp({ state }: { state: GameState }) {
  const [, refresh] = useState(0);
  const life = state.life, day = timeInfo(state.elapsed).day, list = bills(life, day);
  const owed = finesOwed(life), oldest = life.fines.reduce((a, f) => Math.min(a, f.day), Infinity);
  const left = (n: number) => (n <= 0 ? "Due today" : n === 1 ? "1 day left" : `${n} days left`);
  const label = (id: BillId) => (id === "rent" && life.home ? `Rent · floor ${life.home.floor}` : BILL_LOOK[id].name);
  return <>
    {list.length === 0 && owed <= 0 && life.loan <= 0 && !life.cars.some((c) => c.loan) && !life.bikeLoan && <p className="phone-note">No bills. Renting an apartment, the health plan (hospital) and the gym's membership show here.</p>}
    {list.map((b) => <div key={b.id} className="phone-job bill">
      <BillIcon id={b.id} />
      <div><b>{label(b.id)}</b><p>{`${money(b.amount)} every ${BILL_DAYS} days`}</p><small className={b.days <= 3 ? "bad" : ""}>{left(b.days)}</small></div>
      <Sure className={`phone-btn ${canPayAhead(b) ? "" : "waiting"}`} disabled={!canPayAhead(b)} cant={canPayAhead(b) && state.cash + life.bank < b.amount} onYes={() => {
        if (!canPayAhead(b)) return;
        if (!pay(state, b.amount, `${label(b.id)} (paid ahead)`)) return;
        payAhead(life, b.id); refresh((n) => n + 1);
      }}>Pay</Sure>
    </div>)}
    {owed > 0 && <div className="phone-job bill">
      <BillIcon id="fines" />
      <div><b>{`Traffic tickets (${life.fines.length})`}</b><p>{`${money(owed)} · on the loan +25% if unpaid`}</p><small className="bad">{left(FINE_DAYS - (day - oldest))}</small></div>
      <Sure cant={state.cash + life.bank < owed} onYes={() => { state.cash = payFines(life, state.cash, day).cash; refresh((n) => n + 1); }}>Pay</Sure>
    </div>}
    {life.cars.map((c, i) => c.loan && <div key={`car${i}`} className="phone-job bill">
      <BillIcon id="car" />
      <div><b>{c.loan.name}</b><p>{`${money(c.loan.each)} every ${BILL_DAYS} days · ${c.loan.left} left`}</p><small className={c.loan.due - day <= 3 ? "bad" : ""}>{left(c.loan.due - day)}</small></div>
      <Sure className={`phone-btn ${c.loan.due - day <= BILL_DAYS - 1 ? "" : "waiting"}`} disabled={c.loan.due - day > BILL_DAYS - 1} cant={c.loan.due - day <= BILL_DAYS - 1 && state.cash + life.bank < c.loan.each} onYes={() => {
        const l = c.loan; if (!l || l.due - day > BILL_DAYS - 1) return;
        if (!pay(state, l.each, `${l.name} (paid ahead)`)) return;
        payCarAhead(life, i); refresh((n) => n + 1);
      }}>Pay</Sure>
    </div>)}
    {life.bikeLoan && (() => { const l = life.bikeLoan; return <div className="phone-job bill">
      <BillIcon id="car" />
      <div><b>{l.name}</b><p>{`${money(l.each)} every ${BILL_DAYS} days · ${l.left} left`}</p><small className={l.due - day <= 3 ? "bad" : ""}>{left(l.due - day)}</small></div>
      <Sure className={`phone-btn ${l.due - day <= BILL_DAYS - 1 ? "" : "waiting"}`} disabled={l.due - day > BILL_DAYS - 1} cant={l.due - day <= BILL_DAYS - 1 && state.cash + life.bank < l.each} onYes={() => {
        if (l.due - day > BILL_DAYS - 1) return;
        if (!pay(state, l.each, `${l.name} (paid ahead)`)) return;
        payBikeAhead(life); refresh((n) => n + 1);
      }}>Pay</Sure>
    </div>; })()}
    {life.loan > 0 && <div className="phone-job bill">
      <BillIcon id="loan" />
      <div><b>{BILL_LOOK.loan.name}</b><p>{`${money(Math.round(life.loan * LOAN_RATE * 100) / 100)} a day on a ${money(life.loan)} loan`}</p><small>Repay it in the Bank app</small></div>
    </div>}
  </>;
}

/** A Quit button that asks first: "Are you sure?" with No / Yes in its place. */
function QuitButton({ label = "Quit", onYes }: { label?: string; onYes: () => void }) {
  const [sure, setSure] = useState(false);
  return sure ? <span className="phone-sure"><span>Are you sure?</span>
    <span className="sure-row"><button type="button" className="phone-btn ghost" onClick={() => setSure(false)}>No</button>
    <button type="button" className="phone-btn danger" onClick={() => { setSure(false); onYes(); }}>Yes</button></span></span>
    : <button type="button" className="phone-btn ghost" onClick={() => setSure(true)}>{label}</button>;
}

function JobsApp({ state, onDone }: { state: GameState; onDone: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [, setTick] = useState(0);
  const { level } = levelOf(state.life.xp);
  return <>
    {state.job && <div className="phone-card"><b>Now: {JOBS[state.job.id].name}</b><span>{state.waypoint?.label}</span><QuitButton label="Quit job" onYes={() => { quitJob(state); setMsg(null); }} /></div>}
    {state.life.work.map((j) => {
      const w = WORKPLACE[j.place], next = nextShifts(j, state.elapsed, 1)[0];
      const left = Math.max(1, Math.ceil((j.applied + CYCLE - state.elapsed) / (CYCLE / 24)));
      return <div key={j.place} className="phone-job">
        <div><b>{w.name}</b> <small>{w.role}</small><p>{`$${w.wage} an hour · ${PATTERN_NAME[j.pattern]} · ${shiftTime(j.start, j.hours)}`}</p>
          {!j.hired && <small className="muted">{`Application sent · an answer in about ${left} in-game hours`}</small>}
          {j.hired && !j.read && <small className="muted">{`You got it! Read the message from ${managerName(j.place)}.`}</small>}
          {j.hired && j.read && next && <small className="muted">{`Next shift: Day ${next.day}, ${shiftTime(next.start, j.hours)}`}</small>}</div>
        {j.hired ? <QuitButton onYes={() => { state.life.work = state.life.work.filter((x) => x !== j); setTick((n) => n + 1); }} />
          : <button type="button" className="phone-btn ghost" onClick={() => { state.life.work = state.life.work.filter((x) => x !== j); setTick((n) => n + 1); }}>Withdraw</button>}
      </div>;
    })}
    {(["courier", "delivery"] as JobId[]).map((id) => {
      const j = JOBS[id], why = canStart(state, id), st = jobStatus(state.life, id);
      const wait = st === "pending" ? Math.max(1, Math.ceil((APPLY_WAIT_MS - (Date.now() - (state.life.applied[id] ?? 0))) / (APPLY_WAIT_MS / 24))) : 0;
      return <div key={id} className="phone-job">
        <div><b>{j.name}</b> <small>{j.code}</small><p>{j.blurb}</p>{j.minLevel > level && <small className="bad">Unlocks at level {j.minLevel}</small>}
          {st === "pending" && <small className="muted">Application under review · about {wait} in-game hours left</small>}</div>
        {st === "none"
          ? <button type="button" className="phone-btn" onClick={() => { applyForJob(state.life, id, Date.now()); setMsg(null); setTick((n) => n + 1); }}>Apply</button>
          : st === "pending"
            ? <button type="button" className="phone-btn ghost" disabled>Applied</button>
            : <button type="button" className="phone-btn" disabled={!!why} title={why ?? ""} onClick={() => { const r = startJob(state, id); if (r) setMsg(r); else onDone(); }}>Start</button>}
      </div>;
    })}
    <p className="phone-note">To work at a restaurant or Fresh Market, go up to its counter and tap Work here.</p>
    {msg && <p className="phone-note bad">{msg}</p>}
  </>;
}

/** The first of today's goals not done yet. */
function nextGoal(state: GameState) {
  const l = state.life, id = l.goalsToday.find((g) => !l.goalsDone.includes(g));
  return id ? goalOf(id) ?? null : null;
}

function GoalsApp({ state }: { state: GameState }) {
  const life = state.life, today = life.goalsToday.map(goalOf).filter((g) => !!g), later = futureGoals(life.goalsDone, life.goalsToday);
  return <>
    <p className="phone-label">Today</p>
    {today.map((g) => { const done = life.goalsDone.includes(g.id); return <div key={g.id} className={`phone-quest ${done ? "done" : ""}`}>
      <span>{g.text}</span><small>+${g.reward}{g.xp ? ` · ${g.xp} XP` : ""}</small>
    </div>; })}
    {!today.length && <p className="phone-note">You've done everything there is for now.</p>}
    {later.length > 0 && <>
      <p className="phone-label">{futureLabel(life.goalsDone)}</p>
      <ol className="phone-steps">{later.map((g) => <li key={g.id}><b>{g.text}</b></li>)}</ol>
    </>}
    <p className="phone-note">New goals move up to Today each day. Completed: <span data-no-translate>{life.goalsDone.length}/{GOALS.length}</span></p>
  </>;
}

/** Level, skills and record: the tab the level button opens. */
function LevelTab({ state, onClose }: { state: GameState; onClose: () => void }) {
  const life = state.life, lv = levelOf(life.xp);
  return <div className="level-tab hud-panel" role="dialog" aria-label="Level">
    <div className="level-tab-head"><div className="profile-level"><div className="ring" style={{ background: `conic-gradient(#ffb547 ${lv.progress * 360}deg, rgba(255,255,255,0.12) 0)` }}><b>{lv.level}</b></div>
      <div><b>Level {lv.level}</b><small>{Math.round(lv.into)} / {lv.need} XP to the next</small></div></div>
      <button type="button" className="phone-close x-red" aria-label="Close" onClick={onClose}><X size={16} /></button></div>
    <div className="level-tab-body">
      <p className="phone-label">Skills</p>
      {SKILLS.map((k) => { const pts = life.skills[k], l = skillLevel(pts), next = 25 * (l + 1) ** 2, prev = 25 * l * l; return <div key={k} className="phone-quest">
        <span>{SKILL_NAMES[k]} <small>level {l}</small></span>
        <div className="phone-bar"><i style={{ width: `${l >= 10 ? 100 : (100 * (pts - prev)) / (next - prev)}%` }} /></div>
      </div>; })}
      <p className="phone-label">Record</p>
      <div className="phone-stat"><span>Earned from work</span><b>{money(life.earned)}</b></div>
      <div className="phone-stat"><span>Jobs done</span><b>{life.jobsDone}</b></div>
      <div className="phone-stat"><span>Credit score</span><b>{life.credit}</b></div>
      <div className="phone-stat"><span>Criminal record</span><b className={life.record ? "bad" : "good"}>{life.record || "Clean"}</b></div>
      <div className="phone-stat"><span>Health plan</span><b>{life.insured ? "On" : "None"}</b></div>
    </div>
  </div>;
}

/** Messages at the top of the screen: they slide in, wait a moment and slide away. */
export function Toasts({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => { const now = performance.now(); state.toasts = state.toasts.filter((t) => now - t.at < 4600); tick((n) => n + 1); }, 200); return () => window.clearInterval(id); }, [state]);
  return <div className="toasts" aria-live="polite">{state.toasts.map((t) => <div key={t.id} className={`toast ${t.kind} ${performance.now() - t.at > 4100 ? "out" : ""}`}><b>{t.title}</b>{t.body && <span>{t.body}</span>}</div>)}</div>;
}

/** Where the GPS route goes: an arrow that turns with the camera, and how far. */
export function RouteHint({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 120); return () => window.clearInterval(id); }, []);
  const w = state.waypoint;
  if (!w || state.home) return null;
  const dx = w.x - state.pos.x, dz = w.z - state.pos.z, d = Math.hypot(dx, dz);
  // The camera looks along camYaw + π: angle of the target relative to straight ahead on screen.
  const ang = Math.atan2(dx, dz) - (state.camYaw + Math.PI);
  return <div className="route-hint"><span className="route-arrow" style={{ transform: `rotate(${-ang}rad)` }}>▲</span><span><b>{d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(1)} km`}</b> {w.label}</span></div>;
}

/** The level badge beside the cash: the level, with the progress to the next as a ring. */
export function LevelBadge({ state }: { state: GameState }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((n) => n + 1), 500); return () => window.clearInterval(id); }, []);
  const lv = levelOf(state.life.xp);
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className={`hud-panel hud-square level-badge ${open ? "on" : ""}`} aria-label={`Level ${lv.level}`} onClick={() => setOpen((o) => !o)}>
      <div className="ring" style={{ background: `conic-gradient(#ffb547 ${lv.progress * 360}deg, rgba(255,255,255,0.14) 0)` }}><b>{lv.level}</b></div>
    </button>
    {open && createPortal(<LevelTab state={state} onClose={() => setOpen(false)} />, document.body)}
  </>;
}

