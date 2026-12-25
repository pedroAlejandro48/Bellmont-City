// The dirt road to Valleystop, drawn: a strip of packed brown earth lying on the land (whose own triangles carry the
// road's bumps and ruts, terrain.ts), two worn wheel tracks, loose stones, ragged edges fading into the grass. Built
// for the stretch round the character (within REACH), rebuilt every ANCHOR moved. No painted line. At both ends it spreads out over the pavement it meets and
// thins away (aEdge), like dirt carried onto the asphalt.
import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { DIRT_HALF, dirtNear, dirtPath } from "./dirtRoad";
import { landTri, terrainSeed } from "./terrain";
import { canvas } from "./textures";
import { shadeByMountains } from "./mountainShadow";
import { fadeByEdge } from "./softEdge";
import { VALLEY_SITE, onPaved, siteY, toSite } from "./circuit";
import { MAIN_ROAD_WIDTH } from "./config";
import type { GameState } from "./state";

/** Where the road starts showing over the country road's edge and where it's solid; how far it runs on past its end,
 * over the circuit's asphalt, and where it starts thinning there. */
const IN0 = MAIN_ROAD_WIDTH / 2 - 5, IN1 = MAIN_ROAD_WIDTH / 2 + 2, OUT0 = 5, OUT1 = 19;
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
  const mat = useMemo(() => fadeByEdge(shadeByMountains(new THREE.MeshStandardMaterial({ map: dirtTexture(), roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), "dirt"), "dirt"), []);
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
    const P = dirtPath(terrainSeed()), n = P.x.length, pos: number[] = [], uv: number[] = [], edge: number[] = [], idx: number[] = [], C = ACROSS.length;
    // The line's points: the road's own, then on into the circuit, turning straight down its access road.
    const line: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < SUB; k++) { const f = k / SUB; line.push({ x: P.x[i]! + (P.x[i + 1]! - P.x[i]!) * f, z: P.z[i]! + (P.z[i + 1]! - P.z[i]!) * f, s: P.s[i]! + (P.s[i + 1]! - P.s[i]!) * f }); }
    { let x = P.x[n - 1]!, z = P.z[n - 1]!, tx = x - P.x[n - 2]!, tz = z - P.z[n - 2]!; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      for (let d = 0; d <= OUT1; d++) { line.push({ x, z, s: P.length + d }); tx *= 0.86; tz += (1 - tz) * 0.14; const q = Math.hypot(tx, tz); tx /= q; tz /= q; x += tx; z += tz; } }
    const pad = siteY(VALLEY_SITE), ease = (a: number, b: number, v: number) => { const k = Math.max(0, Math.min(1, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
    let prevRow = -1;
    for (let i = 0; i < line.length; i++) {
      const { x, z, s } = line[i]!;
      if (s < IN0 || Math.hypot(x - anchor[0], z - anchor[1]) > REACH) { prevRow = -1; continue; }
      const a = line[Math.max(0, i - 2)]!, b = line[Math.min(line.length - 1, i + 2)]!, tx = b.x - a.x, tz = b.z - a.z, l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l;
      const row = pos.length / 3, past = s - P.length;
      // (Its mouths are wider than the road, and gone where aEdge reaches 1.)
      const wide = 1 + 1.1 * (1 - ease(IN1, IN1 + 16, s)) + 0.75 * ease(-22, 2, past), gone = Math.max(1 - ease(IN0, IN1, s), ease(OUT0, OUT1, past));
      ACROSS.forEach((o, j) => {
        const px = x + nx * o * wide, pz = z + nz * o * wide; let y = landTri(px, pz) + 0.03;
        if (s < 40) y += 0.035;
        if (past > -6) { const [u, v] = toSite(VALLEY_SITE, px, pz); if (onPaved(u, v)) y = Math.max(y, pad + 0.075); }
        pos.push(px, y, pz); uv.push(j / (C - 1), s / 9); edge.push(gone);
      });
      if (prevRow >= 0) for (let j = 0; j < C - 1; j++) { const A = prevRow + j, B = row + j; idx.push(A, B, A + 1, A + 1, B, B + 1); }
      prevRow = row;
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("aEdge", new THREE.Float32BufferAttribute(edge, 1));
    g.setIndex(idx); g.computeVertexNormals();
    // (Facing up whichever way the rows ran.)
    const nor = g.getAttribute("normal") as THREE.BufferAttribute;
    let flip = false; for (let i = 0; i < nor.count; i++) if (nor.getY(i) < 0) { flip = true; break; }
    if (flip) { const ix = g.getIndex()!; for (let t = 0; t < ix.count; t += 3) { const B = ix.getX(t + 1); ix.setX(t + 1, ix.getX(t + 2)); ix.setX(t + 2, B); } g.computeVertexNormals(); }
    return g;
  }, [anchor]);
  useEffect(() => () => { geo?.dispose(); }, [geo]);
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} receiveShadow renderOrder={1.5} />;
}
