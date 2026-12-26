// Another player's profile: picture, name, how many friends they have and who (nothing of it, and no adding, for a private account),
// and what you can do about them. Tapping someone in that list opens their profile, and so on; Back goes one step back.
import { useEffect, useRef, useState } from "react";
import { Ban, ChevronLeft, ChevronRight, Flag, UserPlus } from "lucide-react";
import { Avatar } from "@/components/Avatar";
import { useFriends } from "@/components/Friends";
import { BlockForm, ReportForm, Sure, useReportWait } from "@/components/Report";
import { confirmFriend } from "@/lib/friendRisk";
import { dateText } from "@/lib/dateText";
import { useBack } from "@/lib/useBack";
import type { Account } from "@/platform/account";
import { acceptRequest, cancelRequest, lookProfile, sendRequest, unblockPlayer, watchBlocked, type Blocked as Person, type ProfileInfo } from "@/platform/friends";
import { LiveName, useLiveUsername } from "@/platform/liveNames";

type Page = { who: Person; list: boolean };

export function PlayerProfile({ account, start, onBack }: { account: Account; start: Person; onBack: () => void }) {
  const [pages, setPages] = useState<Page[]>([{ who: start, list: false }]);
  const back = () => { if (pages.length > 1) setPages((p) => p.slice(0, -1)); else onBack(); };
  useBack(true, back);
  const { who, list } = pages[pages.length - 1]!, go = (p: Page) => setPages((all) => [...all, p]);
  // (undefined: asking; null: no answer.)
  const [info, setInfo] = useState<{ uid: string; v: ProfileInfo | null } | null>(null);
  useEffect(() => { let on = true; void lookProfile(who.uid, (v) => { if (on) setInfo({ uid: who.uid, v }); }); return () => { on = false; }; }, [who.uid]);
  const now = info?.uid === who.uid ? info.v : undefined;
  return <div className="chat">
    <div className="chat-head">
      <button type="button" className="chat-back" aria-label="Back" onClick={back}><ChevronLeft size={22} strokeWidth={2.6} /></button>
      {list ? <b>Friends</b> : <b>Profile</b>}
    </div>
    {list ? <ul key={who.uid} className="friends-list profile-friends">
      {(now?.friends ?? []).map((f) => <li key={f.uid} className={`friends-row${f.uid === account.id ? "" : " tap"}`} onClick={() => { if (f.uid !== account.id) go({ who: f, list: false }); }}>
        <Avatar uid={f.uid} photo={f.photo} name={f.name} />
        <span><b><LiveName uid={f.uid} fallback={f.name} /></b>{f.uid === account.id && <small>You</small>}</span>
        {f.uid !== account.id && <ChevronRight size={16} className="opacity-50" aria-hidden />}
      </li>)}
      {now?.hidden && <li className="friends-empty">This account is private.</li>}
      {now === undefined && <li className="friends-empty">Loading…</li>}
    </ul> : <Body key={who.uid} account={account} who={who} info={now} onList={() => go({ who, list: true })} />}
  </div>;
}

function Body({ account, who, info, onList }: { account: Account; who: Person; info: ProfileInfo | null | undefined; onList: () => void }) {
  const data = useFriends(account), wait = useReportWait(account, who.uid);
  const [asking, setAsking] = useState<"report" | "block" | "unblock" | null>(null), [blocked, setBlocked] = useState(false);
  const [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => watchBlocked(account, (l) => setBlocked(l.some((b) => b.uid === who.uid))), [account, who.uid]);
  const since = data.friends.find((f) => f.uid === who.uid), friend = !!since, theirs = data.requests.find((r) => r.uid === who.uid), mine = data.sent.some((r) => r.uid === who.uid);
  async function run(what: () => Promise<unknown>) {
    setBusy(true); setFailed(false);
    const ok = await what().then(() => true, () => false);
    if (alive.current) { setBusy(false); setFailed(!ok); }
  }
  const add = async () => { if (await confirmFriend(who.name)) await run(() => (theirs ? acceptRequest(account, theirs) : sendRequest(account, who.uid))); };
  const username = useLiveUsername(who.uid);
  const n = info?.count ?? 0, label = n === 1 ? "1 friend" : `${n} friends`;
  const target = { ...who, at: 0 };
  return <div className="friend-profile">
    <Avatar uid={who.uid} photo={who.photo} name={who.name} size={asking ? 52 : 88} />
    <b><LiveName uid={who.uid} fallback={who.name} /></b>
    {!asking && username && <small className="profile-username" data-no-translate>@{username}</small>}
    {!asking && (info === undefined ? <span className="profile-count">…</span> : info && !info.gone && !info.hidden && (!n
      ? <span className="profile-count">{label}</span>
      : <button type="button" className="profile-count tap" onClick={onList}><span>{label}</span><ChevronRight size={15} aria-hidden /></button>))}
    {!asking && info?.hidden && <small className="opacity-60">This account is private.</small>}
    {info?.gone ? <small className="opacity-60">This player's account doesn't exist any more.</small>
      : asking === "report" ? <ReportForm account={account} friend={target} onDone={() => setAsking(null)} />
      : asking === "block" ? <BlockForm account={account} friend={target} onDone={() => setAsking(null)} />
      : asking === "unblock" ? <div className="report-form"><Sure onNo={() => setAsking(null)} onYes={() => { setAsking(null); void run(() => unblockPlayer(account, who.uid)); }} /></div>
      : <div className="profile-acts">
        {blocked ? <button type="button" className="report-open block" disabled={busy} onClick={() => setAsking("unblock")}><span>Unblock</span></button> : <>
          {data.ready && !friend && (mine ? <button type="button" className="report-open block" disabled={busy} onClick={() => void run(() => cancelRequest(account, who.uid))}><span>Cancel request</span></button>
            : (theirs || (info && !info.hidden)) && <button type="button" className="report-open add" disabled={busy} onClick={() => void add()}><UserPlus size={15} aria-hidden /> <span>Add friend</span></button>)}
          <button type="button" className="report-open block" disabled={busy} onClick={() => setAsking("block")}><Ban size={15} aria-hidden /> <span>Block</span></button>
          {friend && (wait ? <button type="button" className="report-open" disabled><Flag size={15} aria-hidden /> <span>{`Report again in ${wait}`}</span></button>
            : <button type="button" className="report-open" onClick={() => setAsking("report")}><Flag size={15} aria-hidden /> <span>Report</span></button>)}
        </>}
      </div>}
    {failed && <small role="alert" className="text-accent">Something went wrong. Please try again.</small>}
    {!asking && !!since?.at && !info?.gone && <small className="profile-since">{`Friends since ${dateText(since.at)}`}</small>}
  </div>;
}
