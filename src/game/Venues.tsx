import { bodyColor } from "@/platform/account";
import { NpcOutfit } from "./Outfit";
import { PULLUP } from "./gym";
import { PantryShelf } from "./PantryModels";
import { landingOpening, stairPlan } from "./stairs";
import { useFrame } from "@react-three/fiber";
import { Baked } from "./Baked";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ExitSign } from "./Signs";
import { CharacterBody, useBodyRig } from "./CharacterBody";
import { BUILDING_ENTRANCE, GARAGE_LANES, SIDEWALK_H, type Building, type VenueKind } from "./config";
import { quality } from "./quality";
import { LAMP, lightFixture } from "./roomLight";
import { CEILING, DOOR_H, LEAF, WALL, WINDOW, toWorld } from "./restaurantRoom";
import { reachArm, POLES } from "./arms";
import { dealerShow, handOver } from "./vehicles/dealer";
import { ARM_Y, CLOSER_ARM, INTERIOR_REACH, Leaf, Panel, Plant, SKIN, Wall, WindowOpening, closerArms, makeTiles, type Hole, type Materials } from "./Restaurants";
import { ScooterModel, type ScooterLook } from "./Scooter";
import type { GameState } from "./state";
/** The apartment lobbies (room keys): the light pool's "lobby" room. */
export const LOBBY_KEYS = new Set<string>();
import { canvas, groundY, makeBlankWall, tex } from "./textures";
import { LIFT_DOOR, SHAFT, venueLayout, type Fixture, type VenueLayout } from "./venueRoom";
import { rectMinus } from "./garage";
import { DRINK_SHELF, drinkSection } from "./groceryRun";
import type { ItemKind } from "./inventory";
import { HAT_STAND_HEAD, HAT_TABLE, TIE_STAND, GLASSES_WALL, RAIL2_BARS, SOCK_TABLE, SHOE_SHELVES, SHOE_WALL_H } from "./threads";

const FH = BUILDING_ENTRANCE.floorHeight;

/** Each venue's colours, inside and out. */
/** A flat piece of a room's floor (w × d, its middle at (cx, cz) from the room's corner) with UVs as the whole floor's,
 * so its tiles line up with the pieces beside it. */
const roomPlanes = new Map<string, THREE.PlaneGeometry>();
function roomPlane(w: number, d: number, cx: number, cz: number, W: number, Dp: number) {
  const k = [w, d, cx, cz, W, Dp].map((v) => v.toFixed(3)).join();
  let g = roomPlanes.get(k);
  if (g) return g;
  g = new THREE.PlaneGeometry(w, d);
  const pos = g.attributes["position"] as THREE.BufferAttribute, uv = g.attributes["uv"] as THREE.BufferAttribute;
  // (Flat on the floor its y is the room's −z.)
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (cx + pos.getX(i)) / W, (cz - pos.getY(i)) / Dp);
  roomPlanes.set(k, g);
  return g;
}
const LOOK: Record<VenueKind, { front: string; frame: string; wall: string; trim: string; floor: [string, string]; ceiling: string; accent: string; staff: string }> = {
  grocery: { front: "#e9e1cf", frame: "#2e7d4f", wall: "#f3efe4", trim: "#2e9d5b", floor: ["#e7e2d6", "#cfc8b8"], ceiling: "#fbfaf6", accent: "#2e9d5b", staff: "#2e9d5b" },
  clothing: { front: "#2b2d33", frame: "#d6455d", wall: "#f6efe9", trim: "#cdb9ad", floor: ["#c9a27e", "#b38b66"], ceiling: "#ffffff", accent: "#d6455d", staff: "#1f1f24" },
  bikes: { front: "#4b4f57", frame: "#e07a1f", wall: "#e6e4df", trim: "#5a5f6b", floor: ["#8d9196", "#767a80"], ceiling: "#f2f2f2", accent: "#e07a1f", staff: "#e07a1f" },
  gym: { front: "#1f2128", frame: "#ffb547", wall: "#d9dbe0", trim: "#33363f", floor: ["#3a3d44", "#2f3238"], ceiling: "#e9eaee", accent: "#ffb547", staff: "#2b2d33" },
  hospital: { front: "#f4f6f8", frame: "#3a8fb7", wall: "#f4f8fa", trim: "#9fd3e0", floor: ["#e8eef1", "#d4dde2"], ceiling: "#ffffff", accent: "#d62f3a", staff: "#4fb3a9" },
  police: { front: "#d9d6cf", frame: "#1d3b8a", wall: "#e3e6ea", trim: "#1d3b8a", floor: ["#b9bec6", "#a3a9b2"], ceiling: "#f5f6f8", accent: "#1d3b8a", staff: "#1d3b8a" },
  salon: { front: "#f3e6ee", frame: "#b0478f", wall: "#f8f1f4", trim: "#d9b8c8", floor: ["#2a2a2e", "#f2f2f2"], ceiling: "#ffffff", accent: "#b0478f", staff: "#1f1f24" },
  dealer: { front: "#e9ecef", frame: "#c8102e", wall: "#f4f5f7", trim: "#5a6270", floor: ["#d9dde2", "#c3c8cf"], ceiling: "#ffffff", accent: "#c8102e", staff: "#1f2a44" },
  apartments: { front: "#c9b8a6", frame: "#3b2f4a", wall: "#efe9e1", trim: "#8a6f5a", floor: ["#d8cfc2", "#c4b9aa"], ceiling: "#fbf8f4", accent: "#6c3fc0", staff: "#3b2f4a" },
};

/** The outside wall of a venue: its colour, frames round the windows and the door, the openings cut through. */
function makeFront(kind: VenueKind, windows: [number, number][], door: [number, number] | null) {
  const look = LOOK[kind];
  const [c, g] = canvas(1024, 384);
  g.fillStyle = look.front; g.fillRect(0, 0, 1024, 384);
  // A plinth along the bottom, and a band above the windows.
  g.fillStyle = "rgba(0,0,0,0.18)"; g.fillRect(0, 352, 1024, 32);
  const top = groundY(WINDOW.y1), bottom = groundY(WINDOW.y0), doorTop = groundY(DOOR_H);
  g.fillStyle = look.frame; g.fillRect(0, top - 34, 1024, 10);
  const px = (u: number) => Math.round(u * 1024);
  for (const [u0, u1] of windows) { g.fillStyle = look.frame; g.fillRect(px(u0) - 10, top - 10, px(u1) - px(u0) + 20, bottom - top + 20); }
  if (door) { const [x0, x1] = [px(door[0]), px(door[1])]; g.fillStyle = look.frame; g.fillRect(x0 - 12, doorTop - 12, x1 - x0 + 24, 384 - doorTop + 12); g.clearRect(x0, doorTop, x1 - x0, 384 - doorTop); }
  for (const [u0, u1] of windows) g.clearRect(px(u0), top, px(u1) - px(u0), bottom - top);
  const map = tex(c); map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  return map;
}

/** A small picture on a canvas, as a material (flags, notice boards, the red cross…). */
function picture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, emissive = 0) {
  const [c, g] = canvas(w, h);
  draw(g);
  const map = tex(c);
  return new THREE.MeshStandardMaterial({ map, roughness: 0.7, ...(emissive ? { emissiveMap: map, emissive: new THREE.Color("#ffffff"), emissiveIntensity: emissive } : {}) });
}

