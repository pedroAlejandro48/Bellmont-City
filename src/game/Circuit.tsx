// The racing circuit outside the city, drawn (circuit.ts has the layout): the asphalt loop with its painted edges
// and flat red-and-white curbs (level with the ground: you can drive off onto the dirt), the start line and grid,
// the start gantry with its lights, the catch fence round the closed zone, nine grandstands (one seat colour, stairs
// at one end, a roof), the parking lot, the plaza and the access road to the country road, the ticket cabin and the
// paint shop, the big sign, posters, flags and light poles. Every light in the place is mounted at once (emissive
// heads and one batch of glow sprites), so nothing pops in. Plus the race at run time: the NPC cars with their
// drivers, the cabins' greetings and panels, and the grandstand's seats (E).
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvas, cityAsphalt, makeGlow } from "./textures";
import {
  CABINS, CIRCUIT, CIRCUIT_PRICES, CIRCUIT_PRIZES, CIRCUIT_SOLIDS, ENTRANCE, GRID_COLS, LAPS, LIGHT_POLES, LOT, PAINT_BAY, PAVED, ROW_D, ROW_H, SEATS, SEAT_AT, SIGN, SLOTS, STAIR_W,
  STANDS, STAND_STEPS, START_S, TRACK, TRACK_LENGTH, TREAD, STEP_RISE, ACCESS, circuitY, fromCirc, gridSpot, lotBays, pointAt, standDepth, standLen, standUV, stairsStart, zoneHalf, inZone, onPad,
  VALLEY_JUNK, BOARD, LAP_RECORD, FENCE_EVERY, FENCE_H, POSTER_BOARDS, STRING_POSTS, fenceWear, poleFallen, poleLean, seatState, siteSolids, siteY, fromSite, toSite, siteYaw, onSite, wear,
  type CSeat, type Stand, type CTrackPoint, type CircuitSite,
} from "./circuit";
import { CITY_GROUND_SIZE, MAIN_ROAD_WIDTH, clockHour, timeInfo } from "./config";
import { roadCenter } from "./terrain";
import type { GameState, Script, WorldReach } from "./state";
import { toast } from "./state";
import { buildCar, carSpec, type BuiltCar } from "./vehicles/carModel";
import { seatedPose } from "./vehicles/carMoves";
import { poseRig } from "./vehicles/rigIK";
import { CharacterBody, useBodyRig } from "./CharacterBody";
import { NpcOutfit } from "./Outfit";
import { bodyColor } from "@/platform/account";
import { standing } from "./vehicles/bikeMount";
import { carPlace } from "./circuitRace";
import { GRID, COUNT } from "./circuitRace";
import { stepLap } from "./lapChrono";
import { atCircuitCabin, circuitOpenNow, mayWatch, stepCircuitRace } from "./circuitRuntime";
import { aimBox, rayBox, type AimBox } from "./aim";
import { InteractionPrompt } from "./InteractionPrompt";
import { CHAIR } from "./restaurantRoom";
import { DESK_DELAY } from "./deskGreet";
import { modelReady } from "./models";
import { edgeGeometry, fadeWidth, softEdge } from "./softEdge";

