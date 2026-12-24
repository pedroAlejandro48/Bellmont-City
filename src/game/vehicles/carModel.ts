// The cars (the approved vehicle design page's models, in the game): pure data (CAR_SPECS) and the model builder.
//
// A model is built in its own "figure frame": x forward, y up, z to the right (the driver sits at −z, on the left),
// the ground at y 0. The game turns it so +x points along the car's heading (see carFrame). Doors hinge at their
// front edge; every door has the outside handle (`out`) and the inside one (`inn`) in its own pivot's frame, so hands
// can hold them while they swing. The seats carry the seated pose and where the feet rest.

import * as THREE from "three";
import { bakeStatic } from "../bake";
import { cloneModel, modelReady, plainGeometry } from "../models";
import { addLampGlows, glowMaterial } from "./lampGlow";
import { buildKart, isKartModel, kartSeat, kartSpec } from "./kartBuild";
import { KART_WHEEL } from "./kart";

export type CarSpec = {
  id: string; name: string; cls: string; color: string; price: number; mph: number; z60: number; hp: number; acc: number;
  L: number; W: number; wb: number; r: number; sill: number; nose: number; hood: number; belt: number; roof: number; deck: number; tail: number;
  wsB: number; rf: number; rr: number; rgB: number; df: number; dm: number; dr: number;
  /** No usable boot (sports cars: the lid is fixed). */
  noBoot?: number;
  rails?: 1; cb?: number; chrome?: 1; scoop?: 1; lightbar?: 1; sh?: number; lip?: 1; wing?: 1;
  /** Full speed off the paved roads (pickups); climbs steeper slopes (the off-road pickup); can drift (sports cars);
   * its own braking (m/s²) instead of CAR_BRAKE. */
  offroad?: 1; climb?: 1; drift?: 1; brake?: number;
  /** Full grip everywhere (the buggy): full pull off the roads and up any slope it can stand on. */
  grip?: 1;
  /** The open two-seat buggy: no doors, no boot, its own get-in move (buggyMoves.ts). */
  buggy?: 1;
  /** The Go Karts Club's kart (kartBuild.ts): one seat, no doors, no boot, no key. */
  kart?: 1;
};

export const CAR_SPECS: CarSpec[] = [
  { id: "metro", name: "Metro", cls: "Compact sedan", color: "#3d6fb6", price: 18500, mph: 100, z60: 9.8, hp: 140, acc: 5, L: 4.4, W: 1.85, wb: 2.7, r: 0.33, sill: 0.28, nose: 0.72, hood: 0.92, belt: 0.98, roof: 1.5, deck: 0.98, tail: 0.82, wsB: 1.0, rf: 0.35, rr: -0.85, rgB: -1.45, df: 0.95, dm: 0.02, dr: -0.95 },
  { id: "brisa", name: "Brisa", cls: "Hatchback", color: "#c8322b", price: 22400, mph: 112, z60: 8.6, hp: 158, acc: 5.5, L: 4.1, W: 1.8, wb: 2.6, r: 0.32, sill: 0.27, nose: 0.7, hood: 0.9, belt: 0.96, roof: 1.48, deck: 0.96, tail: 0.85, wsB: 0.95, rf: 0.3, rr: -1.55, rgB: -1.98, df: 0.9, dm: 0, dr: -0.9 },
  { id: "avenue", name: "Avenue LX", cls: "Midsize sedan", color: "#b9bec4", price: 28900, mph: 124, z60: 7.4, hp: 203, acc: 6, L: 4.85, W: 1.86, wb: 2.85, r: 0.35, sill: 0.29, nose: 0.72, hood: 0.93, belt: 1.0, roof: 1.47, deck: 1.0, tail: 0.84, wsB: 1.1, rf: 0.4, rr: -0.95, rgB: -1.6, df: 1.0, dm: 0.05, dr: -1.0 },
  { id: "trailhawk", name: "Trailhawk", cls: "Compact SUV", color: "#3f6b4c", price: 33500, mph: 118, z60: 7.9, hp: 190, acc: 6, L: 4.55, W: 1.88, wb: 2.68, r: 0.38, sill: 0.42, nose: 0.88, hood: 1.05, belt: 1.12, roof: 1.7, deck: 1.12, tail: 1.0, wsB: 1.05, rf: 0.45, rr: -2.05, rgB: -2.22, df: 0.9, dm: -0.05, dr: -0.88, rails: 1 },
  { id: "haul", name: "Haul 1500", cls: "Pickup truck", color: "#e9e9e4", price: 41800, mph: 112, z60: 7.1, hp: 310, acc: 6.5, L: 5.8, W: 2.0, wb: 3.6, r: 0.42, sill: 0.5, nose: 1.05, hood: 1.18, belt: 1.25, roof: 1.92, deck: 1.22, tail: 1.05, wsB: 1.45, rf: 0.9, rr: -0.65, rgB: -0.75, df: 1.3, dm: 0.3, dr: -0.65, cb: -0.8, offroad: 1 },
  { id: "summit", name: "Summit XL", cls: "Full-size SUV", color: "#1d2126", price: 54900, mph: 115, z60: 6.6, hp: 355, acc: 6.5, L: 5.2, W: 2.0, wb: 3.0, r: 0.41, sill: 0.46, nose: 0.98, hood: 1.12, belt: 1.2, roof: 1.88, deck: 1.2, tail: 1.05, wsB: 1.3, rf: 0.7, rr: -2.45, rgB: -2.58, df: 1.0, dm: 0, dr: -1.0, rails: 1 },
  { id: "regent", name: "Regent", cls: "Luxury sedan", color: "#5a1a24", price: 68500, mph: 155, z60: 5.2, hp: 375, acc: 7.5, L: 5.15, W: 1.92, wb: 3.1, r: 0.37, sill: 0.28, nose: 0.72, hood: 0.94, belt: 1.0, roof: 1.47, deck: 0.99, tail: 0.82, wsB: 1.2, rf: 0.45, rr: -1.05, rgB: -1.75, df: 1.1, dm: 0.05, dr: -1.08, chrome: 1 },
  { id: "dune", name: "Dune Runner", cls: "Off-road pickup", color: "#c9a76c", price: 79900, mph: 107, z60: 5.5, hp: 450, acc: 7, L: 5.6, W: 2.15, wb: 3.5, r: 0.47, sill: 0.58, nose: 1.1, hood: 1.2, belt: 1.28, roof: 1.98, deck: 1.25, tail: 1.1, wsB: 1.35, rf: 0.85, rr: -0.7, rgB: -0.8, df: 1.2, dm: 0.25, dr: -0.7, cb: -0.84, scoop: 1, lightbar: 1, offroad: 1, climb: 1 },
  { id: "vento", name: "Vento GT", cls: "Sports sedan", color: "#f2b705", price: 96000, mph: 174, z60: 3.9, hp: 460, acc: 8.5, L: 5.0, W: 1.98, wb: 3.0, r: 0.36, sill: 0.22, nose: 0.6, hood: 0.82, belt: 0.92, roof: 1.42, deck: 0.92, tail: 0.8, wsB: 1.2, rf: 0.3, rr: -0.8, rgB: -2.0, df: 1.05, dm: -0.02, dr: -1.08, sh: 0.2, lip: 1, drift: 1, noBoot: 1 },
  { id: "apex", name: "Apex SR", cls: "Super sedan", color: "#1f5fff", price: 189000, mph: 205, z60: 2.6, hp: 760, acc: 10, L: 5.05, W: 2.04, wb: 3.0, r: 0.37, sill: 0.18, nose: 0.52, hood: 0.74, belt: 0.86, roof: 1.38, deck: 0.88, tail: 0.76, wsB: 1.25, rf: 0.32, rr: -0.75, rgB: -2.08, df: 1.08, dm: -0.02, dr: -1.08, sh: 0.16, wing: 1, lip: 1, drift: 1, noBoot: 1 },
  { id: "buggy", name: "Sandviper", cls: "Dune buggy", color: "#e2652a", price: 34900, mph: 120, z60: 4.5, hp: 260, acc: 8, L: 3.45, W: 1.9, wb: 2.3, r: 0.38, sill: 0.42, nose: 0.75, hood: 0.85, belt: 0.95, roof: 1.74, deck: 0.9, tail: 0.85, wsB: 0.9, rf: 0.4, rr: -1.0, rgB: -1.35, df: 0.9, dm: 0, dr: -0.9, lightbar: 1, offroad: 1, climb: 1, grip: 1, drift: 1, buggy: 1 },
];
export const carSpec = (id: string): CarSpec => {
  if (isKartModel(id)) return kartSpec(id);
  // (A repainted car is its model's id + "@" + the colour: the circuit's paint shop.)
  const at = id.indexOf("@"), base = at < 0 ? id : id.slice(0, at), spec = CAR_SPECS.find((c) => c.id === base) ?? CAR_SPECS[0]!;
  return at < 0 ? spec : { ...spec, color: id.slice(at + 1) };
};
/** A model id repainted (or back to its own colour with null). */
export const paintedModel = (id: string, color: string | null) => (color ? `${id.split("@")[0]}@${color}` : id.split("@")[0]!);

