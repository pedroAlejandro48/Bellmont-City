// The Go Karts Club, drawn (karting.ts has the layout): its ground, the figure-eight track with curbs and its bridge,
// the barriers, the tall perimeter fence with the open main entrance under the wooden GO KARTS CLUB sign, the
// grandstand (10 seats × 5 rows, stairs on its west side), the starter's platform and ladder, the ticket and paint
// cabins, the kart parking and paint bay, light poles, signs (schedule, rules, theme posters, the best racer) and the
// club's rigid bodies. Everything static is baked; the lights are the only moving part.

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { Baked } from "./Baked";
import { canvas, cityAsphalt, makeNoise, tex } from "./textures";
import {
  BARRIERS, BARRIER, BRIDGE, CABINS, CLUB_SOLIDS, CROSS_S, ENTRANCE, GRID_COL, KART_CLUB, LIGHT_POLES, PAINT_BAY, PARKING, PIT_GAP, PLATFORM, RACE_HOURS,
  STAND, START_S, TRACK, TRACK_W, gridSpot, pointAt, standSeats, type TrackPoint, KART_PRICES, PRIZES,
} from "./karting";
import { DRESS_RULES } from "./kartRules";
import { clockHour, timeInfo } from "./config";
import type { GameState } from "./state";
import { bestRacer, kartClubLit, kartRacing } from "./kartState";

const B = KART_CLUB.base;
const C = { cx: KART_CLUB.cx, cz: KART_CLUB.cz };

// ─── Shapes ────────────────────────────────────────────────────────────────────────────────────────────────────
type Pos = number[];
/** A strip along the track between lateral offsets a and b (+: right of the driving direction), y above the club
 * ground (plus the deck's height), over the points `use` keeps (runs of kept points are joined). */
