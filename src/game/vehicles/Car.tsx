// The cars you own (life.cars) in the world: each drawn from its model (carModel.ts), solid (a kinematic Rapier box
// for the camera and ragdolls; a footprint for people on foot), with its doors, wheels, lights and springs. The car
// key (inventory "carKey") held in the hand: E unlocks, L locks (the lights flash). Unlocked, every door has an E:
// you walk up behind it, open it by the handle, get in (vehicles/carMoves.ts) and shut it from inside. In the
// driver's seat: Enter starts and stops the engine, P puts it in Park (and out), W/S/A/D (or the touch buttons, or
// the joystick) drive. E gets out (stopped). Player.tsx poses the body from `run.pose` in the car's frame.

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { alsoView } from "../viewCull";
import { quality } from "../quality";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { aimBox } from "../aim";
import { InteractionPrompt } from "../InteractionPrompt";
import { GARAGE, garageGround } from "../garage";
import { WATER_Y, waterAt } from "../terrain";
import { carCrashDamage, circleBoxPush, floorHeight, footprintBlocked, MPH_TO_MPS, scooterFootprint, stickDrive, VEHICLE_MASS, WORLD_HALF, type SolidBox } from "../config";
import { carMass, crash, type CrashBody } from "./crash";
import { holding, handsFullMessage } from "../handsHeld";
import { heldKind } from "../invRuntime";
import { addItem, isItemKind, removeItem, type ItemKind } from "../inventory";
import { hitByVehicle, solidBikes, toast, type CarRun, type GameState, type VehicleSolid } from "../state";
import { carGid, carKeyOf, type OwnedCar } from "../life";
import { buildCar, carHulls, carSpec, needleAngle, type BuiltCar } from "./carModel";
import { CAR_BRAKE, CAR_ROLL, DRIVE, GRAVITY, NEUTRAL, PARK, REVERSE, SLOPE_ROLLS, shiftGear, wheelGround, carSpeed, carSteer, shownSteer, SHOW_LOCK, carYawStep, doorDrive, IN_SECONDS, pitchFromForces, spring, cornerRoll, offRoadGrip, paved } from "./carDrive";
import { inKeys, outsideSpot as doorSpot, posePath, seatedPose as carSeated, stand, SWIM_OUT, SWIM_OUT_FLOAT, swimOutPose, swimOutSpot } from "./carMoves";
import { BUGGY_IN, buggyOutside, buggyPose, buggySeated } from "./buggyMoves";
// (The buggy has no doors: its own spot beside each seat, its own move in and out, its own seated poses.)
// (Nor has a kart: the driver steps in from the left over the side pod, and sits with the feet on the pedals.)
/** Which side of a kart its driver got in from (1 left, −1 right): out the same side. */
const kartSide = new WeakMap<object, number>();
const outsideSpot = (b: BuiltCar, i: number, side = 1) => (b.spec.kart ? kartOutside(side) : b.spec.buggy ? buggyOutside(i) : doorSpot(b, i));
const seatedPose = (b: BuiltCar, i: number, turn = 0, worn: readonly number[] = []) => (b.spec.kart ? kartSeated(turn, worn) : b.spec.buggy ? buggySeated(b, i, turn) : carSeated(b, i, turn));
import { KART_IN, kartInPose, kartOutside } from "./kartMoves";
import { kartSeated } from "./kart";
import { isKartModel } from "./kartBuild";
import { dressMessage } from "../kartRules";
import { inKartRace, strappedIn, trackClosed } from "../kartState";
import { circuitStrapped, inCircuitRace } from "../circuitRuntime";
import { CIRCUIT, fenceSlide, onPad } from "../circuit";
import { barrierSlide, inKartClub, toClub, fromClub, KART_CLUB, nearestOnTrack, pointAt } from "../karting";
/** How quickly a kart over the finish line slows to a stop by itself (m/s²). */
const COAST_DECEL = 4.5;
import { withHelmet } from "../helmet";
import { walkUp } from "./bikeMount";
import { headGlowOpacity } from "./lampGlow";
import { DRIFT_MIN, driftStep, startDrift } from "./drift";
import { Dust, DustTrails, DUST_EVERY, puffDust } from "./Dust";
import { TireTracks } from "./TireTracks";
import { keepBed } from "./beds";
import { isTrunkThing, type TrunkThing } from "./trunkThings";
import { deckY, fitsDeck, followHitch, fromTrailer, hitchOf, inLane, keepOnDeck, onDeck, RAMP_SECONDS, rampBox, readCarried, readTrailerWire, toTrailer, towPull, trailerBehind, trailerBox, trailerSolids, trailerSurface, trailerWire, TRAILER, type TrailerState } from "./trailer";
import { buildTrailer, type BuiltTrailer } from "./trailerModel";
import { atBoot, stepTrunk, trunkDistance, trunkE, trunkSign, trunkUsable, TrunkItems, sendTrunkOp, type TrunkCar } from "./Trunk";
/** As far as traffic's headlights reach (Traffic HEADLIGHT_REACH). */
const HEADLIGHT_REACH = 130;

/** Membership: cars (0x0008); they never touch traffic's bodies (0x0004), like bikes. */
// (Traffic's bodies, group 0x4, meet it too: a car is solid to them by its own shape.)
const CAR_GROUPS = (0x0008 << 16) | 0xffff;
/** How near the spot behind a door (m) E reaches; how slow the car must be to get out (m/s); hitting a person faster than this knocks them down. */
const REACH = 1.45, OUT_SPEED = 0.8, KNOCK = 4.5;
const MPH = 2.236936;
const pitched = new THREE.Euler();

function runOf(c: OwnedCar): CarRun {
  return {
    model: c.model, pos: new THREE.Vector3(c.x, c.y, c.z), yaw: c.yaw, speed: 0, steer: 0, spin: 0, engine: false, park: c.park, gear: c.park ? 0 : 2, locked: c.locked,
    braking: false, accel: 0, doors: [0, 0, 0, 0], seat: null, act: null, susp: { h: c.y, hv: 0, p: 0, pv: 0, r: 0, rv: 0 }, flashUntil: 0, view: null, pose: null, lid: 0,
    ...(c.flood !== undefined ? { flood: c.flood } : {}),
    ...(c.trailer ? { trailer: trailerBehind(carSpec(c.model), c.x, c.z, c.yaw, c.y, Math.atan2(Math.sin(c.trailer.yaw - c.yaw), Math.cos(c.trailer.yaw - c.yaw)), c.trailer.ramp) } : {}),
  };
}

// ----- trailers (pickups': vehicles/trailer.ts) -----
/** A car's own id among yours ("" for the first car): what a carried car names its truck by. */
const carRef = (c: OwnedCar | undefined) => c?.id ?? "";
/** Every trailer this frame — yours (truck index) and other players' (truck −1, eased as drawn) — by its truck's id
 * across the room (gid), for the ground under your cars, keeping them on a deck and carrying them. */
const trailersNow: { truck: number; t: TrailerState; gid: string }[] = [];
/** Which of state.carBoxes are trailers (their body or their ramp), whose (own truck index; −1 another player's), and the trailer. */
const trailerBoxes = new Map<number, { truck: number; t: TrailerState }>();
/** Other players' trailers as drawn here (eased), by their truck's gid; whether each last had its ramp down. */
const remoteTrailerAt = new Map<string, TrailerState>();
const remoteWant = new Map<string, number>();
/** Your cars carried on a trailer that has gone (its player left): since when (s), so the car is let go after a while. */
const carrierLost = new Map<number, number>();
/** The truck (index) carrying car i on its trailer, or −1 (your own trucks). */
function carrierOf(state: GameState, i: number) {
  const on = state.life.cars[i]?.on;
  if (!on || on.car.includes("~")) return -1;
  return state.life.cars.findIndex((c, j) => j !== i && !!c.trailer && carRef(c) === on.car);
}
/** Your truck by its gid (not lent out), or −1. */
const ownByGid = (state: GameState, gid: string, not = -1) => state.life.cars.findIndex((c, j) => j !== not && !!c.trailer && !state.lent.has(j) && carGid(state.myUid ?? "", c) === gid);
/** A truck's trailer by its gid: yours, or another player's as drawn here. */
function trailerByGid(state: GameState, gid: string, not = -1): TrailerState | null {
  const j = ownByGid(state, gid, not);
  return j >= 0 ? state.cars[j]?.trailer ?? null : remoteTrailerAt.get(gid) ?? null;
}
/** The trailer car i stands carried on (yours or another player's), or null. */
function carrierTrailer(state: GameState, i: number): TrailerState | null {
  const on = state.life.cars[i]?.on;
  if (!on) return null;
  if (on.car.includes("~")) return trailerByGid(state, on.car, i);
  const k = carrierOf(state, i);
  return k >= 0 ? state.cars[k]?.trailer ?? null : null;
}
/** What your car i is carried on, as others name it: "gid|lx|lz|ryaw" (CarWire [20]), or "". */
function carriedWire(state: GameState, i: number) {
  const on = state.life.cars[i]?.on;
  if (!on) return "";
  const k = on.car.includes("~") ? -1 : carrierOf(state, i);
  const gid = on.car.includes("~") ? on.car : k >= 0 ? carGid(state.myUid ?? "", state.life.cars[k]!) : "";
  return gid ? [gid, ...[on.lx, on.lz, on.ryaw].map((n) => Math.round(n * 1000) / 1000)].join("|") : "";
}
/** The car riding on your truck i's trailer (yours, or another player's), for how much it slows the truck. */
function loadOn(state: GameState, i: number): string | null {
  const ref = carRef(state.life.cars[i]), gid = carGid(state.myUid ?? "", state.life.cars[i]!);
  const own = state.life.cars.find((c, j) => j !== i && (c.on?.car === ref || c.on?.car === gid));
  if (own) return own.model;
  for (const [, rows] of state.remoteCars) for (const w of rows) if (w[0] && readCarried(w[20])?.gid === gid) return w[0];
  return null;
}
/** The highest deck or ramp of any trailer under (x, z) (not truck `except`'s own), or null. */
function trailerGround(x: number, z: number, except: number): number | null {
  let best: number | null = null;
  for (const { truck, t } of trailersNow) {
    if (truck === except && truck >= 0) continue;
    const h = trailerSurface(t, x, z);
    if (h !== null && (best === null || h > best)) best = h;
  }
  return best;
}

/** A point of the car's figure frame (x forward, y up, z right) in the world, flat (ignoring the springs' tilt). */
export function carToWorld(run: CarRun, x: number, y: number, z: number, out = new THREE.Vector3()) {
  const fx = Math.sin(run.yaw), fz = Math.cos(run.yaw), rx = -Math.cos(run.yaw), rz = Math.sin(run.yaw);
  return out.set(run.pos.x + fx * x + rx * z, run.pos.y + y, run.pos.z + fz * x + rz * z);
}
/** The car's footprint (hz along its heading). */
export function carBox(run: CarRun, spec = carSpec(run.model)): SolidBox {
  return { x: run.pos.x, z: run.pos.z, hx: spec.W / 2, hz: spec.L / 2 + 0.03, yaw: run.yaw };
}
/**
 * What traffic sees of a car: points along its whole outline (its middle line and both sides, nose to tail), so a
 * car standing across a lane, or only partly in one, is seen wherever its body is — not just its middle line.
 */
function outlineSpots(state: GameState, key: string, x: number, z: number, yaw: number, L: number, W: number, speed: number) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
  for (const a of [-0.48, -0.24, 0, 0.24, 0.48]) for (const c of [-0.5, 0, 0.5]) {
    const f = a * L, r = c * W;
    state.carSpots.push({ key: `${key}:${a}:${c}`, x: x + fx * f + rx * r, z: z + fz * f + rz * r, speed, cx: x, cz: z, across: Math.hypot(L, W) / 2 });
  }
}
/** The car you're driving (in the driver's seat, not getting in or out). */
export const drivingCar = (s: GameState) => { const r = s.inAuto !== null ? s.cars[s.inAuto] : undefined; return r && r.seat === 0 && !r.act ? r : null; };
/** The car you're sitting in (any seat, not getting in or out). */
export const seatedCar = (s: GameState) => { const r = s.inAuto !== null ? s.cars[s.inAuto] : undefined; return r && r.seat !== null && !r.act ? r : null; };
export const carMph = (s: GameState) => { const r = drivingCar(s); return r ? Math.abs(r.speed) * MPH : 0; };

/** How fast a pushed car rolls (m/s): walking into it, running into it. */
const CAR_PUSH = 0.7, CAR_PUSH_RUN = 1.1;

// ----- crashes -----
/** How fast tyres scrub off a sideways knock (m/s²). */
const KICK_SCRUB = 6;
/** Whose car each of state.carBoxes is (own cars by index, other players' by peer and index; null: fixed). */
type Who = { own: number } | { peer: string; i: number } | null;
const boxWho: Who[] = [];
/** When each car last took a knock from each traffic vehicle (seconds), so one touch counts once. */
const hitAt = new Map<string, number>();
function carBody(run: CarRun, spec: ReturnType<typeof carSpec>): CrashBody {
  const k = run.kick;
  return { m: carMass(spec.L, spec.W), L: spec.L, W: spec.W, x: run.pos.x, z: run.pos.z, vx: Math.sin(run.yaw) * run.speed + (k?.vx ?? 0), vz: Math.cos(run.yaw) * run.speed + (k?.vz ?? 0) };
}
function vehicleBody(v: VehicleSolid): CrashBody {
  const L = v.box.hz * 2, W = v.box.hx * 2;
  return { m: v.kind === "car" || v.kind === "taxi" ? carMass(L, W) : VEHICLE_MASS[v.kind], L, W, x: v.box.x, z: v.box.z, vx: v.vx ?? 0, vz: v.vz ?? 0 };
}
function whoBody(state: GameState, who: NonNullable<Who>): CrashBody | null {
  if ("own" in who) { const r = state.cars[who.own]; return r ? carBody(r, carSpec(r.model)) : null; }
  const w = state.remoteCars.get(who.peer)?.[who.i];
  if (!w || !w[0]) return null;
  const spec = carSpec(w[0]);
  return { m: carMass(spec.L, spec.W), L: spec.L, W: spec.W, x: w[1], z: w[3], vx: 0, vz: 0 };
}
/** A drift over (or cut short): the car runs on along its body at its forward speed; what's left sideways is a
 * slide its tyres scrub away (run.kick). */