/**
 * The car's solid shape for physics, in its figure frame (x forward, y up from the ground, z right): the body as one
 * convex hull of its side profile (sill to the hood/deck line, nose and tail slopes) and the cabin as another
 * (windscreen, roof, rear glass), so a body thrown onto it lands on the hood, the roof or the boot where they are.
 */
export function carHulls(c: CarSpec): Float32Array[] {
  if (c.kart) { const L2 = c.L / 2, hw = c.W / 2, pts: number[] = []; for (const x of [-L2, L2]) for (const y of [0.05, 0.42]) for (const z of [-hw, hw]) pts.push(x, y, z); return [new Float32Array(pts)]; }
  const L2 = c.L / 2, hw = c.W / 2, cw = hw - 0.1;
  const top = (c.rgB > -L2 + 0.2)
    ? [[L2, c.nose], [L2 - 0.28, c.hood - 0.02], [c.wsB, c.belt], [c.rgB, c.belt], [c.rgB - 0.12, c.deck], [-L2 + 0.22, c.deck], [-L2, c.tail]]
    : [[L2, c.nose], [L2 - 0.28, c.hood - 0.02], [c.wsB, c.belt], [-L2 + 0.05, c.belt], [-L2, c.tail]];
  const lower: number[] = [];
  // (A pickup: the body up to its cab, and its bed only as high as the bed's floor, so it can be stood in.)
  const cb = c.cb;
  const pts = cb === undefined ? [...top, [-L2, c.sill], [L2, c.sill]] : [...top.filter(([x]) => x! > cb), [cb, c.belt], [cb, c.sill], [L2, c.sill]];
  for (const [x, y] of pts) for (const z of [-hw, hw]) lower.push(x!, y!, z);
  if (cb !== undefined) { const bed: number[] = [], fl = c.sill + 0.28; for (const [x, y] of [[cb, c.sill], [cb, fl], [-L2, fl], [-L2, c.sill]]) for (const z of [-hw, hw]) bed.push(x!, y!, z); return [new Float32Array(lower), new Float32Array(bed), cabinOf(c, hw - 0.1)]; }
  return [new Float32Array(lower), cabinOf(c, cw)];
}
function cabinOf(c: CarSpec, cw: number) {
  const cabin: number[] = [];
  for (const [x, y] of [[c.wsB, c.belt - 0.02], [c.rf, c.roof], [c.rr, c.roof], [c.rgB, c.belt - 0.02]]) for (const z of [-cw, cw]) cabin.push(x!, y!, z);
  return new Float32Array(cabin);
}

/**
 * The boot (figure frame of a fitted spec): `lid` — a sedan's flat boot lid hinged at its front edge, or a
 * hatchback's/SUV's rear glass hinged at the roof — or `bed`, a pickup's open bed. The space inside runs from `x0`
 * (front) back to `x1`, ±`hw` across, its floor at `floor`; the lid's back edge is `edge` closed, turning `open`
 * radians up about `hinge`.
 */
export type Trunk = { kind: "lid" | "bed"; hatch: boolean; x0: number; x1: number; hw: number; floor: number; rim: number; hinge: [number, number]; edge: [number, number]; open: number };
export function trunkOf(c: CarSpec): Trunk {
  const L2 = c.L / 2, hw = c.W / 2;
  if (c.cb !== undefined) return { kind: "bed", hatch: false, x0: c.cb - 0.06, x1: -L2 + 0.1, hw: hw - 0.13, floor: c.sill + 0.28, rim: c.deck, hinge: [0, 0], edge: [0, 0], open: 0 };
  const R = c.r + 0.06, ra = -c.wb / 2;
  const arch = (x: number) => { let y = c.sill; const d = x - ra; if (Math.abs(d) < R) y = Math.max(y, c.r + Math.sqrt(R * R - d * d)); return y; };
  if (c.rgB > -L2 + 0.2) {
    const x0 = c.rgB - 0.14, x1 = -L2 + 0.1;
    let hi = 0; for (let x = x1; x <= x0; x += 0.02) hi = Math.max(hi, arch(x));
    return { kind: "lid", hatch: false, x0, x1, hw: hw - 0.1, floor: Math.min(c.deck - 0.22, Math.max(c.deck - 0.42, hi + 0.06)), rim: c.deck, hinge: [x0, c.deck], edge: [x1, c.deck], open: 1.15 };
  }
  const x0 = c.dr - 0.04, x1 = -L2 + 0.1;
  let hi = 0; for (let x = x1; x <= x0; x += 0.02) hi = Math.max(hi, arch(x));
  return { kind: "lid", hatch: true, x0, x1, hw: hw - 0.1, floor: Math.min(c.belt - 0.25, hi + 0.04), rim: c.belt, hinge: [c.rr, c.roof], edge: [c.rgB, c.belt], open: 1.75 };
}
/** Where the boot's `i`th thing lies (of TRUNK_MAX): five across, two rows from the back. */
export const TRUNK_MAX = 10;
export function trunkSlot(t: Trunk, i: number): [number, number, number] {
  const row = Math.floor(i / 5), col = i % 5, depth = Math.min(0.75, t.x0 - t.x1 - 0.12);
  return [t.x1 + 0.1 + (row + 0.5) * depth / 2 - 0.05, t.floor + (t.kind === "lid" ? 0.016 : 0), -t.hw + 0.14 + col * (2 * t.hw - 0.28) / 4];
}
/** The lid's back edge (figure frame) opened `k` (0..1) of the way. */
export function lidEdge(t: Trunk, k: number): [number, number] {
  const a = t.open * k, dx = t.edge[0] - t.hinge[0], dy = t.edge[1] - t.hinge[1];
  return [t.hinge[0] + dx * Math.cos(a) + dy * Math.sin(a), t.hinge[1] - dx * Math.sin(a) + dy * Math.cos(a)];
}