// ─── Materials and pictures ─────────────────────────────────────────────────────────────────────────────────────
const SEAT_COLOR = "#1f56b8";
function mats(ab = false) {
  if (ab) return abandonedMats();
  const asphalt = cityAsphalt();
  const std = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });
  return {
    asphalt: new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.92, color: "#d9d9d9", polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    paint: std("#f2f2ee", { roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    curb: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    concrete: std("#b9b4aa", { roughness: 0.92 }),
    darkConcrete: std("#8d8880", { roughness: 0.95 }),
    seat: std(SEAT_COLOR, { roughness: 0.45 }),
    steel: std("#59626c", { metalness: 0.65, roughness: 0.35 }),
    white: std("#f3f3f0", { roughness: 0.5 }),
    roof: std("#e9ebee", { roughness: 0.4, metalness: 0.3, side: THREE.DoubleSide }),
    red: std("#c8102e", { roughness: 0.55 }),
    fence: new THREE.MeshStandardMaterial({ map: chainLink(), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5, color: "#9aa3ab" }),
    lampHead: std("#2c3035", { metalness: 0.6, roughness: 0.4 }),
    led: new THREE.MeshStandardMaterial({ color: "#f4f7ff", emissive: "#eaf1ff", emissiveIntensity: 0, fog: false }),
    cabin: std("#2b2f36", { roughness: 0.6 }),
    cabinTrim: std("#e8b31a", { roughness: 0.5 }),
    glass: new THREE.MeshStandardMaterial({ color: "#9fc4dd", transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.2 }),
    startRed: new THREE.MeshStandardMaterial({ color: "#3a0b0b", emissive: "#ff2010", emissiveIntensity: 0, toneMapped: false }),
    startGreen: new THREE.MeshStandardMaterial({ color: "#0b2a0e", emissive: "#20ff40", emissiveIntensity: 0, toneMapped: false }),
  };
}
type Mats = ReturnType<typeof abandonedMats>;
/** Valleystop's materials: everything faded, stained, rusted and dead (no light anywhere). */
function abandonedMats() {
  const std = (color: string, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...o });
  const rust = rustTexture();
  return {
    asphalt: new THREE.MeshStandardMaterial({ map: crackedAsphalt(), roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    paint: std("#c9c0a8", { roughness: 0.95, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    curb: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    concrete: std("#8f877a", { map: stainTexture(), roughness: 1 }),
    darkConcrete: std("#6f685e", { roughness: 1 }),
    seat: std("#6f7f95", { roughness: 0.85 }),
    steel: std("#8a6a52", { map: rust, metalness: 0.25, roughness: 0.85 }),
    white: std("#a9a294", { roughness: 0.95 }),
    roof: std("#8c735c", { map: rust, roughness: 0.85, metalness: 0.3, side: THREE.DoubleSide }),
    red: std("#7d4a42", { roughness: 0.95 }),
    fence: new THREE.MeshStandardMaterial({ map: chainLink(), transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.85, metalness: 0.3, color: "#8a6a50" }),
    lampHead: std("#2c2a28", { roughness: 0.8 }),
    led: std("#4a4640", { roughness: 0.7 }),
    cabin: std("#3b3631", { roughness: 0.9 }),
    cabinTrim: std("#7d6c3e", { map: rust, roughness: 0.9 }),
    glass: new THREE.MeshStandardMaterial({ color: "#5d5a4c", transparent: true, opacity: 0.6, roughness: 0.6 }),
    startRed: std("#2a1212", { roughness: 0.7 }),
    startGreen: std("#122214", { roughness: 0.7 }),
  };
}
const rnd = (seed: number) => { let h = seed; return () => { h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x6d2b79f5 | 0; h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }; };
/** Old asphalt: bleached grey, dust drifted into it, a web of dark cracks, patches, oil stains and weeds. */
function crackedAsphalt() {
  const N = 1024, [c, g] = canvas(N, N), r = rnd(91);
  const img = g.createImageData(N, N), d = img.data;
  for (let i = 0; i < N * N; i++) { const v = 104 + (r() - 0.5) * 30; d[i * 4] = v * 1.02; d[i * 4 + 1] = v; d[i * 4 + 2] = v * 0.95; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  // (Everything big is drawn wrapped round the tile's edges, so the repeats never show as straight lines.)
  const wrap = (draw: () => void) => { for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { g.save(); g.translate(ox, oy); draw(); g.restore(); } };
  // Dust and sand blown over it, in soft drifts.
  for (let i = 0; i < 40; i++) { const x = r() * N, y = r() * N, R = 80 + r() * 260, gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(168,140,104,${0.15 + r() * 0.25})`); gr.addColorStop(1, "rgba(168,140,104,0)"); wrap(() => { g.fillStyle = gr; g.fillRect(x - R, y - R, 2 * R, 2 * R); }); }
  // Old patches, a darker grey.
  for (let i = 0; i < 2; i++) { const s = `rgba(80,80,78,${0.16 + r() * 0.1})`, x = r() * N, y = r() * N, t = r() * 3, w = 120 + r() * 80, h = 60 + r() * 50; wrap(() => { g.fillStyle = s; g.translate(x, y); g.rotate(t); g.fillRect(-w, -h, w * 2, h * 2); }); }
  // Oil stains.
  for (let i = 0; i < 3; i++) { const x = r() * N, y = r() * N, R = 10 + r() * 35, s = `rgba(30,28,26,${0.2 + r() * 0.25})`, k = 0.5 + r() * 0.5, t = r() * 3; wrap(() => { g.fillStyle = s; g.beginPath(); g.ellipse(x, y, R, R * k, t, 0, Math.PI * 2); g.fill(); }); }
  // Cracks: wandering branching lines (wrapped round the tile's edges so it repeats seamlessly).
  const crack = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    g.strokeStyle = `rgba(28,26,24,${0.75})`; g.lineWidth = w; g.lineCap = "round";
    for (let k = 0; k < len; k++) {
      const nx = x + Math.cos(a) * 6, ny = y + Math.sin(a) * 6;
      for (const [ox, oy] of [[0, 0], [N, 0], [-N, 0], [0, N], [0, -N]] as const) { g.beginPath(); g.moveTo(x + ox, y + oy); g.lineTo(nx + ox, ny + oy); g.stroke(); }
      x = ((nx % N) + N) % N; y = ((ny % N) + N) % N; a += (r() - 0.5) * 0.9;
      if (depth < 3 && r() < 0.06) crack(x, y, a + (r() < 0.5 ? 1 : -1) * (0.6 + r()), len * 0.5, w * 0.7, depth + 1);
    }
  };
  for (let i = 0; i < 20; i++) crack(r() * N, r() * N, r() * 6.28, 30 + r() * 60, 1.1 + r() * 1.6, 0);
  // Weeds in the cracks.
  for (let i = 0; i < 160; i++) { const x = r() * N, y = r() * N; for (let b = 0; b < 6; b++) { g.strokeStyle = `rgba(${80 + r() * 40},${100 + r() * 40},${40 + r() * 20},0.9)`; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 12, y + (r() - 0.5) * 12); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(40, 40); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
/** Rust: orange-brown blotches and streaks over the paint. */
function rustTexture() {
  const N = 256, [c, g] = canvas(N, N), r = rnd(17);
  g.fillStyle = "#c8c0b4"; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 90; i++) { const x = r() * N, y = r() * N, R = 6 + r() * 34, gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, `rgba(${120 + r() * 50},${60 + r() * 25},${25},0.85)`); gr.addColorStop(1, "rgba(120,60,25,0)"); g.fillStyle = gr; g.fillRect(x - R, y - R, 2 * R, 2 * R); }
  for (let i = 0; i < 40; i++) { const x = r() * N; g.fillStyle = `rgba(110,55,22,${0.25 + r() * 0.3})`; g.fillRect(x, r() * N * 0.5, 1 + r() * 3, 30 + r() * 120); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Concrete with water stains, moss and grime running down. */
function stainTexture() {
  const N = 256, [c, g] = canvas(N, N), r = rnd(23);
  g.fillStyle = "#d8d2c6"; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 70; i++) { const x = r() * N; g.fillStyle = `rgba(${60 + r() * 30},${62 + r() * 30},${50},${0.12 + r() * 0.2})`; g.fillRect(x, r() * N, 2 + r() * 10, 20 + r() * 140); }
  for (let i = 0; i < 25; i++) { const x = r() * N, y = r() * N, R = 8 + r() * 30, gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, "rgba(70,90,50,0.35)"); gr.addColorStop(1, "rgba(70,90,50,0)"); g.fillStyle = gr; g.fillRect(x - R, y - R, 2 * R, 2 * R); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
/** Ages a drawn picture: bleached and yellowed by the sun, grime, peeling and torn away in places (see-through), a
 * spray-painted tag. */
function ageCanvas(g: CanvasRenderingContext2D, W: number, H: number, seed: number, tear = true, tagged = true) {
  const r = rnd(seed);
  g.globalCompositeOperation = "saturation"; g.fillStyle = "rgba(128,128,128,0.65)"; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "multiply"; g.fillStyle = "#d9c49a"; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "screen"; g.fillStyle = "rgba(90,80,60,0.35)"; g.fillRect(0, 0, W, H);
  g.globalCompositeOperation = "source-over";
  for (let i = 0; i < 40; i++) { const x = r() * W; g.fillStyle = `rgba(60,45,30,${0.08 + r() * 0.18})`; g.fillRect(x, r() * H * 0.4, 2 + r() * 8, H * (0.2 + r() * 0.6)); }
  for (let i = 0; i < 18; i++) { const x = r() * W, y = r() * H, R = 10 + r() * W * 0.08, gr = g.createRadialGradient(x, y, 0, x, y, R); gr.addColorStop(0, "rgba(70,55,35,0.4)"); gr.addColorStop(1, "rgba(70,55,35,0)"); g.fillStyle = gr; g.fillRect(x - R, y - R, 2 * R, 2 * R); }
  // A spray-painted tag.
  g.save(); g.translate(W * (0.15 + r() * 0.6), H * (0.45 + r() * 0.35)); g.rotate((r() - 0.5) * 0.5);
  g.font = `italic 900 ${Math.round(H * 0.2)}px 'Arial Black', Arial, sans-serif`; g.lineWidth = H * 0.018; g.lineJoin = "round";
  const tag = ["RIP", "KZ", "NOX", "VLY", "ZERO", "JINX"][Math.floor(r() * 6)]!, col = ["#2c9a4a", "#d64ab0", "#2f6fd6", "#1a1a1a"][Math.floor(r() * 4)]!;
  if (tagged) { g.strokeStyle = "rgba(15,15,15,0.85)"; g.strokeText(tag, 0, 0); g.fillStyle = col; g.globalAlpha = 0.85; g.fillText(tag, 0, 0); } g.restore(); g.globalAlpha = 1;
  if (!tear) return;
  // Torn and peeled away: jagged holes from the edges (transparent).
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 5; i++) {
    const side = Math.floor(r() * 4), along = r(), size = (0.12 + r() * 0.25) * Math.min(W, H);
    const cx = side === 0 ? along * W : side === 1 ? W : side === 2 ? along * W : 0, cy = side === 0 ? 0 : side === 1 ? along * H : side === 2 ? H : along * H;
    g.beginPath();
    for (let k = 0; k <= 14; k++) { const a = (k / 14) * Math.PI * 2, rr = size * (0.5 + r() * 0.6); g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
}
function chainLink() {
  const [c, g] = canvas(64, 64);
  g.clearRect(0, 0, 64, 64); g.strokeStyle = "#ffffff"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(64, 64); g.moveTo(64, 0); g.lineTo(0, 64); g.moveTo(-32, 32); g.lineTo(32, -32); g.moveTo(32, 96); g.lineTo(96, 32);
  g.moveTo(-32, 32); g.lineTo(32, 96); g.moveTo(32, -32); g.lineTo(96, 32); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function pic(w: number, h: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, px = 1024) {
  const W = px, H = Math.round(px * h / w), [c, g] = canvas(W, H);
  draw(g, W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const checker = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number) => { const s = h / 2; for (let i = 0; i * s < w; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? "#111" : "#f4f4f4"; g.fillRect(x + i * s, y + j * s, s, s); } void n; };
function fit(g: CanvasRenderingContext2D, s: string, font: (px: number) => string, size: number, max: number) {
  let px = size;
  for (; px > 8; px -= 2) { g.font = font(px); if (g.measureText(s).width <= max) break; }
  return px;
}
/** A sports car drawn side on (nose to the right), `w` px long, its wheels' bottom at y. */
function drawCar(g: CanvasRenderingContext2D, x: number, y: number, w: number, body: string) {
  const s = w / 400;
  g.save(); g.translate(x, y); g.scale(s, s);
  // Speed streaks behind it.
  g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineCap = "round";
  for (const [yy, l, lw] of [[-58, 150, 6], [-38, 210, 5], [-78, 110, 4], [-20, 170, 4]] as const) { g.lineWidth = lw; g.beginPath(); g.moveTo(-30 - l, yy); g.lineTo(-30, yy); g.stroke(); }
  // Body: a low wedge with a long hood, the cabin set back.
  const gr = g.createLinearGradient(0, -110, 0, -10); gr.addColorStop(0, "#ff6a5a"); gr.addColorStop(0.45, body); gr.addColorStop(1, "#5e0710");
  g.fillStyle = gr; g.beginPath();
  g.moveTo(0, -30); g.bezierCurveTo(0, -55, 20, -68, 60, -72); g.lineTo(120, -78); g.bezierCurveTo(150, -118, 190, -124, 236, -118);
  g.bezierCurveTo(268, -114, 292, -96, 318, -82); g.lineTo(380, -70); g.bezierCurveTo(398, -66, 404, -50, 400, -34); g.lineTo(396, -22); g.lineTo(6, -18); g.closePath(); g.fill();
  // Glass.
  g.fillStyle = "#1b2633"; g.beginPath(); g.moveTo(136, -80); g.bezierCurveTo(160, -112, 196, -116, 232, -112); g.bezierCurveTo(258, -108, 278, -96, 296, -84); g.closePath(); g.fill();
  g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 3; g.beginPath(); g.moveTo(150, -96); g.bezierCurveTo(180, -110, 210, -112, 236, -108); g.stroke();
  // Side stripe, spoiler, lights.
  g.fillStyle = "#f6f6f6"; g.beginPath(); g.moveTo(30, -48); g.lineTo(380, -56); g.lineTo(384, -48); g.lineTo(28, -40); g.closePath(); g.fill();
  g.fillStyle = "#151515"; g.fillRect(6, -94, 52, 8); g.fillRect(24, -88, 8, 18);
  g.fillStyle = "#fff3c4"; g.beginPath(); g.ellipse(386, -60, 12, 6, -0.2, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#ff2a1a"; g.fillRect(2, -62, 10, 12);
  // Wheels.
  for (const wx of [86, 316]) {
    g.fillStyle = "#121212"; g.beginPath(); g.arc(wx, -24, 34, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#c9ced6"; g.beginPath(); g.arc(wx, -24, 20, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#7b818a"; g.lineWidth = 4; for (let k = 0; k < 5; k++) { const a = k * Math.PI * 2 / 5; g.beginPath(); g.moveTo(wx, -24); g.lineTo(wx + 18 * Math.cos(a), -24 + 18 * Math.sin(a)); g.stroke(); }
  }
  g.restore();
}
/** The big sign's face: the club's name in a flowing script over a racing car, checkered edges. */
function signPicture() {
  return pic(SIGN.w, SIGN.h, (g, W, H) => {
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0c1220"); bg.addColorStop(1, "#1b2440"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    // A sweep of light behind.
    const sw = g.createRadialGradient(W * 0.62, H * 0.75, 10, W * 0.62, H * 0.75, W * 0.55); sw.addColorStop(0, "rgba(255,120,60,0.45)"); sw.addColorStop(1, "rgba(255,120,60,0)"); g.fillStyle = sw; g.fillRect(0, 0, W, H);
    checker(g, 0, 0, W, 28, 0); checker(g, 0, H - 28, W, 28, 0);
    g.textAlign = "center"; g.textBaseline = "alphabetic";
    const name = "Ridgeway", px = fit(g, name, (p) => `${p}px Lobster, 'Pacifico', cursive`, 220, W * 0.7);
    g.font = `${px}px Lobster, 'Pacifico', cursive`;
    g.shadowColor = "rgba(0,0,0,0.6)"; g.shadowBlur = 18; g.shadowOffsetY = 6;
    const tg = g.createLinearGradient(0, H * 0.12, 0, H * 0.5); tg.addColorStop(0, "#fff6d8"); tg.addColorStop(0.55, "#ffcf45"); tg.addColorStop(1, "#ff8a1e"); g.fillStyle = tg;
    g.fillText(name, W * 0.5, H * 0.47);
    g.lineWidth = 4; g.strokeStyle = "#7a2a00"; g.shadowColor = "transparent"; g.strokeText(name, W * 0.5, H * 0.47);
    const sub = "RACING CLUB", sp = fit(g, sub, (p) => `${p}px Bungee, 'Arial Black', sans-serif`, 76, W * 0.5);
    g.font = `${sp}px Bungee, 'Arial Black', sans-serif`; g.fillStyle = "#ffffff"; g.letterSpacing = "6px"; g.fillText(sub, W * 0.38, H * 0.7);
    g.letterSpacing = "0px";
    drawCar(g, W * 0.58, H * 0.9, W * 0.36, "#d11f2f");
  }, 2048);
}
/** Valleystop's sign: the same design, faded and rusted, a letter fallen off (its clean outline left behind), a
 * corner broken away and graffiti over it. */
function valleySignPicture() {
  return pic(SIGN.w, SIGN.h, (g, W, H) => {
    const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#0c1220"); bg.addColorStop(1, "#1b2440"); g.fillStyle = bg; g.fillRect(0, 0, W, H);
    checker(g, 0, 0, W, 28, 0); checker(g, 0, H - 28, W, 28, 0);
    g.textBaseline = "alphabetic";
    const name = "Valleystop", font = (p: number) => `${p}px Lobster, 'Pacifico', cursive`, px = fit(g, name, font, 220, W * 0.7);
    g.font = font(px); g.textAlign = "left";
    const total = g.measureText(name).width, x0 = W * 0.5 - total / 2, y = H * 0.47;
    const tg = g.createLinearGradient(0, H * 0.12, 0, H * 0.5); tg.addColorStop(0, "#fff6d8"); tg.addColorStop(0.55, "#ffcf45"); tg.addColorStop(1, "#ff8a1e");
    let x = x0;
    for (let i = 0; i < name.length; i++) {
      const ch = name[i]!, w = g.measureText(ch).width;
      // (The second "l" fell off long ago: where it was, the paint behind is less faded — its ghost.)
      if (i === 3) { g.fillStyle = "rgba(70,90,140,0.55)"; g.fillText(ch, x, y); }
      else if (i === 6) { g.save(); g.translate(x + w / 2, y); g.rotate(0.35); g.fillStyle = tg; g.fillText(ch, -w / 2, 18); g.restore(); }
      else { g.fillStyle = tg; g.fillText(ch, x, y); g.lineWidth = 4; g.strokeStyle = "#7a2a00"; g.strokeText(ch, x, y); }
      x += w;
    }
    const sub = "RACING CLUB", sp = fit(g, sub, (p) => `${p}px Bungee, 'Arial Black', sans-serif`, 76, W * 0.5);
    g.font = `${sp}px Bungee, 'Arial Black', sans-serif`; g.fillStyle = "#ffffff"; g.textAlign = "center"; g.letterSpacing = "6px"; g.fillText(sub, W * 0.38, H * 0.7); g.letterSpacing = "0px";
    drawCar(g, W * 0.58, H * 0.9, W * 0.36, "#d11f2f");
    ageCanvas(g, W, H, 5, false);
    // Rust running down from the top edge, and a broken-off corner.
    const r = rnd(8);
    for (let i = 0; i < 70; i++) { const rx = r() * W; g.fillStyle = `rgba(${110 + r() * 40},${50 + r() * 20},20,${0.2 + r() * 0.35})`; g.fillRect(rx, 0, 2 + r() * 6, H * (0.05 + r() * 0.4)); }
    g.globalCompositeOperation = "destination-out";
    g.beginPath(); g.moveTo(W, H * 0.48); g.lineTo(W * 0.93, H * 0.62); g.lineTo(W * 0.955, H * 0.78); g.lineTo(W * 0.88, H); g.lineTo(W, H); g.closePath(); g.fill();
    g.globalCompositeOperation = "source-over";
  }, 2048);
}
/** Valleystop's posters: what was last pasted up, bleached and torn. */
function oldPosters(): Poster[] {
  return [
    { w: 6, h: 3, draw: (g, W, H) => {
      g.fillStyle = "#0f1626"; g.fillRect(0, 0, W, H); checker(g, 0, 0, W, 36, 0);
      center(g, "GRAND PRIX", H * 0.26, `${fit(g, "GRAND PRIX", (p) => `${p}px Bungee, sans-serif`, 92, W * 0.9)}px Bungee, sans-serif`, "#ffcf45", W);
      center(g, "Last race of the season", H * 0.5, "700 44px Arial, sans-serif", "#ffffff", W);
      center(g, "October 16, 1955", H * 0.7, "800 52px Arial, sans-serif", "#ffe9b0", W);
      ageCanvas(g, W, H, 11, true, false);
    } },
    { w: 6, h: 3, draw: (g, W, H) => {
      g.fillStyle = "#efe6d2"; g.fillRect(0, 0, W, H);
      center(g, "CLOSED", H * 0.32, "900 150px Arial, sans-serif", "#b0161f", W);
      center(g, "Thank you to all our members", H * 0.62, "700 40px Arial, sans-serif", "#222", W);
      center(g, "and drivers", H * 0.76, "700 40px Arial, sans-serif", "#222", W);
      ageCanvas(g, W, H, 12);
    } },
    { w: 6, h: 3, draw: (g, W, H) => {
      g.fillStyle = "#101010"; g.fillRect(0, 0, W, H);
      drawCar(g, W * 0.12, H * 0.72, W * 0.6, "#1f5fff");
      center(g, "FEEL THE SPEED", H * 0.17, "italic 900 76px Arial, sans-serif", "#ffffff", W);
      ageCanvas(g, W, H, 13);
    } },
    { w: 6, h: 3, draw: (g, W, H) => {
      g.fillStyle = "#f4f0e6"; g.fillRect(0, 0, W, H); g.fillStyle = "#1d4f9a"; g.fillRect(0, 0, W, H * 0.34);
      center(g, "FOR SALE", H * 0.17, "900 96px Arial, sans-serif", "#ffffff", W);
      center(g, "Land and buildings", H * 0.5, "800 52px Arial, sans-serif", "#1b1b1b", W);
      center(g, "Track · Grandstands · Parking", H * 0.68, "600 36px Arial, sans-serif", "#333", W);
      ageCanvas(g, W, H, 14);
    } },
  ];
}
/** Valleystop's old leaderboard: painted by hand long ago, dusty and stained, a corner broken away. Only the record
 * on top can still be read; the names under it have flaked off. */
function boardPicture() {
  return pic(BOARD.w, BOARD.h, (g, W, H) => {
    const r = rnd(55);
    g.fillStyle = "#1d2a22"; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#cbbf9c"; g.lineWidth = 10; g.strokeRect(18, 18, W - 36, H - 36);
    center(g, "FASTEST LAP", H * 0.14, `${fit(g, "FASTEST LAP", (p) => `${p}px Bungee, 'Arial Black', sans-serif`, 84, W * 0.7)}px Bungee, 'Arial Black', sans-serif`, "#ffcf45", W);
    g.fillStyle = "#cbbf9c"; g.fillRect(W * 0.06, H * 0.245, W * 0.88, 5);
    const cs = Math.floor(LAP_RECORD.ms / 10), two = (n: number) => String(n).padStart(2, "0"), time = `${two(Math.floor(cs / 6000))}:${two(Math.floor(cs / 100) % 60)}:${two(cs % 100)}`;
    const name = "\u2060" + LAP_RECORD.name, np = fit(g, name, (p) => `800 ${p}px Arial, sans-serif`, 74, W * 0.86);
    g.fillStyle = "#fff6dd"; g.font = `800 ${np}px Arial, sans-serif`; g.textAlign = "center"; g.fillText(name, W / 2, H * 0.37);
    center(g, time, H * 0.56, "900 128px 'Arial Black', Arial, sans-serif", "#ffffff", W);
    // The places under it: numbers, and what's left of the names (flakes of paint).
    for (let i = 0; i < 3; i++) {
      const y = H * (0.73 + i * 0.085);
      g.textAlign = "left"; g.font = "800 34px Arial, sans-serif"; g.fillStyle = "rgba(230,220,190,0.65)"; g.fillText(`${i + 2}`, W * 0.1, y);
      for (let k = 0; k < 60; k++) { const x = W * (0.17 + r() * 0.62); g.fillStyle = `rgba(230,220,190,${0.12 + r() * 0.4})`; g.fillRect(x, y - 13 + r() * 24, 2 + r() * 15, 2 + r() * 5); }
    }
    ageCanvas(g, W, H, 61, false, false);
    // Dust settled over it, thickest at the bottom, and long scratches.
    const d = g.createLinearGradient(0, H * 0.35, 0, H); d.addColorStop(0, "rgba(176,150,112,0)"); d.addColorStop(1, "rgba(176,150,112,0.5)"); g.fillStyle = d; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 16; i++) { const x = r() * W, y = r() * H; g.strokeStyle = `rgba(20,16,10,${0.2 + r() * 0.35})`; g.lineWidth = 1 + r() * 2.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 260, y + (r() - 0.5) * 90); g.stroke(); }
    // The broken corner (bottom right) and a bite out of the top edge.
    g.globalCompositeOperation = "destination-out";
    g.beginPath(); g.moveTo(W, H * 0.66); g.lineTo(W * 0.93, H * 0.72); g.lineTo(W * 0.9, H * 0.86); g.lineTo(W * 0.8, H * 0.91); g.lineTo(W * 0.77, H); g.lineTo(W, H); g.closePath(); g.fill();
    g.beginPath(); g.moveTo(W * 0.1, 0); g.lineTo(W * 0.13, H * 0.05); g.lineTo(W * 0.17, H * 0.03); g.lineTo(W * 0.2, 0); g.closePath(); g.fill();
    g.globalCompositeOperation = "source-over";
  }, 1536);
}
/** A plank with CLOSED painted on it by hand, nailed over the cabins' windows. */
function closedPlank() {
  return pic(2.6, 0.5, (g, W, H) => {
    g.fillStyle = "#7a5a3a"; g.fillRect(0, 0, W, H);
    const r = rnd(4);
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(50,32,18,${0.2 + r() * 0.3})`; g.lineWidth = 1 + r() * 2; const y = r() * H; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(W * 0.3, y + (r() - 0.5) * 10, W * 0.6, y + (r() - 0.5) * 10, W, y + (r() - 0.5) * 8); g.stroke(); }
    g.font = `900 ${Math.round(H * 0.62)}px 'Arial Black', Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillStyle = "rgba(235,235,225,0.9)"; g.fillText("CLOSED", W / 2, H / 2 + 2);
  }, 512);
}
type Poster = { w: number; h: number; draw: (g: CanvasRenderingContext2D, W: number, H: number) => void };
const posterTex = (p: Poster) => pic(p.w, p.h, p.draw, 768);
const center = (g: CanvasRenderingContext2D, s: string, y: number, font: string, color: string, W: number) => { g.font = font; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = color; g.fillText(s, W / 2, y); };
function posters(): Poster[] {
  const money = (n: number) => `$${n.toLocaleString("en-US")}`;
  return [
    { w: 6, h: 3, draw: (g, W, H) => {
      g.fillStyle = "#0f1626"; g.fillRect(0, 0, W, H); checker(g, 0, 0, W, 36, 0);
      center(g, "GRAND PRIX", H * 0.24, `${fit(g, "GRAND PRIX", (p) => `${p}px Bungee, sans-serif`, 92, W * 0.9)}px Bungee, sans-serif`, "#ffcf45", W);
      center(g, `Every day at ${clockHour(CIRCUIT.raceHour)}`, H * 0.44, "700 44px Arial, sans-serif", "#ffffff", W);
      center(g, `24 cars · ${LAPS} laps · ${(TRACK_LENGTH / 1000).toFixed(1)} km a lap`, H * 0.6, "600 34px Arial, sans-serif", "#cfe1ff", W);
      center(g, "Book at the ticket cabin", H * 0.78, "700 34px Arial, sans-serif", "#9ef0a8", W);
    } },
    { w: 6, h: 3, draw: (g, W, H) => {
      const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, "#d11f2f"); gr.addColorStop(1, "#6b0a13"); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      checker(g, 0, H - 36, W, 36, 0);
      center(g, "PRIZE MONEY", H * 0.17, "900 70px Arial, sans-serif", "#ffffff", W);
      center(g, `1st ${money(CIRCUIT_PRIZES[0])}`, H * 0.37, "900 60px Arial, sans-serif", "#ffd34d", W);
      center(g, `2nd ${money(CIRCUIT_PRIZES[1])} · 3rd ${money(CIRCUIT_PRIZES[2])}`, H * 0.55, "800 44px Arial, sans-serif", "#ffffff", W);
      center(g, `4th to 10th ${money(CIRCUIT_PRIZES[3])}`, H * 0.71, "700 36px Arial, sans-serif", "#ffe2c4", W);
    } },
    { w: 6, h: 3, draw: (g, W, H) => {
      g.fillStyle = "#13233f"; g.fillRect(0, 0, W, H); checker(g, 0, 0, W, 36, 0);
      center(g, "JOIN THE CLUB", H * 0.25, "900 76px Arial, sans-serif", "#ffcf45", W);
      center(g, `Members race for free · ${money(CIRCUIT_PRICES.membership)} a week`, H * 0.48, "700 38px Arial, sans-serif", "#ffffff", W);
      center(g, `One race ${money(CIRCUIT_PRICES.race)} · Grandstand ticket ${money(CIRCUIT_PRICES.ticket)}`, H * 0.64, "600 32px Arial, sans-serif", "#cfe1ff", W);
      center(g, `Open ${clockHour(CIRCUIT.opens)} – ${clockHour(CIRCUIT.closes)}`, H * 0.8, "700 34px Arial, sans-serif", "#9ef0a8", W);
    } },
    { w: 6, h: 3, draw: (g, W, H) => {
      g.fillStyle = "#101010"; g.fillRect(0, 0, W, H);
      drawCar(g, W * 0.12, H * 0.72, W * 0.6, "#1f5fff");
      center(g, "FEEL THE SPEED", H * 0.17, "italic 900 76px Arial, sans-serif", "#ffffff", W);
      center(g, "Custom paint at the paint shop", H * 0.86, "700 34px Arial, sans-serif", "#ffcf45", W);
    } },
  ];
}
function cabinSign(text: string, bg: string, old = false) {
  return pic(3.2, 0.7, (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const px = fit(g, text, (p) => `900 ${p}px 'Arial Black', Arial, sans-serif`, Math.floor(H * 0.6), W * 0.88);
    g.font = `900 ${px}px 'Arial Black', Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.fillText(text, W / 2, H / 2 + 2);
    if (old) ageCanvas(g, W, H, text.length * 7, false);
  }, 512);
}
function checkerTex() {
  const [c, g] = canvas(128, 16);
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? "#111" : "#f4f4f4"; g.fillRect(i * 8, j * 8, 8, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  return t;
}

// ─── Shapes ──────────────────────────────────────────────────────────────────────────────────────────────────────
/** A flat strip along the track between lateral offsets a(p) and b(p) at height y; points `use` keeps (runs joined). */
function strip(a: (p: CTrackPoint) => number, b: (p: CTrackPoint) => number, y: number, keep: (p: CTrackPoint, i: number) => boolean = () => true, color?: (i: number) => THREE.Color) {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], n = TRACK.length;
  let prev = -1;
  for (let k = 0; k <= n; k++) {
    const i = k % n, p = TRACK[i]!;
    if (!keep(p, i)) { prev = -1; continue; }
    const la = a(p), lb = b(p), base = pos.length / 3;
    for (const l of [la, lb]) {
      const u = p.u - p.tv * l, v = p.v + p.tu * l;
      pos.push(u, y, v); uv.push((u + CIRCUIT.cx) / CITY_GROUND_SIZE, (v + CIRCUIT.cz) / CITY_GROUND_SIZE);
      if (color) { const c = color(i); col.push(c.r, c.g, c.b); }
    }
    if (prev >= 0) idx.push(prev, prev + 1, base, prev + 1, base + 1, base);
    prev = base;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  if (color) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  // (Facing up whichever way it was wound.)
  const nor = g.getAttribute("normal") as THREE.BufferAttribute;
  for (let i = 0; i < nor.count; i++) nor.setXYZ(i, 0, 1, 0);
  const ix = g.getIndex()!;
  for (let t = 0; t < ix.count; t += 3) {
    const A = ix.getX(t), B = ix.getX(t + 1), C = ix.getX(t + 2);
    const ax = pos[A * 3]!, az = pos[A * 3 + 2]!, bx = pos[B * 3]!, bz = pos[B * 3 + 2]!, cx = pos[C * 3]!, cz = pos[C * 3 + 2]!;
    if ((bx - ax) * (cz - az) - (bz - az) * (cx - ax) > 0) { ix.setX(t + 1, C); ix.setX(t + 2, B); }
  }
  return g;
}
function quad(u0: number, u1: number, v0: number, v1: number, y: number) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([u0, y, v0, u0, y, v1, u1, y, v1, u1, y, v0], 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const U = (u: number) => (u + CIRCUIT.cx) / CITY_GROUND_SIZE, V = (v: number) => (v + CIRCUIT.cz) / CITY_GROUND_SIZE;
  g.setAttribute("uv", new THREE.Float32BufferAttribute([U(u0), V(v0), U(u0), V(v1), U(u1), V(v1), U(u1), V(v0)], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (yaw) g.rotateY(yaw); g.translate(x, y, z); return g; };
const merge = (list: THREE.BufferGeometry[]) => { const g = mergeGeometries(list.map((x) => x.index ? x.toNonIndexed() : x)) ?? new THREE.BufferGeometry(); for (const x of list) x.dispose(); return g; };

/** The catch fence: posts and a chain-link panel along both edges of the closed zone, wherever that edge isn't
 * inside another part of the zone (the inside of a hairpin), so it never crosses the track. */
function fenceGeometry(ab = false) {
  const H = FENCE_H, posts: THREE.Matrix4[] = [], panel: number[] = [], puv: number[] = [], pidx: number[] = [], rails: THREE.BufferGeometry[] = [];
  const n = TRACK.length, every = FENCE_EVERY;
  for (const side of [-1, 1]) {
    let prev: [number, number, number] | null = null, along = 0;
    for (let k = 0; k <= n; k += every) {
      const i = k % n, p = TRACK[i]!, off = zoneHalf(p) * side;
      const u = p.u - p.tv * off, v = p.v + p.tu * off;
      if (inZone(u, v, -0.6)) { prev = null; continue; }
      // (Valleystop's: whole runs fallen or gone, others leaning out and sagging.)
      const wr = fenceWear(k, side, p), gone = ab && wr.gone, lean = ab ? wr.lean : 0, ox = -p.tv * side * lean, oz = p.tu * side * lean, top = H - lean * 0.45;
      if (gone) { prev = [u, v, along]; continue; }
      if (prev && Math.hypot(u - prev[0], v - prev[1]) < every * 3.5) {
        const d = Math.hypot(u - prev[0], v - prev[1]), base = panel.length / 3;
        panel.push(prev[0], 0, prev[1], prev[0] + ox, top, prev[1] + oz, u + ox, top, v + oz, u, 0, v);
        puv.push(along / 1.5, 0, along / 1.5, H / 1.5, (along + d) / 1.5, H / 1.5, (along + d) / 1.5, 0);
        pidx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        for (const y of ab ? [0.08] : [0.08, H - 0.05]) { const r = new THREE.CylinderGeometry(0.035, 0.035, d, 5); r.rotateZ(Math.PI / 2); r.rotateY(-Math.atan2(v - prev[1], u - prev[0])); r.translate((u + prev[0]) / 2, y, (v + prev[1]) / 2); rails.push(r); }
        along += d;
      }
      if (k % (every * 2) === 0) {
        if (!ab) posts.push(new THREE.Matrix4().makeTranslation(u, H / 2, v));
        else if (wear(k, 2) > 0.2) { const t = new THREE.Matrix4().makeTranslation(u, 0, v).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(p.tu, 0, p.tv), side * Math.atan2(lean, H) + (wear(k, 5) - 0.5) * 0.12)).multiply(new THREE.Matrix4().makeTranslation(0, H / 2, 0)); posts.push(t); }
      }
      prev = [u, v, along];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(panel, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(puv, 2));
  g.setIndex(pidx); g.computeVertexNormals();
  return { panel: g, posts, rails: merge(rails), H };
}
/** A grandstand in its own frame (x along it, from the left end as you face the track; z back from its front;
 * y up): row floors stepping up, the stairs at the left end, side and back walls, a roof on posts at the back. */
function standGeometry(s: Stand, ab = false, si = 0) {
  const L = standLen(s), D = standDepth(s), half = L / 2, top = s.rows * ROW_H, conc: THREE.BufferGeometry[] = [], steel: THREE.BufferGeometry[] = [], roof: THREE.BufferGeometry[] = [];
  for (let r = 0; r < s.rows; r++) {
    const y = (r + 1) * ROW_H, d0 = r * ROW_D;
    conc.push(box(L, y, ROW_D, 0, y / 2, d0 + ROW_D / 2));
  }
  // Stairs: two big steps a row, at the left end.
  const n = s.rows * STAND_STEPS;
  for (let k = 0; k < n + 1; k++) {
    const d0 = stairsStart + k * TREAD, y = Math.min(n, k + 1) * STEP_RISE;
    conc.push(box(STAIR_W, y, TREAD, -half - STAIR_W / 2, y / 2, d0 + TREAD / 2));
  }
  // Walls: the back, the far (right) end, the stairs' outer side; a handrail up the stairs.
  conc.push(box(L + STAIR_W, top + 1.2, 0.3, -STAIR_W / 2, (top + 1.2) / 2, D + 0.15));
  conc.push(box(0.25, top + 1.0, D, half + 0.125, (top + 1.0) / 2, D / 2));
  conc.push(box(0.2, top + 1.0, D - stairsStart, -half - STAIR_W - 0.1, (top + 1.0) / 2, (D + stairsStart) / 2));
  const rise = Math.atan2(top, D - stairsStart), len = Math.hypot(top, D - stairsStart);
  { const r = new THREE.CylinderGeometry(0.03, 0.03, len, 6); r.rotateZ(Math.PI / 2); r.rotateY(Math.PI / 2); r.rotateX(-rise); r.translate(-half - STAIR_W + 0.15, top / 2 + 1.0, (D + stairsStart) / 2); steel.push(r); }
  // Front rail along the bottom row.
  steel.push(box(L, 0.05, 0.05, 0, ROW_H + 1.0, 0.08));
  for (let x = -half; x <= half + 1e-6; x += 3) steel.push(box(0.05, 1.0, 0.05, x, ROW_H + 0.5, 0.08));
  // Roof: posts along the back, a slab cantilevered over the seats.
  for (let x = -half - STAIR_W; x <= half + 1e-6; x += 8) steel.push(box(0.3, 4.2, 0.3, x, top + 2.1, D + 0.15));
  if (!ab) roof.push(box(L + STAIR_W + 0.6, 0.18, D + 1.6, -STAIR_W / 2, top + 4.2, D / 2 - 0.4));
  else {
    // What the sheets lie on: a beam along the back posts, one along the front, and a rafter out from every post.
    const xa = -half - STAIR_W, Lb = half - xa + 0.3, mx = (xa + half) / 2;
    steel.push(box(Lb, 0.22, 0.2, mx, top + 4.06, D + 0.15), box(Lb, 0.14, 0.12, mx, top + 4.1, -1.05), box(0.3, 4.2, 0.3, half, top + 2.1, D + 0.15), box(0.14, 0.2, D + 1.3, half, top + 4.07, D / 2 - 0.45));
    for (let x = xa; x <= half + 1e-6; x += 8) steel.push(box(0.14, 0.2, D + 1.3, x, top + 4.07, D / 2 - 0.45));
    // (Valleystop's roof: rusty sheets 4 m wide, many blown away; a few sag down at the front.)
    const W0 = L + STAIR_W + 0.6, n = Math.ceil(W0 / 4);
    for (let k = 0; k < n; k++) {
      const h = wear(si * 100 + k, 6), x = -STAIR_W / 2 - W0 / 2 + (k + 0.5) * (W0 / n);
      if (h < 0.38) continue;
      const g = new THREE.BoxGeometry(W0 / n - 0.06, 0.06, D + 1.6);
      if (h > 0.9) { g.translate(0, 0, -(D + 1.6) / 2); g.rotateX(-0.3); g.translate(x, top + 4.2, D + 0.4); }
      else g.translate(x, top + 4.2, D / 2 - 0.4);
      roof.push(g);
    }
  }
  return { conc: merge(conc), steel: merge(steel), roof: merge(roof), top, D, L };
}
function seatGeometry() {
  const parts = [box(0.5, 0.08, 0.42, 0, CHAIR.seatTop - 0.04, 0.02), box(0.5, 0.42, 0.06, 0, CHAIR.seatTop + 0.17, 0.24), box(0.08, CHAIR.seatTop - 0.08, 0.32, 0, (CHAIR.seatTop - 0.08) / 2, 0.06)];
  return merge(parts);
}

/** The strips where the pavement breaks up into the dirt: both edges of the track, and round every paved rectangle. */
function pavementEdges() {
  const uv = (u: number, v: number) => [(u + CIRCUIT.cx) / CITY_GROUND_SIZE, (v + CIRCUIT.cz) / CITY_GROUND_SIZE] as const;
  type P3 = readonly [number, number, number];
  const rows: ([P3, P3] | null)[] = [], Y0 = 0.05, Y1 = 0.03, n = TRACK.length;
  for (const side of [-1, 1]) {
    for (let k = 0; k <= n; k++) {
      const p = TRACK[k % n]!, a = side * p.w / 2, b = side * (p.w / 2 + fadeWidth(k % n, side));
      rows.push([[p.u - p.tv * a, Y0, p.v + p.tu * a], [p.u - p.tv * b, Y1, p.v + p.tu * b]]);
    }
    rows.push(null);
  }
  for (const [ri, q] of PAVED.entries()) {
    // (Round the rectangle, the corners cut off so the strip turns with them.)
    const corner = [[q.u0, q.v0], [q.u1, q.v0], [q.u1, q.v1], [q.u0, q.v1]] as const, out = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
    for (let s = 0; s <= 4; s++) {
      const [ax, az] = corner[s % 4]!, [bx, bz] = corner[(s + 1) % 4]!, [nx, nz] = out[s % 4]!, L = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.ceil(L / 2));
      for (let k = 0; k <= (s === 4 ? 0 : m); k++) { const f = k / m, u = ax + (bx - ax) * f, v = az + (bz - az) * f, w = fadeWidth(f * L, ri * 3 + s % 4); rows.push([[u, Y0, v], [u + nx * w, Y1, v + nz * w]]); }
    }
    rows.push(null);
  }
  return edgeGeometry(rows, uv);
}

// ─── The circuit, drawn ──────────────────────────────────────────────────────────────────────────────────────────
export const CircuitWorld = memo(function CircuitWorld({ state, site }: { state: GameState; site: CircuitSite }) {
  const ab = site.abandoned;
  const m = useMemo(() => mats(ab), [ab]);
  const edgeMat = useMemo(() => softEdge(m.asphalt as THREE.MeshStandardMaterial, "circuit"), [m]);
  const root = useRef<THREE.Group>(null);
  const geo = useMemo(() => {
    const curbAt = (p: CTrackPoint) => Math.abs(p.k) > 1 / 70;
    const red = new THREE.Color(ab ? "#8e5246" : "#d42424"), wht = new THREE.Color(ab ? "#b9b1a0" : "#f3f3f3");
    const stripe = (i: number) => (Math.floor(i * TRACK_LENGTH / TRACK.length / 3) % 2 ? red : wht);
    // (Valleystop's paint has worn off in long runs; its curbs are broken up.)
    const worn = (salt: number, keep: number) => (_p: CTrackPoint, i: number) => !ab || wear(Math.floor(i / 23), salt) < keep;
    const lines: THREE.BufferGeometry[] = [
      strip((p) => -p.w / 2 + 0.25, (p) => -p.w / 2 + 0.55, 0.06, worn(8, 0.62)),
      strip((p) => p.w / 2 - 0.55, (p) => p.w / 2 - 0.25, 0.06, worn(9, 0.62)),
    ];
    // Grid boxes: a short line ahead of each slot and its side.
    for (let i = 0; i < SLOTS; i++) {
      if (ab && wear(i, 10) < 0.45) continue;
      const g = gridSpot(i), a = Math.atan2(g.tu, g.tv);
      const ax = g.u + g.tu * 2.6, av = g.v + g.tv * 2.6;
      lines.push(box(2.4, 0.004, 0.2, ax, 0.062, av, a));
      lines.push(box(0.15, 0.004, 1.4, ax - g.tv * 1.15 - g.tu * 0.6, 0.062, av + g.tu * 1.15 - g.tv * 0.6, a));
    }
    // The paved lot's bay lines.
    lotBays().forEach((b, bi) => { for (const s of [-1, 1]) if (!ab || wear(bi * 2 + (s > 0 ? 1 : 0), 11) > 0.45) lines.push(box(0.12, 0.004, LOT.bayL - 0.4, b.u + s * LOT.bayW / 2, 0.062, b.v)); });
    const start = pointAt(START_S);
    const fence = fenceGeometry(ab);
    return {
      track: strip((p) => -p.w / 2, (p) => p.w / 2, 0.05),
      curbs: merge([strip((p) => -p.w / 2 - 1.2, (p) => -p.w / 2, 0.058, (p, i) => curbAt(p) && worn(12, 0.7)(p, i), stripe), strip((p) => p.w / 2, (p) => p.w / 2 + 1.2, 0.058, (p, i) => curbAt(p) && worn(13, 0.7)(p, i), stripe)]),
      lines: merge(lines),
      edges: pavementEdges(),
      paved: merge([...PAVED.map((r) => quad(r.u0, r.u1, r.v0, r.v1, 0.05))]),
      start: { u: start.u, v: start.v, yaw: Math.atan2(start.tu, start.tv), w: start.w },
      fence,
      stands: STANDS.map((s, i) => ({ s, g: standGeometry(s, ab, i), yaw: Math.atan2(-s.fu, -s.fv) })),
    };
  }, [ab]);
  const seatGeo = useMemo(seatGeometry, []);
  const seatMesh = useMemo(() => {
    const mesh = new THREE.InstancedMesh(seatGeo, m.seat, SEATS.length), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    let n = 0;
    SEATS.forEach((s, i) => {
      const st = ab ? seatState(i) : 0;
      if (st === 1) return;
      // (A broken-off seat lies tipped over where it stood.)
      if (st === 2) mesh.setMatrixAt(n++, mt.compose(new THREE.Vector3(s.u - Math.sin(s.yaw) * 0.12, s.y + 0.06, s.v - Math.cos(s.yaw) * 0.12), q.setFromEuler(e.set(1.35, s.yaw + Math.PI + (wear(i, 4) - 0.5) * 0.7, 0.1)), one));
      else mesh.setMatrixAt(n++, mt.compose(new THREE.Vector3(s.u, s.y, s.v), q.setFromEuler(e.set(0, s.yaw + Math.PI, 0)), one));
    });
    mesh.count = n;
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere();
    return mesh;
  }, [seatGeo, m, ab]);
  const postMesh = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.05, 0.05, geo.fence.H, 6), mesh = new THREE.InstancedMesh(g, m.steel, geo.fence.posts.length);
    geo.fence.posts.forEach((p, i) => mesh.setMatrixAt(i, p)); mesh.computeBoundingSphere();
    return mesh;
  }, [geo, m]);
  // Light poles: a mast, a cross arm and four LED heads each; every glow in the place is one batch of sprites.
  const poles = useMemo(() => {
    const mast = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.22, 1, 8).translate(0, 0.5, 0), m.steel, LIGHT_POLES.length);
    const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(2.66, 0.1, 0.1), m.steel, LIGHT_POLES.length);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.16, 0.38), m.led, LIGHT_POLES.length * 4);
    const glowPts: number[] = [], mt = new THREE.Matrix4();
    let nh = 0;
    LIGHT_POLES.forEach((l, i) => {
      // (Valleystop's poles are dead: some lean, a few have fallen flat, heads are missing.)
      const lean = ab ? poleLean(i) : { a: 0, t: 0 }, fallen = ab && poleFallen(i);
      const tilt = fallen ? Math.PI / 2 - 0.04 : lean.t > 0.09 ? lean.t : 0, axis = new THREE.Vector3(Math.cos(lean.a), 0, Math.sin(lean.a));
      const base = new THREE.Matrix4().makeTranslation(l.u, fallen ? 0.22 : 0, l.v).multiply(new THREE.Matrix4().makeRotationAxis(axis, tilt));
      mast.setMatrixAt(i, base.clone().multiply(new THREE.Matrix4().makeScale(1, l.h, 1)));
      arm.setMatrixAt(i, base.clone().multiply(mt.makeTranslation(0, l.h - 0.02, 0)));
      for (let k = 0; k < 4; k++) {
        if (ab && wear(i * 4 + k, 14) < 0.35) continue;
        const x = (k - 1.5) * 0.7;
        head.setMatrixAt(nh++, base.clone().multiply(mt.makeTranslation(x, l.h + 0.1, 0)));
        if (!ab) glowPts.push(l.u + x, l.h, l.v);
      }
    });
    head.count = nh;
    // (The start gantry's lamps and the plaza's string lights glow too.)
    if (!ab) for (let u = -24; u <= 124; u += 1.85) glowPts.push(u, stringY(u), 247.5);
    mast.computeBoundingSphere(); arm.computeBoundingSphere(); head.computeBoundingSphere();
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(glowPts, 3));
    const pm = new THREE.PointsMaterial({ map: makeGlow(), color: "#dfe8ff", size: 3.2, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false });
    return { mast, arm, head, glow: new THREE.Points(g, pm), pm };
  }, [m, ab]);
  const pics = useMemo(() => ({ sign: ab ? valleySignPicture() : signPicture(), posters: (ab ? oldPosters() : posters()).map(posterTex), tickets: cabinSign("TICKETS", "#c8102e", ab), paint: cabinSign("PAINT SHOP", "#1f56b8", ab), checker: checkerTex(), plank: ab ? closedPlank() : null }), [ab]);
  const signMat = useMemo(() => ab
    ? new THREE.MeshStandardMaterial({ map: pics.sign, alphaTest: 0.5, roughness: 0.85 })
    : new THREE.MeshStandardMaterial({ map: pics.sign, emissiveMap: pics.sign, emissive: "#ffffff", emissiveIntensity: 0.15, roughness: 0.5 }), [pics, ab]);
  const posterMats = useMemo(() => pics.posters.map((t) => (ab
    ? new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.5, roughness: 0.9 })
    : new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: "#ffffff", emissiveIntensity: 0.05, roughness: 0.6 }))), [pics, ab]);
  const lights = useRef<THREE.MeshStandardMaterial[]>([]);
  const [startBulbs] = useState(() => Array.from({ length: 5 }, (_, i) => i));
  const accessLen = useRef(0);
  // (The streets' asphalt picture comes from park.glb: until it has loaded the stand-in is used, then swapped.)
  const asphaltReal = useRef(modelReady("park"));
  useFrame(() => {
    const r = root.current;
    if (r) r.position.y = siteY(site);
    if (ab) return;
    if (!asphaltReal.current && modelReady("park")) { asphaltReal.current = true; m.asphalt.map?.dispose(); m.asphalt.map = cityAsphalt(); m.asphalt.needsUpdate = true; edgeMat.map = m.asphalt.map; edgeMat.needsUpdate = true; }
    const d = state.darkness;
    m.led.emissiveIntensity = 0.6 + d * 5;
    poles.pm.opacity = 0.12 + d * 0.85;
    signMat.emissiveIntensity = 0.15 + d * 0.9;
    for (const pm of posterMats) pm.emissiveIntensity = 0.05 + d * 0.55;
    // The start lights: five reds lighting one by one through the countdown, all out and the greens on at GO.
    const run = state.circuitRace, c = run ? run.t - GRID : -1;
    const reds = run && c >= 0 && c < COUNT ? Math.min(5, 1 + Math.floor(c / (COUNT / 5))) : 0;
    const green = !!run && c >= COUNT && c < COUNT + 6;
    m.startRed.emissiveIntensity = reds > 0 ? 4 : 0;
    m.startGreen.emissiveIntensity = green ? 4 : 0;
    lights.current.forEach((mat, i) => { mat.emissiveIntensity = i < reds ? 4 : 0; });
  });
  // The access road: from the pad's south edge to the country road's north edge.
  const access = useMemo(() => {
    if (ab) return null;
    const zEnd = roadCenter("x", CIRCUIT.cx + ACCESS.u) - MAIN_ROAD_WIDTH / 2 + 0.6, v1 = zEnd - CIRCUIT.cz;
    accessLen.current = v1 - CIRCUIT.hv;
    if (v1 <= CIRCUIT.hv) return null;
    const rows: ([readonly [number, number, number], readonly [number, number, number]] | null)[] = [];
    for (const s of [-1, 1]) {
      for (let v = CIRCUIT.hv - 1; ; v = Math.min(v1, v + 2)) { const u = ACCESS.u + s * ACCESS.half; rows.push([[u, 0.05, v], [u + s * fadeWidth(v, s), 0.03, v]]); if (v >= v1) break; }
      rows.push(null);
    }
    return { road: quad(ACCESS.u - ACCESS.half, ACCESS.u + ACCESS.half, CIRCUIT.hv - 1, v1, 0.05), edges: edgeGeometry(rows, (u, v) => [(u + CIRCUIT.cx) / CITY_GROUND_SIZE, (v + CIRCUIT.cz) / CITY_GROUND_SIZE] as const) };
  }, [ab]);
  const redMats = useMemo(() => startBulbs.map(() => m.startRed.clone()), [startBulbs, m]);
  useEffect(() => { lights.current = redMats; }, [redMats]);
  const canopyFrame = useMemo(() => {
    const W = PAINT_BAY.u1 - PAINT_BAY.u0, D = PAINT_BAY.v1 - PAINT_BAY.v0;
    return merge([...[-1, 1].map((s) => box(W + 0.3, 0.2, 0.2, 0, 4.7, s * D / 2)), ...[-1, -0.5, 0, 0.5, 1].map((s) => box(0.2, 0.2, D + 0.1, s * W / 2, 4.7, 0))]);
  }, []);
  const board = useMemo(() => (ab ? new THREE.MeshStandardMaterial({ map: boardPicture(), alphaTest: 0.5, roughness: 0.95 }) : null), [ab]);
  const boardBack = useMemo(() => new THREE.MeshStandardMaterial({ color: "#4a4034", alphaMap: null, map: board?.map ?? null, alphaTest: 0.5, roughness: 1, side: THREE.DoubleSide }), [board]);
  const start = geo.start, half = zoneHalf({ w: start.w }) + 1.5;
  return <group ref={root} position={[site.cx, 0, site.cz]} rotation={[0, site.rot ? Math.PI : 0, 0]}>
    <mesh geometry={geo.track} material={m.asphalt} receiveShadow />
    <mesh geometry={geo.paved} material={m.asphalt} receiveShadow />
    <mesh geometry={geo.edges} material={edgeMat} receiveShadow renderOrder={1} />
    {access && <mesh geometry={access.edges} material={edgeMat} receiveShadow renderOrder={1} />}
    {access && <mesh geometry={access.road} material={m.asphalt} receiveShadow />}
    <mesh geometry={geo.curbs} material={m.curb} receiveShadow />
    <mesh geometry={geo.lines} material={m.paint} receiveShadow />
    {/* The start/finish line: a checkered band across the track. */}
    <mesh position={[start.u, 0.064, start.v]} rotation={[-Math.PI / 2, 0, start.yaw + Math.PI / 2]}>
      <planeGeometry args={[start.w, 1.2]} /><meshStandardMaterial map={pics.checker} color={ab ? "#8f8678" : "#ffffff"} transparent={ab} opacity={ab ? 0.7 : 1} roughness={0.6} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-6} />
    </mesh>
    {/* The start gantry: two towers outside the fence, a truss over the track, five pairs of lights. */}
    <group position={[start.u, 0, start.v]} rotation={[0, start.yaw, 0]}>
      {[-1, 1].map((s) => <mesh key={s} position={[s * half, 4.5, 0]} material={m.steel} castShadow><boxGeometry args={[0.6, 9, 0.6]} /></mesh>)}
      <mesh position={[0, 8.6, 0]} material={m.white} castShadow><boxGeometry args={[half * 2 + 0.6, 1.1, 0.7]} /></mesh>
      <mesh position={[0, 8.6, -0.36]} rotation={[0, Math.PI, 0]}><planeGeometry args={[half * 2, 1.0]} /><meshStandardMaterial map={pics.checker} color={ab ? "#857c6e" : "#ffffff"} /></mesh>
      <group position={[0, 7.3, 0]}>
        <mesh position={[0, 0.06, 0]} material={m.cabin}><boxGeometry args={[6.4, 1.52, 0.5]} /></mesh>
        {startBulbs.filter((i) => !ab || i % 3 !== 1).map((i) => <group key={i} position={[(i - 2) * 1.2, 0, 0.27]}>
          <mesh position={[0, 0.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={redMats[i]!}><cylinderGeometry args={[0.22, 0.22, 0.06, 14]} /></mesh>
          <mesh position={[0, -0.3, 0]} rotation={[Math.PI / 2, 0, 0]} material={m.startGreen}><cylinderGeometry args={[0.22, 0.22, 0.06, 14]} /></mesh>
        </group>)}
      </group>
    </group>
    {/* The catch fence. */}
    <mesh geometry={geo.fence.panel} material={m.fence} />
    <mesh geometry={geo.fence.rails} material={m.steel} />
    <primitive object={postMesh} />
    {/* Grandstands. */}
    {geo.stands.map(({ s, g, yaw }, i) => {
      const [u, v] = standUV(s, 0, 0);
      return <group key={i} position={[u, 0, v]} rotation={[0, yaw, 0]}>
        <mesh geometry={g.conc} material={m.concrete} castShadow receiveShadow />
        <mesh geometry={g.steel} material={m.steel} castShadow />
        <mesh geometry={g.roof} material={m.roof} castShadow receiveShadow />
        {/* A poster on the back wall's outer face and the club's colours along the roof's edge. */}
        <mesh position={[0, g.top * 0.55, g.D + 0.32]} rotation={[0, 0, ab ? (wear(i, 15) - 0.5) * 0.12 : 0]} material={posterMats[i % posterMats.length]!}><planeGeometry args={[Math.min(16, g.L * 0.4), Math.min(8, g.L * 0.2)]} /></mesh>
        {!ab && <mesh position={[-STAIR_W / 2, g.top + 4.0, -1.22]} material={m.red}><boxGeometry args={[g.L + STAIR_W + 0.6, 0.35, 0.06]} /></mesh>}
      </group>;
    })}
    <primitive object={seatMesh} />
    {/* Light poles and every glow. */}
    <primitive object={poles.mast} /><primitive object={poles.arm} /><primitive object={poles.head} />{!ab && <primitive object={poles.glow} />}
    {/* The plaza's string of lights between two posts (at Valleystop one post leans and the string hangs down). */}
    {STRING_POSTS.map((u) => <mesh key={u} position={[u, 2.4, 247.5]} rotation={[0, 0, ab && u > 100 ? 0.28 : 0]} material={m.steel}><cylinderGeometry args={[0.08, 0.08, 4.8, 6]} /></mesh>)}
    <PlazaString m={m} ab={ab} />
    {/* The cabins and the paint shop's canopy. */}
    {(["tickets", "paint"] as const).map((k) => <Cabin key={k} kind={k} m={m} sign={k === "tickets" ? pics.tickets : pics.paint} plank={pics.plank} />)}
    <group position={[(PAINT_BAY.u0 + PAINT_BAY.u1) / 2, 0, (PAINT_BAY.v0 + PAINT_BAY.v1) / 2]}>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => <mesh key={`${a}${b}`} position={[a! * (PAINT_BAY.u1 - PAINT_BAY.u0) / 2, 2.3, b! * (PAINT_BAY.v1 - PAINT_BAY.v0) / 2]} material={m.steel} castShadow><boxGeometry args={[0.3, 4.6, 0.3]} /></mesh>)}
      {/* The frame on the posts' tops: beams all round and three across, so every roof sheet lies on something. */}
      <mesh geometry={canopyFrame} material={m.steel} castShadow />
      {!ab ? <mesh position={[0, 4.88, 0]} material={m.roof} castShadow><boxGeometry args={[PAINT_BAY.u1 - PAINT_BAY.u0 + 1, 0.16, PAINT_BAY.v1 - PAINT_BAY.v0 + 1]} /></mesh>
        : <>{/* (Half its sheets gone, one torn loose and hanging down from the frame's edge.) */}
          <mesh position={[-(PAINT_BAY.u1 - PAINT_BAY.u0 + 1) * 3 / 8, 4.84, 0]} material={m.roof} castShadow><boxGeometry args={[(PAINT_BAY.u1 - PAINT_BAY.u0 + 1) / 4, 0.08, PAINT_BAY.v1 - PAINT_BAY.v0 + 1]} /></mesh>
          <mesh position={[(PAINT_BAY.u1 - PAINT_BAY.u0 + 1) / 8, 4.84, 0]} material={m.roof} castShadow><boxGeometry args={[(PAINT_BAY.u1 - PAINT_BAY.u0 + 1) / 4, 0.08, PAINT_BAY.v1 - PAINT_BAY.v0 + 1]} /></mesh>
          <mesh position={[12.65, 3.16, 3]} rotation={[0, 0, -1.25]} material={m.roof} castShadow><boxGeometry args={[3.2, 0.06, 6]} /></mesh></>}
      <mesh position={[0, 0.062, 0]} rotation={[-Math.PI / 2, 0, 0]} material={m.paint}><ringGeometry args={[5, 5.3, 40]} /></mesh>
      <mesh position={[0, 5.2, (PAINT_BAY.v1 - PAINT_BAY.v0) / 2 + 0.49]} material={m.cabin}><boxGeometry args={[6.6, 1.6, 0.1]} /></mesh>
      {[-2.6, 2.6].map((x) => <mesh key={x} position={[x, 5.0, (PAINT_BAY.v1 - PAINT_BAY.v0) / 2 + 0.2]} material={m.steel}><boxGeometry args={[0.12, 0.7, 0.5]} /></mesh>)}
      <mesh position={[0, 5.2, (PAINT_BAY.v1 - PAINT_BAY.v0) / 2 + 0.55]}><planeGeometry args={[6.4, 1.4]} /><meshStandardMaterial map={pics.paint} /></mesh>
    </group>
    {/* Posters on boards along the plaza, facing the lot and the road. */}
    {posterMats.map((pm, i) => <group key={i} position={[POSTER_BOARDS[i]!.u, 0, POSTER_BOARDS[i]!.v]} rotation={[0, 0, 0]}>
      {[-2.7, 2.7].map((x) => <mesh key={x} position={[x, 2.2, -0.1]} material={m.steel}><boxGeometry args={[0.16, 4.4, 0.16]} /></mesh>)}
      <mesh position={[0, 3.2, 0]} material={pm}><planeGeometry args={[6, 3]} /></mesh>
      <mesh position={[0, 3.2, -0.06]} rotation={[0, Math.PI, 0]} material={posterMats[(i + 2) % posterMats.length]!}><planeGeometry args={[6, 3]} /></mesh>
      <mesh position={[0, 3.2, -0.03]} material={m.cabin}><boxGeometry args={[6.2, 3.2, 0.05]} /></mesh>
    </group>)}
    {/* The big sign by the entrance, on two pylons set deep in the ground (Valleystop's leans: neither may lift off it), facing the road. */}
    <group position={[SIGN.u, 0, SIGN.v]} rotation={[ab ? 0.02 : 0, 0, ab ? 0.035 : 0]}>
      {[-1, 1].map((s) => <mesh key={s} position={[s * SIGN.w / 2, SIGN.top / 2 - 0.75, 0]} material={m.cabin} castShadow><boxGeometry args={[1.2, SIGN.top + 1.5, 1.2]} /></mesh>)}
      <mesh position={[0, SIGN.top - SIGN.h / 2 - 0.4, 0]} material={m.cabin} castShadow><boxGeometry args={[SIGN.w, SIGN.h + 0.6, 0.6]} /></mesh>
      <mesh position={[0, SIGN.top - SIGN.h / 2 - 0.4, 0.31]} material={signMat}><planeGeometry args={[SIGN.w - 0.4, SIGN.h]} /></mesh>
      <mesh position={[0, SIGN.top - SIGN.h / 2 - 0.4, -0.31]} rotation={[0, Math.PI, 0]} material={signMat}><planeGeometry args={[SIGN.w - 0.4, SIGN.h]} /></mesh>
    </group>
    {/* Flags along the main straight's grandstands. */}
    <Flags ab={ab} />
    {[-1, 1].map((s) => <mesh key={s} position={[SIGN.u + s * SIGN.w / 2, 0.12, SIGN.v]} material={m.darkConcrete} receiveShadow><boxGeometry args={[2, 0.4, 2]} /></mesh>)}
    {/* Valleystop's leaderboard: tipped to one side on its two legs, a brace knocked loose. */}
    {board && <group position={[BOARD.u, 0, BOARD.v]} rotation={[0, BOARD.yaw, 0]}><group rotation={[0.03, 0, BOARD.lean]}>
      {[-1, 1].map((s) => <mesh key={s} position={[s * (BOARD.w / 2 - 0.7), (BOARD.bottom + BOARD.h) / 2 - 0.8, -0.16]} material={m.steel} castShadow><boxGeometry args={[0.24, BOARD.bottom + BOARD.h + 1.6, 0.24]} /></mesh>)}
      <mesh position={[0, BOARD.bottom + 0.4, -0.16]} material={m.steel} castShadow><boxGeometry args={[BOARD.w - 1.4, 0.16, 0.14]} /></mesh>
      <mesh position={[0, BOARD.bottom + BOARD.h - 0.4, -0.16]} material={m.steel} castShadow><boxGeometry args={[BOARD.w - 1.4, 0.16, 0.14]} /></mesh>
      <mesh position={[0, BOARD.bottom / 2, -0.16]} rotation={[0, 0, 0.42]} material={m.steel} castShadow><boxGeometry args={[BOARD.w - 0.9, 0.1, 0.1]} /></mesh>
      <mesh position={[0, BOARD.bottom + BOARD.h / 2, 0]} material={board} castShadow><planeGeometry args={[BOARD.w, BOARD.h]} /></mesh>
      <mesh position={[0, BOARD.bottom + BOARD.h / 2, -0.03]} rotation={[0, Math.PI, 0]} scale={[-1, 1, 1]} material={boardBack}><planeGeometry args={[BOARD.w, BOARD.h]} /></mesh>
    </group></group>}
    {ab && <><ValleyJunk m={m} /><Weeds /></>}
    <group position={[ENTRANCE.u, 0, ENTRANCE.v]} />
  </group>;
});

