import { PantryItem } from "./PantryModels";
import { CANDIES, CANDY_INFO, CANS, WARES, isCandy, isWare } from "./pantry";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { handWorld } from "./arms";
import { canInteractScooter, floorHeight, nearestBenchSeat } from "./config";
import { InteractionPrompt } from "./InteractionPrompt";
import { ITEMS, isBikeKey, isCarKey, emptyBase, isEmptyKind, isTrashKind, itemInfo, trashShape, type ItemKind } from "./inventory";
import { INV_TIME, USE_SECONDS, dropHeld, groundAimBox, groundTarget, heldKind, pickUpNear, stepInventory, consumeHeld, inHandUse } from "./invRuntime";
import type { GameState } from "./state";

export type Thing = ItemKind | "bottle" | "can" | "mealFood" | "mealDrink";
/** What a thing is drawn as (a restaurant meal from the fridge: a take-out box, or a cup). */
// (An empty looks as it did full: a can just the same; the water bottle without its water; a juice bottle without
// its juice — the same cap and label.)
const shownAs = (k: Thing): Thing => (isCarKey(k) ? "carKey" : isBikeKey(k) ? "bikeKey" : typeof k === "string" && k.startsWith("meal:") ? (itemInfo(k as ItemKind).use === "drink" ? "mealDrink" : "mealFood") : (CANS as readonly string[]).includes(k as string) ? "can" : isEmptyKind(k) ? (k === "empty:water" ? "bottle" : k === "empty:orangeJuice" || k === "empty:appleJuice" ? k : emptyBase(k)) : k);
/** Held round its middle (a bottle) or lower (a can): how far down the hand's hold is. */
const bottleLike = (k: Thing | null) => k === "water" || k === "bottle" || k === "orangeJuice" || k === "appleJuice" || k === "empty:orangeJuice" || k === "empty:appleJuice";
const canLike = (k: Thing | null) => k === "cola" || k === "lemonSoda" || k === "energy" || k === "can";

/**
 * A white plastic bag of groceries: a soft pear-shaped body, rounder at the bottom where the shopping sits, gathered
 * up at the top into one looped handle (a flat band). It fills out with what's in it. Origin at the top of the loop
 * (where a hand holds it).
 */
const BAG_PROFILE: [number, number][] = [[0.001, -0.43], [0.06, -0.426], [0.105, -0.41], [0.137, -0.38], [0.152, -0.335], [0.15, -0.29], [0.136, -0.245], [0.114, -0.205], [0.092, -0.172], [0.074, -0.15], [0.058, -0.136], [0.03, -0.128], [0.001, -0.126]];
const bagBody = new THREE.LatheGeometry(BAG_PROFILE.map(([x, y]) => new THREE.Vector2(x, y)), 24);
const bagLoop = new THREE.TorusGeometry(0.072, 0.014, 8, 28);
export function GroceryBagModel({ items, looks }: { items: number; looks: Looks }) {
  const fill = Math.min(1, items / 8), wide = 0.86 + 0.16 * fill;
  return <group>
    {/* The body (squashed front to back like a real bag), sagging a little lower when full. */}
    <mesh material={looks.bag} geometry={bagBody} position={[0, -0.01 * fill, 0]} scale={[wide, 1 + 0.03 * fill, wide * 0.78]} castShadow />
    {/* The handle: one loop rising from the gathered top, a flat band. */}
    <mesh material={looks.bag} geometry={bagLoop} position={[0, -0.075, 0]} scale={[0.95, 1.05, 0.45]} castShadow />
  </group>;
}

