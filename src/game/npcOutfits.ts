// What the city's people wear (pure): every NPC and worker gets an outfit from a fixed pool of looks per gender,
// picked by their id, so the same person always wears the same clothes and the pool's drawings are shared (a pool
// rather than one outfit per person keeps the number of clothes textures small). No heeled shoes: NPC bodies
// aren't lifted for heels. Also the free starter outfits players choose from.
import { CLOTHES, type Kind, type Piece } from "./clothes";
import { heelOf } from "./clothes3d";

const ofKind = (section: "men" | "women", kinds: Kind[]) => CLOTHES.filter((p) => p.section === section && kinds.includes(p.kind));
function rng(seed: number) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; }; }
const pick = <T,>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length)]!;
const flat = (p: Piece) => heelOf(p).h === 0;

function outfit(gender: "female" | "male", r: () => number): number[] {
  const sec = gender === "female" ? "women" : "men";
  const tops = ofKind(sec, ["tshirt", "polo", "sweater", "dressShirt", "blouse"]);
  const bottoms = ofKind(sec, gender === "female" ? ["pants", "shorts", "skirt"] : ["pants", "shorts", "pants"]);
  const outers = ofKind(sec, ["jacket", "hoodie", "cardigan"]);
  const shoes = CLOTHES.filter((p) => p.section === sec && p.slot === "shoes" && flat(p));
  const worn: number[] = [];
  if (gender === "female" && r() < 0.25) worn.push(pick(r, ofKind("women", ["dress"])).n);
  else { worn.push(pick(r, tops).n, pick(r, bottoms).n); }
  if (r() < 0.28) worn.push(pick(r, outers).n);
  worn.push(pick(r, shoes).n);
  if (r() < 0.12) worn.push(pick(r, CLOTHES.filter((p) => p.section === "hats" && p.shape.style !== "cowboy")).n);
  return worn;
}

/** How many different looks each gender's people share. */
export const NPC_LOOKS = 14;
const POOL = { female: [] as number[][], male: [] as number[][] };
for (const g of ["female", "male"] as const) { const r = rng(g === "female" ? 0x5eed1 : 0x5eed2); for (let i = 0; i < NPC_LOOKS; i++) POOL[g].push(outfit(g, r)); }
/** The outfit of the person with this id (any number: an NPC id, a seed, a worker's index). */
export function npcOutfit(gender: "female" | "male", id: number): readonly number[] {
  const h = Math.imul((id | 0) ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return POOL[gender][h % NPC_LOOKS]!;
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
