import { Model, ModelPart } from "./Model";
import { useBuildings } from "./stableBuildings";
import { modelParts, useModelParts } from "./models";
import { LIGHTS_OFF } from "./life";
import { goalEvent } from "./lifeRuntime";
import { pieceByN } from "./clothes";
import { garmentGeometry, garmentMaterial, hangerGeometry } from "./threadsModels";
import { displayFootwear } from "./clothes3d";
import { LAMP, lightFixture, shadowEverything } from "./roomLight";
import { LOBBY_KEYS } from "./Venues";
import { LightPool } from "./LightPool";
import { aimBox, type AimBox } from "./aim";
import { NpcOutfit } from "./Outfit";
import { needFreeHands } from "./handsHeld";
import { SW, landingOpening, stairPlan, type StairPlan } from "./stairs";
import { AptShare, fridgeAt, fridgeOf } from "./aptShare";
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Baked } from "./Baked";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { APT_FLOORS, P_Y, STOREY, aptKey, floorKey, floorName, floorY, freeFloors } from "./apartments";
import { CORE, pAt, pDoorOpen } from "./garage";
import { aptFloor, aptFloorOf, FLOOR_CLEAR, INNER_WALL, WIN, type AptFloor, type AptFurniture } from "./aptRoom";
import { setWindowFloor } from "./lightCut";
import { CharacterBody, useBodyRig } from "./CharacterBody";
import { BUILDING_ENTRANCE, SIDEWALK_H, timeInfo, type Building, type City } from "./config";
import { plan as makePlan, planAt, walkSeg, type GPose, type Plan } from "./groceryRun";
import { InteractionPrompt } from "./InteractionPrompt";
import { heldKind } from "./invRuntime";
import { FRIDGE_DRINKS, FRIDGE_FOOD, fridgeSplit } from "@/components/FridgePanel";
import { CEILING, CHAIR, ENTER, LEAVE, OUTSIDE, TABLE, enterLead, enterPose, leaveLead, leavePose, planSit, toLocal, toWorld, worldYaw, type Reach } from "./restaurantRoom";
import { toast, type GameState, type LiftRiderWire, type Script, type WorldReach } from "./state";
import { handWorld } from "./arms";
import { makeCarpet, makePlanks, scaledPlane } from "./floorTextures";
import { BathroomThings, newBathLink, type BathLink } from "./Bathroom";
import { KitchenRun, type KCtx, type KView } from "./kitchenRun";
import { KitchenThings, type KitchenActor } from "./KitchenThings";
import { newKView } from "./kitchenRun";
import type { Held } from "./kitchen";
/** A player's kitchen doings as sent to the others. */
/** What a player is moving on the floor they're on (everyone there draws it): the hinged doors (apartment `d`,
 *  bedroom `bd`, bathroom `ba`), the fridge `fr` and closet `cl` doors, the bathroom (`bath`: tap, shower, curtain,
 *  sway, flush seconds, paper and how long ago it dropped), the bed sheet (`sh`, while they're in or out of bed) and
 *  the light switches (`lt`: bedroom, bathroom, when last flicked — Date.now()). */
type FloorFx = { d: number; bd: number; ba: number; fr: number; cl: number; bath: { si: number; sh: number; cu: number; sw: number; fl: number; pp: BathLink["paper"]; pa: number } | null; sh: { f: SheetShape; t: SheetShape; k: number; l: SheetLead; li: number } | null; lt: { b: boolean; ba: boolean; l?: boolean; l2?: boolean; lp?: boolean; at: number } | null };
type KShowWire = { fx?: FloorFx; key: string; at: string[]; hands: { left: Held | null; right: Held | null }; v: Partial<Pick<KView, "door" | "lid" | "canOpen" | "canTilt" | "potTilt" | "water" | "stream" | "can" | "washing" | "drying" | "pourK" | "pourInto" | "holdL" | "holdR">> & { tossAge?: number; eat?: { chair: number; age: number; T: number; bites: number } | null } };
import { SHOWER, TOILET, WASH, showerAt, showerSpots, showerView, toiletAt, washAt, washStand, type BathPose } from "./bathMoves";
import { BedSheet, MATTRESS_TOP, PILLOW_TOP, SHEET_NX, SHEET_NZ, sheetGrips, sheetPoint, type SheetLead, type SheetLink, type SheetShape } from "./BedSheet";
import { canSleepAt, hoursTo6, sleepEnergy, wakeElapsed } from "./needs";
import { ItemModel, useLooks } from "./InventoryWorld";
import { CanModel } from "./PantryModels";
import { canByName } from "./pantry";
import { dishModel } from "./dishes";
import { ITEMS, itemInfo, type BaseKind, type ItemKind } from "./inventory";
import { isDrinkName } from "./food";
import { canvas, tex } from "./textures";
import { rayProps, roomProps } from "./props";
import { BULK_H, ROOF_FLOOR, ROOF_UP, RUNG, outZ, roofPlan, rungY, type RoofPlan } from "./roof";
import { inCarAt, inDoorAt, LiftSystem, OPENER_PASS, shaftOf } from "./liftRiders";
import { isMallLift } from "./mall";
import { npcGender } from "./pedestrians";
import { POLES, reachArm } from "./arms";
import { atFloor, CAPACITY, carDir, carFloor, carWorldY, doorsOf, type Car } from "./liftCar";
import { LIFT_DOOR, SHAFT, SHAFT_WALL, setLiftDoor, venueLayout, type VenueLayout } from "./venueRoom";
import { bodyColor } from "@/platform/account";
/** Drawn nowhere (no colour, no depth), but casts shadows. */
const SHADOW_ONLY = new THREE.MeshStandardMaterial({ colorWrite: false, depthWrite: false });
const NO_AUTO_SHADOW = { noShadow: true };

const FH = BUILDING_ENTRANCE.floorHeight;
const UPPER = APT_FLOORS - 1;
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

// ---------- the outside: windows exactly where the apartments' are ----------
/** One face of the upper floors (14 storeys): wall, slab lines, the windows given (u from-to across, sill height);
 * at night the rented floors' windows are lit (most of them), the free ones dark. */
function faceTexture(widthM: number, windows: { u0: number; u1: number; y0: number; y1: number }[], seed: number, lit: Set<number>) {
  const W = 512, R = 64, H = R * UPPER;
  const [c, g] = canvas(W, H);
  const [ce, ge] = canvas(W, H);
  ge.fillStyle = "#000"; ge.fillRect(0, 0, W, H);
  g.fillStyle = "#b8a593"; g.fillRect(0, 0, W, H);
  let r = seed;
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  for (let f = 0; f < UPPER; f++) {
    const top = H - (f + 1) * R;
    g.fillStyle = "rgba(0,0,0,0.12)"; g.fillRect(0, top, W, 3);
    for (const w of windows) {
      const x0 = Math.round(w.u0 * W), x1 = Math.round(w.u1 * W), y0 = top + Math.round((1 - w.y1 / STOREY) * R), y1 = top + Math.round((1 - w.y0 / STOREY) * R);
      g.fillStyle = "#4a3c34"; g.fillRect(x0 - 3, y0 - 3, x1 - x0 + 6, y1 - y0 + 6);
      g.fillStyle = "#6f8796"; g.fillRect(x0, y0, x1 - x0, y1 - y0);
      g.fillStyle = "rgba(255,255,255,0.18)"; g.fillRect(x0, y0, (x1 - x0) * 0.35, y1 - y0);
      g.fillStyle = "#4a3c34"; g.fillRect(Math.round((x0 + x1) / 2) - 1, y0, 2, y1 - y0);
      const on = true, warm = rnd() < 0.5;
      if (lit.has(f + 2) && on) { ge.fillStyle = warm ? "#ffd9a0" : "#fff1d0"; ge.fillRect(x0, y0, x1 - x0, y1 - y0); }
    }
  }
  void widthM;
  const map = tex(c), emissive = tex(ce);
  return { map, emissive };
}

function useFaces(b: Building, layout: VenueLayout, litKey: string, glb: boolean) {
  return useMemo(() => {
    // (With the Blender outside loaded only the roof's material is used: no pictures painted.)
    if (glb) { const none = new THREE.MeshStandardMaterial(); return { front: none, side: none, blank: none, roof: new THREE.MeshStandardMaterial({ color: "#6d6660", roughness: 0.9 }) }; }
    const lit = new Set(litKey ? litKey.split(",").map(Number) : []);
    const floor = aptFloor(b, 2), { width, depth, windowSide: ws } = layout;
    const front = faceTexture(width, floor.front.map((w) => ({ u0: (w.a0 + width / 2) / width, u1: (w.a1 + width / 2) / width, y0: w.y0, y1: 2.35 })), Math.round(Math.abs(b.x * 7 + b.z * 3)) + 1, lit);
    const sideU = (z: number) => (ws === 1 ? -z / depth : (z + depth) / depth);
    const side = faceTexture(depth, floor.side.map((w) => { const [p, q] = [sideU(w.a0), sideU(w.a1)].sort((m, n) => m - n) as [number, number]; return { u0: p, u1: q, y0: w.y0, y1: 2.35 }; }), Math.round(Math.abs(b.x * 3 + b.z * 11)) + 7, lit);
    const blank = faceTexture(width, [], 3, lit);
    const mat = (t: { map: THREE.Texture; emissive: THREE.Texture }) => new THREE.MeshStandardMaterial({ map: t.map, emissiveMap: t.emissive, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0, roughness: 0.85 });
    return { front: mat(front), side: mat(side), blank: mat(blank), roof: new THREE.MeshStandardMaterial({ color: "#6d6660", roughness: 0.9 }) };
  }, [b, layout, glb ? "" : litKey, glb]);
}

/** A face's material showing only floors a..b (2..15) of its texture. */
function band(m: THREE.MeshStandardMaterial, a: number, bTop: number) {
  const k = m.clone();
  for (const t of [m.map, m.emissiveMap]) if (t) {
    const c = t.clone(); c.needsUpdate = true; c.repeat.set(1, (bTop - a + 1) / UPPER); c.offset.set(0, (a - 2) / UPPER);
    if (t === m.map) k.map = c; else k.emissiveMap = c;
  }
  return k;
}

/**
 * An apartment building's upper floors from outside: its four faces (the front and the window side show the
 * apartments' windows, lit at random at night), and the roof. While the player is up on one of its floors, that
 * floor's band is left open so the inside (and the view out) shows.
 */
/** A face's plane (W wide, h high) in two pieces either side of the slot at the plane's own x = c, each with its
 * share of the face's texture (so it lines up as if whole). Made once per size. */
const faceCache = new Map<string, THREE.PlaneGeometry[]>();
function facePieces(W: number, h: number, c: number) {
  const key = `${W}|${h}|${c}`;
  let out = faceCache.get(key);
  if (out) return out;
  const cut0 = c - SLOT / 2 - SLOT_J, cut1 = c + SLOT / 2 + SLOT_J;
  out = [[-W / 2, cut0], [cut1, W / 2]].filter(([a, b]) => b! - a! > 0.01).map(([a, b]) => {
    const g = new THREE.PlaneGeometry(b! - a!, h); g.translate((a! + b!) / 2, 0, 0);
    const uv = g.getAttribute("uv"), pos = g.getAttribute("position");
    for (let i = 0; i < uv.count; i++) uv.setX(i, (pos.getX(i) + W / 2) / W);
    return g;
  });
  faceCache.set(key, out);
  return out;
}
/** The inside of a building's elevator shaft from the second floor to the roof: its sides and its front (with the
 * doorway at each floor open), facing in. */
function ShaftLining({ cx, cz, top, cuts }: { cx: number; cz: number; top: number; cuts: number[] }) {
  // Sides a little in from the slab's hole, the front between the car's doors and the floors' (none of them meet).
  const r = SHAFT / 2 - 0.06, rf = SHAFT / 2 - 0.1, side = r - LIFT_DOOR / 2 - 0.02, geo = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    const plane = (w: number, h: number, x: number, y: number, z: number, ry: number) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(ry); g.translate(x, y, z); parts.push(g); };
    // (Sides from the back wall to the front; the left one either side of the window slot.)
    const sd = SHAFT / 2 + rf, j = SLOT / 2 + SLOT_J;
    plane(SHAFT / 2 - j, top, -r, top / 2, (-SHAFT / 2 - j) / 2, Math.PI / 2); plane(rf - j, top, -r, top / 2, (rf + j) / 2, Math.PI / 2);
    plane(sd, top, r, top / 2, (rf - SHAFT / 2) / 2, -Math.PI / 2);
    for (const k of [-1, 1]) plane(side, top, k * (LIFT_DOOR / 2 + 0.02 + side / 2), top / 2, rf, Math.PI);
    for (let i = 0; i < UPPER; i++) plane(LIFT_DOOR + 0.04, STOREY - 2.32, 0, i * STOREY + 2.32 + (STOREY - 2.32) / 2, rf, Math.PI);
    const g = mergeGeometries(parts); parts.forEach((p) => p.dispose()); return g;
  }, [r, rf, side, top]);
  useEffect(() => () => geo.dispose(), [geo]);
  // The back wall's inside (where a floor is drawn inside, its own wall is there).
  const bz = -SHAFT / 2;
  return <group position={[cx, 0, cz]}>
    <mesh geometry={geo} material={slotMats.lining} />
    {Array.from({ length: UPPER }, (_, i) => i + 2).filter((f) => !cuts.includes(f)).map((f) => <group key={f}>
      <mesh position={[0, (f - 2) * STOREY + 1.16, rf]} rotation-y={Math.PI} material={slotMats.lining}><planeGeometry args={[LIFT_DOOR + 0.04, 2.32]} /></mesh>
      <mesh position={[0, (f - 2) * STOREY + STOREY / 2, bz]} material={slotMats.backWall}><planeGeometry args={[2 * r, STOREY]} /></mesh>
    </group>)}
  </group>;
}
const slotMats = {
  backWall: new THREE.MeshStandardMaterial({ color: "#d8d2c8", roughness: 0.9 }),
  lining: new THREE.MeshStandardMaterial({ color: "#3a3d42", roughness: 0.9 }),
  // (Seen from outside: dark behind the glass; from inside the car both are see-through, facing away.)
  back: new THREE.MeshStandardMaterial({ color: "#14181e", roughness: 0.9 }),
  glass: new THREE.MeshStandardMaterial({ color: "#5d7f99", roughness: 0.08, metalness: 0.5, transparent: true, opacity: 0.55 }),
  frame: new THREE.MeshStandardMaterial({ color: "#b9c0c8", roughness: 0.4, metalness: 0.5 }),
};
function AptExterior({ b, state }: { b: Building; state: GameState }) {
  const layout = useMemo(() => venueLayout(b, true), [b]);
  const key = aptKey(b);
  // The rented floors (not free to rent today, or yours): their lights are on at night.
  const litOf = () => { const free = freeFloors(state.worldSeed, key, timeInfo(state.elapsed).day), home = state.life.home; return Array.from({ length: APT_FLOORS - 1 }, (_, i) => i + 2).filter((f) => !free.includes(f) || (home?.building === key && home.floor === f)).join(","); };
  const [litKey, setLitKey] = useState(litOf);
  const glb = useModelParts("apt", "aptSlot") !== null;
  const faces = useFaces(b, layout, litKey, glb);
  useEffect(() => () => [faces.front, faces.side, faces.blank].forEach((mm) => { mm.map?.dispose(); mm.emissiveMap?.dispose(); mm.dispose(); }), [faces]);
  const [cuts, setCuts] = useState<number[]>([]);
  useFrame(() => {
    const want = new Set<number>();
    if (state.level?.building === key) want.add(Math.min(APT_FLOORS, state.level.floor));
    const ls = state.liftShown;
    if (ls?.b === key) for (const f of ls.floors) want.add(f);
    const list = [...want].filter((f) => f > 1).sort((a, c) => a - c);
    if (list.join() !== cuts.join()) setCuts(list);
    if (Math.floor(state.simulationTime * 2) % 6 === 0) { const k = litOf(); if (k !== litKey) setLitKey(k); }
    const lit = state.darkness * 0.9;
    faces.front.emissiveIntensity = lit; faces.side.emissiveIntensity = lit; faces.blank.emissiveIntensity = lit;
  });
  const parts = useMemo(() => {
    // Floor bands to draw: everything but the open floors.
    const ranges: [number, number][] = [];
    let from = 2;
    for (const c of cuts) { if (c - 1 >= from) ranges.push([from, c - 1]); from = c + 1; }
    if (from <= APT_FLOORS) ranges.push([from, APT_FLOORS]);
    return ranges.map(([a, c]) => glb ? { a, c, front: faces.front, side: faces.side, blank: faces.blank } : { a, c, front: band(faces.front, a, c), side: band(faces.side, a, c), blank: band(faces.blank, a, c) });
  }, [cuts, faces, glb]);
  useEffect(() => () => { if (!glb) parts.forEach((p) => [p.front, p.side, p.blank].forEach((m) => { m.map?.dispose(); m.emissiveMap?.dispose(); m.dispose(); })); }, [parts, glb]);
  // The bands are copies of the faces: their lights come on at night too.
  useFrame(() => { const lit = state.darkness * 0.9; for (const q of parts) { q.front.emissiveIntensity = lit; q.side.emissiveIntensity = lit; q.blank.emissiveIntensity = lit; } });
  const { frame, width, depth, windowSide: ws } = layout, H = (n: number) => n * STOREY;
  // The Blender outside (apt.glb): a storey slice per floor not drawn from inside (lit or dark glass by the floor),
  // the elevator's glass slot all the way up; merged into one mesh per material.
  const blender = useMemo(() => {
    if (!glb) return null;
    const lit = new Set(litKey ? litKey.split(",").map(Number) : []);
    const by = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
    const add = (node: string, m: THREE.Matrix4, floor: number) => {
      for (const p of modelParts("apt", node) ?? []) {
        const key = p.name === "aptglass" ? (lit.has(floor) ? "aptglass" : "aptglass_off") : p.name;
        let e = by.get(key); if (!e) by.set(key, e = { mat: p.material, geos: [] });
        e.geos.push(p.geometry.clone().applyMatrix4(m));
      }
    };
    const slice = ws === 1 ? "aptStorey_p" : "aptStorey_n";
    for (const p of parts) {
      const e0 = cuts.includes(p.a - 1) ? 0.08 : 0, e1 = cuts.includes(p.c + 1) ? 0.08 : 0;
      for (let f = p.a; f <= p.c; f++) {
        // (A band's first and last storeys stretch to reach over a floor drawn from inside.)
        const lo = f === p.a ? e0 : 0, hi = f === p.c ? e1 : 0;
        add(slice, new THREE.Matrix4().makeTranslation(0, H(f - 2) - lo, 0).multiply(new THREE.Matrix4().makeScale(1, (STOREY + lo + hi) / STOREY, 1)), f);
      }
    }
    for (let f = 2; f <= APT_FLOORS; f++) add("aptSlot", new THREE.Matrix4().makeTranslation(0, H(f - 2), 0), f);
    const out: { key: string; mat: THREE.Material; geometry: THREE.BufferGeometry }[] = [];
    for (const [key, { mat, geos }] of by) { const g = mergeGeometries(geos); geos.forEach((x) => x.dispose()); if (g) { g.computeBoundingSphere(); out.push({ key, mat, geometry: g }); } }
    return out;
  }, [glb, parts, cuts, litKey, ws]);
  useEffect(() => () => blender?.forEach((p) => p.geometry.dispose()), [blender]);
  const aptMats = useMemo(() => {
    const on = (modelParts("apt", "aptStorey_p")?.find((p) => p.name === "aptglass")?.material as THREE.MeshStandardMaterial | undefined)?.clone();
    const off = on?.clone(); if (off) off.emissive.set("#000000");
    return { on, off };
  }, [glb]);
  useFrame(() => { if (aptMats.on) aptMats.on.emissiveIntensity = state.darkness * 1.1; });
  if (blender) return <group position={[frame.ox, SIDEWALK_H + FH, frame.oz]} rotation-y={frame.rot}>
    {blender.map((p) => <mesh key={p.key + p.geometry.uuid} geometry={p.geometry} castShadow receiveShadow
      material={p.key === "aptglass" ? aptMats.on! : p.key === "aptglass_off" ? aptMats.off! : p.key === "slotglass" ? slotMats.glass : p.key === "slotframe" ? slotMats.frame : p.mat} />)}
    <RoofTop b={b} mat={faces.roof} y={H(UPPER)} state={state} />
    <HoledSlab x0={-width / 2 + 0.01} x1={width / 2 - 0.01} z0={-depth + 0.01} z1={-0.01} y0={-0.12} y1={0} holes={[shaftHole(layout.bounds.minX, layout.bounds.minZ), slotHole(layout.bounds.minX, layout.bounds.minZ, -width / 2 + 0.01), stairHole(stairPlan(layout.bounds))]} mat={faces.roof} />
    <ShaftLining cx={layout.bounds.minX + SHAFT / 2} cz={layout.bounds.minZ + SHAFT / 2} top={H(UPPER)} cuts={cuts} />
    <mesh position={[-width / 2 - 0.075, H(UPPER), slotZ(layout.bounds.minZ)]} material={slotMats.frame}><boxGeometry args={[0.04, 0.06, SLOT + 0.07]} /></mesh>
  </group>;
  return <group position={[frame.ox, SIDEWALK_H + FH, frame.oz]} rotation-y={frame.rot}>
    {parts.map((p) => {
      // (Next to a floor drawn from inside, the band reaches a little over that floor's outside wall, which is just
      // behind it: no crack between them to see through.)
      const e0 = cuts.includes(p.a - 1) ? 0.08 : 0, e1 = cuts.includes(p.c + 1) ? 0.08 : 0;
      const y = H(p.a - 2) + H(p.c - p.a + 1) / 2 + (e1 - e0) / 2, h = H(p.c - p.a + 1) + e0 + e1;
      return <group key={`${p.a}`}>
        <mesh position={[0, y, 0.03]} material={p.front} castShadow receiveShadow><planeGeometry args={[width + 0.06, h]} /></mesh>
        <mesh position={[width / 2 + 0.03, y, -depth / 2]} rotation-y={Math.PI / 2} material={ws === 1 ? p.side : p.blank} castShadow receiveShadow><planeGeometry args={[depth + 0.06, h]} /></mesh>
        <mesh position={[0, y, -depth - 0.03]} rotation-y={Math.PI} material={p.blank} castShadow receiveShadow><planeGeometry args={[width + 0.06, h]} /></mesh>
        {/* (The left face — the shaft's side — open at the elevator's glass slot; the plane's x runs along +z.) */}
        {facePieces(depth + 0.06, h, slotZ(layout.bounds.minZ) + depth / 2).map((g, i) => <mesh key={`lf${i}`} geometry={g} position={[-(width / 2 + 0.03), y, -depth / 2]} rotation-y={-Math.PI / 2} material={ws === -1 ? p.side : p.blank} castShadow receiveShadow />)}
      </group>;
    })}
    <RoofTop b={b} mat={faces.roof} y={H(UPPER)} state={state} />
    {/* The slab between the lobby and the first floor (seen from the open band, and from the lobby's windows). */}
    <HoledSlab x0={-width / 2 + 0.01} x1={width / 2 - 0.01} z0={-depth + 0.01} z1={-0.01} y0={-0.12} y1={0} holes={[shaftHole(layout.bounds.minX, layout.bounds.minZ), slotHole(layout.bounds.minX, layout.bounds.minZ, -width / 2 + 0.01), stairHole(stairPlan(layout.bounds))]} mat={faces.roof} />
    {/* The elevator's window slot up the building's left side: dark glass, a mullion at every floor. */}
    {(() => { const sx = layout.bounds.minX + SHAFT / 2, sz = slotZ(layout.bounds.minZ), top = H(UPPER), out = -width / 2; return <group>
      {/* The shaft inside, all the way up (seen through the slot): its sides, and its front with each floor's
          doorway left open; the slot's sides through the wall. */}
      <ShaftLining cx={sx} cz={layout.bounds.minZ + SHAFT / 2} top={top} cuts={cuts} />
      {/* (Every face of these stands clear of every other: nothing shares a plane, so nothing flickers.) */}
      {[-1, 1].map((k) => <mesh key={`j${k}`} position={[(layout.bounds.minX + out) / 2 - 0.005, top / 2, sz + k * (SLOT / 2 + SLOT_J / 2)]} material={slotMats.frame}><boxGeometry args={[layout.bounds.minX - out - 0.01, top, SLOT_J]} /></mesh>)}
      <mesh position={[out - 0.045, top / 2, sz]} rotation-y={-Math.PI / 2} material={slotMats.glass}><planeGeometry args={[SLOT, top]} /></mesh>
      {Array.from({ length: UPPER + 1 }, (_, i) => <mesh key={i} position={[out - 0.075, i * STOREY, sz]} material={slotMats.frame}><boxGeometry args={[0.04, 0.06, SLOT + 0.07]} /></mesh>)}
      {[-1, 1].map((k) => <mesh key={k} position={[out - 0.075, top / 2, sz + k * (SLOT / 2 + 0.01)]} material={slotMats.frame}><boxGeometry args={[0.038, top - 0.001, 0.05]} /></mesh>)}
    </group>; })()}
  </group>;
}

/** A slab (x0..x1, z0..z1) with a square hole in it: the four boxes round the hole. */
type Rect = { x0: number; x1: number; z0: number; z1: number };
/** A slab (x0..x1, z0..z1) with square holes in it (not overlapping): boxes round the holes, strip by strip. */
function HoledSlab({ x0, x1, z0, z1, y0, y1, holes, mat }: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; holes: Rect[]; mat: THREE.Material | THREE.Material[] }) {
  const h = y1 - y0, y = (y0 + y1) / 2;
  const xs = [...new Set([x0, x1, ...holes.flatMap((o) => [o.x0, o.x1])])].filter((x) => x >= x0 && x <= x1).sort((a, c) => a - c);
  const parts: [number, number, number, number][] = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i]!, c = xs[i + 1]!, mid = (a + c) / 2;
    let at = z0;
    for (const o of holes.filter((o) => o.x0 < mid && o.x1 > mid).sort((p, q) => p.z0 - q.z0)) { if (o.z0 > at) parts.push([a, c, at, o.z0]); at = Math.max(at, o.z1); }
    if (at < z1) parts.push([a, c, at, z1]);
  }
  return <>{parts.filter(([a, c, d, e]) => c - a > 0.001 && e - d > 0.001).map(([a, c, d, e], i) => <mesh key={i} position={[(a + c) / 2, y, (d + e) / 2]} material={mat} receiveShadow castShadow><boxGeometry args={[c - a, h, e - d]} /></mesh>)}</>;
}
/** The elevator's shaft inside its walls (where the car goes up and down: no floor crosses it), and the slot up the
 * building's left side it looks out through (the car's window), in a building's frame. */
const shaftHole = (minX: number, minZ: number): Rect => ({ x0: minX + 0.03, x1: minX + SHAFT - 0.03, z0: minZ + 0.03, z1: minZ + SHAFT - 0.03 });
const SLOT = 0.7, SLOT_J = 0.03;
/** The window slot's middle along the building's depth: the shaft's middle. */
const slotZ = (minZ: number) => minZ + SHAFT / 2;
/** The stairwell's way through a floor's slab (its walls stand in it; its landings are its own). */
// (Its edges inside the stairwell's walls: they never show, and never share a plane with a wall's face.)
const stairHole = (p: StairPlan): Rect => ({ x0: p.x0 - 0.06, x1: p.xe + 0.1, z0: p.z0 - 0.06, z1: p.z1 + SW - 0.03 });
/** The window slot's way through a floor's slab (from the outside face in to the shaft): no slab edge shows across
 * the car's window, only the slot's own metal bar at each floor. */
const slotHole = (minX: number, minZ: number, outer: number): Rect => ({ x0: outer - 0.01, x1: minX + 0.03, z0: slotZ(minZ) - SLOT / 2 - SLOT_J - 0.005, z1: slotZ(minZ) + SLOT / 2 + SLOT_J + 0.005 });
/** The roof's ladder: two steel rails from the floor up through the hatch to the roof, rungs between them, held off
 * the wall by brackets; a frame round the hatch under the ceiling. */
function RoofLadder({ plan, m, ceiling }: { plan: RoofPlan; m: FMats; ceiling: number }) {
  const z = outZ(plan, RUNG.out), rail = m.steel, H = plan.hatch, far = plan.n > 0 ? H.z1 : H.z0;
  return <group>
    {[-1, 1].map((s) => <mesh key={s} position={[plan.ladX + s * (RUNG.half + 0.02), ROOF_UP / 2, z]} material={rail} castShadow><boxGeometry args={[0.04, ROOF_UP, 0.06]} /></mesh>)}
    {Array.from({ length: RUNG.n }, (_, i) => <mesh key={i} position={[plan.ladX, rungY(i), z]} rotation-z={Math.PI / 2} material={rail} castShadow><cylinderGeometry args={[0.017, 0.017, RUNG.half * 2 + 0.04, 10]} /></mesh>)}
    {[0.5, 1.6, 2.6].flatMap((y) => [-1, 1].map((s) => <mesh key={`${y}${s}`} position={[plan.ladX + s * (RUNG.half + 0.02), y, outZ(plan, RUNG.out / 2)]} material={rail}><boxGeometry args={[0.03, 0.04, RUNG.out]} /></mesh>))}
    {/* The hatch's trim under the ceiling. */}
    {[[H.x0 - 0.03, H.x1 + 0.03, Math.min(far, far + plan.n * 0.06), Math.max(far, far + plan.n * 0.06)], [H.x0 - 0.03, H.x0, H.z0, H.z1], [H.x1, H.x1 + 0.03, H.z0, H.z1]].map(([a, b, c, d], i) => <mesh key={`t${i}`} position={[(a! + b!) / 2, ceiling - 0.02, (c! + d!) / 2]} material={m.white}><boxGeometry args={[b! - a!, 0.028, d! - c!]} /></mesh>)}
  </group>;
}
/** A doorway's light lying on a floor: the opening's shape spreading out as it goes, bright at the door (its top
 *  edge) fading to nothing, added onto whatever's there. */