/** Financing: a fixed payment every 30 days, about $500 each. */
export function financePlan(price: number) { const n = Math.max(1, Math.round(price / 500)); return { n, each: Math.round(price / n * 100) / 100 }; }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
function lerpPts(pts: number[][], x: number) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i]!, [x1, y1] = pts[i + 1]!;
    if (x <= x0! && x >= x1!) { const t = (x0! - x) / ((x0! - x1!) || 1); return y0! + (y1! - y0!) * t; }
  }
  return x > pts[0]![0]! ? pts[0]![1]! : pts[pts.length - 1]![1]!;
}

/** The roof's height at x for a spec (the glass runs along it). */
export function roofLine(c: CarSpec) {
  return (x: number) => x >= c.rf ? c.belt + (c.roof - c.belt) * Math.max(0, Math.min(1, (c.wsB - x) / (c.wsB - c.rf))) : x >= c.rr ? c.roof : c.belt + (c.roof - c.belt) * Math.max(0, Math.min(1, (x - c.rgB) / (c.rr - c.rgB)));
}

/** A spec with its roof (and glass) raised until a seated head clears it by 4 cm (the design page's fitCar). */
export function fittedSpec(c0: CarSpec): CarSpec {
  const c = { ...c0 };
  if (c.buggy || c.kart) return c;
  if (c.cb !== undefined) { c.rr = c.cb + 0.08; c.rgB = c.cb + 0.06; c.dr = c.cb + 0.1; }
  for (let i = 0; i < 6; i++) {
    const s = seatsOf(c), roofY = roofLine(c);
    const clear = Math.min(...s.map((q) => { const hx = q.hip.x + 0.02, top = q.hip.y + 0.94; return Math.min(roofY(hx) - 0.07 - top, roofY(hx + 0.12) - 0.07 - top); }));
    if (clear >= 0.04) break;
    c.roof += 0.04 - clear + 0.005;
  }
  return c;
}

export type CarSeat = { x: number; z: number; side: -1 | 1; back: boolean; hip: THREE.Vector3; ank: [THREE.Vector3, THREE.Vector3]; flo: number; sT: number };

/** The four seats (driver first, front passenger, rear left, rear right) with their seated hips and feet. */
export function seatsOf(c: CarSpec): CarSeat[] {
  if (c.kart) return [kartSeat()];
  if (c.buggy) {
    // (The buggy's two bucket seats: hips and feet as its get-in move ends.)
    const one = (z: number): CarSeat => ({ x: -0.28, z, side: z < 0 ? -1 : 1, back: false, hip: V(-0.38, 0.71, z), ank: [V(0.42, 0.5, z - 0.1), V(0.42, 0.5, z + 0.1)], flo: 0.42, sT: 0.62 });
    return [one(-0.37), one(0.37)];
  }
  const hw = c.W / 2, R = c.r + 0.06, fa = c.wb / 2, sx = c.W * 0.23, flo = c.sill - 0.04, sT = flo + (c.sh ?? 0.22);
  const fx = c.dm + 0.33, rx = c.dr + 0.5;
  const wy = sT + 0.4, wsx = c.wsB - (wy + 0.21 - c.belt) / (c.roof - c.belt) * (c.wsB - c.rf), wcx = Math.min(fx + 0.45, wsx - 0.08);
  const dashX = wcx + 0.2, frontMax = Math.min(dashX + 0.05, fa - R - 0.06), rearMax = fx - 0.38;
  void hw;
  const one = (x: number, z: number, maxAx: number, back: boolean): CarSeat => {
    const hip = V(x - 0.17, sT + 0.077, z), ay = flo + 0.07, kx = hip.x + 0.45, ky = hip.y + 0.03, dy = ky - ay;
    const ax = Math.min(maxAx, kx + Math.sqrt(Math.max(0.0025, 0.46 * 0.46 - dy * dy)));
    return { x, z, side: z < 0 ? -1 : 1, back, hip, ank: [V(ax, ay, z - 0.1), V(ax, ay, z + 0.1)], flo, sT };
  };
  return [one(fx, -sx, frontMax, false), one(fx, sx, frontMax, false), one(rx, -sx, rearMax, true), one(rx, sx, rearMax, true)];
}

/** The speedometer's needle angle for a speed (mph): 0 down-left, 120 down-right. */
export const needleAngle = (mph: number) => (135 - Math.min(124, Math.max(0, mph)) / 120 * 270) * Math.PI / 180;
/** Where the steering wheel is (its middle) and its tilt, for a spec. */
export function wheelOf(c: CarSpec) {
  if (c.kart) return { center: KART_WHEEL.center.clone(), tilt: KART_WHEEL.tilt };
  if (c.buggy) return { center: V(0.25, 1.04, -0.37), tilt: 0.4 };
  const s = seatsOf(c)[0]!, fx = s.x, sT = s.sT;
  const wy = sT + 0.4, wsx = c.wsB - (wy + 0.21 - c.belt) / (c.roof - c.belt) * (c.wsB - c.rf);
  return { center: V(Math.min(fx + 0.45, wsx - 0.08), wy, s.z), tilt: 0.38 };
}

// ---------------------------------------------------------------------------------------------------------------
// Materials, shared by every car (the paint is per colour).

let mats: ReturnType<typeof makeMats> | null = null;
/** The shared vehicle materials (cars and bikes). */
export const vehicleMats = () => (mats ??= makeMats());
export const paintOf = (c: string) => paint(c);
function makeMats() {
  const glowTex = (() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const x = cv.getContext("2d")!, gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,0,0,.85)"); gr.addColorStop(0.3, "rgba(255,0,0,.4)"); gr.addColorStop(1, "rgba(255,0,0,0)");
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(cv);
  })();
  return {
    glass: new THREE.MeshStandardMaterial({ color: 0x9db4c6, roughness: 0.05, metalness: 0.15, transparent: true, opacity: 0.3, depthWrite: false }),
    glass2: new THREE.MeshStandardMaterial({ color: 0x9db4c6, roughness: 0.05, metalness: 0.15, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }),
    tire: new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.92 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xb9bdc2, roughness: 0.25, metalness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x232527, roughness: 0.7 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x0f1011, roughness: 0.5 }),
    seat: new THREE.MeshStandardMaterial({ color: 0x2c2a28, roughness: 0.85 }),
    cabin: new THREE.MeshStandardMaterial({ color: 0x3a3936, roughness: 0.9, side: THREE.DoubleSide }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe4e8ec, roughness: 0.22, metalness: 0.55 }),
    lens: new THREE.MeshStandardMaterial({ color: 0xcfd8de, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.55 }),
    cap: new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.35, metalness: 0.8 }),
    glowTex,
    gauge: (() => {
      // The little speedometer's face: 0–120 mph over 270°, a number every 20.
      const cv = document.createElement("canvas"); cv.width = cv.height = 256;
      const x = cv.getContext("2d")!, cx = 128, cy = 128;
      x.fillStyle = "#0d0f12"; x.beginPath(); x.arc(cx, cy, 126, 0, Math.PI * 2); x.fill();
      x.strokeStyle = "#8d949b"; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, 122, 0, Math.PI * 2); x.stroke();
      x.fillStyle = "#f2f2ee"; x.strokeStyle = "#f2f2ee"; x.textAlign = "center"; x.textBaseline = "middle"; x.font = "bold 26px sans-serif";
      for (let v = 0; v <= 120; v += 5) {
        const t = (135 - v / 120 * 270) * Math.PI / 180, dx = -Math.sin(t), dy = -Math.cos(t), big = v % 10 === 0;
        x.lineWidth = big ? 5 : 2.5; x.strokeStyle = v >= 100 ? "#e84a3c" : "#f2f2ee";
        x.beginPath(); x.moveTo(cx + dx * 112, cy + dy * 112); x.lineTo(cx + dx * (big ? 92 : 100), cy + dy * (big ? 92 : 100)); x.stroke();
        if (v % 20 === 0) x.fillText(String(v), cx + dx * 72, cy + dy * 72);
      }
      x.font = "bold 16px sans-serif"; x.fillStyle = "#9aa3ab"; x.fillText("MPH", cx, cy + 54);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      return new THREE.MeshBasicMaterial({ map: tex });
    })(),
    needle: new THREE.MeshBasicMaterial({ color: 0xff3b24 }),
  };
}
const paints = new Map<string, THREE.MeshStandardMaterial>();
const paint = (c: string) => { let m = paints.get(c); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.32, metalness: 0.35 }); paints.set(c, m); } return m; };

