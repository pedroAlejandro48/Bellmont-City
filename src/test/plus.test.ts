import { createHmac, generateKeyPairSync, createSign } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addWeekly, plusStart, plusTidy } from "@/game/plus";
import { newLife, readLife } from "@/game/life";
import { CLOTHES, LOYAL_CLOTHES, PLUS_CLOTHES } from "@/game/clothes";
import { PLUS_PRICE, plusDue, readPlus } from "@/platform/plus";
// @ts-expect-error (the Cloudflare worker: plain JavaScript)
import worker from "../../push-worker/index.js";

const UID = "player1234567890", DAY = 864e5, b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
const token = () => { const n = Math.floor(Date.now() / 1000), d = `${b64({ alg: "RS256", kid: "k" })}.${b64({ iss: "https://securetoken.google.com/bellmont-city", aud: "bellmont-city", sub: UID, user_id: UID, iat: n - 5, auth_time: n - 5, exp: n + 3000 })}`; return `${d}.${createSign("RSA-SHA256").update(d).sign(google.privateKey).toString("base64url")}`; };
const env = { STRIPE_SECRET_KEY: "sk_live_x", STRIPE_WEBHOOK_SECRET: "whsec_t", FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "bellmont-city", client_email: "a@b", private_key: google.privateKey.export({ type: "pkcs8", format: "pem" }), token_uri: "https://oauth2.googleapis.com/token" }), SUBS: { get: async () => null, put: async () => {}, delete: async () => {} } };
type F = Record<string, { stringValue?: string; integerValue?: string }>;
type Sub = { id: string; created: number; status: string; end: number; cancel: boolean; canceled_at: number | null; inv: string; livemode: boolean; amount: number };
let docs: Map<string, F>, vers: Map<string, number>, subs: Map<string, Sub>, sessions: Map<string, Record<string, unknown>>, forms: URLSearchParams[], play: Record<string, unknown>, playCalls: string[];
const ok = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
const T0 = Date.UTC(2027, 0, 10, 12), sec = (ms: number) => Math.floor(ms / 1000), addM = (ms: number, n: number) => { const d = new Date(ms); d.setUTCMonth(d.getUTCMonth() + n); return d.getTime(); };
const subJson = (s: Sub) => ({ id: s.id, created: s.created, status: s.status, livemode: s.livemode, metadata: { uid: UID, plus: "1" }, cancel_at_period_end: s.cancel, canceled_at: s.canceled_at, customer: "cus_1", items: { data: [{ current_period_end: sec(s.end), price: { unit_amount: s.amount, currency: "usd" } }] }, latest_invoice: { id: "in_1", status: s.inv } });
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 });
  docs = new Map([[`players/${UID}`, {}]]); vers = new Map(); subs = new Map(); sessions = new Map(); forms = []; play = {}; playCalls = [];
  vi.stubGlobal("fetch", async (u: string, i?: RequestInit) => {
    const path = u.split("/v1/").pop()!.split("?")[0]!, m = i?.method ?? "GET";
    if (u.includes("/jwk/")) return ok({ keys: [{ ...google.publicKey.export({ format: "jwk" }), kid: "k", alg: "RS256" }] });
    if (u.includes("oauth2.googleapis")) return ok({ access_token: "t", expires_in: 1e9 });
    if (u.includes("androidpublisher")) { if (m === "GET") return ok(play); playCalls.push(`${u.split(":").pop()} ${String(i?.body)}`); return ok({}); }
    if (u.includes("api.stripe.com")) {
      const f = new URLSearchParams(String(i?.body ?? ""));
      if (path === "checkout/sessions") { forms.push(f); return ok({ id: "cs_live_new", url: "https://checkout.stripe.com/x" }); }
      if (path.startsWith("checkout/sessions/")) return ok(sessions.get(path.split("/")[2]!));
      if (path === "subscriptions") return ok({ data: [...subs.values()].map(subJson) });
      if (path.startsWith("subscriptions/")) {
        const s = subs.get(path.split("/")[1]!)!;
        if (m === "DELETE") { s.status = "canceled"; s.canceled_at ??= sec(Date.now()); }
        if (f.has("cancel_at_period_end")) { if (s.status === "canceled") return ok({}, 400); s.cancel = f.get("cancel_at_period_end") === "true"; s.canceled_at = s.cancel ? sec(Date.now()) : null; }
        if (f.has("trial_end")) { s.end = Number(f.get("trial_end")) * 1000; s.status = "trialing"; }
        return ok(subJson(s));
      }
      return ok({});
    }
    const at = (n: string) => n.split("/documents/")[1] ?? "";
    if (u.endsWith(":commit")) {
      const { writes } = JSON.parse(String(i?.body));
      for (const w of writes) { const k = at(w.update.name), c = w.currentDocument; if (c.exists !== undefined && docs.has(k) !== c.exists) return ok({}, 409); if (c.updateTime && c.updateTime !== `v${vers.get(k)}`) return ok({}, 409); }
      for (const w of writes) { const k = at(w.update.name); docs.set(k, w.updateMask ? { ...docs.get(k), ...w.update.fields } : w.update.fields); vers.set(k, (vers.get(k) ?? 0) + 1); }
      return ok({});
    }
    const k = at(u);
    if (m === "DELETE") { docs.delete(k); return ok({}); }
    return docs.has(k) ? ok({ fields: docs.get(k), updateTime: `v${vers.get(k)}` }) : ok({}, 404);
  });
});
afterEach(() => vi.useRealTimers());
const plus = () => { const d = docs.get(`plus/${UID}`); return readPlus(d && Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.stringValue ?? Number(v.integerValue)])))!; };
const post = async (path: string, body: unknown) => { const r = await worker.fetch(new Request(`https://w${path}`, { method: "POST", headers: { Authorization: `Bearer ${token()}` }, body: JSON.stringify(body) }), env); return { status: r.status, data: await r.json() }; };
const hook = async (type: string, object: unknown) => { const raw = JSON.stringify({ type, data: { object } }), t = sec(Date.now()); return (await worker.fetch(new Request("https://w/stripe-webhook", { method: "POST", headers: { "Stripe-Signature": `t=${t},v1=${createHmac("sha256", "whsec_t").update(`${t}.${raw}`).digest("hex")}` }, body: raw }), env)).status; };
const go = (ms: number) => vi.setSystemTime(ms), sync = () => post("/plus", { act: "sync" });
const subscribe = async (id = "sub_1") => {
  subs.set(id, { id, created: sec(Date.now()), status: "active", end: addM(Date.now(), 1), cancel: false, canceled_at: null, inv: "paid", livemode: true, amount: 599 });
  sessions.set(`cs_live_${id}aaaa`, { id: `cs_live_${id}aaaa`, livemode: true, status: "complete", payment_status: "paid", metadata: { uid: UID, plus: "1" }, subscription: id });
  return post("/stripe-check", { id: `cs_live_${id}aaaa` });
};
const renewPaid = async (id = "sub_1") => { const s = subs.get(id)!; s.end = addM(s.end, 1); s.status = "active"; s.inv = "paid"; await hook("invoice.paid", { subscription: id }); };
const payAhead = async (n = 1) => { const s = { id: `cs_live_ahead${n}aaaa`, livemode: true, status: "complete", payment_status: "paid", currency: "usd", amount_subtotal: 599, amount_total: 599, metadata: { uid: UID, plus: "ahead" } }; sessions.set(s.id, s); await hook("checkout.session.completed", s); return post("/stripe-check", { id: s.id }); };