function endDrift(run: CarRun) {
  const d = run.drift; if (!d) return;
  const vx = Math.sin(d.dir) * d.v, vz = Math.cos(d.dir) * d.v, fx = Math.sin(run.yaw), fz = Math.cos(run.yaw);
  run.speed = vx * fx + vz * fz;
  const lx = vx - fx * run.speed, lz = vz - fz * run.speed;
  if (Math.hypot(lx, lz) > 0.1) run.kick = { vx: (run.kick?.vx ?? 0) + lx, vz: (run.kick?.vz ?? 0) + lz, spin: run.kick?.spin ?? 0 };
  delete run.drift;
}
/** A kart's slide holds this long by itself (s), and ends after this long going straight (s). */
const KART_HOLD = 1.5, KART_STRAIGHT = 2;
/** A change of velocity (world, m/s) and turn on a car: along its length it's its speed, across it a slide. */
export function kickCar(run: CarRun, dvx: number, dvz: number, spin: number) {
  const fx = Math.sin(run.yaw), fz = Math.cos(run.yaw), k = run.kick;
  const vx = fx * run.speed + (k?.vx ?? 0) + dvx, vz = fz * run.speed + (k?.vz ?? 0) + dvz;
  run.speed = vx * fx + vz * fz;
  run.kick = { vx: vx - fx * run.speed, vz: vz - fz * run.speed, spin: (k?.spin ?? 0) + spin };
}
/** A crash's thump: the body pitches by the change of speed along it (onto its front wheels when stopped going
 * forward) and the one at the wheel is hurt by how fast it closed (carCrashDamage: none at 25 mph, all at 70). */
function crashed(state: GameState, run: CarRun, index: number, closing: number, along: number) {
  run.susp.pv += Math.sign(along) * Math.min(2.6, Math.abs(along) * 0.12);
  run.susp.hv -= Math.min(0.8, Math.abs(along) * 0.04);
  // (Strapped into a kart in a race: helmet and seatbelt on, a crash never hurts.)
  if (state.inAuto !== index || strappedIn(state) || circuitStrapped(state)) return;
  const dmg = carCrashDamage(closing / MPH_TO_MPS);
  if (dmg > 0) hitByVehicle(state, performance.now(), dmg);
}
/** Another player's car crashed into one of ours (rooms): it takes the knock they worked out. */
export function carKnocked(state: GameState, i: number, vx: number, vz: number, spin: number, mph: number) {
  const run = state.cars[i];
  if (!run) return;
  kickCar(run, vx, vz, spin);
  crashed(state, run, i, mph * MPH_TO_MPS, vx * Math.sin(run.yaw) + vz * Math.cos(run.yaw));
}
const keyHeld = (s: GameState, i: number) => heldKind(s) === carKeyOf(s.life.cars[i]);
// (A kart needs no key: it's yours, or the club's in a race.)
const hasKey = (s: GameState, i: number) => isKartModel(s.life.cars[i]?.model) || s.life.inventory.includes(carKeyOf(s.life.cars[i]));
/** The key is in the car (left in it with the engine running): anyone at the wheel can drive it, and takes it. */
const keyInCar = (s: GameState, i: number) => s.life.cars[i]?.keyIn === true;
const busy = (s: GameState) => !!(s.accident || s.health <= 0 || s.bench || s.script || s.seat || s.interior || s.level || s.pillion || s.scooter.riding || s.scooter.action || s.home);

/** What's worn now, for a kart's pedals (the helmet while strapped in for a race doesn't change the feet). */
const wornNow = (s: GameState) => (strappedIn(s) ? withHelmet(s.life.wearing, 0) : s.life.wearing);
/** The door you'd use: the nearest seat whose spot behind its door is within reach. */
function doorAt(s: GameState, run: CarRun): { seat: number; d: number; side: number } | null {
  if (!run.view) return null;
  let best: { seat: number; d: number; side: number } | null = null;
  // (A kart has no doors: either side of its seat.)
  const sides = run.view.built.spec.kart ? [1, -1] : [1];
  for (let i = 0; i < run.view.built.seats.length; i++) for (const side of sides) {
    const o = outsideSpot(run.view.built, i, side), w = carToWorld(run, o.x, 0, o.z);
    const d = Math.hypot(w.x - s.pos.x, w.z - s.pos.z);
    if (d < REACH && (!best || d < best.d)) best = { seat: i, d, side };
  }
  return best;
}

/** Standing behind a trailer, by its ramp. */
function nearRamp(s: GameState, t: TrailerState) {
  const [lx, lz] = toTrailer(t, s.pos.x, s.pos.z);
  return lx > TRAILER.DR - TRAILER.RAMP - 0.8 && lx < TRAILER.DR + 0.4 && Math.abs(lz) < TRAILER.DW + 0.5 && Math.abs(s.pos.y - t.y) < 1.5;
}
/**
 * Whether car `me`, moving to (x, z) facing `yaw`, may pass box i: the truck isn't stopped by its own trailer nor by
 * the car on it; a car lined up with a trailer drives up its lowered ramp onto the deck (and stays on it).
 */
function letsThrough(s: GameState, me: number, i: number, x: number, z: number, yaw: number) {
  const tr = trailerBoxes.get(i);
  if (tr === undefined) return i < s.cars.length && carrierOf(s, i) === me;
  if (tr.truck === me) return true;
  const t = tr.t;
  const [lx, lz] = toTrailer(t, x, z), ry = yaw - t.yaw;
  return Math.abs(Math.cos(ry)) > Math.cos(0.5) && Math.abs(lz) < TRAILER.DW - 0.2 && (t.ramp > 0.9 || lx > TRAILER.DR);
}
/** A car as the others in a room see it: model, x, body height, z, yaw, pitch, roll, steer, wheel turn, the four
 * doors (0..1), engine on, braking. Sent ~10×/s while anything changes (RoomScene `cars`). */
export type CarWire = [string, number, number, number, number, number, number, number, number, number, number, number, number, 0 | 1, number, number?, string?, string?, number?, string?, string?];
const r3 = (n: number) => Math.round(n * 1000) / 1000;
export function carsWire(state: GameState): CarWire[] {
  // ([17] the car's id across the room, [18] 1 locked + 2 Park, [19] its trailer (trailerWire) or "". A car lent to whoever holds its key goes out with
  // no model: they send it now, and nobody draws it twice.)
  return state.cars.map((c, i) => [state.lent.has(i) ? "" : c.model, r3(c.pos.x), r3(c.susp.h), r3(c.pos.z), r3(c.yaw), r3(c.susp.p), r3(c.susp.r), r3(c.show ?? c.steer), r3(c.spin % (Math.PI * 2)), r3(c.doors[0]), r3(c.doors[1]), r3(c.doors[2]), r3(c.doors[3]), c.engine ? 1 : 0, (c.braking ? 1 : 0) + (c.engine && (c.gear === REVERSE || c.speed < -0.3) ? 2 : 0), r3(c.lid), (state.life.cars[i]?.trunk ?? []).join(","), state.life.cars[i] ? carGid(state.myUid ?? "", state.life.cars[i]!) : "", (c.locked ? 1 : 0) + (c.park ? 2 : 0), c.trailer ? trailerWire(c.trailer) : "", carriedWire(state, i)]);
}
export function isCarWire(v: unknown): v is CarWire[] {
  return Array.isArray(v) && v.every((r) => Array.isArray(r) && r.length >= 15 && typeof r[0] === "string" && r.slice(1, 13).every((n) => typeof n === "number" && Number.isFinite(n)));
}
/** Whether others should hide the body in a car: never — it always shows in its seat (kept for older peers). */
export const hiddenInCar = (_s: GameState) => false;

/** state.cars kept one per owned car (life.cars), in the same order. */
function syncCars(state: GameState) {
  const life = state.life.cars;
  while (state.cars.length < life.length) state.cars.push(runOf(life[state.cars.length]!));
  if (state.cars.length > life.length) state.cars.length = life.length;
}

export function Cars({ state }: { state: GameState }) {
  syncCars(state);
  const [count, setCount] = useState(state.cars.length);
  const [remoteKeys, setRemoteKeys] = useState("");
  // (Each car's view is keyed by its place, model and whose it is, so a borrowed car coming and going never hands
  // one car's model to another.)
  const [viewKeys, setViewKeys] = useState("");
  // (Engine sign: shown until Enter has been pressed once, on this device.)
  useEffect(() => { try { state.carHintDone = localStorage.getItem("bellmont-engine-hint") === "1"; } catch { /* private mode */ } }, [state]);
  useFrame(() => {
    const life = state.life.cars;
    syncCars(state);
    if (count !== state.cars.length) setCount(state.cars.length);
    // What traffic and people on foot see of them.
    state.carSpots.length = 0; state.carBoxes.length = 0; boxWho.length = 0;
    state.cars.forEach((run, i) => {
      const spec = carSpec(run.model), b = carBox(run, spec);
      // (Lent to whoever holds its key: they draw it and make it solid; here it's out of the way, index kept.)
      boxWho.push(state.lent.has(i) ? null : { own: i });
      if (state.lent.has(i)) { state.carBoxes.push({ ...b, x: 1e6, z: 1e6 }); return; }
      state.carBoxes.push(b);
      outlineSpots(state, `car${i}`, run.pos.x, run.pos.z, run.yaw, spec.L, spec.W, run.speed);
      // Kept in the save as it is.
      const own = life[i]; if (own) { own.x = run.pos.x; own.y = run.pos.y; own.z = run.pos.z; own.yaw = run.yaw; own.locked = run.locked; own.park = run.park; own.model = run.model; if (run.flood !== undefined) own.flood = run.flood; if (run.trailer) own.trailer = { yaw: run.trailer.yaw, ramp: run.trailer.want }; }
    });
    // Other players' cars (rooms): solid, and seen by traffic.
    for (const [peer, rows] of state.remoteCars) rows.forEach((w, i) => {
      if (!w[0]) return;
      const spec = carSpec(w[0]);
      state.carBoxes.push({ x: w[1], z: w[3], hx: spec.W / 2, hz: spec.L / 2 + 0.03, yaw: w[4] }); boxWho.push({ peer, i });
      outlineSpots(state, `rc${peer}:${i}`, w[1], w[3], w[4], spec.L, spec.W, 0);
    });
    // Trailers: solid to people on foot, other cars and traffic (their deck and ramp are ground for your cars).
    trailersNow.length = 0; trailerBoxes.clear();
    // (Each trailer is two boxes: its body, and its ramp while that's down — the ramp is solid too.)
    const addTrailer = (truck: number, t: TrailerState, key: string) => {
      for (const b of [trailerBox(t), rampBox(t)]) {
        if (!b) continue;
        trailerBoxes.set(state.carBoxes.length, { truck, t }); state.carBoxes.push(b); boxWho.push(null);
      }
      const b = trailerBox(t);
      outlineSpots(state, key, b.x, b.z, b.yaw, b.hz * 2, b.hx * 2, 0);
    };
    state.cars.forEach((run, i) => {
      if (!run.trailer || state.lent.has(i)) return;
      trailersNow.push({ truck: i, t: run.trailer, gid: carGid(state.myUid ?? "", life[i]!) });
      addTrailer(i, run.trailer, `tr${i}`);
    });
    for (const [peer, rows] of state.remoteCars) rows.forEach((w, i) => {
      const gid = typeof w[17] === "string" ? w[17] : "";
      const t = w[0] ? (gid ? remoteTrailerAt.get(gid) : undefined) ?? readTrailerWire(w[19]) : null;
      if (!t) return;
      trailersNow.push({ truck: -1, t, gid });
      addTrailer(-1, t, `rtr${peer}:${i}`);
    });
    const keys = [...state.remoteCars].flatMap(([peer, rows]) => rows.flatMap((w, i) => (w[0] ? [`${peer}|${i}|${w[0]}`] : []))).join(",");
    const ownKeys = state.cars.map((r, i) => `${i}:${r.model}:${state.life.cars[i]?.from ?? ""}`).join(",");
    if (ownKeys !== viewKeys) setViewKeys(ownKeys);
    if (keys !== remoteKeys) setRemoteKeys(keys);
  }, -0.975);
  // Cars carried on a trailer: put on its deck where they stand there, after every car (and so every truck) has
  // moved this frame — exactly with the trailer, never a frame behind.
  useFrame(() => {
    // Another player's trailer folding its ramp up with a car of yours wholly on its deck carries it; lowering it
    // lets it go. (Your own trucks' ramps do this when you press E.)
    for (const { truck, t, gid } of trailersNow) {
      if (truck >= 0 || !gid) continue;
      const was = remoteWant.get(gid);
      remoteWant.set(gid, t.want);
      if (was === 1 && t.want === 0) state.cars.forEach((c, j) => {
        const own = state.life.cars[j];
        if (!own || own.on || state.lent.has(j) || own.trailer) return;
        const at = onDeck(t, c.pos.x, c.pos.z, c.yaw), cs = carSpec(c.model);
        if (at && fitsDeck(at, cs.L, cs.W)) own.on = { car: gid, lx: at.lx, lz: at.lz, ryaw: at.ryaw };
      });
    }
    state.cars.forEach((run, i) => {
      const own = state.life.cars[i], on = own?.on;
      if (!on) return;
      const t = carrierTrailer(state, i);
      if (on.car.includes("~") && ownByGid(state, on.car, i) < 0) {
        // (On another player's trailer: let go when its ramp comes down, or a while after it's gone.)
        if (t?.want === 1) { delete own.on; carrierLost.delete(i); return; }
        if (!t) { const since = carrierLost.get(i) ?? state.elapsed; carrierLost.set(i, since); if (state.elapsed - since > 3) { delete own.on; carrierLost.delete(i); } return; }
        carrierLost.delete(i);
      }
      if (!t) { delete own.on; return; }
      const [x, z] = fromTrailer(t, on.lx, on.lz), y = deckY(t, on.lx, on.lz), c = Math.cos(on.ryaw);
      run.pos.set(x, y, z); run.yaw = t.yaw + on.ryaw; run.speed = 0;
      run.susp.h = y; run.susp.hv = 0; run.susp.p = t.pitch * c; run.susp.pv = 0; run.susp.r = t.roll * c; run.susp.rv = 0;
      delete run.kick; delete run.drift; run.air = false; run.vy = 0;
      const v = run.view;
      if (v?.outer && v.tilt) { v.outer.position.set(x, y, z); v.outer.rotation.y = run.yaw; v.tilt.rotation.set(run.susp.r, 0, run.susp.p, "XYZ"); v.outer.updateMatrixWorld(true); }
    });
  }, -0.969);
  // (What was pressed for a car and not used by one is let go.)
  useFrame(() => { state.carEngineQueued = false; state.carParkQueued = false; state.carLockQueued = false; state.carGearStep = 0; state.carGearTo = null; }, -0.96);
  return <>
    <Dust />
    <DustTrails state={state} />
    <TireTracks state={state} />
    {viewKeys.split(",").filter(Boolean).slice(0, Math.min(count, state.cars.length)).map((k, i) => <CarView key={k} state={state} index={i} />)}
    {remoteKeys.split(",").filter(Boolean).map((k) => { const [peer, i, model] = k.split("|"); return <RemoteCarView key={k} state={state} peer={peer!} index={Number(i)} model={model!} />; })}
  </>;
}