function doorGlowMat(long?: { near: number }) {
  // (`long`: the roof's, reaching the roof's edge and barely fading on the way; `near` is the doorway's share of the
  // far end's width.)
  const c = document.createElement("canvas"); c.width = 64; c.height = 128;
  const g = c.getContext("2d")!, grad = g.createLinearGradient(0, 0, 0, 128);
  if (long) { grad.addColorStop(0, "rgba(255,236,200,1)"); grad.addColorStop(0.12, "rgba(220,200,165,1)"); grad.addColorStop(0.7, "rgba(160,142,112,1)"); grad.addColorStop(1, "rgba(110,98,78,1)"); }
  else { grad.addColorStop(0, "rgba(255,236,200,1)"); grad.addColorStop(0.35, "rgba(150,130,100,1)"); grad.addColorStop(1, "rgba(0,0,0,1)"); }
  const a = long ? 32 * long.near : 16;
  g.fillStyle = "#000"; g.fillRect(0, 0, 64, 128);
  g.filter = "blur(4px)"; g.fillStyle = grad; g.beginPath(); g.moveTo(32 - a, 0); g.lineTo(32 + a, 0); g.lineTo(62, 128); g.lineTo(2, 128); g.closePath(); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: tex, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false, fog: false });
}
/** Opening a door between a lit room and a dark one (on every device): the lit room's light — bounced off its
 *  walls and floor, which the lamps' direct light (often diagonal to the doorway, stopped by the walls) doesn't
 *  give — falls through the opening onto the dark room's floor, growing as the door opens. lightPeek.glow 1: into
 *  the room you're leaving (its face gx/gz, against the normal); −1: into the room beyond (its face x/z). */
function DoorGlow({ state }: { state: GameState }) {
  const mat = useMemo(() => doorGlowMat(), []);
  useEffect(() => () => { mat.map?.dispose(); mat.dispose(); }, [mat]);
  const g = useRef<THREE.Group>(null), last = useRef<GameState["lightPeek"]>(null);
  useFrame((_, dt) => {
    // (While the door is used, then while it swings shut behind you; when it's shut the glow eases out.)
    const live = state.lightPeek?.glow ? state.lightPeek : state.glowPeek?.glow ? state.glowPeek : null;
    if (live) last.current = live;
    const pk = last.current, on = !!pk;
    const want = live ? 0.6 * live.open : 0;
    // Up at once with the door; down no faster than FADE (never snapping off when control returns).
    mat.opacity = want >= mat.opacity ? want : Math.max(want, mat.opacity - dt / 1.2 * 0.6);
    mat.visible = mat.opacity > 0.005;
    if (!mat.visible) last.current = null;
    if (on && g.current) {
      const back = pk!.glow > 0;
      g.current.position.set(back ? pk!.gx : pk!.x, pk!.y + 0.012, back ? pk!.gz : pk!.z);
      g.current.rotation.y = back ? Math.atan2(-pk!.nx, -pk!.nz) : Math.atan2(pk!.nx, pk!.nz);
    }
  });
  // (The group's +z points into the dark room; the plane's bright edge at the doorway.)
  return <group ref={g}><mesh position={[0, 0, 1.1]} rotation-x={-Math.PI / 2} material={mat}><planeGeometry args={[1.9, 2.2]} /></mesh></group>;
}
/** The roof (with the ladder's hatch) and the little room on it round the hatch, open by a doorway. */
function RoofTop({ b, mat, y, state }: { b: Building; mat: THREE.Material; y: number; state: GameState }) {
  const plan = useMemo(() => roofPlan(b), [b]), L = useMemo(() => venueLayout(b, true), [b]);
  const { bulk: K } = plan, t = K.t, wallH = BULK_H, doorH = 2.05;
  // (The doorway in the wall at K.doorZ; the solid wall at the other end.)
  const [w0, w1] = K.doorZ === K.z1 ? [K.z0, K.z0 + t] : [K.z1 - t, K.z1], [d0, d1] = K.doorZ === K.z1 ? [K.z1 - t, K.z1] : [K.z0, K.z0 + t];
  const walls: [number, number, number, number, number, number][] = [
    [K.x0, K.x1, w0, w1, 0, wallH], [K.x0, K.x0 + t, K.z0 + t, K.z1 - t, 0, wallH], [K.x1 - t, K.x1, K.z0 + t, K.z1 - t, 0, wallH],
    [K.x0 + t, K.door[0], d0, d1, 0, wallH], [K.door[1], K.x1 - t, d0, d1, 0, wallH], [K.door[0], K.door[1], d0, d1, doorH, wallH],
  ];
  // Everything up here casts and takes shadows, so the little room's lamp lights the roof only through its doorway.
  const root = useRef<THREE.Group>(null);
  // (Blender's little room and roof coping once loaded: the same walls box for box, a cap with a drip edge, a steel
  // door frame.)
  const roofKit = useModelParts("roof", "roofBulk") !== null;
  useEffect(() => { if (root.current) shadowEverything(root.current); }, [roofKit]);
  const lampMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#fffaf0", emissive: new THREE.Color("#fff3d8"), emissiveIntensity: 1.2 }), []);
  useEffect(() => () => lampMat.dispose(), [lampMat]);
  // From outside, the lamp's light on the roof is this glow in front of the doorway (the real light is on only
  // while you're inside the little room: a light without shadows would shine through its walls).
  // (It reaches the roof's edge, widening as light from a doorway does, no wider than the roof.)
  const out = K.doorZ === K.z1 ? 1 : -1, GL = Math.max(2.2, out > 0 ? -K.doorZ : K.doorZ + L.depth), dw = K.door[1] - K.door[0];
  const GW = Math.min(L.width, dw * 1.2 + GL * 1.1), gx = Math.max(-L.width / 2 + GW / 2, Math.min(L.width / 2 - GW / 2, (K.door[0] + K.door[1]) / 2));
  const glow = useMemo(() => doorGlowMat({ near: Math.min(1, (dw * 1.15) / GW) }), [dw, GW]);
  useEffect(() => () => { glow.map?.dispose(); glow.dispose(); }, [glow]);
  // The roof's slab takes no point light outside the little room (its lamp, without shadows, lit it through the
  // walls; with them, along the walls' bottoms): only inside, where the lamp is.
  const slabMat = useMemo(() => {
    const m = (Array.isArray(mat) ? mat[0]! : mat).clone() as THREE.MeshStandardMaterial;
    const uInv = { value: new THREE.Matrix4() }, uBox = { value: new THREE.Vector4(K.x0 + t, K.x1 - t, K.z0 + t, K.z1 - t) };
    m.userData["uInv"] = uInv;
    m.onBeforeCompile = (sh) => {
      sh.uniforms["uRoofInv"] = uInv; sh.uniforms["uRoofBox"] = uBox;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vRoofW;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvRoofW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vRoofW;\nuniform mat4 uRoofInv;\nuniform vec4 uRoofBox;")
        .replace("#include <lights_fragment_begin>", THREE.ShaderChunk.lights_fragment_begin.replaceAll("getPointLightInfo( pointLight, geometryPosition, directLight );",
          "getPointLightInfo( pointLight, geometryPosition, directLight );\n\t\t{ vec3 rl = (uRoofInv * vec4(vRoofW, 1.0)).xyz; if (rl.x < uRoofBox.x || rl.x > uRoofBox.y || rl.z < uRoofBox.z || rl.z > uRoofBox.w) directLight.color = vec3(0.0); }"));
    };
    m.customProgramCacheKey = () => "roof-slab";
    return m;
  }, [mat, K, t]);
  useEffect(() => () => slabMat.dispose(), [slabMat]);
  useFrame(() => {
    glow.opacity = 0.7 * Math.min(1, Math.max(0, (state.darkness - 0.25) / 0.4)); glow.visible = glow.opacity > 0.01;
    if (root.current) (slabMat.userData["uInv"] as { value: THREE.Matrix4 }).value.copy(root.current.matrixWorld).invert();
  });
  return <group ref={root}>
    <mesh position={[gx, y + 0.5 + 0.004, K.doorZ + out * GL / 2]} rotation-x={-Math.PI / 2} rotation-z={out > 0 ? 0 : Math.PI} material={glow}><planeGeometry args={[GW, GL]} /></mesh>
    {/* The ceiling lamp (its light is the light pool's), reaching up into the roof's slab: no shared faces. */}
    <mesh position={[(K.x0 + K.x1) / 2, y + 0.5 + wallH - 0.01, (K.z0 + K.z1) / 2]} material={lampMat}><boxGeometry args={[0.36, 0.04, 0.36]} /></mesh>
    <HoledSlab x0={-L.width / 2 - 0.2} x1={L.width / 2 + 0.2} z0={-L.depth - 0.2} z1={0.2} y0={y} y1={y + 0.5} holes={[plan.hatch]} mat={slabMat} />
    {roofKit ? <group position-y={y + 0.5}><ModelPart file="roof" node="roofBulk" /><ModelPart file="roof" node="roofEdge" /></group> : <>
      {walls.map(([a, c, d, e, y0, y1], i) => <mesh key={i} position={[(a + c) / 2, y + 0.5 + (y0 + y1) / 2, (d + e) / 2]} material={mat} castShadow receiveShadow><boxGeometry args={[c - a, y1 - y0, e - d]} /></mesh>)}
      <mesh position={[(K.x0 + K.x1) / 2, y + 0.5 + wallH + 0.06, (K.z0 + K.z1) / 2]} material={mat} castShadow><boxGeometry args={[K.x1 - K.x0 + 0.1, 0.12, K.z1 - K.z0 + 0.1]} /></mesh>
    </>}
  </group>;
}

/** Where the hallway's three ceiling lamps are along it: by the stairs and the elevator, the middle, the far end. */
const hallLamps = (minX: number, maxX: number) => [minX + 2.5, (minX + maxX) / 2 + 1, maxX - 1.2];

// ---------- inside a floor ----------
type Hole = { a0: number; a1: number; y0: number; y1: number };
/** A wall's pieces between its openings, up to `h`. */
function wallPieces(a0: number, a1: number, h: number, holes: Hole[]) {
  const out: { a0: number; a1: number; y0: number; y1: number }[] = [];
  let at = a0;
  for (const o of [...holes].sort((p, q) => p.a0 - q.a0)) {
    if (o.a0 > at) out.push({ a0: at, a1: o.a0, y0: 0, y1: h });
    if (o.y0 > 0) out.push({ a0: o.a0, a1: o.a1, y0: 0, y1: o.y0 });
    if (o.y1 < h) out.push({ a0: o.a0, a1: o.a1, y0: o.y1, y1: h });
    at = Math.max(at, o.a1);
  }
  if (at < a1) out.push({ a0: at, a1, y0: 0, y1: h });
  return out.filter((r) => r.a1 - r.a0 > 1e-3 && r.y1 - r.y0 > 1e-3);
}

/** The apartments' floors, made once: wooden planks (the main room), carpet (the bedroom). */
let FLOOR_TEX: { planks: ReturnType<typeof makePlanks>; carpet: ReturnType<typeof makeCarpet> } | null = null;
const FLOORS = () => (FLOOR_TEX ??= { planks: makePlanks(), carpet: makeCarpet("#8a8174") });
export function useFloorMats() {
  const mats = useMemo(() => {
    const s = (color: string, roughness = 0.7, metalness = 0, side: THREE.Side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color, roughness, metalness, side });
    return {
      s, wall: s("#f1ece4", 0.9, 0, THREE.DoubleSide), hallWall: s("#e3dccf", 0.9, 0, THREE.DoubleSide), wood: s("#b58a5f", 0.6), carpet: s("#5a4a6e", 0.95), ceiling: s("#fbf9f5", 0.95, 0, THREE.DoubleSide),
      tile: s("#dcd6cc", 0.5), white: s("#f6f6f4", 0.45), steel: s("#c4c9cf", 0.3, 0.75), black: s("#1d1f24", 0.5), darkWood: s("#5b3a24", 0.6),
      door: s("#8b5e3c", 0.6), doorWhite: s("#f2efe8", 0.5), frame: s("#4a3c34", 0.6), fabric: s("#5d7a9a", 0.85), fabric2: s("#d8cdbd", 0.9), bed: s("#3b6ea8", 0.8),
      glass: new THREE.MeshStandardMaterial({ color: "#a9c7d3", transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false }),
      screen: new THREE.MeshStandardMaterial({ color: "#10161f", emissive: new THREE.Color("#2d4f7a"), emissiveIntensity: 0.4 }),
      lamp: new THREE.MeshStandardMaterial({ color: "#fffaf0", emissive: new THREE.Color("#fff3d8"), emissiveIntensity: 1.2 }),
      lampOff: new THREE.MeshStandardMaterial({ color: "#d9d6cf", roughness: 0.5 }),
      // (The lamp's shade is an open cylinder: both sides drawn, on or off, so it never looks hollow from outside.)
      shadeOff: s("#d8cdbd", 0.9, 0, THREE.DoubleSide),
      shadeOn: new THREE.MeshStandardMaterial({ color: "#f4e6cc", emissive: new THREE.Color("#ffd9a0"), emissiveIntensity: 0.9, roughness: 0.9, side: THREE.DoubleSide }),
      plant: s("#3f7d3a", 0.9), pot: s("#d9cbb5", 0.7), brass: s("#c9a54a", 0.3, 0.8),
      shaft: s("#2b2d32", 0.9, 0.2, THREE.DoubleSide),
      slab: s("#8f8a83", 0.95),
      bathTile: s("#a9c3cb", 0.85),
      planks: new THREE.MeshStandardMaterial({ map: FLOORS().planks.map, roughness: 0.55, metalness: 0 }),
      bedCarpet: new THREE.MeshStandardMaterial({ map: FLOORS().carpet.map, roughness: 1, metalness: 0 }),
      // Satin steel (not a mirror: without reflections to show, full metal reads as dark patches).
      liftDoor: s("#b7bdc4", 0.38, 0.3),
      fridgeLight: new THREE.MeshStandardMaterial({ color: "#f2f7fa", roughness: 0.4, emissive: new THREE.Color("#e8f4ff"), emissiveIntensity: 0.45 }),
      outside: s("#b8a593", 0.85),
    };
  }, []);
  // A slab's faces: its underside is the ceiling of the floor below.
  return useMemo(() => ({ ...mats, slabFaces: [mats.slab, mats.slab, mats.slab, mats.ceiling, mats.slab, mats.slab] }), [mats]);
}
export type FMats = ReturnType<typeof useFloorMats>;
const B = (args: [number, number, number]) => <boxGeometry args={args} />;

function Furniture({ f, m }: { f: AptFurniture; m: FMats }) {
  const { w, d } = f;
  switch (f.type) {
    case "counter": return <Model name="counter" />;
    // The cabinet (its doors drawn by the kitchen: they open), the worktop round the basin, the steel basin and the
    // gooseneck tap: kitchen.glb (blender/kitchen.py).
    case "sink": return <ModelPart file="kitchen" node="sink" mats={{ white: m.white, worktop: m.darkWood, steel: m.steel, black: m.black }} />;
    case "oven": return <Model name="oven" />;
    case "microwave": return <ModelPart file="kitchen" node="microwave" mats={{ white: m.white, steel: m.steel, black: m.black }} scale={[w / 0.5, 1, d / 0.36]} />;
    // The cabinet: hollow, lit white inside, four glass shelves and the crisper (the door, hinged on the right, is drawn
    // by FloorInterior): kitchen.glb.
    case "fridge": return <ModelPart file="kitchen" node="fridge" mats={{ white: m.white, inside: m.fridgeLight, glass: m.glass, steel: m.steel }} />;
    case "table": return <Model name="table" />;
    case "chair": case "deskChair": return <Model name="chair" />;
    case "couch": return <Model name="couch" />;
    case "tvTable": return <Model name="tvTable" />;
    case "tv": return <Model name="tv" />;
    case "rug": return <mesh position={[0, 0.012, 0]} rotation-x={-Math.PI / 2} material={m.s("#a0543f", 0.95)} receiveShadow><planeGeometry args={[w, d]} /></mesh>;
    case "bed": return <Model name="bed" />;
    case "desk": return <Model name="desk" />;
    case "closet": return <Model name="closet" />;
    case "trash": return <Model name="trash" />;
    case "lamp": return <Model name="lamp" />;
  }
}

/**
 * The elevator's two doors, filling the LIFT_DOOR opening (they meet in the middle, a little overlapped, and tuck
 * into the steel frame at the sides). Opening, each folds away into its side of the frame, getting narrower until
 * it's gone; closing is the same, reversed. `open` (0..1) eases both ways.
 */
/** How long a hand takes to go out to an elevator's call button and back. */
const PRESS_T = 0.9;
/** The call button beside an elevator's doors: a steel plate, a white button, and a ring round it — gold while the
 * car's been called to this floor, grey otherwise (back to grey when it gets here). */
const RING_GOLD = new THREE.Color("#f2b33d"), RING_GREY = new THREE.Color("#8d9096");
export function CallButton({ called, m }: { called: () => boolean; m: FMats }) {
  const liftKit = useModelParts("lift", "liftCall") !== null;
  const ring = useRef<THREE.MeshStandardMaterial>(null);
  useFrame(() => {
    const r = ring.current; if (!r) return;
    const on = called();
    r.color.copy(on ? RING_GOLD : RING_GREY); r.emissive.copy(on ? RING_GOLD : RING_GREY); r.emissiveIntensity = on ? 0.9 : 0;
  });
  return <group>
    {liftKit ? <ModelPart file="lift" node="liftCall" /> : <mesh position={[0, 0, 0.01]}>{B([0.12, 0.2, 0.03])}<meshStandardMaterial color="#7d8289" roughness={0.45} metalness={0.5} /></mesh>}
    <mesh position={[0, 0, 0.0255]}><ringGeometry args={[0.026, 0.036, 28]} /><meshStandardMaterial ref={ring} color="#8d9096" roughness={0.4} /></mesh>
    <mesh position={[0, 0, 0.026]}><circleGeometry args={[0.026, 28]} /><meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.15} roughness={0.35} /></mesh>
  </group>;
}

export function ElevatorDoors({ open, m, inside = false }: { open: () => number; m: FMats; inside?: boolean }) {
  const l = useRef<THREE.Group>(null), r = useRef<THREE.Group>(null);
  // Two steel panels meeting exactly in the middle (a rubber edge on each), each sliding sideways into the wall
  // beside the opening. (No two faces anywhere here share a plane: the edges and bands stand a few mm proud.)
  const half = LIFT_DOOR / 2 + 0.03, slide = LIFT_DOOR / 2, T = 0.03;
  useFrame(() => {
    const k = open();
    if (l.current) { l.current.position.x = -half - k * slide; l.current.visible = k < 0.999; }
    if (r.current) { r.current.position.x = half + k * slide; r.current.visible = k < 0.999; }
  });
  void inside;
  const kit = useModelParts("lift", "liftPanel") !== null;
  const panel = (side: number) => kit ? <ModelPart file="lift" node="liftPanel" scale={[side, 1, 1]} /> : <>
    <mesh position={[side * half / 2, 1.15, 0]} material={m.liftDoor}>{B([half, 2.3, T])}</mesh>
    <mesh position={[side * (half - 0.004), 1.15, 0]} material={m.black}>{B([0.008, 2.3, T + 0.012])}</mesh>
    {[0.35, 2.0].map((y) => [1, -1].map((zf) => <mesh key={`${y}${zf}`} position={[side * half / 2 - side * 0.01, y, zf * (T / 2 + 0.003)]} material={m.steel}>{B([half - 0.06, 0.03, 0.004])}</mesh>))}
  </>;
  return <group>
    <group ref={l} position={[-half, 0, -0.06]}>{panel(1)}</group>
    <group ref={r} position={[half, 0, -0.06]}>{panel(-1)}</group>
  </group>;
}

/** The inside of an elevator shaft where the car isn't: dark walls, so an open door never shows past it. */
function ShaftInside({ m, h, y0 = 0, backDoor = false }: { m: FMats; h: number; y0?: number; backDoor?: boolean }) {
  // (A little inside the shaft's walls everywhere: no face shares a plane with a wall, so nothing flickers.) Only its
  // walls: no floor or ceiling across it (the car goes through); at P the back has the car's second doorway.
  const s = SHAFT - 0.26, hh = h - y0, yc = (h + y0) / 2, dw = LIFT_DOOR + 0.04, side = (s - dw) / 2, dh = 2.32;
  return <group>
    {[[-s / 2, 0, Math.PI / 2], [s / 2, 0, -Math.PI / 2]].map(([x, z, ry], i) => <mesh key={i} position={[x!, yc, z!]} rotation-y={ry!} material={m.shaft}><planeGeometry args={[s, hh]} /></mesh>)}
    {backDoor ? <>
      {[-1, 1].map((k) => <mesh key={`b${k}`} position={[k * (dw / 2 + side / 2), yc, -s / 2]} material={m.shaft}><planeGeometry args={[side, hh]} /></mesh>)}
      <mesh position={[0, (dh + h) / 2, -s / 2]} material={m.shaft}><planeGeometry args={[dw, h - dh]} /></mesh>
    </> : <mesh position={[0, yc, -s / 2]} material={m.shaft}><planeGeometry args={[s, hh]} /></mesh>}
  </group>;
}

/** The little screen above an elevator's doors: the floor the car is at (L for the lobby), ▲/▼ while it moves. */
export function LiftDisplay({ shown, name = floorName }: { shown: () => { floor: number; dir: number }; name?: (f: number) => string }) {
  const scr = useMemo(() => { const [c, g] = canvas(128, 64); const t = tex(c); return { g, t, mat: new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), label: "" }; }, []);
  useEffect(() => () => { scr.t.dispose(); scr.mat.dispose(); }, [scr]);
  useFrame(() => {
    const { floor, dir } = shown(), label = `${name(floor)}${dir > 0 ? " ▲" : dir < 0 ? " ▼" : ""}`;
    if (label === scr.label) return;
    scr.label = label;
    const g = scr.g;
    g.fillStyle = "#0b0e12"; g.fillRect(0, 0, 128, 64);
    g.fillStyle = "#ff7a3d"; g.font = "800 40px Courier New, monospace"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(label, 64, 34);
    scr.t.needsUpdate = true;
  });
  return <mesh material={scr.mat}><planeGeometry args={[0.38, 0.16]} /></mesh>;
}

/** The car (filling the shaft): steel walls, a lit ceiling, the buttons beside the door with the floor's number on a
 * little screen above them, a handrail. Its own floor reaches the doorway. */
