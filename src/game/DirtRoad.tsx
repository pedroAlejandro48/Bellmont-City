// The dirt road to Valleystop, drawn: a strip of packed brown earth lying on the land (whose own triangles carry the
// road's bumps and ruts, terrain.ts), two worn wheel tracks, loose stones, ragged edges fading into the grass. Built
// for the stretch round the character (within REACH), rebuilt every ANCHOR moved. No painted line.
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DIRT_HALF, dirtNear, dirtPath } from "./dirtRoad";
import { landTri, terrainSeed } from "./terrain";
import { canvas } from "./textures";
import { shadeByMountains } from "./mountainShadow";
import type { GameState } from "./state";

const REACH = 700, ANCHOR = 150, SUB = 2;
/** Across the strip: offsets (m) from the middle and the texture's u there (edges reach a little past the road). */
const ACROSS = [-DIRT_HALF - 1.4, -DIRT_HALF, -1.5, 0, 1.5, DIRT_HALF, DIRT_HALF + 1.4];

function dirtTexture() {
  const W = 256, H = 512, [c, g] = canvas(W, H);
  g.clearRect(0, 0, W, H);
  const img = g.createImageData(W, H), d = img.data;
  let seed = 7;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const edge = (W * 1.4) / (2 * (DIRT_HALF + 1.4));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const o = (y * W + x) * 4, n = r() * 0.16 + Math.sin(y * 0.09 + x * 0.05) * 0.04;
    // Two wheel tracks: darker, smoother.
    const lat = (x / W - 0.5) * 2 * (DIRT_HALF + 1.4), rut = Math.exp(-(((Math.abs(lat) - 0.95) / 0.33) ** 2));
    const k = 0.95 + n - rut * 0.16;
    d[o] = 128 * k; d[o + 1] = 98 * k; d[o + 2] = 66 * k;
    // Ragged edges fading out into the grass.
    const e = Math.min(x, W - 1 - x) / edge, wob = 0.16 * Math.sin((y / H) * Math.PI * 2 * 3 + (x < W / 2 ? 0 : 2)) + 0.1 * Math.sin((y / H) * Math.PI * 2 * 7 + 1);
    d[o + 3] = 255 * Math.max(0, Math.min(1, e * 1.3 - 0.15 + wob));
  }
  g.putImageData(img, 0, 0);
  // Loose stones and pebbles.
  for (let i = 0; i < 900; i++) {
    const x = edge * 0.8 + r() * (W - edge * 1.6), y = r() * H, s = 0.6 + r() ** 3 * 3.2, v = 90 + r() * 80;
    g.fillStyle = `rgba(${v + 20},${v + 8},${v - 8},0.9)`; g.beginPath(); g.ellipse(x, y, s, s * (0.6 + r() * 0.4), r() * 3, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// (Test builds: window.__dirtPath() gives the road's line.)
if (import.meta.env["VITE_TRAFFIC_AUDIT"]) (window as unknown as { __dirtPath: () => unknown }).__dirtPath = () => dirtPath(terrainSeed());

export function DirtRoad({ state }: { state: GameState }) {
  const mat = useMemo(() => shadeByMountains(new THREE.MeshStandardMaterial({ map: dirtTexture(), roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), "dirt"), []);
  const [anchor, setAnchor] = useState<[number, number] | null>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current -= dt; if (t.current > 0) return; t.current = 0.5;
    const seed = terrainSeed(), p = state.pos, near = dirtNear(seed, p.x, p.z, REACH).d < REACH - ANCHOR;
    const a: [number, number] | null = near ? [Math.round(p.x / ANCHOR) * ANCHOR, Math.round(p.z / ANCHOR) * ANCHOR] : null;
    if ((a?.[0] ?? null) !== (anchor?.[0] ?? null) || (a?.[1] ?? null) !== (anchor?.[1] ?? null)) setAnchor(a);
  });
  const geo = useMemo(() => {
    if (!anchor) return null;
    const P = dirtPath(terrainSeed()), n = P.x.length, pos: number[] = [], uv: number[] = [], idx: number[] = [], C = ACROSS.length;
    let prevRow = -1;
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < SUB; k++) {
      const f = k / SUB, x = P.x[i]! + (P.x[i + 1]! - P.x[i]!) * f, z = P.z[i]! + (P.z[i + 1]! - P.z[i]!) * f, s = P.s[i]! + (P.s[i + 1]! - P.s[i]!) * f;
      if (s < 11 || Math.hypot(x - anchor[0], z - anchor[1]) > REACH) { prevRow = -1; continue; }
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), tx = P.x[b]! - P.x[a]!, tz = P.z[b]! - P.z[a]!, l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l;
      const row = pos.length / 3;
      // (It starts at the country road's edge: nothing drawn over the asphalt.)
      ACROSS.forEach((o, j) => { const px = x + nx * o, pz = z + nz * o; pos.push(px, landTri(px, pz) + 0.03, pz); uv.push(j / (C - 1), s / 9); });
      if (prevRow >= 0) for (let j = 0; j < C - 1; j++) { const A = prevRow + j, B = row + j; idx.push(A, B, A + 1, A + 1, B, B + 1); }
      prevRow = row;
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals();
    // (Facing up whichever way the rows ran.)
    const nor = g.getAttribute("normal") as THREE.BufferAttribute;
    let flip = false; for (let i = 0; i < nor.count; i++) if (nor.getY(i) < 0) { flip = true; break; }
    if (flip) { const ix = g.getIndex()!; for (let t = 0; t < ix.count; t += 3) { const B = ix.getX(t + 1); ix.setX(t + 1, ix.getX(t + 2)); ix.setX(t + 2, B); } g.computeVertexNormals(); }
    return g;
  }, [anchor]);
  useEffect(() => () => { geo?.dispose(); }, [geo]);
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} receiveShadow renderOrder={1} />;
}
