// Hair on the head (three): every style is one shell round the head (a sphere of 0.14 at the head's middle, the
// face toward +z) — from the crown down to its hairline (high over the forehead, over the ears at the sides, the nape
// at the back) and, for longer styles, on straight down from there (shorter by the face and the shoulders, longest
// down the back) — shaped by the style's volume, plus extra pieces (a bun, a ponytail, braids, a quiff). Under a hat
// only what shows below its band is built. Every mesh is named "hair" (the raised hood hides them).
import * as THREE from "three";
import { HAIR_COLORS, type Hair } from "./hair";

const HEAD = 0.14;
const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

type Shape = {
  /** Extra thickness over the head at (polar angle from the top, azimuth from the front). */
  bump: (th: number, a: number) => number;
  /** Where the cap ends (polar angle) at an azimuth. */
  line: (a: number) => number;
  /** How far it hangs on straight down below the cap (0: none), and how much it spreads out on the way. */
  hang?: (a: number) => number; flare?: number; wave?: number; curlIn?: number;
};
/** The usual hairline: high on the forehead, over the ears at the sides, down to the nape at the back. */
const lineShort = (front = 0.95, back = 2.15) => (a: number) => { const t = Math.abs(a) / Math.PI; return front + (back - front) * t; };
/** A hairline for hanging styles: the fringe at the front, the equator everywhere else (the hang starts there). */
const lineLong = (fringe: number) => (a: number) => fringe + (Math.PI / 2 - fringe) * smooth((Math.abs(a) - 0.45) / 0.55);
/** How long a hanging style is round the head: nothing at the face, `side` by the ears (above the shoulders),
 * `back` down the back. */
const hangOf = (side: number, back: number) => (a: number) => {
  const t = Math.abs(a);
  return smooth((t - 0.95) / 0.45) * (side + (back - side) * smooth((t - 1.75) / 0.9));
};

