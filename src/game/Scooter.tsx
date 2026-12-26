import { useEffect, useMemo, useRef, useState } from "react";
import { barrierSlide, inKartClub, toClub, KART_CLUB } from "./karting";
import { trackClosed } from "./kartState";
import { CIRCUIT, fenceSlide, onPad } from "./circuit";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import { footBox } from "./aim";
import { InteractionPrompt } from "./InteractionPrompt";
import { Headlight } from "./Headlight";
import * as THREE from "three";
import { canInteractScooter, scooterSide, floorHeight, headingVelocity, smoothSteer, stickDrive, scooterNextAction, scooterSpeed, scooterCanDismount, scooterTurn, scooterTurnRadius, SCOOTER_MOUNT_SECONDS, SCOOTER_PICKUP_SECONDS, nearestBenchSeat, scooterTipStep, SCOOTER_MASS, SCOOTER_COLLISION_PARTS, SCOOTER_COLLISION_GROUPS, bikeOutOfBoxes, fallenBikeOutOfBoxes, bikeCanPushVehicle, BIKE_PUSH_SPEED, bikeImpactCrashes, bikeTouchesCircle, footprintBlocked, scooterFootprint, WORLD_HALF } from "./config";
import { crashBike, solidBikes, toast, type GameState } from "./state";
import { addItem, removeItem } from "./inventory";
import { bikeKeyOf } from "./life";
import { MOUNT_SECONDS, DISMOUNT_SECONDS, MOUNT_WALK, MOUNT_MOVE } from "./vehicles/bikeMount";
import { WATER_Y, waterAt } from "./terrain";
import { buildStand, standOf, standQuat, kick, PARK_LEAN, FOOT_LEAN, FOOT_LEAN_MAX, leanLift } from "./vehicles/kickstand";
/** The most the bike leans into a turn while ridden. */
const RIDE_LEAN_MAX = 0.38;
import { bikeSeats, litBike, setBikeLights, type LitBike } from "./vehicles/bikeModel";
import { glowMaterial } from "./vehicles/lampGlow";
import { bikeDrive, bikeSpec } from "./vehicles/bikeSpecs";
import { BIKE_SHOVE_SPEED } from "./config";
import { garageGround, GARAGE, garages, garageWalls } from "./garage";
import { wheelGround, spring, GRAVITY, CLIMB, SLOPE_ROLLS, offRoadGrip } from "./vehicles/carDrive";
import { bikeWheels } from "./vehicles/bikeModel";
import { ModelPart } from "./Model";
import { useModelParts } from "./models";
import { lowerGeometry } from "./vehicles/bikeLower";

const IDENT = new THREE.Matrix4();

type BikeState = GameState["scooter"];
/** The ground under a bike: the garage's ramp and hall where it's in one, else the city's floor (kerbs, ramps, lots). */
/** How deep the water over a bike must be for it to be lost (it then lies on the riverbed for good). */
const BIKE_SUNK = 1.2;
const bikeGround = (y: number) => (x: number, z: number) => garageGround(x, z, y) ?? floorHeight(x, z);
/**
 * Both wheels on the ground, each on its own (wheelGround: a round tyre rolls up a kerb's edge instead of sinking
 * into it), the body on springs over them: height at the bike's origin and pitch (+ nose up) from the two contacts.
 * Riding fast off a drop, it flies (vy, gravity) until the wheels meet the ground again, landing on the springs.
 */
function settleBike(bike: BikeState, model: string | null | undefined, dt: number, canFly: boolean) {
  const w = bikeWheels(model), fx = Math.sin(bike.yaw), fz = Math.cos(bike.yaw), g = bikeGround(bike.pos.y + 0.6);
  const gr = wheelGround(g, bike.pos.x + fx * w.rz, bike.pos.z + fz * w.rz, fx, fz, w.rr, 0.05).h;
  const gf = wheelGround(g, bike.pos.x + fx * w.fz, bike.pos.z + fz * w.fz, fx, fz, w.fr, 0.05).h;
  const span = w.fz - w.rz, hT = gr + (gf - gr) * (0 - w.rz) / span, pT = Math.atan2(gf - gr, span);
  const s = bike.susp ??= { h: hT, hv: 0, p: pT, pv: 0, vy: 0, air: false };
  if (bike.pitch === undefined) bike.pitch = pT;
  // (Put somewhere new — brought, swapped, a save loaded: it starts on the ground there, not falling to it.)
  if (!s.air && Math.abs(hT - s.h) > 0.6) { s.h = hT; s.hv = 0; s.vy = bike.speed * Math.sin(pT); s.p = pT; s.pv = 0; }
  // (It leaves the ground only where the ground falls away faster than it would fall itself — over a crest at speed.
  // Going down a steady slope it follows it: the old test (ground 12 cm under it in one frame) sent a bike rolling
  // down a mountainside into one hop after another, floating over the slope.)
  if (!s.air && canFly && Math.abs(bike.speed) > 4 && Math.abs(hT - s.h) < 0.6 && hT < s.h + s.vy * dt - 0.5 * GRAVITY * dt * dt - 0.03) s.air = true;
  if (s.air) {
    s.vy -= GRAVITY * dt; s.h += s.vy * dt;
    if (s.h <= hT) { s.hv = s.vy * 0.5; s.pv += Math.max(-1, Math.min(1, s.vy * 0.1)); s.h = hT - 0.02; s.air = false; s.vy = bike.speed * Math.sin(pT); }
  } else {
    // (The ground's own rise or fall under it, riding along the slope, is followed exactly — a spring alone trailed
    // up to half a metre above a steep mountainside going down it; only bumps are left to the spring.)
    const gv = bike.speed * Math.sin(pT);
    const before = s.h, hs = spring(s.h, s.hv, hT - gv * dt, dt, 300, 20, gv);
    // Never below the ground (a spring catching up from under a kerb would put the tyres in it), nor floating over it.
    s.h = Math.max(hT - 0.04, Math.min(hT + 0.1, hs.x)); s.hv = hs.v; s.vy = Math.max(-25, Math.min(25, dt > 0 && Math.abs(s.h - before) < 0.6 ? (s.h - before) / dt : hs.v));
  }
  const ps = spring(s.p, s.pv, s.air ? s.p : pT, dt, 200, 16); s.p = ps.x; s.pv = ps.v;
  bike.pos.y = s.h; bike.pitch = s.p;
}

/**
 * A bike lying on its side rests on the ground under its whole lying shape (it reaches from its wheels' line out
 * toward the side it fell to): tipped along with a ramp or a kerb under it, propped on a step's edge — never sunk into
 * the higher ground. Against something much higher than where it lies (a wall, the cut's side) it's moved away from it
 * instead, so it lies beside the wall, not in it. Sets pos.y, pitch (+ nose up) and roll (+ its right up).
 */
