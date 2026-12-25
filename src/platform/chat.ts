// Private chats between friends, in Firestore: chats/<smaller uid>_<larger uid>/messages/<id> { from, to, text, at,
// fwd? } and chats/<pair>/seen/<uid> { at } (when that player last had the chat open: what's newer is unread).
// Sending one also asks the notification sender (push-worker) to tell the friend (their Android phone, or a browser on
// Windows); on the Android app they can answer from the notification itself. Unsending deletes the message for both
// and takes it out of the friend's notification.
import { addDoc, collection, doc, getDoc, limitToLast, onSnapshot, orderBy, query, setDoc, where, writeBatch } from "firebase/firestore";
import { firestore } from "./firebase";
import type { Account } from "./account";
import { notifyMessage, notifyUnsend } from "./push";
import { serverNow } from "@/lib/serverTime";
import { inviteText, readInvite, type RaceInvite } from "@/lib/raceInvite";

/** The longest message (WhatsApp's limit). */
export const MAX_MESSAGE = 65536;
/** How many of the latest messages a chat shows. */
const SHOWN = 300;

export type ChatMessage = { id: string; from: string; to: string; text: string; at: number; fwd: boolean; /** A go-kart race invitation (drawn as a card with Join). */ race?: RaceInvite };

export const chatId = (a: string, b: string) => (a < b ? `${a}_${b}` : `${b}_${a}`);
const messages = (me: string, friend: string) => collection(firestore, "chats", chatId(me, friend), "messages");
const read = (id: string, v: Record<string, unknown>): ChatMessage => { const race = readInvite(v["race"]); return { id, from: String(v["from"] ?? ""), to: String(v["to"] ?? ""), text: String(v["text"] ?? ""), at: Number(v["at"] ?? 0), fwd: v["fwd"] === true, ...(race ? { race } : {}) }; };

// Chats kept on this device (localStorage, per account and pair): a chat opens with its messages already there and
// the Messages list shows each friend's latest line at once; the server's copy replaces them as it arrives.
const KEEP = 150, KEEP_CHARS = 120000;
const chatKey = (me: string, friend: string) => `bellmont-chat:${me}:${chatId(me, friend)}`;
const lastKey = (me: string) => `bellmont-chatlast:${me}`;
const mem = new Map<string, ChatMessage[]>();
function isMsg(v: unknown): v is ChatMessage {
  const m = v as ChatMessage;
  return !!m && typeof m.id === "string" && typeof m.text === "string" && typeof m.at === "number" && typeof m.from === "string";
}
/** The chat with `friend` as last seen on this device (oldest first). */
export function cachedChat(me: Account, friend: string): ChatMessage[] {
  const k = chatKey(me.id, friend);
  const had = mem.get(k);
  if (had) return had;
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? "[]");
    const list = Array.isArray(v) ? v.filter(isMsg) : [];
    mem.set(k, list);
    return list;
  } catch { return []; }
}
function keepChat(me: Account, friend: string, msgs: ChatMessage[]) {
  const k = chatKey(me.id, friend);
  let list = msgs.slice(-KEEP), chars = 0;
  for (let i = list.length - 1; i >= 0; i--) { chars += list[i]!.text.length; if (chars > KEEP_CHARS) { list = list.slice(i + 1); break; } }
  mem.set(k, list);
  try { localStorage.setItem(k, JSON.stringify(list)); } catch { /* full: kept in memory only */ }
  keepLast(me, friend, msgs.length ? msgs[msgs.length - 1]! : null);
}
let lastMem: { me: string; v: Record<string, ChatMessage | null> } | null = null;
/** Each friend's latest message as last seen on this device. */
export function cachedLasts(me: Account): Record<string, ChatMessage | null> {
  if (lastMem?.me === me.id) return lastMem.v;
  let v: Record<string, ChatMessage | null> = {};
  try { const o = JSON.parse(localStorage.getItem(lastKey(me.id)) ?? "{}"); if (o && typeof o === "object") for (const [f, m] of Object.entries(o)) v[f] = isMsg(m) ? { ...m, text: m.text } : null; } catch { v = {}; }
  lastMem = { me: me.id, v };
  return v;
}
function keepLast(me: Account, friend: string, m: ChatMessage | null) {
  const v = { ...cachedLasts(me), [friend]: m ? { ...m, text: m.text.slice(0, 300) } : null };
  lastMem = { me: me.id, v };
  try { localStorage.setItem(lastKey(me.id), JSON.stringify(v)); } catch { /* ignore */ }
}

/** Follows the chat with `friend` (oldest first), starting from the copy on this device; a message sent here shows
 * at once, before the server has it. (Answers from Firestore's own device cache may hold only some of the messages —
 * e.g. just the latest, from a list preview — so they're added to the kept copy; the server's answer replaces it.) */
