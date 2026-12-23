import { useFrame } from "@react-three/fiber";
import { cullSubtree, inView } from "./viewCull";
import { quality } from "./quality";
import { farShape, mergeColored } from "./mergeModel";
import { cloneModel, modelReady, plainGeometry } from "./models";
import { bakeStatic } from "./bake";
import { SOLID_VEHICLE_REACH } from "./nearPhysics";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { TrafficOccupants } from "./vehicles/TrafficOccupants";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { CAR_BRAKE } from "./vehicles/carDrive";
import { HALF, PITCH, WORLD_HALF, MAIN_ROAD_CENTER, MAIN_ROAD_WIDTH, ROAD_LANE_WIDTH, STREET, roadLaneOffsets, streetCenter, nextStreet, rng, VEHICLE_SIZE, vehicleSize, VEHICLE_MASS, VEHICLE_COLLISION_GROUPS, vehicleContactHurts, vehicleFootprint, THROW_DISTANCE, ACCIDENT_STOP_SECONDS, CRASH_STOP_SECONDS, TRAFFIC_SPEED, MAIN_ROAD_SPEED, COUNTRY_ROAD_SPEED, TRAFFIC_CORNER_SPEED, floorHeight, brakingGap, wildernessCenter, isWildernessRoad, roadForward, forwardDistance, roadLane, trafficSpawnClear, COUNTRY_SPAWN_GAP, isTrafficRoad, isAvenue, isSignalled, onCrosswalk, type VehicleKind } from "./config";

/** How many vehicles carry real headlight spotlights at once (the ones nearest the player). */
/** How far a headlight reaches (m). */
export const HEADLIGHT_REACH = 130;
/** How near (m, on either axis) a vehicle is drawn in full detail; further it is a single box. */
const VEHICLE_DETAIL_REACH = 60;
/** The pool of headlight on the road: bright by the bumper, widening and fading toward its far end. */
function makeBeam() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const fade = g.createLinearGradient(0, 0, 256, 0);
    fade.addColorStop(0, "rgba(255,255,255,0.95)"); fade.addColorStop(0.35, "rgba(255,255,255,0.5)"); fade.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = fade;
    g.beginPath(); g.moveTo(0, 50); g.lineTo(256, 0); g.lineTo(256, 128); g.lineTo(0, 78); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
import { allowedTurns, roadGoesOn, intersectionAhead, makeTrafficTurn, pointAlongTurn, progressOnTurn, turnDir, turnLeavesCity, mayTurnAt, type TrafficTurn, type TurnSide } from "./trafficRoutes";

import { makeText } from "./textures";
import { bedOf, keepBed } from "./vehicles/beds";
import { CAR_SPECS, carSpec, trafficCar, trafficCarSize, taxiSignMaterial, trafficHeadGlow } from "./vehicles/carModel";
import { addLampGlows, glowMaterial, headGlowOpacity } from "./vehicles/lampGlow";
import { knockDown, solidBikes, type GameState } from "./state";
import { TRAFFIC_SEND_SECONDS, TrafficBuffer, trafficRow } from "./trafficShare";
import { TrafficMotos, motoModel, type MotoDown } from "./vehicles/TrafficMotos";
import { bikeDrive, bikeSpec } from "./vehicles/bikeSpecs";
import { crossingOf, crossingStopDistance, holdAccidentQueue, signalStopDistance, trafficTargetSpeed, type CrossingAgent, type TrafficAgent } from "./trafficLogic";

type Kind = VehicleKind;
type Vehicle = TrafficAgent & {
  kind: Kind;
  /** Cars: which of the dealership's models (taxis are the Metro). */
  spec: string;
  color: string;
  cargo: string;
  axis: "x" | "z";
  dir: 1 | -1;
  lane: number; // fixed coordinate on the other axis
  t: number; // position along the axis
  speed: number;
  central: boolean;
  slot: number;
  nextIntersection: number;
  turn: TrafficTurn | null;
  /** Stopped last frame to give way at an intersection. */
  yielding: boolean;
  /** At an intersection's corner last frame and free to go into it. */
  going: boolean;
};

const PALETTE = ["#b3261e", "#1d4e89", "#f2f2f2", "#222426", "#7a7f85", "#2e6b3f", "#8a5a2b", "#5b2c6f", "#c96a1b", "#3c8dbc", "#9fa8b0"];

function useMats() {
  return useMemo(() => {
    const std = (color: string, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.3, ...extra });
    return {
      glass: std("#1b2530", { roughness: 0.1, metalness: 0.8 }),
      tire: std("#111", { roughness: 0.9, metalness: 0 }),
      rim: std("#9aa0a6", { metalness: 0.9, roughness: 0.3 }),
      chrome: std("#c7ccd1", { metalness: 1, roughness: 0.2 }),
      head: new THREE.MeshStandardMaterial({ color: "#fffbe8", emissive: "#fff2c8", emissiveIntensity: 0.2 }),
      tail: new THREE.MeshStandardMaterial({ color: "#7a0d0d", emissive: "#ff2a1a", emissiveIntensity: 0.4 }),
      busRed: std("#c8102e", { metalness: 0.2 }),
      busBlue: std("#1f3f9a", { metalness: 0.2 }),
      sign: new THREE.MeshStandardMaterial({ map: makeText("METRO BUS", "#1f3f9a", "#ffffff", 1024, 128), roughness: 0.6 }),
      bodies: new Map<string, THREE.MeshStandardMaterial>(),
      body(c: string) {
        let m = this.bodies.get(c);
        if (!m) {
          m = std(c);
          this.bodies.set(c, m);
        }
        return m;
      },
    };
  }, []);
}
type Mats = ReturnType<typeof useMats>;

function Wheel({ x, z, r, mats }: { x: number; z: number; r: number; mats: Mats }) {
  return (
    <group position={[x, r, z]} rotation-x={Math.PI / 2}>
      <mesh material={mats.tire} castShadow>
        <cylinderGeometry args={[r, r, 0.3, 14]} />
      </mesh>
      <mesh material={mats.rim} position={[0, z > 0 ? 0.16 : -0.16, 0]}>
        <cylinderGeometry args={[r * 0.55, r * 0.55, 0.02, 10]} />
      </mesh>
    </group>
  );
}

function Lights({ front, back, y, z, mats }: { front: number; back: number; y: number; z: number; mats: Mats }) {
  return (
    <>
      {[z, -z].map((zz, i) => (
        <group key={i}>
          <mesh material={mats.head} position={[front, y, zz]}>
            <boxGeometry args={[0.06, 0.18, 0.35]} />
          </mesh>
          <mesh material={mats.tail} userData={{ brakeLight: true }} position={[back, y, zz]}>
            <boxGeometry args={[0.06, 0.18, 0.3]} />
          </mesh>
        </group>
      ))}

    </>
  );
}

function SignFace({ z, rot, mats, y = 1.55, w = 6.4, h = 0.8 }: { z: number; rot: number; mats: Mats; y?: number; w?: number; h?: number }) {
  return (
    <mesh material={mats.sign} position={[0.2, y, z]} rotation-y={rot}>
      <planeGeometry args={[w, h]} />
    </mesh>
  );
}

/** The Blender bus/truck (public/models bus.glb, truck.glb), materials swapped for traffic's own lights and paint and
 * baked into a mesh per material; one template per kind and paint, cloned per vehicle. Null until the model loads. */
const heavyTemplates = new Map<string, THREE.Object3D>();
function heavyModel(name: "bus" | "truck", mats: Mats, paint?: { body: string; cargo: string }) {
  if (!modelReady(name)) return null;
  const key = `${name}|${paint?.body ?? ""}|${paint?.cargo ?? ""}`;
  let t = heavyTemplates.get(key);
  if (!t) {
    const o = cloneModel(name);
    if (!o) return null;
    o.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      m.geometry = plainGeometry(m.geometry);
      const n = (m.material as THREE.Material).name;
      if (n === "taillight") { m.material = mats.tail; m.userData["brakeLight"] = true; }
      else if (n === "headlight") { m.material = mats.head; m.userData["headLight"] = true; }
      else if (paint && n === "paint") m.material = mats.body(paint.body);
      else if (paint && n === "cargo") m.material = mats.body(paint.cargo);
      m.castShadow = n !== "glass"; m.receiveShadow = true;
    });
    bakeStatic(o, { remove: true });
    // Baking merges by material: the lights keep their own meshes (their material is swapped per vehicle).
    o.traverse((m) => { if (m instanceof THREE.Mesh) { if (m.material === mats.tail) m.userData["brakeLight"] = true; if (m.material === mats.head) m.userData["headLight"] = true; } });
    // Halos: white round the headlights (shared, always on), red round the brake lights (per vehicle, braking).
    addLampGlows(o, (m) => m.material === mats.head, trafficHeadGlow(), 1.0);
    const red = glowMaterial("red");
    for (const sp of addLampGlows(o, (m) => m.material === mats.tail, red, 0.8)) sp.userData["brakeGlow"] = true;
    heavyTemplates.set(key, t = o);
  }
  return t.clone(true);
}

