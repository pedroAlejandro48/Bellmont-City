// A player's name: what other players see (chats, friends lists, the people in a room, over their head). Anyone may
// pick any, two players may have the same one, and it can be changed; the username is the unique one (lib/usernames.ts).
export const NAME_MAX = 20;
export const NAME_HELP = "Use 1–20 characters, with at least one letter or number.";

/** Tidied: no control, invisible or direction-changing characters, no piled-up accents, single spaces. */
export const tidyName = (s: string) => s.normalize("NFC")
  .replace(/[\t\n\r]/g, " ").replace(/[\p{Cc}\p{Co}\p{Cn}\u00ad\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufeff\uffa0]/gu, "")
  .replace(/(\p{M}{3})\p{M}+/gu, "$1").replace(/\s+/g, " ").trim();
/** The name to keep, or null if it can't be one. */
export function checkName(s: string): string | null {
  const n = tidyName(s);
  return n && [...n].length <= NAME_MAX && /[\p{L}\p{N}]/u.test(n) ? n : null;
}
/** The name other players see (the username, until one is picked). */
export const shownName = (a: { name?: string | null; username: string | null } | null | undefined) => a?.name || a?.username || "";
