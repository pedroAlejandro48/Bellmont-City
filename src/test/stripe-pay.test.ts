import { createHmac, generateKeyPairSync } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEALS } from "@/platform/payments";
// @ts-expect-error (the Cloudflare worker: plain JavaScript)
import worker from "../../push-worker/index.js";

const UID = "player1234567890", b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
const google = generateKeyPairSync("rsa", { modulusLength: 2048 });
const { createSign } = await import("node:crypto");
const idToken = (uid: string) => {
  const now = Math.floor(Date.now() / 1000), d = `${b64({ alg: "RS256", kid: "k" })}.${b64({ iss: "https://securetoken.google.com/bellmont-city", aud: "bellmont-city", sub: uid, user_id: uid, iat: now - 5, auth_time: now - 5, exp: now + 3000 })}`;
  return `${d}.${createSign("RSA-SHA256").update(d).sign(google.privateKey).toString("base64url")}`;
};
const WH = "whsec_test";
const env = (over = {}) => ({ STRIPE_SECRET_KEY: "sk_live_x", STRIPE_WEBHOOK_SECRET: WH, FCM_SERVICE_ACCOUNT: JSON.stringify({ project_id: "bellmont-city", client_email: "a@b", private_key: google.privateKey.export({ type: "pkcs8", format: "pem" }), token_uri: "https://oauth2.googleapis.com/token" }), SUBS: { get: async () => null, put: async () => {}, delete: async () => {} }, ...over });
let docs: Map<string, Record<string, { stringValue?: string; integerValue?: string }>>, session: Record<string, unknown>, sent: URLSearchParams | null;
const ok = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
beforeEach(() => {
  docs = new Map([[`restores/${UID}`, { count: { integerValue: "2" } }]]); sent = null;
  session = { id: "cs_live_abcdefghijkl", livemode: true, status: "complete", payment_status: "paid", currency: "usd", amount_subtotal: 1080, amount_total: 1080, metadata: { uid: UID, restores: "20" } };
  vi.stubGlobal("fetch", async (u: string, init?: RequestInit) => {
    if (u.includes("/jwk/")) return ok({ keys: [{ ...google.publicKey.export({ format: "jwk" }), kid: "k", alg: "RS256" }] });
    if (u.includes("oauth2.googleapis.com")) return ok({ access_token: "t", expires_in: 3600 });
    if (u.endsWith("/v1/checkout/sessions")) { sent = new URLSearchParams(String(init?.body)); return ok({ id: "cs_live_abcdefghijkl", url: "https://checkout.stripe.com/c/x" }); }
    if (u.includes("/v1/checkout/sessions/")) return ok(session);
    if (u.endsWith(":commit")) {
      const { writes } = JSON.parse(String(init?.body)), at = (n: string) => n.split("/documents/")[1] ?? "";
      for (const w of writes) if (docs.has(at(w.update?.name ?? w.transform.document)) !== w.currentDocument.exists) return ok({}, 409);
      for (const w of writes) {
        if (w.update) docs.set(at(w.update.name), w.update.fields);
        else { const d = docs.get(at(w.transform.document))!; d["count"] = { integerValue: String(Number(d["count"]?.integerValue) + Number(w.transform.fieldTransforms[0].increment.integerValue)) }; }
      }
      return ok({});
    }
    const d = docs.get(u.split("/documents/")[1] ?? ""); return d ? ok({ fields: d }) : ok({}, 404);
  });
});
const count = (uid = UID) => Number(docs.get(`restores/${uid}`)?.["count"]?.integerValue);
const post = async (path: string, body: unknown, e = env(), uid = UID) => { const r = await worker.fetch(new Request(`https://w${path}`, { method: "POST", headers: { Authorization: `Bearer ${idToken(uid)}` }, body: JSON.stringify(body) }), e); return { status: r.status, data: await r.json() }; };
const hook = async (type = "checkout.session.completed", secret = WH, t = Math.floor(Date.now() / 1000)) => {
  const raw = JSON.stringify({ type, data: { object: session } });
  return (await worker.fetch(new Request("https://w/stripe-webhook", { method: "POST", headers: { "Stripe-Signature": `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}` }, body: raw }), env())).status;
};

describe("paying with Stripe", () => {
  it("charges exactly the shop's prices, set by the server", async () => {
    for (const d of DEALS) {
      const r = await post("/stripe-start", { restores: d.restores, price: 0.01 });
      expect(r.data.url).toContain("https://checkout.stripe.com/");
      expect(sent!.get("line_items[0][price_data][unit_amount]")).toBe(String(Math.round(d.price * 100)));
      expect(sent!.get("metadata[uid]")).toBe(UID);
    }
    expect((await post("/stripe-start", { restores: 1000 })).status).toBe(400);
  });
  it("adds the restores once, however many times it's told", async () => {
    const all = await Promise.all([hook(), hook(), post("/stripe-check", { id: session["id"] }), post("/stripe-check", { id: session["id"] })]);
    expect(all.slice(0, 2)).toEqual([200, 200]);
    expect((all[2] as { data: unknown }).data).toMatchObject({ state: "paid", restores: 20 });
    expect(count()).toBe(22);
  });
  it("starts an account without a count from the free ones", async () => { docs.clear(); await hook(); expect(count()).toBe(25); });
  it("adds nothing for unpaid, test, wrong-price or forged payments", async () => {
    session["payment_status"] = "unpaid"; await hook(); expect((await post("/stripe-check", { id: session["id"] })).data.state).toBe("processing");
    session["payment_status"] = "paid"; session["livemode"] = false; await hook();
    session["livemode"] = true; session["amount_subtotal"] = 100; await hook();
    session["amount_subtotal"] = 1080;
    expect(await hook(undefined, "whsec_other")).toBe(400);
    expect(await hook(undefined, WH, Math.floor(Date.now() / 1000) - 3600)).toBe(400);
    expect((await post("/stripe-check", { id: session["id"] }, env(), "someoneelse12345")).status).toBe(403);
    expect(count()).toBe(2);
  });
  it("counts a payment made in the player's own currency, at our price only", async () => {
    Object.assign(session, { currency: "brl", amount_subtotal: 5900, amount_total: 5900, currency_conversion: { source_currency: "usd", amount_subtotal: 1080, amount_total: 1080, fx_rate: "5.46" } });
    await hook(); expect(count()).toBe(22);
    session["id"] = "cs_live_cheaper12345"; session["currency_conversion"] = { source_currency: "usd", amount_subtotal: 100 }; await hook(); expect(count()).toBe(22);
  });
  it("says it isn't set up without a live key", async () => {
    for (const k of [undefined, "sk_test_x"]) expect((await post("/stripe-start", { restores: 5 }, env({ STRIPE_SECRET_KEY: k }))).status).toBe(503);
  });
});
