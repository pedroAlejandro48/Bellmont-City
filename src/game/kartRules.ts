// The Go Karts Club's dress code (pure): what a driver may wear in a kart — on the track in a race and anywhere else
// driving one. No heeled footwear (heels, heeled boots), legs in shorts or trousers only (no skirts or dresses) and no
// coats. Shown on the rules board by the entrance and in the ticket cabin; a booked racer who turns up in something
// else isn't put in the race.

import { wornBySlot } from "./clothes";
import { heelOf } from "./clothes3d";

/** Heels at least this high (m) count as heeled footwear (men's work boots' and dress shoes' low square heels don't). */
const HEEL_LIMIT = 0.04;
export type DressProblem = "heels" | "skirt" | "dress" | "coat";
/** What's wrong with an outfit for driving a kart (empty: it's fine). */
export function kartDressProblems(worn: readonly number[]): DressProblem[] {
  const by = wornBySlot(worn), out: DressProblem[] = [];
  if (by.shoes && (by.shoes.kind === "heels" || heelOf(by.shoes).h >= HEEL_LIMIT)) out.push("heels");
  if (by.dress) out.push("dress");
  if (by.bottom?.kind === "skirt") out.push("skirt");
  if (by.outer?.kind === "coat") out.push("coat");
  return out;
}
export const kartDressOk = (worn: readonly number[]) => kartDressProblems(worn).length === 0;
/** The rules as they're written on the board and in the cabin. */
export const DRESS_RULES = [
  "No heels or heeled boots",
  "Shorts or pants only: no skirts or dresses",
  "No coats",
] as const;
const WHAT: Record<DressProblem, string> = { heels: "heeled footwear", skirt: "a skirt", dress: "a dress", coat: "a coat" };
/** The message for someone who can't drive (or race) in what they're wearing. */
export function dressMessage(worn: readonly number[], race: boolean) {
  const p = kartDressProblems(worn);
  if (!p.length) return null;
  const what = p.map((k) => WHAT[k]).join(", ");
  return race
    ? `You weren't let into the race: you're wearing ${what}. Karts need shorts or pants, no heels and no coats.`
    : `You can't drive a kart wearing ${what}. Karts need shorts or pants, no heels and no coats.`;
}
