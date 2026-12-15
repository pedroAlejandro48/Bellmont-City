// The body's shared proportions (no React here, so plain three code — the clothes, the catalog viewer — can use them).
/** The trunk's shape: its capsule (r 0.16) squeezed across (sx) and front to back (sz) — clothes over it use the same. */
export const TORSO_SHAPE = { sx: 1.03, sz: 0.78 };
/** The shoulder line (a capsule across at the torso's 0.55) and where the arms hang from it (x ±arm): a man's. */
export const SHOULDER = { r: 0.07, len: 0.26, arm: 0.22 };
/** A woman's shoulders are a little narrower (her arms hang from x ±0.18). */
export const SHOULDER_F = { r: 0.064, len: 0.242, arm: 0.18 };
export const WOMAN_COLOR = "#f5b3cc";
/** Where the legs hang from the hips (x ±hipX) and how far each is turned in at rest — from the two body models
 * (blender/humans.py RIG must match). Every animation stands the legs out 0.13, so standing the feet are
 * hipX + 0.92 sin(0.13 − inward) from the middle: ~15 cm a man, ~12 cm a woman. */
export const HIPS = { m: { x: 0.09, inward: 0.065 }, f: { x: 0.095, inward: 0.1 } } as const;
export const hipsOf = (female: boolean) => (female ? HIPS.f : HIPS.m);
export const shoulderOf = (female: boolean) => (female ? SHOULDER_F : SHOULDER);
/** The head: the Blender head is a real-sized one (~16 × 20 × 24 cm). Things made for the old round 0.14 head (hair,
 * hats, the hood) are fitted to it by this squeeze about the head joint, then moved by HEAD_AT. */
/** Measured on body.glb's heads above the ears (blender/humans.py puts the skull's middle 2 cm behind the joint,
 * its top 0.13 over it): his 16.5 × 23 cm, hers 16 × 20.5 cm. */
export const HEAD_FITS = { m: { sx: 0.6, sy: 0.79, sz: 0.82 }, f: { sx: 0.57, sy: 0.79, sz: 0.74 } } as const;
export const headFitOf = (female: boolean) => (female ? HEAD_FITS.f : HEAD_FITS.m);
/** Between the two (the hair's sway shader, the hood). */
export const HEAD_FIT = { sx: 0.585, sy: 0.79, sz: 0.78 };
export const HEAD_AT = [0, 0.02, -0.02] as const;