function Cabin({ kind, m, sign, plank }: { kind: "tickets" | "paint"; m: Mats; sign: THREE.Texture; plank: THREE.Texture | null }) {
  const c = CABINS[kind], w = c.u1 - c.u0, d = c.v1 - c.v0, cu = (c.u0 + c.u1) / 2, cv = (c.v0 + c.v1) / 2;
  const win = 3.2, sill = 1.05, top = 2.3;
  return <group position={[cu, 0, cv]}>
    {/* Walls, the front (south, +v) with its service window. */}
    <mesh position={[0, c.h / 2, -d / 2 + 0.1]} material={m.cabin} castShadow><boxGeometry args={[w, c.h, 0.2]} /></mesh>
    {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 - 0.1), c.h / 2, 0]} material={m.cabin} castShadow><boxGeometry args={[0.2, c.h, d]} /></mesh>)}
    {[-1, 1].map((s) => <mesh key={s} position={[s * (win / 2 + (w / 2 - win / 2) / 2), c.h / 2, d / 2 - 0.1]} material={m.cabin} castShadow><boxGeometry args={[w / 2 - win / 2, c.h, 0.2]} /></mesh>)}
    <mesh position={[0, sill / 2, d / 2 - 0.1]} material={m.cabin}><boxGeometry args={[win, sill, 0.2]} /></mesh>
    <mesh position={[0, (top + c.h) / 2, d / 2 - 0.1]} material={m.cabin}><boxGeometry args={[win, c.h - top, 0.2]} /></mesh>
    <mesh position={[0, c.h + 0.1, 0.25]} material={m.cabinTrim} castShadow><boxGeometry args={[w + 0.5, 0.2, d + 1.2]} /></mesh>
    {/* The counter through the window, outside and in. */}
    <mesh position={[0, sill, d / 2 + 0.1]} material={m.white}><boxGeometry args={[win + 0.3, 0.06, 0.9]} /></mesh>
    <mesh position={[0, sill / 2, d / 2 + 0.3]} material={m.cabinTrim}><boxGeometry args={[w - 2.4, sill, 0.42]} /></mesh>
    <mesh position={[0, 0.02, 0]} material={m.darkConcrete}><boxGeometry args={[w - 0.4, 0.04, d - 0.4]} /></mesh>
    {plank ? <>
      {/* Closed for good: the window boarded up, the sign hanging by one corner. */}
      {[0.12, -0.18, 0.3].map((r, i) => <mesh key={i} position={[0, sill + 0.3 + i * 0.36, d / 2 + 0.03]} rotation={[0, 0, r * 0.4]} material={m.cabinTrim}><boxGeometry args={[win + 0.5, 0.26, 0.04]} /></mesh>)}
      <mesh position={[0, sill + 0.62, d / 2 + 0.07]} rotation={[0, 0, -0.06]}><planeGeometry args={[2.6, 0.5]} /><meshStandardMaterial map={plank} roughness={0.95} /></mesh>
      <mesh position={[0.3, c.h + 0.2, d / 2 + 0.86]} rotation={[0, 0, 0.32]}><planeGeometry args={[3.2, 0.7]} /><meshStandardMaterial map={sign} roughness={0.9} side={THREE.DoubleSide} /></mesh>
    </> : <mesh position={[0, c.h + 0.5, d / 2 + 0.86]}><planeGeometry args={[3.2, 0.7]} /><meshStandardMaterial map={sign} emissiveMap={sign} emissive="#ffffff" emissiveIntensity={0.25} /></mesh>}
  </group>;
}

