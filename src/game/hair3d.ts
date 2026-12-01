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
import { HAIR_COLORS, type Hair } from "./hair";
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
  return smooth((t - start) / 0.45) * (side + (back - side) * smooth((t - 1.75) / 0.9));
};
/** Where a fade's top ends: the hairline at the front, `side` over the temples and round the back. */
const fadeLine = (side = 1.2) => (a: number) => Math.min(lineShort()(a), 0.95 + (side - 0.95) * smooth((Math.abs(a) - 0.35) / 0.5));
const top = (th: number, p = 1) => Math.cos(Math.min(th, Math.PI / 2)) ** p;

function shell(s: Shape, hatted: boolean): THREE.BufferGeometry | null {
  const segs = 64, rings = 40, fold = 6, start = hatted ? HAT_TH : 0, tw = s.taper ?? 0.3;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let any = false;
  for (let j = 0; j <= segs; j++) {
    const a = -Math.PI + (j / segs) * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a);
    const end = s.line(a), hang = s.hang ? Math.max(0, s.hang(a)) : 0;
    const capLen = Math.max(0, end - start) * HEAD, total = capLen + hang;
    if (total > 0.002) any = true;
    // (Where nothing hangs on, the cap's end thins down onto the scalp, so its edge lies on the head with no lip or
    // gap under it.)
    const taper = 1 - smooth(hang / 0.04);
    let hx = 0, hy = 0, hz = 0;
    for (let i = 0; i <= rings; i++) {
      const d = (i / rings) * total;
      let x: number, y: number, z: number;
      if (d <= capLen || hang <= 0) {
        const th = start + (capLen > 0 ? (d / capLen) * (end - start) : 0);
        const r = HEAD + Math.max(0.0038, Math.max(0, s.bump(th, a)) * (1 - taper * smooth((th - (end - tw)) / tw) * 0.94));
        x = Math.sin(th) * sa * r; y = Math.cos(th) * r; z = Math.sin(th) * ca * r;
      } else {
        // Straight down from the cap's edge, spreading a little (waving, stepping in layers, curling in at the end).
        const e = d - capLen, f = e / hang, r0 = HEAD + Math.max(0, s.bump(end, a));
        const rr = r0 * Math.sin(end) + (s.flare ?? 0) * Math.sqrt(f) + (s.wave ?? 0) * Math.sin(e * 38 + a * 2)
          + (s.layers ?? 0) * ((f * 3) % 1) - (s.curlIn ?? 0) * smooth((f - 0.75) / 0.25);
        x = sa * rr; y = Math.cos(end) * r0 - e; z = ca * rr;
      }
      pos.push(x, y, z); uv.push(j / segs * 6, (i / rings) * (total / 0.1));
      hx = x; hy = y; hz = z;
    }
    // (The hem turns in under itself to the head — or the neck, below the head — so from underneath the hair is
    // closed: its underside shows, never a hollow between it and the head.)
    const hr = Math.hypot(hx, hz), folds = hang > 0.005;
    const ty = folds ? Math.min(hy + 0.012, 0.02) : hy, tr = folds ? Math.max(0.074, Math.sqrt(Math.max(0, HEAD * HEAD - ty * ty)) + 0.002) : hr;
    for (let k = 1; k <= fold; k++) {
      const f = k / fold, rr = hr + (Math.min(tr, hr) - hr) * f, yy = hy + (ty - hy) * Math.sin(f * Math.PI / 2) - 0.006 * Math.sin(f * Math.PI);
      pos.push(sa * rr, yy, ca * rr); uv.push(j / segs * 6, total / 0.1 + f * 0.5);
    }
  }
  if (!any) return null;
  const R = rings + fold;
  for (let j = 0; j < segs; j++) for (let i = 0; i < R; i++) {
    const p = j * (R + 1) + i, q = (j + 1) * (R + 1) + i;
    idx.push(p, q, p + 1, q, q + 1, p + 1);
  }
  return finish(pos, uv, idx);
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
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) { const p = i * (m + 1) + k, q = p + m + 1; idx.push(p, q, p + 1, q, q + 1, p + 1); }
  // A closed tip: the last ring drawn in to its middle.
  const c = curve.getPointAt(1), last = n * (m + 1), tip = pos.length / 3;
  pos.push(c.x, c.y, c.z); uv.push(0.5, len / tile);
  for (let k = 0; k < m; k++) idx.push(last + k, tip, last + k + 1);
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
      const p = dir.multiplyScalar(HEAD + 0.001 + h(uu) * Math.sqrt(Math.max(0, 1 - x * x)));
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