export type CarDoor = { piv: THREE.Group; side: -1 | 1; rear: boolean; out: THREE.Vector3; inn: THREE.Vector3; back: number; front: number; open: number };
export type CarWheel = { steer: THREE.Group; spin: THREE.Group; front: boolean; side: -1 | 1; x: number; z: number };
export type BuiltCar = {
  spec: CarSpec; group: THREE.Group; doors: CarDoor[]; wheels: CarWheel[]; wheelTurn: THREE.Group; seats: CarSeat[];
  head: THREE.MeshStandardMaterial; tail: THREE.MeshStandardMaterial; /** The reverse lamps' material. */ rev: THREE.MeshStandardMaterial; glow: THREE.SpriteMaterial; /** The headlights' white halo. */ headGlow: THREE.SpriteMaterial; wheelCenter: THREE.Vector3;
  /** The solid box of the body (figure frame): half sizes and middle. */
  box: { hx: number; hy: number; hz: number; cx: number; cy: number };
  /** The boot, its lid (turned about its hinge; null for a pickup's bed) and where the things in it are drawn. */
  trunk: Trunk; lid: THREE.Group | null; items: THREE.Group;
  /** The mirrors' glass and their one material (its map: the rear view while you drive). */
  mirrors: { mat: THREE.MeshBasicMaterial; glass: THREE.Mesh[] };
  /** The speedometer's needle (rotation.z: needleAngle(mph)). */
  needle: THREE.Group;
  dispose(): void;
};