export function watchChat(me: Account, friend: string, on: (msgs: ChatMessage[]) => void) {
  const q = query(messages(me.id, friend), orderBy("at"), limitToLast(SHOWN));
  return onSnapshot(q, { includeMetadataChanges: false }, (s) => {
    const got = s.docs.map((d) => read(d.id, d.data()));
    if (s.metadata.fromCache) {
      const byId = new Map(cachedChat(me, friend).map((m) => [m.id, m]));
      for (const m of got) byId.set(m.id, m);
      on([...byId.values()].sort((a, b) => a.at - b.at).slice(-SHOWN));
      return;
    }
    keepChat(me, friend, got);
    on(got);
  }, () => on(cachedChat(me, friend)));
}

/** Follows the latest message with `friend` (null when there's none yet): a chat row's one-line preview. */
export function watchLast(me: Account, friend: string, on: (m: ChatMessage | null) => void) {
  const q = query(messages(me.id, friend), orderBy("at"), limitToLast(1));
  return onSnapshot(q, (s) => {
    const d = s.docs[0];
    const m = d ? read(d.id, d.data()) : null;
    if (s.metadata.fromCache && !m) return; // (nothing in Firestore's device cache yet: keep this device's copy)
    if (!s.metadata.fromCache) keepLast(me, friend, m);
    on(m);
  }, () => {});
}

/** Loads the chat with `friend` into this device's copy (once, in the background), so opening it shows everything. */
export function prefetchChat(me: Account, friend: string) {
  let stop: (() => void) | null = null, done = false;
  stop = onSnapshot(query(messages(me.id, friend), orderBy("at"), limitToLast(SHOWN)), (s) => {
    if (s.metadata.fromCache || done) return;
    done = true;
    keepChat(me, friend, s.docs.map((d) => read(d.id, d.data())));
    window.setTimeout(() => stop?.(), 0);
  }, () => {});
  return () => { if (!done) stop?.(); };
}

/** Sends `text` to `friend` (`fwd`: forwarded from another chat) and lets them know. */
export async function sendMessage(me: Account, friend: string, text: string, fwd = false) {
  const t = text.slice(0, MAX_MESSAGE);
  if (!t.trim()) return;
  const ref = await addDoc(messages(me.id, friend), { from: me.id, to: friend, text: t, at: serverNow(), ...(fwd ? { fwd: true } : {}) });
  notifyMessage(friend, ref.id);
}

/** Invites `friend` to a go-kart race (a chat message with the race in it, notified like any message). */
export async function sendRaceInvite(me: Account, friend: string, inv: RaceInvite) {
  const race = { room: inv.room, id: inv.id, ...(inv.code ? { code: inv.code } : {}) };
  const ref = await addDoc(messages(me.id, friend), { from: me.id, to: friend, text: inviteText(inv), at: serverNow(), race });
  notifyMessage(friend, ref.id);
}

/** Unsends one of this player's messages: gone for both of them (and from the friend's notification). The server keeps
 * a copy no player can read, for the creator if one of the two is reported (public/privacy.html says so). */
export async function unsendMessage(me: Account, friend: string, id: string) {
  const ref = doc(messages(me.id, friend), id), m = await getDoc(ref);
  if (!m.exists()) return;
  const b = writeBatch(firestore);
  b.set(doc(firestore, "chats", chatId(me.id, friend), "unsent", id), { ...m.data(), unsentAt: serverNow() });
  b.delete(ref);
  await b.commit();
  notifyUnsend(friend, id);
}

/** This player has seen the chat with `friend` up to `at` (now, by default). */
export function markSeen(me: Account, friend: string, at = serverNow()) {
  void setDoc(doc(firestore, "chats", chatId(me.id, friend), "seen", me.id), { at }, { merge: true }).catch(() => {});
}

/** How long one "the chat is open" mark lasts (it's renewed every OPEN_RENEW_MS while the chat is on screen). */
export const OPEN_FOR_MS = 20000, OPEN_RENEW_MS = 10000;
/** This player has the chat with `friend` open on screen (until a little later), or not any more: while it's open,
 * their messages need no notification at all. */
export function markOpen(me: Account, friend: string, open: boolean) {
  void setDoc(doc(firestore, "chats", chatId(me.id, friend), "seen", me.id), { open: open ? serverNow() + OPEN_FOR_MS : 0 }, { merge: true }).catch(() => {});
}

/** How many messages from `friend` arrived since this player last had the chat open. */
export function watchUnread(me: Account, friend: string, on: (n: number) => void) {
  let stopMsgs: (() => void) | null = null;
  const stopSeen = onSnapshot(doc(firestore, "chats", chatId(me.id, friend), "seen", me.id), (s) => {
    const seen = Math.min(Number(s.data()?.["at"] ?? 0), serverNow()); // (never later than now: see serverTime.ts)
    stopMsgs?.();
    stopMsgs = onSnapshot(query(messages(me.id, friend), where("at", ">", seen)), (m) => on(m.docs.filter((d) => d.data()["to"] === me.id).length), () => on(0));
  }, () => on(0));
  return () => { stopSeen(); stopMsgs?.(); };
}