type Part = { g: THREE.BufferGeometry; tex: HairTexKind; rough?: number; tie?: boolean };
type Def = { parts: (hatted: boolean) => (Part | null)[] };
const sh = (s: Shape, tex: HairTexKind, rough?: number) => (hatted: boolean): Part | null => { const g = shell(s, hatted); return g ? { g, tex, ...(rough !== undefined ? { rough } : {}) } : null; };
/** The shaved layer: tiny hairs over the whole hairline (the scalp showing between them). */
const shaved = (line = lineShort(1.0, 2.12)) => sh({ bump: () => 0.0024, line, taper: 0.01 }, "stubble", 0.9);
const merge = (gs: (THREE.BufferGeometry | null)[]) => { const ok = gs.filter((g): g is THREE.BufferGeometry => !!g); return ok.length ? mergeGeometries(ok) : null; };
const part = (g: THREE.BufferGeometry | null, tex: HairTexKind, rough?: number, isTie = false): Part | null => g ? { g, tex, ...(rough !== undefined ? { rough } : {}), ...(isTie ? { tie: true } : {}) } : null;
/** A parting (a groove) at azimuth pa, running from the hairline back over the top. */
const parting = (th: number, a: number, pa: number, d = 0.01, w = 0.045) => d * gauss(a - pa, w) * smooth((1.45 - th) / 0.3);