function CarView({ state, index }: { state: GameState; index: number }) {
  const { world, rapier } = useRapier();
  const run0 = state.cars[index]!;
  const built = useMemo<BuiltCar>(() => buildCar(carSpec(run0.model)), [run0.model]);
  const outer = useRef<THREE.Group>(null), tilt = useRef<THREE.Group>(null);
  useEffect(() => () => built.dispose(), [built]);
  // Its trailer, if it has one (made when first needed: the model file is in by then).
  const trailerHold = useRef<THREE.Group>(null), trailerView = useRef<BuiltTrailer | null>(null);
  useEffect(() => () => { trailerView.current?.dispose(); trailerView.current = null; }, [built]);
  const bodyRef = useRef<ReturnType<typeof world.createRigidBody> | null>(null);
  useEffect(() => {
    const run = state.cars[index]!, b = built.box;
    const body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(run.pos.x, run.pos.y, run.pos.z));
    body.userData = "car";
    // (Its body and cabin as they're shaped, in the figure frame, turned with the car: a person thrown onto it lands
    // on the hood, the roof or the boot.)
    for (const h of carHulls(built.spec)) { const d = rapier.ColliderDesc.convexHull(h); if (d) world.createCollider(d.setFriction(0.9).setCollisionGroups(CAR_GROUPS), body); }
    void b;
    bodyRef.current = body;
    return () => { try { if (body.isValid()) world.removeRigidBody(body); } catch { /* the world is gone */ } bodyRef.current = null; };
  }, [world, rapier, built, state, index]);
  const tmp = useMemo(() => ({ q: new THREE.Quaternion(), e: new THREE.Euler(), m: new THREE.Matrix4(), v: new THREE.Vector3(), accel: 0, lastStop: 0 }), []);
  // The shapes it meets walls with: its body and cabin hulls (the solid shape others meet), cut off below 0.45 m so
  // kerbs and wheel stops are left to the wheels.
  // (The trailer's body and its ramp as boxes, for what they run into.)
  const trailerShapes = useMemo(() => trailerSolids(trailerBehind(built.spec, 0, 0, 0)).map((b) => new rapier.Cuboid(b.hl, b.hh, b.hw)), [rapier, built]);
  const wallShapes = useMemo(() => carHulls(built.spec).flatMap((h) => {
    const p = new Float32Array(h);
    for (let i = 1; i < p.length; i += 3) p[i] = Math.max(p[i]!, 0.45);
    const sh = rapier.ColliderDesc.convexHull(p)?.shape;
    return sh ? [sh] : [];
  }), [built, rapier]);
  // Its boot for the trunk code (vehicles/Trunk.tsx): yours while the key is in your inventory.
  const tcar = useMemo<TrunkCar>(() => {
    const run = () => state.cars[index]!;
    return {
      get pos() { return run().pos; }, get yaw() { return run().yaw; }, get speed() { return run().speed; }, get lid() { return run().lid; },
      get mine() { return hasKey(state, index) || keyInCar(state, index); },
      setLid: (k) => { run().lid = k; },
      items: () => state.life.cars[index]?.trunk ?? [],
      put: (k) => { const c = state.life.cars[index]; if (c) (c.trunk ??= []).push(k); },
      take: (k) => { const t = state.life.cars[index]?.trunk; const i = t ? t.lastIndexOf(k) : -1; if (t && i >= 0) t.splice(i, 1); },
    };
  }, [state, index]);
  // The headlights' real light on the road ahead (like traffic's and the bike's): mounted always, shown at night
  // (so the night's light count never changes), lit while the engine runs.
  const beam = useRef<THREE.SpotLight>(null);
  const beamTarget = useMemo(() => new THREE.Object3D(), []);
  // Mirrors: one rear view drawn each frame while you sit in this car; the three glasses show their own crops of it
  // (carModel mirror()). It's drawn into a corner of the screen itself, just before the frame (which then paints
  // over it), and copied into the mirrors' picture: drawn like the screen, it uses the very shaders already built
  // for the screen — drawing into a separate picture needed a second set for everything in view, built the first
  // time you sat in, which froze the game for a couple of seconds.
  const { gl, scene } = useThree();
  const rear = useMemo(() => {
    const tex = new THREE.FramebufferTexture(480, 160);
    // (A copy of the screen can only go into a plain 8-bit picture — an sRGB one refuses the copy and stayed
    // black — so it holds the screen's colours as they are, and the glass shows them unchanged: no conversion.)
    tex.colorSpace = THREE.NoColorSpace;
    const cam = new THREE.PerspectiveCamera(42, 3, 0.15, 150);
    return { tex, cam, on: false, frame: 0, v: new THREE.Vector3(), t: new THREE.Vector3(), at: new THREE.Vector2(0, 0), size: new THREE.Vector2(), vp: new THREE.Vector4() };
  }, []);
  useEffect(() => {
    const m = built.mirrors.mat; m.map = rear.tex; m.toneMapped = false;
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace("#include <colorspace_fragment>", ""); };
    m.customProgramCacheKey = () => "screen-copy"; m.needsUpdate = true;
    return () => { m.map = null; rear.tex.dispose(); };
  }, [built, rear]);
  useFrame(() => {
    const run = state.cars[index], on = !!run && state.inAuto === index && run.seat !== null;
    if (on !== rear.on) { rear.on = on; built.mirrors.mat.color.setHex(on ? 0xffffff : 0x5d6873); alsoView(on ? rear.cam : null); }
    // (A second picture of the scene costs about as much as the screen's own: drawn every third frame — every sixth
    // on Low — and only 150 m back, so getting in a car doesn't slow the game down.)
    if (!on || rear.frame++ % (quality().detail < 1 ? 6 : 3)) return;
    const L2 = built.spec.L / 2, c = built.spec;
    built.group.updateMatrixWorld();
    rear.cam.position.copy(built.group.localToWorld(rear.v.set(-L2 - 0.05, c.belt + 0.32, 0)));
    rear.cam.lookAt(built.group.localToWorld(rear.t.set(-L2 - 20, c.belt - 0.9, 0)));
    rear.cam.updateMatrixWorld();
    const pr = gl.getPixelRatio(); gl.getSize(rear.size);
    if (rear.size.x * pr < 480 || rear.size.y * pr < 160) return;
    for (const m of built.mirrors.glass) m.visible = false;
    const prev = gl.getRenderTarget(), sh = gl.shadowMap.autoUpdate;
    gl.getViewport(rear.vp);
    gl.shadowMap.autoUpdate = false;
    gl.setRenderTarget(null);
    gl.setViewport(0, 0, 480 / pr, 160 / pr); gl.setScissor(0, 0, 480 / pr, 160 / pr); gl.setScissorTest(true);
    // (The scene's matrices are already this frame's; walking all ~30,000 objects again for the mirror isn't needed.)
    const auto = scene.matrixWorldAutoUpdate; scene.matrixWorldAutoUpdate = false;
    gl.render(scene, rear.cam);
    scene.matrixWorldAutoUpdate = auto;
    gl.copyFramebufferToTexture(rear.tex, rear.at);
    gl.setScissorTest(false); gl.setViewport(rear.vp); gl.setScissor(0, 0, rear.size.x, rear.size.y);
    gl.setRenderTarget(prev);
    gl.shadowMap.autoUpdate = sh;
    for (const m of built.mirrors.glass) m.visible = true;
  }, 0.4);

  useFrame((_, raw) => {
    const run = state.cars[index];
    if (!run || !outer.current || !tilt.current) return;
    // Lent to whoever holds its key (rooms, multiplayer/CarLend): it's where they've driven it, drawn by them.
    const lent = state.lent.get(index);
    outer.current.visible = !lent;
    if (trailerHold.current) trailerHold.current.visible = !lent;
    if (lent) {
      const w = lent.row;
      if (w) { run.pos.set(w[1], w[2], w[3]); run.yaw = w[4]; run.susp.h = w[2]; run.susp.p = w[5]; run.susp.r = w[6]; const tw = readTrailerWire(w[19]); if (tw && run.trailer) Object.assign(run.trailer, tw); }
      run.speed = 0; run.engine = false; run.view = null;
      bodyRef.current?.setNextKinematicTranslation({ x: 0, y: -50, z: 0 });
      return;
    }
    const dt = Math.min(raw, 0.05), now = state.simulationTime, spec = built.spec, mine = state.inAuto === index;
    run.view = { built, frame: built.group, outer: outer.current, tilt: tilt.current };
    // (Carried on a trailer: it stays where it stands on the deck — the truck moves it.)
    const carried = carrierTrailer(state, index) !== null;
    // ----- the river: deep water kills the engine and floods the car; once it's over the roof it's lost for good
    // (nobody can get in or at the boot), whoever's inside opens the door and swims out, and it rolls on down the
    // riverbed out of gear until the bottom levels off. -----
    const water = waterAt(run.pos.x, run.pos.z), sunk = water > spec.roof - 0.1;
    if (water > 0.25) {
      if (water > 0.7) run.engine = false;
      if (sunk && run.gear === PARK) run.gear = NEUTRAL;
      run.speed *= Math.exp(-dt * Math.min(water, 2) * 0.8);
    }
    if (mine && sunk && run.act === null && run.seat !== null) {
      run.act = { kind: "swim", seat: run.seat, at: now, origin: state.pos.clone(), yaw: state.rotY, walk: 0 }; run.seat = null;
      toast(state, "Your car sank", "warn", "It's at the bottom of the river now — there's no getting it back.");
    }
    // ----- input: getting in, out, the engine, Park, the lock -----
    // (In a kart race: no getting out, the engine on and in D; the controls are the pedals and the steering.)
    const racing = mine && inKartRace(state) && state.kartRace?.car === index;
    // (In the circuit's race: no getting out, the engine on; held still on the grid until GO.)
    const circRacing = mine && inCircuitRace(state) && state.circuitRace?.car === index;
    if (circRacing) { run.engine = true; run.park = false; state.interactQueued = false; state.carEngineQueued = false; state.carParkQueued = false; if (run.gear === 0) run.gear = DRIVE; }
    if (racing) { run.engine = true; run.gear = DRIVE; run.park = false; state.interactQueued = false; state.jumpQueued = false; state.carEngineQueued = false; state.carParkQueued = false; state.carGearStep = 0; state.carGearTo = null; }
    if (mine && run.act === null && run.seat !== null) {
      if (state.interactQueued || state.jumpQueued) {
        state.interactQueued = false; state.jumpQueued = false;
        if (Math.abs(run.speed) < OUT_SPEED) {
          // Room to get out: a kart on whichever side is free (the side got in from first, like a bike's rider); a car
          // only through its own door, and only if that door has room to swing open and someone to stand there.
          const spaceAt = (x: number, z: number, along: number, across: number) => {
            const w = carToWorld(run, x, 0, z), q = tmp.q.setFromEuler(pitched.set(0, run.yaw - Math.PI / 2, 0, "YXZ"));
            return !world.intersectionWithShape({ x: w.x, y: run.pos.y + 0.9, z: w.z }, q, new rapier.Cuboid(along, 0.55, across), undefined, undefined, undefined, bodyRef.current ?? undefined,
              (c) => { const o = c.parent()?.userData; return o !== "ragdoll" && o !== "ground" && (c.shape.type !== rapier.ShapeType.Cuboid || c.halfExtents().y > 0.12 && c.halfExtents().y < 100); });
          };
          let ok = true;
          if (built.spec.kart) {
            const first = kartSide.get(run) ?? 1, free = (sd: number) => { const o = kartOutside(sd); return spaceAt(o.x, o.z * 0.95, 0.35, 0.3); };
            const sd = free(first) ? first : free(-first) ? -first : 0;
            if (sd) kartSide.set(run, sd); else ok = false;
          } else if (built.spec.buggy) { const o = buggyOutside(run.seat); ok = spaceAt(o.x, o.z * 0.95, 0.35, 0.3); }
          else {
            const d = built.doors[run.seat];
            if (d) ok = spaceAt((d.back + d.front) / 2, d.side * (spec.W / 2 + 0.42), Math.max(0.3, Math.abs(d.front - d.back) / 2), 0.36);
          }
          if (ok) { run.act = { kind: "out", seat: run.seat, at: now, origin: state.pos.clone(), yaw: state.rotY, walk: 0 }; run.seat = null; }
          else toast(state, "No room to get out", "warn", built.spec.kart ? "There's something on both sides of the kart." : "There's no room to open the door on that side.");
        }
      }
      if (run.seat === 0 || run.act?.seat === 0) {
        if (state.carEngineQueued) { run.engine = !run.engine; state.carHintDone = true; try { localStorage.setItem("bellmont-engine-hint", "1"); } catch { /* private mode */ } }
        // The selector: P (key) to Park, R/F a place up/down, or swiped straight to one.
        if (state.carParkQueued) run.gear = shiftGear(run.gear, PARK, run.speed);
        if (state.carGearTo !== null) run.gear = shiftGear(run.gear, state.carGearTo, run.speed);
        if (state.carGearStep) run.gear = shiftGear(run.gear, run.gear + state.carGearStep, run.speed);
      }
      state.carEngineQueued = false; state.carParkQueued = false; state.carLockQueued = false; state.carGearStep = 0; state.carGearTo = null;
    }
    if (state.inAuto === null) {
      const near = Math.hypot(run.pos.x - state.pos.x, run.pos.z - state.pos.z) < 14;
      if (state.carLockQueued && near && !sunk && keyHeld(state, index) && !run.locked) { state.carLockQueued = false; run.locked = true; run.flashUntil = now + 0.7; }
      // The trailer's ramp: E behind it lowers it (stopped), E again folds it up — carrying whatever car is on the deck.
      // Only whoever has the truck's key on them works it.
      const tr = run.trailer;
      if (tr && state.interactQueued && !busy(state) && !state.trunk && !sunk && nearRamp(state, tr) && Math.abs(run.speed) < 0.3 && hasKey(state, index)) {
        state.interactQueued = false;
        if (tr.want === 1) {
          // Up: every car of yours on the deck is carried; one only part way on (on the ramp, too long) stops it.
          const on: { j: number; at: NonNullable<ReturnType<typeof onDeck>> }[] = [];
          let blocked = false;
          state.cars.forEach((c, j) => {
            if (j === index || state.lent.has(j)) return;
            const cs = carSpec(c.model), [lx, lz] = toTrailer(tr, c.pos.x, c.pos.z);
            if (Math.abs(lz) > TRAILER.DW + 0.3 || lx < TRAILER.DR - TRAILER.RAMP - cs.L / 2 || lx > TRAILER.DF + 0.3) return;
            const at = onDeck(tr, c.pos.x, c.pos.z, c.yaw);
            if (at && fitsDeck(at, cs.L, cs.W)) on.push({ j, at }); else blocked = true;
          });
          // (Other players' cars: one wholly on the deck is carried by its own player's game; one part way on stops it.)
          for (const [, rows] of state.remoteCars) for (const w of rows) {
            if (!w[0] || readTrailerWire(w[19])) continue;
            const cs = carSpec(w[0]), [lx, lz] = toTrailer(tr, w[1], w[3]);
            if (Math.abs(lz) > TRAILER.DW + 0.3 || lx < TRAILER.DR - TRAILER.RAMP - cs.L / 2 || lx > TRAILER.DF + 0.3) continue;
            const at = onDeck(tr, w[1], w[3], w[4]);
            if (!at || !fitsDeck(at, cs.L, cs.W)) blocked = true;
          }
          if (blocked) toast(state, "The ramp can't fold up", "warn", "Drive the car all the way onto the deck first.");
          else { tr.want = 0; for (const { j, at } of on) state.life.cars[j]!.on = { car: carRef(state.life.cars[index]), lx: at.lx, lz: at.lz, ryaw: at.ryaw }; }
        } else {
          tr.want = 1;
          const gid = carGid(state.myUid ?? "", state.life.cars[index]!);
          for (const c of state.life.cars) if (c.on && (c.on.car === carRef(state.life.cars[index]) || c.on.car === gid)) delete c.on;
        }
      }
      if (state.interactQueued && !busy(state) && !state.trunk && !sunk) {
        const door0 = doorAt(state, run), dT = trunkDistance(state, run, built);
        // The boot when you're nearer it than any door.
        const boot = atBoot(state, run, built);
        const door = door0 && boot.near && (boot.behind || door0.d > dT) && trunkUsable(tcar, built) ? null : door0;
        if (!door && trunkE(state, tcar, built, `own${index}`)) { /* at the boot */ }
        else if (door && run.locked && keyHeld(state, index)) { state.interactQueued = false; run.locked = false; run.flashUntil = now + 0.45; }
        else if (door && !run.locked) {
          state.interactQueued = false;
          // A passenger may sit holding things; the driver needs both hands for the wheel (the key, or anything else
          // out of the inventory, goes back in the pocket).
          const other = door.seat !== 0 ? null : holding(state, "left") ?? (state.heldSlot === null ? holding(state, "right") : null);
          const dress = built.spec.kart ? dressMessage(state.life.wearing, false) : null;
          if (dress) toast(state, "Not dressed to drive a kart", "warn", dress);
          else if (other) { const m = handsFullMessage(); toast(state, m.title, "warn", m.body); }
          else if (door.seat === 0 && !hasKey(state, index) && !keyInCar(state, index)) toast(state, "You need the car key", "warn", "Keep the car key in your inventory to drive.");
          else {
            if (door.seat === 0) state.heldSlot = null;
            if (state.phone.open) state.phone.open = false;
            kartSide.set(run, door.side);
            const o = outsideSpot(built, door.seat, door.side), w = carToWorld(run, o.x, 0, o.z);
            run.act = { kind: "in", seat: door.seat, at: now, origin: state.pos.clone(), yaw: state.rotY, walk: 0.35 + Math.hypot(w.x - state.pos.x, w.z - state.pos.z) / 1.5 };
            state.inAuto = index; state.keys.clear(); state.jumpQueued = false;
          }
        }
      }
    }
    // ----- getting in / out: the pose for Player, the door -----
    run.pose = null;
    if (mine && run.act) {
      const a = run.act, t = now - a.at, turn = (run.show ?? run.steer) * 2.2, buggy = !!built.spec.buggy, keys = buggy || built.spec.kart ? null : inKeys(built, a.seat, turn);
      const kart = !!built.spec.kart;
      const dur = kart ? KART_IN : buggy ? BUGGY_IN : IN_SECONDS, side = kartSide.get(run) ?? 1, moveAt = (tt: number) => (kart ? kartInPose(tt, wornNow(state), turn, side) : keys ? posePath(keys, tt) : buggyPose(built, a.seat, tt, turn));
      const doorAt0 = (tt: number) => (keys ? doorDrive(tt) : 0);
      if (a.kind === "in") {
        if (t < a.walk) {
          const inv = tmp.m.copy(built.group.matrixWorld).invert(), o = a.origin.clone().applyMatrix4(inv);
          run.pose = walkUp(stand(o.x, o.z, a.yaw - run.yaw), moveAt(0), t / a.walk);
        } else {
          const tt = t - a.walk;
          run.pose = moveAt(tt); run.doors[a.seat] = doorAt0(tt);
          if (tt >= dur) {
            run.seat = a.seat; run.act = null; run.doors[a.seat] = 0;
            // At the wheel of a car whose key was left in it: the key is yours now.
            const own = state.life.cars[index];
            if (a.seat === 0 && own?.keyIn && addItem(state.life.inventory, carKeyOf(own)) >= 0) own.keyIn = false;
          }
        }
      } else if (a.kind === "swim") {
        // Sunk: the inner hand opens the door from the inside and the body swims out sideways, up to the surface;
        // the door is left open (for good: run.flood).
        const surf = WATER_Y - SWIM_OUT_FLOAT + 0.95 - run.pos.y;
        run.pose = swimOutPose(built, a.seat, t, surf, keys ? keys[8]!.p : buggySeated(built, a.seat));
        run.doors[a.seat] = Math.max(run.doors[a.seat]!, Math.min(1, Math.max(0, (t - SWIM_OUT.open) / 0.6)));
        if (t >= SWIM_OUT.end) {
          const o = swimOutSpot(built, a.seat), w = carToWorld(run, o.x, 0, o.z);
          state.pos.set(w.x, WATER_Y - SWIM_OUT_FLOAT, w.z); state.rotY = run.yaw + (built.doors[a.seat]!.side < 0 ? Math.PI / 2 : -Math.PI / 2);
          run.act = null; run.flood = a.seat; run.doors[a.seat] = 1; state.inAuto = null; run.pose = null;
        }
      } else {
        const tt = dur - t;
        run.pose = moveAt(Math.max(0, tt)); run.doors[a.seat] = doorAt0(Math.max(0, tt));
        if (tt <= 0) {
          // Out, standing just behind the door facing the way the car faces.
          const o = outsideSpot(built, a.seat, side), w = carToWorld(run, o.x, 0, o.z);
          state.pos.set(w.x, garageGround(w.x, w.z, run.pos.y) ?? floorHeight(w.x, w.z), w.z); state.rotY = run.yaw;
          run.act = null; run.doors[a.seat] = 0; state.inAuto = null; run.pose = null;
          // Out of the driver's seat with the engine running: the key stays in the ignition (out of your inventory);
          // whoever sits at the wheel next takes it.
          const own = state.life.cars[index], key = own ? carKeyOf(own) : null, slot = key ? state.life.inventory.indexOf(key) : -1;
          if (a.seat === 0 && run.engine && own && slot > 0 && !own.from) {
            if (state.heldSlot === slot) state.heldSlot = null;
            removeItem(state.life.inventory, slot); own.keyIn = true;
          }
        }
      }
    }
    stepTrunk(state, tcar, built, `own${index}`);
    if (mine && run.seat !== null && !run.act) run.pose = seatedPose(built, run.seat, (run.show ?? run.steer) * 2.2, wornNow(state));
    if (mine && run.seat !== null) { const o = outsideSpot(built, run.seat, kartSide.get(run) ?? 1), w = carToWorld(run, o.x, 0, o.z); state.carOut = [w.x, garageGround(w.x, w.z, run.pos.y) ?? floorHeight(w.x, w.z), w.z]; }
    // ----- driving -----
    const driving = mine && run.seat === 0 && !run.act && !state.accident && state.health > 0;
    const prev = run.speed;
    let driftYaw: number | null = null, showWant: number | null = null;
    if (driving) {
      const keyL = state.keys.has("KeyA") || state.keys.has("ArrowLeft"), keyR = state.keys.has("KeyD") || state.keys.has("ArrowRight");
      const keyF = state.keys.has("KeyW") || state.keys.has("ArrowUp"), keyB = state.keys.has("KeyS") || state.keys.has("ArrowDown");
      const drive = keyL || keyR || keyF || keyB ? null : stickDrive(state.stick);
      // (W / ▲ / the stick pushed is the gas; S / ▼ / the stick pulled back the brake. Which way it goes is the gear's.)
      const inp = { gas: drive ? drive.forward : keyF, brake: drive ? drive.reverse : keyB, steer: drive ? drive.steer : Number(keyL) - Number(keyR), throttle: drive ? drive.throttle : 1 };
      // (On the grid and through the countdown the kart is held: nothing moves it until GO.)
      if (circRacing && (state.circuitRace!.phase === "grid" || state.circuitRace!.phase === "count")) { inp.gas = false; inp.brake = false; inp.steer = 0; }
      if (racing && (state.kartRace!.phase === "grid" || state.kartRace!.phase === "count")) { inp.gas = false; inp.brake = false; inp.steer = 0; }
      // Over the line it drives on by itself like the NPCs: off the gas, slowing gently to a stop, steered along the
      // track ahead (kartRuntime's coastFinish then takes it away in a white flash).
      else if (racing && state.kartRace!.done) {
        const kr = state.kartRace!, [u, v] = toClub(run.pos.x, run.pos.z), n = nearestOnTrack(u, v, kr.coastHint ?? -1, 60, run.pos.y - KART_CLUB.base);
        kr.coastHint = n.i;
        const p = pointAt(n.s + Math.max(5, run.speed * 0.8)), [tx, tz] = fromClub(p.u, p.v);
        const dx = tx - run.pos.x, dz = tz - run.pos.z, d = Math.hypot(dx, dz) || 1, side = (dx * -Math.cos(run.yaw) + dz * Math.sin(run.yaw)) / d;
        inp.gas = false; inp.brake = false; inp.steer = Math.max(-1, Math.min(1, -side * 2.5));
        run.gear = NEUTRAL; run.kRev = false;
        run.speed = Math.sign(run.speed) * Math.max(0, Math.abs(run.speed) - COAST_DECEL * dt);
        kr.coastV = run.speed;
      }
      // In a race there's no gear selector: the brake brakes, and once stopped, held on, it drives backward (a
      // reverse pedal); the gas drives forward — going backward it brakes to a stop first, then drives on forward.
      // (Outside a race a kart is driven like any car: gears, and the brake only brakes.)
      else if (racing) {
        const v = run.speed;
        if (inp.brake && !inp.gas) {
          if (v > 0.3) { run.gear = DRIVE; run.kRev = false; }
          else { run.kRev = true; run.gear = REVERSE; inp.brake = false; inp.gas = true; }
        } else if (inp.gas) {
          run.kRev = false;
          if (v < -0.3) { run.gear = REVERSE; inp.gas = false; inp.brake = true; }
          else run.gear = DRIVE;
        } else { run.kRev = false; run.gear = NEUTRAL; } // (Off both pedals it rolls on and slows: no creeping.)
      }
      // (In the air nothing the wheels do counts: no throttle, brake or steering till it lands.)
      // Drifting (sports cars, the buggy): a tap of the brake while steering at speed in D breaks the rear loose.
      const dirt = !paved(run.pos.x, run.pos.z, state.worldSeed);
      // (The buggy only slides on dirt; on pavement its tyres grip.)
      if (spec.buggy && !dirt && run.drift) { run.yaw = run.drift.dir + run.drift.beta; endDrift(run); }
      if (spec.drift && !(spec.buggy && !dirt) && !run.drift && !run.air && run.engine && run.gear === DRIVE && inp.brake && !run.brakeWas && Math.abs(inp.steer) > 0.2 && run.speed > DRIFT_MIN) {
        run.drift = startDrift(now, run.yaw, run.speed, inp.steer); run.dustAt = now - DUST_EVERY;
      }
      run.brakeWas = inp.brake;
      // A kart's slide is short: it holds half as long, and once it's been going straight (no steering) for KART_STRAIGHT
      // seconds — on asphalt or grass — it ends and the kart lines up with the way it's going (on the gas it just
      // drives on that way).
      if (run.drift && spec.kart) {
        if (run.drift.at > now - 0.01) run.drift.until = Math.min(run.drift.until, now + KART_HOLD);
        run.kStraight = Math.abs(inp.steer) < 0.15 ? (run.kStraight ?? 0) + dt : 0;
        if (run.kStraight > KART_STRAIGHT) { run.yaw = run.drift.dir; run.speed = run.drift.v; delete run.drift; delete run.kick; run.kStraight = 0; }
      }
      if (run.drift && !run.air) {
        const a0 = (60 * MPH_TO_MPS) / spec.z60 * 1.15;
        const r = driftStep({ pull: a0, top: spec.mph * MPH_TO_MPS, brake: spec.brake ?? CAR_BRAKE, loose: dirt && !spec.buggy }, run.drift, inp, now, dt, dirt);
        // (The front wheels turn only as you steer them — straight when you don't.)
        run.steer = carSteer(run.steer, inp.steer, run.speed, dt, !!spec.kart); showWant = inp.steer * SHOW_LOCK * 1.2;
        run.speed = run.drift.v * Math.cos(run.drift.beta); run.braking = inp.brake;
        driftYaw = r.yaw;
        if (!r.on) { run.yaw = r.yaw; endDrift(run); }
      } else if (!run.air) {
        // (Towing, the engine's push also moves the trailer and the car on it: less of it speeds the truck up.)
        const load = run.trailer ? towPull(run.model, loadOn(state, index)) : 1;
        const r = carSpeed(spec, run.speed, inp, run.engine, run.gear, dt, run.grade ?? 0, (spec.grip ? 1 : offRoadGrip(run.pos.x, run.pos.z, run.grade ?? 0, state.worldSeed, !!spec.climb)), built.wheels.every((w) => { const q = carToWorld(run, w.x, 0, w.z, tmp.v); return !paved(q.x, q.z, state.worldSeed); }), load);
        // (Slowed off road only once all four wheels are on the dirt.)
        run.speed = r.v; run.braking = r.braking;
        run.steer = carSteer(run.steer, inp.steer, run.speed, dt, !!spec.kart);
      }
    } else {
      // (Nobody at the wheel: it rolls to a stop, the wheel comes back straight. Not in Park, someone walking into
      // its front or back pushes it: it rolls slowly along its length that way — never sideways.)
      const push = state.carPush, fx = Math.sin(run.yaw), fz = Math.cos(run.yaw);
      let target = 0;
      if (!run.park && state.inAuto === null && push && push.box === index) {
        state.carPush = null;
        const ox = state.pos.x - run.pos.x, oz = state.pos.z - run.pos.z;
        const along = ox * fx + oz * fz, across = ox * -fz + oz * fx, into = push.x * fx + push.z * fz;
        if (Math.abs(across) < spec.W / 2 - 0.05 && Math.abs(along) > spec.L / 2 - 0.3 && Math.sign(into) === -Math.sign(along) && Math.abs(into) > 0.6)
          target = Math.sign(into) * (push.run ? CAR_PUSH_RUN : CAR_PUSH);
      }
      if (target !== 0) run.speed += Math.max(-1.2 * dt, Math.min(1.2 * dt, target - run.speed));
      else if (!run.park && !run.air && Math.abs(run.grade ?? 0) > SLOPE_ROLLS) {
        // (Out of Park on a slope it rolls downhill by itself, its tyres' resistance taken off.)
        run.speed += -GRAVITY * (run.grade ?? 0) * dt; run.speed -= Math.sign(run.speed) * Math.min(Math.abs(run.speed), CAR_ROLL * dt);
      } else run.speed = Math.abs(run.speed) < 0.05 ? 0 : run.speed * Math.exp(-2.5 * dt);
      run.steer = carSteer(run.steer, 0, run.speed, dt, !!spec.kart); run.braking = false;
    }
    // (The wheels are drawn at the steering shown clearly — in a slide, at what you're asking for — eased.)
    {
      const want = showWant ?? shownSteer(run.steer, run.speed, !!spec.kart), cur = run.show ?? want, step = 3.2 * dt;
      run.show = Math.abs(want - cur) <= step ? want : cur + Math.sign(want - cur) * step;
    }
    if (!driving && run.drift) endDrift(run);
    if (carried) { run.speed = 0; delete run.drift; delete run.kick; }
    // (Where the truck was before this frame's move: put back there if its trailer would hit something.)
    const preX = run.pos.x, preZ = run.pos.z, preYaw = run.yaw;
    if (run.speed !== 0 || run.drift) {
      // (Drifting, the car goes along the drift's way at its speed, the body turned to its own yaw.)
      const d = run.drift;
      const yaw = d && driftYaw !== null ? driftYaw : run.yaw + carYawStep(run.speed, run.steer, spec.wb, dt);
      const nx = d ? run.pos.x + Math.sin(d.dir) * d.v * dt : run.pos.x + Math.sin(yaw) * run.speed * dt;
      const nz = d ? run.pos.z + Math.cos(d.dir) * d.v * dt : run.pos.z + Math.cos(yaw) * run.speed * dt;
      const box: SolidBox = { x: nx, z: nz, hx: spec.W / 2, hz: spec.L / 2 + 0.03, yaw };
      const fast = Math.abs(run.speed) > KNOCK, dir: [number, number] = [Math.sin(yaw) * Math.sign(run.speed), Math.cos(yaw) * Math.sign(run.speed)];
      // People in the way: knocked down when it's going fast, else it stops against them.
      let hitPerson = false;
      for (const n of state.npcs) {
        if (n.down) continue;
        const [px, pz] = circleBoxPush(n.x, n.z, 0.35, box);
        if (px || pz) { if (fast) { if (!n.hit) n.hit = { direction: dir, speed: Math.abs(run.speed) }; } else hitPerson = true; }
      }
      const others = state.others.filter((o) => o.r < 0.5);
      const bikes = solidBikes(state).map((b) => b.box);
      if (state.scooter.id !== null && !state.scooter.riding) bikes.push(scooterFootprint(state.scooter.pos.x, state.scooter.pos.z, state.scooter.yaw, state.scooter.fallen, state.scooter.fallSide));
      // (Something already touching it — a car that ran into it — only stops moves toward it: backing away or
      // steering off it is always free, so two cars nose to nose never lock each other in place.)
      const cur: SolidBox = { x: run.pos.x, z: run.pos.z, hx: spec.W / 2, hz: spec.L / 2 + 0.03, yaw: run.yaw };
      const closer = (o: { x: number; z: number }) => Math.hypot(nx - o.x, nz - o.z) < Math.hypot(run.pos.x - o.x, run.pos.z - o.z) - 1e-4;
      const blocks = (o: SolidBox) => footprintBlocked(box, [], [o]) && (!footprintBlocked(cur, [], [o]) || closer(o));
      const solid = others.some((o) => footprintBlocked(box, [o], []) && (!footprintBlocked(cur, [o], []) || closer(o)))
        || state.gateBoxes.some((o) => run.pos.y < o.y + 0.6 && run.pos.y > o.y - 1.5 && footprintBlocked(box, [], [o]))
        || bikes.some(blocks);
      // Vehicles it runs into: traffic, its owner's other cars, other players' cars (the dealer's display ones are fixed).
      const hitVeh = solid ? null : state.vehicles.find((v) => blocks(v.box)) ?? null;
      let hitCar = -1;
      if (!solid && !hitVeh) for (let i = 0; i < state.carBoxes.length; i++) if (i !== index && !letsThrough(state, index, i, nx, nz, yaw) && blocks(state.carBoxes[i]!)) { hitCar = i; break; }
      // (The wall test's box is tilted with the car: level, a long car's front on a ramp would hit what's over it.)
      tmp.q.setFromEuler(pitched.set(0, yaw - Math.PI / 2, run.susp.p, "YXZ"));
      const g = run.air ? run.pos.y : garageGround(nx, nz, run.pos.y) ?? floorHeight(nx, nz);
      // (Tested with the car's own shape — its body and cabin as drawn, from 0.45 m up — not a box round it.)
      let wall: ReturnType<typeof world.intersectionWithShape> = null;
      for (const sh of wallShapes) {
        wall = world.intersectionWithShape({ x: nx, y: g, z: nz }, tmp.q, sh, undefined, undefined, undefined, bodyRef.current ?? undefined,
          (c) => { const o = c.parent()?.userData; return o !== "ragdoll" && o !== "vehicle" && o !== "scooter" && o !== "car" && o !== "ground" && o !== "barrier" && (c.shape.type !== rapier.ShapeType.Cuboid || c.halfExtents().y > 0.2 && c.halfExtents().y < 100); });
        if (wall) break;
      }
      // A kart's move turned a little at a time either way (0.3 rad steps up to ~1.5 rad) until one is clear: it
      // goes that way, losing the share of its speed that pointed into the thing, and turns toward where it slides.
      const slideKart = (tx: number, tz: number, ty: number) => {
        const mx = tx - run.pos.x, mz = tz - run.pos.z, len = Math.hypot(mx, mz);
        if (len < 1e-5) return false;
        const clear = (x: number, z: number, yw: number) => {
          const b: SolidBox = { x, z, hx: spec.W / 2, hz: spec.L / 2 + 0.03, yaw: yw };
          const near = (o: { x: number; z: number }) => Math.hypot(x - o.x, z - o.z) < Math.hypot(run.pos.x - o.x, run.pos.z - o.z) - 1e-4;
          const bl = (o: SolidBox) => footprintBlocked(b, [], [o]) && (!footprintBlocked(cur, [], [o]) || near(o));
          if (others.some((o) => footprintBlocked(b, [o], []) && (!footprintBlocked(cur, [o], []) || near(o))) || bikes.some(bl)
            || state.vehicles.some((v) => bl(v.box)) || state.carBoxes.some((c, i) => i !== index && !letsThrough(state, index, i, x, z, yw) && bl(c))) return false;
          tmp.q.setFromEuler(pitched.set(0, yw - Math.PI / 2, run.susp.p, "YXZ"));
          const gy = garageGround(x, z, run.pos.y) ?? floorHeight(x, z);
          for (const sh of wallShapes) if (world.intersectionWithShape({ x, y: gy, z }, tmp.q, sh, undefined, undefined, undefined, bodyRef.current ?? undefined,
            (c) => { const o = c.parent()?.userData; return o !== "ragdoll" && o !== "vehicle" && o !== "scooter" && o !== "car" && o !== "ground" && o !== "barrier" && (c.shape.type !== rapier.ShapeType.Cuboid || c.halfExtents().y > 0.2 && c.halfExtents().y < 100); })) return false;
          return true;
        };
        for (let k = 1; k <= 5; k++) for (const sgn of [1, -1]) {
          const a = sgn * k * 0.3, c = Math.cos(a), sn = Math.sin(a), f = Math.max(0.15, c);
          const dx = (mx * c + mz * sn) * f, dz = (-mx * sn + mz * c) * f;
          if (!clear(run.pos.x + dx, run.pos.z + dz, ty)) continue;
          run.pos.x += dx; run.pos.z += dz;
          const back = run.speed < 0, want = Math.atan2(back ? -dx : dx, back ? -dz : dz);
          let d = want - ty; d = Math.atan2(Math.sin(d), Math.cos(d));
          run.yaw = ty + d * Math.min(1, 6 * dt);
          run.speed *= f * 0.98;
          delete run.drift;
          return true;
        }
        return false;
      };
      if (import.meta.env['VITE_TRAFFIC_AUDIT'] && (solid || wall || hitPerson || hitVeh || hitCar >= 0)) (window as unknown as { __carBlock: unknown }).__carBlock = { solid, hitVeh: hitVeh?.index, hitCar, wall: wall ? { t: wall.parent()?.userData } : null, hitPerson, at: [nx, nz, g] };
      const who = hitCar >= 0 ? boxWho[hitCar] : null;
      const other = hitVeh ? vehicleBody(hitVeh) : who ? whoBody(state, who) : null;
      if (other && !wall) {
        // Two vehicles: the knock shared out by their weights, how fast they close and where they touch.
        const r = crash(carBody(run, spec), other);
        if (r) {
          kickCar(run, r.dv1[0], r.dv1[1], r.spin1);
          if (hitVeh) state.vehicleImpulses.push({ index: hitVeh.index, vx: r.dv2[0], vz: r.dv2[1], spin: r.spin2 });
          else if (who && "own" in who) kickCar(state.cars[who.own]!, r.dv2[0], r.dv2[1], r.spin2);
          else if (who && "peer" in who) state.impacts.push({ kind: "car", id: who.peer, i: who.i, vx: r.dv2[0], vz: r.dv2[1], spin: r.spin2, mph: r.rel / MPH_TO_MPS });
          crashed(state, run, index, r.rel, r.dv1[0] * Math.sin(run.yaw) + r.dv1[1] * Math.cos(run.yaw));
        } else { run.susp.pv += -Math.sign(run.speed) * Math.min(0.6, Math.abs(run.speed) * 0.05); run.speed = 0; }
        delete run.drift;
      } else if (spec.kart && !hitPerson && (solid || wall) && slideKart(nx, nz, yaw)) {
        // (A kart against a wall, post or sign glides along it, like along the track's barriers.)
      } else if (solid || wall || hitPerson || hitVeh || hitCar >= 0) {
        // Something that doesn't move (a wall, a post, a tree, a parked display car): it stops dead, the body
        // pitching forward onto its front wheels (or back onto its rear ones) by how fast it hit, and bounces off a little.
        const v = run.drift ? run.drift.v : run.speed;
        delete run.drift;
        crashed(state, run, index, Math.abs(v), -v);
        run.speed = Math.abs(v) > 3 ? -0.1 * v : 0;
      } else { run.pos.x = nx; run.pos.z = nz; run.yaw = yaw; }
    }
    // Knocked sideways or spun by a crash: it slides on, its tyres scrubbing it to a stop.
    if (run.kick) {
      const k = run.kick, kx = run.pos.x + k.vx * dt, kz = run.pos.z + k.vz * dt, ky = run.yaw + k.spin * dt;
      const kb: SolidBox = { x: kx, z: kz, hx: spec.W / 2, hz: spec.L / 2 + 0.03, yaw: ky }, kc: SolidBox = { x: run.pos.x, z: run.pos.z, hx: spec.W / 2, hz: spec.L / 2 + 0.03, yaw: run.yaw };
      const nearer = (o: SolidBox) => Math.hypot(kx - o.x, kz - o.z) < Math.hypot(run.pos.x - o.x, run.pos.z - o.z);
      const hits = (o: SolidBox) => footprintBlocked(kb, [], [o]) && (!footprintBlocked(kc, [], [o]) || nearer(o));
      tmp.q.setFromEuler(pitched.set(0, ky - Math.PI / 2, run.susp.p, "YXZ"));
      let blocked = state.vehicles.some((v) => hits(v.box)) || state.carBoxes.some((b, i) => i !== index && !letsThrough(state, index, i, kx, kz, ky) && hits(b));
      for (const sh of blocked ? [] : wallShapes) {
        if (world.intersectionWithShape({ x: kx, y: run.pos.y, z: kz }, tmp.q, sh, undefined, undefined, undefined, bodyRef.current ?? undefined,
          (c) => { const o = c.parent()?.userData; return o !== "ragdoll" && o !== "vehicle" && o !== "scooter" && o !== "car" && o !== "ground" && o !== "barrier" && (c.shape.type !== rapier.ShapeType.Cuboid || c.halfExtents().y > 0.2 && c.halfExtents().y < 100); })) { blocked = true; break; }
      }
      if (blocked) { k.vx = 0; k.vz = 0; k.spin *= 0.3; } else { run.pos.x = kx; run.pos.z = kz; run.yaw = ky; }
      // (Sideways the tyres scrub hard; the spin dies away.)
      const sp = Math.hypot(k.vx, k.vz), cut = Math.max(0, sp - KICK_SCRUB * dt) / (sp || 1);
      k.vx *= cut; k.vz *= cut; k.spin *= Math.exp(-2.5 * dt);
      if (sp < 0.05 && Math.abs(k.spin) < 0.02) delete run.kick;
    }
    // On one of your trailers' decks (driven up its ramp): its rails at the sides, the headboard ahead and, while up,
    // the ramp behind keep the car on it.
    if (!carried) for (const { truck, t } of trailersNow) {
      if (truck === index) continue;
      const at = onDeck(t, run.pos.x, run.pos.z, run.yaw);
      if (!at || at.lx < TRAILER.DR - 0.3) continue;
      const k = keepOnDeck(t, at, spec.L, spec.W);
      if (k.lx === at.lx && k.lz === at.lz) continue;
      const [x, z] = fromTrailer(t, k.lx, k.lz);
      const into = (k.lx - at.lx) * Math.cos(at.ryaw) * run.speed;
      run.pos.x = x; run.pos.z = z;
      if (k.stop && into < 0) { run.speed = 0; delete run.drift; }
    }
    // A kart, car or truck against the track's barriers slides along them (they're left out of its wall test): moved just clear,
    // the part of its motion into the barrier taken away (a little speed scrubbed), and turned toward the way it now
    // goes — so it never sticks, whatever the angle it hit at.
    // The racing circuit's catch fence: a car slides along it like a barrier — kept off the closed track always,
    // except your car in the race, which is kept on it.
    if (onPad(run.pos.x, run.pos.z, 4)) {
      const inside = state.circuitRace?.car === index && inCircuitRace(state);
      const f = fenceSlide(run.pos.x - CIRCUIT.cx, run.pos.z - CIRCUIT.cz, Math.max(spec.W, spec.L) / 2 * 0.8, inside);
      if (f) {
        run.pos.x += f.du; run.pos.z += f.dv;
        const fx = Math.sin(run.yaw), fz = Math.cos(run.yaw), vn = (fx * f.nu + fz * f.nv) * run.speed;
        if (vn < 0) { run.speed *= 0.6; delete run.kick; delete run.drift; }
      }
    }
    if (inKartClub(run.pos.x, run.pos.z)) for (let pass = 0; pass < 2; pass++) {
      const [u, v] = toClub(run.pos.x, run.pos.z);
      // (While a race is on, a kart that isn't racing is kept off the whole track.)
      const closed = state.kartRace?.car !== index && trackClosed(state);
      const b = barrierSlide(u, v, run.pos.y - KART_CLUB.base, run.yaw, spec.W, spec.L, closed);
      if (!b) break;
      run.pos.x += b.du; run.pos.z += b.dv;
      const fx = Math.sin(run.yaw), fz = Math.cos(run.yaw);
      let vx = fx * run.speed + (run.kick?.vx ?? 0), vz = fz * run.speed + (run.kick?.vz ?? 0);
      const vn = vx * b.nu + vz * b.nv, sp = Math.hypot(vx, vz);
      if (vn < 0 && sp > 1e-3) {
        vx -= b.nu * vn * 1.1; vz -= b.nv * vn * 1.1;
        const keep = 1 - 0.35 * Math.min(1, -vn / sp), s2 = Math.hypot(vx, vz) * keep;
        if (s2 > 0.3) {
          // (Facing the way it now slides — or away from it, reversing.)
          const back = run.speed < 0, want = Math.atan2(back ? -vx : vx, back ? -vz : vz);
          let d = want - run.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
          run.yaw += d * Math.min(1, 9 * dt);
        }
        run.speed = (run.speed < 0 ? -1 : 1) * s2;
        delete run.kick; delete run.drift;
      }
    }
    // Traffic (or a car pushed into it) running into this one: it takes the knock.
    if (!state.lent.has(index)) {
      const me = carBody(run, spec), mine0: SolidBox = { x: run.pos.x, z: run.pos.z, hx: spec.W / 2 + 0.06, hz: spec.L / 2 + 0.09, yaw: run.yaw };
      for (const v of state.vehicles) {
        const k = `${index}|${v.index}`, last = hitAt.get(k) ?? -1e9;
        if (state.elapsed - last < 0.4 || Math.hypot(v.box.x - run.pos.x, v.box.z - run.pos.z) > 12 || !footprintBlocked(mine0, [], [v.box])) continue;
        const r = crash(vehicleBody(v), me);
        if (!r) continue;
        hitAt.set(k, state.elapsed);
        state.vehicleImpulses.push({ index: v.index, vx: r.dv1[0], vz: r.dv1[1], spin: r.spin1 });
        kickCar(run, r.dv2[0], r.dv2[1], r.spin2);
        crashed(state, run, index, r.rel, r.dv2[0] * Math.sin(run.yaw) + r.dv2[1] * Math.cos(run.yaw));
      }
    }
    // Tyre dust while it slides: a puff at each of the four tyres every DUST_EVERY s.
    if (run.drift && !run.air && now - (run.dustAt ?? -1) >= DUST_EVERY && Math.abs(run.drift.beta) > 0.06) {
      run.dustAt = now;
      for (const w of built.wheels) { const p = carToWorld(run, w.x, 0, w.z, tmp.v); puffDust(p.x, garageGround(p.x, p.z, run.pos.y) ?? floorHeight(p.x, p.z), p.z, !spec.kart && !paved(p.x, p.z, state.worldSeed), spec.r * (spec.kart ? 6 : 3.4)); }
    }
    const accel = (run.speed - prev) / Math.max(dt, 1e-3);
    tmp.accel += (accel - tmp.accel) * (1 - Math.exp(-6 * dt)); run.accel = tmp.accel;
    run.spin += run.speed * dt / spec.r;
    // ----- the springs: each wheel on the ground under it (kerbs tilt the car), speeding up and braking pitch it -----
    const hw = spec.W / 2 - 0.15, fa = spec.wb / 2;
    // (Round wheels: each rolls up onto a kerb or a wheel stop rather than sinking into it; one with less than half
    // its tyre up on an edge rolls off it, nudging the car sideways.)
    const cfx = Math.sin(run.yaw), cfz = Math.cos(run.yaw);
    let slide = 0;
    // (The ground: the street's, or a garage's ramp and floor for a car at its height.)
    // (Your trailers' decks and lowered ramps are ground too, for every car but the truck pulling it.)
    const yNow = run.pos.y, ground = (x: number, z: number) => {
      const b = garageGround(x, z, yNow) ?? floorHeight(x, z), d = trailersNow.length ? trailerGround(x, z, index) : null;
      return d !== null && d > b - 0.05 && d < yNow + 1 ? d : b;
    };
    const gAt = (x: number, z: number) => { const w = carToWorld(run, x, 0, z, tmp.v), g = wheelGround(ground, w.x, w.z, cfx, cfz, spec.r); slide += g.slide; return g.h; };
    const gFL = gAt(fa, -hw), gFR = gAt(fa, hw), gRL = gAt(-fa, -hw), gRR = gAt(-fa, hw);
    if (slide !== 0) { const sv = Math.sign(slide) * Math.min(1.2, 0.5 + Math.abs(run.speed) * 0.1) * dt; run.pos.x += cfz * sv; run.pos.z -= cfx * sv; }
    const hTarget = (gFL + gFR + gRL + gRR) / 4;
    const slope = Math.atan2((gFL + gFR) / 2 - (gRL + gRR) / 2, spec.wb);
    run.grade = run.air ? 0 : Math.sin(slope);
    const pTarget = slope + pitchFromForces(spec, run.accel, run.braking);
    // (Plus the lean out of a turn: the springs on the outside squeeze, the inside lifts.)
    const rTarget = Math.atan2((gFL + gRL) / 2 - (gFR + gRR) / 2, spec.W - 0.3) + (run.air ? 0 : cornerRoll(run.speed, run.steer, spec.wb));
    // Flying: off the top of a ramp taken too fast the ground falls away faster than gravity can follow — the car
    // leaves it with its upward speed, falls, and lands on its springs (a bounce by how hard).
    // (The rate it climbs comes from the ground's slope under its wheels and its speed, so a kerb's step or a car
    // put somewhere new never throws it up; only a slope ending under a fast car does.)
    if (!run.air) {
      const vy = run.speed * Math.sin(Math.atan2((gFL + gFR) / 2 - (gRL + gRR) / 2, spec.wb));
      if (Math.abs(run.speed) > 4 && (run.vy ?? 0) > 0.8 && Math.abs(hTarget - run.pos.y) < 0.5 && hTarget < run.pos.y + (run.vy ?? 0) * dt - 4.9 * dt * dt - 0.015) run.air = true;
      else { run.vy = vy; run.pos.y = hTarget; }
    }
    if (run.air) {
      run.vy = (run.vy ?? 0) - 9.8 * dt; run.pos.y += run.vy * dt;
      if (run.pos.y <= hTarget) {
        run.susp.hv = run.vy * 0.6; run.susp.pv += Math.max(-0.8, Math.min(0.8, run.vy * 0.06));
        run.pos.y = hTarget; run.air = false; run.vy = 0;
      } else { run.susp.h = run.pos.y; run.susp.hv = run.vy; }
    }
    const hs = run.air ? { x: run.pos.y, v: run.vy ?? 0 } : spring(run.susp.h, run.susp.hv, hTarget - (run.vy ?? 0) * dt, dt, 260, 16, run.vy ?? 0); run.susp.h = run.air ? hs.x : Math.max(hTarget - 0.06, Math.min(hTarget + 0.12, hs.x)); run.susp.hv = hs.v;
    const ps = spring(run.susp.p, run.susp.pv, run.air ? run.susp.p : pTarget, dt); run.susp.p = ps.x; run.susp.pv = ps.v;
    const rs = spring(run.susp.r, run.susp.rv, run.air ? run.susp.r : rTarget, dt); run.susp.r = rs.x; run.susp.rv = rs.v;
    // ----- the trailer: dragged after the ball, on the ground under its wheels, pitched to the ball's height -----
    const tr = run.trailer;
    if (tr) {
      // What the trailer (and its ramp) would run into: walls, posts, trees, fences, anything fixed in the physics
      // world; traffic, cars and other trailers; bikes. Cars on its deck or driving up its ramp, its own truck and its
      // own boxes don't count. Already touching something, only moves that go further into it are stopped.
      const solidFilter = (c: { parent(): { userData?: unknown } | null; shape: { type: number }; halfExtents(): { y: number } }) => {
        const o = c.parent()?.userData;
        return o !== "ragdoll" && o !== "vehicle" && o !== "scooter" && o !== "car" && o !== "ground" && (c.shape.type !== rapier.ShapeType.Cuboid || c.halfExtents().y > 0.2 && c.halfExtents().y < 100);
      };
      const physHit = (t: TrailerState, parts: number[]) => {
        const sol = trailerSolids(t);
        for (const k of parts) {
          const b = sol[k]!;
          tmp.q.setFromEuler(pitched.set(0, b.yaw - Math.PI / 2, b.tilt, "YXZ"));
          if (world.intersectionWithShape({ x: b.x, y: b.y, z: b.z }, tmp.q, trailerShapes[k]!, undefined, undefined, undefined, bodyRef.current ?? undefined, solidFilter as never)) return true;
        }
        return false;
      };
      const obstacles = (t: TrailerState, deckOnly: boolean) => {
        const list: SolidBox[] = state.vehicles.map((v) => v.box);
        state.carBoxes.forEach((b, i) => {
          if (i === index) return;
          const tb = trailerBoxes.get(i);
          if (tb) { if (tb.truck !== index && tb.t !== t) list.push(b); return; }
          if (i < state.cars.length && carrierTrailer(state, i) === tr) return;
          // (A car on the deck — or, for the trailer as a whole, on its ramp too — is riding it, not in its way.)
          if (deckOnly ? toTrailer(t, b.x, b.z)[0] > TRAILER.DR - 0.2 && inLane(t, b.x, b.z) : inLane(t, b.x, b.z)) return;
          list.push(b);
        });
        for (const b of solidBikes(state)) list.push(b.box);
        if (state.scooter.id !== null && !state.scooter.riding) list.push(scooterFootprint(state.scooter.pos.x, state.scooter.pos.z, state.scooter.yaw, state.scooter.fallen, state.scooter.fallSide));
        return list;
      };
      const boxHit = (c: SolidBox[], p: SolidBox[], obs: SolidBox[]) => obs.some((o) => {
        if (!c.some((b) => footprintBlocked(b, [], [o]))) return false;
        if (!p.some((b) => footprintBlocked(b, [], [o]))) return true;
        const d = (bs: SolidBox[]) => Math.min(...bs.map((b) => Math.hypot(b.x - o.x, b.z - o.z)));
        return d(c) < d(p) - 1e-4;
      });
      const boxesOf = (t: TrailerState, rampOnly: boolean) => [rampOnly ? null : trailerBox(t), rampBox(t)].filter((b): b is SolidBox => !!b);
      const h = hitchOf(spec), hw = carToWorld(run, h.x, 0, 0, tmp.v);
      const cand = { ...tr }, rolled = followHitch(cand, hw.x, hw.z, run.yaw);
      const parts = [0, 1, 2];
      const moved = Math.hypot(cand.x - tr.x, cand.z - tr.z) > 1e-5 || Math.abs(cand.yaw - tr.yaw) > 1e-6;
      const hits = moved && (boxHit(boxesOf(cand, false), boxesOf(tr, false), obstacles(tr, false)) || physHit(cand, parts) && !physHit(tr, parts));
      if (import.meta.env['VITE_TRAFFIC_AUDIT'] && hits) {
        const obs = obstacles(tr, false), cb = boxesOf(cand, false);
        (window as unknown as { __trailerHit: unknown }).__trailerHit = { t: now, box: obs.filter((o) => cb.some((b) => footprintBlocked(b, [], [o]))).map((o) => [o.x, o.z, o.hx, o.hz]), phys: (() => { const out: unknown[] = []; for (const k of parts) { const b = trailerSolids(cand)[k]!; tmp.q.setFromEuler(pitched.set(0, b.yaw - Math.PI / 2, b.tilt, "YXZ")); world.intersectionsWithShape({ x: b.x, y: b.y, z: b.z }, tmp.q, trailerShapes[k]!, (c) => { out.push([k, c.parent()?.userData, c.shape.type, c.translation()]); return true; }, undefined, undefined, undefined, bodyRef.current ?? undefined, solidFilter as never); } return out; })() };
      }
      if (hits) {
        // The trailer hit something: it can't go there, so neither can the truck it's hitched to — it stops dead,
        // jolted by how fast it was going (a crash like hitting it with the truck).
        const v = run.speed;
        run.pos.x = preX; run.pos.z = preZ; run.yaw = preYaw;
        if (Math.abs(v) > 0.5) crashed(state, run, index, Math.abs(v), -v);
        run.speed = Math.abs(v) > 3 ? -0.1 * v : 0;
        delete run.drift; delete run.kick;
      } else {
        tr.x = cand.x; tr.z = cand.z; tr.yaw = cand.yaw;
        tr.spin += rolled / TRAILER.WR;
      }
      const [xl, zl] = fromTrailer(tr, 0, -TRAILER.WZ), [xr, zr] = fromTrailer(tr, 0, TRAILER.WZ);
      const gL = garageGround(xl, zl, tr.y) ?? floorHeight(xl, zl), gR = garageGround(xr, zr, tr.y) ?? floorHeight(xr, zr);
      tr.y = (gL + gR) / 2; tr.roll = Math.atan2(gL - gR, 2 * TRAILER.WZ);
      const hy = run.susp.h + h.y + h.x * Math.sin(run.susp.p);
      tr.pitch = Math.asin(Math.max(-0.35, Math.min(0.35, (hy - tr.y - TRAILER.HY) / TRAILER.HX)));
      // The ramp swings toward where it's wanted, unless it would hit something on the way (it waits there until
      // it's clear). Lifting off something it's resting on is always free.
      const nr = tr.ramp + Math.sign(tr.want - tr.ramp) * Math.min(Math.abs(tr.want - tr.ramp), dt / RAMP_SECONDS);
      if (nr !== tr.ramp) {
        const c = { ...tr, ramp: nr }, lifting = nr < tr.ramp;
        const blocked = (boxHit(boxesOf(c, true), lifting ? boxesOf(tr, true) : [], obstacles(tr, true)) && !lifting) || (physHit(c, [1, 2]) && !(lifting && physHit(tr, [1, 2])));
        if (!blocked) tr.ramp = nr;
        else if (import.meta.env['VITE_TRAFFIC_AUDIT']) {
          const out: unknown[] = [];
          for (const k of [1, 2]) {
            const b = trailerSolids(c)[k]!;
            tmp.q.setFromEuler(pitched.set(0, b.yaw - Math.PI / 2, b.tilt, "YXZ"));
            world.intersectionsWithShape({ x: b.x, y: b.y, z: b.z }, tmp.q, trailerShapes[k]!, (h) => { out.push([k, h.parent()?.userData, h.shape.type, h.translation(), h.shape.type === rapier.ShapeType.Cuboid ? h.halfExtents() : null]); return true; }, undefined, undefined, undefined, bodyRef.current ?? undefined, solidFilter as never);
          }
          (window as unknown as { __rampHit: unknown }).__rampHit = { t: now, nr, box: obstacles(tr, true).filter((o) => boxesOf(c, true).some((q) => footprintBlocked(q, [], [o]))).map((o) => [o.x, o.z, o.hx, o.hz]), phys: out };
        }
      }
      if (!trailerView.current && trailerHold.current) { trailerView.current = buildTrailer(built); trailerHold.current.add(trailerView.current.outer); }
      trailerView.current?.place(tr);
    }
    // ----- drawing -----
    outer.current.position.set(run.pos.x, run.susp.h, run.pos.z); outer.current.rotation.y = run.yaw;
    tilt.current.rotation.set(run.susp.r, 0, run.susp.p, "XYZ");
    for (const w of built.wheels) {
      // (Every wheel stays on the ground under it, whatever the body does.)
      const gw = wheelGround(ground, carToWorld(run, w.x, 0, w.z, tmp.v).x, tmp.v.z, cfx, cfz, spec.r).h, body = run.susp.h + w.x * Math.sin(run.susp.p) - w.z * Math.sin(run.susp.r);
      w.steer.position.y = spec.r + Math.max(-0.16, Math.min(0.16, gw - body));
      w.steer.rotation.y = w.front ? (run.show ?? run.steer) : 0;
      w.spin.rotation.z = -run.spin;
    }
    built.wheelTurn.rotation.x = -(run.show ?? run.steer) * 2.2;
    built.needle.rotation.z = needleAngle(Math.abs(run.speed) * 2.236936);
    if (run.flood !== undefined) run.doors[run.flood] = 1;
    built.doors.forEach((d, i) => { d.open = run.doors[i]!; d.piv.rotation.y = d.side * d.open * 1.1; });
    if (built.lid) built.lid.rotation.z = -built.trunk.open * run.lid;
    // Lights: headlights while the engine runs; tail lights grey-red off, deeper red on, bright red braking.
    const flash = now < run.flashUntil && Math.floor((run.flashUntil - now) / 0.12) % 2 === 0;
    const lit = run.engine, dark = state.darkness;
    built.head.emissiveIntensity = flash ? 2.5 : lit ? 1.4 + dark * 2 : 0.05;
    built.headGlow.opacity = flash ? 0.9 : headGlowOpacity(lit, dark);
    const braking = run.engine && (run.braking || (Math.abs(run.speed) < 0.05 && (state.keys.has("KeyS") || state.keys.has("ArrowDown")) && driving));
    built.tail.color.setHex(braking || flash ? 0xff0000 : lit ? 0x9a1510 : 0x5a2220);
    built.tail.emissiveIntensity = braking || flash ? 2.2 : lit ? 0.45 + dark * 0.8 : 0.04;
    built.glow.opacity = braking ? 0.9 : 0;
    run.park = run.gear === PARK;
    // (Reverse lamps: white while it's in R with the engine running, or rolling backward with it on.)
    const backing = run.engine && (run.gear === REVERSE || run.speed < -0.3);
    built.rev.emissiveIntensity = backing ? 2.4 : 0.02; built.rev.color.setHex(backing ? 0xffffff : 0xd9dde2);
    if (beam.current) {
      const front = spec.L / 2 + 0.1, w = carToWorld(run, front, spec.nose - 0.11, 0, tmp.v);
      beam.current.position.set(w.x, run.susp.h + spec.nose - 0.11, w.z);
      carToWorld(run, front + 30, 0, 0, tmp.v); beamTarget.position.set(tmp.v.x, run.susp.h, tmp.v.z); beamTarget.updateMatrixWorld();
      beam.current.intensity = lit ? 10 + dark * 70 : 0;
      // (Karts have no headlight: the light stays mounted but off, so the light count never changes.)
      beam.current.visible = dark > 0.03 && !isKartModel(spec.id);
    }
    const body = bodyRef.current;
    if (body) {
      body.setNextKinematicTranslation({ x: run.pos.x, y: run.susp.h, z: run.pos.z });
      body.setNextKinematicRotation(tmp.q.setFromEuler(tmp.e.set(0, run.yaw - Math.PI / 2, 0)));
    }
    if (built.trunk.kind === "bed") keepBed(state, `own${index}`, run.model, run.pos.x, run.pos.z, run.yaw, run.susp.h, state.carBoxes[index] ?? null, undefined, [Math.sin(run.yaw) * run.speed, Math.cos(run.yaw) * run.speed]);
    outer.current.updateMatrixWorld(true);
  }, -0.97);

  const door = (i: number) => () => {
    const run = state.cars[index]; if (!run || !run.view) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
    const d = built.doors[i]; if (!d) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
    const spec = built.spec, mid = (d.front + d.back) / 2;
    const w = carToWorld(run, mid, spec.belt - 0.25, d.side * (spec.W / 2 + 0.02));
    const at = doorAt(state, run);
    const show = state.inAuto === null && waterAt(run.pos.x, run.pos.z) <= spec.roof - 0.1 && !run.locked && !busy(state) && at?.seat === i;
    return { visible: show, x: w.x, y: w.y, z: w.z, time: state.simulationTime, box: aimBox(w.x, run.pos.y + spec.sill, w.z, 0.3, spec.roof - spec.sill, d.front - d.back, run.yaw) };
  };
  const lock = () => {
    const run = state.cars[index]; if (!run || !run.view) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
    const spec = built.spec, w = carToWorld(run, (spec.rf + spec.rr) / 2, spec.roof + 0.35, 0);
    const show = state.inAuto === null && run.locked && run.flood === undefined && waterAt(run.pos.x, run.pos.z) <= spec.roof - 0.1 && !busy(state) && !!doorAt(state, run) && !(atBoot(state, run, built).behind && trunkUsable(tcar, built));
    return { visible: show, x: w.x, y: w.y, z: w.z, time: state.simulationTime, label: keyHeld(state, index) ? "E  LOCKED" : "LOCKED", box: aimBox(run.pos.x, run.pos.y, run.pos.z, spec.W, spec.roof, spec.L, run.yaw) };
  };
  return <>
    <group ref={outer}><group rotation-y={-Math.PI / 2}><group ref={tilt}><primitive object={built.group} /></group></group></group>
    <group ref={trailerHold} />
    <InteractionPrompt state={state} sample={() => {
      const run = state.cars[index], t = run?.trailer;
      if (!run || !t || state.lent.has(index)) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
      const [x, z] = fromTrailer(t, TRAILER.DR - 0.1, 0);
      const show = state.inAuto === null && !busy(state) && !state.trunk && nearRamp(state, t) && Math.abs(run.speed) < 0.3 && hasKey(state, index);
      return { visible: show, x, y: deckY(t, TRAILER.DR) + 0.45, z, time: state.simulationTime, box: aimBox(x, t.y, z, TRAILER.RAMP_W, TRAILER.DECK + 1.2, 1.2, t.yaw) };
    }} />
    <primitive object={beamTarget} />
    <spotLight ref={beam} target={beamTarget} color="#fff0cd" intensity={0} distance={HEADLIGHT_REACH} angle={0.42} penumbra={0.55} decay={1} />
    {[0, 1, 2, 3].map((i) => <InteractionPrompt key={i} state={state} sample={door(i)} />)}
    <InteractionPrompt state={state} sample={lock} />
    {/* (A kart has no doors: its E sign sits over its seat when you can get in.) */}
    {built.doors.length === 0 && <InteractionPrompt state={state} sample={() => {
      const run = state.cars[index], seat = built.seats[0];
      if (!run?.view || !seat) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
      const w = carToWorld(run, seat.x, seat.hip.y + 0.35, seat.z), at = doorAt(state, run), spec = built.spec;
      const show = state.inAuto === null && !run.locked && !busy(state) && at?.seat === 0 && waterAt(run.pos.x, run.pos.z) <= spec.roof - 0.1;
      return { visible: show, x: w.x, y: w.y, z: w.z, time: state.simulationTime, box: aimBox(run.pos.x, run.pos.y, run.pos.z, spec.W, spec.roof, spec.L, run.yaw) };
    }} />}
    <InteractionPrompt state={state} sample={() => { const run = state.cars[index]; return run?.view ? trunkSign(state, tcar, built, state.inAuto === null && !busy(state)) : { visible: false, x: 0, y: 0, z: 0, time: 0 }; }} />
    <TrunkItems built={built} state={state} hand kinds={tcar.items} />
  </>;
}