const carGlass = new THREE.MeshStandardMaterial({ color: "#a9c6dc", roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false });
function ElevatorCar({ m, state, open, openBack, shown }: { m: FMats; state: GameState; open: () => number; openBack: () => number; shown: () => { floor: number; dir: number } | null }) {
  // (Clear of the shaft's walls by a few centimetres: its walls never share a plane with them.)
  const s = SHAFT - 0.3;
  const screen = useMemo(() => { const [c, g] = canvas(128, 64); const t = tex(c); return { c, g, t, mat: new THREE.MeshBasicMaterial({ map: t, toneMapped: false }), shown: "" }; }, []);
  useEffect(() => () => { screen.t.dispose(); screen.mat.dispose(); }, [screen]);
  useFrame(() => {
    const sw = shown();
    if (!sw) return;
    void state;
    const f = sw.floor, dir = sw.dir;
    const label = `${floorName(f)}${dir > 0 ? " ▲" : dir < 0 ? " ▼" : ""}`;
    if (label === screen.shown) return;
    screen.shown = label;
    const g = screen.g;
    g.fillStyle = "#0b0e12"; g.fillRect(0, 0, 128, 64);
    g.fillStyle = "#ff7a3d"; g.font = "800 40px Courier New, monospace"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(label, 64, 34);
    screen.t.needsUpdate = true;
  });
  const kit = useModelParts("lift", "liftCar") !== null;
  if (kit) return <group>
    {/* (Blender's car shell — walls, window frame, doorways, sills, plate, handrail — at the code's exact sizes; the
        lamp, bulb, window glass, buttons, screen and the doors stay here.) */}
    <ModelPart file="lift" node="liftCar" />
    <mesh position={[0, 2.38, 0]} rotation-x={Math.PI / 2} material={m.lamp} userData={{ noShadow: true }}><planeGeometry args={[s * 0.7, s * 0.7]} /></mesh>
    <mesh position={[0, 2.375, 0]} rotation-x={Math.PI} material={m.lamp} userData={{ noShadow: true }}><sphereGeometry args={[0.09, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
    <mesh position={[-s / 2 + 0.02, 1.5, 0]} rotation-y={Math.PI / 2} material={carGlass}><planeGeometry args={[SLOT, 1.0]} /></mesh>
    <group position={[0, 0, s / 2 + 0.07]}><ElevatorDoors open={open} m={m} inside /></group>
    <group rotation-y={Math.PI}><group position={[0, 0, s / 2 + 0.07]}><ElevatorDoors open={openBack} m={m} inside /></group></group>
    <group position={[-s / 2 + 0.05, 0, s / 2 - 0.35]} rotation-y={Math.PI / 2}>
      {Array.from({ length: 15 }, (_, k) => <mesh key={k} position={[-0.05 + (k % 2) * 0.1, 1.0 + Math.floor(k / 2) * 0.065, 0.012]} material={m.lamp}><circleGeometry args={[0.017, 10]} /></mesh>)}
      <mesh position={[0, 1.67, 0.0135]} material={screen.mat}><planeGeometry args={[0.22, 0.11]} /></mesh>
    </group>
  </group>;
  return <group>
    {/* (Its front edge stays behind the floors' own doors: passing a floor, no line of it shows in front of them.) */}
    <mesh position={[0, 0.01, 0]} rotation-x={-Math.PI / 2} material={m.s("#3a3d44", 0.8)}><planeGeometry args={[s, s + 0.13]} /></mesh>
    <mesh position={[0, 2.38, 0]} rotation-x={Math.PI / 2} material={m.lamp} userData={{ noShadow: true }}><planeGeometry args={[s * 0.7, s * 0.7]} /></mesh>
    {/* The bulb in the middle of the ceiling (its light: the pool light CarAt offers just under it). */}
    <mesh position={[0, 2.375, 0]} rotation-x={Math.PI} material={m.lamp} userData={{ noShadow: true }}><sphereGeometry args={[0.09, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2]} /></mesh>
    <mesh position={[0, 2.42, 0]} rotation-x={Math.PI / 2} material={m.steel}><planeGeometry args={[s, s]} /></mesh>
    {/* The right wall (solid), and the left with a window (looking out of the building, through the slot up its
        side): steel inside and out, the window cut through it. */}
    <mesh position={[s / 2 - 0.02, 1.21, 0]} material={m.steel}>{B([0.04, 2.42, s])}</mesh>
    {[-1, 1].map((k) => <mesh key={`w${k}`} position={[-s / 2 + 0.02, 1.21, k * (SLOT / 2 + (s / 2 - SLOT / 2) / 2)]} material={m.steel}>{B([0.04, 2.42, s / 2 - SLOT / 2])}</mesh>)}
    <mesh position={[-s / 2 + 0.02, 0.5, 0]} material={m.steel}>{B([0.04, 1.0, SLOT])}</mesh>
    <mesh position={[-s / 2 + 0.02, 2.21, 0]} material={m.steel}>{B([0.04, 0.42, SLOT])}</mesh>
    <mesh position={[-s / 2 + 0.02, 1.5, 0]} rotation-y={Math.PI / 2} material={carGlass}><planeGeometry args={[SLOT, 1.0]} /></mesh>
    {/* (The frame reaches back to just short of the glass, covering the wall's cut edges: the thin strip of sill
        left between them used to catch the sun at a grazing angle and shimmer in stripes.) */}
    {[[0, 1.0, SLOT + 0.06, 0.04], [0, 2.0, SLOT + 0.06, 0.04], [-SLOT / 2, 1.5, 0.04, 1.04], [SLOT / 2, 1.5, 0.04, 1.04]].map(([z, y, w, h], i) => <mesh key={`f${i}`} position={[-s / 2 + 0.0435, y!, z!]} material={m.black}>{B([0.043, h!, w!])}</mesh>)}
    {/* Its underside and top (solid: nothing shows through from the shaft). */}
    <mesh position={[0, -0.08, 0]} material={m.shaft}>{B([s, 0.15, s])}</mesh>
    <mesh position={[0, 2.5, 0]} material={m.shaft}>{B([s, 0.14, s])}</mesh>
    {/* Its front: the wall either side of its own doors (on the inside; they slide away behind it), a steel
        frame round the opening, the sill; the doors travel with the car (shut while it moves). */}
    {[-1, 1].map((k) => <mesh key={`fr${k}`} position={[k * (LIFT_DOOR / 2 + (s / 2 - 0.04 - LIFT_DOOR / 2) / 2), 1.21, s / 2 - 0.03]} material={m.steel}>{B([s / 2 - 0.04 - LIFT_DOOR / 2, 2.42, 0.04])}</mesh>)}
    <mesh position={[0, 2.36, s / 2 - 0.03]} material={m.steel}>{B([LIFT_DOOR + 0.02, 0.12, 0.036])}</mesh>
    {[-1, 1].map((k) => <mesh key={`jamb${k}`} position={[k * (LIFT_DOOR / 2 + 0.015), 1.145, s / 2 - 0.055]} material={m.liftDoor}>{B([0.05, 2.29, 0.03])}</mesh>)}
    <mesh position={[0, 2.31, s / 2 - 0.055]} material={m.liftDoor}>{B([LIFT_DOOR + 0.08, 0.03, 0.03])}</mesh>
    <mesh position={[0, 0.012, s / 2 + 0.01]} material={m.steel}>{B([LIFT_DOOR + 0.06, 0.012, 0.12])}</mesh>
    <mesh position={[0, 0.0195, s / 2 + 0.01]} material={m.black}>{B([LIFT_DOOR, 0.002, 0.012])}</mesh>
    <group position={[0, 0, s / 2 + 0.07]}><ElevatorDoors open={open} m={m} inside /></group>
    {/* Its back: a second doorway the same (the one that opens at P, onto the garage), its own doors. */}
    <group rotation-y={Math.PI}>
      {[-1, 1].map((k) => <mesh key={`br${k}`} position={[k * (LIFT_DOOR / 2 + (s / 2 - 0.04 - LIFT_DOOR / 2) / 2), 1.21, s / 2 - 0.03]} material={m.steel}>{B([s / 2 - 0.04 - LIFT_DOOR / 2, 2.42, 0.04])}</mesh>)}
      <mesh position={[0, 2.36, s / 2 - 0.03]} material={m.steel}>{B([LIFT_DOOR + 0.02, 0.12, 0.036])}</mesh>
      {[-1, 1].map((k) => <mesh key={`bj${k}`} position={[k * (LIFT_DOOR / 2 + 0.015), 1.145, s / 2 - 0.055]} material={m.liftDoor}>{B([0.05, 2.29, 0.03])}</mesh>)}
      <mesh position={[0, 2.31, s / 2 - 0.055]} material={m.liftDoor}>{B([LIFT_DOOR + 0.08, 0.03, 0.03])}</mesh>
      <mesh position={[0, 0.012, s / 2 + 0.01]} material={m.steel}>{B([LIFT_DOOR + 0.06, 0.012, 0.12])}</mesh>
      <mesh position={[0, 0.0195, s / 2 + 0.01]} material={m.black}>{B([LIFT_DOOR, 0.002, 0.012])}</mesh>
      <group position={[0, 0, s / 2 + 0.07]}><ElevatorDoors open={openBack} m={m} inside /></group>
    </group>
    {/* The panel of buttons on the wall beside the door, the floor screen above it. */}
    <group position={[-s / 2 + 0.05, 0, s / 2 - 0.35]} rotation-y={Math.PI / 2}>
      <mesh position={[0, 1.25, 0]} material={m.black}>{B([0.24, 0.62, 0.02])}</mesh>
      {Array.from({ length: 15 }, (_, k) => <mesh key={k} position={[-0.05 + (k % 2) * 0.1, 1.0 + Math.floor(k / 2) * 0.065, 0.012]} material={m.lamp}><circleGeometry args={[0.017, 10]} /></mesh>)}
      <mesh position={[0, 1.67, 0]} material={m.black}>{B([0.26, 0.15, 0.025])}</mesh>
      <mesh position={[0, 1.67, 0.0135]} material={screen.mat}><planeGeometry args={[0.22, 0.11]} /></mesh>
    </group>
    <mesh position={[s / 2 - 0.065, 1.0, 0]} material={m.steel}>{B([0.05, 0.04, s - 0.1])}</mesh>
  </group>;
}

/** The elevator's car, wherever it is: at its building's shaft, at the height of the floor it's at. */
function CarAt({ state, buildings, m, carY, light, doors, shown }: { state: GameState; buildings: Map<string, Building>; m: FMats; carY: (bkey: string) => number; light: React.RefObject<THREE.PointLight | null>; doors: (bkey: string) => number; shown: (bkey: string) => { floor: number; dir: number } }) {
  const g = useRef<THREE.Group>(null), shownKey = useRef<string | null>(null), shadowed = useRef(false);
  useFrame(() => {
    // The car of the building you're in (the lobby or up on a floor), where it really is: resting, coming, going.
    const inside = state.level?.building ?? (state.interior?.phase === "inside" ? state.interior.key.split("#")[0] : undefined) ?? pAt(state.pos.x, state.pos.z, state.pos.y)?.key;
    // (Outside: the nearest building's, seen through its glass slot.)
    let bkey = inside;
    if (!bkey) { let best = 90; for (const [k, bb] of buildings) { const d = Math.hypot(bb.x - state.pos.x, bb.z - state.pos.z); if (d < best) { best = d; bkey = k; } } }
    const b = bkey ? buildings.get(bkey) : undefined, el = g.current;
    if (!el) return;
    el.visible = !!b;
    // Seen from outside (through the slot) its own small light; from inside the building a real (shadowed) pool
    // light takes its ceiling bulb, so the car is bright and its light stays in it.
    if (light.current) light.current.intensity = b && !inside ? 1.4 : 0;
    shownKey.current = bkey ?? null;
    if (!b || !bkey) return;
    const L = venueLayout(b), [x, z] = toWorld(L.frame, L.bounds.minX + SHAFT / 2, L.bounds.minZ + SHAFT / 2), y = carY(bkey);
    el.position.set(x, y, z); el.rotation.y = L.frame.rot;
    // Its own dim light, just under the ceiling.
    if (light.current) light.current.position.set(x, y + 2.25, z);
    // (Seen through its open doors from outside it's lit too, its light kept to the car's side of the doorway.)
    const look = state.liftLook && state.liftLook.b === bkey && !state.inCar ? state.liftLook : null;
    if (inside) lightFixture({ id: `car:${bkey}`, x, y: y + 2.26, z, power: LAMP.power, distance: 6, decay: LAMP.decay, color: "#fff1dc", room: "car",
      ...(look ? { plainOK: true, must: true, cut: { x: look.x + look.nx * 0.12, z: look.z + look.nz * 0.12, nx: -look.nx, nz: -look.nz } } : {}) });
    if (!shadowed.current) { shadowEverything(el); shadowed.current = true; }
  });
  // (At P only its back doors open, onto the garage; everywhere else only its front ones.)
  const atP = (k: string) => carY(k) < (P_Y + SIDEWALK_H) / 2;
  return <group ref={g} visible={false}><ElevatorCar m={m} state={state} open={() => (shownKey.current && !atP(shownKey.current) ? doors(shownKey.current) : 0)} openBack={() => (shownKey.current && atP(shownKey.current) ? doors(shownKey.current) : 0)} shown={() => (shownKey.current ? shown(shownKey.current) : null)} /></group>;
}

/** Threads' bags carried home: the clothes in them go in the closet (they're already yours), the bags are done with. */
function putAwayBags(state: GameState) {
  const n = state.thrBags.reduce((a, b) => a + b.length, 0);
  state.thrBags = [];
}

/** The fridge's glass shelves (heights) and its door's bins. */
const FRIDGE_SHELVES = [0.42, 0.78, 1.14, 1.5];
const FRIDGE_BINS = [0.45, 0.95, 1.45];
/**
 * One thing in the fridge as it really looks: fruit, candy and shop drinks as their inventory models, cans as the
 * pantry's cans, anything else (a restaurant meal or drink, a ready meal) as its menu model at life size. `fit` is
 * how wide it may be (a meal on its plate is shrunk to fit its place).
 */
export function FridgeThing({ name, fit }: { name: string; fit: number }) {
  const looks = useLooks();
  const kind = (Object.keys(ITEMS) as BaseKind[]).find((k2) => ITEMS[k2].name === name && k2 !== "phone");
  const can = kind ? null : canByName(name);
  const dish = useMemo(() => {
    if (kind || can) return null;
    const model = dishModel(name, "all");
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    // (Menu models are drawn 2× life size: back to life size, smaller still if it wouldn't fit its place.)
    model.scale.setScalar(Math.min(0.5, fit / Math.max(0.001, size.x, size.z)));
    return model;
  }, [name, kind, can, fit]);
  if (kind) return <ItemModel kind={kind} looks={looks} />;
  if (can) return <CanModel kind={can} />;
  return dish ? <primitive object={dish} /> : null;
}
/** What's in the fridge, on its shelves: up to 15 things to eat, five a shelf. */
function FridgeContents({ state, fridge, aptKey: akey }: { state: GameState; fridge: AptFurniture; m: FMats; aptKey: string }) {
  const [list, setList] = useState<string[]>([]);
  useFrame(() => { const food = fridgeSplit(fridgeAt(state, akey) ?? []).food.slice(0, FRIDGE_FOOD); if (food.join("|") !== list.join("|")) setList(food); });
  const back = -fridge.d / 2 + 0.04, step = (fridge.w - 0.2) / 4;
  return <group>
    {list.map((name, i) => {
      const shelf = FRIDGE_SHELVES[Math.floor(i / 5)]!, k = i % 5;
      const x = -fridge.w / 2 + 0.1 + k * step, z = back + 0.14 + (k % 2) * 0.12;
      return <group key={`${i}:${name}`} position={[x, shelf + 0.012, z]}><FridgeThing name={name} fit={step * 1.6} /></group>;
    })}
  </group>;
}
/** The drinks in the fridge's door bins: up to 9, three a bin — each as it really looks. */
function DoorDrinks({ state, fridge, aptKey: akey }: { state: GameState; fridge: AptFurniture; aptKey: string }) {
  const [list, setList] = useState<string[]>([]);
  useFrame(() => { const d = fridgeSplit(fridgeAt(state, akey) ?? []).drinks.slice(0, FRIDGE_DRINKS); if (d.join("|") !== list.join("|")) setList(d); });
  return <group>
    {list.map((name, i) => {
      const bin = FRIDGE_BINS[Math.floor(i / 3)]!, k = i % 3;
      return <group key={`${i}:${name}`} position={[-fridge.w / 2 - 0.2 + k * 0.2, bin + 0.02, -0.05]}><group scale={1.1}><FridgeThing name={name} fit={0.12} /></group></group>;
    })}
  </group>;
}

/** The clothes you've bought (and aren't wearing), each on its hanger along the rail, side by side — up to
 * CLOSET_HANG of them, filling both halves of the closet; each the same model as on Threads' racks, turned to face
 * along the rail (its width across the closet's depth, squeezed in if it's wider). */
const CLOSET_HANG = 15;
function ClosetClothes({ state, closet }: { state: GameState; closet: AptFurniture; m: FMats }) {
  const [list, setList] = useState<string>("");
  useFrame(() => {
    const worn = new Set(state.life.wearing);
    const k = state.life.wardrobe.filter((n) => !worn.has(n) && closetHangs(n)).slice(0, CLOSET_HANG).join(",");
    if (k !== list) setList(k);
  });
  const pieces = list ? list.split(",").map((n) => pieceByN(Number(n))!).filter(Boolean) : [];
  const span = closet.w - 0.16, step = Math.min(0.095, span / (CLOSET_HANG - 1)), x0 = -step * (pieces.length - 1) / 2, room = closet.d - 0.1, railY = 1.78;
  return <group>
    {pieces.map((p, k) => {
      const g = garmentGeometry(p), wide = g.userData["width"] as number, sq = Math.min(1, room / wide);
      return <group key={`${p.n}:${k}`} position={[x0 + k * step, railY + 0.02, -0.02]} rotation-y={Math.PI / 2}>
        <mesh geometry={hangerGeometry()} material={HANGER_MAT} scale={[Math.min(1, room / 0.46), 1, 1]} />
        <mesh geometry={g} material={garmentMaterial(p)} scale={[sq, 1, 1]} castShadow />
      </group>;
    })}
  </group>;
}
/** The shoes you own and aren't wearing, standing in pairs on the closet's floor, toes to the doors — CLOSET_SHOES of
 * them side by side (a pair is up to 0.34 m wide and the floor 1.54 m: four fit). Each stands on the floor (its own
 * lowest point at the floor's top) and sits in the middle of the floor's depth. */
const CLOSET_SHOES = 4, CLOSET_FLOOR = 0.12;
function ClosetShoes({ state, closet }: { state: GameState; closet: AptFurniture }) {
  const [list, setList] = useState<string>("");
  useFrame(() => {
    const worn = new Set(state.life.wearing);
    const k = state.life.wardrobe.filter((n) => !worn.has(n) && pieceByN(n)?.slot === "shoes").slice(0, CLOSET_SHOES).join(",");
    if (k !== list) setList(k);
  });
  const models = useMemo(() => (list ? list.split(",") : []).map((n) => {
    const p = pieceByN(Number(n))!, g = displayFootwear(p), b = new THREE.Box3().setFromObject(g);
    const holder = new THREE.Group(); holder.add(g);
    g.position.set(-(b.min.x + b.max.x) / 2, CLOSET_FLOOR - b.min.y + 0.001, -(b.min.z + b.max.z) / 2);
    return { key: n, holder };
  }), [list]);
  const inner = closet.w - 0.06, step = inner / CLOSET_SHOES, x0 = -step * (models.length - 1) / 2;
  return <group>{models.map((m, k) => <primitive key={`${m.key}:${k}`} object={m.holder} position={[x0 + k * step, 0, -0.01]} />)}</group>;
}
const HANGER_MAT = new THREE.MeshStandardMaterial({ color: "#8a8f96", roughness: 0.35, metalness: 0.7 });
const closetHangs = (n: number) => { const p = pieceByN(n); return !!p && (p.slot === "top" || p.slot === "outer" || p.slot === "bottom" || p.slot === "dress"); };

/** A door's casing: jambs and a head right through the wall, overlapping it, so the doorway's edges are closed. */
function DoorCasing({ at, rot, m, white = false }: { at: [number, number]; rot: number; m: FMats; white?: boolean }) {
  const mat = white ? m.doorWhite : m.frame, depth = INNER_WALL + 0.04;
  return <group position={[at[0], 0, at[1]]} rotation-y={rot}>
    {/* (The posts end just inside the header, and the header's ends stick out past them: no two faces in one plane.) */}
    {[-1, 1].map((s) => <mesh key={s} position={[s * 0.53, 1.0525, 0]} material={mat}>{B([0.07, 2.105, depth])}</mesh>)}
    <mesh position={[0, 2.135, 0]} material={mat}>{B([1.136, 0.07, depth])}</mesh>
  </group>;
}

/** The floor the player is on: hallway, apartment (two rooms), the walls with real windows, the doors, the furniture. */
function FloorInterior({ actorsAt, fl, state, m, door, bedDoor, fridgeDoor, closetDoor, elevatorOpen, called, sheet, lift, bathDoor, bath, kview, lightsOf }: { called: () => boolean; actorsAt: (key: string) => KitchenActor[]; lightsOf: (key: string) => Lights; kview: KView; bathDoor: () => number; bath: BathLink; lift: () => { floor: number; dir: number }; sheet: SheetLink; fl: AptFloor; state: GameState; m: FMats; door: () => number; bedDoor: () => number; fridgeDoor: () => number; closetDoor: () => number; elevatorOpen: () => number }) {
  const { frame, bounds, windowSide: ws, hallZ, wallZ, divX, bedroomDoor } = fl;
  const { minX, maxX, minZ, maxZ } = bounds;
  const bathLeaf = useRef<THREE.Group>(null), bedLamp = useRef<THREE.Mesh>(null), bedToggle = useRef<THREE.Mesh>(null), bathToggle = useRef<THREE.Mesh>(null), livToggle = useRef<THREE.Mesh>(null), liv2Toggle = useRef<THREE.Mesh>(null), livLamps = useRef<(THREE.Mesh | null)[]>([]), shade = useRef<THREE.Mesh | null>(null), interior = useRef<THREE.Group>(null);
  const leaf = useRef<THREE.Group>(null), bedLeaf = useRef<THREE.Group>(null), fridgeLeaf = useRef<THREE.Group>(null), closetL = useRef<THREE.Group>(null), closetR = useRef<THREE.Group>(null);
  const closet = fl.furniture.find((f) => f.type === "closet")!;
  // Only your own apartment's doors move (and only its fridge shows your food).
  useFrame(() => {
    if (leaf.current) leaf.current.rotation.y = -door();
    if (bedLeaf.current) bedLeaf.current.rotation.y = -bedDoor();
    if (bathLeaf.current) bathLeaf.current.rotation.y = -bathDoor();
    // The rooms' lights: the lamp glows only while switched on; the switch's toggle up or down.
    const lt = lightsOf(fl.key);
    if (bedLamp.current) bedLamp.current.material = lt.bedroom ? m.lamp : m.lampOff;
    if (bedToggle.current) bedToggle.current.position.y = lt.bedroom ? 0.012 : -0.012;
    if (bathToggle.current) bathToggle.current.position.y = lt.bathroom ? 0.012 : -0.012;
    if (livToggle.current) livToggle.current.position.y = lt.living ? 0.012 : -0.012;
    if (liv2Toggle.current) liv2Toggle.current.position.y = lt.living2 ? 0.012 : -0.012;
    livLamps.current.forEach((l, i) => { if (l) l.material = (i ? lt.living2 : lt.living) ? m.lamp : m.lampOff; });
    // The floor lamp's shade glows while it's on.
    if (!shade.current) shade.current = (interior.current?.getObjectByName("lampShade") as THREE.Mesh | undefined) ?? null;
    if (shade.current) shade.current.material = lt.lamp ? m.shadeOn : m.shadeOff;
    // (The fridge and the closet move for everyone on the floor — the tenant, guests, and whoever is watching
    // someone else use them: fridgeDoor/closetDoor carry the other players' moves too.)
    if (fridgeLeaf.current) fridgeLeaf.current.rotation.y = fridgeDoor();
    const c = closetDoor();
    if (closetL.current) closetL.current.rotation.y = -c;
    if (closetR.current) closetR.current.rotation.y = c;
  });
  const fridge = fl.furniture.find((f) => f.type === "fridge")!;
  const H = FLOOR_CLEAR, HT = H + 0.1;
  const frontHoles = fl.front.map((w) => ({ a0: w.a0, a1: w.a1, y0: w.y0, y1: 2.35 }));
  const sideHoles = fl.side.map((w) => ({ a0: w.a0, a1: w.a1, y0: w.y0, y1: 2.35 }));
  const inside0 = wallZ + INNER_WALL;
  const floorGeos = useMemo(() => ({ main: scaledPlane(maxX - divX, maxZ - inside0, FLOORS().planks.size), bed: scaledPlane(divX - minX, maxZ - inside0, FLOORS().carpet.size) }), [minX, maxX, divX, maxZ, inside0]);
  useEffect(() => () => { floorGeos.main.dispose(); floorGeos.bed.dispose(); }, [floorGeos]);
  // The hallway's wall on the shaft's side: one piece end to end, with the elevator's doorway and the stairwell's in it
  // (just proud of the stairwell's own wall there, and just inside its doorway: only this one shows from the hallway).
  const hallWallGeo = useMemo(() => {
    const e0 = minX + SHAFT / 2 - LIFT_DOOR / 2, e1 = minX + SHAFT / 2 + LIFT_DOOR / 2, [o0, o1] = landingOpening(fl.stairs), i = 0.004;
    const sh = new THREE.Shape();
    sh.moveTo(minX, 0); sh.lineTo(e0, 0); sh.lineTo(e0, 2.3); sh.lineTo(e1, 2.3); sh.lineTo(e1, 0);
    sh.lineTo(o0 + i, 0); sh.lineTo(o0 + i, 2.3 - i); sh.lineTo(o1 - i, 2.3 - i); sh.lineTo(o1 - i, 0);
    sh.lineTo(maxX, 0); sh.lineTo(maxX, HT); sh.lineTo(minX, HT); sh.closePath();
    const depth = SW - 0.01 + 0.005, g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
    g.translate(0, 0, hallZ[0] + 0.005 - depth);
    return g;
  }, [minX, maxX, HT, hallZ, fl.stairs]);
  useEffect(() => () => hallWallGeo.dispose(), [hallWallGeo]);
  const panels = (pieces: { a0: number; a1: number; y0: number; y1: number }[], place: (a: number) => [number, number], ry: number, mat: THREE.Material) => pieces.map((r, i) => {
    const [x, z] = place((r.a0 + r.a1) / 2);
    return <mesh key={i} position={[x, (r.y0 + r.y1) / 2, z]} rotation-y={ry} material={mat} receiveShadow><planeGeometry args={[r.a1 - r.a0, r.y1 - r.y0]} /></mesh>;
  });
  // The outside walls are solid, as thick as the building's (WALL), from the floor up to the next floor (so no band
  // between floors shows outside): their inside faces painted, their outside faces the building's; a window's sides
  // are the wall's own thickness, and its glass sits in the middle of it.
  const T = 0.2, SH = STOREY;
  const facing = (outward: 0 | 1 | 4 | 5) => [0, 1, 2, 3, 4, 5].map((k) => (k === outward ? m.outside : m.wall));
  const frontMats = useMemo(() => facing(4), [m]);
  const backMats = useMemo(() => facing(5), [m]);
  const windowMats = useMemo(() => facing(ws === 1 ? 0 : 1), [m, ws]);
  const plainMats = useMemo(() => facing(ws === 1 ? 1 : 0), [m, ws]);
  const along = (pieces: { a0: number; a1: number; y0: number; y1: number }[], at: (mid: number) => [number, number], alongX: boolean, mats: THREE.Material[]) => pieces.map((r, i) => {
    const [x, z] = at((r.a0 + r.a1) / 2), len = r.a1 - r.a0, h = r.y1 - r.y0;
    return <mesh key={i} position={[x, (r.y0 + r.y1) / 2, z]} material={mats} receiveShadow castShadow><boxGeometry args={alongX ? [len, h, T] : [T, h, len]} /></mesh>;
  });
  const windowX = ws * (maxX + T / 2), slotWall = { a0: slotZ(minZ) - SLOT / 2 - SLOT_J, a1: slotZ(minZ) + SLOT / 2 + SLOT_J, y0: H - STOREY, y1: SH };
  // Everything that never moves is baked into one mesh per material (Baked); doors, lamps and switches (their
  // materials and places change), and the things with their own animation (elevator, kitchen, bathroom, fridge
  // and closet contents, chairs, the sheet) are left out.
  // (Blender's small pieces — closet and fridge doors, switch plates, lamp rims, the number plate, the elevator's
  // frame — once aptkit.glb has loaded.)
  const ak = useModelParts("aptkit", "closetLeaf") !== null;
  const still = (o: THREE.Object3D) => o.name === "lampShade" || livLamps.current.includes(o as THREE.Mesh)
    || [leaf, bedLeaf, bathLeaf, fridgeLeaf, closetL, closetR, bedLamp, bedToggle, bathToggle, livToggle, liv2Toggle].some((r) => r.current === o);
  return <group ref={interior} position={[frame.ox, fl.y, frame.oz]} rotation-y={frame.rot}><Baked deps={[m, fl, floorGeos, hallWallGeo, ak]} skip={still}>
    {/* The floor's slab (whole, under everything, walls included) and the next floor's above the ceiling: no gap
        anywhere, at doorways or round the shaft. */}
    {/* Both are the same box (a floor's slab is the ceiling of the one below: its underside is the ceiling), so when
        two floors are drawn they coincide exactly, same faces, same materials; and they stop just inside the outside
        walls, so their edges never share a plane with a wall's face. */}
    {/* (Open over the elevator's shaft: the car goes through.) */}
    {/* (Open over the stairwell too: its landings and flights are the stairwell's own; the top floor's ceiling closes it.) */}
    <HoledSlab x0={minX - 0.19} x1={maxX + 0.19} z0={minZ - 0.19} z1={maxZ + 0.19} y0={H - STOREY} y1={0} holes={[shaftHole(minX, minZ), slotHole(minX, minZ, minZ - 0.19), stairHole(fl.stairs)]} mat={m.slabFaces} />
    <HoledSlab x0={minX - 0.19} x1={maxX + 0.19} z0={minZ - 0.19} z1={maxZ + 0.19} y0={H} y1={STOREY} holes={[shaftHole(minX, minZ), slotHole(minX, minZ, minZ - 0.19), ...(fl.ladder ? [fl.ladder.hatch] : []), ...(fl.upper < APT_FLOORS ? [stairHole(fl.stairs)] : [])]} mat={m.slabFaces} />
    {fl.ladder && <RoofLadder plan={fl.ladder} m={m} ceiling={H} />}
    <mesh position={[(minX + maxX) / 2, 0.002, (hallZ[1] + wallZ + INNER_WALL) / 2]} rotation-x={-Math.PI / 2} material={m.carpet}><planeGeometry args={[maxX - minX, INNER_WALL + 0.02]} /></mesh>
    {/* The hallway's carpet goes on through the stairwell's doorway, up to the landing inside (one clean edge, at the
        stairwell wall's face). */}
    {(() => { const [o0, o1] = landingOpening(fl.stairs); return <mesh position={[(o0 + o1) / 2, 0.004, (fl.stairs.z1 + hallZ[0]) / 2]} rotation-x={-Math.PI / 2} material={m.carpet} receiveShadow><planeGeometry args={[o1 - o0, hallZ[0] - fl.stairs.z1]} /></mesh>; })()}
    {/* Floors: carpet in the hallway, wood in the apartment (the ceiling is the slab's underside). */}
    <mesh position={[(minX + maxX) / 2, 0.004, (hallZ[0] + hallZ[1]) / 2]} rotation-x={-Math.PI / 2} material={m.carpet} receiveShadow><planeGeometry args={[maxX - minX, hallZ[1] - hallZ[0]]} /></mesh>
    {/* The apartment: wooden planks in the main room, carpet in the bedroom (tiles in the bathroom, over these). */}
    <mesh position={[(divX + maxX) / 2, 0.004, (inside0 + maxZ) / 2]} rotation-x={-Math.PI / 2} material={m.planks} geometry={floorGeos.main} receiveShadow />
    <mesh position={[(minX + divX) / 2, 0.004, (inside0 + maxZ) / 2]} rotation-x={-Math.PI / 2} material={m.bedCarpet} geometry={floorGeos.bed} receiveShadow />
    {/* The outside walls (front, both sides, back), the front and the window side with their windows. */}
    {along(wallPieces(minX - T, maxX + T, SH, frontHoles), (a) => [a, maxZ + T / 2], true, frontMats)}
    {along(wallPieces(minX - T, maxX + T, SH, []), (a) => [a, minZ - T / 2], true, backMats)}
    {/* (The left wall — the shaft's side — open at the elevator's window slot.) */}
    {along(wallPieces(minZ, maxZ, SH, [...(ws === -1 ? sideHoles : []), slotWall, { ...fl.hallWin, y1: 2.35 }]), (a) => [-(maxX + T / 2), a], false, ws === -1 ? windowMats : plainMats)}
    {along(wallPieces(minZ, maxZ, SH, ws === 1 ? sideHoles : []), (a) => [maxX + T / 2, a], false, ws === 1 ? windowMats : plainMats)}
    {fl.front.map((w, i) => <group key={i}>
      <mesh position={[(w.a0 + w.a1) / 2, (w.y0 + 2.35) / 2, maxZ + T / 2]} material={m.glass}><planeGeometry args={[w.a1 - w.a0, 2.35 - w.y0]} /></mesh>
      {/* A frame round the glass, and the sill inside. */}
      <mesh position={[(w.a0 + w.a1) / 2, (w.y0 + 2.35) / 2, maxZ + T / 2]} material={m.frame}>{B([0.04, 2.35 - w.y0, 0.06])}</mesh>
      <mesh position={[(w.a0 + w.a1) / 2, w.y0 + 0.01, maxZ + 0.02]} material={m.white}>{B([w.a1 - w.a0 + 0.08, 0.03, 0.2])}</mesh>
    </group>)}
    {fl.side.map((w, i) => <group key={i}>
      <mesh position={[windowX, (w.y0 + 2.35) / 2, (w.a0 + w.a1) / 2]} rotation-y={Math.PI / 2} material={m.glass}><planeGeometry args={[w.a1 - w.a0, 2.35 - w.y0]} /></mesh>
      <mesh position={[windowX, (w.y0 + 2.35) / 2, (w.a0 + w.a1) / 2]} material={m.frame}>{B([0.06, 2.35 - w.y0, 0.04])}</mesh>
      <mesh position={[ws * (maxX + 0.02), w.y0 + 0.01, (w.a0 + w.a1) / 2]} material={m.white}>{B([0.2, 0.03, w.a1 - w.a0 + 0.08])}</mesh>
    </group>)}
    {/* The window at the hallway's end, beside the elevator (left wall). */}
    {(() => { const w = fl.hallWin, x = -(maxX + T / 2); return <group>
      <mesh position={[x, (w.y0 + 2.35) / 2, (w.a0 + w.a1) / 2]} rotation-y={-Math.PI / 2} material={m.glass}><planeGeometry args={[w.a1 - w.a0, 2.35 - w.y0]} /></mesh>
      <mesh position={[x, (w.y0 + 2.35) / 2, (w.a0 + w.a1) / 2]} material={m.frame}>{B([0.06, 2.35 - w.y0, 0.04])}</mesh>
      <mesh position={[-(maxX + 0.02), w.y0 + 0.01, (w.a0 + w.a1) / 2]} material={m.white}>{B([0.2, 0.03, w.a1 - w.a0 + 0.08])}</mesh>
    </group>; })()}
    {/* The shaft and the storage behind the hallway: their walls to the hallway. */}
    {/* (Side by side with no overlap, and up into the slab above, so no two faces share a plane.) */}
    {/* (Past the stairwell: the stairwell draws its own wall to the hallway, with the doorway onto its landing.) */}
    <mesh geometry={hallWallGeo} material={m.hallWall} receiveShadow />
    <group position={[minX + SHAFT / 2, 0, hallZ[0]]}>
      {/* The steel frame lines the doorway right through the wall, overlapping it; a steel sill on the floor. */}
      {/* (The posts stop where the header starts: no two faces overlap.) */}
      {ak ? <ModelPart file="aptkit" node="liftFrame" /> : <>
        {[-1, 1].map((sd) => <mesh key={sd} position={[sd * (LIFT_DOOR / 2 + 0.04), 1.14, -0.06]} material={m.steel}>{B([0.1, 2.28, 0.18])}</mesh>)}
        <mesh position={[0, 2.33, -0.06]} material={m.steel}>{B([LIFT_DOOR + 0.18, 0.1, 0.18])}</mesh>
        <mesh position={[0, 0.006, -0.06]} material={m.steel}>{B([LIFT_DOOR, 0.012, 0.16])}</mesh>
      </>}
      <group userData={{ noBake: true }}><ElevatorDoors open={elevatorOpen} m={m} /></group>
      <group position={[LIFT_DOOR / 2 + 0.3, 1.15, 0]} userData={{ noBake: true }}><CallButton called={called} m={m} /></group>
      {/* Where the car is: a little screen above the doors. */}
      {!ak && <mesh position={[0, 2.58, 0.012]} material={m.black}>{B([0.44, 0.2, 0.025])}</mesh>}
      <group position={[0, 2.58, 0.026]} userData={{ noBake: true }}><LiftDisplay shown={lift} /></group>
    </group>
    {/* The wall between the hallway and the apartment, with the apartment's door (opens into the apartment). */}
    {[[minX, fl.door.x - 1], [fl.door.x, maxX]].map(([a, c], i) => <mesh key={i} position={[(a! + c!) / 2, HT / 2, wallZ + INNER_WALL / 2]} material={m.hallWall} castShadow>{B([c! - a!, HT, INNER_WALL])}</mesh>)}
    <mesh position={[fl.door.x - 0.5, (HT + 2.12) / 2, wallZ + INNER_WALL / 2]} material={m.hallWall}>{B([1, HT - 2.12, INNER_WALL])}</mesh>
    <DoorCasing at={[fl.door.x - 0.5, wallZ + INNER_WALL / 2]} rot={0} m={m} />
    <group position={[fl.door.x - 1, 0, wallZ + INNER_WALL]}>
      <group ref={leaf}>
        <ModelPart file="doors" node="aptDoor" />
        {/* (A shadow-only plate a little bigger than the leaf: the slit round a shut door lets no lamp light through.) */}
        <mesh position={[0.5, 1.065, -0.024]} material={SHADOW_ONLY} castShadow userData={NO_AUTO_SHADOW}>{B([1.04, 2.13, 0.03])}</mesh>
      </group>
    </group>
    {/* The door's number plate on the hallway side. */}
    {ak ? <ModelPart file="aptkit" node="numberPlate" mats={{ brass: m.brass }} position={[fl.door.x + 0.15, 1.6, wallZ - 0.005]} rotation-y={Math.PI} />
      : <mesh position={[fl.door.x + 0.15, 1.6, wallZ - 0.005]} rotation-y={Math.PI} material={m.brass}>{B([0.16, 0.1, 0.01])}</mesh>}
    {/* The bedroom wall and its doorway; the white bedroom door stands open against it. */}
    <mesh position={[divX, HT / 2, (bedroomDoor[1] + maxZ) / 2]} material={m.wall} castShadow>{B([INNER_WALL, HT, maxZ - bedroomDoor[1]])}</mesh>
    <mesh position={[divX, HT / 2, (inside0 + bedroomDoor[0]) / 2]} material={m.wall}>{B([INNER_WALL, HT, bedroomDoor[0] - inside0])}</mesh>
    <mesh position={[divX, (HT + 2.12) / 2, (bedroomDoor[0] + bedroomDoor[1]) / 2]} material={m.wall}>{B([INNER_WALL, HT - 2.12, bedroomDoor[1] - bedroomDoor[0]])}</mesh>
    <DoorCasing at={[divX, (bedroomDoor[0] + bedroomDoor[1]) / 2]} rot={Math.PI / 2} m={m} white />
    {/* The bedroom door (white, panelled, a round knob): hinged at the doorway's back edge, opening into the bedroom. */}
    <group position={[fl.hinged.bedroom.ox, 0, bedroomDoor[0]]} rotation-y={fl.hinged.bedroom.theta}>
      <group ref={bedLeaf}>
        <ModelPart file="doors" node="intDoor" />
        {/* (A shadow-only plate a little bigger than the leaf: the slit round a shut door lets no lamp light through.) */}
        <mesh position={[0.5, 1.065, -0.024]} material={SHADOW_ONLY} castShadow userData={NO_AUTO_SHADOW}>{B([1.04, 2.13, 0.03])}</mesh>
      </group>
    </group>
    {/* The bathroom: its wall where the TV is (tiles inside), the short wall with its door (white, like the bedroom's),
        and everything in it. */}
    <mesh position={[fl.bath.x1 + INNER_WALL / 2, HT / 2, (fl.bath.wallZ + maxZ) / 2]} material={[m.wall, m.bathTile, m.wall, m.wall, m.wall, m.wall]} castShadow>{B([INNER_WALL, HT, maxZ - fl.bath.wallZ])}</mesh>
    {[[fl.bath.x0, fl.bath.door[0]], [fl.bath.door[1], fl.bath.x1]].map(([a, c], i) => <mesh key={i} position={[(a! + c!) / 2, HT / 2, fl.bath.wallZ + INNER_WALL / 2]} material={[m.wall, m.wall, m.wall, m.wall, m.bathTile, m.wall]}>{B([c! - a!, HT, INNER_WALL])}</mesh>)}
    <mesh position={[(fl.bath.door[0] + fl.bath.door[1]) / 2, (HT + 2.12) / 2, fl.bath.wallZ + INNER_WALL / 2]} material={m.wall}>{B([fl.bath.door[1] - fl.bath.door[0], HT - 2.12, INNER_WALL])}</mesh>
    <DoorCasing at={[(fl.bath.door[0] + fl.bath.door[1]) / 2, fl.bath.wallZ + INNER_WALL / 2]} rot={0} m={m} white />
    <group position={[fl.bath.door[0], 0, fl.bath.z0]}>
      <group ref={bathLeaf}>
        <ModelPart file="doors" node="intDoor" />
        {/* (A shadow-only plate a little bigger than the leaf: the slit round a shut door lets no lamp light through.) */}
        <mesh position={[0.5, 1.065, -0.024]} material={SHADOW_ONLY} castShadow userData={NO_AUTO_SHADOW}>{B([1.04, 2.13, 0.03])}</mesh>
      </group>
    </group>
    <group userData={{ noBake: true }}>
    <BathroomThings fl={fl} state={state} link={bath} m={m} lightOn={() => lightsOf(fl.key).bathroom} />
    {/* (Yours, or one you're a guest in: its kitchen's things; otherwise nothing shows.) */}
    <KitchenThings fl={fl} state={state} view={kview} m={m} others={() => actorsAt(fl.key).map((a) => a.view)} />
    {[0, 1, 2].map((i) => <KitchenThings key={`ka${i}`} fl={fl} state={state} view={kview} m={m} actor={() => actorsAt(fl.key)[i] ?? null} />)}
    </group>
    {/* The closet's two doors, hinged at its sides, handles by the middle; inside, your clothes on their hangers. */}
    <group position={[closet.x, 0, closet.z]} rotation-y={closet.rot}>
      <group userData={{ noBake: true }}>
      {state.life.home?.building === fl.key.split("#")[0] && state.life.home?.floor === fl.upper && <ClosetClothes state={state} closet={closet} m={m} />}
      {state.life.home?.building === fl.key.split("#")[0] && state.life.home?.floor === fl.upper && <ClosetShoes state={state} closet={closet} />}
      </group>
      {([-1, 1] as const).map((sd) => <group key={sd} position={[sd * closet.w / 2, 0, closet.d / 2 - 0.015]} ref={sd < 0 ? closetL : closetR}>
        {ak ? <ModelPart file="aptkit" node="closetLeaf" mats={{ wood: m.wood, darkWood: m.darkWood, brass: m.brass }} scale={[-sd * closet.w / 1.6, 1, 1]} /> : <>
          <mesh position={[-sd * closet.w / 4, 1.0, 0]} material={m.wood} castShadow>{B([closet.w / 2 - 0.004, 1.96, 0.025])}</mesh>
          <mesh position={[-sd * closet.w / 4, 1.0, 0.014]} material={m.darkWood}>{B([closet.w / 2 - 0.12, 1.7, 0.004])}</mesh>
          <mesh position={[-sd * (closet.w / 2 - 0.07), 1.1, 0.03]} material={m.brass}>{B([0.02, 0.22, 0.02])}</mesh>
        </>}
      </group>)}
    </group>
    {/* The fridge's door, hinged on its right: the right hand pulls it open by the handle and pushes it shut. */}
    <group position={[fridge.x, 0, fridge.z]} rotation-y={fridge.rot}>
      <group userData={{ noBake: true }}><FridgeContents state={state} fridge={fridge} m={m} aptKey={fl.key} /></group>
      <group position={[fridge.w / 2, 0, fridge.d / 2 - 0.06]}>
        <group ref={fridgeLeaf}>
          {/* The door: white outside, its inside liner lit by the fridge's light; its handle by the left edge. */}
          {ak ? <ModelPart file="aptkit" node="fridgeDoor" mats={{ white: m.white, fridgeLight: m.fridgeLight, steel: m.steel, glass: m.glass }} scale={[fridge.w / 0.78, 1, 1]} /> : <>
            <mesh position={[-fridge.w / 2, 0.93, 0.03]} material={[m.white, m.white, m.white, m.white, m.white, m.fridgeLight]} castShadow>{B([fridge.w, 1.86, 0.06])}</mesh>
            <mesh position={[-fridge.w / 2, 1.2, 0.061]} material={m.s("#e8e8e6", 0.4)}>{B([fridge.w - 0.02, 0.01, 0.01])}</mesh>
            {[0.7, 1.45].map((y) => <mesh key={y} position={[-(fridge.w - 0.08), y, 0.09]} material={m.steel}>{B([0.03, 0.3, 0.03])}</mesh>)}
            {FRIDGE_BINS.map((y) => <mesh key={y} position={[-fridge.w / 2, y, -0.05]} material={m.s("#eef3f5", 0.4)}>{B([fridge.w - 0.14, 0.04, 0.08])}</mesh>)}
            {FRIDGE_BINS.map((y) => <mesh key={`f${y}`} position={[-fridge.w / 2, y + 0.06, -0.088]} material={m.glass}>{B([fridge.w - 0.14, 0.1, 0.006])}</mesh>)}
          </>}
          <DoorDrinks state={state} fridge={fridge} aptKey={fl.key} />
        </group>
      </group>
    </group>
    {/* Hallway: lights, a plant at the far end, a runner of carpet. */}
    {hallLamps(minX, maxX).map((x) => <mesh key={x} position={[x, H - 0.02, (hallZ[0] + hallZ[1]) / 2]} rotation-x={Math.PI / 2} material={m.lamp}><circleGeometry args={[0.18, 18]} /></mesh>)}
    {ak && hallLamps(minX, maxX).map((x) => <ModelPart key={`r${x}`} file="aptkit" node="lampRim" position={[x, H, (hallZ[0] + hallZ[1]) / 2]} scale={[0.18, 1, 0.18]} shadow={false} />)}
    {ak && livingLamps(fl).map(([x, z], i) => <ModelPart key={`lr${i}`} file="aptkit" node="lampRim" position={[x, H, z]} scale={[i === 0 ? 0.25 : 0.2, 1, i === 0 ? 0.25 : 0.2]} shadow={false} />)}
    {ak && <ModelPart file="aptkit" node="lampRim" position={[(minX + divX) / 2, H, (inside0 + maxZ) / 2]} scale={[0.25, 1, 0.25]} shadow={false} />}
    {ak ? <ModelPart file="restaurant" node="plant" position={[maxX - 0.35, 0, hallZ[0] + 0.35]} />
      : <group position={[maxX - 0.35, 0, hallZ[0] + 0.35]}><mesh position-y={0.25} material={m.pot}><cylinderGeometry args={[0.2, 0.16, 0.5, 14]} /></mesh><mesh position-y={0.85} material={m.plant}><icosahedronGeometry args={[0.38, 1]} /></mesh></group>}
    {/* The apartment's ceiling lights. */}
    {livingLamps(fl).map(([x, z], i) => <mesh key={i} ref={(el) => { livLamps.current[i] = el; }} position={[x, H - 0.02, z]} rotation-x={Math.PI / 2} material={m.lamp}><circleGeometry args={[i === 0 ? 0.25 : 0.2, 20]} /></mesh>)}
    <mesh ref={bedLamp} position={[(minX + divX) / 2, H - 0.02, (inside0 + maxZ) / 2]} rotation-x={Math.PI / 2} material={m.lamp}><circleGeometry args={[0.25, 20]} /></mesh>
    {/* Light switches: in the bedroom by its door, in the bathroom by its door (E flips them). */}
    {[[lightSwitches(fl).bedroom, "bedroom"], [lightSwitches(fl).bathroom, "bathroom"], [lightSwitches(fl).living, "living"], [lightSwitches(fl).living2, "living2"]].map(([sw, which]) => {
      const w = sw as ReturnType<typeof lightSwitches>["bedroom"];
      return <group key={which as string} position={[w.x, 1.2, w.z]} rotation-y={w.rot}>
        {ak ? <ModelPart file="aptkit" node="switchPlate" mats={{ white: m.white }} /> : <mesh material={m.white}>{B([0.08, 0.12, 0.012])}</mesh>}
        <mesh ref={which === "bedroom" ? bedToggle : which === "living" ? livToggle : which === "living2" ? liv2Toggle : bathToggle} position={[0, 0, 0.01]} material={m.s("#e8e4dc", 0.4)}>{B([0.022, 0.04, 0.014])}</mesh>
      </group>;
    })}
    {fl.furniture.map((f, i) => <group key={i} position={[f.x, 0, f.z]} rotation-y={f.rot}><Furniture f={f} m={m} /></group>)}
    <group userData={{ noBake: true }}><RoomChairs fl={fl} m={m} />
    {/* The bed's sheet (a cloth: it moves only on your own floor, near the bed). */}
    <BedSheet fl={fl} state={state} mat={m.bed} link={sheet} live={() => state.level?.floor === fl.upper && state.level?.building === fl.key.split("#")[0]} /></group>
  </Baked></group>;
}

const CHAIR_PIECE: AptFurniture = { type: "chair", x: 0, z: 0, rot: 0, w: 0.44, d: 0.44, solid: false };
/** The floor's chairs, where they are now (pulled out and pushed back in as people sit, like a restaurant's). */
function RoomChairs({ fl, m }: { fl: AptFloor; m: FMats }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => fl.items.forEach((it, i) => {
    const g = refs.current[i];
    if (g && it.kind === "chair") { g.position.set(it.x, 0, it.z); g.rotation.y = Math.atan2(it.f[0], it.f[1]); }
  }));
  return <group>
    {fl.items.map((it, i) => it.kind === "chair" ? <group key={i} ref={(g) => { refs.current[i] = g; }} position={[it.x, 0, it.z]} rotation-y={Math.atan2(it.f[0], it.f[1])}><Baked deps={[m]}><Furniture f={CHAIR_PIECE} m={m} /></Baked></group> : null)}
  </group>;
}

// ---------- moving about: the elevator, the apartment door, bed and fridge ----------
type Seat = { x: number; z: number; yaw: number; approach: [number, number]; surface: { x: number; z: number; y: number; lx: number; lz: number } };
type Move = { kind: "board" | "alight" | "keyIn" | "push" | "pull" | "fridge" | "closet" | "sit" | "bed" | "wash" | "toilet" | "shower" | "switch"; plan: Plan | null; t0: number; which?: "apartment" | "bedroom" | "bathroom"; /** The light switch flicked. */ light?: "bedroom" | "bathroom" | "living" | "living2" | "lamp"; from?: [number, number]; fromYaw?: number; keyT?: number; /** The key only locks or unlocks (no going in). */ lockOnly?: boolean; /** …from inside the apartment. */ inside?: boolean; phase?: "open" | "held" | "close" | "down" | "seated" | "up" | "in" | "asleep" | "out" | "sitting"; /** Getting up only as far as sitting on the bed's edge. */ sitStop?: boolean; seat?: Seat; slept?: number; /** The sheet point a hand lifts it by. */ flap?: [number, number] | null };
/**
 * The bed, step by step (seconds). Getting in: beside it facing it, the left hand takes the sheet's top corner and
 * folds it back diagonally (baring the mattress there), let go; turn round and sit on the bare edge; the left hand
 * takes the folded sheet and, lying back with the legs swinging up, brings it over — down to the shoulders; let go.
 * Getting out is that backward (the right hand lifts the sheet off). Then the bed is made: by its side, bent over,
 * the left hand at the head and the right at the foot take the sheet's open edge and lay it out flat again.
 */
/** Durations × BED_PACE (quicker than first made). */
const BED_PACE = 0.8;
const BI = (() => { let a = 0; const at = (d: number) => (a += d * BED_PACE); return { reach: at(0.5), fold: at(1.5), let: at(0.35), turn: at(0.9), sit: at(0.9), lie: at(2.1), grab: at(0.6), pull: at(1.7), release: at(0.5) }; })();
const BO = (() => { let a = 0; const at = (d: number) => (a += d * BED_PACE); return { grab: at(0.6), push: at(1.5), let: at(0.4), rise: at(2.1), up: at(0.9), walk: at(0.9), bend: at(0.55), make: at(2.0), done: at(0.5) }; })();
const ASLEEP = 2.6;
type Grip = "corner" | "head" | "foot" | "pullL" | "pullR";
type BedStep = { x: number; z: number; yaw: number; lean: number; crouch: number; bed: { sit: number; lie: number; legL: number; legR: number } | null;
  left: { grip: Grip; blend: number } | null; right: { grip: Grip; blend: number } | null;
  sheet: { from: SheetShape; to: SheetShape; k: number; lead: SheetLead; lift: number } };
const lerp2 = (a: [number, number], c: [number, number], k: number): [number, number] => [a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k];
/** Spots by the bed: facing it to fold the sheet (and a step along while folding), getting up to sit, making it. */
const bedSpots = (fl: AptFloor) => { const b = fl.bed; return { S: [b.edgeX + 0.42, b.sit[1]] as [number, number], S2: [b.edgeX + 0.34, b.sit[1] - 0.4] as [number, number], up: [b.edgeX + 0.45, b.sit[1]] as [number, number], M: [b.edgeX + 0.36, b.z + 0.1] as [number, number] }; };
const TURNED = { from: "turned" as const, to: "turned" as const, k: 1, lead: "corner" as const, lift: 0 };
/** Sat on the edge (v = 0) to lying flat on the back (v = 1): the legs swing up one after the other, the back goes down. */
function lieDown(fl: AptFloor, v: number) {
  const b = fl.bed, k = (from: number, d: number) => smooth((v - from) / d);
  const legL = k(0, 0.45), legR = k(0.3, 0.45), lie = k(0.4, 0.6), toLie = k(0.35, 0.65), at = lerp2(b.sit, b.lie, toLie);
  return { x: at[0], z: at[1], yaw: Math.PI / 2 + Math.PI / 2 * k(0, 1), bed: { sit: 1, lie, legL, legR } };
}
/** Getting in, `u` seconds after arriving beside the bed. */
function bedInRaw(fl: AptFloor, u: number): BedStep {
  const b = fl.bed, P = bedSpots(fl), k = (from: number, d: number) => smooth((u - from) / d);
  const none = { sit: 0, lie: 0, legL: 0, legR: 0 };
  if (u < BI.fold) {
    const g = k(0, BI.reach), f = k(BI.reach, BI.fold - BI.reach), at = lerp2(P.S, P.S2, f);
    return { x: at[0], z: at[1], yaw: -Math.PI / 2, lean: 0.42 * g, crouch: 0.12 * g, bed: null, left: { grip: "corner", blend: g }, right: null, sheet: { from: "made", to: "turned", k: f, lead: "corner", lift: 0.16 } };
  }
  if (u < BI.let) { const r = 1 - k(BI.fold, BI.let - BI.fold); return { x: P.S2[0], z: P.S2[1], yaw: -Math.PI / 2, lean: 0.42 * r, crouch: 0.12 * r, bed: null, left: { grip: "corner", blend: r }, right: null, sheet: TURNED }; }
  if (u < BI.turn) { const t = k(BI.let, BI.turn - BI.let), at = lerp2(P.S2, P.up, t); return { x: at[0], z: at[1], yaw: -Math.PI / 2 + Math.PI * t, lean: 0, crouch: 0, bed: none, left: null, right: null, sheet: TURNED }; }
  if (u < BI.sit) { const t = k(BI.turn, BI.sit - BI.turn), at = lerp2(P.up, b.sit, t); return { x: at[0], z: at[1], yaw: Math.PI / 2, lean: 0.25 * Math.sin(Math.PI * t), crouch: 0, bed: { ...none, sit: t }, left: null, right: null, sheet: TURNED }; }
  // Lying down flat first (the sheet still turned down; the legs go over it).
  const ld = lieDown(fl, (u - BI.sit) / (BI.lie - BI.sit));
  if (u < BI.lie) return { ...ld, lean: 0, crouch: 0, left: null, right: null, sheet: TURNED };
  // Then, lying, both hands reach down to the sheet's top edge and pull it up over himself, to the shoulders; let go.
  const g = k(BI.lie, BI.grab - BI.lie), pull = k(BI.grab, BI.pull - BI.grab), rel = 1 - k(BI.pull, BI.release - BI.pull), h = Math.min(g, rel);
  return { ...ld, lean: 0, crouch: 0, left: h > 0 ? { grip: "pullL", blend: h } : null, right: h > 0 ? { grip: "pullR", blend: h } : null, sheet: { from: "turned", to: "covering", k: pull, lead: "top", lift: 0.22 } };
}
/** Getting out and making the bed, `t` seconds after waking. */
function bedOutRaw(fl: AptFloor, t: number): BedStep {
  const P = bedSpots(fl), k = (from: number, d: number) => smooth((t - from) / d);
  const lying = lieDown(fl, 1);
  // Lying: both hands take the sheet's top edge and push it down off himself (turned down again); let go.
  if (t < BO.let) {
    const g = k(0, BO.grab), rel = 1 - k(BO.push, BO.let - BO.push), h = Math.min(g, rel);
    return { ...lying, lean: 0, crouch: 0, left: h > 0 ? { grip: "pullL", blend: h } : null, right: h > 0 ? { grip: "pullR", blend: h } : null, sheet: { from: "covering", to: "turned", k: k(BO.grab, BO.push - BO.grab), lead: "top", lift: 0.22 } };
  }
  // Sitting up, the legs swinging down off the bed (lying down, backward).
  if (t < BO.rise) return { ...lieDown(fl, 1 - (t - BO.let) / (BO.rise - BO.let)), lean: 0, crouch: 0, left: null, right: null, sheet: TURNED };
  if (t < BO.up) { const st = bedInRaw(fl, BI.sit - (t - BO.rise)); return { ...st, left: null, right: null, sheet: TURNED }; }
  if (t < BO.walk) { const w = k(BO.up, BO.walk - BO.up), at = lerp2(P.up, P.M, w); return { x: at[0], z: at[1], yaw: Math.PI / 2 - Math.PI * w, lean: 0, crouch: 0, bed: null, left: null, right: null, sheet: { ...TURNED, lead: "open" } }; }
  // Bent over the bed, a hand at each end of its open edge: lay the sheet out flat again (it hangs as made).
  const bend = k(BO.walk, BO.bend - BO.walk), mk = k(BO.bend, BO.make - BO.bend), rel = 1 - k(BO.make, BO.done - BO.make), h = Math.min(bend, rel);
  return { x: P.M[0], z: P.M[1], yaw: -Math.PI / 2, lean: 0.75 * h, crouch: 0.3 * h, bed: null, left: { grip: "head", blend: h }, right: { grip: "foot", blend: h }, sheet: { from: "turned", to: "made", k: mk, lead: "open", lift: 0.28 } };
}
/**
 * The bed's moves as one continuous movement: the step-by-step poses above are sampled at their key times (each
 * step's ends, and through longer steps every ~0.7 s) and passed through on a Catmull-Rom curve, so nothing eases
 * to a stop between steps — only the whole move starts and ends at rest.
 */
function bedKeys(marks: number[]): number[] {
  const out = [0];
  let a = 0;
  for (const b of marks) { const n = Math.max(1, Math.ceil((b - a) / 0.7)); for (let i = 1; i <= n; i++) out.push(a + (b - a) * i / n); a = b; }
  return out;
}
const BI_KEYS = bedKeys([BI.reach, BI.fold, BI.let, BI.turn, BI.sit, BI.lie, BI.grab, BI.pull, BI.release]);
const BO_KEYS = bedKeys([BO.grab, BO.push, BO.let, BO.rise, BO.up, BO.walk, BO.bend, BO.make, BO.done]);
function bedFlow(raw: (t: number) => BedStep, keys: number[], t: number): BedStep {
  const n = keys.length - 1;
  if (t <= keys[0]!) return raw(keys[0]!);
  if (t >= keys[n]!) return raw(keys[n]!);
  let i = 0; while (keys[i + 1]! < t) i++;
  const u = (t - keys[i]!) / (keys[i + 1]! - keys[i]!);
  // The move's ends at rest: the missing neighbour is the one on the other side (zero speed there).
  const idx = [i === 0 ? 1 : i - 1, i, i + 1, i + 1 === n ? n - 1 : i + 2];
  const P = idx.map((j) => raw(keys[j]!)), now = raw(t);
  const cr = (f: (q: BedStep) => number) => { const [a, b, c, d] = P.map(f) as [number, number, number, number]; return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u); };
  const c01 = (v: number) => Math.max(0, Math.min(1, v));
  const bedOf = (q: BedStep) => q.bed ?? { sit: 0, lie: 0, legL: 0, legR: 0 };
  const hand = (side: "left" | "right") => {
    const blend = c01(cr((q) => q[side]?.blend ?? 0));
    const grip = now[side]?.grip ?? P.find((q) => q[side])?.[side]?.grip;
    return blend > 0.001 && grip ? { grip, blend } : null;
  };
  const sameSheet = P.every((q) => q.sheet.from === now.sheet.from && q.sheet.to === now.sheet.to && q.sheet.lead === now.sheet.lead);
  return {
    x: cr((q) => q.x), z: cr((q) => q.z), yaw: cr((q) => q.yaw), lean: cr((q) => q.lean), crouch: Math.max(0, cr((q) => q.crouch)),
    bed: now.bed || P.some((q) => q.bed) ? { sit: c01(cr((q) => bedOf(q).sit)), lie: c01(cr((q) => bedOf(q).lie)), legL: c01(cr((q) => bedOf(q).legL)), legR: c01(cr((q) => bedOf(q).legR)) } : null,
    left: hand("left"), right: hand("right"),
    sheet: sameSheet ? { ...now.sheet, k: c01(cr((q) => q.sheet.k)) } : now.sheet,
  };
}
/** Getting in, `u` seconds after arriving beside the bed. */
function bedIn(fl: AptFloor, u: number): BedStep { return bedFlow((t) => bedInRaw(fl, t), BI_KEYS, u); }
/** Getting out and making the bed, `t` seconds after waking. */
function bedOut(fl: AptFloor, t: number): BedStep { return bedFlow((x) => bedOutRaw(fl, x), BO_KEYS, t); }
/** The closet: both hands take the handles in the middle and swing the two doors open (and shut again). */
const CLOSET = { reach: 0.45, pull: 0.9, release: 0.35, open: 1.45 };
/** The couch's two places to sit: each with the spot in front to sit down from, and where food goes while seated
 * (on the couch beside). (The chairs are the room's items, sat on like a restaurant's.) */
