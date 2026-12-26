import { shownName } from "@/lib/playerName";
import { followPlus } from "@/platform/plus";
import { InstallApp, listenForInstall } from "@/components/InstallApp";
import { multiTouchTaps } from "./lib/multiTouchTap";
import { guardBackButton } from "@/lib/backGuard";
import { loadLang } from "@/i18n";
import { watchNotifications } from "@/platform/push";
import { lazy, StrictMode, Suspense, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "@/components/ui/button";
import { AuthForm } from "@/components/AuthForm";
import { NameForm, UsernameForm } from "@/components/UsernameForm";
import { MainMenu } from "@/components/MainMenu";
import type { RoomRequest } from "@/multiplayer/RoomGame";
import { setInGame, watchForUpdates } from "@/lib/updates";
import { appKind, backgroundPage } from "@/lib/appKind";
import { syncServerTime } from "@/lib/serverTime";
import { cachedAccount, isSignedIn, rememberAccount, signOutAccount, watchAccount, type Account } from "@/platform/account";
import { normalizeRoomCode } from "@/platform/rooms";
import { ChatsNotice, RestrictedPage } from "@/components/Report";
import { noteDevice, watchRestriction, type Restriction } from "@/platform/reports";
import { PackGate } from "@/components/PackGate";
import { keepPackForOffline, runningPack } from "@/lib/pack";
import "./styles.css";
import { startCityBackdrop } from "@/lib/cityBackdrop";
import { startFades } from "@/lib/fades";

// The game itself (the 3D city, physics, multiplayer) is its own download: the start page comes up without waiting for
// it, and it loads in the background meanwhile (gameCode), so it's usually there by the time Play is pressed.
const loadCloud = () => import("@/game/CloudGame"), loadGuest = () => import("@/game/GuestGame"), loadRoom = () => import("@/multiplayer/RoomGame");
const CloudGame = lazy(() => loadCloud().then((m) => ({ default: m.CloudGame })));
const GuestGame = lazy(() => loadGuest().then((m) => ({ default: m.GuestGame })));
const RoomEntry = lazy(() => loadRoom().then((m) => ({ default: m.RoomEntry })));
function gameCode() {
  void loadCloud().catch(() => {}); void loadRoom().catch(() => {}); void loadGuest().catch(() => {});
  // The physics engine (WebAssembly) made ready too: the game waits for it before anyone can move.
  void import("@dimforge/rapier3d-compat").then((r) => r.init()).catch(() => {});
}
const GameLoading = () => <div className="auth-bg fit-screen flex items-center justify-center font-display text-2xl text-foreground">Loading…</div>;

type View = { name: "menu" | "city" | "guest" } | { name: "room"; request: RoomRequest };

/** A shared room link (`?room=CODE`): the room to open once the player is signed in. */
function linkedRoom() {
  return normalizeRoomCode(new URLSearchParams(window.location.search).get("room") ?? "");
}

function App() {
  // (Signed in before on this device: straight to the menu, from what was remembered; the server's answer follows.)
  const [account, setAccountNow] = useState<Account | null>(cachedAccount);
  const setAccount = useCallback((a: Account | null) => { setAccountNow(a); rememberAccount(a); }, []);
  const [loading, setLoading] = useState(() => !cachedAccount()?.name);
  const [loadFailed, setLoadFailed] = useState(false);
  // The password just typed, kept in memory only until the new account has chosen its username.
  const [password, setPassword] = useState<string | null>(null);
  const [view, setView] = useState<View>({ name: "menu" });
  // (A newer version waits until you're out of the game, then loads.)
  useEffect(() => { setInGame(view.name !== "menu"); }, [view.name]);
  const [menuMessage, setMenuMessage] = useState<string>();
  const [pendingRoom, setPendingRoom] = useState(linkedRoom);
  // Friend requests, accepted requests and room invitations pop up as notifications while the game is open.
  // (In the Windows app's game window they're cards in its corner; its hidden listener shows Windows notifications.)
  useEffect(() => (account?.username ? watchNotifications(account) : undefined), [account]);
  // Bellmont Plus: followed on the pages and in the game.
  useEffect(() => (account?.username ? followPlus(account) : undefined), [account]);
  // Restricted after a report: only the notice shows, wherever they were, until the time is up.
  const uid = account?.username ? account.id : null;
  const [restricted, setRestricted] = useState<Restriction | null>(null);
  useEffect(() => { setRestricted(null); if (!uid) return undefined; void noteDevice(uid); return watchRestriction(uid, setRestricted); }, [uid]);
  useEffect(() => { if (restricted) setView((v) => (v.name === "menu" || v.name === "guest" ? v : { name: "menu" })); }, [restricted]);
  const toMenu = useCallback((message?: string) => { setMenuMessage(message); setView({ name: "menu" }); }, []);

  useEffect(() => watchAccount(
    (next) => { setAccount(next); setLoading(false); setLoadFailed(false); },
    // (Couldn't reach the server: with a remembered account the menu just stays up.)
    () => { setLoading(false); if (!cachedAccount()) setLoadFailed(true); },
  ), [setAccount]);

  // Once signed in with a username and gender, a shared link takes the player straight into its room.
  // (An account without a name yet is asked for one first, before anything else; offline it couldn't be kept.)
  const unnamed = !!account?.username && !account.name && navigator.onLine;
  const ready = !!account?.username && !!account.gender && !unnamed;
  useEffect(() => {
    if (!ready || !pendingRoom) return;
    setView({ name: "room", request: { mode: "join", code: pendingRoom } });
    setPendingRoom(null);
    window.history.replaceState(null, "", window.location.pathname);
  }, [ready, pendingRoom]);

  // Join on a go-kart race invitation in a chat (on the home pages) opens the room the race is in; the booking is
  // made once the game there is up (lib/raceInvite.ts).
  const onMenu = view.name === "menu";
  useEffect(() => {
    if (!ready || !onMenu) return;
    const open = (e: Event) => { const code = normalizeRoomCode(String((e as CustomEvent).detail ?? "")); if (code) { setMenuMessage(undefined); setView({ name: "room", request: { mode: "join", code } }); } };
    window.addEventListener("bellmont-open-room", open);
    return () => window.removeEventListener("bellmont-open-room", open);
  }, [ready, onMenu]);

  const signOut = useCallback(async () => {
    await signOutAccount();
    setPassword(null);
    setView({ name: "menu" });
  }, []);

  if (view.name === "guest") return <Suspense fallback={<GameLoading />}><GuestGame onExit={() => setView({ name: "menu" })} /></Suspense>;
  if (loading) return <div className="auth-bg fit-screen flex items-center justify-center font-display text-2xl text-foreground">Loading…</div>;
  if (loadFailed) return <div className="auth-bg fit-screen flex flex-col items-center justify-center gap-4 text-foreground">
    <p>Could not reach the Bellmont server.</p>
    <Button onClick={() => window.location.reload()}>Try again</Button>
  </div>;

  if (!account) return (<>
    <AuthForm room={pendingRoom} onSignedIn={(signedIn, typed) => {
      if (!isSignedIn(signedIn.id)) return;
      setAccount(signedIn); setPassword(signedIn.username && signedIn.gender ? null : typed); toMenu();
    }}>
      <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={() => setView({ name: "guest" })}>Play as guest</Button>
      <p className="text-center text-xs text-muted-foreground"><b>WASD</b> move · <b>Shift</b> run · <b>Space</b> jump · <b>E</b> interact · hold mouse to look</p>
    </AuthForm>
    <InstallApp />
  </>);
  if (!account.username || !account.gender) return <UsernameForm account={account} password={password} onSignOut={() => void signOut()} onComplete={(named) => { setAccount(named); setPassword(null); toMenu(); }} />;

  if (restricted) return <RestrictedPage r={restricted} onSignOut={() => void signOut()} />;

  if (view.name === "city") return <Suspense fallback={<GameLoading />}><CloudGame account={account} onExit={() => toMenu()} /></Suspense>;
  if (view.name === "room") return <Suspense fallback={<GameLoading />}><RoomEntry account={account} request={view.request} onExit={toMenu} /></Suspense>;
  if (unnamed) return <NameForm account={account} onComplete={setAccount} onSignOut={() => void signOut()} />;
  return <><InstallApp />{account.photo && <ChatsNotice />}<MainMenu account={account} onAccount={setAccount} username={shownName(account)} message={menuMessage} onSignOut={() => void signOut()} onCity={() => setView({ name: "city" })} onRoom={(request) => { setMenuMessage(undefined); setView({ name: "room", request }); }} /></>;
}

/** The Windows app's hidden page: no game, just the signed-in player's notifications (shown by Windows). */
function Background() {
  const [account, setAccount] = useState<Account | null>(null);
  useEffect(() => watchAccount(setAccount, () => {}), []);
  useEffect(() => (account?.username ? watchNotifications(account) : undefined), [account]);
  return null;
}

syncServerTime();
// (The backdrop's drawing waits till the page is up: the picture that stands in for it shows meanwhile.)
const idle = (f: () => void, timeout: number) => { if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(f, { timeout }); else setTimeout(f, 200); };
if (!backgroundPage()) idle(() => startCityBackdrop(), 600);
listenForInstall();
guardBackButton();
if (!backgroundPage()) startFades();
multiTouchTaps();
watchForUpdates();
// The Windows app: Ctrl + R refreshes the game (as its refresh button's tip says).
if (appKind() === "windows") window.addEventListener("keydown", (e) => { if ((e.ctrlKey || e.metaKey) && (e.key === "r" || e.key === "R")) { e.preventDefault(); location.reload(); } });
// Installable as an app (Android browsers need a service worker); only in real builds, so dev never caches.
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js").catch(() => {}); });
  // In a browser too, the game's files are kept on the device (the same "pack" the apps run from), quietly, so the
  // website still opens and plays without the internet (public/sw.js falls back to it when offline).
  if (!appKind() && !backgroundPage() && !runningPack()) setTimeout(() => idle(() => void keepPackForOffline(), 5000), 20000);
}
// (The chosen language's words first, so the page is drawn in it from the start.)
void loadLang().catch(() => {}).finally(() => {
  createRoot(document.getElementById("root")!).render(<StrictMode>{backgroundPage() ? <Background /> : <><App /><PackGate /></>}</StrictMode>);
  // Then the game's code, quietly, once the page is drawn.
  // (A few seconds in, so it doesn't slow down the page's own first look at the server.)
  if (!backgroundPage()) setTimeout(() => idle(gameCode, 2000), 2500);
});
