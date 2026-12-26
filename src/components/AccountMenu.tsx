import { NAME_HELP, NAME_MAX, checkName, shownName } from "@/lib/playerName";
import { PasswordInput } from "@/components/PasswordInput";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useBack } from "@/lib/useBack";
import { ArrowLeft, BadgeCheck, ChevronDown, Pencil, RotateCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { openPlus } from "@/components/Restores";
import { plusActive, usePlus } from "@/platform/plus";
import { PlayerProfile } from "@/components/PlayerProfile";
import { LiveName } from "@/platform/liveNames";
import { Avatar, AvatarPicker, EditableAvatar } from "@/components/Avatar";
import { AccountError, changeName, changeUsername, chooseAvatar, deleteAccount, type Account } from "@/platform/account";
import { PRIVATE_TEXT } from "@/lib/privateText";
import { blockPlayer, removeFriend, setPrivate, unblockPlayer, watchBlocked, watchPrivate, watchReported, type Blocked } from "@/platform/friends";
import { usernameSchema } from "@/lib/usernames";
import { LANGS, LANGS_SORTED, currentLang, setLang } from "@/i18n";
import { QUALITIES, readQuality, saveQuality, type Quality } from "@/game/quality";
import { notificationsHere, notificationsOn, pushPermission, setNotificationsOn } from "@/platform/push";
import type { useFriends } from "@/components/Friends";
import { exitApp, inMobileApp, inWindowsApp } from "@/components/InstallApp";
import { playPullRefresh } from "@/lib/pullRefresh";
import { appKind } from "@/lib/appKind";
import { setThemePref, themePref, type ThemePref } from "@/lib/theme";

/**
 * The player's picture in the top-left corner of the menu: tap it for Profile (picture, username, friends) or
 * Settings (language, theme, graphics, notifications, deleting the account).
 */
export function AccountMenu({ account, friends, onAccount, onSignOut }: { account: Account; friends: ReturnType<typeof useFriends>; onAccount: (a: Account) => void; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<"profile" | "settings" | null>(null);
  // The phone's back button closes Profile / Settings (or the account list), back to the page under it.
  useBack(panel !== null || open, () => { setPanel(null); setOpen(false); });
  const name = shownName(account);
  return <>
    <div className="account-menu">
      <button type="button" className="account-pic" aria-label="Your account" aria-expanded={open} onClick={() => setOpen((v) => !v)}><Avatar photo={account.photo} name={name} size={40} /></button>
      {/* (Windows app: refresh, with its key under it while the pointer is on it.) */}
      {/* The apps: Refresh. Pointed at, the arrow slides out from behind the word, spinning, and the button widens
          (all back again when the pointer leaves). Windows shows "Ctrl + R" under it; on a phone, pressing it plays
          the pull-to-refresh arrow down from the top, then the game reloads. */}
      {(inWindowsApp() || inMobileApp()) && <span className="account-refresh-wrap">
        <button type="button" className="account-refresh" onClick={() => (inWindowsApp() ? location.reload() : playPullRefresh())}>
          <span className="refresh-word">Refresh</span>
          <RotateCw size={17} className="refresh-arrow" aria-hidden />
        </button>
        {inWindowsApp() && <span className="hover-tip" aria-hidden data-no-translate>Ctrl + R</span>}
      </span>}
      {open && <ul className="hud-panel account-drop">
        <li><button type="button" onClick={() => { setPanel("profile"); setOpen(false); }}>Profile</button></li>
        <li><button type="button" onClick={() => { setPanel("settings"); setOpen(false); }}>Settings</button></li>
        {inWindowsApp() && <li><button type="button" className="account-exit" onClick={exitApp}>Exit</button></li>}
      </ul>}
    </div>
    {panel === "profile" && <Profile account={account} friends={friends} onAccount={onAccount} onClose={() => setPanel(null)} />}
    {panel === "settings" && <Settings account={account} friends={friends} onSignOut={onSignOut} onClose={() => setPanel(null)} />}
  </>;
}

function Sheet({ title, onClose, children, height, bare = false }: { bare?: boolean; title: string; onClose: () => void; children: React.ReactNode; height?: number | undefined }) {
  return <div className="install-help" role="dialog" aria-label={title} onClick={onClose}>
    <div className={`install-card sheet${bare ? " bare" : ""}`} style={height ? { minHeight: height } : undefined} onClick={(e) => e.stopPropagation()}>
      <button type="button" className="install-x" aria-label="Close" onClick={onClose}><X size={18} /></button>
      {bare ? children : <><b>{title}</b><div className="sheet-body">{children}</div></>}
    </div>
  </div>;
}

function Profile({ account, friends, onAccount, onClose }: { account: Account; friends: ReturnType<typeof useFriends>; onAccount: (a: Account) => void; onClose: () => void }) {
  const member = plusActive(usePlus(account));
  const [picking, setPicking] = useState(false);
  const [newName, setNewName] = useState(""), [pw, setPw] = useState(""), [nameMsg, setNameMsg] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [unadding, setUnadding] = useState<string | null>(null);
  /** On the Change name / Change username page (with the profile's height to keep), or not (null). */
  const [renaming, setRenaming] = useState<{ what: "name" | "username"; height: number } | null>(null);
  const openRename = (what: "name" | "username") => { setRenaming({ what, height: body.current?.closest(".install-card")?.getBoundingClientRect().height ?? 0 }); setNewName(what === "name" ? account.name ?? "" : ""); setNameMsg(null); };
  const body = useRef<HTMLDivElement>(null);
  /** The friends list unfolded; the friend whose profile is open in this box. */
  const [unfolded, setUnfolded] = useState(false), [viewing, setViewing] = useState<Blocked | null>(null);

  async function rename(e: FormEvent) {
    e.preventDefault();
    if (renaming?.what === "name") {
      const shown = checkName(newName);
      if (!shown) { setNameMsg(NAME_HELP); return; }
      setBusy(true); setNameMsg(null);
      try { onAccount(await changeName(account, shown)); setNewName(""); setRenaming(null); }
      catch (err) { setNameMsg(err instanceof AccountError ? err.message : "Could not save your name. Please try again."); }
      setBusy(false);
      return;
    }
    const parsed = usernameSchema.safeParse(newName);
    if (!parsed.success) { setNameMsg("Use 3–24 letters, numbers, or underscores."); return; }
    setBusy(true); setNameMsg(null);
    try { onAccount(await changeUsername(account, parsed.data, pw)); setNameMsg(null); setNewName(""); setPw(""); setRenaming(null); }
    catch (err) { setNameMsg(err instanceof AccountError ? err.message : "Could not change your username. Please try again."); }
    setBusy(false);
  }

  if (viewing) return <Sheet title="Profile" onClose={onClose} bare><PlayerProfile account={account} start={viewing} onBack={() => setViewing(null)} /></Sheet>;
  if (renaming?.what === "name") return <Sheet title="Change name" onClose={onClose} height={renaming.height || undefined}>
    <div className="rename-page">
      <button type="button" className="link back" onClick={() => { setRenaming(null); setNameMsg(null); }}><ArrowLeft size={14} aria-hidden /> Back</button>
      <form onSubmit={rename} className="space-y-2">
        <input aria-label="Your name" className="auth-input" autoComplete="nickname" autoFocus placeholder="Your name" maxLength={NAME_MAX * 2} value={newName} onChange={(e) => setNewName(e.target.value)} />
        <p className="text-xs text-muted-foreground">Other players see this name. You can change it any time.</p>
        <Button type="submit" className="w-full" disabled={busy || !newName.trim()}>{busy ? "…" : "Change name"}</Button>
        {nameMsg && <p className="text-center text-xs text-accent">{nameMsg}</p>}
      </form>
    </div>
  </Sheet>;
  // Changing the username: its own page in the same box, as tall as the profile was (so nothing moves).
  if (renaming) return <Sheet title="Change username" onClose={onClose} height={renaming.height || undefined}>
    <div className="rename-page">
      <button type="button" className="link back" onClick={() => { setRenaming(null); setNameMsg(null); }}><ArrowLeft size={14} aria-hidden /> Back</button>
      <p className="text-sm">Now: <b data-no-translate>{account.username}</b></p>
      {account.usesPassword ? <form onSubmit={rename} className="space-y-2">
        <input aria-label="New username" className="auth-input lowercase placeholder:normal-case" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoFocus placeholder="New username" value={newName} onChange={(e) => setNewName(e.target.value.toLowerCase())} />
        <PasswordInput aria-label="Password" autoComplete="current-password" placeholder="Your password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <Button type="submit" className="w-full" disabled={busy || !newName || !pw}>{busy ? "…" : "Change username"}</Button>
        {nameMsg && <p className="text-center text-xs text-accent">{nameMsg}</p>}
      </form> : <p className="text-xs text-muted-foreground">Add a password first (on the menu: Add a password), then you can change your username with it.</p>}
    </div>
  </Sheet>;

  return <Sheet title="Profile" onClose={onClose}>
    <div ref={body}>
    <div className="profile-head">
      <EditableAvatar photo={account.photo} name={shownName(account)} size={64} onEdit={() => setPicking(true)} />
      <div>
        <span className="profile-name"><b data-no-translate>{shownName(account)}</b>
          <button type="button" className="name-pencil" aria-label="Change name" onClick={() => openRename("name")}><Pencil size={15} strokeWidth={2.4} aria-hidden /></button>
          <button type="button" className="profile-plus" onClick={openPlus}><BadgeCheck size={16} className="plus-badge" aria-hidden />{member ? <span data-no-translate>Bellmont Plus</span> : <span>Switch to Plus</span>}</button>
        </span>
        <span className="profile-name"><small data-no-translate>@{account.username}</small>
          <button type="button" className="name-pencil" aria-label="Change username" onClick={() => openRename("username")}><Pencil size={12} strokeWidth={2.4} aria-hidden /></button></span>
        {account.email && <small data-no-translate>{account.email}</small>}<button type="button" className="link" onClick={() => setPicking(true)}>Change picture</button>
      </div>
    </div>

    <Fold title="Friends" count={friends.friends.length} open={unfolded} onToggle={() => { setUnfolded((v) => !v); setUnadding(null); }} />
    {unfolded && (friends.friends.length ? <ul className="friends-list">
      {friends.friends.map((f) => <li key={f.uid} className={`friends-row${unadding === f.uid ? "" : " tap"}`} onClick={() => { if (unadding !== f.uid) setViewing(f); }}>
        <Avatar uid={f.uid} photo={f.photo} name={f.name} />
        {unadding === f.uid ? <>
          <span><b>Are you sure?</b></span>
          <span className="sure-row"><button type="button" className="pill grey" onClick={(e) => { e.stopPropagation(); setUnadding(null); }}>No</button>
          <button type="button" className="pill red" onClick={(e) => { e.stopPropagation(); setUnadding(null); void removeFriend(account, f.uid).catch(() => {}); }}>Yes</button></span>
        </> : <>
          <span><b><LiveName uid={f.uid} fallback={f.name} /></b></span>
          <button type="button" className="pill red" onClick={(e) => { e.stopPropagation(); setUnadding(f.uid); }}>Unadd</button>
        </>}
      </li>)}
    </ul> : <p className="text-xs text-muted-foreground">No friends yet.</p>)}

    </div>
    {picking && <AvatarPicker current={account.photo} google={account.google} onPick={(url) => { void chooseAvatar(account, url).then((a) => { onAccount(a); setPicking(false); }).catch(() => {}); }} onClose={() => setPicking(false)} />}
  </Sheet>;
}

/** The title of a list that unfolds and folds back, with how many are in it. */
function Fold({ title, count, open, onToggle }: { title: string; count: number; open: boolean; onToggle: () => void }) {
  return <button type="button" className="fold" aria-expanded={open} onClick={onToggle}>
    <span>{title}</span><small data-no-translate>{count}</small><ChevronDown size={17} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden />
  </button>;
}

/** Settings: the players this one has blocked, and the ones they've reported (blocked or not), each folded at first. */
function PeopleLists({ account, friends, blocked, reported, open, setOpen, onOpen }: { account: Account; friends: ReturnType<typeof useFriends>; blocked: Blocked[]; reported: Blocked[]; open: { blocked: boolean; reported: boolean }; setOpen: (v: { blocked: boolean; reported: boolean }) => void; onOpen: (f: Blocked) => void }) {
  return <>
    <Fold title="Blocked players" count={blocked.length} open={open.blocked} onToggle={() => setOpen({ ...open, blocked: !open.blocked })} />
    {open.blocked && (blocked.length ? <ul className="friends-list">{blocked.map((f) => <PersonRow key={f.uid} account={account} f={f} out onOpen={() => onOpen(f)} />)}</ul>
      : <p className="text-xs text-muted-foreground">No blocked players.</p>)}
    <Fold title="Reported players" count={reported.length} open={open.reported} onToggle={() => setOpen({ ...open, reported: !open.reported })} />
    {open.reported && (reported.length ? <ul className="friends-list">{reported.map((f) => {
      const out = blocked.some((b) => b.uid === f.uid);
      return <PersonRow key={f.uid} account={account} f={f} out={out} note={out ? "Blocked" : friends.friends.some((x) => x.uid === f.uid) ? "Not blocked, still your friend" : "Not blocked"} onOpen={() => onOpen(f)} />;
    })}</ul> : <p className="text-xs text-muted-foreground">No reported players.</p>)}
  </>;
}

/** A blocked or reported player: their profile when tapped, Unblock or Block (asking first either way). */
function PersonRow({ account, f, out, note, onOpen }: { account: Account; f: Blocked; out: boolean; note?: string; onOpen: () => void }) {
  const [sure, setSure] = useState(false);
  const tap = (what: () => void) => (e: { stopPropagation: () => void }) => { e.stopPropagation(); what(); };
  return <li className={`friends-row${sure ? "" : " tap"}`} onClick={() => { if (!sure) onOpen(); }}>
    <Avatar uid={f.uid} photo={f.photo} name={f.name} />
    {sure ? <>
      <span><b>Are you sure?</b></span>
      <span className="sure-row"><button type="button" className="pill grey" onClick={tap(() => setSure(false))}>No</button>
      <button type="button" className="pill red" onClick={tap(() => { setSure(false); void (out ? unblockPlayer(account, f.uid) : blockPlayer(account, f)).catch(() => {}); })}>Yes</button></span>
    </> : <>
      <span><b><LiveName uid={f.uid} fallback={f.name} /></b>{note && <small>{note}</small>}</span>
      <button type="button" className={`pill ${out ? "grey" : "red"}`} onClick={tap(() => setSure(true))}>{out ? "Unblock" : "Block"}</button>
    </>}
  </li>;
}

const QLABEL: Record<Quality, string> = { low: "Low", medium: "Medium", high: "High" };
const THEMES: { id: ThemePref; label: string }[] = [{ id: "light", label: "Light" }, { id: "dark", label: "Dark" }, { id: "system", label: "System" }];

/** One row of options, the chosen one filled (Theme, Graphics). */
function Segments<T extends string>({ value, options, onPick }: { value: T; options: { id: T; label: string }[]; onPick: (v: T) => void }) {
  return <div className="flex overflow-hidden rounded-md border border-input">
    {options.map((o, i) => <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => { if (o.id !== value) onPick(o.id); }}
      className={`flex-1 px-2.5 py-1.5 text-sm font-semibold ${i > 0 ? "border-l border-input" : ""} ${value === o.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-white/5"}`}>{o.label}</button>)}
  </div>;
}

/**
 * The language: a button right of the "Language" label showing the current one (name and flag); pressed, the others
 * drop down under it, as wide as the button. Picking one reloads the game in it.
 */
function LanguagePicker() {
  const lang = currentLang();
  const cur = LANGS.find((l) => l.code === lang) ?? LANGS[0]!;
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  return <div className="setting-row">
    <p className="sheet-label">Language</p>
    <div className={`lang-drop${open ? " open" : ""}`} ref={box}>
      <button type="button" className="lang-current" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <img src={`/flags/${cur.flag}.svg`} alt="" />
        <span data-no-translate>{cur.name}</span>
        <ChevronDown size={16} className="lang-chev" aria-hidden />
      </button>
      {open && <ul className="lang-options" role="listbox" aria-label="Language">
        {LANGS_SORTED.filter((l) => l.code !== lang).map((l) => <li key={l.code}>
          <button type="button" role="option" aria-selected={false} onClick={() => { setOpen(false); setLang(l.code); }}>
            <img src={`/flags/${l.flag}.svg`} alt="" />
            <span data-no-translate>{l.name}</span>
          </button>
        </li>)}
      </ul>}
    </div>
  </div>;
}

function Settings({ account, friends, onSignOut, onClose }: { account: Account; friends: ReturnType<typeof useFriends>; onSignOut: () => void; onClose: () => void }) {
  const [quality, setQuality] = useState<Quality>(readQuality);
  const [theme, setTheme] = useState<ThemePref>(themePref);
  const [perm, setPerm] = useState(pushPermission());
  const [notify, setNotify] = useState(notificationsOn);
  const [isPrivate, setIsPrivate] = useState(false);
  // (Followed here, not in the lists: still there after a look at someone's profile.)
  const [blocked, setBlocked] = useState<Blocked[]>([]), [reported, setReported] = useState<Blocked[]>([]);
  useEffect(() => watchBlocked(account, setBlocked), [account]);
  useEffect(() => watchReported(account, setReported), [account]);
  const [lists, setLists] = useState({ blocked: false, reported: false }), [viewing, setViewing] = useState<Blocked | null>(null);
  useEffect(() => watchPrivate(account, setIsPrivate), [account]);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false), [delPw, setDelPw] = useState(""), [delMsg, setDelMsg] = useState<string | null>(null);
  async function remove() {
    setBusy(true); setDelMsg(null);
    try { await deleteAccount(account, account.usesPassword ? delPw : null); onClose(); onSignOut(); }
    catch (err) { setDelMsg(err instanceof AccountError ? err.message : "Could not delete your account. Please try again."); }
    setBusy(false);
  }
  if (viewing) return <Sheet title="Profile" onClose={onClose} bare><PlayerProfile account={account} start={viewing} onBack={() => setViewing(null)} /></Sheet>;
  return <Sheet title="Settings" onClose={onClose}>
    <LanguagePicker />
    <p className="sheet-label">Theme</p>
    <Segments value={theme} options={THEMES} onPick={(t) => { setThemePref(t); setTheme(t); }} />
    <p className="sheet-label">Graphics</p>
    <Segments value={quality} options={QUALITIES.map((q) => ({ id: q, label: QLABEL[q] }))} onPick={(q) => { saveQuality(q); setQuality(q); }} />
    {notificationsHere() && <>
      <div className="setting-row">
        <p className="sheet-label">Notifications</p>
        <button type="button" role="switch" aria-checked={notify} aria-label="Notifications" className={`switch${notify ? " on" : ""}`}
          onClick={() => { const next = !notify; setNotify(next); void setNotificationsOn(next).then(() => setPerm(pushPermission())); }}><span /></button>
      </div>
      <p className="text-sm text-muted-foreground">{!notify ? "Off: friend requests, messages and room invitations won't reach this device."
        : perm === "denied" && !appKind() ? "Blocked. Turn them on in your browser's or phone's settings for this site."
        : "On: friend requests, messages and room invitations reach this device, even with the game closed."}</p>
    </>}
    <div className="setting-row">
      <p className="sheet-label">Make it private</p>
      <button type="button" role="switch" aria-checked={isPrivate} aria-label="Make it private" className={`switch${isPrivate ? " on" : ""}`} onClick={() => void setPrivate(account, !isPrivate).catch(() => {})}><span /></button>
    </div>
    <p className="text-sm text-muted-foreground">{PRIVATE_TEXT}</p>
    <PeopleLists account={account} friends={friends} blocked={blocked} reported={reported} open={lists} setOpen={setLists} onOpen={setViewing} />
    <p className="sheet-label">Help</p>
    <Button asChild variant="outline" className="w-full"><a href="/support.html" target="_blank" rel="noreferrer">Support</a></Button>
    <p className="sheet-label">Legal</p>
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline" className="flex-1"><a href="/privacy.html" target="_blank" rel="noreferrer">Privacy policy</a></Button>
      <Button asChild variant="outline" className="flex-1"><a href="/terms.html" target="_blank" rel="noreferrer">Terms and conditions</a></Button>
    </div>
    <p className="sheet-label danger">Delete account</p>
    {!deleting ? <Button type="button" variant="destructive" className="w-full" onClick={() => setDeleting(true)}>Delete my account</Button> : <div className="space-y-2">
      <p className="text-xs">This deletes your account, your progress, your username and your friends, for good, and stops any subscription. It can't be undone.</p>
      {account.usesPassword ? <PasswordInput aria-label="Password" autoComplete="current-password" placeholder="Your password" value={delPw} onChange={(e) => setDelPw(e.target.value)} />
        : <p className="text-xs text-muted-foreground">Google will ask you to confirm it's you.</p>}
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" disabled={busy} onClick={() => { setDeleting(false); setDelMsg(null); }}>No</Button>
        <Button type="button" variant="destructive" className="flex-1" disabled={busy || (account.usesPassword && !delPw)} onClick={() => void remove()}>{busy ? "…" : "Yes, delete it"}</Button>
      </div>
      {delMsg && <p className="text-center text-xs text-accent">{delMsg}</p>}
    </div>}
  </Sheet>;
}
