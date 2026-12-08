// What a boot can hold: anything from the inventory (an ItemKind, empties included), and what's only ever carried
// in a hand — a grocery bag with its shopping (`gbag:`), a Threads bag of clothes (`tbag:`), restaurant food to go
// (`food:`, the pack as it was: bags, cups, what's in them). The tagged ones carry their contents URI-encoded (no
// commas: the car wire joins things with them). Putting one in takes it out of the hand; taking it out puts it back
// in a free hand.
import { isItemKind, itemInfo, type ItemKind } from "../inventory";

export type TrunkThing = ItemKind | `gbag:${string}` | `tbag:${string}` | `food:${string}`;
type FoodThing = { kind: "bag" | "cup" | "big"; bags: number; cups: number; items: string[] };

const enc = (o: unknown) => encodeURIComponent(JSON.stringify(o));
function dec<T>(s: string): T | null { try { return JSON.parse(decodeURIComponent(s)) as T; } catch { return null; } }

export const groceryOf = (t: string) => (t.startsWith("gbag:") ? (dec<ItemKind[]>(t.slice(5)) ?? []).filter(isItemKind) : null);
export const clothesOf = (t: string) => (t.startsWith("tbag:") ? (dec<number[]>(t.slice(5)) ?? []).filter((n) => typeof n === "number") : null);
export function foodOf(t: string): FoodThing | null {
  if (!t.startsWith("food:")) return null;
  const f = dec<FoodThing>(t.slice(5));
  return f && (f.kind === "bag" || f.kind === "cup" || f.kind === "big") && Array.isArray(f.items) ? { kind: f.kind, bags: +f.bags || 0, cups: +f.cups || 0, items: f.items.filter((x) => typeof x === "string").slice(0, 60) } : null;
}
export const isTrunkThing = (t: unknown): t is TrunkThing =>
  isItemKind(t) || (typeof t === "string" && (groceryOf(t) !== null || clothesOf(t) !== null || foodOf(t) !== null));

/** Its name in the panel. */
export function thingName(t: TrunkThing): string {
  if (t.startsWith("gbag:")) return "Grocery bag";
  if (t.startsWith("tbag:")) return "Shopping bag";
  const f = foodOf(t);
  if (f) return f.kind === "cup" ? f.items[0] ?? "Drink" : "Food to go";
  return itemInfo(t as ItemKind).name;
}
/** Whether it goes back into a hand (rather than the inventory). */
export const carried = (t: TrunkThing) => t.startsWith("gbag:") || t.startsWith("tbag:") || t.startsWith("food:");
export const encThing = enc;
