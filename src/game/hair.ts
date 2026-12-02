// Hair (pure): the salon's styles — some for men, some for women —, its colours, and how a haircut rides along in
// an outfit's list of worn numbers (HAIR_BASE + style·HAIR_COLORS.length + colour), so the player's own body, other
// players (presence `wear`), NPCs and the ragdoll all get it through the same path as clothes.

export type HairStyle = { id: string; name: string; gender: "male" | "female"; price: number };
export const HAIR_STYLES: HairStyle[] = [
  // (The order is part of the haircut's number — see hairCode —, so new styles only ever go on the end.)
  { id: "buzz", name: "Buzz cut", gender: "male", price: 15 },
  { id: "crew", name: "Crew cut", gender: "male", price: 20 },
  { id: "sidePart", name: "Side part", gender: "male", price: 28 },
  { id: "quiff", name: "Quiff", gender: "male", price: 35 },
  { id: "slick", name: "Slicked back", gender: "male", price: 30 },
  { id: "curlyTop", name: "Curly top fade", gender: "male", price: 38 },
  { id: "afro", name: "Afro", gender: "male", price: 45 },
  { id: "manBun", name: "Man bun", gender: "male", price: 40 },
  { id: "pixie", name: "Pixie cut", gender: "female", price: 30 },
  { id: "bob", name: "Bob with bangs", gender: "female", price: 38 },
  { id: "long", name: "Long and straight", gender: "female", price: 50 },
  { id: "ponytail", name: "High ponytail", gender: "female", price: 35 },
  { id: "bun", name: "Top bun", gender: "female", price: 35 },
  { id: "braids", name: "Two braids", gender: "female", price: 55 },
  { id: "curls", name: "Ringlet curls", gender: "female", price: 60 },
  { id: "waves", name: "Shoulder waves", gender: "female", price: 45 },
  { id: "mohawk", name: "Mohawk", gender: "male", price: 42 },
  { id: "spiky", name: "Spiky", gender: "male", price: 30 },
  { id: "frenchCrop", name: "French crop", gender: "male", price: 32 },
  { id: "mullet", name: "Mullet", gender: "male", price: 36 },
  { id: "locs", name: "Locs", gender: "male", price: 55 },
  { id: "cornrows", name: "Cornrows", gender: "male", price: 50 },
  { id: "surfer", name: "Surfer", gender: "male", price: 34 },
  { id: "afroPuffs", name: "Afro puffs", gender: "female", price: 48 },
  { id: "boxBraids", name: "Box braids", gender: "female", price: 70 },
  { id: "shag", name: "Shag with curtain bangs", gender: "female", price: 46 },
  { id: "sideShave", name: "Side shave", gender: "female", price: 52 },
  { id: "spaceBuns", name: "Space buns", gender: "female", price: 40 },
  { id: "halfUp", name: "Half up", gender: "female", price: 42 },
  { id: "sideBraid", name: "Side braid", gender: "female", price: 44 },
];
/** The free starter outfit's haircuts: five very different ones each. */
export const STARTER_HAIR = {
  male: ["buzz", "sidePart", "afro", "locs", "manBun"],
  female: ["pixie", "bob", "long", "curls", "boxBraids"],
} as const;
/** The free colours a starter (or first) cut comes in. */
export const NATURAL_COLORS = [0, 1, 2, 4] as const; // the starter outfit's choice: black, dark brown, brown, blonde
export const HAIR_COLORS: { name: string; hex: string }[] = [
  { name: "Black", hex: "#17140f" },
  { name: "Dark brown", hex: "#3a2618" },
  { name: "Brown", hex: "#6b4426" },
  { name: "Auburn", hex: "#8c3a1c" },
  { name: "Blonde", hex: "#d8b46a" },
  { name: "Platinum", hex: "#ece4cf" },
  { name: "Grey", hex: "#9a9a98" },
  { name: "Red", hex: "#b3261e" },
  { name: "Pink", hex: "#ee7fb0" },
  { name: "Blue", hex: "#3d6fd6" },
];
/** A colour change on top of the cut. */
export const DYE_PRICE = 15;
export const HAIR_BASE = 1000;
export type Hair = { style: string; color: number };

/** Haircuts short enough to pull a hood up over (and no hair at all): long, big or tall ones (afro, buns, braids,
 * locs, mohawk, spikes, mullet…) can't go under one, so E does nothing with a hoodie on. */
export const HOOD_FITS = new Set(["buzz", "crew", "sidePart", "quiff", "slick", "curlyTop", "frenchCrop", "cornrows", "pixie"]);
export const hoodFits = (h: Hair | null) => !h || HOOD_FITS.has(h.style);
export const hairStyle = (id: string) => HAIR_STYLES.find((s) => s.id === id) ?? null;
export function hairCode(h: Hair | null): number | null {
  if (!h) return null;
  const i = HAIR_STYLES.findIndex((s) => s.id === h.style);
  if (i < 0 || h.color < 0 || h.color >= HAIR_COLORS.length) return null;
  return HAIR_BASE + i * HAIR_COLORS.length + h.color;
}
/** The haircut in a worn list (null: none). */
export function hairOf(worn: readonly number[]): Hair | null {
  for (const n of worn) if (n >= HAIR_BASE && n < HAIR_BASE + HAIR_STYLES.length * HAIR_COLORS.length) {
    const k = n - HAIR_BASE;
    return { style: HAIR_STYLES[Math.floor(k / HAIR_COLORS.length)]!.id, color: k % HAIR_COLORS.length };
  }
  return null;
}
const withCache = new Map<string, number[]>();
/** The worn list with the haircut added (the same array back each time for the same inputs). */
export function withHair(worn: readonly number[], h: Hair | null): readonly number[] {
  const code = hairCode(h);
  if (code === null) return worn;
  const key = `${worn.join(",")}|${code}`;
  let w = withCache.get(key);
  if (!w) { w = [...worn, code]; if (withCache.size > 200) withCache.clear(); withCache.set(key, w); }
  return w;
}
/** What a new style costs from the current one: the cut (if the style changes) plus the dye (if the colour does). */
export function hairPrice(from: Hair | null, to: Hair): number {
  const s = hairStyle(to.style);
  if (!s) return 0;
  const cut = !from || from.style !== to.style ? s.price : 0;
  // (A first cut comes in a natural dark shade at no extra cost; any other colour, or changing it, is the dye.)
  const dye = from ? (from.color !== to.color ? DYE_PRICE : 0) : (to.color <= 2 ? 0 : DYE_PRICE);
  return cut + dye;
}
/** A saved haircut, checked. */
export function readHair(v: unknown): Hair | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o["style"] !== "string" || !hairStyle(o["style"])) return null;
  const c = typeof o["color"] === "number" ? Math.round(o["color"]) : 0;
  return { style: o["style"], color: c >= 0 && c < HAIR_COLORS.length ? c : 0 };
}
