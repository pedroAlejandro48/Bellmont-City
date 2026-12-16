// The body's shared proportions (no React here, so plain three code — the clothes, the catalog viewer — can use them).
/** The trunk's shape: its capsule (r 0.16) squeezed across (sx) and front to back (sz) — clothes over it use the same. */
export const TORSO_SHAPE = { sx: 0.9, sz: 0.64 };
/** The shoulder line (a capsule across at the torso's 0.55) and where the arms hang from it (x ±arm). */
export const SHOULDER = { r: 0.07, len: 0.22, arm: 0.18 };
