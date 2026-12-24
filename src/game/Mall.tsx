// Bell Mall while playing (mall.ts): its elevator (a car of the shared LiftSystem, keyed "mall:…": calls from the
// buttons beside the doors on each floor, the floor buttons inside, the doors solid while shut), its floor 2 (state
// .level, the upstairs Room) and what's drawn of it — the shaft, the doors, the car, the stairwell, the upstairs room.
// The stairs are walked by Stairs.tsx.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as THREE from "three";
import { SIDEWALK_H, blockIndex, type Building, type City } from "./config";
import { isDetailNear } from "./nearPhysics";
import { floorY } from "./apartments";
import { atFloor, carDir, carFloor, carWorldY, doorsOf } from "./liftCar";
import { CallButton, ElevatorDoors, LiftDisplay, facesAt, useFloorMats } from "./Apartments";
import { InteractionPrompt } from "./InteractionPrompt";
import { aimBox, type AimBox } from "./aim";
import { MALL_CLEAR, MALL_TOP, MALL_UP, isMallLift, mallLiftKey, mallUpperOf, upperWindows } from "./mall";
import { roomKey, toLocal, toWorld, type Box } from "./restaurantRoom";
import { LAMP, lightFixture } from "./roomLight";
import { stairGeometry } from "./Stairs";
import { stairsTexture } from "./Signs";
import { useBuildings } from "./stableBuildings";
import type { GameState } from "./state";
import { LAND_W, SW } from "./stairs";
import { LIFT_DOOR, SHAFT, SHAFT_WALL, setLiftDoor, venueLayout, type VenueLayout } from "./venueRoom";
import { rectMinus } from "./garage";
import { OneWall } from "./Venues";
import { INTERIOR_REACH } from "./Restaurants";
import { quality } from "./quality";
import { MallShopView, stepMallShop } from "./MallShop";
import { letGoMallCart } from "./MallCarts";

const B = (a: [number, number, number]) => <boxGeometry args={a} />;
const NAME = (f: number) => String(f);

/** Which mall the player is in (the shop or floor 2), if any. */
function mallIn(state: GameState, by: Map<string, Building>) {
  const k = state.interior?.phase === "inside" ? state.interior.key : null;
  return k ? by.get(k.split("#")[0]!) ?? null : null;
}

