// Hair on the head (three). Each style is built from a few kinds of pieces, each with its own painted texture
// (hairTex.ts: stubble, short tufts, combed, slick, straight, wavy, coils, curls, braid, wrap) and a hair shine:
//  - a shell round the head (a sphere of 0.14 at the head's middle, the face toward +z) from the crown down to its
//    hairline and, for longer styles, on straight down from there — shaped by the style's volume, a parting,
//    comb grooves, a ragged or layered hem —; where nothing hangs on, its edge thins onto the scalp, and a hanging
//    hem turns in under itself to the head or neck, so from below it's closed;
//  - an optional shaved layer under it (fades, undercuts, the buzz itself) with the scalp showing between hairs;
//  - extras: ridges along the scalp (a mohawk, cornrows), spikes, buns, puffs, ponytails, braids, locs and ringlets
//    (tubes along paths that stay clear of the head and shoulders), hair ties.
// Under a hat only what shows below its band is built. Every mesh is named "hair" (the raised hood hides them).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HAIR_COLORS, hairStyle, type Hair } from "./hair";
import { HEAD_AT, HEAD_FIT, SHOULDER, TORSO_SHAPE, headFitOf } from "./bodyShape";
import { hairTex, type HairTexKind } from "./hairTex";

const HEAD = 0.14;
/** Where a hat's band sits (polar angle from the top): only hair below it shows under a hat. */
const HAT_TH = 1.42;
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const gauss = (x: number, w: number) => Math.exp(-(x * x) / (w * w));
/** A ragged wobble round the head (periodic in a, -1..1). */
const jag = (a: number, k = 1) => 0.5 * Math.sin(a * 11 * k + 1.3) + 0.3 * Math.sin(a * 23 * k + 0.4) + 0.2 * Math.sin(a * 37 * k + 2.2);
/** A lumpy surface (curly volume), roughly -1..1. */
const lumps = (th: number, a: number) => Math.sin(a * 7 + th * 5) * Math.sin(a * 3 - th * 11) * 0.6 + 0.4 * Math.sin(a * 13 + th * 17);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** A point on the head at (polar angle, azimuth), r from its middle. */
const onHead = (th: number, a: number, r: number) => V(Math.sin(th) * Math.sin(a) * r, Math.cos(th) * r, Math.sin(th) * Math.cos(a) * r);

type Shape = {
  /** Extra thickness over the head at (polar angle from the top, azimuth from the front). */
  bump: (th: number, a: number) => number;
  /** Where the cap ends (polar angle) at an azimuth. */
  line: (a: number) => number;
  /** How far it hangs on straight down below the cap (0: none), and how it spreads, waves, curls in, steps. */
  hang?: (a: number) => number; flare?: number; wave?: number; curlIn?: number; layers?: number;
  /** How much of the cap's end thins onto the scalp (rad; small = a blunt edge, like bangs). */
  taper?: number;
  /** Shaved layers: how thick the hairs grow (0 bare … 0.5 stubble … 1 solid) — `peak` up top, down to `low` at the
   * hairline over the last `width` rad (a low fade). */
  fade?: { peak: number; low: number; width: number };
  /** Built finer (for small surface detail like tufts). */
  fine?: boolean;
  /** The hanging part as `n` ringlets round the head: columns `depth` deep, each with a spiral groove of `pitch`. */
  ringlets?: { n: number; depth: number; pitch: number };
};
/** The usual hairline: high on the forehead, over the ears at the sides, down to the nape at the back; temples a
 * little higher. */
const lineShort = (front = 0.95, back = 2.15, temples = 0.08) => (a: number) => {
  const t = Math.abs(a) / Math.PI;
  return front + (back - front) * t - temples * gauss(Math.abs(a) - 0.75, 0.25);
};
/** A hairline for hanging styles: `fringe` at the front, the equator from `from` round (the hang starts there). */
const lineLong = (fringe: number, from = 0.45) => (a: number) => fringe + (Math.PI / 2 - fringe) * smooth((Math.abs(a) - from) / 0.55);
/** How long a hanging style is round the head: nothing at the face, `side` by the ears, `back` down the back. */
const hangOf = (side: number, back: number, start = 0.95) => (a: number) => {
  const t = Math.abs(a);
  return Math.sqrt(smooth((t - start) / 0.16)) * (side + (back - side) * smooth((t - 1.75) / 0.9));
};
/** Where a fade's top ends: the hairline at the front, `side` over the temples and round the back. */
const fadeLine = (side = 1.2) => (a: number) => Math.min(lineShort()(a), 0.95 + (side - 0.95) * smooth((Math.abs(a) - 0.35) / 0.5));
const top = (th: number, p = 1) => Math.cos(Math.min(th, Math.PI / 2)) ** p;

/** The top of what's under hanging hair at (x, z) round the head (head-relative, metres): the shoulder line and the
 * tops of the arms (with a shirt over them) and the top of the trunk; null where nothing's under it. */