function strip(a: number, b: number, y: (p: TrackPoint) => number, use: (p: TrackPoint) => boolean, up = true, colorAt?: (p: TrackPoint, i: number) => THREE.Color) {
  const pos: Pos = [], uv: Pos = [], col: Pos = [], idx: number[] = [], n = TRACK.length;
  let last = -2, base = 0;
  for (let k = 0; k <= n; k++) {
    const i = k % n, p = TRACK[i]!;
    if (!use(p)) { last = -2; continue; }
    const yy = y(p), rx = -p.tv, rz = p.tu;
    const v0 = pos.length / 3;
    pos.push(p.u + rx * a, yy, p.v + rz * a, p.u + rx * b, yy, p.v + rz * b);
    uv.push(a / 4, p.s / 4, b / 4, p.s / 4);
    if (colorAt) { const c = colorAt(p, i); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
    if (last === k - 1) { const q = base; idx.push(...(up ? [q, q + 1, v0, q + 1, v0 + 1, v0] : [q, v0, q + 1, q + 1, v0, v0 + 1])); }
    base = v0; last = k;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (colorAt) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** An upright wall along the track at lateral offset `off`, from y0(p) to y1(p), facing outward (side ±1). */
function wall(off: number, y0: (p: TrackPoint) => number, y1: (p: TrackPoint) => number, use: (p: TrackPoint) => boolean, face: 1 | -1) {
  const pos: Pos = [], uv: Pos = [], idx: number[] = [], n = TRACK.length;
  let last = -2, base = 0;
  for (let k = 0; k <= n; k++) {
    const p = TRACK[k % n]!;
    if (!use(p)) { last = -2; continue; }
    const x = p.u - p.tv * off, z = p.v + p.tu * off, v0 = pos.length / 3;
    pos.push(x, y0(p), z, x, y1(p), z); uv.push(p.s / 2, y0(p) / 2, p.s / 2, y1(p) / 2);
    if (last === k - 1) { const q = base; idx.push(...(face > 0 ? [q, v0, q + 1, q + 1, v0, v0 + 1] : [q, q + 1, v0, q + 1, v0 + 1, v0])); }
    base = v0; last = k;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const onSpan = (p: TrackPoint) => Math.abs(p.s - CROSS_S[0]) < BRIDGE.span;
const raised = (p: TrackPoint) => p.h > 0.004;
const DECK_HALF = BARRIER.off + BARRIER.t / 2 + 0.15;

// ─── Pictures ──────────────────────────────────────────────────────────────────────────────────────────────────
function chainLink() {
  const [c, g] = canvas(64, 64);
  g.clearRect(0, 0, 64, 64); g.strokeStyle = "#b9bfc4"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.stroke();
  const t = tex(c, 1); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function checker() {
  const [c, g] = canvas(256, 64);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? "#111" : "#f4f4f4"; g.fillRect(i * 16, j * 16, 16, 16); }
  return tex(c);
}
function woodSign() {
  const [c, g] = canvas(1024, 320);
  // Planks.
  for (let i = 0; i < 4; i++) {
    const y = i * 80, gr = g.createLinearGradient(0, y, 0, y + 80);
    gr.addColorStop(0, "#8a5a32"); gr.addColorStop(0.5, "#a06a3c"); gr.addColorStop(1, "#7a4c28");
    g.fillStyle = gr; g.fillRect(0, y, 1024, 80);
    g.strokeStyle = "rgba(60,35,15,0.35)"; g.lineWidth = 2;
    for (let k = 0; k < 9; k++) { g.beginPath(); const yy = y + 8 + k * 8 + Math.sin(k) * 2; g.moveTo(0, yy); for (let x = 0; x <= 1024; x += 64) g.lineTo(x, yy + Math.sin(x / 90 + k + i) * 3); g.stroke(); }
    g.fillStyle = "rgba(40,22,10,0.8)"; g.fillRect(0, y + 78, 1024, 2);
    for (const x of [26, 998]) { g.fillStyle = "#3a3a3a"; g.beginPath(); g.arc(x, y + 40, 6, 0, Math.PI * 2); g.fill(); }
  }
  // Burnt-in lettering.
  g.font = "900 128px 'Arial Black', Arial, sans-serif"; g.textBaseline = "middle"; g.textAlign = "left";
  g.fillStyle = "#f6e7c8"; g.strokeStyle = "#3b2210"; g.lineWidth = 10;
  g.strokeText("GO KARTS CLUB", 260, 168); g.fillText("GO KARTS CLUB", 260, 168);
  // A go-kart (side view) on the left.
  g.save(); g.translate(40, 70); g.scale(1.05, 1.05);
  g.fillStyle = "#e23b2e"; g.strokeStyle = "#1b1b1b"; g.lineWidth = 6;
  g.beginPath(); g.moveTo(10, 120); g.lineTo(190, 120); g.lineTo(200, 100); g.lineTo(150, 92); g.lineTo(60, 96); g.lineTo(20, 104); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#1b1b1b"; g.fillRect(70, 52, 22, 50); // seat back
  g.beginPath(); g.arc(102, 46, 22, 0, Math.PI * 2); g.fillStyle = "#f2c418"; g.fill(); g.stroke(); // helmet
  g.fillStyle = "#1b1b1b"; g.fillRect(104, 40, 18, 8);
  g.strokeStyle = "#1b1b1b"; g.lineWidth = 6; g.beginPath(); g.moveTo(118, 66); g.lineTo(148, 84); g.stroke(); // arm
  for (const x of [45, 165]) { g.fillStyle = "#1b1b1b"; g.beginPath(); g.arc(x, 128, 24, 0, Math.PI * 2); g.fill(); g.fillStyle = "#9aa3ab"; g.beginPath(); g.arc(x, 128, 9, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = "#f6e7c8"; g.lineWidth = 4; for (const y of [70, 90, 110]) { g.beginPath(); g.moveTo(-30, y); g.lineTo(-5, y); g.stroke(); }
  g.restore();
  g.font = "700 40px Arial, sans-serif"; g.fillStyle = "#f6e7c8"; g.fillText("EST. 2026 · BELLMONT CITY", 268, 262);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
type Poster = { w: number; h: number; draw: (g: CanvasRenderingContext2D, W: number, H: number) => void };
function poster(p: Poster) {
  const W = 512, H = Math.round(512 * p.h / p.w), [c, g] = canvas(W, H);
  p.draw(g, W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const title = (g: CanvasRenderingContext2D, s: string, y: number, size: number, color = "#fff", W = 512) => { g.font = `900 ${size}px Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = color; g.fillText(s, W / 2, y); };
const line = (g: CanvasRenderingContext2D, s: string, y: number, size = 26, color = "#fff", W = 512) => { g.font = `700 ${size}px Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = color; g.fillText(s, W / 2, y); };
const flagStripe = (g: CanvasRenderingContext2D, y: number, W: number) => { for (let i = 0; i < W / 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? "#111" : "#f4f4f4"; g.fillRect(i * 16, y + j * 16, 16, 16); } };
function schedulePoster() {
  return poster({ w: 1.6, h: 2.2, draw: (g, W, H) => {
    g.fillStyle = "#14233a"; g.fillRect(0, 0, W, H); flagStripe(g, 0, W); flagStripe(g, H - 32, W);
    title(g, "RACE DAY", 80, 56, "#f2c418"); line(g, "Three races every day", 128, 26);
    RACE_HOURS.forEach((h, i) => { g.fillStyle = "rgba(255,255,255,0.1)"; g.fillRect(40, 170 + i * 86, W - 80, 70); line(g, `${["Morning", "Afternoon", "Evening"][i]} race · ${clockHour(h)}`, 205 + i * 86, 30); });
    line(g, "3 laps · 9 karts · 3 rows of 3", 450, 24, "#cfe1ff");
    line(g, `Prizes: $${PRIZES[0]} · $${PRIZES[1]} · $${PRIZES[2]}`, 490, 26, "#f2c418");
    line(g, "Book at the ticket cabin", 540, 24); line(g, "Be inside the gates before the start", 576, 22, "#cfe1ff");
    line(g, `Open ${clockHour(KART_CLUB.opens)} – ${clockHour(KART_CLUB.closes)}`, 630, 26, "#9ef0a8");
  } });
}
function rulesPoster() {
  return poster({ w: 1.6, h: 2.2, draw: (g, W, H) => {
    g.fillStyle = "#f2f2ee"; g.fillRect(0, 0, W, H); g.fillStyle = "#e23b2e"; g.fillRect(0, 0, W, 120);
    title(g, "DRIVERS' DRESS CODE", 62, 40);
    DRESS_RULES.forEach((r, i) => { g.fillStyle = "#e23b2e"; g.beginPath(); g.arc(70, 200 + i * 110, 26, 0, Math.PI * 2); g.fill(); g.fillStyle = "#fff"; g.font = "900 30px Arial"; g.textAlign = "center"; g.fillText("✕", 70, 202 + i * 110);
      g.fillStyle = "#1b1d22"; g.font = "700 28px Arial"; g.textAlign = "left"; const words = r.split(": "); g.fillText(words[0]!, 115, 190 + i * 110); if (words[1]) { g.font = "500 24px Arial"; g.fillText(words[1], 115, 222 + i * 110); } });
    g.textAlign = "center"; g.fillStyle = "#1b1d22"; g.font = "700 24px Arial";
    g.fillText("Dress for the race before you come.", W / 2, 560); g.fillText("Racers who break the code", W / 2, 600); g.fillText("aren't let into their race.", W / 2, 632);
    g.font = "500 22px Arial"; g.fillStyle = "#555"; g.fillText("Helmets and seatbelts are given at the start.", W / 2, 676);
  } });
}
function themePoster(k: number) {
  return poster({ w: 2.4, h: 1.2, draw: (g, W, H) => {
    const bg = ["#e23b2e", "#1f3f9a", "#22a55b", "#ef7d1a"][k % 4]!;
    g.fillStyle = bg; g.fillRect(0, 0, W, H); flagStripe(g, H - 32, W);
    const [a, b] = [["FULL THROTTLE", "Brake late, exit fast"], ["SAFETY FIRST", "Helmets on · belts tight"], ["FIND THE LINE", "Outside · apex · outside"], ["RACE FAIR", "No pushing · no blocking"]][k % 4]!;
    title(g, a!, H * 0.36, 62); line(g, b!, H * 0.64, 30);
  } });
}
function championPoster(name: string, wins: number) {
  return poster({ w: 1.6, h: 2.2, draw: (g, W, H) => {
    g.fillStyle = "#101318"; g.fillRect(0, 0, W, H); flagStripe(g, 0, W);
    title(g, "OUR BEST RACER", 76, 42, "#f2c418");
    // A portrait: helmet and shoulders.
    g.fillStyle = "#2a3242"; g.fillRect(96, 120, W - 192, 340);
    g.fillStyle = "#e23b2e"; g.beginPath(); g.ellipse(W / 2, 280, 92, 100, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#1b1d22"; g.fillRect(W / 2 - 74, 260, 148, 44);
    g.fillStyle = "#f4f4f0"; g.fillRect(W / 2 - 6, 182, 12, 70);
    g.fillStyle = "#e23b2e"; g.beginPath(); g.ellipse(W / 2, 460, 150, 80, 0, Math.PI, 0); g.fill();
    g.fillStyle = "#f2c418"; g.beginPath(); for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + i * 4 * Math.PI / 5; g.lineTo(W / 2 + 34 * Math.cos(a), 418 + 34 * Math.sin(a)); } g.fill();
    title(g, name.toUpperCase(), 520, 40);
    line(g, `${wins} race${wins === 1 ? "" : "s"} won`, 566, 30, "#f2c418");
    line(g, "Can you beat the champion?", 620, 24, "#cfe1ff");
  } });
}
function cabinSign(text: string, bg: string) {
  return poster({ w: 3, h: 0.6, draw: (g, W, H) => { g.fillStyle = bg; g.fillRect(0, 0, W, H); title(g, text, H / 2 + 2, Math.floor(H * 0.62)); } });
}

// ─── The club ──────────────────────────────────────────────────────────────────────────────────────────────────
export function KartClub({ state }: { state: GameState }) {
  const m = useMemo(() => {
    const asphalt = new THREE.MeshStandardMaterial({ map: (() => { const t = cityAsphalt(); t.repeat.set(1, 1); return t; })(), color: "#5a5c60", roughness: 0.92 });
    const concrete = new THREE.MeshStandardMaterial({ map: makeNoise("#a9a8a2", "#6d6c66", 8), roughness: 0.95 });
    const grass = new THREE.MeshStandardMaterial({ map: makeNoise("#4c7d3d", "#2f5a24", 30), roughness: 1 });
    const paving = new THREE.MeshStandardMaterial({ map: makeNoise("#b8b3a8", "#86827a", 24, "#8f8a80"), roughness: 0.95 });
    const curb = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
    const barrier = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.6 });
    const link = new THREE.MeshStandardMaterial({ map: chainLink(), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.4 });
    const steel = new THREE.MeshStandardMaterial({ color: "#7d848b", metalness: 0.7, roughness: 0.35 });
    const dark = new THREE.MeshStandardMaterial({ color: "#2b2e33", roughness: 0.6 });
    const white = new THREE.MeshStandardMaterial({ color: "#f2f2ee", roughness: 0.5 });
    const yellow = new THREE.MeshStandardMaterial({ color: "#f2c418", roughness: 0.5 });
    const wood = new THREE.MeshStandardMaterial({ color: "#7a4c28", roughness: 0.8 });
    const seatRed = new THREE.MeshStandardMaterial({ color: "#c8261c", roughness: 0.55 });
    const seatBlue = new THREE.MeshStandardMaterial({ color: "#1f5fbf", roughness: 0.55 });
    const cabinWall = new THREE.MeshStandardMaterial({ color: "#e9e4d8", roughness: 0.8 });
    const roof = new THREE.MeshStandardMaterial({ color: "#3a3d42", roughness: 0.7 });
    const glass = new THREE.MeshStandardMaterial({ color: "#8fb4cc", roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.45 });
    const line = new THREE.MeshStandardMaterial({ color: "#f4f4f0", roughness: 0.6 });
    const sign = new THREE.MeshStandardMaterial({ map: woodSign(), roughness: 0.85 });
    const start = new THREE.MeshStandardMaterial({ map: checker(), roughness: 0.6 });
    const tyre = new THREE.MeshStandardMaterial({ color: "#1d1e20", roughness: 0.95 });
    const lampOn = new THREE.MeshStandardMaterial({ color: "#fffbe8", emissive: "#fff6d8", emissiveIntensity: 0, roughness: 0.3 });
    const small = new THREE.MeshStandardMaterial({ color: "#ffe9b0", emissive: "#ffd27a", emissiveIntensity: 0, roughness: 0.4 });
    const posters = { schedule: schedulePoster(), rules: rulesPoster(), themes: [0, 1, 2, 3].map(themePoster), tickets: cabinSign("TICKETS · MEMBERS", "#1f3f9a"), paint: cabinSign("KART PAINT SHOP", "#e23b2e"), bay: cabinSign("PAINT BAY", "#22a55b"), park: cabinSign("KART PARKING", "#2b2e33") };
    const pm = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 });
    return { asphalt, concrete, grass, paving, curb, barrier, link, steel, dark, white, yellow, wood, seatRed, seatBlue, cabinWall, roof, glass, line, sign, start, tyre, lampOn, small, posters, pm };
  }, []);

  // The track's surfaces.
  const geo = useMemo(() => {
    const top = (p: TrackPoint) => p.h;
    const red = new THREE.Color("#d42a20"), wht = new THREE.Color("#f2f2ee");
    const bend = (p: TrackPoint) => Math.abs(p.k) > 1 / 32;
    const curbCol = (p: TrackPoint) => (Math.floor(p.s / 1.2) % 2 ? red : wht);
    return {
      track: strip(-TRACK_W / 2, TRACK_W / 2, (p) => top(p) + 0.012, () => true),
      deck: strip(-DECK_HALF, DECK_HALF, (p) => top(p) + 0.006, raised),
      under: strip(-DECK_HALF, DECK_HALF, (p) => top(p) - BRIDGE.deck, (p) => raised(p) && onSpan(p), false),
      curbL: strip(-TRACK_W / 2 - 0.55, -TRACK_W / 2 + 0.05, (p) => top(p) + 0.018, bend, true, curbCol),
      curbR: strip(TRACK_W / 2 - 0.05, TRACK_W / 2 + 0.55, (p) => top(p) + 0.018, bend, true, curbCol),
      // The embankments' sides (ground up to the deck, off the open span) and the span's edges.
      sideL: wall(-DECK_HALF, () => 0, (p) => top(p) + 0.006, (p) => raised(p) && !onSpan(p), -1),
      sideR: wall(DECK_HALF, () => 0, (p) => top(p) + 0.006, (p) => raised(p) && !onSpan(p), 1),
      spanL: wall(-DECK_HALF, (p) => top(p) - BRIDGE.deck, (p) => top(p) + 0.006, (p) => raised(p) && onSpan(p), -1),
      spanR: wall(DECK_HALF, (p) => top(p) - BRIDGE.deck, (p) => top(p) + 0.006, (p) => raised(p) && onSpan(p), 1),
    };
  }, []);
  // The abutments: the embankment's end faces either side of the open span.
  const abut = useMemo(() => [-1, 1].map((d) => { const p = pointAt(CROSS_S[0] + d * BRIDGE.span); return { p, yaw: Math.atan2(-p.tv, p.tu), d }; }), []);
  const barrierMesh = useMemo(() => {
    const g = new THREE.BoxGeometry(1, 1, 1), im = new THREE.InstancedMesh(g, m.barrier, BARRIERS.length), o = new THREE.Object3D(), red = new THREE.Color("#d42a20"), wht = new THREE.Color("#f4f4f0");
    BARRIERS.forEach((b, i) => { o.position.set(b.u, (b.y0 + b.y1) / 2, b.v); o.rotation.set(0, b.yaw, 0); o.scale.set(b.hu * 2, b.y1 - b.y0, b.hv * 2); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, i % 2 ? red : wht); });
    im.castShadow = true; im.receiveShadow = true;
    return im;
  }, [m]);

  // The perimeter fence: posts every 3 m with chain-link between them, the entrance left open.
  const fence = useMemo(() => {
    const F = KART_CLUB.fence, H = 3.2, out: { x: number; z: number; len: number; yaw: number; h: number }[] = [];
    const run = (x0: number, z0: number, x1: number, z1: number) => { const len = Math.hypot(x1 - x0, z1 - z0); out.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, len, yaw: Math.atan2(-(z1 - z0), x1 - x0), h: H }); };
    run(-F, -F, F, -F); run(F, -F, F, F); run(-F, F, -F, -F);
    run(-F, F, -KART_CLUB.gate, F); run(KART_CLUB.gate, F, F, F);
    // The spectators' catch fence along the main straight.
    out.push({ x: (-22.5 + -4) / 2, z: 19.58, len: 18.5, yaw: 0, h: 2.6 });
    return out;
  }, []);
  const posts = useMemo(() => {
    const pts: [number, number, number][] = [];
    for (const f of fence) { const n = Math.max(1, Math.round(f.len / 3)); for (let i = 0; i <= n; i++) { const t = i / n - 0.5; pts.push([f.x + Math.cos(f.yaw) * f.len * t, f.z - Math.sin(f.yaw) * f.len * t, f.h]); } }
    const g = new THREE.CylinderGeometry(0.045, 0.045, 1, 8), im = new THREE.InstancedMesh(g, m.steel, pts.length), o = new THREE.Object3D();
    pts.forEach(([x, z, h], i) => { o.position.set(x, h / 2, z); o.scale.set(1, h + 0.1, 1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    return im;
  }, [fence, m]);
  const seats = useMemo(() => standSeats(), []);
  const lights = useRef<THREE.SpotLight[]>([]);
  const heads = useMemo(() => LIGHT_POLES.map((l) => ({ ...l, aim: (() => { let b = TRACK[0]!, bd = Infinity; for (const p of TRACK) { const d = Math.hypot(p.u - l.u, p.v - l.v); if (d < bd) { bd = d; b = p; } } return [b.u + (0 - b.u) * 0.35, b.v + (-10 - b.v) * 0.35] as const; })() })), []);
  const champ = useMemo(() => { const c = bestRacer(state); return { key: `${c.name}|${c.wins}`, mat: m.pm(championPoster(c.name, c.wins)) }; }, [m, state]);

  useFrame(() => {
    // Floodlights: on at dusk and at night while the club is open and someone's near; during a race every one of
    // them, whoever is where and on every device speed. Closed, only the small lamps (cabins, entrance) glow.
    const dark = state.darkness, lit = kartClubLit(state), race = kartRacing(state);
    const on = dark > 0.25 && (race || lit);
    m.lampOn.emissiveIntensity = on ? 2.2 : 0;
    m.small.emissiveIntensity = dark > 0.25 ? 1.2 : 0;
    lights.current.forEach((s) => { s.visible = on; s.intensity = 900 * Math.min(1, dark * 1.4); });
  });

  const sx = STAND.seatW, sv1 = STAND.v0 + STAND.rows * STAND.rowD, startP = pointAt(START_S), startYaw = Math.atan2(-startP.tv, startP.tu);
  void timeInfo; void PIT_GAP;
  return <group name="kartclub" position={[C.cx, B, C.cz]}>
    <Baked deps={[m, geo, champ.key]}>
      {/* The ground: grass inside the fence, paving round it and over the facilities strip. */}
      <mesh position={[0, -B / 2, 0]} material={m.paving} receiveShadow><boxGeometry args={[KART_CLUB.half * 2, B, KART_CLUB.half * 2]} /></mesh>
      <mesh position={[0, 0.004, -7]} rotation={[-Math.PI / 2, 0, 0]} material={m.grass} receiveShadow><planeGeometry args={[KART_CLUB.fence * 2, KART_CLUB.fence * 2 - 14]} /></mesh>
      {/* The pit lane from the parking to the main straight, the parking's and the paint bay's asphalt. */}
      <mesh position={[(PIT_GAP.u0 + PIT_GAP.u1) / 2, 0.008, 26.5]} rotation={[-Math.PI / 2, 0, 0]} material={m.asphalt} receiveShadow><planeGeometry args={[PIT_GAP.u1 - PIT_GAP.u0, 16]} /></mesh>
      <mesh position={[(PARKING.u0 + PARKING.u0 + PARKING.count * PARKING.bayW) / 2, 0.009, (PARKING.v0 + PARKING.v1) / 2 - 1]} rotation={[-Math.PI / 2, 0, 0]} material={m.asphalt} receiveShadow><planeGeometry args={[PARKING.count * PARKING.bayW, PARKING.v1 - PARKING.v0 + 2.5]} /></mesh>
      <mesh position={[0, 0.008, 35]} rotation={[-Math.PI / 2, 0, 0]} material={m.asphalt} receiveShadow><planeGeometry args={[2 * KART_CLUB.gate, 12]} /></mesh>
      <mesh position={[(PAINT_BAY.u0 + PAINT_BAY.u1) / 2, 0.01, (PAINT_BAY.v0 + PAINT_BAY.v1) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={m.concrete} receiveShadow><planeGeometry args={[PAINT_BAY.u1 - PAINT_BAY.u0, PAINT_BAY.v1 - PAINT_BAY.v0]} /></mesh>
      {Array.from({ length: PARKING.count + 1 }, (_, k) => <mesh key={`pl${k}`} position={[PARKING.u0 + k * PARKING.bayW, 0.014, (PARKING.v0 + PARKING.v1) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={m.line}><planeGeometry args={[0.1, PARKING.v1 - PARKING.v0]} /></mesh>)}

      {/* The track. */}
      <mesh geometry={geo.deck} material={m.concrete} receiveShadow castShadow />
      <mesh geometry={geo.under} material={m.concrete} />
      <mesh geometry={geo.sideL} material={m.concrete} castShadow receiveShadow /><mesh geometry={geo.sideR} material={m.concrete} castShadow receiveShadow />
      <mesh geometry={geo.spanL} material={m.concrete} castShadow /><mesh geometry={geo.spanR} material={m.concrete} castShadow />
      {abut.map((a) => <mesh key={a.d} position={[a.p.u, (a.p.h - BRIDGE.deck) / 2, a.p.v]} rotation={[0, a.yaw, 0]} material={m.concrete} castShadow receiveShadow><boxGeometry args={[0.4, a.p.h - BRIDGE.deck, DECK_HALF * 2]} /></mesh>)}
      <mesh geometry={geo.track} material={m.asphalt} receiveShadow />
      <mesh geometry={geo.curbL} material={m.curb} receiveShadow /><mesh geometry={geo.curbR} material={m.curb} receiveShadow />
      <mesh position={[startP.u, 0.02, startP.v]} rotation={[-Math.PI / 2, 0, -startYaw + Math.PI / 2]} material={m.start}><planeGeometry args={[TRACK_W, 1]} /></mesh>
      {Array.from({ length: 9 }, (_, k) => { const g = gridSpot(k); return <mesh key={`g${k}`} position={[g.u, 0.02, g.v]} rotation={[-Math.PI / 2, 0, g.yaw]} material={m.line}><planeGeometry args={[0.12, GRID_COL * 0.7]} /></mesh>; })}
      <primitive object={barrierMesh} />
      {/* Tyre stacks on the outside of the tightest bends. */}
      {TRACK.filter((p, i) => i % 24 === 0 && Math.abs(p.k) > 1 / 14 && p.h < 0.01).map((p) => { const side = p.k > 0 ? -1 : 1, off = BARRIER.off + 0.9; return <group key={`t${p.s}`} position={[p.u - p.tv * side * off, 0, p.v + p.tu * side * off]}>{[0, 1, 2].map((k) => <mesh key={k} position={[0, 0.13 + k * 0.24, 0]} material={m.tyre} castShadow><torusGeometry args={[0.28, 0.12, 8, 16]} /></mesh>)}</group>; })}

      {/* The perimeter and catch fences: posts, chain-link and a top rail. */}
      <primitive object={posts} />
      {fence.map((f, i) => <group key={`f${i}`} position={[f.x, 0, f.z]} rotation={[0, f.yaw, 0]}>
        <mesh position={[0, f.h / 2, 0]} material={m.link}><planeGeometry args={[f.len, f.h]} /></mesh>
        <mesh position={[0, f.h, 0]} rotation={[0, 0, Math.PI / 2]} material={m.steel}><cylinderGeometry args={[0.03, 0.03, f.len, 6]} /></mesh>
      </group>)}

      {/* The main entrance: two posts and the wooden sign over the open gateway. */}
      {[-1, 1].map((s) => <mesh key={`ep${s}`} position={[s * (KART_CLUB.gate + 0.4), ENTRANCE.postH / 2, ENTRANCE.v]} material={m.wood} castShadow><boxGeometry args={[0.6, ENTRANCE.postH, 0.6]} /></mesh>)}
      <mesh position={[0, ENTRANCE.postH - 0.95, ENTRANCE.v + 0.02]} rotation={[0, Math.PI, 0]} material={m.sign} castShadow><boxGeometry args={[2 * KART_CLUB.gate + 2.2, 2.2, 0.16]} /></mesh>
      <mesh position={[0, ENTRANCE.postH - 0.95, ENTRANCE.v + 0.105]} material={m.sign}><planeGeometry args={[2 * KART_CLUB.gate + 2.2, 2.2]} /></mesh>
      <mesh position={[0, ENTRANCE.postH - 0.95, ENTRANCE.v - 0.085]} rotation={[0, Math.PI, 0]} material={m.sign}><planeGeometry args={[2 * KART_CLUB.gate + 2.2, 2.2]} /></mesh>
      {[-2.6, 0, 2.6].map((x) => <mesh key={`el${x}`} position={[x, ENTRANCE.postH + 0.25, ENTRANCE.v + 0.3]} material={m.small}><sphereGeometry args={[0.1, 10, 8]} /></mesh>)}
      {/* The schedule and the dress code just inside, facing whoever comes in. */}
      {([[-6.2, m.posters.schedule], [6.2, m.posters.rules]] as const).map(([x, t]) => <group key={`b${x}`} position={[x, 0, KART_CLUB.fence - 2.2]} rotation={[0, Math.PI, 0]}>
        {[-0.75, 0.75].map((dx) => <mesh key={dx} position={[dx, 1.1, -0.04]} material={m.steel}><boxGeometry args={[0.07, 2.2, 0.07]} /></mesh>)}
        <mesh position={[0, 1.6, 0]} material={m.pm(t)}><planeGeometry args={[1.6, 2.2]} /></mesh>
        <mesh position={[0, 1.6, -0.02]} rotation={[0, Math.PI, 0]} material={m.dark}><planeGeometry args={[1.6, 2.2]} /></mesh>
      </group>)}
      {/* Theme banners on the fence and the best racer's poster by the grandstand. */}
      {([[-30, -KART_CLUB.fence + 0.12, 0], [30, -KART_CLUB.fence + 0.12, 1], [-KART_CLUB.fence + 0.12, -20, 2], [KART_CLUB.fence - 0.12, -20, 3]] as const).map(([x, z, k]) => <mesh key={`th${k}`} position={[x, 1.8, z]} rotation={[0, k < 2 ? 0 : k === 2 ? Math.PI / 2 : -Math.PI / 2, 0]} material={m.pm(m.posters.themes[k]!)}><planeGeometry args={[4.8, 2.4]} /></mesh>)}
      <group position={[-1.6, 0, 26.2]}>
        {[-0.75, 0.75].map((dx) => <mesh key={dx} position={[dx, 1.1, 0.04]} material={m.steel}><boxGeometry args={[0.07, 2.2, 0.07]} /></mesh>)}
        <mesh position={[0, 1.6, 0]} rotation={[0, Math.PI, 0]} material={champ.mat}><planeGeometry args={[1.6, 2.2]} /></mesh>
        <mesh position={[0, 1.6, 0.02]} material={m.dark}><planeGeometry args={[1.6, 2.2]} /></mesh>
      </group>

      {/* The grandstand: rising steps, the seats, the stairs on its west side, back and side walls, a rail in front. */}
      {Array.from({ length: STAND.rows }, (_, r) => <mesh key={`row${r}`} position={[(STAND.u0 - STAND.stairW + STAND.u1) / 2, (r + 1) * STAND.rowH / 2, STAND.v0 + (r + 0.5) * STAND.rowD]} material={m.concrete} castShadow receiveShadow><boxGeometry args={[STAND.u1 - STAND.u0 + STAND.stairW, (r + 1) * STAND.rowH, STAND.rowD]} /></mesh>)}
      {Array.from({ length: STAND.rows * 2 }, (_, k) => <mesh key={`st${k}`} position={[STAND.u0 - STAND.stairW / 2, (k + 1) * STAND.rowH / 2 + 0.005, STAND.v0 + (k + 0.5) * STAND.rowD / 2]} material={m.yellow}><boxGeometry args={[STAND.stairW - 0.1, 0.02, 0.05]} /></mesh>)}
      {seats.map((s, i) => <group key={`s${i}`} position={[s.u, s.y, s.v]}>
        <mesh position={[0, 0.22, 0]} material={(s.row + s.seat) % 2 ? m.seatRed : m.seatBlue} castShadow><boxGeometry args={[sx * 0.8, 0.06, 0.42]} /></mesh>
        <mesh position={[0, 0.46, 0.2]} rotation={[0.12, 0, 0]} material={(s.row + s.seat) % 2 ? m.seatRed : m.seatBlue} castShadow><boxGeometry args={[sx * 0.8, 0.45, 0.05]} /></mesh>
        <mesh position={[0, 0.1, 0.02]} material={m.steel}><boxGeometry args={[0.05, 0.2, 0.3]} /></mesh>
      </group>)}
      <mesh position={[(STAND.u0 - STAND.stairW + STAND.u1) / 2, (STAND.rows * STAND.rowH + 1.1) / 2, sv1 + 0.125]} material={m.concrete} castShadow receiveShadow><boxGeometry args={[STAND.u1 - STAND.u0 + STAND.stairW, STAND.rows * STAND.rowH + 1.1, 0.25]} /></mesh>
      <mesh position={[STAND.u1 + 0.1, (STAND.rows * STAND.rowH + 1) / 2, (STAND.v0 + sv1) / 2]} material={m.concrete} castShadow><boxGeometry args={[0.2, STAND.rows * STAND.rowH + 1, sv1 - STAND.v0]} /></mesh>
      {/* (The stairs' handrail on their west edge.) */}
      <mesh position={[STAND.u0 - STAND.stairW - 0.02, STAND.rows * STAND.rowH / 2 + 0.9, (STAND.v0 + sv1) / 2]} rotation={[Math.atan2(STAND.rows * STAND.rowH, sv1 - STAND.v0), 0, 0]} material={m.steel}><boxGeometry args={[0.05, 0.05, Math.hypot(STAND.rows * STAND.rowH, sv1 - STAND.v0)]} /></mesh>

      {/* The starter's platform and its ladder (on its south side). */}
      <group position={[PLATFORM.u, 0, PLATFORM.v]}>
        {[-1, 1].flatMap((a) => [-1, 1].map((b) => <mesh key={`l${a}${b}`} position={[a * (PLATFORM.half - 0.08), PLATFORM.h / 2, b * (PLATFORM.half - 0.08)]} material={m.steel} castShadow><boxGeometry args={[0.12, PLATFORM.h, 0.12]} /></mesh>))}
        <mesh position={[0, PLATFORM.h - 0.05, 0]} material={m.dark} castShadow receiveShadow><boxGeometry args={[PLATFORM.half * 2, 0.1, PLATFORM.half * 2]} /></mesh>
        {[[0, -1, 0], [-1, 0, Math.PI / 2], [1, 0, Math.PI / 2]].map(([a, b, r]) => <mesh key={`r${a}${b}`} position={[a! * PLATFORM.half, PLATFORM.h + 0.55, b! * PLATFORM.half]} rotation={[0, r!, 0]} material={m.yellow}><boxGeometry args={[PLATFORM.half * 2, 0.05, 0.05]} /></mesh>)}
        {[-0.28, 0.28].map((dx) => <mesh key={`lr${dx}`} position={[dx, (PLATFORM.h + 1) / 2, PLATFORM.half + 0.06]} material={m.steel}><boxGeometry args={[0.05, PLATFORM.h + 1, 0.05]} /></mesh>)}
        {Array.from({ length: 9 }, (_, k) => <mesh key={`rung${k}`} position={[0, 0.3 + k * 0.3, PLATFORM.half + 0.06]} rotation={[0, 0, Math.PI / 2]} material={m.steel}><cylinderGeometry args={[0.02, 0.02, 0.56, 6]} /></mesh>)}
      </group>

      {/* The cabins: walls, a service window facing west with its counter, a door on the south side, the roof and a sign. */}
      {(Object.entries(CABINS) as [keyof typeof CABINS, (typeof CABINS)[keyof typeof CABINS]][]).map(([k, c]) => <group key={k}>
        <mesh position={[(c.u0 + c.u1) / 2, c.h / 2, (c.v0 + c.v1) / 2]} material={m.cabinWall} castShadow receiveShadow><boxGeometry args={[c.u1 - c.u0, c.h, c.v1 - c.v0]} /></mesh>
        <mesh position={[c.u0 - 0.01, 1.55, (c.v0 + c.v1) / 2]} rotation={[0, -Math.PI / 2, 0]} material={m.glass}><planeGeometry args={[2.4, 1.0]} /></mesh>
        <mesh position={[c.u0 - 0.2, 1.02, (c.v0 + c.v1) / 2]} material={m.wood} castShadow><boxGeometry args={[0.42, 0.06, 2.6]} /></mesh>
        <mesh position={[c.door.u, 1.05, c.v1 + 0.01]} material={m.dark}><planeGeometry args={[0.95, 2.1]} /></mesh>
        <mesh position={[(c.u0 + c.u1) / 2, c.h + 0.08, (c.v0 + c.v1) / 2]} material={m.roof} castShadow><boxGeometry args={[c.u1 - c.u0 + 0.8, 0.16, c.v1 - c.v0 + 0.8]} /></mesh>
        <mesh position={[c.u0 - 0.42, c.h - 0.35, (c.v0 + c.v1) / 2]} rotation={[0, -Math.PI / 2, 0]} material={m.pm(k === "tickets" ? m.posters.tickets : m.posters.paint)}><planeGeometry args={[3, 0.6]} /></mesh>
        <mesh position={[c.u0 - 0.3, 2.3, (c.v0 + c.v1) / 2]} material={m.small}><boxGeometry args={[0.12, 0.08, 1.6]} /></mesh>
      </group>)}
      {/* The paint bay's canopy and sign; the parking's sign. */}
      {[PAINT_BAY.u0, PAINT_BAY.u1].flatMap((u) => [PAINT_BAY.v0, PAINT_BAY.v1].map((v) => <mesh key={`cp${u}${v}`} position={[u, 1.7, v]} material={m.steel} castShadow><boxGeometry args={[0.2, 3.4, 0.2]} /></mesh>))}
      <mesh position={[(PAINT_BAY.u0 + PAINT_BAY.u1) / 2, 3.45, (PAINT_BAY.v0 + PAINT_BAY.v1) / 2]} material={m.roof} castShadow><boxGeometry args={[PAINT_BAY.u1 - PAINT_BAY.u0 + 0.6, 0.12, PAINT_BAY.v1 - PAINT_BAY.v0 + 0.6]} /></mesh>
      <mesh position={[(PAINT_BAY.u0 + PAINT_BAY.u1) / 2, 3.0, PAINT_BAY.v0 - 0.32]} rotation={[0, Math.PI, 0]} material={m.pm(m.posters.bay)}><planeGeometry args={[3, 0.6]} /></mesh>
      <mesh position={[(PAINT_BAY.u0 + PAINT_BAY.u1) / 2, 3.0, PAINT_BAY.v0 - 0.3]} material={m.pm(m.posters.bay)}><planeGeometry args={[3, 0.6]} /></mesh>
      <group position={[PARKING.u0 + PARKING.count * PARKING.bayW / 2, 0, PARKING.v0 - 2.2]}>
        {[-1.4, 1.4].map((dx) => <mesh key={dx} position={[dx, 1.2, 0]} material={m.steel}><boxGeometry args={[0.08, 2.4, 0.08]} /></mesh>)}
        <mesh position={[0, 2.5, 0]} rotation={[0, Math.PI, 0]} material={m.pm(m.posters.park)}><planeGeometry args={[3, 0.6]} /></mesh>
        <mesh position={[0, 2.5, 0.01]} material={m.pm(m.posters.park)}><planeGeometry args={[3, 0.6]} /></mesh>
      </group>
      {/* Bunting: a string of little flags over the main straight's grandstand. */}
      {Array.from({ length: 26 }, (_, k) => <mesh key={`fl${k}`} position={[-22 + k * 0.72, 3.25 - Math.sin(k / 25 * Math.PI) * 0.35, 19.6]} rotation={[0, 0, Math.PI]} material={[m.seatRed, m.yellow, m.seatBlue, m.white][k % 4]!}><circleGeometry args={[0.2, 3]} /></mesh>)}

      {/* The light poles and their heads. */}
      {heads.map((l, i) => <group key={`lp${i}`} position={[l.u, 0, l.v]}>
        <mesh position={[0, l.h / 2, 0]} material={m.steel} castShadow><cylinderGeometry args={[0.1, 0.16, l.h, 10]} /></mesh>
        <group position={[0, l.h, 0]} rotation={[0, Math.atan2(l.aim[0] - l.u, l.aim[1] - l.v), 0]}>
          <mesh position={[0, 0.12, 0.25]} material={m.dark} castShadow><boxGeometry args={[1.4, 0.5, 0.25]} /></mesh>
          <mesh position={[0, 0.12, 0.38]} rotation={[0.4, 0, 0]} material={m.lampOn}><planeGeometry args={[1.3, 0.42]} /></mesh>
        </group>
      </group>)}
    </Baked>
    {/* The real floodlights (always mounted, so the lights' count never changes; shown while they're on). */}
    {heads.filter((_, i) => i % 2 === 0 || i === heads.length - 1).map((l, i) => {
      const tgt = new THREE.Object3D(); tgt.position.set(l.aim[0], 0, l.aim[1]);
      return <group key={`sl${i}`}>
        <primitive object={tgt} />
        <spotLight ref={(s: THREE.SpotLight | null) => { if (s) { lights.current[i] = s; s.target = tgt; } }} position={[l.u, l.h, l.v]} angle={0.95} penumbra={0.7} distance={95} decay={1.6} intensity={0} color="#fff4e0" visible={false} />
      </group>;
    })}
  </group>;
}

/** The club's rigid bodies: its ground (the blocks under it aren't solid any more), every solid box (barriers, fences,
 * cabins, the grandstand, posts) and the bridge's ramps and deck as pieces following the track. */
export function KartClubPhysics({ near }: { near: boolean }) {
  const ramps = useMemo(() => {
    const out: { x: number; y: number; z: number; hx: number; hy: number; hz: number; q: THREE.Quaternion }[] = [];
    const raisedPts = TRACK.filter((p) => p.h > 0.004);
    for (let i = 0; i + 4 < raisedPts.length; i += 4) {
      const a = raisedPts[i]!, b = raisedPts[i + 4]!;
      if (Math.abs(b.s - a.s) > 3) continue;
      const span = Math.abs((a.s + b.s) / 2 - CROSS_S[0]) < BRIDGE.span;
      const len = Math.hypot(b.u - a.u, b.v - a.v), pitch = Math.atan2(b.h - a.h, len), yaw = Math.atan2(-(b.v - a.v), b.u - a.u);
      const top = (a.h + b.h) / 2, th = span ? BRIDGE.deck : top + 0.2;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, pitch, "YXZ"));
      out.push({ x: (a.u + b.u) / 2 + C.cx, y: B + top - th / 2, z: (a.v + b.v) / 2 + C.cz, hx: len / 2 + 0.15, hy: th / 2, hz: DECK_HALF, q });
    }
    return out;
  }, []);
  if (!near) return null;
  return <><RigidBody type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "ground"; }}>
    <CuboidCollider args={[KART_CLUB.half, B / 2, KART_CLUB.half]} position={[C.cx, B / 2, C.cz]} />
    {ramps.map((r, i) => <CuboidCollider key={`r${i}`} args={[r.hx, r.hy, r.hz]} position={[r.x, r.y, r.z]} quaternion={[r.q.x, r.q.y, r.q.z, r.q.w]} />)}
  </RigidBody>
  <RigidBody type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "kartclub"; }}>
    {CLUB_SOLIDS.map((b, i) => <CuboidCollider key={i} args={[b.hu, (b.y1 - b.y0) / 2, b.hv]} position={[b.u + C.cx, B + (b.y0 + b.y1) / 2, b.v + C.cz]} rotation={[0, b.yaw, 0]} />)}
    {/* The grandstand's steps. */}
    {Array.from({ length: STAND.rows }, (_, r) => <CuboidCollider key={`row${r}`} args={[(STAND.u1 - STAND.u0 + STAND.stairW) / 2, (r + 1) * STAND.rowH / 2, STAND.rowD / 2]} position={[C.cx + (STAND.u0 - STAND.stairW + STAND.u1) / 2, B + (r + 1) * STAND.rowH / 2, C.cz + STAND.v0 + (r + 0.5) * STAND.rowD]} />)}
  </RigidBody></>;
}
