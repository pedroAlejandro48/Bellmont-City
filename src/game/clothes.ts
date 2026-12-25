// Threads' clothes (pure): every piece sold, numbered for the catalog, with what it is (kind → where it's worn), its
// colours, pattern and material, its price, and the shape details the 3D model and the picture are drawn from.
// Also the rules for what can be worn together (wear), and how many pieces fit in a shopping bag.

export type Section = "men" | "women" | "hats" | "ties" | "glasses";
export type Kind =
  | "tshirt" | "tank" | "polo" | "sweater" | "dressShirt" | "blouse"
  | "hoodie" | "cardigan" | "jacket" | "coat" | "suitJacket"
  | "shorts" | "pants" | "dressPants" | "skirt"
  | "dress" | "socks"
  | "sneakers" | "boots" | "sandals" | "flipflops" | "crocs" | "dressShoes" | "heels"
  | "belt" | "hat" | "tie" | "glasses";
/** Where a piece is worn. A body has one of each; a dress takes the top and the bottom together. */
export type Slot = "top" | "outer" | "bottom" | "dress" | "socks" | "shoes" | "belt" | "hat" | "tie" | "glasses";
export const SLOT_OF: Record<Kind, Slot> = {
  tshirt: "top", tank: "top", polo: "top", sweater: "top", dressShirt: "top", blouse: "top",
  hoodie: "outer", cardigan: "outer", jacket: "outer", coat: "outer", suitJacket: "outer",
  shorts: "bottom", pants: "bottom", dressPants: "bottom", skirt: "bottom",
  dress: "dress", socks: "socks",
  sneakers: "shoes", boots: "shoes", sandals: "shoes", flipflops: "shoes", crocs: "shoes", dressShoes: "shoes", heels: "shoes",
  belt: "belt", hat: "hat", tie: "tie", glasses: "glasses",
};
export type Pattern =
  | "solid" | "stripes" | "pinstripe" | "check" | "plaid" | "denim" | "knit" | "cable" | "floral" | "dots"
  | "graphic" | "camo" | "leather" | "suede" | "corduroy" | "heather" | "linen" | "satin" | "sequin" | "rib" | "quilted" | "colorblock";
/** Shape details (whichever apply to its kind). */
export type Shape = {
  /** Tops, outerwear, dresses: sleeves. */
  sleeve?: "none" | "short" | "long";
  neck?: "crew" | "v" | "collar" | "hood" | "turtle" | "scoop" | "zip" | "lapel" | "halter";
  /** Tops: a crop top ends above the navel. Outerwear: open at the front (buttons undone, zip down). */
  crop?: boolean; open?: boolean;
  /** Outerwear: down to the hip, the thigh or the knee. Bottoms/dresses: how far down the legs. */
  length?: "hip" | "thigh" | "knee" | "mini" | "above" | "midi" | "maxi" | "ankle";
  /** Bottoms: legs from the hip — narrow, straight, wide; skirts and dresses: flare at the hem. */
  fit?: "skinny" | "straight" | "wide" | "cargo" | "jogger" | "pencil" | "a-line" | "pleated" | "flared";
  /** Socks: how high. Shoes: the shaft height (boots), the heel (heels). */
  height?: "ankle" | "crew" | "knee" | "thigh" | "low" | "mid" | "high";
  /** Hats. */
  style?: "cap" | "snapback" | "trucker" | "beanie" | "bucket" | "fedora" | "sun" | "beret" | "cowboy" | "visor";
  /** A logo or print on the chest (graphic tees). */
  print?: string;
};
export type Piece = { n: number; name: string; section: Section; kind: Kind; slot: Slot; color: string; color2?: string; pattern: Pattern; material: string; price: number; shape: Shape };

type Row = [name: string, color: string, color2: string | undefined, pattern: Pattern, material: string, price: number, shape?: Shape];
const PIECES: Piece[] = [];
function add(section: Section, kind: Kind, rows: Row[], base: Shape = {}) {
  for (const [name, color, color2, pattern, material, price, shape] of rows)
    PIECES.push({ n: PIECES.length + 1, name, section, kind, slot: SLOT_OF[kind], color, ...(color2 ? { color2 } : {}), pattern, material, price, shape: { ...base, ...shape } });
}