/** Builds a car's model (see the top of the file); each car has its own lights' materials (they light up alone). */
export function buildCar(spec: CarSpec): BuiltCar {
  if (spec.kart) return buildKart(spec);
  const M = (mats ??= makeMats());
  const c = fittedSpec(spec);
  const g = new THREE.Group(), body = paint(c.color), hw = c.W / 2, R = c.r + 0.06, fa = c.wb / 2, ra = -c.wb / 2, L2 = c.L / 2;
  const head = new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xfff1c8, emissiveIntensity: 0.35, roughness: 0.2 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a2220, emissive: 0xff1505, emissiveIntensity: 0.04, roughness: 0.55 });
  // (The reverse lamps: clear and dark, glowing white while the car is in reverse.)
  const rev = new THREE.MeshStandardMaterial({ color: 0xd9dde2, emissive: 0xffffff, emissiveIntensity: 0.02, roughness: 0.25 });
  const glowM = new THREE.SpriteMaterial({ map: M.glowTex, color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const geos: THREE.BufferGeometry[] = [];
  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, p: THREE.Object3D = g) => {
    geos.push(geo); const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = !(m as THREE.MeshStandardMaterial).transparent; o.receiveShadow = true; p.add(o); return o;
  };
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = g) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, p);
  const top = (c.rgB > -L2 + 0.2)
    ? [[L2, c.nose], [L2 - 0.28, c.hood - 0.02], [c.wsB, c.belt], [c.rgB, c.belt], [c.rgB - 0.12, c.deck], [-L2 + 0.22, c.deck], [-L2, c.tail]]
    : [[L2, c.nose], [L2 - 0.28, c.hood - 0.02], [c.wsB, c.belt], [-L2 + 0.05, c.belt], [-L2, c.tail]];
  const yT = (x: number) => lerpPts(top, x);
  const yB = (x: number) => {
    let y = c.sill + (Math.abs(x) > L2 - 0.25 ? (Math.abs(x) - (L2 - 0.25)) * 0.45 : 0);
    for (const a of [fa, ra]) { const d = x - a; if (Math.abs(d) < R) y = Math.max(y, c.r + Math.sqrt(R * R - d * d)); }
    return y;
  };
  const roofY = roofLine(c);
  const sideShape = (hi: number, lo: number, fy = yT, by = yB) => {
    const s = new THREE.Shape(), n = Math.max(4, Math.ceil((hi - lo) / 0.04));
    s.moveTo(hi, by(hi));
    for (let i = 0; i <= n; i++) { const x = hi - (hi - lo) * i / n; s.lineTo(x, fy(x)); }
    for (let i = 0; i <= n; i++) { const x = lo + (hi - lo) * i / n; s.lineTo(x, by(x)); }
    return s;
  };
  const slab = (hi: number, lo: number, depth: number, z: number, mat: THREE.Material, bev = 0.03, fy?: (x: number) => number, by?: (x: number) => number) => {
    const geo = new THREE.ExtrudeGeometry(sideShape(hi, lo, fy, by), { depth: depth - 2 * bev, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: 3, steps: 1, curveSegments: 4 });
    geo.translate(0, 0, -(depth - 2 * bev) / 2);
    return mesh(geo, mat, 0, 0, z);
  };
  slab(L2, c.df + 0.006, c.W, 0, body, 0.05);
  const rearEnd = c.cb !== undefined ? c.cb : -L2;
  const tk = trunkOf(c);
  // The boot is a hollow in the rear body: its floor across the whole width, its sides and back left standing.
  const boot = tk.kind === "lid" ? (x: number) => (x < tk.x0 && x > tk.x1 ? tk.floor - 0.05 : yT(x)) : yT;
  slab(c.dr - 0.006, rearEnd, c.W, 0, body, 0.05, boot);
  if (tk.kind === "lid") for (const s of [-1, 1]) slab(Math.min(tk.x0 + 0.02, c.dr - 0.006), tk.x1 - 0.02, 0.1, s * (hw - 0.05), body, 0.02, (x) => yT(x) - (tk.hatch ? 0 : 0.04), () => tk.floor - 0.06);
  if (c.cb !== undefined) {
    const bedLo = -L2;
    for (const s of [-1, 1]) slab(c.cb, bedLo, 0.09, s * (hw - 0.045), body, 0.02, () => c.deck, yB);
    box(c.cb - bedLo - 0.1, 0.06, c.W - 0.2, M.dark, (c.cb + bedLo) / 2, c.sill + 0.25, 0);
    box(0.07, c.deck - c.sill - 0.12, c.W - 0.14, body, bedLo + 0.04, (c.deck + c.sill + 0.12) / 2, 0);
    box(0.05, c.deck - c.sill - 0.1, c.W - 0.16, body, c.cb - 0.03, (c.deck + c.sill + 0.1) / 2, 0);
  }
  box(c.df - c.dr + 0.02, 0.1, c.W - 0.12, M.cabin, (c.df + c.dr) / 2, c.sill + 0.05, 0);
  const gz = hw - 0.11, roofW = c.W - 0.26;
  box(c.rf - c.rr, 0.07, roofW, body, (c.rf + c.rr) / 2, c.roof, 0);
  if (c.rails) for (const s of [-1, 1]) box(c.rf - c.rr - 0.3, 0.05, 0.05, M.trim, (c.rf + c.rr) / 2, c.roof + 0.07, s * (roofW / 2 - 0.12));
  const quad = (a: number[], b: number[], cc: number[], d: number[], mat: THREE.Material) => {
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...cc, ...a, ...cc, ...d], 3)); geo.computeVertexNormals();
    return mesh(geo, mat);
  };
  quad([c.wsB, c.belt, -gz], [c.wsB, c.belt, gz], [c.rf, c.roof, gz - 0.06], [c.rf, c.roof, -gz + 0.06], M.glass2);
  // The lid: a sedan's boot lid, or a hatchback's rear glass in its frame — both turned up about their hinge.
  let lid: THREE.Group | null = null;
  if (tk.kind === "lid") {
    lid = new THREE.Group(); lid.position.set(tk.hinge[0], tk.hinge[1], 0); lid.name = "trunkLid"; g.add(lid);
    const [hx, hy] = tk.hinge;
    if (tk.hatch) {
      const geo = new THREE.BufferGeometry(), a = [c.rr - hx, c.roof - hy, -gz + 0.06], b = [c.rr - hx, c.roof - hy, gz - 0.06], cc = [c.rgB - hx, c.belt - hy, gz], d = [c.rgB - hx, c.belt - hy, -gz];
      geo.setAttribute("position", new THREE.Float32BufferAttribute([...a, ...b, ...cc, ...a, ...cc, ...d], 3)); geo.computeVertexNormals();
      mesh(geo, M.glass2, 0, 0, 0, lid);
      // Its frame: the bottom rail (with the handle under it) and the two sides.
      const rail = box(0.06, 0.07, 2 * gz, body, c.rgB - hx + 0.01, c.belt - hy + 0.02, 0, lid);
      void rail;
      box(0.025, 0.03, 0.18, M.trim, c.rgB - hx - 0.025, c.belt - hy - 0.03, 0, lid);
      for (const sd of [-1, 1]) { const len = Math.hypot(c.rr - c.rgB, c.roof - c.belt), m = box(len, 0.05, 0.05, body, (c.rr + c.rgB) / 2 - hx, (c.roof + c.belt) / 2 - hy, sd * (gz - 0.07), lid); m.rotation.z = Math.atan2(c.roof - c.belt, c.rr - c.rgB); }
    } else {
      const lshape = new THREE.Shape(), n = 12;
      lshape.moveTo(0, yT(tk.x0) - hy + 0.004);
      for (let i = 0; i <= n; i++) { const x = tk.x0 - (tk.x0 - tk.x1) * i / n; lshape.lineTo(x - hx, yT(x) - hy + 0.004); }
      for (let i = n; i >= 0; i--) { const x = tk.x0 - (tk.x0 - tk.x1) * i / n; lshape.lineTo(x - hx, yT(x) - hy - 0.036); }
      const lg = new THREE.ExtrudeGeometry(lshape, { depth: c.W - 0.06, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.01, bevelSegments: 2 }); lg.translate(0, 0, -(c.W - 0.06) / 2);
      mesh(lg, body, 0, 0, 0, lid);
      box(0.025, 0.03, 0.2, M.chrome, tk.x1 - hx + 0.02, c.deck - hy - 0.07, 0, lid);
    }
  } else quad([c.rr, c.roof, -gz + 0.06], [c.rr, c.roof, gz - 0.06], [c.rgB, c.belt, gz], [c.rgB, c.belt, -gz], M.glass2);
  // (The boot's floor, dark carpet.)
  if (tk.kind === "lid") box(tk.x0 - tk.x1, 0.02, 2 * tk.hw, M.dark, (tk.x0 + tk.x1) / 2, tk.floor + 0.006, 0);
  const items = new THREE.Group(); items.name = "trunkItems"; g.add(items);
  const strut = (x0: number, y0: number, x1: number, y1: number, z: number, mat: THREE.Material, w = 0.07) => {
    const len = Math.hypot(x1 - x0, y1 - y0), m = box(len, w, 0.06, mat, (x0 + x1) / 2, (y0 + y1) / 2, z); m.rotation.z = Math.atan2(y1 - y0, x1 - x0); return m;
  };
  for (const s of [-1, 1]) {
    strut(c.wsB, c.belt, c.rf, c.roof, s * (gz - 0.03), body);
    strut(c.rr, c.roof, c.rgB, c.belt, s * (gz - 0.03), body, 0.08);
    box(0.09, c.roof - c.belt, 0.06, body, c.dm, (c.roof + c.belt) / 2, s * (gz - 0.02));
    const q0 = c.dr - 0.02, q1 = Math.max(c.rgB + 0.05, c.cb !== undefined ? c.cb + 0.05 : -9);
    if (q0 - q1 > 0.12 && c.cb === undefined) {
      const sh = new THREE.Shape(), n = 10; sh.moveTo(q0, c.belt + 0.02);
      for (let i = 0; i <= n; i++) { const x = q0 - (q0 - q1) * i / n; sh.lineTo(x, Math.max(c.belt + 0.02, roofY(x) - 0.06)); }
      sh.lineTo(q1, c.belt + 0.02);
      mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.02, bevelEnabled: false }), M.glass, 0, 0, s * gz - 0.01);
    }
  }
  // Inside: seats, steering wheel, dash, console, pedals.
  const seats = seatsOf(c);
  for (const q of seats) { box(0.5, 0.12, 0.5, M.seat, q.x, q.sT - 0.06, q.z); const b = box(0.12, 0.66, 0.5, M.seat, q.x - 0.28, q.sT + 0.27, q.z); b.rotation.z = 0.1; }
  const wh = wheelOf(c), wc = wh.center, wg = new THREE.Group(); wg.position.copy(wc); wg.rotation.z = wh.tilt; g.add(wg);
  const turn = new THREE.Group(); wg.add(turn);
  mesh(new THREE.TorusGeometry(0.17, 0.022, 10, 30), M.trim, 0, 0, 0, turn).rotation.y = Math.PI / 2;
  box(0.03, 0.03, 0.3, M.trim, 0, 0, 0, turn); box(0.03, 0.16, 0.03, M.trim, 0, -0.08, 0, turn);
  { const a = wc, b = V(wc.x + 0.26, wc.y - 0.1, wc.z), d = b.clone().sub(a), col = mesh(new THREE.CylinderGeometry(0.03, 0.03, d.length(), 12), M.trim); col.position.copy(a).add(b).multiplyScalar(0.5); col.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); }
  // A little round speedometer on top of the steering column, facing the driver (its needle: BuiltCar.needle).
  const gaugeG = new THREE.Group(); gaugeG.position.set(wc.x + 0.07, wc.y + 0.2, wc.z); gaugeG.rotation.set(-0.55, -Math.PI / 2, 0, "YXZ"); g.add(gaugeG);
  mesh(new THREE.CylinderGeometry(0.068, 0.07, 0.05, 28), M.trim, 0, 0, -0.026, gaugeG).rotation.x = Math.PI / 2;
  box(0.05, 0.16, 0.06, M.trim, 0, -0.1, -0.035, gaugeG);
  mesh(new THREE.CircleGeometry(0.06, 40), M.gauge, 0, 0, 0.0005, gaugeG);
  const needle = new THREE.Group(); needle.position.z = 0.004; gaugeG.add(needle);
  box(0.004, 0.05, 0.002, M.needle, 0, 0.02, 0, needle); mesh(new THREE.CircleGeometry(0.007, 16), M.trim, 0, 0, 0.002, needle);
  needle.rotation.z = 135 * Math.PI / 180;
  const dashX = wc.x + 0.2;
  box(c.wsB + 0.05 - dashX, 0.3, c.W - 0.2, M.trim, (c.wsB + 0.05 + dashX) / 2, c.belt - 0.17, 0);
  const fx = seats[0]!.x, flo = seats[0]!.flo, sx = -seats[0]!.z;
  box(0.4, 0.2, 0.22, M.trim, fx + 0.25, flo + 0.1, 0);
  const ax = seats[0]!.ank[0].x;
  box(0.03, 0.1, 0.07, M.dark, ax + 0.13, flo + 0.09, -sx - 0.06); box(0.03, 0.15, 0.06, M.dark, ax + 0.13, flo + 0.11, -sx + 0.1);
  // Mirrors: glass showing a crop of one rear view (Car.tsx renders it while you sit in your own car), flipped as a
  // mirror flips it. `u`/`v` pick the crop of the picture; facing −x (back toward the seats), turned by `turn`.
  const mirrorMat = new THREE.MeshBasicMaterial({ color: 0x5d6873, toneMapped: false });
  const mirrorGlass: THREE.Mesh[] = [];
  const mirror = (w: number, h: number, u: [number, number], v: [number, number], x: number, y: number, z: number, turn: number, p: THREE.Object3D = g) => {
    const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes["uv"] as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u[1] - uv.getX(i) * (u[1] - u[0]), v[0] + uv.getY(i) * (v[1] - v[0]));
    const m = mesh(geo, mirrorMat, x, y, z, p); m.rotation.y = -Math.PI / 2 + turn; m.castShadow = false; mirrorGlass.push(m);
  };
  { // The headliner (the roof seen from inside), and the middle mirror hanging from it just behind the top of the
    // windscreen, angled to the driver.
    box(Math.max(0.2, c.rf - c.rr - 0.06), 0.02, c.W - 0.3, M.cabin, (c.rf + c.rr) / 2 - 0.02, c.roof - 0.045, 0);
    const my = c.roof - 0.19, mx = c.wsB - (my - c.belt) / (c.roof - c.belt) * (c.wsB - c.rf) - 0.06;
    { const a = V(mx + 0.01, my + 0.03, 0), b = V(Math.min(c.rf - 0.02, mx + 0.1), c.roof - 0.05, 0), d = b.clone().sub(a), st = mesh(new THREE.CylinderGeometry(0.008, 0.008, d.length(), 8), M.trim); st.position.copy(a).add(b).multiplyScalar(0.5); st.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); }
    const t = -0.22, hous = box(0.03, 0.065, 0.22, M.trim, mx, my, 0); hous.rotation.y = t;
    mirror(0.2, 0.05, [0.3, 0.7], [0.35, 0.75], mx - 0.0155 * Math.cos(t), my, 0.0155 * Math.sin(t), t);
  }
  // Doors: hinge at the front edge, open outward.
  const doors: CarDoor[] = [];
  const door = (front: number, back: number, s: -1 | 1, rear: boolean) => {
    const piv = new THREE.Group(); piv.position.set(front, 0, s * hw); g.add(piv);
    const lo = back + 0.006, hi = front - 0.006;
    const shape = sideShape(hi - front, lo - front, (x) => yT(x + front), (x) => Math.max(yB(x + front), c.sill));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 2 }); geo.translate(0, 0, -0.055);
    mesh(geo, body, 0, 0, s > 0 ? 0 : 0.07, piv);
    const gs = new THREE.Shape(), n = 12, a = hi - front - 0.05, b = lo - front + 0.05; gs.moveTo(a, c.belt + 0.01);
    for (let i = 0; i <= n; i++) { const x = a - (a - b) * i / n; gs.lineTo(x, Math.max(c.belt + 0.02, roofY(x + front) - 0.055)); }
    gs.lineTo(b, c.belt + 0.01);
    mesh(new THREE.ExtrudeGeometry(gs, { depth: 0.018, bevelEnabled: false }), M.glass, 0, 0, -s * 0.11 - 0.009, piv);
    const fs = new THREE.Shape(); fs.moveTo(a + 0.04, c.belt);
    for (let i = 0; i <= n; i++) { const x = (a + 0.04) - ((a + 0.04) - (b - 0.04)) * i / n; fs.lineTo(x, Math.max(c.belt + 0.02, roofY(x + front) - 0.01)); }
    for (let i = n; i >= 0; i--) { const x = (a + 0.04) - ((a + 0.04) - (b - 0.04)) * i / n; fs.lineTo(x, Math.max(c.belt + 0.01, roofY(x + front) - 0.06)); }
    mesh(new THREE.ExtrudeGeometry(fs, { depth: 0.03, bevelEnabled: false }), body, 0, 0, -s * 0.11 - 0.015, piv);
    box(0.16, 0.035, 0.03, M.chrome, (lo - front) + 0.2, c.belt - 0.1, s > 0 ? 0.012 : 0.07 + 0.012 - 0.07 - 0.024, piv);
    if (front === c.df) {
      box(0.12, 0.1, 0.16, body, -0.1, c.belt + 0.08, s * 0.09, piv);
      // Its glass, facing back at the driver: the left mirror shows the car's left behind, the right its right.
      mirror(0.14, 0.08, s < 0 ? [0.6, 1] : [0, 0.4], [0.2, 0.8], -0.1 - 0.0615, c.belt + 0.08, s * 0.09, 0, piv);
    }
    doors.push({ piv, side: s, rear, out: V((lo - front) + 0.2, c.belt - 0.1, s * 0.03), inn: V((lo - front) + 0.3, c.belt - 0.04, -s * 0.12), back: lo, front, open: 0 });
  };
  for (const s of [-1, 1] as const) { door(c.df, c.dm + 0.01, s, false); door(c.dm - 0.01, c.dr, s, true); box(0.14, c.belt - c.sill - 0.06, 0.05, body, c.dm, (c.belt + c.sill) / 2, s * (hw - 0.1)); }
  // Doors in seat order: driver (front left), front right, rear left, rear right.
  const byOrder = [doors.find((d) => d.side < 0 && !d.rear)!, doors.find((d) => d.side > 0 && !d.rear)!, doors.find((d) => d.side < 0 && d.rear)!, doors.find((d) => d.side > 0 && d.rear)!];
  // Wheels: a steering group (fronts turn) holding a spinning group.
  const wheels: CarWheel[] = [];
  const tireG = new THREE.CylinderGeometry(c.r, c.r, 0.25, 28), rimG = new THREE.CylinderGeometry(c.r * 0.66, c.r * 0.66, 0.02, 24), hubG = new THREE.CylinderGeometry(c.r * 0.6, c.r * 0.6, 0.04, 20);
  const spokeG = new THREE.BoxGeometry(c.r * 0.62, 0.04, 0.02); spokeG.translate(c.r * 0.31, 0, 0);
  geos.push(tireG, rimG, hubG, spokeG);
  for (const axX of [fa, ra]) for (const s of [-1, 1] as const) {
    const steer = new THREE.Group(); steer.position.set(axX, c.r, s * (hw - 0.15)); g.add(steer);
    const spin = new THREE.Group(); steer.add(spin);
    steer.name = "wheelSteer"; steer.userData["front"] = axX > 0; spin.name = "wheelSpin";
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, z: number, rx = Math.PI / 2) => { const o = new THREE.Mesh(geo, m); o.position.z = z; o.rotation.x = rx; o.castShadow = true; o.receiveShadow = true; spin.add(o); return o; };
    add(tireG, M.tire, 0); add(rimG, M.rim, s * 0.125); add(hubG, M.dark, s * 0.105);
    for (let k = 0; k < 5; k++) { const sp = new THREE.Mesh(spokeG, M.rim); sp.position.z = s * 0.135; sp.rotation.z = k * Math.PI * 2 / 5; spin.add(sp); }
    wheels.push({ steer, spin, front: axX > 0, side: s, x: axX, z: s * (hw - 0.15) });
  }
  // Lights, grille, bumpers, the fuel cap (left side).
  for (const s of [-1, 1]) {
    const fz = s * (hw - 0.28), ty = c.tail - 0.12, rb = c.cb !== undefined ? -L2 : -L2 - 0.05;
    box(0.06, 0.19, 0.48, M.trim, L2 + 0.03, c.nose - 0.11, fz);
    box(0.03, 0.14, 0.42, head, L2 + 0.065, c.nose - 0.11, fz).userData["headLight"] = true;
    const lamp = mesh(new THREE.CircleGeometry(0.055, 20), head, L2 + 0.082, c.nose - 0.11, fz - s * 0.1); lamp.rotation.y = Math.PI / 2; lamp.userData["headLight"] = true;
    box(0.02, 0.17, 0.46, M.lens, L2 + 0.09, c.nose - 0.11, fz);
    box(0.04, 0.17, 0.5, M.trim, rb - 0.01, ty, fz);
    box(0.03, 0.14, 0.46, tail, rb - 0.03, ty, fz).userData["brakeLight"] = true;
    const sp = new THREE.Sprite(glowM); sp.userData["brakeGlow"] = true; sp.position.set(rb - 0.08, ty, fz); sp.scale.setScalar(0.75); g.add(sp);
    box(0.03, 0.06, 0.16, rev, rb - 0.03, ty - 0.16, s * (hw - 0.5)).userData["reverseLight"] = true;
  }
  box(0.05, 0.16, c.W * 0.42, c.chrome ? M.chrome : M.trim, L2, c.nose - 0.2, 0);
  box(0.12, 0.16, c.W - 0.06, M.trim, L2 - 0.04, c.sill + 0.12, 0); box(0.12, 0.16, c.W - 0.06, M.trim, -L2 + 0.04, c.sill + 0.12, 0);
  const capX = c.cb !== undefined ? ra + 0.1 : ra + 0.04, capY = Math.min(c.belt, yT(capX)) - 0.15;
  mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.02, 24), M.cap, capX, capY, -hw - 0.005).rotation.x = Math.PI / 2;
  if (c.wing) { box(0.32, 0.04, c.W - 0.2, M.trim, -L2 + 0.25, c.deck + 0.32, 0); for (const s of [-1, 1]) box(0.12, 0.3, 0.04, M.trim, -L2 + 0.27, c.deck + 0.16, s * (hw - 0.3)); }
  if (c.lip) box(0.3, 0.04, c.W - 0.1, M.trim, L2 - 0.12, c.sill + 0.02, 0);
  if (c.scoop) box(0.5, 0.08, 0.5, M.trim, c.wsB + 0.55, c.hood + 0.03, 0);
  if (c.lightbar) { box(0.08, 0.08, c.W - 0.5, M.trim, c.rf - 0.05, c.roof + 0.08, 0); for (let i = -3; i <= 3; i++) box(0.02, 0.05, 0.1, head, c.rf, c.roof + 0.08, i * 0.2); }
  // (The buggy has its own little speedometer on the column and no mirrors.)
  if (c.buggy) gaugeG.visible = false;
  const fromBlender = blenderBody(c.id, g, { doors: byOrder, wheels, lid, turn, keep: c.buggy ? [gaugeG] : [gaugeG, ...mirrorGlass], body, head, tail, rev, glass: M.glass2 });
  // White halos round the headlights (and smaller ones on a roof light bar), shown while the lights are on.
  const headGlow = glowMaterial("white");
  // (On a Blender model the brake glows go on its own tail lamps, wherever they are.)
  if (fromBlender) {
    const old: THREE.Object3D[] = []; g.traverse((o) => { if (o.userData["brakeGlow"]) old.push(o); });
    for (const o of old) o.removeFromParent();
    for (const sp of addLampGlows(g, (m) => m.material === tail, glowM, c.buggy ? 0.45 : 0.75, 0.22, 0.04)) sp.userData["brakeGlow"] = true;
  }
  addLampGlows(g, (m) => m.material === head, headGlow, (p) => (p.y > c.roof - 0.05 ? 0.42 : p.y < c.sill + 0.25 ? 0.5 : 0.95), 0.4);
  return {
    spec: c, group: g, doors: byOrder, wheels, wheelTurn: turn, seats, head, tail, rev, glow: glowM, headGlow, wheelCenter: wc.clone(),
    box: { hx: L2 + 0.05, hy: (c.roof + 0.04) / 2, hz: hw, cx: 0, cy: (c.roof + 0.04) / 2 },
    trunk: tk, lid, items, mirrors: { mat: mirrorMat, glass: mirrorGlass }, needle,
    dispose() { for (const geo of geos) geo.dispose(); head.dispose(); tail.dispose(); rev.dispose(); glowM.dispose(); headGlow.dispose(); mirrorMat.dispose(); },
  };
}