function bodyTop(x: number, z: number): number | null {
  let best = -Infinity;
  const dx = Math.max(0, Math.abs(x) - SHOULDER.len / 2), q = (SHOULDER.r + 0.018) ** 2 - dx * dx - z * z;
  if (q > 0) best = Math.max(best, -0.25 + Math.sqrt(q));
  const ax = Math.abs(x) - SHOULDER.arm, qa = 0.077 ** 2 - ax * ax - z * z;
  if (qa > 0) best = Math.max(best, -0.25 + Math.sqrt(qa));
  const ex = x / (0.16 * TORSO_SHAPE.sx + 0.016), ez = z / (0.16 * TORSO_SHAPE.sz + 0.016), qt = 1 - ex * ex - ez * ez;
  if (qt > 0) best = Math.max(best, -0.375 + 0.176 * Math.sqrt(qt));
  return best > -Infinity ? best : null;
}
function shell(s: Shape, hatted: boolean): THREE.BufferGeometry | null {
  const segs = s.fine ? 140 : s.hang ? 144 : 64, capRings = s.fine ? 64 : 36, hangRings = s.hang ? 30 : 0, fold = 6, start = hatted ? HAT_TH : 0, tw = s.taper ?? 0.3;
  const rings = capRings + hangRings;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], col: number[] = [];
  const cov = (th: number, end: number) => s.fade ? s.fade.low + (s.fade.peak - s.fade.low) * smooth((end - th) / s.fade.width) : 1;
  /** A point just under the scalp, carrying on past the cap's edge (where hidden rows go). */
  const under = (th: number, sa: number, ca: number, k: number) => { const ur = HEAD - 0.004 * k; return [Math.sin(th) * sa * ur, Math.cos(th) * ur, Math.sin(th) * ca * ur] as const; };
  let any = false;
  // (Where the length starts — beside the face, behind the ears — a column doesn't simply get shorter: it keeps its
  // neighbours' length and tucks in, into the head or the neck, so the hanging hair's side is a clean edge where it
  // comes out from behind them, never a slanted strip of stretched strands.)
  // (A column that hangs at all hangs nearly its neighbours' length — the front of the curtain beside the face and its
  // edge behind the ears drop straight down, never a slanted strip from the temple — and its sides are open: no
  // strip joins it to a column that doesn't hang, so nothing folds in under the head (those flaps were the light
  // slivers beside the face).)
  const raw = Array.from({ length: segs + 1 }, (_, j) => s.hang ? Math.max(0, s.hang(-Math.PI + (j / segs) * Math.PI * 2)) : 0);
  const W = Math.ceil(0.3 / ((Math.PI * 2) / segs));
  const hangs = raw.map((own, j) => {
    if (own <= 0) return 0;
    let m = own;
    for (let d = 1; d <= W; d++) for (const k of [j - d, j + d]) m = Math.max(m, raw[(k + segs) % segs]! * (1 - (d / (W + 1)) ** 2));
    const want = own + (m - own) * (1 - smooth(own / m / 0.6));
    const a = -Math.PI + (j / segs) * Math.PI * 2;
    // (Over the shoulders the hair comes down onto them and rests there — never a gap between its ends and the
    // shoulder, never through it.)
    const end = s.line(a), r0 = HEAD + Math.max(0, s.bump(end, a)), y0 = Math.cos(end) * r0;
    let hang = want;
    for (let it = 0; it < 3; it++) {
      const rr = r0 * Math.sin(end) + smooth(hang / 0.14) * ((s.flare ?? 0) + (s.wave ?? 0) * Math.sin(hang * 38 + a * 2) - (s.curlIn ?? 0));
      const top = bodyTop(Math.sin(a) * rr, Math.cos(a) * rr);
      if (top === null) { hang = want; break; }
      const rest = Math.max(0, y0 - top - 0.003);
      hang = Math.min(want, rest) + (rest - Math.min(want, rest)) * smooth(want / 0.05);
    }
    return Math.max(hang, 0.0041);
  });
  const full: number[][] = [];
  for (let j = 0; j <= segs; j++) {
    const a = -Math.PI + (j / segs) * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a);
    const end = s.line(a), hang = hangs[j]!, grown = smooth(hang / 0.14), r0 = HEAD + Math.max(0, s.bump(end, a)), col: number[] = [];
    for (let i = 1; i <= hangRings; i++) {
      const f = i / hangRings, e = f * hang;
      let rr = r0 * Math.sin(end) + grown * ((s.flare ?? 0) * smooth(f * 1.6) + (s.wave ?? 0) * Math.sin(e * 38 + a * 2) * smooth(f * 4)
        + (s.layers ?? 0) * ((f * 3) % 1) - (s.curlIn ?? 0) * smooth((f - 0.75) / 0.25));
      if (s.ringlets) {
        // (Across a ringlet its round profile; along it a groove spiralling round — the phase runs with the angle
        // across the column, so it reads as a twist; the tips round off.)
        const R = s.ringlets, u = ((a * R.n) / (Math.PI * 2)) % 1, across = ((u % 1) + 1) % 1, prof = Math.sqrt(Math.max(0, Math.sin(across * Math.PI)));
        const groove = 0.5 + 0.5 * Math.cos((e / R.pitch) * Math.PI * 2 - across * Math.PI * 2);
        rr += grown * smooth(f * 3) * R.depth * (prof * (0.55 + 0.45 * groove) - 0.6) - grown * 0.01 * smooth((f - 0.85) / 0.15) * (1 - prof);
      }
      col.push(sa * rr, Math.cos(end) * r0 - e, ca * rr);
    }
    full.push(col);
  }
  for (let j = 0; j <= segs; j++) {
    const a = -Math.PI + (j / segs) * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a);
    const end = s.line(a), hang = hangs[j]!;
    const capLen = Math.max(0, end - start) * HEAD;
    if (capLen + hang > 0.002) any = true;
    // (Where nothing hangs on, the cap's end thins down onto the scalp, so its edge lies on the head with no lip or
    // gap under it.)
    // (Spread over the columns either side of where the hanging starts, so the cap's edge doesn't step from thick to
    // thin between two neighbours — that step showed the shell's side as a light shard by the jaw.)
    let near = 0;
    for (let d = -4; d <= 4; d++) near += hangs[(j + d + segs) % segs]! > 0 ? (1 - Math.abs(d) / 5) : 0;
    const taper = Math.max(1 - smooth(hang / 0.04), 1 - near / 3.4) * (hang > 0 ? 1 : 1);
    const grown = smooth(hang / 0.14), w = smooth(hang / 0.004);
    let hx = 0, hy = 0, hz = 0;
    // The cap: its own rows (the same in every column, so neighbouring columns always join row to row).
    for (let i = 0; i <= capRings; i++) {
      const th = start + (i / capRings) * Math.max(0, end - start);
      const r = HEAD + Math.max(0.0038 - 0.0026 * taper * smooth((th - (end - 0.07)) / 0.07), Math.max(0, s.bump(th, a)) * (1 - taper * smooth((th - (end - tw)) / tw) * (0.94 + 0.06 * smooth((th - end + 0.05) / 0.05))));
      const x = Math.sin(th) * sa * r, y = Math.cos(th) * r, z = Math.sin(th) * ca * r;
      pos.push(x, y, z); uv.push(j / segs * 6, (i / capRings) * (capLen / 0.1)); col.push(1, 1, 1, cov(th, end));
      hx = x; hy = y; hz = z;
    }
    // The hanging part: straight down from the cap's edge (spreading, waving, stepping, curling in at the end); a
    // column where the length only starts is drawn shrunk toward its hairline. Where nothing hangs near, the rows tuck
    // away just under the scalp instead.
    const mine = full[j]!;
    for (let i = 1; i <= hangRings; i++) {
      const f = i / hangRings, e = f * hang, o = (i - 1) * 3;
      const [ux, uy, uz] = under(end + 0.03 * f, sa, ca, f);
      const x = ux + (mine[o]! - ux) * w, y = uy + (mine[o + 1]! - uy) * w, z = uz + (mine[o + 2]! - uz) * w;
      pos.push(x, y, z); uv.push(j / segs * 6, (capLen + e) / 0.1); col.push(1, 1, 1, 1);
      hx = x; hy = y; hz = z;
    }
    // (The hem: hanging hair turns in by only its own thickness, like a real lock — a curtain with room between it and
    // the back, never a wall filling down to the neck. Where nothing hangs, the edge carries on a little way just
    // under the scalp instead, so its last row has real neighbours and shades like the rest.)
    const hr = Math.max(1e-4, Math.hypot(hx, hz)), dx = hx / hr, dz = hz / hr, total = capLen + hang;
    const ty0 = Math.min(hy + 0.012, 0.02), tr0 = Math.min(hr, Math.max(0.074, Math.sqrt(Math.max(0, HEAD * HEAD - ty0 * ty0)) + 0.002));
    const ty = ty0 + (hy + 0.01 - ty0) * grown, tr = tr0 + (hr - 0.012 - tr0) * grown;
    for (let k = 1; k <= fold; k++) {
      const f = k / fold;
      const [ux, uy, uz] = under(end + 0.03 + 0.02 * f, sa, ca, 1 + f);
      const rr = hr + (tr - hr) * f, yy = hy + (ty - hy) * Math.sin(f * Math.PI / 2) - 0.006 * Math.sin(f * Math.PI) * (1 - grown);
      const fx = dx * rr, fz = dz * rr;
      pos.push(ux + (fx - ux) * w, uy + (yy - uy) * w, uz + (fz - uz) * w); uv.push(j / segs * 6, total / 0.1 + f * 0.5); col.push(1, 1, 1, s.fade ? s.fade.low * (1 - f) : 1);
    }
  }
  if (!any) return null;
  const R = rings + fold;
  for (let j = 0; j < segs; j++) for (let i = 0; i < R; i++) {
    if (i >= capRings && (hangs[j]! > 0) !== (hangs[j + 1]! > 0)) continue;
    const p = j * (R + 1) + i, q = (j + 1) * (R + 1) + i;
    idx.push(p, p + 1, q, q, p + 1, q + 1); // (wound so the outside faces out: its inside is shaded as the side facing the head)
  }
  const g = finish(pos, uv, idx);
  if (s.fade) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  return g;
}
function finish(pos: number[], uv: number[], idx: number[]) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** A tube along points (a ponytail, a braid, a lock), its radius from `r(t)`; the texture runs along it, one tile
 * every `tile` metres. */
