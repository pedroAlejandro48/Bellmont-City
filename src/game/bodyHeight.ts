// A character's height: four sizes, the same step between each (the whole body scaled). Chosen with the starter
// outfit (life.height, per save: each world and each room has its own), and carried in the worn list like a haircut
// (HEIGHT_BASE + index) so other players' copies of you are the same size.

/** The body's scale for each height, shortest first (1 = the body as modelled). */
export const HEIGHTS = [0.88, 0.92, 0.96, 1] as const;
/** The body as modelled, from the floor to the top of the head (m). */
export const BODY_TALL = 1.89;
export const HEIGHT_BASE = 5000;
/** The hips' height in the body's own frame (CharacterBody). */
export const HIPS_Y = 0.95;

export const heightScale = (i: number | null | undefined) => HEIGHTS[i ?? HEIGHTS.length - 1] ?? 1;
/** "174 cm · 5′9″" */
export function heightLabel(i: number) {
  const cm = Math.round(BODY_TALL * heightScale(i) * 100), inches = Math.round(cm / 2.54);
  return `${cm} cm · ${Math.floor(inches / 12)}′${inches % 12}″`;
}
/** The height in a worn list (its scale; 1 when none is there). */
export function heightOf(worn: readonly number[]): number {
  for (const n of worn) if (n >= HEIGHT_BASE && n < HEIGHT_BASE + HEIGHTS.length) return HEIGHTS[n - HEIGHT_BASE]!;
  return 1;
}
const cache = new Map<string, readonly number[]>();
/** The worn list with the height's number added (the same array each time for the same list and height). */
export function withHeight(worn: readonly number[], i: number | null | undefined): readonly number[] {
  if (i == null) return worn;
  const key = `${worn.join(",")}|${i}`;
  let w = cache.get(key);
  if (!w) { w = [...worn, HEIGHT_BASE + i]; cache.set(key, w); if (cache.size > 400) cache.delete(cache.keys().next().value!); }
  return w;
}