function seatsOf(fl: AptFloor): Seat[] {
  const out: Seat[] = [];
  for (const f of fl.furniture) {
    const fx = Math.sin(f.rot), fz = Math.cos(f.rot);
    if (f.type === "couch") for (const side of [-0.5, 0.5]) {
      const ax = Math.cos(f.rot), az = -Math.sin(f.rot);
      const x = f.x + ax * side + fx * 0.08, z = f.z + az * side + fz * 0.08;
      out.push({ x, z, yaw: f.rot, approach: [x + fx * 0.6, z + fz * 0.6], surface: { x: f.x - ax * side * 0.6 + fx * 0.1, z: f.z - az * side * 0.6 + fz * 0.1, y: 0.5, lx: ax * 0.15, lz: az * 0.15 } });
    }
  }
  return out;
}
/** The fridge: reach for the handle, pull the door open (it swings round with the hand), let go; the same back. */
const FRIDGE = { reach: 0.4, pull: 1.0, release: 0.3, step: 0.55, back: 0.45, open: 1.75 };
const KEY = { walk: 0.9, reach: 0.55, turn: 0.45, back: 0.4 };

/**
 * The apartment buildings: their outsides, the lobby's elevator doors, and the floor the player is on; and the
 * moves — calling the elevator (E at its doors), riding it (its buttons come up close: press a floor; the doors
 * close, 2 seconds a floor, and open on that floor), the apartment door (only yours, with your key in hand: the key
 * goes in and turns, back in the pocket, then the door is pushed open into the apartment; coming out it's pulled),
 * the bed (sleep) and the fridge.
 */