/** Shared looks for the things kept in an inventory. */
export function useLooks() {
  return useMemo(() => ({
    phone: new THREE.MeshStandardMaterial({ color: "#16171c", roughness: 0.35, metalness: 0.4 }),
    screen: new THREE.MeshBasicMaterial({ color: "#3d6fd6", toneMapped: false }),
    bottle: new THREE.MeshPhysicalMaterial({ color: "#bfe3ff", roughness: 0.1, transmission: 0.6, transparent: true, opacity: 0.65, thickness: 0.02 }),
    water: new THREE.MeshStandardMaterial({ color: "#6fb6ff", transparent: true, opacity: 0.55, roughness: 0.1 }),
    // Juices (a bottle, the juice showing through), sodas and the energy drink (cans), an empty can.
    juiceOrange: new THREE.MeshStandardMaterial({ color: "#ff9a1f", roughness: 0.3, transparent: true, opacity: 0.92 }),
    juiceApple: new THREE.MeshStandardMaterial({ color: "#e8b53c", roughness: 0.3, transparent: true, opacity: 0.9 }),
    labelOrange: new THREE.MeshStandardMaterial({ color: "#ffd166", roughness: 0.6 }),
    labelApple: new THREE.MeshStandardMaterial({ color: "#8ac34a", roughness: 0.6 }),
    capOrange: new THREE.MeshStandardMaterial({ color: "#f07f12", roughness: 0.5 }),
    capApple: new THREE.MeshStandardMaterial({ color: "#3f8f2f", roughness: 0.5 }),
    cola: new THREE.MeshStandardMaterial({ color: "#c81d25", roughness: 0.3, metalness: 0.5 }),
    sodaLemon: new THREE.MeshStandardMaterial({ color: "#f2e14b", roughness: 0.3, metalness: 0.5 }),
    energyCan: new THREE.MeshStandardMaterial({ color: "#16181d", roughness: 0.3, metalness: 0.6 }),
    bandWhite: new THREE.MeshStandardMaterial({ color: "#f6f6f4", roughness: 0.4, metalness: 0.3 }),
    bandGreen: new THREE.MeshStandardMaterial({ color: "#3fa34d", roughness: 0.4, metalness: 0.3 }),
    bandVolt: new THREE.MeshStandardMaterial({ color: "#7dff3a", roughness: 0.35, emissive: new THREE.Color("#2f7a10"), emissiveIntensity: 0.4 }),
    canTop: new THREE.MeshStandardMaterial({ color: "#c9cdd2", roughness: 0.25, metalness: 0.85 }),
    cap: new THREE.MeshStandardMaterial({ color: "#1f5fbf", roughness: 0.5 }),
    label: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.6 }),
    apple: new THREE.MeshStandardMaterial({ color: "#c8202a", roughness: 0.45 }),
    stem: new THREE.MeshStandardMaterial({ color: "#5a3a1e", roughness: 0.8 }),
    leaf: new THREE.MeshStandardMaterial({ color: "#3f8f2f", roughness: 0.6 }),
    banana: new THREE.MeshStandardMaterial({ color: "#f3d23b", roughness: 0.55 }),
    orange: new THREE.MeshStandardMaterial({ color: "#f28a1a", roughness: 0.75 }),
    key: new THREE.MeshStandardMaterial({ color: "#d9b44a", roughness: 0.3, metalness: 0.85 }),
    pear: new THREE.MeshStandardMaterial({ color: "#b5c94a", roughness: 0.55 }),
    kiwi: new THREE.MeshStandardMaterial({ color: "#7a5a33", roughness: 0.95 }),
    plum: new THREE.MeshStandardMaterial({ color: "#5b2a5e", roughness: 0.35 }),
    grape: new THREE.MeshStandardMaterial({ color: "#6b2d6b", roughness: 0.35 }),
    peach: new THREE.MeshStandardMaterial({ color: "#f6a57a", roughness: 0.7 }),
    bag: new THREE.MeshStandardMaterial({ color: "#f7f7f5", roughness: 0.55, transparent: true, opacity: 0.93, side: THREE.DoubleSide }),
  }), []);
}
export type Looks = ReturnType<typeof useLooks>;

