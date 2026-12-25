// Bellmont Plus inside a world: the weekly $500, the $500 more a new start gets, and the membership's own clothes and
// car colours. What the membership is comes from platform/plus.ts; the server alone decides it.
import { isPlusPiece, LOYAL_CLOTHES, PLUS_CLOTHES } from "./clothes";
import type { SaveData } from "./config";
import { record, type Life } from "./life";

export const PLUS_WEEKLY = 500, PLUS_START = 500;
/** The membership's car colours. */
export const PLUS_PAINTS = ["#d4a017", "#b76e79", "#0b6e4f", "#3b1f6e", "#00c2b2", "#c9d1dc"];

/** A new start: $500 more cash while the membership lasts. */
export const plusStart = (save: SaveData, on: boolean): SaveData => (on ? { ...save, cash: (save.cash ?? 0) + PLUS_START } : save);

/** Adds the weekly rewards given (`drops`, server ms) since this life last had one, or since it began; the money. */
export function addWeekly(life: Life, drops: readonly number[], day: number): number {
  const due = drops.filter((t) => t > life.plusAt);
  if (!due.length) return 0;
  life.plusAt = Math.max(...due);
  for (let i = 0; i < due.length; i++) record(life, day, "Bellmont Plus weekly reward", PLUS_WEEKLY);
  life.bank += due.length * PLUS_WEEKLY;
  return due.length * PLUS_WEEKLY;
}

/** What someone may wear and paint: everything while a member, and for good after 3 months in a row (one loyalty
 *  reward); each loyalty reward adds its own piece. */
export const plusUnlocked = (on: boolean, loyal: number) => on || loyal > 0;
export const plusPieceOpen = (n: number, on: boolean, loyal: number) => (PLUS_CLOTHES.includes(n) ? plusUnlocked(on, loyal) : LOYAL_CLOTHES.indexOf(n) < loyal);

/** Takes off what's no longer theirs: clothes, and car colours (back to how each car was). True if anything changed. */
export function plusTidy(life: Life, on: boolean, loyal: number): boolean {
  let changed = false;
  if (life.wearing.some((n) => isPlusPiece(n) && !plusPieceOpen(n, on, loyal))) { life.wearing = life.wearing.filter((n) => !isPlusPiece(n) || plusPieceOpen(n, on, loyal)); changed = true; }
  if (!plusUnlocked(on, loyal)) for (const c of life.cars) if (c.unplus !== undefined) { c.model = c.unplus; delete c.unplus; changed = true; }
  return changed;
}
