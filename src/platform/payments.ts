// Buying restores: the same prices everywhere. The Google Play copy of the app pays through Google Play Billing only;
// everywhere else through Stripe only. Either way the server (push-worker) checks the payment and adds the restores
// (Firestore restores/<uid>, which the game itself can only lower).
import type { Account } from "./account";
import { auth } from "./firebase";
import { appKind, playStoreApp } from "@/lib/appKind";

export const ONE_PRICE = 0.75;
export type Deal = { restores: number; price: number };
// Four deals, each a set saving on the one-by-one price of 75¢ (21%, 23%, 25%, 28%), rounded to
// the cent. The same everywhere: the website, the Windows app and the Google Play copy (these are its US prices there).
export const DEALS: Deal[] = [{ restores: 5, price: 2.96 }, { restores: 10, price: 5.78 }, { restores: 15, price: 8.44 }, { restores: 20, price: 10.8 }];

const SERVER = "https://bellmont-push.bellmont-city.workers.dev";
export async function ask(path: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> } | null> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) return { status: 401, data: {} };
  const res = await fetch(`${SERVER}${path}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  return res ? { status: res.status, data: (await res.json().catch(() => null) as Record<string, unknown> | null) ?? {} } : null;
}

// ---------- Stripe (the website, the Windows app, the downloaded Android app; never the Google Play copy) ----------
// The player pays on Stripe's own page (cards are never typed into ours). The server (push-worker /stripe-start) sets
// the price; when it's paid, Stripe tells the server (/stripe-webhook) and the page asks too (/stripe-check): the
// restores are added once whichever comes first. A payment under way is remembered on the device, so coming back from
// Stripe's page — or opening the shop again — picks it up.
const PENDING = "bellmont-stripe-pending";
/** `plus`: for Bellmont Plus — its first month, or one paid ahead — instead of restores. */
export type PendingPayment = { id: string; uid: string; restores: number; at: number; plus?: PlusPay };
export type PlusPay = "month" | "ahead";
export function pendingPayment(account: Account): PendingPayment | null {
  if (playStoreApp()) return null;
  try {
    const p = JSON.parse(localStorage.getItem(PENDING) ?? "null") as PendingPayment | null;
    return p && typeof p.id === "string" && p.uid === account.id && Date.now() - p.at < 3 * 864e5 ? p : null;
  } catch { return null; }
}
export function forgetPayment() { try { localStorage.removeItem(PENDING); } catch { /* */ } }
/** Opens Stripe's page for a deal: in this tab (it comes back to the game), or from the Windows app in the computer's
 *  browser while the shop waits ("away"). */
export async function startPayment(account: Account, deal: Deal | PlusPay): Promise<{ ok: true; away: boolean } | { ok: false; error: string }> {
  if (playStoreApp()) return { ok: false, error: "Google Play can't be reached here. Nothing was charged." };
  const away = appKind() === "windows";
  const r = await ask("/stripe-start", { ...(typeof deal === "string" ? { plus: deal } : { restores: deal.restores }), away });
  if (r?.status === 401) return { ok: false, error: "Sign in again, then try again. You won't be charged twice." };
  if (r?.status === 503) return { ok: false, error: "Payments aren't available yet, so nothing was charged. Please try again later." };
  if (r?.status === 409) return { ok: false, error: r.data["error"] === "ahead" ? "Next month is already paid. You can pay for another one once it starts." : "Your membership has changed, so nothing was charged. Close this and look again." };
  const { id, url } = r?.data ?? {};
  if (r?.status !== 200 || typeof id !== "string" || typeof url !== "string" || !url.startsWith("https://")) return { ok: false, error: "Couldn't open the payment page. Nothing was charged. Please try again." };
  try { localStorage.setItem(PENDING, JSON.stringify({ id, uid: account.id, ...(typeof deal === "string" ? { restores: 0, plus: deal } : { restores: deal.restores }), at: Date.now() })); } catch { /* */ }
  if (away) window.open(url, "_blank"); else location.assign(url);
  return { ok: true, away };
}
/** How a payment went ("unknown": couldn't ask just now). Paid: the restores are on the account. */
export async function checkPayment(p: PendingPayment): Promise<"paid" | "processing" | "open" | "expired" | "unknown"> {
  const r = await ask("/stripe-check", { id: p.id });
  const st = r?.status === 200 ? r.data["state"] : null;
  if (st === "paid" || st === "expired") forgetPayment();
  return st === "paid" || st === "processing" || st === "open" || st === "expired" ? st : "unknown";
}

// ---------- Google Play Billing (the Android app installed from Google Play) ----------
// The Google Play copy sells its digital items only through Google Play Billing (the owner's choice: no Stripe or web link there; Google keeps 15%). The page reaches
// it through the Digital Goods API (prices, purchases) and Payment Request (the purchase sheet); the app's
// BillingService (android/) connects them. Each deal is a consumable in-app product in the Play Console with the id
// below; Google sets each country's price from it. After Google's sheet says paid, the game's server
// (push-worker POST /play-buy) asks Google whether that purchase is real and paid, adds the restores once
// (restores/<uid>), and only then is the purchase consumed (so it can be bought again); a purchase never confirmed is
// refunded by Google after 3 days.
const PLAY_METHOD = "https://play.google.com/billing";
export const playSku = (d: Deal | PlusPay) => (typeof d === "string" ? (d === "month" ? "bellmont_plus" : "plus_month") : `restores_${d.restores}`);
/** Google's own page for the subscription: cancelling it, or taking that back. */
export const PLAY_SUBSCRIPTION = "https://play.google.com/store/account/subscriptions?sku=bellmont_plus&package=bellmont.city";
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
/** The membership's price in the player's own money, as Google Play sells it. */
export async function playPlusPrice(): Promise<string | null> {
  const s = await playBilling(), it = (await s?.getDetails([playSku("month")]).catch(() => []))?.[0];
  if (!it) return null;
  try { return new Intl.NumberFormat(undefined, { style: "currency", currency: it.price.currency }).format(Number(it.price.value)); } catch { return `${it.price.currency} ${it.price.value}`; }
}
/** Tells the server about a paid purchase; it adds the restores once. True once they're on the account. */
async function confirmPlay(p: DGPurchase): Promise<{ ok: true } | { ok: false; error: string }> {
  const r = await ask("/play-buy", { token: p.purchaseToken, sku: p.itemId });
  if (r?.status === 401) return { ok: false, error: "Sign in again, then try again. You won't be charged twice." };
  if (r?.status === 200 && r.data["ok"]) return { ok: true };
  return { ok: false, error: r?.data["error"] === "not paid" ? "Google Play says this payment isn't complete yet. It's added as soon as it is." : "The payment went through but we couldn't add it to your account yet. Open the shop again later: it'll be added, and you won't be charged twice." };
}
/** Purchases paid but not yet added (the app closed mid-way): added now, then consumed. */
export async function finishPlayPurchases(): Promise<number> {
  const s = await playBilling();
  if (!s) return 0;
  let n = 0;
  for (const p of await s.listPurchases().catch(() => [] as DGPurchase[])) {
    // (The membership itself is never consumed; the server only looks at it again.)
    if (p.itemId === playSku("month")) { await confirmPlay(p); continue; }
    if (p.itemId === playSku("ahead")) { if ((await confirmPlay(p)).ok) await s.consume(p.purchaseToken).catch(() => {}); continue; }
    if (!DEALS.some((d) => playSku(d) === p.itemId)) continue;
    if ((await confirmPlay(p)).ok) { await s.consume(p.purchaseToken).catch(() => {}); n++; }
  }
  return n;
}
/** Buys a deal through Google Play (call from the tap itself: the sheet needs it). */
export async function buyWithPlay(deal: Deal | PlusPay): Promise<{ ok: true } | { ok: false; error: string; cancelled?: boolean }> {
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
  if (r.ok && deal !== "month") { const s = await playBilling(); await s?.consume(purchaseToken).catch(() => {}); }
  return r;
}