/** One thing, modelled at life size with its origin where a hand holds it (or where it rests on the ground). */
export function ItemModel({ kind, looks, empty = false }: { kind: Thing; looks: Looks; empty?: boolean }) {
  switch (kind) {
    case "phone": return <group>
      <mesh material={looks.phone}><boxGeometry args={[0.072, 0.15, 0.009]} /></mesh>
      <mesh material={looks.screen} position={[0, 0.004, 0.0048]}><planeGeometry args={[0.064, 0.13]} /></mesh>
    </group>;
    case "water": case "bottle": return <group>
      <mesh material={looks.bottle} position={[0, 0.06, 0]}><cylinderGeometry args={[0.032, 0.032, 0.17, 14]} /></mesh>
      <mesh material={looks.bottle} position={[0, 0.165, 0]}><cylinderGeometry args={[0.013, 0.032, 0.04, 14]} /></mesh>
      <mesh material={looks.cap} position={[0, 0.192, 0]}><cylinderGeometry args={[0.014, 0.014, 0.018, 10]} /></mesh>
      <mesh material={looks.label} position={[0, 0.06, 0]}><cylinderGeometry args={[0.0335, 0.0335, 0.06, 14, 1, true]} /></mesh>
      {!empty && kind === "water" && <mesh material={looks.water} position={[0, 0.045, 0]}><cylinderGeometry args={[0.029, 0.029, 0.13, 12]} /></mesh>}
    </group>;
    case "orangeJuice": case "appleJuice": case "empty:orangeJuice": case "empty:appleJuice": {
      const o = kind === "orangeJuice" || kind === "empty:orangeJuice", none = empty || kind.startsWith("empty:");
      return <group>
        <mesh material={looks.bottle} position={[0, 0.06, 0]}><cylinderGeometry args={[0.032, 0.032, 0.17, 14]} /></mesh>
        <mesh material={looks.bottle} position={[0, 0.165, 0]}><cylinderGeometry args={[0.015, 0.032, 0.04, 14]} /></mesh>
        <mesh material={o ? looks.capOrange : looks.capApple} position={[0, 0.192, 0]}><cylinderGeometry args={[0.017, 0.017, 0.02, 10]} /></mesh>
        {!none && <mesh material={o ? looks.juiceOrange : looks.juiceApple} position={[0, 0.055, 0]}><cylinderGeometry args={[0.029, 0.029, 0.15, 12]} /></mesh>}
        <mesh material={o ? looks.labelOrange : looks.labelApple} position={[0, 0.06, 0]}><cylinderGeometry args={[0.0335, 0.0335, 0.07, 14, 1, true]} /></mesh>
        <mesh material={o ? looks.orange : looks.apple} position={[0, 0.06, 0.034]}><sphereGeometry args={[0.012, 8, 6]} /></mesh>
      </group>;
    }
    case "cola": case "lemonSoda": case "energy": case "can": {
      const body = kind === "cola" ? looks.cola : kind === "lemonSoda" ? looks.sodaLemon : kind === "energy" ? looks.energyCan : looks.canTop;
      const band = kind === "cola" ? looks.bandWhite : kind === "lemonSoda" ? looks.bandGreen : kind === "energy" ? looks.bandVolt : looks.canTop;
      return <group>
        <mesh material={body} position={[0, 0.06, 0]}><cylinderGeometry args={[0.033, 0.033, 0.11, 16]} /></mesh>
        <mesh material={band} position={[0, 0.055, 0]}><cylinderGeometry args={[0.0336, 0.0336, kind === "energy" ? 0.018 : 0.03, 16, 1, true]} /></mesh>
        <mesh material={looks.canTop} position={[0, 0.12, 0]}><cylinderGeometry args={[0.027, 0.033, 0.012, 16]} /></mesh>
        <mesh material={looks.canTop} position={[0, 0.0, 0]}><cylinderGeometry args={[0.033, 0.028, 0.01, 16]} /></mesh>
      </group>;
    }
    case "apple": return <group>
      <mesh material={looks.apple} position={[0, 0.04, 0]} scale={[1, 0.92, 1]}><sphereGeometry args={[0.042, 16, 12]} /></mesh>
      <mesh material={looks.stem} position={[0, 0.083, 0]} rotation-z={0.25}><cylinderGeometry args={[0.003, 0.003, 0.022, 5]} /></mesh>
      <mesh material={looks.leaf} position={[0.012, 0.086, 0]} rotation-z={-0.9} scale={[1, 0.4, 0.6]}><sphereGeometry args={[0.012, 8, 6]} /></mesh>
    </group>;
    case "banana": return <group rotation-z={Math.PI / 2}>
      <mesh material={looks.banana} position={[0.07, 0, 0]} rotation-z={Math.PI / 2}><torusGeometry args={[0.07, 0.018, 8, 16, Math.PI * 0.7]} /></mesh>
      <mesh material={looks.stem} position={[0.07 + 0.07 * Math.cos(Math.PI * 0.7 + Math.PI / 2), 0.07 * Math.sin(Math.PI * 0.7 + Math.PI / 2), 0]}><sphereGeometry args={[0.009, 6, 6]} /></mesh>
    </group>;
    case "pear": return <group>
      <mesh material={looks.pear} position={[0, 0.035, 0]}><sphereGeometry args={[0.04, 14, 10]} /></mesh>
      <mesh material={looks.pear} position={[0, 0.08, 0]}><sphereGeometry args={[0.026, 12, 8]} /></mesh>
      <mesh material={looks.stem} position={[0, 0.112, 0]} rotation-z={0.3}><cylinderGeometry args={[0.003, 0.003, 0.02, 5]} /></mesh>
    </group>;
    case "kiwi": return <group>
      <mesh material={looks.kiwi} position={[0, 0.03, 0]} rotation-z={Math.PI / 2} scale={[1.2, 0.88, 0.88]}><sphereGeometry args={[0.032, 14, 10]} /></mesh>
    </group>;
    case "plum": return <group>
      <mesh material={looks.plum} position={[0, 0.032, 0]} scale={[1, 1.05, 0.95]}><sphereGeometry args={[0.032, 14, 10]} /></mesh>
      <mesh material={looks.stem} position={[0, 0.067, 0]} rotation-z={0.2}><cylinderGeometry args={[0.002, 0.002, 0.014, 4]} /></mesh>
    </group>;
    case "grape": return <group>
      {[[0, 0.1, 0], [-0.018, 0.08, 0.01], [0.018, 0.08, -0.008], [0, 0.075, 0.02], [-0.01, 0.055, -0.012], [0.012, 0.052, 0.01], [0, 0.032, 0]].map(([x, y, z], i) => <mesh key={i} material={looks.grape} position={[x!, y!, z!]}><sphereGeometry args={[0.014, 8, 6]} /></mesh>)}
      <mesh material={looks.stem} position={[0, 0.118, 0]}><cylinderGeometry args={[0.002, 0.002, 0.02, 4]} /></mesh>
    </group>;
    case "peach": return <group>
      <mesh material={looks.peach} position={[0, 0.038, 0]}><sphereGeometry args={[0.04, 14, 10]} /></mesh>
    </group>;
    case "orange": return <group>
      <mesh material={looks.orange} position={[0, 0.04, 0]}><icosahedronGeometry args={[0.04, 2]} /></mesh>
      <mesh material={looks.leaf} position={[0, 0.079, 0]}><sphereGeometry args={[0.006, 6, 6]} /></mesh>
    </group>;
    case "mealFood": return <group>
      <mesh position={[0, 0.045, 0]}><boxGeometry args={[0.13, 0.08, 0.1]} /><meshStandardMaterial color="#d8c39a" roughness={0.8} /></mesh>
      <mesh position={[0, 0.087, 0]}><boxGeometry args={[0.132, 0.006, 0.102]} /><meshStandardMaterial color="#c4ab7c" roughness={0.8} /></mesh>
    </group>;
    case "mealDrink": return <group>
      <mesh position={[0, 0.07, 0]}><cylinderGeometry args={[0.04, 0.032, 0.14, 14]} /><meshStandardMaterial color="#f2efe8" roughness={0.6} /></mesh>
      <mesh position={[0, 0.143, 0]}><cylinderGeometry args={[0.042, 0.042, 0.008, 14]} /><meshStandardMaterial color="#c8202a" roughness={0.5} /></mesh>
      <mesh position={[0.012, 0.19, 0]} rotation-z={0.15}><cylinderGeometry args={[0.004, 0.004, 0.09, 6]} /><meshStandardMaterial color="#ffffff" /></mesh>
    </group>;
    case "key": return <group rotation-z={Math.PI / 2}>
      <mesh material={looks.key}><torusGeometry args={[0.016, 0.005, 8, 16]} /></mesh>
      <mesh material={looks.key} position={[0.045, 0, 0]}><boxGeometry args={[0.06, 0.008, 0.004]} /></mesh>
      <mesh material={looks.key} position={[0.068, -0.007, 0]}><boxGeometry args={[0.008, 0.012, 0.004]} /></mesh>
    </group>;
    case "carKey": return <group rotation-z={Math.PI / 2}>
      <mesh position={[0.004, 0, 0]}><boxGeometry args={[0.034, 0.05, 0.013]} /><meshStandardMaterial color="#1f2226" roughness={0.45} /></mesh>
      <mesh position={[0.004, 0.008, 0.007]}><cylinderGeometry args={[0.006, 0.006, 0.002, 12]} /><meshStandardMaterial color="#8d959e" metalness={0.5} roughness={0.4} /></mesh>
      <mesh material={looks.key} position={[0.045, 0, 0]}><boxGeometry args={[0.05, 0.009, 0.003]} /></mesh>
    </group>;
    case "bikeKey": return <group rotation-z={Math.PI / 2}>
      <mesh position={[0.004, 0, 0]}><boxGeometry args={[0.03, 0.042, 0.012]} /><meshStandardMaterial color="#b3261e" roughness={0.45} /></mesh>
      <mesh material={looks.key} position={[0.042, 0, 0]}><boxGeometry args={[0.045, 0.009, 0.003]} /></mesh>
    </group>;
    default: return <PantryItem kind={kind} />;
  }
}