function settleFallen(bike: BikeState, dt: number) {
  const side = bike.fallSide, g = bikeGround(bike.pos.y + 0.6);
  const ALONG = [-0.75, 0, 0.75], ACROSS = [0.05, 0.6, 1.15];
  let pitch = 0, roll = 0, y = 0;
  for (let tries = 0; tries < 14; tries++) {
    const fx = Math.sin(bike.yaw), fz = Math.cos(bike.yaw), rx = Math.cos(bike.yaw), rz = -Math.sin(bike.yaw);
    const h = ALONG.map((a) => ACROSS.map((c) => g(bike.pos.x + fx * a + rx * c * side, bike.pos.z + fz * a + rz * c * side)));
    const colMax = (j: number) => Math.max(...h.map((r) => r[j]!)), rowMax = (i: number) => Math.max(...h[i]!);
    const near = colMax(0), far = colMax(2), back = rowMax(0), front = rowMax(2);
    // Something much higher on one side is a wall: lie away from it.
    if (far - near > 0.55) { bike.pos.x -= rx * side * 0.1; bike.pos.z -= rz * side * 0.1; continue; }
    if (near - far > 0.55) { bike.pos.x += rx * side * 0.1; bike.pos.z += rz * side * 0.1; continue; }
    if (front - back > 0.6) { bike.pos.x -= fx * 0.1; bike.pos.z -= fz * 0.1; continue; }
    if (back - front > 0.6) { bike.pos.x += fx * 0.1; bike.pos.z += fz * 0.1; continue; }
    pitch = Math.atan2(front - back, ALONG[2]! - ALONG[0]!);
    const across = Math.atan2(far - near, ACROSS[2]! - ACROSS[0]!);
    roll = across * side;
    // High enough that no point of it is under the ground.
    y = -Infinity;
    ALONG.forEach((a, i) => ACROSS.forEach((c, j) => { y = Math.max(y, h[i]![j]! - a * Math.tan(pitch) - (c - ACROSS[0]!) * Math.tan(across)); }));
    break;
  }
  if (!Number.isFinite(y)) y = g(bike.pos.x, bike.pos.z);
  const k = 1 - Math.exp(-14 * dt);
  bike.pitch = (bike.pitch ?? pitch) + (pitch - (bike.pitch ?? pitch)) * k;
  bike.roll = (bike.roll ?? roll) + (roll - (bike.roll ?? roll)) * k;
  bike.pos.y = y;
}

/** A lying bike never lies inside a garage's walls (the divider, the lanes' sides, the portal's posts): pushed out. */
function fallenOutOfGarageWalls(bike: BikeState) {
  for (const g of garages()) {
    if (Math.abs((g.allW.x0 + g.allW.x1) / 2 - bike.pos.x) > 60 || Math.abs((g.allW.z0 + g.allW.z1) / 2 - bike.pos.z) > 60) continue;
    const walls = garageWalls(g, bike.pos.y, 0.6);
    if (!walls.length) continue;
    const out = fallenBikeOutOfBoxes(bike.pos.x, bike.pos.z, bike.yaw, bike.fallSide, walls);
    if (out.dx || out.dz) { bike.pos.x += out.dx; bike.pos.z += out.dz; }
  }
}

/** What the model reads to draw lights and steering; a remote player's scooter passes its own copy. */
export type ScooterLook = { darkness: number; scooter: { riding: boolean; steering: number; braking: boolean; speed?: number; engine?: boolean; stand?: number }; life?: { bikePaint: string | null; bike?: string } };

/** A bought motorcycle's model (bikeModel), with its own copies of the head and tail light materials. */
const ownBike = (id: string, color: string): LitBike => litBike(id, color);

