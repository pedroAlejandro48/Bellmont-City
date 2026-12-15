import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { CANDIES, CANDY_INFO, CANS, CAN_INFO, WARES, isCan, isCandy, isWare, shelfSections, type CandyKind, type CanKind, type WareKind } from "./pantry";
import { canvas } from "./textures";
import { ModelPart } from "./Model";
import { modelParts, useModelParts } from "./models";

/**
 * How the pantry goods look: a can's label is a picture of what's inside (beans, a drumstick, a fish, sausages, a
 * bowl of soup, corn, peas, green beans, carrot slices) with its name; candy wrappers carry their name; kitchenware
 * is steel, porcelain and glass. All made once and shared.
 */
const ctex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

function drawPic(g: CanvasRenderingContext2D, pic: (typeof CAN_INFO)[CanKind]["pic"], cx: number, cy: number, r: number, food: [string, string]) {
  const rnd = (() => { let s = cx * 7 + cy; return () => ((s = (s * 9301 + 49297) % 233280) / 233280); })();
  const blob = (x: number, y: number, rx: number, ry: number, col: string, rot = 0) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); g.fill(); };
  // A white plate-like disc behind the picture.
  blob(cx, cy, r, r * 0.92, "rgba(255,255,255,0.9)");
  if (pic === "beans" || pic === "bakedBeans") {
    if (pic === "bakedBeans") blob(cx, cy, r * 0.8, r * 0.7, "#c84a22");
    for (let i = 0; i < 26; i++) { const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * r * 0.68; blob(cx + Math.cos(a) * d, cy + Math.sin(a) * d, r * 0.13, r * 0.08, i % 3 ? food[0] : food[1], rnd() * 3); }
  } else if (pic === "chicken") {
    blob(cx - r * 0.1, cy, r * 0.5, r * 0.38, "#c98a4a", -0.4);
    g.fillStyle = "#f2e6d0"; g.fillRect(cx + r * 0.25, cy - r * 0.1, r * 0.45, r * 0.14);
    blob(cx + r * 0.72, cy - r * 0.08, r * 0.1, r * 0.1, "#f2e6d0"); blob(cx + r * 0.72, cy + r * 0.06, r * 0.1, r * 0.1, "#f2e6d0");
  } else if (pic === "fish") {
    blob(cx, cy, r * 0.6, r * 0.3, "#7fa8c8");
    g.fillStyle = "#7fa8c8"; g.beginPath(); g.moveTo(cx + r * 0.5, cy); g.lineTo(cx + r * 0.85, cy - r * 0.3); g.lineTo(cx + r * 0.85, cy + r * 0.3); g.fill();
    blob(cx - r * 0.38, cy - r * 0.06, r * 0.06, r * 0.06, "#1a2a3a");
  } else if (pic === "sausage") {
    for (let i = 0; i < 4; i++) { g.save(); g.translate(cx - r * 0.4 + i * r * 0.27, cy); g.rotate(0.2); g.fillStyle = i % 2 ? "#b0603a" : "#c47048"; g.beginPath(); g.roundRect(-r * 0.11, -r * 0.55, r * 0.22, r * 1.1, r * 0.11); g.fill(); g.restore(); }
  } else if (pic === "soup") {
    blob(cx, cy + r * 0.15, r * 0.75, r * 0.4, "#f4f4f0");
    blob(cx, cy + r * 0.05, r * 0.62, r * 0.25, food[0]);
    for (let i = 0; i < 8; i++) blob(cx + (rnd() - 0.5) * r, cy + (rnd() - 0.5) * r * 0.3, r * 0.08, r * 0.06, food[1]);
    g.strokeStyle = "rgba(160,160,160,0.8)"; g.lineWidth = r * 0.06;
    for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(cx + k * r * 0.25, cy - r * 0.25); g.bezierCurveTo(cx + k * r * 0.25 - r * 0.15, cy - r * 0.5, cx + k * r * 0.25 + r * 0.15, cy - r * 0.6, cx + k * r * 0.25, cy - r * 0.85); g.stroke(); }
  } else if (pic === "corn") {
    blob(cx, cy, r * 0.32, r * 0.75, "#e6b52e", 0.5);
    for (let j = -5; j <= 5; j++) for (let i = -2; i <= 2; i++) { const x = cx + i * r * 0.11 + j * r * 0.055, y = cy + j * r * 0.11 - i * r * 0.03; blob(x, y, r * 0.05, r * 0.045, "#f6d64a"); }
    blob(cx - r * 0.45, cy + r * 0.45, r * 0.28, r * 0.1, "#5a9a3a", 0.8);
  } else if (pic === "peas") {
    blob(cx, cy, r * 0.75, r * 0.3, "#5a9a3a", -0.2);
    for (let i = 0; i < 6; i++) blob(cx - r * 0.5 + i * r * 0.2, cy - r * 0.05 + i * r * 0.02, r * 0.1, r * 0.1, "#8ac64a");
  } else if (pic === "greenBeans") {
    g.strokeStyle = "#4a8a2e"; g.lineCap = "round"; g.lineWidth = r * 0.12;
    for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(cx - r * 0.6, cy - r * 0.4 + i * r * 0.16); g.quadraticCurveTo(cx, cy - r * 0.55 + i * r * 0.16, cx + r * 0.6, cy - r * 0.35 + i * r * 0.16); g.stroke(); }
  } else if (pic === "carrots") {
    for (let i = 0; i < 9; i++) { const x = cx + (rnd() - 0.5) * r * 1.1, y = cy + (rnd() - 0.5) * r * 0.9; blob(x, y, r * 0.17, r * 0.17, "#f0782a"); blob(x, y, r * 0.07, r * 0.07, "#f6a04a"); }
  }
}

