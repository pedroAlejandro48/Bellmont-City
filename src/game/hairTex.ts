// Hair textures, painted once per kind (no images): a height field is built by stamping strands, dots, coils or
// braid lobes into a tiling 512² grid; from it come the colour map (grey, tinted by the material: each strand its
// own tone, darker down in the gaps between them), a normal map (so every strand catches the light on its own) and,
// for stubble, an alpha map (the scalp shows between the hairs). Strands run along the texture's v, which is the
// direction the hair grows on every mesh (shell: down from the crown; tubes: along their length).
import * as THREE from "three";
import { onForget, pictureOnce } from "./gpuOnly";

export type HairTexKind = "stubble" | "short" | "combed" | "slick" | "straight" | "wavy" | "coil" | "curl" | "braid" | "wrap";
const N = 512;

type Field = { h: Float32Array; t: Float32Array };
function field(): Field { const h = new Float32Array(N * N), t = new Float32Array(N * N).fill(0.5); return { h, t }; }
let seed = 1;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const wrap = (i: number) => ((i % N) + N) % N;

/** A round stamp of radius r at (x, y): height = the strand's round profile, its tone where it's on top. */
function stamp(f: Field, x: number, y: number, r: number, tone: number, lift = 1) {
  const R = Math.ceil(r);
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
    const d2 = (dx * dx + dy * dy) / (r * r);
    if (d2 > 1) continue;
    const v = Math.sqrt(1 - d2) * lift, k = wrap(Math.round(y) + dy) * N + wrap(Math.round(x) + dx);
    if (v > f.h[k]!) { f.h[k] = v; f.t[k] = tone; }
  }
}
/** A strand through points (x, y), stamped every half pixel. */
function line(f: Field, pts: [number, number][], r: number, tone: number, lift = 1, taper = false) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!, L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L * 2));
    for (let s = 0; s < n; s++) {
      const u = s / n, w = taper ? Math.max(0.35, 1 - (i + u) / (pts.length - 1)) : 1;
      stamp(f, ax + (bx - ax) * u, ay + (by - ay) * u, r * w, tone, lift * (0.85 + 0.15 * w));
    }
  }
}
const tone = (spread = 0.45) => 1 - spread * rnd() ** 1.6;

function paint(kind: HairTexKind): Field {
  seed = 7 + kind.length * 131 + kind.charCodeAt(0);
  const f = field();
  switch (kind) {
    case "stubble": // shaved short: tiny hairs, mostly pointing down/back
      for (let k = 0; k < 9000; k++) {
        const x = rnd() * N, y = rnd() * N, a = Math.PI / 2 + (rnd() - 0.5) * 0.9, l = 2 + rnd() * 3;
        line(f, [[x, y], [x + Math.cos(a) * l, y + Math.sin(a) * l]], 0.9 + rnd() * 0.5, tone(0.3), 0.8);
      }
      break;
    case "short": // a crew top: short tufts, clumped, standing a little every which way
      for (let c = 0; c < 900; c++) {
        const cx = rnd() * N, cy = rnd() * N, ca = Math.PI / 2 + (rnd() - 0.5) * 1.1, n = 3 + Math.floor(rnd() * 5), tc = tone(0.35);
        for (let k = 0; k < n; k++) {
          const x = cx + (rnd() - 0.5) * 7, y = cy + (rnd() - 0.5) * 7, a = ca + (rnd() - 0.5) * 0.35, l = 10 + rnd() * 18;
          line(f, [[x, y], [x + Math.cos(a) * l * 0.5 + (rnd() - 0.5) * 2, y + Math.sin(a) * l * 0.5], [x + Math.cos(a) * l, y + Math.sin(a) * l]], 1.3 + rnd() * 0.7, tc * (0.9 + 0.1 * rnd()), 1, true);
        }
      }
      break;
    case "combed": case "slick": case "straight": case "wavy": {
      // Long strands down the tile (wrapping, so they never end), gathered in clumps that share a path.
      const clumps = kind === "straight" ? 230 : kind === "slick" ? 150 : 170;
      const amp = kind === "wavy" ? 9 : kind === "combed" ? 2.5 : kind === "slick" ? 1.2 : 1.6;
      const per = kind === "wavy" ? 2 : 1; // waves per tile (must be whole, so it tiles)
      for (let c = 0; c < clumps; c++) {
        const cx = rnd() * N, ph = rnd() * Math.PI * 2, tc = tone(kind === "slick" ? 0.3 : 0.42), n = 5 + Math.floor(rnd() * 9);
        const wob = rnd() * 3;
        for (let k = 0; k < n; k++) {
          const ox = (rnd() - 0.5) * (kind === "slick" ? 7 : 11), r = (kind === "straight" ? 0.9 : 1.1) + rnd() * 0.6;
          const pts: [number, number][] = [];
          for (let y = -8; y <= N + 8; y += 8) {
            const x = cx + ox + amp * Math.sin((y / N) * Math.PI * 2 * per + ph) + wob * Math.sin((y / N) * Math.PI * 6 + ph * 2) * 0.5;
            pts.push([x, y]);
          }
          line(f, pts, r, tc * (0.88 + 0.12 * rnd()));
        }
      }
      if (kind === "slick") for (let k = 0; k < 14; k++) { // comb lines: shallow grooves straight down
        const x = rnd() * N;
        for (let y = 0; y < N; y++) for (let dx = -1; dx <= 1; dx++) { const i = wrap(y) * N + wrap(Math.round(x + Math.sin(y / 40) * 2) + dx); f.h[i] = f.h[i]! * 0.55; }
      }
      break;
    }
    case "coil": // tightly coiled (afro, curly top): little springs packed together
      for (let k = 0; k < 4200; k++) {
        const cx = rnd() * N, cy = rnd() * N, R = 3 + rnd() * 3.5, turns = 1.6 + rnd() * 1.2, a0 = rnd() * 6.28, tc = tone(0.4), pts: [number, number][] = [];
        for (let s = 0; s <= 40; s++) { const a = a0 + (s / 40) * turns * Math.PI * 2, rr = R * (0.7 + 0.3 * Math.sin(s * 0.7)); pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8 + s * 0.15]); }
        line(f, pts, 1.1 + rnd() * 0.4, tc);
      }
      break;
    case "curl": // loose ringlets: bigger loops running down
      for (let k = 0; k < 520; k++) {
        const cx = rnd() * N, cy = rnd() * N, R = 9 + rnd() * 8, tc = tone(0.4), a0 = rnd() * 6.28, n = 3 + Math.floor(rnd() * 3), pts: [number, number][] = [];
        for (let s = 0; s <= 60; s++) { const a = a0 + (s / 60) * 2.2 * Math.PI * 2; pts.push([cx + Math.cos(a) * R, cy + Math.sin(a) * R * 0.55 + s * 1.1]); }
        for (let j = 0; j < n; j++) line(f, pts.map(([x, y]) => [x + j * 1.6, y + j * 0.6] as [number, number]), 1.0 + rnd() * 0.4, tc * (0.9 + 0.1 * rnd()));
      }
      break;
    case "braid": { // three-strand plait: lobes slanting in from each side, one row after the other
      const rows = 4, rh = N / rows;
      for (let row = 0; row < rows; row++) for (const side of [0, 1]) {
        const y0 = row * rh + (side ? rh / 2 : 0), dir = side ? 1 : -1, tc = 0.85 + 0.15 * rnd();
        for (let k = 0; k < 34; k++) {
          const o = (k / 34 - 0.5) * rh * 0.95, pts: [number, number][] = [];
          for (let s = 0; s <= 24; s++) {
            const u = s / 24, x = N / 2 + dir * (u * N * 0.5), y = y0 + o + u * rh * 0.6 - 4 * Math.sin(u * Math.PI) * dir * 0;
            pts.push([x, y - Math.sin(u * Math.PI) * 6]);
          }
          line(f, pts, 1.2 + rnd() * 0.5, tc * (0.85 + 0.15 * rnd()), 1 - Math.abs(k / 34 - 0.5) * 0.8);
        }
      }
      break;
    }
    case "wrap": // a bun: strands wound round it (across the tile)
      for (let c = 0; c < 170; c++) {
        const cy = rnd() * N, tc = tone(0.4), n = 5 + Math.floor(rnd() * 7), ph = rnd() * 6.28;
        for (let k = 0; k < n; k++) {
          const oy = (rnd() - 0.5) * 10, pts: [number, number][] = [];
          for (let x = -8; x <= N + 8; x += 8) pts.push([x, cy + oy + 3 * Math.sin((x / N) * Math.PI * 4 + ph)]);
          line(f, pts, 1.1 + rnd() * 0.6, tc * (0.88 + 0.12 * rnd()));
        }
      }
      break;
  }
  return f;
}