/** Another player's car, drawn from what they send (eased between updates), with its doors, wheels and lights. */
function RemoteCarView({ state, peer, index, model }: { state: GameState; peer: string; index: number; model: string }) {
  const built = useMemo<BuiltCar>(() => buildCar(carSpec(model)), [model]);
  useEffect(() => () => built.dispose(), [built]);
  const outer = useRef<THREE.Group>(null), tilt = useRef<THREE.Group>(null);
  const cur = useRef<number[] | null>(null), lidNow = useRef(0);
  // (Its trailer as they send it: made when it first shows up, put where they have it.)
  const trailerHold = useRef<THREE.Group>(null), trailerView = useRef<BuiltTrailer | null>(null), trailerAt = useRef<TrailerState | null>(null);
  const gidRef = useRef("");
  useEffect(() => () => { trailerView.current?.dispose(); trailerView.current = null; }, [built]);
  useEffect(() => () => { if (gidRef.current) remoteTrailerAt.delete(gidRef.current); }, []);
  // (Solid here too, as it's drawn: people knocked down hit it and can land on it.)
  const { world, rapier } = useRapier();
  const bodyRef = useRef<ReturnType<typeof world.createRigidBody> | null>(null);
  useEffect(() => {
    const body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
    body.userData = "car";
    for (const h of carHulls(built.spec)) { const d = rapier.ColliderDesc.convexHull(h); if (d) world.createCollider(d.setFriction(0.9).setCollisionGroups(CAR_GROUPS), body); }
    bodyRef.current = body;
    return () => { try { if (body.isValid()) world.removeRigidBody(body); } catch { /* the world is gone */ } bodyRef.current = null; };
  }, [world, rapier, built]);
  const kq = useMemo(() => ({ q: new THREE.Quaternion(), e: new THREE.Euler() }), []);
  // Its boot: open (or a pickup's bed), anyone may use it; what you put in or take goes to its owner as a request,
  // shown here at once (until their next update says what's in it).
  const tkey = `r${peer}|${index}`;
  const rbeam = useRef<THREE.SpotLight>(null);
  const rbeamTarget = useMemo(() => new THREE.Object3D(), []);
  const tcar = useMemo<TrunkCar & { wire: string; list: TrunkThing[]; at: { x: number; z: number; t: number } }>(() => {
    const o = {
      pos: new THREE.Vector3(), yaw: 0, speed: 0, lid: 0, mine: false, wire: "", list: [] as TrunkThing[], at: { x: 0, z: 0, t: 0 },
      setLid: () => {},
      items: () => o.list,
      put: (k: TrunkThing) => { o.list = [...o.list, k]; sendTrunkOp(state, peer, index, "in", k); },
      take: (k: TrunkThing) => { const i = o.list.lastIndexOf(k); if (i >= 0) o.list = o.list.filter((_, j) => j !== i); sendTrunkOp(state, peer, index, "out", k); },
    };
    return o;
  }, [state, peer, index]);
  // (Its frame, so the bodies of whoever is in it are drawn in it here.)
  useEffect(() => { const key = `${peer}|${index}`; state.remoteCarFrames.set(key, built.group); return () => { if (state.remoteCarFrames.get(key) === built.group) state.remoteCarFrames.delete(key); }; }, [state, peer, index, built]);
  useFrame((_, raw) => {
    const w = state.remoteCars.get(peer)?.[index];
    if (!w || !outer.current || !tilt.current) return;
    const dt = Math.min(raw, 0.05), k = 1 - Math.exp(-12 * dt);
    const want = w.slice(1, 13) as number[];
    if (!cur.current || Math.hypot(want[0]! - cur.current[0]!, want[2]! - cur.current[2]!) > 6) cur.current = [...want];
    const c = cur.current;
    for (let j = 0; j < c.length; j++) {
      if (j === 3 || j === 7) { const d = Math.atan2(Math.sin(want[j]! - c[j]!), Math.cos(want[j]! - c[j]!)); c[j] = c[j]! + d * k; }
      else c[j] = c[j]! + (want[j]! - c[j]!) * k;
    }
    // (Carried on a trailer — yours, or anyone's as drawn here: it stands on that deck exactly, never lagging behind it.)
    const ride = readCarried(w[20]), rideT = ride ? trailerByGid(state, ride.gid) : null;
    if (ride && rideT) {
      const [px, pz] = fromTrailer(rideT, ride.lx, ride.lz), cc = Math.cos(ride.ryaw);
      c[0] = px; c[1] = deckY(rideT, ride.lx, ride.lz); c[2] = pz; c[3] = rideT.yaw + ride.ryaw; c[4] = rideT.pitch * cc; c[5] = rideT.roll * cc;
    }
    const [x, h, z, yaw, p, r, steer, spin, d0, d1, d2, d3] = c as [number, number, number, number, number, number, number, number, number, number, number, number];
    outer.current.position.set(x, h, z); outer.current.rotation.y = yaw;
    tilt.current.rotation.set(r, 0, p, "XYZ");
    const spec = built.spec;
    for (const wh of built.wheels) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
      const ground = wheelGround((gx, gz) => garageGround(gx, gz, h) ?? floorHeight(gx, gz), x + fx * wh.x + rx * wh.z, z + fz * wh.x + rz * wh.z, fx, fz, spec.r).h, body = h + wh.x * Math.sin(p) - wh.z * Math.sin(r);
      wh.steer.position.y = spec.r + Math.max(-0.16, Math.min(0.16, ground - body));
      wh.steer.rotation.y = wh.front ? steer : 0; wh.spin.rotation.z = -spin;
    }
    built.wheelTurn.rotation.x = -steer * 2.2;
    built.needle.rotation.z = needleAngle(tcar.speed * 2.236936);
    [d0, d1, d2, d3].forEach((o, i) => { const d = built.doors[i]!; d.open = o; d.piv.rotation.y = d.side * o * 1.1; });
    if (built.lid) { const want = typeof w[15] === "number" ? w[15] : 0; lidNow.current += (want - lidNow.current) * k; built.lid.rotation.z = -built.trunk.open * lidNow.current; }
    const lit = w[13] === 1, braking = ((w[14] as number) & 1) === 1, backing = ((w[14] as number) & 2) === 2, dark = state.darkness;
    built.rev.emissiveIntensity = backing ? 2.4 : 0.02; built.rev.color.setHex(backing ? 0xffffff : 0xd9dde2);
    built.head.emissiveIntensity = lit ? 1.4 + dark * 2 : 0.05;
    built.headGlow.opacity = headGlowOpacity(lit, dark);
    built.tail.color.setHex(braking ? 0xff0000 : lit ? 0x9a1510 : 0x5a2220);
    built.tail.emissiveIntensity = braking ? 2.2 : lit ? 0.45 + dark * 0.8 : 0.04;
    built.glow.opacity = braking ? 0.9 : 0;
    if (rbeam.current) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw), front = spec.L / 2 + 0.1;
      rbeam.current.position.set(x + fx * front, h + spec.nose - 0.11, z + fz * front);
      rbeamTarget.position.set(x + fx * (front + 30), h, z + fz * (front + 30)); rbeamTarget.updateMatrixWorld();
      rbeam.current.intensity = lit ? 10 + dark * 70 : 0;
      rbeam.current.visible = dark > 0.03 && !isKartModel(spec.id);
    }
    outer.current.updateMatrixWorld(true);
    const twr = readTrailerWire(w[19]);
    if (twr && trailerHold.current) {
      if (!trailerView.current) { trailerView.current = buildTrailer(built); trailerHold.current.add(trailerView.current.outer); }
      // (Eased toward what they sent, like the truck — jumps snap.)
      const a = trailerAt.current;
      if (!a || Math.hypot(a.x - twr.x, a.z - twr.z) > 6) trailerAt.current = { ...twr };
      else {
        a.x += (twr.x - a.x) * k; a.z += (twr.z - a.z) * k; a.y += (twr.y - a.y) * k; a.pitch += (twr.pitch - a.pitch) * k; a.roll += (twr.roll - a.roll) * k; a.ramp += (twr.ramp - a.ramp) * k;
        a.yaw += Math.atan2(Math.sin(twr.yaw - a.yaw), Math.cos(twr.yaw - a.yaw)) * k; a.spin += Math.atan2(Math.sin(twr.spin - a.spin), Math.cos(twr.spin - a.spin)) * k;
        a.want = twr.want;
      }
      trailerHold.current.visible = true;
      trailerView.current.place(trailerAt.current!);
      if (typeof w[17] === "string" && w[17]) { gidRef.current = w[17]; remoteTrailerAt.set(w[17], trailerAt.current!); }
    } else {
      if (trailerHold.current) trailerHold.current.visible = false;
      if (gidRef.current) { remoteTrailerAt.delete(gidRef.current); gidRef.current = ""; }
    }
    const kb = bodyRef.current;
    if (kb) { kb.setNextKinematicTranslation({ x, y: h, z }); kb.setNextKinematicRotation(kq.q.setFromEuler(kq.e.set(0, yaw - Math.PI / 2, 0))); }
    // (The boot: where, how fast, the lid, what's in it.)
    const now = state.simulationTime, sdt = now - tcar.at.t;
    if (sdt > 0) { const v = Math.hypot(x - tcar.at.x, z - tcar.at.z) / sdt; tcar.speed += (v - tcar.speed) * Math.min(1, sdt * 8); tcar.at = { x, z, t: now }; }
    tcar.pos.set(x, h, z); tcar.yaw = yaw; tcar.lid = lidNow.current;
    const tw = typeof w[16] === "string" ? w[16] : "";
    if (tw !== tcar.wire) { tcar.wire = tw; tcar.list = tw ? tw.split(",").filter(isTrunkThing) : []; }
    if (state.inAuto === null && !busy(state)) trunkE(state, tcar, built, tkey);
    stepTrunk(state, tcar, built, tkey);
    if (built.trunk.kind === "bed") keepBed(state, `r${peer}|${index}`, model, x, z, yaw, h, state.carBoxes.find((b) => Math.abs(b.x - w[1]) < 1e-6 && Math.abs(b.z - w[3]) < 1e-6) ?? null);
  }, -0.97);
  return <>
    <group ref={outer}><group rotation-y={-Math.PI / 2}><group ref={tilt}><primitive object={built.group} /></group></group></group>
    <InteractionPrompt state={state} sample={() => trunkSign(state, tcar, built, state.inAuto === null && !busy(state))} />
    <TrunkItems built={built} state={state} hand={state.trunk?.car === tkey} kinds={tcar.items} />
    <group ref={trailerHold} />
    <primitive object={rbeamTarget} />
    <spotLight ref={rbeam} target={rbeamTarget} color="#fff0cd" intensity={0} distance={HEADLIGHT_REACH} angle={0.42} penumbra={0.55} decay={1} />
  </>;
}
