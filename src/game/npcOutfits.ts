// What the city's people wear (pure): every NPC and worker gets their own random combination of the store's pieces
// for their gender, picked by their id, so the same person always wears the same clothes. No heeled shoes: NPC
// bodies aren't lifted for heels. Also the free starter outfits players choose from.
import { CLOTHES, pieceByN, type Piece } from "./clothes";
import { heelOf } from "./clothes3d";
import { HAIR_STYLES, hairCode } from "./hair";

function rng(seed: number) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const pick = <T,>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length)]!;
const flat = (p: Piece) => heelOf(p).h === 0;

/** Any combination of the store's pieces for that gender: a top and a bottom (or, for women, sometimes a dress),
 * sometimes outerwear, socks, a belt, a hat, a tie or glasses, and flat shoes. */
function outfit(gender: "female" | "male", r: () => number): number[] {
  const sec = gender === "female" ? "women" : "men";
  const of = (slot: string) => CLOTHES.filter((p) => p.section === sec && p.slot === slot);
  const worn: number[] = [];
  if (gender === "female" && r() < 0.3) worn.push(pick(r, of("dress")).n);
  else worn.push(pick(r, of("top")).n, pick(r, of("bottom")).n);
  if (r() < 0.35) worn.push(pick(r, of("outer")).n);
  if (r() < 0.3) worn.push(pick(r, of("socks").length ? of("socks") : CLOTHES.filter((p) => p.slot === "socks")).n);
  worn.push(pick(r, CLOTHES.filter((p) => p.section === sec && p.slot === "shoes" && flat(p))).n);
  if (r() < 0.12 && of("belt").length) worn.push(pick(r, of("belt")).n);
  if (r() < 0.12) worn.push(pick(r, CLOTHES.filter((p) => p.section === "hats")).n);
  if (gender === "male" && r() < 0.08) worn.push(pick(r, CLOTHES.filter((p) => p.section === "ties")).n);
  if (r() < 0.15) worn.push(pick(r, CLOTHES.filter((p) => p.section === "glasses")).n);
  // A haircut from the salon's styles for their gender, mostly natural colours (a few dyed).
  const styles = HAIR_STYLES.filter((h) => h.gender === gender), natural = [0, 0, 1, 1, 1, 2, 2, 3, 4, 5, 6];
  if (r() < 0.93) { const code = hairCode({ style: pick(r, styles).id, color: r() < 0.9 ? pick(r, natural) : 7 + Math.floor(r() * 3) }); if (code !== null) worn.push(code); }
  return worn;
}

const cache = new Map<string, number[]>();
/** The outfit of the person with this id (an NPC id, a seed, a worker's number): always the same for them. */
export function npcOutfit(gender: "female" | "male", id: number): readonly number[] {
  const k = `${gender}${id | 0}`;
  let w = cache.get(k);
  if (!w) { w = outfit(gender, rng(Math.imul((id | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ (gender === "female" ? 0x5eed1 : 0x5eed2))); cache.set(k, w); }
  return w;
}
const bare = new Map<string, readonly number[]>();
/** The same person without their hat (sitting in a car). */
export function npcOutfitNoHat(gender: "female" | "male", id: number): readonly number[] {
  const k = `${gender}${id | 0}`;
  let w = bare.get(k);
  if (!w) { w = npcOutfit(gender, id).filter((n) => pieceByN(n)?.section !== "hats"); bare.set(k, w); }
  return w;
}
/** The gender a body colour stands for (NPCs are coloured by it). */
export const genderOfColor = (c: string): "female" | "male" => (c.toLowerCase() === "#f5b3cc" ? "female" : "male");

// ---------- the free starter outfits ----------
/** The free pieces a new player chooses from, three of each, by gender (women also get skirts and dresses). */
export const STARTER = {
  male: { shirt: [1, 3, 9], sweater: [31, 35, 34], shorts: [11, 13, 17], pants: [21, 24, 28], jacket: [41, 36, 43], shoes: [73, 74, 79], sandals: [83, 84, 86], skirt: [] as number[], dress: [] as number[] },
  female: { shirt: [107, 108, 114], sweater: [118, 119, 120], shorts: [137, 139, 146], pants: [147, 148, 150], jacket: [127, 122, 131], shoes: [207, 208, 212], sandals: [227, 228, 230], skirt: [158, 160, 169], dress: [178, 180, 185] },
} as const;
/** A choice: one top (shirt or sweater) and one bottom (shorts, trousers or a skirt) — or a dress instead of both —,
 * a jacket or hoodie if wanted, and one pair of shoes or sandals. */
export type StarterChoice = { top: number | null; bottom: number | null; dress: number | null; jacket: number | null; feet: number };
export const starterDefault = (gender: "female" | "male"): StarterChoice => ({ top: STARTER[gender].shirt[0], bottom: STARTER[gender].pants[0], dress: null, jacket: null, feet: STARTER[gender].shoes[0] });
/** What's worn (and given) for a choice. */
export function starterWorn(c: StarterChoice): number[] {
  return [...(c.dress !== null ? [c.dress] : [c.top, c.bottom].filter((n): n is number => n !== null)), ...(c.jacket !== null ? [c.jacket] : []), c.feet];
}