function Bus({ mats }: { mats: Mats }) {
  const model = useMemo(() => heavyModel("bus", mats), [mats]);
  if (model) return <group><primitive object={model} /><SignFace z={1.27} rot={0} mats={mats} y={2.98} w={2.6} h={0.32} /><SignFace z={-1.27} rot={Math.PI} mats={mats} y={2.98} w={2.6} h={0.32} /></group>;
  return (
    <group>
      <mesh material={mats.busRed} position={[0, 1.85, 0]} castShadow>
        <boxGeometry args={[11, 2.9, 2.5]} />
      </mesh>
      <mesh material={mats.busBlue} position={[0, 0.65, 0]}>
        <boxGeometry args={[11.04, 0.4, 2.54]} />
      </mesh>
      <mesh material={mats.glass} position={[0, 2.55, 0]}>
        <boxGeometry args={[10.4, 0.95, 2.53]} />
      </mesh>
      <mesh material={mats.glass} position={[5.45, 2.0, 0]}>
        <boxGeometry args={[0.12, 1.9, 2.2]} />
      </mesh>
      <mesh material={mats.busBlue} position={[0, 3.33, 0]}>
        <boxGeometry args={[11.04, 0.12, 2.54]} />
      </mesh>
      <mesh material={mats.busBlue} position={[5.52, 3.05, 0]}>
        <boxGeometry args={[0.06, 0.3, 1.6]} />
      </mesh>
      <SignFace z={1.27} rot={0} mats={mats} />
      <SignFace z={-1.27} rot={Math.PI} mats={mats} />
      <Lights front={5.52} back={-5.52} y={0.95} z={0.95} mats={mats} />
      {[3.6, -3.4].flatMap((x) => [1.1, -1.1].map((z) => <Wheel key={`${x}${z}`} x={x} z={z} r={0.5} mats={mats} />))}
    </group>
  );
}

function Truck({ color, cargo, mats }: { color: string; cargo: string; mats: Mats }) {
  const model = useMemo(() => heavyModel("truck", mats, { body: color, cargo }), [mats, color, cargo]);
  const cab = mats.body(color);
  if (model) return <primitive object={model} />;
  return (
    <group>
      <mesh material={cab} position={[3.3, 1.5, 0]} castShadow>
        <boxGeometry args={[2.0, 2.2, 2.3]} />
      </mesh>
      <mesh material={mats.glass} position={[4.31, 1.95, 0]}>
        <boxGeometry args={[0.04, 0.9, 2.0]} />
      </mesh>
      <mesh material={mats.body(cargo)} position={[-1.0, 2.0, 0]} castShadow>
        <boxGeometry args={[6.2, 2.9, 2.45]} />
      </mesh>
      <mesh material={mats.tire} position={[0.3, 0.55, 0]}>
        <boxGeometry args={[8.4, 0.3, 1.6]} />
      </mesh>
      <mesh material={mats.chrome} position={[4.35, 0.75, 0]}>
        <boxGeometry args={[0.1, 0.4, 2.2]} />
      </mesh>
      <Lights front={4.33} back={-4.12} y={0.95} z={0.9} mats={mats} />
      {[3.4, -2.2, -3.4].flatMap((x) => [1.0, -1.0].map((z) => <Wheel key={`${x}${z}`} x={x} z={z} r={0.48} mats={mats} />))}
    </group>
  );
}

/**
 * Clamps a target lane (cross-road coordinate) to the right-hand half of the vehicle's road, keeping the whole
 * vehicle between the centre line and its kerb.
 */
function rightHalf(v: Vehicle, laneHere: number, width: number) {
  const side = v.axis === "x" ? v.dir : -v.dir;
  const offset = roadLaneOffsets(v.central)[v.slot] ?? ROAD_LANE_WIDTH / 2;
  // The road's centre line here (laneHere already follows a countryside road's curve).
  const center = laneHere - side * offset;
  const half = v.central ? MAIN_ROAD_WIDTH / 2 : STREET / 2;
  const a = center + side * (width / 2 + 0.1), b = center + side * (half - width / 2 - 0.1);
  return (lane: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), lane));
}

/** How many of the vehicles drive the avenues (the rest use the small streets). */
const AVENUE_VEHICLES = 50;
/** A small street index near k (never an avenue). */
function sideStreet(k: number) {
  const c = Math.max(-HALF - 1, Math.min(HALF, k));
  return c === 0 ? 1 : c === -1 ? -2 : c;
}
/** The centre line of the road a vehicle is on. */
function roadCenterOf(v: Vehicle) {
  return v.lane - (v.axis === "x" ? v.dir : -v.dir) * (roadLaneOffsets(v.central)[v.slot] ?? ROAD_LANE_WIDTH / 2);
}
/** On a main road that carries on into the countryside (rather than ending at the ring road). */
function exitRoad(v: Vehicle) {
  return v.central && Math.abs(roadCenterOf(v) - MAIN_ROAD_CENTER) < 0.1;
}

/** A lane's cross position on a country road at `t` along it: the road's curving middle plus the lane's offset
 * square to the road (on a slanted stretch that's a little more across the axis). */
function countryLane(axis: "x" | "z", t: number, offset: number, seed: number) {
  const c = wildernessCenter(axis, t, seed), m = wildernessCenter(axis, t + 0.5, seed) - wildernessCenter(axis, t - 0.5, seed);
  return c + offset * Math.sqrt(1 + m * m);
}

/** Which way a vehicle on its road faces (yaw): along the axis, or along a country road's bend where it is. */
function roadYaw(v: { axis: "x" | "z"; dir: 1 | -1; t: number; central: boolean }, seed: number) {
  const m = v.central && Math.abs(v.t) > WORLD_HALF ? wildernessCenter(v.axis, v.t + 0.5, seed) - wildernessCenter(v.axis, v.t - 0.5, seed) : 0;
  const dx = v.axis === "x" ? v.dir : v.dir * m, dz = v.axis === "x" ? v.dir * m : v.dir;
  return Math.atan2(-dz, dx);
}

/** Out on the country roads a vehicle rides the road's height (terrain.ts; the bridge's deck over the river). */
const roadY = (x: number, z: number) => (Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF ? floorHeight(x, z) : 0);
const pitchQ = new THREE.Quaternion(), pitchAxis = new THREE.Vector3(0, 0, 1), fwdV = new THREE.Vector3();
/** Out on the country roads a vehicle follows the road's slope: nose up or down by the ground under its front and
 * back wheels (the model faces its local +x), so neither end floats over or sinks into a hill. */
function onSlope(q: THREE.Quaternion, x: number, z: number, length: number) {
  if (Math.max(Math.abs(x), Math.abs(z)) < WORLD_HALF - 4) return;
  fwdV.set(1, 0, 0).applyQuaternion(q); fwdV.y = 0; fwdV.normalize();
  const h = length * 0.36, front = roadY(x + fwdV.x * h, z + fwdV.z * h), back = roadY(x - fwdV.x * h, z - fwdV.z * h);
  q.multiply(pitchQ.setFromAxisAngle(pitchAxis, Math.atan2(front - back, 2 * h)));
}

/** How hard a traffic vehicle can speed up at `speed` (m/s²): a car as a player would drive it, buses and trucks slowly. */
function trafficPull(v: { kind: string; spec: string }, speed: number) {
  if (v.kind === "bus") return 1.0;
  if (v.kind === "truck") return 0.9;
  if (v.kind === "moto") { const b = bikeDrive(v.spec); return b.accel * 1.1 * Math.max(0.05, 1 - (Math.max(0, speed) / b.max) ** 2); }
  const c = carSpec(v.spec), mps = 0.44704, top = c.mph * mps;
  return (60 * mps) / c.z60 * 1.15 * Math.max(0.05, 1 - (Math.max(0, speed) / top) ** 2);
}

