// The clothes as drawings: everything worn is painted onto a few canvases that wrap one thin layer over the body —
// the trunk (torso canvas, with a strip for the band round the neck), the arms (sleeve canvas, shoulder to wrist),
// the legs (leg canvas, hip to ankle) and any skirt, dress or coat tail (skirt canvas). Lapels, collars, the tie,
// buttons, pockets, zips, seams and stitching are all drawn — no shapes of their own. What isn't painted is see-
// through (alphaTest), so short sleeves, V-necks, crop tops and shorts are just where the paint stops.
//
// Torso canvas: u = round the trunk from the back (0) through the front (0.5, the character's left toward 1), v = up
// the trunk. Positions below are in metres: `a` along the surface from the front's middle (+ = the character's left,
// so the canvas reads like the character seen from the front), `y` up the trunk from the hips. Limbs the same way
// round the limb (+ = outward), `d` down it from its top joint.
import type { Pattern, Piece } from "./clothes";

// ---------- canvases and their mappings (shared with the meshes' UVs in clothes3d) ----------
export const TORSO_MAP = { W: 1024, H: 1024, circ: 2 * Math.PI * 0.165, y0: -0.16, y1: 0.72 };
/** The neck band's strip on the torso canvas: the band (real y 0.58 → 0.665) is drawn at canvas y 0.645 → 0.72. */
export const NECK_STRIP = { real0: 0.58, real1: 0.665, y0: 0.645, y1: 0.72 };
export const neckStripY = (realY: number) => NECK_STRIP.y0 + ((realY - NECK_STRIP.real0) / (NECK_STRIP.real1 - NECK_STRIP.real0)) * (NECK_STRIP.y1 - NECK_STRIP.y0);
export const SLEEVE_MAP = { W: 256, H: 512, circ: 2 * Math.PI * 0.085, d0: -0.1, d1: 0.6 };
export const LEG_MAP = { W: 512, H: 1024, circ: 2 * Math.PI * 0.1, d0: -0.1, d1: 0.95 };
export const SKIRT_MAP = { W: 1024, H: 512 };
/** Where the arm's and leg's segments meet (the elbow and the knee), down the limb from its top joint. */
/** An outer piece's hem, up the trunk. */
export const outerHemOf = (p: Piece) => outerHem(p);
export const ARM_SEG = 0.3, LEG_SEG = 0.46;

const BACK = TORSO_MAP.circ / 2;