/** The height of the plaza's string of lights at u: tied to the posts' tops, sagging between them. */
function stringY(u: number) {
  const n = STRING_POSTS.length;
  for (let i = 0; i < n - 1; i++) { const a = STRING_POSTS[i]!, b = STRING_POSTS[i + 1]!; if (u <= b) { const f = Math.max(0, (u - a) / (b - a)); return 4.74 - 4 * f * (1 - f) * 0.7; } }
  return 4.74;
}
/** The plaza's string of lights on its posts, with a bulb at each glow. At Valleystop only its first span still hangs
 * from a post; the rest came down long ago and lies on the ground. */
function PlazaString({ m, ab }: { m: Mats; ab: boolean }) {
  const { wire, bulbs } = useMemo(() => {
    const pts: THREE.Vector3[] = [], bulb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.07, 8, 6), ab ? m.lampHead : m.led, 90), at = new THREE.Matrix4();
    const y = (u: number) => (ab ? Math.max(0.07, 4.74 * (1 - (u + 24) / 9) ** 2 * (u < -15 ? 1 : 0)) : stringY(u));
    const z = (u: number) => 247.5 + (ab && u > -15 ? Math.sin(u * 0.21) * 0.9 * Math.min(1, (u + 15) / 10) : 0);
    for (let u = -24; u <= 124; u += ab ? 1 : 1.85) pts.push(new THREE.Vector3(u, y(u), z(u)));
    let n = 0;
    for (let u = -24; u <= 124; u += 1.85) { if (ab && wear(Math.round(u * 10) + 900, 28) < 0.4) continue; bulb.setMatrixAt(n++, at.makeTranslation(u, y(u) - (ab && u > -15 ? 0 : 0.06), z(u))); }
    bulb.count = n; bulb.computeBoundingSphere();
    return { wire: new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, 0.02, 4), bulbs: bulb };
  }, [m, ab]);
  return <><mesh geometry={wire} material={m.lampHead} /><primitive object={bulbs} /></>;
}
/** Valleystop's junk: rusted car shells left in the lot, heaps of old tyres, rusty oil drums (some knocked over),
 * broken pallets — the same pieces as its solids (circuit.ts VALLEY_JUNK). */
