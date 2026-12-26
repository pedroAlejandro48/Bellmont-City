// Bellmont City's notification sender (a Cloudflare Worker, free plan): the game asks it to tell a player that
// someone sent them a friend request, accepted theirs, or invited them to a room; it checks that really happened
// (in Firestore), then sends a Web Push notification to each phone/computer that player registered — so it arrives
// even with the game closed. Deployed by scripts/deploy-push.sh.
//
// POST /notify  { type: "request" | "accepted" | "invite", to: <uid>, code?: <room> }
//   Authorization: Bearer <the sender's Firebase ID token>
// POST /subscribe { endpoint, p256dh, auth, app? }  (a device registering for its player's notifications;
//   app: "android" | "windows" when it's one of the game's apps)
// POST /app { app }  (the player opened one of the apps)    POST /status → { hasApp }
// A player who opened the Android app in the last 30 days gets pushes only on it and on browsers on Windows.
// The checks read Firestore as the caller (their own token: the rules let a sender read what they sent), and the
// devices are kept in Workers KV (binding SUBS) — no Google service account involved.
// Broadcasts (a message to every player, in their language): scripts/broadcast.mjs writes KV "broadcast"
//   { id, title: { <lang>: … }, body: { <lang>: … }, link, at } through Cloudflare's API; the cron trigger (every
//   minute) sends it out a batch at a time (cursor kept in KV), skipping browsers of players who have an app.
//   GET /broadcast returns the latest one (the Windows app, which has no Web Push, checks it while running).
// POST /notify { type: "seen", to }  (the caller opened their chat with <to>: its notification goes from their phones)
// POST /notify { type: "unsend", to, id }  (a message its sender deleted: taken out of notifications, Android only)
// POST /notify { type: "message", to, id }  (a chat message: read from chats/<pair>/messages/<id> to check it)
// POST /reply { token, text }  (an answer typed into a message notification on Android: the token, sent with that
//   notification, lets its player message that one friend; saved with the service account, then notified)
// POST /unsubscribe { fcm? | endpoint? }  (notifications turned off on one of the caller's devices)
// POST /forget  (the caller is deleting their account: their devices are forgotten)
// POST /subscribe-fcm { token, lang }  (the Android app's Firebase Cloud Messaging token, passed in by the app)
// Android phones get notifications only through FCM (shown by the app itself); browser Web Push only reaches
// browsers on Windows (os: "windows").
// POST /play-buy { token, sku }  (a restores purchase made in the Google Play copy of the app: checked with Google
//   Play's Developer API as the service account, then the restores are added to restores/<uid> once per purchase —
//   purchases/play_<sha256 of the token>, and KV play:<hash> = the uid it went to. The service account needs access to the app in the Play
//   Console, and the Google Play Android Developer API turned on.)
// POST /stripe-start { restores, away? } → { id, url }  (Stripe's payment page for a deal; the price is set here)
// POST /stripe-check { id } → { state: "paid" | "processing" | "open" | "expired" }  (paid: the restores are added)
// POST /stripe-webhook  (from Stripe, signed: a payment went through, even if the player closed the page)
//   Restores are added once per payment (purchases/stripe_<session id>).
// POST /device { id }  (the device the caller plays on, kept in devices/<uid>; { banned: true } if no account may be
//   made on it, or with their email)
// POST /report { uid }  (a friend reported: kept in reports/<id>, then emailed to the creator with a copy of the
//   whole chat between the two players — unsent messages too — and links to /mod)
// POST /erase  (the caller is deleting their account: the messages they sent, unsent copies included, go for good)
// POST /profile { uid } → { count, friends } | { hidden } | { gone }  (a player's friends, or only that the account is
//   private: friends/<uid>/settings/privacy.private, or the older hideFriends)
// GET, POST /mod  (the creator's page about a report, opened from the email's signed link: restrict, lift, remove; from it
//   ?all=1 lists every account there has ever been, and ?u=<uid> is the same page about any of them)
// Secrets: RESEND_API_KEY (resend.com, signed up with the support address), STRIPE_SECRET_KEY (sk_live_…), STRIPE_WEBHOOK_SECRET (whsec_…) — added by hand in Cloudflare; VAPID_PUBLIC, VAPID_PRIVATE_JWK, FCM_SERVICE_ACCOUNT (the Firebase project's service-account key JSON,
// added by hand in Cloudflare: it lets this worker send through FCM).

const PROJECT = "bellmont-city";
const ORIGINS = ["https://bellmont-city.web.app", "https://bellmont-city.firebaseapp.com", "http://localhost:5173", "http://127.0.0.1:4181", "http://127.0.0.1:4182"];
const FS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;
const enc = new TextEncoder();