function shell(s: Shape, hatted: boolean): THREE.BufferGeometry {
  const segs = 48, rings = 34, fold = 6, start = hatted ? 1.42 : 0;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= segs; j++) {
    const a = -Math.PI + (j / segs) * Math.PI * 2, sa = Math.sin(a), ca = Math.cos(a);
    const end = s.line(a), hang = s.hang ? s.hang(a) : 0;
    const capLen = Math.max(0, end - start) * HEAD, total = capLen + hang;
    // (Where nothing hangs on, the cap's last 0.3 rad thins down onto the scalp, so its edge lies on the head with no
    // lip or gap under it.)
    const taper = 1 - smooth(hang / 0.04);
    let hx = 0, hy = 0, hz = 0;
    for (let i = 0; i <= rings; i++) {
      const d = (i / rings) * total;
      let x: number, y: number, z: number;
      if (d <= capLen || hang <= 0) {
        const th = start + (capLen > 0 ? (d / capLen) * (end - start) : 0);
        const r = HEAD + s.bump(th, a) * (1 - taper * smooth((th - (end - 0.3)) / 0.3) * 0.94);
        x = Math.sin(th) * sa * r; y = Math.cos(th) * r; z = Math.sin(th) * ca * r;
      } else {
        // Straight down from the cap's edge, spreading a little (and waving, curling in at the ends).
        const e = d - capLen, f = e / hang, r0 = HEAD + s.bump(end, a);
        const rr = r0 * Math.sin(end) + (s.flare ?? 0) * Math.sqrt(f) + (s.wave ?? 0) * Math.sin(e * 38 + a * 2) - (s.curlIn ?? 0) * smooth((f - 0.75) / 0.25);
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
  const R = rings + fold;
  for (let j = 0; j < segs; j++) for (let i = 0; i < R; i++) {
    const p = j * (R + 1) + i, q = (j + 1) * (R + 1) + i;
    idx.push(p, q, p + 1, q, q + 1, p + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** A tube along points (a ponytail, a braid), its radius from `r(t)`. */
function strand(pts: THREE.Vector3[], r: (t: number) => number, twist = 0): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts), n = 40, m = 14;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const frames = curve.computeFrenetFrames(n, false);
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = curve.getPointAt(t), N = frames.normals[i]!, B = frames.binormals[i]!;
    // (Braids: the radius pulses three times per cross-over, so it reads as plaited.)
    const rr = r(t) * (twist ? 0.85 + 0.15 * Math.abs(Math.sin(t * twist * Math.PI)) : 1);
    for (let k = 0; k <= m; k++) {
      const an = (k / m) * Math.PI * 2;
      pos.push(c.x + (N.x * Math.cos(an) + B.x * Math.sin(an)) * rr, c.y + (N.y * Math.cos(an) + B.y * Math.sin(an)) * rr, c.z + (N.z * Math.cos(an) + B.z * Math.sin(an)) * rr);
      uv.push(k / m * 2, t * 4);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < m; k++) { const p = i * (m + 1) + k, q = p + m + 1; idx.push(p, q, p + 1, q, q + 1, p + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const ball = (r: number, x: number, y: number, z: number, sy = 1) => { const g = new THREE.SphereGeometry(r, 20, 14); g.scale(1, sy, 1); g.translate(x, y, z); return g; };
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const gauss = (x: number, w: number) => Math.exp(-(x * x) / (w * w));
const curly = (k: number) => (th: number, a: number) => k * Math.sin(a * 9) * Math.sin(th * 11);

const SHAPES: Record<string, () => { shape: Shape; extra?: (hatted: boolean) => THREE.BufferGeometry[] }> = {
  buzz: () => ({ shape: { bump: () => 0.004, line: lineShort(1.0, 2.1) } }),
  crew: () => ({ shape: { bump: (th) => 0.008 + 0.016 * Math.cos(Math.min(th, Math.PI / 2)) ** 2, line: lineShort() } }),
  sidePart: () => ({ shape: { bump: (th, a) => 0.012 + 0.022 * Math.cos(Math.min(th, Math.PI / 2)) * (1 + 0.35 * Math.sin(a)) - 0.008 * gauss(a + 0.9, 0.08) * gauss(th - 0.6, 0.5), line: lineShort() } }),
  quiff: () => ({ shape: { bump: (th, a) => 0.01 + 0.012 * Math.cos(Math.min(th, Math.PI / 2)) + 0.06 * gauss(th - 0.55, 0.32) * gauss(a, 0.6), line: lineShort(0.9) } }),
  slick: () => ({ shape: { bump: (th) => 0.011 + 0.008 * Math.cos(Math.min(th, Math.PI / 2)), line: lineShort(0.92, 2.3) } }),
  curlyTop: () => ({ shape: { bump: (th, a) => 0.006 + 0.04 * Math.cos(Math.min(th, Math.PI / 2)) ** 1.5 + curly(0.009)(th, a) * Math.cos(Math.min(th, 1.5)), line: lineShort() } }),
  afro: () => ({ shape: { bump: (th, a) => 0.055 + 0.03 * Math.cos(Math.min(th, Math.PI / 2)) + curly(0.008)(th, a), line: lineShort(0.98, 2.15) } }),
  manBun: () => ({ shape: { bump: (th) => 0.01 + 0.006 * Math.cos(Math.min(th, Math.PI / 2)), line: lineShort(0.92, 2.2) }, extra: (hatted) => hatted ? [] : [ball(0.05, 0, 0.12, -0.1, 0.85)] }),
  pixie: () => ({ shape: { bump: (th, a) => 0.016 + 0.014 * Math.cos(Math.min(th, Math.PI / 2)) + 0.03 * gauss(th - 0.75, 0.3) * gauss(a - 0.35, 0.5), line: (a) => lineShort(0.82, 2.15)(a) + 0.12 * gauss(a + 0.4, 0.4) } }),
  bob: () => ({ shape: { bump: (th) => 0.016 + 0.01 * Math.cos(Math.min(th, Math.PI / 2)), line: lineLong(0.95), hang: hangOf(0.15, 0.15), flare: 0.012, curlIn: 0.012 } }),
  long: () => ({ shape: { bump: (th) => 0.014 + 0.008 * Math.cos(Math.min(th, Math.PI / 2)), line: lineLong(0.98), hang: hangOf(0.15, 0.48), flare: 0.04 } }),
  ponytail: () => ({ shape: { bump: (th) => 0.01 + 0.006 * Math.cos(Math.min(th, Math.PI / 2)), line: lineShort(0.92, 2.2) },
    extra: () => [ball(0.03, 0, 0.06, -0.15), strand([V(0, 0.06, -0.15), V(0, 0.03, -0.21), V(0, -0.1, -0.22), V(0, -0.25, -0.19), V(0, -0.36, -0.18)], (t) => 0.034 - 0.02 * t)] }),
  bun: () => ({ shape: { bump: (th) => 0.01 + 0.006 * Math.cos(Math.min(th, Math.PI / 2)), line: lineShort(0.92, 2.2) }, extra: (hatted) => hatted ? [] : [ball(0.062, 0, 0.165, -0.03, 0.8)] }),
  braids: () => ({ shape: { bump: (th, a) => 0.012 + 0.006 * Math.cos(Math.min(th, Math.PI / 2)) - 0.006 * gauss(a, 0.06) * gauss(th - 0.5, 0.6), line: lineShort(0.95, 2.15) },
    // (Each braid from behind the ear down onto the top of the shoulder — the shoulder line is 0.25 under the head's
    // middle, 0.07 thick, plus the top's cloth —, lying on it, over its front edge and on down the chest, clear of
    // the shoulder and the trunk all the way.)
    extra: () => [-1, 1].map((s) => strand([V(s * 0.13, 0.0, -0.06), V(s * 0.148, -0.085, -0.045), V(s * 0.145, -0.135, -0.005), V(s * 0.14, -0.15, 0.045), V(s * 0.135, -0.172, 0.088), V(s * 0.13, -0.22, 0.118), V(s * 0.126, -0.3, 0.124), V(s * 0.12, -0.41, 0.118)], (t) => 0.025 - 0.007 * t, 10)) }),
  curls: () => ({ shape: { bump: (th, a) => 0.02 + 0.012 * Math.cos(Math.min(th, Math.PI / 2)) + curly(0.006)(th, a), line: lineLong(1.0), hang: hangOf(0.16, 0.42), flare: 0.06, wave: 0.012 } }),
  waves: () => ({ shape: { bump: (th) => 0.016 + 0.01 * Math.cos(Math.min(th, Math.PI / 2)), line: lineLong(0.95), hang: hangOf(0.16, 0.24), flare: 0.03, wave: 0.009 } }),
};

/** A grey strand texture (fine lines along the hair), tinted by each material's colour. */
let strands: THREE.CanvasTexture | null = null;
function strandTexture() {
  if (strands) return strands;
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#d8d8d8"; g.fillRect(0, 0, 128, 128);
  let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < 260; k++) {
    const x = r() * 128, l = 0.5 + r() * 0.5;
    g.strokeStyle = `rgba(${r() < 0.5 ? "255,255,255" : "70,70,70"},${0.12 + r() * 0.2})`; g.lineWidth = 0.6 + r() * 1.2;
    g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 6, 40, x + (r() - 0.5) * 6, 90, x, 128 * l + 64); g.stroke();
  }
  strands = new THREE.CanvasTexture(c); strands.wrapS = strands.wrapT = THREE.RepeatWrapping; strands.colorSpace = THREE.SRGBColorSpace;
  return strands;
}
const mats = new Map<number, THREE.MeshStandardMaterial>();
function hairMat(color: number) {
  let m = mats.get(color);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: HAIR_COLORS[color]?.hex ?? "#3a2618", map: strandTexture(), roughness: 0.62, metalness: 0, side: THREE.DoubleSide });
    m.userData["shared"] = true; mats.set(color, m);
  }
  return m;
}
const geos = new Map<string, THREE.BufferGeometry[]>();
/** The haircut's meshes for the head (shared geometry per style; the caller must not dispose them). */
export function buildHair(h: Hair, hatted: boolean): THREE.Mesh[] {
  const def = SHAPES[h.style];
  if (!def) return [];
  const key = `${h.style}|${hatted ? 1 : 0}`;
  let gs = geos.get(key);
  if (!gs) {
    const d = def();
    gs = [shell(d.shape, hatted), ...(d.extra ? d.extra(hatted) : [])];
    for (const g of gs) g.userData["shared"] = true;
    geos.set(key, gs);
  }
  const m = hairMat(h.color);
  return gs.map((g) => { const o = new THREE.Mesh(g, m); o.name = "hair"; o.castShadow = true; o.receiveShadow = true; return o; });
}