function useVenueMaterials() {
  return useMemo(() => {
    const solid = (color: string, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    return {
      solid,
      wood: solid("#a47148", 0.6), darkWood: solid("#5b3a24", 0.6), white: solid("#f4f4f2", 0.5), grey: solid("#8e949c", 0.55, 0.2),
      bench: solid("#7c828a", 0.5, 0.35), steel: solid("#c4c9cf", 0.3, 0.75), black: solid("#1d1f24", 0.5, 0.2), rubber: solid("#25272c", 0.95),
      screen: new THREE.MeshStandardMaterial({ color: "#1c3a52", emissive: new THREE.Color("#4fc3f7"), emissiveIntensity: 0.7 }),
      // A light, faintly blue sheen (a fully metal mirror shows black without reflections to show).
      mirror: new THREE.MeshStandardMaterial({ color: "#dbe6ee", roughness: 0.12, metalness: 0.35, emissive: new THREE.Color("#9fb6c6"), emissiveIntensity: 0.25 }),
      cloth: ["#d6455d", "#3d7bff", "#2e9d5b", "#ffb547", "#8a5cd6", "#f2f3f7", "#2b2d33", "#3a8fb7"].map((c) => solid(c, 0.85)),
      curtain: new THREE.MeshStandardMaterial({ color: "#a7d3df", roughness: 0.9, side: THREE.DoubleSide }),
      crate: solid("#b98a55", 0.85), basket: solid("#d62f3a", 0.6),
      fruit: {
        apple: solid("#c8202a", 0.45), banana: solid("#f3d23b", 0.55), orange: solid("#f28a1a", 0.75), pear: solid("#b5c94a", 0.55),
        kiwi: solid("#7a5a33", 0.95), plum: solid("#5b2a5e", 0.35), grape: solid("#6b2d6b", 0.4), peach: solid("#f6a57a", 0.7),
      } as Record<string, THREE.MeshStandardMaterial>,
      products: ["#d62f3a", "#ffb547", "#3d7bff", "#2e9d5b", "#f2f3f7", "#8a5cd6", "#e07a1f"].map((c) => solid(c, 0.5)),
      flagUs: picture(128, 80, (g) => {
        for (let k = 0; k < 13; k++) { g.fillStyle = k % 2 ? "#ffffff" : "#b22234"; g.fillRect(0, k * 80 / 13, 128, 80 / 13 + 1); }
        g.fillStyle = "#3c3b6e"; g.fillRect(0, 0, 54, 43);
        g.fillStyle = "#ffffff"; for (let a = 0; a < 5; a++) for (let b = 0; b < 4; b++) g.fillRect(5 + a * 10, 5 + b * 10, 3, 3);
      }),
      flagCity: picture(128, 80, (g) => { g.fillStyle = "#1d3b8a"; g.fillRect(0, 0, 128, 80); g.fillStyle = "#ffd166"; g.beginPath(); g.arc(64, 40, 20, 0, Math.PI * 2); g.fill(); g.fillStyle = "#1d3b8a"; g.font = "800 22px Manrope, Arial"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("B", 64, 41); }),
      board: picture(256, 160, (g) => {
        g.fillStyle = "#b8865b"; g.fillRect(0, 0, 256, 160); g.strokeStyle = "#6d4a2c"; g.lineWidth = 10; g.strokeRect(0, 0, 256, 160);
        [["#ffffff", 18, 18], ["#fff3b0", 96, 26], ["#ffffff", 172, 16], ["#d7ecff", 30, 88], ["#ffffff", 118, 84], ["#ffd7d7", 186, 92]].forEach(([c, x, y]) => {
          g.fillStyle = c as string; g.fillRect(x as number, y as number, 58, 52); g.fillStyle = "#555"; for (let l = 0; l < 4; l++) g.fillRect((x as number) + 6, (y as number) + 10 + l * 9, 44, 3);
          g.fillStyle = "#d62f3a"; g.beginPath(); g.arc((x as number) + 29, (y as number) + 4, 3, 0, Math.PI * 2); g.fill();
        });
      }),
      redCross: picture(128, 128, (g) => { g.fillStyle = "#ffffff"; g.fillRect(0, 0, 128, 128); g.fillStyle = "#d62f3a"; g.fillRect(44, 14, 40, 100); g.fillRect(14, 44, 100, 40); }, 0.25),
      toolWall: picture(256, 128, (g) => {
        g.fillStyle = "#cfc6b4"; g.fillRect(0, 0, 256, 128); g.fillStyle = "#a99f8c"; for (let a = 8; a < 256; a += 14) for (let b = 8; b < 128; b += 14) g.fillRect(a, b, 3, 3);
        g.strokeStyle = "#333"; g.lineWidth = 6;
        [[30, 30, 30, 95], [62, 28, 62, 80], [96, 30, 120, 98], [150, 30, 150, 100], [190, 40, 230, 40], [200, 70, 236, 100]].forEach(([a, b, c, d]) => { g.beginPath(); g.moveTo(a!, b!); g.lineTo(c!, d!); g.stroke(); });
        g.fillStyle = "#e07a1f"; g.fillRect(56, 76, 12, 20); g.fillStyle = "#d62f3a"; g.fillRect(144, 92, 12, 18);
      }),
      tire: solid("#18191c", 0.9),
      hat: solid("#16244f", 0.6), hatBand: solid("#0b1124", 0.5), badge: solid("#d9b44a", 0.3, 0.85),
      lamp: new THREE.MeshStandardMaterial({ color: "#fffaf0", emissive: new THREE.Color("#fff6e0"), emissiveIntensity: 1.3 }),
    };
  }, []);
}
type VMats = ReturnType<typeof useVenueMaterials>;

const box = (args: [number, number, number]) => <boxGeometry args={args} />;

/** A small sign's lettering (white on the hospital's red), drawn once per text. */
const signs = new Map<string, THREE.CanvasTexture>();
function signTexture(text: string) {
  let t = signs.get(text);
  if (t) return t;
  const c = document.createElement("canvas"); c.width = 256; c.height = 72;
  const g = c.getContext("2d")!; g.fillStyle = "#d62f3a"; g.fillRect(0, 0, 256, 72);
  g.fillStyle = "#ffffff"; g.font = "800 34px Manrope, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, 128, 38);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; signs.set(text, t);
  return t;
}
/** Shear Bliss's sign over its desk: the name in white script-like lettering with a pair of scissors, on pink. */
let salonSign: THREE.CanvasTexture | null = null;
function salonSignTexture() {
  if (salonSign) return salonSign;
  const c = document.createElement("canvas"); c.width = 1024; c.height = 266;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 1024, 0); grad.addColorStop(0, "#8f3673"); grad.addColorStop(1, "#c25aa2");
  g.fillStyle = grad; g.fillRect(0, 0, 1024, 266);
  // Scissors: two rings and two crossing blades.
  g.strokeStyle = "#ffffff"; g.lineWidth = 12; g.lineCap = "round";
  g.beginPath(); g.arc(120, 95, 30, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(120, 175, 30, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(148, 108); g.lineTo(260, 160); g.moveTo(148, 162); g.lineTo(260, 110); g.stroke();
  g.fillStyle = "#ffffff"; g.font = "italic 800 120px Georgia, 'Times New Roman', serif"; g.textAlign = "left"; g.textBaseline = "middle";
  g.fillText("\u2060Shear Bliss", 300, 142);
  salonSign = new THREE.CanvasTexture(c); salonSign.colorSpace = THREE.SRGBColorSpace; salonSign.anisotropy = 4;
  return salonSign;
}
/** A style poster: a face in profile-ish front view with a men's or women's cut, on a soft colour. */
const posters = new Map<boolean, THREE.CanvasTexture>();
function hairPosterTexture(men: boolean) {
  let t = posters.get(men);
  if (t) return t;
  const c = document.createElement("canvas"); c.width = 256; c.height = 320;
  const g = c.getContext("2d")!;
  g.fillStyle = men ? "#cfe0ea" : "#f3d6e4"; g.fillRect(0, 0, 256, 320);
  g.fillStyle = men ? "#a9c4d4" : "#e7b5cd"; g.beginPath(); g.arc(128, 150, 110, 0, Math.PI * 2); g.fill();
  // Neck and shoulders, then the face.
  g.fillStyle = "#e0b08f"; g.fillRect(108, 190, 40, 50);
  g.fillStyle = men ? "#2b3a55" : "#7a2f5e"; g.beginPath(); g.ellipse(128, 320, 110, 85, 0, Math.PI, 0); g.fill();
  if (!men) { g.fillStyle = "#3a2418"; g.beginPath(); g.ellipse(128, 175, 78, 120, 0, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = "#e9bd9b"; g.beginPath(); g.ellipse(128, 145, 48, 60, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = men ? "#1e1612" : "#3a2418";
  g.beginPath();
  if (men) { g.ellipse(128, 105, 54, 34, 0, Math.PI, 0); g.moveTo(74, 108); g.quadraticCurveTo(128, 50, 186, 96); g.lineTo(182, 112); g.quadraticCurveTo(140, 92, 76, 118); }
  else { g.ellipse(128, 108, 56, 42, 0, Math.PI, 0); g.moveTo(72, 110); g.quadraticCurveTo(110, 120, 150, 88); g.quadraticCurveTo(170, 104, 184, 112); }
  g.fill();
  g.fillStyle = "#2b2d33"; g.beginPath(); g.arc(110, 145, 4, 0, Math.PI * 2); g.arc(146, 145, 4, 0, Math.PI * 2); g.fill();
  g.strokeStyle = "#a85a4a"; g.lineWidth = 4; g.beginPath(); g.arc(128, 168, 14, 0.2 * Math.PI, 0.8 * Math.PI); g.stroke();
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; posters.set(men, t);
  return t;
}
/** The hospital's mural: a big heart with a heartbeat line across it, fruit, a runner, a water drop, a moon to sleep
 * by, and "Take care of yourself" (drawn once). */
let mural: THREE.CanvasTexture | null = null;
function muralTexture() {
  if (mural) return mural;
  const c = document.createElement("canvas"); c.width = 1024; c.height = 452;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 1024, 452); bg.addColorStop(0, "#d9f1f2"); bg.addColorStop(1, "#bfe3f0");
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 452);
  g.fillStyle = "#e9f7f3"; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(80 + i * 180, 420, 120, 0, Math.PI * 2); g.fill(); }
  // The heart.
  g.save(); g.translate(512, 205); g.scale(1.25, 1.25); g.fillStyle = "#e0485a";
  g.beginPath(); g.moveTo(0, 70); g.bezierCurveTo(-120, -10, -80, -110, 0, -55); g.bezierCurveTo(80, -110, 120, -10, 0, 70); g.fill(); g.restore();
  // The heartbeat across it.
  g.strokeStyle = "#ffffff"; g.lineWidth = 9; g.lineJoin = "round"; g.beginPath();
  g.moveTo(300, 200); g.lineTo(440, 200); g.lineTo(470, 150); g.lineTo(505, 265); g.lineTo(540, 120); g.lineTo(570, 220); g.lineTo(600, 200); g.lineTo(724, 200); g.stroke();
  // An apple, a water drop, a runner, a moon.
  const apple = (x: number, y: number) => { g.fillStyle = "#4caf50"; g.beginPath(); g.arc(x, y, 42, 0, Math.PI * 2); g.fill(); g.fillStyle = "#6b4226"; g.fillRect(x - 3, y - 58, 6, 20); g.fillStyle = "#7cc96f"; g.beginPath(); g.ellipse(x + 16, y - 50, 16, 8, -0.5, 0, Math.PI * 2); g.fill(); };
  apple(140, 150);
  g.fillStyle = "#3aa0e0"; g.beginPath(); g.moveTo(140, 255); g.bezierCurveTo(105, 310, 110, 345, 140, 345); g.bezierCurveTo(170, 345, 175, 310, 140, 255); g.fill();
  g.strokeStyle = "#2f6f8f"; g.lineWidth = 12; g.lineCap = "round";
  const run = [[884, 112], [870, 170], [840, 220], [900, 225]] as const;
  g.fillStyle = "#2f6f8f"; g.beginPath(); g.arc(890, 90, 20, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.moveTo(run[0][0], run[0][1]); g.lineTo(run[1][0], run[1][1]); g.lineTo(run[2][0], run[2][1]); g.moveTo(run[1][0], run[1][1]); g.lineTo(run[3][0], run[3][1]); g.lineTo(915, 262); g.moveTo(884, 125); g.lineTo(850, 150); g.moveTo(884, 125); g.lineTo(925, 140); g.stroke();
  g.fillStyle = "#f2c94c"; g.beginPath(); g.arc(880, 320, 38, 0, Math.PI * 2); g.fill(); g.fillStyle = "#bfe3f0"; g.beginPath(); g.arc(898, 308, 34, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#1f4e66"; g.font = "700 54px Manrope, Arial, sans-serif"; g.textAlign = "center"; g.fillText("Take care of yourself", 512, 410);
  mural = new THREE.CanvasTexture(c); mural.colorSpace = THREE.SRGBColorSpace; mural.anisotropy = 4;
  return mural;
}

/** One fixture, drawn by its type, in its own frame (front toward +z). */
function FixtureModel({ f, m, kind }: { f: Fixture; m: VMats; kind: VenueKind }) {
  const { w, d } = f, look = LOOK[kind];
  switch (f.type) {
    case "desk": {
      const front = kind === "police" ? m.solid("#2c3e66", 0.6) : kind === "hospital" ? m.white : kind === "gym" ? m.black : m.wood;
      return <group>
        <mesh position={[0, 0.52, 0]} material={front} castShadow receiveShadow>{box([w, 1.04, d])}</mesh>
        <mesh position={[0, 1.06, 0]} material={kind === "police" ? m.grey : m.darkWood} castShadow>{box([w + 0.06, 0.05, d + 0.06])}</mesh>
        <mesh position={[0, 0.6, d / 2 + 0.005]} material={m.solid(look.accent, 0.5)}>{box([w, 0.12, 0.01])}</mesh>
        {/* The computer, facing the staff side. */}
        <group position={[-w * 0.18, 1.085, -0.08]} rotation-y={Math.PI}>
          <mesh position={[0, 0.03, 0]} material={m.black}>{box([0.2, 0.02, 0.16])}</mesh>
          <mesh position={[0, 0.14, 0]} material={m.black}>{box([0.04, 0.22, 0.04])}</mesh>
          <mesh position={[0, 0.33, 0.02]} material={m.black}>{box([0.52, 0.32, 0.03])}</mesh>
          <mesh position={[0, 0.33, 0.036]} material={m.screen}><planeGeometry args={[0.48, 0.28]} /></mesh>
          <mesh position={[0, 0.012, 0.3]} material={m.grey}>{box([0.42, 0.02, 0.14])}</mesh>
        </group>
        {kind !== "police" && <mesh position={[w * 0.28, 1.12, 0]} material={m.black}>{box([0.36, 0.1, 0.3])}</mesh>}
      </group>;
    }
    case "chairOffice": return <group>
      <mesh position={[0, 0.47, 0]} material={m.black}>{box([0.48, 0.07, 0.46])}</mesh>
      <mesh position={[0, 0.82, -0.21]} material={m.black}>{box([0.46, 0.55, 0.06])}</mesh>
      <mesh position={[0, 0.24, 0]} material={m.steel}><cylinderGeometry args={[0.03, 0.03, 0.42, 8]} /></mesh>
      {[0, 1, 2, 3, 4].map((k) => <mesh key={k} position={[Math.sin(k * 1.256) * 0.2, 0.04, Math.cos(k * 1.256) * 0.2]} rotation-y={k * 1.256} material={m.black}>{box([0.04, 0.04, 0.4])}</mesh>)}
    </group>;
    case "bench": return <group>
      {/* A long grey waiting bench: slatted seat and back on steel legs. */}
      {[-0.12, 0, 0.12].map((z) => <mesh key={z} position={[0, 0.45, z + 0.02]} material={m.bench} castShadow receiveShadow>{box([w, 0.04, 0.1])}</mesh>)}
      {[0.62, 0.78].map((y) => <mesh key={y} position={[0, y, -0.2]} material={m.bench} castShadow>{box([w, 0.1, 0.035])}</mesh>)}
      {[-w / 2 + 0.15, 0, w / 2 - 0.15].map((x) => <group key={x} position={[x, 0, 0]}>
        <mesh position={[0, 0.22, 0.12]} material={m.steel}>{box([0.05, 0.44, 0.05])}</mesh>
        <mesh position={[0, 0.45, -0.2]} material={m.steel}>{box([0.05, 0.9, 0.05])}</mesh>
        <mesh position={[0, 0.43, -0.04]} material={m.steel}>{box([0.05, 0.04, 0.34])}</mesh>
      </group>)}
    </group>;
    case "waitChair": return <group>
      <mesh position={[0, 0.45, 0]} material={m.solid("#3a8fb7", 0.5)} castShadow>{box([0.46, 0.05, 0.44])}</mesh>
      <mesh position={[0, 0.75, -0.2]} material={m.solid("#3a8fb7", 0.5)} castShadow>{box([0.46, 0.5, 0.05])}</mesh>
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <mesh key={`${a}${b}`} position={[a * 0.19, 0.22, b * 0.18]} material={m.steel}>{box([0.03, 0.44, 0.03])}</mesh>))}
    </group>;
    case "flag": return <group>
      <mesh position={[0, 1.15, 0]} material={m.badge}><cylinderGeometry args={[0.02, 0.02, 2.3, 8]} /></mesh>
      <mesh position={[0, 2.33, 0]} material={m.badge}><sphereGeometry args={[0.04, 8, 6]} /></mesh>
      <mesh position={[0, 0.03, 0]} material={m.black}><cylinderGeometry args={[0.16, 0.18, 0.06, 12]} /></mesh>
      <mesh position={[0.36, 1.95, 0]} material={f.tag === "us" ? m.flagUs : m.flagCity}>{box([0.7, 0.44, 0.01])}</mesh>
    </group>;
    case "board": return <mesh position={[0, 1.7, 0.03]} material={m.board}>{box([w, w * 0.62, 0.04])}</mesh>;
    case "redCross": return <mesh position={[0, 2.9, 0.03]} material={m.redCross}>{box([w, w, 0.04])}</mesh>;
    case "bed": return <group>
      <mesh position={[0, 0.35, 0]} material={m.steel}>{box([w, 0.1, d])}</mesh>
      <mesh position={[0, 0.5, 0]} material={m.white} castShadow>{box([w - 0.08, 0.2, d - 0.08])}</mesh>
      <mesh position={[0, 0.65, -d / 2 + 0.3]} material={m.white}>{box([w - 0.3, 0.12, 0.35])}</mesh>
      <mesh position={[0, 0.62, 0.25]} material={m.curtain}>{box([w - 0.06, 0.04, d * 0.6])}</mesh>
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <mesh key={`${a}${b}`} position={[a * (w / 2 - 0.05), 0.15, b * (d / 2 - 0.05)]} material={m.steel}>{box([0.04, 0.3, 0.04])}</mesh>))}
      <mesh position={[0, 0.8, -d / 2 + 0.03]} material={m.steel}>{box([w, 0.6, 0.04])}</mesh>
    </group>;
    case "curtain": return <group>
      <mesh position={[0, 2.5, 0]} material={m.steel}>{box([w, 0.03, 0.03])}</mesh>
      {Array.from({ length: 8 }, (_, k) => <mesh key={k} position={[-w / 2 + (k + 0.5) * w / 8, 1.45, Math.sin(k * 1.7) * 0.05]} rotation-y={k % 2 ? 0.25 : -0.25} material={m.curtain}><planeGeometry args={[w / 7.2, 2.0]} /></mesh>)}
    </group>;
    case "treadmill": return <Treadmill w={w} d={d} m={m} />;
    case "weightBench": return <group>
      <mesh position={[0, 0.45, 0]} material={m.black} castShadow>{box([0.32, 0.1, d])}</mesh>
      {[-d / 2 + 0.1, d / 2 - 0.1].map((z) => <mesh key={z} position={[0, 0.22, z]} material={m.steel}>{box([0.28, 0.44, 0.05])}</mesh>)}
      {[-1, 1].map((s) => <group key={s} position={[s * 0.3, 0, -d / 2 + 0.2]}>
        <mesh position={[0, 0.65, 0]} material={m.steel}>{box([0.05, 1.3, 0.05])}</mesh>
        {/* (The rack's hooks the bar rests on; the bar itself is drawn by GymGear, in the rack or in the hands.) */}
        <mesh position={[0, 1.12, 0.04]} material={m.steel}>{box([0.05, 0.03, 0.08])}</mesh>
        <mesh position={[0, 0.02, 0]} material={m.steel}>{box([0.12, 0.04, 0.4])}</mesh>
      </group>)}
    </group>;
    case "pullupBar": return <group>
      {/* Two posts on wide feet, braced to the wall behind, with the bar across the top. */}
      {[-1, 1].map((s) => <group key={s} position={[s * (w / 2 - 0.04), 0, 0]}>
        <mesh position={[0, 1.22, 0]} material={m.black} castShadow>{box([0.07, 2.44, 0.07])}</mesh>
        <mesh position={[0, 0.025, 0]} material={m.black}>{box([0.1, 0.05, d])}</mesh>
        <mesh position={[0, 2.38, -d / 4]} material={m.black}>{box([0.06, 0.06, d / 2])}</mesh>
      </group>)}
      <mesh position={[0, PULLUP.barY, 0]} rotation-z={Math.PI / 2} material={m.steel} castShadow><cylinderGeometry args={[0.017, 0.017, w - 0.02, 12]} /></mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * PULLUP.grip, PULLUP.barY, 0]} rotation-z={Math.PI / 2} material={m.rubber}><cylinderGeometry args={[0.022, 0.022, 0.16, 12]} /></mesh>)}
    </group>;
    case "dumbbells": return <group>
      {/* Two flat shelves between steel ends; the dumbbells on them are drawn by Gym (some are taken off). */}
      {[0.3, 0.65].map((y) => <mesh key={y} position={[0, y, 0]} material={m.black}>{box([w - 0.08, 0.04, d - 0.1])}</mesh>)}
      {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 - 0.02), 0.4, 0]} material={m.steel}>{box([0.04, 0.8, d - 0.1])}</mesh>)}
    </group>;
    case "mirror": return <group>
      <mesh position={[0, 1.4, 0.02]} material={m.steel}>{box([w + 0.08, 2.08, 0.03])}</mesh>
      <mesh position={[0, 1.4, 0.04]} material={m.mirror}><planeGeometry args={[w, 2]} /></mesh>
    </group>;
    case "mats": return <mesh position={[0, 0.008, 0]} rotation-x={-Math.PI / 2} material={m.rubber} receiveShadow><planeGeometry args={[w, d]} /></mesh>;
    case "rack": return <group>
      {[-1, 1].map((s) => <mesh key={s} position={[s * w / 2, 0.75, 0]} material={m.steel}>{box([0.04, 1.5, 0.04])}</mesh>)}
      {[-1, 1].map((s) => <mesh key={s} position={[s * w / 2, 0.02, 0]} material={m.steel}>{box([0.06, 0.04, d])}</mesh>)}
      <mesh position={[0, 1.48, 0]} rotation-z={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.015, 0.015, w, 8]} /></mesh>
      {Array.from({ length: 7 }, (_, k) => <group key={k} position={[-w / 2 + 0.2 + k * (w - 0.4) / 6, 1.48, 0]}>
        <mesh position={[0, -0.04, 0]} material={m.steel}>{box([0.02, 0.08, 0.02])}</mesh>
        <mesh position={[0, -0.38, 0]} rotation-y={Math.PI / 2} material={m.cloth[(((k + Math.round(f.x * 3)) % m.cloth.length) + m.cloth.length) % m.cloth.length]!} castShadow>{box([0.42, 0.6, 0.06])}</mesh>
      </group>)}
    </group>;
    case "shelfClothes": return <group>
      <mesh position={[0, 1.0, -d / 2 + 0.02]} material={m.wood}>{box([w, 2.0, 0.04])}</mesh>
      {[0.25, 0.75, 1.25, 1.75].map((y) => <mesh key={y} position={[0, y, 0]} material={m.wood}>{box([w, 0.04, d])}</mesh>)}
      {[0.25, 0.75, 1.25].flatMap((y, r) => Array.from({ length: 6 }, (_, k) => <mesh key={`${y}${k}`} position={[-w / 2 + 0.25 + k * (w - 0.5) / 5, y + 0.1, 0.02]} material={m.cloth[(k + r * 2) % m.cloth.length]!}>{box([0.36, 0.16, 0.32])}</mesh>))}
    </group>;
    case "fittingRoom": return <group>
      <mesh position={[0, 1.05, -d / 2]} material={m.white}>{box([w, 2.1, 0.04])}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * w / 2, 1.05, 0]} material={m.white}>{box([0.04, 2.1, d])}</mesh>)}
      <mesh position={[0, 2.12, d / 2]} material={m.steel}>{box([w, 0.03, 0.03])}</mesh>
      {Array.from({ length: 5 }, (_, k) => <mesh key={k} position={[-w / 2 + (k + 0.5) * w / 5, 1.1, d / 2 + Math.sin(k * 2.1) * 0.04]} rotation-y={k % 2 ? 0.3 : -0.3} material={m.cloth[0]!}><planeGeometry args={[w / 4.6, 1.95]} /></mesh>)}
    </group>;
    case "bikeDisplay": return <BikeDisplay paint={f.tag ?? "#27877b"} m={m} />;
    case "toolWall": return <mesh position={[0, 1.6, 0.03]} material={m.toolWall}>{box([w, w * 0.5, 0.03])}</mesh>;
    case "tireRack": return <group>
      {[-1, 1].map((s) => <mesh key={s} position={[s * w / 2, 0.55, 0]} material={m.steel}>{box([0.04, 1.1, d])}</mesh>)}
      <mesh position={[0, 0.9, 0]} rotation-z={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.015, 0.015, w, 8]} /></mesh>
      {[-0.55, -0.18, 0.18, 0.55].map((x) => <mesh key={x} position={[x, 0.66, 0]} rotation-y={Math.PI / 2} material={m.tire}><torusGeometry args={[0.24, 0.06, 10, 22]} /></mesh>)}
    </group>;
    case "workbench": return <group>
      <mesh position={[0, 0.9, 0]} material={m.darkWood} castShadow>{box([w, 0.06, d])}</mesh>
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <mesh key={`${a}${b}`} position={[a * (w / 2 - 0.06), 0.44, b * (d / 2 - 0.06)]} material={m.steel}>{box([0.05, 0.88, 0.05])}</mesh>))}
      <mesh position={[-w / 2 + 0.3, 1.0, 0.1]} material={m.solid("#3a5a8a", 0.4, 0.5)}>{box([0.2, 0.14, 0.16])}</mesh>
      <mesh position={[w / 2 - 0.45, 1.05, 0]} material={m.solid("#d62f3a", 0.5, 0.3)}>{box([0.5, 0.24, 0.26])}</mesh>
    </group>;
    case "shelf": if (f.tag === "bottles") return <DrinkShelf f={f} m={m} />;
    if (f.tag === "pantry" || f.tag === "kitchenware") return <PantryShelf tag={f.tag} w={w} d={d} frame={m.white} />;
    return <group>
      <mesh position={[0, 0.9, 0]} material={m.white}>{box([w, 1.8, 0.04])}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * w / 2, 0.9, 0]} material={m.white}>{box([0.04, 1.8, d])}</mesh>)}
      {[0.12, 0.55, 1.0, 1.45].map((y, r) => <group key={y}>
        <mesh position={[0, y, 0]} material={m.white}>{box([w, 0.03, d])}</mesh>
        {[-1, 1].map((side) => Array.from({ length: Math.floor(w / 0.22) }, (_, k) => {
          const mat = m.products[(k * 3 + r + (side > 0 ? 1 : 4)) % m.products.length]!, x = -w / 2 + 0.14 + k * 0.22, z = side * d / 4;
          return f.tag === "jars" ? <mesh key={`${side}${k}`} position={[x, y + 0.07, z]} material={mat}><cylinderGeometry args={[0.05, 0.05, 0.12, 10]} /></mesh>
            : f.tag === "bottles" ? <group key={`${side}${k}`} position={[x, y, z]}><mesh position-y={0.12} material={mat}><cylinderGeometry args={[0.045, 0.045, 0.22, 10]} /></mesh><mesh position-y={0.27} material={mat}><cylinderGeometry args={[0.015, 0.03, 0.08, 8]} /></mesh></group>
            : <mesh key={`${side}${k}`} position={[x, y + 0.13, z]} material={mat}>{box([0.17, 0.24, 0.08])}</mesh>;
        }))}
      </group>)}
    </group>;
    case "crate": return <Crate f={f} m={m} />;
    case "shaft": {
      // The elevator's shaft: solid walls all round; the front's doorway (LIFT_DOOR wide) lined by a steel frame
      // that overlaps the walls; the doors are drawn by Apartments. Its floor runs right through the doorway.
      const half = LIFT_DOOR / 2, side = w / 2 - half, wall = m.solid("#cfc6bb", 0.8);
      return <group>
        <mesh position={[0, CEILING / 2, -d / 2 + 0.06]} material={wall}>{box([w, CEILING, 0.12])}</mesh>
        {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 - 0.06), CEILING / 2, 0]} material={wall}>{box([0.12, CEILING, d])}</mesh>)}
        {[-1, 1].map((s) => <mesh key={s} position={[s * (half + side / 2), CEILING / 2, d / 2 - 0.06]} material={wall}>{box([side, CEILING, 0.12])}</mesh>)}
        {/* (The wall over the door meets the side walls without overlapping; the frame's posts stop under its header.) */}
        <mesh position={[0, (CEILING + 2.3) / 2, d / 2 - 0.06]} material={wall}>{box([LIFT_DOOR, CEILING - 2.3, 0.12])}</mesh>
        {[-1, 1].map((s) => <mesh key={s} position={[s * (half + 0.04), 1.14, d / 2 - 0.06]} material={m.steel}>{box([0.1, 2.28, 0.18])}</mesh>)}
        <mesh position={[0, 2.33, d / 2 - 0.06]} material={m.steel}>{box([LIFT_DOOR + 0.18, 0.1, 0.18])}</mesh>
        <mesh position={[0, 0.006, d / 2 - 0.06]} material={m.steel}>{box([LIFT_DOOR, 0.012, 0.16])}</mesh>
        <mesh position={[0, 2.55, d / 2 + 0.01]} material={m.black}>{box([0.42, 0.18, 0.03])}</mesh>
        <mesh position={[0, 2.55, d / 2 + 0.027]} material={m.screen}><planeGeometry args={[0.36, 0.13]} /></mesh>
        {/* (Its call button is drawn by Apartments, lit while the car's been called.) */}
      </group>;
    }
    case "sofa": { const [c1, c2] = f.tag === "teal" ? ["#2f7f86", "#3b9aa1"] : ["#5a4a6e", "#6d5a85"]; return <group>
      <mesh position={[0, 0.22, 0.05]} material={m.solid(c1, 0.85)} castShadow>{box([w, 0.28, d - 0.1])}</mesh>
      <mesh position={[0, 0.42, 0.08]} material={m.solid(c2, 0.9)}>{box([w - 0.3, 0.14, d - 0.25])}</mesh>
      <mesh position={[0, 0.62, -d / 2 + 0.12]} material={m.solid(c1, 0.85)} castShadow>{box([w, 0.6, 0.22])}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 - 0.1), 0.45, 0.02]} material={m.solid(c1, 0.85)}>{box([0.2, 0.36, d - 0.1])}</mesh>)}
      {[-0.5, 0.5].map((x) => <mesh key={x} position={[x, 0.62, -d / 2 + 0.3]} rotation-x={-0.3} material={m.solid("#e0c36a", 0.9)}>{box([0.4, 0.36, 0.1])}</mesh>)}
    </group>; }
    case "armchair": return <group>
      <mesh position={[0, 0.22, 0.03]} material={m.solid("#8a6f5a", 0.85)} castShadow>{box([w, 0.3, d - 0.06])}</mesh>
      <mesh position={[0, 0.42, 0.06]} material={m.solid("#a3876f", 0.9)}>{box([w - 0.25, 0.12, d - 0.25])}</mesh>
      <mesh position={[0, 0.66, -d / 2 + 0.1]} material={m.solid("#8a6f5a", 0.85)}>{box([w, 0.62, 0.18])}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 - 0.08), 0.46, 0.02]} material={m.solid("#8a6f5a", 0.85)}>{box([0.16, 0.34, d - 0.1])}</mesh>)}
    </group>;
    case "coffeeTable": return <group>
      <mesh position={[0, 0.42, 0]} material={m.darkWood} castShadow>{box([w, 0.05, d])}</mesh>
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <mesh key={`${a}${b}`} position={[a * (w / 2 - 0.05), 0.2, b * (d / 2 - 0.05)]} material={m.darkWood}>{box([0.05, 0.4, 0.05])}</mesh>))}
      <mesh position={[0.1, 0.46, -0.2]} material={m.cloth[3]!}>{box([0.22, 0.03, 0.3])}</mesh>
      <mesh position={[-0.05, 0.5, 0.25]} material={m.white}><cylinderGeometry args={[0.05, 0.04, 0.1, 12]} /></mesh>
    </group>;
    case "rug": return <mesh position={[0, 0.01, 0]} rotation-x={-Math.PI / 2} material={m.solid(f.tag ?? "#7a3f4f", 0.95)} receiveShadow><planeGeometry args={[w, d]} /></mesh>;
    case "mailboxes": return <group position={[0, 1.2, 0.08]}>
      <mesh material={m.solid("#8f8a80", 0.4, 0.6)}>{box([w, 0.9, 0.16])}</mesh>
      {Array.from({ length: 15 }, (_, k) => <mesh key={k} position={[-w / 2 + 0.18 + (k % 5) * (w - 0.36) / 4, 0.28 - Math.floor(k / 5) * 0.28, 0.085]} material={m.solid("#b9b3a8", 0.35, 0.7)}>{box([0.24, 0.2, 0.01])}</mesh>)}
    </group>;
    case "mural": return <group position={[0, 1.95, 0.03]}>
      <mesh material={m.white}>{box([w + 0.08, 1.58, 0.03])}</mesh>
      <mesh position-z={0.02}><planeGeometry args={[w, 1.5]} /><meshStandardMaterial map={muralTexture()} roughness={0.85} /></mesh>
    </group>;
    case "cooler": return <group>
      <mesh position={[0, 0.5, 0]} material={m.white} castShadow>{box([w, 1.0, d])}</mesh>
      <mesh position={[0, 1.02, 0]} material={m.grey}>{box([w * 0.9, 0.04, d * 0.9])}</mesh>
      <mesh position={[0, 1.27, 0]}><cylinderGeometry args={[0.13, 0.13, 0.46, 16]} /><meshStandardMaterial color="#7fc4ec" transparent opacity={0.6} roughness={0.1} /></mesh>
      <mesh position={[0, 0.75, d / 2 + 0.02]} material={m.solid("#2b6fd6", 0.4)}>{box([0.05, 0.05, 0.05])}</mesh>
      <mesh position={[0.07, 0.75, d / 2 + 0.02]} material={m.solid("#d62f3a", 0.4)}>{box([0.05, 0.05, 0.05])}</mesh>
    </group>;
    case "salonStation": return <group>
      {/* A styling station on the wall: a white counter with a drawer front, a tall mirror in a black frame over it,
          a few bottles, a hair dryer and a lamp strip along the mirror's top. */}
      <mesh position={[0, 0.82, 0]} material={m.white} castShadow>{box([w, 0.06, d])}</mesh>
      <mesh position={[0, 0.5, -d / 2 + 0.1]} material={m.solid("#2b2d33", 0.5)}>{box([w - 0.1, 0.6, 0.2])}</mesh>
      <mesh position={[0, 1.55, -d / 2 + 0.02]} material={m.black}>{box([0.95, 1.25, 0.03])}</mesh>
      <mesh position={[0, 1.55, -d / 2 + 0.04]} material={m.mirror}><planeGeometry args={[0.85, 1.15]} /></mesh>
      <mesh position={[0, 2.22, -d / 2 + 0.06]} material={m.solid("#fff6e0", 0.3)}>{box([0.95, 0.05, 0.05])}</mesh>
      {[-0.42, -0.34, 0.38].map((x, k) => <mesh key={x} position={[x, 0.92, 0.05]} material={m.solid(["#b0478f", "#3a8fb7", "#f2c94c"][k]!, 0.3)} castShadow><cylinderGeometry args={[0.028, 0.028, 0.14 + k * 0.03, 12]} /></mesh>)}
      <mesh position={[0.15, 0.88, 0.08]} rotation-z={Math.PI / 2} material={m.black}><cylinderGeometry args={[0.035, 0.03, 0.18, 12]} /></mesh>
      {/* A pendant lamp hanging over the chair in front: a cord from the ceiling and a brass dome with a glowing bulb. */}
      <mesh position={[0, (CEILING + 2.75) / 2, 0.9]} material={m.black}><cylinderGeometry args={[0.006, 0.006, CEILING - 2.75, 6]} /></mesh>
      <mesh position={[0, 2.68, 0.9]} material={m.solid("#c9a24a", 0.35, 0.7)}><cylinderGeometry args={[0.05, 0.2, 0.16, 20, 1, true]} /></mesh>
      <mesh position={[0, 2.62, 0.9]} material={m.lamp}><sphereGeometry args={[0.055, 12, 8]} /></mesh>
    </group>;
    case "salonChair": return <group>
      {/* A barber's chair: a round chrome foot, a pump column, a deep padded seat with arm rests, a tall back with a
          head rest, and a footrest bar in front. */}
      <mesh position={[0, 0.02, 0]} material={m.steel}><cylinderGeometry args={[0.28, 0.3, 0.04, 24]} /></mesh>
      <mesh position={[0, 0.2, 0]} material={m.steel}><cylinderGeometry args={[0.05, 0.06, 0.34, 14]} /></mesh>
      <mesh position={[0, 0.42, 0]} material={m.solid("#1f1f24", 0.45)} castShadow>{box([0.56, 0.12, 0.52])}</mesh>
      <mesh position={[0, 0.85, -0.24]} rotation-x={-0.12} material={m.solid("#1f1f24", 0.45)} castShadow>{box([0.52, 0.8, 0.1])}</mesh>
      <mesh position={[0, 1.33, -0.29]} material={m.solid("#1f1f24", 0.45)}>{box([0.26, 0.14, 0.08])}</mesh>
      {[-1, 1].map((s) => <group key={s}>
        <mesh position={[s * 0.3, 0.62, 0.02]} material={m.solid("#1f1f24", 0.45)}>{box([0.08, 0.06, 0.46])}</mesh>
        <mesh position={[s * 0.3, 0.53, 0.2]} material={m.steel}>{box([0.03, 0.14, 0.03])}</mesh>
      </group>)}
      <mesh position={[0, 0.16, 0.34]} rotation-z={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.018, 0.018, 0.4, 10]} /></mesh>
    </group>;
    case "washBasin": return <group>
      {/* A wash point: a cabinet with a deep black basin and a tap, a reclining chair in front of it. */}
      <mesh position={[0, 0.42, -0.2]} material={m.white} castShadow>{box([w, 0.84, 0.35])}</mesh>
      <mesh position={[0, 0.9, -0.18]} material={m.black}><cylinderGeometry args={[0.24, 0.17, 0.14, 20]} /></mesh>
      <mesh position={[0, 1.05, -0.33]} material={m.steel}><cylinderGeometry args={[0.015, 0.015, 0.16, 8]} /></mesh>
      <mesh position={[0, 0.45, 0.15]} material={m.solid("#1f1f24", 0.45)} castShadow>{box([0.55, 0.1, 0.5])}</mesh>
      <mesh position={[0, 0.72, -0.05]} rotation-x={0.5} material={m.solid("#1f1f24", 0.45)}>{box([0.52, 0.55, 0.08])}</mesh>
      <mesh position={[0, 0.2, 0.15]} material={m.steel}>{box([0.3, 0.4, 0.3])}</mesh>
    </group>;
    case "salonCart": return <group>
      {/* A rolling tool trolley: three black trays on chrome posts, on castors, with combs, brushes and clippers. */}
      {[0.22, 0.52, 0.82].map((y) => <mesh key={y} position={[0, y, 0]} material={m.black} castShadow>{box([w, 0.03, d])}</mesh>)}
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <group key={`${a}${b}`} position={[a * (w / 2 - 0.02), 0, b * (d / 2 - 0.02)]}>
        <mesh position={[0, 0.48, 0]} material={m.steel}><cylinderGeometry args={[0.01, 0.01, 0.8, 6]} /></mesh>
        <mesh position={[0, 0.035, 0]} rotation-z={Math.PI / 2} material={m.black}><cylinderGeometry args={[0.03, 0.03, 0.025, 10]} /></mesh>
      </group>))}
      <mesh position={[-0.06, 0.85, 0.05]} material={m.solid("#b0478f", 0.4)}>{box([0.18, 0.025, 0.04])}</mesh>
      <mesh position={[0.08, 0.86, -0.06]} rotation-y={0.4} material={m.solid("#2b2d33", 0.5)}>{box([0.05, 0.04, 0.14])}</mesh>
      <mesh position={[0.06, 0.88, 0.08]} rotation-x={Math.PI / 2} material={m.solid("#8a5a3a", 0.6)}><cylinderGeometry args={[0.03, 0.03, 0.2, 10]} /></mesh>
      {[-0.08, 0.0, 0.08].map((x, k) => <mesh key={x} position={[x, 0.6, 0]} material={m.solid(["#f2c94c", "#3a8fb7", "#f2f3f7"][k]!, 0.35)}><cylinderGeometry args={[0.025, 0.025, 0.13, 10]} /></mesh>)}
    </group>;
    case "hoodDryer": return <group>
      {/* A hood dryer: a padded chair with a tall stand behind it holding a big white dome over the seat. */}
      <mesh position={[0, 0.22, 0.05]} material={m.steel}>{box([0.5, 0.04, 0.5])}</mesh>
      {[-1, 1].flatMap((a) => [-1, 1].map((b) => <mesh key={`${a}${b}`} position={[a * 0.22, 0.11, 0.05 + b * 0.2]} material={m.steel}>{box([0.03, 0.22, 0.03])}</mesh>))}
      <mesh position={[0, 0.34, 0.06]} material={m.solid("#b0478f", 0.6)} castShadow>{box([0.58, 0.16, 0.52])}</mesh>
      <mesh position={[0, 0.72, -0.22]} rotation-x={-0.1} material={m.solid("#b0478f", 0.6)} castShadow>{box([0.58, 0.66, 0.12])}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.3, 0.52, 0.04]} material={m.solid("#8f3673", 0.6)}>{box([0.07, 0.06, 0.46])}</mesh>)}
      <mesh position={[0, 0.75, -0.34]} material={m.steel}><cylinderGeometry args={[0.025, 0.025, 1.5, 10]} /></mesh>
      <mesh position={[0, 1.42, -0.2]} rotation-x={0.6} material={m.steel}>{box([0.04, 0.04, 0.32])}</mesh>
      <mesh position={[0, 1.38, 0.0]} rotation-x={0.45} material={m.white} castShadow><sphereGeometry args={[0.24, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      <mesh position={[0, 1.38, 0.0]} rotation-x={0.45} material={m.solid("#d8d8dc", 0.4)}><cylinderGeometry args={[0.245, 0.245, 0.05, 24, 1, true]} /></mesh>
    </group>;
    case "productShelf": return <group>
      {/* A white shelving unit of hair products: four shelves of bottles and tubs in the salon's colours. */}
      {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 - 0.02), 0.9, 0]} material={m.white}>{box([0.04, 1.8, d])}</mesh>)}
      <mesh position={[0, 0.9, -d / 2 + 0.01]} material={m.solid("#efe4ea", 0.8)}>{box([w - 0.08, 1.8, 0.02])}</mesh>
      {[0.08, 0.5, 0.92, 1.34, 1.76].map((y) => <mesh key={y} position={[0, y, 0.01]} material={m.white} castShadow>{box([w - 0.08, 0.03, d - 0.02])}</mesh>)}
      {[0.5, 0.92, 1.34].flatMap((y, r) => Array.from({ length: 8 }, (_, k) => {
        const x = -w / 2 + 0.16 + k * (w - 0.32) / 7, tall = 0.1 + ((k * 7 + r * 3) % 5) * 0.03, col = ["#b0478f", "#f2f3f7", "#2b2d33", "#f2c94c", "#3a8fb7", "#d9b8c8"][(k + r * 2) % 6]!;
        return <mesh key={`${r}${k}`} position={[x, y + 0.015 + tall / 2, 0.03]} material={m.solid(col, 0.35)}><cylinderGeometry args={[k % 3 === 0 ? 0.045 : 0.03, k % 3 === 0 ? 0.045 : 0.032, tall, 12]} /></mesh>;
      }))}
    </group>;
    case "plant": return <group>
      {/* A tall leafy plant in a white pot. */}
      <mesh position={[0, 0.22, 0]} material={m.white} castShadow><cylinderGeometry args={[0.2, 0.15, 0.44, 18]} /></mesh>
      <mesh position={[0, 0.43, 0]} material={m.solid("#4a3526", 0.95)}><cylinderGeometry args={[0.18, 0.18, 0.02, 18]} /></mesh>
      <mesh position={[0, 0.75, 0]} material={m.solid("#5a4030", 0.9)}><cylinderGeometry args={[0.02, 0.025, 0.65, 6]} /></mesh>
      {Array.from({ length: 9 }, (_, k) => { const a = k * 2.4, y = 0.75 + (k % 3) * 0.22, r = 0.16 + (k % 2) * 0.05;
        return <mesh key={k} position={[Math.cos(a) * r, y, Math.sin(a) * r]} rotation={[Math.sin(a) * 0.7, -a, Math.cos(a) * 0.7]} material={m.solid(k % 2 ? "#2e7d4a" : "#3d9a5a", 0.7)} castShadow><sphereGeometry args={[0.16, 10, 6]} /></mesh>; })}
    </group>;
    case "salonSign": return <group position={[0, 2.55, 0.03]}>
      <mesh material={m.solid("#2b2d33", 0.5)}>{box([w + 0.1, 0.62, 0.04])}</mesh>
      <mesh position-z={0.022}><planeGeometry args={[w, 0.52]} /><meshBasicMaterial map={salonSignTexture()} toneMapped={false} /></mesh>
    </group>;
    case "hairPoster": return <group position={[0, 2.55, 0.03]}>
      <mesh material={m.solid("#c9a24a", 0.4, 0.6)}>{box([w + 0.06, w * 1.25 + 0.06, 0.03])}</mesh>
      <mesh position-z={0.017}><planeGeometry args={[w, w * 1.25]} /><meshStandardMaterial map={hairPosterTexture(f.tag === "m")} roughness={0.6} /></mesh>
    </group>;
    case "coatRack": return <group>
      {/* A coat stand: a round base, a tall pole and hooks at the top, a coat and a bag hanging from them. */}
      <mesh position={[0, 0.02, 0]} material={m.darkWood}><cylinderGeometry args={[0.2, 0.22, 0.04, 18]} /></mesh>
      <mesh position={[0, 0.9, 0]} material={m.darkWood}><cylinderGeometry args={[0.022, 0.026, 1.76, 10]} /></mesh>
      <mesh position={[0, 1.8, 0]} material={m.darkWood}><sphereGeometry args={[0.04, 10, 8]} /></mesh>
      {[0, 1, 2, 3].map((k) => <mesh key={k} position={[Math.cos(k * Math.PI / 2) * 0.08, 1.68, Math.sin(k * Math.PI / 2) * 0.08]} rotation={[Math.sin(k * Math.PI / 2) * 0.8, 0, -Math.cos(k * Math.PI / 2) * 0.8]} material={m.darkWood}><cylinderGeometry args={[0.01, 0.01, 0.18, 6]} /></mesh>)}
      <mesh position={[0.13, 1.3, 0]} material={m.solid("#6d6446", 0.9)} castShadow>{box([0.08, 0.7, 0.36])}</mesh>
      <mesh position={[-0.12, 1.42, 0]} material={m.solid("#b0478f", 0.6)}>{box([0.06, 0.26, 0.22])}</mesh>
    </group>;
    case "sideTable": return <group>
      {/* A round side table with a pile of magazines and a little vase. */}
      <mesh position={[0, 0.55, 0]} material={m.white} castShadow><cylinderGeometry args={[w / 2, w / 2, 0.03, 24]} /></mesh>
      <mesh position={[0, 0.27, 0]} material={m.solid("#c9a24a", 0.35, 0.7)}><cylinderGeometry args={[0.025, 0.025, 0.54, 8]} /></mesh>
      <mesh position={[0, 0.015, 0]} material={m.solid("#c9a24a", 0.35, 0.7)}><cylinderGeometry args={[0.16, 0.17, 0.03, 18]} /></mesh>
      {[0, 1, 2].map((k) => <mesh key={k} position={[-0.05 + k * 0.01, 0.575 + k * 0.012, 0.03]} rotation-y={k * 0.35} material={m.cloth[[0, 3, 4][k]!]!}>{box([0.2, 0.01, 0.27])}</mesh>)}
      <mesh position={[0.13, 0.63, -0.1]} material={m.solid("#3a8fb7", 0.2)}><cylinderGeometry args={[0.035, 0.03, 0.13, 12]} /></mesh>
    </group>;
    case "nailTable": return <group>
      {/* A manicure table: a white top on a cabinet, a lamp and polish bottles, a padded stool either side. */}
      <mesh position={[0, 0.74, 0]} material={m.white} castShadow>{box([0.62, 0.04, d])}</mesh>
      <mesh position={[0, 0.36, 0]} material={m.solid("#d9b8c8", 0.7)}>{box([0.5, 0.72, d - 0.1])}</mesh>
      {[-0.12, -0.06, 0, 0.06].map((x, k) => <mesh key={x} position={[x, 0.79, 0.15]} material={m.solid(["#d62f3a", "#b0478f", "#f2c94c", "#3a8fb7"][k]!, 0.25)}><cylinderGeometry args={[0.018, 0.02, 0.06, 10]} /></mesh>)}
      <mesh position={[0.18, 0.95, -0.15]} material={m.black}><cylinderGeometry args={[0.01, 0.01, 0.38, 6]} /></mesh>
      <mesh position={[0.18, 1.12, -0.06]} rotation-x={0.8} material={m.white}><coneGeometry args={[0.07, 0.1, 14, 1, true]} /></mesh>
      <mesh position={[-0.1, 0.77, -0.12]} material={m.solid("#f2f3f7", 0.9)}>{box([0.22, 0.02, 0.16])}</mesh>
      {[-1, 1].map((s) => <group key={s} position={[s * (w / 2 - 0.22), 0, 0]}>
        <mesh position={[0, 0.25, 0]} material={m.steel}><cylinderGeometry args={[0.03, 0.03, 0.42, 10]} /></mesh>
        <mesh position={[0, 0.02, 0]} material={m.steel}><cylinderGeometry args={[0.18, 0.2, 0.03, 18]} /></mesh>
        <mesh position={[0, 0.5, 0]} material={m.solid("#b0478f", 0.6)} castShadow><cylinderGeometry args={[0.2, 0.2, 0.12, 20]} /></mesh>
      </group>)}
    </group>;
    case "roundRug": return <mesh position={[0, 0.01, 0]} rotation-x={-Math.PI / 2} material={m.solid("#e9c6d6", 0.95)} receiveShadow><circleGeometry args={[w / 2, 40]} /></mesh>;
    case "chandelier": return <group position={[0, CEILING, 0]}>
      {/* A brass ring of glowing bulbs hanging from the ceiling, with crystal drops. */}
      <mesh position={[0, -0.35, 0]} material={m.solid("#c9a24a", 0.35, 0.7)}><cylinderGeometry args={[0.008, 0.008, 0.7, 6]} /></mesh>
      <mesh position={[0, -0.72, 0]} rotation-x={Math.PI / 2} material={m.solid("#c9a24a", 0.35, 0.7)}><torusGeometry args={[w / 2, 0.02, 8, 36]} /></mesh>
      {Array.from({ length: 8 }, (_, k) => { const a = (k / 8) * Math.PI * 2; return <group key={k} position={[Math.cos(a) * w / 2, -0.72, Math.sin(a) * w / 2]}>
        <mesh position={[0, 0.07, 0]} material={m.lamp}><sphereGeometry args={[0.045, 10, 8]} /></mesh>
        <mesh position={[0, -0.1, 0]} material={m.solid("#e8f4ff", 0.05, 0.2)}><octahedronGeometry args={[0.035, 0]} /></mesh>
      </group>; })}
      {[0.6, 0.85].map((y, k) => <mesh key={y} position={[0, -y - 0.1, 0]} rotation-x={Math.PI / 2} material={m.solid("#c9a24a", 0.35, 0.7)}><torusGeometry args={[w / 2 * (0.55 - k * 0.2), 0.012, 6, 28]} /></mesh>)}
    </group>;
    case "cabinet": return <group>
      <mesh position={[0, 0.9, 0]} material={m.white} castShadow>{box([w, 1.8, d])}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * w / 4, 1.2, d / 2 + 0.005]}><planeGeometry args={[w / 2 - 0.06, 1.0]} /><meshStandardMaterial color="#b9d7e6" transparent opacity={0.55} roughness={0.1} /></mesh>)}
      <mesh position={[0, 1.2, d / 2 + 0.012]} material={m.solid("#d62f3a", 0.4)}>{box([0.16, 0.04, 0.005])}</mesh>
      <mesh position={[0, 1.2, d / 2 + 0.013]} material={m.solid("#d62f3a", 0.4)}>{box([0.04, 0.16, 0.005])}</mesh>
    </group>;
    case "painting": return <group position={[0, 2.3, 0.03]}>
      <mesh material={m.darkWood}>{box([w + 0.1, 1.1, 0.04])}</mesh>
      <mesh position-z={0.025} material={m.board}><planeGeometry args={[w - 0.1, 0.95]} /></mesh>
    </group>;
    case "baskets": return <group>
      {[0, 1, 2, 3, 4, 5].map((k) => <group key={k} position={[0, k * 0.07, 0]}>
        <mesh position={[0, 0.06, 0]} material={m.basket}>{box([0.46, 0.04, 0.32])}</mesh>
        {[-1, 1].map((s) => <mesh key={s} position={[s * 0.22, 0.14, 0]} material={m.basket}>{box([0.02, 0.16, 0.32])}</mesh>)}
        {[-1, 1].map((s) => <mesh key={s} position={[0, 0.14, s * 0.15]} material={m.basket}>{box([0.46, 0.16, 0.02])}</mesh>)}
      </group>)}
    </group>;
    // ---- Threads ----
    case "wallRail": return <group>
      {/* A chrome bar on brackets along the wall (the garments are drawn by Threads). */}
      <mesh position={[0, 1.72, 0]} rotation-z={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.014, 0.014, w, 10]} /></mesh>
      {Array.from({ length: Math.max(2, Math.round(w / 1.6) + 1) }, (_, k) => k).map((k, _i, a) => <mesh key={k} position={[-w / 2 + (k * w) / (a.length - 1), 1.72, -d / 4]} material={m.steel}>{box([0.025, 0.025, d / 2])}</mesh>)}
      <mesh position={[0, 2.35, -d / 2 + 0.03]} material={m.solid("#d6455d", 0.6)}>{box([w, 0.12, 0.02])}</mesh>
    </group>;
    case "rail2": return <group>
      {/* Two bars on a chrome frame with a base, garments hung across each. */}
      {[-RAIL2_BARS, RAIL2_BARS].map((x) => <mesh key={x} position={[x, 1.5, 0]} rotation-x={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.013, 0.013, d - 0.1, 10]} /></mesh>)}
      {[-1, 1].map((sz) => <group key={sz} position={[0, 0, sz * (d / 2 - 0.06)]}>
        <mesh position={[0, 0.76, 0]} material={m.steel}>{box([0.03, 1.5, 0.03])}</mesh>
        <mesh position={[0, 1.5, 0]} material={m.steel}>{box([RAIL2_BARS * 2 + 0.04, 0.025, 0.025])}</mesh>
        <mesh position={[0, 0.02, 0]} material={m.steel}>{box([0.7, 0.03, 0.05])}</mesh>
      </group>)}
    </group>;
    case "fitRoom": return <group>
      {/* Two side panels and the back with a full-length mirror; the curtain's rod at the front (the curtain is
          drawn by Threads). */}
      {[-1, 1].map((sx) => <mesh key={sx} position={[sx * (w / 2 - 0.02), 1.1, 0]} material={m.white}>{box([0.04, 2.2, d])}</mesh>)}
      <mesh position={[0, 1.15, -d / 2 + 0.03]} material={m.steel}>{box([0.62, 1.82, 0.02])}</mesh>
      <mesh position={[0, 1.15, -d / 2 + 0.041]} material={m.mirror}><planeGeometry args={[0.56, 1.76]} /></mesh>
      <mesh position={[0, 2.2, d / 2 - 0.02]} rotation-z={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.012, 0.012, w - 0.04, 8]} /></mesh>
      <mesh position={[w / 2 - 0.2, 0.45, -d / 2 + 0.2]} material={m.wood}>{box([0.3, 0.04, 0.3])}</mesh>
      <mesh position={[-w / 2 + 0.06, 1.7, -0.3]} material={m.steel}>{box([0.05, 0.02, 0.1])}</mesh>
    </group>;
    case "shoeWall": return <group>
      <mesh position={[0, SHOE_WALL_H / 2, -d / 2 + 0.02]} material={m.wood}>{box([w, SHOE_WALL_H, 0.04])}</mesh>
      {SHOE_SHELVES.map((y) => <mesh key={y} position={[0, y - 0.0125, 0]} material={m.white}>{box([w, 0.025, d - 0.04])}</mesh>)}
      {[-1, 1].map((sx) => <mesh key={sx} position={[sx * (w / 2 - 0.015), SHOE_WALL_H / 2, 0]} material={m.wood}>{box([0.03, SHOE_WALL_H, d])}</mesh>)}
    </group>;
    case "pegboard": return <group>
      <mesh position={[0, 1.25, 0]} material={m.solid("#efe7d8", 0.9)}>{box([w, 1.3, 0.03])}</mesh>
      {Array.from({ length: 10 }, (_, k) => <mesh key={k} position={[-w / 2 + 0.15 + (k % 5) * 0.25, 1.62 - Math.floor(k / 5) * 0.45, 0.06]} rotation-x={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.005, 0.005, 0.12, 6]} /></mesh>)}
    </group>;
    case "sockTable": return <group>
      <mesh position={[0, SOCK_TABLE.top - 0.03, 0]} material={m.wood} castShadow receiveShadow>{box([w, 0.06, d])}</mesh>
      <mesh position={[0, (SOCK_TABLE.top - 0.06) / 2, 0]} material={m.solid("#3a2d22", 0.8)}>{box([w - 0.16, SOCK_TABLE.top - 0.06, d - 0.16])}</mesh>
      <mesh position={[0, SOCK_TABLE.top + 0.09, d / 2 - 0.03]} material={m.solid("#d6455d", 0.5)}>{box([0.5, 0.16, 0.02])}</mesh>
    </group>;
    case "hatTable": return <group>
      <mesh position={[0, HAT_TABLE.top - 0.03, 0]} material={m.wood} castShadow>{box([w, 0.06, d])}</mesh>
      <mesh position={[0, (HAT_TABLE.top - 0.06) / 2, 0]} material={m.solid("#3a2d22", 0.8)}>{box([w - 0.16, HAT_TABLE.top - 0.06, d - 0.16])}</mesh>
    </group>;
    case "hatStand": return <group position={[0, HAT_TABLE.top, 0]}>
      {/* A mannequin head standing on the table: a round foot, the neck and the head. */}
      <mesh position={[0, 0.012, 0]} material={m.solid("#2b2b2e", 0.5)}><cylinderGeometry args={[0.09, 0.1, 0.024, 20]} /></mesh>
      <mesh position={[0, 0.11, 0]} material={m.solid("#ece6dc", 0.6)}><cylinderGeometry args={[0.048, 0.062, 0.18, 16]} /></mesh>
      <mesh position={[0, HAT_STAND_HEAD - HAT_TABLE.top - 0.02, 0]} scale={[0.92, 1.12, 1]} material={m.solid("#ece6dc", 0.6)} castShadow><sphereGeometry args={[0.13, 20, 14]} /></mesh>
    </group>;
    case "cartLane": return <group>
      {/* The bay the carts stand in: a painted floor and two low guide rails. */}
      <mesh position={[0, 0.006, 0]} rotation-x={-Math.PI / 2} material={m.solid("#c7c2b8", 0.95)}><planeGeometry args={[w, d]} /></mesh>
      {[-w / 2, 0, w / 2].map((x) => <mesh key={x} position={[x, 0.3, 0]} material={m.steel}>{box([0.03, 0.03, d])}</mesh>)}
    </group>;
    case "thrCounter": return <ThreadsCounter w={w} d={d} m={m} />;
    case "counterSide": return <group>
      <mesh position={[0, 0.46, 0]} material={m.solid("#f3efe8", 0.7)} castShadow receiveShadow>{box([w, 0.88, d])}</mesh>
      <mesh position={[0, 0.9, 0]} material={m.solid("#6b4630", 0.45)} castShadow>{box([w + 0.04, 0.04, d])}</mesh>
    </group>;
    case "glassesWall": return <group>
      {/* A white wall unit with glass shelves and a mirror strip; GLASSES on a red band at the top. */}
      <mesh position={[0, 1.1, -d / 2 + 0.02]} material={m.solid("#f3f0ea", 0.6)} receiveShadow>{box([w, 2.2, 0.04])}</mesh>
      {[-1, 1].map((sx) => <mesh key={sx} position={[sx * (w / 2 - 0.02), 1.1, 0]} material={m.solid("#e6e1d8", 0.6)} castShadow>{box([0.04, 2.2, d])}</mesh>)}
      {GLASSES_WALL.shelves.map((y) => <mesh key={y} position={[0, y, 0.02]} material={m.solid("#dfeef0", 0.1)}>{box([w - 0.08, 0.015, d - 0.04])}</mesh>)}
      <mesh position={[0, 0.42, 0]} material={m.solid("#f3f0ea", 0.6)} castShadow receiveShadow>{box([w, 0.84, d])}</mesh>
      <mesh position={[0, 2.05, -d / 2 + 0.05]} material={m.solid("#d6455d", 0.5)}>{box([w - 0.4, 0.22, 0.02])}</mesh>
    </group>;
    case "tieStand": return <group>
      {/* Two posts on round feet and the bar the ties hang from; a small card on top. */}
      {[-1, 1].map((sx) => <group key={sx} position={[sx * (w / 2 - 0.05), 0, 0]}>
        <mesh position={[0, 0.012, 0]} material={m.black}><cylinderGeometry args={[0.16, 0.16, 0.024, 20]} /></mesh>
        <mesh position={[0, TIE_STAND.bar / 2, 0]} material={m.steel}><cylinderGeometry args={[0.016, 0.016, TIE_STAND.bar, 10]} /></mesh>
      </group>)}
      <mesh position={[0, TIE_STAND.bar, 0.05]} rotation-z={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.012, 0.012, w - 0.1, 10]} /></mesh>
      <mesh position={[0, TIE_STAND.bar + 0.14, 0]} material={m.solid("#d6455d", 0.5)}>{box([0.5, 0.16, 0.02])}</mesh>
    </group>;
    case "checkout": return <group>
      {/* The checkout counter: a belt toward the register at the end deeper in the store (the customer's left). */}
      <mesh position={[0, 0.45, 0]} material={m.solid(look.accent, 0.5)} castShadow receiveShadow>{box([w, 0.9, d])}</mesh>
      <mesh position={[0, 0.92, 0]} material={m.steel}>{box([w + 0.04, 0.04, d + 0.04])}</mesh>
      <mesh position={[0.25, 0.945, 0.05]} material={m.rubber}>{box([w * 0.6, 0.01, d * 0.6])}</mesh>
      <group position={[-w / 2 + 0.35, 0.94, -0.12]} rotation-y={Math.PI}>
        <mesh position-y={0.06} material={m.black}>{box([0.42, 0.12, 0.36])}</mesh>
        <mesh position={[0, 0.2, -0.08]} rotation-x={-0.35} material={m.black}>{box([0.34, 0.24, 0.04])}</mesh>
        <mesh position={[0, 0.2, -0.057]} rotation-x={-0.35} material={m.screen}><planeGeometry args={[0.3, 0.2]} /></mesh>
      </group>
      <mesh position={[-w / 2 + 0.35, 0.95, 0.22]} material={m.black}>{box([0.24, 0.02, 0.2])}</mesh>
    </group>;
  }
}