function ValleyJunk({ m }: { m: Mats }) {
  const parts = useMemo(() => {
    const rubber = new THREE.MeshStandardMaterial({ color: "#1c1b1a", roughness: 0.95 });
    const drum = new THREE.MeshStandardMaterial({ color: "#7a4a2c", map: m.steel.map, roughness: 0.85, metalness: 0.3 });
    const wood = new THREE.MeshStandardMaterial({ color: "#7b6448", roughness: 0.95 });
    const rust = new THREE.MeshStandardMaterial({ color: "#6e4a34", map: m.steel.map, roughness: 0.9, metalness: 0.2 });
    const dark = new THREE.MeshStandardMaterial({ color: "#151413", roughness: 1 });
    const tyre = new THREE.TorusGeometry(0.33, 0.13, 8, 16).rotateX(Math.PI / 2);
    const tyres: THREE.Matrix4[] = [], drums: THREE.Matrix4[] = [], planks: THREE.Matrix4[] = [];
    const cars: { u: number; v: number; yaw: number; model: THREE.Group }[] = [];
    const M = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));
    VALLEY_JUNK.forEach((j, n) => {
      const c = Math.cos(j.yaw), s = Math.sin(j.yaw), at = (a: number, b: number): [number, number] => [j.u + a * c + b * s, j.v - a * s + b * c];
      if (j.kind === "tyres") {
        // A heap: five stacks side by side, each tyre lying on the one under it, and a few rolled off.
        const tall = Math.max(2, Math.round((j.h - 0.1) / 0.26));
        for (const [q, [a, b]] of ([[-0.42, -0.42], [0.4, -0.38], [-0.36, 0.4], [0.42, 0.42], [1.12, 0.05]] as const).entries())
          for (let lay = 0, n1 = Math.max(1, tall - Math.floor(wear(n * 20 + q, 22) * 3)); lay < n1; lay++) { const [x, z] = at(a + (wear(n * 20 + q * 5 + lay, 20) - 0.5) * 0.14, b + (wear(n * 20 + q * 5 + lay, 21) - 0.5) * 0.14); tyres.push(M(x, 0.13 + lay * 0.255, z)); }
        for (let k = 0; k < 3; k++) { const [x, z] = at(j.hu + 0.6 + k * 0.5, (k - 1) * 0.9); tyres.push(M(x, 0.33, z, 0, wear(k, 25) * 3, Math.PI / 2)); }
      } else if (j.kind === "drums") {
        for (let k = 0; k < 4; k++) {
          const [x, z] = at((k % 2 - 0.5) * 0.65, (Math.floor(k / 2) - 0.5) * 0.65);
          if (k === 3) { const [lx, lz] = at(1.4, 0.4); drums.push(M(lx, 0.29, lz, Math.PI / 2, j.yaw + 0.7, 0)); }
          else drums.push(M(x, 0.45, z, (wear(k, 26) - 0.5) * 0.08, wear(k, 27) * 3, 0));
        }
      } else if (j.kind === "pallets") {
        for (let k = 0; k < 7; k++) { const [x, z] = at(0, (k - 3) * 0.19); planks.push(M(x, 0.135, z, 0, j.yaw + (k === 5 ? 0.12 : 0), 0)); }
        const bearers = (y: number, yaw: number) => { for (const a of [-0.5, 0, 0.5]) { const [x, z] = at(a, 0); planks.push(M(x, y, z, 0, yaw + Math.PI / 2, 0).multiply(new THREE.Matrix4().makeScale(1.05, 4, 1))); } };
        bearers(0.06, j.yaw);
        if (j.h > 0.4) for (let k = 0; k < 7; k++) { const [x, z] = at(0.1, (k - 3) * 0.19); planks.push(M(x, 0.285, z, 0, j.yaw + 0.04, 0)); }
        if (j.h > 0.4) bearers(0.21, j.yaw + 0.04);
      } else {
        // A car shell: the shape of a car, rusted through, its glass gone, sitting low on flat tyres.
        const b = buildCar(carSpec(j.model ?? "apex")), g = b.group;
        g.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          const mat = o.material as THREE.MeshStandardMaterial | THREE.MeshStandardMaterial[];
          const one = Array.isArray(mat) ? mat[0] : mat;
          if (one && (one.transparent || (one.opacity ?? 1) < 1)) { o.visible = false; return; }
          const lum = one?.color ? one.color.r * 0.3 + one.color.g * 0.59 + one.color.b * 0.11 : 0.5;
          o.material = lum < 0.12 ? dark : rust; o.castShadow = true;
        });
        cars.push({ u: j.u, v: j.v, yaw: j.yaw, model: g });
      }
    });
    const inst = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); list.forEach((x, i) => im.setMatrixAt(i, x)); im.count = list.length; im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); return im; };
    return {
      tyres: inst(tyre, rubber, tyres),
      drums: inst(new THREE.CylinderGeometry(0.29, 0.29, 0.9, 14), drum, drums),
      planks: inst(new THREE.BoxGeometry(1.2, 0.03, 0.12), wood, planks),
      cars,
    };
  }, [m]);
  return <>
    <primitive object={parts.tyres} /><primitive object={parts.drums} /><primitive object={parts.planks} />
    {parts.cars.map((c, i) => <group key={i} position={[c.u, -0.09, c.v]} rotation={[0.015, c.yaw, -0.012]}><primitive object={c.model} /></group>)}
  </>;
}
/** Weeds pushing up through the cracks and all over the pad, dry tufts, a few tumbleweeds blown against things. */
function Weeds() {
  const parts = useMemo(() => {
    const [c, g] = canvas(128, 128), r = rnd(31);
    g.clearRect(0, 0, 128, 128);
    for (let i = 0; i < 46; i++) {
      const x = 20 + r() * 88, h = 40 + r() * 80, lean = (r() - 0.5) * 50;
      g.strokeStyle = `rgb(${90 + r() * 70},${100 + r() * 50},${40 + r() * 30})`; g.lineWidth = 2 + r() * 2.5;
      g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h); g.stroke();
    }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshStandardMaterial({ map: t, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
    const a = new THREE.PlaneGeometry(0.9, 0.75).translate(0, 0.37, 0), b = a.clone().rotateY(Math.PI / 2);
    const tuft = mergeGeometries([a, b])!;
    const list: THREE.Matrix4[] = [];
    // (On the track and its edges, in the lot and plaza, round the stands; never inside a solid.)
    const rr = rnd(77);
    for (let i = 0; i < 2600 && list.length < 1800; i++) {
      let u: number, v: number;
      if (i % 2) { const p = TRACK[Math.floor(rr() * TRACK.length)]!, lat = (rr() - 0.5) * (p.w + 6); u = p.u - p.tv * lat; v = p.v + p.tu * lat; }
      else { u = (rr() - 0.5) * 1000; v = (rr() - 0.5) * 640; }
      const sc = 0.5 + rr() * 1.1;
      list.push(new THREE.Matrix4().compose(new THREE.Vector3(u, 0.04, v), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rr() * 6.28, 0)), new THREE.Vector3(sc, sc * (0.7 + rr() * 0.6), sc)));
    }
    const weeds = new THREE.InstancedMesh(tuft, mat, list.length); list.forEach((x, i) => weeds.setMatrixAt(i, x)); weeds.computeBoundingSphere(); weeds.receiveShadow = true;
    const tw: THREE.Matrix4[] = [];
    for (let i = 0; i < 26; i++) { const p = TRACK[Math.floor(rr() * TRACK.length)]!, lat = (rr() < 0.5 ? -1 : 1) * (p.w / 2 + 3 + rr() * 9), sc = 0.35 + rr() * 0.35; tw.push(new THREE.Matrix4().compose(new THREE.Vector3(p.u - p.tv * lat, sc * 0.85, p.v + p.tu * lat), new THREE.Quaternion().setFromEuler(new THREE.Euler(rr() * 3, rr() * 3, rr() * 3)), new THREE.Vector3(sc, sc * 0.85, sc))); }
    const tumble = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: "#8a7148", wireframe: true }), tw.length);
    tw.forEach((x, i) => tumble.setMatrixAt(i, x)); tumble.computeBoundingSphere();
    return { weeds, tumble };
  }, []);
  return <><primitive object={parts.weeds} /><primitive object={parts.tumble} /></>;
}
/** Strings of pennants hung between poles behind the main straight's stands. */
function Flags({ ab = false }: { ab?: boolean }) {
  const geo = useMemo(() => {
    // (Valleystop's: sun-bleached, torn to rags, many gone.)
    const cols = ab ? ["#8f5a52", "#b8a774", "#5f6e88", "#bdb6a8", "#6f8a72"] : ["#d11f2f", "#ffcf45", "#1f56b8", "#f4f4f4", "#18a058"], parts: THREE.BufferGeometry[] = [], colours: number[] = [];
    for (const s of STANDS.filter((x) => x.fv === -1)) {
      const L = standLen(s), y0 = s.rows * ROW_H + 4.75, hang = (k: number) => Math.sin(((k % 10) / 10) * Math.PI) * (ab ? 0.4 : 0.35);
      // The rope they hang from, tied to a short mast on the roof's front edge every ten flags.
      const N = Math.ceil(L / 1.2) - 1, last = Math.floor(N / 10) * 10, put = (x: THREE.BufferGeometry) => { const q = x.index ? x.toNonIndexed() : x; q.deleteAttribute("uv"); for (let j = 0; j < q.getAttribute("position").count; j++) colours.push(0.3, 0.28, 0.26); parts.push(q); };
      for (let k = 0; k <= last; k++) {
        const [u, v] = standUV(s, -L / 2 + k * 1.2, -1.1), y = y0 - hang(k);
        if (k % 10 === 0) put(box(0.07, y0 - s.rows * ROW_H - 4.05, 0.07, u, (y0 + s.rows * ROW_H + 4.05) / 2, v));
        if (k === last) break;
        const [u2, v2] = standUV(s, -L / 2 + (k + 1) * 1.2, -1.1), y2 = y0 - hang(k + 1), d = new THREE.Vector3(u2 - u, y2 - y, v2 - v), g = new THREE.CylinderGeometry(0.018, 0.018, d.length(), 4);
        g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())); g.translate((u + u2) / 2, (y + y2) / 2, (v + v2) / 2); put(g);
      }
      for (let k = 0; k <= last; k++) {
        if (ab && wear(k + Math.round(s.u), 16) < 0.55) continue;
        const a = -L / 2 + k * 1.2, [u, v] = standUV(s, a, -1.1), sag = hang(k);
        const g = new THREE.BufferGeometry(), len = ab ? 0.25 + wear(k, 17) * 0.35 : 0.7, w = ab ? 0.25 + wear(k, 18) * 0.15 : 0.4, sk = ab ? (wear(k, 19) - 0.5) * 0.3 : 0;
        g.setAttribute("position", new THREE.Float32BufferAttribute([u - w, y0 - sag, v, u + w, y0 - sag, v, u + sk, y0 - sag - len, v], 3));
        g.computeVertexNormals();
        const c = new THREE.Color(cols[k % cols.length]!);
        for (let j = 0; j < 3; j++) colours.push(c.r, c.g, c.b);
        parts.push(g);
      }
    }
    const g = mergeGeometries(parts) ?? new THREE.BufferGeometry();
    g.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
    return g;
  }, [ab]);
  return <mesh geometry={geo}><meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.7} /></mesh>;
}