export function ScooterModel({ state, headlight = true, frontRef }: { state: ScooterLook; headlight?: boolean; frontRef?: (group: THREE.Group | null) => void }) {
  const tail = useRef<THREE.MeshStandardMaterial>(null);
  const front = useRef<THREE.Group | null>(null);
  const beam = useRef<THREE.SpotLight>(null);
  // Which bike it is: the Vespetta (drawn here), or a bought motorcycle (vehicles/bikeModel, in the figure frame).
  const [kind, setKind] = useState("scooter|");
  const built = useMemo(() => { const [id, paint] = kind.split("|"); return id && id !== "scooter" ? ownBike(id, paint || bikeSpec(id).color) : null; }, [kind]);
  const spin = useRef(0);
  // The side stand (vehicles/kickstand.ts): bolted to the frame on the right, turned about its bolt — down while
  // parked, up along the bike while ridden. Given by the bike's runtime (`stand`), else eased from riding.
  const standMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2b2f2d", metalness: 0.6, roughness: 0.45 }), []);
  const stand = useMemo(() => { const id = kind.split("|")[0]; return buildStand(standOf(id), standMat); }, [kind, standMat]);
  useEffect(() => {
    const inner = built?.group.children[0];
    if (inner) { inner.add(stand); return () => { inner.remove(stand); }; }
    return undefined;
  }, [built, stand]);
  const standK = useRef(1);
  useFrame((_, dt) => {
    const want = state.scooter.stand ?? (state.scooter.riding ? 0 : 1);
    standK.current = state.scooter.stand !== undefined ? want : standK.current + (want - standK.current) * (1 - Math.exp(-8 * Math.min(dt, 0.1)));
    standQuat(standOf(kind.split("|")[0]), standK.current, stand.quaternion);
  });
  useFrame((_, dt) => {
    const id = state.life?.bike ?? "scooter", k = `${id}|${id === "scooter" ? "" : state.life?.bikePaint ?? ""}`;
    if (k !== kind) setKind(k);
    if (built) {
      const on = state.scooter.riding;
      if (built.steer) built.steer.rotation.y = front.current?.rotation.y ?? state.scooter.steering;
      setBikeLights(built, state.scooter.engine ?? on, state.scooter.braking, state.darkness);
      spin.current += (state.scooter.speed ?? 0) * Math.min(dt, 0.05) / 0.32;
      for (const w of built.wheels) w.spin.rotation.x = spin.current;
    }
  });
  useFrame(() => {
    // Headlight while the engine runs.
    const on = state.scooter.engine ?? state.scooter.riding;
    if (beam.current) { beam.current.intensity = on ? 10 + state.darkness * 70 : 0; beam.current.visible = state.darkness > 0.03; }
    materials.paint.color.set(state.life?.bikePaint ?? "#27877b");
    if (front.current) front.current.rotation.y = state.scooter.steering;
    // The Vespetta's lamps, like every other bike's and car's: the tail light bright red with a red halo braking.
    setBikeLights({ head: materials.light, tail: tailMat, headGlow: vGlow.head, tailGlow: vGlow.tail }, on, state.scooter.braking, state.darkness);
    if (tail.current && tail.current !== tailMat) { tail.current.color.copy(tailMat.color); tail.current.emissive.copy(tailMat.emissive); tail.current.emissiveIntensity = tailMat.emissiveIntensity; }
  });
  const vGlow = useMemo(() => ({ head: glowMaterial("white"), tail: glowMaterial("red") }), []);
  // The Blender Vespetta (public/models/scooter.glb) once it's loaded; the code-built one stands in until then.
  const blender = useModelParts("scooter", "scooter") !== null;
  const tailMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#b93429", emissive: "#b93429", emissiveIntensity: 0.8 }), []);
  useEffect(() => { if (blender) (tail as React.MutableRefObject<THREE.MeshStandardMaterial | null>).current = tailMat; }, [blender, tailMat]);
  const materials = useMemo(() => ({
    paint: new THREE.MeshStandardMaterial({ color: "#27877b", metalness: 0.45, roughness: 0.3 }),
    rubber: new THREE.MeshStandardMaterial({ color: "#202622", roughness: 0.95 }),
    chrome: new THREE.MeshStandardMaterial({ color: "#bac4be", metalness: 0.85, roughness: 0.22 }),
    seat: new THREE.MeshStandardMaterial({ color: "#353d39", roughness: 0.85 }),
    light: new THREE.MeshStandardMaterial({ color: "#fff0cb", emissive: "#fff0cb", emissiveIntensity: 0.65 }),
  }), []);
  // (Bikes cast shadows: every mesh of whichever model is drawn, set again after each change of model.)
  const rootG = useRef<THREE.Group | null>(null);
  const shadows = (g: THREE.Group | null) => { rootG.current = g; g?.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); };
  useEffect(() => { const t = setTimeout(() => shadows(rootG.current), 0); return () => clearTimeout(t); });
  const body = useModelParts("scooter", "scooter");
  const lowered = useMemo(() => body?.map((p) => ({ ...p, geometry: lowerGeometry(p.geometry, IDENT, "scooter") })) ?? null, [body]);
  return <group ref={shadows}>
    {built && <group rotation-y={-Math.PI / 2}><primitive object={built.group} /></group>}
    {!built && <primitive object={stand} />}
    {!built && blender && <>
      {lowered?.map((p, i) => { const m: Record<string, THREE.Material> = { paint: materials.paint, rubber: materials.rubber, chrome: materials.chrome, light: materials.light, taillight: tailMat }; return <mesh key={i} geometry={p.geometry} material={m[p.name] ?? p.material} castShadow receiveShadow />; })}
      <group ref={(el) => { if (el) { front.current = el; frontRef?.(el); } }} position={[0, 0.28, 0.65]}><ModelPart file="scooter" node="scooterFront" mats={{ paint: materials.paint, rubber: materials.rubber, chrome: materials.chrome, light: materials.light }} /></group>
    </>}
    <group visible={!built && !blender}>
    {!blender && [-0.65].map((z) => <group key={z} position={[0, 0.28, z]} rotation-y={Math.PI / 2}>
      <mesh material={materials.rubber}><torusGeometry args={[0.21, 0.065, 10, 24]} /></mesh>
      <mesh material={materials.chrome} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.16, 0.16, 0.12, 20]} /></mesh>
    </group>)}
    {!blender && <group ref={(el) => { front.current = el; frontRef?.(el); }} position={[0, 0.28, 0.65]}><group rotation-y={Math.PI / 2}><mesh material={materials.rubber}><torusGeometry args={[0.21, 0.065, 10, 24]} /></mesh><mesh material={materials.chrome} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.16, 0.16, 0.12, 20]} /></mesh></group></group>}
    <mesh material={materials.paint} position={[0, 0.47, -0.42]} scale={[0.3, 0.26, 0.5]}><sphereGeometry args={[1, 20, 12]} /></mesh>
    <mesh material={materials.paint} position={[0, 0.36, 0]}><boxGeometry args={[0.48, 0.1, 0.95]} /></mesh>
    <mesh material={materials.seat} position={[0, 0.78, -0.27]} scale={[0.29, 0.09, 0.46]}><sphereGeometry args={[1, 20, 12]} /></mesh>
    <mesh material={materials.paint} position={[0, 0.73, 0.42]} rotation-x={-0.18} scale={[0.175, 0.45, 0.1]}><sphereGeometry args={[1, 20, 12]} /></mesh>
    {[-0.1, 0.1].map((x) => <mesh key={x} material={materials.chrome} position={[x, 0.67, 0.5875]} rotation-x={-0.159}><cylinderGeometry args={[0.025, 0.025, 0.79, 10]} /></mesh>)}
    <mesh material={materials.paint} position={[0, 1.1, 0.51]} scale={[0.19, 0.11, 0.15]}><sphereGeometry args={[1, 16, 12]} /></mesh>
    <mesh material={materials.light} position={[0, 1.1, 0.66]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.095, 0.095, 0.03, 18]} /></mesh>
    <mesh material={materials.chrome} position={[0, 1.1, 0.46]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.025, 0.025, 0.8, 12]} /></mesh>
    {[-0.35, 0.35].map((x) => <group key={x}>
      <mesh material={materials.rubber} position={[x, 1.1, 0.46]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.04, 0.04, 0.15, 12]} /></mesh>
      <mesh material={materials.chrome} position={[x, 1.25, 0.48]} rotation-z={x > 0 ? -0.4 : 0.4}><cylinderGeometry args={[0.012, 0.012, 0.3, 8]} /></mesh>
      <mesh material={materials.chrome} position={[x * 1.2, 1.39, 0.48]} scale={[0.1, 0.075, 0.025]}><sphereGeometry args={[1, 12, 8]} /></mesh>
    </group>)}
    <mesh material={materials.chrome} position={[0.22, 0.3, -0.48]} rotation-x={Math.PI / 2}><cylinderGeometry args={[0.06, 0.06, 0.65, 12]} /></mesh>
    <mesh position={[0, 0.6, -0.85]}><boxGeometry args={[0.19, 0.08, 0.025]} /><meshStandardMaterial color="#b93429" emissive="#b93429" ref={tail} emissiveIntensity={0.8} /></mesh>
    </group>
    {headlight && <Headlight position={[0, 1.1, 0.7]} lightRef={beam} />}
    {!built && <><sprite material={vGlow.head} position={[0, 1.1, 0.74]} scale={[0.6, 0.6, 1]} renderOrder={2} /><sprite material={vGlow.tail} position={[0, 0.57, -0.9]} scale={[0.55, 0.55, 1]} renderOrder={2} /></>}
  </group>;
}

