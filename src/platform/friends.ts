// Friends, friend requests and room invitations, in Firestore under `friends/<uid>/…`:
//   requests/<fromUid>  someone asked to be this player's friend (they wrote it; this player accepts or discards)
//   list/<otherUid>     a friend (both sides are written when a request is accepted)
//   invites/<code>      a friend invited this player to a room
// Finding someone: by username (`usernames/<name>`) or by email (`emails/<address>`, which each player writes for
// their own address when they sign in; it can be looked up one address at a time, never listed).
import { shownName } from "@/lib/playerName";
import { collection, deleteDoc, doc, getDoc, onSnapshot, setDoc, writeBatch } from "firebase/firestore";
import { firestore } from "./firebase";
import type { Account } from "./account";
import { callServer, notifyPlayer } from "./push";

export type Friend = { uid: string; name: string; at: number; photo: string | null };
export type FriendRequest = { uid: string; name: string; at: number; photo: string | null };
export type RoomInvite = { code: string; from: string; name: string; at: number; photo: string | null };

const num = (v: unknown) => (typeof v === "number" ? v : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Makes this player findable by their email (once per sign-in; harmless to repeat). */
export function publishEmail(account: Account) {
  if (!account.email || !account.username) return;
  void setDoc(doc(firestore, "emails", account.email.trim().toLowerCase()), { uid: account.id }).catch(() => {});
}

/** Who a username or email belongs to: their id and name, or null. (Never by the name: only the username or email.) */
export async function findPlayer(query: string): Promise<{ uid: string; name: string } | null> {
  const q = query.trim();
  if (!q) return null;
  let uid: string | null = null;
  if (q.includes("@")) {
    const e = await getDoc(doc(firestore, "emails", q.toLowerCase())).catch(() => null);
    uid = e?.exists() ? str(e.data()["uid"]) || null : null;
  } else {
    const u = await getDoc(doc(firestore, "usernames", q.toLowerCase())).catch(() => null);
    uid = u?.exists() ? str(u.data()["uid"]) || null : null;
  }
  if (!uid) return null;
  const p = await getDoc(doc(firestore, "players", uid)).catch(() => null);
  const name = p?.exists() ? str(p.data()["name"]) || str(p.data()["username"]) : "";
  // (Someone who blocked this player isn't found, exactly as if there were no such player.)
  if (name && (await callServer("/profile", { uid, find: true }))?.["gone"] === true) return null;
  return name ? { uid, name } : null;
}

/** Asks `to` to be friends (it shows at the top of their list until they accept or discard it). If they have blocked
 *  this player it never reaches them, and that isn't told: it just stays "request sent", like one nobody answers. */
export async function sendRequest(me: Account, to: string) {
  const at = Date.now();
  let refused = false;
  // (Asking someone you had blocked lifts the block.)
  await deleteDoc(doc(firestore, "friends", me.id, "blocked", to)).catch(() => {});
  await setDoc(doc(firestore, "friends", to, "requests", me.id), { from: me.id, name: shownName(me), photo: me.photo ?? null, at })
    .catch((e: { code?: string }) => { if (e?.code !== "permission-denied") throw e; refused = true; });
  const who = await getDoc(doc(firestore, "players", to)).catch(() => null);
  await setDoc(doc(firestore, "friends", me.id, "sent", to), { name: str(who?.data()?.["name"]) || str(who?.data()?.["username"]), photo: who?.data()?.["photo"] ?? null, at }).catch(() => {});
  if (!refused) notifyPlayer("request", to);
}
/** Accepting: each is on the other's list; the request is gone. */
export async function acceptRequest(me: Account, r: FriendRequest) {
  const b = writeBatch(firestore), at = Date.now();
  // (`by`: who accepted — the other side gets a "request accepted" notification.)
  b.set(doc(firestore, "friends", me.id, "list", r.uid), { name: r.name, photo: r.photo ?? null, at, by: me.id });
  b.set(doc(firestore, "friends", r.uid, "list", me.id), { name: shownName(me), photo: me.photo ?? null, at, by: me.id });
  b.delete(doc(firestore, "friends", me.id, "requests", r.uid));
  b.delete(doc(firestore, "friends", r.uid, "sent", me.id));
  await b.commit();
  notifyPlayer("accepted", r.uid);
}
export async function discardRequest(me: Account, uid: string) {
  const b = writeBatch(firestore);
  b.delete(doc(firestore, "friends", me.id, "requests", uid));
  b.delete(doc(firestore, "friends", uid, "sent", me.id));
  await b.commit();
}
/** Taking back a request this player sent. */
export async function cancelRequest(me: Account, to: string) {
  const b = writeBatch(firestore);
  b.delete(doc(firestore, "friends", to, "requests", me.id));
  b.delete(doc(firestore, "friends", me.id, "sent", to));
  await b.commit();
}
/** No longer friends (on both sides). */
export async function removeFriend(me: Account, uid: string) {
  const b = writeBatch(firestore);
  b.delete(doc(firestore, "friends", me.id, "list", uid));
  b.delete(doc(firestore, "friends", uid, "list", me.id));
  await b.commit();
}

export type Blocked = { uid: string; name: string; photo: string | null; at?: number };
/** Blocks a player: no longer friends (so no messages or invitations either), any request between the two is gone, and
 *  they can't ask again. Nothing is reported. */
export async function blockPlayer(me: Account, who: Blocked) {
  const b = writeBatch(firestore);
  b.set(doc(firestore, "friends", me.id, "blocked", who.uid), { name: who.name, photo: who.photo ?? null, at: Date.now() });
  b.delete(doc(firestore, "friends", me.id, "list", who.uid));
  b.delete(doc(firestore, "friends", who.uid, "list", me.id));
  b.delete(doc(firestore, "friends", me.id, "requests", who.uid));
  b.delete(doc(firestore, "friends", who.uid, "sent", me.id));
  b.delete(doc(firestore, "friends", who.uid, "requests", me.id));
  b.delete(doc(firestore, "friends", me.id, "sent", who.uid));
  await b.commit();
}
/** Keeps a reported player in this player's own list of them (blocked or not; a report alone changes no friendship). */
export const noteReported = (me: Account, who: Blocked, at: number) => setDoc(doc(firestore, "friends", me.id, "reported", who.uid), { name: who.name, photo: who.photo ?? null, at });
export const unblockPlayer = (me: Account, uid: string) => deleteDoc(doc(firestore, "friends", me.id, "blocked", uid));
export const watchBlocked = (me: Account, on: (list: Blocked[]) => void) => watchPlayers(me, "blocked", on);
export const watchReported = (me: Account, on: (list: Blocked[]) => void) => watchPlayers(me, "reported", on);
function watchPlayers(me: Account, list: "blocked" | "reported", on: (list: Blocked[]) => void) {
  return onSnapshot(collection(firestore, "friends", me.id, list), (s) => on(s.docs.map((d) => ({ uid: d.id, name: str(d.data()["name"]), photo: str(d.data()["photo"]) || null, at: num(d.data()["at"]) })).sort((a, b) => a.name.localeCompare(b.name))), () => {});
}

/** A player as others may see them: how many friends and who, or nothing of it for a private account (`hidden`). */
export type ProfileInfo = { count: number; hidden: boolean; gone: boolean; friends: Blocked[] };
const looked = new Map<string, ProfileInfo>();
/** Asks the server about a player's friends; what it said last time shows meanwhile. `null`: no answer. */
export async function lookProfile(uid: string, on: (v: ProfileInfo | null) => void) {
  const had = looked.get(uid);
  if (had) on(had);
  const r = await callServer("/profile", { uid });
  if (!r) { if (!had) on(null); return; }
  const list = Array.isArray(r["friends"]) ? r["friends"] as Record<string, unknown>[] : [];
  const v = { count: num(r["count"]), hidden: r["hidden"] === true, gone: r["gone"] === true, friends: list.map((f) => ({ uid: str(f["uid"]), name: str(f["name"]), photo: str(f["photo"]) || null })).filter((f) => f.uid).sort((a, b) => a.name.localeCompare(b.name)) };
  looked.set(uid, v); on(v);
}
const privacyDoc = (me: Account) => doc(firestore, "friends", me.id, "settings", "privacy");
/** A private account: the number of friends and who they are is hidden, and nobody can add them from a room's list of
 *  players or a profile (only by their username or email). (`hideFriends`: the older "Public friends list" turned off.) */
export const setPrivate = (me: Account, on: boolean) => setDoc(privacyDoc(me), { private: on });
export const watchPrivate = (me: Account, on: (v: boolean) => void) => onSnapshot(privacyDoc(me), (s) => { const d = s.data(); on((d?.["private"] ?? d?.["hideFriends"]) === true); }, () => {});

/** Invites a friend to a room (shown under "Join a room" on their menu). */
export async function inviteToRoom(me: Account, friend: string, code: string) {
  await setDoc(doc(firestore, "friends", friend, "invites", code), { from: me.id, name: shownName(me), photo: me.photo ?? null, code, at: Date.now() });
  notifyPlayer("invite", friend, code);
}
export const discardInvite = (me: Account, code: string) => deleteDoc(doc(firestore, "friends", me.id, "invites", code));

/** Follows this player's friends, requests and invitations (newest first). */
export function watchFriends(me: Account, on: (v: { friends: Friend[]; requests: FriendRequest[]; invites: RoomInvite[]; sent: FriendRequest[] }) => void) {
  let friends: Friend[] = [], requests: FriendRequest[] = [], invites: RoomInvite[] = [], sent: FriendRequest[] = [];
  const emit = () => on({ friends, requests, invites, sent });
  const photo = (v: unknown) => (typeof v === "string" ? v : null);
  const base = (name: string) => collection(firestore, "friends", me.id, name);
  const stops = [
    onSnapshot(base("list"), (s) => { friends = s.docs.map((d) => ({ uid: d.id, name: str(d.data()["name"]), at: num(d.data()["at"]), photo: photo(d.data()["photo"]) })).sort((a, b) => a.name.localeCompare(b.name)); emit(); }, () => {}),
    onSnapshot(base("requests"), (s) => { requests = s.docs.map((d) => ({ uid: d.id, name: str(d.data()["name"]), at: num(d.data()["at"]), photo: photo(d.data()["photo"]) })).sort((a, b) => b.at - a.at); emit(); }, () => {}),
    onSnapshot(base("invites"), (s) => { invites = s.docs.map((d) => ({ code: d.id, from: str(d.data()["from"]), name: str(d.data()["name"]), at: num(d.data()["at"]), photo: photo(d.data()["photo"]) })).sort((a, b) => b.at - a.at); emit(); }, () => {}),
    onSnapshot(base("sent"), (s) => { sent = s.docs.map((d) => ({ uid: d.id, name: str(d.data()["name"]), at: num(d.data()["at"]), photo: photo(d.data()["photo"]) })).sort((a, b) => b.at - a.at); emit(); }, () => {}),
  ];
  return () => stops.forEach((f) => f());
}