/**
 * The inventory in the world: Q and E for what's in the hand and on the ground, the thing held in the right hand
 * (it follows the hand: carried at the waist, lifted to the mouth to eat or drink, held up when the phone is open),
 * and things lying on the ground.
 */
/**
 * What a player's hands show (for the others in a room): the right hand (the thing out of the inventory, trash, a
 * store item, or kitchenware off an apartment floor), the left (a store item or kitchenware), the grocery bag (how full)
 * and the store basket (with what's in it). Restaurant food is shared by the restaurant itself; kitchenware up on
 * an apartment floor by the kitchen.
 */
export type HeldWire = { r: string | null; l: string | null; bag: number; bk: [string, number, number, number, number][] | null; /** Drinking from that hand right now. */ dr?: "l" | "r" };

/** How far a drink is tipped up to the mouth `t` seconds into drinking it (0..1): lifted upright first, tipped while
 * sipping, upright again before it comes down — as in the restaurants. */
export function drinkTip(t: number, T = USE_SECONDS) {
  // (The same timing as the arm's lift in Player: up over 0.6 s, tipped from 0.5 s, down over the last 0.6 s.)
  const sm = (x: number) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };
  const up = Math.min(sm(t / 0.6), 1 - sm((t - (T - 0.6)) / 0.6));
  return up * Math.min(1, Math.max(0, (t - 0.5) / 0.5));
}
const heights = new Map<string, number>();
/** A drink's height (its opening above its base), as measured once it's been drawn; a guess until then. */
export const drinkHeight = (kind: string) => heights.get(kind) ?? (kind === "cola" || kind === "lemonSoda" || kind === "energy" || kind === "can" ? 0.12 : 0.24);
/**
 * A bottle or can (`g`, its base at its origin, already at the hand and upright) tipped back toward the face by
 * `tip`: its opening at the lips, the bottom out in front — exactly the restaurants' way of drinking.
 */