export function Apartments({ state, city }: { state: GameState; city: City }) {
  const buildings = useBuildings(city, (b) => b.venue === "apartments");
  const m = useFloorMats();
  const move = useRef<Move | null>(null);
  /** Asleep (or getting into or out of bed) from first person: the view's distance to go back to. */
  const bedFp = useRef<number | null>(null);
  const doorAngle = useRef(0), bedAngle = useRef(0), fridgeAngle = useRef(0), closetAngle = useRef(0), bathAngle = useRef(0);
  const baths = useRef(new Map<string, BathLink>());
  /** The kitchen in play (your own apartment's): its moves, what its things show. */
  const kitchen = useRef(new KitchenRun());
  const lastKc = useRef<KCtx | null>(null);
  // Q in the kitchen is looked at first (before the inventory's and the food's own Q): pour, to the sink, to the
  // table, clear it — from where the player is now (the rest of the place as of the last frame).
  useFrame(() => {
    const kc = lastKc.current, kr = kitchen.current;
    if (!state.kitchenQ || !kc || kr.busy || state.seat) return;
    const [lx, lz] = toLocal(kc.fl.frame, state.pos.x, state.pos.z);
    if (kr.q({ ...kc, now: state.simulationTime, lx, lz, yaw: state.rotY - kc.fl.frame.rot })) { state.dropQueued = false; state.kitchenQ = false; }
  }, -0.9);
  /** The ceiling lights that really light (always there, so the scene's lights never change in number): on your
   * floor, the hallway, the main room, the bedroom and the bathroom — those two by their switches — and the
   * elevator car's dim light. */
  const floorsGroup = useRef<THREE.Group>(null), shadowTick = useRef(0);
  const carLight = useRef<THREE.PointLight>(null);
  // (Kept in the save: switched on or off, they stay that way after leaving and after closing the game; a floor
  // never switched has every light off.)
  const lightsOf = (key: string): Lights => { const all = state.life.aptLights ??= {}; return all[key] ??= LIGHTS_OFF(); };
  const bathLink = (key: string) => { let l = baths.current.get(key); if (!l) { l = newBathLink(); baths.current.set(key, l); } return l; };
  const [shown, setShown] = useState<AptFloor[]>([]);
  const shownKeys = useRef("");
  const cache = useRef(new Map<string, AptFloor>());
  const prompt = useRef<{ visible: boolean; x: number; y: number; z: number; label?: string | undefined; box?: AimBox | null; always?: boolean }>({ visible: false, x: 0, y: 0, z: 0 });
  const ownScript = useRef(false);
  const sleeping = useRef(0);
  /** Every building's elevator (shared in a room), and the floors this player called/pressed this frame. */
  const liftSys = useRef<LiftSystem | null>(null);
  const myCalls = useRef<{ b: string; floor: number }[]>([]);
  /** Pressing an elevator's call button: when, the step there (from, to, how long), the facing, the button (world)
   *  and the hand; the call goes in once, as the hand gets there. */
  const press = useRef<{ t0: number; walk: number; from: [number, number]; stand: [number, number]; yaw: number; at: THREE.Vector3; hand: "left" | "right"; done: boolean; call: () => void } | null>(null);
  const doorsDone = useRef(new WeakSet<object>());
  const aptShare = useRef(new AptShare());
  /** The other players at work in kitchens (by peer): what to draw of them, the places they're using. */
  const actors = useRef(new Map<string, KitchenActor & { key: string; at: string[]; raw: string; target: KView; fx: FloorFx | null; fxT: FloorFx | null }>());
  /** When each floor's lights were last flicked (by you or adopted from someone else's flick): Date.now(). */
  const lightsAt = useRef(new Map<string, number>());
  /** Floors whose bathroom / bed sheet are being shown from another player (put back when they stop). */
  const fromOthers = useRef({ bath: new Set<string>(), sheet: new Set<string>() });
  const showTimer = useRef(0);
  /** Doors closing behind someone who has walked on: which, how it was used (pushed open: leave; pulled: enter), when. */
  const closing = useRef<{ which: "apartment" | "bedroom" | "bathroom"; kind: "leave" | "enter"; from: [number, number]; fromYaw: number; start: number; keep: GameState["lightKeep"]; peek: GameState["lightPeek"] }[]>([]);
  const lastPeek = useRef<GameState["lightPeek"]>(null);
  /** Each floor's bedsheet and the hand holding its corner. */
  const sheets = useRef(new Map<string, SheetLink>());
  const sheetLink = (key: string) => { let l = sheets.current.get(key); if (!l) { l = { from: "made", to: "made", k: 1, lead: "top", lift: 0, points: null }; sheets.current.set(key, l); } return l; };
  /** Putting things in the fridge: the one in hand now, and how far the character has stepped in (0..1). */
  const load = useRef<{ name: string; t0: number; slot: [number, number, number]; drink: boolean; placed: boolean } | null>(null);
  const loadStep = useRef(0);
  const carry = useRef<THREE.Group>(null);
  const [carryName, setCarryName] = useState<string | null>(null);

  const byKey = useMemo(() => new Map(buildings.map((b) => [aptKey(b), b])), [buildings]);
  const lift = () => { const l = (liftSys.current ??= new LiftSystem(byKey)); l.byKey = byKey; return l; };
  /** The floor a building's car shows, and which way it's going. */
  const carShown = (bkey: string): { floor: number; dir: number } => { const c = lift().car(bkey); return { floor: carFloor(c), dir: carDir(c) }; };
  const lobbyOf = (key: string) => { const b = byKey.get(key); return b ? venueLayout(b) : null; };
  /** The car's height now (world). */
  const carY = (bkey: string) => carWorldY(lift().shownY(bkey));
  // Every floor's (and the lobby's) elevator doors: open while the car is stopped there with its doors open.
  /** Whether the car's been called to that floor and isn't there yet (the call button's ring lit). */
  const calledTo = (bkey: string, fl: number) => () => { const c = lift().car(bkey); return c.stops.includes(fl) && !(atFloor(c, fl) && doorsOf(c) > 0.05); };
  const elevatorOpen = (bkey: string, fl: number) => () => { const c = lift().car(bkey); return atFloor(c, fl) ? doorsOf(c) : 0; };

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1), now = state.simulationTime, p = state.pos;
    const inter = state.interior;
    const lobby = inter?.phase === "inside" && (!state.level || state.level.floor <= 1) ? (() => { const b = byKey.get(inter.key); return b ? { b, layout: venueLayout(b) } : null; })() : null;
    let lvl = state.level, fb = lvl ? byKey.get(lvl.building) : undefined;
    // Never up in the air: on a floor of a building that isn't there (a changed world), back down outside its door.
    if (lvl && !fb && buildings.length && !isMallLift(lvl.building)) {
      const out = state.interior?.outside;
      state.level = null; state.interior = null; state.inCar = false; move.current = null; lvl = null;
      if (out) state.pos.set(out[0], SIDEWALK_H, out[1]); else state.pos.y = SIDEWALK_H;
    }
    // Each floor's room is made once and kept (with the others in state.rooms).
    const floorOf = (b: Building, n: number) => {
      const k = floorKey(b, n);
      let f = cache.current.get(k);
      if (!f) { f = aptFloorOf(b, n); cache.current.set(k, f); }
      if (!state.rooms.has(k)) state.rooms.set(k, f);
      return f;
    };
    const floor = lvl && fb && lvl.floor >= 2 && lvl.floor <= APT_FLOORS ? floorOf(fb, lvl.floor) : null;
    // At P (the garage's level: the landing in front of the elevator, out of the car): the lobby's frame, P's height.
    const pg = !lobby && !lvl ? pAt(p.x, p.z, p.y) : null, pLobby = pg ? (() => { const b = byKey.get(pg.key); return b ? { b, layout: venueLayout(b) } : null; })() : null;
    // The floors drawn: the player's, and while the elevator runs the floor it's at and the one it goes to — so the
    // floor it arrives at is already there (nothing pops in, nothing outside shows).
    const want: AptFloor[] = floor ? [floor] : [];
    // (Up on the roof, or climbing to it: the top floor, seen down the hatch.)
    if (lvl && fb && lvl.floor === ROOF_FLOOR) want.push(floorOf(fb, APT_FLOORS));
    // (Riding: the floors the car is passing, so the one it stops at is already there.)
    const ls = state.liftShown, lsb = ls ? byKey.get(ls.b) : undefined;
    if (ls && lsb) for (const n of ls.floors) if (n >= 2 && n <= APT_FLOORS) { const f = floorOf(lsb, n); if (!want.includes(f)) want.push(f); }
    // (On the stairs: the floors just above and below too — seen through the stairwell's doorways.)
    if (lvl && fb && state.stairGround) for (const n of [lvl.floor - 1, lvl.floor + 1]) if (n >= 2 && n <= APT_FLOORS) { const f = floorOf(fb, n); if (!want.includes(f)) want.push(f); }
    if (!lvl && lobby && state.stairGround) { const f = floorOf(lobby.b, 2); if (!want.includes(f)) want.push(f); }
    const keys = want.map((f) => f.key).sort().join();
    if (keys !== shownKeys.current) { shownKeys.current = keys; setShown(want); }

    const frameNow = lobby ? lobby.layout.frame : floor?.frame ?? pLobby?.layout.frame;
    const yNow = lvl ? lvl.y : pLobby ? P_Y : SIDEWALK_H;
    const toW = (x: number, z: number) => (frameNow ? toWorld(frameNow, x, z) : [x, z] as [number, number]);
    const reachW = (r: Reach | null) => { if (!r || !frameNow) return null; const [x, z] = toWorld(frameNow, r.at[0], r.at[2]); return { at: new THREE.Vector3(x, yNow + r.at[1], z), blend: r.blend, pole: r.pole }; };
    const scriptFrom = (pose: GPose | BathPose | { x: number; z: number; yaw: number; lean: number; left: Reach | null; right: Reach | null; crouch?: number; sit?: number; bed?: NonNullable<BedStep["bed"]> }): Script => {
      const own = pose as { legs?: Script["legs"]; shuffle?: number };
      if (own.legs || own.shuffle) return { ...scriptOf(pose), ...(own.legs ? { legs: own.legs, walk: 0 } : {}), shuffle: own.shuffle ?? 0 };
      const inBed = (pose as { bed?: NonNullable<BedStep["bed"]> }).bed;
      if (inBed) { const sc = scriptOf(pose); return { ...sc, walk: 0, bed: inBed }; }
      return scriptOf(pose);
    };
    const scriptOf = (pose: GPose | { x: number; z: number; yaw: number; lean: number; left: Reach | null; right: Reach | null; crouch?: number; sit?: number }): Script => {
      const [x, z] = toW(pose.x, pose.z), prev = state.foodScript, wy = frameNow ? worldYaw(frameNow, pose.yaw) : pose.yaw;
      // Steps play backward when stepping back.
      const dx = prev ? x - prev.x : 0, dz = prev ? z - prev.z : 0, d = Math.hypot(dx, dz), back = dx * Math.sin(wy) + dz * Math.cos(wy) < -0.3 * d;
      return { x, z, yaw: wy, walk: (back ? -1 : 1) * d / Math.max(dt, 1e-3), sit: (pose as { sit?: number }).sit ?? 0, shuffle: 0, lean: pose.lean, left: reachW(pose.left), right: reachW(pose.right), crouch: pose.crouch ?? 0 };
    };

    // ---------- the elevators ----------
    // You walk in and out yourself; inside, E for the buttons. The car goes where it's asked (by anyone, residents
    // too), stopping 8 s at each floor; you ride it if you're in it. Three people at most.
    let script: Script | null = null;
    const L0 = lobby?.layout ?? floor ?? pLobby?.layout;
    const bHere = lobby ? aptKey(lobby.b) : lvl?.building ?? (pLobby ? aptKey(pLobby.b) : undefined);
    const bOb = bHere ? byKey.get(bHere) : undefined, sh = bOb ? shaftOf(bOb) : null;
    const meLocal = L0 ? toLocal(L0.frame, p.x, p.z) : null;
    // (The shaft's own place is in the lobby's frame — floors use the whole building's, offset from it.)
    const meShaft = sh ? toLocal(sh.L.frame, p.x, p.z) : null;
    const insideCar = !!sh && !!meShaft && inCarAt(sh, meShaft[0], meShaft[1]);
    // (At P the car's way in and out is its back doorway, onto the garage's hall.)
    const atPNow = !!pLobby || state.level?.floor === 0;
    const inDoor = !!sh && !!meShaft && (atPNow ? Math.abs(meShaft[0] - sh.cx) < 0.75 && Math.abs(meShaft[1] - sh.L.bounds.minZ) < 0.4 : inDoorAt(sh, meShaft[0], meShaft[1]));
    state.noJump = !!meLocal && !!L0 && Math.abs(meLocal[0] - (L0.bounds.minX + SHAFT / 2)) < SHAFT / 2 && meLocal[1] < L0.bounds.minZ + SHAFT + 0.1 && meLocal[1] > L0.bounds.minZ - 0.25;
    state.inCar = insideCar;
    state.carRide = insideCar && bHere ? { b: bHere, y: carY(bHere) } : null;
    state.carYOf = (b) => (byKey.has(b) ? carY(b) : null);
    {
      let near = bHere;
      if (!near) { let best = 90; for (const [k, bb] of byKey) { const d = Math.hypot(bb.x - p.x, bb.z - p.z); if (d < best) { best = d; near = k; } } }
      const myFloor = lvl && lvl.floor <= APT_FLOORS ? lvl.floor : pLobby ? 0 : 1;
      for (const f of state.liftPress) if (bHere) myCalls.current.push({ b: bHere, floor: f });
      state.liftPress = [];
      const home = state.life.home, ls0 = lift();
      ls0.rented = (bk) => {
        const free = freeFloors(state.worldSeed, bk, timeInfo(state.elapsed).day);
        return Array.from({ length: APT_FLOORS - 1 }, (_, i) => i + 2).filter((f) => !free.includes(f) && !(home?.building === bk && home.floor === f));
      };
      state.liftBridge = ls0.bridge;
      // Your apartment (and whether it's locked), so nobody else in the room rents it, and they can come in when open.
      state.liftLink?.setHome(home ? { b: home.building, floor: home.floor, locked: !home.unlocked } : null);
      // (In Bell Mall its own code says where you are, and its calls and presses come in through state.liftCalls.)
      myCalls.current.push(...state.liftCalls); state.liftCalls = [];
      state.liftSystem = ls0;
      ls0.update(dt, now, state.liftLink, state.mallMe ?? { b: near ?? null, floor: myFloor, inCar: insideCar, inDoor, ...(meShaft && bHere ? { x: meShaft[0], z: meShaft[1] } : {}) }, myCalls.current);
      myCalls.current = [];
      // The residents about the elevator (in it, waiting, walking by) are solid: nobody walks through them.
      state.liftBodies = bHere && sh ? ls0.riders.filter((r) => r.b === bHere && (r.floor === myFloor || (r.inCar && insideCar))).map((r) => {
        const [x, z] = toWorld(sh.L.frame, r.x, r.z);
        return { x, z, r: 0.24 };
      }) : [];
      // Residents through a lobby's street door: it swings for them (as for anyone).
      const wall = performance.now() / 1000;
      for (const u of ls0.doorUses) {
        if (doorsDone.current.has(u)) continue;
        doorsDone.current.add(u);
        state.extraDoorUses = [...state.extraDoorUses.filter((x) => wall - x.start < 30), { key: u.key, leaf: u.leaf, mode: "open", start: wall - (now - u.at), lead: u.lead, pass: u.lead + OPENER_PASS[u.leaf] }];
      }
      if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __lift?: unknown }).__lift = lift();
    }
    const car: Car | null = bHere ? lift().car(bHere) : null;
    if (car && bHere && bOb) {
      const cf = carFloor(car), stopped = car.phase !== "moving" && car.phase !== "idle";
      if (insideCar) {
        // In it: its floor under your feet (from the lobby too); stopped at a floor, that floor's yours.
        if (!state.level) state.level = { building: bHere, floor: pLobby ? 0 : 1, y: floorY(pLobby ? 0 : 1) };
        // (In the car at P you're in the lobby's room — the car's walls and doors are its: it's the same shaft.)
        if (!state.interior && pLobby && state.rooms.has(bHere)) state.interior = { key: bHere, phase: "inside", startedAt: 0, from: [0, 0], fromYaw: 0, outside: toWorld(pLobby.layout.frame, OUTSIDE[0], OUTSIDE[1]), outsideYaw: worldYaw(pLobby.layout.frame, 0), cameraSet: true };
        state.level.y = carY(bHere);
        if (stopped && state.level.floor !== cf && Math.abs(car.y - cf) < 1e-3) {
          state.level.floor = cf;
          if (state.interior) state.interior.key = cf <= 1 ? bHere : floorOf(bOb, cf).key;
        }
        const a = Math.floor(lift().shownY(bHere)), c2 = Math.ceil(lift().shownY(bHere));
        state.liftShown = { b: bHere, floors: [...new Set([a, c2, state.level.floor])], screen: cf };
      } else {
        state.liftShown = null;
        // (Out of it at P: in the garage — its walls, its floor; in the lobby: on the ground again.)
        if (state.level?.floor === 0 && lobby) { state.level = null; state.interior = null; }
        else if (state.level && state.level.floor <= 1 && lobby) state.level = null;
      }
      // The doorway: open while its doors are open at this floor and there's room in it (or you're in it).
      const myFloor = state.level?.floor ?? (pLobby ? 0 : 1), full = lift().occupancy(bHere, [{ b: bHere, floor: myFloor, inCar: insideCar, inDoor }, ...(state.liftLink?.others() ?? [])]) - (insideCar ? 1 : 0) >= CAPACITY;
      const doorOpen = atFloor(car, myFloor) && doorsOf(car) > 0.5 && (insideCar || inDoor || !full);
      // (Shut doors are a wall for the camera — inside the car and out: a closed elevator is part of the wall.)
      const shutNow = !atFloor(car, myFloor) || doorsOf(car) < 0.12;
      const dz = myFloor === 0 ? shaftOf(bOb).L.bounds.minZ : shaftOf(bOb).front, out = myFloor === 0 ? -1 : 1;
      // (In the room's own frame: a floor's is the whole building's, offset from the lobby's the shaft is measured in.)
      if (shutNow && L0) { const sh = shaftOf(bOb), [wx, wz] = toWorld(sh.L.frame, sh.cx, dz), [rx, rz] = toLocal(L0.frame, wx, wz); state.liftShut = { x: rx, z: rz, hx: LIFT_DOOR / 2 + 0.1 }; } else state.liftShut = null;
      // Its doors open here: the car's light seen from outside, the hallway's from inside (kept each to its own side
      // of the doorway). The normal points out of the car.
      if (!shutNow) {
        const sh = shaftOf(bOb), [x, z] = toWorld(sh.L.frame, sh.cx, dz), [x1, z1] = toWorld(sh.L.frame, sh.cx, dz + out);
        state.liftLook = { b: bHere, x, z, nx: x1 - x, nz: z1 - z };
      } else state.liftLook = null;
      if (floor) setLiftDoor(floor.liftDoor, !doorOpen);
      const lr = lobby ? state.rooms.get(aptKey(lobby.b)) as (VenueLayout | undefined) : undefined;
      // (The lobby's room is the car's at P too: there its back doorway opens, its front stays shut.)
      if (lr?.liftDoor) setLiftDoor(lr.liftDoor, !(doorOpen && myFloor !== 0));
      if (lr?.liftBack) setLiftDoor(lr.liftBack, !(doorOpen && myFloor === 0));
      // (At P, out of the car, the doors are the garage's wall while shut.)
      pDoorOpen.set(bHere, atFloor(car, 0) && doorsOf(car) > 0.5 && (insideCar || inDoor || !full || myFloor !== 0));
      // The buttons' view of it.
      if (state.uiLock === "elevator") state.liftView = { b: bHere, floor: cf, dir: carDir(car), stops: [...car.stops] };
    } else { state.liftShown = null; state.inCar = false; state.liftShut = null; state.liftLook = null; }
    if (state.uiLock === "elevator" && !insideCar && !(state.liftView && isMallLift(state.liftView.b))) { state.uiLock = null; state.liftView = null; }
    const eRide = insideCar && !!car && car.phase === "moving" ? car : null;
    function here(): { x: number; z: number; yaw: number } { const [x, z] = frameNow ? toLocal(frameNow, p.x, p.z) : [p.x, p.z]; return { x, z, yaw: hereYaw() }; }
    function here2(): [number, number] { const h = here(); return [h.x, h.z]; }
    function hereYaw() { return frameNow ? state.rotY - frameNow.rot : state.rotY; }

    // ---------- doors swinging shut by themselves (whoever went through has walked on) ----------
    state.glowPeek = null;
    closing.current = closing.current.filter((c) => {
      const tt = now - c.start, done = c.kind === "leave" ? LEAVE.done + leaveLead(c.from) : ENTER.done + enterLead(c.from);
      const a = tt >= done ? 0 : c.kind === "leave" ? leavePose(tt, c.from, c.fromYaw).door.left : enterPose(tt, c.from, c.fromYaw).door.right;
      if (c.which === "apartment") doorAngle.current = a; else if (c.which === "bathroom") bathAngle.current = a; else bedAngle.current = a;
      // The room you came out of stays lit until this door is shut.
      if (c.keep && tt < done) state.lightKeep = { ...c.keep, until: performance.now() + 600 };
      // The light coming through it keeps coming, narrowing with the door, until it's shut (DoorGlow).
      if (c.peek && c.peek.glow !== 0 && tt < done) state.glowPeek = { ...c.peek, open: Math.sin(Math.min(Math.PI / 2, Math.max(0, a))) };
      return tt < done;
    });
    // ---------- the hinged doors (the apartment's and the bedroom's) ----------
    const mv = move.current;
    lastPeek.current = state.lightPeek; state.lightPeek = null;
    if (!eRide && mv && floor && (mv.kind === "keyIn" || mv.kind === "push" || mv.kind === "pull")) {
      const t = now - mv.t0, which = mv.which ?? "apartment", F = floor.hinged[which], c = Math.cos(F.theta), sn = Math.sin(F.theta);
      const setAngle = (a: number) => { if (which === "apartment") doorAngle.current = a; else if (which === "bathroom") bathAngle.current = a; else bedAngle.current = a; };
      // The door's frame: origin at the doorway's edge, +z into the room the door opens into (the opening is local
      // x −1..0, like the restaurants' left leaf); going in pushes it open, coming out (mirrored) pulls it.
      const fr = (u: number, v: number): [number, number] => [F.ox + u * c + v * sn, F.oz - u * sn + v * c];
      // How far past the doorway he can walk (into the room going in; out of it, mirrored, coming out): clear of the
      // shutting door's leaf if there's room, a body's width short of anything in the way.
      const clearAhead = (mirror: boolean) => {
        const sgn = mirror ? -1 : 1, [ox, oz] = fr(sgn * -0.45, sgn * 0.05), [ex, ez] = fr(sgn * -0.45, sgn * 1.05);
        const hit = rayProps(roomProps(floor), ox, oz, ex - ox, ez - oz, 3);
        return Math.max(0.6, Math.min(1.25, (hit?.t ?? 3) - 0.42));
      };
      const toRoom = (pose: { x: number; z: number; yaw: number; lean: number; left: Reach | null; right: Reach | null }, mirror: boolean) => {
        const sx = mirror ? -1 : 1;
        const r = (h: Reach | null): Reach | null => { if (!h) return null; const [x, z] = fr(sx * h.at[0], h.at[2]); return { at: [x, h.at[1], z], blend: h.blend, pole: h.pole }; };
        // Rooms here are small: past the doorway the walk is shortened (not the restaurants' 2.6 m), but far enough that
        // the door swings shut behind him without passing through him (its leaf is a metre: about 1.2 m in), and never
        // into whatever stands ahead (the couch, the closet, the toilet: a body's width short of it). Where he's let go
        // (the pose's depth at `free`, 1.46 m) maps to that depth. (The steps shorten with it: legs follow the distance.)
        const depth = clearAhead(mirror), k = Math.max(0, (depth - 0.35) / (1.46 - 0.35));
        const squeeze = (v: number) => (!mirror && v > 0.35 ? 0.35 + (v - 0.35) * k : mirror && v < -0.35 ? -0.35 + (v + 0.35) * k : v);
        const [x, z] = fr(sx * pose.x, squeeze(pose.z));
        return { x, z, yaw: (mirror ? -pose.yaw : pose.yaw) + F.theta, lean: pose.lean, left: mirror ? r(pose.right) : r(pose.left), right: mirror ? r(pose.left) : r(pose.right), crouch: 0 };
      };
      const finish = () => { state.pos.x = script!.x; state.pos.z = script!.z; state.rotY = script!.yaw; move.current = null; script = null; };
      // Through the doorway and clear of the door: free to walk on; the door swings shut behind on its own.
      const release = (kind: "leave" | "enter", from: [number, number], fromYaw: number, start: number) => { closing.current.push({ which, kind, from, fromYaw, start, keep: state.lightKeep, peek: lastPeek.current }); finish(); };
      if (mv.kind === "keyIn" && t < mv.keyT!) {
        // Walk up, the key goes into the lock, turns, comes back out (into the pocket).
        // (The lock's inside knob when locking from inside the apartment.)
        const [lx, lz] = mv.inside ? fr(-0.13, 0.05) : fr(-0.13, -INNER_WALL - 0.05), lock: [number, number, number] = [lx, 1.05, lz];
        const sp = planAt(mv.plan!, Math.min(t, KEY.walk)).pose;
        let right: Reach | null = null;
        const a = t - KEY.walk;
        if (a > 0) {
          const reach = smooth(a / KEY.reach), turn = smooth((a - KEY.reach) / KEY.turn), back = smooth((a - KEY.reach - KEY.turn) / KEY.back);
          right = { at: [lock[0] + 0.03 * Math.sin(turn * Math.PI), lock[1] + 0.02 * turn, lock[2]], blend: reach * (1 - back), pole: "out" };
          if (back > 0.5 && state.heldSlot !== null && heldKind(state) === "key") state.heldSlot = null;
        }
        script = scriptFrom({ ...sp, right, left: null, lean: 0.05 });
        setAngle(0);
        // The key turned: locked, or unlocked.
        if (mv.lockOnly && a > KEY.reach + KEY.turn * 0.5 && mv.phase !== "held") {
          mv.phase = "held";
          const h = state.life.home;
          if (h) { h.unlocked = !h.unlocked; }
        }
      } else if (mv.kind === "keyIn" && mv.lockOnly) {
        // (Done: where the body is now, it stays.)
        move.current = null;
      } else if (mv.kind === "keyIn" || mv.kind === "push") {
        // The door pushed open into the room and walked through (the restaurants' way out).
        const tt = mv.kind === "keyIn" ? t - mv.keyT! : t;
        const from: [number, number] = mv.kind === "keyIn" ? [-0.45, -0.72] : mv.from!, fromYaw = mv.kind === "keyIn" ? 0 : mv.fromYaw!;
        const total = LEAVE.done + leaveLead(from), free = LEAVE.free + leaveLead(from), pose = leavePose(Math.min(tt, total), from, fromYaw);
        script = scriptFrom(toRoom(pose, false));
        setAngle(pose.door.left);
        if (tt >= free) release("leave", from, fromYaw, now - tt);
      } else {
        // Coming back out: the door pulled open (the restaurants' way in, mirrored) and through.
        const from = mv.from!, free = ENTER.free + enterLead(from);
        const pose = enterPose(Math.min(t, free), from, mv.fromYaw!);
        script = scriptFrom(toRoom(pose, true));
        setAngle(pose.door.right);
        if (t >= free) release("enter", from, mv.fromYaw!, mv.t0);
      }
      // The room beyond the door is lit from the moment the move starts (not once you're through), and, when the room
      // you're leaving is dark, its light comes through the opening onto the floor (LightPool / DoorGlow).
      if (!(mv.kind === "keyIn" && mv.lockOnly)) {
        const inner = which === "apartment" ? "main" : which === "bathroom" ? "bath" : "bed", outer = which === "apartment" ? "hall" : "main";
        const goingIn = mv.kind !== "pull", dest = goingIn ? inner : outer, src = goingIn ? outer : inner;
        const lt = lightsOf(floor.key), lit = (r: string) => r === "bed" ? !!lt.bedroom : r === "bath" ? !!lt.bathroom : r === "main" ? !!lt.living || !!lt.living2 : true;
        const a = which === "apartment" ? doorAngle.current : which === "bathroom" ? bathAngle.current : bedAngle.current;
        // The doorway's face on the room beyond's side, and its normal pointing into that room (in the world).
        const pz = goingIn ? 0 : -INNER_WALL, n = goingIn ? 1 : -1;
        const [rx, rz] = fr(-0.5, pz), [qx, qz] = fr(-0.5, pz + n);
        const [wx, wz] = toW(rx, rz), [ux, uz] = toW(qx, qz);
        // (The source side's face, for the glow on its floor.)
        const [sx0, sz0] = fr(-0.5, goingIn ? -INNER_WALL : 0), [gx, gz] = toW(sx0, sz0);
        state.lightPeek = { room: dest, x: wx, z: wz, nx: ux - wx, nz: uz - wz, open: Math.sin(Math.min(Math.PI / 2, Math.max(0, a))),
          glow: lit(dest) && !lit(src) ? 1 : lit(src) && !lit(dest) ? -1 : 0, gx, gz, y: yNow };
        // The room being left stays lit (on its side of the doorway) through the whole move and until the door has
        // swung shut behind you (kept on by the door's closing, `closing` above).
        // (Not the living room through the bathroom's door: its front part, by the TV, lies past that wall's line.)
        state.lightKeep = { room: src, cut: which === "bathroom" && src === "main" ? null : { x: gx, z: gz, nx: wx - ux, nz: wz - uz }, until: performance.now() + 600 };
      }
    }
    // ---------- the fridge ----------
    if (!eRide && mv && floor && mv.kind === "fridge") {
      const fz = floor.furniture.find((f) => f.type === "fridge")!, yaw = fz.rot + Math.PI;
      const fc = Math.cos(fz.rot), fs = Math.sin(fz.rot);
      // Where the handle is with the door open `a` (radians), in the room (hinge on the right, handle on the left).
      const handle = (a: number): [number, number, number] => {
        const hx = -(fz.w - 0.08), hz = 0.09, ca = Math.cos(a), sa = Math.sin(a);
        const lx = fz.w / 2 + hx * ca + hz * sa, lz = fz.d / 2 - 0.06 - hx * sa + hz * ca;
        return [fz.x + lx * fc + lz * fs, 1.12, fz.z - lx * fs + lz * fc];
      };
      const stand = [floor.spots.fridge[0], floor.spots.fridge[1] - 0.05] as [number, number];
      const t = now - mv.t0;
      // One big step back (making room for the door) and, once it's open, one step in again.
      const backAt = (k: number): [number, number] => [stand[0] - Math.sin(yaw) * FRIDGE.back * k, stand[1] - Math.cos(yaw) * FRIDGE.back * k];
      if (mv.phase === "open") {
        const walk = mv.plan!.total, a = t - walk;
        const sp = planAt(mv.plan!, Math.min(t, walk)).pose;
        // Take the handle; pull the door open stepping back with it; let go; step in.
        const pull = smooth((a - FRIDGE.reach) / FRIDGE.pull), angle = FRIDGE.open * pull;
        const blend = a < 0 ? 0 : a < FRIDGE.reach ? smooth(a / FRIDGE.reach) : 1 - smooth((a - FRIDGE.reach - FRIDGE.pull) / FRIDGE.release);
        const stepIn = smooth((a - FRIDGE.reach - FRIDGE.pull - FRIDGE.release) / FRIDGE.step);
        fridgeAngle.current = a > FRIDGE.reach ? angle : 0;
        const [bx, bz] = a > 0 ? backAt(pull * (1 - stepIn)) : [sp.x, sp.z];
        script = scriptFrom({ ...sp, x: bx, z: bz, lean: 0.06 * blend, left: null, right: blend > 0 ? { at: handle(fridgeAngle.current), blend, pole: "out" } : null });
        if (a >= FRIDGE.reach + FRIDGE.pull + FRIDGE.release + FRIDGE.step) { mv.phase = "held"; state.pos.x = script.x; state.pos.z = script.z; state.rotY = script.yaw; script = null; state.uiLock = "fridge"; state.keys.clear(); }
      } else if (mv.phase === "held") {
        // The fridge's panel is up; closing it pushes the door shut (once everything being stored is in).
        fridgeAngle.current = FRIDGE.open;
        const busy = state.fridgeLoad.length > 0 || load.current !== null;
        loadStep.current = Math.max(0, Math.min(1, loadStep.current + (busy ? dt : -dt) / 0.4));
        // Each thing: the right hand takes it (out of the bag in the left hand, or up from the hands), puts it in its
        // place — food on the next free shelf spot, a drink in the door's next bin spot — and comes back.
        const fwd: [number, number] = [Math.sin(yaw), Math.cos(yaw)], lft: [number, number] = [Math.cos(yaw), -Math.sin(yaw)];
        const step = smooth(loadStep.current) * 0.28, at: [number, number] = [stand[0] + fwd[0] * step, stand[1] + fwd[1] * step];
        if (!load.current && state.fridgeLoad.length && loadStep.current >= 1) {
          const next = state.fridgeLoad.shift()!, drink = isDrinkName(next.name), split = fridgeSplit(fridgeOf(state));
          if (next.bag && state.groceryBag) { const i = state.groceryBag.indexOf(next.bag); if (i >= 0) state.groceryBag.splice(i, 1); if (!state.groceryBag.length) state.groceryBag = null; }
          let slot: [number, number, number];
          if (drink) {
            const i = Math.min(split.drinks.length, FRIDGE_DRINKS - 1), bin = FRIDGE_BINS[Math.floor(i / 3)]!, k = i % 3;
            const dx = -fz.w / 2 - 0.2 + k * 0.2, dz = -0.05, a = FRIDGE.open, ca = Math.cos(a), sa = Math.sin(a);
            const lx = fz.w / 2 + dx * ca + dz * sa, lz = fz.d / 2 - 0.06 - dx * sa + dz * ca;
            slot = [fz.x + lx * fc + lz * fs, bin + 0.12, fz.z - lx * fs + lz * fc];
          } else {
            const i = Math.min(split.food.length, FRIDGE_FOOD - 1), shelf = FRIDGE_SHELVES[Math.floor(i / 5)]!, k = i % 5;
            const lx = -fz.w / 2 + 0.1 + k * (fz.w - 0.2) / 4, lz = -fz.d / 2 + 0.04 + 0.14 + (k % 2) * 0.12;
            slot = [fz.x + lx * fc + lz * fs, shelf + 0.06, fz.z - lx * fs + lz * fc];
          }
          load.current = { name: next.name, t0: now, slot, drink, placed: false };
        }
        const L = load.current;
        let right: Reach | null = null, crouch = 0, lean = 0.06 * loadStep.current;
        if (L) {
          const t = now - L.t0;
          // Where the thing is picked from: the bag (beside the left leg) or held up in front.
          const lh = state.avatar.body[9];
          let from: [number, number, number] = [at[0] + fwd[0] * 0.3 - lft[0] * 0.05, 1.0, at[1] + fwd[1] * 0.3 - lft[1] * 0.05];
          if (state.groceryBag && lh) { const v = handWorld(lh, new THREE.Vector3()); const [bx, bz] = toLocal(floor.frame, v.x, v.z); from = [bx + fwd[0] * 0.05, v.y - yNow - 0.18, bz + fwd[1] * 0.05]; }
          const k1 = smooth(t / 0.35), k2 = smooth((t - 0.35) / 0.55), k3 = smooth((t - 0.95) / 0.35);
          const p3 = [0, 1, 2].map((i) => from[i]! + (L.slot[i]! - from[i]!) * k2) as [number, number, number];
          right = { at: p3, blend: k1 * (1 - k3), pole: "out" };
          const low = L.drink ? 0 : L.slot[1] < 0.7 ? 0.6 : L.slot[1] < 1.0 ? 0.25 : 0;
          crouch = low * smooth((t - 0.2) / 0.5) * (1 - k3);
          lean += (L.drink ? 0.05 : 0.22) * k2 * (1 - k3);
          if (!L.placed && t >= 0.9) { L.placed = true; fridgeOf(state).push(L.name); }
          if (t >= 1.3) load.current = null;
        }
        if (loadStep.current > 0) script = scriptFrom({ x: at[0], z: at[1], yaw, crouch, lean, left: null, right });
        if (state.uiLock !== "fridge" && !busy && loadStep.current <= 0) { mv.phase = "close"; mv.t0 = now; }
      } else {
        // The opening backward: step back, take the handle, push the door shut stepping in with it, let go.
        const out = smooth(t / FRIDGE.step), u = t - FRIDGE.step;
        const push = smooth((u - FRIDGE.reach) / FRIDGE.pull), angle = FRIDGE.open * (1 - push);
        const blend = u < 0 ? 0 : u < FRIDGE.reach ? smooth(u / FRIDGE.reach) : 1 - smooth((u - FRIDGE.reach - FRIDGE.pull) / FRIDGE.release);
        fridgeAngle.current = u > FRIDGE.reach ? angle : FRIDGE.open;
        const [bx, bz] = backAt(u > FRIDGE.reach ? 1 - push : out);
        script = scriptFrom({ x: bx, z: bz, yaw, crouch: 0, lean: 0.05 * blend, left: null, right: blend > 0 ? { at: handle(fridgeAngle.current), blend, pole: "out" } : null });
        if (u >= FRIDGE.reach + FRIDGE.pull + FRIDGE.release) { fridgeAngle.current = 0; move.current = null; script = null; }
      }
    }
    // ---------- the closet ----------
    if (!eRide && mv && floor && mv.kind === "closet") {
      const c = floor.furniture.find((f) => f.type === "closet")!, cc = Math.cos(c.rot), cs = Math.sin(c.rot);
      // The two handles (by the middle) with the doors open `a`: the left door is hinged at the left edge, the right at the right.
      const handle = (side: 1 | -1, a: number): [number, number, number] => {
        const hx = -side * (c.w / 2 - 0.06), hz = 0.04, r = side * a, ca = Math.cos(-r), sa = Math.sin(-r);
        const lx = side * c.w / 2 + hx * ca + hz * sa, lz = c.d / 2 - hx * sa + hz * ca;
        return [c.x + lx * cc + lz * cs, 1.1, c.z - lx * cs + lz * cc];
      };
      void handle;
      const hand = (a: number, blend: number) => ({ left: blend > 0 ? { at: handleAt(-1, a), blend, pole: "out" as const } : null, right: blend > 0 ? { at: handleAt(1, a), blend, pole: "out" as const } : null });
      function handleAt(side: 1 | -1, a: number): [number, number, number] {
        // side −1 the left door (hinge at −w/2, opens with −a), +1 the right (hinge at +w/2, opens with +a).
        const hx = -side * (c.w / 2 - 0.07), hz = 0.05, rot = side === -1 ? -a : a, ca = Math.cos(rot), sa = Math.sin(rot);
        const lx = side * c.w / 2 + hx * ca + hz * sa, lz = c.d / 2 - hx * sa + hz * ca;
        return [c.x + lx * cc + lz * cs, 1.1, c.z - lx * cs + lz * cc];
      }
      const t = now - mv.t0, yaw = c.rot + Math.PI;
      if (mv.phase === "open") {
        const walk = mv.plan!.total, a = t - walk, sp = planAt(mv.plan!, Math.min(t, walk)).pose;
        const pull = smooth((a - CLOSET.reach) / CLOSET.pull), blend = a < 0 ? 0 : a < CLOSET.reach ? smooth(a / CLOSET.reach) : 1 - smooth((a - CLOSET.reach - CLOSET.pull) / CLOSET.release);
        closetAngle.current = a > CLOSET.reach ? CLOSET.open * pull : 0;
        script = scriptFrom({ ...sp, lean: 0.05 * blend, ...hand(closetAngle.current, blend) });
        if (a >= CLOSET.reach + CLOSET.pull + CLOSET.release) { mv.phase = "held"; state.pos.x = script.x; state.pos.z = script.z; state.rotY = script.yaw; script = null; state.uiLock = "closet"; state.keys.clear(); }
      } else if (mv.phase === "held") {
        closetAngle.current = CLOSET.open;
        if (state.uiLock !== "closet") { mv.phase = "close"; mv.t0 = now; }
      } else {
        const stand = mv.plan!.segs[mv.plan!.segs.length - 1]!.pose(1);
        const push = smooth((t - CLOSET.reach) / (CLOSET.pull * 0.85)), blend = t < CLOSET.reach ? smooth(t / CLOSET.reach) : 1 - smooth((t - CLOSET.reach - CLOSET.pull * 0.85) / CLOSET.release);
        closetAngle.current = t > CLOSET.reach ? CLOSET.open * (1 - push) : CLOSET.open;
        script = scriptFrom({ x: stand.x, z: stand.z, yaw, crouch: 0, lean: 0.05 * blend, ...hand(closetAngle.current, blend) });
        if (t >= CLOSET.reach + CLOSET.pull * 0.85 + CLOSET.release) { closetAngle.current = 0; move.current = null; script = null; }
      }
    }
    // ---------- the bed: getting in, asleep, getting out, making it ----------
    const link = floor ? sheetLink(floor.key) : null;
    let bedPrompt: string | null = null;
    if (!eRide && mv && floor && mv.kind === "bed" && link) {
      const t = now - mv.t0, grips = sheetGrips(floor);
      // A hand on the sheet: at that point of it (where the sheet has it now).
      const hold = (h: { grip: Grip; blend: number } | null): Reach | null => {
        if (!h || h.blend <= 0) return null;
        const ij = h.grip === "pullL" ? grips.pullL : h.grip === "pullR" ? grips.pullR : h.grip === "head" ? grips.head : h.grip === "foot" ? grips.foot : grips.corner;
        const pt = sheetPoint(link, ij[0], ij[1]);
        return pt ? { at: [pt[0], pt[1] + 0.03, pt[2]], blend: h.blend, pole: "out" } : null;
      };
      const play = (st: BedStep) => {
        link.from = st.sheet.from; link.to = st.sheet.to; link.k = st.sheet.k; link.lead = st.sheet.lead; link.lift = st.sheet.lift;
        script = scriptFrom({ x: st.x, z: st.z, yaw: st.yaw, lean: st.lean, crouch: st.crouch, left: hold(st.left), right: hold(st.right), ...(st.bed ? { bed: st.bed } : {}) });
      };
      if (mv.phase === "in") {
        const walk = mv.plan!.total;
        if (t < walk) script = scriptFrom(planAt(mv.plan!, t).pose);
        else {
          const u = t - walk;
          play(bedIn(floor, Math.min(u, BI.release)));
          if (u >= BI.release) {
            // Asleep: the night passes (in a shared room the clock is everyone's, so only rest), energy comes back.
            mv.phase = "asleep"; mv.t0 = now; state.uiLock = "sleep"; state.keys.clear();
            // Energy by the hours slept (to 6 AM): an hour or less +10%, eight or more full.
            const slept = hoursTo6(timeInfo(state.elapsed).hours);
            // (On your own the night passes at once; in a room only once everyone's asleep — RoomClockSync moves the
            // clock on, and you wake when morning comes.)
            if (!state.npcLink) { state.elapsed = wakeElapsed(state.elapsed); state.energy = sleepEnergy(state.energy, slept); }
            mv.slept = slept;
          }
        }
      } else if (mv.phase === "asleep") {
        play({ ...bedIn(floor, BI.release), left: null, right: null });
        // Morning: on your own after a moment (the night's already passed); in a room when the clock reaches it.
        const morning = !state.npcLink ? t >= ASLEEP : !canSleepAt(timeInfo(state.elapsed).hours);
        if (morning) {
          state.uiLock = null; mv.phase = "out"; mv.t0 = now; mv.flap = null;
          if (state.npcLink) state.energy = sleepEnergy(state.energy, mv.slept ?? 8);
          goalEvent(state, "sleep");
          const h = Math.round((mv.slept ?? 8) * 10) / 10;
        } else if (state.bedGetUp) {
          // "Get up": sitting up on the bed's edge (and staying there).
          state.uiLock = null; mv.phase = "out"; mv.t0 = now; mv.flap = null; mv.sitStop = true;
        }
      } else if (mv.phase === "sitting") {
        // Sat on the bed's edge: Space (or Jump) stands up; E lies back down to sleep while it's still night
        // (before 5 AM) — after that, E stands up too.
        play(bedOut(floor, BO.rise));
        const night = canSleepAt(timeInfo(state.elapsed).hours);
        bedPrompt = night ? "E SLEEP · SPACE GET UP" : "E GET UP";
        if (state.jumpQueued || state.standQueued || (state.interactQueued && !night)) { mv.phase = "out"; mv.t0 = now - BO.rise; mv.sitStop = false; }
        else if (state.interactQueued && night) { mv.phase = "in"; mv.t0 = now - (mv.plan!.total + BI.sit); }
        state.interactQueued = false; state.jumpQueued = false; state.standQueued = false;
      } else if (mv.phase === "out") {
        if (mv.sitStop && t >= BO.rise) { mv.phase = "sitting"; mv.t0 = now; play(bedOut(floor, BO.rise)); }
        else play(bedOut(floor, Math.min(t, BO.done)));
        if (mv.phase === "out" && t >= BO.done) { const P = bedSpots(floor), [x, z] = toW(P.M[0], P.M[1]); state.pos.x = x; state.pos.z = z; state.rotY = worldYaw(floor.frame, -Math.PI / 2); link.from = link.to = "made"; link.k = 1; move.current = null; script = null; }
      }
    }
    // ---------- the bathroom: washing the hands, the toilet, the shower ----------
    const bl = floor ? bathLink(floor.key) : null;
    {
      const lt = floor ? lightsOf(floor.key) : null;
      // The floor's ceiling lights (the room ones by their switches; the hallway's three always on), offered to
      // the light pool, which lights the nearest of them for real.
      const offer = (id: string, at: [number, number], on: boolean, power: number, distance: number, color: string, decay?: number, seen?: { x: number; z: number; nx: number; nz: number } | null, height = 2.36) => {
        if (!floor || !on) return;
        const [x, z] = toW(at[0], at[1]);
        lightFixture({ id: `${floor.key}:${id}`, x, y: (state.inCar ? floorY(floor.upper) : yNow) + height, z, power, distance, color, ...(decay !== undefined ? { decay } : {}), room: id.startsWith("hall") ? "hall" : id.startsWith("main") ? "main" : id.startsWith("bed") ? "bed" : id,
          ...(seen ? { plainOK: true, must: true, cut: seen } : {}) });
      };
      const F = floor;
      // Which of the floor's rooms you're in (for lights that can't cast shadows: only that room's are lit).
      if (state.inCar) state.lightRoom = "car";
      else if (state.stairGround) state.lightRoom = "stairs";
      else if (F) {
        const [lx, lz] = toLocal(F.frame, p.x, p.z), B = F.bath;
        state.lightRoom = lz < F.wallZ + INNER_WALL / 2 ? "hall" : lx >= B.x0 && lx <= B.x1 && lz >= B.z0 ? "bath" : lx < F.divX ? "bed" : "main";
      } else state.lightRoom = state.garage ? "garage" : state.interior && LOBBY_KEYS.has(state.interior.key) ? "lobby" : null;
      // Headlights and other spot lights reach this floor only through its windows (lightCut winPass).
      setWindowFloor(F && F.upper >= 2 && F.upper <= APT_FLOORS ? { frame: F.frame, bounds: F.bounds, y: F.y, ceiling: FLOOR_CLEAR, ws: F.windowSide, hallEnd: F.wallZ + INNER_WALL / 2, divX: F.divX, bath: F.bath, front: F.front, side: F.side, top: WIN.y1 } : null);
      if (F) {
        const hz = (F.hallZ[0] + F.hallZ[1]) / 2, rz = (F.wallZ + INNER_WALL + F.bounds.maxZ) / 2;
        // (Every lamp as bright as the bedroom's, reaching LAMP.distance.)
        const { power: Pw, distance: D, decay: K } = LAMP;
        offer("bath", [(F.bath.x0 + F.bath.x1) / 2, (F.bath.z0 + F.bath.z1) / 2], !!lt?.bathroom, Pw, D, "#fff4e6", K);
        // (The hallway's three are all lit while you're in it — LightPool takes every lamp of your room. From the
        // elevator with its doors open here they're lit too, kept to the hallway's side of its doorway.)
        // On the stairs: the hallways of the floor just below your feet and the one just above stay lit (each on its
        // own floor's height), so walking off the stairs into a hallway never switches its lamps on — they only go
        // when you're on another floor.
        if (state.stairGround && !state.inCar && state.level) {
          const lo = Math.max(1, Math.min(APT_FLOORS, [...Array(APT_FLOORS).keys()].map((i) => i + 1).filter((n) => floorY(n) <= p.y + 0.05).pop() ?? 1));
          for (const n of [lo, lo + 1]) {
            if (n < 2 || n > APT_FLOORS || n === F.upper) continue;
            hallLamps(F.bounds.minX, F.bounds.maxX).forEach((x, i) => {
              const [wx, wz] = toW(x, hz);
              lightFixture({ id: `${F.key.replace(/#\d+$/, "")}#${n}:hall${i}`, x: wx, y: floorY(n) + 2.36, z: wz, power: Pw, distance: D, color: "#ffefd6", decay: K, room: "hall", must: true, ...(i === 0 ? { pri: 50 } : {}) });
            });
          }
        }
        if (state.stairGround && !state.inCar) hallLamps(F.bounds.minX, F.bounds.maxX).forEach((x, i) => { const [wx, wz] = toW(x, hz); lightFixture({ id: `${F.key}:hall${i}`, x: wx, y: yNow + 2.36, z: wz, power: Pw, distance: D, color: "#ffefd6", decay: K, room: "hall", must: true, ...(i === 0 ? { pri: 50 } : {}) }); });
        else hallLamps(F.bounds.minX, F.bounds.maxX).forEach((x, i) => offer(`hall${i}`, [x, hz], true, Pw, D, "#ffefd6", K, state.inCar && state.liftLook ? { x: state.liftLook.x - state.liftLook.nx * 0.12, z: state.liftLook.z - state.liftLook.nz * 0.12, nx: state.liftLook.nx, nz: state.liftLook.nz } : null));
        livingLamps(F).forEach((at, i) => offer(i ? "main2" : "main", at, !!(i ? lt?.living2 : lt?.living), Pw, D, "#fff2df", K));
        offer("bed", [(F.bounds.minX + F.divX) / 2, rz], !!lt?.bedroom, Pw, D, "#ffe9cf", K);
        // The bedside floor lamp: a real light like the ceiling's, a little dimmer, inside its shade.
        const fl0 = F.furniture.find((f) => f.type === "lamp");
        if (fl0) offer("bedLamp", [fl0.x, fl0.z], !!lt?.lamp, Pw * LAMP_SHARE, D * 0.8, "#ffdcae", K, null, LAMP_BULB);
      }
      // Everything on the floors drawn casts and takes shadows (so each room's light stays in its room).
      const n = shadowTick.current++;
      if (n % 30 === 0 && floorsGroup.current) shadowEverything(floorsGroup.current);
    }
    if (bl) {
      // The curtain sways a little after it moves, and settles.
      bl.sway *= Math.exp(-1.4 * dt);
      if (bl.paper === "drop" && now - bl.paperAt > 0.7) bl.paper = "none";
    }
    if (!eRide && mv && floor && bl && (mv.kind === "wash" || mv.kind === "toilet" || mv.kind === "shower")) {
      const t = now - mv.t0, walk = mv.plan!.total;
      const total = mv.kind === "wash" ? WASH.down : mv.kind === "toilet" ? TOILET.watch : SHOWER.let4;
      if (mv.kind === "shower") {
        // The camera held on the shower the whole time.
        const v = showerView(floor), [px, pz] = toW(v.pos[0], v.pos[2]), [ax, az] = toW(v.at[0], v.at[2]);
        state.camLock = { pos: [px, yNow + v.pos[1], pz], at: [ax, yNow + v.at[1], az], by: "shower" };
      }
      if (t < walk) script = scriptFrom(planAt(mv.plan!, t).pose);
      else {
        const u = Math.min(t - walk, total), c0 = bl.curtain;
        const pose = mv.kind === "wash" ? washAt(floor, u, bl) : mv.kind === "toilet" ? toiletAt(floor, u, bl, now) : showerAt(floor, u, bl);
        bl.sway = Math.min(0.08, bl.sway + Math.abs(bl.curtain - c0) * 0.5);
        script = scriptFrom(pose);
        if (t - walk >= total) {
          state.pos.x = script.x; state.pos.z = script.z; state.rotY = script.yaw;
          bl.sink = 0; bl.shower = 0; bl.flush = -1;
          if (mv.kind === "shower") { bl.curtain = 0; state.camLock = null; }
          move.current = null; script = null;
        }
      }
    } else if (state.camLock?.by === "shower" && !(mv?.kind === "shower")) state.camLock = null;
    // ---------- the kitchen (your own apartment's) ----------
    const kr = kitchen.current;
    kr.watch(state);
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __kitchen?: KitchenRun }).__kitchen = kr;
    const ownFloor = !!floor && !!lvl && state.life.home?.building === lvl.building && state.life.home.floor === lvl.floor;
    // (Another player's apartment you're in: its kitchen is shared with you.)
    const guestKey = floor && lvl && !ownFloor && (state.liftLink?.homes() ?? []).some((h) => h.b === lvl.building && h.floor === lvl.floor) ? floor.key : null;
    aptShare.current.step(state, dt, now, guestKey, kitchen.current.busy);
    // The other players' kitchen doings (for drawing them, and so nobody uses a place someone's at).
    {
      const seen = new Set<string>(), k2 = 1 - Math.exp(-18 * dt);
      for (const { peer, json } of state.liftLink?.shows() ?? []) {
        const rig = state.remoteRigs.get(peer);
        if (!rig) continue;
        seen.add(peer);
        let a = actors.current.get(peer);
        if (!a) { a = { id: peer, key: "", at: [], raw: "", view: newKView(), target: newKView(), hands: { left: null, right: null }, rig, meal: null, fx: null, fxT: null }; actors.current.set(peer, a); }
        a.rig = rig;
        if (a.raw !== json) {
          a.raw = json;
          try {
            const w = JSON.parse(json) as KShowWire, v = w.v, T = a.target;
            a.key = w.key; a.at = w.at ?? []; a.hands = { left: w.hands?.left ?? null, right: w.hands?.right ?? null };
            a.fxT = w.fx ?? null;
            if (a.fxT && !a.fx) a.fx = { ...a.fxT, bath: a.fxT.bath ? { ...a.fxT.bath } : null };
            Object.assign(T, { door: v.door ?? 0, lid: v.lid ?? 0, canOpen: v.canOpen ?? 0, canTilt: v.canTilt ?? 0, potTilt: v.potTilt ?? 0, water: v.water ?? 0, pourK: v.pourK ?? 0 });
            Object.assign(a.view, { stream: v.stream ?? null, can: v.can ?? null, washing: v.washing ?? null, drying: v.drying ?? [], pourInto: v.pourInto ?? 0, holdL: v.holdL ?? null, holdR: v.holdR ?? null });
            if ((v.tossAge ?? -1) >= 0) { if (a.view.tossAt < 0 || now - a.view.tossAt > 0.6) a.view.tossAt = now - v.tossAge!; } else a.view.tossAt = -1;
            if (v.eat) { if (!a.view.eat || a.view.eat.chair !== v.eat.chair) a.view.eat = { chair: v.eat.chair, t0: now - v.eat.age, T: v.eat.T }; a.meal = { bites: v.eat.bites }; } else { a.view.eat = null; a.meal = null; }
          } catch { /* not a show */ }
        }
        // (The turning, tipping and pouring eased between their updates.)
        for (const f of ["door", "lid", "canOpen", "canTilt", "potTilt", "water", "pourK"] as const) a.view[f] += (a.target[f] - a.view[f]) * k2;
        // (Their doors and the curtain eased the same way; the rest as it comes.)
        if (a.fxT && a.fx) {
          for (const f of ["d", "bd", "ba", "fr", "cl"] as const) a.fx[f] += (a.fxT[f] - a.fx[f]) * k2;
          const cu = a.fx.bath?.cu ?? 0;
          a.fx.bath = a.fxT.bath ? { ...a.fxT.bath, cu: cu + (a.fxT.bath.cu - cu) * k2 } : null;
          a.fx.sh = a.fxT.sh; a.fx.lt = a.fxT.lt;
        } else a.fx = null;
      }
      for (const id of actors.current.keys()) if (!seen.has(id)) actors.current.delete(id);
    }
    // The other players' bathroom, bed sheet and light switches, on their floor (not while you're using them yourself).
    {
      const mine = move.current, myKey = floor?.key ?? null, fo = fromOthers.current;
      const busyBath = !!mine && (mine.kind === "wash" || mine.kind === "toilet" || mine.kind === "shower");
      const busyBed = !!mine && mine.kind === "bed";
      const byKey = new Map<string, typeof actors.current extends Map<string, infer A> ? A[] : never>();
      for (const a of actors.current.values()) if (a.fx && a.key) { const l = byKey.get(a.key) ?? []; l.push(a); byKey.set(a.key, l); }
      for (const [key, list] of byKey) {
        // Bathroom: whoever is using it (else nobody: back to still).
        if (!(busyBath && key === myKey)) {
          const using = list.find((a) => a.fx!.bath);
          const bl = bathLink(key);
          if (using) {
            const b = using.fx!.bath!;
            Object.assign(bl, { sink: b.si, shower: b.sh, curtain: b.cu, sway: b.sw, flush: b.fl, paper: b.pp, paperAt: now - b.pa });
            fo.bath.add(key);
          } else if (fo.bath.has(key)) { Object.assign(bl, newBathLink()); fo.bath.delete(key); }
        }
        // The bed sheet: whoever is in (or getting into / out of) bed.
        if (!(busyBed && key === myKey)) {
          const inBed = list.find((a) => a.fx!.sh);
          const sl = sheetLink(key);
          if (inBed) { const w = inBed.fx!.sh!; Object.assign(sl, { from: w.f, to: w.t, k: w.k, lead: w.l, lift: w.li }); fo.sheet.add(key); }
          else if (fo.sheet.has(key)) { Object.assign(sl, { from: "made", to: "made", k: 1, lead: "top", lift: 0 }); fo.sheet.delete(key); }
        }
        // Lights: the latest flick anyone made.
        for (const a of list) {
          const lt = a.fx!.lt;
          if (lt && lt.at > (lightsAt.current.get(key) ?? 0)) { const l = lightsOf(key); l.bedroom = lt.b; l.bathroom = lt.ba; l.living = !!lt.l; l.living2 = lt.l2 ?? !!lt.l; l.lamp = !!lt.lp; lightsAt.current.set(key, lt.at); }
        }
      }
      // (Someone who left mid-shower or out of bed: things go back to still.)
      for (const key of [...fo.bath]) if (!byKey.has(key) && !(busyBath && key === myKey)) { Object.assign(bathLink(key), newBathLink()); fo.bath.delete(key); }
      for (const key of [...fo.sheet]) if (!byKey.has(key) && !(busyBed && key === myKey)) { Object.assign(sheetLink(key), { from: "made", to: "made", k: 1, lead: "top", lift: 0 }); fo.sheet.delete(key); }
    }
    const hereActors = floor ? [...actors.current.values()].filter((a) => a.key === floor.key) : [];
    /** Places on this floor another player is using right now (the kitchen's, the fridge, the bathroom's). */
    const takenHere = () => new Set(hereActors.flatMap((a) => a.at));
    const kc: KCtx | null = (ownFloor || (!!floor && state.aptHere?.key === floor.key)) && floor ? (() => {
      const [klx, klz] = toLocal(floor.frame, p.x, p.z);
      const others = (state.liftLink?.others() ?? []).filter((o) => o.b === lvl!.building && o.floor === lvl!.floor && o.x !== undefined).map((o) => [o.x!, o.z!] as [number, number]);
      return { state, fl: floor, now, lx: klx, lz: klz, yaw: state.rotY - floor.frame.rot, world: (x: number, z: number) => toW(x, z), y0: yNow, claims: new Set(hereActors.flatMap((a) => a.at)), others };
    })() : null;
    // What you're doing in the kitchen, for the others (ten times a second, when it changes).
    showTimer.current -= dt;
    if (state.liftLink && showTimer.current <= 0) {
      showTimer.current = 0.1;
      const kr0 = kitchen.current, v = kr0.view, r3 = (x: number) => Math.round(x * 100) / 100;
      const h = state.life.kitchen.hands, tossAge = v.tossAt >= 0 && now - v.tossAt < 0.6 ? r3(now - v.tossAt) : -1;
      // (What you're moving on this floor — doors, fridge, closet, bathroom, bed, lights — for everyone else here.)
      const mvNow = move.current, bl0 = floor ? bathLink(floor.key) : null, sl0 = floor ? sheetLink(floor.key) : null;
      const inBath = !!mvNow && (mvNow.kind === "wash" || mvNow.kind === "toilet" || mvNow.kind === "shower");
      const fx: FloorFx | null = floor ? {
        d: r3(doorAngle.current), bd: r3(bedAngle.current), ba: r3(bathAngle.current), fr: r3(fridgeAngle.current), cl: r3(closetAngle.current),
        bath: inBath && bl0 ? { si: r3(bl0.sink), sh: r3(bl0.shower), cu: r3(bl0.curtain), sw: r3(bl0.sway), fl: r3(bl0.flush), pp: bl0.paper, pa: r3(now - bl0.paperAt) } : null,
        sh: mvNow?.kind === "bed" && sl0 ? { f: sl0.from, t: sl0.to, k: r3(sl0.k), l: sl0.lead, li: r3(sl0.lift) } : null,
        lt: lightsAt.current.has(floor.key) ? { b: lightsOf(floor.key).bedroom, ba: lightsOf(floor.key).bathroom, l: lightsOf(floor.key).living, l2: lightsOf(floor.key).living2, lp: !!lightsOf(floor.key).lamp, at: lightsAt.current.get(floor.key)! } : null,
      } : null;
      // (Places you're using, so nobody else does at the same time: the kitchen's, and the fridge and bathroom.)
      const using: string[] = [...(kc && kr0.busy ? kr0.stations : [])];
      if (kc && state.uiLock === "cook") using.push(`stove${state.kitchenAsk?.burner ?? 0}`);
      if (kc && state.uiLock === "rack") using.push("rack");
      if (kc && state.uiLock === "cupboard") using.push("sink");
      if (mvNow?.kind === "fridge" || state.uiLock === "fridge") using.push("fridge");
      if (mvNow?.kind === "wash") using.push("bath-sink");
      if (mvNow?.kind === "toilet") using.push("toilet");
      if (mvNow?.kind === "shower") using.push("shower");
      const wire: KShowWire | null = kc ? { fx: fx!, key: kc.fl.key, at: [...new Set(using)], hands: h, v: { door: r3(v.door), lid: r3(v.lid), canOpen: r3(v.canOpen), canTilt: r3(v.canTilt), potTilt: r3(v.potTilt), water: r3(v.water), stream: v.stream, can: v.can, washing: v.washing, drying: v.drying, pourK: r3(v.pourK), pourInto: v.pourInto, holdL: v.holdL, holdR: v.holdR, tossAge, eat: v.eat && state.meal ? { chair: v.eat.chair, age: Math.round((now - v.eat.t0) * 2) / 2, T: v.eat.T, bites: state.meal.bites ?? 3 } : null } } : null;
      // (Off the kitchen — the hallway, someone's floor with no kitchen of yours — only the floor's moving things.)
      const wire2: KShowWire | null = wire ?? (floor && fx ? { fx, key: floor.key, at: [...new Set(using)], hands: { left: null, right: null }, v: {} } : null);
      state.liftLink.setShow(wire2 ? JSON.stringify(wire2) : null);
    }
    if (kc && !eRide && !move.current) {
      if (!kr.busy) kr.answer(kc);
      lastKc.current = kc;
      if (kr.busy) {
        const pose = kr.step(kc);
        if (pose) {
          script = scriptFrom(pose);
          if (!kr.busy) { const [x, z] = toW(pose.x, pose.z); state.pos.x = x; state.pos.z = z; state.rotY = worldYaw(floor!.frame, pose.yaw); script = null; }
        }
      }
      kr.seated(kc);
    } else if (!kc && kr.busy) { kr.mv = null; kr.view.choosing = false; if (state.uiLock === "cupboard") state.uiLock = null; if (state.camLock?.by === "cupboard") state.camLock = null; }
    if (!kc || eRide || move.current) lastKc.current = null;
    state.kitchenQ = false;
    // ---------- a light switch flicked ----------
    if (!eRide && mv && floor && mv.kind === "switch" && mv.plan) {
      const t = now - mv.t0, r = planAt(mv.plan, t, mv.keyT ?? -1);
      mv.keyT = t;
      if (r.events.includes("flick") && mv.light) { const lt = lightsOf(floor.key), w = mv.light; lt[w] = !lt[w]; lightsAt.current.set(floor.key, Date.now()); }
      script = scriptFrom(r.pose);
      if (r.done) { move.current = null; script = null; }
    }
    // ---------- sitting on the couch (the chairs sit like a restaurant's: RestaurantInteraction runs them) ----------
    if (!eRide && mv && floor && mv.kind === "sit") {
      const st = mv.seat!, t = now - mv.t0, SIT = 0.9;
      // The hands come to rest on the knees as one sits (and leave them getting up).
      const knees = (k: number): { left: Reach | null; right: Reach | null } => {
        if (k <= 0.02) return { left: null, right: null };
        const fx = Math.sin(st.yaw), fz = Math.cos(st.yaw), lx = Math.cos(st.yaw), lz = -Math.sin(st.yaw), b = smooth(k);
        const knee = (side: 1 | -1): Reach => ({ at: [st.x + fx * 0.42 + lx * side * 0.12, CHAIR.seatTop + 0.16, st.z + fz * 0.42 + lz * side * 0.12], blend: b, pole: "out" });
        return { left: knee(1), right: knee(-1) };
      };
      const at = (k: number) => ({ x: st.approach[0] + (st.x - st.approach[0]) * k, z: st.approach[1] + (st.z - st.approach[1]) * k });
      if (mv.phase === "down") {
        const walk = mv.plan!.total;
        if (t < walk) script = scriptFrom(planAt(mv.plan!, t).pose);
        else {
          // Back to the seat, lowering down onto it (leaning forward a little on the way).
          const k = smooth((t - walk) / SIT), p2 = at(k);
          script = scriptFrom({ ...p2, yaw: st.yaw, lean: 0.25 * Math.sin(Math.PI * k), ...knees(k), sit: k });
          if (t - walk >= SIT) { mv.phase = "seated"; mv.t0 = now; }
        }
      } else if (mv.phase === "seated") {
        // (While eating, the eating arm takes over from the knee.)
        script = scriptFrom({ x: st.x, z: st.z, yaw: st.yaw, lean: 0.06, ...(state.eating || state.put || state.grab ? { left: null, right: null } : knees(1)), sit: 1 });
        const [sx, sz] = toW(st.surface.x, st.surface.z), [ax, az] = toW(st.surface.x + st.surface.lx, st.surface.z + st.surface.lz);
        state.seatSurface = { x: sx, z: sz, y: yNow + st.surface.y, yaw: worldYaw(floor.frame, st.yaw + Math.PI), lx: ax - sx, lz: az - sz };
        // E or Space: up again (once anything set down has been eaten and taken back up, or right away).
        if ((state.interactQueued || state.standQueued) && !state.eating && !state.put && !state.grab) { state.interactQueued = false; state.standQueued = false; mv.phase = "up"; mv.t0 = now; state.seatSurface = null; }
        state.interactQueued = false; state.standQueued = false;
      } else {
        const k = 1 - smooth(t / SIT), p2 = at(k);
        script = scriptFrom({ ...p2, yaw: st.yaw, lean: 0.25 * Math.sin(Math.PI * k), ...knees(k), sit: k });
        if (t >= SIT) { state.pos.x = script.x; state.pos.z = script.z; state.rotY = script.yaw; move.current = null; script = null; }
      }
    }
    if (!(mv?.kind === "sit" && mv.phase === "seated")) state.seatSurface = null;
    // This building's moves drive the body; when they end it's the player's again.
    state.asleep = move.current?.kind === "bed" && move.current.phase === "asleep";
    state.bedGetUp = false;
    // Going to bed in first person: the camera steps out behind (third person) till you're up again, then back.
    const inBed = move.current?.kind === "bed";
    if (inBed && state.firstPerson) { bedFp.current = state.camDistance; state.firstPerson = false; state.camDistance = 3.4; state.camPitch = 0.35; }
    else if (!inBed && bedFp.current !== null) { state.firstPerson = true; state.camDistance = bedFp.current; bedFp.current = null; }
    // Calling the elevator: a step up to the button if it's out of reach, a hand out to press it (the call goes in
    // as the finger touches it), and the hand back.
    const pz = press.current;
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __press?: unknown }).__press = pz && { t: now - pz.t0, walk: pz.walk, hand: pz.hand, script: !!script };
    if (pz && !script) {
      const t = now - pz.t0, end = pz.walk + PRESS_T;
      if (t >= pz.walk + PRESS_T * 0.5 && !pz.done) { pz.done = true; pz.call(); }
      if (t >= end) press.current = null;
      else {
        const w = pz.walk > 0 ? Math.min(1, t / pz.walk) : 1, e = w * w * (3 - 2 * w);
        const x = pz.from[0] + (pz.stand[0] - pz.from[0]) * e, z = pz.from[1] + (pz.stand[1] - pz.from[1]) * e;
        const u = Math.max(0, t - pz.walk) / PRESS_T, k = Math.sin(Math.PI * Math.min(1, u)), reach: WorldReach = { at: pz.at, blend: Math.min(1, k * 1.25), pole: "out" };
        script = { x, z, yaw: pz.yaw, walk: w < 1 ? 1 : 0, sit: 0, shuffle: 0, lean: 0.05 * k, left: pz.hand === "left" ? reach : null, right: pz.hand === "right" ? reach : null };
        state.keys.clear(); state.interactQueued = false;
      }
    }
    if (script) { state.foodScript = script; ownScript.current = true; }
    else if (ownScript.current) { state.foodScript = null; ownScript.current = false; }

    // ---------- E: what can be done here ----------
    const pr = prompt.current; pr.visible = false; pr.label = undefined; pr.box = null; pr.always = false;
    if (bedPrompt && floor) { const [bx, bz] = toW(floor.bed.x, floor.bed.z); Object.assign(pr, { visible: true, x: bx, y: yNow + 0.6, z: bz, label: bedPrompt }); }
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __aptPrompt?: () => string | undefined }).__aptPrompt = () => (pr.visible ? pr.label : undefined);
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __aptLights?: typeof lightsOf }).__aptLights = lightsOf;
    if (eRide || move.current || kr.busy || press.current || state.ladder || state.ladderPrompt || state.accident || state.health <= 0 || sleeping.current) { if (eRide || move.current || kr.busy || press.current) state.interactQueued = false; return; }
    // Calling the car (to this floor); the label says where it is.
    const callLift = (bkey: string, here: number, button: [number, number, number], out: [number, number]) => {
      // (From where you are; a step closer first if the button's further than an arm's length.)
      // Always the right hand, whatever's in your hands: stepping up, you stand a little to the button's left,
      // facing the wall, so the right arm goes straight out to it.
      const on = Math.hypot(out[0], out[1]) || 1, fx = -out[0] / on, fz = -out[1] / on;
      const d = Math.hypot(button[0] - p.x, button[2] - p.z), stand: [number, number] = d > 0.62 ? [button[0] + out[0] * 0.45 + fz * 0.17, button[2] + out[1] * 0.45 - fx * 0.17] : [p.x, p.z];
      const walk = d > 0.62 ? Math.min(0.9, Math.hypot(stand[0] - p.x, stand[1] - p.z) / 1.1 + 0.15) : 0;
      press.current = { t0: now, walk, from: [p.x, p.z], stand, yaw: d > 0.62 ? Math.atan2(fx, fz) : state.rotY, at: new THREE.Vector3(...button), hand: "right", done: false, call: () => myCalls.current.push({ b: bkey, floor: here }) };
    };
    const liftLabel = (bkey: string, here: number) => {
      const c = lift().car(bkey), at = carFloor(c), name = floorName(at);
      if (atFloor(c, here) && doorsOf(c) > 0.5) return lift().occupancy(bkey, [...(state.liftLink?.others() ?? [])]) >= CAPACITY ? "ELEVATOR FULL" : "ELEVATOR HERE";
      // (Which floor it's at shows on the screen by the doors, not on the sign.)
      void name;
      return c.stops.includes(here) ? "COMING" : "E  CALL ELEVATOR";
    };
    // On a chair (sitting the restaurants' way): E gets up too, once anything set down is eaten and taken back.
    if (state.seat && floor) {
      if (state.interactQueued && state.seat.phase === "seated" && !state.eating && !state.put && !state.grab) state.standQueued = true;
      state.interactQueued = false;
      return;
    }
    // (`box`: the whole thing in the room's frame — its footprint's middle, width, height, depth, turn, bottom —
    // which the first-person dot must be on.)
    type LB = [number, number, number, number, number, number?, number?];
    const wbox = (b: LB): AimBox => { const [wx, wz] = toW(b[0], b[1]); return aimBox(wx, yNow + (b[6] ?? 0), wz, b[2], b[3], b[4], (frameNow?.rot ?? 0) + (b[5] ?? 0)); };
    const show = (x: number, z: number, y: number, label: string, box?: LB) => { const [wx, wz] = toW(x, z); Object.assign(pr, { visible: true, x: wx, y: yNow + y, z: wz, label, box: box ? wbox(box) : null }); };
    const hingedBox = (F: { ox: number; oz: number; theta: number }): LB => [F.ox - 0.5 * Math.cos(F.theta), F.oz + 0.5 * Math.sin(F.theta), 1.0, 2.1, 0.2, F.theta];
    let act: (() => void) | null = null;
    // In the elevator (doors open or not): E for the floor buttons.
    if (insideCar && L0 && bHere && state.uiLock !== "elevator") {
      show(L0.bounds.minX + SHAFT_WALL + 0.12, L0.bounds.minZ + SHAFT - 0.35, 1.2, "E  FLOORS", [L0.bounds.minX + SHAFT_WALL + 0.06, L0.bounds.minZ + SHAFT - 0.35, 0.16, 0.7, 0.4, 0, 0.85]);
      // (Always there while you're in the car: never hidden by a wall or the first-person dot.)
      pr.always = true;
      if (state.interactQueued) { state.interactQueued = false; state.uiLock = "elevator"; const c = lift().car(bHere); state.liftView = { b: bHere, floor: carFloor(c), dir: carDir(c), stops: [...c.stops] }; state.keys.clear(); }
      return;
    }
    if (lobby || pLobby) {
      const at = (lobby ?? pLobby)!, here = pLobby ? 0 : 1;
      // (At P the call button is on the garage's side of the shaft's back wall, left of the doors as you face them.)
      const L = at.layout, [lx, lz] = toLocal(L.frame, p.x, p.z), ex = L.bounds.minX + SHAFT / 2, ez = here === 0 ? CORE.z0 : L.bounds.minZ + SHAFT, k = here === 0 ? -1 : 1;
      const bxL = ex + k * (LIFT_DOOR / 2 + 0.3), d = (lz - ez) * k;
      // (Near the button and looking at it: from right in front of it or from the side — in first person the dot on
      // it is what counts.)
      if (Math.abs(lx - bxL) < 1.6 && d > 0.05 && d < 1.8 && (state.firstPerson || facesAt(state.rotY - L.frame.rot, lx, lz, bxL, ez, 1.3))) {
        show(bxL, ez + k * 0.06, 1.42, liftLabel(aptKey(at.b), here), [bxL, ez + k * 0.03, 0.2, 0.32, 0.1, k === 1 ? 0 : Math.PI, 0.99]);
        act = () => { const [bx, bz] = toW(bxL, ez + k * 0.03), [ox, oz] = toW(bxL, ez + k * 1.03); callLift(aptKey(at.b), here, [bx, yNow + 1.15, bz], [ox - bx, oz - bz]); };
      }
    } else if (floor && lvl) {
      const [lx, lz] = toLocal(floor.frame, p.x, p.z), ex = floor.bounds.minX + SHAFT / 2, hz0 = floor.hallZ[0];
      const mine = state.life.home?.building === lvl.building && state.life.home.floor === lvl.floor;
      const dx = floor.door.x, wz = floor.wallZ;
      const yawL = state.rotY - floor.frame.rot, sees = (tx: number, tz: number, cone?: number) => facesAt(yawL, lx, lz, tx, tz, cone);
      const fridgeAt = floor.furniture.find((f) => f.type === "fridge")!;
      // (As a guest in someone's apartment, everything but their bed and closet is yours to use.)
      const use = mine || state.aptHere?.key === floor.key;
      const kp = use && kc ? kr.prompt(kc) : null;
      if (kp) {
        show(kp.at[0], kp.at[2], kp.at[1], kp.label, kitchenBox(floor, kp.at));
        if (kp.act) act = kp.act;
      } else if (Math.abs(lx - (ex + LIFT_DOOR / 2 + 0.3)) < 1.6 && lz - hz0 > 0.05 && lz - hz0 < 1.8 && (state.firstPerson || sees(ex + LIFT_DOOR / 2 + 0.3, hz0, 1.3))) {
        show(ex + LIFT_DOOR / 2 + 0.3, hz0 + 0.06, 1.42, liftLabel(lvl.building, lvl.floor), [ex + LIFT_DOOR / 2 + 0.3, hz0 + 0.03, 0.2, 0.32, 0.1, 0, 0.99]);
        act = () => { const [bx, bz] = toW(ex + LIFT_DOOR / 2 + 0.3, hz0 + 0.03), [ox, oz] = toW(ex + LIFT_DOOR / 2 + 0.3, hz0 + 1.03); callLift(lvl.building, lvl.floor, [bx, yNow + 1.15, bz], [ox - bx, oz - bz]); };
      } else if (lx > dx - 1.7 && lx < dx + 0.3 && lz < wz && lz > wz - 1.4 && sees(dx - 0.5, wz)) {
        // At the apartment's door, in the hallway. The key (its number) locks or unlocks it; unlocked, anyone
        // opens it, whatever they're carrying — yours, or anyone's whose door is unlocked.
        const holdingKey = heldKind(state) === "key";
        const claim = mine ? null : state.liftLink?.homes().find((h) => h.b === lvl.building && h.floor === lvl.floor);
        const unlocked = mine ? !!state.life.home?.unlocked : !!claim && !claim.locked;
        const stand: [number, number] = [dx - 0.45, wz + INNER_WALL - 0.72];
        const walkTo = makePlan([walkSeg([lx, lz], state.rotY - floor.frame.rot, stand, 0, { basket: false, bag: !!state.groceryBag })]);
        if (mine && holdingKey) {
          show(dx - 0.5, wz + INNER_WALL / 2, 1.05, unlocked ? "E  LOCK" : "E  LOCKED", [dx - 0.5, wz + INNER_WALL / 2, 1.0, 2.1, INNER_WALL + 0.2]);
          act = () => { move.current = { kind: "keyIn", t0: now, keyT: KEY.walk + KEY.reach + KEY.turn + KEY.back, lockOnly: true, plan: walkTo }; state.keys.clear(); };
        } else if (unlocked) {
          show(dx - 0.5, wz + INNER_WALL / 2, 1.05, "E  UNLOCKED", [dx - 0.5, wz + INNER_WALL / 2, 1.0, 2.1, INNER_WALL + 0.2]);
          act = () => {
            // (Whatever's in your hands comes with you. No key: straight to pushing it open.)
            move.current = { kind: "keyIn", t0: now, keyT: KEY.walk, plan: walkTo }; state.keys.clear();
          };
        } else {
          show(dx - 0.5, wz + INNER_WALL / 2, 1.05, "LOCKED", [dx - 0.5, wz + INNER_WALL / 2, 1.0, 2.1, INNER_WALL + 0.2]);
          act = () => toast(state, mine ? "It's locked" : "It's locked", "info", mine ? "Take out your key (its number) and press E to unlock it." : "Whoever lives here has locked it.");
        };
      } else if (mine && heldKind(state) === "key" && lx > dx - 1.6 && lx < dx + 0.3 && lz > wz + INNER_WALL && lz < wz + INNER_WALL + 1.5 && sees(dx - 0.5, wz + INNER_WALL) && !/^living/.test(switchNear(floor, lx, lz, yawL) ?? "")) {
        // Inside, the key out: it locks (or unlocks) the door from in here — a reach to the knob, a turn.
        const unlocked = !!state.life.home?.unlocked, stand: [number, number] = [dx - 0.45, wz + INNER_WALL + 0.72];
        show(dx - 0.5, wz + INNER_WALL / 2, 1.05, unlocked ? "E  LOCK" : "E  LOCKED", [dx - 0.5, wz + INNER_WALL / 2, 1.0, 2.1, INNER_WALL + 0.2]);
        act = () => { move.current = { kind: "keyIn", t0: now, keyT: KEY.walk + KEY.reach + KEY.turn + KEY.back, lockOnly: true, inside: true, plan: makePlan([walkSeg([lx, lz], state.rotY - floor.frame.rot, stand, Math.PI, { basket: false, bag: !!state.groceryBag })]) }; state.keys.clear(); };
      } else if (lx > dx - 1.6 && lx < dx + 0.3 && lz > wz + INNER_WALL && lz < wz + INNER_WALL + 1.5 && sees(dx - 0.5, wz + INNER_WALL) && !/^living/.test(switchNear(floor, lx, lz, yawL) ?? "")) {
        show(dx - 0.5, wz + INNER_WALL / 2, 1.05, "E  OUT", [dx - 0.5, wz + INNER_WALL / 2, 1.0, 2.1, INNER_WALL + 0.2]);
        act = () => {
          // Opening it from inside unlocks it: once out, it stays unlocked until it's locked again with the key.
          if (mine && state.life.home && !state.life.home.unlocked) { state.life.home.unlocked = true; }
          // In the door's frame, mirrored (its pull-open move uses the other leaf).
          const fx = -(lx - dx), fz = lz - (wz + INNER_WALL), fyaw = -(state.rotY - floor.frame.rot);
          move.current = { kind: "pull", which: "apartment", t0: now, plan: null, from: [fx, fz], fromYaw: fyaw };
          state.keys.clear();
        };
      } else if (use && switchNear(floor, lx, lz, yawL)) {
        const which = switchNear(floor, lx, lz, yawL)!, lt = lightsOf(floor.key), L = lampSwitch(floor);
        const sw = which === "lamp" ? { x: L!.x, z: L!.z, y: L!.y } : { ...lightSwitches(floor)[which], y: 1.2 };
        show(sw.x, sw.z, which === "lamp" ? 1.45 : 1.4, lt[which] ? "E  LIGHT OFF" : "E  LIGHT ON",
          which === "lamp" ? [sw.x, sw.z, 0.4, 1.62, 0.4, 0, 0] : [sw.x, sw.z, 0.16, 0.18, 0.16, 0, 1.11]);
        act = () => {
          // Like pressing the elevator's button: a step up to the switch (standing a little to its left, facing the
          // wall, so the right arm goes straight out to it), then the hand onto it and a flick (the lamp's is a
          // little knob on its stem under the shade: stepped up to from where you are).
          let out: [number, number];
          if (which === "lamp") { const dx = lx - sw.x, dz = lz - sw.z, d = Math.hypot(dx, dz) || 1; out = [dx / d, dz / d]; }
          else { const r = lightSwitches(floor)[which].rot; out = [Math.sin(r), Math.cos(r)]; }
          const fx = -out[0], fz = -out[1], yaw0 = Math.atan2(fx, fz);
          const off = which === "lamp" ? 0.4 : 0.45, side = which === "lamp" ? 0.14 : 0.17;
          const at: [number, number] = [sw.x + out[0] * off + fz * side, sw.z + out[1] * off - fx * side];
          // (The fingertip on the switch's face, just off the wall / the stem.)
          const to: [number, number, number] = [sw.x + out[0] * (which === "lamp" ? 0.03 : 0.025), sw.y, sw.z + out[1] * (which === "lamp" ? 0.03 : 0.025)];
          const walk = Math.hypot(at[0] - lx, at[1] - lz) > 0.06 ? [walkSeg([lx, lz], yawL, at, yaw0, { basket: false, bag: !!state.groceryBag })] : [];
          move.current = { kind: "switch", t0: now, plan: makePlan([
            ...walk,
            { dur: 0.35, pose: (k) => ({ x: at[0], z: at[1], yaw: yaw0, crouch: 0, lean: 0.05 * k, left: null, right: { at: to, blend: smooth(k), pole: "out" } }) },
            { dur: 0.3, end: "flick", pose: (k) => ({ x: at[0], z: at[1], yaw: yaw0, crouch: 0, lean: 0.05, left: null, right: { at: [to[0], to[1] + (lt[which] ? -0.02 : 0.02) * k, to[2]], blend: 1, pole: "out" } }) },
            { dur: 0.3, pose: (k) => ({ x: at[0], z: at[1], yaw: yaw0, crouch: 0, lean: 0.05 * (1 - k), left: null, right: { at: to, blend: 1 - smooth(k), pole: "out" } }) },
          ]), light: which };
          state.keys.clear();
        };
      } else if (use && lz > floor.bath.z0 && lx > floor.bath.x0 && lx < floor.bath.x1 && bathNear(floor, lx, lz, yawL)) {
        const what = bathNear(floor, lx, lz, yawL)!, from: [number, number] = [lx, lz], fromYaw = state.rotY - floor.frame.rot, carry = { basket: false, bag: !!state.groceryBag };
        const B = floor.bath;
        const busyAt = what === "sink" ? "bath-sink" : what;
        if (takenHere().has(busyAt)) {
          show(what === "sink" ? B.sink.x : what === "toilet" ? B.toilet.x : (B.shower.x0 + B.shower.x1) / 2, what === "sink" ? B.sink.z : what === "toilet" ? B.toilet.z : B.shower.curtainZ, 1.0, "SOMEONE'S THERE");
        } else if (what === "sink") {
          show(B.sink.x, B.sink.z, 0.9, "E  WASH HANDS", [B.sink.x, B.sink.z, 0.75, 1.0, 0.55, B.sink.rot]);
          act = () => { if (!needFreeHands(state, "washing your hands")) return; move.current = { kind: "wash", t0: now, plan: makePlan([walkSeg(from, fromYaw, washStand(floor), Math.PI / 2, carry)]) }; state.keys.clear(); };
        } else if (what === "toilet") {
          show(B.toilet.x, B.toilet.z, 0.5, "E  USE TOILET", [B.toilet.x, B.toilet.z, 0.5, 0.82, 0.72, B.toilet.rot]);
          act = () => { if (!needFreeHands(state, "using the toilet")) return; move.current = { kind: "toilet", t0: now, plan: makePlan([walkSeg(from, fromYaw, B.toilet.front, Math.PI / 2, carry)]) }; state.keys.clear(); };
        } else {
          show((B.shower.x0 + B.shower.x1) / 2, B.shower.curtainZ, 1.1, "E  SHOWER", [(B.shower.x0 + B.shower.x1) / 2, (B.shower.z0 + B.shower.z1) / 2, B.shower.x1 - B.shower.x0, 2.1, B.shower.z1 - B.shower.z0]);
          act = () => { if (!needFreeHands(state, "showering")) return; move.current = { kind: "shower", t0: now, plan: makePlan([walkSeg(from, fromYaw, showerSpots(floor).out, 0, carry)]) }; state.keys.clear(); };
        }
      } else if (use && doorSide(floor, "bathroom", lx, lz) && sees(floor.hinged.bathroom.ox - 0.5, floor.hinged.bathroom.oz)) {
        // The bathroom door (kept shut): pushed open going in, pulled open coming out.
        const F = floor.hinged.bathroom, [u, v] = doorSide(floor, "bathroom", lx, lz)!, fyaw = state.rotY - floor.frame.rot - F.theta;
        show(F.ox - 0.5 * Math.cos(F.theta), F.oz + 0.5 * Math.sin(F.theta), 1.05, v < 0 ? "E  BATHROOM" : "E  OUT", hingedBox(F));
        act = () => {
          move.current = v < 0 ? { kind: "push", which: "bathroom", t0: now, plan: null, from: [u, v], fromYaw: fyaw } : { kind: "pull", which: "bathroom", t0: now, plan: null, from: [-u, v], fromYaw: -fyaw };
          state.keys.clear();
        };
      } else if (use && bedroomSide(floor, lx, lz) && sees(floor.divX, (floor.bedroomDoor[0] + floor.bedroomDoor[1]) / 2)) {
        // The bedroom door (kept shut): pushed open going in, pulled open coming out.
        const F = floor.hinged.bedroom, [u, v] = bedroomSide(floor, lx, lz)!, fyaw = state.rotY - floor.frame.rot - F.theta;
        const [px, pz] = [F.ox - 0.5 * Math.cos(F.theta), F.oz + 0.5 * Math.sin(F.theta)];
        show(px, pz, 1.05, v < 0 ? "E  BEDROOM" : "E  OUT", hingedBox(F));
        act = () => {
          move.current = v < 0 ? { kind: "push", which: "bedroom", t0: now, plan: null, from: [u, v], fromYaw: fyaw } : { kind: "pull", which: "bedroom", t0: now, plan: null, from: [-u, v], fromYaw: -fyaw };
          state.keys.clear();
        };
      } else if (mine && Math.hypot(lx - floor.spots.bed[0], lz - floor.spots.bed[1]) < 1.2 && sees(floor.bed.x, floor.bed.z, 1.25)) {
        show(floor.bed.x, floor.bed.z, 0.6, "E  SLEEP", [floor.bed.x, floor.bed.z, floor.bed.w, 0.75, floor.bed.l]);
        act = () => {
          // Only at night: from 9 PM to 5 AM.
          if (!canSleepAt(timeInfo(state.elapsed).hours)) { toast(state, "Not tired enough yet", "info", "You can go to bed between 9 PM and 5 AM."); return; }
          if (!needFreeHands(state, "going to bed")) return;
          move.current = { kind: "bed", phase: "in", t0: now, flap: null, plan: makePlan([walkSeg([lx, lz], state.rotY - floor.frame.rot, bedSpots(floor).S, -Math.PI / 2, { basket: false, bag: !!state.groceryBag })]) };
          state.keys.clear();
        };
      } else if (use && Math.hypot(lx - floor.spots.fridge[0], lz - floor.spots.fridge[1]) < 1.0 && sees(fridgeAt.x, fridgeAt.z) && takenHere().has("fridge")) {
        show(floor.spots.fridge[0] + 0.5, floor.spots.fridge[1], 1.0, "SOMEONE'S AT THE FRIDGE");
      } else if (use && Math.hypot(lx - floor.spots.fridge[0], lz - floor.spots.fridge[1]) < 1.0 && sees(fridgeAt.x, fridgeAt.z)) {
        show(fridgeAt.x, fridgeAt.z, 1.0, "E  FRIDGE", [fridgeAt.x, fridgeAt.z, fridgeAt.w, 1.85, fridgeAt.d, fridgeAt.rot]);
        act = () => {
          const fz = floor.furniture.find((f) => f.type === "fridge")!, stand: [number, number] = [floor.spots.fridge[0], floor.spots.fridge[1] - 0.05];
          move.current = { kind: "fridge", phase: "open", t0: now, plan: makePlan([walkSeg([lx, lz], state.rotY - floor.frame.rot, stand, fz.rot + Math.PI, { basket: false, bag: !!state.groceryBag })]) };
          state.keys.clear();
        };
      } else if (mine && closetNear(floor, lx, lz) && sees(closetNear(floor, lx, lz)!.x, closetNear(floor, lx, lz)!.z)) {
        const c = closetNear(floor, lx, lz)!, stand: [number, number] = [c.x + Math.sin(c.rot) * (c.d / 2 + 0.62), c.z + Math.cos(c.rot) * (c.d / 2 + 0.62)];
        show(c.x, c.z, 1.05, "E  CLOSET", [c.x, c.z, c.w, 2.1, c.d, c.rot]);
        act = () => { if (state.thrBags.length) { putAwayBags(state); return; } if (!needFreeHands(state, "changing your clothes")) return; move.current = { kind: "closet", phase: "open", t0: now, plan: makePlan([walkSeg([lx, lz], state.rotY - floor.frame.rot, stand, c.rot + Math.PI, { basket: false, bag: !!state.groceryBag })]) }; state.keys.clear(); };
      } else if (use && chairNear(floor, lx, lz, state.takenChairs) !== null && sees(floor.items[chairNear(floor, lx, lz, state.takenChairs)!]!.x, floor.items[chairNear(floor, lx, lz, state.takenChairs)!]!.z, 1.3)) {
        const idx = chairNear(floor, lx, lz, state.takenChairs)!, c = floor.items[idx]!;
        show(c.x, c.z, 0.62, "E  SIT", [c.x, c.z, 0.46, 0.97, 0.46]);
        act = () => {
          const plan = planSit(floor, idx, lx, lz, state.rotY - floor.frame.rot);
          if (plan) { state.seat = { room: floor.key, plan, phase: "sit", startedAt: now }; state.keys.clear(); state.jumpQueued = false; }
        };
      } else if (use && seatNear(floor, lx, lz) && sees(seatNear(floor, lx, lz)!.x, seatNear(floor, lx, lz)!.z, 1.3)) {
        const st = seatNear(floor, lx, lz)!;
        show(st.x, st.z, 0.55, "E  SIT", [st.x, st.z, 0.95, 0.9, 0.85, st.yaw]);
        act = () => { move.current = { kind: "sit", phase: "down", t0: now, seat: st, plan: makePlan([walkSeg([lx, lz], state.rotY - floor.frame.rot, st.approach, st.yaw, { basket: false, bag: !!state.groceryBag })]) }; state.keys.clear(); };
      }
    }
    // Nobody takes a place someone else is at (the fridge, the bed, a chair, the couch, the sink, the toilet, the
    // shower, the closet): with another player right there, it waits.
    if (act && floor && lvl && pr.visible && !/ELEVATOR|LOCK|OPEN|OUT|LIGHT|PLATE|STOVE|COOK|WASH|POTS|CUPBOARD|SILVERWARE|PUT AWAY|THROW|TAKE IT OFF/.test(pr.label ?? "")) {
      const [ax, az] = toLocal(floor.frame, pr.x, pr.z);
      const taken = (state.liftLink?.others() ?? []).some((o) => o.b === lvl.building && o.floor === lvl.floor && o.x !== undefined && Math.hypot(o.x - ax, o.z! - az) < 0.8);
      if (taken) { pr.label = "SOMEONE'S THERE"; act = null; }
    }
    if (act && state.interactQueued) { state.interactQueued = false; act(); }
    // (Nothing here wants E: it's kept for eating or drinking what's in your hand.)
    const hk = heldKind(state), eats = !!hk && (itemInfo(hk).use === "eat" || itemInfo(hk).use === "drink");
    if (floor && state.interactQueued && !eats) state.interactQueued = false;
  }, -0.66);

  useFrame(() => {
    const g = carry.current, L = load.current, fore = state.avatar.body[11];
    if (!g) return;
    const t = L ? state.simulationTime - L.t0 : 0, show = !!L && !!fore && t > 0.3 && !L.placed;
    g.visible = show;
    if (!show || !L || !fore) return;
    fore.updateWorldMatrix(true, false); handWorld(fore, g.position);
    g.rotation.set(0, state.rotY, 0);
    // (The real thing: what's carried shows as it will on the shelf.)
    if (L.name !== carryName) setCarryName(L.name);
  }, 2);


  const lobbies = useMemo(() => buildings.map((b) => ({ b, layout: venueLayout(b) })), [buildings]);
  /** Whether you're on floor `key` (your own doors' swings are for that floor only). */
  const here = (key: string) => !!state.level && `${state.level.building}#${state.level.floor}` === key;
  /** A door on floor `key` as it shows: whichever is swung furthest — yours (if you're there) or another player's there. */
  const swingOf = (key: string, f: "d" | "bd" | "ba" | "fr" | "cl", own: number) => {
    let a = f === "d" ? own : here(key) ? own : 0;
    for (const o of actors.current.values()) if (o.key === key && o.fx && Math.abs(o.fx[f]) > Math.abs(a)) a = o.fx[f];
    return a;
  };
  return <group>
    {buildings.map((b) => <AptExterior key={aptKey(b)} b={b} state={state} />)}
    {/* The lobby elevators' doors (and the car, while someone's in it at the lobby). */}
    {lobbies.map(({ b, layout }) => <group key={aptKey(b)} position={[layout.frame.ox, SIDEWALK_H, layout.frame.oz]} rotation-y={layout.frame.rot}>
      <group position={[layout.bounds.minX + SHAFT / 2, 0, layout.bounds.minZ + SHAFT]}><ElevatorDoors open={elevatorOpen(aptKey(b), 1)} m={m} /><group position={[LIFT_DOOR / 2 + 0.3, 1.15, 0]}><CallButton called={calledTo(aptKey(b), 1)} m={m} /></group><group position={[0, 2.55, 0.035]}><LiftDisplay shown={() => carShown(aptKey(b))} /></group></group>
      <LobbyCar state={state} bkey={aptKey(b)} at={[layout.bounds.minX + SHAFT / 2, layout.bounds.minZ + SHAFT / 2]} m={m} />
      {/* The elevator's stop at P (the garage's level): its back doors onto the garage's hall (the front stays shut
          there), call button and screen on the hall's side, the shaft's dark inside. */}
      <group position={[layout.bounds.minX + SHAFT / 2, P_Y - SIDEWALK_H, CORE.z0]} rotation-y={Math.PI}>
        <group position={[0, 0, -0.15]}><ElevatorDoors open={elevatorOpen(aptKey(b), 0)} m={m} /></group>
        <group position={[LIFT_DOOR / 2 + 0.3, 1.15, 0]}><CallButton called={calledTo(aptKey(b), 0)} m={m} /></group>
        <group position={[0, 2.55, 0.035]}><LiftDisplay shown={() => carShown(aptKey(b))} /></group>
      </group>
      <group position={[layout.bounds.minX + SHAFT / 2, P_Y - SIDEWALK_H, layout.bounds.minZ + SHAFT / 2 - 0.06]}><ShaftInside m={m} h={SIDEWALK_H - P_Y} backDoor /></group>
    </group>)}
    <group ref={floorsGroup}>{shown.map((fl) => <FloorInterior key={fl.key} actorsAt={(k3) => [...actors.current.values()].filter((a) => a.key === k3)} lift={() => carShown(fl.key.split("#")[0]!)} sheet={sheetLink(fl.key)} bath={bathLink(fl.key)} kview={kitchen.current.view} lightsOf={lightsOf} bathDoor={() => swingOf(fl.key, "ba", bathAngle.current)} fl={fl} state={state} m={m} door={() => swingOf(fl.key, "d", Math.max(here(fl.key) ? doorAngle.current : 0, lift().aptDoors.get(fl.key) ?? 0))} bedDoor={() => swingOf(fl.key, "bd", bedAngle.current)} fridgeDoor={() => swingOf(fl.key, "fr", fridgeAngle.current)} closetDoor={() => swingOf(fl.key, "cl", closetAngle.current)} elevatorOpen={elevatorOpen(fl.key.split("#")[0]!, fl.upper)} called={calledTo(fl.key.split("#")[0]!, fl.upper)} />)}</group>
    <CarAt state={state} buildings={byKey} m={m} carY={carY} light={carLight} doors={(bkey) => doorsOf(lift().car(bkey))} shown={carShown} />
    {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <LiftRider key={i} state={state} get={() => lift().riders[i] ?? null} buildings={byKey} carY={carY} />)}
    <LightPool state={state} />
    <DoorGlow state={state} />
    <pointLight ref={carLight} intensity={0} distance={3.6} decay={1.6} color="#ffeccc" />
    {/* The thing being put in the fridge, in the right hand. */}
    <group ref={carry} visible={false}>
      {carryName && <FridgeThing name={carryName} fit={0.14} />}
    </group>
    <InteractionPrompt state={state} sample={() => ({ ...prompt.current, time: state.simulationTime })} />
  </group>;
}