// ======================= MEN =======================
add("men", "tshirt", [
  ["White crew tee", "#f4f4f2", undefined, "solid", "Cotton", 12, { neck: "crew" }],
  ["Black crew tee", "#1d1d20", undefined, "solid", "Cotton", 12, { neck: "crew" }],
  ["Heather grey tee", "#9da0a6", "#b9bbc0", "heather", "Cotton blend", 14, { neck: "crew" }],
  ["Navy V-neck tee", "#1f2c4c", undefined, "solid", "Cotton", 14, { neck: "v" }],
  ["Breton striped tee", "#f2efe6", "#22325c", "stripes", "Cotton", 18, { neck: "crew" }],
  ["Olive pocket tee", "#5d6b3a", undefined, "solid", "Slub cotton", 16, { neck: "crew" }],
  ["Sunset graphic tee", "#f0b04a", "#d94a3b", "graphic", "Cotton", 20, { neck: "crew", print: "sun" }],
  ["City skyline tee", "#2d6fb5", "#f4f4f2", "graphic", "Cotton", 20, { neck: "crew", print: "city" }],
  ["Burgundy polo", "#6e1f2e", undefined, "solid", "Piqué cotton", 24, { neck: "collar" }],
  ["Mint polo", "#9fd8c0", "#f4f4f2", "solid", "Piqué cotton", 24, { neck: "collar" }],
], { sleeve: "short" });
PIECES.slice(-2).forEach((p) => (p.kind = "polo"));
add("men", "shorts", [
  ["Khaki chino shorts", "#c8b48a", undefined, "solid", "Cotton twill", 22, { fit: "straight" }],
  ["Navy chino shorts", "#25324f", undefined, "solid", "Cotton twill", 22, { fit: "straight" }],
  ["Light denim shorts", "#8fb2d6", "#6f95bd", "denim", "Denim", 26, { fit: "straight" }],
  ["Dark denim shorts", "#2e4567", "#243752", "denim", "Denim", 26, { fit: "straight" }],
  ["Olive cargo shorts", "#5b6136", undefined, "solid", "Ripstop", 28, { fit: "cargo" }],
  ["Camo cargo shorts", "#6b6a45", "#3e3d28", "camo", "Ripstop", 30, { fit: "cargo" }],
  ["Black gym shorts", "#1b1b1e", "#f4f4f2", "solid", "Polyester mesh", 18, { fit: "straight" }],
  ["Grey sweat shorts", "#8e9196", "#a7a9ad", "heather", "Fleece", 20, { fit: "jogger" }],
  ["Tropical swim shorts", "#2bb3a3", "#f2c94c", "floral", "Nylon", 24, { fit: "wide" }],
  ["Red plaid shorts", "#a32a2a", "#1e2a4a", "plaid", "Cotton", 26, { fit: "straight" }],
], { length: "above" });
add("men", "pants", [
  ["Classic blue jeans", "#3f5f8c", "#33507a", "denim", "Denim", 40, { fit: "straight" }],
  ["Light wash jeans", "#8db0d4", "#759cc4", "denim", "Denim", 40, { fit: "straight" }],
  ["Black skinny jeans", "#202125", "#2c2d31", "denim", "Stretch denim", 42, { fit: "skinny" }],
  ["Khaki chinos", "#c3ad80", undefined, "solid", "Cotton twill", 36, { fit: "straight" }],
  ["Navy chinos", "#26314d", undefined, "solid", "Cotton twill", 36, { fit: "straight" }],
  ["Olive cargo pants", "#596035", undefined, "solid", "Ripstop", 44, { fit: "cargo" }],
  ["Grey joggers", "#8b8e93", "#a3a5a9", "heather", "Fleece", 30, { fit: "jogger" }],
  ["Black joggers", "#1d1e22", undefined, "solid", "Fleece", 30, { fit: "jogger" }],
  ["Brown corduroys", "#7a5134", "#6a4529", "corduroy", "Corduroy", 46, { fit: "straight" }],
  ["White linen pants", "#ece6d8", undefined, "linen", "Linen", 42, { fit: "wide" }],
], { length: "ankle" });
add("men", "sweater", [
  ["Navy crewneck sweater", "#22304f", undefined, "knit", "Merino wool", 48, { neck: "crew" }],
  ["Cream cable-knit sweater", "#efe6d2", undefined, "cable", "Wool", 58, { neck: "crew" }],
  ["Charcoal quarter-zip", "#3b3d42", undefined, "knit", "Cotton", 52, { neck: "zip" }],
  ["Forest turtleneck", "#2f4a35", undefined, "rib", "Wool", 54, { neck: "turtle" }],
  ["Grey sweatshirt", "#9a9ca1", "#b1b3b7", "heather", "Fleece", 34, { neck: "crew" }],
], { sleeve: "long" });
add("men", "hoodie", [
  ["Black pullover hoodie", "#1c1d21", undefined, "solid", "Fleece", 42, { neck: "hood" }],
  ["Heather grey hoodie", "#9a9da2", "#b4b6ba", "heather", "Fleece", 42, { neck: "hood" }],
  ["Maroon zip hoodie", "#6b1f2c", undefined, "solid", "Fleece", 46, { neck: "hood", open: true }],
  ["Royal blue hoodie", "#2453b8", "#f4f4f2", "graphic", "Fleece", 44, { neck: "hood", print: "BC" }],
  ["Sand colour-block hoodie", "#d8c6a2", "#5a4a36", "colorblock", "Fleece", 48, { neck: "hood" }],
], { sleeve: "long", length: "hip" });
add("men", "jacket", [
  ["Denim jacket", "#4b6c98", "#3c5a82", "denim", "Denim", 64, { neck: "collar", length: "hip" }],
  ["Black leather biker", "#16161a", "#c9ccd2", "leather", "Leather", 140, { neck: "lapel", length: "hip" }],
  ["Olive bomber", "#4f5a34", "#d36a2a", "solid", "Nylon", 72, { neck: "crew", length: "hip" }],
  ["Black puffer", "#1e1f24", undefined, "quilted", "Down", 98, { neck: "zip", length: "hip" }],
  ["Red windbreaker", "#c8302c", "#f4f4f2", "colorblock", "Nylon", 58, { neck: "zip", length: "hip" }],
  ["Camel trench coat", "#b68c5a", undefined, "solid", "Cotton gabardine", 130, { neck: "lapel", length: "knee" }],
  ["Varsity jacket", "#1e2e5a", "#f2efe6", "colorblock", "Wool & leather", 90, { neck: "crew", length: "hip" }],
  ["Khaki field jacket", "#9a8a5e", undefined, "solid", "Canvas", 80, { neck: "collar", length: "thigh" }],
  ["Brown suede jacket", "#8a5a36", undefined, "suede", "Suede", 120, { neck: "collar", length: "hip" }],
  ["Grey wool overcoat", "#5d6066", undefined, "heather", "Wool", 150, { neck: "lapel", length: "knee" }],
], { sleeve: "long" });
PIECES.filter((p) => p.kind === "jacket" && p.shape.length === "knee").forEach((p) => (p.kind = "coat"));
add("men", "dressShirt", [
  ["White dress shirt", "#fbfbfb", undefined, "solid", "Poplin", 38],
  ["Light blue dress shirt", "#bcd4ee", undefined, "solid", "Poplin", 38],
  ["Pink dress shirt", "#f2c6cf", undefined, "solid", "Poplin", 38],
  ["Lavender dress shirt", "#cbbfe6", undefined, "solid", "Poplin", 38],
  ["Black dress shirt", "#1c1c20", undefined, "satin", "Sateen", 42],
  ["Blue striped shirt", "#f3f6fb", "#3e6db3", "pinstripe", "Poplin", 42],
  ["Gingham check shirt", "#f2f4f8", "#2f5d9e", "check", "Cotton", 42],
  ["Oxford button-down", "#d6e2f0", "#c4d3e5", "heather", "Oxford cotton", 44],
  ["Chambray shirt", "#7f9cc2", "#6d8bb3", "denim", "Chambray", 44],
  ["Linen shirt", "#efe7d6", undefined, "linen", "Linen", 46],
], { sleeve: "long", neck: "collar" });
// The suits: six colours, each a pair of dress trousers and a matching jacket (and matching dress shoes below).
const SUITS: [string, string][] = [["Navy", "#1f2a46"], ["Charcoal", "#36383d"], ["Black", "#151518"], ["Light grey", "#8a8d93"], ["Beige", "#c7b48f"], ["Brown", "#5e4130"]];
add("men", "dressPants", SUITS.map(([c, hex]): Row => [`${c} dress trousers`, hex, undefined, c === "Charcoal" ? "pinstripe" : "solid", "Wool", 60, { fit: "straight", length: "ankle" }]));
add("men", "suitJacket", SUITS.map(([c, hex]): Row => [`${c} suit jacket`, hex, undefined, c === "Charcoal" ? "pinstripe" : "solid", "Wool", 120, { sleeve: "long", neck: "lapel", length: "hip" }]));
add("men", "sneakers", [
  ["White leather sneakers", "#f5f5f3", "#f5f5f3", "leather", "Leather", 70],
  ["Black runners", "#1e1f24", "#f4f4f2", "solid", "Mesh", 80],
  ["Grey runners", "#9a9da3", "#2a6fd4", "solid", "Mesh", 80],
  ["Red high-tops", "#c42a2a", "#f4f4f2", "solid", "Canvas", 60, { height: "high" }],
  ["Navy canvas low-tops", "#24304d", "#f4f4f2", "solid", "Canvas", 50],
  ["Black high-tops", "#18181c", "#f4f4f2", "solid", "Canvas", 60, { height: "high" }],
  ["Retro court sneakers", "#f2efe6", "#2e7d4f", "colorblock", "Leather", 85],
  ["Neon trainers", "#d9f23c", "#1e1f24", "colorblock", "Mesh", 90],
  ["Tan suede sneakers", "#c19a6b", "#f2efe6", "suede", "Suede", 75],
  ["Chunky dad sneakers", "#e8e6e0", "#8a8f99", "colorblock", "Leather & mesh", 95],
], { height: "low" });
add("men", "sandals", [
  ["Black sport sandals", "#1d1e22", "#3a3b40", "solid", "Webbing", 30],
  ["Brown leather sandals", "#6b4a2e", undefined, "leather", "Leather", 40],
  ["Olive slides", "#5a6236", undefined, "solid", "Rubber", 22],
  ["Navy two-strap sandals", "#22304d", "#c19a6b", "solid", "Cork & suede", 45],
]);
add("men", "flipflops", [
  ["Black flip flops", "#1c1c20", undefined, "solid", "Rubber", 10],
  ["Navy flip flops", "#22304d", "#f4f4f2", "solid", "Rubber", 10],
  ["Tropical flip flops", "#2bb3a3", "#f2c94c", "floral", "Rubber", 12],
  ["Brown leather flip flops", "#6b4a2e", undefined, "leather", "Leather", 18],
]);
add("men", "crocs", [
  ["Black clogs", "#1d1e22", undefined, "solid", "Foam", 35],
  ["Navy clogs", "#24304d", undefined, "solid", "Foam", 35],
  ["Lime clogs", "#9ccc3c", undefined, "solid", "Foam", 35],
  ["Camo clogs", "#6b6a45", "#3e3d28", "camo", "Foam", 38],
]);
add("men", "boots", [
  ["Tan work boots", "#b5874f", "#3a2a1c", "leather", "Leather", 110, { height: "mid" }],
  ["Black Chelsea boots", "#18181c", undefined, "leather", "Leather", 120, { height: "mid" }],
  ["Brown hiking boots", "#6a4a2f", "#c43d2a", "suede", "Suede & mesh", 115, { height: "mid" }],
  ["Brown cowboy boots", "#7a4a2a", "#c9a26a", "leather", "Tooled leather", 140, { height: "high" }],
]);
add("men", "dressShoes", SUITS.map(([c, hex]): Row => [`${c === "Light grey" ? "Grey" : c} dress shoes`, c === "Navy" ? "#1d2335" : c === "Beige" ? "#a5805a" : c === "Light grey" ? "#4c4f55" : hex, undefined, "leather", "Polished leather", 90]));
add("men", "belt", [
  ["Black leather belt", "#151518", "#c9ccd2", "leather", "Leather", 25],
  ["Brown leather belt", "#6a4529", "#d4b36a", "leather", "Leather", 25],
]);

