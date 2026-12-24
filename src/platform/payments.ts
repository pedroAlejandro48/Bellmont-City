// Buying restores. Prices: one restore is ONE_PRICE; every deal of five or more charges for only four in five.
// The payment itself has to go through a payment provider (cards, Google Pay, Apple Pay, PayPal, Cash App Pay) and be
// confirmed by a server, which then adds the restores (Firestore restores/<uid>, which the game itself can only
// lower). That provider isn't connected yet (PAYMENTS_READY), so every attempt answers that nothing was charged.
import type { Account } from "./account";

export const ONE_PRICE = 0.25;
export type Deal = { restores: number; price: number };
/** Six deals: 5 for the price of 4, 10 for 8, 15 for 12, 20 for 16, 25 for 20, 50 for 40 (rounded to .99). */
export const DEALS: Deal[] = [5, 10, 15, 20, 25, 50].map((n) => ({ restores: n, price: Math.round((n * 0.8 * ONE_PRICE - 0.01) * 100) / 100 }));
export type PayMethod = "card" | "google" | "apple" | "paypal" | "cashapp";

const PAYMENTS_READY = false;

/** Pays for a deal; resolves once the payment is authorized (restores added) or refused (why). */
export async function buyRestores(account: Account, deal: Deal, method: PayMethod): Promise<{ ok: true } | { ok: false; error: string }> {
  void account; void deal; void method;
  await new Promise((r) => setTimeout(r, 900));
  if (!PAYMENTS_READY) return { ok: false, error: "Payments aren't available yet, so nothing was charged. Please try again later." };
  return { ok: false, error: "The payment was declined." };
}
