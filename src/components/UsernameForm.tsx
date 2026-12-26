import { PasswordInput } from "@/components/PasswordInput";
import { usePullToRefresh } from "@/lib/pullRefresh";
import { useTitleBetweenObeliskAndForm } from "@/lib/fitTitle";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { NAME_REFUSED, USERNAME_REFUSED, isClean } from "@/lib/cleanText";
import { NAME_HELP, NAME_MAX, checkName } from "@/lib/playerName";
import { PRIVATE_TEXT } from "@/lib/privateText";
import { USERNAME_RULE, usernameSchema } from "@/lib/usernames";
import { AccountError, BODY_COLORS, MIN_PASSWORD, addPassword, changeName, claimUsername, type Account, type Gender } from "@/platform/account";

const GENDERS: { value: Gender; label: string; symbol: string }[] = [
  { value: "female", label: "Female", symbol: "♀" },
  { value: "male", label: "Male", symbol: "♂" },
];

const NameField = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => <>
  <label className="block text-sm text-foreground" htmlFor="player-name">Your name</label>
  <input id="player-name" className="auth-input" autoComplete="nickname" autoFocus required maxLength={NAME_MAX * 2} value={value} onChange={(e) => onChange(e.target.value)} />
  <p className="text-xs text-muted-foreground">Other players see this name. You can change it any time.</p>
</>;

/** For accounts made before names existed: asked on opening the game, and it can't be skipped. */
export function NameForm({ account, onComplete, onSignOut }: { account: Account; onComplete: (account: Account) => void; onSignOut: () => void }) {
  const [name, setName] = useState(""), [message, setMessage] = useState<string | null>(null), [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const shown = checkName(name);
    if (!shown) { setMessage(NAME_HELP); return; }
    setBusy(true); setMessage(null);
    try { onComplete(await changeName(account, shown)); }
    catch (e) { setBusy(false); setMessage(e instanceof AccountError ? e.message : "Could not save your name. Please try again."); }
  }
  useTitleBetweenObeliskAndForm();
  usePullToRefresh();
  return <div className="auth-bg auth-page flex items-center justify-center px-4">
    <div className="auth-split w-full max-w-sm">
      <div className="auth-titles"><h1 className="font-display text-center text-4xl text-foreground">Choose your name</h1></div>
      <form onSubmit={submit} className="auth-box hud-panel mt-6 space-y-4 p-6">
        <NameField value={name} onChange={(v) => { setName(v); setMessage(null); }} />
        <Button disabled={busy || !name.trim()} className="w-full">{busy ? "…" : "Continue"}</Button>
        {message && <p className="text-center text-sm text-accent">{message}</p>}
        <button type="button" onClick={onSignOut} className="w-full text-center text-xs text-muted-foreground underline-offset-2 hover:underline">Sign out</button>
      </form>
    </div>
  </div>;
}

/**
 * The last sign-up step: pick the name others see, a unique username and a gender (which colours the character
 * and can't be changed later). Password accounts confirm the password if it isn't known. Accounts that already have a
 * username (made before genders existed) only choose the gender, and a name if they have none.
 */