export function Scooter({ state }: { state: GameState }) {
  const { world, rapier } = useRapier();
  const root = useRef<THREE.Group>(null);
  const front = useRef<THREE.Group | null>(null);
  useEffect(() => {
    state.avatar.scooter = [root.current, front.current].filter((g): g is THREE.Group => g !== null);
    return () => { state.avatar.scooter = []; };
  }, [state]);

  const bodyRef = useRef<ReturnType<typeof world.createRigidBody> | null>(null);
  const turnRate = useRef(0), lean = useRef(0), rideLean = useRef(0);
  const tumble = useRef<{ body: ReturnType<typeof world.createRigidBody>; still: number; age: number; safe: THREE.Vector3 } | null>(null);
  const tumbleQ = useMemo(() => new THREE.Quaternion(), []), tumbleV = useMemo(() => new THREE.Vector3(), []), tumbleV2 = useMemo(() => new THREE.Vector3(), []);
  useEffect(() => () => { const t = tumble.current; if (t) { try { if (t.body.isValid()) world.removeRigidBody(t.body); } catch { /* world gone */ } tumble.current = null; } }, [world]);
  useEffect(() => {
    const bike = state.scooter;
    const body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(bike.pos.x, bike.pos.y, bike.pos.z));
    body.userData = "scooter";
    for (const part of SCOOTER_COLLISION_PARTS) world.createCollider(rapier.ColliderDesc.cuboid(part.half[0], part.half[1], part.half[2]).setTranslation(part.center[0], part.center[1], part.center[2]).setFriction(0.85).setMass(SCOOTER_MASS / SCOOTER_COLLISION_PARTS.length).setCollisionGroups(SCOOTER_COLLISION_GROUPS), body);
    bodyRef.current = body;
    return () => { try { if (body.isValid()) world.removeRigidBody(body); } catch { /* Physics owner already disposed its world. */ } bodyRef.current = null; };
  }, [world, rapier, state]);
  const offAfter = useRef<number | null>(null);
  // The engine and Park, as on a car (Enter / the engine button, P): the engine of your own bike only starts with its
  // key in your inventory (a room's bike: the key of the bike its player brought); Park only at walking pace. (Before Car.tsx lets go of
  // what no car used, at −0.96.)
  useFrame(() => {
    const bike = state.scooter;
    if (!bike.riding || bike.action) return;
    if (state.carEngineQueued) {
      state.carEngineQueued = false;
      if (bike.engine) bike.engine = false;
      else if (!hasBikeKey(state, bike.id)) toast(state, "You need the bike key", "warn", "Keep this bike's key in your inventory to start the engine.");
      else { bike.engine = true; state.carHintDone = true; try { localStorage.setItem("bellmont-engine-hint", "1"); } catch { /* private mode */ } }
    }
    if (state.carParkQueued) { state.carParkQueued = false; if (Math.abs(bike.speed) < 2 || bike.park) bike.park = !bike.park; }
  }, -0.965);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), bike = state.scooter, now = state.simulationTime;
    // The river: a bike under water (deeper than BIKE_SUNK) is lost — nobody can pick it up or get on.
    const water = waterAt(bike.pos.x, bike.pos.z), sunk = water > BIKE_SUNK;
    const nearby = !sunk && canInteractScooter([state.pos.x, state.pos.z], [bike.pos.x, bike.pos.z], bike.yaw, bike.fallen, bike.fallSide);
    if (water > 0.3 && bike.riding) {
      // Water kills the engine once it's over the wheels and slows the bike; once it's over the bike the rider lets
      // go and swims up (Player), and the bike goes down on its side on the riverbed.
      if (water > 0.6) bike.engine = false;
      bike.speed *= Math.exp(-dt * Math.min(water, 2) * 1.2);
      if (sunk && !bike.action) {
        bike.riding = false; bike.action = null; bike.speed = 0; bike.fallen = true; bike.fallenAt = now; bike.fallSide = 1;
        state.pos.set(bike.pos.x, bike.pos.y + 0.6, bike.pos.z); state.rotY = bike.yaw;
        toast(state, "Your bike sank", "warn", "It's at the bottom of the river now — there's no getting it back.");
      }
    }
    // Room beside a ridden bike for a foot and a body: a box where the leg goes down / the rider stands getting off,
    // on each side (1 = the bike's right, −1 its left). Bikes may stand right up against things; only what the rider
    // does picks the side with room.
    const sideFree = (side: 1 | -1) => {
      const rx = -Math.cos(bike.yaw) * side, rz = Math.sin(bike.yaw) * side;
      return !world.intersectionWithShape({ x: bike.pos.x + rx * 0.58, y: bike.pos.y + 0.75, z: bike.pos.z + rz * 0.58 }, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bike.yaw), new rapier.Cuboid(0.3, 0.55, 0.34), undefined, undefined, undefined, bodyRef.current ?? undefined,
        (collider) => { const owner = collider.parent(); return owner?.userData !== "ragdoll" && owner?.userData !== "ground" && owner?.userData !== "scooter" && (collider.shape.type !== rapier.ShapeType.Cuboid || collider.halfExtents().y > 0.12 && collider.halfExtents().y < 100); });
    };
    const offSide: 1 | -1 | 0 = bike.riding && !bike.action ? (sideFree(1) ? 1 : sideFree(-1) ? -1 : 0) : 1;
    // One shared E sign for every available action (pickup, mount, and stopped dismount).
    bike.promptVisible = !state.bench && !state.doorPrompt && !state.interior && (bike.fallen || bike.riding || !nearestBenchSeat(state.pos.x, state.pos.z, state.seatOccupants)) && !bike.action && !state.accident && state.health > 0 && (bike.riding ? scooterCanDismount(bike.speed) && offSide !== 0 : nearby);
    // With someone riding behind: they get off first (asked through presence), then this rider does.
    if (bike.interactQueued && bike.riding && state.myPassenger && !bike.action) {
      bike.interactQueued = false;
      if (scooterCanDismount(bike.speed) && !state.accident) { state.pillionOffAt = Date.now(); offAfter.current = now; }
    }
    if (offAfter.current !== null && !bike.action) {
      if (!bike.riding || state.accident) offAfter.current = null;
      else if (!state.myPassenger || now - offAfter.current > 6) { offAfter.current = null; bike.interactQueued = true; }
    }
    if (bike.interactQueued) {
      bike.interactQueued = false;
      if (!state.accident && state.health > 0 && !bike.action && (nearby || bike.riding) && (!bike.riding || scooterCanDismount(bike.speed) && offSide !== 0)) {
        bike.action = scooterNextAction(bike.fallen, bike.riding); bike.actionAt = now;
        if (bike.riding) bike.speed = 0;
        bike.actionOrigin.copy(state.pos); bike.actionSide = bike.riding ? (offSide === -1 ? 1 : -1) : scooterSide([state.pos.x, state.pos.z], [bike.pos.x, bike.pos.z], bike.yaw); state.keys.clear(); state.jumpQueued = false;
      }
    }
    if (bike.action) {
      const duration = bike.action === "pickup" ? SCOOTER_PICKUP_SECONDS : bike.action === "mount" ? MOUNT_SECONDS : DISMOUNT_SECONDS;
      if (now - bike.actionAt >= duration) {
        if (bike.action === "pickup") { bike.fallen = false; bike.fallenAt = null; bike.throwRemaining = 0; bike.throwVelocity.set(0, 0, 0); }
        else if (bike.action === "mount") {
          bike.riding = true; state.pos.copy(bike.pos); state.rotY = bike.yaw;
          // The key left in it (engine running) goes into your inventory.
          if (bike.id === "own" && state.life.bikeKeyIn && addItem(state.life.inventory, bikeKeyOf(state.life.bikeId)) >= 0) state.life.bikeKeyIn = false;
        }
        else {
          // Off on the bike's right, standing beside the seat facing it (where the move off ends).
          bike.riding = false; bike.speed = 0;
          // Off with the engine running: the key stays in it (out of your inventory), for whoever gets on next.
          const slot = state.life.inventory.indexOf(bikeKeyOf(state.life.bikeId));
          if (bike.id === "own" && bike.engine && slot > 0) {
            removeItem(state.life.inventory, slot); state.life.bikeKeyIn = true;
          }
          const ahead = new THREE.Vector3(Math.sin(bike.yaw), 0, Math.cos(bike.yaw)), right = new THREE.Vector3(Math.cos(bike.yaw), 0, -Math.sin(bike.yaw));
          // (actionSide −1: off on the bike's right, +1: on its left when the right had no room.)
          state.pos.copy(bike.pos).addScaledVector(ahead, bikeSeats(state.life.bike).seat[0] - 0.005).addScaledVector(right, 0.5 * bike.actionSide); state.rotY = bike.yaw - bike.actionSide * Math.PI / 2;
        }
        bike.action = null;
      }
    }
    if (bike.riding && !bike.action && !state.accident && state.health > 0) {
      // Keys, or the on-screen joystick at any angle (analog throttle and steering, see stickDrive).
      const keyLeft = state.keys.has("KeyA") || state.keys.has("ArrowLeft"), keyRight = state.keys.has("KeyD") || state.keys.has("ArrowRight");
      const keyForward = state.keys.has("KeyW") || state.keys.has("ArrowUp"), keyReverse = state.keys.has("KeyS") || state.keys.has("ArrowDown");
      const keysUsed = keyLeft || keyRight || keyForward || keyReverse;
      const drive = keysUsed ? null : stickDrive(state.stick);
      const forward = drive ? drive.forward : keyForward, reverse = drive ? drive.reverse : keyReverse;
      const steerInput = drive ? drive.steer : Number(keyLeft) - Number(keyRight);
      const previousSpeed = bike.speed;
      const spec = bikeDrive(state.life.bike);
      if (bike.engine && !bike.park) bike.speed = scooterSpeed(bike.speed, forward, reverse, dt, drive ? drive.throttle : 1, spec.max, spec.accel);
      else {
        // Engine off: it only rolls to a stop (S brakes); in Park it's held still.
        const rate = bike.park ? 14 : reverse && bike.speed > 0 || forward && bike.speed < 0 ? 14 : 1.8;
        bike.speed = Math.sign(bike.speed) * Math.max(0, Math.abs(bike.speed) - rate * dt);
      }
      // Gravity on slopes (the garage ramp, kerb ramps, lot driveways), as on a car: pulled downhill unless braking or
      // in Park; climbing on the throttle the engine cancels the pull up to CLIMB (low gear); off it, it rolls back.
      const grade = bike.susp?.air ? 0 : Math.sin(bike.pitch ?? 0), dir = forward && !reverse ? 1 : reverse && !forward ? -1 : Math.sign(bike.speed); // (the way asked, so a throttle from a stop on a ramp always climbs)
      const brakingInput = forward && bike.speed < -0.1 || reverse && bike.speed > 0.1;
      // (A running engine with nothing pressed doesn't let the bike creep on near-flat ground: only real slopes or the
      // throttle bring gravity in, so it comes to rest and can be got off with the engine still on.)
      const pushing = bike.engine && (dir > 0 ? forward : reverse);
      if (!bike.park && !brakingInput && (Math.abs(grade) > SLOPE_ROLLS || pushing)) {
        // (What the engine added this frame, before gravity — taken back by the share of grip lost.)
        const gained = bike.speed - previousSpeed;
        bike.speed += -GRAVITY * grade * dt;
        // (Off the city's roads, steep snowy mountainsides lose grip: the engine's push fades and it slides back.)
        const grip = offRoadGrip(bike.pos.x, bike.pos.z, grade, state.worldSeed);
        if (pushing && dir * grade > 0) bike.speed += dir * Math.min(GRAVITY * Math.abs(grade), CLIMB) * (drive ? drive.throttle : 1) * grip * dt;
        if (pushing && dir * grade > 0 && dir * gained > 0) bike.speed -= gained * (1 - grip);
      }
      bike.braking = Math.abs(bike.speed) < Math.abs(previousSpeed) - 0.001 && brakingInput || forward && reverse;
      turnRate.current = smoothSteer(turnRate.current, steerInput, dt, bike.speed);
      // The bars turn as far as a car's front wheels would for this turn (wide when slow, a touch at speed).
      bike.steering += (turnRate.current * Math.atan(2.6 / scooterTurnRadius(bike.speed)) - bike.steering) * (1 - Math.exp(-12 * dt));
      bike.yaw = scooterTurn(bike.yaw, turnRate.current, bike.speed, dt);
      // What the bike runs into: above 20 mph anything (vehicles, people, bikes, buildings, trees, lamps)
      // makes it crash; slower, cars and taxis are shoved slowly, and everything else just stops it.
      const [hx, hz] = headingVelocity(bike.yaw, 1);
      const impactSpeed = bike.speed, fast = bikeImpactCrashes(impactSpeed);
      const probeX = bike.pos.x + hx * Math.sign(bike.speed) * 0.08, probeZ = bike.pos.z + hz * Math.sign(bike.speed) * 0.08;
      const crash = (id: string | null = null, wall = false) => {
        const direction: [number, number] = [hx * Math.sign(impactSpeed), hz * Math.sign(impactSpeed)];
        if (crashBike(state, direction, impactSpeed, Math.floor(Math.random() * 1e8), wall) && id) {
          state.impacts.push({ kind: "player", id, direction, speed: Math.abs(impactSpeed) });
        }
      };
      const person = bike.speed !== 0 ? state.others.find((o) => bikeTouchesCircle(probeX, probeZ, bike.yaw, o)) : undefined;
      if (person) {
        if (fast) crash(person.id ?? null); else bike.speed = 0;
      }
      // NPCs, the same: above 20 mph rider and NPC both go down; slower, the bike just stops against them.
      const npc = bike.speed !== 0 ? state.npcs.find((n) => !n.down && bikeTouchesCircle(probeX, probeZ, bike.yaw, { x: n.x, z: n.z, r: 0.35 })) : undefined;
      if (npc) {
        if (fast) {
          const direction: [number, number] = [hx * Math.sign(impactSpeed), hz * Math.sign(impactSpeed)];
          if (!npc.hit) npc.hit = { direction };
          crash();
        } else bike.speed = 0;
      }
      const bikes = solidBikes(state);
      const bikeHit = bike.speed !== 0 ? bikeOutOfBoxes(probeX, probeZ, bike.yaw, bikes.map((b) => b.box)).hit : -1;
      const otherBike = bikes[bikeHit];
      if (otherBike) {
        if (fast) {
          // Knocked over away from the side it was hit on.
          const side = scooterSide([bike.pos.x, bike.pos.z], [otherBike.box.x, otherBike.box.z], otherBike.box.yaw);
          state.impacts.push({ kind: "bike", id: otherBike.id, side: side === 1 ? -1 : 1 });
          crash();
        } else {
          // Slower, it is a physical thing: the bike shoves it along at walking pace (whoever controls it moves it).
          bike.speed = Math.sign(bike.speed) * Math.min(Math.abs(bike.speed), BIKE_SHOVE_SPEED);
          state.bikePushes.set(otherBike.id, [hx * bike.speed, hz * bike.speed]);
        }
      }
      const ahead = bikeOutOfBoxes(probeX, probeZ, bike.yaw, state.vehicles.map((v) => v.box));
      const touched = ahead.hit >= 0 ? state.vehicles[ahead.hit] : undefined;
      if (touched && bike.speed !== 0 && fast) crash();
      else if (touched && bike.speed !== 0) {
        if (bikeCanPushVehicle(touched.kind)) {
          bike.speed = Math.sign(bike.speed) * Math.min(Math.abs(bike.speed), BIKE_PUSH_SPEED);
          state.vehiclePushes.set(touched.index, [hx * bike.speed, hz * bike.speed]);
        } else bike.speed = 0;
      }
      // A garage's boom gate while it's down: the bike stops at the arm (crashes into it above 20 mph) — wait for it.
      if (bike.speed !== 0 && state.gateBoxes.some((o) => bike.pos.y < o.y + GARAGE.armY + 0.3 && bike.pos.y > o.y - 1.5) && bikeOutOfBoxes(bike.pos.x + hx * bike.speed * dt + hx * Math.sign(bike.speed) * 0.05, bike.pos.z + hz * bike.speed * dt + hz * Math.sign(bike.speed) * 0.05, bike.yaw, state.gateBoxes).hit >= 0 && bikeOutOfBoxes(bike.pos.x, bike.pos.z, bike.yaw, state.gateBoxes).hit < 0) {
        if (fast && bike.riding) crash(); else bike.speed = 0;
      }
      const [vx, vz] = headingVelocity(bike.yaw, bike.speed);
      const next = bike.pos.clone().add(new THREE.Vector3(vx * dt, 0, vz * dt));
      const blocked = world.intersectionWithShape({ x: next.x, y: next.y + 0.55, z: next.z }, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bike.yaw), new rapier.Cuboid(0.26, 0.35, 0.8), undefined, undefined, undefined, bodyRef.current ?? undefined,
        (collider) => { const owner = collider.parent(); return owner?.userData !== "ragdoll" && owner?.userData !== "ground" && owner?.userData !== "barrier" && owner?.userData !== "vehicle" && owner?.userData !== "scooter" && (collider.shape.type !== rapier.ShapeType.Cuboid || collider.halfExtents().y > 0.2 && collider.halfExtents().y < 100); });
      if (blocked && fast && bike.riding) crash(null, true);
      else if (blocked) bike.speed = 0;
      else bike.pos.copy(next);
      // The go-kart track's barriers: the bike slides along them like a kart (moved clear, the motion into the
      // barrier taken away, turned the way it now goes) — never stuck against one.
      // The racing circuit's catch fence: never onto its closed track.
      if (onPad(bike.pos.x, bike.pos.z, 4)) {
        const f = fenceSlide(bike.pos.x - CIRCUIT.cx, bike.pos.z - CIRCUIT.cz, 1.0, false);
        if (f) { bike.pos.x += f.du; bike.pos.z += f.dv; if ((Math.sin(bike.yaw) * f.nu + Math.cos(bike.yaw) * f.nv) * bike.speed < 0) bike.speed *= 0.6; }
      }
      if (inKartClub(bike.pos.x, bike.pos.z)) for (let pass = 0; pass < 2; pass++) {
        const [u, v] = toClub(bike.pos.x, bike.pos.z);
        const b = barrierSlide(u, v, bike.pos.y - KART_CLUB.base, bike.yaw, 0.7, 2.1, trackClosed(state));
        if (!b) break;
        bike.pos.x += b.du; bike.pos.z += b.dv;
        let bvx = Math.sin(bike.yaw) * bike.speed, bvz = Math.cos(bike.yaw) * bike.speed;
        const vn = bvx * b.nu + bvz * b.nv, sp = Math.hypot(bvx, bvz);
        if (vn < 0 && sp > 1e-3) {
          bvx -= b.nu * vn * 1.1; bvz -= b.nv * vn * 1.1;
          const s2 = Math.hypot(bvx, bvz) * (1 - 0.35 * Math.min(1, -vn / sp));
          if (s2 > 0.3) {
            const back = bike.speed < 0, want = Math.atan2(back ? -bvx : bvx, back ? -bvz : bvz);
            let d = want - bike.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
            bike.yaw += d * Math.min(1, 9 * dt);
          }
          bike.speed = (bike.speed < 0 ? -1 : 1) * s2;
        }
      }
      settleBike(bike, state.life.bike, dt, true);
      if (bike.riding) { state.pos.copy(bike.pos); state.rotY = bike.yaw; }
    }
    // A slow vehicle rolling into the bike (ridden or not) shoves it aside; fast ones crash it in Traffic.
    if (!bike.action && bike.throwRemaining <= 0 && !bike.fallen) {
      const out = bikeOutOfBoxes(bike.pos.x, bike.pos.z, bike.yaw, state.vehicles.map((v) => v.box));
      if (out.dx || out.dz) { bike.pos.x += out.dx; bike.pos.z += out.dz; if (bike.riding) state.pos.copy(bike.pos); }
    }
    if (!bike.fallen) bike.pushVelocity.set(0, 0, 0);
    if (!bike.fallen && !bike.riding && !bike.action && (bike.tip || bike.tipVel)) {
      const r = scooterTipStep(bike.tip, bike.tipVel, dt);
      bike.tip = r.angle; bike.tipVel = r.vel;
      if (r.fallen) { bike.fallen = true; bike.fallSide = r.fallen; bike.fallenAt = now; bike.tip = 0; bike.tipVel = 0; }
      else if (Math.abs(bike.tip) < 1e-4 && Math.abs(bike.tipVel) < 1e-3) { bike.tip = 0; bike.tipVel = 0; }
    } else if (bike.riding || bike.fallen) { bike.tip = 0; bike.tipVel = 0; }
    if (!bike.riding && !bike.action && bike.throwRemaining <= 0) {
      bike.braking = false;
      const next = bike.pos.clone().addScaledVector(bike.pushVelocity, dt);
      // A pushed bike (lying down or standing) stops against walls, trees, lamps, vehicles, people and other bikes.
      const box = scooterFootprint(next.x, next.z, bike.yaw, bike.fallen, bike.fallSide);
      const moving = bike.pushVelocity.lengthSq() > 1e-8;
      const blocked = moving && (world.intersectionWithShape({ x: box.x, y: next.y + 0.5, z: box.z }, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), bike.yaw), new rapier.Cuboid(box.hx, 0.35, box.hz), undefined, undefined, undefined, bodyRef.current ?? undefined,
        (c) => c.parent()?.userData !== "ragdoll" && c.parent()?.userData !== "ground" && (c.shape.type !== rapier.ShapeType.Cuboid || c.halfExtents().y > 0.2))
        || footprintBlocked(box, state.others, [...state.vehicles.map((v) => v.box), ...solidBikes(state).map((b) => b.box)]));
      if (!blocked) bike.pos.copy(next); else bike.pushVelocity.set(0, 0, 0);
      if (bike.fallen) { if (bike.throwRemaining <= 0) settleFallen(bike, dt); delete bike.susp; }
      else settleBike(bike, state.life.bike, dt, false);
      bike.pushVelocity.multiplyScalar(Math.exp(-7 * dt));
    }
    // Thrown in a crash: the bike is a real physics body while it flies — it turns freely, hits whatever's there
    // and lands however it lands; once it's still, it's laid down on whichever side is lower (even if it stopped
    // standing up, it falls onto a side).
    if (bike.fallen && bike.throwRemaining > 0 && !tumble.current) {
      const v = bike.throwVelocity, sp = Math.hypot(v.x, v.z), spin = 2 + sp * 0.9;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-(bike.pitch ?? 0), bike.yaw, lean.current, "YXZ"));
      const tb = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(bike.pos.x, bike.pos.y + 0.55, bike.pos.z).setRotation(q)
        .setLinvel(v.x, v.y, v.z).setAngvel({ x: (Math.random() - 0.5) * spin, y: (Math.random() - 0.5) * spin * 0.6, z: (Math.random() - 0.5) * spin }).setLinearDamping(0.15).setAngularDamping(0.35).setCcdEnabled(true));
      tb.userData = "bikeTumble";
      // (A long box for the frame and wheels, a narrower one for the bars: it can come to rest on its wheels, a
      // side, upside down, on its bars…)
      world.createCollider(rapier.ColliderDesc.cuboid(0.16, 0.3, 0.85).setTranslation(0, -0.2, 0).setFriction(0.7).setRestitution(0.25).setMass(SCOOTER_MASS * 0.8), tb);
      world.createCollider(rapier.ColliderDesc.cuboid(0.36, 0.08, 0.08).setTranslation(0, 0.4, 0.5).setFriction(0.7).setRestitution(0.2).setMass(SCOOTER_MASS * 0.2), tb);
      tumble.current = { body: tb, still: 0, age: 0, safe: bike.pos.clone() };
    }
    const tu = tumble.current;
    if (tu) {
      const tb = tu.body, t = tb.translation(), r = tb.rotation(), lv = tb.linvel(), av = tb.angvel();
      tu.age += dt;
      tu.still = Math.hypot(lv.x, lv.y, lv.z) < 0.35 && Math.hypot(av.x, av.y, av.z) < 0.6 ? tu.still + dt : 0;
      tumbleQ.set(r.x, r.y, r.z, r.w);
      // Never lost under the world: knocked below the ground (pushed out of a building through the floor), it is
      // put back where it last was above ground, still.
      const gy = bikeGround(Math.max(t.y, tu.safe.y) + 0.6)(t.x, t.z);
      if (t.y < gy - 0.2) {
        const sg = bikeGround(tu.safe.y + 0.6)(tu.safe.x, tu.safe.z);
        tb.setTranslation({ x: tu.safe.x, y: sg + 0.65, z: tu.safe.z }, true); tb.setLinvel({ x: 0, y: 0, z: 0 }, true); tb.setAngvel({ x: 0, y: 0, z: 0 }, true);
        t.x = tu.safe.x; t.y = sg + 0.65; t.z = tu.safe.z;
      } else if (t.y > gy + 0.3) tu.safe.set(t.x, t.y - 0.55, t.z);
      bike.pos.set(t.x, t.y - 0.55, t.z);
      bike.throwRemaining = 1;
      if (tu.still > 0.5 || tu.age > 7 || t.y < -60) {
        // At rest: which way it lies. Its forward gives the heading; how far its right side points down, the lean.
        const f = tumbleV.set(0, 0, 1).applyQuaternion(tumbleQ), rx = tumbleV2.set(1, 0, 0).applyQuaternion(tumbleQ);
        bike.yaw = Math.atan2(f.x, f.z);
        bike.fallSide = rx.y < 0 ? 1 : -1;
        lean.current = Math.asin(Math.max(-1, Math.min(1, rx.y)));
        bike.pos.y = bikeGround(Math.max(t.y, bike.pos.y) + 0.6)(t.x, t.z);
        bike.throwRemaining = 0; bike.throwVelocity.set(0, 0, 0); bike.fallenAt = now;
        try { if (tb.isValid()) world.removeRigidBody(tb); } catch { /* world gone */ }
        tumble.current = null;
      }
    }
    // Lying down (thrown in a crash, or tipped over), its whole footprint stays clear of every vehicle, the one that
    // hit it included: never under one, always somewhere it can be reached and picked up.
    if (bike.fallen && bike.action !== "pickup") {
      const out = fallenBikeOutOfBoxes(bike.pos.x, bike.pos.z, bike.yaw, bike.fallSide, state.vehicles.map((v) => v.box));
      if (out.dx || out.dz) {
        bike.pos.x += out.dx; bike.pos.z += out.dz; bike.pos.y = Math.max(bike.pos.y, bikeGround(bike.pos.y + 0.6)(bike.pos.x, bike.pos.z));
        // Flying into it: the sideways part of the throw stops against it.
        const n = Math.hypot(out.dx, out.dz), nx = out.dx / n, nz = out.dz / n, into = bike.throwVelocity.x * nx + bike.throwVelocity.z * nz;
        if (into < 0) { bike.throwVelocity.x -= into * nx; bike.throwVelocity.z -= into * nz; }
        bike.pushVelocity.set(0, 0, 0);
      }
    }
    if (bike.fallen && bike.action !== "pickup") fallenOutOfGarageWalls(bike);
    if (!bike.fallen) bike.roll = 0;
    const actionProgress = bike.action === "pickup" ? Math.min(1, (now - bike.actionAt) / SCOOTER_PICKUP_SECONDS) : 0;
    const lift = Math.max(0, Math.min(1, (actionProgress - 0.3) / 0.5));
    // Bike stays down while he bends to it, then rises as he straightens.
    // The side stand and the foot: parked, the bike leans right onto its stand; getting on, it's lifted upright
    // during the walk up and the right foot kicks the stand up once seated; getting off, the foot kicks it down
    // first. Ridden and stopped, the right foot goes down to the ground and the bike leans onto it.
    const tA = now - bike.actionAt;
    if (bike.action === "mount") { const u = tA < MOUNT_WALK ? 0 : (tA - MOUNT_WALK) / MOUNT_MOVE; bike.stand = u < 0.8 ? 1 : kick((u - 0.8) / 0.2).k; }
    else if (bike.action === "dismount") { const u = 1 - tA / DISMOUNT_SECONDS; bike.stand = u > 0.8 ? kick((1 - u) / 0.2, true).k : 1; }
    else bike.stand = bike.riding ? 0 : 1;
    const stopped = bike.riding && !bike.action && Math.abs(bike.speed) < 0.6;
    // The foot goes down on the right, or on the left when the right has no room; with no room on either side the
    // rider just sits it upright. A side once chosen is kept while the foot is down and still has room.
    // If the side the foot is on loses its room (rolling up beside a wall, a car parking alongside) the leg comes
    // straight back up — the rider balances the bike upright, no foot, no stand — and only once it's up does it go
    // down on the other side, if that one has room.
    let footOn = false;
    if (stopped) {
      const cur = bike.footSide ?? 1, up = (bike.footDown ?? 0) < 0.05;
      const curFree = cur !== 0 && (cur === offSide || sideFree(cur));
      if (up && !curFree) bike.footSide = offSide;
      footOn = (bike.footSide ?? 1) !== 0 && (up ? true : curFree);
    } else if ((bike.footDown ?? 0) < 0.05) bike.footSide = 1;
    bike.footDown = (bike.footDown ?? 0) + ((footOn ? 1 : 0) - (bike.footDown ?? 0)) * (1 - Math.exp(-(footOn ? 7 : 10) * dt));
    const parkLean = bike.action === "mount" ? PARK_LEAN * (1 - Math.min(1, tA / MOUNT_WALK)) : bike.action === "dismount" ? 0 : PARK_LEAN;
    // Riding, the bike leans into the turn by how hard it's turning (the sideways pull, speed × turn rate), less than
    // a real bike would and never past RIDE_LEAN_MAX, building up gradually while the turn is held.
    {
      const yawRate = bike.riding && !bike.action ? Math.max(-1, Math.min(1, turnRate.current)) * bike.speed / scooterTurnRadius(bike.speed) : 0;
      const pull = bike.speed * yawRate, fade = Math.min(1, Math.abs(bike.speed) / 8);
      const target = -Math.sign(pull) * Math.min(RIDE_LEAN_MAX, Math.atan(Math.abs(pull) / 9.8) * 0.55 * fade);
      rideLean.current += (target - rideLean.current) * (1 - Math.exp(-(Math.abs(target) > Math.abs(rideLean.current) ? 2.2 : 3.5) * dt));
    }
    const desiredLean = bike.fallen ? (1 - lift * lift * (3 - 2 * lift)) * -Math.PI / 2 * bike.fallSide : bike.riding && !bike.action ? rideLean.current * (1 - bike.footDown) + Math.min(FOOT_LEAN_MAX, Math.max(FOOT_LEAN, bike.footLean ?? FOOT_LEAN)) * bike.footDown * ((bike.footSide ?? 1) || 1) : bike.riding ? 0 : parkLean - bike.tip;
    if (bike.snapLean) { bike.snapLean = false; lean.current = desiredLean; }
    lean.current += (desiredLean - lean.current) * (1 - Math.exp(-9 * dt));
    bike.lean = lean.current;
    if (root.current && tumble.current) { root.current.visible = bike.id !== null; root.current.position.copy(bike.pos); root.current.position.y += 0.55; root.current.quaternion.copy(tumbleQ); root.current.translateY(-0.55); }
    else if (root.current) { root.current.visible = bike.id !== null; root.current.position.copy(bike.pos); root.current.position.y += leanLift(lean.current); root.current.rotation.set(-(bike.pitch ?? 0) * (bike.fallen ? 1 - lift : 1), bike.yaw, lean.current + (bike.roll ?? 0) * (1 - lift), "YXZ"); }
    const body = bodyRef.current;
    // (While it tumbles its own body does the colliding: the usual one waits out of the way.)
    if (body && tumble.current) body.setNextKinematicTranslation({ x: bike.pos.x, y: -1000, z: bike.pos.z });
    else if (body) {
      body.setNextKinematicTranslation({ x: bike.pos.x, y: bike.pos.y + leanLift(lean.current), z: bike.pos.z });
      body.setNextKinematicRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(-(bike.pitch ?? 0) * (bike.fallen ? 1 - lift : 1), bike.yaw, lean.current + (bike.roll ?? 0) * (1 - lift), "YXZ")));
    }
  });
  return <>
    <group ref={root}><ScooterModel state={state} frontRef={(el) => { front.current = el; }} /></group>
    <InteractionPrompt state={state} sample={() => ({ visible: state.scooter.promptVisible, x: state.scooter.pos.x, y: state.scooter.pos.y + 0.65, z: state.scooter.pos.z, time: state.simulationTime, box: footBox(scooterFootprint(state.scooter.pos.x, state.scooter.pos.z, state.scooter.yaw, state.scooter.fallen, state.scooter.fallSide), state.scooter.pos.y, state.scooter.fallen ? 0.55 : 1.2) })} />
  </>;
}
/**
 * Whether you hold the key that starts this bike: your own (alone, or the one you brought to a room), or — a room
 * bike someone else brought — that bike's key, handed to you (`bikeKey:@<their account>~<bike id>`).
 */
export function hasBikeKey(state: GameState, id: string | null) {
  const inv = state.life.inventory;
  if (id === null || id === "own" || id === state.myUid || !state.myUid) return inv.includes(bikeKeyOf(state.life.bikeId));
  const bid = state.bikeIds.get(id);
  return bid !== undefined ? inv.includes(`bikeKey:@${id}~${bid}`) : inv.some((k) => typeof k === "string" && k.startsWith(`bikeKey:@${id}~`));
}
