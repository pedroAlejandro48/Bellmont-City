// Go-kart race invitations sent to friends in a chat (a message with `race`: the room, the race and, for a private
// race, its code). Pure bits plus this device's list of races joined from a chat ("pending" until the room the race
// is in is open and the booking is made there). Kept free of game code so the home page's chat can use it.

/** The same hours and names as karting.ts RACE_HOURS / RACE_NAMES (a test keeps them equal). */
export const INVITE_HOURS = [10, 15, 20] as const;
export const INVITE_NAMES = ["Morning race", "Afternoon race", "Evening race"] as const;

/** A race invitation: the room it's in, the race id ("day:slot") and a private race's code. */
export type RaceInvite = { room: string; id: string; code?: string };

/** The characters a private race's code is made of (no 0/O or 1/I to mix up). */
const CODE_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const newRaceCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
/** What's typed into a code box: capitals and digits only, four at most. */
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
export const isRaceCode = (s: unknown): s is string => typeof s === "string" && /^[A-Z0-9]{4}$/.test(s);

/** A message's `race` field, if it's a valid invitation. */
export function readInvite(v: unknown): RaceInvite | null {
  const o = v as Record<string, unknown> | null;
  if (!o || typeof o !== "object" || typeof o["room"] !== "string" || typeof o["id"] !== "string") return null;
  if (!/^[A-Z0-9]{3,12}$/.test(o["room"]) || !/^\d+:[0-2]$/.test(o["id"])) return null;
  return { room: o["room"], id: o["id"], ...(isRaceCode(o["code"]) ? { code: o["code"] } : {}) };
}

/** Day, slot, hour and name of a race id. */
export function inviteRace(id: string) {
  const [d, s] = id.split(":").map(Number);
  const slot = Math.max(0, Math.min(2, s ?? 0));
  return { day: d ?? 0, slot, hour: INVITE_HOURS[slot]!, name: INVITE_NAMES[slot]! };
}
const clock = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h >= 12 ? "PM" : "AM"}`;
export const inviteClock = (id: string) => clock(inviteRace(id).hour);

/** The message's text (what notifications and the chat list show). */
export function inviteText(inv: RaceInvite) {
  const r = inviteRace(inv.id);
  return `🏁 Join my go-kart race! ${r.name}, day ${r.day} at ${clock(r.hour)}, in room ${inv.room}${inv.code ? ` (private, code ${inv.code})` : ""}.`;
}

// ─── Joining from a chat ───────────────────────────────────────────────────────────────────────────────────────
const PENDING = "bellmont-race-joins", JOINED = "bellmont-race-joined";
const KEEP_MS = 4 * 86400_000;
type Pending = RaceInvite & { at: number };
const keyOf = (inv: RaceInvite) => `${inv.room}|${inv.id}`;
function readList<T>(k: string): T[] { try { const v = JSON.parse(localStorage.getItem(k) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } }
function writeList(k: string, v: unknown[]) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* */ } }

/** Races joined from a chat whose booking hasn't been made yet (its room wasn't open). */
export function pendingJoins(): RaceInvite[] {
  const now = Date.now();
  return readList<Pending>(PENDING).filter((p) => p && now - p.at < KEEP_MS && readInvite(p)).map((p) => readInvite(p)!);
}
export function dropPending(inv: RaceInvite) { writeList(PENDING, readList<Pending>(PENDING).filter((p) => p && keyOf(p) !== keyOf(inv))); }
function addPending(inv: RaceInvite) { writeList(PENDING, [...readList<Pending>(PENDING).filter((p) => p && keyOf(p) !== keyOf(inv) && Date.now() - p.at < KEEP_MS), { ...inv, at: Date.now() }].slice(-20)); }
/** Whether this device already joined that invitation (the chat card then says so). */
export const joinedInvite = (inv: RaceInvite) => readList<string>(JOINED).includes(keyOf(inv));
function markJoined(inv: RaceInvite) { writeList(JOINED, [...readList<string>(JOINED).filter((k) => k !== keyOf(inv)), keyOf(inv)].slice(-60)); }

/** A running game's booking of a joined race: `room` is the room it's in (null: a city of your own). It answers
 * with what to tell the player, and `done` when the invitation needs nothing more (booked, or it can't be). */
type Booker = { room: () => string | null; book: (inv: RaceInvite) => { done: boolean; msg: string }; /** What joining costs here ($, 0 for members). */ price: () => number };
let booker: Booker | null = null;
export function setRaceBooker(b: Booker | null) { booker = b; retryRaceJoins(); }
/** Books the remembered races of the room you're in (on entering a game, and once the room is known). */
export function retryRaceJoins() {
  const b = booker;
  if (!b) return;
  for (const inv of pendingJoins()) if (b.room() === inv.room) { if (b.book(inv).done) dropPending(inv); }
}

/** What Join costs right now, when the race's room is the game you're in (non-members pay); null otherwise. */
export const joinPrice = (inv: RaceInvite) => (booker && booker.room() === inv.room ? booker.price() : null);

/** Join in a chat: books the race at once if its room is the game you're in; otherwise remembers it (booked as soon
 * as you're in that room) and, from the home pages, opens the room. Returns what to show on the card. */
export function joinRaceInvite(inv: RaceInvite): string {
  markJoined(inv);
  if (booker && booker.room() === inv.room) {
    const r = booker.book(inv);
    if (!r.done) addPending(inv);
    return r.msg;
  }
  addPending(inv);
  if (booker) return `You're on the list. Go to room ${inv.room} to race.`;
  window.dispatchEvent(new CustomEvent("bellmont-open-room", { detail: inv.room }));
  return `Opening room ${inv.room}…`;
}