function strand(pts: THREE.Vector3[], r: (t: number) => number, twist = 0, tile = 0.1, n = 48, m = 14): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts), len = curve.getLength();
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const frames = curve.computeFrenetFrames(n, false);
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = curve.getPointAt(t), N = frames.normals[i]!, B = frames.binormals[i]!;
    // (Braids: the radius pulses with each cross-over, so it reads as plaited.)
    const rr = r(t) * (twist ? 0.86 + 0.14 * Math.abs(Math.sin(t * twist * Math.PI)) : 1);
    for (let k = 0; k <= m; k++) {
      const an = (k / m) * Math.PI * 2;
      pos.push(c.x + (N.x * Math.cos(an) + B.x * Math.sin(an)) * rr, c.y + (N.y * Math.cos(an) + B.y * Math.sin(an)) * rr, c.z + (N.z * Math.cos(an) + B.z * Math.sin(an)) * rr);
      uv.push(k / m, t * len / tile);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) { const p = i * (m + 1) + k, q = p + m + 1; idx.push(p, p + 1, q, q, p + 1, q + 1); }
  // A closed tip: the last ring drawn in to its middle; and a closed root (the first ring's middle), so an end that
  // shows never opens onto a hollow.
  const c = curve.getPointAt(1), last = n * (m + 1), tip = pos.length / 3;
  pos.push(c.x, c.y, c.z); uv.push(0.5, len / tile);
  for (let k = 0; k < m; k++) idx.push(last + k, last + k + 1, tip);
  const c0 = curve.getPointAt(0), root = pos.length / 3;
  pos.push(c0.x, c0.y, c0.z); uv.push(0.5, 0);
  for (let k = 0; k < m; k++) idx.push(k + 1, k, root);
  return finish(pos, uv, idx);
}
/** A ball (bun, puff), its texture at real size (`tile` metres a tile). */
function ball(r: number, x: number, y: number, z: number, sy = 1, tile = 0.12) {
  const g = new THREE.SphereGeometry(r, 28, 20); g.scale(1, sy, 1); g.translate(x, y, z);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round((Math.PI * 2 * r) / tile)), uv.getY(i) * (Math.PI * r) / tile);
  return g;
}
/** A hair tie round a tube or a bun's base. */
function tie(at: THREE.Vector3, along: THREE.Vector3, r: number) {
  const g = new THREE.TorusGeometry(r, 0.0055, 8, 24);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), along.clone().normalize()));
  g.translate(at.x, at.y, at.z);
  return g;
}
/** A ridge along the scalp from the front (ψ0, the angle over the top from straight up toward the face) to the back
 * (ψ1), `bc` (rad) off the middle to the side: as wide as w(u) and as tall as h(u) along it (u 0..1), round across
 * and down to the scalp at its edges. A mohawk is one big one; cornrows are a row of low ones. */
function ridge(bc: number, psi0: number, psi1: number, w: (u: number) => number, h: (u: number) => number, hatted: boolean, tile = 0.08) {
  const rows = 70, cols = 14, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let p0 = psi0, p1 = psi1;
  if (hatted) { if (p1 > -HAT_TH) return null; p0 = Math.min(p0, -HAT_TH); }
  let along = 0, prev: THREE.Vector3 | null = null;
  for (let i = 0; i <= rows; i++) {
    const u = i / rows, psi = p0 + (p1 - p0) * u, uu = (psi - psi0) / (psi1 - psi0);
    const mid = V(Math.sin(bc), Math.cos(bc) * Math.cos(psi), Math.cos(bc) * Math.sin(psi)).multiplyScalar(HEAD);
    if (prev) along += mid.distanceTo(prev);
    prev = mid;
    for (let c = 0; c <= cols; c++) {
      const x = (c / cols) * 2 - 1, b = bc + x * w(uu);
      const dir = V(Math.sin(b), Math.cos(b) * Math.cos(psi), Math.cos(b) * Math.sin(psi)).normalize();
      const p = dir.multiplyScalar(HEAD + 0.001 + h(uu) * Math.sqrt(Math.max(0, 1 - x * x)) * Math.sqrt(smooth(u / 0.07) * smooth((1 - u) / 0.07)));
      pos.push(p.x, p.y, p.z); uv.push(c / cols, along / tile);
    }
  }
  for (let i = 0; i < rows; i++) for (let c = 0; c < cols; c++) {
    const p = i * (cols + 1) + c, q = p + cols + 1;
    idx.push(p, p + 1, q, q, p + 1, q + 1);
  }
  return finish(pos, uv, idx);
}
/** A lock (or a thin braid) from the scalp at (th, a): over the head to its side, then hanging down outside the head
 * and clear of the shoulders, ending at endY. */
function hanging(th: number, a: number, endY: number, out = 0.028, sway = 0): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [], R = HEAD + out;
  for (let k = 0; k <= 3; k++) { const t = th + (Math.PI / 2 - th) * (k / 3); pts.push(onHead(t, a, HEAD + 0.006 + (out - 0.006) * (k / 3))); }
  const steps = Math.max(2, Math.ceil((0 - endY) / 0.05));
  for (let k = 1; k <= steps; k++) {
    const y = (k / steps) * endY, rr = R + 0.006 * k / steps + sway * Math.sin(k * 1.7 + a * 5);
    pts.push(V(Math.sin(a) * rr, y, Math.cos(a) * rr));
  }
  return pts;
}
/** How far down hair hanging at azimuth a may go before it would meet the shoulders (they're at the sides). */
const clearY = (a: number, long: number) => { const t = Math.abs(a); return t > 2.35 ? long : t > 1.95 ? Math.max(long, -0.3) : t > 1.35 ? -0.17 : -0.12; };

type Part = { g: THREE.BufferGeometry; tex: HairTexKind; rough?: number; tie?: boolean; /** Hangs and swings below this height. */ sway?: number };
type Def = { parts: (hatted: boolean) => (Part | null)[] };
const sh = (s: Shape, tex: HairTexKind, rough?: number) => (hatted: boolean): Part | null => { const g = shell(s, hatted); return g ? { g, tex, ...(rough !== undefined ? { rough } : {}), ...(s.hang ? { sway: 0.02 } : {}) } : null; };
/** A part that hangs and swings below `top`. */
const swings = (p: Part | null, top = 0.02): Part | null => p ? { ...p, sway: top } : null;
/** The shaved layer: tiny hairs over the whole hairline (the scalp showing between them). */
const shaved = (line = lineShort(1.0, 2.12), fade = { peak: 0.85, low: 0.1, width: 0.62 }) => sh({ bump: () => 0.0024, line, taper: 0.01, fade }, "stubble", 0.9);
/** The shaved sides under a top that ends at `topLine`: solid right under the top's edge, fading out low over the ears
 * and the nape (a low fade). At the forehead it stays under the top, so no stubble strip shows below the hairline. */