let CACHE: ReturnType<typeof build> | null = null;
function build() {
  const steel = new THREE.MeshStandardMaterial({ color: "#d3d7dc", roughness: 0.32, metalness: 0.4 });
  const canLabels = {} as Record<CanKind, THREE.MeshStandardMaterial>;
  for (const k of CANS) {
    const info = CAN_INFO[k], [c, g] = canvas(512, 256);
    g.fillStyle = info.label; g.fillRect(0, 0, 512, 256);
    g.fillStyle = info.band; g.fillRect(0, 0, 512, 26); g.fillRect(0, 230, 512, 26);
    // The picture and the name, front and back.
    for (const x0 of [128, 384]) {
      drawPic(g, info.pic, x0, 112, 66, info.food);
      g.fillStyle = info.band; g.fillRect(x0 - 100, 186, 200, 38);
      const dark = new THREE.Color(info.band).getHSL({ h: 0, s: 0, l: 0 }).l > 0.55;
      g.fillStyle = dark ? "#1a1a1a" : "#ffffff"; g.font = "bold 24px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(info.name.toUpperCase(), x0, 206, 192);
    }
    canLabels[k] = new THREE.MeshStandardMaterial({ map: ctex(c), roughness: 0.55, metalness: 0.1 });
  }
  const wrappers = {} as Record<CandyKind, THREE.MeshStandardMaterial>;
  for (const k of CANDIES) {
    const info = CANDY_INFO[k], [c, g] = canvas(256, 128);
    g.fillStyle = info.wrap; g.fillRect(0, 0, 256, 128);
    g.fillStyle = "rgba(255,255,255,0.12)"; for (let i = 0; i < 6; i++) g.fillRect(i * 46, 0, 18, 128);
    g.fillStyle = info.ink; g.font = "bold 30px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
    const words = info.name.toUpperCase().split(" ");
    words.forEach((w, i) => g.fillText(w, 128, 64 + (i - (words.length - 1) / 2) * 32, 236));
    wrappers[k] = new THREE.MeshStandardMaterial({ map: ctex(c), roughness: 0.35, metalness: 0.15 });
  }
  return {
    steel, canLabels, wrappers,
    ring: new THREE.MeshStandardMaterial({ color: "#c2c7cd", roughness: 0.3, metalness: 0.45 }),
    pot: new THREE.MeshStandardMaterial({ color: "#cfd4da", roughness: 0.28, metalness: 0.45 }),
    panIn: new THREE.MeshStandardMaterial({ color: "#2a2b2e", roughness: 0.45, metalness: 0.4 }),
    panInSide: new THREE.MeshStandardMaterial({ color: "#2a2b2e", roughness: 0.45, metalness: 0.4, side: THREE.BackSide }),
    potIn: new THREE.MeshStandardMaterial({ color: "#b8bec5", roughness: 0.35, metalness: 0.4, side: THREE.BackSide }),
    handle: new THREE.MeshStandardMaterial({ color: "#1e1f22", roughness: 0.6 }),
    porcelain: new THREE.MeshStandardMaterial({ color: "#f7f6f2", roughness: 0.18 }),
    porcelain2: new THREE.MeshStandardMaterial({ color: "#f7f6f2", roughness: 0.18, side: THREE.DoubleSide }),
    pot2: new THREE.MeshStandardMaterial({ color: "#cfd4da", roughness: 0.28, metalness: 0.45, side: THREE.DoubleSide }),
    panDark: new THREE.MeshStandardMaterial({ color: "#2a2b2e", roughness: 0.45, metalness: 0.4, side: THREE.DoubleSide }),
    mug2: new THREE.MeshStandardMaterial({ color: "#e8e2d6", roughness: 0.3, side: THREE.DoubleSide }),
    clear: new THREE.MeshPhysicalMaterial({ color: "#e6f3f6", roughness: 0.04, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide, clearcoat: 1 }),
    rim: new THREE.MeshStandardMaterial({ color: "#2f5f9a", roughness: 0.3 }),
    glass: new THREE.MeshStandardMaterial({ color: "#d6ecf2", roughness: 0.05, transparent: true, opacity: 0.4, depthWrite: false }),
    lid: new THREE.MeshStandardMaterial({ color: "#c2402a", roughness: 0.4, metalness: 0.3 }),
    mug: new THREE.MeshStandardMaterial({ color: "#e8e2d6", roughness: 0.3 }),
    pop: [new THREE.MeshStandardMaterial({ color: "#ff5fa8", roughness: 0.15 }), new THREE.MeshStandardMaterial({ color: "#ffd23a", roughness: 0.15 }), new THREE.MeshStandardMaterial({ color: "#3ab6ff", roughness: 0.15 })],
    stick: new THREE.MeshStandardMaterial({ color: "#fafafa", roughness: 0.5 }),
  };
}
export const pantryLooks = () => (CACHE ??= build());