const seatCache = new WeakMap<AptFloor, Seat[]>();
/** The seat nearest (within 1.1 m), if any. */
function seatNear(fl: AptFloor, lx: number, lz: number): Seat | null {
  let list = seatCache.get(fl);
  if (!list) { list = seatsOf(fl); seatCache.set(fl, list); }
  let best: Seat | null = null, bd = 1.1;
  for (const st of list) { const d = Math.hypot(st.x - lx, st.z - lz); if (d < bd) { bd = d; best = st; } }
  return best;
}
/** A chair (index into the floor's items) one is standing behind or beside, ready to pull it out and sit. */
function chairNear(fl: AptFloor, lx: number, lz: number, taken?: Set<string>): number | null {
  let best: number | null = null, bd = 0.9;
  fl.items.forEach((c, i) => {
    if (c.kind !== "chair" || taken?.has(`${fl.key}#${i}`)) return;
    const d = Math.hypot(lx - (c.x - c.f[0] * 0.64), lz - (c.z - c.f[1] * 0.64));
    if (d < bd) { bd = d; best = i; }
  });
  return best;
}
/** Standing in front of the closet. */
function closetNear(fl: AptFloor, lx: number, lz: number) {
  const c = fl.furniture.find((f) => f.type === "closet");
  if (!c) return null;
  const fx = c.x + Math.sin(c.rot) * (c.d / 2 + 0.6), fz = c.z + Math.cos(c.rot) * (c.d / 2 + 0.6);
  return Math.hypot(lx - fx, lz - fz) < 0.9 ? c : null;
}