const fadeUnder = (topLine: (a: number) => number) => shaved((a) => { const t = topLine(a), l = lineShort(1.0, 2.12)(a); return Math.max(t - 0.05, t + (l - t) * smooth((Math.abs(a) - 0.45) / 0.35)); });
/** Smooth 3-D value noise (roughly -1..1) and a few octaves of it: fine, irregular texture for curly volume. */
const hash = (x: number, y: number, z: number) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
function noise3(x: number, y: number, z: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
  return 2 * L(L(L(c(0, 0, 0), c(1, 0, 0), u), L(c(0, 1, 0), c(1, 1, 0), u), v), L(L(c(0, 0, 1), c(1, 0, 1), u), L(c(0, 1, 1), c(1, 1, 1), u), v), w) - 1;
}
const fuzz = (th: number, a: number, f = 9) => {
  const x = Math.sin(th) * Math.sin(a), y = Math.cos(th), z = Math.sin(th) * Math.cos(a);
  return 0.55 * noise3(x * f, y * f, z * f) + 0.3 * noise3(x * f * 2.1 + 5, y * f * 2.1, z * f * 2.1) + 0.15 * noise3(x * f * 4.3, y * f * 4.3 + 9, z * f * 4.3);
};
/** Spiky tufts on the top of the head: soft pointed peaks (fibonacci-spread), each leaning a little back. */
const TUFTS = Array.from({ length: 64 }, (_, k) => {
  const t = (k + 0.5) / 64, th = Math.acos(1 - t * (1 - Math.cos(1.1))), a = k * 2.39996;
  const r = (n: number) => { const x = Math.sin(k * 12.9898 + n * 78.233) * 43758.5453; return x - Math.floor(x); };
  return { dir: onHead(th, a, 1), h: (0.016 + 0.016 * r(1)) * (0.6 + 0.4 * Math.cos(Math.min(th, 1.4))), w: 0.16 + 0.07 * r(2) };
});
function tufts(th: number, a: number) {
  const p = onHead(th, a, 1);
  let best = 0;
  for (const t of TUFTS) {
    const d = Math.acos(Math.min(1, p.dot(t.dir)));
    if (d >= t.w) continue;
    const u = 1 - d / t.w, v = t.h * u ** 2.2;
    if (v > best) best = v;
  }
  return best * smooth((1.25 - th) / 0.3);
}
/** A puff of curly hair (an afro puff): a ball whose surface is irregular, not a perfect sphere. */
function puff(r: number, x: number, y: number, z: number, sy = 1, tile = 0.08) {
  const g = ball(r, 0, 0, 0, sy, tile), p = g.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const v = V(p.getX(i), p.getY(i), p.getZ(i)), n = v.clone().normalize(), k = 1 + 0.07 * fuzz(Math.acos(n.y), Math.atan2(n.x, n.z), 6) + 0.03 * fuzz(Math.acos(n.y), Math.atan2(n.x, n.z) + 2, 15);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  g.computeVertexNormals(); g.translate(x, y, z);
  return g;
}
const merge = (gs: (THREE.BufferGeometry | null)[]) => { const ok = gs.filter((g): g is THREE.BufferGeometry => !!g); return ok.length ? mergeGeometries(ok) : null; };
const part = (g: THREE.BufferGeometry | null, tex: HairTexKind, rough?: number, isTie = false): Part | null => g ? { g, tex, ...(rough !== undefined ? { rough } : {}), ...(isTie ? { tie: true } : {}) } : null;
/** A parting (a groove) at azimuth pa, running from the hairline back over the top. */
const parting = (th: number, a: number, pa: number, d = 0.01, w = 0.045) => d * gauss(a - pa, w) * smooth((1.45 - th) / 0.3);