// ─── Physics: the solid parts as fixed boxes ─────────────────────────────────────────────────────────────────────
export function CircuitPhysics({ near, site }: { near: boolean; site: CircuitSite }) {
  if (!near) return null;
  const y = siteY(site), all = siteSolids(site);
  const put = (list: typeof all) => list.map((b, i) => { const [x, z] = fromSite(site, b.u, b.v); return <CuboidCollider key={i} args={[b.hu, (b.y1 - b.y0) / 2, b.hv]} position={[x, y + (b.y0 + b.y1) / 2, z]} rotation={[0, siteYaw(site, b.yaw), 0]} />; });
  // (The old fence is a body of its own: solid to everything, but the camera sees through chain-link.)
  return <>
    <RigidBody type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "circuit"; }}>{put(all.filter((b) => b.kind !== "fence"))}</RigidBody>
    <RigidBody type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "mesh-fence"; }}>{put(all.filter((b) => b.kind === "fence"))}</RigidBody>
  </>;
}

// ─── The race at run time and the people ─────────────────────────────────────────────────────────────────────────
const built = new Map<string, BuiltCar[]>();
const takeCar = (model: string) => (built.get(model) ?? []).pop() ?? buildCar(carSpec(model));
const giveCar = (model: string, b: BuiltCar) => { const l = built.get(model) ?? []; l.push(b); built.set(model, l); };

