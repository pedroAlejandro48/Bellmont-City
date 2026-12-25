// Reporting a friend (from their profile in a chat, or the people list of a room), the page a restricted account
// sees, and the notice that chats can be reviewed after a report.
import { useEffect, useState } from "react";
import { Ban, Check, ChevronLeft, Flag } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/ui/button";
import { currentLang } from "@/i18n";
import { LiveName } from "@/platform/liveNames";
import type { Account } from "@/platform/account";
import { blockPlayer, noteReported, type Friend } from "@/platform/friends";
import { reportPlayer, type Restriction } from "@/platform/reports";

export const SUPPORT_EMAIL = "bellmontcity.support@gmail.com";

/** A short message near the bottom of the screen (it stays when what showed it closes, as a blocked friend's chat does). */
function note(text: string) {
  const el = document.createElement("div");
  el.className = "back-note"; el.setAttribute("role", "status"); el.textContent = text;
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add("on"));
  window.setTimeout(() => el.classList.remove("on"), 3500);
  window.setTimeout(() => el.remove(), 4200);
}

/** The question before a report: what happens, a box to block them too, Cancel and Report. */
export function ReportForm({ account, friend, onDone }: { account: Account; friend: Pick<Friend, "uid" | "name" | "photo">; onDone: () => void }) {
  const [block, setBlock] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  async function send() {
    setBusy(true); setFailed(false);
    const r = await reportPlayer(friend.uid);
    if (r === "failed") { setBusy(false); setFailed(true); return; }
    await noteReported(account, friend).catch(() => {});
    // (The report first: only a friend can be reported.)
    const blocked = !block || await blockPlayer(account, friend).then(() => true, () => false);
    note(!blocked ? "Report sent, but they couldn't be blocked. Please try again." : r === "already" ? "You already reported them. We're looking into it." : "Report sent. Thank you.");
    onDone();
  }
  return <div className="report-form">
    <p>Your whole chat with this player, unsent messages too, will be sent to the creator of Bellmont City to review.</p>
    <button type="button" role="checkbox" aria-checked={block} className="report-block" onClick={() => setBlock((v) => !v)}>
      <span className={`chat-check${block ? " on" : ""}`}>{block && <Check size={14} strokeWidth={3.2} />}</span><span>Block them too</span>
    </button>
    <div className="report-row">
      <button type="button" className="pill grey" disabled={busy} onClick={onDone}>Cancel</button>
      <button type="button" className="pill red" disabled={busy} onClick={() => void send()}>{busy ? "…" : "Report"}</button>
    </div>
    {failed && <small role="alert">Could not send the report. Please try again.</small>}
  </div>;
}

/** The question before blocking someone (without reporting them): what it does, Cancel and Block. */
export function BlockForm({ account, friend, onDone }: { account: Account; friend: Pick<Friend, "uid" | "name" | "photo">; onDone: () => void }) {
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  async function go() {
    setBusy(true); setFailed(false);
    if (!(await blockPlayer(account, friend).then(() => true, () => false))) { setBusy(false); setFailed(true); return; }
    onDone();
  }
  return <div className="report-form">
    <p>You won't be friends any more, and they can't send you messages or friend requests. Nothing is reported.</p>
    <div className="report-row">
      <button type="button" className="pill grey" disabled={busy} onClick={onDone}>Cancel</button>
      <button type="button" className="pill red" disabled={busy} onClick={() => void go()}>{busy ? "…" : "Block"}</button>
    </div>
    {failed && <small role="alert">Something went wrong. Please try again.</small>}
  </div>;
}

/** A friend's profile, in place of their chat: picture, name, Block, Report. */
export function FriendProfile({ account, friend, onBack }: { account: Account; friend: Friend; onBack: () => void }) {
  const [asking, setAsking] = useState<"report" | "block" | null>(null);
  return <div className="chat">
    <div className="chat-head">
      <button type="button" className="chat-back" aria-label="Back" onClick={onBack}><ChevronLeft size={22} strokeWidth={2.6} /></button>
      <b>Profile</b>
    </div>
    <div className="friend-profile">
      <Avatar uid={friend.uid} photo={friend.photo} name={friend.name} size={88} />
      <b><LiveName uid={friend.uid} fallback={friend.name} /></b>
      {asking === "report" ? <ReportForm account={account} friend={friend} onDone={() => setAsking(null)} />
        : asking === "block" ? <BlockForm account={account} friend={friend} onDone={() => setAsking(null)} />
        : <div className="profile-acts">
          <button type="button" className="report-open block" onClick={() => setAsking("block")}><Ban size={15} aria-hidden /> <span>Block</span></button>
          <button type="button" className="report-open" onClick={() => setAsking("report")}><Flag size={15} aria-hidden /> <span>Report</span></button>
        </div>}
    </div>
  </div>;
}

/** All a restricted (or removed) account can see. */
export function RestrictedPage({ r, onSignOut }: { r: Restriction; onSignOut: () => void }) {
  const until = (() => { try { return new Intl.DateTimeFormat(currentLang(), { dateStyle: "long", timeStyle: "short" }).format(r.until); } catch { return new Date(r.until).toLocaleString(); } })();
  return <div className="auth-bg fit-screen flex items-center justify-center p-4 text-foreground">
    <div className="restricted-card" role="alert">
      <h1>{r.gone ? "Your account was removed" : "Your account is restricted"}</h1>
      {r.gone ? <p>It broke the rules of Bellmont City and can't be used any more.</p>
        : <><p>You were reported for breaking the rules. You can play again on:</p><p className="restricted-until" data-no-translate>{until}</p></>}
      <p className="text-sm text-muted-foreground"><span>If you think this is a mistake, write to us:</span> <a href={`mailto:${SUPPORT_EMAIL}`} data-no-translate>{SUPPORT_EMAIL}</a></p>
      <Button type="button" variant="outline" className="w-full" onClick={onSignOut}>Sign out</Button>
    </div>
  </div>;
}

const NOTICE_KEY = "bellmont-chats-notice";
/** Told once on each device: chats aren't seen by the two friends only any more. */
export function ChatsNotice() {
  const [open, setOpen] = useState(false);
  useEffect(() => { try { setOpen(localStorage.getItem(NOTICE_KEY) !== "1"); } catch { /* */ } }, []);
  if (!open) return null;
  const done = () => { try { localStorage.setItem(NOTICE_KEY, "1"); } catch { /* */ } setOpen(false); };
  return <div className="install-help" role="dialog" aria-label="Our privacy policy has changed">
    <div className="install-card sheet">
      <b>Our privacy policy has changed</b>
      <div className="sheet-body">
        <p>You can now report friends who break the rules. When someone reports a friend, the creator of Bellmont City gets a copy of the whole chat between the two of them to review, including messages that were unsent. Chats with other friends aren't sent.</p>
        <div className="flex gap-2">
          <Button asChild variant="outline" className="flex-1"><a href="/privacy.html" target="_blank" rel="noreferrer">Privacy policy</a></Button>
          <Button type="button" className="flex-1" onClick={done}>Got it</Button>
        </div>
      </div>
    </div>
  </div>;
}