// ======================= WOMEN =======================
add("women", "tshirt", [
  ["White fitted tee", "#f6f5f2", undefined, "solid", "Cotton", 14, { neck: "scoop" }],
  ["Black V-neck tee", "#1d1d20", undefined, "solid", "Cotton", 14, { neck: "v" }],
  ["Pink crop top", "#f2a7c3", undefined, "solid", "Cotton", 16, { neck: "scoop", crop: true }],
  ["Striped crop tee", "#f6f2e8", "#c2333b", "stripes", "Cotton", 18, { neck: "crew", crop: true }],
  ["Floral blouse", "#f7efe2", "#d9658a", "floral", "Viscose", 30, { neck: "v" }],
  ["Sky silk blouse", "#bcd7ef", undefined, "satin", "Silk", 44, { neck: "collar" }],
  ["Lilac ribbed top", "#c9b3e0", undefined, "rib", "Rib knit", 20, { neck: "scoop" }],
  ["Yellow polo", "#f2d34a", "#f6f5f2", "solid", "Piqué cotton", 24, { neck: "collar" }],
  ["Butterfly graphic tee", "#f6f5f2", "#8a5cd6", "graphic", "Cotton", 20, { neck: "crew", print: "butterfly" }],
  ["Red dot blouse", "#c62a3a", "#f6f5f2", "dots", "Chiffon", 32, { neck: "v" }],
], { sleeve: "short" });
PIECES.filter((p) => p.section === "women" && /blouse/i.test(p.name)).forEach((p) => (p.kind = "blouse"));
PIECES.filter((p) => p.section === "women" && /polo/i.test(p.name)).forEach((p) => (p.kind = "polo"));
add("women", "sweater", [
  ["Cream cable-knit sweater", "#efe6d2", undefined, "cable", "Wool", 56, { neck: "crew" }],
  ["Blush mohair sweater", "#f0c4c8", undefined, "knit", "Mohair", 60, { neck: "crew" }],
  ["Black turtleneck", "#1c1c20", undefined, "rib", "Merino", 48, { neck: "turtle" }],
  ["Striped long-sleeve top", "#f6f2e8", "#1f2c4c", "stripes", "Cotton", 28, { neck: "crew" }],
  ["Camel V-neck sweater", "#b68c5a", undefined, "knit", "Cashmere blend", 70, { neck: "v" }],
], { sleeve: "long" });
add("women", "hoodie", [
  ["Lavender hoodie", "#c4b0e6", undefined, "solid", "Fleece", 44, { neck: "hood" }],
  ["Grey zip hoodie", "#9b9ea3", "#b5b7bb", "heather", "Fleece", 46, { neck: "hood", open: true }],
  ["Sage cropped hoodie", "#a7b89a", undefined, "solid", "Fleece", 42, { neck: "hood", crop: true }],
  ["Oatmeal cardigan", "#e4d7bd", undefined, "knit", "Wool blend", 52, { neck: "v", open: true }],
  ["Mustard cardigan", "#d6a530", undefined, "cable", "Wool", 54, { neck: "v", open: true }],
], { sleeve: "long", length: "hip" });
PIECES.filter((p) => p.section === "women" && /cardigan/i.test(p.name)).forEach((p) => (p.kind = "cardigan"));
add("women", "jacket", [
  ["Light denim jacket", "#8db0d4", "#759cc4", "denim", "Denim", 62, { neck: "collar", length: "hip" }],
  ["Black leather jacket", "#16161a", "#c9ccd2", "leather", "Leather", 135, { neck: "lapel", length: "hip" }],
  ["Beige trench coat", "#d2b98c", undefined, "solid", "Cotton gabardine", 125, { neck: "lapel", length: "knee" }],
  ["White puffer", "#f2f2f0", undefined, "quilted", "Down", 98, { neck: "zip", length: "hip" }],
  ["Pink bomber", "#eaa6bd", "#1d1d20", "satin", "Satin", 70, { neck: "crew", length: "hip" }],
  ["Black blazer", "#1b1b1f", undefined, "solid", "Wool blend", 90, { neck: "lapel", length: "hip" }],
  ["Teddy fleece jacket", "#efe6d6", undefined, "knit", "Sherpa", 75, { neck: "collar", length: "hip" }],
  ["Camel wool coat", "#b8915e", undefined, "heather", "Wool", 150, { neck: "lapel", length: "knee" }],
  ["Olive utility jacket", "#5d6438", undefined, "solid", "Cotton canvas", 72, { neck: "collar", length: "thigh" }],
  ["Plaid shacket", "#8a2f2f", "#2e2e33", "plaid", "Flannel", 64, { neck: "collar", length: "thigh" }],
], { sleeve: "long" });
PIECES.filter((p) => p.section === "women" && p.kind === "jacket" && p.shape.length === "knee").forEach((p) => (p.kind = "coat"));
add("women", "shorts", [
  ["Light denim shorts", "#9cbcdc", "#86a9cd", "denim", "Denim", 26, { fit: "straight" }],
  ["Black denim shorts", "#202125", "#2c2d31", "denim", "Denim", 26, { fit: "straight" }],
  ["White linen shorts", "#efe9dc", undefined, "linen", "Linen", 28, { fit: "wide" }],
  ["Pink sweat shorts", "#f2b6c9", undefined, "solid", "Fleece", 20, { fit: "jogger" }],
  ["Black bike shorts", "#1b1b1f", undefined, "solid", "Lycra", 18, { fit: "skinny", length: "above" }],
  ["Khaki paperbag shorts", "#c8b48a", undefined, "solid", "Cotton twill", 30, { fit: "wide" }],
  ["Floral shorts", "#f6efe0", "#e06a8a", "floral", "Viscose", 28, { fit: "wide" }],
  ["Gingham shorts", "#f6f5f2", "#d94a5a", "check", "Cotton", 28, { fit: "wide" }],
  ["Navy sailor shorts", "#23304f", "#f2c94c", "solid", "Cotton", 30, { fit: "wide" }],
  ["Grey running shorts", "#8e9196", "#f2a7c3", "solid", "Polyester", 20, { fit: "straight" }],
], { length: "mini" });
add("women", "pants", [
  ["Mom jeans", "#7fa3cb", "#6b90ba", "denim", "Denim", 42, { fit: "straight" }],
  ["Black skinny jeans", "#1f2024", "#2b2c30", "denim", "Stretch denim", 42, { fit: "skinny" }],
  ["Wide-leg jeans", "#4b6c98", "#3e5c86", "denim", "Denim", 46, { fit: "wide" }],
  ["Black leggings", "#18181c", undefined, "solid", "Lycra", 24, { fit: "skinny" }],
  ["Cream wide trousers", "#ece3d0", undefined, "linen", "Linen", 48, { fit: "wide" }],
  ["Grey joggers", "#9a9da2", "#b2b4b8", "heather", "Fleece", 30, { fit: "jogger" }],
  ["Flared jeans", "#5b7fae", "#4b6e9c", "denim", "Denim", 44, { fit: "flared" }],
  ["Olive cargo pants", "#5d6438", undefined, "solid", "Cotton", 42, { fit: "cargo" }],
  ["Black tailored trousers", "#1d1d21", undefined, "solid", "Wool blend", 55, { fit: "straight" }],
  ["Plaid trousers", "#6b5b4b", "#2e2a26", "plaid", "Wool blend", 52, { fit: "straight" }],
], { length: "ankle" });
add("women", "skirt", [
  ["Black pleated mini", "#1c1c20", undefined, "solid", "Polyester", 28, { fit: "pleated" }],
  ["Denim mini skirt", "#5b7fae", "#4b6e9c", "denim", "Denim", 30, { fit: "a-line" }],
  ["Plaid mini skirt", "#a82a2f", "#1f2a4a", "plaid", "Wool blend", 32, { fit: "pleated" }],
  ["White tennis skirt", "#f6f5f2", undefined, "solid", "Cotton", 26, { fit: "pleated" }],
  ["Pink satin mini", "#f2b6c9", undefined, "satin", "Satin", 34, { fit: "a-line" }],
  ["Leather mini skirt", "#18181c", undefined, "leather", "Faux leather", 40, { fit: "pencil" }],
  ["Corduroy mini", "#8a5a36", "#7a4c2c", "corduroy", "Corduroy", 32, { fit: "a-line" }],
  ["Floral mini skirt", "#f6efe0", "#4a8a5a", "floral", "Viscose", 30, { fit: "a-line" }],
  ["Grey knit mini", "#9b9ea3", undefined, "knit", "Knit", 28, { fit: "pencil" }],
  ["Sequin mini skirt", "#c9b06a", "#efe2a8", "sequin", "Sequins", 45, { fit: "pencil" }],
], { length: "mini" });
add("women", "skirt", [
  ["Black maxi skirt", "#1c1c20", undefined, "solid", "Jersey", 38, { fit: "a-line", length: "maxi" }],
  ["Floral maxi skirt", "#f2e6d0", "#c94a6a", "floral", "Viscose", 44, { fit: "flared", length: "maxi" }],
  ["Denim midi skirt", "#4b6c98", "#3e5c86", "denim", "Denim", 40, { fit: "a-line", length: "midi" }],
  ["Champagne satin midi", "#e8d6b4", undefined, "satin", "Satin", 48, { fit: "a-line", length: "midi" }],
  ["Navy pleated midi", "#22304f", undefined, "solid", "Polyester", 42, { fit: "pleated", length: "midi" }],
  ["Camel pencil skirt", "#b68c5a", undefined, "solid", "Wool blend", 40, { fit: "pencil", length: "midi" }],
  ["Green tiered maxi", "#5a8a5e", undefined, "linen", "Cotton", 46, { fit: "flared", length: "maxi" }],
  ["Polka dot midi", "#f6f5f2", "#1d1d20", "dots", "Chiffon", 42, { fit: "flared", length: "midi" }],
  ["Rust slip skirt", "#b0532e", undefined, "satin", "Satin", 44, { fit: "a-line", length: "midi" }],
  ["Grey knit maxi", "#9b9ea3", undefined, "rib", "Rib knit", 40, { fit: "pencil", length: "maxi" }],
]);
add("women", "dress", [
  ["Little black dress", "#18181c", undefined, "solid", "Crepe", 70, { sleeve: "none", neck: "scoop", fit: "pencil" }],
  ["Red wrap dress", "#c42a3a", undefined, "solid", "Jersey", 64, { sleeve: "short", neck: "v", fit: "a-line" }],
  ["Floral sundress", "#f6efe0", "#e0708a", "floral", "Cotton", 52, { sleeve: "none", neck: "scoop", fit: "flared" }],
  ["Blue gingham dress", "#f6f5f2", "#4a7ac2", "check", "Cotton", 50, { sleeve: "short", neck: "scoop", fit: "a-line" }],
  ["White eyelet dress", "#f8f7f2", undefined, "dots", "Cotton eyelet", 58, { sleeve: "short", neck: "v", fit: "flared" }],
  ["Denim shirt dress", "#5b7fae", "#4b6e9c", "denim", "Chambray", 56, { sleeve: "short", neck: "collar", fit: "a-line" }],
  ["Gold sequin dress", "#c9b06a", "#efe2a8", "sequin", "Sequins", 90, { sleeve: "none", neck: "v", fit: "pencil" }],
  ["Lilac satin slip dress", "#c9b3e0", undefined, "satin", "Satin", 66, { sleeve: "none", neck: "v", fit: "pencil" }],
  ["Striped T-shirt dress", "#f6f2e8", "#1f2c4c", "stripes", "Cotton", 40, { sleeve: "short", neck: "crew", fit: "straight" }],
  ["Green knit dress", "#4a7a52", undefined, "rib", "Rib knit", 60, { sleeve: "long", neck: "turtle", fit: "pencil" }],
], { length: "above" });
add("women", "dress", [
  ["Black evening gown", "#141417", undefined, "satin", "Satin", 140, { sleeve: "none", neck: "halter", fit: "a-line" }],
  ["Floral maxi dress", "#f2e6d0", "#c94a6a", "floral", "Viscose", 78, { sleeve: "short", neck: "v", fit: "flared" }],
  ["Emerald satin gown", "#1f6b4e", undefined, "satin", "Satin", 130, { sleeve: "none", neck: "v", fit: "a-line" }],
  ["White linen maxi", "#f2ede0", undefined, "linen", "Linen", 82, { sleeve: "none", neck: "scoop", fit: "flared" }],
  ["Navy polka maxi", "#1f2a4a", "#f6f5f2", "dots", "Chiffon", 74, { sleeve: "short", neck: "v", fit: "flared" }],
  ["Red evening gown", "#b81f2e", undefined, "satin", "Satin", 140, { sleeve: "none", neck: "halter", fit: "a-line" }],
  ["Boho tiered maxi", "#d8b48a", "#8a4a2a", "floral", "Cotton", 76, { sleeve: "long", neck: "v", fit: "flared" }],
  ["Grey knit maxi dress", "#9b9ea3", undefined, "rib", "Rib knit", 70, { sleeve: "long", neck: "crew", fit: "pencil" }],
  ["Blush pleated maxi", "#f0c4c8", undefined, "solid", "Chiffon", 84, { sleeve: "none", neck: "v", fit: "pleated" }],
  ["Gold sequin gown", "#c9b06a", "#efe2a8", "sequin", "Sequins", 160, { sleeve: "none", neck: "v", fit: "pencil" }],
], { length: "maxi" });
add("women", "socks", [
  ["White ankle socks", "#f6f5f2", undefined, "rib", "Cotton", 6, { height: "ankle" }],
  ["Black ankle socks", "#1c1c20", undefined, "rib", "Cotton", 6, { height: "ankle" }],
  ["Pink crew socks", "#f2a7c3", undefined, "rib", "Cotton", 7, { height: "crew" }],
  ["Striped crew socks", "#f6f5f2", "#c42a3a", "stripes", "Cotton", 8, { height: "crew" }],
  ["Grey crew socks", "#9b9ea3", undefined, "heather", "Wool blend", 8, { height: "crew" }],
  ["White knee socks", "#f6f5f2", undefined, "rib", "Cotton", 9, { height: "knee" }],
  ["Black knee socks", "#1c1c20", undefined, "rib", "Cotton", 9, { height: "knee" }],
  ["Burgundy knee socks", "#6e1f2e", undefined, "rib", "Cotton", 9, { height: "knee" }],
  ["Black thigh-highs", "#18181c", undefined, "rib", "Nylon", 12, { height: "thigh" }],
  ["Cream cable thigh-highs", "#efe6d2", undefined, "cable", "Wool", 14, { height: "thigh" }],
]);
add("women", "sneakers", [
  ["White leather sneakers", "#f5f5f3", "#f5f5f3", "leather", "Leather", 70],
  ["Pink runners", "#f2a7c3", "#f4f4f2", "solid", "Mesh", 80],
  ["Black platform sneakers", "#1c1c20", "#f4f4f2", "solid", "Canvas", 65],
  ["Lilac runners", "#c4b0e6", "#f4f4f2", "solid", "Mesh", 80],
  ["White high-tops", "#f5f5f3", "#1c1c20", "solid", "Canvas", 60, { height: "high" }],
  ["Retro court sneakers", "#f2efe6", "#2e7d4f", "colorblock", "Leather", 85],
  ["Silver sneakers", "#c9ccd2", "#f4f4f2", "satin", "Metallic leather", 90],
  ["Red canvas low-tops", "#c42a2a", "#f4f4f2", "solid", "Canvas", 50],
  ["Chunky sneakers", "#ece9e2", "#f2a7c3", "colorblock", "Leather & mesh", 95],
  ["Tan suede sneakers", "#c19a6b", "#f2efe6", "suede", "Suede", 75],
], { height: "low" });
add("women", "boots", [
  ["Black ankle boots", "#18181c", undefined, "leather", "Leather", 95, { height: "mid" }],
  ["Tan ankle boots", "#b5874f", undefined, "suede", "Suede", 95, { height: "mid" }],
  ["Black knee-high boots", "#18181c", undefined, "leather", "Leather", 140, { height: "high" }],
  ["Brown knee-high boots", "#6a4529", undefined, "leather", "Leather", 140, { height: "high" }],
  ["Black cowgirl boots", "#18181c", "#c9ccd2", "leather", "Tooled leather", 135, { height: "high" }],
  ["White cowgirl boots", "#f2efe6", "#c9a26a", "leather", "Tooled leather", 130, { height: "high" }],
  ["Chestnut sheepskin boots", "#a9774a", "#efe6d2", "suede", "Sheepskin", 110, { height: "mid" }],
  ["Yellow rain boots", "#f2c230", undefined, "satin", "Rubber", 45, { height: "high" }],
  ["Black Chelsea boots", "#18181c", undefined, "leather", "Leather", 115, { height: "mid" }],
  ["Burgundy heeled boots", "#5e1b2a", undefined, "suede", "Suede", 130, { height: "mid" }],
]);
add("women", "sandals", [
  ["Tan strappy sandals", "#c19a6b", undefined, "leather", "Leather", 40],
  ["Black slides", "#1c1c20", undefined, "solid", "Rubber", 22],
  ["White platform sandals", "#f2efe6", "#c9a26a", "leather", "Leather & cork", 48],
  ["Gold sandals", "#c9b06a", undefined, "satin", "Metallic leather", 52],
]);
add("women", "flipflops", [
  ["Pink flip flops", "#f2a7c3", undefined, "solid", "Rubber", 10],
  ["White flip flops", "#f2f2f0", "#2bb3a3", "solid", "Rubber", 10],
  ["Floral flip flops", "#f6efe0", "#e0708a", "floral", "Rubber", 12],
  ["Black flip flops", "#1c1c20", undefined, "solid", "Rubber", 10],
]);
add("women", "crocs", [
  ["Pink clogs", "#f2a7c3", undefined, "solid", "Foam", 35],
  ["White clogs", "#f2f2f0", undefined, "solid", "Foam", 35],
  ["Lilac clogs", "#c4b0e6", undefined, "solid", "Foam", 35],
  ["Mint clogs", "#9fd8c0", undefined, "solid", "Foam", 35],
]);
// (Not asked for, but every other shoe for women was casual: heels and flats for the dresses and gowns.)
add("women", "heels", [
  ["Black pumps", "#18181c", undefined, "leather", "Patent leather", 80, { height: "high" }],
  ["Nude pumps", "#e2b99a", undefined, "leather", "Leather", 80, { height: "high" }],
  ["Red stilettos", "#b81f2e", undefined, "satin", "Satin", 95, { height: "high" }],
  ["Gold strappy heels", "#c9b06a", undefined, "satin", "Metallic leather", 90, { height: "mid" }],
  ["Black ballet flats", "#18181c", undefined, "leather", "Leather", 55, { height: "low" }],
  ["Silver block heels", "#c9ccd2", undefined, "satin", "Metallic leather", 85, { height: "mid" }],
]);
add("women", "belt", [
  ["Black leather belt", "#151518", "#d4b36a", "leather", "Leather", 25],
  ["Brown leather belt", "#6a4529", "#c9ccd2", "leather", "Leather", 25],
  ["Tan woven belt", "#c19a6b", "#d4b36a", "knit", "Woven leather", 28],
  ["White belt", "#f2f2f0", "#d4b36a", "leather", "Leather", 25],
  ["Gold chain belt", "#c9b06a", "#efe2a8", "satin", "Metal", 35],
]);