// ---------- colours ----------
function hex(c: string) { const h = c.replace("#", ""); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)] as const; }
/** Darker (k < 0) or lighter (k > 0) by that share. */
export function shade(c: string, k: number) {
  const [r, g, b] = hex(c), f = (v: number) => Math.round(Math.max(0, Math.min(255, k < 0 ? v * (1 + k) : v + (255 - v) * k)));
  return `#${[f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}
const lum = (c: string) => { const [r, g, b] = hex(c); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
/** A line colour that shows on this cloth: darker on light cloth, lighter on dark. */
const ink = (c: string, k = 0.35) => (lum(c) < 0.22 ? shade(c, 0.28) : shade(c, -k));

// ---------- pattern tiles ----------
const tiles = new Map<string, HTMLCanvasElement>();
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
/** A repeating 64-px tile of the pattern over the colour (also used by clothes3d for shoes, hats, folded pieces). */
export function patternTile(p: Pattern, c: string, c2: string): HTMLCanvasElement {
  const key = `${p}|${c}|${c2}`;
  let cv = tiles.get(key);
  if (cv) return cv;
  seed = 7;
  const S = 64; cv = document.createElement("canvas"); cv.width = cv.height = S;
  const g = cv.getContext("2d")!, dark = shade(c, -0.18), light = shade(c, 0.18);
  g.fillStyle = c; g.fillRect(0, 0, S, S);
  const line = (x0: number, y0: number, x1: number, y1: number, col: string, w: number) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  switch (p) {
    case "stripes": g.fillStyle = c2; for (let y = 0; y < S; y += 16) g.fillRect(0, y + 8, S, 8); break;
    case "pinstripe": for (let x = 4; x < S; x += 10) line(x, 0, x, S, c2, 1.2); break;
    case "check": g.fillStyle = c2; g.globalAlpha = 0.45; for (let i = 0; i < S; i += 16) { g.fillRect(i, 0, 8, S); g.fillRect(0, i, S, 8); } g.globalAlpha = 1; break;
    case "plaid": g.fillStyle = c2; g.globalAlpha = 0.55; for (let i = 0; i < S; i += 32) { g.fillRect(i + 8, 0, 10, S); g.fillRect(0, i + 8, S, 10); } g.globalAlpha = 1; for (let i = 0; i < S; i += 32) { line(i + 26, 0, i + 26, S, light, 1.5); line(0, i + 26, S, i + 26, light, 1.5); } break;
    case "denim": for (let i = -S; i < S * 2; i += 4) line(i, S, i + S, 0, c2, 1.2); for (let i = 0; i < 90; i++) { g.fillStyle = rnd() < 0.5 ? light : dark; g.fillRect(rnd() * S, rnd() * S, 1.5, 1.5); } break;
    case "knit": case "cable": for (let y = 0; y < S; y += 8) for (let x = 0; x < S; x += 8) { line(x, y, x + 4, y + 6, dark, 1.4); line(x + 8, y, x + 4, y + 6, dark, 1.4); } if (p === "cable") for (let x = 8; x < S; x += 24) for (let y = 0; y < S; y += 12) { line(x, y, x + 8, y + 12, light, 2.5); line(x + 8, y, x, y + 12, dark, 2.5); } break;
    case "rib": case "corduroy": for (let x = 0; x < S; x += p === "rib" ? 5 : 4) line(x, 0, x, S, dark, p === "rib" ? 1.6 : 2); break;
    case "floral": for (let k = 0; k < 6; k++) { const x = (k * 23) % S + 6, y = (k * 37) % S + 6; g.fillStyle = c2; for (let a = 0; a < 5; a++) { g.beginPath(); g.arc(x + Math.cos(a * 1.257) * 4, y + Math.sin(a * 1.257) * 4, 3.2, 0, 7); g.fill(); } g.fillStyle = "#f2c94c"; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); } break;
    case "dots": g.fillStyle = c2; for (let y = 4; y < S; y += 16) for (let x = (y / 16) % 2 ? 12 : 4; x < S; x += 16) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } break;
    case "camo": for (let k = 0; k < 9; k++) { g.fillStyle = k % 2 ? c2 : dark; g.beginPath(); g.ellipse((k * 29) % S, (k * 41) % S, 10, 6, k, 0, 7); g.fill(); } break;
    case "heather": case "linen": case "suede": for (let i = 0; i < 260; i++) { g.fillStyle = [c2, dark, light][i % 3]!; g.globalAlpha = p === "suede" ? 0.25 : 0.5; g.fillRect(rnd() * S, rnd() * S, p === "linen" ? 3 : 1.5, 1.2); } g.globalAlpha = 1; if (p === "linen") for (let i = 0; i < S; i += 4) line(0, i, S, i, dark, 0.4); break;
    case "quilted": break; // (drawn as channels by the puffer itself)
    case "sequin": for (let y = 0; y < S; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < S; x += 6) { g.fillStyle = rnd() < 0.35 ? light : c2; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); } break;
    case "leather": { const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, c); gr.addColorStop(0.5, light); gr.addColorStop(1, c); g.globalAlpha = 0.18; g.fillStyle = gr; g.fillRect(0, 0, S, S); g.globalAlpha = 1; break; }
    case "satin": { const gr = g.createLinearGradient(0, 0, S, 0); gr.addColorStop(0, c); gr.addColorStop(0.5, light); gr.addColorStop(1, c); g.globalAlpha = 0.35; g.fillStyle = gr; g.fillRect(0, 0, S, S); g.globalAlpha = 1; break; }
    default: break;
  }
  tiles.set(key, cv);
  return cv;
}

// ---------- a canvas in metres ----------
type Pt = [number, number];
/** Every drawn line's width multiplier (lines need to read at a distance). */
const LW = 1.8;
/** One canvas with its mapping: `a` across (m, 0 = front middle), `y` (or `d`) along (m). */
export class Sheet {
  readonly cv: HTMLCanvasElement; readonly g: CanvasRenderingContext2D;
  constructor(readonly W: number, readonly H: number, readonly kx: number, readonly ky: number, readonly yAt: (y: number) => number, readonly wrap: number) {
    this.cv = document.createElement("canvas"); this.cv.width = W; this.cv.height = H; this.g = this.cv.getContext("2d", { willReadFrequently: true })!;
    this.g.lineJoin = "round"; this.g.lineCap = "round";
  }
  /** Where a limb's outer side seam sits: a quarter turn round from the front. */
  circ4() { return this.wrap / 4; }
  X(a: number) { return this.W / 2 + a * this.kx; }
  Y(y: number) { return this.yAt(y); }
  /** Runs `f` at the front, and again a turn round each way, so anything near the back's seam comes out whole. */
  round(f: () => void) { const g = this.g; for (const k of [0, -1, 1]) { g.save(); g.translate(k * this.wrap * this.kx, 0); f(); g.restore(); } }
  path(pts: Pt[], close = true) { const g = this.g; g.beginPath(); pts.forEach(([a, y], i) => (i ? g.lineTo(this.X(a), this.Y(y)) : g.moveTo(this.X(a), this.Y(y)))); if (close) g.closePath(); }
  /** A smooth path through points (quadratic midpoints). */
  smooth(pts: Pt[], close = false) {
    const g = this.g, P = pts.map(([a, y]) => [this.X(a), this.Y(y)] as const);
    g.beginPath(); g.moveTo(P[0]![0], P[0]![1]);
    for (let i = 1; i < P.length - 1; i++) { const m = [(P[i]![0] + P[i + 1]![0]) / 2, (P[i]![1] + P[i + 1]![1]) / 2]; g.quadraticCurveTo(P[i]![0], P[i]![1], m[0]!, m[1]!); }
    const L = P[P.length - 1]!; g.lineTo(L[0], L[1]); if (close) g.closePath();
  }
  fill(pts: Pt[], style: string | CanvasPattern, stroke?: string, lw = 2) { this.path(pts); this.g.fillStyle = style; this.g.fill(); if (stroke) { this.g.strokeStyle = stroke; this.g.lineWidth = lw * LW; this.g.stroke(); } }
  line(pts: Pt[], col: string, lw = 2, dash?: number[]) { this.path(pts, false); const g = this.g; g.strokeStyle = col; g.lineWidth = lw * LW; g.setLineDash((dash ?? []).map((v) => v * LW)); g.stroke(); g.setLineDash([]); }
  curve(pts: Pt[], col: string, lw = 2, dash?: number[]) { this.smooth(pts); const g = this.g; g.strokeStyle = col; g.lineWidth = lw * LW; g.setLineDash((dash ?? []).map((v) => v * LW)); g.stroke(); g.setLineDash([]); }
  dot(a: number, y: number, r: number, fill: string, stroke?: string) { const g = this.g; g.beginPath(); g.arc(this.X(a), this.Y(y), r * this.kx, 0, 7); g.fillStyle = fill; g.fill(); if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke(); } }
  /** A whole band all the way round between two heights. */
  band(yLo: number, yHi: number, style: string | CanvasPattern) { const g = this.g; g.fillStyle = style; const t = this.Y(yHi), b = this.Y(yLo); g.fillRect(0, Math.min(t, b), this.W, Math.abs(b - t)); }
  /** Clears (makes see-through) a shape. */
  cut(pts: Pt[], smooth = false) { const g = this.g; g.save(); g.globalCompositeOperation = "destination-out"; if (smooth) this.smooth(pts, true); else this.path(pts); g.fillStyle = "#000"; g.fill(); g.restore(); }
  clearBand(yLo: number, yHi: number) { const t = this.Y(yHi), b = this.Y(yLo); this.g.clearRect(0, Math.min(t, b), this.W, Math.abs(b - t)); }
  /** Light shading toward the sides (the drawing's own form shading, under the scene's lighting). */
  sideShade(yLo: number, yHi: number, k = 0.12) {
    const g = this.g, gr = g.createLinearGradient(0, 0, this.W, 0);
    gr.addColorStop(0, `rgba(0,0,0,${k})`); gr.addColorStop(0.25, "rgba(0,0,0,0)"); gr.addColorStop(0.75, "rgba(0,0,0,0)"); gr.addColorStop(1, `rgba(0,0,0,${k})`);
    g.save(); g.globalCompositeOperation = "source-atop"; g.fillStyle = gr; const t = this.Y(yHi), b = this.Y(yLo); g.fillRect(0, Math.min(t, b), this.W, Math.abs(b - t)); g.restore();
  }
}
const torsoSheet = () => { const m = TORSO_MAP, ky = m.H / (m.y1 - m.y0); return new Sheet(m.W, m.H, m.W / m.circ, ky, (y) => (m.y1 - y) * ky, m.circ); };
const sleeveSheet = () => { const m = SLEEVE_MAP, ky = m.H / (m.d1 - m.d0); return new Sheet(m.W, m.H, m.W / m.circ, ky, (d) => (d - m.d0) * ky, m.circ); };
const legSheet = () => { const m = LEG_MAP, ky = m.H / (m.d1 - m.d0); return new Sheet(m.W, m.H, m.W / m.circ, ky, (d) => (d - m.d0) * ky, m.circ); };
const skirtSheet = (len: number, circ: number) => { const m = SKIRT_MAP, ky = m.H / len; return new Sheet(m.W, m.H, m.W / circ, ky, (d) => d * ky, circ); };

/** The piece's cloth as a fill: its pattern at real size (a tile ≈ `tileM` m), or its plain colour. */
function cloth(s: Sheet, p: Piece, tileM = 0.12, color?: string): string | CanvasPattern {
  const c = color ?? p.color;
  if (p.pattern === "solid" || p.pattern === "graphic" || p.pattern === "colorblock" || p.pattern === "quilted" || color) return c;
  const pat = s.g.createPattern(patternTile(p.pattern, c, p.color2 ?? shade(c, -0.25)), "repeat")!;
  const k = (tileM * s.kx) / 64;
  pat.setTransform(new DOMMatrix([k, 0, 0, k * (s.ky / s.kx), 0, 0]));
  return pat;
}

// ---------- what an outfit paints ----------
export type Painted = {
  torso: HTMLCanvasElement; sleeve: HTMLCanvasElement | null; leg: HTMLCanvasElement | null; sock: HTMLCanvasElement | null;
  /** The upper layer's shine (the outermost piece's), and the lower's. */
  roughTop: number; roughLegs: number;
  /** Whether anything is painted on the arms / legs / the seat (so the meshes are made). */
  arms: boolean; legs: boolean; seat: boolean; neck: boolean;
};
const roughOf = (p: Piece | null | undefined) => !p ? 0.85 : p.pattern === "leather" ? 0.35 : p.pattern === "satin" ? 0.3 : p.pattern === "sequin" ? 0.35 : 0.85;

type Worn = { top?: Piece | undefined; outer?: Piece | undefined; bottom?: Piece | undefined; dress?: Piece | undefined; socks?: Piece | undefined; belt?: Piece | undefined; tie?: Piece | undefined };

/** How far down a sleeve goes (m from the shoulder joint), by its kind. */
const sleeveEnd = (p: Piece) => { const s = p.shape.sleeve ?? (p.slot === "dress" ? "none" : "short"); return s === "long" ? 0.505 : s === "short" ? 0.17 : 0; };
/** Kinds tucked into the trousers. */
const tucked = (p: Piece) => p.kind === "dressShirt" || p.kind === "blouse";
/** An outer piece's hem, up the trunk. */
const outerHem = (p: Piece) => p.kind === "suitJacket" || p.shape.neck === "lapel" ? -0.12 : p.shape.crop ? 0.3 : -0.06;
const isOpenOuter = (p: Piece) => !!p.shape.open || p.kind === "cardigan" || p.kind === "jacket" && p.shape.neck === "lapel" || p.kind === "coat" || p.kind === "suitJacket" || /field jacket/i.test(p.name);
/** How far apart an outer piece's two front edges hang at its hem (m round the trunk from the middle; 0 = done up). */
export const outerGap = (p: Piece) => p.kind === "coat" ? 0.05 : p.shape.neck === "lapel" ? 0.03 : isOpenOuter(p) && p.kind !== "cardigan" ? 0.045 : 0;

export function paintOutfit(w: Worn): Painted {
  const T = torsoSheet(), A = sleeveSheet(), L = legSheet();
  let arms = false, legs = false, seat = false, neck = false;
  const bottom = w.dress ? undefined : w.bottom, top = w.dress ?? w.top;
  // 1) Socks; trousers/shorts (legs and seat) — under the top, or over it when it's tucked in; the skirt's waistband.
  const tuck = !!top && !!bottom && tucked(top) && bottom.kind !== "skirt";
  const trousers = () => { if (bottom && bottom.kind !== "skirt") { paintTrousers(T, L, bottom); legs = true; seat = true; } };
  // (Socks are drawn on their own sheet, laid right on the skin: clothes3d puts it on skin-tight shins and feet.)
  let sock: HTMLCanvasElement | null = null;
  if (w.socks) { const K = legSheet(); paintSocks(K, w.socks); sock = K.cv; }
  if (!tuck) trousers();
  if (bottom?.kind === "skirt") paintWaistband(T, bottom);
  // 2) The top (or the dress's bodice) and the tie over it; then a tucked-in top's trousers go over its hem.
  if (top) { const r = paintTop(T, A, top, !!bottom && tucked(top)); arms ||= r.arms; neck ||= r.neck; }
  if (w.tie) { paintTie(T, w.tie, top?.kind === "dressShirt"); neck = true; }
  if (tuck) trousers();
  // 3) A belt on the waistband (an untucked top covers it).
  if (w.belt && bottom && bottom.kind !== "skirt" && (tuck || !top || !!top.shape.crop)) paintBelt(T, w.belt);
  // 4) The outer piece over it all.
  if (w.outer) { const r = paintOuter(T, A, w.outer, top ?? null); arms ||= r.arms; neck ||= r.neck; }
  return { torso: T.cv, sleeve: arms ? A.cv : null, leg: legs ? L.cv : null, sock, roughTop: roughOf(w.outer ?? top), roughLegs: roughOf(bottom), arms, legs, seat, neck };
}

// ---------- lower body ----------
function paintSocks(L: Sheet, p: Piece) {
  const h = p.shape.height === "ankle" ? 0.07 : p.shape.height === "crew" ? 0.17 : p.shape.height === "knee" ? 0.4 : 0.66;
  const top = LEG_MAP.d1 - h, f = cloth(L, p, 0.05);
  L.g.fillStyle = f; L.g.fillRect(0, L.Y(top), L.W, L.H - L.Y(top));
  // Ribbed cuff at the top.
  L.g.fillStyle = shade(p.color, -0.08); L.g.fillRect(0, L.Y(top), L.W, 0.03 * L.ky);
  for (let x = 0; x < L.W; x += 6) L.line([[(x - L.W / 2) / L.kx, top], [(x - L.W / 2) / L.kx, top + 0.03]], shade(p.color, -0.2), 1);
}

/** Trousers and shorts: the seat (on the torso canvas: waistband, fly, pockets) and the legs. */
function paintTrousers(T: Sheet, L: Sheet, p: Piece) {
  const f = cloth(T, p, p.pattern === "denim" ? 0.08 : 0.14), c = p.color, ln = ink(c), stitch = p.pattern === "denim" ? "#d39a3c" : shade(c, -0.25);
  const jeans = p.pattern === "denim", jog = p.shape.fit === "jogger", dress = p.kind === "dressPants" || /tailored|trousers/i.test(p.name);
  const cargo = p.shape.fit === "cargo", leggings = /leggings|bike/i.test(p.name);
  const WT = 0.095, WB = 0.055; // waistband top/bottom
  // The seat: from the waist down past the crotch.
  T.band(TORSO_MAP.y0, WT, f);
  T.sideShade(TORSO_MAP.y0, WT, 0.1);
  if (!leggings) {
    // Waistband (elastic and drawstring for joggers), belt loops.
    T.band(WB, WT, jog ? shade(c, -0.08) : f);
    T.line([[-BACK, WB], [BACK, WB]], ln, 2);
    if (jog) {
      for (let a = -BACK; a < BACK; a += 0.012) T.line([[a, WB + 0.004], [a, WT - 0.004]], shade(c, -0.22), 1);
      for (const s of [-1, 1]) T.curve([[s * 0.012, WB + 0.02], [s * 0.02, WB - 0.03], [s * 0.016, WB - 0.08]], "#f2f2f2", 3);
    } else for (const a of [-0.2, -0.09, 0.09, 0.2, BACK - 0.07, -BACK + 0.07, BACK]) T.round(() => T.fill([[a - 0.007, WT + 0.004], [a + 0.007, WT + 0.004], [a + 0.007, WB - 0.012], [a - 0.007, WB - 0.012]], f, ln, 1.5));
    if (!jog) {
      // The fly: a J of stitching left of the middle, the button (or rivet) on the band.
      T.curve([[0.0, WB], [0.028, WB - 0.005], [0.03, -0.0], [0.012, -0.025], [0, -0.03]], stitch, jeans ? 2.5 : 1.6, jeans ? [5, 4] : undefined);
      T.line([[0, WB], [0, TORSO_MAP.y0]], ln, 2);
      T.dot(0, (WB + WT) / 2, 0.009, jeans ? "#b9b2a0" : shade(c, -0.35), ln);
      // Front pockets: a curve (jeans) or a slant (chinos/dress) down each hip.
      for (const s of [-1, 1]) {
        if (jeans) { T.curve([[s * 0.06, WB], [s * 0.075, 0.015], [s * 0.13, 0.0], [s * 0.15, -0.005]], ln, 2); T.curve([[s * 0.063, WB], [s * 0.078, 0.02], [s * 0.13, 0.006]], stitch, 1.6, [4, 3]); T.dot(s * 0.14, WB - 0.006, 0.005, "#c8a050"); }
        else T.line([[s * 0.11, WB], [s * 0.16, -0.03]], ln, 2);
      }
      // Back pockets: patch pockets on jeans (stitched), welts on dress trousers.
      T.round(() => {
        for (const s of [-1, 1]) {
          const a = BACK - s * 0.085;
          if (jeans || cargo || !dress) { const pts: Pt[] = [[a - 0.045, 0.03], [a + 0.045, 0.03], [a + 0.04, -0.04], [a, -0.055], [a - 0.04, -0.04]]; T.fill(pts, f, ln, 2); if (jeans) { T.line([[a - 0.04, 0.022], [a + 0.04, 0.022]], stitch, 1.5, [4, 3]); T.curve([[a - 0.03, -0.0], [a, -0.02], [a + 0.03, -0.0]], stitch, 1.5, [4, 3]); } }
          else { T.line([[a - 0.04, 0.015], [a + 0.04, 0.015]], ln, 3); T.dot(a, 0.005, 0.005, shade(c, -0.3)); }
        }
        // Back yoke on jeans, centre seam.
        if (jeans) T.curve([[BACK - 0.15, WB - 0.01], [BACK, 0.035], [BACK + 0.15, WB - 0.01]], ln, 1.5);
        T.line([[BACK, WB], [BACK, TORSO_MAP.y0]], ln, 1.5);
      });
    }
  }
  // The legs.
  const len = p.kind === "shorts" ? (p.shape.length === "mini" ? 0.13 : cargo ? 0.37 : 0.26) : LEG_MAP.d1 - 0.04;
  const lf = cloth(L, p, jeans ? 0.08 : 0.14);
  L.g.fillStyle = lf; L.g.fillRect(0, 0, L.W, L.Y(len));
  const lc = ink(c);
  // Side seams (outer at +, inner at −), the front crease on dress trousers.
  const outer = L.circ4(), inner = -outer;
  L.line([[outer, LEG_MAP.d0], [outer, len]], lc, 1.6);
  L.line([[inner, LEG_MAP.d0], [inner, len]], lc, 1.3);
  if (jeans) L.line([[outer - 0.01, LEG_MAP.d0], [outer - 0.01, len]], stitch, 1.5, [5, 4]);
  if (dress || p.kind === "dressPants") L.line([[0, 0.02], [0, len]], shade(c, -0.18), 1.5);
  if (cargo) {
    // A bellows pocket with a buttoned flap on the outside of each thigh.
    const y0 = 0.17, y1 = 0.3;
    L.fill([[outer - 0.06, y0], [outer + 0.06, y0], [outer + 0.06, y1], [outer - 0.06, y1]], lf, lc, 2);
    L.fill([[outer - 0.065, y0 - 0.012], [outer + 0.065, y0 - 0.012], [outer + 0.065, y0 + 0.03], [outer - 0.065, y0 + 0.03]], shade(c, -0.06), lc, 2);
    L.dot(outer, y0 + 0.018, 0.006, shade(c, -0.4));
  }
  // Hem: a folded cuff on shorts, a rib on joggers, plain on the rest.
  if (jog) { L.g.fillStyle = shade(c, -0.1); L.g.fillRect(0, L.Y(len - 0.06), L.W, 0.06 * L.ky); for (let x = 0; x < L.W; x += 5) L.line([[(x - L.W / 2) / L.kx, len - 0.06], [(x - L.W / 2) / L.kx, len]], shade(c, -0.25), 1); }
  else if (p.kind === "shorts" && !/gym|running|bike|swim|sweat/i.test(p.name)) { L.g.fillStyle = shade(c, -0.05); L.g.fillRect(0, L.Y(len - 0.035), L.W, 0.035 * L.ky); L.line([[-1, len - 0.035], [1, len - 0.035]], lc, 1.5); }
  L.line([[-1, len - 0.002], [1, len - 0.002]], lc, 1.5);
  if (/gym|running/i.test(p.name)) for (const s of [outer]) L.line([[s, 0.0], [s, len]], p.color2 ?? "#f4f4f2", 5);
}

function paintWaistband(T: Sheet, p: Piece) {
  const f = cloth(T, p, 0.12);
  T.band(0.02, 0.095, f);
  T.line([[-BACK, 0.095], [BACK, 0.095]], ink(p.color), 2);
  T.line([[-BACK, 0.055], [BACK, 0.055]], ink(p.color), 1.5);
  if (p.pattern === "denim") { T.dot(0, 0.075, 0.009, "#b9b2a0", ink(p.color)); T.line([[0, 0.055], [0, 0.02]], ink(p.color), 1.5); }
  // (A zip at the back of a pencil or satin skirt.)
  if (p.shape.fit === "pencil" || p.pattern === "satin") T.round(() => T.line([[BACK, 0.095], [BACK, 0.02]], shade(p.color, -0.3), 1.5));
}

function paintBelt(T: Sheet, p: Piece) {
  const chain = /chain/i.test(p.name), c = p.color, y0 = 0.058, y1 = 0.088;
  if (chain) { for (let a = -BACK; a < BACK; a += 0.022) { T.g.beginPath(); T.g.ellipse(T.X(a), T.Y(0.073), 0.011 * T.kx, 0.007 * T.ky, 0, 0, 7); T.g.strokeStyle = c; T.g.lineWidth = 3; T.g.stroke(); } return; }
  T.band(y0, y1, cloth(T, p, 0.06));
  T.line([[-BACK, y0 + 0.003], [BACK, y0 + 0.003]], shade(c, -0.35), 1, [3, 3]);
  T.line([[-BACK, y1 - 0.003], [BACK, y1 - 0.003]], shade(c, -0.35), 1, [3, 3]);
  // The buckle: a metal frame with its prong, the strap's end through the keeper.
  const metal = p.color2 ?? "#c9ccd2";
  T.fill([[-0.026, y1 + 0.006], [0.026, y1 + 0.006], [0.026, y0 - 0.006], [-0.026, y0 - 0.006]], metal, shade(metal, -0.45), 2);
  T.fill([[-0.018, y1 - 0.002], [0.018, y1 - 0.002], [0.018, y0 + 0.002], [-0.018, y0 + 0.002]], c);
  T.line([[-0.02, (y0 + y1) / 2], [0.012, (y0 + y1) / 2]], metal, 2.5);
  T.fill([[0.045, y1 + 0.002], [0.053, y1 + 0.002], [0.053, y0 - 0.002], [0.045, y0 - 0.002]], shade(c, -0.15), shade(c, -0.4), 1);
}

// ---------- the top ----------
const NECK_F = 0.6, NECK_B = 0.615; // where a plain neckline sits, front and back (real y on the shell)
/** A shirt collar: the band round the neck (on the neck strip) and its two points over the top of the chest. */
function shirtCollar(T: Sheet, c: string | CanvasPattern, edge: string, spread = 0.055) {
  // Band: round the neck, nearly meeting in front; its turned-down top edge.
  const b0 = neckStripY(0.58), b1 = neckStripY(0.628);
  T.round(() => T.fill([[-BACK, b0], [-0.012, b0], [-0.012, b1], [-BACK, b1]], c));
  T.round(() => T.fill([[0.012, b0], [BACK, b0], [BACK, b1], [0.012, b1]], c));
  T.line([[-BACK, b1], [-0.012, b1]], edge, 2); T.line([[0.012, b1], [BACK, b1]], edge, 2);
  T.line([[-BACK, b0 + 0.012], [-0.012, b0 + 0.012]], edge, 1.2); T.line([[0.012, b0 + 0.012], [BACK, b0 + 0.012]], edge, 1.2);
  T.line([[-0.012, b0], [-0.012, b1]], edge, 1.5); T.line([[0.012, b0], [0.012, b1]], edge, 1.5);
  // The fall lying over the shoulders and back of the neck on the shell's top.
  // (Only round the back and sides: in front the points take over.)
  T.round(() => T.fill([[0.07, 0.645], [2 * BACK - 0.07, 0.645], [2 * BACK - 0.07, 0.605], [0.07, 0.605]], c));
  T.round(() => T.line([[0.075, 0.605], [2 * BACK - 0.075, 0.605]], edge, 1.8));
  // The points: from the neck in front, down and out over the chest.
  for (const s of [-1, 1]) {
    const pts: Pt[] = [[s * 0.008, 0.645], [s * (0.045 + spread * 0.6), 0.645], [s * (0.04 + spread), 0.6], [s * (0.03 + spread * 0.5), 0.525], [s * 0.006, 0.6]];
    T.fill(pts, c, edge, 2);
  }
}
function placketButtons(T: Sheet, c: string, from: number, to: number, n: number, edge: string, offset = 0) {
  T.line([[offset - 0.014, from], [offset - 0.014, to]], edge, 1.5);
  T.line([[offset + 0.014, from], [offset + 0.014, to]], shade(c, -0.12), 1.2);
  for (let i = 0; i < n; i++) T.dot(offset, from - ((from - to) * (i + 0.4)) / n, 0.0065, shade(c, -0.08), edge);
}

function paintTop(T: Sheet, A: Sheet, p: Piece, tuck: boolean): { arms: boolean; neck: boolean } {
  const c = p.color, f = cloth(T, p, p.pattern === "stripes" ? 0.09 : 0.12), edge = ink(c), isDress = p.slot === "dress";
  let neck = false;
  const hem = isDress ? 0.0 : tuck ? 0.04 : p.shape.crop ? 0.3 : -0.02;
  // The body of it, all round, from the hem to the top of the shoulders.
  T.band(hem, 0.645, f);
  if (p.pattern === "colorblock") T.band(hem, 0.2, p.color2 ?? shade(c, -0.3));
  T.sideShade(hem, 0.645);
  T.line([[-BACK, hem + 0.002], [BACK, hem + 0.002]], edge, 1.5);
  // Ribbed hem on knits and sweatshirts.
  if (p.kind === "sweater" && !p.shape.crop) { T.band(hem, hem + 0.05, shade(c, -0.06)); for (let a = -BACK; a < BACK; a += 0.01) T.line([[a, hem], [a, hem + 0.05]], shade(c, -0.2), 1); }
  // Shoulder seams.
  for (const s of [-1, 1]) T.line([[s * 0.13, 0.63], [s * 0.3, 0.6]], shade(c, -0.15), 1.2);
  // Necklines.
  const nk = p.shape.neck ?? "crew";
  // (The opening is cut only down the chest's front, up to where the cloth turns in over the shoulders: above that
  // the band round the base of the neck stays, so the shoulders are never holed.)
  if (nk === "v") { T.cut([[-0.056, 0.66], [0.056, 0.66], [0, 0.46]]); T.line([[-0.052, 0.645], [0, 0.46], [0.052, 0.645]], edge, 3); }
  else if (nk === "scoop") { T.cut([[-0.075, 0.605], [-0.07, 0.56], [-0.045, 0.51], [0, 0.495], [0.045, 0.51], [0.07, 0.56], [0.075, 0.605]], true); T.curve([[-0.075, 0.603], [-0.07, 0.56], [-0.045, 0.513], [0, 0.498], [0.045, 0.513], [0.07, 0.56], [0.075, 0.603]], edge, 3); T.line([[-0.075, 0.603], [0.075, 0.603]], edge, 2); }
  else if (nk === "halter") {
    // Bare shoulders and back: only the front panel up to a band round the neck.
    T.cut([[-BACK - 0.01, 0.66], [-0.07, 0.66], [-0.06, 0.55], [-0.16, 0.42], [-0.26, 0.38], [-BACK - 0.01, 0.38]]);
    T.cut([[BACK + 0.01, 0.66], [0.07, 0.66], [0.06, 0.55], [0.16, 0.42], [0.26, 0.38], [BACK + 0.01, 0.38]]);
    T.round(() => T.fill([[-BACK, neckStripY(0.6)], [BACK, neckStripY(0.6)], [BACK, neckStripY(0.635)], [-BACK, neckStripY(0.635)]], f)); neck = true;
  } else if (nk === "turtle") {
    T.round(() => T.fill([[-BACK, NECK_STRIP.y0], [BACK, NECK_STRIP.y0], [BACK, NECK_STRIP.y1], [-BACK, NECK_STRIP.y1]], f));
    for (let a = -BACK; a < BACK; a += 0.01) T.line([[a, NECK_STRIP.y0], [a, NECK_STRIP.y1]], shade(c, -0.22), 1.2);
    T.line([[-BACK, neckStripY(0.62)], [BACK, neckStripY(0.62)]], shade(c, -0.3), 1.5);
    neck = true;
  } else if (nk === "zip") {
    // A quarter-zip: a stand collar and the zip down the chest.
    T.round(() => T.fill([[-BACK, NECK_STRIP.y0], [BACK, NECK_STRIP.y0], [BACK, neckStripY(0.645)], [-BACK, neckStripY(0.645)]], f));
    T.line([[-BACK, neckStripY(0.645)], [BACK, neckStripY(0.645)]], edge, 2);
    zipper(T, 0, neckStripY(0.645), 0.47, "#3a3d42"); T.line([[0, 0.645], [0, 0.47]], "#3a3d42", 3);
    T.fill([[-0.006, 0.47], [0.006, 0.47], [0.005, 0.44], [-0.005, 0.44]], "#c9ccd2", "#555", 1);
    neck = true;
  } else if (nk === "crew") T.line([[-BACK, 0.643], [BACK, 0.643]], shade(c, -0.18), 3);
  // Kinds' own details.
  if (p.kind === "dressShirt" || (p.kind === "blouse" && nk === "collar") || (isDress && nk === "collar")) {
    shirtCollar(T, f, edge);
    placketButtons(T, typeof f === "string" ? f : c, 0.6, hem + 0.02, isDress ? 4 : 6, edge);
    // The yoke across the back, a breast pocket on the oxford.
    T.round(() => T.curve([[BACK - 0.22, 0.52], [BACK, 0.53], [BACK + 0.22, 0.52]], shade(c, -0.15), 1.4));
    if (/Oxford|Chambray|Linen/.test(p.name)) T.fill([[0.06, 0.45], [0.12, 0.45], [0.12, 0.38], [0.09, 0.37], [0.06, 0.38]], f, edge, 1.5);
    neck = true;
  } else if (p.kind === "polo") {
    // A flat knit collar and a two-button placket.
    const col = p.color2 ?? c;
    T.round(() => T.fill([[-BACK, NECK_STRIP.y0], [BACK, NECK_STRIP.y0], [BACK, neckStripY(0.615)], [-BACK, neckStripY(0.615)]], col));
    T.round(() => T.fill([[-BACK, 0.645], [BACK, 0.645], [BACK, 0.6], [-BACK, 0.6]], col));
    for (const s of [-1, 1]) T.fill([[s * 0.006, 0.645], [s * 0.07, 0.645], [s * 0.085, 0.585], [s * 0.04, 0.535], [s * 0.006, 0.605]], col, edge, 2);
    T.line([[-BACK, 0.6], [BACK, 0.6]], edge, 1.5);
    T.fill([[-0.014, 0.6], [0.014, 0.6], [0.014, 0.47], [-0.014, 0.47]], f, edge, 1.5);
    T.dot(0, 0.56, 0.006, shade(c, 0.4), edge); T.dot(0, 0.505, 0.006, shade(c, 0.4), edge);
    neck = true;
  }
  if (/pocket tee/i.test(p.name)) T.fill([[0.06, 0.45], [0.12, 0.45], [0.12, 0.37], [0.06, 0.37]], f, edge, 1.5);
  if (p.shape.print) paintPrint(T, p);
  if (/wrap/i.test(p.name)) { T.curve([[-0.075, 0.645], [-0.02, 0.5], [0.08, 0.33], [0.14, 0.1]], edge, 2.5); T.fill([[0.12, 0.1], [0.2, 0.1], [0.19, 0.06], [0.13, 0.06]], f, edge, 1.5); }
  if (isDress) { T.line([[-0.1, 0.06], [-0.11, 0.3]], shade(c, -0.12), 1.2); T.line([[0.1, 0.06], [0.11, 0.3]], shade(c, -0.12), 1.2); }
  // Sleeveless: the armholes (the shoulders bare round each side).
  const sl = sleeveEnd(p);
  if (sl === 0 && nk !== "halter") for (const s of [-1, 1]) {
    T.cut([[s * 0.16, 0.66], [s * 0.17, 0.5], [s * 0.24, 0.4], [s * 0.3, 0.4], [s * 0.36, 0.5], [s * 0.37, 0.66]], true);
    T.curve([[s * 0.16, 0.645], [s * 0.17, 0.5], [s * 0.24, 0.405], [s * 0.3, 0.405], [s * 0.36, 0.5], [s * 0.37, 0.645]], edge, 2);
  }
  // The sleeves.
  if (sl > 0) paintSleeve(A, p, sl, p.kind === "dressShirt" || (p.kind === "blouse" && nk === "collar") ? "shirtCuff" : p.kind === "sweater" ? "rib" : "hem");
  return { arms: sl > 0, neck };
}

function paintPrint(T: Sheet, p: Piece) {
  const g = T.g, c2 = p.color2 ?? "#ffffff", x = T.X(0), y = T.Y(0.33), s = 0.15 * T.kx;
  g.save(); g.fillStyle = c2; g.strokeStyle = c2;
  if (p.shape.print === "sun") { g.beginPath(); g.arc(x, y - s * 0.1, s * 0.28, 0, 7); g.fill(); for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.lineWidth = 4; g.beginPath(); g.moveTo(x + Math.cos(a) * s * 0.34, y - s * 0.1 + Math.sin(a) * s * 0.34); g.lineTo(x + Math.cos(a) * s * 0.46, y - s * 0.1 + Math.sin(a) * s * 0.46); g.stroke(); } for (let i = 0; i < 3; i++) g.fillRect(x - s * 0.5, y + s * (0.3 + i * 0.1), s, s * 0.05); }
  else if (p.shape.print === "city") { g.fillRect(x - s * 0.5, y + s * 0.15, s, s * 0.12); [[-0.48, 0.3], [-0.3, 0.5], [-0.12, 0.25], [0.04, 0.6], [0.24, 0.35], [0.38, 0.45]].forEach(([a, h]) => g.fillRect(x + a! * s, y + s * 0.15 - h! * s, s * 0.14, h! * s)); g.fillStyle = shade(p.color, -0.2); for (let i = 0; i < 18; i++) g.fillRect(x + (-0.44 + (i % 6) * 0.16) * s, y + s * (0.05 - Math.floor(i / 6) * 0.1), s * 0.03, s * 0.04); }
  else if (p.shape.print === "butterfly") { for (const d of [-1, 1]) { g.beginPath(); g.ellipse(x + d * s * 0.2, y - s * 0.08, s * 0.2, s * 0.24, d * -0.5, 0, 7); g.fill(); g.beginPath(); g.ellipse(x + d * s * 0.15, y + s * 0.18, s * 0.13, s * 0.15, d * 0.4, 0, 7); g.fill(); } g.fillStyle = shade(c2, -0.5); g.fillRect(x - 2, y - s * 0.25, 4, s * 0.55); }
  else { g.font = `bold ${Math.round(s * 0.55)}px Arial`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(p.shape.print ?? "", x, y); }
  g.restore();
}

/** A sleeve on the sleeve canvas: from the shoulder down to `end`, its cuff. */
/** Where the sleeves end down the arm (from the shoulder) and in what colour — the outer piece's if one is worn
 * (it's drawn over the top's), else the top's; null when the arms are bare. */
export function sleeveEndOf(top: Piece | null | undefined, outer: Piece | null | undefined): { end: number; color: string } | null {
  if (outer) {
    const suit = outer.kind === "suitJacket" || outer.kind === "jacket" && /blazer/i.test(outer.name);
    return { end: Math.max(suit ? 0.47 : 0.505, top ? sleeveEnd(top) : 0), color: /varsity/i.test(outer.name) ? outer.color2 ?? outer.color : outer.color };
  }
  const e = top ? sleeveEnd(top) : 0;
  return e > 0 && top ? { end: e, color: top.color } : null;
}
function paintSleeve(A: Sheet, p: Piece, end: number, cuffKind: "shirtCuff" | "rib" | "hem" | "jacket" | "none", color?: string) {
  const c = color ?? p.color, f = cloth(A, p, p.pattern === "stripes" ? 0.09 : 0.12, color), edge = ink(c);
  A.g.fillStyle = f; A.g.fillRect(0, 0, A.W, A.Y(end));
  // The seam down the back of the arm, a crease at the elbow.
  A.line([[-A.wrap / 2 + 0.005, SLEEVE_MAP.d0], [-A.wrap / 2 + 0.005, end]], shade(c, -0.15), 1.2);
  if (end > 0.35) { A.curve([[-0.06, ARM_SEG - 0.01], [0, ARM_SEG + 0.012], [0.06, ARM_SEG - 0.01]], shade(c, -0.12), 1.2); A.curve([[-0.04, ARM_SEG + 0.03], [0, ARM_SEG + 0.04], [0.04, ARM_SEG + 0.03]], shade(c, -0.1), 1); }
  if (cuffKind === "shirtCuff") {
    const cf = end - 0.06;
    A.line([[-1, cf], [1, cf]], edge, 1.8);
    A.dot(A.wrap * 0.3, cf + 0.03, 0.006, shade(c, -0.08), edge);
    A.line([[A.wrap * 0.38, cf - 0.05], [A.wrap * 0.38, cf]], edge, 1.2);
  } else if (cuffKind === "rib") {
    const cf = end - 0.05; A.g.fillStyle = shade(c, -0.06); A.g.fillRect(0, A.Y(cf), A.W, 0.05 * A.ky);
    for (let x = 0; x < A.W; x += 5) A.line([[(x - A.W / 2) / A.kx, cf], [(x - A.W / 2) / A.kx, end]], shade(c, -0.22), 1);
  } else if (cuffKind === "hem") A.line([[-1, end - 0.015], [1, end - 0.015]], shade(c, -0.15), 1.3);
  A.line([[-1, end - 0.002], [1, end - 0.002]], edge, 1.8);
}

// ---------- the tie ----------
/** The tie's band round the neck (real heights, bottom and top) when there's no dress-shirt collar over it; the
 * knot's top is level with its top. */
export const TIE_BAND = [0.598, 0.624] as const;
function paintTie(T: Sheet, p: Piece, underCollar: boolean) {
  const c = p.color, f = cloth(T, p, 0.07), edge = shade(c, -0.4), hi = shade(c, 0.25);
  // (Off a dress shirt, its band round the neck is its own skin-tight ring: clothes3d tieBand.)
  void underCollar;
  // The knot (a good size, so it shows): on the neck band's front (the strip) and just below it on the shell,
  // between the collar's points.
  const k0 = neckStripY(TIE_BAND[1]), k1 = neckStripY(0.58);
  T.fill([[-0.032, k0], [0.032, k0], [0.022, k1], [-0.022, k1]], f, edge, 2);
  T.fill([[-0.027, 0.645], [0.027, 0.645], [0.017, 0.592], [-0.017, 0.592]], f, edge, 2);
  T.line([[-0.011, 0.64], [0.005, 0.6]], hi, 2);
  T.line([[-0.04, k0], [0.04, k0]], edge, 1.5);
  // The blade: widening down the shirt front to its point at the waist.
  // (Its point stops just above the trousers' waistband.)
  const blade: Pt[] = [[-0.016, 0.594], [0.016, 0.594], [0.042, 0.15], [0, 0.1], [-0.042, 0.15]];
  T.fill(blade, f, edge, 2);
  // A soft fold down the middle and a dimple under the knot.
  T.line([[0, 0.585], [0, 0.125]], shade(c, -0.12), 1.4);
  T.line([[-0.004, 0.592], [0.004, 0.592]], edge, 2);
  T.line([[-0.03, 0.2], [-0.012, 0.52]], hi, 1.5);
}

// ---------- outerwear ----------
function zipper(T: Sheet, a: number, yTop: number, yBot: number, col = "#2b2d31") {
  T.line([[a, yTop], [a, yBot]], col, 4);
  for (let y = yBot; y < yTop; y += 0.008) T.line([[a - 0.004, y], [a + 0.004, y]], shade(col, 0.4), 1.2);
}

/** An outer piece's front opening on the trunk's drawing (a closed outline in its `a`/`y` metres), or null when done
 * up: a V to the button for lapelled ones, a narrow V for cardigans, a straight gap for open zips, a wide V then a
 * gap on long coats. */
export function outerOpening(p: Piece): Pt[] | null {
  const hem = outerHem(p), lapel = p.shape.neck === "lapel", suit = p.kind === "suitJacket" || p.kind === "jacket" && /blazer/i.test(p.name);
  const coat = p.kind === "coat", knit = p.kind === "cardigan", open = isOpenOuter(p);
  const tailOn = p.shape.length === "thigh" || p.shape.length === "knee", low = tailOn ? TORSO_MAP.y0 : hem;
  const btnY = coat ? 0.24 : suit ? 0.2 : 0.22;
  if (coat && lapel && /trench|overcoat|wool coat/i.test(p.name)) return [[-0.05, 0.67], [0.05, 0.67], [0.05, 0.36], [0.05, low - 0.01], [-0.05, low - 0.01], [-0.05, 0.36]];
  // (Below the button the fronts nearly meet, parting a little toward the hem.)
  // (Narrow at the top, so the cloth runs right up to the neck between the collar and the lapels.)
  if (lapel) return [[-0.048, 0.67], [0.048, 0.67], [0.004, btnY], [0.012, btnY - 0.12], [0.03, hem - 0.01], [-0.03, hem - 0.01], [-0.012, btnY - 0.12], [-0.004, btnY]];
  if (knit) return [[-0.05, 0.67], [0.05, 0.67], [0.006, 0.28], [0.006, hem - 0.01], [-0.006, hem - 0.01], [-0.006, 0.28]];
  if (open) return [[-0.04, 0.67], [0.04, 0.67], [0.045, low - 0.01], [-0.045, low - 0.01]];
  return null;
}
/** How far an outer piece's opening reaches from the front's middle at height y (m round the trunk; 0 = closed). */
export function openingHalf(p: Piece, y: number) {
  const o = outerOpening(p);
  if (!o) return 0;
  const edge = o.filter(([a]) => a > 0).sort((u, v) => v[1] - u[1]);
  for (let i = 0; i < edge.length - 1; i++) { const [a0, y0] = edge[i]!, [a1, y1] = edge[i + 1]!; if (y <= y0 && y >= y1) return a0 + (a1 - a0) * ((y0 - y) / Math.max(1e-6, y0 - y1)); }
  return 0;
}

function paintOuter(Under: Sheet, A: Sheet, p: Piece, under: Piece | null): { arms: boolean; neck: boolean } {
  // (Drawn on a sheet of its own and laid over what's under it, so its front opening can be cut clean at the end —
  // through every band, hem and collar drawn across it — without cutting what's worn underneath.)
  const T = torsoSheet();
  const done = (opening: Pt[] | null) => { if (opening) T.cut(opening); Under.g.drawImage(T.cv, 0, 0); };
  const c = p.color, f = cloth(T, p, 0.12), edge = ink(c, 0.45), hem = outerHem(p), lapel = p.shape.neck === "lapel";
  const open = isOpenOuter(p), suit = p.kind === "suitJacket" || p.kind === "jacket" && /blazer/i.test(p.name);
  const coat = p.kind === "coat", knit = p.kind === "cardigan";
  let neck = false;
  // Front edges and the opening (what's under shows inside it): a V to the button for lapelled ones, a narrow V for
  // cardigans, a straight gap for an open zip hoodie.
  // (A long coat's trunk is painted on down past its hem, under where its tail starts, so the two meet with no gap.)
  const tailOn = p.shape.length === "thigh" || p.shape.length === "knee", low = tailOn ? TORSO_MAP.y0 : hem;
  const bodyPath = (): Pt[] => [[-BACK - 0.02, low], [BACK + 0.02, low], [BACK + 0.02, 0.645], [-BACK - 0.02, 0.645]];
  T.g.save();
  // Clip away the opening so the layer under it shows.
  const opening = outerOpening(p), btnY = coat ? 0.24 : suit ? 0.2 : 0.22;
  T.path(bodyPath());
  if (opening) { T.g.moveTo(T.X(opening[0]![0]), T.Y(opening[0]![1])); for (const [a, y] of opening.slice(1)) T.g.lineTo(T.X(a), T.Y(y)); T.g.closePath(); }
  T.g.fillStyle = f; T.g.fill("evenodd");
  T.g.restore();
  // Puffer channels; colour blocks.
  if (p.pattern === "quilted") for (let y = hem + 0.06; y < 0.64; y += 0.075) { T.line([[-BACK, y], [BACK, y]], shade(c, -0.3), 2); T.g.save(); const gr = T.g.createLinearGradient(0, T.Y(y + 0.075), 0, T.Y(y)); gr.addColorStop(0, "rgba(255,255,255,0.0)"); gr.addColorStop(0.5, "rgba(255,255,255,0.18)"); gr.addColorStop(1, "rgba(0,0,0,0.12)"); T.g.fillStyle = gr; T.g.globalCompositeOperation = "source-atop"; T.g.fillRect(0, T.Y(Math.min(0.645, y + 0.075)), T.W, 0.075 * T.ky); T.g.restore(); }
  if (p.pattern === "colorblock" && p.kind === "hoodie") { T.g.save(); T.g.globalCompositeOperation = "source-atop"; T.g.fillStyle = p.color2 ?? shade(c, -0.3); T.g.fillRect(0, T.Y(0.2), T.W, T.Y(hem) - T.Y(0.2)); T.g.restore(); }
  if (p.pattern === "colorblock" && p.kind === "jacket" && /windbreaker/i.test(p.name)) { T.g.save(); T.g.globalCompositeOperation = "source-atop"; T.g.fillStyle = p.color2 ?? "#f4f4f2"; T.g.fillRect(0, T.Y(0.42), T.W, 0.1 * T.ky); T.g.restore(); }
  T.sideShade(low, 0.645, 0.14);
  // Hem line, back seam, shoulder seams.
  const tail = p.shape.length === "thigh" || p.shape.length === "knee";
  if (!tail) T.line([[-BACK, hem + 0.003], [BACK, hem + 0.003]], edge, 2);
  T.round(() => T.line([[BACK, 0.62], [BACK, hem]], shade(c, -0.2), 1.2));
  for (const s of [-1, 1]) T.line([[s * 0.13, 0.63], [s * 0.3, 0.6]], shade(c, -0.2), 1.4);

  if (lapel) {
    // Lapels: from the back of the neck round to the front, down the roll line to the button, notched at the chest.
    const lc = p.pattern === "satin" || suit ? shade(c, -0.12) : shade(c, -0.06);
    const yN = coat ? 0.44 : 0.45;
    for (const s of [-1, 1]) {
      const lap: Pt[] = [[s * 0.075, 0.645], [s * 0.1, 0.645], [s * 0.12, 0.54], [s * 0.112, yN + 0.035], [s * 0.15, yN + 0.02], [s * 0.13, yN - 0.06], [s * 0.04, btnY + 0.03], [s * 0.006, btnY]];
      T.fill(lap, lc, edge, 2.2);
      // The notch between the collar and the lapel.
      T.line([[s * 0.112, yN + 0.035], [s * 0.125, yN + 0.02]], edge, 2);
      // Stitching along the lapel's edge.
      T.line([[s * 0.142, yN + 0.015], [s * 0.124, yN - 0.055], [s * 0.04, btnY + 0.04]], shade(lc, 0.12), 1, [3, 3]);
    }
    // The collar round the back of the neck (on the neck band).
    T.round(() => T.fill([[0.075, NECK_STRIP.y0], [2 * BACK - 0.075, NECK_STRIP.y0], [2 * BACK - 0.075, neckStripY(0.635)], [0.075, neckStripY(0.635)]], lc));
    T.line([[0.075, neckStripY(0.635)], [2 * BACK - 0.075, neckStripY(0.635)]], edge, 2);
    T.line([[-2 * BACK + 0.075, neckStripY(0.635)], [-0.075, neckStripY(0.635)]], edge, 2);
    T.round(() => T.fill([[-2 * BACK + 0.075, NECK_STRIP.y0], [-0.075, NECK_STRIP.y0], [-0.075, neckStripY(0.635)], [-2 * BACK + 0.075, neckStripY(0.635)]], lc));
    T.round(() => T.fill([[0.1, 0.645], [2 * BACK - 0.1, 0.645], [2 * BACK - 0.1, 0.61], [0.1, 0.61]], lc));
    T.round(() => T.fill([[-2 * BACK + 0.1, 0.645], [-0.1, 0.645], [-0.1, 0.61], [-2 * BACK + 0.1, 0.61]], lc));
    T.line([[0.1, 0.61], [BACK, 0.61]], edge, 1.5); T.line([[-BACK, 0.61], [-0.1, 0.61]], edge, 1.5);
    neck = true;
    // The front edges below the button, curving away (a cutaway), and the button(s).
    for (const s of [-1, 1]) T.curve([[s * 0.004, btnY], [s * 0.012, btnY - 0.12], [s * 0.03, hem]], edge, 2.2);
    if (coat && /trench|overcoat|wool coat/i.test(p.name)) {
      // Double-breasted: two rows of buttons.
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) T.dot(s * 0.06, 0.34 - i * 0.12, 0.011, shade(c, -0.45), shade(c, -0.6));
    } else T.dot(0.014, btnY, 0.011, shade(c, -0.45), shade(c, -0.65));
    // Pockets: flaps at the hips, the welt on the left of the chest.
    if (suit || coat || /leather|biker/i.test(p.name)) {
      for (const s of [-1, 1]) {
        if (/leather|biker/i.test(p.name)) { zipper(T, s * 0.12, 0.2, 0.1, "#9aa0a8"); continue; }
        const a = s * 0.135, y = coat ? 0.05 : 0.03;
        T.fill([[a - 0.06, y + 0.035], [a + 0.06, y + 0.035], [a + 0.06, y], [a - 0.06, y]], f, edge, 2);
        T.line([[a - 0.06, y + 0.035], [a + 0.06, y + 0.035]], shade(c, -0.5), 2.5);
      }
      if (!/leather|biker/i.test(p.name)) { T.fill([[0.08, 0.385], [0.15, 0.395], [0.15, 0.38], [0.08, 0.37]], shade(c, -0.08), edge, 1.8); }
    }
    // The vent at the back.
    if (suit || coat) T.round(() => T.line([[BACK, 0.02], [BACK, hem]], shade(c, -0.45), 2));
    if (coat && /trench/i.test(p.name)) {
      // The belt at the waist with its buckle, epaulettes.
      T.band(0.07, 0.11, shade(c, -0.05)); T.line([[-BACK, 0.07], [BACK, 0.07]], edge, 1.5); T.line([[-BACK, 0.11], [BACK, 0.11]], edge, 1.5);
      T.fill([[-0.03, 0.115], [0.03, 0.115], [0.03, 0.065], [-0.03, 0.065]], shade(c, -0.25), edge, 2);
      for (const s of [-1, 1]) { T.fill([[s * 0.17, 0.635], [s * 0.26, 0.61], [s * 0.26, 0.595], [s * 0.17, 0.62]], shade(c, -0.05), edge, 1.5); T.dot(s * 0.18, 0.622, 0.006, shade(c, -0.4)); }
    }
  } else if (knit) {
    // Cardigan: buttons down the right edge, ribbed bands along both edges and the hem.
    for (const s of [-1, 1]) T.line([[s * 0.075, 0.645], [s * 0.006, 0.28], [s * 0.006, hem]], shade(c, -0.25), 6);
    for (let i = 0; i < 5; i++) T.dot(-0.012, 0.27 - i * 0.07, 0.008, shade(c, -0.4));
    T.band(hem, hem + 0.045, shade(c, -0.08));
  } else if (p.kind === "hoodie") {
    // (The hood is a shape of its own, lying on the back: clothes3d hoodDown.) Drawstrings, the kangaroo pocket, rib hem.
    const ph = p.shape.crop ? 0.32 : 0.05;
    if (!p.shape.open) {
      T.fill([[-0.12, ph + 0.17], [0.12, ph + 0.17], [0.15, ph], [-0.15, ph]], f, edge, 2);
      for (const s of [-1, 1]) T.line([[s * 0.12, ph + 0.17], [s * 0.15, ph + 0.05]], shade(c, -0.25), 2);
    } else { zipper(T, -0.045, 0.645, hem, "#2b2d31"); zipper(T, 0.045, 0.645, hem, "#2b2d31"); for (const s of [-1, 1]) T.line([[s * 0.07, ph + 0.13], [s * 0.1, ph]], shade(c, -0.35), 2.5); }
    { const d = p.shape.open ? 0.058 : 0.035; for (const s of [-1, 1]) { T.curve([[s * d, 0.64], [s * (d + 0.005), 0.55], [s * d, 0.46]], "#f2f2f2", 3); T.fill([[s * (d - 0.004), 0.465], [s * (d + 0.004), 0.465], [s * (d + 0.004), 0.44], [s * (d - 0.004), 0.44]], "#cfd2d6"); } }
    if (p.shape.print) paintPrint(T, p);
    if (!p.shape.crop) { T.band(hem, hem + 0.05, shade(c, -0.06)); for (let a = -BACK; a < BACK; a += 0.01) T.line([[a, hem], [a, hem + 0.05]], shade(c, -0.18), 1); }
  } else {
    // Jackets with a collar, a stand or a rib neck, done up the front.
    const zip = p.shape.neck === "zip" || /bomber|varsity|windbreaker|puffer|utility|field/i.test(p.name);
    if (p.shape.neck === "collar") {
      shirtCollar(T, f, edge, 0.075); neck = true;
    } else if (p.shape.neck === "zip") {
      T.round(() => T.fill([[-BACK, NECK_STRIP.y0], [BACK, NECK_STRIP.y0], [BACK, neckStripY(0.66)], [-BACK, neckStripY(0.66)]], f));
      T.line([[-BACK, neckStripY(0.66)], [BACK, neckStripY(0.66)]], edge, 2); zipper(T, 0, neckStripY(0.66), NECK_STRIP.y0); neck = true;
    } else {
      // Rib collar (bomber, varsity).
      const rib = /varsity/i.test(p.name) ? p.color2 ?? "#f4f4f2" : shade(c, -0.15);
      T.round(() => T.fill([[-BACK, NECK_STRIP.y0], [BACK, NECK_STRIP.y0], [BACK, neckStripY(0.615)], [-BACK, neckStripY(0.615)]], rib));
      if (/varsity/i.test(p.name)) T.line([[-BACK, neckStripY(0.6)], [BACK, neckStripY(0.6)]], c, 3);
      T.band(hem, hem + 0.05, rib); for (let a = -BACK; a < BACK; a += 0.01) T.line([[a, hem], [a, hem + 0.05]], shade(rib, -0.2), 1);
      neck = true;
    }
    if (open) { for (const s of [-1, 1]) { T.line([[s * 0.04, 0.645], [s * 0.045, hem]], edge, 2.2); if (zip) zipper(T, s * 0.047, 0.62, hem, "#2b2d31"); } }
    else if (zip) zipper(T, 0, 0.645, hem, p.pattern === "leather" ? "#9aa0a8" : "#2b2d31");
    else if (!open) placketButtons(T, c, 0.6, hem + 0.03, 6, edge);
    if (/denim/i.test(p.name)) {
      // Denim jacket: chest pockets with pointed flaps and buttons, the yoke seams, orange stitching.
      for (const s of [-1, 1]) {
        T.line([[s * 0.02, 0.5], [s * 0.26, 0.48]], "#d39a3c", 1.5, [4, 3]);
        T.fill([[s * 0.06, 0.44], [s * 0.14, 0.44], [s * 0.14, 0.42], [s * 0.1, 0.4], [s * 0.06, 0.42]], f, edge, 2); T.dot(s * 0.1, 0.413, 0.006, "#b9b2a0", edge);
        T.line([[s * 0.06, 0.4], [s * 0.06, 0.32], [s * 0.14, 0.32], [s * 0.14, 0.4]], "#d39a3c", 1.5, [4, 3]);
        T.line([[s * 0.05, hem + 0.05], [s * 0.05, 0.4]], "#d39a3c", 1.5, [4, 3]);
      }
      T.band(hem, hem + 0.05, f); T.line([[-BACK, hem + 0.05], [BACK, hem + 0.05]], "#d39a3c", 1.5, [4, 3]);
    } else if (/field|utility|shacket|suede/i.test(p.name)) {
      for (const s of [-1, 1]) for (const y of [0.4, 0.08]) { T.fill([[s * 0.06, y], [s * 0.15, y], [s * 0.15, y - 0.09], [s * 0.06, y - 0.09]], f, edge, 2); T.fill([[s * 0.058, y + 0.005], [s * 0.152, y + 0.005], [s * 0.152, y - 0.025], [s * 0.058, y - 0.025]], shade(c, -0.05), edge, 2); T.dot(s * 0.105, y - 0.012, 0.006, shade(c, -0.4)); }
    } else if (/bomber/i.test(p.name)) {
      for (const s of [-1, 1]) T.line([[s * 0.08, 0.2], [s * 0.12, 0.08]], edge, 3);
    } else if (/varsity/i.test(p.name)) {
      T.g.save(); T.g.font = `bold ${Math.round(0.08 * T.kx)}px Georgia`; T.g.fillStyle = p.color2 ?? "#f4f4f2"; T.g.strokeStyle = shade(c, -0.4); T.g.lineWidth = 3; T.g.textAlign = "center"; T.g.textBaseline = "middle"; T.g.strokeText("B", T.X(0.1), T.Y(0.4)); T.g.fillText("B", T.X(0.1), T.Y(0.4)); T.g.restore();
      for (const s of [-1, 1]) T.line([[s * 0.08, 0.2], [s * 0.12, 0.08]], edge, 3);
    } else if (/puffer|windbreaker/i.test(p.name)) {
      for (const s of [-1, 1]) T.line([[s * 0.1, 0.2], [s * 0.13, 0.08]], edge, 3);
    }
  }
  done(opening);
  // The sleeves: over whatever the top's are; a shirt's cuff shows below a suit's sleeve.
  const sEnd = suit ? 0.47 : 0.505;
  if (under && sleeveEnd(under) > sEnd && suit) {/* the shirt's cuff is already on the canvas under it */}
  const sleeveColor = /varsity/i.test(p.name) ? p.color2 : undefined;
  paintSleeve(A, p, sEnd, p.kind === "hoodie" || /bomber|varsity/i.test(p.name) ? "rib" : "hem", sleeveColor);
  if (suit || coat) for (let i = 0; i < (coat ? 2 : 3); i++) A.dot(A.wrap * 0.3, sEnd - 0.03 - i * 0.022, 0.0075, shade(c, -0.45), shade(c, -0.65));
  if (p.pattern === "quilted") for (let d = 0.06; d < sEnd; d += 0.07) A.line([[-1, d], [1, d]], shade(c, -0.3), 2);
  if (/bomber/i.test(p.name)) { A.fill([[-0.03, 0.1], [0.03, 0.1], [0.03, 0.16], [-0.03, 0.16]], shade(c, -0.08), edge, 1.5); zipper(A, 0, 0.11, 0.095); }
  if (/varsity/i.test(p.name)) { const r = shade(c, 0); A.g.fillStyle = r; A.g.fillRect(0, A.Y(sEnd - 0.08), A.W, 0.025 * A.ky); }
  return { arms: true, neck };
}

/** A skirt, a dress's skirt or a coat's tail on its own canvas: `len` m down from the waist, round `circ` m. */
export function paintSkirt(p: Piece, len: number, circ: number, coat: boolean): HTMLCanvasElement {
  const S = skirtSheet(len, circ), c = p.color, f = cloth(S, p, 0.12), edge = ink(c, coat ? 0.45 : 0.35);
  S.g.fillStyle = f; S.g.fillRect(0, 0, S.W, S.H);
  // Soft folds hanging down, darker toward the hem.
  for (let a = -circ / 2; a < circ / 2; a += circ / 14) S.curve([[a, len * 0.25], [a + 0.005, len * 0.6], [a, len]], shade(c, -0.12), 1.4);
  const gr = S.g.createLinearGradient(0, 0, 0, S.H); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,0.12)"); S.g.fillStyle = gr; S.g.fillRect(0, 0, S.W, S.H);
  if (p.shape.fit === "pleated") for (let a = -circ / 2; a < circ / 2; a += circ / 24) { S.line([[a, 0.02], [a, len]], shade(c, -0.25), 2); S.line([[a + 0.006, 0.02], [a + 0.006, len]], shade(c, 0.15), 1); }
  if (/tiered/i.test(p.name)) for (const k of [0.33, 0.66]) { S.line([[-circ, len * k], [circ, len * k]], edge, 2); S.band(len * k, len * k + 0.02, shade(c, -0.08)); }
  if (p.shape.fit === "pencil" && !coat) S.round(() => S.line([[circ / 2, len * 0.7], [circ / 2, len]], edge, 2));
  if (p.pattern === "denim") { S.line([[0, 0], [0, len]], "#d39a3c", 1.5, [4, 3]); S.line([[-1, len - 0.02], [1, len - 0.02]], "#d39a3c", 1.5, [4, 3]); }
  S.sideShade(0, len, coat ? 0.14 : 0.12);
  S.line([[-1, len - 0.004], [1, len - 0.004]], edge, 2);
  if (coat) {
    // The coat's front carries on from the trunk's (the same place round the body): its two edges with the gap between
    // them (or done up down the middle), the vent behind.
    const gap = outerGap(p) * (circ / TORSO_MAP.circ);
    if (gap > 0) { S.g.clearRect(S.X(-gap), 0, 2 * gap * S.kx, S.H); for (const s of [-1, 1]) S.line([[s * gap, 0], [s * gap, len]], edge, 2.2); }
    else { S.line([[0, 0], [0, len]], edge, 2); for (let i = 0; i < 2; i++) S.dot(0.012, 0.06 + i * 0.1, 0.008, shade(c, -0.4)); }
    S.round(() => { S.g.clearRect(S.X(circ / 2) - 2, S.Y(len * 0.45), 4, S.H); S.line([[circ / 2, len * 0.45], [circ / 2, len]], shade(c, -0.45), 2); });
  }
  // The hem (drawn before a coat's front is opened, so no line runs across the opening between its corners).
  if (/wrap/i.test(p.name)) S.curve([[0.14, 0], [0.12, len * 0.5], [0.08, len]], edge, 2.5);
  if (/shirt dress/i.test(p.name)) for (let i = 0; i < 3; i++) S.dot(0, 0.04 + i * 0.08, 0.007, shade(c, -0.1), edge);
  return S.cv;
}
