// Buying restores. Prices: one restore is ONE_PRICE; every deal of five or more charges for only four in five.
// The payment itself has to go through a payment provider (cards, Google Pay, Apple Pay, PayPal, Cash App Pay) and be
// confirmed by a server, which then adds the restores (Firestore restores/<uid>, which the game itself can only
// lower). That provider isn't connected yet (PAYMENTS_READY), so every attempt answers that nothing was charged.
import type { Account } from "./account";

export const ONE_PRICE = 0.5;
export type Deal = { restores: number; price: number };
/** Six deals: 5 for the price of 4, 10 for 8, 15 for 12, 20 for 16, 25 for 20, 50 for 40 (rounded to .99). */
// Four deals, each a set saving on the one-by-one price of 50¢ (21%, 23%, 25%, 28%), rounded to the cent.
export const DEALS: Deal[] = [{ restores: 5, price: 1.98 }, { restores: 10, price: 3.85 }, { restores: 15, price: 5.63 }, { restores: 20, price: 7.2 }];
export type PayMethod = "card" | "google" | "apple" | "paypal" | "cashapp";

const PAYMENTS_READY = false;

/** Pays for a deal; resolves once the payment is authorized (restores added) or refused (why). */
export async function buyRestores(account: Account, deal: Deal, method: PayMethod): Promise<{ ok: true } | { ok: false; error: string }> {
  void account; void deal; void method;
  await new Promise((r) => setTimeout(r, 900));
  if (!PAYMENTS_READY) return { ok: false, error: "Payments aren't available yet, so nothing was charged. Please try again later." };
  return { ok: false, error: "The payment was declined." };
}