export function Mall({ state, city }: { state: GameState; city: City }) {
  const malls = useBuildings(city, (b) => b.venue === "clothing");
  const by = useMemo(() => new Map(malls.map((b) => [roomKey(b), b])), [malls]);
  const layouts = useRef(new Map<string, VenueLayout>());
  const lay = (b: Building) => { const k = roomKey(b); let L = layouts.current.get(k); if (!L) { L = venueLayout(b); layouts.current.set(k, L); } return L; };
  const [shown, setShown] = useState<Building | null>(null);
  const lastMall = useRef<Building | null>(null);
  const prompt = useRef<{ visible: boolean; x: number; y: number; z: number; label?: string | undefined; box?: AimBox | null; always?: boolean }>({ visible: false, x: 0, y: 0, z: 0 });

  // Floor 2's shop (its things and counter), after the elevator's E.
  const shopPrompt = useRef<{ visible: boolean; x: number; y: number; z: number; box?: AimBox | null }>({ visible: false, x: 0, y: 0, z: 0 });
  useFrame((_, raw) => {
    // (Floor 2 of the mall you're in, or of the one you were last in — so its cart and unpaid things are let go.)
    const b = mallIn(state, by) ?? lastMall.current; if (b) lastMall.current = b;
    stepMallShop(state, b ? mallUpperOf(lay(b)) : null, shopPrompt.current, Math.min(0.1, raw));
  }, -0.664);
  // Q while pushing a cart upstairs: let go of it (before the inventory's and the food's Q).
  useFrame(() => { if (state.dropQueued && letGoMallCart(state)) { state.dropQueued = false; state.kitchenQ = false; } }, -0.95);
  // E (before the shops' and the benches'): the call buttons, the floor buttons in the car; which floor you're on.
  useFrame(() => {
    const pr = prompt.current; pr.visible = false; pr.box = null; pr.always = false; pr.label = undefined;
    state.mallMe = null;
    const p = state.pos, b = mallIn(state, by);
    let near: Building | null = b;
    if (!near) { let best = INTERIOR_REACH * quality().detail + 10; for (const c of malls) { const d = Math.hypot(c.x - p.x, c.z - p.z); if (d < best) { best = d; near = c; } } }
    if (near !== shown) setShown(near);
    const ls = state.liftSystem;
    if (!b || !ls) return;
    const L = lay(b), core = L.core!, key = mallLiftKey(b), car = ls.car(key), up = mallUpperOf(L);
    if (!state.rooms.has(up.key)) state.rooms.set(up.key, up);
    const [lx, lz] = toLocal(L.frame, p.x, p.z), cz = core.minZ + SHAFT / 2;
    const inCar = Math.abs(lx) < SHAFT / 2 - 0.15 && Math.abs(lz - cz) < SHAFT / 2 - 0.15;
    const inDoor = Math.abs(lx) < 0.75 && Math.abs(lz - core.front) < 0.4;
    const y = inCar ? carWorldY(ls.shownY(key)) : null;
    // Which floor: in the car, the one it's at (its height carries you); out of it, the one your feet are on — unless
    // you're on the stairs (Stairs.tsx moves you from floor to floor there).
    if (inCar && state.interior) {
      const f = Math.round(car.y) >= 2 ? 2 : 1;
      state.level = { building: key, floor: f, y: y! };
      state.interior.key = f === 2 ? up.key : roomKey(b);
    } else if (!state.stairGround && state.interior) {
      const f = p.y > floorY(2) - 1 ? 2 : 1;
      if (f === 2 && (state.level?.building !== key || state.level.y !== floorY(2))) { state.level = { building: key, floor: 2, y: floorY(2) }; state.interior.key = up.key; }
      if (f === 1 && state.level?.building === key) { state.level = null; state.interior.key = roomKey(b); }
    }
    const here = state.level?.building === key ? 2 : 1;
    state.mallMe = { b: key, floor: inCar ? carFloor(car) : here, inCar, inDoor };
    // The doorways: open while the car stands at that floor with its doors open (never for a cart).
    const ground = state.rooms.get(roomKey(b)) as (VenueLayout & { liftDoor?: Box }) | undefined;
    const cart = !!state.thr.cart?.held;
    if (ground?.liftDoor) setLiftDoor(ground.liftDoor, !(atFloor(car, 1) && doorsOf(car) > 0.5) || cart);
    setLiftDoor(up.liftDoor, !(atFloor(car, 2) && doorsOf(car) > 0.5));
    const W = (x: number, z: number) => toWorld(L.frame, x, z), yNow = floorY(here);
    if (state.uiLock === "elevator" && state.liftView && isMallLift(state.liftView.b)) {
      if (!inCar) { state.uiLock = null; state.liftView = null; }
      else state.liftView = { b: key, floor: carFloor(car), dir: carDir(car), stops: [...car.stops], floors: [2, 1] };
      return;
    }
    if (state.script || state.foodScript || state.seat || state.accident || state.uiLock) return;
    if (inCar) {
      // In the car: E for the floor buttons (beside the doors, on the right as you face them).
      const [bx, bz] = W(SHAFT / 2 - SHAFT_WALL - 0.06, core.front - 0.35);
      Object.assign(pr, { visible: true, x: bx, y: y! + 1.2, z: bz, always: true });
      if (state.interactQueued) { state.interactQueued = false; state.uiLock = "elevator"; state.liftView = { b: key, floor: carFloor(car), dir: carDir(car), stops: [...car.stops], floors: [2, 1] }; state.keys.clear(); }
      return;
    }
    // The call button beside the doors (on the right as you face them), facing it from in front.
    const bxL = LIFT_DOOR / 2 + 0.3, d = lz - core.front;
    if (Math.abs(lx - bxL) < 1.6 && d > 0.05 && d < 1.8 && (state.firstPerson || facesAt(state.rotY - L.frame.rot, lx, lz, bxL, core.front, 1.3))) {
      const [wx, wz] = W(bxL, core.front + 0.06), [ax, az] = W(bxL, core.front + 0.03);
      const called = car.stops.includes(here) && !(atFloor(car, here) && doorsOf(car) > 0.05);
      Object.assign(pr, { visible: true, x: wx, y: yNow + 1.42, z: wz, label: called ? "COMING" : undefined, box: aimBox(ax, yNow + 1.3, az, 0.2, 0.32, 0.1, L.frame.rot) });
      if (state.interactQueued) { state.interactQueued = false; state.liftCalls.push({ b: key, floor: here }); }
    }
  }, -0.665);

  // After the apartments' elevator code (which clears these when you're not in one of theirs): riding, the doors as
  // the camera's walls, the lights.
  useFrame(() => {
    const b = mallIn(state, by), ls = state.liftSystem;
    if (ls) { const prev = state.carYOf; state.carYOf = (k) => (isMallLift(k) ? carWorldY(ls.shownY(k)) : prev?.(k) ?? null); }
    if (!b || !ls) return;
    const L = lay(b), core = L.core!, key = mallLiftKey(b), car = ls.car(key), [lx, lz] = toLocal(L.frame, state.pos.x, state.pos.z);
    const inCar = Math.abs(lx) < SHAFT / 2 - 0.15 && Math.abs(lz - (core.minZ + SHAFT / 2)) < SHAFT / 2 - 0.15;
    const cy = carWorldY(ls.shownY(key)), here = state.level?.building === key ? 2 : 1;
    state.inCar = inCar;
    state.carRide = inCar ? { b: key, y: cy } : null;
    if (inCar) state.noJump = true;
    // (The doors shut where you are: a wall for the camera, from the car and from the floor.)
    const f = inCar ? carFloor(car) : here, shut = !(atFloor(car, f) && doorsOf(car) > 0.12);
    state.liftShut = shut ? { x: 0, z: core.front - SHAFT_WALL / 2, hx: LIFT_DOOR / 2 + 0.1 } : null;
    state.lightRoom = inCar ? "car" : state.stairGround ? "stairs" : here === 2 ? "mall2" : null;
    // The lights: the car's, and floor 2's ceiling panels while you're up there (or riding up).
    const [cx, cz] = toWorld(L.frame, 0, core.minZ + SHAFT / 2);
    if (inCar) lightFixture({ id: `${key}:car`, x: cx, y: cy + 2.3, z: cz, power: LAMP.power, distance: 6, decay: LAMP.decay, room: "car", must: true });
    if (here === 2 || (inCar && car.y > 1.3)) for (const [i, [x, z]] of upperLamps(L).entries()) {
      const [wx, wz] = toWorld(L.frame, x, z);
      lightFixture({ id: `${key}:up${i}`, x: wx, y: floorY(2) + MALL_CLEAR - 0.3, z: wz, power: LAMP.power * 1.4, distance: 14, decay: LAMP.decay, room: "mall2", must: here === 2 });
    }
  }, -0.6);

  return <>
    {shown && <MallView key={roomKey(shown)} b={shown} state={state} />}
    <InteractionPrompt state={state} sample={() => ({ ...prompt.current, time: state.simulationTime })} />
    <InteractionPrompt state={state} sample={() => ({ ...shopPrompt.current, time: state.simulationTime })} />
  </>;
}