/** Near a hinged door (frame like the bedroom's), on either side: the spot in its frame (v < 0 outside), or null. */
function doorSide(fl: AptFloor, which: "bathroom" | "bedroom", lx: number, lz: number): [number, number] | null {
  const F = fl.hinged[which], c = Math.cos(F.theta), s = Math.sin(F.theta), dx = lx - F.ox, dz = lz - F.oz;
  const u = dx * c - dz * s, v = dx * s + dz * c;
  if (u < -1.6 || u > 0.3) return null;
  if (v < -INNER_WALL - 0.05 && v > -1.5) return [u, v];
  if (v > 0.05 && v < 1.6) return [u, v];
  return null;
}
/** The living room's two ceiling lights (floor frame): the middle of its open part, between the couch and the TV,
 * and the one in front of the bedroom's and bathroom's doors. */
export function livingLamps(fl: AptFloor): [number, number][] {
  const couch = fl.furniture.find((f) => f.type === "couch")!, tv = fl.furniture.find((f) => f.type === "tv")!;
  // (In front of both doors and as far from each: on the diagonal between the bedroom wall's face and the
  // bathroom's short wall, d out from each, d the mean of the two doors' middles' distances from the other wall.)
  const bedFace = fl.divX + INNER_WALL / 2, bathFace = fl.bath.wallZ;
  const a = (fl.bath.door[0] + fl.bath.door[1]) / 2 - bedFace, b = bathFace - (fl.bedroomDoor[0] + fl.bedroomDoor[1]) / 2, d = (a + b) / 2;
  return [[(couch.x + tv.x) / 2, (couch.z + tv.z) / 2], [bedFace + d, bathFace - d]];
}
export type Lights = { bedroom: boolean; bathroom: boolean; /** The living room's lamp between the couch and the TV (the right-hand switch by the entrance). */ living: boolean; /** …and the one in front of the bedroom's and bathroom's doors (the left-hand switch). */ living2: boolean; /** The bedside floor lamp (off until switched on). */ lamp?: boolean };
/** The floor lamp's bulb height (inside its shade) and its brightness against a ceiling light. */
const LAMP_BULB = 1.42, LAMP_SHARE = 0.62;
/** Where the light switches are (floor frame; `rot` turns the plate to face into its room). */
function lightSwitches(fl: AptFloor) {
  const b = fl.bath;
  return {
    // On the bedroom side of its wall, just past the door.
    bedroom: { x: fl.divX - INNER_WALL / 2 - 0.006, z: fl.bedroomDoor[1] + 0.25, rot: -Math.PI / 2 },
    // On the bathroom's short wall, to the right of its door as you face it from inside (its hinge side; the
    // leaf swings into the room, clear of it).
    bathroom: { x: b.door[1] + 0.25, z: b.z0 + 0.006, rot: 0 },
    // The living room's two: inside, to the left of the entrance door as you face it — the right-hand one for the
    // lamp between the couch and the TV, the one left of it for the lamp in front of the bedroom and bathroom doors.
    living: { x: fl.door.x - 1.25, z: fl.door.z + INNER_WALL + 0.006, rot: 0 },
    living2: { x: fl.door.x - 1.25 - SWITCH_GAP, z: fl.door.z + INNER_WALL + 0.006, rot: 0 },
  };
}
/** The bedside floor lamp's switch: on its stem just under the shade (floor frame). */
function lampSwitch(fl: AptFloor) {
  const f = fl.furniture.find((q) => q.type === "lamp");
  return f ? { x: f.x, z: f.z, y: 1.25 } : null;
}
/** Near a light switch and facing it: which one. */
const SWITCH_REACH = 3.5;
/** How far apart the living room's two switches are (plates 8 cm wide, 3 cm between). */
const SWITCH_GAP = 0.11;
/** Whether the straight line from (ax, az) to (bx, bz) (the floor's frame) misses every solid of the floor. */
function clearTo(fl: AptFloor, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az;
  for (const w of fl.solids) {
    let t0 = 0, t1 = 1, out = false;
    const slab = (o: number, d: number, lo: number, hi: number) => {
      if (Math.abs(d) < 1e-9) { if (o < lo || o > hi) out = true; return; }
      let a = (lo - o) / d, b = (hi - o) / d; if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    };
    slab(ax, dx, w.x - w.hx - 0.2, w.x + w.hx + 0.2); slab(az, dz, w.z - w.hz - 0.2, w.z + w.hz + 0.2);
    if (!out && t0 < t1) return false;
  }
  return true;
}
function switchNear(fl: AptFloor, lx: number, lz: number, yaw: number): "bedroom" | "bathroom" | "living" | "living2" | "lamp" | null {
  const S = lightSwitches(fl);
  // (Only from the switch's own side of its wall: never through it from the next room.)
  // (From anywhere in the room up to SWITCH_REACH: he walks up to it. Near it, roughly facing it is enough; farther
  // off, facing it more squarely — and nothing solid between, so the straight walk up is clear too.)
  // (Of the ones that qualify, the one most nearly straight ahead: the living room's two sit side by side.)
  let best: "bedroom" | "bathroom" | "living" | "living2" | null = null, bestDot = -2;
  for (const w of ["bedroom", "bathroom", "living", "living2"] as const) {
    const sw = S[w], side = (lx - sw.x) * Math.sin(sw.rot) + (lz - sw.z) * Math.cos(sw.rot), d = Math.hypot(lx - sw.x, lz - sw.z);
    if (side <= 0.05 || d > SWITCH_REACH || !facesAt(yaw, lx, lz, sw.x, sw.z, d < 1.3 ? 0.8 : 0.4)) continue;
    if (!(d < 1.3 || clearTo(fl, lx, lz, sw.x + Math.sin(sw.rot) * 0.3, sw.z + Math.cos(sw.rot) * 0.3))) continue;
    const dot = d < 1e-6 ? 1 : (Math.sin(yaw) * (sw.x - lx) + Math.cos(yaw) * (sw.z - lz)) / d;
    if (dot > bestDot) { bestDot = dot; best = w; }
  }
  if (best) return best;
  const L = lampSwitch(fl);
  if (L && Math.hypot(lx - L.x, lz - L.z) < 1.05 && facesAt(yaw, lx, lz, L.x, L.z, 0.8)) return "lamp";
  return null;
}
/**
 * Whether someone at (lx, lz) facing `yaw` (the floor's frame) is looking at (tx, tz): within `cone` either side of
 * straight ahead (right on top of it counts). E only works on the thing you face — and are near enough to.
 */
