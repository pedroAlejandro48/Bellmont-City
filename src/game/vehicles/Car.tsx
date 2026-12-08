// The cars you own (life.cars) in the world: each drawn from its model (carModel.ts), solid (a kinematic Rapier box
// for the camera and ragdolls; a footprint for people on foot), with its doors, wheels, lights and springs. The car
// key (inventory "carKey") held in the hand: E unlocks, L locks (the lights flash). Unlocked, every door has an E:
// you walk up behind it, open it by the handle, get in (vehicles/carMoves.ts) and shut it from inside. In the
// driver's seat: Enter starts and stops the engine, P puts it in Park (and out), W/S/A/D (or the touch buttons, or
// the joystick) drive. E gets out (stopped). Player.tsx poses the body from `run.pose` in the car's frame.

import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { aimBox } from "../aim";
import { InteractionPrompt } from "../InteractionPrompt";
import { circleBoxPush, floorHeight, footprintBlocked, scooterFootprint, stickDrive, type SolidBox } from "../config";
import { holding, handsFullMessage } from "../handsHeld";
import { heldKind } from "../invRuntime";
import { toast, type CarRun, type GameState } from "../state";
import type { OwnedCar } from "../life";
import { buildCar, carHulls, carSpec, type BuiltCar } from "./carModel";
import { carSpeed, carSteer, carYawStep, doorDrive, IN_SECONDS, pitchFromForces, spring } from "./carDrive";
import { inKeys, outsideSpot, posePath, seatedPose, stand } from "./carMoves";
import { walkUp } from "./bikeMount";

/** Membership: cars (0x0008); they never touch traffic's bodies (0x0004), like bikes. */
const CAR_GROUPS = (0x0008 << 16) | (0xffff & ~0x0004);
/** How near the spot behind a door (m) E reaches; how slow the car must be to get out (m/s); hitting a person faster than this knocks them down. */
const REACH = 1.45, OUT_SPEED = 0.8, KNOCK = 4.5;
const MPH = 2.236936;