/** Where floor 2's ceiling panels hang (room frame). */
function upperLamps(L: VenueLayout): [number, number][] {
  const { minX, maxX, minZ } = L.bounds, out: [number, number][] = [];
  for (const x of [minX + (maxX - minX) * 0.2, minX + (maxX - minX) * 0.5, minX + (maxX - minX) * 0.8]) for (const z of [-2.8, (minZ + 2.7) / 2 - 1.2]) out.push([x, z]);
  return out;
}

function MallView({ b, state }: { b: Building; state: GameState }) {
  const L = useMemo(() => venueLayout(b), [b]), core = L.core!, key = mallLiftKey(b);
  const m = useFloorMats();
  const own = useMemo(() => ({
    wall: new THREE.MeshStandardMaterial({ color: "#e3dccf", roughness: 0.9 }),
    upWall: new THREE.MeshStandardMaterial({ color: "#f3ede6", roughness: 0.9, side: THREE.DoubleSide }),
    floor: new THREE.MeshStandardMaterial({ color: "#d8c3a5", roughness: 0.6 }),
    ceiling: new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.95, side: THREE.DoubleSide }),
    steps: new THREE.MeshStandardMaterial({ color: "#c9c3b8", roughness: 0.85 }),
    stairWall: new THREE.MeshStandardMaterial({ color: "#e3dccf", roughness: 0.9, side: THREE.DoubleSide }),
    rails: new THREE.MeshStandardMaterial({ color: "#5a5f66", roughness: 0.35, metalness: 0.6 }),
    lights: new THREE.MeshStandardMaterial({ color: "#fffaf0", emissive: new THREE.Color("#fff3d6"), emissiveIntensity: 1.2 }),
    carWall: new THREE.MeshStandardMaterial({ color: "#b9bfc6", roughness: 0.35, metalness: 0.35 }),
    carFloor: new THREE.MeshStandardMaterial({ color: "#3a3d42", roughness: 0.8 }),
    trim: new THREE.MeshStandardMaterial({ color: "#2b2d33", roughness: 0.6 }),
  }), []);
  const stairs = useMemo(() => stairGeometry(core.plan, true, SIDEWALK_H + MALL_TOP, 2), [core]);
  useEffect(() => () => { Object.values(own).forEach((x) => x.dispose()); Object.values(stairs).forEach((g) => g?.dispose()); }, [own, stairs]);
  const ls = () => state.liftSystem;
  const open = (f: number) => () => { const s = ls(); if (!s) return 0; const c = s.car(key); return atFloor(c, f) ? doorsOf(c) : 0; };
  const called = (f: number) => () => { const s = ls(); if (!s) return false; const c = s.car(key); return c.stops.includes(f) && !(atFloor(c, f) && doorsOf(c) > 0.05); };
  const shownF = () => { const s = ls(); if (!s) return { floor: 1, dir: 0 }; const c = s.car(key); return { floor: carFloor(c), dir: carDir(c) }; };
  const carRef = useRef<THREE.Group>(null), upRef = useRef<THREE.Group>(null);
  useFrame(() => {
    const s = ls();
    if (carRef.current) carRef.current.position.y = (s ? carWorldY(s.shownY(key)) : SIDEWALK_H) - SIDEWALK_H;
    // Floor 2 is drawn only while you could see it: up there, in the car, on the stairs.
    if (upRef.current) upRef.current.visible = state.pos.y > SIDEWALK_H + 0.6 || state.inCar || state.level?.building === key;
  });
  const f = L.frame, { width, depth, bounds } = L, half = LIFT_DOOR / 2, front = core.front, sw = SHAFT_WALL;
  const top = MALL_TOP, dH = 2.3;
  // The shaft's front wall either side of each floor's doorway, over each doorway, and its left wall (the right one
  // is the stairwell's).
  const shaftFront = <>
    {[-1, 1].map((s) => <mesh key={s} position={[s * (half + (SHAFT / 2 - half) / 2), top / 2, front - sw / 2]} material={own.wall} castShadow>{B([SHAFT / 2 - half, top, sw])}</mesh>)}
    {([[dH, MALL_UP], [MALL_UP + dH, top]] as const).map(([y0, y1]) => <mesh key={y0} position={[0, (y0 + y1) / 2, front - sw / 2]} material={own.wall} castShadow>{B([LIFT_DOOR, y1 - y0, sw])}</mesh>)}
    <mesh position={[-SHAFT / 2 + sw / 2, top / 2, core.minZ + SHAFT / 2]} material={own.wall} castShadow>{B([sw, top, SHAFT - 2 * sw - 0.001])}</mesh>
    {[0, MALL_UP].map((y) => <group key={y} position={[0, y, front]}>
      {[-1, 1].map((s) => <mesh key={s} position={[s * (half + 0.04), 1.14, 0.03]} material={m.steel}>{B([0.1, 2.28, 0.06])}</mesh>)}
      <mesh position={[0, 2.33, 0.03]} material={m.steel}>{B([LIFT_DOOR + 0.18, 0.1, 0.06])}</mesh>
      <mesh position={[0, 0.006, -0.06]} material={m.steel}>{B([LIFT_DOOR, 0.012, 0.16])}</mesh>
      <group position={[0, 2.58, 0.03]}><mesh material={m.black} position-z={-0.004}>{B([0.42, 0.18, 0.006])}</mesh><group position-z={0.002}><LiftDisplay shown={shownF} name={NAME} /></group></group>
      <group position={[half + 0.3, 1.42, 0]}><CallButton called={called(y === 0 ? 1 : 2)} m={m} /></group>
      <ElevatorDoors open={open(y === 0 ? 1 : 2)} m={m} />
    </group>)}
    {/* The elevator's and the stairwell's front wall, one piece per floor from the shaft's far side to the stairwell's
        end (1 cm proud of both, so only it shows: one colour, no seam), with the elevator's doorway and the stairs'
        doorway cut in. */}
    <OneWall x0={-SHAFT / 2 - 0.15} x1={core.plan.xe + 0.15} face={front + 0.01} depth={0.14} height={MALL_UP} doors={[[-half, half, dH], [core.opening[0], core.opening[1], 2.3]]} mat={own.stairWall} />
    <group position-y={MALL_UP}><OneWall x0={-SHAFT / 2 - 0.15} x1={core.plan.xe + 0.15} face={front + 0.01} depth={0.14} height={MALL_CLEAR} doors={[[-half, half, dH], [core.opening[0], core.opening[1], 2.3]]} mat={own.stairWall} /></group>
    {/* The shaft's dark inside where the car isn't. */}
    <mesh position={[0, top / 2, core.minZ + 0.02]} material={m.shaft}>{B([SHAFT - 2 * sw, top, 0.02])}</mesh>
  </>;
  const s = SHAFT - 0.3;
  const car = <group ref={carRef}>
    <group position={[0, 0, core.minZ + SHAFT / 2]}>
      <mesh position={[0, -0.05, 0]} material={own.carFloor}>{B([s, 0.1, s])}</mesh>
      <mesh position={[0, 2.5, 0]} material={own.carWall}>{B([s, 0.06, s])}</mesh>
      <mesh position={[0, 2.465, 0]} material={own.lights}>{B([0.6, 0.01, 0.6])}</mesh>
      <mesh position={[0, 1.24, -s / 2 + 0.02]} material={own.carWall}>{B([s, 2.48, 0.04])}</mesh>
      {[-1, 1].map((k) => <mesh key={k} position={[k * (s / 2 - 0.02), 1.24, 0]} material={own.carWall}>{B([0.04, 2.48, s - 0.08])}</mesh>)}
      {[-1, 1].map((k) => <mesh key={k} position={[k * (half + (s / 2 - half) / 2), 1.24, s / 2 - 0.02]} material={own.carWall}>{B([s / 2 - half, 2.48, 0.04])}</mesh>)}
      <mesh position={[0, 2.39, s / 2 - 0.02]} material={own.carWall}>{B([LIFT_DOOR, 0.18, 0.04])}</mesh>
      {/* A handrail, the buttons beside the doors (on the right as you face them), the screen over them. */}
      <mesh position={[0, 0.95, -s / 2 + 0.07]} material={m.steel}>{B([s - 0.3, 0.04, 0.04])}</mesh>
      <mesh position={[s / 2 - 0.05, 1.2, s / 2 - 0.35]} material={m.black}>{B([0.02, 0.5, 0.16])}</mesh>
      {[1.32, 1.12].map((yy) => <mesh key={yy} position={[s / 2 - 0.065, yy, s / 2 - 0.35]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.025, 0.025, 0.01, 18]} /><meshStandardMaterial color="#f4f4f2" emissive="#ffffff" emissiveIntensity={0.2} /></mesh>)}
      <group position={[s / 2 - 0.065, 1.62, s / 2 - 0.35]} rotation-y={-Math.PI / 2} scale={0.6}><LiftDisplay shown={shownF} name={NAME} /></group>
      <group position={[0, 0, s / 2 + 0.07]}><ElevatorDoors open={() => { const st = ls(); if (!st) return 0; const c = st.car(key); return c.phase === "moving" ? 0 : doorsOf(c); }} m={m} inside /></group>
    </group>
  </group>;
  // Floor 2: its floor (round the elevator and the stairs), ceiling, walls with windows, ceiling panels.
  const H = MALL_CLEAR, x0 = bounds.minX, x1 = bounds.maxX, z0 = bounds.minZ, z1 = bounds.maxZ;
  const floorParts = rectMinus({ x0, x1, z0, z1 }, [core.hole]);
  const upper = <group ref={upRef} position={[0, MALL_UP, 0]}>
    {floorParts.map((r, i) => <mesh key={`f${i}`} position={[(r.x0 + r.x1) / 2, 0.003, (r.z0 + r.z1) / 2]} rotation-x={-Math.PI / 2} material={own.floor} receiveShadow><planeGeometry args={[r.x1 - r.x0, r.z1 - r.z0]} /></mesh>)}
    <mesh position={[0, H, (z0 + z1) / 2]} rotation-x={Math.PI / 2} material={own.ceiling}><planeGeometry args={[x1 - x0, z1 - z0]} /></mesh>
    {/* (The walls and windows are MallShell's: drawn from outside too.) */}
    <MallShopView S={mallUpperOf(L).shop} up={mallUpperOf(L)} state={state} />
    {upperLamps(L).map(([x, z], i) => <mesh key={`l${i}`} position={[x, H - 0.02, z]} rotation-x={Math.PI / 2} material={m.lamp}><planeGeometry args={[1.4, 0.35]} /></mesh>)}
  </group>;
  void width; void depth;
  return <group position={[f.ox, 0, f.oz]} rotation-y={f.rot}>
    <group position={[0, SIDEWALK_H, 0]}>
      {shaftFront}
      {car}
      {upper}
    </group>
    <mesh geometry={stairs.steps} material={own.steps} castShadow receiveShadow />
    <mesh geometry={stairs.walls!} material={own.stairWall} castShadow receiveShadow />
    <mesh geometry={stairs.rails} material={own.rails} />
    <mesh geometry={stairs.lights!} material={own.lights} />
    {/* Over the stairwell's doorway on both floors: the green stairs sign. */}
    {[1, 2].map((fl) => <mesh key={fl} position={[core.plan.x0 + LAND_W / 2, floorY(fl) + 2.56, core.plan.z1 + SW + 0.022]}>
      <planeGeometry args={[0.54, 0.36]} /><meshBasicMaterial map={stairsTexture()} toneMapped={false} />
    </mesh>)}
  </group>;
}