const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const concat = (...parts) => { const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const json = (body, status, origin) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...cors(origin) } });
const cors = (origin) => (ORIGINS.includes(origin) ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", Vary: "Origin" } : {});

// ---------- who's asking: their Firebase ID token ----------
let jwks = null, jwksAt = 0;
async function verifyIdToken(token) {
  const [h, p, s] = token.split(".");
  if (!h || !p || !s) throw new Error("bad token");
  const header = JSON.parse(new TextDecoder().decode(fromB64u(h))), payload = JSON.parse(new TextDecoder().decode(fromB64u(p)));
  if (!jwks || Date.now() - jwksAt > 3600e3) {
    jwks = (await (await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")).json()).keys; jwksAt = Date.now();
  }
  const jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== "RS256") throw new Error("unknown key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, fromB64u(s), enc.encode(`${h}.${p}`));
  const now = Date.now() / 1000;
  if (!ok || payload.aud !== PROJECT || payload.iss !== `https://securetoken.google.com/${PROJECT}` || payload.exp < now || !payload.sub) throw new Error("invalid token");
  return payload.sub;
}

/** The email in a token already checked by verifyIdToken. */
const tokenEmail = (token) => { const e = JSON.parse(new TextDecoder().decode(fromB64u(token.split(".")[1]))).email; return typeof e === "string" ? e : null; };

// ---------- reading Firestore as the caller ----------
const val = (f) => (f ? f.stringValue ?? f.booleanValue ?? (f.integerValue !== undefined ? Number(f.integerValue) : f.doubleValue) : undefined);
async function getDoc(idToken, path) {
  const res = await fetch(`${FS}/${path}`, { headers: { Authorization: `Bearer ${idToken}` } });
  if (!res.ok) return null;
  const d = await res.json(), out = {};
  for (const [k, v] of Object.entries(d.fields ?? {})) out[k] = val(v);
  return out;
}

// ---------- each player's devices (Workers KV) ----------
const subsOf = async (env, uid) => { try { return JSON.parse((await env.SUBS.get(`subs:${uid}`)) ?? "[]"); } catch { return []; } };
const saveSubs = (env, uid, subs) => (subs.length ? env.SUBS.put(`subs:${uid}`, JSON.stringify(subs.slice(-10))) : env.SUBS.delete(`subs:${uid}`));

// Which apps a player has opened, and when ({ android?: ms, windows?: ms }).
const APP_DAYS = 30;
const appsOf = async (env, uid) => { try { return JSON.parse((await env.SUBS.get(`app:${uid}`)) ?? "{}"); } catch { return {}; } };
// (Only the Android app counts: the Windows app can't receive pushes, so Windows browsers keep getting them.)
const hasApp = async (env, uid) => { const t = (await appsOf(env, uid)).android; return typeof t === "number" && Date.now() - t < APP_DAYS * 864e5; };
async function markApp(env, uid, app) {
  if (app !== "android" && app !== "windows") return;
  const apps = await appsOf(env, uid);
  if (typeof apps[app] === "number" && Date.now() - apps[app] < 864e5) return; // (once a day is enough)
  await env.SUBS.put(`app:${uid}`, JSON.stringify({ ...apps, [app]: Date.now() }));
}

// ---------- Web Push (RFC 8291 aes128gcm, VAPID RFC 8292) ----------
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}
async function encrypt(sub, payload) {
  const uaPublic = fromB64u(sub.p256dh), authSecret = fromB64u(sub.auth);
  const local = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey("raw", local.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode("WebPush: info\0"), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, key, concat(enc.encode(payload), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]);
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, cipher);
}
async function vapid(env, endpoint) {
  const aud = new URL(endpoint).origin;
  const key = await crypto.subtle.importKey("jwk", JSON.parse(env.VAPID_PRIVATE_JWK), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://bellmont-city.web.app" })));
  const sig = b64u(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(`${head}.${claims}`)));
  return `vapid t=${head}.${claims}.${sig}, k=${env.VAPID_PUBLIC}`;
}
async function push(env, uid, message, fcmOnly = false) {
  const subs = await subsOf(env, uid), dead = new Set();
  // (Phones: through FCM, shown by the app. Browsers: only on Windows. fcmOnly: silent updates for the app.)
  const targets = subs.filter((s) => s.fcm || (!fcmOnly && s.os === "windows"));
  let sent = 0;
  await Promise.all(targets.map(async (s) => {
    if (s.fcm) {
      const data = typeof message === "function" ? message(s) : message;
      const r = await sendFcm(env, s.fcm, data).catch(() => "fail");
      if (r === "dead") dead.add(s.fcm); else if (r === "ok") sent++;
      return;
    }
    if (!s.endpoint || !s.p256dh || !s.auth) return;
    try {
      const res = await fetch(s.endpoint, {
        method: "POST",
        headers: { Authorization: await vapid(env, s.endpoint), "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" },
        body: await encrypt(s, JSON.stringify({ data: typeof message === "function" ? message(s) : message })),
      });
      if (res.status === 404 || res.status === 410) dead.add(s.endpoint);
      else if (res.ok) sent++;
    } catch { /* (one device failing doesn't stop the others) */ }
  }));
  if (dead.size) await saveSubs(env, uid, subs.filter((s) => !dead.has(s.endpoint) && !dead.has(s.fcm)));
  return sent;
}

// ---------- Firebase Cloud Messaging (HTTP v1), signed in as the project's service account ----------
const PROJECT_FCM = "bellmont-city";
const SCOPE_FCM = "https://www.googleapis.com/auth/firebase.messaging", SCOPE_FS = "https://www.googleapis.com/auth/datastore";
const saAuth = {}; // scope → { token, exp }
async function fcmAccessToken(env, scope = SCOPE_FCM) {
  const fcmAuth = saAuth[scope];
  if (fcmAuth && fcmAuth.exp > Date.now() + 60e3) return fcmAuth.token;
  const sa = JSON.parse(env.FCM_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const enc64 = (o) => b64u(enc.encode(JSON.stringify(o)));
  const unsigned = `${enc64({ alg: "RS256", typ: "JWT" })}.${enc64({ iss: sa.client_email, scope, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const der = Uint8Array.from(atob(sa.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(unsigned));
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: `grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=${unsigned}.${b64u(sig)}`,
  });
  const j = await res.json();
  if (!j.access_token) throw new Error("FCM sign-in failed");
  saAuth[scope] = { token: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 };
  return saAuth[scope].token;
}
/** Sends one notification to one Android phone; "dead" if that phone's token is no longer valid. */
async function sendFcm(env, token, data) {
  if (!env.FCM_SERVICE_ACCOUNT) return "skip";
  const strings = Object.fromEntries(Object.entries(data).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, String(v)]));
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${PROJECT_FCM}/messages:send`, {
    method: "POST", headers: { Authorization: `Bearer ${await fcmAccessToken(env)}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: { token, data: strings, android: { priority: "HIGH", ttl: "86400s" } } }),
  });
  if (res.ok) return "ok";
  const err = await res.text();
  // (Only a phone that's really gone is forgotten: not when the message itself was refused. FCM data may not use
  // reserved keys such as "from" — that comes back as INVALID_ARGUMENT too.)
  return res.status === 404 || /UNREGISTERED|not a valid FCM registration token/i.test(err) ? "dead" : "fail";
}

// ---------- what can be announced (only what really just happened) ----------
const FRESH_MS = 3 * 60e3;
const SITE = "https://bellmont-city.web.app", WORKER = "https://bellmont-push.bellmont-city.workers.dev";
// The other player's picture (the big icon, made round on the device): theirs from Google or one of the game's (a
// site path); without one, the device draws their initial in a circle (`who`).
const pic = (p) => (typeof p === "string" && p ? (p.startsWith("/") ? SITE + p : p) : null);
// The words, in each device's language (TEXTS is added at deploy from the game's dictionaries; English otherwise).
const tr = (lang, text, ...args) => {
  const t = (typeof TEXTS !== "undefined" && TEXTS[lang]?.[text]) || text;
  return t.replace(/\{(\d)\}/g, (_, i) => args[Number(i)] ?? "");
};
const fresh = (at) => typeof at === "number" && Date.now() - at < FRESH_MS;
async function message(idToken, from, body) {
  const to = String(body.to ?? ""), type = body.type;
  if (!/^[A-Za-z0-9]{10,64}$/.test(to) || to === from) return null;
  if (type === "request") {
    const r = await getDoc(idToken, `friends/${to}/requests/${from}`);
    if (!r || !fresh(r.at)) return null;
    return { to, title: ["New friend request"], body: ["{0} wants to be your friend.", r.name, "Someone"], tag: `req-${from}`, link: "/", icon: pic(r.photo), who: r.name || "" };
  }
  if (type === "accepted") {
    const f = await getDoc(idToken, `friends/${to}/list/${from}`);
    if (!f || f.by !== from || !fresh(f.at)) return null;
    return { to, title: ["Friend request accepted"], body: ["{0} accepted your friend request.", f.name, "Your friend"], tag: `acc-${from}`, link: "/", icon: pic(f.photo), who: f.name || "" };
  }
  if (type === "invite") {
    const code = String(body.code ?? "");
    if (!/^[A-Z0-9]{6}$/.test(code)) return null;
    const i = await getDoc(idToken, `friends/${to}/invites/${code}`);
    if (!i || i.from !== from || !fresh(i.at)) return null;
    return { to, title: ["Room invitation"], body: ["{0} invited you to room {1}.", i.name, "A friend", code], tag: `inv-${code}`, link: `/?room=${code}`, icon: pic(i.photo), who: i.name || "" };
  }
  if (type === "message") {
    const id = String(body.id ?? "");
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return null;
    const m = await getDoc(idToken, `chats/${chatId(from, to)}/messages/${id}`);
    if (!m || m.from !== from || m.to !== to || !fresh(m.at) || typeof m.text !== "string") return null;
    const f = await getDoc(idToken, `friends/${to}/list/${from}`); // (still friends; their name and picture)
    if (!f) return null;
    return { chat: true, to, from, id, at: m.at, name: f.name || "", photo: f.photo, text: m.text };
  }
  if (type === "seen") return { seen: true, me: from, friend: to }; // (only ever sent to the caller's own phones)
  if (type === "unsend") {
    // (Only once it's really gone, and only between friends.)
    const id = String(body.id ?? "");
    if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return null;
    if (!(await getDoc(idToken, `friends/${to}/list/${from}`))) return null;
    const res = await fetch(`${FS}/chats/${chatId(from, to)}/messages/${id}`, { headers: { Authorization: `Bearer ${idToken}` } });
    if (res.status !== 404) return null;
    return { unsend: true, to, from, id };
  }
  return null;
}

// ---------- chat messages ----------
const chatId = (a, b) => (a < b ? `${a}_${b}` : `${b}_${a}`);
// (FCM data must stay under 4 KB: long messages are cut; the phone shows at most 6 lines anyway.)
const MSG_CHARS = 700;
// Who may answer from the notification: "<to>.<from>.<expiry>.<signature>" lets <to> send a message to <from>
// (signed with a key derived from this worker's own secret, so it can't be made up).
const REPLY_DAYS = 14;
async function replyKey(env) {
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`reply:${env.VAPID_PRIVATE_JWK}`));
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function replyToken(env, to, from) {
  const head = `${to}.${from}.${Date.now() + REPLY_DAYS * 864e5}`;
  return `${head}.${b64u(await crypto.subtle.sign("HMAC", await replyKey(env), enc.encode(head)))}`;
}
async function checkReplyToken(env, token) {
  const parts = String(token ?? "").split(".");
  if (parts.length !== 4) return null;
  const [to, from, exp, sig] = parts;
  if (!/^[A-Za-z0-9]{10,64}$/.test(to) || !/^[A-Za-z0-9]{10,64}$/.test(from) || !(Number(exp) > Date.now())) return null;
  let sigBytes; try { sigBytes = fromB64u(sig); } catch { return null; }
  const ok = await crypto.subtle.verify("HMAC", await replyKey(env), sigBytes, enc.encode(`${to}.${from}.${exp}`));
  return ok ? { me: to, friend: from } : null;
}
/** Tells `to` about a message from `from` (named `name`): their phones get it with a way to answer. */
const SEEN_WAIT_MS = 500;
async function pushChat(env, { to, from, id, at, name, photo, text }) {
  // Only while the chat is closed: if the friend has it open on screen ("open" is renewed while it is), or saw this
  // message (half a second covers a chat opened just now), nothing.
  await new Promise((r) => setTimeout(r, SEEN_WAIT_MS));
  const seen = await adminGet(env, `chats/${chatId(to, from)}/seen/${to}`).catch(() => null);
  const msgAt = Number(at ?? Date.now());
  // (A "seen" later than now came from a device clock running ahead: it doesn't count.)
  const seenAt = Number(seen?.at ?? 0), open = Number(seen?.open ?? 0), now = Date.now();
  if (seen && ((seenAt <= now + 5000 && seenAt >= msgAt) || (open > now && open < now + 60e3))) return 0;
  const reply = await replyToken(env, to, from);
  const short = text.length > MSG_CHARS ? `${text.slice(0, MSG_CHARS)}…` : text;
  return push(env, to, (sub) => ({
    title: tr(sub.lang, "Message from {0}", name || tr(sub.lang, "A friend")), body: short, tag: `msg-${from}`, link: `/?chat=${from}`,
    icon: pic(photo), who: name || "", ...(sub.fcm ? { kind: "msg", friend: from, id, name: name || "", reply, you: tr(sub.lang, "You replied:"), more: tr(sub.lang, "more"), replyLabel: tr(sub.lang, "Reply") } : {}),
  }));
}
// Firestore as the project's service account (an answer sent from a notification has no player sign-in).
const fsVal = (v) => (typeof v === "number" ? { integerValue: String(Math.round(v)) } : v == null ? { nullValue: null } : { stringValue: String(v) });
async function adminGet(env, path) {
  const res = await fetch(`${FS}/${path}`, { headers: { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_FS)}` } });
  if (!res.ok) return null;
  const d = await res.json(), out = {};
  for (const [k, v] of Object.entries(d.fields ?? {})) out[k] = val(v);
  return out;
}
/** Adds a document; its id, or null. */
async function adminAdd(env, path, data) {
  const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, fsVal(v)]));
  const res = await fetch(`${FS}/${path}`, { method: "POST", headers: { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_FS)}`, "Content-Type": "application/json" }, body: JSON.stringify({ fields }) });
  if (!res.ok) return null;
  return String((await res.json()).name ?? "").split("/").pop() || null;
}
// ---------- Restores bought through Google Play ----------
const PLAY_PACKAGE = "bellmont.city";
const PLAY_SKUS = { restores_5: 5, restores_10: 10, restores_15: 15, restores_20: 20 };
const SCOPE_PLAY = "https://www.googleapis.com/auth/androidpublisher";
const FREE_RESTORES = 5;
async function sha256(text) { return [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join(""); }
/** Adds n restores to the player's count for one purchase, once: the purchase's own document (purchases/<id>, which
 *  must not exist yet) and the count change in one commit, so the same purchase reported twice — even at the same
 *  moment — adds nothing the second time. "added" | "already" | "used" (another account's) | "failed". */
async function creditOnce(env, uid, n, id, info) {
  const root = `projects/${PROJECT}/databases/(default)/documents`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const done = await adminGet(env, `purchases/${id}`);
    if (done) return done.uid === uid ? "already" : "used";
    // (An account without a count yet starts from the free ones.)
    const cur = await adminGet(env, `restores/${uid}`), name = `${root}/restores/${uid}`;
    const count = cur
      ? { transform: { document: name, fieldTransforms: [{ fieldPath: "count", increment: { integerValue: String(n) } }] }, currentDocument: { exists: true } }
      : { update: { name, fields: { count: { integerValue: String(FREE_RESTORES + n) } } }, currentDocument: { exists: false } };
    const fields = Object.fromEntries(Object.entries({ uid, restores: n, at: Date.now(), ...info }).map(([k, v]) => [k, fsVal(v)]));
    const res = await fetch(`https://firestore.googleapis.com/v1/${root}:commit`, {
      method: "POST", headers: { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_FS)}`, "Content-Type": "application/json" },
      body: JSON.stringify({ writes: [{ update: { name: `${root}/purchases/${id}`, fields }, currentDocument: { exists: false } }, count] }),
    });
    if (res.ok) return "added";
    // (Refused because one of them changed in between: look again.)
  }
  return "failed";
}

// ---------- Restores bought with Stripe (the website, the Windows app, the downloaded Android app) ----------
// Never in the Google Play copy. The price is decided here, never by the page; the card is typed on Stripe's own page.
const STRIPE_CENTS = { 5: 296, 10: 578, 15: 844, 20: 1080 };
// (Only a live key counts: with a test key, Stripe's public test cards would hand out free restores.)
const stripeLive = (env) => /^(sk|rk)_live_/.test((env.STRIPE_SECRET_KEY ?? "").trim());
const stripe = (env, path, form) => fetch(`https://api.stripe.com/v1/${path}`, {
  method: form ? "POST" : "GET",
  headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY.trim()}`, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
  ...(form ? { body: new URLSearchParams(form).toString() } : {}),
});
/** Starts a payment: Stripe's page for this deal. */
async function stripeStart(env, uid, body) {
  if (body?.plus) return plusStart(env, uid, body);
  const n = Number(body?.restores), cents = Object.hasOwn(STRIPE_CENTS, String(body?.restores)) ? STRIPE_CENTS[n] : 0;
  if (!cents) return { error: "bad request", status: 400 };
  if (!stripeLive(env) || !env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  // The Windows app pays in the computer's browser and waits; everywhere else the page comes back to the game.
  const away = body?.away === true;
  const res = await stripe(env, "checkout/sessions", {
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(cents),
    "line_items[0][price_data][product_data][name]": `${n} restores`,
    "line_items[0][price_data][product_data][description]": "Bellmont City",
    client_reference_id: uid, "metadata[uid]": uid, "metadata[restores]": String(n),
    "payment_intent_data[metadata][uid]": uid, "payment_intent_data[metadata][restores]": String(n),
    success_url: away ? `${SITE}/paid.html` : `${SITE}/?pay=done`,
    cancel_url: away ? `${SITE}/paid.html?cancelled=1` : `${SITE}/?pay=cancelled`,
  });
  const s = await res.json().catch(() => null);
  if (!res.ok || !s?.url || !s?.id) return { error: `stripe ${res.status}`, status: 502 };
  return { id: s.id, url: s.url, status: 200 };
}
/** Whether a session was for exactly this many US cents. (Paid in the player's own currency, older Stripe versions
 *  give that amount and keep our price in currency_conversion; newer ones keep ours in the session itself.) */
const usdSession = (s, cents) => { const c = s.currency_conversion; return c ? c.source_currency === "usd" && c.amount_subtotal === cents : s.currency === "usd" && s.amount_subtotal === cents; };
/** Adds a paid session's restores (once). */
async function stripeCredit(env, s) {
  const uid = s?.metadata?.uid, n = Number(s?.metadata?.restores);
  if (s?.livemode !== true || !/^[A-Za-z0-9]{10,64}$/.test(uid ?? "") || !STRIPE_CENTS[n]) return "used";
  if (s.payment_status !== "paid" || !usdSession(s, STRIPE_CENTS[n])) return "unpaid";
  return creditOnce(env, uid, n, `stripe_${s.id}`, { via: "stripe", cents: s.amount_total });
}
/** The page asking how its payment went: paid (added by now), processing, open (not paid yet) or expired. */
async function stripeCheck(env, uid, body) {
  const id = body?.id;
  if (typeof id !== "string" || !/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) return { error: "bad request", status: 400 };
  if (!stripeLive(env) || !env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  const res = await stripe(env, `checkout/sessions/${id}`);
  if (!res.ok) return { error: `stripe ${res.status}`, status: 502 };
  const s = await res.json();
  if (s.metadata?.uid !== uid) return { error: "not yours", status: 403 };
  if (s.payment_status === "paid") {
    if (s.metadata.plus) { const p = await plusCredit(env, s); return p === "added" ? { state: "paid", plus: s.metadata.plus, status: 200 } : p === "unpaid" ? { state: "processing", status: 200 } : { error: "save failed", status: 500 }; }
    const r = await stripeCredit(env, s);
    return r === "added" || r === "already" ? { state: "paid", restores: Number(s.metadata.restores), status: 200 } : { error: "save failed", status: 500 };
  }
  return { state: s.status === "complete" ? "processing" : s.status === "expired" ? "expired" : "open", status: 200 };
}
/** Stripe telling us about a payment (so it's added even if the player closed the page). Signed by Stripe. */
async function stripeWebhook(env, request) {
  const secret = (env.STRIPE_WEBHOOK_SECRET ?? "").trim();
  if (!secret || !stripeLive(env) || !env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  const raw = await request.text(), parts = (request.headers.get("Stripe-Signature") ?? "").split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (!/^\d+$/.test(t) || Math.abs(Date.now() / 1000 - Number(t)) > 300) return { error: "bad signature", status: 400 };
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  let ok = false;
  for (const [k, v] of parts) {
    if (k !== "v1" || !/^[0-9a-f]{64}$/.test(v ?? "")) continue;
    const sig = Uint8Array.from(v.match(/../g), (h) => parseInt(h, 16));
    if (await crypto.subtle.verify("HMAC", key, sig, enc.encode(`${t}.${raw}`))) ok = true;
  }
  if (!ok) return { error: "bad signature", status: 400 };
  let e; try { e = JSON.parse(raw); } catch { return { error: "bad request", status: 400 }; }
  if (await plusEvent(env, e)) return { ok: true, status: 200 };
  if (e.type !== "checkout.session.completed" && e.type !== "checkout.session.async_payment_succeeded") return { ok: true, status: 200 };
  // (Not 200 when it couldn't be saved: Stripe tries again later.)
  if (e.data?.object?.metadata?.plus) { await plusCredit(env, e.data.object); return { ok: true, status: 200 }; }
  return (await stripeCredit(env, e.data?.object)) === "failed" ? { error: "save failed", status: 500 } : { ok: true, status: 200 };
}
// ---------- Bellmont Plus (the monthly subscription) ----------
// plus/<uid>, written only here (the player may only use up `left`, one at a time: firestore.rules):
//   src "stripe" | "play", sub (the subscription), subAt (when it was made), customer, token (Google's)
//   paid: paid up to then; until: the perks last until then (a few hours past `paid` while renewing, for the payment)
//   renew 1/0 (0: cancelled), failed 1/0 (ended by a payment that didn't go through)
//   left: this month's restores, refill: when they go back to 10
//   drops: when each weekly $500 was given ("ms,ms,…"); each world adds the ones given since it began (game/plus.ts)
//   nextDrop: the next one; loyal: 3-month loyalty rewards so far, nextLoyal: the next one
const PLUS_CENTS = 599, PLUS_RESTORES = 10, PLUS_SKU = "bellmont_plus", AHEAD_SKU = "plus_month";
const HOUR = 3600e3, DAY = 24 * HOUR, WEEK = 7 * DAY, PAY_WAIT = 6 * HOUR, AHEAD_WINDOW = 32 * DAY;
/** n months later, on day-of-month `day` (or the month's last day). */
function addMonths(ms, n, day = new Date(ms).getUTCDate()) {
  const d = new Date(ms), y = d.getUTCFullYear(), m = d.getUTCMonth() + n;
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return Date.UTC(y, m, Math.min(day, last), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds());
}
/** Everything that has come due by `now`: weekly rewards (only while it renews), the month's restores, loyalty. */
function plusSettle(d, now) {
  while (d.nextDrop <= now) {
    if (d.renew) {
      if (d.nextDrop >= d.paid) break; // (waiting for this month's payment)
      d.drops = [...String(d.drops || "").split(",").filter(Boolean), d.nextDrop].slice(-104).join(",");
    }
    d.nextDrop += WEEK;
  }
  while (d.refill <= now && d.refill < d.paid - DAY) { d.left = PLUS_RESTORES; d.refill = addMonths(d.refill, 1, d.day); }
  while (d.nextLoyal <= now && d.nextLoyal <= d.paid + 2 * DAY) { d.loyal = (d.loyal || 0) + 1; d.nextLoyal = addMonths(d.nextLoyal, 3, d.day); }
  d.until = d.renew ? d.paid + PAY_WAIT : d.paid;
  return d;
}
/** A membership starting now (what was already given — weekly rewards, loyalty — is kept). */
function plusBegin(d, now, paid) {
  const day = new Date(now).getUTCDate();
  return { ...(d ?? {}), day, paid, renew: 0, failed: 0, left: PLUS_RESTORES, refill: addMonths(now, 1, day), nextDrop: now + WEEK, nextLoyal: addMonths(now, 3, day), drops: d?.drops ?? "", loyal: d?.loyal ?? 0 };
}
/** One more month, paid ahead (or, if it had just ended, a month from now). */
const plusExtend = (d, now) => (d && d.paid > now ? { ...d, paid: addMonths(d.paid, 1, d.day), ahead: addMonths(d.paid, 1, d.day) } : { ...plusBegin(d, now, addMonths(now, 1)), ahead: addMonths(now, 1) });
/** What Stripe or Google says about the subscription (f) worked into the membership (d); null: nothing to do with it.
 *  f: { src, sub, subAt, start, end, paidOk, renew, stopAt, bad, customer, token } */
function plusApply(d, f, now) {
  if (!d || d.sub !== f.sub) {
    // A subscription we don't know yet: only once it's paid, and only a newer one than the one we have.
    if (!f.paidOk || f.end <= now || (d && d.sub && d.subAt >= f.subAt)) return null;
    const going = d && d.paid > now;
    d = going ? { ...d, paid: addMonths(d.paid, 1, d.day), ahead: addMonths(d.paid, 1, d.day) } : plusBegin(d, Math.min(now, f.start || now), f.end);
    d = { ...d, src: f.src, sub: f.sub, subAt: f.subAt };
  } else d = { ...d };
  if (f.customer) d.customer = f.customer;
  if (f.token) d.token = f.token;
  if (f.paidOk) d.paid = Math.max(d.paid, f.end);
  // (Cancelled: the weekly rewards up to that moment still count.)
  if (d.renew && !f.renew) plusSettle(d, Math.min(now, f.stopAt || now));
  d.renew = f.renew ? 1 : 0;
  if (f.renew) d.failed = 0; else if (f.bad) d.failed = 1;
  return plusSettle(d, now);
}
/** A refund ends it at once: this month's restores and everything else that needs a membership go. */
function plusEnd(d, now) { plusSettle(d, now); return plusSettle({ ...d, renew: 0, paid: Math.min(d.paid, now), left: 0, ahead: 0 }, now); }

/** Reads plus/<uid>, changes it with `f` and writes it back, again if someone else changed it in between. `once`: a
 *  document (purchases/<once.id>) that must not exist yet, written in the same commit. Returns the new one, null if
 *  `f` had nothing to change, or "already" / "used" (another account's). */
async function plusChange(env, uid, f, once) {
  const root = `projects/${PROJECT}/databases/(default)/documents`, api = "https://firestore.googleapis.com/v1/";
  const auth = { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_FS)}`, "Content-Type": "application/json" };
  const fields = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, fsVal(v)]));
  for (let attempt = 0; attempt < 5; attempt++) {
    if (once) { const p = await adminGet(env, `purchases/${once.id}`); if (p) return p.uid === uid ? "already" : "used"; }
    const res = await fetch(`${api}${root}/plus/${uid}`, { headers: auth });
    if (!res.ok && res.status !== 404) throw new Error(`firestore ${res.status}`);
    const got = res.ok ? await res.json() : null, before = got ? Object.fromEntries(Object.entries(got.fields ?? {}).map(([k, v]) => [k, val(v)])) : null;
    const after = f(before ? { ...before } : null);
    if (!after && !once) return null;
    const writes = [];
    if (after) writes.push({ update: { name: `${root}/plus/${uid}`, fields: fields(after) }, currentDocument: got ? { updateTime: got.updateTime } : { exists: false } });
    if (once) writes.push({ update: { name: `${root}/purchases/${once.id}`, fields: fields({ uid, at: Date.now(), ...once.info }) }, currentDocument: { exists: false } });
    const c = await fetch(`${api}${root}:commit`, { method: "POST", headers: auth, body: JSON.stringify({ writes }) });
    if (!c.ok) continue;
    // The gold badge by their name: players/<uid>.plus, until when (other players read it).
    if (after && after.until !== before?.until) await fetch(`${api}${root}:commit`, { method: "POST", headers: auth, body: JSON.stringify({ writes: [{ update: { name: `${root}/players/${uid}`, fields: fields({ plus: after.until }) }, updateMask: { fieldPaths: ["plus"] }, currentDocument: { exists: true } }] }) }).catch(() => {});
    return after ?? before;
  }
  throw new Error("busy");
}
const UID_RE = /^[A-Za-z0-9]{10,64}$/;
const stripeDelete = (env, id) => fetch(`https://api.stripe.com/v1/subscriptions/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY.trim()}` } });
/** Asks Stripe how a subscription is and brings the membership in line (safe to repeat, in any order). */
async function plusStripe(env, id, uid) {
  const res = await stripe(env, `subscriptions/${id}?expand[]=latest_invoice`);
  if (!res.ok) throw new Error(`stripe ${res.status}`);
  const s = await res.json(), owner = s.metadata?.uid, item = s.items?.data?.[0], inv = s.latest_invoice, now = Date.now();
  if (s.livemode !== true || s.metadata?.plus !== "1" || !UID_RE.test(owner ?? "") || (uid && owner !== uid)) return null;
  if (item?.price?.unit_amount !== PLUS_CENTS || item?.price?.currency !== "usd") return null;
  const live = s.status === "active" || s.status === "trialing", bad = s.status === "past_due" || s.status === "unpaid";
  // A renewal that couldn't be charged: cancelled for good (they subscribe again themselves, with a card that works).
  if (bad) {
    const d = await stripeDelete(env, id);
    if (!d.ok && d.status !== 404) throw new Error(`stripe ${d.status}`);
    if (inv?.id && inv.status === "open") await stripe(env, `invoices/${inv.id}/void`, {});
  }
  const end = (item.current_period_end ?? s.current_period_end ?? 0) * 1000;
  const f = { src: "stripe", sub: s.id, subAt: s.created * 1000, start: s.created * 1000, end, paidOk: live && inv?.status === "paid", renew: live && !s.cancel_at_period_end && !s.cancel_at,
    stopAt: s.canceled_at ? s.canceled_at * 1000 : 0, bad: bad || s.cancellation_details?.reason === "payment_failed", customer: typeof s.customer === "string" ? s.customer : s.customer?.id };
  let old = null;
  const d = await plusChange(env, owner, (cur) => { old = cur; return plusApply(cur, f, now); });
  if (d && old?.sub && old.sub !== s.id) await plusStopOld(env, old);
  // Months paid ahead: Stripe's next charge moves to when they run out.
  if (d && f.renew && d.sub === s.id && d.paid > end + HOUR) await stripe(env, `subscriptions/${id}`, { trial_end: String(Math.round(d.paid / 1000)), proration_behavior: "none" });
  return d;
}
/** Never two at once: the earlier subscription stops when a new one takes its place. */
async function plusStopOld(env, old) {
  if (old.src === "stripe" && stripeLive(env)) await stripeDelete(env, old.sub).catch(() => {});
  if (old.src === "play" && old.token) await playSub(env, old.token, "cancel").catch(() => {});
}
/** The player's subscription as Google Play has it. */
const playSub = async (env, token, act, body = {}) => fetch(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PLAY_PACKAGE}/purchases/subscriptions/${PLUS_SKU}/tokens/${encodeURIComponent(token)}:${act}`, {
  method: "POST", headers: { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_PLAY)}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
});
async function plusPlay(env, uid, token) {
  const res = await fetch(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PLAY_PACKAGE}/purchases/subscriptionsv2/tokens/${encodeURIComponent(token)}`, { headers: { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_PLAY)}` } });
  if (!res.ok) throw new Error(`google ${res.status}`);
  const s = await res.json(), line = s.lineItems?.[0], st = String(s.subscriptionState ?? "").replace("SUBSCRIPTION_STATE_", ""), now = Date.now(), t = (x) => Date.parse(x ?? "") || 0;
  if (line?.productId !== PLUS_SKU) return null;
  if (st === "PENDING") return "unpaid";
  // (One account per purchase.)
  const id = `play_${await sha256(token)}`, owner = await adminGet(env, `purchases/plus_${id}`);
  if (owner && owner.uid !== uid) return "used";
  const end = t(line.expiryTime), start = t(s.startTime), bad = st === "IN_GRACE_PERIOD" || st === "ON_HOLD";
  if (bad) await playSub(env, token, "cancel").catch(() => {});
  const f = { src: "play", sub: id, subAt: start, start, end, paidOk: (st === "ACTIVE" || st === "CANCELED") && end > now, renew: st === "ACTIVE" && line.autoRenewingPlan?.autoRenewEnabled !== false,
    stopAt: t(s.canceledStateContext?.userInitiatedCancellation?.cancelTime), bad: bad || !!s.canceledStateContext?.systemInitiatedCancellation, token };
  let old = null;
  const d = await plusChange(env, uid, (cur) => {
    old = cur;
    const next = plusApply(cur, f, now);
    // (Refunded by Google: over before the time that had been paid.)
    if (next && next.sub === id && st === "EXPIRED" && end < now && next.paid > now && !(next.ahead > now)) return plusEnd(next, now);
    return next ? { ...next, seen: now } : null;
  });
  if (!d) return null;
  if (!owner) await plusChange(env, uid, () => null, { id: `plus_${id}`, info: { via: "play", sku: PLUS_SKU } });
  if (s.acknowledgementState === "ACKNOWLEDGEMENT_STATE_PENDING") await playSub(env, token, "acknowledge");
  if (old?.sub && old.sub !== id) await plusStopOld(env, old);
  if (f.renew && d.paid > end + HOUR) await playSub(env, token, "defer", { deferralInfo: { expectedExpiryTimeMillis: String(end), desiredExpiryTimeMillis: String(d.paid) } }).catch(() => {});
  return d;
}
/** Looks again at whichever subscription they have. */
const plusLook = (env, uid, d) => (d.src === "stripe" ? (stripeLive(env) ? plusStripe(env, d.sub, uid) : null) : d.src === "play" && d.token ? plusPlay(env, uid, d.token) : null);
/** A month paid ahead, once. */
async function plusAhead(env, uid, id, info) {
  const now = Date.now();
  const d = await plusChange(env, uid, (cur) => plusSettle(plusExtend(cur, now), now), { id, info });
  if (d === "used") return d;
  const cur = await adminGet(env, `plus/${uid}`);
  if (cur?.sub) await plusLook(env, uid, cur);
  return "added";
}
/** The game asking about its membership ("sync"), cancelling it, taking that back ("renew"), or closing the account. */
async function plusDo(env, uid, body) {
  if (!env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  const act = body?.act, now = Date.now();
  let d = await adminGet(env, `plus/${uid}`);
  if (!d) return act === "sync" || act === "delete" ? { none: true, status: 200 } : { error: "no subscription", status: 404 };
  if (act === "sync") {
    if (d.sub && ((d.renew && now >= d.paid) || (d.src === "play" && now - (d.seen || 0) > 6 * HOUR && (d.renew || now < d.paid)))) await plusLook(env, uid, d);
    await plusChange(env, uid, (cur) => { if (!cur) return null; const was = JSON.stringify(cur), next = plusSettle({ ...cur }, now); return JSON.stringify(next) === was ? null : next; });
    return { ok: true, status: 200 };
  }
  if (act === "cancel" || act === "renew") {
    // (Google Play's are cancelled and renewed on Google's own page.)
    if (d.src !== "stripe") return { error: "play", status: 409 };
    if (!stripeLive(env)) return { error: "not set up", status: 503 };
    if (act === "renew" && now >= d.paid) return { error: "ended", status: 409 };
    const r = await stripe(env, `subscriptions/${d.sub}`, { cancel_at_period_end: act === "cancel" ? "true" : "false" });
    if (!r.ok) { await plusLook(env, uid, d); return { error: r.status === 404 || r.status === 400 ? "ended" : `stripe ${r.status}`, status: 409 }; }
    await plusStripe(env, d.sub, uid);
    return { ok: true, status: 200 };
  }
  if (act === "delete") {
    // (Deleting the account: never charged again. If that can't be done now, the account isn't deleted yet.)
    if (d.renew || d.paid > now) {
      const r = d.src === "stripe" ? await stripeDelete(env, d.sub) : d.renew ? await playSub(env, d.token, "cancel") : { ok: true };
      if (!r.ok && r.status !== 404 && r.status !== 410) return { error: "could not cancel", status: 502 };
    }
    await fetch(`${FS}/plus/${uid}`, { method: "DELETE", headers: { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_FS)}` } });
    return { ok: true, status: 200 };
  }
  return { error: "bad request", status: 400 };
}
/** Stripe's page for subscribing, or for one more month ahead. */
async function plusStart(env, uid, body) {
  const ahead = body.plus === "ahead", away = body?.away === true, now = Date.now();
  if (!ahead && body.plus !== "month") return { error: "bad request", status: 400 };
  if (!stripeLive(env) || !env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  let d = await adminGet(env, `plus/${uid}`);
  if (d?.sub && d.renew && now >= d.paid) { await plusLook(env, uid, d); d = await adminGet(env, `plus/${uid}`); }
  const on = d && now < d.until;
  if (ahead ? !on || !d.renew || d.src !== "stripe" : on && d.renew) return { error: "already", status: 409 };
  if (ahead && d.paid - now > AHEAD_WINDOW) return { error: "ahead", status: 409 };
  const kind = ahead ? "ahead" : "1", form = {
    mode: ahead ? "payment" : "subscription",
    "line_items[0][quantity]": "1", "line_items[0][price_data][currency]": "usd", "line_items[0][price_data][unit_amount]": String(PLUS_CENTS),
    "line_items[0][price_data][product_data][name]": ahead ? "Bellmont Plus: next month, paid ahead" : "Bellmont Plus",
    ...(ahead ? { "payment_intent_data[metadata][uid]": uid, "payment_intent_data[metadata][plus]": "ahead" }
      : { "line_items[0][price_data][recurring][interval]": "month", "subscription_data[metadata][uid]": uid, "subscription_data[metadata][plus]": "1" }),
    client_reference_id: uid, "metadata[uid]": uid, "metadata[plus]": kind,
    success_url: away ? `${SITE}/paid.html` : `${SITE}/?pay=done`, cancel_url: away ? `${SITE}/paid.html?cancelled=1` : `${SITE}/?pay=cancelled`,
  };
  let res = await stripe(env, "checkout/sessions", d?.customer ? { ...form, customer: d.customer } : form);
  if (!res.ok && d?.customer) res = await stripe(env, "checkout/sessions", form); // (that customer is gone)
  const s = await res.json().catch(() => null);
  if (!res.ok || !s?.url || !s?.id) return { error: `stripe ${res.status}`, status: 502 };
  return { id: s.id, url: s.url, status: 200 };
}
/** A finished Checkout page for the membership. */
async function plusCredit(env, s) {
  const uid = s?.metadata?.uid;
  if (s?.livemode !== true || !UID_RE.test(uid ?? "")) return "used";
  if (s.payment_status !== "paid") return "unpaid";
  if (s.metadata.plus === "ahead") {
    if (!usdSession(s, PLUS_CENTS)) return "unpaid";
    return plusAhead(env, uid, `stripe_${s.id}`, { via: "stripe", plus: "ahead", cents: s.amount_total });
  }
  const sub = typeof s.subscription === "string" ? s.subscription : s.subscription?.id;
  if (!sub) return "used";
  await plusStripe(env, sub, uid);
  return (await adminGet(env, `plus/${uid}`))?.sub === sub ? "added" : "unpaid";
}
/** A payment given back in full (or disputed): a month paid ahead is taken off again; the membership's own ends it. */
async function plusRefund(env, charge) {
  const now = Date.now(), done = `refund_${charge.id}`;
  if (charge.livemode !== true || (await adminGet(env, `purchases/${done}`))) return;
  if (charge.metadata?.plus === "ahead") {
    const uid = charge.metadata.uid, d = UID_RE.test(uid ?? "") ? await adminGet(env, `plus/${uid}`) : null;
    if (!d) return;
    const back = addMonths(d.paid, -1, d.day);
    // (Stripe's next charge comes forward again; with no time left, it simply ends.)
    if (d.src === "stripe" && d.sub && d.paid > now) {
      const r = back > now + HOUR ? await stripe(env, `subscriptions/${d.sub}`, { trial_end: String(Math.round(back / 1000)), proration_behavior: "none" }) : await stripeDelete(env, d.sub);
      if (!r.ok && r.status !== 404 && r.status !== 400) throw new Error(`stripe ${r.status}`);
    }
    await plusChange(env, uid, (cur) => (!cur ? null : back > now + HOUR ? plusSettle({ ...cur, paid: Math.min(cur.paid, back), ahead: 0 }, now) : plusEnd(cur, now)), { id: done, info: { via: "stripe", refund: charge.id } });
    return;
  }
  const customer = typeof charge.customer === "string" ? charge.customer : charge.customer?.id;
  if (!customer) return;
  const res = await stripe(env, `subscriptions?customer=${encodeURIComponent(customer)}&status=all&limit=20`);
  if (!res.ok) throw new Error(`stripe ${res.status}`);
  for (const s of (await res.json()).data ?? []) {
    const uid = s.metadata?.uid;
    if (s.metadata?.plus !== "1" || !UID_RE.test(uid ?? "") || (await adminGet(env, `plus/${uid}`))?.sub !== s.id) continue;
    if (s.status !== "canceled") { const r = await stripeDelete(env, s.id); if (!r.ok && r.status !== 404) throw new Error(`stripe ${r.status}`); }
    await plusChange(env, uid, (cur) => (cur?.sub === s.id ? plusEnd(cur, now) : null), { id: done, info: { via: "stripe", refund: charge.id } });
    return;
  }
}
/** Stripe's news about subscriptions and refunds. */
async function plusEvent(env, e) {
  const o = e.data?.object ?? {};
  if (e.type.startsWith("customer.subscription.")) { if (o.metadata?.plus === "1") await plusStripe(env, o.id); return true; }
  if (e.type === "invoice.paid" || e.type === "invoice.payment_failed") {
    const sub = o.subscription ?? o.parent?.subscription_details?.subscription, id = typeof sub === "string" ? sub : sub?.id;
    if (id) await plusStripe(env, id);
    return true;
  }
  if (e.type === "charge.refunded") { if (o.refunded === true) await plusRefund(env, o); return true; }
  if (e.type === "charge.dispute.created") {
    const r = await stripe(env, `charges/${typeof o.charge === "string" ? o.charge : o.charge?.id}`);
    if (!r.ok) throw new Error(`stripe ${r.status}`);
    await plusRefund(env, await r.json());
    return true;
  }
  return false;
}
async function playBuy(env, uid, body) {
  if (body?.sku === PLUS_SKU || body?.sku === AHEAD_SKU) return playPlusBuy(env, uid, body);
  const sku = body?.sku, token = body?.token, n = PLAY_SKUS[sku];
  if (!n || typeof token !== "string" || token.length < 10 || token.length > 4000) return { error: "bad request", status: 400 };
  if (!env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  const key = `play:${await sha256(token)}`;
  const done = await env.SUBS.get(key);
  if (done) return done === uid ? { ok: true, already: true, status: 200 } : { error: "used", status: 409 };
  const res = await fetch(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PLAY_PACKAGE}/purchases/products/${sku}/tokens/${encodeURIComponent(token)}`, {
    headers: { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_PLAY)}` },
  });
  if (!res.ok) return { error: `google ${res.status}`, status: 502 };
  const p = await res.json();
  if ((p.purchaseState ?? 0) !== 0) return { error: "not paid", status: 402 };
  // (Ours consume a purchase only after it's added here: one already consumed but never added isn't ours to add.)
  if (p.consumptionState === 1) return { error: "used", status: 409 };
  const r = await creditOnce(env, uid, n, key.replace(":", "_"), { via: "play", sku });
  if (r === "used") return { error: "used", status: 409 };
  if (r === "failed") return { error: "save failed", status: 500 };
  await env.SUBS.put(key, uid);
  return { ok: true, status: 200 };
}
/** The membership (or a month ahead of it) bought through Google Play. */
async function playPlusBuy(env, uid, body) {
  const { sku, token } = body;
  if (typeof token !== "string" || token.length < 10 || token.length > 4000) return { error: "bad request", status: 400 };
  if (!env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  if (sku === PLUS_SKU) {
    const r = await plusPlay(env, uid, token);
    return r === "unpaid" ? { error: "not paid", status: 402 } : r === "used" ? { error: "used", status: 409 } : { ok: true, status: 200 };
  }
  const id = `play_${await sha256(token)}`, done = await adminGet(env, `purchases/${id}`);
  if (done) return done.uid === uid ? { ok: true, already: true, status: 200 } : { error: "used", status: 409 };
  const res = await fetch(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PLAY_PACKAGE}/purchases/products/${sku}/tokens/${encodeURIComponent(token)}`, { headers: { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_PLAY)}` } });
  if (!res.ok) return { error: `google ${res.status}`, status: 502 };
  const p = await res.json();
  if ((p.purchaseState ?? 0) !== 0) return { error: "not paid", status: 402 };
  if (p.consumptionState === 1) return { error: "used", status: 409 };
  return (await plusAhead(env, uid, id, { via: "play", plus: "ahead", sku })) === "used" ? { error: "used", status: 409 } : { ok: true, status: 200 };
}
/** An answer typed into a message notification on an Android phone. */
async function replyFromNotification(env, body) {
  if (!env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  const who = await checkReplyToken(env, body?.token);
  if (!who) return { error: "unauthorized", status: 401 };
  const text = typeof body?.text === "string" ? body.text.slice(0, 65536) : "";
  if (!text.trim()) return { error: "empty", status: 400 };
  if (isRestricted(await mustGet(env, `restricted/${who.me}`))) return { error: "restricted", status: 403 };
  // (Only between friends: the friend's list must still have this player.)
  const me = await adminGet(env, `friends/${who.friend}/list/${who.me}`);
  if (!me) return { error: "not friends", status: 403 };
  const at = Date.now();
  const id = await adminAdd(env, `chats/${chatId(who.me, who.friend)}/messages`, { from: who.me, to: who.friend, text, at });
  if (!id) return { error: "could not save", status: 500 };
  await pushChat(env, { to: who.friend, from: who.me, id, at, name: me.name || "", photo: me.photo, text });
  return { ok: true, id, status: 200 };
}

// ---------- broadcasts ----------
const BATCH = 20; // players per run (the free plan allows 50 outgoing requests per run)
const currentBroadcast = async (env) => { try { return JSON.parse((await env.SUBS.get("broadcast")) ?? "null"); } catch { return null; } };
const pick = (texts, lang) => (texts && (texts[lang] || texts.en)) || "";
async function sendBroadcast(env) {
  const b = await currentBroadcast(env);
  if (!b || b.done || !b.id) return;
  const page = await env.SUBS.list({ prefix: "subs:", limit: BATCH, ...(b.cursor ? { cursor: b.cursor } : {}) });
  let sent = 0;
  for (const k of page.keys) {
    const uid = k.name.slice(5);
    sent += await push(env, uid, (sub) => ({ title: pick(b.title, sub.lang), body: pick(b.body, sub.lang), tag: `news-${b.id}`, link: b.link ?? "/" }));
  }
  const next = page.list_complete ? { ...b, cursor: null, done: true } : { ...b, cursor: page.cursor };
  next.sent = (b.sent ?? 0) + sent;
  await env.SUBS.put("broadcast", JSON.stringify(next));
}

// ---------- reports, restricted and removed accounts ----------
// accounts/<uid> { name, names, first, left }: every account that has had a username, kept after it's deleted.
// reports/<id> { by, about, at, sent, tries }, restricted/<uid> { until, hours, at, gone }, devices/<uid> { ids },
// banned/e_<sha256 of an email> and banned/d_<sha256 of a device id>: all written only here (firestore.rules).
const SUPPORT = "bellmontcity.support@gmail.com";
const ROOT = `projects/${PROJECT}/databases/(default)/documents`, FSV = "https://firestore.googleapis.com/v1/";
const FIRST_HOURS = 30 * 24, MORE = 2, FOREVER = 4102444800000;
const inDays = (hours) => `${Math.round(hours / 2.4) / 10} days`;
const SCOPE_AUTH = "https://www.googleapis.com/auth/identitytoolkit";
const adminHead = async (env) => ({ Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_FS)}`, "Content-Type": "application/json" });
const docFields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, fsVal(v)]));
const setWrite = (path, o) => ({ update: { name: `${ROOT}/${path}`, fields: docFields(o) } });
const patchWrite = (path, o) => ({ update: { name: `${ROOT}/${path}`, fields: docFields(o) }, updateMask: { fieldPaths: Object.keys(o) }, currentDocument: { exists: true } });
async function adminCommit(env, writes) {
  for (let i = 0; i < writes.length; i += 400) {
    const r = await fetch(`${FSV}${ROOT}:commit`, { method: "POST", headers: await adminHead(env), body: JSON.stringify({ writes: writes.slice(i, i + 400) }) });
    if (!r.ok) throw new Error(`firestore ${r.status}`);
  }
}
/** A document, null if it isn't there; anything else is an error (never taken for "not there"). */
async function mustGet(env, path) {
  const r = await fetch(`${FS}/${path}`, { headers: await adminHead(env) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`firestore ${r.status}`);
  return Object.fromEntries(Object.entries((await r.json()).fields ?? {}).map(([k, v]) => [k, val(v)]));
}
/** Documents of a collection (every one with that name if `every`) with field == value: the raw answer. */
async function findRaw(env, collectionId, { field, value, every = false, parent = "", limit = 0, names = false, latest = "" } = {}) {
  const q = { from: [{ collectionId, ...(every ? { allDescendants: true } : {}) }] };
  if (field) q.where = { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: fsVal(value) } };
  if (names) q.select = { fields: [{ fieldPath: "__name__" }] };
  if (latest) q.orderBy = [{ field: { fieldPath: latest }, direction: "DESCENDING" }];
  if (limit) q.limit = limit;
  const r = await fetch(`${FS}${parent ? `/${parent}` : ""}:runQuery`, { method: "POST", headers: await adminHead(env), body: JSON.stringify({ structuredQuery: q }) });
  if (!r.ok) throw new Error(`firestore ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.text();
}
const find = async (env, collectionId, opts) => JSON.parse(await findRaw(env, collectionId, opts)).filter((x) => x.document)
  .map(({ document: d }) => ({ name: d.name, id: d.name.split("/").pop(), ...Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, val(v)])) }));