/**
 * Hollow vessels as solids of revolution: each profile goes from the middle of the base out, up the outside wall,
 * over a rounded rim and back down the inside to the middle of the inside floor — so there's a real space inside,
 * walls with thickness and a lip. Made once, shared (marked so nothing disposes them).
 */
const lathe = (pts: [number, number][], seg = 40) => { const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg); g.userData["shared"] = true; return g; };
let VES: ReturnType<typeof makeVessels> | null = null;
function makeVessels() {
  return {
    // A stock pot: straight steel walls 4 mm thick, a heavy 12 mm base, a rolled rim.
    pot: lathe([[0, 0], [0.1, 0], [0.105, 0.004], [0.108, 0.04], [0.11, 0.146], [0.1125, 0.149], [0.112, 0.1525], [0.1085, 0.153], [0.106, 0.15], [0.104, 0.04], [0.101, 0.014], [0.09, 0.012], [0, 0.012]]),
    // A frying pan: flared sides; the steel outside and rim, the dark non-stick inside (its own piece).
    panOut: lathe([[0, 0], [0.106, 0], [0.111, 0.003], [0.118, 0.02], [0.13, 0.05], [0.1325, 0.053], [0.131, 0.0555], [0.1275, 0.054]]),
    panIn: lathe([[0.1275, 0.054], [0.124, 0.05], [0.112, 0.02], [0.106, 0.011], [0.09, 0.009], [0, 0.009]]),
    // A porcelain bowl on a little foot ring, curving up to a rounded lip.
    bowl: lathe([[0, 0.003], [0.036, 0.003], [0.038, 0], [0.043, 0], [0.045, 0.006], [0.058, 0.02], [0.072, 0.042], [0.08, 0.066], [0.082, 0.071], [0.0795, 0.073], [0.077, 0.069], [0.069, 0.044], [0.055, 0.024], [0.04, 0.014], [0, 0.012]]),
    // A mug: slightly flared walls 3.5 mm thick, a thick bottom.
    cup: lathe([[0, 0], [0.032, 0], [0.034, 0.003], [0.036, 0.05], [0.038, 0.09], [0.0385, 0.0925], [0.037, 0.094], [0.0345, 0.0915], [0.0325, 0.05], [0.0305, 0.012], [0, 0.01]]),
    // A plain drinking glass (a tumbler): thin walls, a heavy clear bottom.
    glass: lathe([[0, 0], [0.029, 0], [0.031, 0.003], [0.034, 0.05], [0.0375, 0.105], [0.0375, 0.1065], [0.0355, 0.1065], [0.0355, 0.105], [0.032, 0.05], [0.0285, 0.016], [0, 0.015]]),
    // The mug's handle: a C curving off its side.
    mugHandle: (() => { const g = new THREE.TorusGeometry(0.025, 0.0055, 8, 18, Math.PI * 1.25); g.userData["shared"] = true; return g; })(),
  };
}
export const vessels = () => (VES ??= makeVessels());
/** ware.glb's materials by name → the looks here (so the Blender kitchenware and cans look exactly as before). */
const wareMats = (L: PantryLooks): Record<string, THREE.Material> => ({ pot2: L.pot2, pot: L.pot, handle: L.handle, panDark: L.panDark, porcelain: L.porcelain, porcelain2: L.porcelain2, rim: L.rim, mug2: L.mug2, mug: L.mug, clear: L.clear, steel: L.steel, ring: L.ring });
const wareReady = () => modelParts("ware", "pot") !== null;
export type PantryLooks = ReturnType<typeof pantryLooks>;

