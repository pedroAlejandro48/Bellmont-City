// Players' names (and usernames) as they are now (they can change them): one live listener per player, shared by everything
// that shows that player's name (friends, requests, invitations, room members and people, name labels).
import { useSyncExternalStore } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { BadgeCheck } from "lucide-react";
import { firestore } from "./firebase";
import { serverNow } from "@/lib/serverTime";

export const PlusBadge = ({ size = 14 }: { size?: number }) => <BadgeCheck size={size} className="plus-badge" aria-label="Bellmont Plus" />;

type Entry = { /** What's shown: their name (the username until they pick one). */ name: string | null; username: string | null; /** Bellmont Plus until then (ms; 0: no). */ plus: number; subs: Set<() => void>; stop: (() => void) | null };
const live = new Map<string, Entry>();
function entry(uid: string): Entry {
  let e = live.get(uid);
  if (!e) { e = { name: null, username: null, plus: 0, subs: new Set(), stop: null }; live.set(uid, e); }
  return e;
}
function subscribe(uid: string, f: () => void) {
  const e = entry(uid);
  e.subs.add(f);
  if (!e.stop) e.stop = onSnapshot(doc(firestore, "players", uid), (snap) => {
    const text = (k: string) => { const v = snap.data()?.[k]; return typeof v === "string" && v ? v : null; };
    const username = text("username"), name = text("name") ?? username;
    const p = snap.data()?.["plus"], plus = typeof p === "number" ? p : 0;
    if (name !== e.name || username !== e.username || plus !== e.plus) { e.name = name; e.username = username; e.plus = plus; e.subs.forEach((s) => s()); }
  }, () => {});
  return () => {
    e.subs.delete(f);
    // (Kept a little while: lists open and close often.)
    if (!e.subs.size) window.setTimeout(() => { if (!e.subs.size && e.stop) { e.stop(); e.stop = null; } }, 30000);
  };
}
/** A player's current name (or `fallback` until it's known). */
export function useLiveName(uid: string | null | undefined, fallback: string): string {
  const name = useSyncExternalStore(
    (f) => (uid ? subscribe(uid, f) : () => {}),
    () => (uid ? entry(uid).name : null),
  );
  return name ?? fallback;
}
/** A player's username (only their profile shows it), or null until it's known. */
export const useLiveUsername = (uid: string) => useSyncExternalStore((f) => subscribe(uid, f), () => entry(uid).username);
/** Whether a player has Bellmont Plus now (their gold badge). */
export function useLivePlus(uid: string | null | undefined): boolean {
  const until = useSyncExternalStore((f) => (uid ? subscribe(uid, f) : () => {}), () => (uid ? entry(uid).plus : 0));
  return until > serverNow();
}
/** A player's current name, never translated, with the gold badge of Bellmont Plus after it. */
export function LiveName({ uid, fallback, className }: { uid: string | null | undefined; fallback: string; className?: string }) {
  const name = useLiveName(uid, fallback), plus = useLivePlus(uid);
  return <span className={className} data-no-translate>{name}{plus && <PlusBadge />}</span>;
}