/** One of the creator's lists as Firestore's raw answer, `limit` documents after the one called `after`. */
async function listRaw(env, collectionId, fields, after, limit) {
  const q = { from: [{ collectionId }], select: { fields: fields.map((fieldPath) => ({ fieldPath })) }, orderBy: [{ field: { fieldPath: "__name__" }, direction: "ASCENDING" }], limit, ...(after ? { startAt: { values: [{ referenceValue: `${ROOT}/${collectionId}/${after}` }], before: false } } : {}) };
  const r = await fetch(`${FS}:runQuery`, { method: "POST", headers: await adminHead(env), body: JSON.stringify({ structuredQuery: q }) });
  if (!r.ok) throw new Error(`firestore ${r.status}`);
  return r;
}
/** Keeps an account in the list of every account: its name (and the ones before it) and when it was first seen. */
const noteWrite = (uid, name, first, more = {}) => ({
  update: { name: `${ROOT}/accounts/${uid}`, fields: docFields({ name, ...more }) }, updateMask: { fieldPaths: ["name", ...Object.keys(more)] },
  updateTransforms: [{ fieldPath: "names", appendMissingElements: { values: [{ stringValue: name }] } }, { fieldPath: "first", minimum: { integerValue: String(Math.round(first)) } }],
});
/** Once a day, a couple of hundred per run: every player there is goes into that list (names are also noted as they're
 *  taken, changed or given up). */