/** A can (origin at its bottom middle): its label round the side, steel top and bottom, the easy-open ring on top
 * (`open` 0..1: the lid peeled back by its tab). */
export function CanModel({ kind, open = 0 }: { kind: CanKind; open?: number }) {
  const L = pantryLooks(), H = 0.105, R = 0.037;
  if (wareReady()) return <group>
    <ModelPart file="ware" node="can" mats={{ ...wareMats(L), canLabel: L.canLabels[kind] }} />
    <group position={[0, H + 0.007, -R + 0.006]} rotation-x={-open * 2.2}><ModelPart file="ware" node="canLid" shadow={false} mats={wareMats(L)} /></group>
  </group>;
  return <group>
    <mesh position={[0, H / 2, 0]} material={[L.canLabels[kind], L.steel, L.steel]} castShadow><cylinderGeometry args={[R, R, H, 20]} /></mesh>
    <mesh position={[0, H + 0.003, 0]} material={L.steel}><cylinderGeometry args={[R - 0.002, R, 0.006, 20]} /></mesh>
    {/* The lid: hinged at its back edge, peeling up as it's pulled by the ring. */}
    <group position={[0, H + 0.007, -R + 0.006]} rotation-x={-open * 2.2}>
      <mesh position={[0, 0, R - 0.006]} material={L.steel}><cylinderGeometry args={[R - 0.005, R - 0.005, 0.002, 20]} /></mesh>
      <mesh position={[0, 0.003, R + 0.012]} rotation-x={Math.PI / 2} material={L.ring}><torusGeometry args={[0.009, 0.0025, 6, 14]} /></mesh>
    </group>
  </group>;
}
/** A candy (origin at its bottom middle). */
const CANDY_NODE = { pop: "candyPop", bag: "candyBag", tin: "candyTin", cups: "candyCups", bar: "candyBar" } as const;
const candyMats = (L: ReturnType<typeof pantryLooks>, kind: CandyKind) => ({ wrapper: L.wrappers[kind], stick: L.stick, pop: L.pop[0]!, steel: L.steel }) as Record<string, THREE.Material>;
export function CandyModel({ kind }: { kind: CandyKind }) {
  const L = pantryLooks(), info = CANDY_INFO[kind], w = L.wrappers[kind];
  const node = CANDY_NODE[info.shape as keyof typeof CANDY_NODE] ?? "candyBar";
  if (useModelParts("gearkit", node)) return <ModelPart file="gearkit" node={node} mats={candyMats(L, kind)} />;
  if (info.shape === "pop") return <group>
    <mesh position={[0, 0.05, 0]} material={L.stick}><cylinderGeometry args={[0.003, 0.003, 0.1, 6]} /></mesh>
    <mesh position={[0, 0.115, 0]} scale={[1, 1, 0.5]} material={L.pop[0]!}><sphereGeometry args={[0.024, 14, 10]} /></mesh>
  </group>;
  if (info.shape === "bag") return <mesh position={[0, 0.06, 0]} scale={[1, 1, 0.35]} material={w} castShadow><sphereGeometry args={[0.06, 14, 10]} /></mesh>;
  if (info.shape === "tin") return <mesh position={[0, 0.012, 0]} material={[w, w, w, w, w, w]} castShadow><boxGeometry args={[0.07, 0.024, 0.045]} /></mesh>;
  if (info.shape === "cups") return <mesh position={[0, 0.011, 0]} material={w} castShadow><boxGeometry args={[0.1, 0.022, 0.06]} /></mesh>;
  return <mesh position={[0, 0.009, 0]} material={w} castShadow><boxGeometry args={[0.14, 0.018, 0.05]} /></mesh>;
}
/** Kitchenware (origin at its bottom middle; a pot's and pan's handles along +x). `food` shows what's in it. */
export function WareModel({ kind, food = null }: { kind: WareKind; food?: { a: string; b: string; level: number } | null }) {
  const L = pantryLooks(), V = vessels();
  if (wareReady()) {
    // (ware.glb's model, the food in it drawn as before.)
    const fill = !food ? null : kind === "pot" ? <FoodFill r={0.1} y={0.016 + 0.11 * food.level} food={food} />
      : kind === "pan" ? <FoodFill r={0.105} y={0.012 + 0.035 * food.level} food={food} />
      : kind === "plate" ? <FoodFill r={0.025 + 0.06 * Math.min(1, food.level)} y={0.018 + 0.006 * food.level} food={food} mound />
      : kind === "bowl" ? <FoodFill r={0.04 + 0.03 * food.level} y={0.014 + 0.045 * food.level} food={food} /> : null;
    return <group><ModelPart file="ware" node={kind} mats={wareMats(L)} order={kind === "glass" ? 2 : 0} shadow={kind !== "glass"} />{fill}</group>;
  }
  switch (kind) {
    case "pot": return <group>
      {/* A steel stock pot: hollow, walls with thickness and a rolled rim, a heavy base, two loop handles riveted to
          its sides. */}
      <mesh geometry={V.pot} material={L.pot2} castShadow receiveShadow />
      {[-1, 1].map((sd) => <group key={sd} position={[sd * 0.108, 0.118, 0]} rotation-y={sd > 0 ? Math.PI / 2 : -Math.PI / 2}>
        <mesh rotation-x={Math.PI / 2} material={L.handle} castShadow><torusGeometry args={[0.032, 0.007, 8, 18, Math.PI]} /></mesh>
        {[-1, 1].map((e) => <mesh key={e} position={[e * 0.032, 0, 0]} material={L.pot}><sphereGeometry args={[0.009, 8, 6]} /></mesh>)}
      </group>)}
      {food && <FoodFill r={0.1} y={0.016 + 0.11 * food.level} food={food} />}
    </group>;
    case "pan": return <group>
      {/* A frying pan: hollow, flared steel sides, the dark non-stick inside, a long handle off a riveted bracket. */}
      <mesh geometry={V.panOut} material={L.pot2} castShadow receiveShadow />
      <mesh geometry={V.panIn} material={L.panDark} receiveShadow />
      <mesh position={[0.142, 0.046, 0]} material={L.pot}><boxGeometry args={[0.03, 0.02, 0.03]} /></mesh>
      <mesh position={[0.25, 0.058, 0]} rotation-z={0.16} material={L.handle} castShadow><boxGeometry args={[0.19, 0.02, 0.028]} /></mesh>
      <mesh position={[0.345, 0.073, 0]} rotation-x={Math.PI / 2} material={L.handle}><torusGeometry args={[0.012, 0.004, 6, 12]} /></mesh>
      {food && <FoodFill r={0.105} y={0.012 + 0.035 * food.level} food={food} />}
    </group>;
    case "plate": return <group>
      <mesh position={[0, 0.008, 0]} material={L.porcelain} castShadow><cylinderGeometry args={[0.12, 0.085, 0.016, 28]} /></mesh>
      <mesh position={[0, 0.0165, 0]} rotation-x={-Math.PI / 2} material={L.rim}><ringGeometry args={[0.108, 0.115, 28]} /></mesh>
      {/* (The heap grows as it's poured on, and shrinks as it's eaten.) */}
      {food && <FoodFill r={0.025 + 0.06 * Math.min(1, food.level)} y={0.018 + 0.006 * food.level} food={food} mound />}
    </group>;
    case "bowl": return <group>
      <mesh geometry={V.bowl} material={L.porcelain2} castShadow receiveShadow />
      {food && <FoodFill r={0.04 + 0.03 * food.level} y={0.014 + 0.045 * food.level} food={food} />}
    </group>;
    case "cup": return <group>
      <mesh geometry={V.cup} material={L.mug2} castShadow receiveShadow />
      <mesh geometry={V.mugHandle} position={[0.043, 0.05, 0]} rotation-z={-Math.PI * 0.625} material={L.mug} castShadow />
    </group>;
    case "glass": return <group>
      <mesh geometry={V.glass} material={L.clear} renderOrder={2} />
    </group>;
    case "silverware": return <group>
      {/* Fork, knife and spoon side by side, lying down. */}
      {[-0.03, 0, 0.03].map((x, i) => <group key={i} position={[x, 0.004, 0]}>
        <mesh material={L.steel}><boxGeometry args={[0.012, 0.004, 0.13]} /></mesh>
        {i === 2 ? <mesh position={[0, 0.002, 0.075]} scale={[1, 0.3, 1.4]} material={L.steel}><sphereGeometry args={[0.014, 10, 8]} /></mesh>
          : i === 0 ? [-1, 0, 1].map((t) => <mesh key={t} position={[t * 0.004, 0, 0.08]} material={L.steel}><boxGeometry args={[0.0025, 0.003, 0.035]} /></mesh>)
          : <mesh position={[0, 0, 0.08]} material={L.steel}><boxGeometry args={[0.016, 0.002, 0.04]} /></mesh>}
      </group>)}
    </group>;
  }
}
/** Cooked food in a pot, pan or on a plate: a stew (sauce with bits in it), blackened when burnt. */
export function FoodFill({ r, y, food, mound = false }: { r: number; y: number; food: { a: string; b: string; level: number; burnt?: number }; mound?: boolean }) {
  const mats = useMemo(() => ({ sauce: new THREE.MeshStandardMaterial({ color: food.a, roughness: 0.25 }), bits: new THREE.MeshStandardMaterial({ color: food.b, roughness: 0.6 }) }), [food.a, food.b]);
  useEffect(() => () => { mats.sauce.dispose(); mats.bits.dispose(); }, [mats]);
  const bits = useMemo(() => Array.from({ length: 14 }, (_, i) => { const a = i * 2.4, d = Math.sqrt((i + 0.5) / 14) * r * 0.82; return [Math.cos(a) * d, Math.sin(a) * d, 0.008 + (i % 3) * 0.003] as const; }), [r]);
  return <group position={[0, y, 0]}>
    {mound ? <mesh scale={[1, 0.28, 1]} material={mats.sauce}><sphereGeometry args={[r, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
      : <mesh rotation-x={-Math.PI / 2} material={mats.sauce}><circleGeometry args={[r, 24]} /></mesh>}
    {bits.map(([x, z, s], i) => <mesh key={i} position={[x, mound ? 0.012 : 0.004, z]} material={mats.bits}><sphereGeometry args={[s, 6, 5]} /></mesh>)}
  </group>;
}
/** Any pantry good. */
export function PantryItem({ kind }: { kind: string }) {
  if (isCan(kind)) return <CanModel kind={kind} />;
  if (isCandy(kind)) return <CandyModel kind={kind} />;
  if (isWare(kind)) return <WareModel kind={kind} />;
  return null;
}

/** A thing's parts for drawing many of it at once: geometry, material (or a cylinder's three), and where. */
type Part = { geo: THREE.BufferGeometry; mat: THREE.Material | THREE.Material[]; m: THREE.Matrix4 };
const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
function partsOf(kind: string): Part[] {
  const L = pantryLooks();
  // (With ware.glb in: its kitchenware and cans, every part one InstancedMesh as before.)
  const node = isCan(kind) ? "can" : isWare(kind) ? kind : null;
  if (node && wareReady()) {
    const map = { ...wareMats(L), ...(isCan(kind) ? { canLabel: L.canLabels[kind] } : {}) } as Record<string, THREE.Material>;
    const out: Part[] = modelParts("ware", node)!.map((p) => ({ geo: p.geometry, mat: map[p.name] ?? p.material, m: at(0, 0, 0) }));
    if (isCan(kind)) for (const p of modelParts("ware", "canLid")!) out.push({ geo: p.geometry, mat: map[p.name] ?? p.material, m: at(0, 0.112, -0.031) });
    return out;
  }
  if (isCan(kind)) return [
    { geo: new THREE.CylinderGeometry(0.037, 0.037, 0.105, 16), mat: [L.canLabels[kind], L.steel, L.steel], m: at(0, 0.0525, 0) },
    { geo: new THREE.TorusGeometry(0.009, 0.0025, 5, 10), mat: L.ring, m: at(0, 0.109, 0.02, Math.PI / 2) },
  ];
  if (isCandy(kind) && modelParts("gearkit", "candyBar")) {
    // Lying ones as they are; bars, cups and tins stood up on an edge, their picture facing out (+z).
    const info = CANDY_INFO[kind], map = candyMats(L, kind), node = CANDY_NODE[info.shape as keyof typeof CANDY_NODE] ?? "candyBar";
    const [, bh, bd] = info.shape === "tin" ? [0.07, 0.024, 0.045] : info.shape === "cups" ? [0.1, 0.022, 0.06] : [0.14, 0.018, 0.05];
    const m = info.shape === "pop" || info.shape === "bag" ? at(0, 0, 0) : at(0, bd / 2, -bh / 2, Math.PI / 2);
    return modelParts("gearkit", node)!.map((p) => ({ geo: p.geometry, mat: map[p.name] ?? p.material, m }));
  }
  if (isCandy(kind)) {
    const info = CANDY_INFO[kind], w = L.wrappers[kind];
    if (info.shape === "pop") return [{ geo: new THREE.CylinderGeometry(0.003, 0.003, 0.1, 5), mat: L.stick, m: at(0, 0.05, 0) }, { geo: new THREE.SphereGeometry(0.024, 12, 8), mat: L.pop[0]!, m: at(0, 0.115, 0, 0, 0, 0, 1, 1, 0.5) }];
    if (info.shape === "bag") return [{ geo: new THREE.SphereGeometry(0.06, 12, 8), mat: w, m: at(0, 0.06, 0, 0, 0, 0, 1, 1, 0.35) }];
    // Bars, cups and tins stand up on their edge facing out, in a row.
    const [bw, bh, bd] = info.shape === "tin" ? [0.07, 0.045, 0.024] : info.shape === "cups" ? [0.1, 0.06, 0.022] : [0.14, 0.05, 0.018];
    return [{ geo: new THREE.BoxGeometry(bw, bh, bd), mat: w, m: at(0, bh / 2, 0) }];
  }
  switch (kind) {
    case "pot": return [
      { geo: vessels().pot, mat: L.pot2, m: at(0, 0, 0) },
      { geo: new THREE.TorusGeometry(0.032, 0.007, 6, 12, Math.PI), mat: L.handle, m: at(0.108, 0.118, 0, 0, Math.PI / 2, 0).multiply(at(0, 0, 0, Math.PI / 2)) },
      { geo: new THREE.TorusGeometry(0.032, 0.007, 6, 12, Math.PI), mat: L.handle, m: at(-0.108, 0.118, 0, 0, -Math.PI / 2, 0).multiply(at(0, 0, 0, Math.PI / 2)) },
    ];
    case "pan": return [
      { geo: vessels().panOut, mat: L.pot2, m: at(0, 0, 0) },
      { geo: vessels().panIn, mat: L.panDark, m: at(0, 0, 0) },
      { geo: new THREE.BoxGeometry(0.19, 0.02, 0.028), mat: L.handle, m: at(0.25, 0.058, 0, 0, 0, 0.16) },
    ];
    case "plate": return [{ geo: new THREE.CylinderGeometry(0.12, 0.085, 0.016, 24), mat: L.porcelain, m: at(0, 0.008, 0) }, { geo: new THREE.RingGeometry(0.108, 0.115, 24), mat: L.rim, m: at(0, 0.0165, 0, -Math.PI / 2) }];
    case "bowl": return [{ geo: vessels().bowl, mat: L.porcelain2, m: at(0, 0, 0) }];
    case "cup": return [{ geo: vessels().cup, mat: L.mug2, m: at(0, 0, 0) }, { geo: vessels().mugHandle, mat: L.mug, m: at(0.043, 0.05, 0, 0, 0, -Math.PI * 0.625) }];
    case "glass": return [{ geo: vessels().glass, mat: L.clear, m: at(0, 0, 0) }];
    case "silverware": return [-0.03, 0, 0.03].map((x) => ({ geo: new THREE.BoxGeometry(0.012, 0.16, 0.004), mat: L.steel, m: at(x, 0.08, 0) }));
  }
  return [];
}

/** The grocery's pantry and kitchenware shelves, stocked: a section of each thing on each face, four levels (each
 * kind's parts drawn all at once). */
export function PantryShelf({ tag, w, d, frame }: { tag: string; w: number; d: number; frame: THREE.Material }) {
  const levels = [0.12, 0.55, 1.0, 1.45];
  const secs = useMemo(() => shelfSections(tag, w), [tag, w]);
  const meshes = useMemo(() => {
    const out: THREE.InstancedMesh[] = [];
    for (const sec of secs) {
      const span = sec.u1 - sec.u0, step = sec.kind === "pot" || sec.kind === "pan" ? 0.3 : isCan(sec.kind) ? 0.082 : sec.kind === "plate" || sec.kind === "bowl" ? 0.26 : 0.11;
      const per = Math.max(1, Math.floor((span - 0.04) / step)), stack = sec.kind === "plate" ? 4 : sec.kind === "bowl" ? 2 : 1, rise = sec.kind === "plate" ? 0.018 : 0.05;
      const places: THREE.Matrix4[] = [];
      for (const y of levels) for (let i = 0; i < per; i++) for (let k = 0; k < stack; k++) {
        const x = sec.u0 + 0.02 + (i + 0.5) * (span - 0.04) / per, z = sec.side * d / 4;
        places.push(at(x, y + 0.016 + k * rise, z, 0, sec.side > 0 ? 0 : Math.PI));
      }
      for (const part of partsOf(sec.kind)) {
        const im = new THREE.InstancedMesh(part.geo, part.mat, places.length);
        places.forEach((pm, i) => im.setMatrixAt(i, pm.clone().multiply(part.m)));
        im.castShadow = false; out.push(im);
      }
    }
    return out;
  }, [secs, d]);
  // (The materials are shared and kept; the geometries are this shelf's.)
  useEffect(() => () => meshes.forEach((im) => { if (!im.geometry.userData["shared"]) im.geometry.dispose(); im.dispose(); }), [meshes]);
  return <group>
    <mesh position={[0, 0.9, 0]} material={frame}><boxGeometry args={[w, 1.8, 0.04]} /></mesh>
    {/* (The kitchenware shelf stands against the pantry's end: that one panel divides them.) */}
    {[-1, 1].filter((s) => !(tag === "kitchenware" && s < 0)).map((s) => <mesh key={s} position={[s * w / 2, 0.9, 0]} material={frame}><boxGeometry args={[0.04, 1.8, d]} /></mesh>)}
    {levels.map((y) => <mesh key={y} position={[0, y, 0]} material={frame}><boxGeometry args={[w, 0.03, d]} /></mesh>)}
    {meshes.map((im, i) => <primitive key={i} object={im} />)}
  </group>;
}
void WARES;
