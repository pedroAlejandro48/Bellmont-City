// Buying restores. Prices: one restore is ONE_PRICE; every deal of five or more charges for only four in five.
// The payment itself has to go through a payment provider (cards, Google Pay, Apple Pay, PayPal, Cash App Pay) and be
// confirmed by a server, which then adds the restores (Firestore restores/<uid>, which the game itself can only
// lower). That provider isn't connected yet (PAYMENTS_READY), so every attempt answers that nothing was charged.
import type { Account } from "./account";
import { auth } from "./firebase";
import { playStoreApp } from "@/lib/appKind";

export const ONE_PRICE = 0.5;
export type Deal = { restores: number; price: number };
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

// ---------- Google Play Billing (the Android app installed from Google Play) ----------
// Google's rules: an app from Google Play sells its digital items only through Google Play Billing. The page reaches
// it through the Digital Goods API (prices, purchases) and Payment Request (the purchase sheet); the app's
// BillingService (android/) connects them. Each deal is a consumable in-app product in the Play Console with the id
// below; Google sets each country's price from it. After Google's sheet says paid, the game's server
// (push-worker POST /play-buy) asks Google whether that purchase is real and paid, adds the restores once
// (restores/<uid>), and only then is the purchase consumed (so it can be bought again); a purchase never confirmed is
// refunded by Google after 3 days.
const PLAY_METHOD = "https://play.google.com/billing";
const SERVER = "https://bellmont-push.bellmont-city.workers.dev";
export const playSku = (d: Deal) => `restores_${d.restores}`;
/** The US prices to set in the Play Console: Google keeps 15%, so each is raised to leave the same as the website's
 *  price after Stripe's 2.9% + 30¢ (price × 0.971 − 0.30, over 0.85, rounded up to the cent). The 5-restore deal
 *  stays $1.98: on Google Play it already leaves more than Stripe would (Stripe's fixed 30¢ weighs on small sales). */
export const PLAY_USD: Record<number, number> = { 5: 1.98, 10: 4.05, 15: 6.08, 20: 7.88 };
type DGItem = { itemId: string; price: { currency: string; value: string } };
type DGPurchase = { itemId: string; purchaseToken: string };
type DGService = { getDetails(ids: string[]): Promise<DGItem[]>; listPurchases(): Promise<DGPurchase[]>; consume(token: string): Promise<void> };
let service: Promise<DGService | null> | null = null;
/** Google Play's billing, in the Play copy of the app (null elsewhere, or if Google Play can't be reached). */
export function playBilling(): Promise<DGService | null> {
  if (!playStoreApp()) return Promise.resolve(null);
  const get = (window as unknown as { getDigitalGoodsService?: (m: string) => Promise<DGService> }).getDigitalGoodsService;
  if (!get) return Promise.resolve(null);
  service ??= get(PLAY_METHOD).catch(() => null);
  return service;
}
/** Each deal's price in the player's own money, as Google Play sells it (restores count → e.g. "R$ 9,90"). */
export async function playPrices(): Promise<Map<number, { text: string; value: number; currency: string }>> {
  const out = new Map<number, { text: string; value: number; currency: string }>();
  const s = await playBilling();
  if (!s) return out;
  const items = await s.getDetails(DEALS.map(playSku)).catch(() => [] as DGItem[]);
  for (const d of DEALS) {
    const it = items.find((i) => i.itemId === playSku(d));
    if (!it) continue;
    const value = Number(it.price.value);
    let text = `${it.price.currency} ${it.price.value}`;
    try { text = new Intl.NumberFormat(undefined, { style: "currency", currency: it.price.currency }).format(value); } catch { /* */ }
    out.set(d.restores, { text, value, currency: it.price.currency });
  }
  return out;
}
/** Tells the server about a paid purchase; it adds the restores once. True once they're on the account. */
async function confirmPlay(p: DGPurchase): Promise<{ ok: true } | { ok: false; error: string }> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) return { ok: false, error: "Sign in again, then try again. You won't be charged twice." };
  const res = await fetch(`${SERVER}/play-buy`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ token: p.purchaseToken, sku: p.itemId }) }).catch(() => null);
  const j = res ? await res.json().catch(() => null) as { ok?: boolean; error?: string } | null : null;
  if (res?.ok && j?.ok) return { ok: true };
  return { ok: false, error: j?.error === "not paid" ? "Google Play says this payment isn't complete yet. The restores are added as soon as it is." : "The payment went through but we couldn't add the restores yet. Open the shop again later: they'll be added, and you won't be charged twice." };
}
/** Purchases paid but not yet added (the app closed mid-way): added now, then consumed. */
export async function finishPlayPurchases(): Promise<number> {
  const s = await playBilling();
  if (!s) return 0;
  let n = 0;
  for (const p of await s.listPurchases().catch(() => [] as DGPurchase[])) {
    if (!DEALS.some((d) => playSku(d) === p.itemId)) continue;
    if ((await confirmPlay(p)).ok) { await s.consume(p.purchaseToken).catch(() => {}); n++; }
  }
  return n;
}
/** Buys a deal through Google Play (call from the tap itself: the sheet needs it). */
export async function buyWithPlay(deal: Deal): Promise<{ ok: true } | { ok: false; error: string; cancelled?: boolean }> {
  if (!("PaymentRequest" in window)) return { ok: false, error: "Google Play can't be reached here. Nothing was charged." };
  let request: PaymentRequest;
  try {
    request = new PaymentRequest([{ supportedMethods: PLAY_METHOD, data: { sku: playSku(deal) } }], { total: { label: "Total", amount: { currency: "USD", value: "0" } } });
  } catch { return { ok: false, error: "Google Play can't be reached here. Nothing was charged." }; }
  let response: PaymentResponse;
  try { response = await request.show(); } catch { return { ok: false, error: "The payment was cancelled. Nothing was charged.", cancelled: true }; }
  const purchaseToken = (response.details as { purchaseToken?: string; token?: string })?.purchaseToken ?? (response.details as { token?: string })?.token;
  if (!purchaseToken) { await response.complete("fail").catch(() => {}); return { ok: false, error: "Google Play didn't confirm the payment. Nothing was charged." }; }
  const r = await confirmPlay({ itemId: playSku(deal), purchaseToken });
  await response.complete(r.ok ? "success" : "fail").catch(() => {});
  if (r.ok) { const s = await playBilling(); await s?.consume(purchaseToken).catch(() => {}); }
  return r;
}