export function CircuitRace({ state }: { state: GameState }) {
  const [racers, setRacers] = useState("");
  const shown = useRef<string | null>(null);
  useFrame((_, raw) => {
    const total = Math.min(raw, 0.25), steps = Math.max(1, Math.ceil(total / 0.05));
    for (let i = 0; i < steps; i++) stepCircuitRace(state, total / steps);
    stepLap(state, Math.min(raw, 0.05));
    // The cabins: the worker says hello, then the panel comes up.
    const at = atCircuitCabin(state), now = performance.now() / 1000;
    if (at && shown.current !== at && state.inAuto === null && circuitOpenNow(state)) {
      shown.current = at;
      const c = CABINS[at], [x, z] = fromCirc(c.staff.u, c.staff.v), h = timeInfo(state.elapsed).hours;
      const hello = h < 12 ? "Good morning!" : h < 17 ? "Good afternoon!" : "Good evening!";
      state.deskGreet = { key: `circuit:${at}`, venue: "dealer", lines: [hello, at === "tickets" ? "Welcome to the Ridgeway Racing Club. Tickets, races or a membership?" : "Welcome to the paint shop. Park your car under the canopy and pick a colour."], at: now, x, y: circuitY() + 2.28, z, opened: false };
    }
    const g = state.deskGreet;
    if (g?.key.startsWith("circuit:") && !g.opened && now - g.at >= DESK_DELAY) { g.opened = true; if (at && g.key === `circuit:${at}`) state.circuitPanel = at; }
    if (!at) { shown.current = null; if (state.circuitPanel) state.circuitPanel = null; if (g?.key.startsWith("circuit:")) state.deskGreet = null; }
    const run = state.circuitRace;
    const keys = run && run.phase !== "done" ? run.cars.filter((k) => k.npc).map((k) => `${k.key}|${k.model}`).join(",") : "";
    if (keys !== racers) setRacers(keys);
  }, -0.972);
  return <>
    {racers.split(",").filter(Boolean).map((k) => { const [key, model] = k.split("|"); return <NpcCar key={k} state={state} id={key!} model={model!} />; })}
    <CabinStaff state={state} />
  </>;
}