async function noteAccounts(env) {
  if (!env.FCM_SERVICE_ACCOUNT) return;
  const today = new Date().toISOString().slice(0, 10), at = JSON.parse((await env.SUBS.get("accounts-noted")) ?? "{}");
  if (at.day === today) return;
  const docs = (await (await listRaw(env, "players", ["username", "createdAt"], at.after, 200)).json()).filter((x) => x.document).map((x) => x.document);
  const writes = docs.filter((d) => val(d.fields?.username)).map((d) => noteWrite(d.name.split("/").pop(), val(d.fields.username), Math.min(val(d.fields.createdAt) ?? Infinity, Date.parse(d.createTime))));
  if (writes.length) await adminCommit(env, writes);
  await env.SUBS.put("accounts-noted", JSON.stringify(docs.length < 200 ? { day: today } : { day: at.day, after: docs.at(-1).name.split("/").pop() }));
}
const isRestricted = (r, now = Date.now()) => !!r && (r.until ?? 0) > now;

/** The device the caller plays on. A device or email of a removed account can't make a new one. */
async function noteDevice(env, uid, email, body) {
  const id = body?.id;
  if (typeof id !== "string" || !/^[a-z0-9-]{16,64}$/.test(id)) return { error: "bad request", status: 400 };
  if (!env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  const player = await mustGet(env, `players/${uid}`);
  if (!player) {
    const [d, e] = await Promise.all([mustGet(env, `banned/d_${await sha256(id)}`), email ? mustGet(env, `banned/e_${await sha256(email.toLowerCase())}`) : null]);
    if (d || e) return { banned: true, status: 200 };
  }
  await adminCommit(env, [{ transform: { document: `${ROOT}/devices/${uid}`, fieldTransforms: [{ fieldPath: "ids", appendMissingElements: { values: [{ stringValue: id }] } }] } }, ...(player?.username ? [noteWrite(uid, player.username, player.createdAt ?? Date.now())] : [])]);
  return { ok: true, status: 200 };
}

/** A friend reported. The email goes out right after; if it can't, the cron tries again. */
async function takeReport(env, ctx, from, body) {
  const about = String(body?.uid ?? ""), now = Date.now();
  if (!UID_RE.test(about) || about === from) return { error: "bad request", status: 400 };
  if (!env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  if (isRestricted(await mustGet(env, `restricted/${from}`), now)) return { error: "restricted", status: 403 };
  // (A friend, or someone they have a chat with: the other one may have just ended the friendship.)
  if (!(await mustGet(env, `friends/${from}/list/${about}`)) && !(await find(env, "messages", { parent: `chats/${chatId(from, about)}`, limit: 1 })).length) return { error: "not friends", status: 403 };
  // (Each report sends an email: the same player again only after 24 hours, and ten a day in all.)
  const mine = await find(env, "reports", { field: "by", value: from });
  const last = Math.max(0, ...mine.filter((r) => r.about === about).map((r) => r.at));
  if (now - last < DAY) return { already: true, at: last, status: 200 };
  if (mine.filter((r) => now - r.at < DAY).length >= 10) return { error: "too many", status: 429 };
  const id = await adminAdd(env, "reports", { by: from, about, at: now, sent: 0, tries: 0 });
  if (!id) return { error: "could not save", status: 500 };
  ctx.waitUntil(sendReport(env, id).catch(() => {}));
  return { ok: true, at: now, status: 200 };
}

/** How many friends a player has and who they are; nothing of it for a private account (or one who blocked the one looking). */
async function showProfile(env, from, body) {
  const uid = String(body?.uid ?? "");
  if (!UID_RE.test(uid)) return { error: "bad request", status: 400 };
  if (!env.FCM_SERVICE_ACCOUNT) return { error: "not set up", status: 503 };
  const [player, privacy, block, list] = await Promise.all([mustGet(env, `players/${uid}`), mustGet(env, `friends/${uid}/settings/privacy`), mustGet(env, `friends/${uid}/blocked/${from}`), find(env, "list", { parent: `friends/${uid}` })]);
  // (Nobody is told they're blocked. Searching for someone who blocked them, `find`: as if there were no such player;
  // their profile, reached another way: like any private one.)
  if (!player || (block && body.find)) return { gone: true, status: 200 };
  if (uid !== from && ((privacy?.private ?? privacy?.hideFriends) || block)) return { hidden: true, status: 200 };
  return { count: list.length, friends: list.map((f) => ({ uid: f.id, name: f.name.includes("/") ? "" : f.name, photo: f.photo ?? null })), status: 200 };
}

// The links in the email: "<report>.<player>.<signature>".
async function modKey(env) {
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode(`mod:${env.VAPID_PRIVATE_JWK}`)), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function modToken(env, report, uid) {
  return `${report}.${uid}.${b64u(await crypto.subtle.sign("HMAC", await modKey(env), enc.encode(`${report}.${uid}`)))}`;
}
async function readModToken(env, token) {
  const [report, uid, sig, more] = String(token ?? "").split(".");
  if (more !== undefined || !/^[A-Za-z0-9]{10,40}$/.test(report ?? "") || !UID_RE.test(uid ?? "") || !sig) return null;
  let bytes; try { bytes = fromB64u(sig); } catch { return null; }
  return (await crypto.subtle.verify("HMAC", await modKey(env), bytes, enc.encode(`${report}.${uid}`))) ? { report, uid } : null;
}
const esc = (t) => String(t ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const utc = (ms) => `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;

/** The two players' names, for the creator: { uid: username (their name) }. */
async function namesOf(env, uids) {
  const out = {};
  const r = await fetch(`${FS}:batchGet`, { method: "POST", headers: await adminHead(env), body: JSON.stringify({ documents: uids.map((u) => `${ROOT}/players/${u}`), mask: { fieldPaths: ["username", "name"] } }) });
  if (!r.ok) throw new Error(`firestore ${r.status}`);
  for (const x of await r.json()) if (x.found) { const f = x.found.fields ?? {}, u = val(f.username) ?? "", n = val(f.name); out[x.found.name.split("/").pop()] = n && n !== u ? `${u} (${n})` : u; }
  return out;
}
/** The whole chat between the reported player and the one who reported them, unsent messages too, as Firestore's raw
 *  answers; never their chats with anyone else. (`light`: only its latest hundred, when all of it was too much to send.) */
async function chatOf(env, uid, by, light) {
  return Promise.all(["messages", "unsent"].map((c) => findRaw(env, c, { parent: `chats/${chatId(uid, by)}`, ...(light ? { latest: "at", limit: 100 } : {}) })));
}
async function sendReport(env, id) {
  const key = (env.RESEND_API_KEY ?? "").trim(), r = await mustGet(env, `reports/${id}`);
  if (!key || !r || r.sent) return;
  const tries = (r.tries ?? 0) + 1;
  await adminCommit(env, [patchWrite(`reports/${id}`, { tries })]); // (counted first: a try that dies still counts)
  const light = tries > 3, raw = await chatOf(env, r.about, r.by, light);
  const all = (await find(env, "reports", { field: "about", value: r.about })).sort((a, b) => a.at - b.at);
  const names = await namesOf(env, [r.about, r.by]);
  const nth = Math.max(1, all.findIndex((x) => x.id === id) + 1), who = names[r.about] || "Deleted account", by = names[r.by] || "Deleted account";
  const link = `${WORKER}/mod?t=${await modToken(env, id, r.about)}`;
  const safe = (t) => t.replaceAll("<", "\\u003c");
  const info = safe(JSON.stringify({ about: r.about, by: r.by, names, at: r.at, nth, link, light }));
  const page = CHAT_PAGE.replace("/*INFO*/", () => info).replace("/*RAW*/", () => raw.map(safe).join(","));
  const bytes = enc.encode(page), parts = [];
  for (let i = 0; i < bytes.length; i += 32766) parts.push(btoa(String.fromCharCode.apply(null, bytes.subarray(i, i + 32766))));
  const count = nth === 1 ? "This is the first report about them." : `This is report number ${nth} about them.`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `report-${id}${light ? "-light" : ""}` },
    body: JSON.stringify({
      from: "Bellmont City <onboarding@resend.dev>", to: [SUPPORT], subject: `Report ${nth} about ${who}`,
      html: `<div style="font:16px/1.5 system-ui,sans-serif;max-width:34rem"><h2>${esc(by)} reported ${esc(who)}</h2><p>${count} Sent ${utc(r.at)}.</p><p>${light ? "Their whole chat was too big to send, so the attached file has its latest messages." : "The attached file has a fresh copy of the whole chat between these two players, with unsent messages in red. Download it and open it in your browser."}</p><p><a href="${link}" style="display:inline-block;background:#ffb547;color:#1a1205;padding:.7rem 1.2rem;border-radius:.6rem;font-weight:700;text-decoration:none">Decide what to do</a></p><p style="color:#777;font-size:13px">Don't forward this email: anyone with the link or the file can see every account, restrict them and remove them for good.</p></div>`,
      attachments: [{ filename: `chat-${who.replace(/[^a-z0-9_]/gi, "") || "player"}-report-${nth}.html`, content: parts.join("") }],
    }),
  });
  // (409: this same report already went out.)
  if (!res.ok && res.status !== 409) throw new Error(`resend ${res.status}`);
  await adminCommit(env, [patchWrite(`reports/${id}`, { sent: Date.now() })]);
}
/** Reports whose email hasn't gone out yet, one per run. */
async function retryReports(env) {
  if (!env.RESEND_API_KEY || !env.FCM_SERVICE_ACCOUNT) return;
  const next = (await find(env, "reports", { field: "sent", value: 0, limit: 20 })).find((r) => Date.now() - r.at > 120e3 && (r.tries ?? 0) < 12);
  if (next) await sendReport(env, next.id);
}

