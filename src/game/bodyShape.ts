// The body's shared proportions (no React here, so plain three code — the clothes, the catalog viewer — can use them).
/** The trunk's shape: its capsule (r 0.16) squeezed across (sx) and front to back (sz) — clothes over it use the same. */
export const TORSO_SHAPE = { sx: 1.03, sz: 0.78 };
/** The shoulder line (a capsule across at the torso's 0.55) and where the arms hang from it (x ±arm): a man's. */
export const SHOULDER = { r: 0.07, len: 0.26, arm: 0.2 };
/** A woman's shoulders are a little narrower (her arms hang from x ±0.185). */
export const SHOULDER_F = { r: 0.064, len: 0.242, arm: 0.185 };
export const WOMAN_COLOR = "#f5b3cc";
export const shoulderOf = (female: boolean) => (female ? SHOULDER_F : SHOULDER);
/** The head: the Blender head is a real-sized one (~16 × 20 × 24 cm). Things made for the old round 0.14 head (hair,
 * hats, the hood) are fitted to it by this squeeze about the head joint, then moved by HEAD_AT. */
export const HEAD_FIT = { sx: 0.58, sy: 0.74, sz: 0.74 };
export const HEAD_AT = [0, 0.02, -0.012] as const;