export function tipToMouth(g: THREE.Object3D, kind: string, head: THREE.Object3D, yaw: number, tip: number) {
  let h = heights.get(kind);
  if (h === undefined) {
    // (Only what shows: a hand's group can hold every kind of thing, all but one hidden.)
    g.updateMatrixWorld(true);
    const b = new THREE.Box3(), seen = (o: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q && q !== g.parent; q = q.parent) if (!q.visible) return false; return true; };
    g.traverse((o) => { if (o instanceof THREE.Mesh && seen(o)) b.expandByObject(o, true); });
    h = b.isEmpty() ? 0.2 : Math.max(0.05, b.max.y - g.position.y); heights.set(kind, h);
  }
  if (tip <= 0) return;
  const th = 1.15 * tip, fx = Math.sin(yaw), fz = Math.cos(yaw);
  g.quaternion.setFromEuler(new THREE.Euler(-th, yaw, 0, "YXZ"));
  head.updateWorldMatrix(true, false);
  const mouth = head.localToWorld(new THREE.Vector3(0, -0.06, 0.15));
  const top = new THREE.Vector3(0, h * Math.cos(th), -h * Math.sin(th)).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const atMouth = mouth.add(new THREE.Vector3(fx * 0.015, 0, fz * 0.015)).sub(top);
  g.position.lerp(atMouth, tip);
}
export function heldWire(state: GameState): HeldWire {
  if (state.home || state.accident || state.health <= 0) return { r: null, l: null, bag: -1, bk: null };
  const offFloor = !state.level || state.level.floor < 2, kh = state.life.kitchen.hands;
  const r0 = state.heldTrash ?? heldKind(state) ?? (state.storeHands.right?.kind ?? null) ?? (offFloor && kh.right ? kh.right.ware as Thing : null);
  const l0 = state.heldTrashL ?? state.storeHands.left?.kind ?? (offFloor && kh.left ? kh.left.ware as Thing : null);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return {
    r: r0 ? shownAs(r0 as Thing) : null, l: l0 ? shownAs(l0 as Thing) : null,
    bag: state.groceryBag ? state.groceryBag.length : -1,
    bk: state.basketShown ? state.basketShown.map((i) => [i.kind, r2(i.x), r2(i.y), r2(i.z), r2(i.rot)]) : null,
    ...(state.invAct?.kind === "drink" ? { dr: state.invAct.fromHand === "left" ? "l" as const : "r" as const } : {}),
  };
}
export function InventoryWorld({ state }: { state: GameState }) {
  const looks = useLooks();
  const held = useRef<THREE.Group>(null);
  const shown = useRef<Thing | null>(null);
  const kinds = useMemo(() => ["phone", "water", "bottle", "can", "orangeJuice", "appleJuice", "empty:orangeJuice", "empty:appleJuice", "cola", "lemonSoda", "energy", "apple", "banana", "orange", "pear", "kiwi", "plum", "grape", "peach", "key", "carKey", "bikeKey", ...CANDIES, ...WARES, "mealFood", "mealDrink"] as Thing[], []);
  const parts = useRef<Map<Thing, THREE.Group>>(new Map());
  // The left hand: something taken off the grocery store's shelves (or bought, with no room in the inventory).
  const heldL = useRef<THREE.Group>(null), partsL = useRef<Map<Thing, THREE.Group>>(new Map()), shownL = useRef<Thing | null>(null);
  const ground = useRef<THREE.Group>(null);
  const bagHeld = useRef<THREE.Group>(null), bagCount = useRef(-1);
  const [, rerender] = useState(0);
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), q: new THREE.Quaternion(), e: new THREE.Euler() }), []);

  // Before the food's own Q and E (which would take the press otherwise).
  useFrame(() => {
    // (With kitchen things in hand, Q is the kitchen's: pour, to the sink, to the table.)
    // Kitchenware: in your own apartment a pot, plate or cup taken out of the inventory is in your hand the kitchen's
    // way (E puts a pot on the stove, a plate on the table…); anywhere else an empty one is held like anything else.
    const kh = state.life.kitchen.hands, home = state.life.home, inv = state.life.inventory;
    const atHome = !!home && state.level?.building === home.building && state.level?.floor === home.floor;
    const heldNow = state.heldSlot !== null ? inv[state.heldSlot] ?? null : null;
    // (Kitchenware never stays in the inventory: one an old save kept there goes into your hand when taken out,
    // wherever you are — kitchenware is only ever carried.)
    if (heldNow && isWare(heldNow) && !kh.right && !state.invAct) { kh.right = { ware: heldNow, food: null, dirty: false }; inv[state.heldSlot!] = null; state.heldSlot = null; }
    void atHome;
    // (The kitchen's own Q — pour, to the sink, to the table — came first; if it did nothing, Q puts it down.)
    const kitchenEmpty = !!((kh.right && !kh.right.food) || (kh.left && !kh.left.food));
    if (state.dropQueued && (state.heldTrash || state.heldTrashL || state.heldSlot !== null || kitchenEmpty || state.storeHands.left?.paid || state.storeHands.right?.paid || (state.groceryBag && !state.groceryBasket))) { if (dropHeld(state)) state.dropQueued = false; }
    if (state.interactQueued && !state.scooter.riding && pickUpNear(state)) state.interactQueued = false;
    stepInventory(state);
  }, -0.8);
  // The DRINK / EAT button (F): the drink or the food in hand, whatever's nearby (not on the bike). E doesn't eat.
  // Empties let go of over a bin: each falls from the hand into it (gravity, a little tumble), then is gone.
  const drops = useRef<(THREE.Group | null)[]>([]);
  const dropShown = useRef<(Thing | null)[]>([]);
  useFrame(() => {
    const now = state.simulationTime;
    state.trashDrops = state.trashDrops.filter((d) => now - d.at < 2);
    for (let i = 0; i < 2; i++) {
      const g = drops.current[i], d = state.trashDrops[i];
      if (!g) continue;
      if (!d) { g.visible = false; continue; }
      const kind = shownAs(d.kind), t = Math.max(0, now - d.at), fall = Math.sqrt(Math.max(0.02, 2 * (d.from[1] - d.to[1]) / 9.8)), k = Math.min(1, t / fall);
      if (dropShown.current[i] !== kind) { dropShown.current[i] = kind; g.children.forEach((c) => { c.visible = c.userData["kind"] === kind; }); }
      g.visible = t < fall + 0.8;
      // Straight down, drawn in toward the middle of the bin's mouth; it lands on the bottom and lies there a moment.
      g.position.set(d.from[0] + (d.to[0] - d.from[0]) * k, Math.max(d.to[1], d.from[1] - 0.07 - 4.9 * t * t), d.from[2] + (d.to[2] - d.from[2]) * k);
      g.rotation.set(Math.min(1, t / fall) * 1.3, state.rotY, Math.min(1, t / fall) * 0.6, "YXZ");
    }
  });

  useFrame(() => {
    if (!state.drinkQueued) return;
    state.drinkQueued = false;
    const u = inHandUse(state);
    if (u) consumeHeld(state, u);
  });

  useFrame(() => {
    // What the right hand shows: the thing out, or trash, or (while picking up) nothing until it's in hand.
    const act = state.invAct;
    // (Kitchenware in hand: the apartment's kitchen draws it up on an apartment floor; anywhere else, here.)
    const offFloor = !state.level || state.level.floor < 2, khr = state.life.kitchen.hands;
    let kind: Thing | null = state.heldTrash ?? heldKind(state) ?? (state.storeHands.right?.kind ?? null) ?? (offFloor && khr.right ? khr.right.ware as Thing : null);
    if (kind) kind = shownAs(kind);
    if (act?.kind === "pickup" && act.done && isTrashKind(act.item) && !act.left) kind = shownAs(act.item);
    // To or from the desk: the thing is in the hand until it's set down, or once it's taken.
    if (act?.desk && (act.kind === "drop" ? !act.done : act.done)) kind = shownAs(act.item as Thing);
    const fore = state.avatar.body[11];
    const g = held.current;
    if (g) {
      const visible = !!kind && !!fore && !state.home && !state.accident && state.health > 0;
      g.visible = visible;
      if (visible && fore) {
        if (shown.current !== kind) { shown.current = kind; parts.current.forEach((p, k) => { p.visible = k === kind; }); }
        fore.updateWorldMatrix(true, false);
        handWorld(fore, g.position);
        // Upright and facing the way the body faces; the phone tips back toward the face; a drink tips to the
        // mouth while sipping.
        let tipX = 0;
        if (kind === "phone") tipX = -0.55;
        // The phone's screen faces the character (turned round); the key points forward, out of the hand.
        let turn = 0;
        if (kind === "phone") turn = Math.PI;
        if (kind === "key" || isBikeKey(kind) || isCarKey(kind)) tipX = Math.PI / 2;
        tmp.e.set(tipX, state.rotY + turn, 0, "YXZ");
        g.quaternion.setFromEuler(tmp.e);
        g.scale.setScalar(kind === "key" || isBikeKey(kind) || isCarKey(kind) ? 1.7 : 1);
        // The key's ring between the fingers, its blade out in front of the hand (not floating away from it).
        if (kind === "key" || isBikeKey(kind) || isCarKey(kind)) { g.position.x += Math.sin(state.rotY) * 0.035; g.position.z += Math.cos(state.rotY) * 0.035; g.position.y -= 0.01; }
        // A bottle is held round its middle; fruit and keys sit in the palm.
        if (bottleLike(kind)) g.position.y -= 0.07;
        if (canLike(kind)) g.position.y -= 0.05;
        if (kind === "phone") g.position.y += 0.05;
        // Candy: held up in the fingers, the wrapper toward the face (a bar stands on its end).
        if (kind && isCandy(kind)) { g.position.y -= 0.03; if (CANDY_INFO[kind].shape !== "pop" && CANDY_INFO[kind].shape !== "bag") { tmp.e.set(-Math.PI / 2 + 0.35, state.rotY, 0, "YXZ"); g.quaternion.setFromEuler(tmp.e); } }
        // Drinking: tipped back to the face, the opening at the lips (as in the restaurants).
        const head = state.avatar.body[3];
        if (act && act.kind === "drink" && act.fromHand !== "left" && kind && head) tipToMouth(g, kind, head, state.rotY, drinkTip(state.simulationTime - act.at));
      }
    }
    {
      const khl = state.life.kitchen.hands.left, offF = !state.level || state.level.floor < 2;
      const gl = heldL.current, foreL0 = state.avatar.body[9];
      // (An empty picked up into the left hand shows once it's in hand.)
      const actP = state.invAct, pickingL = actP?.kind === "pickup" && actP.left && actP.done ? shownAs(actP.item as Thing) : null;
      const k = (state.heldTrashL ? shownAs(state.heldTrashL) : null) ?? pickingL ?? (state.storeHands.left ? shownAs(state.storeHands.left.kind) : offF && khl ? khl.ware as Thing : null);
      if (gl) {
        const vis = !!k && !!foreL0 && !state.home && !state.accident && state.health > 0;
        gl.visible = vis;
        if (vis && foreL0 && k) {
          if (shownL.current !== k) { shownL.current = k; partsL.current.forEach((p, kk) => { p.visible = kk === k; }); }
          foreL0.updateWorldMatrix(true, false); handWorld(foreL0, gl.position);
          tmp.e.set(0, state.rotY, 0, "YXZ"); gl.quaternion.setFromEuler(tmp.e);
          if (bottleLike(k)) gl.position.y -= 0.07;
          if (canLike(k)) gl.position.y -= 0.05;
          if (isCandy(k)) gl.position.y -= 0.03;
          const actL = state.invAct, headL = state.avatar.body[3];
          if (actL && actL.kind === "drink" && actL.fromHand === "left" && headL) tipToMouth(gl, k, headL, state.rotY, drinkTip(state.simulationTime - actL.at));
        }
      }
    }
    // A bag of groceries in the left hand (held by its handles).
    const bg = bagHeld.current, foreL = state.avatar.body[9];
    if (bg) {
      const bagAct = act && act.item === "groceryBag" && (act.kind === "drop" ? act.done : !act.done);
      const show = !!state.groceryBag && !!foreL && !state.home && !state.accident && state.health > 0 && !bagAct;
      bg.visible = show;
      if (show && foreL) { foreL.updateWorldMatrix(true, false); handWorld(foreL, bg.position); bg.rotation.set(0, state.rotY, 0); }
      const n = state.groceryBag?.length ?? 0;
      if (n !== bagCount.current) { bagCount.current = n; rerender((k) => k + 1); }
    }
    // Things on the ground: shown where they lie (rebuilt only when the list changes).
    const gr = ground.current;
    if (gr) {
      // (Everything put down stays for good; the 40 nearest are drawn, chosen again as you move about.)
      const all = state.groundItems, px = state.pos.x, pz = state.pos.z;
      const items = all.length <= 40 ? all : [...all].sort((p, q) => Math.hypot(p.x - px, p.z - pz) - Math.hypot(q.x - px, q.z - pz)).slice(0, 40);
      const sig = all.length <= 40 ? `${all.length}|${all[0]?.id}` : items.map((g) => g.id).join(",");
      if (gr.userData["sig"] !== sig || gr.userData["count"] === -1) {
        gr.userData["sig"] = sig; gr.userData["count"] = items.length;
        gr.children.forEach((c, i) => {
          const it = items[i];
          c.visible = !!it;
          if (!it) return;
          c.position.set(it.x, (it.y ?? floorHeight(it.x, it.z)) + (it.kind === "groceryBag" ? 0.4 : 0), it.z);
          c.rotation.set(it.kind === "phone" ? -Math.PI / 2 : ["bottle", "water", "can", "orangeJuice", "appleJuice", "cola", "lemonSoda", "energy"].includes(it.kind) || isTrashKind(it.kind) ? Math.PI / 2 : 0, it.yaw, 0, "YXZ");
          if (it.kind === "phone") c.position.y += 0.005;
          (c.children as THREE.Group[]).forEach((m) => { m.visible = m.userData["kind"] === shownAs(it.kind as Thing); });
        });
      }
    }
    // While picking something up, it disappears from the ground at the moment the hand gets there.
    if (act?.kind === "pickup" && act.done && gr) gr.userData["count"] = -1;
    void INV_TIME;
  });

  return <>
    <group ref={held} visible={false}>
      {kinds.map((k) => <group key={k} ref={(el) => { if (el) parts.current.set(k, el); }} visible={false}><ItemModel kind={k} looks={looks} empty={k === "bottle"} /></group>)}
    </group>
    {[0, 1].map((i) => <group key={`drop${i}`} ref={(el) => { drops.current[i] = el; }} visible={false}>
      {kinds.filter((k) => k !== "phone").map((k) => <group key={k} userData={{ kind: k }} visible={false}><ItemModel kind={k} looks={looks} empty={k === "bottle"} /></group>)}
    </group>)}
    <group ref={heldL} visible={false}>
      {kinds.filter((k) => k !== "phone").map((k) => <group key={k} ref={(el) => { if (el) partsL.current.set(k, el); }} visible={false}><ItemModel kind={k} looks={looks} empty={k === "bottle"} /></group>)}
    </group>
    <group ref={bagHeld} visible={false}><GroceryBagModel items={bagCount.current < 0 ? 0 : bagCount.current} looks={looks} /></group>
    <group ref={ground}>
      {Array.from({ length: 40 }, (_, i) => <group key={i} visible={false}>
        {kinds.map((k) => <group key={k} userData={{ kind: k }} visible={false}><ItemModel kind={k} looks={looks} empty={k === "bottle"} /></group>)}
        <group userData={{ kind: "groceryBag" }} visible={false}><GroceryBagModel items={6} looks={looks} /></group>
      </group>)}
    </group>
    <InteractionPrompt state={state} sample={() => {
      if (state.invAct || state.scooter.riding || state.accident) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
      const best = groundTarget(state);
      if (!best) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
      return { visible: true, x: best.x, y: (best.y ?? floorHeight(best.x, best.z)) + (best.kind === "groceryBag" ? 0.5 : 0.32), z: best.z, time: state.simulationTime, box: groundAimBox(best), label: `E  ${isTrashKind(best.kind) ? (trashShape(best.kind) === "can" ? "EMPTY CAN" : "EMPTY BOTTLE") : best.kind === "groceryBag" ? "GROCERIES" : itemInfo(best.kind).name.toUpperCase()}` };
    }} />
  </>;
}