/** Where a reported player stands, and what can be done now. */
async function standing(env, uid) {
  const [r, reports, player, kept] = await Promise.all([mustGet(env, `restricted/${uid}`), find(env, "reports", { field: "about", value: uid }), mustGet(env, `players/${uid}`), mustGet(env, `accounts/${uid}`)]);
  const now = Date.now(), last = Math.max(0, ...reports.map((x) => x.at)), on = isRestricted(r, now);
  // The first is a month; each next one is twice as long as the last (and never under a month): after a new report, or
  // once the last one ran its whole time (lifted early, the same again).
  const newer = !r?.hours || last > (r.at ?? 0) || (!on && r.until >= (r.at ?? 0) + r.hours * HOUR);
  return { r, missing: !player && !r?.gone, name: player?.username ?? "", was: player?.username ?? kept?.name ?? "", first: Math.min(player?.createdAt ?? Infinity, kept?.first ?? Infinity), left: r?.gone ? r.at : kept?.left, gone: !!r?.gone, done: !!r?.gone && !player, on, count: reports.length, hours: !r?.hours ? FIRST_HOURS : newer ? Math.max(FIRST_HOURS, r.hours * MORE) : r.hours, canRestrict: !on || newer, version: r?.at ?? 0 };
}
const modPage = (body, status = 200) => new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Bellmont City: report</title><style>
body{margin:0;background:#0b1231;color:#e9ecf5;font:17px/1.5 system-ui,sans-serif}main{max-width:30rem;margin:0 auto;padding:2rem 1.2rem}h1{font-size:1.5rem;margin:0 0 .5rem}
form{margin:.8rem 0}button,.b{display:block;width:100%;box-sizing:border-box;padding:.85rem;border:0;border-radius:.7rem;font:700 1rem system-ui;cursor:pointer;background:#ffb547;color:#1a1205;text-align:center;text-decoration:none}
.red{background:#d93a3a;color:#fff}.grey{background:#38406a;color:#fff}input[type=text]{width:100%;box-sizing:border-box;padding:.8rem;margin:0 0 .7rem;border-radius:.6rem;border:1px solid #56609a;background:#141c44;color:#fff;font-size:1rem}
.s{padding:.8rem 1rem;border-radius:.7rem;background:#161e48}small{color:#a9b1cf}.back{color:#ffb547;font-weight:600;text-decoration:none}h1{margin-top:.8rem}summary{cursor:pointer;color:#ff9a9a;font-weight:600;padding:.8rem 0}hr{border:0;border-top:1px solid #2a3365;margin:1.6rem 0}</style><main>${body}</main></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "X-Robots-Tag": "noindex", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'" } });
/** The list of every account (accounts-page.html, which asks for the lists itself). */
function accountsPage(token) {
  const nonce = b64u(crypto.getRandomValues(new Uint8Array(16)));
  return new Response(ACCOUNTS_PAGE.replace("/*NONCE*/", nonce).replace('/*TOKEN*/""', () => JSON.stringify(token)), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY", "X-Robots-Tag": "noindex", "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; connect-src 'self'; img-src ${SITE} https://*.googleusercontent.com; frame-ancestors 'none'; base-uri 'none'` } });
}
/** The creator's page. Opening it never changes anything (mail scanners open links): only its buttons do. */
async function modDo(env, request, url) {
  const form = request.method === "POST" ? await request.formData() : null;
  const token = String((form ? form.get("t") : url.searchParams.get("t")) ?? ""), who = await readModToken(env, token);
  if (!who) return modPage("<h1>This link doesn't work</h1><p>Open it again from the report's email.</p>", 403);
  // (The link opens the whole of it: the player it's about, the list of every account, and any of those.)
  const list = form?.get("list");
  if (list) {
    const fields = { accounts: ["name", "names", "first", "left"], players: ["username", "photo", "createdAt"], restricted: ["until", "at", "gone"], reports: ["about", "by"] }[list], after = String(form.get("after") ?? "");
    if (!fields || !/^[A-Za-z0-9]{0,64}$/.test(after)) return json({ error: "bad request" }, 400, "");
    return new Response((await listRaw(env, list, fields, after, 1000)).body, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  }
  if (!form && url.searchParams.get("all")) return accountsPage(token);
  const uid = String((form ? form.get("u") : url.searchParams.get("u")) || who.uid), picked = uid !== who.uid;
  if (!UID_RE.test(uid)) return modPage("<h1>There's no such account</h1>", 404);
  const all = `/mod?t=${encodeURIComponent(token)}&amp;all=1`, back = picked ? `<a class="back" href="${all}">← All accounts</a>` : "", others = picked ? "" : `<hr><a class="b grey" href="${all}">See all accounts</a>`;
  let s = await standing(env, uid), note = "";
  const act = s.missing ? null : form?.get("act"), same = Number(form?.get("v")) === s.version;
  if (act && !s.done) {
    if (!same && act !== "remove") note = "Something had already changed, so nothing was done. This is how it is now.";
    else if (act === "restrict" && !s.gone && s.canRestrict) {
      const at = Date.now();
      await adminCommit(env, [setWrite(`restricted/${uid}`, { until: at + s.hours * HOUR, hours: s.hours, at, gone: 0 })]);
      note = `Done. Restricted for ${inDays(s.hours)}.`;
    } else if (act === "lift" && !s.gone && s.on) {
      await adminCommit(env, [patchWrite(`restricted/${uid}`, { until: Date.now() - 1 })]);
      note = "Done. They can use their account again.";
    } else if (act === "remove") {
      if (!s.gone && String(form.get("name") ?? "").trim().toLowerCase() !== s.name) note = "The username didn't match, so nothing was removed.";
      else { await removeAccount(env, uid); note = "Done. The account was removed."; }
    }
    s = await standing(env, uid);
  }
  const button = (a, text, cls = "", more = "") => `<form method="post" action="/mod"><input type="hidden" name="t" value="${esc(token)}"><input type="hidden" name="u" value="${esc(uid)}"><input type="hidden" name="v" value="${s.version}"><input type="hidden" name="act" value="${a}">${more}<button class="${cls}">${text}</button></form>`;
  const state = s.done ? "Removed for good." : s.gone ? "Being removed: it didn't finish." : s.on ? `Restricted until ${utc(s.r.until)}.` : s.r?.hours ? `Not restricted now. Last time: ${inDays(s.r.hours)}.` : "Not restricted.";
  const joined = Number.isFinite(s.first) ? `<br><small>Joined ${utc(s.first).slice(0, 10)}</small>` : "", ended = s.left ? `<br><small>${s.gone ? "Removed" : "Deleted"} ${utc(s.left).slice(0, 10)}</small>` : "";
  if (s.missing) return modPage(`${back}<h1>${esc(s.was || "This account doesn't exist any more")}</h1><p class="s">Its player deleted this account.${joined}${ended}</p>${others}`);
  return modPage(`${back}<h1>${esc(s.was || "Removed account")}</h1>${note ? `<p class="s"><b>${note}</b></p>` : ""}<p class="s">${state}<br><small>Reports about them: ${s.count}</small>${joined}${s.gone ? ended : ""}</p>
${s.gone ? (s.done ? "" : button("remove", "Finish removing it", "red")) : `${s.on ? button("lift", "Lift the restriction now", "grey") : ""}${s.canRestrict ? button("restrict", `${s.on ? "Restrict again" : "Restrict"} for ${inDays(s.hours)}${s.on ? ", from now" : ""}`) : ""}
<details${form?.get("act") === "remove" ? " open" : ""}><summary>Remove this account for good…</summary><p>This can't be undone. No new account can be made with its email, or on any device it was used on.</p>${button("remove", "Remove the account for good", "red", `<input type="text" name="name" autocomplete="off" autocapitalize="none" required placeholder="Type ${esc(s.name)} to confirm">`)}</details>`}${others}`);
}
const authApi = async (env, act, body) => fetch(`https://identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:${act}`, { method: "POST", headers: { Authorization: `Bearer ${await fcmAccessToken(env, SCOPE_AUTH)}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
/** The messages a player sent, unsent copies too, and their "seen" marks. */
async function eraseChats(env, uid) {
  const sent = (await Promise.all(["messages", "unsent"].map((c) => find(env, c, { every: true, field: "from", value: uid, names: true })))).flat();
  const seen = new Set(sent.map((d) => `${d.name.split("/").slice(0, -2).join("/")}/seen/${uid}`));
  await adminCommit(env, [...sent.map((d) => d.name), ...seen].map((name) => ({ delete: name })));
}
/** Removes an account for good. Safe to run again if it stopped half way: the sign-in goes last. */
async function removeAccount(env, uid) {
  const now = Date.now(), [old, player] = await Promise.all([mustGet(env, `restricted/${uid}`), mustGet(env, `players/${uid}`)]);
  if (player?.username) await adminCommit(env, [noteWrite(uid, player.username, player.createdAt ?? now, { left: now })]);
  await adminCommit(env, [setWrite(`restricted/${uid}`, { until: FOREVER, hours: old?.hours ?? 0, at: now, gone: 1 })]);
  // Its emails and devices can't make a new account.
  const look = await authApi(env, "lookup", { localId: [uid] });
  if (!look.ok) throw new Error(`sign-in service ${look.status}`);
  const user = (await look.json()).users?.[0], known = await find(env, "emails", { field: "uid", value: uid });
  const emails = new Set([user?.email, ...(user?.providerUserInfo ?? []).map((p) => p.email), ...known.map((e) => e.id)].filter(Boolean).map((e) => e.toLowerCase()));
  const dev = await fetch(`${FS}/devices/${uid}`, { headers: await adminHead(env) });
  if (!dev.ok && dev.status !== 404) throw new Error(`firestore ${dev.status}`);
  const ids = dev.ok ? ((await dev.json()).fields?.ids?.arrayValue?.values ?? []).map((v) => v.stringValue) : [];
  const bans = await Promise.all([...[...emails].map(async (e) => `e_${await sha256(e)}`), ...ids.map(async (d) => `d_${await sha256(d)}`)]);
  if (bans.length) await adminCommit(env, bans.map((b) => setWrite(`banned/${b}`, { at: now })));
  // Never charged again.
  const plus = await plusDo(env, uid, { act: "delete" });
  if (plus.status !== 200) throw new Error("their subscription couldn't be stopped");
  await eraseChats(env, uid);
  const subs = ["list", "requests", "sent", "invites", "blocked", "reported", "settings"];
  const [lists, slots, names] = await Promise.all([Promise.all(subs.map((c) => find(env, c, { parent: `friends/${uid}`, names: true }))), find(env, "slots", { parent: `saves/${uid}`, names: true }), find(env, "usernames", { field: "uid", value: uid, names: true })]);
  const gone = [...lists.flat(), ...slots, ...names, ...known].map((d) => d.name);
  const other = { list: "list", requests: "sent", sent: "requests" }; // (the other player's side of each)
  subs.forEach((c, i) => { if (other[c]) for (const d of lists[i]) gone.push(`${ROOT}/friends/${d.id}/${other[c]}/${uid}`); });
  for (const p of ["players", "restores", "devices"]) gone.push(`${ROOT}/${p}/${uid}`);
  await forgetPlayer(env, uid);
  const out = await authApi(env, "delete", { localId: uid });
  if (!out.ok && !/USER_NOT_FOUND/.test(await out.text())) throw new Error(`sign-in service ${out.status}`);
  await adminCommit(env, gone.map((name) => ({ delete: name })));
}
async function forgetPlayer(env, uid) {
  for (const s of await subsOf(env, uid)) if (s.fcm && (await env.SUBS.get(`fcm:${s.fcm}`)) === uid) await env.SUBS.delete(`fcm:${s.fcm}`);
  await env.SUBS.delete(`subs:${uid}`); await env.SUBS.delete(`app:${uid}`);
}

export default {
  async scheduled(event, env, ctx) {
    if (Math.floor((event?.scheduledTime ?? Date.now()) / 60e3) % 5 === 0) { ctx.waitUntil(retryReports(env).catch(() => {})); ctx.waitUntil(noteAccounts(env).catch((e) => console.log("accounts", String(e?.message ?? e)))); }
    ctx.waitUntil(sendBroadcast(env));
  },
  async fetch(request, env, ctx) {
    const origin = request.headers.get("Origin") ?? "";
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/") return json({ ok: true, service: "bellmont-push" }, 200, origin);
    // (The server's clock: the game stamps chat messages with it, never a device's own clock, which can be off.)
    if (request.method === "GET" && url.pathname === "/time") return json({ now: Date.now() }, 200, origin);
    // (A health check: whether the service-account key is there and signs in — never the key itself.)
    if (request.method === "GET" && url.pathname === "/health") {
      const check = async (scope) => { try { await fcmAccessToken(env, scope); return "ok"; } catch (e) { return String(e?.message ?? e).slice(0, 200); } };
      let keyShape = "missing";
      if (env.FCM_SERVICE_ACCOUNT) { try { const k = JSON.parse(env.FCM_SERVICE_ACCOUNT); keyShape = k.private_key && k.client_email ? `json, project ${k.project_id}` : "json without key fields"; } catch { keyShape = "not valid JSON"; } }
      const sk = (env.STRIPE_SECRET_KEY ?? "").trim();
      let stripeState = !sk ? "missing" : /^(sk|rk)_test_/.test(sk) ? "test key (a live one is needed)" : !stripeLive(env) ? "not a secret key" : "";
      if (!stripeState) stripeState = await stripe(env, "checkout/sessions?limit=1").then((r) => (r.ok ? "ok" : `refused by Stripe (${r.status})`), () => "Stripe can't be reached");
      const wh = (env.STRIPE_WEBHOOK_SECRET ?? "").trim();
      // (Whether reports can be emailed, and accounts removed.)
      const accounts = env.FCM_SERVICE_ACCOUNT ? await authApi(env, "lookup", { localId: ["nobody"] }).then((r) => (r.ok ? "ok" : `refused (${r.status})`), (e) => String(e?.message ?? e).slice(0, 200)) : "-";
      const chats = env.FCM_SERVICE_ACCOUNT ? await find(env, "unsent", { every: true, field: "from", value: "nobody" }).then(() => "ok", (e) => String(e?.message ?? e).slice(0, 300)) : "-";
      return json({ reports: (env.RESEND_API_KEY ?? "").trim().startsWith("re_") ? "ok" : "RESEND_API_KEY is missing", accounts, chats, stripe: stripeState, stripeWebhook: !wh ? "missing" : wh.startsWith("whsec_") ? "ok" : "not a signing secret", key: keyShape, fcm: env.FCM_SERVICE_ACCOUNT ? await check(SCOPE_FCM) : "-", firestore: env.FCM_SERVICE_ACCOUNT ? await check(SCOPE_FS) : "-", play: env.FCM_SERVICE_ACCOUNT ? await check(SCOPE_PLAY) : "-" }, 200, origin);
    }
    if (request.method === "GET" && url.pathname === "/broadcast") {
      const b = await currentBroadcast(env);
      return json(b ? { id: b.id, title: b.title, body: b.body, link: b.link ?? "/", at: b.at } : {}, 200, origin);
    }
    if (request.method === "POST" && url.pathname === "/stripe-webhook") {
      const r = await stripeWebhook(env, request).catch(() => ({ error: "failed", status: 500 }));
      return json(r, r.status, origin);
    }
    if (url.pathname === "/mod" && (request.method === "GET" || request.method === "POST")) {
      return modDo(env, request, url).catch((e) => modPage(`<h1>That didn't work</h1><p>${esc(String(e?.message ?? e).slice(0, 200))}. Go back and try again.</p>`, 500));
    }
    if (request.method === "POST" && url.pathname === "/reply") {
      let body;
      try { body = await request.json(); } catch { return json({ error: "bad request" }, 400, origin); }
      const r = await replyFromNotification(env, body).catch((e) => ({ error: String(e?.message ?? e), status: 500 }));
      return json(r, r.status, origin);
    }
    if (request.method !== "POST" || !["/notify", "/subscribe", "/subscribe-fcm", "/unsubscribe", "/forget", "/app", "/status", "/play-buy", "/stripe-start", "/stripe-check", "/plus", "/device", "/report", "/erase", "/profile"].includes(url.pathname)) return json({ error: "not found" }, 404, origin);
    const idToken = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    let from;
    try { from = await verifyIdToken(idToken); } catch { return json({ error: "unauthorized" }, 401, origin); }
    let body;
    try { body = await request.json(); } catch { return json({ error: "bad request" }, 400, origin); }
    if (url.pathname === "/subscribe") {
      const { endpoint, p256dh, auth } = body ?? {};
      // (The Android app running inside Brave can't hand notifications to the app: that copy counts as a browser.)
      const brave = body?.browser === "brave";
      const app = !brave && (body?.app === "android" || body?.app === "windows") ? body.app : null;
      const lang = typeof body?.lang === "string" && /^[a-z]{2}$/.test(body.lang) ? body.lang : "en";
      if (typeof endpoint !== "string" || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || typeof p256dh !== "string" || typeof auth !== "string") return json({ error: "bad subscription" }, 400, origin);
      const all = await subsOf(env, from), before = all.find((s) => s.endpoint === endpoint);
      const subs = all.filter((s) => s.endpoint !== endpoint);
      // (The Android app shares the phone browser's subscription: once it's the app's, it stays the app's.)
      const os = body?.os === "windows" ? "windows" : null;
      subs.push({ endpoint, p256dh, auth, lang, at: Date.now(), ...(os ? { os } : {}), ...(!brave && (app || before?.app) ? { app: app ?? before.app } : {}) });
      await saveSubs(env, from, subs);
      if (app) await markApp(env, from, app);
      else if (brave && body?.app === "android") await markApp(env, from, "android"); // (they do have the app)
      return json({ ok: true }, 200, origin);
    }
    if (url.pathname === "/subscribe-fcm") {
      const token = body?.token;
      if (typeof token !== "string" || !/^[\w:-]{20,400}$/.test(token)) return json({ error: "bad token" }, 400, origin);
      const lang = typeof body?.lang === "string" && /^[a-z]{2}$/.test(body.lang) ? body.lang : "en";
      // (One phone, one player: if someone else signed in on it before, it stops getting theirs.)
      const owner = await env.SUBS.get(`fcm:${token}`);
      if (owner && owner !== from) await saveSubs(env, owner, (await subsOf(env, owner)).filter((s) => s.fcm !== token));
      const subs = (await subsOf(env, from)).filter((s) => s.fcm !== token);
      subs.push({ fcm: token, lang, app: "android", at: Date.now() });
      await saveSubs(env, from, subs);
      if (owner !== from) await env.SUBS.put(`fcm:${token}`, from);
      await markApp(env, from, "android");
      return json({ ok: true }, 200, origin);
    }
    // (Notifications turned off on one of the caller's devices: it's taken off their list.)
    if (url.pathname === "/unsubscribe") {
      const fcm = typeof body?.fcm === "string" ? body.fcm : null, endpoint = typeof body?.endpoint === "string" ? body.endpoint : null;
      if (!fcm && !endpoint) return json({ error: "bad request" }, 400, origin);
      await saveSubs(env, from, (await subsOf(env, from)).filter((s) => (fcm ? s.fcm !== fcm : true) && (endpoint ? s.endpoint !== endpoint : true)));
      if (fcm && (await env.SUBS.get(`fcm:${fcm}`)) === from) await env.SUBS.delete(`fcm:${fcm}`);
      return json({ ok: true }, 200, origin);
    }
    // (The caller is deleting their account: everything kept about them here goes.)
    if (url.pathname === "/forget") {
      await forgetPlayer(env, from);
      return json({ ok: true }, 200, origin);
    }
    if (url.pathname === "/app") { await markApp(env, from, body?.app); return json({ ok: true }, 200, origin); }
    if (url.pathname === "/status") return json({ hasApp: await hasApp(env, from) }, 200, origin);
    if (url.pathname === "/stripe-start" || url.pathname === "/stripe-check") {
      const r = await (url.pathname === "/stripe-start" ? stripeStart : stripeCheck)(env, from, body).catch((e) => ({ error: String(e?.message ?? e), status: 500 }));
      return json(r, r.status, origin);
    }
    if (url.pathname === "/device" || url.pathname === "/report" || url.pathname === "/erase" || url.pathname === "/profile") {
      const run = url.pathname === "/device" ? () => noteDevice(env, from, tokenEmail(idToken), body) : url.pathname === "/report" ? () => takeReport(env, ctx, from, body) : url.pathname === "/profile" ? () => showProfile(env, from, body)
        : async () => { if (isRestricted(await mustGet(env, `restricted/${from}`))) return { error: "restricted", status: 403 }; const p = await mustGet(env, `players/${from}`); await eraseChats(env, from); await adminCommit(env, [{ delete: `${ROOT}/devices/${from}` }, ...(p?.username ? [noteWrite(from, p.username, p.createdAt ?? Date.now(), { left: Date.now() })] : [])]); return { ok: true, status: 200 }; };
      const r = await run().catch((e) => { console.log(url.pathname, String(e?.message ?? e)); return { error: "failed", status: 500 }; });
      return json(r, r.status, origin);
    }
    if (url.pathname === "/plus") {
      const r = await plusDo(env, from, body).catch((e) => ({ error: String(e?.message ?? e), status: 500 }));
      return json(r, r.status, origin);
    }
    if (url.pathname === "/play-buy") {
      const r = await playBuy(env, from, body).catch((e) => ({ error: String(e?.message ?? e), status: 500 }));
      return json(r, r.status, origin);
    }
    try {
      const m = await message(idToken, from, body);
      if (!m) return json({ sent: 0 }, 200, origin);
      if (m.chat) return json({ sent: await pushChat(env, m) }, 200, origin);
      if (m.seen) return json({ sent: await push(env, m.me, { kind: "seen", friend: m.friend }, true) }, 200, origin);
      // An unsent message leaves the friend's notification, and the sender's own (an answer from a notification).
      if (m.unsend) {
        const [a, b] = await Promise.all([push(env, m.to, { kind: "unsend", friend: m.from, id: m.id }, true), push(env, m.from, { kind: "unsend", friend: m.to, id: m.id }, true)]);
        return json({ sent: a + b }, 200, origin);
      }
      // (title/body: [English text, name, fallback name if none, more args] → in each device's language)
      const words = (lang, [text, name, fallback, ...rest]) => tr(lang, text, name || (fallback ? tr(lang, fallback) : ""), ...rest);
      const sent = await push(env, m.to, (sub) => ({ title: words(sub.lang, m.title), body: words(sub.lang, m.body), tag: m.tag, link: m.link, icon: m.icon, who: m.who }));
      return json({ sent }, 200, origin);
    } catch (e) {
      return json({ error: String(e?.message ?? e) }, 500, origin);
    }
  },
};