/** Bell Mall's upstairs walls, inside and out (the city's building kit draws only its roof): full-thickness walls
 * from floor 2 to the roof with the upstairs windows cut through — clear glass in a dark frame, so the city shows
 * from inside and the shop from outside. Drawn for every mall within the detailed blocks (NearBuildings' reach). */
export function MallShells({ state, city }: { state: GameState; city: City }) {
  const malls = useBuildings(city, (b) => b.venue === "clothing");
  const refs = useRef<(THREE.Group | null)[]>([]);
  useFrame(() => {
    const blk: [number, number] = [blockIndex(state.pos.x), blockIndex(state.pos.z)];
    malls.forEach((b, i) => { const g = refs.current[i]; if (g) g.visible = isDetailNear(blk, b.x, b.z); });
  });
  return <>{malls.map((b, i) => <group key={roomKey(b)} ref={(g) => { refs.current[i] = g; }}><MallShell b={b} /></group>)}</>;
}
const SHELL = {
  inside: new THREE.MeshStandardMaterial({ color: "#f3ede6", roughness: 0.9 }),
  outside: new THREE.MeshStandardMaterial({ color: "#e9e1d6", roughness: 0.85 }),
  frame: new THREE.MeshStandardMaterial({ color: "#2b2d33", roughness: 0.5, metalness: 0.3 }),
  sill: new THREE.MeshStandardMaterial({ color: "#cdb9ad", roughness: 0.7 }),
  glass: new THREE.MeshStandardMaterial({ color: "#c8dce6", roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
};
function MallShell({ b }: { b: Building }) {
  const L = useMemo(() => venueLayout(b), [b]), f = L.frame, { bounds } = L, win = upperWindows(L);
  const x0 = bounds.minX, x1 = bounds.maxX, z0 = bounds.minZ, z1 = bounds.maxZ, T = 0.2, H = b.h - MALL_UP, ws = L.windowSide;
  // (Box faces: +x, −x, +y, −y, +z, −z — the room's side inside, the street's outside, the cut edges outside.)
  const facesFor = (out: "+x" | "-x" | "+z" | "-z") => ["+x", "-x", "+y", "-y", "+z", "-z"].map((k) => (k === out || k === "+y" || k === "-y" ? SHELL.outside : (k[1] === out[1] ? SHELL.inside : SHELL.outside)));
  const parts: ReactNode[] = [];
  // One wall along `a` (x for the front/back, z for the sides) with its windows: full-height pieces between them,
  // pieces under and over each.
  const wall = (key: string, a0: number, a1: number, holes: [number, number][], place: (a: number, len: number) => [number, number, number, number], out: "+x" | "-x" | "+z" | "-z") => {
    const mats = facesFor(out);
    const piece = (k: string, a: number, len: number, y0: number, y1: number) => {
      if (len < 0.005 || y1 - y0 < 0.005) return;
      const [x, z, w, d] = place(a, len);
      parts.push(<mesh key={k} position={[x, (y0 + y1) / 2, z]} material={mats} castShadow receiveShadow><boxGeometry args={[w, y1 - y0, d]} /></mesh>);
    };
    let at = a0;
    for (const [h0, h1] of holes) {
      piece(`${key}a${h0}`, (at + h0) / 2, h0 - at, 0, H);
      piece(`${key}u${h0}`, (h0 + h1) / 2, h1 - h0, 0, win.y0);
      piece(`${key}o${h0}`, (h0 + h1) / 2, h1 - h0, win.y1, H);
      // The window: clear glass in the wall's middle, a dark frame round it on the outside, a stone sill under it.
      const [gx, gz, gw, gd] = place((h0 + h1) / 2, h1 - h0), along = gw > gd, len = h1 - h0, hy = win.y1 - win.y0, ym = (win.y0 + win.y1) / 2;
      const o = out[0] === "+" ? 1 : -1, ox = along ? 0 : o * (T / 2 - 0.03), oz = along ? o * (T / 2 - 0.03) : 0;
      parts.push(<mesh key={`${key}g${h0}`} position={[gx, ym, gz]} rotation-y={along ? 0 : Math.PI / 2} material={SHELL.glass} renderOrder={2}><planeGeometry args={[len, hy]} /></mesh>);
      const fb = (k: string, w: number, h: number, dx: number, dy: number) => parts.push(<mesh key={`${key}${k}${h0}`} position={[gx + ox + (along ? dx : 0), ym + dy, gz + oz + (along ? 0 : dx)]} material={SHELL.frame}><boxGeometry args={along ? [w, h, 0.07] : [0.07, h, w]} /></mesh>);
      fb("ft", len + 0.1, 0.06, 0, hy / 2 + 0.02); fb("fl", 0.06, hy + 0.1, -len / 2 - 0.02, 0); fb("fr", 0.06, hy + 0.1, len / 2 + 0.02, 0); fb("fm", 0.04, hy, 0, 0);
      parts.push(<mesh key={`${key}s${h0}`} position={[gx + (along ? 0 : o * (T / 2 + 0.03)), win.y0 - 0.03, gz + (along ? o * (T / 2 + 0.03) : 0)]} material={SHELL.sill}><boxGeometry args={along ? [len + 0.2, 0.06, 0.12] : [0.12, 0.06, len + 0.2]} /></mesh>);
      at = h1;
    }
    piece(`${key}z`, (at + a1) / 2, a1 - at, 0, H);
  };
  wall("f", x0 - T, x1 + T, win.front, (a, len) => [a, z1 + T / 2, len, T], "+z");
  wall("b", x0 - T, x1 + T, [], (a, len) => [a, z0 - T / 2, len, T], "-z");
  wall("w", z0, z1, win.side, (a, len) => [ws * (x1 + T / 2), a, T, len], ws > 0 ? "+x" : "-x");
  wall("p", z0, z1, [], (a, len) => [-ws * (x1 + T / 2), a, T, len], ws > 0 ? "-x" : "+x");
  return <group position={[f.ox, SIDEWALK_H + MALL_UP, f.oz]} rotation-y={f.rot}>{parts}</group>;
}

const plates = new Map<number, THREE.CanvasTexture>();
function plate(n: number) {
  let t = plates.get(n);
  if (t) return t;
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fbf8f1"; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "#d6455d"; g.lineWidth = 8; g.strokeRect(4, 4, 120, 120);
  g.fillStyle = "#2b2d33"; g.font = "800 76px Manrope, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(String(n), 64, 70);
  t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; plates.set(n, t);
  return t;
}