const SHAPES: Record<string, Def> = {
  // ───────────── Men's ─────────────
  buzz: { parts: (h) => [shaved(lineShort(1.0, 2.12, 0.14), { peak: 0.62, low: 0.2, width: 0.35 })(h)] },
  crew: { parts: (h) => [fadeUnder(fadeLine(1.15))(h),
    // A short textured top, a touch longer at the front, its edge thinning into the faded sides.
    sh({ bump: (th, a) => 0.006 + 0.016 * top(th, 2) + 0.006 * gauss(th - 0.6, 0.3) * gauss(a, 0.7), line: fadeLine(1.15), taper: 0.4 }, "short", 0.62)(h)] },
  sidePart: { parts: (h) => [
    // Classic: a hard part on the left, everything combed over to the right with volume, tapered over the ears.
    sh({ bump: (th, a) => (0.008 + 0.024 * top(th) * (1 + 0.45 * Math.sin(-a - 0.3))) * (1 - 0.6 * smooth((th - 1.35) / 0.4)) - parting(th, a, 0.95, 0.03, 0.035), line: lineShort(0.98, 2.1), taper: 0.32 }, "combed", 0.45)(h)] },
  quiff: { parts: (h) => [fadeUnder(fadeLine(1.12))(h),
    // Short sides; the front swept up high and back over itself.
    sh({ bump: (th, a) => 0.008 + 0.012 * top(th) + 0.075 * gauss(th - 0.7, 0.3) * gauss(a, 0.55) * smooth((th - 0.3) / 0.35) + 0.02 * gauss(th - 0.95, 0.12) * gauss(a, 0.5), line: fadeLine(1.12), taper: 0.35 }, "combed", 0.42)(h)] },
  slick: { parts: (h) => [
    // Glossy, combed straight back from the forehead, comb grooves running back, long at the nape.
    sh({ bump: (th, a) => 0.012 + 0.01 * top(th) - 0.0035 * Math.abs(Math.sin(a * 26)) * smooth((1.6 - th) / 0.5), line: lineShort(0.9, 2.38, 0.16), taper: 0.25 }, "slick", 0.26)(h)] },
  curlyTop: { parts: (h) => [fadeUnder(fadeLine(1.1))(h),
    // Tight curls piled on top: one springy mass with an irregular, fine-grained surface (no separate clumps), its
    // edge thinning into the faded sides.
    sh({ bump: (th, a) => 0.018 + 0.026 * top(th, 1.4) + 0.009 * fuzz(th, a, 11) * smooth((1.15 - th) / 0.4), line: fadeLine(1.1), taper: 0.32 }, "coil", 0.82)(h)] },
  afro: { parts: (h) => [
    // Big and round, tightly coiled: a soft rounded shape well off the head, its surface irregular in small tufts
    // (no lumps), shortening toward the forehead and the nape.
    sh({ bump: (th, a) => (0.072 + 0.03 * top(th, 0.8) - 0.028 * gauss(a, 0.5) * smooth((th - 0.8) / 0.4)) * (1 + 0.1 * fuzz(th, a, 8)) + 0.004 * fuzz(th, a, 22), line: lineShort(1.0, 2.15), taper: 0.42 }, "coil", 0.88)(h)] },
  manBun: { parts: (h) => [fadeUnder(fadeLine(1.32))(h),
    // An undercut: the top grown long, pulled straight back into a bun at the back of the crown, tied.
    sh({ bump: (th) => 0.011 + 0.006 * top(th), line: fadeLine(1.32), taper: 0.18 }, "combed", 0.38)(h),
    h ? null : part(ball(0.047, 0, 0.095, -0.13, 0.88, 0.09), "wrap", 0.5),
    h ? null : part(tie(V(0, 0.083, -0.105), V(0, 0.45, -1), 0.032), "wrap", 0.5, true)] },
  mohawk: { parts: (h) => [shaved(lineShort(1.0, 2.12, 0.14), { peak: 0.55, low: 0.15, width: 0.4 })(h),
    // Shaved sides; one tall spiked strip from the forehead over the crown to the nape.
    part(ridge(0, 0.95, -2.1, (u) => 0.16 * (1 - 0.35 * u), (u) => (0.085 * (1 - u) ** 0.6 + 0.012) * (0.72 + 0.28 * Math.abs(Math.sin(u * Math.PI * 9))), h, 0.06), "short", 0.6)] },
  spiky: { parts: (h) => [fadeUnder(fadeLine(1.2))(h),
    // Textured, gelled tufts: the top's own surface rises into soft points (each a clump of hair, broad at its root,
    // leaning back — the front ones flicking up — no two the same height), the sides faded.
    sh({ bump: (th, a) => 0.01 + 0.012 * top(th) + 0.0025 * fuzz(th, a, 14) + tufts(th, a), line: fadeLine(1.2), taper: 0.4, fine: true }, "short", 0.55)(h)] },
  frenchCrop: { parts: (h) => [fadeUnder(fadeLine(1.18))(h),
    // Textured short top brushed forward to a blunt, straight fringe low on the forehead.
    sh({ bump: (th, a) => 0.016 + 0.006 * top(th) + 0.004 * lumps(th, a), line: (a) => Math.min(fadeLine(1.18)(a), 0.95) + 0.27 * gauss(a, 0.55), taper: 0.05 }, "short", 0.6)(h)] },
  mullet: { parts: (h) => [
    // Short at the front and sides, long down the back to the shoulders, feathered.
    sh({ bump: (th, a) => 0.012 + 0.014 * top(th) + 0.006 * smooth((Math.abs(a) - 2) / 0.6), line: (a) => lineShort(0.95, 2.1)(a) + (Math.PI / 2 - lineShort(0.95, 2.1)(a)) * smooth((Math.abs(a) - 1.7) / 0.4),
      hang: (a) => 0.2 * Math.sqrt(smooth((Math.abs(a) - 1.85) / 0.14)) * (1 + 0.06 * jag(a, 1)), flare: 0.02, wave: 0.006 }, "combed", 0.5)(h)] },
  locs: { parts: (h) => [
    sh({ bump: (th) => 0.012 + 0.008 * top(th), line: lineShort(0.98, 2.15), taper: 0.3 }, "coil", 0.8)(h),
    // Ropes of locked hair from all over the head, hanging round it (shorter by the face and over the shoulders).
    swings(part(merge(Array.from({ length: 34 }, (_, k) => {
      const ring = k < 14 ? 0 : k < 26 ? 1 : 2, i = ring === 0 ? k : ring === 1 ? k - 14 : k - 26, n = ring === 0 ? 14 : ring === 1 ? 12 : 8;
      const a = (ring === 2 ? 0 : 0.4) + ((i + 0.5) / n) * Math.PI * 2 * (ring === 2 ? 1 : 1) + ring * 0.2;
      const aa = ((a + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(aa) < 0.75) return null;
      const th = ring === 0 ? 1.15 : ring === 1 ? 0.75 : 0.35;
      if (h && th < HAT_TH - 0.1) return null;
      return strand(hanging(th, aa, clearY(aa, -0.42) * (0.85 + 0.15 * ((k * 3) % 5) / 4), 0.03 + ring * 0.012, 0.004), (t) => 0.013 - 0.002 * t, 0, 0.08, 28, 9);
    })), "coil", 0.82))] },
  cornrows: { parts: (h) => [shaved(undefined, { peak: 0.45, low: 0.2, width: 0.3 })(h),
    // Rows braided tight to the scalp, front to back.
    part(merge([-0.78, -0.52, -0.26, 0, 0.26, 0.52, 0.78].map((b) => ridge(b, 0.98 - 0.12 * Math.abs(b), -2.05, () => 0.075, () => 0.014, h, 0.035))), "braid", 0.55)] },
  surfer: { parts: (h) => [
    // Longish and loose to the jaw and neck, a middle part, wavy, ends uneven.
    sh({ bump: (th, a) => 0.016 + 0.01 * top(th) - parting(th, a, 0, 0.012), line: lineLong(1.02, 0.4), hang: (a) => hangOf(0.12, 0.17, 0.75)(a) * (1 + 0.2 * jag(a)), flare: 0.025, wave: 0.008 }, "wavy", 0.5)(h)] },

  // ───────────── Women's ─────────────
  pixie: { parts: (h) => [
    // Very short and choppy at the back and sides, a long side-swept fringe over one brow.
    sh({ bump: (th, a) => 0.014 + 0.012 * top(th) + 0.004 * lumps(th, a) + 0.03 * gauss(th - 0.95, 0.35) * gauss(a + 0.3, 0.5),
      line: (a) => lineShort(0.82, 2.18)(a) + 0.42 * gauss(a + 0.35, 0.42) + 0.05 * jag(a, 1.5), taper: 0.12 }, "short", 0.55)(h)] },
  bob: { parts: (h) => [
    // Blunt chin-length bob, straight-across bangs to the brows, ends curling under.
    sh({ bump: (th) => 0.018 + 0.01 * top(th), line: lineLong(1.32, 0.55), hang: hangOf(0.13, 0.19, 0.62), flare: 0.012, curlIn: 0.014, taper: 0.05 }, "straight", 0.34)(h)] },
  long: { parts: (h) => [
    // Very long, sleek and straight with a centre part, down the back.
    sh({ bump: (th, a) => 0.012 + 0.008 * top(th) - parting(th, a, 0, 0.01), line: lineLong(0.98), hang: (a) => hangOf(0.15, 0.55)(a) * (1 + 0.04 * jag(a)), flare: 0.035 }, "straight", 0.3)(h)] },
  ponytail: { parts: (h) => [
    sh({ bump: (th) => 0.009 + 0.005 * top(th), line: lineShort(0.92, 2.2), taper: 0.25 }, "slick", 0.34)(h),
    // Pulled back tight into a high ponytail at the crown, tied, swinging down the back.
    h ? null : swings(part(strand([V(0, 0.098, -0.088), V(0, 0.118, -0.125), V(0, 0.12, -0.16), V(0, 0.06, -0.205), V(0, -0.06, -0.215), V(0, -0.2, -0.2), V(0, -0.3, -0.185), V(0, -0.36, -0.17)], (t) => 0.036 * (1 - 0.75 * t ** 1.4) + 0.004, 0, 0.1, 56, 16), "straight", 0.34), 0.07),
    h ? null : part(tie(V(0, 0.117, -0.118), V(0, 0.1, -1), 0.03), "wrap", 0.5, true)] },
  bun: { parts: (h) => [
    sh({ bump: (th) => 0.009 + 0.005 * top(th), line: lineShort(0.92, 2.2), taper: 0.25 }, "slick", 0.36)(h),
    // A big round bun on top of the head, wound round, tied; a few loose wisps by the ears.
    h ? null : part(ball(0.064, 0, 0.17, -0.025, 0.78, 0.1), "wrap", 0.5),
    h ? null : part(tie(V(0, 0.142, -0.02), V(0, 1, 0.15), 0.048), "wrap", 0.5, true),
    part(merge([-1, 1].map((s) => strand([onHead(1.25, s * 1.05, HEAD + 0.004), onHead(1.5, s * 1.08, HEAD + 0.012), V(s * 0.14 * Math.sin(1.1), -0.06, 0.14 * Math.cos(1.1)), V(s * 0.125, -0.1, 0.07)], (t) => 0.006 * (1 - 0.6 * t), 0, 0.06, 24, 7))), "wavy", 0.45)] },
  braids: { parts: (h) => [
    sh({ bump: (th, a) => 0.012 + 0.006 * top(th) - parting(th, a, 0, 0.008, 0.035), line: lineShort(0.95, 2.15), taper: 0.3 }, "combed", 0.42)(h),
    // Each braid from behind the ear down onto the top of the shoulder, lying on it, over its front edge and down
    // the chest (clear of the shoulder and trunk all the way), tied off, a little tuft below the tie.
    ...[-1, 1].flatMap((s) => {
      const pts = [V(s * 0.13, 0.0, -0.06), V(s * 0.148, -0.085, -0.045), V(s * 0.145, -0.135, -0.005), V(s * 0.14, -0.15, 0.045), V(s * 0.135, -0.172, 0.088), V(s * 0.13, -0.22, 0.118), V(s * 0.126, -0.3, 0.124), V(s * 0.12, -0.39, 0.12)];
      return [part(strand(pts, (t) => 0.025 - 0.007 * t, 10, 0.12), "braid", 0.5),
        part(tie(V(s * 0.12, -0.39, 0.12), V(0, -1, 0), 0.017), "wrap", 0.5, true),
        part(strand([V(s * 0.12, -0.392, 0.12), V(s * 0.121, -0.42, 0.122), V(s * 0.122, -0.445, 0.124)], (t) => 0.016 + 0.004 * Math.sin(t * Math.PI) - 0.012 * t ** 2, 0, 0.06, 10, 10), "straight", 0.4)];
    })] },
  curls: { parts: (h) => [
    // A full mass of ringlet curls past the shoulders: the hanging part is itself made of ringlets — side by side
    // columns, each twisting (a spiral groove running round it) and ending in its own rounded tip — so the curls are
    // the hair, not springs hung on it.
    sh({ bump: (th, a) => 0.026 + 0.016 * top(th) + 0.009 * lumps(th, a) + 0.004 * fuzz(th, a, 14), line: lineLong(1.0),
      hang: (a) => { const b = hangOf(0.17, 0.27, 1.0)(a); return b > 0 ? b * (1 + 0.04 * jag(a)) + 0.035 * Math.sqrt(Math.abs(Math.sin(a * 15))) : 0; },
      flare: 0.04, wave: 0.004, ringlets: { n: 30, depth: 0.018, pitch: 0.03 } }, "curl", 0.62)(h)] },
  waves: { parts: (h) => [
    // Shoulder-length S-waves with a deep side part and volume on one side.
    sh({ bump: (th, a) => 0.016 + 0.012 * top(th) * (1 + 0.4 * Math.sin(a + 0.4)) - parting(th, a, -0.85, 0.012), line: lineLong(0.98, 0.35), hang: (a) => hangOf(0.15, 0.24, 0.7)(a) * (1 + 0.06 * jag(a)), flare: 0.03, wave: 0.016 }, "wavy", 0.42)(h)] },
  afroPuffs: { parts: (h) => [
    // Pulled up tight but still tightly coiled all over (the same coils as the puffs), a soft, slightly fuzzy surface.
    sh({ bump: (th, a) => 0.014 + 0.006 * top(th) + 0.0025 * fuzz(th, a, 16) - parting(th, a, 0, 0.008, 0.035), line: lineShort(0.95, 2.15), taper: 0.3 }, "coil", 0.88)(h),
    // Two big round puffs high on either side, tightly coiled, tied at their base.
    ...(h ? [] : [-1, 1].flatMap((s) => [part(puff(0.072, s * 0.105, 0.13, -0.02, 0.95, 0.06), "coil", 0.88), part(tie(V(s * 0.086, 0.107, -0.015), V(s * 0.6, 0.8, 0), 0.04), "wrap", 0.5, true)]))] },
  boxBraids: { parts: (h) => [
    sh({ bump: (th) => 0.012 + 0.006 * top(th), line: lineShort(0.95, 2.15), taper: 0.3 }, "braid", 0.55)(h),
    // Lots of thin braids from all over the head, long down the back (shorter where the shoulders are).
    swings(part(merge(Array.from({ length: 44 }, (_, k) => {
      const ring = k % 3, a0 = ((k / 44) * Math.PI * 2 + ring * 0.13), a = ((a0 + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(a) < 0.8) return null;
      const th = ring === 0 ? 1.2 : ring === 1 ? 0.8 : 0.45;
      if (h && th < HAT_TH - 0.1) return null;
      return strand(hanging(th, a, clearY(a, -0.55) - 0.03 * ((k * 7) % 3), 0.022 + ring * 0.009, 0.003), () => 0.0075, 14, 0.05, 40, 7);
    })), "braid", 0.55))] },
  shag: { parts: (h) => [
    // Choppy layers to the shoulders, curtain bangs parted in the middle sweeping out to the cheekbones.
    sh({ bump: (th, a) => 0.022 + 0.014 * top(th) + 0.005 * lumps(th, a) - parting(th, a, 0, 0.01, 0.05), line: (a) => lineLong(1.05, 0.5)(a) + 0.3 * gauss(Math.abs(a) - 0.45, 0.22) + 0.05 * jag(a, 1.4),
      hang: (a) => hangOf(0.15, 0.22, 0.6)(a) * (1 + 0.18 * jag(a, 1.3)), flare: 0.035, wave: 0.006, layers: 0.007, taper: 0.1 }, "wavy", 0.5)(h)] },
  sideShave: { parts: (h) => [shaved(undefined, { peak: 0.6, low: 0.15, width: 0.4 })(h),
    // One side shaved; the rest long, swept over to the other side and down past the shoulder blades at the back.
    sh({ bump: (th, a) => 0.014 + 0.02 * top(th) * (1 + 0.6 * Math.sin(a)) , line: (a) => a < 0 && a > -2.1 ? 0.95 + 0.25 * smooth((-a - 0.4) / 0.3) * (1 - smooth((-a - 1.7) / 0.35)) : lineLong(1.0, 0.35)(a),
      hang: (a) => a < -0.3 && a > -2.0 ? 0 : hangOf(0.17, 0.4, 0.6)(a) * smooth((a < 0 ? -a - 1.95 : 1) / 0.3), flare: 0.035 }, "straight", 0.34)(h)] },
  spaceBuns: { parts: (h) => [
    sh({ bump: (th, a) => 0.011 + 0.005 * top(th) - parting(th, a, 0, 0.009, 0.035), line: lineShort(0.94, 2.18), taper: 0.25 }, "combed", 0.4)(h),
    // Two little buns high on the head like ears, each wound round and tied.
    ...(h ? [] : [-1, 1].flatMap((s) => [part(ball(0.046, s * 0.085, 0.15, 0.0, 0.9, 0.08), "wrap", 0.48), part(tie(V(s * 0.07, 0.126, 0), V(s * 0.5, 0.86, 0), 0.03), "wrap", 0.5, true)]))] },
  halfUp: { parts: (h) => [
    // Long loose waves; the top half gathered into a small knot at the back of the crown.
    sh({ bump: (th, a) => 0.014 + 0.01 * top(th) - parting(th, a, 0.5, 0.008), line: lineLong(0.98), hang: (a) => hangOf(0.15, 0.4)(a) * (1 + 0.06 * jag(a)), flare: 0.04, wave: 0.012 }, "wavy", 0.4)(h),
    h ? null : part(ball(0.036, 0, 0.075, -0.155, 0.85, 0.07), "wrap", 0.45),
    h ? null : part(tie(V(0, 0.07, -0.135), V(0, 0.2, -1), 0.024), "wrap", 0.5, true)] },
  sideBraid: { parts: (h) => [
    // Everything swept over to the left into one thick braid lying over the left shoulder and down the chest.
    sh({ bump: (th, a) => 0.012 + 0.012 * top(th) * (1 + 0.5 * Math.sin(a)), line: lineShort(0.94, 2.15), taper: 0.3 }, "combed", 0.42)(h),
    part(strand([V(0.11, -0.01, -0.09), V(0.14, -0.07, -0.07), V(0.152, -0.125, -0.025), V(0.148, -0.148, 0.035), V(0.142, -0.172, 0.088), V(0.136, -0.225, 0.124), V(0.13, -0.31, 0.132), V(0.124, -0.42, 0.126)], (t) => 0.034 - 0.012 * t, 12, 0.15), "braid", 0.5),
    part(tie(V(0.124, -0.42, 0.126), V(0, -1, 0), 0.023), "wrap", 0.5, true),
    part(strand([V(0.124, -0.422, 0.126), V(0.125, -0.455, 0.128), V(0.126, -0.485, 0.13)], (t) => 0.022 + 0.005 * Math.sin(t * Math.PI) - 0.017 * t ** 2, 0, 0.06, 10, 10), "straight", 0.4)] },
};

/** Each texture kind's shine and depth. */
const LOOK: Record<HairTexKind, { aniso: number; normal: number }> = {
  stubble: { aniso: 0, normal: 0.6 }, short: { aniso: 0.35, normal: 1 }, combed: { aniso: 0.7, normal: 0.9 },
  slick: { aniso: 0.85, normal: 0.7 }, straight: { aniso: 0.85, normal: 0.7 }, wavy: { aniso: 0.7, normal: 1 },
  coil: { aniso: 0.2, normal: 0.85 }, curl: { aniso: 0.45, normal: 1.2 }, braid: { aniso: 0.5, normal: 1.3 }, wrap: { aniso: 0.6, normal: 1 },
};
const mats = new Map<string, THREE.Material>();
function hairMat(color: number, tex: HairTexKind, rough: number) {
  const key = `${color}|${tex}|${rough}`;
  let m = mats.get(key);
  if (!m) {
    const t = hairTex(tex), look = LOOK[tex];
    const phys = new THREE.MeshPhysicalMaterial({
      color: HAIR_COLORS[color]?.hex ?? "#3a2618", map: t.map, normalMap: t.normalMap, normalScale: new THREE.Vector2(look.normal, look.normal),
      roughness: rough, metalness: 0, side: THREE.DoubleSide, anisotropy: look.aniso, anisotropyRotation: 0,
      ...(t.alphaMap ? { alphaMap: t.alphaMap, transparent: true, depthWrite: false, vertexColors: true } : {}),
    });
    // (The inside of a hanging sheet is the side facing the head: in shadow, as real hair is underneath — lit like the
    // outside it showed as light slivers beside the face.)
    const inside = (sh: THREE.WebGLProgramParametersWithUniforms) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n if ( !gl_FrontFacing ) diffuseColor.rgb *= 0.38;");
    };
    phys.onBeforeCompile = inside;
    phys.customProgramCacheKey = () => "hair-in";
    if (t.alphaMap) {
      // (Shaved layers carry how thick the hairs grow in their vertex alpha: 0.5 is the painted stubble, more fills
      // in toward solid hair, less thins it out to bare skin — so a fade runs from the top's edge down to the skin.)
      phys.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <color_fragment>", "#if defined( USE_COLOR_ALPHA )\n diffuseColor.rgb *= vColor.rgb;\n#endif")
          .replace("#include <alphamap_fragment>", "#ifdef USE_ALPHAMAP\n diffuseColor.a *= clamp( texture2D( alphaMap, vAlphaMapUv ).g + vColor.a * 2.0 - 1.0, 0.0, 1.0 );\n#endif");
        inside(sh);
      };
      phys.customProgramCacheKey = () => "hair-fade";
    }
    m = phys;
    m.userData["shared"] = true; mats.set(key, m);
  }
  return m;
}
/** The same look, for hair that swings: its vertices below `uSwayTop` move by `uSway` per metre they hang (set per
 * person by hairSway, on their own copy of the material — the shader program is shared). */