// ======================= HATS (anyone) =======================
add("hats", "hat", [
  ["Black baseball cap", "#1c1c20", "#f4f4f2", "solid", "Cotton twill", 18, { style: "cap" }],
  ["Navy baseball cap", "#22304f", "#f4f4f2", "solid", "Cotton twill", 18, { style: "cap" }],
  ["Red snapback", "#c42a2a", "#1c1c20", "colorblock", "Wool blend", 22, { style: "snapback" }],
  ["Trucker cap", "#f4f4f2", "#2d6fb5", "colorblock", "Cotton & mesh", 20, { style: "trucker" }],
  ["Grey beanie", "#8e9196", undefined, "rib", "Wool", 16, { style: "beanie" }],
  ["Mustard beanie", "#d6a530", undefined, "rib", "Wool", 16, { style: "beanie" }],
  ["Khaki bucket hat", "#c8b48a", undefined, "solid", "Cotton", 22, { style: "bucket" }],
  ["Black fedora", "#1c1c20", "#6a4529", "suede", "Felt", 40, { style: "fedora" }],
  ["Straw sun hat", "#e6cf94", "#1c1c20", "linen", "Straw", 30, { style: "sun" }],
  ["Red beret", "#b81f2e", undefined, "knit", "Wool felt", 26, { style: "beret" }],
  ["Brown cowboy hat", "#7a5134", "#3a2a1c", "suede", "Felt", 45, { style: "cowboy" }],
  ["White visor", "#f4f4f2", "#2bb3a3", "solid", "Cotton", 14, { style: "visor" }],
]);