describe("Bellmont Plus on the server", () => {
  it("starts at $5.99 a month, set by the server", async () => {
    expect((await post("/stripe-start", { plus: "month", price: 1 })).status).toBe(200);
    expect(forms[0]!.get("line_items[0][price_data][unit_amount]")).toBe(String(Math.round(PLUS_PRICE * 100)));
    expect(forms[0]!.get("mode")).toBe("subscription"); expect(forms[0]!.get("line_items[0][price_data][recurring][interval]")).toBe("month");
    expect((await subscribe()).data).toMatchObject({ state: "paid", plus: "1" });
    expect(plus()).toMatchObject({ renew: true, left: 10, paid: addM(T0, 1), drops: [], loyal: 0 });
    expect(Number(docs.get(`players/${UID}`)!["plus"]!.integerValue)).toBe(plus().until);
    expect((await post("/stripe-start", { plus: "month" })).status).toBe(409);
  });
  it("gives $500 every 7 days, only while it renews; a renewal back on gives the next one", async () => {
    await subscribe(); go(T0 + 7 * DAY + 1); await sync(); expect(plus().drops).toEqual([T0 + 7 * DAY]);
    go(T0 + 8 * DAY); await post("/plus", { act: "cancel" }); expect(plus()).toMatchObject({ renew: false, paid: addM(T0, 1), until: addM(T0, 1) });
    go(T0 + 15 * DAY); await sync(); expect(plus().drops).toHaveLength(1);
    await post("/plus", { act: "renew" }); expect(plus().renew).toBe(true); expect(plus().nextDrop).toBe(T0 + 21 * DAY);
    go(T0 + 21 * DAY + 1); await sync(); expect(plus().drops).toEqual([T0 + 7 * DAY, T0 + 21 * DAY]);
  });
  it("a reward earned before cancelling still counts, even if nobody asked in between", async () => {
    await subscribe(); go(T0 + 9 * DAY); await post("/plus", { act: "cancel" }); expect(plus().drops).toEqual([T0 + 7 * DAY]);
  });
  it("cancelled: lasts to the end of the month, then it's over and can be bought again", async () => {
    await subscribe(); await post("/plus", { act: "cancel" }); go(addM(T0, 1) + 1000); subs.get("sub_1")!.status = "canceled"; await hook("customer.subscription.deleted", subJson(subs.get("sub_1")!));
    expect(plus().until).toBe(addM(T0, 1)); expect((await post("/plus", { act: "renew" })).data.error).toBe("ended");
    expect((await post("/stripe-start", { plus: "month" })).status).toBe(200);
    await subscribe("sub_2"); expect(plus()).toMatchObject({ renew: true, left: 10, failed: false });
  });
  it("the month's restores go back to 10 when the renewal is paid, never more", async () => {
    await subscribe(); docs.get(`plus/${UID}`)!["left"] = { integerValue: "3" }; go(addM(T0, 1) + 1000);
    subs.get("sub_1")!.inv = "draft"; subs.get("sub_1")!.end = addM(T0, 2); await sync(); expect(plus()).toMatchObject({ left: 3, paid: addM(T0, 1) });
    subs.get("sub_1")!.end = addM(T0, 1); await renewPaid(); expect(plus()).toMatchObject({ left: 10, paid: addM(T0, 2) });
  });
  it("a payment that fails cancels it for good", async () => {
    await subscribe(); go(addM(T0, 1) + 3600e3); Object.assign(subs.get("sub_1")!, { status: "past_due", inv: "open", end: addM(T0, 2) }); await hook("invoice.payment_failed", { parent: { subscription_details: { subscription: "sub_1" } } });
    expect(subs.get("sub_1")!.status).toBe("canceled"); expect(plus()).toMatchObject({ renew: false, failed: true, until: addM(T0, 1) });
    await hook("customer.subscription.deleted", subJson(subs.get("sub_1")!)); expect(plus().failed).toBe(true);
  });
  it("a month paid ahead moves the next charge, counts once and stays after cancelling", async () => {
    await subscribe(); expect((await post("/stripe-start", { plus: "ahead" })).status).toBe(200);
    await payAhead(); expect(plus().paid).toBe(addM(T0, 2)); expect(subs.get("sub_1")!.end).toBe(addM(T0, 2));
    expect((await post("/stripe-start", { plus: "ahead" })).data.error).toBe("ahead");
    go(T0 + DAY); await post("/plus", { act: "cancel" }); expect(plus()).toMatchObject({ renew: false, until: addM(T0, 2) });
    go(addM(T0, 1) + 1000); docs.get(`plus/${UID}`)!["left"] = { integerValue: "0" }; await sync(); expect(plus().left).toBe(10);
  });
  it("a loyalty item every 3 months in a row; a gap starts the count again, what was earned stays", async () => {
    await subscribe();
    for (let m = 1; m <= 3; m++) { go(addM(T0, m) + 1000); expect(plus().loyal).toBe(0); await renewPaid(); }
    expect(plus().loyal).toBe(1);
    await post("/plus", { act: "cancel" }); go(addM(T0, 6)); await sync(); expect(plus().loyal).toBe(1);
    await subscribe("sub_2"); expect(plus()).toMatchObject({ loyal: 1, nextLoyal: addM(T0, 9) }); expect(plus().drops.length).toBeGreaterThan(8);
  });
  it("a refund ends it; a refunded month ahead only takes that month off, once", async () => {
    await subscribe(); await payAhead(); const ch = { id: "ch_1", livemode: true, refunded: true, customer: "cus_1", metadata: { uid: UID, plus: "ahead" } };
    await hook("charge.refunded", ch); await hook("charge.refunded", ch); expect(plus()).toMatchObject({ paid: addM(T0, 1), renew: true, left: 10 }); expect(subs.get("sub_1")!.end).toBe(addM(T0, 1));
    await hook("charge.refunded", { ...ch, id: "ch_2", metadata: {} }); expect(plus()).toMatchObject({ renew: false, left: 0 }); expect(plus().until).toBeLessThanOrEqual(Date.now()); expect(subs.get("sub_1")!.status).toBe("canceled");
  });
  it("two subscriptions never run side by side; test or wrong-price ones count for nothing", async () => {
    await subscribe(); go(T0 + 60e3); await subscribe("sub_2"); expect(subs.get("sub_1")!.status).toBe("canceled"); expect(plus()).toMatchObject({ renew: true, paid: addM(T0, 2) });
    docs.delete(`plus/${UID}`); subs.set("sub_3", { ...subs.get("sub_2")!, id: "sub_3", livemode: false }); await hook("invoice.paid", { subscription: "sub_3" });
    subs.set("sub_4", { ...subs.get("sub_2")!, id: "sub_4", amount: 1 }); await hook("invoice.paid", { subscription: "sub_4" }); expect(docs.has(`plus/${UID}`)).toBe(false);
  });
  it("deleting the account stops it", async () => { await subscribe(); expect((await post("/plus", { act: "delete" })).status).toBe(200); expect(subs.get("sub_1")!.status).toBe("canceled"); await hook("customer.subscription.deleted", subJson(subs.get("sub_1")!)); expect(docs.has(`plus/${UID}`)).toBe(false); });
  it("Google Play: bought, acknowledged, cancelled there, paid ahead", async () => {
    const set = (o = {}) => { play = { subscriptionState: "SUBSCRIPTION_STATE_ACTIVE", startTime: new Date(T0).toISOString(), acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING", lineItems: [{ productId: "bellmont_plus", expiryTime: new Date(addM(T0, 1)).toISOString(), autoRenewingPlan: { autoRenewEnabled: true } }], ...o }; };
    set(); expect((await post("/play-buy", { sku: "bellmont_plus", token: "tok_1234567890" })).status).toBe(200);
    expect(plus()).toMatchObject({ src: "play", renew: true, left: 10, paid: addM(T0, 1) }); expect(playCalls.some((c) => c.startsWith("acknowledge"))).toBe(true);
    expect((await post("/plus", { act: "cancel" })).data.error).toBe("play");
    go(T0 + 10 * DAY); set({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED", canceledStateContext: { userInitiatedCancellation: { cancelTime: new Date(T0 + 5 * DAY).toISOString() } } }); await sync();
    expect(plus()).toMatchObject({ renew: false, drops: [], until: addM(T0, 1) });
  });
});

describe("Bellmont Plus in a world", () => {
  it("weekly money reaches every life that was already there, once; later ones only get the next", () => {
    const old = readLife({ bank: 10, gifts: 1 }), young = newLife(); young.plusAt = 150;
    expect(addWeekly(old, [100, 200], 3)).toBe(1000); expect(old.bank).toBe(1010); expect(addWeekly(old, [100, 200], 3)).toBe(0);
    expect(addWeekly(young, [100], 1)).toBe(0); expect(addWeekly(young, [100, 200], 1)).toBe(500);
    expect(readLife(JSON.parse(JSON.stringify(old))).plusAt).toBe(200);
  });
  it("a new start has $500 more only with it", () => { const s = { cash: 200 } as Parameters<typeof plusStart>[0]; expect(plusStart(s, true).cash).toBe(700); expect(plusStart(s, false).cash).toBe(200); });
  it("its clothes and colours go when it ends, and stay after 3 months", () => {
    const mk = () => { const l = newLife(); l.wearing = [1, PLUS_CLOTHES[0]!, LOYAL_CLOTHES[0]!]; l.cars[0]!.unplus = l.cars[0]!.model; l.cars[0]!.model = "metro@#d4a017"; return l; };
    const a = mk(); plusTidy(a, false, 0); expect(a.wearing).toEqual([1]); expect(a.cars[0]!.unplus).toBeUndefined(); expect(a.cars[0]!.model).not.toContain("@");
    const b = mk(); expect(plusTidy(b, false, 1)).toBe(false); expect(b.wearing).toHaveLength(3);
    const c = mk(); plusTidy(c, true, 0); expect(c.wearing).toEqual([1, PLUS_CLOTHES[0]]); expect(c.cars[0]!.model).toContain("@");
    for (const n of [...PLUS_CLOTHES, ...LOYAL_CLOTHES]) expect(CLOTHES.some((p) => p.n === n)).toBe(false);
  });
  it("knows when to look again", () => { const p = readPlus({ renew: 1, paid: 100 * DAY, refill: 100 * DAY, nextDrop: 7 * DAY, nextLoyal: 200 * DAY, until: 100 * DAY })!; expect(plusDue(p)).toBe(7 * DAY); expect(plusDue({ ...p, renew: false })).toBe(Infinity); });
});
