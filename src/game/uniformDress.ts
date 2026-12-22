// A restaurant's uniform (its hat and apron) worn by a player working a shift there: carried in the worn list as
// UNIFORM_BASE + the restaurant's index, so other players' copies of you wear it too. Food.tsx registers the
// function that dresses a body (the same as its staff's), Outfit puts it on whichever body wears the number.
import type { BodyRig } from "./CharacterBody";
import { RESTAURANT_KINDS, type RestaurantKind } from "./config";

export const UNIFORM_BASE = 6000;
let dresser: ((rig: BodyRig, kind: RestaurantKind) => () => void) | null = null;
export function setUniformDresser(f: (rig: BodyRig, kind: RestaurantKind) => () => void) { dresser = f; }
export const canDressUniform = () => dresser !== null;
export function dressUniform(rig: BodyRig, kind: RestaurantKind) { return dresser ? dresser(rig, kind) : () => {}; }
export function uniformOf(worn: readonly number[]): RestaurantKind | null {
  for (const n of worn) if (n >= UNIFORM_BASE && n < UNIFORM_BASE + RESTAURANT_KINDS.length) return RESTAURANT_KINDS[n - UNIFORM_BASE]!;
  return null;
}
const cache = new Map<string, readonly number[]>();
/** The worn list with the uniform added (the same array back each time for the same inputs). */
export function withUniform(worn: readonly number[], kind: RestaurantKind | null | undefined): readonly number[] {
  if (!kind) return worn;
  const key = `${worn.join(",")}|${kind}`;
  let w = cache.get(key);
  if (!w) { w = [...worn, UNIFORM_BASE + RESTAURANT_KINDS.indexOf(kind)]; cache.set(key, w); if (cache.size > 64) cache.delete(cache.keys().next().value!); }
  return w;
}
