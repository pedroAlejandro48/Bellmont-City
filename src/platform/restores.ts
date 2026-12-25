// Restores (game/restore.ts): how many a player has. Accounts: Firestore restores/<uid> { count } — created with the
// free FREE_RESTORES, and the player may only take one away at a time (firestore.rules); bought ones are added by
// the payment server only. Guests: this browser (localStorage). Each is kept on the device too, so it shows at once.
import { useEffect, useState } from "react";
import { doc, increment, onSnapshot, setDoc, updateDoc } from "firebase/firestore";
import { firestore } from "./firebase";
import type { Account } from "./account";
import { plusRestores, spendPlusRestore, onPlusChange } from "./plus";

export const FREE_RESTORES = 5;
const GUEST = "bellmont-restores-guest";
const kept = (uid: string) => `bellmont-restores:${uid}`;
const listeners = new Set<() => void>();
const changed = () => { for (const f of listeners) f(); };

function readNum(k: string): number | null { try { const v = localStorage.getItem(k); return v === null ? null : Math.max(0, Math.floor(Number(v)) || 0); } catch { return null; } }
function writeNum(k: string, n: number) { try { localStorage.setItem(k, String(n)); } catch { /* */ } changed(); }

/** Restores now (as far as this device knows): this month's from Bellmont Plus, and their own. */
export function restoreCount(account: Account | null): number { return ownRestores(account) + plusRestores(account); }
/** The free and bought ones, which never run out by themselves. */
export function ownRestores(account: Account | null): number {
  if (!account) return readNum(GUEST) ?? FREE_RESTORES;
  return readNum(kept(account.id)) ?? FREE_RESTORES;
}

/** Follows the account's restores (giving the free ones to an account that has none yet). */
export function watchRestores(account: Account) {
  const ref = doc(firestore, "restores", account.id);
  return onSnapshot(ref, (s) => {
    if (s.exists()) { const c = Number(s.data()["count"]); if (Number.isFinite(c)) writeNum(kept(account.id), Math.max(0, Math.floor(c))); return; }
    if (s.metadata.fromCache) return;
    void setDoc(ref, { count: FREE_RESTORES }).catch(() => {});
  }, () => {});
}

/** Uses one restore; false if there are none. */
export function spendRestore(account: Account | null): boolean {
  // (This month's first: those go back to 10 anyway.)
  if (account && spendPlusRestore(account)) return true;
  const n = ownRestores(account);
  if (n <= 0) return false;
  if (!account) { writeNum(GUEST, n - 1); return true; }
  writeNum(kept(account.id), n - 1);
  void updateDoc(doc(firestore, "restores", account.id), { count: increment(-1) }).catch(() => {});
  return true;
}

/** The restores count, kept up to date (and followed from the server for an account). */
export function useRestores(account: Account | null) {
  const [n, setN] = useState(() => restoreCount(account));
  useEffect(() => {
    const f = () => setN(restoreCount(account));
    listeners.add(f); f();
    const plus = onPlusChange(f);
    const stop = account ? watchRestores(account) : undefined;
    return () => { listeners.delete(f); plus(); stop?.(); };
  }, [account]);
  return n;
}