const swayMats = new Map<string, THREE.Material>();
function swayMat(color: number, tex: HairTexKind, rough: number) {
  const key = `${color}|${tex}|${rough}`;
  let m = swayMats.get(key);
  if (!m) {
    const src = hairMat(color, tex, rough);
    m = src.clone(); m.onBeforeCompile = src.onBeforeCompile; m.customProgramCacheKey = src.customProgramCacheKey;
    m.userData["shared"] = true; swayMats.set(key, m);
  }
  return m;
}
const SWAY_VERTEX = /* glsl */ `
{
  // (Measured as the hair was built round its 0.14 ball: hairFit's squeeze undone near the head.)
  float swB = smoothstep( -0.05, -0.2, transformed.y );
  vec3 swK = mix( vec3( ${HEAD_FIT.sx}, ${HEAD_FIT.sy}, ${HEAD_FIT.sz} ), vec3( 1.0 ), swB );
  vec3 swO = vec3( 0.0, ${HEAD_AT[1]}, ${HEAD_AT[2]} ) * ( 1.0 - swB );
  vec3 swP = ( transformed - swO ) / swK;
  float swDep = max( 0.0, uSwayTop - transformed.y );
  float swW = smoothstep( 0.0, 0.07, swDep ) * smoothstep( 0.105, 0.13, length( swP.xz ) );
  swP += uSway * swDep * swW / swK;
  float swR = length( swP );
  if ( swW > 0.0 && swP.y > -0.14 && swR < 0.152 ) swP *= 0.152 / swR;
  transformed = swP * swK + swO;
}`;
function giveSway(m: THREE.Material, sway: { value: THREE.Vector3 }, top: number) {
  const base = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (sh, r) => {
    base(sh, r);
    sh.uniforms["uSway"] = sway; sh.uniforms["uSwayTop"] = { value: top };
    sh.vertexShader = "uniform vec3 uSway;\nuniform float uSwayTop;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>" + SWAY_VERTEX);
  };
  m.customProgramCacheKey = () => "hair-sway";
}