// ======================= TIES (anyone, worn with anything) =======================
add("ties", "tie", [
  ["Crimson silk tie", "#b3192a", undefined, "satin", "Silk", 32],
  ["Navy silk tie", "#1d2b4f", undefined, "satin", "Silk", 32],
  ["Black slim tie", "#151518", undefined, "satin", "Silk", 30],
  ["Silver grey tie", "#a9adb4", undefined, "satin", "Silk", 30],
  ["Royal blue tie", "#2456b8", undefined, "satin", "Silk", 32],
  ["Forest green tie", "#24573a", undefined, "satin", "Silk", 32],
  ["Burgundy tie", "#6d1a2c", undefined, "satin", "Silk", 34],
  ["Gold tie", "#c9a23a", undefined, "satin", "Silk", 36],
  ["Lavender tie", "#9c87c9", undefined, "satin", "Silk", 30],
  ["Navy striped tie", "#1d2b4f", "#c9a23a", "stripes", "Silk", 38],
]);

// ======================= GLASSES (anyone; 272–291, their shapes in glasses.ts) =======================
add("glasses", "glasses", [
  ["Black round glasses", "#1a1a1c", "#ffffff", "solid", "Acetate", 40],
  ["Tortoise round glasses", "#6b3f1f", "#ffffff", "solid", "Acetate", 45],
  ["Gold round sunglasses", "#c9a24a", "#2f4a2c", "solid", "Metal", 55],
  ["Black wayfarer sunglasses", "#141416", "#1c1d20", "solid", "Acetate", 50],
  ["Tortoise wayfarers", "#5a3416", "#ffffff", "solid", "Acetate", 45],
  ["Gold aviators", "#d4ad57", "#5a3a1e", "solid", "Metal", 65],
  ["Silver mirrored aviators", "#c8ccd2", "#2d6fd0", "solid", "Metal", 70],
  ["Black cat-eye glasses", "#151517", "#ffffff", "solid", "Acetate", 45],
  ["Red cat-eye sunglasses", "#b3202a", "#141416", "solid", "Acetate", 55],
  ["White cat-eye sunglasses", "#f4f2ee", "#e38aa8", "solid", "Acetate", 55],
  ["Black square glasses", "#18181a", "#ffffff", "solid", "Acetate", 40],
  ["Clear square glasses", "#dfe6ea", "#ffffff", "solid", "Acetate", 40],
  ["Navy rectangle glasses", "#1f2c4c", "#ffffff", "solid", "Acetate", 40],
  ["Rimless glasses", "#c8ccd2", "#ffffff", "solid", "Metal", 60],
  ["Gold oval glasses", "#c9a24a", "#ffffff", "solid", "Metal", 50],
  ["Rose gold oval sunglasses", "#d7a08c", "#c76d7e", "solid", "Metal", 60],
  ["Yellow-tint hexagon glasses", "#c9a24a", "#f2c94c", "solid", "Metal", 55],
  ["Black hexagon sunglasses", "#151517", "#1a1b1e", "solid", "Metal", 55],
  ["Orange sport shades", "#141416", "#ff7a1a", "solid", "Polycarbonate", 65],
  ["Oversized black sunglasses", "#141416", "#3a2a20", "solid", "Acetate", 60],
]);