export function facesAt(yaw: number, lx: number, lz: number, tx: number, tz: number, cone = 1.05) {
  const dx = tx - lx, dz = tz - lz, d = Math.hypot(dx, dz);
  if (d < 0.25) return true;
  return (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / d >= Math.cos(cone);
}
/** In the bathroom, close to the sink, the toilet or the shower and facing it: which (the nearest of those). */
function bathNear(fl: AptFloor, lx: number, lz: number, yaw: number): "sink" | "toilet" | "shower" | null {
  const B = fl.bath, spots: ["sink" | "toilet" | "shower", [number, number], [number, number]][] = [["sink", B.sink.stand, [B.sink.x, B.sink.z]], ["toilet", B.toilet.front, [B.toilet.x, B.toilet.z]], ["shower", B.shower.outside, [(B.shower.x0 + B.shower.x1) / 2, (B.shower.z0 + B.shower.z1) / 2]]];
  let best: "sink" | "toilet" | "shower" | null = null, d = 0.85;
  for (const [n, sp, at] of spots) { const e = Math.hypot(lx - sp[0], lz - sp[1]); if (e < d && facesAt(yaw, lx, lz, at[0], at[1])) { d = e; best = n; } }
  return best;
}
/** Between the two doors: the bathroom's is the nearer. */
function nearerBath(fl: AptFloor, lx: number, lz: number) {
  const a = fl.hinged.bathroom, b = fl.hinged.bedroom;
  const bathMid: [number, number] = [a.ox - 0.5, a.oz], bedMid: [number, number] = [b.ox, fl.bedroomDoor[0] + 0.5];
  return Math.hypot(lx - bathMid[0], lz - bathMid[1]) < Math.hypot(lx - bedMid[0], lz - bedMid[1]);
}
/** Near the bedroom door, on either side: the spot in the door's frame (v < 0 the main room's side), or null. */
function bedroomSide(fl: AptFloor, lx: number, lz: number): [number, number] | null {
  const F = fl.hinged.bedroom, c = Math.cos(F.theta), s = Math.sin(F.theta), dx = lx - F.ox, dz = lz - F.oz;
  const u = dx * c - dz * s, v = dx * s + dz * c;
  if (u < -1.6 || u > 0.3) return null;
  if (v < -INNER_WALL - 0.05 && v > -1.5) return [u, v];
  if (v > 0.05 && v < 1.6) return [u, v];
  return null;
}

function LobbyCar({ state, bkey, at, m }: { state: GameState; bkey: string; at: [number, number]; m: FMats }) {
  const empty = useRef<THREE.Group>(null);
  useFrame(() => {
    // (The shaft's dark inside: its walls, behind the doors.)
    void state; void bkey;
  });
  return <group ref={empty} position={[at[0], 0, at[1] - 0.06]}><ShaftInside m={m} h={FH} /></group>;
}

/** A resident using the elevator: walking to it, riding it (at the car's height), walking off. */
function LiftRider({ state, get, buildings, carY }: { state: GameState; get: () => LiftRiderWire | null; buildings: Map<string, Building>; carY: (bkey: string) => number }) {
  const rig = useBodyRig();
  const idRef = useRef(-1);
  const [color, setColor] = useState(() => bodyColor("male"));
  const phase = useRef(0), at = useRef<{ id: number; x: number; z: number; yaw: number } | null>(null);
  const keyRef = useRef<THREE.Mesh>(null), tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const root = rig.root.current, hips = rig.hips.current, r = get();
    if (!root || !hips) return;
    const b = r ? buildings.get(r.b) : undefined;
    root.visible = !!(r && b);
    if (keyRef.current) keyRef.current.visible = !!(r && b && r.key);
    if (!r || !b) { at.current = null; return; }
    // The same person as on the street (their look comes from who they are).
    if (idRef.current !== r.id) { idRef.current = r.id; setColor(bodyColor(npcGender(state.worldSeed, r.id))); }
    const a = at.current && at.current.id === r.id ? at.current : (at.current = { id: r.id, x: r.x, z: r.z, yaw: r.yaw });
    const k = 1 - Math.exp(-10 * Math.min(dt, 0.1));
    a.x += (r.x - a.x) * k; a.z += (r.z - a.z) * k; a.yaw += Math.atan2(Math.sin(r.yaw - a.yaw), Math.cos(r.yaw - a.yaw)) * k;
    const L = venueLayout(b), [x, z] = toWorld(L.frame, a.x, a.z), y0 = r.riding || r.inCar ? carY(r.b) : floorY(r.floor);
    root.position.set(x, y0, z); root.rotation.y = worldYaw(L.frame, a.yaw);
    phase.current += Math.min(dt, 0.1) * (r.walking ? 7.5 : 0);
    const w = r.walking ? 1 : 0, sn = Math.sin(phase.current);
    hips.position.y = 0.95 - 0.02 * w * Math.abs(Math.cos(phase.current));
    rig.thighL.current?.rotation.set(-0.45 * sn * w, 0, 0); rig.thighR.current?.rotation.set(0.45 * sn * w, 0, 0);
    rig.shinL.current?.rotation.set(0.55 * Math.max(0, Math.cos(phase.current)) * w + 0.05, 0, 0); rig.shinR.current?.rotation.set(0.55 * Math.max(0, -Math.cos(phase.current)) * w + 0.05, 0, 0);
    rig.torso.current?.rotation.set(0.04 * w + (r.lean ?? 0), 0, 0);
    rig.armL.current?.rotation.set(0.35 * sn * w, 0, 0.1); rig.armR.current?.rotation.set(-0.35 * sn * w, 0, -0.1);
    rig.foreL.current?.rotation.set(-0.2, 0, 0); rig.foreR.current?.rotation.set(-0.2, 0, 0);
    rig.head.current?.rotation.set(0, 0, 0);
    // A hand out (the key into the lock, a door pushed or pulled), with the key in it while unlocking.
    if (r.reach && r.reach[3] > 0.001) {
      const [hx, hz] = toWorld(L.frame, r.reach[0], r.reach[2]);
      root.updateMatrixWorld(true);
      reachArm(rig.armR.current, rig.foreR.current, tmp.set(hx, floorY(r.floor) + r.reach[1], hz), POLES.out(-1), r.reach[3]);
    }
    if (keyRef.current && r.key && rig.foreR.current) { root.updateMatrixWorld(true); rig.foreR.current.updateWorldMatrix(true, false); handWorld(rig.foreR.current, keyRef.current.position); keyRef.current.rotation.set(0, root.rotation.y, Math.PI / 2); }
  });
  return <>
    <CharacterBody rig={rig} color={color} /><NpcOutfit key={idRef.current} rig={rig} color={color} id={idRef.current} />
    <mesh ref={keyRef} visible={false}><boxGeometry args={[0.012, 0.07, 0.022]} /><meshStandardMaterial color="#d6b34a" metalness={0.8} roughness={0.3} /></mesh>
  </>;
}

/** A kitchen place's whole shape (for the first-person dot), by which place the prompt is at: the bin, the stove,
 * the sink or the counter (their cabinets, floor to top), or a place at the table (the plate there). */
function kitchenBox(fl: AptFloor, at: [number, number, number]): [number, number, number, number, number, number?, number?] {
  const K = fl.kitchen, kz = K.cupboard.z + 0.31, x = at[0];
  if (Math.hypot(x - K.trash[0], at[2] - K.trash[2]) < 0.5) return [K.trash[0], K.trash[2], 0.36, 0.66, 0.36];
  const stoveX = (K.burners[0]![0] + K.burners[1]![0]) / 2;
  if (Math.abs(at[2] - kz) < 0.6) {
    if (Math.abs(x - stoveX) < 0.45) return [stoveX, kz, 0.72, 0.98, 0.64];
    if (Math.abs(x - K.basin[0]) < 0.45) return [K.basin[0], kz, 0.76, 0.98, 0.64];
    if (Math.abs(x - K.rack[0]) < 0.45) return [K.rack[0], kz, 0.76, 0.98, 0.64];
  }
  return [at[0], at[2], 0.42, 0.2, 0.42, 0, at[1] - 0.12];
}