export type HairSway = { update: (head: THREE.Object3D, dt: number) => void; dispose: () => void };
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _iq = new THREE.Quaternion();
const _a = new THREE.Vector3(), _d = new THREE.Vector3(), _g = new THREE.Vector3(), _t = new THREE.Vector3(), _up = new THREE.Vector3(), _qv = new THREE.Vector3(), _acc = new THREE.Vector3();
/**
 * Long hair moving with the person (like a skirt with the legs): a pendulum hangs from the back of the head — its
 * rest straight down (mostly by gravity, so it hangs down when the head tips), pulled after the head on a damped
 * spring with a little air drag, so it swings when they start, stop, turn or bob and streams back when they run. Its
 * lean (per metre of length) bends every swinging part below its top, kept off the head. Null when nothing swings.
 */
export function hairSway(objs: readonly THREE.Object3D[]): HairSway | null {
  const meshes: THREE.Mesh[] = [];
  for (const o of objs) o.traverse((c) => { const m = c as THREE.Mesh; if (m.isMesh && typeof m.userData["swayTop"] === "number") meshes.push(m); });
  if (!meshes.length) return null;
  const sway = { value: new THREE.Vector3() }, own: THREE.Material[] = [];
  for (const m of meshes) {
    const c = (m.material as THREE.Material).clone(); c.userData = {};
    giveSway(c, sway, m.userData["swayTop"] as number);
    m.material = c; own.push(c);
  }
  const L = 0.3, K = 70, C = 7, CW = 3.2;
  const T = new THREE.Vector3(), Tv = new THREE.Vector3(), lastQ = new THREE.Vector3();
  let fresh = true;
  return {
    update(head, dt) {
      head.updateWorldMatrix(true, false);
      _m.copy(head.matrixWorld); _m.decompose(_p, _q, _s);
      _iq.copy(_q).invert();
      _a.set(0, 0, -0.1).applyQuaternion(_q).add(_p);
      _up.set(0, 1, 0).applyQuaternion(_q);
      _d.set(0, -1, 0).applyQuaternion(_q).multiplyScalar(0.15).add(_g.set(0, -0.85, 0)).normalize();
      _t.copy(_a).addScaledVector(_d, L);
      if (fresh || T.distanceTo(_t) > 1.5 || !(dt > 0)) { T.copy(_t); Tv.set(0, 0, 0); lastQ.copy(_t); fresh = false; }
      const h = Math.min(0.05, Math.max(0, dt)), n = h > 0.02 ? 3 : 2;
      _qv.copy(_t).sub(lastQ).divideScalar(Math.max(h, 1e-4)); lastQ.copy(_t);
      for (let i = 0; i < n; i++) {
        const st = h / n;
        _acc.copy(T).sub(_t).multiplyScalar(-K).addScaledVector(_g.copy(Tv).sub(_qv), -C).addScaledVector(Tv, -CW);
        Tv.addScaledVector(_acc, st); T.addScaledVector(Tv, st);
      }
      // Its lean, in the head's frame: where the pendulum hangs, less straight down the head.
      const off = sway.value.copy(T).sub(_a).divideScalar(L).applyQuaternion(_iq);
      off.y += 1;
      off.z = Math.min(off.z, 0.02); // (never swung forward: it trails behind, into the back of the neck never)
      if (off.length() > 0.9) off.setLength(0.9);
      // (Lying down — a bed, the ground — it stays as it's built.)
      off.multiplyScalar(smooth((_up.y - 0.25) / 0.4));
    },
    dispose() { for (const m of own) m.dispose(); },
  };
}