const SHAPES: Record<string, Def> = {
  // ───────────── Men's ─────────────
  buzz: { parts: (h) => [shaved(lineShort(1.0, 2.12, 0.14))(h)] },
  crew: { parts: (h) => [shaved()(h),
    // A short textured top, a touch longer at the front, faded into the shaved sides.
    sh({ bump: (th, a) => 0.006 + 0.016 * top(th, 2) + 0.006 * gauss(th - 0.6, 0.3) * gauss(a, 0.7), line: fadeLine(1.15), taper: 0.25 }, "short", 0.62)(h)] },
  sidePart: { parts: (h) => [
    // Classic: a hard part on the left, everything combed over to the right with volume, tapered over the ears.
    sh({ bump: (th, a) => (0.008 + 0.024 * top(th) * (1 + 0.45 * Math.sin(-a - 0.3))) * (1 - 0.6 * smooth((th - 1.35) / 0.4)) - parting(th, a, 0.95, 0.03, 0.035), line: lineShort(0.98, 2.1), taper: 0.32 }, "combed", 0.45)(h)] },
  quiff: { parts: (h) => [shaved()(h),
    // Short sides; the front swept up high and back over itself.
    sh({ bump: (th, a) => 0.008 + 0.012 * top(th) + 0.075 * gauss(th - 0.7, 0.3) * gauss(a, 0.55) * smooth((th - 0.3) / 0.35) + 0.02 * gauss(th - 0.95, 0.12) * gauss(a, 0.5), line: fadeLine(1.12), taper: 0.18 }, "combed", 0.42)(h)] },
  slick: { parts: (h) => [
    // Glossy, combed straight back from the forehead, comb grooves running back, long at the nape.
    sh({ bump: (th, a) => 0.012 + 0.01 * top(th) - 0.0035 * Math.abs(Math.sin(a * 26)) * smooth((1.6 - th) / 0.5), line: lineShort(0.9, 2.38, 0.16), taper: 0.25 }, "slick", 0.26)(h)] },
  curlyTop: { parts: (h) => [shaved()(h),
    sh({ bump: (th, a) => 0.02 + 0.02 * top(th, 1.5) + 0.006 * lumps(th, a), line: fadeLine(1.1), taper: 0.2 }, "coil", 0.78)(h),
    // Curls piled on top: little clumps.
    h ? null : part(merge(Array.from({ length: 46 }, (_, k) => {
      const t = (k + 0.5) / 46, th = Math.acos(1 - t * (1 - Math.cos(0.95))), a = k * 2.39996;
      const p = onHead(th, a, HEAD + 0.028 + 0.012 * top(th));
      return ball(0.016 + 0.006 * ((k * 7) % 3) / 2, p.x, p.y, p.z, 1, 0.05);
    })), "coil", 0.8)] },
  afro: { parts: (h) => [
    // Big and round, tightly coiled, lumpy, a rounded shape well off the head all round.
    sh({ bump: (th, a) => 0.07 + 0.035 * top(th, 0.8) + 0.012 * lumps(th, a) - 0.025 * gauss(a, 0.5) * smooth((th - 0.8) / 0.4), line: lineShort(1.0, 2.15), taper: 0.35 }, "coil", 0.85)(h)] },
  manBun: { parts: (h) => [shaved()(h),
    // An undercut: the top grown long, pulled straight back into a bun at the back of the crown, tied.
    sh({ bump: (th) => 0.011 + 0.006 * top(th), line: fadeLine(1.32), taper: 0.18 }, "combed", 0.38)(h),
    h ? null : part(ball(0.047, 0, 0.095, -0.13, 0.88, 0.09), "wrap", 0.5),
    h ? null : part(tie(V(0, 0.083, -0.105), V(0, 0.45, -1), 0.032), "wrap", 0.5, true)] },
  mohawk: { parts: (h) => [shaved(lineShort(1.0, 2.12, 0.14))(h),
    // Shaved sides; one tall spiked strip from the forehead over the crown to the nape.
    part(ridge(0, 0.95, -2.1, (u) => 0.16 * (1 - 0.35 * u), (u) => (0.085 * (1 - u) ** 0.6 + 0.012) * (0.72 + 0.28 * Math.abs(Math.sin(u * Math.PI * 9))), h, 0.06), "short", 0.6)] },
  spiky: { parts: (h) => [
    sh({ bump: (th) => 0.01 + 0.012 * top(th), line: lineShort(0.98, 2.1), taper: 0.3 }, "short", 0.55)(h),
    // Gelled spikes all over the top, pointing out and a little back.
    h ? null : part(merge(Array.from({ length: 58 }, (_, k) => {
      const t = (k + 0.5) / 58, th = Math.acos(1 - t * (1 - Math.cos(1.2))), a = k * 2.39996, len = 0.035 + 0.02 * ((k * 5) % 4) / 3;
      const out = onHead(th + 0.12, a, 1).normalize(), g = new THREE.ConeGeometry(0.014, len, 7, 1);
      g.translate(0, len / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), out));
      const p = onHead(th, a, HEAD + 0.008); g.translate(p.x, p.y, p.z);
      return g;
    })), "short", 0.5)] },
  frenchCrop: { parts: (h) => [shaved()(h),
    // Textured short top brushed forward to a blunt, straight fringe low on the forehead.
    sh({ bump: (th, a) => 0.016 + 0.006 * top(th) + 0.004 * lumps(th, a), line: (a) => Math.min(fadeLine(1.18)(a), 0.95) + 0.27 * gauss(a, 0.55), taper: 0.05 }, "short", 0.6)(h)] },
  mullet: { parts: (h) => [
    // Short at the front and sides, long down the back to the shoulders, feathered.
    sh({ bump: (th, a) => 0.012 + 0.014 * top(th) + 0.006 * smooth((Math.abs(a) - 2) / 0.6), line: (a) => lineShort(0.95, 2.1)(a) + (Math.PI / 2 - lineShort(0.95, 2.1)(a)) * smooth((Math.abs(a) - 1.7) / 0.4),
      hang: (a) => 0.2 * smooth((Math.abs(a) - 1.85) / 0.4) * (1 + 0.15 * jag(a, 2)), flare: 0.02, wave: 0.006 }, "combed", 0.5)(h)] },
  locs: { parts: (h) => [
    sh({ bump: (th) => 0.012 + 0.008 * top(th), line: lineShort(0.98, 2.15), taper: 0.3 }, "coil", 0.8)(h),
    // Ropes of locked hair from all over the head, hanging round it (shorter by the face and over the shoulders).
    part(merge(Array.from({ length: 34 }, (_, k) => {
      const ring = k < 14 ? 0 : k < 26 ? 1 : 2, i = ring === 0 ? k : ring === 1 ? k - 14 : k - 26, n = ring === 0 ? 14 : ring === 1 ? 12 : 8;
      const a = (ring === 2 ? 0 : 0.4) + ((i + 0.5) / n) * Math.PI * 2 * (ring === 2 ? 1 : 1) + ring * 0.2;
      const aa = ((a + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(aa) < 0.75) return null;
      const th = ring === 0 ? 1.15 : ring === 1 ? 0.75 : 0.35;
      if (h && th < HAT_TH - 0.1) return null;
      return strand(hanging(th, aa, clearY(aa, -0.42) * (0.85 + 0.15 * ((k * 3) % 5) / 4), 0.03 + ring * 0.012, 0.004), (t) => 0.013 - 0.002 * t, 0, 0.08, 28, 9);
    })), "coil", 0.82)] },
  cornrows: { parts: (h) => [shaved()(h),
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
    sh({ bump: (th) => 0.018 + 0.01 * top(th), line: lineLong(1.32, 0.55), hang: hangOf(0.13, 0.12, 0.62), flare: 0.012, curlIn: 0.014, taper: 0.05 }, "straight", 0.34)(h)] },
  long: { parts: (h) => [
    // Very long, sleek and straight with a centre part, down the back.
    sh({ bump: (th, a) => 0.012 + 0.008 * top(th) - parting(th, a, 0, 0.01), line: lineLong(0.98), hang: (a) => hangOf(0.15, 0.55)(a) * (1 + 0.04 * jag(a)), flare: 0.035 }, "straight", 0.3)(h)] },
  ponytail: { parts: (h) => [
    sh({ bump: (th) => 0.009 + 0.005 * top(th), line: lineShort(0.92, 2.2), taper: 0.25 }, "slick", 0.34)(h),
    // Pulled back tight into a high ponytail at the crown, tied, swinging down the back.
    h ? null : part(strand([V(0, 0.115, -0.1), V(0, 0.12, -0.16), V(0, 0.06, -0.205), V(0, -0.06, -0.215), V(0, -0.2, -0.2), V(0, -0.3, -0.185), V(0, -0.36, -0.17)], (t) => 0.036 * (1 - 0.75 * t ** 1.4) + 0.004, 0, 0.1, 56, 16), "straight", 0.34),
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
    sh({ bump: (th, a) => 0.026 + 0.016 * top(th) + 0.007 * lumps(th, a), line: lineLong(1.0), hang: hangOf(0.1, 0.16), flare: 0.04, wave: 0.008 }, "curl", 0.6)(h),
    // Full spiral ringlets falling from under the crown all round the sides and back, in two layers.
    part(merge(Array.from({ length: 34 }, (_, k) => {
      const layer = k % 2, i = Math.floor(k / 2), sgn = i % 2 ? -1 : 1, a = sgn * (0.95 + (Math.floor(i / 2) / 8) * (Math.PI - 0.95)) + layer * 0.09 * sgn;
      const endY = clearY(a, -0.4) - 0.03 * ((k * 7) % 3) + layer * 0.04, top0 = 0.02 - 0.06 * smooth((Math.abs(a) - 1.1) / 1.2), r0 = HEAD + 0.035 + layer * 0.02;
      const pts: THREE.Vector3[] = [];
      // (Turns as close as the strand is thick, so each ringlet reads as one coiled lock, not a spring.)
      const turns = Math.max(4, Math.round((top0 - endY) / 0.021));
      for (let s = 0; s <= turns * 12; s++) {
        const t = s / (turns * 12), y = top0 + (endY - top0) * t, an = t * Math.PI * 2 * turns + k * 1.7, rc = 0.012 * (0.55 + 0.45 * smooth(t * 3));
        const c = V(Math.sin(a) * r0, y, Math.cos(a) * r0), side = V(Math.cos(a), 0, -Math.sin(a)), out = V(Math.sin(a), 0, Math.cos(a));
        pts.push(c.add(side.multiplyScalar(Math.cos(an) * rc)).add(out.multiplyScalar(Math.sin(an) * rc * 0.8)));
      }
      return strand(pts, (t) => 0.0118 - 0.003 * t, 0, 0.05, turns * 10, 8);
    })), "curl", 0.55)] },
  waves: { parts: (h) => [
    // Shoulder-length S-waves with a deep side part and volume on one side.
    sh({ bump: (th, a) => 0.016 + 0.012 * top(th) * (1 + 0.4 * Math.sin(a + 0.4)) - parting(th, a, -0.85, 0.012), line: lineLong(0.98, 0.35), hang: (a) => hangOf(0.15, 0.24, 0.7)(a) * (1 + 0.06 * jag(a)), flare: 0.03, wave: 0.016 }, "wavy", 0.42)(h)] },
  afroPuffs: { parts: (h) => [
    sh({ bump: (th, a) => 0.012 + 0.006 * top(th) - parting(th, a, 0, 0.008, 0.035), line: lineShort(0.95, 2.15), taper: 0.3 }, "combed", 0.5)(h),
    // Two big round puffs high on either side, tightly coiled, tied at their base.
    ...(h ? [] : [-1, 1].flatMap((s) => [part(ball(0.072, s * 0.105, 0.13, -0.02, 0.95, 0.06), "coil", 0.85), part(tie(V(s * 0.086, 0.107, -0.015), V(s * 0.6, 0.8, 0), 0.04), "wrap", 0.5, true)]))] },
  boxBraids: { parts: (h) => [
    sh({ bump: (th) => 0.012 + 0.006 * top(th), line: lineShort(0.95, 2.15), taper: 0.3 }, "braid", 0.55)(h),
    // Lots of thin braids from all over the head, long down the back (shorter where the shoulders are).
    part(merge(Array.from({ length: 44 }, (_, k) => {
      const ring = k % 3, a0 = ((k / 44) * Math.PI * 2 + ring * 0.13), a = ((a0 + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(a) < 0.8) return null;
      const th = ring === 0 ? 1.2 : ring === 1 ? 0.8 : 0.45;
      if (h && th < HAT_TH - 0.1) return null;
      return strand(hanging(th, a, clearY(a, -0.55) - 0.03 * ((k * 7) % 3), 0.022 + ring * 0.009, 0.003), () => 0.0075, 14, 0.05, 40, 7);
    })), "braid", 0.55)] },
  shag: { parts: (h) => [
    // Choppy layers to the shoulders, curtain bangs parted in the middle sweeping out to the cheekbones.
    sh({ bump: (th, a) => 0.022 + 0.014 * top(th) + 0.005 * lumps(th, a) - parting(th, a, 0, 0.01, 0.05), line: (a) => lineLong(1.05, 0.5)(a) + 0.3 * gauss(Math.abs(a) - 0.45, 0.22) + 0.05 * jag(a, 1.4),
      hang: (a) => hangOf(0.15, 0.22, 0.6)(a) * (1 + 0.18 * jag(a, 1.3)), flare: 0.035, wave: 0.006, layers: 0.007, taper: 0.1 }, "wavy", 0.5)(h)] },
  sideShave: { parts: (h) => [shaved()(h),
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
  coil: { aniso: 0.15, normal: 1.4 }, curl: { aniso: 0.45, normal: 1.2 }, braid: { aniso: 0.5, normal: 1.3 }, wrap: { aniso: 0.6, normal: 1 },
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
      ...(t.alphaMap ? { alphaMap: t.alphaMap, transparent: true, depthWrite: false } : {}),
    });
    m = phys;
    m.userData["shared"] = true; mats.set(key, m);
  }
  return m;
}
const tieMat = new THREE.MeshStandardMaterial({ color: "#1c1a1d", roughness: 0.55 });
tieMat.userData["shared"] = true;
const geos = new Map<string, Part[]>();
/** The haircut's meshes for the head (shared geometry per style; the caller must not dispose them). */
export function buildHair(h: Hair, hatted: boolean): THREE.Mesh[] {
  const def = SHAPES[h.style];
  if (!def) return [];
  const key = `${h.style}|${hatted ? 1 : 0}`;
  let ps = geos.get(key);
  if (!ps) {
    ps = def.parts(hatted).filter((p): p is Part => !!p);
    for (const p of ps) p.g.userData["shared"] = true;
    geos.set(key, ps);
  }
  return ps.map((p) => {
    const o = new THREE.Mesh(p.g, p.tie ? tieMat : hairMat(h.color, p.tex, p.rough ?? 0.5));
    o.name = "hair"; o.castShadow = !p.tie; o.receiveShadow = true;
    // (The shaved layer is see-through between hairs: drawn after the head.)
    if (p.tex === "stubble") o.renderOrder = 1;
    return o;
  });
}
