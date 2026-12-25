// Bellmont Plus: the monthly membership (plus/<uid>, written by the payment server: push-worker). Followed live and
// kept on the device, so it shows at once; the server is asked to look again (POST /plus) whenever something comes due
// — a weekly reward, the month's restores, a renewal.
import { useEffect, useState } from "react";
import { doc, increment, onSnapshot, updateDoc } from "firebase/firestore";
import { firestore } from "./firebase";
import { serverNow } from "@/lib/serverTime";
import { ask } from "./payments";
import type { Account } from "./account";

export const PLUS_PRICE = 5.99, PLUS_RESTORES = 10;
export type Plus = {
  src: "stripe" | "play" | ""; /** Paid up to then; the perks last until `until` (a few hours more while it renews). */ paid: number; until: number;
  /** It renews by itself (false: cancelled). */ renew: boolean; /** Ended by a payment that didn't go through. */ failed: boolean;
  /** This month's restores left, and when they go back to 10. */ left: number; refill: number;
  /** When each weekly reward was given, and the next one. */ drops: number[]; nextDrop: number;
  /** Loyalty rewards so far (one every 3 months in a row), and the next one. */ loyal: number; nextLoyal: number;
};
const kept = (uid: string) => `bellmont-plus:${uid}`;
export function readPlus(v: unknown): Plus | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>, n = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? o[k] as number : 0);
  const drops = Array.isArray(o["drops"]) ? o["drops"] : String(o["drops"] ?? "").split(",").filter(Boolean);
  return { src: o["src"] === "stripe" || o["src"] === "play" ? o["src"] : "", paid: n("paid"), until: n("until"), renew: !!o["renew"], failed: !!o["failed"], left: Math.max(0, n("left")), refill: n("refill"), drops: drops.map(Number).filter((t) => t > 0), nextDrop: n("nextDrop"), loyal: n("loyal"), nextLoyal: n("nextLoyal") };
}

let of: { uid: string; plus: Plus | null; /** The server has answered (not just the device's copy). */ sure: boolean } | null = null;
const listeners = new Set<() => void>();
export const onPlusChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const load = (uid: string) => { try { return readPlus(JSON.parse(localStorage.getItem(kept(uid)) ?? "null")); } catch { return null; } };
function set(uid: string, plus: Plus | null, sure: boolean) {
  of = { uid, plus, sure };
  try { if (plus) localStorage.setItem(kept(uid), JSON.stringify(plus)); else localStorage.removeItem(kept(uid)); } catch { /* */ }
  for (const f of listeners) f();
}
/** The membership as this device knows it (null: never had one). */
export function plusOf(account: Pick<Account, "id"> | null | undefined): Plus | null {
  if (!account) return null;
  return of?.uid === account.id ? of.plus : load(account.id);
}
/** Whether what plusOf says has come from the server since opening. */
export const plusSure = (account: Pick<Account, "id"> | null | undefined) => !!account && of?.uid === account.id && of.sure;
export const plusActive = (p: Plus | null) => !!p && serverNow() < p.until;
/** This month's restores left. */
export function plusRestores(account: Account | null): number { const p = plusOf(account); return p && plusActive(p) ? p.left : 0; }
export function spendPlusRestore(account: Account): boolean {
  const p = plusOf(account);
  if (!p || !plusActive(p) || p.left <= 0) return false;
  set(account.id, { ...p, left: p.left - 1 }, plusSure(account));
  void updateDoc(doc(firestore, "plus", account.id), { left: increment(-1) }).catch(() => {});
  return true;
}

export const syncPlus = () => ask("/plus", { act: "sync" });
/** When something next comes due. */
export function plusDue(p: Plus): number {
  const at = [Infinity];
  if (p.renew) at.push(p.nextDrop < p.paid ? p.nextDrop : p.paid, p.paid);
  if (p.refill < p.paid - 864e5) at.push(p.refill);
  if (p.nextLoyal <= p.paid + 2 * 864e5) at.push(p.nextLoyal);
  return Math.min(...at);
}
/** Follows the account's membership while the game is open. */
export function followPlus(account: Account) {
  const uid = account.id;
  let timer = 0, asked = 0;
  const plan = () => {
    window.clearTimeout(timer);
    const p = plusOf(account);
    if (!p) return;
    // (Asked again at most every 5 minutes: a renewal's payment can take an hour. Also when it ends, to show it.)
    const now = serverNow(), due = plusDue(p), ends = p.until > now ? p.until : Infinity;
    const wait = Math.min(due <= now ? Math.max(0, asked + 5 * 60e3 - now) : due - now, ends - now, 6 * 3600e3);
    timer = window.setTimeout(() => {
      const t = serverNow();
      if (plusDue(p) <= t) { asked = t; void syncPlus(); }
      for (const f of listeners) f();
      plan();
    }, wait + 500);
  };
  if (of?.uid !== uid) set(uid, load(uid), false);
  // (Google Play doesn't tell the server about a cancellation: it looks again on each opening.)
  if (plusOf(account)?.src === "play") void syncPlus();
  plan();
  const stop = onSnapshot(doc(firestore, "plus", uid), (s) => {
    if (!s.exists() && s.metadata.fromCache) return;
    set(uid, s.exists() ? readPlus(s.data()) : null, !s.metadata.fromCache || plusSure(account)); plan();
  }, () => {});
  return () => { stop(); window.clearTimeout(timer); };
}
export function usePlus(account: Account | null): Plus | null {
  const [p, setP] = useState(() => plusOf(account));
  const [, tick] = useState(0);
  useEffect(() => { const f = () => { setP(plusOf(account)); tick((n) => n + 1); }; f(); return onPlusChange(f); }, [account]);
  return p;
}
/** Cancels the renewal, or takes that back. */
export async function changePlus(act: "cancel" | "renew"): Promise<string | null> {
  const r = await ask("/plus", { act });
  if (r?.status === 200) return null;
  if (r?.status === 401) return "Sign in again, then try again.";
  if (r?.data["error"] === "ended") { void syncPlus(); return "This subscription has already ended. You can subscribe again."; }
  return act === "cancel" ? "Couldn't cancel it just now, so it still renews. Please try again." : "Couldn't renew it just now. Nothing was charged. Please try again.";
}
/** Before the account is deleted: the subscription stops for good. False if that couldn't be done. */
export async function closePlus(): Promise<boolean> { return (await ask("/plus", { act: "delete" }))?.status === 200; }