const tieMat = new THREE.MeshStandardMaterial({ color: "#1c1a1d", roughness: 0.55 });
tieMat.userData["shared"] = true;
const geos = new Map<string, Part[]>();
/** The haircut's meshes for the head (shared geometry per style; the caller must not dispose them). */
/** How far down (head-relative) the head's squeeze lasts before hair is back at its built size (hanging hair). */
const fitBlend = (y: number) => smooth((-0.05 - y) / 0.15);
/** The hair was built round a 0.14 ball; the head is a real-sized one (bodyShape HEAD_FIT). Fits it on: on the head
 * squeezed to the head's shape (and moved to its middle), easing back to its built size and place below the jaw, so
 * hair hanging onto the shoulders and back still reaches them as built. */
export function fitHairY(y: number, sy: number = HEAD_FIT.sy) {
  return y >= 0 ? HEAD_AT[1] + y * sy : y + HEAD_AT[1] * (1 - smooth(-y / 0.14));
}
function fitHair(g: THREE.BufferGeometry, female: boolean) {
  const p = g.getAttribute("position") as THREE.BufferAttribute, n = g.getAttribute("normal") as THREE.BufferAttribute | undefined, v = new THREE.Vector3();
  const F = headFitOf(female);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), b = fitBlend(y), kx = F.sx + (1 - F.sx) * b, kz = F.sz + (1 - F.sz) * b;
    const ky = (fitHairY(y + 0.001, F.sy) - fitHairY(y - 0.001, F.sy)) / 0.002;
    p.setXYZ(i, x * kx, fitHairY(y, F.sy), z * kz + HEAD_AT[2] * (1 - b));
    // (Normals the other way round: a squeezed direction's normal leans toward it.)
    if (n) { v.set(n.getX(i) / kx, n.getY(i) / ky, n.getZ(i) / kz).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  }
  p.needsUpdate = true; if (n) n.needsUpdate = true;
  g.computeBoundingSphere(); g.computeBoundingBox();
}

export function buildHair(h: Hair, hatted: boolean): THREE.Mesh[] {
  const def = SHAPES[h.style];
  if (!def) return [];
  const key = `${h.style}|${hatted ? 1 : 0}`;
  let ps = geos.get(key);
  if (!ps) {
    ps = def.parts(hatted).filter((p): p is Part => !!p);
    const female = hairStyle(h.style)?.gender === "female";
    for (const p of ps) { fitHair(p.g, female); if (p.sway !== undefined) p.sway = fitHairY(p.sway); }
    for (const p of ps) p.g.userData["shared"] = true;
    geos.set(key, ps);
  }
  return ps.map((p) => {
    const o = new THREE.Mesh(p.g, p.tie ? tieMat : p.sway !== undefined ? swayMat(h.color, p.tex, p.rough ?? 0.5) : hairMat(h.color, p.tex, p.rough ?? 0.5));
    if (p.sway !== undefined) o.userData["swayTop"] = p.sway;
    o.name = "hair"; o.castShadow = !p.tie; o.receiveShadow = true;
    // (The shaved layer is see-through between hairs: drawn after the head.)
    if (p.tex === "stubble") o.renderOrder = 1;
    return o;
  });
}