/** Everything Threads sells. (Flip-flops and Crocs were dropped from the shop; the other pieces keep their numbers.) */
const DROPPED = new Set<Kind>(["flipflops", "crocs"]);
export const CLOTHES: readonly Piece[] = PIECES.filter((p) => !DROPPED.has(p.kind));
const SHOP_END = PIECES.length;
// ======================= BELLMONT PLUS (never sold, never on anyone but players; numbers only ever added to) =======
// The membership's own clothes (the phone's Plus app): worn while it lasts, for good after 3 months in a row.
add("men", "jacket", [["Gold satin bomber", "#d9a92e", "#17171a", "satin", "Satin", 0, { neck: "crew", length: "hip" }]], { sleeve: "long" });
add("men", "hoodie", [["Midnight hoodie", "#1a1d3a", "#d9a92e", "solid", "Fleece", 0, { neck: "hood" }]], { sleeve: "long" });
add("men", "suitJacket", [["Royal purple suit jacket", "#4b2382", undefined, "satin", "Velvet", 0, { neck: "lapel", length: "hip" }]], { sleeve: "long" });
add("hats", "hat", [
  ["Gold snapback", "#d9a92e", "#17171a", "colorblock", "Wool blend", 0, { style: "snapback" }],
  ["White cowboy hat", "#f2eee4", "#d9a92e", "suede", "Felt", 0, { style: "cowboy" }],
]);
add("ties", "tie", [["Gold sequin tie", "#d9a92e", undefined, "sequin", "Sequins", 0]]);
const PLUS_END = PIECES.length;
// Loyalty: one more for every 3 months in a row, in this order, kept for good.
add("hats", "hat", [["Bronze star cap", "#a8662e", "#f4e3c8", "colorblock", "Cotton twill", 0, { style: "cap" }]]);
add("men", "jacket", [["Silver satin bomber", "#b9bfc9", "#2a2d33", "satin", "Satin", 0, { neck: "crew", length: "hip" }]], { sleeve: "long" });
add("hats", "hat", [["Ruby cowboy hat", "#8f1230", "#e8c46a", "suede", "Felt", 0, { style: "cowboy" }]]);
add("men", "hoodie", [["Sapphire hoodie", "#1746b0", "#dfe8ff", "solid", "Fleece", 0, { neck: "hood" }]], { sleeve: "long" });
add("men", "suitJacket", [["Emerald suit jacket", "#0f6b4a", undefined, "satin", "Velvet", 0, { neck: "lapel", length: "hip" }]], { sleeve: "long" });
add("hats", "hat", [["Amethyst fedora", "#5a2c86", "#e3cff5", "suede", "Felt", 0, { style: "fedora" }]]);
add("men", "coat", [["Black diamond coat", "#101116", "#c9ccd2", "quilted", "Down", 0, { neck: "lapel", length: "knee" }]], { sleeve: "long" });
add("men", "jacket", [["Platinum sequin jacket", "#dfe3ea", "#ffffff", "sequin", "Sequins", 0, { neck: "crew", length: "hip" }]], { sleeve: "long" });
export const PLUS_CLOTHES: readonly number[] = PIECES.slice(SHOP_END, PLUS_END).map((p) => p.n);
export const LOYAL_CLOTHES: readonly number[] = PIECES.slice(PLUS_END).map((p) => p.n);
export const isPlusPiece = (n: number) => n > SHOP_END && n <= PIECES.length;