/**
 * The car's shapes from its Blender model (public/models/car_<id>.glb, blender/vehicles.py — the same measurements
 * as above): the code-built meshes are taken out and the model's put in their place, each into the group that moves
 * it (doors, wheels, steering wheel, boot lid), so everything that drives the model is unchanged. Kept from code:
 * the little speedometer (its needle turns), the mirrors' glass (the rear view) and the brake glows. The paint, the
 * lamps (each car's own) and the glass are the game's materials. Without the model (not loaded) the code shapes stay.
 */
function blenderBody(id: string, g: THREE.Group, o: {
  doors: CarDoor[]; wheels: CarWheel[]; lid: THREE.Group | null; turn: THREE.Group; keep: THREE.Object3D[];
  body: THREE.Material; head: THREE.Material; tail: THREE.Material; rev: THREE.Material; glass: THREE.Material;
}) {
  const src = cloneModel(`car_${id}`);
  if (!src) return false;
  const keep = new Set<THREE.Object3D>();
  for (const k of o.keep) k.traverse((x) => keep.add(x));
  const old: THREE.Object3D[] = [];
  g.traverse((x) => { if ((x as THREE.Mesh).isMesh && !keep.has(x)) old.push(x); });
  for (const x of old) x.removeFromParent();
  src.updateMatrixWorld(true);
  // Each part that moves on its own (a door, a wheel, the steering wheel, the lid) and the rest of the body become
  // one mesh per material before they're moved into the game's groups: far fewer draws, the same shapes.
  const moving = (x: THREE.Object3D) => /^(door(Lf|Rf|Lr|Rr)|wheel..(Spin|Steer)|steeringWheel|trunkLid)$/.test(x.name);
  const loose = (x: THREE.Object3D) => moving(x) || /^(lid|plateR|mirrorglass)/.test(x.name);
  const roots: THREE.Object3D[] = [src];
  src.traverse((x) => { if (x !== src && moving(x)) roots.push(x); });
  for (const r of roots) bakeStatic(r, { skip: loose, remove: true });
  g.updateMatrixWorld(true); src.updateMatrixWorld(true);
  const into = (from: THREE.Object3D, to: THREE.Object3D) => { for (const k of [...from.children]) if (!/^wheel..Spin$/.test(k.name)) to.attach(k); };
  const door = { Lf: o.doors[0], Rf: o.doors[1], Lr: o.doors[2], Rr: o.doors[3] } as Record<string, CarDoor | undefined>;
  for (const [k, d] of Object.entries(door)) { const n = src.getObjectByName("door" + k); if (n && d) into(n, d.piv); }
  for (const w of o.wheels) {
    const tag = (w.front ? "F" : "R") + (w.side < 0 ? "L" : "R");
    const st = src.getObjectByName(`wheel${tag}Steer`), sp = src.getObjectByName(`wheel${tag}Spin`);
    if (sp) into(sp, w.spin);
    if (st) into(st, w.steer);
  }
  const sw = src.getObjectByName("steeringWheel");
  if (sw) into(sw, o.turn);
  const lid = src.getObjectByName("trunkLid");
  if (lid && o.lid) into(lid, o.lid);
  else if (o.lid) for (const n of ["lid", "plateR"]) { const m = src.getObjectByName(n); if (m && !m.parent?.name.startsWith("door")) o.lid.attach(m); }
  // Everything else stands still with the body.
  for (const k of [...src.children]) g.attach(k);
  g.updateMatrixWorld(true);
  const swap: Record<string, THREE.Material> = { paint: o.body, headlight: o.head, barlight: o.head, taillight: o.tail, reverse: o.rev, glass: o.glass };
  const flag: Record<string, string> = { headlight: "headLight", barlight: "headLight", taillight: "brakeLight", reverse: "reverseLight" };
  const drop: THREE.Object3D[] = [];
  g.traverse((x) => {
    const m = x as THREE.Mesh;
    if (!m.isMesh || keep.has(m)) return;
    if (m.name.startsWith("mirrorglass")) { drop.push(m); return; }
    const name = (m.material as THREE.Material).name.replace(/\.\d+$/, "");
    m.geometry = plainGeometry(m.geometry);
    if (swap[name]) m.material = swap[name]!;
    if (flag[name]) m.userData[flag[name]!] = true;
    m.castShadow = !(m.material as THREE.MeshStandardMaterial).transparent; m.receiveShadow = true;
  });
  for (const x of drop) x.removeFromParent();
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Traffic: the same models, driven by Traffic. A model is built once per look and cloned for every vehicle that has
// it (geometry and materials shared; Traffic gives each its own brake lights and glow).

/** Taxi paint and the roof sign's material. */
export const TAXI_YELLOW = "#f6c216";
let taxiSignMat: THREE.MeshStandardMaterial | null = null;
/** The taxi's roof sign (its light is turned up at night by Traffic). */
export function taxiSignMaterial() {
  if (taxiSignMat) return taxiSignMat;
  const cv = document.createElement("canvas"); cv.width = 256; cv.height = 96;
  const x = cv.getContext("2d")!;
  x.fillStyle = "#fff6c9"; x.fillRect(0, 0, 256, 96);
  x.fillStyle = "#111"; x.font = "bold 64px Arial, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("TAXI", 128, 52);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  taxiSignMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xfff3b0, emissiveMap: tex, emissiveIntensity: 0.1, roughness: 0.6 });
  return taxiSignMat;
}
let tGlow: THREE.SpriteMaterial | null = null;
/** The one halo material of every traffic vehicle's headlights (Traffic sets its opacity by the dark). */
export const trafficHeadGlow = () => (tGlow ??= glowMaterial("white"));
const templates = new Map<string, { group: THREE.Group; size: [number, number, number]; blender: boolean }>();
/** A traffic look: a dealership model in a colour, or the taxi (the Metro in yellow with checks and a roof sign). */
export function trafficCar(specId: string, color: string, taxi: boolean): { group: THREE.Group; size: [number, number, number] } {
  const key = taxi ? "taxi" : `${specId}:${color}`;
  let t = templates.get(key);
  if (t && !t.blender && modelReady(`car_${taxi ? "metro" : specId}`)) t = undefined;
  if (!t) {
    const spec = taxi ? { ...carSpec("metro"), color: TAXI_YELLOW } : { ...carSpec(specId), color };
    const built = buildCar(spec), c = built.spec, g = built.group;
    if (taxi) {
      const check = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 }), white = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 });
      const sq = new THREE.BoxGeometry(0.1, 0.05, 0.012), y = c.belt - 0.2; // (above the wheel arches, under the handles)
      // A checker band along both sides (traffic taxis never open their doors).
      for (const s of [-1, 1]) for (let k = 0; k * 0.1 < c.L - 0.9; k++) for (const row of [0, 1]) {
        const m = new THREE.Mesh(sq, (k + row) % 2 ? check : white); m.position.set(-c.L / 2 + 0.45 + k * 0.1 + 0.05, y + row * 0.05, s * (c.W / 2 + 0.008)); g.add(m);
      }
      const sign = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.78), taxiSignMaterial()); sign.position.set((c.rf + c.rr) / 2, c.roof + 0.035 + 0.11, 0); sign.castShadow = true; g.add(sign);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.04, 0.84), check); base.position.set((c.rf + c.rr) / 2, c.roof + 0.045, 0); g.add(base);
    }
    // One mesh per material for everything that never moves on a traffic car (all but the wheels): every clone
    // shares the fused shapes, so a car is ~20 draws instead of ~100.
    bakeStatic(g, { skip: (o) => o.name === "wheelSteer" || o.name === "wheelSpin", remove: true });
    const spinGroups: THREE.Object3D[] = [], steerGroups: THREE.Object3D[] = [];
    // Each wheel's parts too: they turn as one, so tyre, rim, spokes and nuts are one mesh per material.
    g.traverse((o) => { if (o.name === "wheelSpin") spinGroups.push(o); else if (o.name === "wheelSteer") steerGroups.push(o); });
    for (const o of spinGroups) bakeStatic(o, { remove: true });
    for (const o of steerGroups) bakeStatic(o, { skip: (x) => x.name === "wheelSpin", remove: true });
    // (Traffic's lights are always on: every traffic car's halos share one material, set by Traffic.)
    g.traverse((o) => { if ((o as THREE.Sprite).isSprite && o.userData["lampGlow"]) (o as THREE.Sprite).material = trafficHeadGlow(); });
    t = { group: g, size: [c.L + 0.1, taxi ? c.roof + 0.3 : c.roof + 0.05, c.W], blender: modelReady(`car_${c.id}`) };
    templates.set(key, t);
  }
  return { group: t.group.clone(true), size: t.size };
}
/** A traffic car's size (length, height, width) without building it. */
export function trafficCarSize(specId: string, taxi: boolean): [number, number, number] {
  const c = fittedSpec(taxi ? carSpec("metro") : carSpec(specId));
  return [c.L + 0.1, taxi ? c.roof + 0.3 : c.roof + 0.05, c.W];
}
