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
  type CSeat, type Stand, type CTrackPoint,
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
import { atCircuitCabin, circuitOpenNow, mayWatch, stepCircuitRace } from "./circuitRuntime";
import { aimBox, rayBox, type AimBox } from "./aim";
import { InteractionPrompt } from "./InteractionPrompt";
import { CHAIR } from "./restaurantRoom";
import { DESK_DELAY } from "./deskGreet";
import { modelReady } from "./models";

// ─── Materials and pictures ─────────────────────────────────────────────────────────────────────────────────────
const SEAT_COLOR = "#1f56b8";
function mats() {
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
type Mats = ReturnType<typeof mats>;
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
function cabinSign(text: string, bg: string) {
  return pic(3.2, 0.7, (g, W, H) => {
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const px = fit(g, text, (p) => `900 ${p}px 'Arial Black', Arial, sans-serif`, Math.floor(H * 0.6), W * 0.88);
    g.font = `900 ${px}px 'Arial Black', Arial, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff"; g.fillText(text, W / 2, H / 2 + 2);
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
function strip(a: (p: CTrackPoint) => number, b: (p: CTrackPoint) => number, y: number, use: (p: CTrackPoint, i: number) => boolean = () => true, color?: (i: number) => THREE.Color) {
  const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [], n = TRACK.length;
  let prev = -1;
  for (let k = 0; k <= n; k++) {
    const i = k % n, p = TRACK[i]!;
    if (!use(p, i)) { prev = -1; continue; }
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
function fenceGeometry() {
  const H = 3.2, posts: THREE.Matrix4[] = [], panel: number[] = [], puv: number[] = [], pidx: number[] = [], rails: THREE.BufferGeometry[] = [];
  const n = TRACK.length, every = 3;
  for (const side of [-1, 1]) {
    let prev: [number, number, number] | null = null, along = 0;
    for (let k = 0; k <= n; k += every) {
      const i = k % n, p = TRACK[i]!, off = zoneHalf(p) * side;
      const u = p.u - p.tv * off, v = p.v + p.tu * off;
      if (inZone(u, v, -0.6)) { prev = null; continue; }
      if (prev && Math.hypot(u - prev[0], v - prev[1]) < every * 3.5) {
        const d = Math.hypot(u - prev[0], v - prev[1]), base = panel.length / 3;
        panel.push(prev[0], 0, prev[1], prev[0], H, prev[1], u, H, v, u, 0, v);
        puv.push(along / 1.5, 0, along / 1.5, H / 1.5, (along + d) / 1.5, H / 1.5, (along + d) / 1.5, 0);
        pidx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        for (const y of [0.08, H - 0.05]) { const r = new THREE.CylinderGeometry(0.035, 0.035, d, 5); r.rotateZ(Math.PI / 2); r.rotateY(-Math.atan2(v - prev[1], u - prev[0])); r.translate((u + prev[0]) / 2, y, (v + prev[1]) / 2); rails.push(r); }
        along += d;
      }
      if (k % (every * 2) === 0) posts.push(new THREE.Matrix4().makeTranslation(u, H / 2, v));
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
function standGeometry(s: Stand) {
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
  roof.push(box(L + STAIR_W + 0.6, 0.18, D + 1.6, -STAIR_W / 2, top + 4.2, D / 2 - 0.4));
  return { conc: merge(conc), steel: merge(steel), roof: merge(roof), top, D, L };
}
function seatGeometry() {
  const parts = [box(0.5, 0.08, 0.42, 0, CHAIR.seatTop - 0.04, 0.02), box(0.5, 0.42, 0.06, 0, CHAIR.seatTop + 0.17, 0.24), box(0.08, CHAIR.seatTop - 0.08, 0.32, 0, (CHAIR.seatTop - 0.08) / 2, 0.06)];
  return merge(parts);
}

// ─── The circuit, drawn ──────────────────────────────────────────────────────────────────────────────────────────
export const CircuitWorld = memo(function CircuitWorld({ state }: { state: GameState }) {
  const m = useMemo(mats, []);
  const root = useRef<THREE.Group>(null);
  const geo = useMemo(() => {
    const curbAt = (p: CTrackPoint) => Math.abs(p.k) > 1 / 70;
    const red = new THREE.Color("#d42424"), wht = new THREE.Color("#f3f3f3");
    const stripe = (i: number) => (Math.floor(i * TRACK_LENGTH / TRACK.length / 3) % 2 ? red : wht);
    const lines: THREE.BufferGeometry[] = [
      strip((p) => -p.w / 2 + 0.25, (p) => -p.w / 2 + 0.55, 0.06),
      strip((p) => p.w / 2 - 0.55, (p) => p.w / 2 - 0.25, 0.06),
    ];
    // Grid boxes: a short line ahead of each slot and its side.
    for (let i = 0; i < SLOTS; i++) {
      const g = gridSpot(i), a = Math.atan2(g.tu, g.tv);
      const ax = g.u + g.tu * 2.6, av = g.v + g.tv * 2.6;
      lines.push(box(2.4, 0.004, 0.2, ax, 0.062, av, a));
      lines.push(box(0.15, 0.004, 1.4, ax - g.tv * 1.15 - g.tu * 0.6, 0.062, av + g.tu * 1.15 - g.tv * 0.6, a));
    }
    // The paved lot's bay lines.
    for (const b of lotBays()) for (const s of [-1, 1]) lines.push(box(0.12, 0.004, LOT.bayL - 0.4, b.u + s * LOT.bayW / 2, 0.062, b.v));
    const start = pointAt(START_S);
    const fence = fenceGeometry();
    return {
      track: strip((p) => -p.w / 2, (p) => p.w / 2, 0.05),
      curbs: merge([strip((p) => -p.w / 2 - 1.2, (p) => -p.w / 2, 0.058, curbAt, stripe), strip((p) => p.w / 2, (p) => p.w / 2 + 1.2, 0.058, curbAt, stripe)]),
      lines: merge(lines),
      paved: merge([...PAVED.map((r) => quad(r.u0, r.u1, r.v0, r.v1, 0.05))]),
      start: { u: start.u, v: start.v, yaw: Math.atan2(start.tu, start.tv), w: start.w },
      fence,
      stands: STANDS.map((s) => ({ s, g: standGeometry(s), yaw: Math.atan2(-s.fu, -s.fv) })),
    };
  }, []);
  const seatGeo = useMemo(seatGeometry, []);
  const seatMesh = useMemo(() => {
    const mesh = new THREE.InstancedMesh(seatGeo, m.seat, SEATS.length), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    SEATS.forEach((s, i) => mesh.setMatrixAt(i, mt.compose(new THREE.Vector3(s.u, s.y, s.v), q.setFromEuler(e.set(0, s.yaw + Math.PI, 0)), one)));
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.computeBoundingSphere();
    return mesh;
  }, [seatGeo, m]);
  const postMesh = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.05, 0.05, geo.fence.H, 6), mesh = new THREE.InstancedMesh(g, m.steel, geo.fence.posts.length);
    geo.fence.posts.forEach((p, i) => mesh.setMatrixAt(i, p)); mesh.computeBoundingSphere();
    return mesh;
  }, [geo, m]);
  // Light poles: a mast, a cross arm and four LED heads each; every glow in the place is one batch of sprites.
  const poles = useMemo(() => {
    const mast = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.22, 1, 8).translate(0, 0.5, 0), m.steel, LIGHT_POLES.length);
    const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.55, 0.16, 0.38), m.led, LIGHT_POLES.length * 4);
    const glowPts: number[] = [], mt = new THREE.Matrix4();
    LIGHT_POLES.forEach((l, i) => {
      mast.setMatrixAt(i, mt.compose(new THREE.Vector3(l.u, 0, l.v), new THREE.Quaternion(), new THREE.Vector3(1, l.h, 1)));
      for (let k = 0; k < 4; k++) {
        const x = l.u + (k - 1.5) * 0.7;
        head.setMatrixAt(i * 4 + k, mt.makeTranslation(x, l.h + 0.1, l.v));
        glowPts.push(x, l.h, l.v);
      }
    });
    // (The start gantry's lamps and the plaza's string lights glow too.)
    for (let u = -24; u <= 124; u += 2.2) glowPts.push(u, 4.6 + Math.sin(u * 0.7) * 0.12, 247.5);
    mast.computeBoundingSphere(); head.computeBoundingSphere();
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(glowPts, 3));
    const pm = new THREE.PointsMaterial({ map: makeGlow(), color: "#dfe8ff", size: 3.2, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false });
    return { mast, head, glow: new THREE.Points(g, pm), pm };
  }, [m]);
  const pics = useMemo(() => ({ sign: signPicture(), posters: posters().map(posterTex), tickets: cabinSign("TICKETS", "#c8102e"), paint: cabinSign("PAINT SHOP", "#1f56b8"), checker: checkerTex() }), []);
  const signMat = useMemo(() => new THREE.MeshStandardMaterial({ map: pics.sign, emissiveMap: pics.sign, emissive: "#ffffff", emissiveIntensity: 0.15, roughness: 0.5 }), [pics]);
  const posterMats = useMemo(() => pics.posters.map((t) => new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: "#ffffff", emissiveIntensity: 0.05, roughness: 0.6 })), [pics]);
  const lights = useRef<THREE.MeshStandardMaterial[]>([]);
  const [startBulbs] = useState(() => Array.from({ length: 5 }, (_, i) => i));
  const accessLen = useRef(0);
  // (The streets' asphalt picture comes from park.glb: until it has loaded the stand-in is used, then swapped.)
  const asphaltReal = useRef(modelReady("park"));
  useFrame(() => {
    const r = root.current;
    if (r) r.position.y = circuitY();
    if (!asphaltReal.current && modelReady("park")) { asphaltReal.current = true; m.asphalt.map?.dispose(); m.asphalt.map = cityAsphalt(); m.asphalt.needsUpdate = true; }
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
    const zEnd = roadCenter("x", CIRCUIT.cx + ACCESS.u) - MAIN_ROAD_WIDTH / 2 + 0.6, v1 = zEnd - CIRCUIT.cz;
    accessLen.current = v1 - CIRCUIT.hv;
    return v1 > CIRCUIT.hv ? quad(ACCESS.u - ACCESS.half, ACCESS.u + ACCESS.half, CIRCUIT.hv - 1, v1, 0.05) : null;
  }, []);
  const redMats = useMemo(() => startBulbs.map(() => m.startRed.clone()), [startBulbs, m]);
  useEffect(() => { lights.current = redMats; }, [redMats]);
  const start = geo.start, half = zoneHalf({ w: start.w }) + 1.5;
  return <group ref={root} position={[CIRCUIT.cx, 0, CIRCUIT.cz]}>
    <mesh geometry={geo.track} material={m.asphalt} receiveShadow />
    <mesh geometry={geo.paved} material={m.asphalt} receiveShadow />
    {access && <mesh geometry={access} material={m.asphalt} receiveShadow />}
    <mesh geometry={geo.curbs} material={m.curb} receiveShadow />
    <mesh geometry={geo.lines} material={m.paint} receiveShadow />
    {/* The start/finish line: a checkered band across the track. */}
    <mesh position={[start.u, 0.064, start.v]} rotation={[-Math.PI / 2, 0, start.yaw + Math.PI / 2]}>
      <planeGeometry args={[start.w, 1.2]} /><meshStandardMaterial map={pics.checker} roughness={0.6} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-6} />
    </mesh>
    {/* The start gantry: two towers outside the fence, a truss over the track, five pairs of lights. */}
    <group position={[start.u, 0, start.v]} rotation={[0, start.yaw, 0]}>
      {[-1, 1].map((s) => <mesh key={s} position={[s * half, 4.5, 0]} material={m.steel} castShadow><boxGeometry args={[0.6, 9, 0.6]} /></mesh>)}
      <mesh position={[0, 8.6, 0]} material={m.white} castShadow><boxGeometry args={[half * 2 + 0.6, 1.1, 0.7]} /></mesh>
      <mesh position={[0, 8.6, -0.36]} rotation={[0, Math.PI, 0]}><planeGeometry args={[half * 2, 1.0]} /><meshStandardMaterial map={pics.checker} /></mesh>
      <group position={[0, 7.3, 0]}>
        <mesh material={m.cabin}><boxGeometry args={[6.4, 1.4, 0.5]} /></mesh>
        {startBulbs.map((i) => <group key={i} position={[(i - 2) * 1.2, 0, 0.27]}>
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
        <mesh position={[0, g.top * 0.55, g.D + 0.32]} material={posterMats[i % posterMats.length]!}><planeGeometry args={[Math.min(16, g.L * 0.4), Math.min(8, g.L * 0.2)]} /></mesh>
        <mesh position={[-STAIR_W / 2, g.top + 4.0, -1.22]} material={m.red}><boxGeometry args={[g.L + STAIR_W + 0.6, 0.35, 0.06]} /></mesh>
      </group>;
    })}
    <primitive object={seatMesh} />
    {/* Light poles and every glow. */}
    <primitive object={poles.mast} /><primitive object={poles.head} /><primitive object={poles.glow} />
    {/* The plaza's string of lights between two posts. */}
    {[-24, 124].map((u) => <mesh key={u} position={[u, 2.4, 247.5]} material={m.steel}><cylinderGeometry args={[0.08, 0.08, 4.8, 6]} /></mesh>)}
    {/* The cabins and the paint shop's canopy. */}
    {(["tickets", "paint"] as const).map((k) => <Cabin key={k} kind={k} m={m} sign={k === "tickets" ? pics.tickets : pics.paint} />)}
    <group position={[(PAINT_BAY.u0 + PAINT_BAY.u1) / 2, 0, (PAINT_BAY.v0 + PAINT_BAY.v1) / 2]}>
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => <mesh key={`${a}${b}`} position={[a! * (PAINT_BAY.u1 - PAINT_BAY.u0) / 2, 2.3, b! * (PAINT_BAY.v1 - PAINT_BAY.v0) / 2]} material={m.steel} castShadow><boxGeometry args={[0.3, 4.6, 0.3]} /></mesh>)}
      <mesh position={[0, 4.7, 0]} material={m.roof} castShadow><boxGeometry args={[PAINT_BAY.u1 - PAINT_BAY.u0 + 1, 0.2, PAINT_BAY.v1 - PAINT_BAY.v0 + 1]} /></mesh>
      <mesh position={[0, 0.062, 0]} rotation={[-Math.PI / 2, 0, 0]} material={m.paint}><ringGeometry args={[5, 5.3, 40]} /></mesh>
      <mesh position={[0, 5.2, (PAINT_BAY.v1 - PAINT_BAY.v0) / 2 + 0.55]}><planeGeometry args={[6.4, 1.4]} /><meshStandardMaterial map={pics.paint} /></mesh>
    </group>
    {/* Posters on boards along the plaza, facing the lot and the road. */}
    {posterMats.map((pm, i) => <group key={i} position={[-12 + i * 30, 0, 304]} rotation={[0, 0, 0]}>
      {[-2.7, 2.7].map((x) => <mesh key={x} position={[x, 2.2, -0.1]} material={m.steel}><boxGeometry args={[0.16, 4.4, 0.16]} /></mesh>)}
      <mesh position={[0, 3.2, 0]} material={pm}><planeGeometry args={[6, 3]} /></mesh>
      <mesh position={[0, 3.2, -0.06]} rotation={[0, Math.PI, 0]} material={posterMats[(i + 2) % posterMats.length]!}><planeGeometry args={[6, 3]} /></mesh>
      <mesh position={[0, 3.2, -0.03]} material={m.cabin}><boxGeometry args={[6.2, 3.2, 0.05]} /></mesh>
    </group>)}
    {/* The big sign by the entrance, on two pylons, facing the road. */}
    <group position={[SIGN.u, 0, SIGN.v]}>
      {[-1, 1].map((s) => <mesh key={s} position={[s * SIGN.w / 2, SIGN.top / 2, 0]} material={m.cabin} castShadow><boxGeometry args={[1.2, SIGN.top, 1.2]} /></mesh>)}
      <mesh position={[0, SIGN.top - SIGN.h / 2 - 0.4, 0]} material={m.cabin} castShadow><boxGeometry args={[SIGN.w, SIGN.h + 0.6, 0.6]} /></mesh>
      <mesh position={[0, SIGN.top - SIGN.h / 2 - 0.4, 0.31]} material={signMat}><planeGeometry args={[SIGN.w - 0.4, SIGN.h]} /></mesh>
      <mesh position={[0, SIGN.top - SIGN.h / 2 - 0.4, -0.31]} rotation={[0, Math.PI, 0]} material={signMat}><planeGeometry args={[SIGN.w - 0.4, SIGN.h]} /></mesh>
    </group>
    {/* Flags along the main straight's grandstands. */}
    <Flags />
    <group position={[ENTRANCE.u, 0, ENTRANCE.v]} />
  </group>;
});

function Cabin({ kind, m, sign }: { kind: "tickets" | "paint"; m: Mats; sign: THREE.Texture }) {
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
    <mesh position={[0, c.h + 0.5, d / 2 + 0.86]}><planeGeometry args={[3.2, 0.7]} /><meshStandardMaterial map={sign} emissiveMap={sign} emissive="#ffffff" emissiveIntensity={0.25} /></mesh>
  </group>;
}

/** Strings of pennants hung between poles behind the main straight's stands. */
function Flags() {
  const geo = useMemo(() => {
    const cols = ["#d11f2f", "#ffcf45", "#1f56b8", "#f4f4f4", "#18a058"], parts: THREE.BufferGeometry[] = [], colours: number[] = [];
    for (const s of STANDS.filter((x) => x.fv === -1)) {
      const L = standLen(s), y0 = s.rows * ROW_H + 4.7;
      for (let k = 0; k < L / 1.2; k++) {
        const a = -L / 2 + k * 1.2, [u, v] = standUV(s, a, -1.25), sag = Math.sin(((k % 10) / 10) * Math.PI) * 0.5;
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute([u - 0.4, y0 - sag, v, u + 0.4, y0 - sag, v, u, y0 - sag - 0.7, v], 3));
        g.computeVertexNormals();
        const c = new THREE.Color(cols[k % cols.length]!);
        for (let j = 0; j < 3; j++) colours.push(c.r, c.g, c.b);
        parts.push(g);
      }
    }
    const g = mergeGeometries(parts) ?? new THREE.BufferGeometry();
    g.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
    return g;
  }, []);
  return <mesh geometry={geo}><meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.7} /></mesh>;
}

// ─── Physics: the solid parts as fixed boxes ─────────────────────────────────────────────────────────────────────
export function CircuitPhysics({ near }: { near: boolean }) {
  if (!near) return null;
  const y = circuitY();
  return <RigidBody type="fixed" colliders={false} ref={(b) => { if (b) b.userData = "circuit"; }}>
    {CIRCUIT_SOLIDS.map((b, i) => <CuboidCollider key={i} args={[b.hu, (b.y1 - b.y0) / 2, b.hv]} position={[CIRCUIT.cx + b.u, y + (b.y0 + b.y1) / 2, CIRCUIT.cz + b.v]} rotation={[0, b.yaw, 0]} />)}
  </RigidBody>;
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
export function CircuitStand({ state }: { state: GameState }) {
  const sit = useRef<Sitting | null>(null), own = useRef(false);
  const prompt = useRef({ visible: false, x: 0, y: 0, z: 0, time: 0, label: undefined as string | undefined, box: null as AimBox | null });
  useFrame(() => {
    const p = state.pos, now = state.simulationTime, B = circuitY(), pr = prompt.current;
    pr.visible = false; pr.time = now;
    let script: Script | null = null;
    const s = sit.current;
    if (s) {
      if (state.health <= 0 || state.accident) { sit.current = null; state.venueSeat = null; }
      else {
        const [sx, sz] = fromCirc(s.seat.u, s.seat.v), [ax, az] = fromCirc(s.seat.au, s.seat.av), YAW = s.seat.yaw, t = now - s.t0, y = B + s.seat.y;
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
    } else if (state.inAuto === null && !state.interior && !state.foodScript && !state.script && !state.shop && !state.bench && !state.seat && !state.venueSeat && !state.accident && state.health > 0 && onPad(p.x, p.z)) {
      const lu = p.x - CIRCUIT.cx, lv = p.z - CIRCUIT.cz;
      let best: CSeat | null = null, bestD = state.firstPerson ? Infinity : 1.1;
      const boxOf = (st: CSeat) => { const [x, z] = fromCirc(st.u, st.v); return aimBox(x, B + st.y, z, 0.6, 0.95, 0.55, st.yaw); };
      for (const st of SEATS) {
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
          if (!mayWatch(state)) toast(state, "You need a ticket", "warn", "Buy a grandstand ticket at the ticket cabin by the entrance.");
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