/** An NPC's car in the race with its driver at the wheel. */
const NpcCar = memo(function NpcCar({ state, id, model }: { state: GameState; id: string; model: string }) {
  const outer = useRef<THREE.Group>(null), holder = useRef<THREE.Group>(null);
  const b = useMemo(() => takeCar(model), [model]);
  useEffect(() => () => giveCar(model, b), [model, b]);
  const rig = useBodyRig();
  const n = Number(id.replace("npc", "")) || 0;
  const person = useMemo(() => ({ color: bodyColor(n % 3 === 1 ? "female" : "male"), id: 40000 + n }), [n]);
  const pose = useMemo(() => seatedPose(b, 0), [b]);
  const look = useRef({ spin: 0, steer: 0, yaw: NaN });
  useFrame((_, raw) => {
    const run = state.circuitRace, k = run?.cars.find((x) => x.key === id), o = outer.current;
    if (!o) return;
    o.visible = !!k && !k.out && run!.phase !== "done";
    if (!k || !o.visible) return;
    const pl = carPlace(k), [x, z] = fromCirc(pl.u, pl.v), L = look.current, dt = Math.min(raw, 0.05);
    const rate = Number.isNaN(L.yaw) || dt <= 0 ? 0 : Math.atan2(Math.sin(pl.yaw - L.yaw), Math.cos(pl.yaw - L.yaw)) / dt;
    L.yaw = pl.yaw; L.spin += (k.v * dt) / (b.spec.r + 0.06);
    L.steer += (Math.max(-0.45, Math.min(0.45, rate * b.spec.wb / Math.max(3, k.v))) - L.steer) * Math.min(1, dt * 8);
    o.position.set(x, circuitY(), z); o.rotation.y = pl.yaw;
    for (const wh of b.wheels) { wh.spin.rotation.z = -L.spin; wh.steer.rotation.y = wh.front ? L.steer : 0; }
    b.wheelTurn.rotation.x = -L.steer * 3;
    b.tail.emissiveIntensity = 0.04;
    const h = holder.current;
    if (h) { h.updateWorldMatrix(true, false); poseRig(rig, h.matrixWorld, pose); }
  }, 0.5);
  return <group ref={outer} visible={false}><group rotation={[0, -Math.PI / 2, 0]}>
    <primitive object={b.group} />
    <group ref={holder}>
      <CharacterBody rig={rig} color={person.color} />
      <NpcOutfit rig={rig} color={person.color} id={person.id} />
    </group>
  </group></group>;
});

/** The cabins' workers at their windows while the circuit is open. */
function CabinStaff({ state }: { state: GameState }) {
  return <>{(["tickets", "paint"] as const).map((k, i) => <Worker key={k} state={state} kind={k} i={i} />)}</>;
}
function Worker({ state, kind, i }: { state: GameState; kind: "tickets" | "paint"; i: number }) {
  const holder = useRef<THREE.Group>(null), rig = useBodyRig(), c = CABINS[kind];
  const color = bodyColor(i ? "female" : "male");
  useFrame(() => {
    const h = holder.current; if (!h) return;
    h.visible = circuitOpenNow(state) && onPad(state.pos.x, state.pos.z, 300);
    if (!h.visible) return;
    const [x, z] = fromCirc(c.staff.u, c.staff.v);
    h.position.y = circuitY();
    h.updateWorldMatrix(true, false);
    poseRig(rig, h.matrixWorld, standing(x, z, 0));
  }, 0.5);
  return <group ref={holder} visible={false}><CharacterBody rig={rig} color={color} /><NpcOutfit rig={rig} color={color} id={41000 + i} /></group>;
}

// ─── The grandstands' seats (E) ──────────────────────────────────────────────────────────────────────────────────
const SIT = 0.9, WALK = 1.3;
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
type Sitting = { seat: CSeat; phase: "walk" | "down" | "seated" | "up"; t0: number; from: [number, number, number]; walk: number };
/** Every grandstand seat sat on with E (a ticket for today, a membership or a race booked today lets you), as the
 * go-kart club's: walk to the spot in front, turn, sit; E, Space or walking stands up. */
export function CircuitStand({ state, site }: { state: GameState; site: CircuitSite }) {
  const fromCirc = (u: number, v: number) => fromSite(site, u, v);
  const sit = useRef<Sitting | null>(null), own = useRef(false);
  const prompt = useRef({ visible: false, x: 0, y: 0, z: 0, time: 0, label: undefined as string | undefined, box: null as AimBox | null });
  useFrame(() => {
    const p = state.pos, now = state.simulationTime, B = siteY(site), pr = prompt.current;
    pr.visible = false; pr.time = now;
    let script: Script | null = null;
    const s = sit.current;
    if (s) {
      if (state.health <= 0 || state.accident) { sit.current = null; state.venueSeat = null; }
      else {
        const [sx, sz] = fromCirc(s.seat.u, s.seat.v), [ax, az] = fromCirc(s.seat.au, s.seat.av), YAW = siteYaw(site, s.seat.yaw), t = now - s.t0, y = B + s.seat.y;
        const fx = Math.sin(YAW), fz = Math.cos(YAW), lxx = Math.cos(YAW), lzz = -Math.sin(YAW);
        const knees = (k: number): { left: WorldReach | null; right: WorldReach | null } => {
          if (k <= 0.02) return { left: null, right: null };
          const knee = (side: 1 | -1): WorldReach => ({ at: new THREE.Vector3(sx + fx * 0.42 + lxx * side * 0.12, y + CHAIR.seatTop + 0.16, sz + fz * 0.42 + lzz * side * 0.12), blend: smooth(k), pole: "out" });
          return { left: knee(1), right: knee(-1) };
        };
        const base = { sit: 0, shuffle: 0, lean: 0, left: null, right: null } as const;
        const dy = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
        if (s.phase === "walk") {
          const k = Math.min(1, t / s.walk), e = smooth(k);
          const x = s.from[0] + (ax - s.from[0]) * e, z = s.from[1] + (az - s.from[1]) * e;
          const go = Math.atan2(ax - s.from[0], az - s.from[1]), turnK = smooth((k - 0.55) / 0.45);
          const head = s.walk > 0.15 ? s.from[2] + dy(s.from[2], go) * smooth(k / 0.3) : s.from[2];
          script = { ...base, x, z, yaw: head + dy(head, YAW) * turnK, walk: k < 1 ? Math.min(1.2, WALK * (1 - turnK * 0.7)) : 0 };
          if (k >= 1) { s.phase = "down"; s.t0 = now; }
        } else if (s.phase === "down" || s.phase === "up") {
          const k = s.phase === "down" ? smooth(t / SIT) : 1 - smooth(t / SIT);
          script = { ...base, x: ax + (sx - ax) * k, z: az + (sz - az) * k, yaw: YAW, walk: 0, lean: 0.25 * Math.sin(Math.PI * k), sit: k, ...knees(k) };
          if (t >= SIT) {
            if (s.phase === "down") { s.phase = "seated"; s.t0 = now; }
            else { p.x = ax; p.z = az; state.rotY = YAW; sit.current = null; state.venueSeat = null; script = null; }
          }
        } else {
          script = { ...base, x: sx, z: sz, yaw: YAW, walk: 0, lean: 0.06, sit: 1, ...knees(1) };
          const push = ["KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown"].some((k) => state.keys.has(k)) || (state.stick && Math.hypot(state.stick.x, state.stick.y) > 0.4);
          if (state.interactQueued || state.standQueued || state.jumpQueued || push) {
            state.interactQueued = false; state.standQueued = false; state.jumpQueued = false;
            s.phase = "up"; s.t0 = now;
          }
        }
      }
      state.interactQueued = false;
    } else if (state.inAuto === null && !state.interior && !state.foodScript && !state.script && !state.shop && !state.bench && !state.seat && !state.venueSeat && !state.accident && state.health > 0 && onSite(site, p.x, p.z)) {
      const [lu, lv] = toSite(site, p.x, p.z);
      let best: CSeat | null = null, bestD = state.firstPerson ? Infinity : 1.1;
      const boxOf = (st: CSeat) => { const [x, z] = fromCirc(st.u, st.v); return aimBox(x, B + st.y, z, 0.6, 0.95, 0.55, siteYaw(site, st.yaw)); };
      for (let si = 0; si < SEATS.length; si++) {
        const st = SEATS[si]!;
        if (site.abandoned && seatState(si) !== 0) continue;
        if (Math.abs(st.u - lu) > 3 || Math.abs(st.v - lv) > 3 || Math.abs(B + st.y - p.y) > 0.35) continue;
        const [x, z] = fromCirc(st.u, st.v), [ax, az] = fromCirc(st.au, st.av);
        const taken = state.others.some((o) => Math.hypot(o.x - x, o.z - z) < 0.4);
        if (state.firstPerson) { if (Math.hypot(p.x - ax, p.z - az) > 1.8 || taken) continue; const t = rayBox(boxOf(st)); if (t === null || t >= bestD) continue; best = st; bestD = t; continue; }
        const d = Math.hypot(p.x - ax, p.z - az);
        if (d > bestD || taken) continue;
        const toward = Math.atan2(x - p.x, z - p.z), off = Math.abs(Math.atan2(Math.sin(toward - state.rotY), Math.cos(toward - state.rotY)));
        if (off > 1.4) continue;
        best = st; bestD = d;
      }
      if (best) {
        const [x, z] = fromCirc(best.u, best.v), [ax, az] = fromCirc(best.au, best.av);
        Object.assign(pr, { visible: true, x, y: B + best.y + 0.55, z, label: "E  SIT", box: boxOf(best) });
        if (state.interactQueued) {
          state.interactQueued = false;
          if (!site.abandoned && !mayWatch(state)) toast(state, "You need a ticket", "warn", "Buy a grandstand ticket at the ticket cabin by the entrance.");
          else {
            sit.current = { seat: best, phase: "walk", t0: now, from: [p.x, p.z, state.rotY], walk: Math.max(0.12, Math.hypot(ax - p.x, az - p.z) / WALK) };
            state.venueSeat = { key: "circuit", x, z, ax, az };
            state.keys.clear();
          }
        }
      }
    }
    if (script) { state.foodScript = script; own.current = true; }
    else if (own.current) { state.foodScript = null; own.current = false; }
  }, -0.84);
  return <InteractionPrompt state={state} sample={() => prompt.current} />;
}
void SEAT_AT; void GRID_COLS;