/** Threads' counter (customers on its −z side, the clerk on +z with their back to the window): a white body with a
 * walnut top and a red band with the store's name on the customers' side, a kick plate, a register screen on a stand
 * and a card reader at the customers' end, a stack of folded red bags and a roll of tissue at the clerk's end, a small
 * hanger tray, and a shelf under the top on the clerk's side. */
function ThreadsCounter({ w, d, m }: { w: number; d: number; m: VMats }) {
  const top = 0.92, sign = useMemo(() => {
    const c = document.createElement("canvas"); c.width = 512; c.height = 64; const g = c.getContext("2d")!;
    g.fillStyle = "#d6455d"; g.fillRect(0, 0, 512, 64); g.fillStyle = "#fff7f0"; g.font = "bold 40px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("T H R E A D S", 256, 34);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  }, []);
  const white = m.solid("#f3efe8", 0.7), wood = m.solid("#6b4630", 0.45), red = m.solid("#d6455d", 0.55), dark = m.solid("#2a2a2e", 0.5);
  return <group>
    {/* Body, kick plate, walnut top with a lip. */}
    <mesh position={[0, (top - 0.04) / 2 + 0.06, 0]} material={white} castShadow receiveShadow>{box([w, top - 0.1, d - 0.04])}</mesh>
    <mesh position={[0, 0.03, 0.02]} material={dark}>{box([w - 0.06, 0.06, d - 0.1])}</mesh>
    <mesh position={[0, top - 0.02, 0]} material={wood} castShadow receiveShadow>{box([w + 0.06, 0.04, d + 0.04])}</mesh>
    {/* The red band with the name, on the customers' face. */}
    <mesh position={[0, 0.62, -d / 2 + 0.005]} material={red}>{box([w - 0.04, 0.16, 0.012])}</mesh>
    <mesh position={[0, 0.62, -d / 2 - 0.002]} rotation-y={Math.PI} material={sign}><planeGeometry args={[Math.min(1.6, w - 0.3), 0.12]} /></mesh>
    {/* Under the top on the clerk's side: an open shelf with folded bags. */}
    <mesh position={[0, 0.45, d / 2 - 0.005]} material={dark}>{box([w - 0.1, 0.5, 0.01])}</mesh>
    <mesh position={[0, 0.5, d / 2 - 0.14]} material={wood}>{box([w - 0.14, 0.02, 0.24])}</mesh>
    {[-0.8, -0.5, 0.4, 0.75].map((x) => <mesh key={x} position={[x, 0.53, d / 2 - 0.14]} material={red}>{box([0.22, 0.04, 0.18])}</mesh>)}
    {/* The register: a screen on a stand facing the clerk, a small one facing the customer, and a card reader. */}
    <group position={[-w / 2 + 0.42, top, 0.06]}>
      <mesh position={[0, 0.02, 0]} material={dark}>{box([0.2, 0.04, 0.16])}</mesh>
      <mesh position={[0, 0.14, 0]} material={m.steel}><cylinderGeometry args={[0.015, 0.015, 0.22, 8]} /></mesh>
      <group position={[0, 0.27, 0.02]} rotation-x={-0.25}>
        <mesh material={dark}>{box([0.34, 0.24, 0.025])}</mesh>
        <mesh position={[0, 0, 0.014]} material={m.screen}><planeGeometry args={[0.3, 0.2]} /></mesh>
      </group>
      <group position={[0, 0.2, -0.06]} rotation-y={Math.PI} rotation-x={0.3}>
        <mesh material={dark}>{box([0.16, 0.11, 0.02])}</mesh>
        <mesh position={[0, 0, 0.011]} material={m.screen}><planeGeometry args={[0.14, 0.09]} /></mesh>
      </group>
    </group>
    <group position={[-w / 2 + 0.72, top, -d / 2 + 0.12]} rotation-x={-0.35}>
      <mesh position={[0, 0.05, 0]} material={dark}>{box([0.08, 0.12, 0.03])}</mesh>
      <mesh position={[0, 0.07, -0.016]} material={m.screen}><planeGeometry args={[0.06, 0.035]} /></mesh>
    </group>
    {/* A roll of white tissue paper and a tray of spare hangers by the bags. */}
    <mesh position={[w / 2 - 0.2, top + 0.05, -0.05]} rotation-z={Math.PI / 2} material={white}><cylinderGeometry args={[0.05, 0.05, 0.3, 16]} /></mesh>
    <mesh position={[w / 2 - 0.2, top + 0.015, 0.17]} material={m.black}>{box([0.3, 0.03, 0.16])}</mesh>
    {[0, 1, 2].map((k) => <mesh key={k} position={[w / 2 - 0.2, top + 0.035 + k * 0.006, 0.17]} rotation-x={-Math.PI / 2} material={m.black}><torusGeometry args={[0.1, 0.004, 4, 16, Math.PI]} /></mesh>)}
  </group>;
}

/** A wooden crate of one fruit, heaped high (three layers, one instanced mesh). */
function Crate({ f, m }: { f: Fixture; m: VMats }) {
  const fruit = m.fruit[f.tag ?? "apple"]!, banana = f.tag === "banana", grape = f.tag === "grape";
  const heap = useMemo(() => {
    const out: [number, number, number][] = [];
    const layer = (nx: number, nz: number, y: number) => {
      const sx = (f.w - 0.12) / nx, sz = (f.d - 0.12) / nz;
      for (let a = 0; a < nx; a++) for (let b = 0; b < nz; b++) out.push([-(f.w - 0.12) / 2 + (a + 0.5) * sx + ((b % 2) - 0.5) * 0.02, y, -(f.d - 0.12) / 2 + (b + 0.5) * sz]);
    };
    layer(7, 5, 0); layer(6, 4, 0.07); layer(4, 3, 0.13); layer(2, 2, 0.18);
    return out;
  }, [f.w, f.d]);
  const inst = useMemo(() => {
    const geo = banana ? new THREE.TorusGeometry(0.06, 0.016, 6, 10, Math.PI * 0.7) : new THREE.SphereGeometry(0.05, 10, 8);
    const im = new THREE.InstancedMesh(geo, fruit, heap.length), o = new THREE.Object3D();
    heap.forEach(([x, y, z], i) => {
      o.position.set(x, 0.42 + y, z);
      if (banana) o.rotation.set(Math.PI / 2, 0, i); else o.rotation.set(0, i, 0);
      const s = grape ? 0.55 : 1;
      if (f.tag === "kiwi") o.scale.set(0.95, 0.75, 0.75); else if (f.tag === "plum") o.scale.setScalar(0.8); else o.scale.setScalar(s);
      o.updateMatrix(); im.setMatrixAt(i, o.matrix);
    });
    im.castShadow = true;
    return im;
  }, [heap, fruit, banana, grape, f.tag]);
  useEffect(() => () => { inst.geometry.dispose(); inst.dispose(); }, [inst]);
  return <group rotation-x={-0.12}>
    <mesh position={[0, 0.35, 0]} material={m.crate} castShadow>{box([f.w, 0.04, f.d])}</mesh>
    {[-1, 1].map((s) => <mesh key={s} position={[s * f.w / 2, 0.45, 0]} material={m.crate}>{box([0.03, 0.22, f.d])}</mesh>)}
    {[-1, 1].map((s) => <mesh key={s} position={[0, 0.45, s * f.d / 2]} material={m.crate}>{box([f.w, 0.22, 0.03])}</mesh>)}
    {[-1, 1].flatMap((a) => [-1, 1].map((b) => <mesh key={`${a}${b}`} position={[a * (f.w / 2 - 0.03), 0.17, b * (f.d / 2 - 0.03)]} material={m.crate}>{box([0.05, 0.34, 0.05])}</mesh>))}
    <primitive object={inst} />
  </group>;
}

/**
 * The drinks shelf: a section for each drink (water, the juices, the sodas, the energy drink), four shelves of them
 * a row deep, drawn as the real things (bottles with their juice and label, cans in their colours). Instanced.
 */
const DRINK_LOOK: Record<string, { can: boolean; body: string; band: string; cap: string; liquid?: string }> = {
  water: { can: false, body: "#bfe3ff", band: "#ffffff", cap: "#1f5fbf", liquid: "#6fb6ff" },
  orangeJuice: { can: false, body: "#ff9a1f", band: "#ffd166", cap: "#f07f12" },
  appleJuice: { can: false, body: "#e8b53c", band: "#8ac34a", cap: "#3f8f2f" },
  cola: { can: true, body: "#c81d25", band: "#f6f6f4", cap: "#c9cdd2" },
  lemonSoda: { can: true, body: "#f2e14b", band: "#3fa34d", cap: "#c9cdd2" },
  energy: { can: true, body: "#16181d", band: "#7dff3a", cap: "#c9cdd2" },
};
function DrinkShelf({ f, m }: { f: Fixture; m: VMats }) {
  const { w, d } = f, levels = [0.12, 0.55, 1.0, 1.45];
  const meshes = useMemo(() => {
    const out: THREE.InstancedMesh[] = [], o = new THREE.Object3D(), sec = w / DRINK_SHELF.length;
    DRINK_SHELF.forEach((kind: ItemKind, k) => {
      const look = DRINK_LOOK[kind]!, per = Math.max(3, Math.floor((sec - 0.06) / (look.can ? 0.085 : 0.09)));
      const spots: [number, number, number][] = [];
      levels.forEach((y) => [-1, 1].forEach((row) => { for (let i = 0; i < per; i++) spots.push([drinkSection(w, k) - sec / 2 + 0.06 + (i + 0.5) * (sec - 0.12) / per, y + 0.015, row * d / 4]); }));
      const mat = (c: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: look.can ? 0.3 : 0.2, metalness: look.can ? 0.5 : 0, ...extra });
      // A can: body, band, top; a bottle: clear body (the drink inside), label, neck, cap.
      const parts: [THREE.BufferGeometry, THREE.Material, number][] = look.can
        ? [[new THREE.CylinderGeometry(0.033, 0.033, 0.12, 12), mat(look.body), 0.06], [new THREE.CylinderGeometry(0.0336, 0.0336, 0.03, 12, 1, true), mat(look.band), 0.06], [new THREE.CylinderGeometry(0.027, 0.033, 0.012, 12), mat(look.cap, { metalness: 0.85 }), 0.126]]
        : [[new THREE.CylinderGeometry(0.031, 0.031, 0.17, 12), mat(look.liquid ?? look.body, { transparent: !!look.liquid, opacity: look.liquid ? 0.7 : 1 }), 0.085], [new THREE.CylinderGeometry(0.0325, 0.0325, 0.07, 12, 1, true), mat(look.band), 0.08], [new THREE.CylinderGeometry(0.013, 0.031, 0.04, 10), mat(look.liquid ? "#cfe9ff" : look.body, { transparent: true, opacity: 0.8 }), 0.19], [new THREE.CylinderGeometry(0.015, 0.015, 0.02, 8), mat(look.cap), 0.22]];
      for (const [geo, material, y] of parts) {
        const im = new THREE.InstancedMesh(geo, material, spots.length);
        spots.forEach(([x, sy, z], i) => { o.position.set(x, sy + y, z); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
        out.push(im);
      }
    });
    return out;
  }, [w, d]);
  useEffect(() => () => meshes.forEach((im) => { im.geometry.dispose(); (im.material as THREE.Material).dispose(); im.dispose(); }), [meshes]);
  return <group>
    <mesh position={[0, 0.9, -d / 2 + 0.02]} material={m.white}>{box([w, 1.8, 0.04])}</mesh>
    {[-1, 1].map((s) => <mesh key={s} position={[s * w / 2, 0.9, 0]} material={m.white}>{box([0.04, 1.8, d])}</mesh>)}
    {/* One divider in the middle: the bottles on one side, the cans on the other. */}
    <mesh position={[0, 0.9, 0]} material={m.white}>{box([0.04, 1.8, d])}</mesh>
    {/* A price strip along each shelf's edge. */}
    {levels.map((y) => <group key={y}>
      <mesh position={[0, y, 0]} material={m.white}>{box([w, 0.03, d])}</mesh>
      <mesh position={[0, y - 0.005, d / 2]} material={m.products[0]!}>{box([w, 0.035, 0.01])}</mesh>
    </group>)}
    {meshes.map((im, i) => <primitive key={i} object={im} />)}
  </group>;
}

/** A bike on show on a low platform (the shop's own scooters, in their paints). */
/**
 * A treadmill (its runner faces −z): the deck and belt with foot rails, the motor hood at the front, two uprights
 * rising from the hood and leaning back over the deck to the console, whose screen lies in its top (tilted to the
 * runner), and short handrails reaching back from it.
 */
function Treadmill({ w, d, m }: { w: number; d: number; m: VMats }) {
  const front = -d / 2, deck0 = front + 0.32, len = d / 2 - deck0;
  const post = (x: number) => {
    const a = new THREE.Vector3(x, 0.26, front + 0.17), b = new THREE.Vector3(x, 1.2, front + 0.4);
    const dir = b.clone().sub(a), L = dir.length();
    return <mesh key={x} position={a.clone().add(b).multiplyScalar(0.5).toArray()} rotation-x={Math.atan2(dir.z, dir.y)} material={m.steel} castShadow><cylinderGeometry args={[0.022, 0.026, L, 10]} /></mesh>;
  };
  return <group>
    <mesh position={[0, 0.08, deck0 + len / 2]} material={m.black} castShadow receiveShadow>{box([w, 0.16, len])}</mesh>
    <mesh position={[0, 0.185, deck0 + len / 2]} material={m.rubber} receiveShadow>{box([w - 0.16, 0.05, len - 0.04])}</mesh>
    {[-1, 1].map((s) => <mesh key={s} position={[s * (w / 2 - 0.04), 0.168, deck0 + len / 2]} material={m.grey}>{box([0.08, 0.016, len])}</mesh>)}
    <mesh position={[0, 0.15, front + 0.16]} material={m.black} castShadow>{box([w, 0.3, 0.32])}</mesh>
    <mesh position={[0, 0.302, front + 0.16]} material={m.grey}>{box([w - 0.06, 0.004, 0.28])}</mesh>
    {[-1, 1].map((s) => post(s * (w / 2 - 0.05)))}
    <group position={[0, 1.24, front + 0.42]} rotation-x={0.6}>
      <mesh material={m.black} castShadow>{box([w + 0.04, 0.06, 0.34])}</mesh>
      {/* (The screen lies flat in the console's top, facing up and back at the runner.) */}
      <mesh position={[0, 0.031, 0.01]} rotation-x={-Math.PI / 2} material={m.screen}><planeGeometry args={[0.34, 0.2]} /></mesh>
    </group>
    {[-1, 1].map((s) => <group key={s}>
      {/* (Starting inside the upright, where it passes this height.) */}
      <mesh position={[s * (w / 2 - 0.05), 1.0, front + 0.58]} material={m.steel}>{box([0.034, 0.034, 0.46])}</mesh>
      <mesh position={[s * (w / 2 - 0.05), 1.0, front + 0.825]} material={m.rubber}>{box([0.042, 0.042, 0.03])}</mesh>
    </group>)}
  </group>;
}

function BikeDisplay({ paint, m }: { paint: string; m: VMats }) {
  const look = useMemo<ScooterLook>(() => ({ darkness: 0, scooter: { riding: false, steering: 0, braking: false }, life: { bikePaint: paint } }), [paint]);
  return <group>
    <mesh position={[0, 0.05, 0]} material={m.grey} receiveShadow>{box([0.9, 0.1, 1.9])}</mesh>
    <group position={[0, 0.1, 0]}><ScooterModel state={look} headlight={false} /></group>
  </group>;
}

/** A venue worker's body colour: a man or a woman (blue or pink), picked at random per building. */
const staffColor = (layout: VenueLayout) => { const f = layout.frame, h = Math.imul(Math.round(f.ox * 7) ^ Math.imul(Math.round(f.oz * 13), 0x9e3779b1), 0x85ebca6b) >>> 0; return bodyColor(h % 2 ? "female" : "male"); };

/** Someone working there: standing, or seated at the desk; the officer wears a cap and a badge. */
const keyAt = new THREE.Vector3();
function Staff({ layout, kind, m }: { layout: VenueLayout; kind: VenueKind; m: VMats }) {
  const rig = useBodyRig();
  const hat = useRef<THREE.Group>(null), badge = useRef<THREE.Mesh>(null);
  const s = layout.staff;
  useEffect(() => {
    // The cap goes on the head and the badge on the chest, so they move with the body.
    if (hat.current && rig.head.current) rig.head.current.add(hat.current);
    if (badge.current && rig.torso.current) rig.torso.current.add(badge.current);
  }, [rig]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const root = rig.root.current, hips = rig.hips.current;
    if (!root || !hips) return;
    root.position.set(s.x, 0, s.z); root.rotation.y = s.yaw;
    if (s.sit) {
      // Seated at the computer: hips on the chair, thighs forward, shins down, hands on the keyboard (typing).
      hips.position.y = 0.52;
      rig.thighL.current?.rotation.set(-Math.PI / 2, 0, 0.08); rig.thighR.current?.rotation.set(-Math.PI / 2, 0, -0.08);
      rig.shinL.current?.rotation.set(Math.PI / 2, 0, 0); rig.shinR.current?.rotation.set(Math.PI / 2, 0, 0);
      rig.torso.current?.rotation.set(0.12, 0, 0);
      const tap = Math.sin(t * 9) * 0.05;
      rig.armL.current?.rotation.set(-0.55 + tap, 0, 0.12); rig.armR.current?.rotation.set(-0.55 - tap, 0, -0.12);
      rig.foreL.current?.rotation.set(-0.95, 0, 0); rig.foreR.current?.rotation.set(-0.95, 0, 0);
      rig.head.current?.rotation.set(0.12 + Math.sin(t * 0.4) * 0.04, Math.sin(t * 0.25) * 0.15, 0);
    } else {
      // Standing behind the counter, breathing, glancing about now and then.
      hips.position.y = 0.95 + Math.sin(t * 1.6) * 0.006;
      rig.armL.current?.rotation.set(-0.35, 0, 0.12); rig.armR.current?.rotation.set(-0.35, 0, -0.12);
      rig.foreL.current?.rotation.set(-1.1, 0, 0); rig.foreR.current?.rotation.set(-1.1, 0, 0);
      rig.head.current?.rotation.set(0, Math.sin(t * 0.3) * 0.35, 0);
    }
    // Bellmont Motors' salesperson hands a sold car's key over the desk (vehicles/dealer.ts handOver).
    if (kind === "dealer" && dealerShow.t >= 0 && dealerShow.room === layout.key) {
      const svc = layout.service, h = handOver(dealerShow.t, svc.z - 0.9, svc);
      if (h.key && h.staff > 0) {
        const [kx, kz] = toWorld(layout.frame, h.key[0], h.key[2]);
        root.updateMatrixWorld(true);
        reachArm(rig.armR.current, rig.foreR.current, keyAt.set(kx, SIDEWALK_H + h.key[1] + 0.02, kz), POLES.low(-1), h.staff);
        rig.head.current?.rotation.set(0.25, 0, 0);
      }
    }
  });
  return <group>
    <CharacterBody rig={rig} color={staffColor(layout)} /><NpcOutfit rig={rig} color={staffColor(layout)} id={Math.round(layout.frame.ox * 3 + layout.frame.oz * 5)} />
    {kind === "police" && <>
      <group ref={hat} position={[0, 0.1, 0]}>
        <mesh material={m.hat} position={[0, 0.03, 0]}><cylinderGeometry args={[0.15, 0.13, 0.11, 18]} /></mesh>
        <mesh material={m.hatBand} position={[0, -0.01, 0]}><cylinderGeometry args={[0.135, 0.135, 0.03, 18]} /></mesh>
        <mesh material={m.hatBand} position={[0, -0.025, 0.12]} rotation-x={0.3} scale={[1, 0.15, 0.7]}><sphereGeometry args={[0.1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
        <mesh material={m.badge} position={[0, 0.04, 0.146]}><circleGeometry args={[0.025, 6]} /></mesh>
      </group>
      {/* The sheriff's star on the chest. */}
      <mesh ref={badge} material={m.badge} position={[0.07, 0.42, 0.155]}>
        <cylinderGeometry args={[0.035, 0.035, 0.01, 5]} />
      </mesh>
    </>}
  </group>;
}

/**
 * A venue: its storefront (windows and a double glass door that open like a restaurant's), and inside, its own
 * themed room from the layout's fixtures, with someone working at the counter or desk. The whole interior is only
 * drawn when near, like a restaurant's.
 */
export function Venue({ b, mats, state }: { b: Building; mats: Materials; state: GameState }) {
  const kind = b.venue!;
  const layout = useMemo(() => venueLayout(b), [b]);
  const m = useVenueMaterials();
  const look = LOOK[kind];
  const { frame, width, depth, windowSide: ws, bounds, frontWindows, sideWindows, plants, fixtures, well } = layout;
  // (The outside walls from the bounds — an apartment lobby's aren't centred on its door —, the front only as far as
  // the garage's well, whose own walls and the building's face over its portal the garage draws.)
  const ex0 = bounds.minX - WALL, ex1 = bounds.maxX + WALL, ecx = (ex0 + ex1) / 2, fx1 = well ? well.x0 + GARAGE_LANES.wallT + 0.03 : ex1;
  const own = useMemo(() => {
    const sideU = (z: number) => (ws === 1 ? -z / depth : (z + depth) / depth);
    const floorMap = makeTiles(look.floor[0], look.floor[1], kind === "clothing" ? 2 : 4); floorMap.repeat.set(width / 2, depth / 2);
    const solid = (color: string, roughness = 0.8) => new THREE.MeshStandardMaterial({ color, roughness });
    return {
      front: new THREE.MeshStandardMaterial({ map: makeFront(kind, frontWindows.map(([a, c]) => [(a - ex0 + SKIN) / (fx1 - ex0 + SKIN), (c - ex0 + SKIN) / (fx1 - ex0 + SKIN)]), [(-LEAF - ex0 + SKIN) / (fx1 - ex0 + SKIN), (LEAF - ex0 + SKIN) / (fx1 - ex0 + SKIN)]), roughness: 0.7, alphaTest: 0.5 }),
      side: new THREE.MeshStandardMaterial({ map: makeFront(kind, sideWindows.map(([z0, z1]) => [sideU(z0), sideU(z1)].sort((p, q) => p - q) as [number, number]), null), roughness: 0.7, alphaTest: 0.5 }),
      blank: new THREE.MeshStandardMaterial({ map: makeBlankWall(b.variant), roughness: 0.9 }),
      floor: new THREE.MeshStandardMaterial({ map: floorMap, roughness: 0.6 }),
      wall: solid(look.wall, 0.9), trim: solid(look.trim, 0.7), ceiling: solid(look.ceiling, 0.95), metal: new THREE.MeshStandardMaterial({ color: look.frame, roughness: 0.4, metalness: 0.5 }),
      glass: new THREE.MeshStandardMaterial({ color: "#a9c7d3", transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false, emissive: new THREE.Color("#fff3d6"), emissiveIntensity: 0 }),
      pot: solid(kind === "police" || kind === "gym" ? "#2b2d33" : "#f6ecd9", 0.7),
      inside: new THREE.MeshStandardMaterial({ color: look.wall, roughness: 0.9, side: THREE.BackSide, emissive: new THREE.Color("#fff3d6"), emissiveIntensity: 0 }),
    };
  }, [kind, width, depth, b.variant, look, ws, frontWindows, sideWindows, ex0, fx1]);
  useEffect(() => () => { for (const mm of Object.values(own)) { mm.map?.dispose(); mm.dispose(); } }, [own]);

  const leaves = useRef<{ left: THREE.Group | null; right: THREE.Group | null }>({ left: null, right: null });
  const arms = useRef<(THREE.Mesh | null)[]>([]);
  const inner = useRef<THREE.Group>(null), proxy = useRef<THREE.Mesh>(null), wardDoor = useRef<THREE.Group>(null);
  useFrame(() => {
    const near = state.interior?.key === layout.key || Math.hypot(state.pos.x - frame.ox, state.pos.z - frame.oz) < INTERIOR_REACH * quality().detail;
    if (inner.current) inner.current.visible = near;
    if (proxy.current) proxy.current.visible = !near;
    own.glass.emissiveIntensity = state.darkness * 0.5;
    own.inside.emissiveIntensity = state.darkness * 0.3;
    // An apartment lobby's ceiling panels are real lights (the light pool's, room "lobby") while you're in it.
    if (kind === "apartments") {
      LOBBY_KEYS.add(layout.key);
      if (state.interior?.key === layout.key && !state.level) lamps.forEach(([x, z], i) => {
        const [wx, wz] = toWorld(frame, x, z);
        lightFixture({ id: `${layout.key}:lobby${i}`, x: wx, y: SIDEWALK_H + CEILING - 0.35, z: wz, power: LAMP.power * 1.2, distance: 12, decay: LAMP.decay, color: "#fff4e2", room: "lobby", must: true });
      });
    }
    const room = state.rooms.get(layout.key);
    const doors = room?.doors ?? { left: 0, right: 0 };
    // (The hospital's inner door: as open as the nurse's round has it — Hospital sets it on the room.)
    if (wardDoor.current) wardDoor.current.rotation.y = (room as { wardDoor?: number } | undefined)?.wardDoor ?? 0;
    leaves.current.right?.rotation.set(0, doors.right, 0);
    leaves.current.left?.rotation.set(0, -doors.left, 0);
    ([1, -1] as const).forEach((side, k) => closerArms(side, side === 1 ? doors.right : doors.left).forEach(([x0, z0, x1, z1], j) => {
      const arm = arms.current[k * 2 + j];
      if (!arm) return;
      arm.position.set((x0 + x1) / 2, ARM_Y, (z0 + z1) / 2);
      arm.rotation.set(0, Math.atan2(-(z1 - z0), x1 - x0), 0);
    }));
  });

  const { minX, maxX, minZ, maxZ } = bounds;
  const plain = -ws, plainX = plain === 1 ? maxX : minX, winX = ws === 1 ? maxX : minX;
  const sideHoles: Hole[] = sideWindows.map(([z0, z1]) => ({ a0: Math.min(z0, z1), a1: Math.max(z0, z1), y0: WINDOW.y0, y1: WINDOW.y1 }));
  const frontHoles: Hole[] = [...frontWindows.map(([a0, a1]) => ({ a0, a1, y0: WINDOW.y0, y1: WINDOW.y1 })), { a0: -LEAF - 0.08, a1: LEAF + 0.08, y0: 0, y1: DOOR_H + 0.08 }];
  const lamps = ([[ecx - width / 4, -depth * 0.3], [ecx + width / 4, -depth * 0.3], [ecx - width / 4, -depth * 0.7], [ecx + width / 4, -depth * 0.7]] as [number, number][]).filter(([x, z]) => !well || x < well.x0 || z < well.z0);
  // Everything that never moves is baked into one mesh per material (Baked); the door leaves, closer arms, the far
  // proxy box, the hospital's inner door and the staff are left out, and the inside is baked on its own.
  const still = (o: THREE.Object3D) => o === inner.current || o === proxy.current || o === wardDoor.current || o === leaves.current.left || o === leaves.current.right || arms.current.includes(o as THREE.Mesh);
  return <group position={[frame.ox, SIDEWALK_H, frame.oz]} rotation-y={frame.rot}><Baked deps={[own, m, layout]} skip={still}>
    {/* Outside: the venue's front and side (with its windows), plain walls behind. */}
    <mesh position={[(ex0 - SKIN + fx1) / 2, FH / 2, SKIN]} material={own.front} castShadow receiveShadow><planeGeometry args={[fx1 - ex0 + SKIN, FH]} /></mesh>
    <mesh position={[ws === 1 ? ex1 + SKIN : ex0 - SKIN, FH / 2, -depth / 2]} rotation-y={ws * Math.PI / 2} material={own.side} castShadow receiveShadow><planeGeometry args={[depth + 2 * SKIN, FH]} /></mesh>
    <Panel x={ecx} y={FH / 2} z={-depth - SKIN} w={width + 2 * SKIN} h={FH} ry={Math.PI} material={own.blank} />
    {!well && <Panel x={-ws === 1 ? ex1 + SKIN : ex0 - SKIN} y={FH / 2} z={-depth / 2} w={depth + 2 * SKIN} h={FH} ry={-ws * Math.PI / 2} material={own.blank} />}
    {frontWindows.map(([a0, a1]) => <WindowOpening key={a0} a0={a0} a1={a1} kind="burger" frame={own.metal} glass={own.glass} />)}
    <group position={[ws === 1 ? ex1 : ex0, 0, 0]} rotation-y={ws * Math.PI / 2}>
      {sideWindows.map(([z0, z1]) => { const p = -ws * z0, q = -ws * z1; return <WindowOpening key={z0} a0={Math.min(p, q)} a1={Math.max(p, q)} kind="burger" frame={own.metal} glass={own.glass} />; })}
    </group>
    {/* The double glass door, opening out like the restaurants'. */}
    {[-1, 1].map((s) => <mesh key={s} position={[s * (LEAF + 0.04), DOOR_H / 2, (SKIN - WALL) / 2]} material={own.metal} castShadow><boxGeometry args={[0.08, DOOR_H + 0.04, WALL + SKIN + 0.02]} /></mesh>)}
    <mesh position={[0, DOOR_H + 0.04, (SKIN - WALL) / 2]} material={own.metal}><boxGeometry args={[2 * LEAF + 0.16, 0.08, WALL + SKIN + 0.02]} /></mesh>
    {/* Inside, over the way out: the lit red EXIT sign. */}
    <ExitSign position={[0, DOOR_H + 0.3, -WALL - 0.035]} rotationY={Math.PI} />
    <Leaf side={1} frame={own.metal} mats={mats} at={(g) => { leaves.current.right = g; }} />
    <Leaf side={-1} frame={own.metal} mats={mats} at={(g) => { leaves.current.left = g; }} />
    {[1, -1].map((s) => <mesh key={s} position={[s * (LEAF - 0.48), DOOR_H - 0.01, 0.07]} material={mats.closer}><boxGeometry args={[0.06, 0.05, 0.06]} /></mesh>)}
    {[0, 1, 2, 3].map((i) => <mesh key={i} ref={(el) => { arms.current[i] = el; }} material={mats.closer}><boxGeometry args={[CLOSER_ARM, 0.022, 0.03]} /></mesh>)}

    <mesh ref={proxy} position={[well ? (ex0 + well.x0) / 2 : 0, CEILING / 2, -depth / 2]} material={own.inside} visible={false}><boxGeometry args={[(well ? well.x0 - ex0 : width) - 0.3, CEILING - 0.05, depth - 0.3]} /></mesh>
    <group ref={inner}><Baked deps={[own, m, layout]} skip={still}>
      {well ? <>
        {/* (No floor over the garage's well: the lobby's floor is the strip by the door and everything behind the well.) */}
        <mesh position={[(ex0 + well.x0) / 2, 0.004, well.z0 / 2]} rotation-x={-Math.PI / 2} material={own.floor} receiveShadow><planeGeometry args={[well.x0 - ex0, -well.z0]} /></mesh>
        {/* (Behind it, round the stairwell's way down to the garage: its flights below the lobby's landing.) */}
        {/* (…and none over the elevator's shaft either: the car passes through the lobby's level on its way to P.) */}
        {(() => { const st = stairPlan(bounds), h = { x0: st.xa, x1: st.xe + 0.05, z0: st.z0 - 0.05, z1: st.z1 + 0.05 };
          const shaft = { x0: ex0 - 0.01, x1: bounds.minX + SHAFT, z0: -depth - 0.01, z1: bounds.minZ + SHAFT };
          return rectMinus({ x0: ex0, x1: ex1, z0: -depth, z1: well.z0 }, [h, shaft]).map(({ x0: a0, x1: a1, z0: b0, z1: b1 }, i) =>
          <mesh key={`fl${i}`} position={[(a0 + a1) / 2, 0.004, (b0 + b1) / 2]} rotation-x={-Math.PI / 2} material={own.floor} receiveShadow geometry={roomPlane(a1 - a0, b1 - b0, (a0 + a1) / 2 - ex0, (b0 + b1) / 2 + depth, width, depth)} />); })()}
      </> : <mesh position={[0, 0.004, -depth / 2]} rotation-x={-Math.PI / 2} material={own.floor} receiveShadow><planeGeometry args={[width, depth]} /></mesh>}
      {(() => {
        // (An apartment lobby's ceiling is open over the elevator's shaft: the car goes up through it.)
        const sh = fixtures.find((f) => f.type === "shaft");
        if (!sh) return <mesh position={[0, CEILING, -depth / 2]} rotation-x={Math.PI / 2} material={own.ceiling}><planeGeometry args={[width, depth]} /></mesh>;
        // (…and over the stairwell beside it: the stairs go up through it.)
        const x0 = ex0, x1 = ex1, z0 = -depth, z1 = 0, hx0 = sh.x - sh.w / 2, hx1 = stairPlan(bounds).xe + 0.15, hz0 = sh.z - sh.d / 2, hz1 = sh.z + sh.d / 2;
        const parts: [number, number, number, number][] = [[x0, x1, z0, hz0], [x0, x1, hz1, z1], [x0, hx0, hz0, hz1], [hx1, x1, hz0, hz1]];
        return parts.filter(([a0, a1, b0, b1]) => a1 - a0 > 0.001 && b1 - b0 > 0.001).map(([a0, a1, b0, b1], i) => <mesh key={`c${i}`} position={[(a0 + a1) / 2, CEILING, (b0 + b1) / 2]} rotation-x={Math.PI / 2} material={own.ceiling}><planeGeometry args={[a1 - a0, b1 - b0]} /></mesh>);
      })()}
      {(() => {
        // An apartment lobby: the wall with the elevator and the stairwell's doorway in it is one piece end to end.
        const sh = fixtures.find((f) => f.type === "shaft");
        if (!sh) return null;
        const plan = stairPlan(bounds), [o0, o1] = landingOpening(plan);
        return <OneWall x0={sh.x - sh.w / 2} x1={plan.xe + 0.15} face={sh.z + sh.d / 2 + 0.01} depth={0.13} height={CEILING} doors={[[sh.x - LIFT_DOOR / 2, sh.x + LIFT_DOOR / 2, 2.3], [o0, o1, 2.3]]} mat={own.wall} />;
      })()}
      <Wall a0={minX} a1={well ? well.x0 : maxX} place={(a) => [a, -WALL]} ry={Math.PI} low={own.trim} high={own.wall} holes={frontHoles} />
      <Wall a0={minZ} a1={ws === 1 && well ? well.z0 : maxZ} place={(a) => [winX, a]} ry={-ws * Math.PI / 2} low={own.trim} high={own.wall} holes={sideHoles} />
      <Wall a0={minZ} a1={plain === 1 && well ? well.z0 : maxZ} place={(a) => [plainX, a]} ry={-plain * Math.PI / 2} low={own.trim} high={own.wall} />
      {well && <>
        {/* The garage's well from the lobby: the corridor's wall beside it, and the wall across behind it. */}
        <Wall a0={well.z0} a1={maxZ} place={(a) => [well.x0, a]} ry={-Math.PI / 2} low={own.trim} high={own.wall} />
        <Wall a0={well.x0} a1={maxX} place={(a) => [a, well.z0]} ry={Math.PI} low={own.trim} high={own.wall} />
      </>}
      <Wall a0={minX} a1={maxX} place={(a) => [a, minZ]} ry={0} low={own.trim} high={own.wall} />
      {lamps.map(([x, z], i) => <mesh key={i} position={[x, CEILING - 0.03, z]} rotation-x={Math.PI / 2} material={m.lamp}><planeGeometry args={[1.2, 0.3]} /></mesh>)}
      {plants.map(([x, z]) => <Plant key={`${x}`} x={x} z={z} kind="cafe" mats={mats} pot={own.pot} />)}
      {/* (The grocery's basket pile and its cashier are drawn by Grocery, which moves them.) */}
      {fixtures.filter((f) => !(kind === "grocery" && f.type === "baskets")).map((f, i) => <group key={i} position={[f.x, 0, f.z]} rotation-y={f.rot}><FixtureModel f={f} m={m} kind={kind} /></group>)}
      {kind !== "grocery" && kind !== "clothing" && <group userData={{ noBake: true }}><Staff layout={layout} kind={kind} m={m} /></group>}
      {layout.ward && (() => {
        // The hospital's wall across the room, both faces, with its door (a frame round it, the leaf swinging in).
        const W = layout.ward, a = W.doorX - W.doorW / 2, c = W.doorX + W.doorW / 2, DH = 2.15, T = 0.12;
        return <group>
          <mesh position={[(minX + a) / 2, CEILING / 2, W.z]} material={own.wall} castShadow receiveShadow><boxGeometry args={[a - minX, CEILING, T]} /></mesh>
          <mesh position={[(c + maxX) / 2, CEILING / 2, W.z]} material={own.wall} castShadow receiveShadow><boxGeometry args={[maxX - c, CEILING, T]} /></mesh>
          <mesh position={[W.doorX, (CEILING + DH) / 2, W.z]} material={own.wall}><boxGeometry args={[W.doorW, CEILING - DH, T]} /></mesh>
          {[a - 0.03, c + 0.03].map((x) => <mesh key={x} position={[x, DH / 2, W.z]} material={m.white}><boxGeometry args={[0.06, DH, T + 0.04]} /></mesh>)}
          <mesh position={[W.doorX, DH + 0.03, W.z]} material={m.white}><boxGeometry args={[W.doorW + 0.12, 0.06, T + 0.04]} /></mesh>
          <group ref={wardDoor} position={[a, 0, W.z]}>
            <mesh position={[W.doorW / 2 - 0.01, DH / 2 - 0.01, 0]} material={m.solid("#cfe3ea", 0.6)} castShadow><boxGeometry args={[W.doorW - 0.03, DH - 0.03, 0.045]} /></mesh>
            <mesh position={[W.doorW / 2, 1.55, 0.024]}><planeGeometry args={[0.32, 0.4]} /><meshStandardMaterial color="#a9c7d3" transparent opacity={0.5} roughness={0.1} /></mesh>
            {[1, -1].map((sd) => <mesh key={sd} position={[W.doorW - 0.12, 1.0, sd * 0.05]} material={m.steel}><boxGeometry args={[0.14, 0.025, 0.025]} /></mesh>)}
          </group>
          <mesh position={[W.doorX, DH + 0.3, W.z + T / 2 + 0.01]}><planeGeometry args={[0.8, 0.22]} /><meshStandardMaterial map={signTexture("TREATMENT")} roughness={0.6} /></mesh>
        </group>;
      })()}
    </Baked></group>
  </Baked></group>;
}

/** A wall in one piece, from x0 to x1 (its face toward +z at `face`), with doorways cut up from the floor
 * ([from, to, height] each; cut a few millimetres narrower than the openings behind, so its edges cover theirs). */
function OneWall({ x0, x1, face, depth, height, doors, mat }: { x0: number; x1: number; face: number; depth: number; height: number; doors: [number, number, number][]; mat: THREE.Material }) {
  const geo = useMemo(() => {
    const sh = new THREE.Shape(), i = 0.004;
    sh.moveTo(x0, 0);
    for (const [a, b, h] of [...doors].sort((p, q) => p[0] - q[0])) { sh.lineTo(a + i, 0); sh.lineTo(a + i, h - i); sh.lineTo(b - i, h - i); sh.lineTo(b - i, 0); }
    sh.lineTo(x1, 0); sh.lineTo(x1, height); sh.lineTo(x0, height); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
    g.translate(0, 0, face - depth);
    return g;
  }, [x0, x1, face, depth, height, doors]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={mat} receiveShadow />;
}