const BY_N = new Map([...CLOTHES, ...PIECES.slice(SHOP_END)].map((p) => [p.n, p] as const));
export const pieceByN = (n: number): Piece | undefined => BY_N.get(n);

// ---------- wearing ----------
/**
 * Puts on piece `n` over what's worn (ids): a piece takes its own slot's place; a dress takes the top's and the
 * bottom's (and a top or a bottom takes a dress off). Outerwear goes over a top or a dress. Socks, shoes, a belt and
 * a hat each have their own place. Putting on what's already on takes it off.
 */
export function wear(worn: readonly number[], n: number): number[] {
  const p = pieceByN(n);
  if (!p) return [...worn];
  if (worn.includes(n)) return worn.filter((x) => x !== n);
  const clash = (q: Piece) => q.slot === p.slot || (p.slot === "dress" && (q.slot === "top" || q.slot === "bottom")) || ((p.slot === "top" || p.slot === "bottom") && q.slot === "dress");
  return [...worn.filter((x) => { const q = pieceByN(x); return q && !clash(q); }), n];
}
/** The worn pieces by slot (bottom up, as they're drawn). */
export function wornBySlot(worn: readonly number[]) {
  const out: Partial<Record<Slot, Piece>> = {};
  for (const n of worn) { const p = pieceByN(n); if (p) out[p.slot] = p; }
  return out;
}

// ---------- bags ----------
/** A shopping bag holds BAG_ITEMS pieces; a cart (and so one checkout) at most CART_ITEMS. Socks only take room
 * four pairs at a time: 1–3 pairs take none, 4–7 one place, 8 two. */
export const BAG_ITEMS = 4, CART_ITEMS = 8;
export function roomTaken(pieces: readonly number[]) {
  let socks = 0, other = 0;
  for (const n of pieces) (pieceByN(n)?.kind === "socks" ? socks++ : other++);
  return other + Math.floor(socks / 4);
}
export const bagsFor = (pieces: readonly number[]) => Math.ceil(roomTaken(pieces) / BAG_ITEMS);