export function UsernameForm({ account, password, onComplete, onSignOut }: { account: Account; password: string | null; onComplete: (account: Account) => void; onSignOut: () => void }) {
  const [username, setUsername] = useState(""), [name, setName] = useState("");
  const [gender, setGender] = useState<Gender | null>(null);
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false), [explain, setExplain] = useState(false);
  const needsName = !account.username;
  const askPassword = needsName && account.usesPassword && !password;
  // Signed up with Google: a password too (so the username and password sign in as well), typed twice.
  const newPassword = needsName && !account.usesPassword && !!account.email;
  const [pw1, setPw1] = useState(""), [pw2, setPw2] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = needsName ? usernameSchema.safeParse(username) : { success: true as const, data: account.username! };
    if (!parsed.success) { setMessage("Use 3–24 letters, numbers, or underscores."); return; }
    const shown = account.name ?? checkName(name);
    if (!shown) { setMessage(NAME_HELP); return; }
    // (Before a Google account gets its password: nothing is kept until both can be.)
    if (!account.name && !isClean(shown)) { setMessage(NAME_REFUSED); return; }
    if (needsName && !isClean(parsed.data)) { setMessage(USERNAME_REFUSED); return; }
    if (!gender) { setMessage("Choose Female or Male."); return; }
    if (newPassword && pw1.length < MIN_PASSWORD) { setMessage(`Use a password of at least ${MIN_PASSWORD} characters.`); return; }
    if (newPassword && pw1 !== pw2) { setMessage("The passwords don't match."); return; }
    setBusy(true); setMessage(null);
    try {
      const acc = newPassword ? await addPassword(account, pw1) : account;
      onComplete(await claimUsername(acc, parsed.data, shown, gender, newPassword ? pw1 : password ?? confirm, isPrivate));
    } catch (error) {
      setMessage(error instanceof AccountError ? error.message : "Could not reserve your username. Please try again.");
    } finally { setBusy(false); }
  }

  useTitleBetweenObeliskAndForm();
  usePullToRefresh();
  return <div className="auth-bg auth-page flex items-center justify-center px-4">
    <div className="auth-split w-full max-w-sm">
      <div className="auth-titles">
        <h1 className="font-display text-center text-4xl text-foreground">{needsName ? "Set up your account" : "Choose your character"}</h1>
      </div>
      <form onSubmit={submit} className="auth-box hud-panel mt-6 space-y-4 p-6">
        {!account.name && <NameField value={name} onChange={(v) => { setName(v); setMessage(null); }} />}
        {needsName && <>
          <label className="block text-sm text-foreground" htmlFor="player-username">Username</label>
          <input id="player-username" className="auth-input lowercase" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required minLength={3} maxLength={24} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} />
          <p className="text-xs text-muted-foreground">3–24 letters, numbers, or underscores. You'll sign in with it.</p>
          <p className="text-xs text-muted-foreground">{USERNAME_RULE}</p>
        </>}
        <div className="flex overflow-hidden rounded-md border border-input" role="radiogroup" aria-label="Gender">
          {GENDERS.map(({ value, label, symbol }, i) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={gender === value}
              onClick={() => { setGender(value); setMessage(null); }}
              className={`flex flex-1 items-center justify-center gap-2 py-2.5 text-sm font-medium transition-colors ${i === 0 ? "border-r border-input" : ""} ${gender === value ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-accent/10"}`}
            >
              {i === 0 && <span aria-hidden className="text-2xl leading-none" style={{ color: BODY_COLORS[value] }}>{symbol}</span>}
              {label}
              {i === 1 && <span aria-hidden className="text-2xl leading-none" style={{ color: BODY_COLORS[value] }}>{symbol}</span>}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{needsName ? "Your gender can't be changed later." : "This can't be changed later."}</p>
        {newPassword && <>
          <PasswordInput aria-label="Password" autoComplete="new-password" required minLength={MIN_PASSWORD} placeholder={`Create a password (${MIN_PASSWORD}+ characters)`} value={pw1} onChange={(e) => { setPw1(e.target.value); setMessage(null); }} />
          <PasswordInput aria-label="Confirm password" autoComplete="new-password" required placeholder="Confirm the password" value={pw2} onChange={(e) => { setPw2(e.target.value); setMessage(null); }} />
          <p className="text-xs text-muted-foreground">{pw2 && pw1 !== pw2 ? "The passwords don't match." : "Sign in later with your username (or email) and this password, or with Google."}</p>
        </>}
        {askPassword && <PasswordInput aria-label="Password" autoComplete="current-password" required placeholder="Confirm your password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
        {needsName && <div className="relative">
          <div className="setting-row">
            <span className="private-label"><span className="text-sm text-foreground">Make it private</span>
              <button type="button" className={`why${explain ? " on" : ""}`} aria-expanded={explain} aria-label="What does this mean?" onClick={() => setExplain((v) => !v)}>?</button></span>
            <button type="button" role="switch" aria-checked={isPrivate} aria-label="Make it private" className={`switch${isPrivate ? " on" : ""}`} onClick={() => setIsPrivate((v) => !v)}><span /></button>
          </div>
          {explain && <p className="why-tip" role="status" onClick={() => setExplain(false)}>{PRIVATE_TEXT}</p>}
        </div>}
        <Button disabled={busy || (newPassword && (pw1.length < MIN_PASSWORD || pw1 !== pw2))} className="w-full">{busy ? "…" : "Continue"}</Button>
        {message && <p className="text-center text-sm text-accent">{message}</p>}
        <button type="button" onClick={onSignOut} className="w-full text-center text-xs text-muted-foreground underline-offset-2 hover:underline">Sign out</button>
      </form>
    </div>
  </div>;
}