export type HairTex = { map: THREE.Texture; normalMap: THREE.Texture; alphaMap?: THREE.Texture };
const made = new Map<HairTexKind, HairTex>();
onForget(() => made.clear());
function canvasTex(px: Uint8ClampedArray, srgb: boolean): THREE.Texture {
  const c = document.createElement("canvas"); c.width = N; c.height = N;
  const g = c.getContext("2d")!, img = g.createImageData(N, N); img.data.set(px); g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.userData["shared"] = true;
  return pictureOnce(t);
}
/** The textures for a kind of hair (made once, shared by every colour). */
export function hairTex(kind: HairTexKind): HairTex {
  let m = made.get(kind);
  if (m) return m;
  const f = paint(kind), col = new Uint8ClampedArray(N * N * 4), nor = new Uint8ClampedArray(N * N * 4);
  const alpha = kind === "stubble" ? new Uint8ClampedArray(N * N * 4) : null;
  const deep = kind === "braid" ? 0.42 : kind === "coil" ? 0.62 : 0.5;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, h = f.h[i]!;
    // Colour: the strand's tone, shaded by how far up it lies (the gaps between strands are the darkest), with a
    // faint bright line along each strand's crest.
    const c = (kind === "stubble" ? 0.95 : 1) * Math.min(1, f.t[i]! * (deep + (1 - deep) * h) + 0.07 * Math.max(0, h - 0.85) / 0.15);
    const v = Math.round(255 * c);
    col[i * 4] = col[i * 4 + 1] = col[i * 4 + 2] = v; col[i * 4 + 3] = 255;
    const hx = f.h[y * N + wrap(x + 1)]! - f.h[y * N + wrap(x - 1)]!, hy = f.h[wrap(y + 1) * N + x]! - f.h[wrap(y - 1) * N + x]!;
    const s = kind === "stubble" ? 1.2 : 2.2, nx = -hx * s, ny = hy * s, nl = Math.hypot(nx, ny, 1);
    nor[i * 4] = Math.round(127.5 + 127.5 * nx / nl); nor[i * 4 + 1] = Math.round(127.5 + 127.5 * ny / nl); nor[i * 4 + 2] = Math.round(127.5 + 127.5 / nl); nor[i * 4 + 3] = 255;
    if (alpha) { const a = Math.round(255 * Math.min(1, 0.62 + h * 0.5)); alpha[i * 4] = alpha[i * 4 + 1] = alpha[i * 4 + 2] = a; alpha[i * 4 + 3] = 255; }
  }
  m = { map: canvasTex(col, true), normalMap: canvasTex(nor, false), ...(alpha ? { alphaMap: canvasTex(alpha, false) } : {}) };
  made.set(kind, m);
  return m;
}