export function Traffic({ state }: { state: GameState }) {
  /** How many of the nearest vehicles carry real headlight spotlights (by device speed). */
  const BEAMS = useMemo(() => quality().beams, []);
  const { world, rapier } = useRapier();
  const mats = useMats();
  const playerVel = useRef<{ x: number; z: number; vx: number; vz: number; at: number }[]>([]);
  const vehicles = useMemo<Vehicle[]>(() => {
    const r = rng(state.worldSeed + 42);
    // What each vehicle looks like depends only on the world, so everyone in a room sees the same ones.
    const looks = rng(state.worldSeed + 4243);
    // Which dealership model each car is, and whether it wears that model's own showroom paint (its own rng, so the
    // other looks stay as they were).
    const models = rng(state.worldSeed + 977);
    // Some of the cars are motorcycles instead (their own rng: everything else stays as it was).
    const motos = rng(state.worldSeed + 5151), MOTO_IDS = ["corsa", "ridge", "vandal", "strada"];
    const list: Vehicle[] = [];
    // (The bikes take the four dealership models in turn, from a seeded start, so every kind is always on the road.)
    let motoN = Math.floor(motos() * MOTO_IDS.length);
    for (let i = 0; i < 64; i++) {
      const roll = looks();
      const mRoll = motos(), mPick = MOTO_IDS[Math.floor(motos() * MOTO_IDS.length)] ?? "corsa", mPaint = motos() < 0.5;
      const kind: Kind = roll < 0.5 ? (mRoll < 0.22 ? "moto" : "car") : roll < 0.72 ? "taxi" : roll < 0.84 ? "bus" : "truck";
      const color = PALETTE[Math.floor(looks() * PALETTE.length)] ?? PALETTE[0] ?? "#b3261e";
      const cargo = looks() < 0.5 ? "#eeeeee" : (PALETTE[Math.floor(looks() * PALETTE.length)] ?? "#eeeeee");
      const road = CAR_SPECS.filter((c) => !c.buggy), model = road[Math.floor(models() * road.length)] ?? road[0]!;
      const mSpec = kind === "moto" ? MOTO_IDS[motoN++ % MOTO_IDS.length] ?? mPick : mPick;
      const spec = kind === "car" ? model.id : kind === "moto" ? mSpec : "metro";
      const paintRoll = models();
      const paint = kind === "car" && paintRoll < 0.45 ? model.color : kind === "moto" && mPaint ? bikeSpec(mSpec).color : color;
      const size = kind === "car" || kind === "taxi" ? trafficCarSize(spec, kind === "taxi") : undefined;
      const len = size ? size[0] : VEHICLE_SIZE[kind][0];
      const outside = Math.max(Math.abs(state.pos.x), Math.abs(state.pos.z)) > WORLD_HALF;
      const axis = outside ? (Math.abs(state.pos.x) > Math.abs(state.pos.z) ? "x" : "z") : i % 2 === 0 ? "x" : "z";
      const cross = axis === "x" ? state.pos.z : state.pos.x;
      // Most traffic runs on the four-lane avenues; the small streets get a little.
      const central = i < AVENUE_VEHICLES || outside;
      const s = outside ? MAIN_ROAD_CENTER : central ? (r() < 0.5 ? MAIN_ROAD_CENTER : -MAIN_ROAD_CENTER) : streetCenter(sideStreet(Math.round((cross - PITCH / 2) / PITCH) + Math.floor(r() * 7) - 3));
      const dir = Math.floor(i / 2) % 2 === 0 ? 1 : -1;
      const slot = central ? Math.floor(i / 4) % 2 : 0;
      // right-hand traffic
      const lane = roadLane(axis, dir, s, slot);
      let t = (axis === "x" ? state.pos.x : state.pos.z) + (r() * 2 - 1) * 260;
      let x = 0, z = 0;
      for (let attempt = 0; attempt < 160; attempt++) {
        if (attempt) t = (axis === "x" ? state.pos.x : state.pos.z) + (r() * 2 - 1) * 320;
        if (s !== MAIN_ROAD_CENTER) t = Math.max(-WORLD_HALF + 14, Math.min(WORLD_HALF - 14, t));
        const crossLane = central && Math.abs(t) > WORLD_HALF ? countryLane(axis, t, lane - MAIN_ROAD_CENTER, state.worldSeed) : lane;
        x = axis === "x" ? t : crossLane; z = axis === "z" ? t : crossLane;
        if (isTrafficRoad(x, z, state.worldSeed) && trafficSpawnClear(x, z, len, list, Math.abs(t) > WORLD_HALF ? COUNTRY_SPAWN_GAP : undefined)) break;
      }
      // Nowhere clear: parked far away for now (it is brought back onto a road straight away).
      if (!isTrafficRoad(x, z, state.worldSeed) || !trafficSpawnClear(x, z, len, list, Math.abs(t) > WORLD_HALF ? COUNTRY_SPAWN_GAP : undefined)) { x = axis === "x" ? 100_000 + i * 30 : lane; z = axis === "z" ? 100_000 + i * 30 : lane; t = axis === "x" ? x : z; }
      const base = TRAFFIC_SPEED;
      list.push({
        id: i, x, z, vx: 0, vz: 0, heldBy: null, crashUntil: 0, brake: false,
        kind,
        spec,
        size,
        central,
        color: paint,
        cargo,
        axis,
        dir,
        lane,
        slot, nextIntersection: intersectionAhead({ axis, dir, lane }, t), turn: null, yielding: false, going: false,
        t,
        speed: base,
      });
    }
    return list;
  }, [state]);
  // Test builds only (VITE_TRAFFIC_AUDIT=1): let an automated check inspect where traffic drives.
  useEffect(() => {
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] !== "1") return;
    (window as unknown as { __traffic?: Vehicle[] }).__traffic = vehicles;
  }, [vehicles]);
  const refs = useRef<(THREE.Group | null)[]>([]);
  // Cars and taxis: the dealership's models (one clone each); their wheels spin and the fronts steer, and their
  // tail lights glow when they brake.
  const carModels = useMemo(() => vehicles.map((v) => v.kind === "car" || v.kind === "taxi" ? trafficCar(v.spec, v.color, v.kind === "taxi").group : null), [vehicles]);
  // Motorcycles: one of the dealership's bikes each, with a rider (vehicles/TrafficMotos.tsx); crashed ones and their
  // riders' way back onto them are in `motoDowns`.
  const motoModels = useMemo(() => vehicles.map((v) => v.kind === "moto" ? motoModel(v.spec, v.color) : null), [vehicles]);
  const motoDowns = useRef(new Map<number, MotoDown>()).current;
  /** A traffic motorcycle goes down (the host's): the bike onto its side, the rider thrown the way it was going. */
  const crashMoto = (i: number, now: number) => {
    const v = vehicles[i];
    if (!v || v.kind !== "moto" || motoDowns.has(i)) return;
    const sp = Math.hypot(v.vx, v.vz), dir: [number, number] = sp > 0.3 ? [v.vx / sp, v.vz / sp] : roadForward(v);
    motoDowns.set(i, { at: now, side: v.id % 2 ? 1 : -1, dir, launch: Math.min(16, sp) * 0.85 });
  };
  useEffect(() => {
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] !== "1") return;
    Object.assign(window as object, { __motoDowns: motoDowns, __crashMoto: (i: number) => crashMoto(i, state.simulationTime) });
  });
  useEffect(() => { state.trafficModels = carModels; return () => { if (state.trafficModels === carModels) state.trafficModels = []; }; }, [state, carModels]);
  const wheelsOf = useMemo(() => carModels.map((g) => {
    const spin: THREE.Object3D[] = [], steer: THREE.Object3D[] = [];
    g?.traverse((o) => { if (o.name === "wheelSpin") spin.push(o); else if (o.name === "wheelSteer" && o.userData["front"]) steer.push(o); });
    return { spin, steer, r: 0.36, roll: 0, yaw: NaN };
  }), [carModels]);
  const glowMats = useRef<(THREE.SpriteMaterial | null)[]>([]);
  /** A vehicle's brake lights (and, on cars, the red glow round them). */
  const setBrake = (i: number, on: boolean, dark: number) => {
    const tail = brakeMats.current[i]; if (tail) tail.emissiveIntensity = on ? 5 : 0.35 + dark * 0.8;
    const glow = glowMats.current[i]; if (glow) glow.opacity = on ? 0.9 : 0;
  };
  /** Each vehicle's full model and its far stand-in (one box), swapped by distance from the character. */
  const detail = useRef<(THREE.Group | null)[]>([]), farBox = useRef<(THREE.Group | null)[]>([]);
  const nearNow = useRef<boolean[]>([]);
  const shownNear = useCallback((i: number) => !!nearNow.current[i] && refs.current[i]?.visible !== false, []);
  // Each vehicle baked into one coloured mesh (shared by every vehicle of the same kind and paint).
  const farMat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25 }), []);
  useEffect(() => {
    const baked = new Map<string, THREE.BufferGeometry | null>(), made: THREE.Mesh[] = [];
    vehicles.forEach((v, i) => {
      const from = detail.current[i], into = farBox.current[i];
      if (!from || !into) return;
      const key = `${v.kind}:${v.spec}:${v.color}:${"cargo" in v ? String(v.cargo) : ""}`;
      if (!baked.has(key)) { const m = mergeColored(from); baked.set(key, m && farShape(m)); }
      const geometry = baked.get(key);
      if (!geometry) return;
      const mesh = new THREE.Mesh(geometry, farMat);
      into.add(mesh); made.push(mesh);
    });
    return () => { made.forEach((m) => m.removeFromParent()); baked.forEach((g) => g?.dispose()); };
  }, [vehicles, farMat]);
  const seenAt = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, clock }, raw) => {
    const p = state.pos, dt = Math.min(raw, 0.1);
    vehicles.forEach((v, i) => {
      const reach = VEHICLE_DETAIL_REACH * quality().detail;
      const near = Math.abs(v.x - p.x) < reach && Math.abs(v.z - p.z) < reach;
      nearNow.current[i] = near;
      const d = detail.current[i], f = farBox.current[i];
      // The full model only while near and in view: out of view it stops (not drawn, no matrix work) until seen.
      const seen = near && inView(camera, clock.elapsedTime, seenAt.set(v.x, 1, v.z), 4);
      if (d) cullSubtree(d, !seen);
      if (f) f.visible = !near;
      // Near cars: wheels roll with the speed along the heading, and the fronts steer by how fast it turns.
      const w = wheelsOf[i], q = refs.current[i]?.children[0]?.quaternion;
      // A pickup's bed can be jumped into and ridden (vehicles/beds.ts).
      if (q && v.kind === "car" && near && bedOf(v.spec) && refs.current[i]?.visible !== false) {
        const sol = state.vehicles.find((o) => o.index === i);
        keepBed(state, `t${i}`, v.spec, v.x, v.z, 2 * Math.atan2(q.y, q.w) + Math.PI / 2, 0, sol?.box ?? null, i, [v.vx, v.vz]);
      }
      if (!w || !q || !w.spin.length) return;
      const yaw = 2 * Math.atan2(q.y, q.w);
      const fwd = v.vx * Math.cos(yaw) - v.vz * Math.sin(yaw);
      const rate = Number.isNaN(w.yaw) || dt <= 0 ? 0 : Math.atan2(Math.sin(yaw - w.yaw), Math.cos(yaw - w.yaw)) / dt;
      w.yaw = yaw;
      if (!seen) return;
      w.roll += fwd * dt / w.r;
      for (const o of w.spin) o.rotation.z = -w.roll;
      const steer = Math.abs(fwd) > 0.5 ? Math.max(-0.6, Math.min(0.6, Math.atan(2.8 * rate / fwd))) : 0;
      for (const o of w.steer) o.rotation.y += (steer - o.rotation.y) * Math.min(1, dt * 8);
    });
  });
  const beams = useRef<(THREE.SpotLight | null)[]>([]);
  const beamMat = useMemo(() => new THREE.MeshBasicMaterial({ map: makeBeam(), color: "#fff0cd", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }), []);
  const beamTargets = useMemo(() => Array.from({ length: BEAMS }, () => new THREE.Object3D()), []);
  const beamTimer = useRef(0);
  const beamIndices = useRef<number[]>([]);
  const contacts = useRef(new Set<number>());
  const bodies = useRef<ReturnType<typeof world.createRigidBody>[]>([]);
  /** Which vehicles are full physics bodies now (near the character); the rest glide kinematically. */
  const solidNear = useRef<boolean[]>([]);
  const colliders = useRef<ReturnType<typeof world.createCollider>[]>([]);
  const brakeMats = useRef<THREE.MeshStandardMaterial[]>([]);
  const crashContacts = useRef(new Set<string>());
  const nextContacts = useRef(new Set<string>());
  const colliderIndices = useRef(new Map<number, number>());
  const steeringScratch = useMemo(() => ({ euler: new THREE.Euler(), quaternion: new THREE.Quaternion() }), []);
  const bikeWait = useRef(new Map<number, { key: string; since: number }>());
  const boxes = useMemo(() => ({ player: new THREE.Box3(), vehicle: new THREE.Box3() }), []);
  // In a room: whether this player ran the traffic last frame, what the host sent, and stops for others' accidents.
  const hostingRef = useRef(true);
  const shared = useMemo(() => new TrafficBuffer(), []);
  const publishTimer = useRef(0);
  const remoteStops = useRef(new Map<number, number>());
  const lastRiders = useRef(new Map<string, { x: number; z: number; at: number; speed: number }>());
  const yawQuat = useMemo(() => new THREE.Quaternion(), []);
  const upAxis = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  useEffect(() => {
    solidNear.current = [];
    vehicles.forEach((v, i) => {
      const [fx, fz] = roadForward(v); v.vx = fx * v.speed; v.vz = fz * v.speed;
      const yaw = roadYaw(v, state.worldSeed);
      const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(v.x, vehicleSize(v)[1] / 2, v.z).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)).setCcdEnabled(true));
      body.userData = "vehicle";
      body.setEnabledTranslations(true, false, true, false); body.setEnabledRotations(false, true, false, false);
      const [length, height, width] = vehicleSize(v);
      const collider = world.createCollider(rapier.ColliderDesc.cuboid(length / 2, height / 2 - 0.12, width / 2).setMass(VEHICLE_MASS[v.kind]).setRestitution(0.12).setFriction(0.7).setCollisionGroups(VEHICLE_COLLISION_GROUPS), body);
      body.setLinvel({ x: v.vx, y: 0, z: v.vz }, true);
      bodies.current.push(body); colliders.current.push(collider);
      colliderIndices.current.set(collider.handle, i);
      const tail = mats.tail.clone(); brakeMats.current.push(tail);
      let glow: THREE.SpriteMaterial | null = null;
      refs.current[i]?.traverse((object) => {
        if (object instanceof THREE.Mesh && object.userData['brakeLight']) object.material = tail;
        else if (object instanceof THREE.Mesh && object.userData['headLight']) object.material = mats.head;
        else if (object instanceof THREE.Sprite && object.userData['brakeGlow']) { glow ??= object.material.clone(); object.material = glow; }
      });
      glowMats.current[i] = glow;
    });
    return () => {
      bodies.current.forEach((body) => { try { if (body.isValid()) world.removeRigidBody(body); } catch { /* Physics owner may already have disposed its world. */ } });
      brakeMats.current.forEach((mat) => mat.dispose());
      glowMats.current.forEach((mat) => mat?.dispose()); glowMats.current = [];
      bodies.current = []; colliders.current = []; brakeMats.current = [];
      colliderIndices.current.clear();
    };
  }, [world, rapier, vehicles, mats]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    // (Test builds can slow the scripted moves down to look at them: window.__timeScale.)
    state.simulationTime += import.meta.env["VITE_TRAFFIC_AUDIT"] === "1" ? raw * ((window as unknown as { __timeScale?: number }).__timeScale ?? 1) : raw;
    const now = state.simulationTime;
    const d = state.darkness;
    mats.head.emissiveIntensity = 1.2 + d * 2;
    trafficHeadGlow().opacity = headGlowOpacity(true, d);
    beamMat.opacity = d * 0.4;
    mats.tail.emissiveIntensity = 0.4 + d * 2;
    taxiSignMaterial().emissiveIntensity = 0.1 + d * 1.2;
    const span = 700;
    const p = state.pos;
    // Everyone at or coming up to an intersection, for the right-of-way rules.
    const crossers: CrossingAgent[] = vehicles.map((v) => ({
      id: v.id, x: v.x, z: v.z, axis: v.axis, dir: v.dir, road: roadCenterOf(v), t: v.axis === "x" ? v.x : v.z,
      length: vehicleSize(v)[0], speed: Math.hypot(v.vx, v.vz), move: v.turn ? v.turn.side : "straight", waiting: v.yielding, going: v.going,
    }));
    // Everyone on foot standing or walking on a zebra crossing right now.
    const crossing: [number, number][] = [];
    if (!state.scooter.riding && !state.accident && !state.interior && onCrosswalk(p.x, p.z)) crossing.push([p.x, p.z]);
    for (const o of state.others) if (onCrosswalk(o.x, o.z)) crossing.push([o.x, o.z]);
    for (const n of state.npcs) if (!n.down && onCrosswalk(n.x, n.z)) crossing.push([n.x, n.z]);
    boxes.player.min.set(p.x - 0.35, p.y, p.z - 0.35);
    boxes.player.max.set(p.x + 0.35, p.y + 1.95, p.z + 0.35);
    // A bike shoving a car moves it slowly; Traffic only ever receives pushes for cars and taxis.
    for (const [i, [px, pz]] of state.vehiclePushes) {
      const body = bodies.current[i];
      if (!body) continue;
      const at = body.translation();
      body.setTranslation({ x: at.x + px * dt, y: at.y, z: at.z + pz * dt }, true);
    }
    state.vehiclePushes.clear();
    // Players' cars crashing into traffic: each vehicle hit gets its share of the crash (by the two masses and the
    // angle, worked out by the car) and stops driving a while.
    for (const im of state.vehicleImpulses) {
      const body = bodies.current[im.index], v = vehicles[im.index];
      if (!body || !v) continue;
      const lv = body.linvel(), av = body.angvel();
      body.setLinvel({ x: lv.x + im.vx, y: lv.y, z: lv.z + im.vz }, true);
      body.setAngvel({ x: av.x, y: av.y + im.spin, z: av.z }, true);
      v.crashUntil = Math.max(v.crashUntil, now + CRASH_STOP_SECONDS);
      if (Math.hypot(im.vx, im.vz) > 0.8) crashMoto(im.index, now);
    }
    state.vehicleImpulses.length = 0;
    const solids = state.vehicles;
    solids.length = 0;
    const preSpeed = vehicles.map((v) => Math.hypot(v.vx, v.vz));
    vehicles.forEach((v, i) => {
      const body = bodies.current[i];
      if (!body) return;
      const position = body.translation(); const velocity = body.linvel();
      v.x = position.x; v.z = position.z; v.vx = velocity.x; v.vz = velocity.z;
      // (Past the city's edge: held on the road's surface, whatever the land under it does.)
      if (Math.max(Math.abs(v.x), Math.abs(v.z)) > WORLD_HALF - 2) {
        const y = roadY(v.x, v.z) + vehicleSize(v)[1] / 2;
        if (Math.abs(position.y - y) > 0.01 || Math.abs(velocity.y) > 0.01) { body.setTranslation({ x: v.x, y, z: v.z }, true); body.setLinvel({ x: velocity.x, y: 0, z: velocity.z }, true); }
      }
      const q = body.rotation();
      const yaw = steeringScratch.euler.setFromQuaternion(steeringScratch.quaternion.set(q.x, q.y, q.z, q.w), "YXZ").y;
      solids.push({ index: i, kind: v.kind, box: vehicleFootprint(v.x, v.z, yaw, v.kind, v.size), speed: Math.hypot(v.vx, v.vz), vx: v.vx, vz: v.vz });
    });
    const nextCrashContacts = nextContacts.current;
    nextCrashContacts.clear();
    colliders.current.forEach((collider, i) => {
      world.contactPairsWith(collider, (other) => {
        const j = colliderIndices.current.get(other.handle);
        if (j === undefined || j <= i) return;
        const key = `${i}:${j}`; nextCrashContacts.add(key);
        if (crashContacts.current.has(key)) return;
        const a = vehicles[i]; const b = vehicles[j];
        if (!a || !b) return;
        // Rapier resolves the momentum with collider masses; do not overwrite it.
        a.crashUntil = now + CRASH_STOP_SECONDS; b.crashUntil = now + CRASH_STOP_SECONDS;
        // (A motorcycle in a real knock goes down.)
        if (Math.max(preSpeed[i] ?? 0, preSpeed[j] ?? 0) > 3) { crashMoto(i, now); crashMoto(j, now); }
      });
    });
    nextContacts.current = crashContacts.current;
    crashContacts.current = nextCrashContacts;
    beamTimer.current -= dt;
    if (beamTimer.current <= 0) {
      beamTimer.current = 0.5;
      beamIndices.current = vehicles.map((v, i) => ({ i, d: Math.hypot(v.x - p.x, v.z - p.z) })).sort((a, b) => a.d - b.d).slice(0, BEAMS).map((v) => v.i);
    }
    beamIndices.current.forEach((index, slot) => {
      const v = vehicles[index], body = bodies.current[index], light = beams.current[slot], target = beamTargets[slot];
      if (!v || !body || !light || !target) return;
      const q = body.rotation(); const yaw = steeringScratch.euler.setFromQuaternion(steeringScratch.quaternion.set(q.x, q.y, q.z, q.w), "YXZ").y;
      const dx = Math.cos(yaw), dz = -Math.sin(yaw), reach = vehicleSize(v)[0] / 2 + 0.1;
      light.position.set(v.x + dx * reach, (v.kind === "car" || v.kind === "taxi" ? 0.78 : 0.95) + roadY(v.x, v.z), v.z + dz * reach);
      target.position.set(v.x + dx * (reach + 30), roadY(v.x + dx * (reach + 30), v.z + dz * (reach + 30)), v.z + dz * (reach + 30)); target.updateMatrixWorld();
      light.intensity = 10 + d * 70;
      light.visible = d > 0.03;
    });
    // ---------- in a room, run by someone else: draw their traffic, and be hit by it ----------
    const link = state.trafficLink, hosting = !link || link.isHost();
    if (hosting !== hostingRef.current) {
      hostingRef.current = hosting;
      vehicles.forEach((v, i) => {
        const body = bodies.current[i];
        if (!body) return;
        body.setBodyType(hosting ? rapier.RigidBodyType.Dynamic : rapier.RigidBodyType.KinematicPositionBased, true);
        if (hosting) {
          // Taking over: carry on from where everyone last saw each vehicle, in its lane.
          v.turn = null; v.t = v.axis === "x" ? v.x : v.z; v.nextIntersection = intersectionAhead(v, v.t); v.crashUntil = 0;
          body.setLinvel({ x: v.vx, y: 0, z: v.vz }, true);
        }
      });
    }
    // Running the traffic: only vehicles near the character are full physics bodies (they can crash, be pushed,
    // bump things); further away they glide along their road at the speed the driving sets (kinematic), which
    // costs the physics engine almost nothing. They become solid again as they come near.
    if (hosting) vehicles.forEach((v, i) => {
      const body = bodies.current[i];
      if (!body) return;
      const near = Math.abs(v.x - p.x) < SOLID_VEHICLE_REACH && Math.abs(v.z - p.z) < SOLID_VEHICLE_REACH;
      if (near === solidNear.current[i]) return;
      solidNear.current[i] = near;
      const lin = body.linvel(), ang = body.angvel();
      body.setBodyType(near ? rapier.RigidBodyType.Dynamic : rapier.RigidBodyType.KinematicVelocityBased, true);
      body.setLinvel(lin, true); body.setAngvel(ang, true);
    });
    else solidNear.current = [];
    if (!hosting && link) {
      const got = link.latest();
      if (got) shared.push(got.snapshot, got.at);
      state.vehiclePushes.clear();
      const nowMs = Date.now();
      solids.length = 0;
      vehicles.forEach((v, i) => {
        const body = bodies.current[i], g = refs.current[i];
        const pose = shared.sample(v.id, nowMs);
        if (!body || !pose) { if (g) g.visible = false; return; }
        if (g) g.visible = true;
        const px = v.x, pz = v.z;
        v.x = pose.x; v.z = pose.z; v.vx = pose.vx; v.vz = pose.vz; v.brake = (pose.flags & 1) === 1;
        v.axis = pose.flags & 2 ? "z" : "x"; v.dir = pose.flags & 4 ? -1 : 1; v.central = (pose.flags & 8) === 8; v.lane = pose.lane; v.slot = pose.slot;
        v.t = v.axis === "x" ? v.x : v.z;
        // (A motorcycle the host says has gone down: its fall and its rider's way back played here too.)
        if (v.kind === "moto") {
          if (pose.flags & 16) {
            if (!motoDowns.has(i)) { const sp = Math.hypot(v.vx, v.vz); motoDowns.set(i, { at: now, side: v.id % 2 ? 1 : -1, dir: sp > 0.3 ? [v.vx / sp, v.vz / sp] : roadForward(v), launch: Math.min(16, sp) * 0.85 }); }
          } else motoDowns.delete(i);
        }
        yawQuat.setFromAxisAngle(upAxis, pose.yaw);
        body.setTranslation({ x: v.x, y: vehicleSize(v)[1] / 2 + roadY(v.x, v.z), z: v.z }, true); body.setRotation(yawQuat, true);
        const speed = Math.hypot(v.vx, v.vz);
        solids.push({ index: i, kind: v.kind, box: vehicleFootprint(v.x, v.z, pose.yaw, v.kind, v.size), speed, vx: v.vx, vz: v.vz });
        if (g) { g.position.set(v.x, roadY(v.x, v.z), v.z); const child = g.children[0]; if (child) { child.quaternion.copy(yawQuat); onSlope(child.quaternion, v.x, v.z, vehicleSize(v)[0]); } }
        setBrake(i, v.brake, d);
        // The same accident as with this player's own traffic: swept over this frame's movement.
        const [length, height, width] = vehicleSize(v);
        const jump = Math.hypot(v.x - px, v.z - pz) > 15;
        const x0 = Math.min(v.x, jump ? v.x : px), x1 = Math.max(v.x, jump ? v.x : px), z0 = Math.min(v.z, jump ? v.z : pz), z1 = Math.max(v.z, jump ? v.z : pz);
        const along = length / 2, across = width / 2;
        // (From the road's own height: out on a country road it's well above 0, where the box used to sit — no hits.)
        const ry = roadY(v.x, v.z);
        if (v.axis === "x") { boxes.vehicle.min.set(x0 - along, ry, z0 - across); boxes.vehicle.max.set(x1 + along, ry + height, z1 + across); }
        else { boxes.vehicle.min.set(x0 - across, ry, z0 - along); boxes.vehicle.max.set(x1 + across, ry + height, z1 + along); }
        const ridingContact = state.scooter.riding && Math.hypot(v.x - state.scooter.pos.x, v.z - state.scooter.pos.z) < length / 2 + 0.85;
        if (!state.accident && state.bedOver !== `t${i}` && vehicleContactHurts(speed) && (boxes.player.intersectsBox(boxes.vehicle) || ridingContact && Math.abs((v.axis === "x" ? state.scooter.pos.z - v.z : state.scooter.pos.x - v.x)) < width / 2 + 0.3)) {
          if (!contacts.current.has(i)) {
            const direction = speed > 0.1 ? [v.vx / speed, v.vz / speed] as [number, number] : roadForward(v);
            if (knockDown(state, i, v, [v.x, v.z], direction, THROW_DISTANCE * 1.75, Math.floor(Math.random() * 1e8))) {
              const reach = length / 2 + 0.65;
              moveToBumper(state, v.x + direction[0] * reach, v.z + direction[1] * reach);
              link.sendHit(i);
            }
          }
          contacts.current.add(i);
        } else contacts.current.delete(i);
      });
      return;
    }
    // ---------- running the traffic (alone, or for the whole room) ----------
    // Everyone it is driven around: this player and, in a room, the others.
    const players: { x: number; z: number }[] = [{ x: p.x, z: p.z }, ...state.others.map((o) => ({ x: o.x, z: o.z }))];
    // How fast each player is going (eased), so traffic can be brought in ahead of someone outrunning it.
    const pv = playerVel.current;
    players.forEach((q, k) => {
      const o = pv[k], dtp = o ? now - o.at : 0;
      if (!o || dtp > 2 || Math.hypot(q.x - o.x, q.z - o.z) > 60) { pv[k] = { x: q.x, z: q.z, vx: 0, vz: 0, at: now }; return; }
      if (dtp < 0.05) return;
      const e = Math.min(1, dtp * 1.5);
      o.vx += ((q.x - o.x) / dtp - o.vx) * e; o.vz += ((q.z - o.z) / dtp - o.vz) * e; o.x = q.x; o.z = q.z; o.at = now;
    });
    pv.length = players.length;
    if (link) for (const id of link.takeHits()) remoteStops.current.set(id, now + ACCIDENT_STOP_SECONDS);
    // Other players riding: traffic follows them like any slow vehicle (their speed worked out as they go).
    const riders: { x: number; z: number; speed: number }[] = [];
    for (const o of state.others) {
      if (o.r < 0.5 || !o.id) continue;
      const last = lastRiders.current.get(o.id);
      const speed = last && now > last.at ? Math.min(20, Math.hypot(o.x - last.x, o.z - last.z) / (now - last.at)) : 0;
      const smoothed = last ? last.speed + (speed - last.speed) * 0.2 : 0;
      lastRiders.current.set(o.id, { x: o.x, z: o.z, at: now, speed: smoothed });
      riders.push({ x: o.x, z: o.z, speed: smoothed });
    }
    // Bikes standing or lying about (this player's when not ridden, and everyone else's): obstacles in the road.
    const parked: { key: string; x: number; z: number; fallen: boolean; occupied: boolean; cx?: number; cz?: number; across?: number }[] = [];
    const nearSomeone = (x: number, z: number) => players.some((q) => Math.hypot(q.x - x, q.z - z) < 2.5);
    for (const b of solidBikes(state)) parked.push({ key: b.id, x: b.box.x, z: b.box.z, fallen: b.fallen ?? true, occupied: nearSomeone(b.box.x, b.box.z) });
    // Cars: parked ones are in the way; one being driven is followed like a slow vehicle.
    for (const c of state.carSpots) {
      if (Math.abs(c.speed) > 0.5) riders.push({ x: c.x, z: c.z, speed: Math.abs(c.speed) });
      else parked.push({ key: c.key, x: c.x, z: c.z, fallen: false, occupied: nearSomeone(c.x, c.z), ...(c.across !== undefined ? { cx: c.cx, cz: c.cz, across: c.across } : {}) });
    }
    vehicles.forEach((v, i) => {
      const body = bodies.current[i];
      if (!body) return;
      const previous = v.t, prevAxis = v.axis, prevX = v.x, prevZ = v.z;
      // A motorcycle that's gone down stays where it lies until its rider is back on it.
      const md = motoDowns.get(i);
      if (md) { if (md.done || now - md.at > 45) motoDowns.delete(i); else v.crashUntil = Math.max(v.crashUntil, now + 0.3); }
      v.t = v.axis === "x" ? v.x : v.z;
      const activeIncident = state.incidents.some((incident) => incident.vehicleId === v.id && incident.stoodUpAt === null);
      // Local traffic pool recycles outside visibility, not at a world boundary.
      // A street vehicle somehow past the city's edge is off the road: put it back on a street at once.
      // (Likewise one whose middle has ended up on a sidewalk in the city — pushed there in a crash, say.)
      const outside = Math.max(Math.abs(v.x), Math.abs(v.z)) > WORLD_HALF + 8;
      // (Off its road: a street vehicle past the city's edge, or anyone knocked off the road — a country-road one
      // more than 2 m off its edge onto the grass.)
      // In the city this counts every vehicle, turning or not, main-road ones too (every turn's curve lies on the
      // road): a taxi pushed onto the sidewalk on a main road used to stay parked there for good — main-road traffic
      // was only checked past the city's edge, and turning traffic not at all.
      const offRoad = outside ? !exitRoad(v) || !v.turn && !isWildernessRoad(v.x, v.z, state.worldSeed, MAIN_ROAD_WIDTH / 2 + 2) : !isTrafficRoad(v.x, v.z, state.worldSeed);
      if ((players.every((q) => Math.hypot(v.x - q.x, v.z - q.z) > 340) || offRoad) && v.crashUntil < now && !activeIncident) {
        // Work out the new road first and only move the vehicle onto it once a clear spot is found,
        // so a vehicle that stays put keeps its own road, lane and flags. In a room, the vehicles are shared
        // out among the players, so there is traffic around each of them.
        const p = players[i % players.length] ?? state.pos;
        const outside = Math.max(Math.abs(p.x), Math.abs(p.z)) > WORLD_HALF;
        const axis = outside ? (Math.abs(p.x) > Math.abs(p.z) ? "x" : "z") : v.axis;
        const cross = axis === "x" ? p.z : p.x;
        const avenue = i < AVENUE_VEHICLES || outside;
        const center = outside ? MAIN_ROAD_CENTER : avenue ? (i % 2 ? MAIN_ROAD_CENTER : -MAIN_ROAD_CENTER) : streetCenter(sideStreet(Math.round((cross - PITCH / 2) / PITCH) + (i % 5) - 2));
        // A vehicle placed on an avenue drives as avenue traffic (two lanes each way).
        const central = isAvenue(center);
        const slot = central ? v.slot : 0;
        const laneBase = roadLane(axis, v.dir, center, slot);
        const random = rng(state.worldSeed ^ i * 71 ^ Math.floor(now));
        // Out on a country road, someone driving faster than the traffic in their direction would never see any of
        // it (it all starts behind them and falls back): about half of it is brought in ahead of them instead, going
        // the same way, for them to catch up with.
        const pvel = pv[i % players.length], along = pvel ? (axis === "x" ? pvel.vx : pvel.vz) : 0;
        const ahead = outside && along * v.dir > 12 && random() < 0.55;
        for (let attempt = 0; attempt < 100; attempt++) {
          let t = (axis === "x" ? p.x : p.z) + (ahead ? v.dir * (200 + random() * 120) : -v.dir * (250 + random() * 70));
          if (Math.abs(center - MAIN_ROAD_CENTER) > 0.1) t = Math.max(-WORLD_HALF + 14, Math.min(WORLD_HALF - 14, t));
          const lane = central && Math.abs(t) > WORLD_HALF ? countryLane(axis, t, laneBase - MAIN_ROAD_CENTER, state.worldSeed) : laneBase;
          const x = axis === "x" ? t : lane, z = axis === "z" ? t : lane;
          if (!isTrafficRoad(x, z, state.worldSeed) || !trafficSpawnClear(x, z, vehicleSize(v)[0], vehicles.filter((other) => other !== v), Math.abs(t) > WORLD_HALF ? COUNTRY_SPAWN_GAP : undefined)) continue;
          v.axis = axis; v.central = central; v.slot = slot;
          v.t = t; v.x = x; v.z = z; v.lane = laneBase; v.turn = null; v.nextIntersection = intersectionAhead(v, t);
          const angle = roadYaw(v, state.worldSeed);
          body.setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle), true);
          body.setTranslation({ x, y: vehicleSize(v)[1] / 2 + roadY(x, z), z }, true); break;
        }
      }
      if (!v.turn && !activeIncident && now > v.crashUntil) {
        const distance = (v.nextIntersection - v.t) * v.dir;
        // Decide early enough to give way properly before the intersection.
        if (distance < 32 && distance > -2 && mayTurnAt(v.nextIntersection, v.lane)) {
          const random = rng(state.worldSeed ^ v.id * 827 ^ Math.round(v.nextIntersection) ^ (v.axis === "x" ? 33 : 71));
          // (A street that ends here — the Go Karts Club took it — is a dead end like the city's edge.)
          const roadC = v.lane - (v.axis === "x" ? v.dir : -v.dir) * (roadLaneOffsets(v.central)[v.slot] ?? ROAD_LANE_WIDTH / 2);
          const ends = !roadGoesOn(v.axis, v.dir, v.nextIntersection, roadC);
          const edge = Math.abs(v.nextIntersection) >= WORLD_HALF - 1 || ends;
          const exit = exitRoad(v) && !ends;
          if ((!exit && edge) || random() < 0.34) {
            // Only turns the vehicle's lane allows; at the city's edge, a street ends, so turn back inward
            // along the ring road (a street's single lane may turn either way).
            const roadCenter = v.lane - (v.axis === "x" ? v.dir : -v.dir) * (roadLaneOffsets(v.central)[v.slot] ?? ROAD_LANE_WIDTH / 2);
            // Never a left turn at traffic lights.
            const signalled = isSignalled(...(v.axis === "x" ? [v.nextIntersection, roadCenter] : [roadCenter, v.nextIntersection]) as [number, number]);
            const nextAxis = v.axis === "x" ? "z" : "x";
            const options = allowedTurns(v.central, v.slot).filter((side) => !turnLeavesCity(v, roadCenter, v.nextIntersection, side) && !(signalled && side === "left") && roadGoesOn(nextAxis, turnDir(v, side), roadCenter, v.nextIntersection));
            const openSides = (["left", "right"] as const).filter((side) => roadGoesOn(nextAxis, turnDir(v, side), roadCenter, v.nextIntersection));
            const pick = random();
            const side: TurnSide = ends
              ? (options[Math.floor(pick * options.length)] ?? openSides[0] ?? "right")
              : edge && !exit
              ? (v.central ? options[0] ?? "right" : turnDir(v, "right") === (v.lane > 0 ? -1 : 1) ? "right" : "left")
              : options[Math.floor(pick * options.length)] ?? "right";
            if (options.includes(side) || (edge && !exit)) v.turn = makeTrafficTurn(v, v.nextIntersection, side, v.kind, vehicleSize(v)[0]);
            else v.nextIntersection = nextStreet(v.nextIntersection, v.dir);
          } else v.nextIntersection = nextStreet(v.nextIntersection, v.dir);
        } else if (distance <= -2) v.nextIntersection = intersectionAhead(v, v.t);
      }
      const g = refs.current[i];
      if (!g) return;
      g.position.set(v.x, roadY(v.x, v.z), v.z);
      const yaw = v.axis === "x" ? (v.dir === 1 ? 0 : Math.PI) : v.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
      const child = g.children[0]; if (child) { child.quaternion.copy(body.rotation()); onSlope(child.quaternion, v.x, v.z, vehicleSize(v)[0]); }
      const [length, height, width] = vehicleSize(v);
      // Sweep the moving box across this frame's driving only: a vehicle that was recycled (moved hundreds of
      // metres) or finished a turn (its `t` switched axis) jumped, so it isn't swept — the old sweep made a box
      // from its old spot to its new one, knocking down a player anywhere along it and then moving them there.
      const jumped = prevAxis !== v.axis || Math.hypot(v.x - prevX, v.z - prevZ) > 6 || Math.abs(v.t - previous) > span / 2;
      const start = jumped ? v.t : previous;
      const lo = Math.min(start, v.t) - length / 2;
      const hi = Math.max(start, v.t) + length / 2;
      // (Standing on the road's own height — a country road is metres above 0, where the box used to be, so nothing
      // out there was ever hit.)
      const ry = roadY(v.x, v.z);
      if (v.axis === "x") {
        boxes.vehicle.min.set(lo, ry, v.z - width / 2);
        boxes.vehicle.max.set(hi, ry + height, v.z + width / 2);
      } else {
        boxes.vehicle.min.set(v.x - width / 2, ry, lo);
        boxes.vehicle.max.set(v.x + width / 2, ry + height, hi);
      }
      // NPCs hit faster than 10 mph are knocked down (the vehicle stops a moment); slower, they are just pushed.
      if (vehicleContactHurts(Math.hypot(v.vx, v.vz))) for (const n of state.npcs) {
        if (n.down || n.hit || n.x < boxes.vehicle.min.x - 0.35 || n.x > boxes.vehicle.max.x + 0.35 || n.z < boxes.vehicle.min.z - 0.35 || n.z > boxes.vehicle.max.z + 0.35) continue;
        n.hit = { direction: roadForward(v) };
        v.crashUntil = Math.max(v.crashUntil, now + 2.5);
        crashMoto(i, now);
      }
      const ridingContact = state.scooter.riding && Math.hypot(v.x - state.scooter.pos.x, v.z - state.scooter.pos.z) < length / 2 + 0.85;
      // Only a vehicle going faster than 10 mph causes an accident; slower contact just pushes (Player/Scooter).
      if (!state.accident && state.bedOver !== `t${i}` && vehicleContactHurts(Math.hypot(v.vx, v.vz)) && (boxes.player.intersectsBox(boxes.vehicle) || ridingContact && Math.abs((v.axis === "x" ? state.scooter.pos.z - v.z : state.scooter.pos.x - v.x)) < width / 2 + 0.3)) {
        if (!contacts.current.has(i)) {
          const direction = roadForward(v);
          const success = knockDown(state, i, v, [v.x, v.z], direction, THROW_DISTANCE * 1.75, Math.floor(Math.random() * 1e8));
          if (success) {
            crashMoto(i, now);
            // Move the contact to the bumper so the falling body cannot start inside the vehicle.
            const reach = length / 2 + 0.65;
            moveToBumper(state, v.x + direction[0] * reach, v.z + direction[1] * reach);
            body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            v.vx = 0; v.vz = 0;
            const incident = state.incidents[state.incidents.length - 1];
            if (incident) holdAccidentQueue(vehicles, v, incident);
          }
        }
        contacts.current.add(i);
      } else contacts.current.delete(i);

      // The nearest bike standing or lying in this vehicle's lane ahead (this player's own, unridden, or anyone
      // else's), and how long the vehicle has been held up by it.
      const bike = state.scooter;
      const vehicleCross = v.axis === "x" ? v.z : v.x;
      const ownBike = bike.id !== null && !bike.riding ? [{ key: "own", x: bike.pos.x, z: bike.pos.z, fallen: bike.fallen, occupied: bike.action !== null || (bike.fallen && (state.accident !== null || Math.hypot(state.pos.x - bike.pos.x, state.pos.z - bike.pos.z) < 2.5)) }] : [];
      const waiting = bikeWait.current.get(i);
      let obstacle: (typeof parked)[number] | null = null, bikeAhead = Infinity;
      for (const c of [...ownBike, ...parked]) {
        const ahead = forwardDistance(v, [v.x, v.z], [c.x, c.z]);
        const inLane = Math.abs((v.axis === "x" ? c.z : c.x) - vehicleCross) < width / 2 + 0.65;
        if ((inLane || waiting?.key === c.key) && ahead > -length / 2 - 2 && ahead < brakingGap(Math.hypot(v.vx, v.vz)) + 30 && ahead < bikeAhead) { obstacle = c; bikeAhead = ahead; }
      }
      const bikeObstacle = obstacle !== null;
      if (obstacle && waiting?.key !== obstacle.key) bikeWait.current.set(i, { key: obstacle.key, since: now });
      if (!obstacle) bikeWait.current.delete(i);
      const bikeCross = obstacle ? (v.axis === "x" ? obstacle.z : obstacle.x) : 0;
      const bikeInLane = !!obstacle && Math.abs(bikeCross - vehicleCross) < width / 2 + 0.65;
      const ownAhead = forwardDistance(v, [v.x, v.z], [bike.pos.x, bike.pos.z]);
      const ownInLane = Math.abs((v.axis === "x" ? bike.pos.z : bike.pos.x) - vehicleCross) < width / 2 + 0.65;
      const bikeOccupied = bike.riding || bike.action !== null;
      // (The avenues are 55 mph, the country roads past the city 70; every other street 30.)
      v.speed = v.central ? (Math.abs(v.t) > WORLD_HALF + 10 ? COUNTRY_ROAD_SPEED : MAIN_ROAD_SPEED) : TRAFFIC_SPEED;
      let targetSpeed = trafficTargetSpeed(v, vehicles, state.incidents, now);
      // Test builds: why a vehicle is held (the first rule that brought it to a stop).
      let why = targetSpeed < 0.1 ? "follow" : "";
      // A street ends at the city's edge: never drive on into the woods, even when a turn could not start yet.
      if (!exitRoad(v) && !v.turn && Math.abs(v.nextIntersection) >= WORLD_HALF - 1 && (v.nextIntersection - v.t) * v.dir < 12) targetSpeed = 0;
      let targetLane = v.central && Math.abs(v.t) > WORLD_HALF
        ? countryLane(v.axis, v.t, v.lane - MAIN_ROAD_CENTER, state.worldSeed)
        : v.lane;
      // Traffic always keeps to the right-hand half of its road: every lane it steers for, including to pass
      // something, stays between the centre line and the kerb on its side.
      const keepRight = rightHalf(v, targetLane, width);
      const wait = bikeWait.current.get(i)?.since;
      if (bikeObstacle && obstacle && wait !== undefined) {
        // A bike or car standing in the lane (fallen, parked, left there): traffic never swerves round it — it
        // brakes to a stop a few metres short of it (not wherever it was first seen) and waits until it's gone.
        const gap = bikeAhead - length / 2 - 3;
        targetSpeed = Math.min(targetSpeed, gap < 0.5 ? 0 : Math.sqrt(2 * 4 * gap));
      }
      // A ridden/occupied bike is part of traffic: follow it like a leader, never bypass it.
      const riderInLane = Math.abs((v.axis === "x" ? state.pos.z : state.pos.x) - vehicleCross) < width / 2 + 0.9;
      if (bikeOccupied && (ownInLane || riderInLane) && ownAhead > -length / 2) {
        const bikeAhead = ownAhead;
        const [rfx, rfz] = roadForward(v);
        const bikeSpeed = bike.riding ? Math.max(0, Math.sin(bike.yaw) * rfx * bike.speed + Math.cos(bike.yaw) * rfz * bike.speed) : 0;
        const gap = bikeAhead - length / 2 - 1;
        if (gap < brakingGap(Math.hypot(v.vx, v.vz)) + 4) targetSpeed = Math.min(targetSpeed, gap < 2.5 ? 0 : bikeSpeed + Math.max(0, gap - 2.5) * 0.5);
      }
      // Other players riding in the lane ahead: followed like a slow vehicle, never driven into.
      for (const rider of riders) {
        const ahead = forwardDistance(v, [v.x, v.z], [rider.x, rider.z]);
        if (Math.abs((v.axis === "x" ? rider.z : rider.x) - vehicleCross) >= width / 2 + 0.9 || ahead <= -length / 2) continue;
        const gap = ahead - length / 2 - 1;
        if (gap < brakingGap(Math.hypot(v.vx, v.vz)) + 4) targetSpeed = Math.min(targetSpeed, gap < 2.5 ? 0 : rider.speed + Math.max(0, gap - 2.5) * 0.5);
      }
      // Someone else in the room was knocked down by this vehicle: it stops a while, as for this player.
      const remoteStop = remoteStops.current.get(i);
      const stoppedForOther = remoteStop !== undefined && now < remoteStop;
      if (remoteStop !== undefined && !stoppedForOther) remoteStops.current.delete(i);
      if (stoppedForOther) targetSpeed = 0;
      const incident = state.incidents.find((item) => item.vehicleId === i && !item.passed && !item.scooterCrash);
      if (incident) {
        if (now - incident.startedAt < (incident.scooterCrash ? 15 : ACCIDENT_STOP_SECONDS)) targetSpeed = 0;
        else {
          // (Never driven round: it waits while the person is still in its way, then carries on in its lane.)
          const bodyAhead = forwardDistance(v, [v.x, v.z], [state.pos.x, state.pos.z]);
          const crossBody = v.axis === "x" ? state.pos.z : state.pos.x;
          const inWay = bodyAhead > -length / 2 - 1 && bodyAhead < length / 2 + 12 && Math.abs(vehicleCross - crossBody) < width / 2 + 1.2;
          if (inWay) targetSpeed = 0; else incident.passed = true;
        }
      }
      // Traffic lights: stop at the line on yellow and red (unless already on the crossing).
      if (!v.turn || v.turn.progress < 0.02) {
        const toLine = signalStopDistance(v.axis, v.dir, v.t, roadCenterOf(v), length, state.elapsed);
        // (Too close to stop with the brakes it has — the light changed right in front of it — it carries on through.)
        const sp = Math.hypot(v.vx, v.vz), committed = toLine !== null && sp > 3 && toLine < sp * sp / (2 * CAR_BRAKE * 0.8) - 1;
        if (toLine !== null && !committed) targetSpeed = Math.min(targetSpeed, toLine < 1 ? 0 : Math.sqrt(2 * 5 * (toLine - 1)));
      }
      // Right of way: wait short of the intersection for whoever this vehicle must give way to.
      const crosser = crossers[i];
      const giveWay = crosser && (!v.turn || v.turn.progress < 0.02) && v.axis === crosser.axis ? crossingStopDistance({ ...crosser, t: v.axis === "x" ? v.x : v.z }, crossers) : null;
      v.yielding = giveWay !== null && giveWay < 6;
      // At the corner with nothing to give way to (and no red light): this one is going.
      v.going = false;
      if (crosser && giveWay === null && (!v.turn || v.turn.progress < 0.02)) {
        const entry = crossingOf({ ...crosser, t: v.axis === "x" ? v.x : v.z }).toEntry;
        v.going = entry > -0.3 && entry < 6 && signalStopDistance(v.axis, v.dir, v.t, roadCenterOf(v), length, state.elapsed) === null;
      }
      // Brake gently and early so the stop is always made short of the corner.
      if (!why && targetSpeed < 0.1) why = "early";
      if (giveWay !== null) targetSpeed = Math.min(targetSpeed, giveWay < 1.5 ? 0 : Math.sqrt(2 * 2.5 * (giveWay - 1.5)));
      if (!why && targetSpeed < 0.1) why = "giveway";
      // People on a zebra crossing ahead: always stop for them (anyone else on the road is not looked out for).
      for (const person of crossing) {
        const ahead = forwardDistance(v, [v.x, v.z], person);
        const lateral = Math.abs((v.axis === "x" ? person[1] : person[0]) - vehicleCross);
        const front = [v.x + roadForward(v)[0] * length / 2, v.z + roadForward(v)[1] * length / 2] as const;
        const near = v.turn ? Math.hypot(person[0] - front[0], person[1] - front[1]) < 8 && ((person[0] - v.x) * v.vx + (person[1] - v.z) * v.vz) > 0 : false;
        if ((ahead > 0 && ahead < length / 2 + 20 && lateral < width / 2 + 1.6) || near) {
          const gap = near ? 0 : ahead - length / 2 - 2.2;
          targetSpeed = Math.min(targetSpeed, gap < 0.5 ? 0 : Math.sqrt(2 * 4 * gap));
        }
      }
      targetLane = keepRight(targetLane);
      const [fx, fz] = roadForward(v);
      if (!why && targetSpeed < 0.1) why = "people";
      if (v.turn) targetSpeed = Math.min(targetSpeed, TRAFFIC_CORNER_SPEED);
      if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (v as Vehicle & { why?: string }).why = why;
      const currentSpeed = v.turn ? Math.hypot(v.vx, v.vz) : v.vx * fx + v.vz * fz;
      v.brake = targetSpeed < currentSpeed - 0.25 || targetSpeed < 0.1 || now < v.crashUntil;
      setBrake(i, v.brake, d);
      if ((incident && now - incident.startedAt < (incident.scooterCrash ? 15 : ACCIDENT_STOP_SECONDS)) || stoppedForOther) {
        // (Stopping: never harder than a player's car brakes.)
        const lv = body.linvel(), sp = Math.hypot(lv.x, lv.z), k = sp > 1e-3 ? Math.max(0, sp - CAR_BRAKE * dt) / sp : 0;
        body.setLinvel({ x: lv.x * k, y: 0, z: lv.z * k }, true);
        body.setAngvel({ x: 0, y: k > 0 ? body.angvel().y * k : 0, z: 0 }, true);
      } else if (now < v.crashUntil) {
        // Let the crash impulse settle before applying the stopped-vehicle brake.
        const age = CRASH_STOP_SECONDS - (v.crashUntil - now);
        if (age > 0.35) { const decay = Math.exp(-7 * dt); body.setLinvel({ x: v.vx * decay, y: 0, z: v.vz * decay }, true); body.setAngvel({ x: 0, y: body.angvel().y * decay, z: 0 }, true); }
      } else {
        // (Slowing down is never quicker than a player's car can brake: CAR_BRAKE.)
        // (Speeding up is never quicker than the same car driven by a player: its 0–60 time, tapering toward its top
        // speed — carDrive carSpeed's pull. Buses and trucks pull slowly.)
        const eased = currentSpeed + (targetSpeed - currentSpeed) * (1 - Math.exp(-(v.brake ? 9 : 1.8) * dt));
        const interpolated = Math.min(Math.max(currentSpeed - CAR_BRAKE * dt, eased), Math.max(currentSpeed, 0) + trafficPull(v, currentSpeed) * dt);
        const speed = targetSpeed === 0 && Math.abs(interpolated) < 0.1 ? 0 : interpolated;
        const q = body.rotation(); const actualYaw = steeringScratch.euler.setFromQuaternion(steeringScratch.quaternion.set(q.x, q.y, q.z, q.w), "YXZ").y;
        // Pure pursuit: aim at a point on the target lane a little way ahead. However crooked or far from its
        // lane a vehicle is (after a turn, a bump, or passing something), this straightens it and brings it back
        // into the lane as it rolls forward, with gentle, speed-scaled curves and no sideways sliding.
        // On a curving country road the point aimed at is on the lane where the road will be `look` ahead (the
        // lane's shift from here to there added to the target, so passing offsets still count), and closer
        // ahead, so the vehicle follows the bends in its own lane instead of cutting across the centre line.
        const country = v.central && Math.abs(v.t) > WORLD_HALF && !v.turn;
        const look = country ? Math.max(8, Math.max(0, speed) * 0.7) : Math.max(7, Math.max(0, speed) * 1.4);
        const off = v.lane - MAIN_ROAD_CENTER;
        const aimCross = country ? targetLane + countryLane(v.axis, v.t + v.dir * look, off, state.worldSeed) - countryLane(v.axis, v.t, off, state.worldSeed) : targetLane;
        const aimX = v.axis === "x" ? v.x + v.dir * look : aimCross, aimZ = v.axis === "z" ? v.z + v.dir * look : aimCross;
        let steerYaw = Math.atan2(-(aimZ - v.z), aimX - v.x);
        const turn = v.turn;
        if (turn) {
          const startDistance = Math.hypot(v.x - turn.start[0], v.z - turn.start[1]);
          const reached = turn.progress > 0 || startDistance < 1.2 || (v.t - (v.axis === "x" ? turn.start[0] : turn.start[1])) * v.dir > 0;
          if (reached) {
            // Progress is where the vehicle really is on the curve (never going backwards), and it steers for a
            // point a fixed distance further along it, so even a slow, long bus tracks the curve instead of
            // cutting wide across the centre line.
            turn.progress = progressOnTurn(turn, v.x, v.z, turn.progress);
            const ahead = pointAlongTurn(turn, turn.progress, Math.max(3.5, Math.max(0, speed) * 0.9));
            steerYaw = Math.atan2(-(ahead.z - v.z), ahead.x - v.x);
            // The turn ends when its curve does, even if a long vehicle swung wide: lane keeping on the new
            // road then pulls it back into its lane, always on the right-hand side.
            if (turn.progress >= 0.97) {
              v.axis = turn.next.axis; v.dir = turn.next.dir; v.lane = turn.next.lane; v.slot = turn.next.slot;
              v.central = Math.abs(Math.abs(v.lane) - MAIN_ROAD_CENTER) < MAIN_ROAD_WIDTH / 2;
              v.t = v.axis === "x" ? v.x : v.z; v.turn = null; v.nextIntersection = intersectionAhead(v, v.t);
            }
          }
        }
        const diff = Math.atan2(Math.sin(steerYaw - actualYaw), Math.cos(steerYaw - actualYaw));
        const angularCap = Math.max(0, speed) / 4;
        body.setAngvel({ x: 0, y: Math.max(-angularCap, Math.min(angularCap, diff * 3)), z: 0 }, true);
        body.setLinvel({ x: Math.cos(actualYaw) * speed, y: 0, z: -Math.sin(actualYaw) * speed }, true);
      }
    });
    // Running the room's traffic: tell everyone where it is, ten times a second.
    publishTimer.current -= dt;
    if (link && publishTimer.current <= 0) {
      publishTimer.current = TRAFFIC_SEND_SECONDS;
      link.publish({ v: 1, rows: vehicles.map((v, i) => {
        const q = bodies.current[i]?.rotation();
        const yaw = q ? steeringScratch.euler.setFromQuaternion(steeringScratch.quaternion.set(q.x, q.y, q.z, q.w), "YXZ").y : 0;
        return trafficRow(v.id, v.x, v.z, yaw, v.vx, v.vz, v.brake, v.axis, v.dir, v.central, v.lane, v.slot, motoDowns.has(i));
      }) });
    }
  });

  return (
    <>
      {beamTargets.map((target, i) => <group key={`beam${i}`}><primitive object={target} /><spotLight ref={(light) => { beams.current[i] = light; }} target={target} color="#fff0cd" intensity={100} distance={HEADLIGHT_REACH} angle={0.42} penumbra={0.55} decay={1} /></group>)}
      {vehicles.map((v, i) => {
        const rot = v.axis === "x" ? (v.dir === 1 ? 0 : Math.PI) : v.dir === 1 ? -Math.PI / 2 : Math.PI / 2;
        return (
          <group
            key={i}
            ref={(el) => {
              refs.current[i] = el;
            }}
          >
            <group rotation-y={rot}>
              {/* Near: the whole vehicle, part by part. Further (beyond VEHICLE_DETAIL_REACH): the same vehicle baked into one mesh. */}
              <group ref={(el) => { detail.current[i] = el; }}>
                {carModels[i] && <primitive object={carModels[i]!} />}
                {motoModels[i] && <primitive object={motoModels[i]!.lean} />}
                {v.kind === "bus" && <Bus mats={mats} />}
                {v.kind === "truck" && <Truck color={v.color} cargo={v.cargo} mats={mats} />}
              </group>
              <group ref={(el) => { farBox.current[i] = el; }} visible={false} />
              {/* Every vehicle's headlights light the road ahead at night, near or far (the nearest also get real spotlights). */}
              <mesh material={beamMat} position={[vehicleSize(v)[0] / 2 + 20, 0.04, 0]} rotation-x={-Math.PI / 2} scale={[40, 14, 1]}><planeGeometry args={[1, 1]} /></mesh>
            </group>
          </group>
        );
      })}
      {/* Drivers (and some passengers) in the nearest cars, sitting in them. */}
      <TrafficOccupants state={state} vehicles={vehicles} models={carModels} shown={shownNear} />
      {/* Motorcycle riders: on their bikes, or thrown off, getting up and back on. */}
      <TrafficMotos state={state} vehicles={vehicles} models={motoModels} groups={() => refs.current} downs={motoDowns} near={shownNear} />
    </>
  );
}

/** The hit body starts at the vehicle's bumper (never inside it) — but only a short step from where the player
 *  is: a contact can never carry them across the city. */
function moveToBumper(state: GameState, x: number, z: number) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x - state.pos.x, z - state.pos.z) > 4) return;
  state.pos.x = x; state.pos.z = z;
}