function runOf(c: OwnedCar): CarRun {
  return {
    model: c.model, pos: new THREE.Vector3(c.x, c.y, c.z), yaw: c.yaw, speed: 0, steer: 0, spin: 0, engine: false, park: c.park, locked: c.locked,
    braking: false, accel: 0, doors: [0, 0, 0, 0], seat: null, act: null, susp: { h: c.y, hv: 0, p: 0, pv: 0, r: 0, rv: 0 }, flashUntil: 0, view: null, pose: null,
  };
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
/** The car you're driving (in the driver's seat, not getting in or out). */
export const drivingCar = (s: GameState) => { const r = s.inAuto !== null ? s.cars[s.inAuto] : undefined; return r && r.seat === 0 && !r.act ? r : null; };
/** The car you're sitting in (any seat, not getting in or out). */
export const seatedCar = (s: GameState) => { const r = s.inAuto !== null ? s.cars[s.inAuto] : undefined; return r && r.seat !== null && !r.act ? r : null; };
export const carMph = (s: GameState) => { const r = drivingCar(s); return r ? Math.abs(r.speed) * MPH : 0; };

const keyHeld = (s: GameState) => heldKind(s) === "carKey";
const hasKey = (s: GameState) => s.life.inventory.includes("carKey");
const busy = (s: GameState) => !!(s.accident || s.health <= 0 || s.bench || s.script || s.seat || s.interior || s.level || s.pillion || s.scooter.riding || s.scooter.action || s.home);

/** The door you'd use: the nearest seat whose spot behind its door is within reach. */
function doorAt(s: GameState, run: CarRun): { seat: number; d: number } | null {
  if (!run.view) return null;
  let best: { seat: number; d: number } | null = null;
  for (let i = 0; i < 4; i++) {
    const o = outsideSpot(run.view.built, i), w = carToWorld(run, o.x, 0, o.z);
    const d = Math.hypot(w.x - s.pos.x, w.z - s.pos.z);
    if (d < REACH && (!best || d < best.d)) best = { seat: i, d };
  }
  return best;
}

/** A car as the others in a room see it: model, x, body height, z, yaw, pitch, roll, steer, wheel turn, the four
 * doors (0..1), engine on, braking. Sent ~10×/s while anything changes (RoomScene `cars`). */
export type CarWire = [string, number, number, number, number, number, number, number, number, number, number, number, number, 0 | 1, 0 | 1];
const r3 = (n: number) => Math.round(n * 1000) / 1000;
export function carsWire(state: GameState): CarWire[] {
  return state.cars.map((c) => [c.model, r3(c.pos.x), r3(c.susp.h), r3(c.pos.z), r3(c.yaw), r3(c.susp.p), r3(c.susp.r), r3(c.steer), r3(c.spin % (Math.PI * 2)), r3(c.doors[0]), r3(c.doors[1]), r3(c.doors[2]), r3(c.doors[3]), c.engine ? 1 : 0, c.braking ? 1 : 0]);
}
export function isCarWire(v: unknown): v is CarWire[] {
  return Array.isArray(v) && v.every((r) => Array.isArray(r) && r.length === 15 && typeof r[0] === "string" && r.slice(1, 13).every((n) => typeof n === "number" && Number.isFinite(n)));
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
  // (Engine sign: shown until Enter has been pressed once, on this device.)
  useEffect(() => { try { state.carHintDone = localStorage.getItem("bellmont-engine-hint") === "1"; } catch { /* private mode */ } }, [state]);
  useFrame(() => {
    const life = state.life.cars;
    syncCars(state);
    if (count !== state.cars.length) setCount(state.cars.length);
    // What traffic and people on foot see of them.
    state.carSpots.length = 0; state.carBoxes.length = 0;
    state.cars.forEach((run, i) => {
      const spec = carSpec(run.model), b = carBox(run, spec);
      state.carBoxes.push(b);
      for (const k of [-0.36, 0, 0.36]) { const w = carToWorld(run, k * spec.L, 0, 0); state.carSpots.push({ key: `car${i}:${k}`, x: w.x, z: w.z, speed: run.speed }); }
      // Kept in the save as it is.
      const own = life[i]; if (own) { own.x = run.pos.x; own.y = run.pos.y; own.z = run.pos.z; own.yaw = run.yaw; own.locked = run.locked; own.park = run.park; own.model = run.model; }
    });
    // Other players' cars (rooms): solid, and seen by traffic.
    for (const [peer, rows] of state.remoteCars) rows.forEach((w, i) => {
      const spec = carSpec(w[0]);
      state.carBoxes.push({ x: w[1], z: w[3], hx: spec.W / 2, hz: spec.L / 2 + 0.03, yaw: w[4] });
      for (const k of [-0.36, 0, 0.36]) state.carSpots.push({ key: `rc${peer}:${i}:${k}`, x: w[1] + Math.sin(w[4]) * k * spec.L, z: w[3] + Math.cos(w[4]) * k * spec.L, speed: 0 });
    });
    const keys = [...state.remoteCars].flatMap(([peer, rows]) => rows.map((w, i) => `${peer}|${i}|${w[0]}`)).join(",");
    if (keys !== remoteKeys) setRemoteKeys(keys);
  }, -0.975);
  // (What was pressed for a car and not used by one is let go.)
  useFrame(() => { state.carEngineQueued = false; state.carParkQueued = false; state.carLockQueued = false; }, -0.96);
  return <>
    {Array.from({ length: Math.min(count, state.cars.length) }, (_, i) => <CarView key={i} state={state} index={i} />)}
    {remoteKeys.split(",").filter(Boolean).map((k) => { const [peer, i, model] = k.split("|"); return <RemoteCarView key={k} state={state} peer={peer!} index={Number(i)} model={model!} />; })}
  </>;
}

function CarView({ state, index }: { state: GameState; index: number }) {
  const { world, rapier } = useRapier();
  const run0 = state.cars[index]!;
  const built = useMemo<BuiltCar>(() => buildCar(carSpec(run0.model)), [run0.model]);
  const outer = useRef<THREE.Group>(null), tilt = useRef<THREE.Group>(null);
  useEffect(() => () => built.dispose(), [built]);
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

  useFrame((_, raw) => {
    const run = state.cars[index];
    if (!run || !outer.current || !tilt.current) return;
    const dt = Math.min(raw, 0.05), now = state.simulationTime, spec = built.spec, mine = state.inAuto === index;
    run.view = { built, frame: built.group };
    // ----- input: getting in, out, the engine, Park, the lock -----
    if (mine && run.act === null && run.seat !== null) {
      if (state.interactQueued || state.jumpQueued) {
        state.interactQueued = false; state.jumpQueued = false;
        if (Math.abs(run.speed) < OUT_SPEED) { run.act = { kind: "out", seat: run.seat, at: now, origin: state.pos.clone(), yaw: state.rotY, walk: 0 }; run.seat = null; }
      }
      if (run.seat === 0 || run.act?.seat === 0) {
        if (state.carEngineQueued) { run.engine = !run.engine; state.carHintDone = true; try { localStorage.setItem("bellmont-engine-hint", "1"); } catch { /* private mode */ } }
        if (state.carParkQueued) { if (Math.abs(run.speed) < 2 || run.park) run.park = !run.park; }
      }
      state.carEngineQueued = false; state.carParkQueued = false; state.carLockQueued = false;
    }
    if (state.inAuto === null) {
      const near = Math.hypot(run.pos.x - state.pos.x, run.pos.z - state.pos.z) < 14;
      if (state.carLockQueued && near && keyHeld(state) && !run.locked) { state.carLockQueued = false; run.locked = true; run.flashUntil = now + 0.7; }
      if (state.interactQueued && !busy(state)) {
        const door = doorAt(state, run);
        if (door && run.locked && keyHeld(state)) { state.interactQueued = false; run.locked = false; run.flashUntil = now + 0.45; }
        else if (door && !run.locked) {
          state.interactQueued = false;
          const other = holding(state, "left") ?? (state.heldSlot === null ? holding(state, "right") : null);
          if (other) { const m = handsFullMessage(); toast(state, m.title, "warn", m.body); }
          else if (door.seat === 0 && !hasKey(state)) toast(state, "You need the car key", "warn", "Keep the car key in your inventory to drive.");
          else {
            // (The key or whatever was out goes back in the pocket: the hands take the handles.)
            state.heldSlot = null; if (state.phone.open) state.phone.open = false;
            const o = outsideSpot(built, door.seat), w = carToWorld(run, o.x, 0, o.z);
            run.act = { kind: "in", seat: door.seat, at: now, origin: state.pos.clone(), yaw: state.rotY, walk: 0.35 + Math.hypot(w.x - state.pos.x, w.z - state.pos.z) / 1.5 };
            state.inAuto = index; state.keys.clear(); state.jumpQueued = false;
          }
        }
      }
    }
    // ----- getting in / out: the pose for Player, the door -----
    run.pose = null;
    if (mine && run.act) {
      const a = run.act, t = now - a.at, turn = run.steer * 2.2, keys = inKeys(built, a.seat, turn);
      if (a.kind === "in") {
        if (t < a.walk) {
          const inv = tmp.m.copy(built.group.matrixWorld).invert(), o = a.origin.clone().applyMatrix4(inv);
          run.pose = walkUp(stand(o.x, o.z, a.yaw - run.yaw), keys[0]!.p, t / a.walk);
        } else {
          const tt = t - a.walk;
          run.pose = posePath(keys, tt); run.doors[a.seat] = doorDrive(tt);
          if (tt >= IN_SECONDS) { run.seat = a.seat; run.act = null; run.doors[a.seat] = 0; }
        }
      } else {
        const tt = IN_SECONDS - t;
        run.pose = posePath(keys, Math.max(0, tt)); run.doors[a.seat] = doorDrive(Math.max(0, tt));
        if (tt <= 0) {
          // Out, standing just behind the door facing the way the car faces.
          const o = outsideSpot(built, a.seat), w = carToWorld(run, o.x, 0, o.z);
          state.pos.set(w.x, floorHeight(w.x, w.z), w.z); state.rotY = run.yaw;
          run.act = null; run.doors[a.seat] = 0; state.inAuto = null; run.pose = null;
        }
      }
    }
    if (mine && run.seat !== null && !run.act) run.pose = seatedPose(built, run.seat, run.steer * 2.2);
    if (mine && run.seat !== null) { const o = outsideSpot(built, run.seat), w = carToWorld(run, o.x, 0, o.z); state.carOut = [w.x, floorHeight(w.x, w.z), w.z]; }
    // ----- driving -----
    const driving = mine && run.seat === 0 && !run.act && !state.accident && state.health > 0;
    const prev = run.speed;
    if (driving) {
      const keyL = state.keys.has("KeyA") || state.keys.has("ArrowLeft"), keyR = state.keys.has("KeyD") || state.keys.has("ArrowRight");
      const keyF = state.keys.has("KeyW") || state.keys.has("ArrowUp"), keyB = state.keys.has("KeyS") || state.keys.has("ArrowDown");
      const drive = keyL || keyR || keyF || keyB ? null : stickDrive(state.stick);
      const inp = { forward: drive ? drive.forward : keyF, back: drive ? drive.reverse : keyB, steer: drive ? drive.steer : Number(keyL) - Number(keyR), throttle: drive ? drive.throttle : 1 };
      const r = carSpeed(spec, run.speed, inp, run.engine, run.park, dt);
      run.speed = r.v; run.braking = r.braking;
      run.steer = carSteer(run.steer, inp.steer, run.speed, dt);
    } else {
      // (Nobody at the wheel: it rolls to a stop, the wheel comes back straight.)
      run.speed = Math.abs(run.speed) < 0.05 ? 0 : run.speed * Math.exp(-2.5 * dt);
      run.steer = carSteer(run.steer, 0, run.speed, dt); run.braking = false;
    }
    if (run.speed !== 0) {
      const yaw = run.yaw + carYawStep(run.speed, run.steer, spec.wb, dt);
      const nx = run.pos.x + Math.sin(yaw) * run.speed * dt, nz = run.pos.z + Math.cos(yaw) * run.speed * dt;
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
      const bikes = [...state.otherBikes, ...state.parkedBikes].map((b) => b.box);
      if (state.scooter.id !== null && !state.scooter.riding) bikes.push(scooterFootprint(state.scooter.pos.x, state.scooter.pos.z, state.scooter.yaw, state.scooter.fallen, state.scooter.fallSide));
      const otherCars = state.carBoxes.filter((_, i) => i !== index);
      const solid = footprintBlocked(box, others, [...state.vehicles.map((v) => v.box), ...bikes, ...otherCars]);
      tmp.q.setFromEuler(tmp.e.set(0, yaw - Math.PI / 2, 0));
      const g = floorHeight(nx, nz), b = built.box;
      const wall = world.intersectionWithShape({ x: nx, y: g + 0.45 + (b.hy * 2 - 0.45) / 2, z: nz }, tmp.q, new rapier.Cuboid(b.hx, (b.hy * 2 - 0.45) / 2, b.hz), undefined, undefined, undefined, bodyRef.current ?? undefined,
        (c) => { const o = c.parent()?.userData; return o !== "ragdoll" && o !== "vehicle" && o !== "scooter" && o !== "car" && (c.shape.type !== rapier.ShapeType.Cuboid || c.halfExtents().y > 0.2 && c.halfExtents().y < 100); });
      if (solid || wall || hitPerson) {
        // A thump: the body rocks on its springs by how hard it stopped.
        run.susp.pv += -Math.sign(run.speed) * Math.min(0.6, Math.abs(run.speed) * 0.05);
        run.speed = 0;
      } else { run.pos.x = nx; run.pos.z = nz; run.yaw = yaw; }
    }
    const accel = (run.speed - prev) / Math.max(dt, 1e-3);
    tmp.accel += (accel - tmp.accel) * (1 - Math.exp(-6 * dt)); run.accel = tmp.accel;
    run.spin += run.speed * dt / spec.r;
    // ----- the springs: each wheel on the ground under it (kerbs tilt the car), speeding up and braking pitch it -----
    const hw = spec.W / 2 - 0.15, fa = spec.wb / 2;
    const gAt = (x: number, z: number) => { const w = carToWorld(run, x, 0, z, tmp.v); return floorHeight(w.x, w.z); };
    const gFL = gAt(fa, -hw), gFR = gAt(fa, hw), gRL = gAt(-fa, -hw), gRR = gAt(-fa, hw);
    const hTarget = (gFL + gFR + gRL + gRR) / 4;
    const pTarget = Math.atan2((gFL + gFR) / 2 - (gRL + gRR) / 2, spec.wb) + pitchFromForces(spec, run.accel, run.braking);
    const rTarget = Math.atan2((gFL + gRL) / 2 - (gFR + gRR) / 2, spec.W - 0.3);
    const hs = spring(run.susp.h, run.susp.hv, hTarget, dt, 260, 16); run.susp.h = hs.x; run.susp.hv = hs.v;
    const ps = spring(run.susp.p, run.susp.pv, pTarget, dt); run.susp.p = ps.x; run.susp.pv = ps.v;
    const rs = spring(run.susp.r, run.susp.rv, rTarget, dt); run.susp.r = rs.x; run.susp.rv = rs.v;
    run.pos.y = hTarget;
    // ----- drawing -----
    outer.current.position.set(run.pos.x, run.susp.h, run.pos.z); outer.current.rotation.y = run.yaw;
    tilt.current.rotation.set(run.susp.r, 0, run.susp.p, "XYZ");
    for (const w of built.wheels) {
      // (Every wheel stays on the ground under it, whatever the body does.)
      const ground = gAt(w.x, w.z), body = run.susp.h + w.x * Math.sin(run.susp.p) - w.z * Math.sin(run.susp.r);
      w.steer.position.y = spec.r + Math.max(-0.16, Math.min(0.16, ground - body));
      w.steer.rotation.y = w.front ? run.steer : 0;
      w.spin.rotation.z = -run.spin;
    }
    built.wheelTurn.rotation.x = -run.steer * 2.2;
    built.doors.forEach((d, i) => { d.open = run.doors[i]!; d.piv.rotation.y = d.side * d.open * 1.1; });
    // Lights: headlights while the engine runs; tail lights grey-red off, deeper red on, bright red braking.
    const flash = now < run.flashUntil && Math.floor((run.flashUntil - now) / 0.12) % 2 === 0;
    const lit = run.engine, dark = state.darkness;
    built.head.emissiveIntensity = flash ? 2.5 : lit ? 0.7 + dark * 2.4 : 0.05;
    const braking = run.engine && (run.braking || (Math.abs(run.speed) < 0.05 && (state.keys.has("KeyS") || state.keys.has("ArrowDown")) && driving));
    built.tail.color.setHex(braking || flash ? 0xff0000 : lit ? 0x9a1510 : 0x5a2220);
    built.tail.emissiveIntensity = braking || flash ? 2.2 : lit ? 0.45 + dark * 0.8 : 0.04;
    built.glow.opacity = braking ? 0.9 : 0;
    const body = bodyRef.current;
    if (body) {
      body.setNextKinematicTranslation({ x: run.pos.x, y: run.susp.h, z: run.pos.z });
      body.setNextKinematicRotation(tmp.q.setFromEuler(tmp.e.set(0, run.yaw - Math.PI / 2, 0)));
    }
    outer.current.updateMatrixWorld(true);
  }, -0.97);

  const door = (i: number) => () => {
    const run = state.cars[index]; if (!run || !run.view) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
    const d = built.doors[i]!, spec = built.spec, mid = (d.front + d.back) / 2;
    const w = carToWorld(run, mid, spec.belt - 0.25, d.side * (spec.W / 2 + 0.02));
    const at = doorAt(state, run);
    const show = state.inAuto === null && !run.locked && !busy(state) && at?.seat === i;
    return { visible: show, x: w.x, y: w.y, z: w.z, time: state.simulationTime, box: aimBox(w.x, run.pos.y + spec.sill, w.z, 0.3, spec.roof - spec.sill, d.front - d.back, run.yaw) };
  };
  const lock = () => {
    const run = state.cars[index]; if (!run || !run.view) return { visible: false, x: 0, y: 0, z: 0, time: 0 };
    const spec = built.spec, w = carToWorld(run, (spec.rf + spec.rr) / 2, spec.roof + 0.35, 0);
    const show = state.inAuto === null && run.locked && !busy(state) && !!doorAt(state, run);
    return { visible: show, x: w.x, y: w.y, z: w.z, time: state.simulationTime, label: keyHeld(state) ? "E  LOCKED" : "LOCKED", box: aimBox(run.pos.x, run.pos.y, run.pos.z, spec.W, spec.roof, spec.L, run.yaw) };
  };
  return <>
    <group ref={outer}><group rotation-y={-Math.PI / 2}><group ref={tilt}><primitive object={built.group} /></group></group></group>
    {[0, 1, 2, 3].map((i) => <InteractionPrompt key={i} state={state} sample={door(i)} />)}
    <InteractionPrompt state={state} sample={lock} />
  </>;
}

/** Another player's car, drawn from what they send (eased between updates), with its doors, wheels and lights. */
function RemoteCarView({ state, peer, index, model }: { state: GameState; peer: string; index: number; model: string }) {
  const built = useMemo<BuiltCar>(() => buildCar(carSpec(model)), [model]);
  useEffect(() => () => built.dispose(), [built]);
  const outer = useRef<THREE.Group>(null), tilt = useRef<THREE.Group>(null);
  const cur = useRef<number[] | null>(null);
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
    const [x, h, z, yaw, p, r, steer, spin, d0, d1, d2, d3] = c as [number, number, number, number, number, number, number, number, number, number, number, number];
    outer.current.position.set(x, h, z); outer.current.rotation.y = yaw;
    tilt.current.rotation.set(r, 0, p, "XYZ");
    const spec = built.spec;
    for (const wh of built.wheels) {
      const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -Math.cos(yaw), rz = Math.sin(yaw);
      const ground = floorHeight(x + fx * wh.x + rx * wh.z, z + fz * wh.x + rz * wh.z), body = h + wh.x * Math.sin(p) - wh.z * Math.sin(r);
      wh.steer.position.y = spec.r + Math.max(-0.16, Math.min(0.16, ground - body));
      wh.steer.rotation.y = wh.front ? steer : 0; wh.spin.rotation.z = -spin;
    }
    built.wheelTurn.rotation.x = -steer * 2.2;
    [d0, d1, d2, d3].forEach((o, i) => { const d = built.doors[i]!; d.open = o; d.piv.rotation.y = d.side * o * 1.1; });
    const lit = w[13] === 1, braking = w[14] === 1, dark = state.darkness;
    built.head.emissiveIntensity = lit ? 0.7 + dark * 2.4 : 0.05;
    built.tail.color.setHex(braking ? 0xff0000 : lit ? 0x9a1510 : 0x5a2220);
    built.tail.emissiveIntensity = braking ? 2.2 : lit ? 0.45 + dark * 0.8 : 0.04;
    built.glow.opacity = braking ? 0.9 : 0;
    outer.current.updateMatrixWorld(true);
    const kb = bodyRef.current;
    if (kb) { kb.setNextKinematicTranslation({ x, y: h, z }); kb.setNextKinematicRotation(kq.q.setFromEuler(kq.e.set(0, yaw - Math.PI / 2, 0))); }
  }, -0.97);
  return <group ref={outer}><group rotation-y={-Math.PI / 2}><group ref={tilt}><primitive object={built.group} /></group></group></group>;
}
