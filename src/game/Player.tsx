import { withHair } from "./hair";
import { withHelmet } from "./helmet";
import { strappedIn, trackClosed } from "./kartState";
import { CIRCUIT, SITES, siteAt, siteWorldSolids, siteY, toSite, fenceSlide, onStairs as onCircStairs, STAND_STEP_UP as CIRC_STEP_UP } from "./circuit";
import { KART_CLUB, clubSolidsWorld, inKartClub, offTrack, onStandStairs, STAND_STEP_UP } from "./karting";
const CLUB_WORLD = clubSolidsWorld();
const CIRC_SOLIDS = new Map(SITES.map((st) => [st.id, siteWorldSolids(st)]));
import { fallHurt } from "./roofFall";
import { APT_FLOORS } from "./apartments";
import { FLOOR_CLEAR } from "./aptRoom";
import { skillLevel } from "./life";
import { PASS_TIME, USE_SECONDS } from "./invRuntime";
import { useCharacterColor } from "./characterColor";
import { ATMS } from "./places";
import { useFrame } from "@react-three/fiber";
import { serverNow } from "@/lib/serverTime";
import { poseAt, stageAt } from "./gym";
import { applyJoints } from "./gymPose";
import { Outfit } from "./Outfit";
import { heelLift, soleContacts } from "./clothes3d";
import { ankleOf, levelFeet } from "./feet";
import { HIPS_Y, heightScale, withHeight } from "./bodyHeight";
import { withUniform } from "./uniformDress";
import { uniformKind } from "./workShift";
const SOLE_V = new THREE.Vector3();
/** How much a knee may bend to lift a foot onto higher ground (m) before the body rises instead. */
const KNEE_TAKE = 0.32;
const THIGH = 0.46, SHIN = 0.46;
/** Lifts a foot straight up by `h` (in the leg's own units): its thigh (rotation.x, − forward) and knee (+ bent)
 * solved again as two bones of 0.46 m reaching the same spot `h` higher, the knee bending forward. */
function raiseFoot(shin: THREE.Object3D, h: number) {
  const thigh = shin.parent;
  if (!thigh) return;
  const a = thigh.rotation.x, k = shin.rotation.x;
  const y = -THIGH * Math.cos(a) - SHIN * Math.cos(a + k) + h, z = -THIGH * Math.sin(a) - SHIN * Math.sin(a + k);
  const d = Math.min(THIGH + SHIN - 1e-4, Math.max(0.15, Math.hypot(y, z)));
  const kk = Math.acos(Math.max(-1, Math.min(1, (d * d - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN))));
  const th = Math.atan2(-z, -y), aa = th - Math.atan2(SHIN * Math.sin(kk), THIGH + SHIN * Math.cos(kk));
  thigh.rotation.x = aa; shin.rotation.x = kk;
}
const TILT_ID = new THREE.Quaternion();
const TILT_N = new THREE.Vector3(), TILT_UP = new THREE.Vector3(0, 1, 0), TILT_Q = new THREE.Quaternion(), TILT_Y = new THREE.Quaternion();
/** The ground's slope under the body as a turn in the body's own frame (null where it's level). */
function groundTilt(state: GameState, p: THREE.Vector3, yaw: number) {
  const e = 0.35, gx = groundAt(state, p.x + e, p.z) - groundAt(state, p.x - e, p.z), gz = groundAt(state, p.x, p.z + e) - groundAt(state, p.x, p.z - e);
  // (Kerbs and steps aren't slopes: only a gentle-to-steep hillside, up to ~50°.)
  if (Math.abs(gx) < 0.01 && Math.abs(gz) < 0.01) return null;
  if (Math.abs(gx) > 0.9 || Math.abs(gz) > 0.9) return null;
  TILT_N.set(-gx / (2 * e), 1, -gz / (2 * e)).normalize().applyQuaternion(TILT_Y.setFromAxisAngle(TILT_UP, -yaw));
  return TILT_Q.setFromUnitVectors(TILT_UP, TILT_N);
}

import { HoodMove } from "./HoodMove";
import { BagRig } from "./BagWorld";
import { myBagLook } from "./bagRuntime";
import { POLES, carryElbow, reachArm } from "./arms";
import { poseRig, partAt } from "./vehicles/rigIK";
import { bikeSeats } from "./vehicles/bikeModel";
import { bikeFrame, bikeWorld, grips, mountPose, passengerSeated, riderSeated, standing, walkUp, MOUNT_WALK, MOUNT_MOVE, DISMOUNT_SECONDS, PILLION_MOVE } from "./vehicles/bikeMount";
import { groundY, kick, standFoot, standOf, leanLift, FOOT_LEAN, FOOT_LEAN_MAX } from "./vehicles/kickstand";
import { roadHeight, BRIDGE_HALF, WATER_Y, waterAt, PARA_W, RAIL_TOP, bridgeSolidsNear, type BridgeSolid } from "./terrain";
import { BRIDGE_X, RIVER_W, BRIDGE_PAST, MAIN_ROAD_CENTER as BRIDGE_Z, WORLD_HALF } from "./config";
/** Only real reversing (faster than this, m/s) turns the rider round to look back: a bike settling or creeping back on a
 * slope used to, which took the hands off the grips. */
const REVERSE_LOOK = 0.5;
const IK_M1 = new THREE.Matrix4(), IK_M2 = new THREE.Matrix4(), IK_M3 = new THREE.Matrix4(), IK_M4 = new THREE.Matrix4(), PL_E = new THREE.Euler(), PL_Q = new THREE.Quaternion();
import { DROP_TIME, EAT_SECONDS, GRAB_TIME, PACK_SIZE, dropReach, grabReach } from "./food";
import { FOOD_SCALE, biteCount } from "./dishes";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { drinkHeight } from "./InventoryWorld";
import { SIGNAL_POLES, benchJoints, benchPose, floorHeight, cameraRelativeVelocity, SCOOTER_MOUNT_SECONDS, SCOOTER_PICKUP_SECONDS, type City, PARK_SOLIDS, circleBoxPush, bikePushShare, scooterFootprint, scooterSide, SCOOTER_TIP, BENCH_SEATS, BENCH_SIT_SECONDS, BENCH_STAND_SECONDS, benchStandHeight, BENCH_SEAT_TOP, BENCH_BACK_TOP, BENCH_BACKRESTS, FALLEN_BIKE_TOP, fallenBikeStandHeight, PARK_BINS, BIN, DEALER, PARKING_LOTS } from "./config";
import { groundAt, solidBikes } from "./state";
import { HANDOVER } from "../multiplayer/HandOver";
import type { GameState } from "./state";
import { BODY_PARTS, CharacterBody, useBodyRig } from "./CharacterBody";
import { bumpOthers } from "@/multiplayer/bump";
import { CHAIR, stepPerson, toLocal, toWorld } from "./restaurantRoom";
import { GARAGE, garageWalls, garages, underground } from "./garage";
import { rayProps, roomItems, roomProps, type Prop } from "./props";
import { BED_FALL_HURT, BED_FALL_SPEED, bedLocal, bedWorld, clampInBed, overBed, pruneBeds } from "./vehicles/beds";
import { toast } from "./state";
import { frameError } from "./frameError";
/** Hip height (above the floor) sat on a bed's edge, and lying on it. */
const NO_KEYS: ReadonlySet<string> = new Set();
export const BED_SIT_HIPS = 0.62, BED_LIE_HIPS = 0.71;

// feel constants
const WALK = 2.2;
const RUN = 6.2;
const ACCEL = 12;
const GRAVITY = 22;
// Swimming: the water must reach the neck (SWIM_IN deep) to start, and get shallower than SWIM_OUT to stand again;
// afloat the feet are SWIM_FLOAT under the surface (head out). Swimming pace in m/s.
const SWIM_IN = 1.45, SWIM_OUT = 1.3, SWIM_FLOAT = 1.42, SWIM_SPEED = 1.35;
/** Front crawl: how far the body tips forward (radians from upright), how deep the hips ride under the surface, and
 * each arm's share of its circle spent pulling under the water. */
const SWIM_PITCH = 1.3, SWIM_HIPS = 0.06, SWIM_WARP = 0.1;
/** Running cadence (radians of the stride cycle per metre: slower than the old 2.4 by 0.6, same speed, longer strides),
 * each foot's share of a cycle on the ground, and how high the body flies between steps. */
const RUN_RATE = 2.4 * 0.6 * 1.3, RUN_STANCE = 0.25, RUN_HOP = 0.06;
/** One running leg at `u` (0..1) of its cycle: thigh angle (negative = forward) and knee bend. Planted for the first
 * RUN_STANCE — landing a little ahead, the knee giving a bit, pushing off straight behind — then the swing. */
function runLeg(u: number) {
  const sm = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
  if (u < RUN_STANCE) {
    const s = u / RUN_STANCE;
    return { hip: -0.65 + 1.35 * s, knee: 0.28 - 0.22 * s + 0.32 * Math.sin(Math.PI * s) };
  }
  const w = (u - RUN_STANCE) / (1 - RUN_STANCE);
  const hip = w < 0.68 ? 0.7 - 1.8 * sm(w / 0.68) : -1.1 + 0.45 * sm((w - 0.68) / 0.32);
  const knee = w < 0.38 ? 0.06 + 2.14 * sm(w / 0.38) : 2.2 - 1.92 * sm((w - 0.38) / 0.62);
  return { hip, knee };
}
const JUMP_V = 7.2;
/** The top of the head above the feet (standing), and the elevator car's clear height. */
const HEAD_TOP = 1.9, CAR_CLEAR = 2.4;
const RADIUS = 0.35;
/** Swimming: circles along the body from the hips forward (distance ahead, radius): the chest, the head and the
 * hands stretched out ahead in the stroke (SWIM_REACH from the hips). */
const SWIM_REACH = 1.55;
const SWIM_BODY: [number, number][] = [[0, RADIUS], [0.45, 0.3], [0.9, 0.24], [1.25, 0.18], [SWIM_REACH, 0.12]];
const STAND_BODY: [number, number][] = [[0, RADIUS]];
/** Exhausted (hunger, thirst or energy at 0): a slow, struggling walk. */
const TIRED_WALK = WALK * 0.5;
/** On a flight of stairs: this much of the usual pace (a tread at a time, up or down). */
const STAIR_PACE = 0.375;
/** Hand height leaning on something (above the feet): about the bent-over head's. */
const LEAN_HAND = 1.42;
type Plant = { side: 1 | -1; mode: "side" | "front"; at: THREE.Vector3; from: THREE.Vector3 | null; k: number; blend: number; lost: boolean };

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

type Colliders = { boxes: { minX: number; maxX: number; minZ: number; maxZ: number; key: string }[]; circles: { x: number; z: number; r: number }[] };

function resolve(p: THREE.Vector3, c: Colliders, skip: string | null = null) {
  for (const b of c.boxes) {
    if (b.key === skip) continue;
    const nx = Math.max(b.minX, Math.min(p.x, b.maxX));
    const nz = Math.max(b.minZ, Math.min(p.z, b.maxZ));
    const dx = p.x - nx;
    const dz = p.z - nz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= RADIUS * RADIUS) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      p.x = nx + (dx / d) * RADIUS;
      p.z = nz + (dz / d) * RADIUS;
    } else {
      const opts = [p.x - b.minX, b.maxX - p.x, p.z - b.minZ, b.maxZ - p.z];
      const i = opts.indexOf(Math.min(...opts));
      if (i === 0) p.x = b.minX - RADIUS;
      else if (i === 1) p.x = b.maxX + RADIUS;
      else if (i === 2) p.z = b.minZ - RADIUS;
      else p.z = b.maxZ + RADIUS;
    }
  }
  for (const o of c.circles) {
    const dx = p.x - o.x;
    const dz = p.z - o.z;
    const min = RADIUS + o.r;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min && d2 > 1e-8) {
      const d = Math.sqrt(d2);
      p.x = o.x + (dx / d) * min;
      p.z = o.z + (dz / d) * min;
    }
  }
}

const turnTo = (from: number, to: number, t: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t;
const smoothstep = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
/**
 * Walking up to a spot, `k` (0..1) of the way: turn to face the way to go, step there, then turn to `endYaw`.
 * A short shuffle (under half a metre) is stepped without turning away.
 */
function stepYaw(k: number, fromYaw: number, from: THREE.Vector3, to: THREE.Vector3, endYaw: number) {
  const dx = to.x - from.x, dz = to.z - from.z;
  if (Math.hypot(dx, dz) < 0.5) return turnTo(fromYaw, endYaw, smoothstep(k / 0.8));
  const heading = Math.atan2(dx, dz);
  return k < 0.25 ? turnTo(fromYaw, heading, smoothstep(k / 0.25)) : k > 0.72 ? turnTo(heading, endYaw, smoothstep((k - 0.72) / 0.28)) : heading;
}

/** The highest step walked up without a jump (a kerb is 0.15 m). */
const MAX_STEP = 0.26;
/** Walking or running uphill: at UPHILL_MAX grade (rise per metre, 50°: the steepest hillside that can be walked up) or steeper you go UPHILL_SLOW of your speed;
 * gentle slopes barely change it (the slowdown grows with the square of the grade). */
const UPHILL_MAX = 1.2, UPHILL_SLOW = 0.75;
/** How fast (m/s) the body may rise or sink against the ground under it while walking a hillside. */
const SLOPE_BOB = 0.7; // + 0.2 per m/s of speed
/** The hillside body-height spring's stiffness (rad/s, critically damped): smooths the climb into one movement. */
const HILL_SPRING = 6;
/** Up a hillside, the body's gentle rise (m) in the middle of each step. */
/** How stiffly the body follows a sudden rise or drop underfoot (rad/s of a critically damped spring). */
const STEP_SPRING = 14;
const HILL_STEP_RISE = 0.012;
/** How much shorter steps get uphill: the stride over 1 + this × the grade. */
const HILL_STRIDE = 0.9;
function uphillPace(grade: number) {
  const k = Math.min(1, Math.max(0, grade) / UPHILL_MAX);
  return 1 - (1 - UPHILL_SLOW) * k * k;
}

export function Player({ state, city }: { state: GameState; city: City }) {
  const color = useCharacterColor(state);
  const colliders = useMemo<Colliders>(
    () => ({
      // (An apartment building's box leaves out its garage's well — two boxes: the door's strip beside the well and
      // everything behind it; the ramp's walls stand for the well.)
      boxes: city.buildings.flatMap((b) => {
        const g = b.venue === "apartments" ? garages().find((x) => x.b.x === b.x && x.b.z === b.z) : undefined;
        if (!g) return [{ minX: b.x - b.w / 2, maxX: b.x + b.w / 2, minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2, key: `${b.x}:${b.z}` }];
        const box = (x0: number, z0: number, x1: number, z1: number) => {
          const a = toWorld(g.frame, x0, z0), c = toWorld(g.frame, x1, z1);
          return { minX: Math.min(a[0], c[0]), maxX: Math.max(a[0], c[0]), minZ: Math.min(a[1], c[1]), maxZ: Math.max(a[1], c[1]), key: `${b.x}:${b.z}` };
        };
        return [box(-b.w / 2, 0, GARAGE.laneX0 - GARAGE.wallT, GARAGE.wellZ), box(-b.w / 2, GARAGE.wellZ, b.w / 2, -b.d)];
      }),
      circles: [
        ...city.trees.map((t) => ({ x: t.x, z: t.z, r: 0.25 })),
        ...city.lamps.map((l) => ({ x: l.x, z: l.z, r: 0.15 })),
        ...SIGNAL_POLES.map((l) => ({ x: l.x, z: l.z, r: 0.15 })),
        ...PARKING_LOTS.flatMap((lot) => lot.poles.map((p) => ({ x: p.x, z: p.z, r: 0.3 }))),
        // (The FREE P signs by the lots' driveways and the dealership's pylon.)
        ...PARKING_LOTS.map((lot) => ({ x: lot.sign.x, z: lot.sign.z, r: 0.1 })),
        { x: DEALER.drive.x1 + 1.2, z: DEALER.drive.z0 - 0.6, r: 0.22 },
        ...PARK_BINS.map((b) => ({ x: b.x, z: b.z, r: BIN.r })),
        ...ATMS.map((a) => ({ x: a.x, z: a.z, r: 0.45 })),
      ],
    }),
    [city],
  );
  // Outdoors, what a hand can be put on: buildings' walls, trees, poles.
  const outdoorProps = useMemo<Prop[]>(() => [
    ...colliders.boxes.map((b) => ({ x: (b.minX + b.maxX) / 2, z: (b.minZ + b.maxZ) / 2, hx: (b.maxX - b.minX) / 2, hz: (b.maxZ - b.minZ) / 2, h: 12 })),
    ...colliders.circles.map((c) => ({ x: c.x, z: c.z, hx: c.r * 0.8, hz: c.r * 0.8, h: 3 })),
  ], [colliders]);

  const rig = useBodyRig();
  const { root, hips, torso, head, thighL, thighR, shinL, shinR, armL, armR, foreL, foreR } = rig;
  // Peers in a room see this player through these groups' transforms.
  useEffect(() => {
    state.avatar.body = BODY_PARTS.map((part) => rig[part].current).filter((g): g is THREE.Group => g !== null);
    return () => { state.avatar.body = []; };
  }, [state, rig]);

  const sim = useRef({
    vel: new THREE.Vector3(),
    vy: 0,
    grounded: true,
    /** How far the body stood above `pos` to put its shoes on the floor (kept while in the air). */
    footLift: 0,
    hillV: 0,
    hillD: 0,
    /** Hillside: the body's height (world), eased by a spring; null when not on a hillside. */
    hillY: null as number | null, stepY: null as number | null, stepV: 0, stepTV: 0, stepPrev: null as number | null, stepAt: 0,
    /** Hillside: the soles' height under the root, eased. */
    hillRel: 0,
    /** Hillside: last frame's target height and how fast it's rising (m/s, eased). */
    hillT: null as number | null,
    hillTV: 0,
    stride: 1,
    /** Running: the body's height when its last foot left the ground (the flight between steps starts there). */
    runTO: 0,
    /** The sole tilt along the ground's slope, eased (the land is flat triangles: their edges used to snap it). */
    tilt: new THREE.Quaternion(),
    /** This frame's uphill pace share (1 on the level). */
    slow: 1,
    phase: 0,
    runBlend: 0,
    moveBlend: 0,
    airBlend: 0,
    bikeContact: false,
    airStyle: 0, // 1 if the jump started while running/walking
    fallTop: null as number | null, // the highest point of this time in the air
    liftY: null as number | null, // the floor's height last frame while riding an elevator
    camPos: new THREE.Vector3(),
    camInit: false,
    turnRate: 0,
    reverseBlend: 0,
    along: 1, side: 0,
    /** Which bike action is playing (and the facing it started from), so its approach can step from there. */
    actionKey: "",
    actionYaw: 0,
    /** How exhausted the body looks (eased 0..1), the hand leaning on something, and whether it has collapsed (dead). */
    tired: 0,
    plant: null as Plant | null,
    collapsed: false,
    /** Standing in a pickup's bed: where in it (along, across) and which way you face in it. */
    bedRel: null as [number, number, number] | null,
    /** The truck's speed a jump out of its bed took with it (m/s). */
    bedMomentum: 0,
    swim: 0, // 0..1: how far into swimming (eased)
    swimPh: 0, // the strokes' cycle
    swimGo: 0, // 0..1: treading water → swimming along (eased)

  });

  const playerFrame = (_: unknown, raw: number) => {
    const dt = Math.min(raw, 0.05);
    const s = sim.current;
    // (Choosing a haircut: no walking at all — keys and joystick do nothing; a drag only turns the body round.)
    const holdStill = state.shop === "salon" || state.thr.fit?.phase === "inside";
    const k = holdStill ? NO_KEYS : state.keys;
    const p = state.pos;

    /** What a hand could be put on: along (dx, dz) from (ox, oz), the nearest thing's side (distance, height). */
    const probe = (ox: number, oz: number, dx: number, dz: number, max: number) => {
      const room = state.interior?.phase === "inside" ? state.rooms.get(state.interior.key) : undefined;
      if (room) {
        const [lx, lz] = toLocal(room.frame, ox, oz), [ex, ez] = toLocal(room.frame, ox + dx, oz + dz);
        const hit = rayProps([...roomProps(room), ...roomItems(room)], lx, lz, ex - lx, ez - lz, max);
        return hit ? { t: hit.t, h: hit.p.h } : null;
      }
      const hit = rayProps(outdoorProps, ox, oz, dx, dz, max);
      return hit ? { t: hit.t, h: hit.p.h } : null;
    };
    /**
     * Exhausted arms: the hands hang at the knees (moving with them), elbows bent; beside (or facing) a wall or
     * anything tall enough, the hand on that side goes up to about head height and rests on it, held there while
     * walking on until it's behind the hip (backing up: until it's ahead of the head), then quickly put forward
     * (back) again. Only one hand at a time; the other stays at its knee.
     */
    const tiredArms = (carryL: boolean, carryR: boolean, tk: number, dt: number) => {
      const yaw = state.rotY, fx = Math.sin(yaw), fz = Math.cos(yaw), lx = Math.cos(yaw), lz = -Math.sin(yaw);
      const free = (sd: number) => (sd === 1 ? !carryL : !carryR);
      const spot = (sd: 1 | -1, mode: "side" | "front", off: number) => {
        // side: from `off` ahead of the body out to that side; front: from `off` to that side, straight ahead.
        const ox = p.x + (mode === "side" ? fx * off : lx * sd * off), oz = p.z + (mode === "side" ? fz * off : lz * sd * off);
        const dx = mode === "side" ? lx * sd : fx, dz = mode === "side" ? lz * sd : fz;
        const hit = probe(ox, oz, dx, dz, 0.85);
        if (!hit || hit.h < 0.65 || hit.t > (mode === "side" ? 0.72 : 0.7)) return null;
        return new THREE.Vector3(ox + dx * (hit.t - 0.03), p.y + Math.min(LEAN_HAND, hit.h - 0.03), oz + dz * (hit.t - 0.03));
      };
      root.current!.updateMatrixWorld(true);
      const shoulder = (sd: number) => (sd === 1 ? armL.current : armR.current)!.getWorldPosition(new THREE.Vector3());
      // The hands at the knees (the reach kept short of straight: the elbows stay bent).
      for (const sd of [1, -1] as const) {
        if (!free(sd)) continue;
        const knee = (sd === 1 ? shinL.current : shinR.current)?.getWorldPosition(new THREE.Vector3());
        if (!knee) continue;
        const at = knee.add(new THREE.Vector3(fx * 0.07, 0.12, fz * 0.07)), sh = shoulder(sd), d = at.clone().sub(sh), len = d.length();
        if (len > 0.5) at.copy(sh).addScaledVector(d, 0.5 / len);
        reachArm(sd === 1 ? armL.current : armR.current, sd === 1 ? foreL.current : foreR.current, at, POLES.low(sd), tk);
      }
      // The hand on the wall.
      let pl = s.plant;
      if (!pl) {
        let best: Plant | null = null, bestD = Infinity;
        for (const sd of [1, -1] as const) {
          if (!free(sd)) continue;
          const at = spot(sd, "side", 0.18);
          const d = at ? Math.hypot(at.x - p.x, at.z - p.z) : Infinity;
          if (at && d < bestD) { bestD = d; best = { side: sd, mode: "side", at, from: null, k: 1, blend: 0, lost: false }; }
        }
        if (!best) for (const sd of [-1, 1] as const) {
          if (!free(sd)) continue;
          const at = spot(sd, "front", 0.18);
          if (at) { best = { side: sd, mode: "front", at, from: null, k: 1, blend: 0, lost: false }; break; }
        }
        pl = s.plant = best;
      }
      if (!pl) return;
      const sh = shoulder(pl.side);
      // Still something there? (Walked away from it, or the hand's needed: it comes back down.)
      if (!free(pl.side) || !spot(pl.side, pl.mode, pl.mode === "side" ? 0 : 0.18)) pl.lost = true;
      pl.blend = Math.max(0, Math.min(1, pl.blend + (pl.lost ? -dt : dt) / 0.3));
      if (pl.lost && pl.blend <= 0) { s.plant = null; return; }
      const rel = pl.at.clone().sub(p), going = s.vel.x * fx + s.vel.z * fz;
      if (!pl.lost && pl.k >= 1) {
        const reach = pl.at.distanceTo(sh);
        let off: number | null = null;
        if (pl.mode === "side") {
          const a = rel.x * fx + rel.z * fz;
          if (going > -0.15 && a < -0.12) off = 0.22;          // behind the hip: forward again, by the head
          else if (going <= -0.15 && a > 0.42) off = -0.05;   // backing up: past the head, back again
          else if (reach > 0.6) off = going <= -0.15 ? -0.05 : 0.22;
        } else {
          const lat = (rel.x * lx + rel.z * lz) * pl.side;
          // (Never across the head: the hand stays on its own side of it.)
          if (lat < 0 || lat > 0.55 || reach > 0.6) off = 0.18;
        }
        const next = off === null ? null : spot(pl.side, pl.mode, off);
        if (next) { pl.from = pl.at.clone(); pl.at = next; pl.k = 0; }
      }
      const target = pl.at.clone();
      if (pl.k < 1 && pl.from) {
        pl.k = Math.min(1, pl.k + dt / 0.22);
        const u = smoothstep(pl.k), arc = Math.sin(Math.PI * pl.k);
        const away = pl.mode === "side" ? new THREE.Vector3(-lx * pl.side, 0, -lz * pl.side) : new THREE.Vector3(-fx, 0, -fz);
        target.lerpVectors(pl.from, pl.at, u).addScaledVector(away, 0.1 * arc).add(new THREE.Vector3(0, 0.05 * arc, 0));
      }
      reachArm(pl.side === 1 ? armL.current : armR.current, pl.side === 1 ? foreL.current : foreR.current, target, POLES.low(pl.side), smoothstep(pl.blend) * tk);
    };

    const fwdKey = k.has("KeyW") || k.has("ArrowUp");
    const back = k.has("KeyS") || k.has("ArrowDown");
    const left = k.has("KeyA") || k.has("ArrowLeft");
    const right = k.has("KeyD") || k.has("ArrowRight");
    const shift = k.has("ShiftLeft") || k.has("ShiftRight");
    // The on-screen joystick: how far it is pushed sets the pace; after a double tap, running.
    // (Not while a panel holds you still: the fridge open, the closet, the elevator's buttons…)
    const stick = state.uiLock || holdStill ? null : state.stick, stickPush = stick ? Math.min(1, Math.hypot(stick.x, stick.y)) : 0;

    let running = false;
    const dead = state.health === 0;
    // Dead (whatever of): the body collapses where it stands, against whatever is there (a ragdoll, gently).
    if (!dead) s.collapsed = false;
    else if (!state.accident && !s.collapsed) {
      s.collapsed = true;
      const b = state.scooter;
      if (b.riding || b.action) { b.riding = false; b.action = null; b.fallen = true; b.fallenAt = state.simulationTime; b.speed = 0; }
      state.keys.clear(); state.jumpQueued = false;
      state.accident = { phase: "down", startedAt: state.simulationTime, riseStartedAt: null, vehicleId: null, direction: [Math.sin(state.rotY), Math.cos(state.rotY)], launchSpeed: 0, seed: Math.floor(Math.random() * 1e9), gentle: true };
    }
    // (Out of food, water or energy the body no longer looks or walks exhausted: health just runs down until death.)
    const exhausted = false as boolean;
    const incapacitated = state.accident !== null;
    const bike = state.scooter;
    const usingBike = bike.riding || bike.action !== null;
    // Riding behind someone else on their bike (rooms): held there like a rider, posed by Pillion's block below.
    // In a car (sitting, or getting in or out): posed by the car's block below, like a rider.
    const auto = state.inAuto !== null ? state.cars[state.inAuto] : undefined;
    const inAutoNow = !!auto && (auto.seat !== null || auto.act !== null);
    const onBike = usingBike || state.pillion !== null || inAutoNow;
    const sitting = state.bench !== null;
    // Deep water (the river): from where the water reaches the neck, swimming — floating with the head out,
    // strokes in place, the stick/keys swimming that way.
    const waterBelow = waterAt(p.x, p.z, p.y);
    const canSwim = !onBike && !sitting && !incapacitated && !state.script && !state.interior && !state.level && !dead;
    const swimming = canSwim && waterBelow > (state.swimming ? SWIM_OUT : SWIM_IN) && p.y <= WATER_Y - SWIM_FLOAT + 0.4;
    state.swimming = swimming;
    // Going through a restaurant door or sitting on a chair: the movement is scripted.
    const script = state.accident ? null : state.script;
    s.reverseBlend = damp(s.reverseBlend, bike.riding && !bike.action && !incapacitated && bike.speed < -REVERSE_LOOK ? 1 : 0, 6, dt);
    const fullDrink = (h: typeof state.hands.left) => !!h && h.cups > 0 && (h.items?.length ?? 1) > 0;
    const holdingDrink = fullDrink(state.hands.left) || fullDrink(state.hands.right);
    // Reaching for food on a counter: stop, and turn a little toward it.
    const grab = state.grab, grabT = grab ? state.simulationTime - grab.at : Infinity;
    const grabbing = grab !== null && grabT < GRAB_TIME;
    // Putting food down (Q), or picking something up off the ground: a squat.
    const dropT = state.drop ? state.simulationTime - state.drop.at : Infinity, dropping = dropT < DROP_TIME;
    const lowGrab = grabbing && grab !== null && grab.target.y - groundAt(state, grab.target.x, grab.target.z) < 0.8;
    // Putting a thing from the inventory down, or picking one up: the same squat.
    const inv = state.invAct, invT = inv ? state.simulationTime - inv.at : Infinity;
    const invLow = !!inv && (inv.kind === "drop" || inv.kind === "pickup") && invT < DROP_TIME;
    // (Onto or off a table or the desk: only a slight bend.)
    const crouch = dropping ? dropReach(dropT) : lowGrab ? grabReach(grabT) : invLow ? dropReach(invT) * (inv?.topY !== undefined ? 0.15 : 1) : 0;
    // Standing in a pickup's bed: carried with it, where you stood in it and facing the same way in it.
    pruneBeds(state); state.bedOver = null;
    const bedNow = state.bedKey ? state.carBeds.get(state.bedKey) : undefined;
    if (state.bedKey && (!bedNow || script || onBike || sitting || dead || incapacitated)) { state.bedKey = null; s.bedRel = null; }
    if (bedNow && s.bedRel && s.grounded && state.bedKey) {
      const [bx, bz] = bedWorld(bedNow, s.bedRel[0], s.bedRel[1]);
      const turn = bedNow.yaw + s.bedRel[2] - state.rotY;
      p.x = bx; p.z = bz; p.y = bedNow.y + bedNow.floor; state.rotY += turn; state.camYaw += turn;
    }
    if (script) {
      s.vel.set(0, 0, 0); s.vy = 0; s.grounded = true;
      p.x = script.x; p.z = script.z; p.y = script.y ?? groundAt(state, p.x, p.z);
      state.rotY = script.yaw;
    } else if (dead || incapacitated || onBike || sitting) {
      s.vel.set(0, 0, 0);
      s.vy = 0;
      s.grounded = true;
      p.y = groundAt(state, p.x, p.z);
    } else if ((dropping || invLow) && s.grounded) {
      s.vel.set(damp(s.vel.x, 0, ACCEL * 2, dt), 0, damp(s.vel.z, 0, ACCEL * 2, dt));
    } else if (grabbing && s.grounded && grab) {
      s.vel.set(damp(s.vel.x, 0, ACCEL * 2, dt), 0, damp(s.vel.z, 0, ACCEL * 2, dt));
      const want = Math.atan2(grab.target.x - p.x, grab.target.z - p.z), off = Math.atan2(Math.sin(want - state.rotY), Math.cos(want - state.rotY));
      // Square up to it, but only partly: the reaching hand's shoulder leads.
      state.rotY += off * 0.6 * (1 - Math.exp(-8 * dt));
      state.camOrbit = state.camYaw - state.rotY - Math.PI;
    } else if (s.grounded) {
      // Restore view-relative walking; changing the player's facing never rotates the view.
      const useStick = stickPush > 0.12 && !fwdKey && !back && !left && !right;
      const direction = useStick ? stick!.y : Number(fwdKey) - Number(back);
      const sideways = useStick ? stick!.x : Number(right) - Number(left);
      // Nobody runs holding a drink, nor anywhere indoors — but the apartment floors' hallways (and the roof).
      const hallRun = !!state.level && state.level.floor >= 2 && state.lightRoom === "hall" && !state.inCar;
      // (Out of energy: no running.)
      // (The joystick runs after a double tap: tap, then press again and push. A plain push always walks.)
      running = !holdingDrink && (!state.interior || (state.level?.floor ?? 0) > 15 || hallRun) && !exhausted && (useStick ? state.stickRun && stickPush > 0.3 : shift && fwdKey && !back);
      state.runningNow = running;
      // Fitness (from the gym and running) makes running faster: 2.5% a level.
      const run = RUN * (1 + 0.025 * skillLevel(state.life.skills.fitness));
      // First person: backing up or stepping aside is slower than walking ahead.
      const fpOnFoot = state.firstPerson;
      const fpPace = fpOnFoot ? (direction < -0.1 ? 0.62 : Math.abs(sideways) > Math.abs(direction) ? 0.75 : 1) : 1;
      const pace = swimming ? (running ? run : SWIM_SPEED * (useStick ? Math.min(1, 0.35 + stickPush * 0.75) : 1)) : Math.min(exhausted ? TIRED_WALK : Infinity, (useStick && !running ? WALK * Math.min(1, 0.35 + stickPush * 0.75) : running ? run : WALK) * fpPace) * (state.stairFeet ? STAIR_PACE : 1);
      let [vx, vz] = cameraRelativeVelocity(state.camYaw, direction, sideways, pace);
      // Uphill is slower (outdoors on the land, not stairs or floors): by the grade along the way you're going.
      s.slow = 1;
      let strideT = 1;
      if (!swimming && !state.interior && !state.level && !state.stairGround && (vx || vz)) {
        const v = Math.hypot(vx, vz), e = 0.5;
        const grade = (groundAt(state, p.x + vx / v * e, p.z + vz / v * e) - groundAt(state, p.x - vx / v * e, p.z - vz / v * e)) / (2 * e);
        s.slow = uphillPace(grade); vx *= s.slow; vz *= s.slow;
        // (Up a steep hillside the steps get shorter and quicker — a full stride would put the front foot higher
        // than a knee can take, lifting the body in a hop.)
        strideT = 1 / (1 + HILL_STRIDE * Math.max(0, grade));
      }
      s.stride += (strideT - s.stride) * (1 - Math.exp(-4 * dt));
      s.vel.set(damp(s.vel.x, vx, ACCEL, dt), 0, damp(s.vel.z, vz, ACCEL, dt));
      // In first person the body always faces where the view does (the camera turns it); it walks backward or
      // sideways rather than turning round.
      if ((direction || sideways) && !fpOnFoot) {
        const desiredYaw = Math.atan2(vx, vz);
        const angle = Math.atan2(Math.sin(desiredYaw - state.rotY), Math.cos(desiredYaw - state.rotY));
        state.rotY += angle * (1 - Math.exp(-12 * dt));
        state.camOrbit = state.camYaw - state.rotY - Math.PI;
      }
      if (swimming) running = false;
      if (state.jumpQueued && !state.noJump && !holdStill && !swimming) {
        // Under a ceiling (an apartment building's floors — hall and apartments — and its elevator), a jump only goes
        // as high as leaves the top of the head just short of it.
        const lv = state.level, clear = state.stairGround ? p.y + 2.5 : state.inCar ? p.y + CAR_CLEAR : lv && lv.floor >= 2 && lv.floor <= APT_FLOORS ? lv.y + FLOOR_CLEAR : Infinity;
        const rise = Math.max(0.05, clear - 0.03 - (p.y + HEAD_TOP));
        s.vy = Math.min(JUMP_V, Math.sqrt(2 * GRAVITY * rise));
        s.grounded = false;
        // Out of a moving truck's bed: you keep going the way it was going.
        if (bedNow && state.bedKey) { s.vel.x += bedNow.vx; s.vel.z += bedNow.vz; s.bedMomentum = Math.hypot(bedNow.vx, bedNow.vz); state.bedKey = null; s.bedRel = null; }
        s.airStyle = Math.hypot(s.vel.x, s.vel.z) > 0.8 ? 1 : 0;
      }
    }
    if (!s.grounded || dead || incapacitated) s.turnRate = 0;
    state.movingForward = !script && (fwdKey && !back && !left && !right || (!!stick && stickPush > 0.12 && stick.y > 0)) && s.grounded && !dead && !incapacitated && !onBike && !sitting && Math.hypot(s.vel.x, s.vel.z) > 0.1;
    state.jumpQueued = false;
    state.bodyVel = { x: s.vel.x, z: s.vel.z };
    // airborne: horizontal velocity frozen (no steering, same speed)

    const stepFromX = p.x, stepFromZ = p.z, stepFromY = p.y;
    p.x += s.vel.x * dt;
    p.z += s.vel.z * dt;
    const room = state.interior?.phase === "inside" ? state.rooms.get(state.interior.key) : undefined;
    // The apartment buildings' residents (by and in the elevator) are solid; the walls have the last word.
    if (!script) for (const w of state.liftBodies) {
      const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz), min = RADIUS + w.r;
      if (d < min && d > 1e-5) { p.x = w.x + dx / d * min; p.z = w.z + dz / d * min; }
    }
    if (room && !script) {
      // Inside a restaurant: its walls, counter and furniture (running shoves tables and chairs along).
      const [lx, lz] = toLocal(room.frame, p.x, p.z);
      const [nx, nz] = stepPerson(room, lx, lz, running, dt);
      [p.x, p.z] = toWorld(room.frame, nx, nz);
      bumpOthers(p, state.others, RADIUS, dt);
      // The staff are solid, and so is anyone working out at the gym (on their machine).
      for (const w of [...state.staffBodies, ...state.gymBodies]) {
        const dx = p.x - w.x, dz = p.z - w.z, d = Math.hypot(dx, dz), min = RADIUS + w.r;
        if (d < min && d > 1e-5) { p.x = w.x + dx / d * min; p.z = w.z + dz / d * min; }
      }
      // Threads' parked carts (the line by the door, a cart let go of).
      for (const b of state.thrBoxes) { const [bx, bz] = circleBoxPush(p.x, p.z, RADIUS, b); p.x += bx; p.z += bz; }
      for (const b of state.mallBoxes) { const [bx, bz] = circleBoxPush(p.x, p.z, RADIUS, b); p.x += bx; p.z += bz; }
    } else if (!incapacitated && !onBike && !sitting && !script) {
      // Vehicles are solid: walking never pushes them, and a slow one rolling into the player shoves them along
      // (fast ones knock the player down in Traffic instead).
      // (A pickup's bed: up at its sides or in it, the truck isn't in the way — you're getting in, or in it.)
      // (Its sides are cleared from a little under their top: a running jump gets you in or out.)
      let inside = false;
      for (const [key, b] of state.carBeds) {
        const inBed = overBed(b, p.x, p.z) && p.y >= b.y + b.floor - 0.3;
        if (inBed || overBed(b, p.x, p.z, -RADIUS - 0.3) && p.y >= b.y + b.rim - 0.3) { state.bedOver = key; inside = inBed; break; }
      }
      const over = state.bedOver ? state.carBeds.get(state.bedOver) : undefined;
      for (const v of state.vehicles) { if (over && over.traffic === v.index) continue; const [vx, vz] = circleBoxPush(p.x, p.z, RADIUS, v.box); p.x += vx; p.z += vz; }
      // Cars (yours, parked or driven) are solid from outside.
      // (Leaning on one — walking into it — is noted for Car.tsx: a car not in Park rolls the way it's pushed.)
      state.carBoxes.forEach((b, bi) => {
        if (over && over.box === b) return;
        const [cx, cz] = circleBoxPush(p.x, p.z, RADIUS, b); p.x += cx; p.z += cz;
        // Walking into it: touching it (or about to) while moving toward it.
        const sp = Math.hypot(s.vel.x, s.vel.z);
        if (sp > 0.3) {
          const [ax, az] = circleBoxPush(p.x + s.vel.x / sp * 0.12, p.z + s.vel.z / sp * 0.12, RADIUS, b);
          if (ax * s.vel.x + az * s.vel.z < -1e-6) state.carPush = { box: bi, x: s.vel.x / sp, z: s.vel.z / sp, run: running, at: state.simulationTime };
        }
      });
      // In it (not jumping clear of its sides): its sides keep you in.
      if (over && inside && p.y < over.y + over.rim - 0.3) [p.x, p.z] = clampInBed(over, p.x, p.z, RADIUS);
      // A garage: under the street only its walls count (not the buildings, trees and park above); its walls (the
      // ramp's, the hall's, the gate's arm unless jumped over) count wherever they're beside you.
      const under = underground(p.x, p.z, p.y);
      if (!under) resolve(p, colliders, state.interior?.key ?? null);
      for (const g of garages()) {
        if (p.x < g.allW.x0 - 2 || p.x > g.allW.x1 + 2 || p.z < g.allW.z0 - 2 || p.z > g.allW.z1 + 2) continue;
        for (const w of garageWalls(g, p.y, 1.8)) { const [wx, wz] = circleBoxPush(p.x, p.z, RADIUS, w); p.x += wx; p.z += wz; }
      }
      // The Go Karts Club: its barriers, fences, cabins, grandstand and posts (a barrier can be jumped over).
      if (inKartClub(p.x, p.z, 2)) for (const w of CLUB_WORLD) { if (p.y >= w.y1 - 0.02 || p.y + 1.8 <= w.y0) continue; const [wx, wz] = circleBoxPush(p.x, p.z, RADIUS, w); p.x += wx; p.z += wz; }
      // (Its track is never walked on, nor jumped onto over a barrier.)
      if (inKartClub(p.x, p.z, 2) && trackClosed(state)) { const off = offTrack(p.x - KART_CLUB.cx, p.z - KART_CLUB.cz, p.y - KART_CLUB.base, RADIUS); if (off) { p.x += off[0]; p.z += off[1]; } }
      // The racing circuit: its grandstands, cabins and poles, and the catch fence round the closed track (nobody on
      // foot is ever on it).
      // (Valleystop, abandoned, has the same solids but its track is open to anyone.)
      const site = siteAt(p.x, p.z, 2);
      if (site) {
        const B = siteY(site);
        for (const w of CIRC_SOLIDS.get(site.id)!) { const far = w.hx + w.hz + 1; if (Math.abs(p.x - w.x) > far || Math.abs(p.z - w.z) > far || p.y >= B + w.y1 - 0.02 || p.y + 1.8 <= B + w.y0) continue; const [wx, wz] = circleBoxPush(p.x, p.z, RADIUS, w); p.x += wx; p.z += wz; }
        if (!site.abandoned) { const f = fenceSlide(p.x - CIRCUIT.cx, p.z - CIRCUIT.cz, RADIUS, false); if (f) { p.x += f.du; p.z += f.dv; } }
      }
      for (const w of state.gateBoxes) if (p.y < w.y + GARAGE.armY + 0.05 && p.y > w.y - 1.5) { const [wx, wz] = circleBoxPush(p.x, p.z, RADIUS, w); p.x += wx; p.z += wz; }
      bumpOthers(p, state.others, RADIUS, dt);
      // NPCs are solid: walking into one leans on it (it gives way slowly on its own side).
      for (const n of state.npcs) {
        if (n.down) continue;
        const dx = p.x - n.x, dz = p.z - n.z, d = Math.hypot(dx, dz), min = RADIUS + 0.35;
        if (d < min && d > 1e-5) { p.x = n.x + dx / d * min; p.z = n.z + dz / d * min; }
      }
      const ground0 = groundAt(state, p.x, p.z);
      if (!under) for (const [i, box] of PARK_SOLIDS.entries()) { if (i < 4 && p.y - ground0 >= BENCH_SEAT_TOP - 0.1) { const back = BENCH_BACKRESTS[i]; if (back && p.y - ground0 < BENCH_BACK_TOP - 0.05) { const [bx, bz] = circleBoxPush(p.x, p.z, RADIUS, back); p.x += bx; p.z += bz; } continue; } const [dx, dz] = circleBoxPush(p.x, p.z, RADIUS, box); p.x += dx; p.z += dz; }
      // Up on a fallen bike, it is underfoot rather than in the way.
      const onTop = (p.y - groundAt(state, p.x, p.z)) >= FALLEN_BIKE_TOP - 0.12;
      const [dx, dz] = bike.fallen && onTop ? [0, 0] : circleBoxPush(p.x, p.z, RADIUS, scooterFootprint(bike.pos.x, bike.pos.z, bike.yaw, bike.fallen, bike.fallSide));
      if (dx || dz) {
        if (!bike.fallen) {
          // Bumping a standing bike tips it over away from the player; it is never shoved upright.
          // Impact sets the bike tipping away from the player; physics decides tilt-and-return or fall.
          if (!bike.riding && !bike.action && !s.bikeContact) {
            const len = Math.hypot(dx, dz), into = Math.max(0, -(s.vel.x * dx + s.vel.z * dz) / len);
            const away = scooterSide([p.x, p.z], [bike.pos.x, bike.pos.z], bike.yaw) === 1 ? -1 : 1;
            bike.tipVel += away * into * SCOOTER_TIP.impulsePerSpeed;
          }
        } else {
          const share = bikePushShare();
          bike.pushVelocity.x -= dx * share / dt; bike.pushVelocity.z -= dz * share / dt;
        }
        // Feet never cross the bike even when it cannot move against an obstacle.
        p.x += dx; p.z += dz;
      }
      s.bikeContact = !!(dx || dz);
      for (const other of solidBikes(state)) {
        if (other.fallen && onTop) continue;
        const [ox, oz] = circleBoxPush(p.x, p.z, RADIUS, other.box);
        // Walking into someone else's fallen bike shoves it along, as with one's own (whoever moves it moves it).
        if ((ox || oz) && other.fallen) { const share = bikePushShare(); state.bikePushes.set(other.id, [-ox * share / dt, -oz * share / dt]); }
        p.x += ox; p.z += oz;
      }
    }

    // The bridge's railings: on its deck you stay between them unless you jump over (feet above their top).
    if (!onBike && Math.abs(p.x - BRIDGE_X) < RIVER_W / 2 + BRIDGE_PAST + 0.5) {
      const deck = roadHeight("x", p.x), lim = BRIDGE_HALF - PARA_W - 0.3, dz = p.z - BRIDGE_Z;
      if (p.y > deck - 0.6 && p.y < deck + RAIL_TOP - 0.05 && Math.abs(stepFromZ - BRIDGE_Z) <= lim + 0.01 && Math.abs(dz) > lim) p.z = BRIDGE_Z + Math.sign(dz) * lim;
    }
    // Every other part of the bridge is solid too (pillars, wing walls, abutments, piers, towers, the deck from
    // beside or below): pushed out of whatever the body overlaps in height; tops can be stood on once over them.
    // (Swimming the body lies along the way it faces: the head and the hands reaching forward are solid too, so
    // circles out to SWIM_REACH ahead of the hips are pushed out as well, moving the whole body back.)
    const swimBody = s.swim > 0.3 && s.swimGo > 0.2;
    const bridgeNear = !onBike && !sitting ? bridgeSolidsNear(p.x, p.z, RADIUS + 0.5 + (swimBody ? SWIM_REACH : 0)) : [];
    const solidTop = (b: BridgeSolid) => (b.deck ? roadHeight("x", p.x) : b.y1);
    const sfx = Math.sin(state.rotY), sfz = Math.cos(state.rotY);
    for (const b of bridgeNear) {
      const top = solidTop(b);
      if (p.y >= top - (b.stand ? 0.25 : 0.05) || p.y + 1.8 <= b.y0) continue;
      for (const [d, r] of swimBody ? SWIM_BODY : STAND_BODY) {
        const [bx, bz] = circleBoxPush(p.x + sfx * d, p.z + sfz * d, r, b.box); p.x += bx; p.z += bz;
      }
    }
    // Walking up onto something more than a kerb's height above the feet (out of a garage's ramp cut onto the
    // sidewalk beside it, say) takes a jump: on foot you only step up so far; otherwise you slide along its edge.
    // (In the air, the feet have to be over its top, or you meet its side.)
    if (!sitting && !onBike && !incapacitated && !script && !room && !state.level && !state.stairGround) {
      const rise = s.grounded ? MAX_STEP : 0.04;
      // (Measured from where the feet are, or — standing — the ground under them if that's higher: feet left below
      // the ground (a save from before the land changed shape there) must never wall you in on every side.)
      const base = s.grounded ? Math.max(Math.min(stepFromY, p.y), groundAt(state, stepFromX, stepFromZ)) : Math.min(stepFromY, p.y);
      // (Measured at the body's front edge, the way it moves.)
      const tooHigh = (x: number, z: number) => {
        const dx = x - stepFromX, dz = z - stepFromZ, d = Math.hypot(dx, dz);
        const ex = d > 1e-6 ? x + dx / d * RADIUS : x, ez = d > 1e-6 ? z + dz / d * RADIUS : z;
        // (Out on the land a hillside isn't a step: anything up to UPHILL_MAX grade over the distance is walkable,
        // steeper stops you. Measuring a slope as a step used to stop and slide you every few frames on a mountain.)
        const allow = s.grounded && Math.max(Math.abs(x), Math.abs(z)) > WORLD_HALF ? Math.max(rise, UPHILL_MAX * (d + RADIUS))
          // (The kart club grandstand's big steps are walked straight up.)
          : s.grounded && onStandStairs(ex - KART_CLUB.cx, ez - KART_CLUB.cz) ? Math.max(rise, STAND_STEP_UP)
          : s.grounded && siteAt(ex, ez) && onCircStairs(...toSite(siteAt(ex, ez)!, ex, ez)) ? Math.max(rise, CIRC_STEP_UP) : rise;
        return d > 1e-6 && groundAt(state, ex, ez) - base > allow;
      };
      if (tooHigh(p.x, p.z)) {
        if (!tooHigh(p.x, stepFromZ)) p.z = stepFromZ;
        else if (!tooHigh(stepFromX, p.z)) p.x = stepFromX;
        else { p.x = stepFromX; p.z = stepFromZ; }
      }
    }
    const ground = groundAt(state, p.x, p.z);
    // Benches and fallen bikes can be stood on (jumped up onto, walked along).
    let standOn = benchStandHeight(p.x, p.z, p.y - ground);
    if (!sitting && !onBike && !incapacitated) {
      const fallen = [...(bike.fallen && bike.id !== null ? [scooterFootprint(bike.pos.x, bike.pos.z, bike.yaw, true, bike.fallSide)] : []), ...solidBikes(state).filter((b) => b.fallen).map((b) => b.box)];
      for (const box of fallen) standOn = Math.max(standOn, fallenBikeStandHeight(p.x, p.z, p.y - ground, box));
    }
    // The top of a bridge part underfoot (a pillar's cap, a wing wall, a beam), once the feet are over it.
    if (!sitting && !onBike && !incapacitated) for (const b of bridgeNear) {
      if (!b.stand || b.deck) continue;
      const top = solidTop(b);
      if (p.y < top - 0.25 || top <= ground) continue;
      // (Only when the feet are really over it: the old test — no push out of it — was also true for anything merely
      // near, so you stood on the top of a pillar or wing wall beside you, in the air.)
      const c = Math.cos(b.box.yaw), sn = Math.sin(b.box.yaw), dx = p.x - b.box.x, dz = p.z - b.box.z;
      if (Math.abs(dx * c - dz * sn) <= b.box.hx && Math.abs(dx * sn + dz * c) <= b.box.hz) standOn = Math.max(standOn, top - ground);
    }
    // A pickup's bed underfoot.
    let bedHere: [string, NonNullable<typeof bedNow>] | null = null;
    if (!sitting && !onBike && !incapacitated) for (const [key, b] of state.carBeds) {
      if (overBed(b, p.x, p.z) && p.y >= b.y + b.floor - 0.3) { standOn = Math.max(standOn, b.y + b.floor - ground); bedHere = [key, b]; break; }
    }
    const floor = sitting || onBike || incapacitated ? ground : ground + standOn;
    const wasAir = !s.grounded;
    // In a moving elevator the car carries you even in the air (a jump in it goes up and down with it), and
    // nothing in it is a fall.
    const riding = state.inCar && !!state.level;
    if (riding && state.level && s.liftY !== null && !s.grounded) { const d = state.level.y - s.liftY; p.y += d; if (s.fallTop !== null) s.fallTop += d; }
    s.liftY = riding && state.level ? state.level.y : null;
    if (riding && !s.grounded && p.y < floor) p.y = Math.max(p.y, floor - 0.05);
    if (swimming) {
      // Floating: the body rides at the water's surface (a jump in — off the bridge too — just lands in it).
      const swimY = WATER_Y - SWIM_FLOAT;
      if (!s.grounded) { s.vy = 0; s.fallTop = null; s.grounded = true; }
      p.y = Math.abs(p.y - swimY) < 0.02 ? swimY : p.y + (swimY - p.y) * (1 - Math.exp(-6 * dt));
    } else if (!s.grounded) {
      s.vy -= GRAVITY * dt;
      p.y += s.vy * dt;
      s.fallTop = Math.max(s.fallTop ?? p.y, p.y);
      if (p.y <= floor && s.vy <= 0) {
        p.y = floor;
        s.vy = 0;
        s.grounded = true;
        // A long fall hurts: a tenth of your health for a storey's height (off a building's roof, it kills).
        const drop = (s.fallTop ?? p.y) - p.y; s.fallTop = null;
        if (drop > 2.5 && !dead && !riding) fallHurt(state, drop);
      }
    } else {
      // step up/down curbs
      if (p.y - floor < 0.3 || s.swim > 0.05 && p.y < floor + 1.6) p.y = p.y < floor ? floor : p.y - floor < 0.3 ? floor : p.y + (floor - p.y) * Math.min(1, dt * 5);
      else {
        s.grounded = false;
        s.vy = 0;
      }
    }
    if (s.grounded && !sitting && !onBike && !incapacitated && !script) {
      const inBed = bedHere && Math.abs(p.y - (bedHere[1].y + bedHere[1].floor)) < 0.06 ? bedHere : null;
      if (inBed) {
        // Landed in a bed (or still in it): moving with it again, walking about in it as on the ground.
        if (wasAir && state.bedKey !== inBed[0]) { s.vel.x -= inBed[1].vx; s.vel.z -= inBed[1].vz; }
        const [lx, lz] = bedLocal(inBed[1], p.x, p.z);
        state.bedKey = inBed[0]; s.bedRel = [lx, lz, state.rotY - inBed[1].yaw]; s.bedMomentum = 0;
      } else {
        if (state.bedKey) { state.bedKey = null; s.bedRel = null; }
        // Jumped out of a truck going 15 mph or more: thrown down (the ragdoll), −20 health.
        if (wasAir && s.bedMomentum >= BED_FALL_SPEED && !dead && !state.accident) {
          const sp = Math.hypot(s.vel.x, s.vel.z) || 1;
          state.keys.clear(); state.jumpQueued = false;
          state.health = Math.max(0, state.health - BED_FALL_HURT);
          if (state.health === 0) state.deathStartedAt = performance.now();
          state.accident = { phase: "down", startedAt: state.simulationTime, riseStartedAt: null, vehicleId: null, direction: [s.vel.x / sp, s.vel.z / sp], launchSpeed: Math.min(9, s.bedMomentum * 0.6), seed: Math.floor(Math.random() * 1e9) };
          if (state.health > 0) toast(state, "Ouch", "warn", `You jumped off a moving truck (−${BED_FALL_HURT} health).`);
          s.vel.set(0, 0, 0);
        }
        if (wasAir) s.bedMomentum = 0;
      }
    }

    // ---------- animation ----------
    const hSpeed = script ? Math.abs(script.walk) : Math.hypot(s.vel.x, s.vel.z);
    // (Uphill the legs keep their full stride and the run its run, just slower.)
    const slow = script ? 1 : s.slow;
    s.moveBlend = damp(s.moveBlend, s.grounded && !swimming ? Math.min(1, hSpeed / ((exhausted && !script ? TIRED_WALK : WALK) * slow)) : 0, 10, dt);
    s.runBlend = damp(s.runBlend, Math.max(0, Math.min(1, (hSpeed - WALK * slow) / ((RUN - WALK) * slow))), 8, dt);
    s.airBlend = damp(s.airBlend, s.grounded ? 0 : 1, 14, dt);
    const stride = script ? 1 : s.stride;
    if (s.grounded) s.phase += dt * (script ? script.walk : hSpeed) * (s.runBlend > 0.5 ? RUN_RATE : 4.2) / stride;

    const ph = s.phase;
    const run = s.runBlend;
    const mv = s.moveBlend;
    const air = s.airBlend;
    const sin = Math.sin(ph);
    const cos = Math.cos(ph);

    // Which way the feet go relative to the body: ahead (along 1), backward (−1), to the side (side ±1).
    const fx = Math.sin(state.rotY), fz = Math.cos(state.rotY), sp = Math.hypot(s.vel.x, s.vel.z);
    const alongT = script ? Math.sign(script.walk || 1) : sp > 0.05 ? (s.vel.x * fx + s.vel.z * fz) / sp : 1;
    const sideT = script || sp <= 0.05 ? 0 : (s.vel.x * -fz + s.vel.z * fx) / sp;
    s.along = damp(s.along, alongT, 10, dt); s.side = damp(s.side, sideT, 10, dt);
    const along = s.along, side = s.side;
    const legA = (0.5 + run * 0.45) * mv * Math.max(0.25, Math.abs(along));
    const kneeA = (0.65 + run * 0.9) * mv;
    // Walking backward the thighs swing the other way round (the foot reaching back, not ahead).
    let hipL = -sin * legA * Math.sign(along || 1);
    let hipR = sin * legA * Math.sign(along || 1);
    // Stepping sideways: each leg swings out and in across the body, the leading one first.
    const sideSwing = 0.32 * side * mv * (1 - run);
    let kneeL = 0.08 + kneeA * Math.max(0, cos) + run * 0.3 * mv;
    let kneeR = 0.08 + kneeA * Math.max(0, -cos) + run * 0.3 * mv;
    let shL = sin * (0.4 + run * 0.6) * mv;
    let shR = -sin * (0.4 + run * 0.6) * mv;
    let elbow = -0.15 - run * 1.35 - (1 - mv) * 0.05;
    let lean = run * 0.5 * mv + mv * 0.05;
    // (No idle bob: standing still, the body stays put — the feet never leave the floor.)
    const breathe = 0;
    let bob = -Math.abs(cos) * (0.035 + run * 0.06) * mv + breathe;
    // Running (blended in by speed): each leg has its own cycle — planted from landing ahead of the hips until it has
    // pushed off fully behind them (the foot behind is on the ground right to the end), then a quick swing with the
    // heel kicked up and the knee driven forward; the two legs half a cycle apart, so for a moment between steps
    // neither foot is down (footFix lifts the body over that flight). Arms swing against the legs, elbows bent.
    const gait = { k: 0, flight: -1, inLeft: false };
    if (run > 0.001 && mv > 0.001 && !script) {
      const k = run * mv * Math.max(0, Math.min(1, along));
      const u = ((ph / (2 * Math.PI)) % 1 + 1) % 1, uR = (u + 0.5) % 1;
      const L = runLeg(u), R = runLeg(uR);
      hipL += (L.hip - hipL) * k; hipR += (R.hip - hipR) * k;
      kneeL += (L.knee - kneeL) * k; kneeR += (R.knee - kneeR) * k;
      // Arms swing wide and smoothly against the legs: each shoulder furthest back as its own leg is furthest forward.
      const armR = -0.3 + 1.05 * Math.cos(2 * Math.PI * (u - 0.3)), armL = -0.3 + 1.05 * Math.cos(2 * Math.PI * (uR - 0.3));
      shL += (armL - shL) * k; shR += (armR - shR) * k;
      elbow += (-1.45 - elbow) * k;
      const q = (u * 2) % 1;
      gait.k = k;
      if (q >= 2 * RUN_STANCE) { gait.flight = (q - 2 * RUN_STANCE) / (1 - 2 * RUN_STANCE); gait.inLeft = u >= 0.5; }
    }

    // (Shorter steps up a steep hillside: the thighs swing less, as often as the shorter steps need.)
    hipL *= stride; hipR *= stride;

    // jump pose
    const rising = s.vy > 0 ? 1 : 0;
    const jHipL = s.airStyle ? -1.2 : -0.7;
    const jHipR = s.airStyle ? 0.35 : -0.7;
    const jKneeL = s.airStyle ? 1.3 : 1.25;
    const jKneeR = s.airStyle ? 0.9 : 1.25;
    const jSh = rising ? -2.5 : -1.6;
    hipL = THREE.MathUtils.lerp(hipL, jHipL, air);
    hipR = THREE.MathUtils.lerp(hipR, jHipR, air);
    kneeL = THREE.MathUtils.lerp(kneeL, jKneeL, air);
    kneeR = THREE.MathUtils.lerp(kneeR, jKneeR, air);
    shL = THREE.MathUtils.lerp(shL, s.airStyle ? 0.9 : jSh, air);
    shR = THREE.MathUtils.lerp(shR, s.airStyle ? -1.4 : jSh, air);
    elbow = THREE.MathUtils.lerp(elbow, -0.5, air);
    lean = THREE.MathUtils.lerp(lean, s.airStyle ? 0.25 : 0.1, air);
    bob = THREE.MathUtils.lerp(bob, 0.05, air);
    // Swimming: treading water in place (slow bicycle kicks, hands sculling out to the sides) and, moving, a front
    // crawl lying flat in the water with the head held up out of it — the legs kicking up and down all the time, each
    // arm going round in a circle: reaching fully straight ahead, pulling down under the body to the hip with the elbow
    // a little bent, then swung out to the side and forward over the water. Sprinting (the run key / double tap) swims
    // at running speed, the strokes faster.
    s.swim = damp(s.swim, swimming ? 1 : 0, 6, dt);
    let armOutL = 0, armOutR = 0, elbowL: number | null = null, elbowR: number | null = null, swimPitch = 0;
    if (s.swim > 0.001) {
      const spd = Math.hypot(s.vel.x, s.vel.z), k = s.swim;
      const go = Math.min(1, spd / SWIM_SPEED), fast = Math.max(0, Math.min(1, (spd - SWIM_SPEED) / (RUN - SWIM_SPEED)));
      s.swimGo = damp(s.swimGo, go, 3, dt);
      const g = s.swimGo;
      s.swimPh += dt * (2.6 + (2 * Math.PI / 1.4 - 2.6 + (2 * Math.PI / 0.8 - 2 * Math.PI / 1.4) * fast) * g);
      const t = s.swimPh, st = Math.sin(t), ct = Math.cos(t);
      const tread = { hipL: -0.55 + 0.35 * st, hipR: -0.55 - 0.35 * st, kneeL: 0.9 - 0.45 * st, kneeR: 0.9 + 0.45 * st, sh: -1.25 + 0.12 * ct, out: 0.75 + 0.35 * st, elbow: -0.55, lean: 0.12 };
      // Each arm's place in its circle (the right half a stroke behind the left): one continuous turn of the shoulder,
      // always the same way — overhead, down under the body to the hip, up behind out of the water and over to the front
      // again — eased so the pull is a little slower than the recovery but never stopping; the reach out to the side and
      // the elbow's bend are smooth waves on the same turn, so the arm flows as one movement.
      const arm = (c: number) => {
        const w = c - SWIM_WARP * Math.sin(2 * Math.PI * c);
        return { sh: -Math.PI + 2 * Math.PI * w, out: 0.12 + 0.5 * (1 + Math.cos(2 * Math.PI * (w - 0.75))), elbow: -0.08 - 0.55 * Math.sin(2 * Math.PI * w) ** 2 };
      };
      const cyc = t / (2 * Math.PI), aL = arm(((cyc % 1) + 1) % 1), aR = arm((((cyc + 0.5) % 1) + 1) % 1);
      // The shoulder blends from treading to the stroke the short way round its circle.
      const toward = (from: number, to: number) => from + (THREE.MathUtils.euclideanModulo(to - from + Math.PI, 2 * Math.PI) - Math.PI) * g;
      // Flutter kick: three beats a leg per stroke, small and quick, knees a little loose.
      const kick = Math.sin(3 * t);
      const crawl = { hipL: 0.05 + 0.3 * kick, hipR: 0.05 - 0.3 * kick, kneeL: 0.18 + 0.3 * Math.max(0, -kick), kneeR: 0.18 + 0.3 * Math.max(0, kick) };
      const mix = (a: number, b: number) => a + (b - a) * g;
      hipL = THREE.MathUtils.lerp(hipL, mix(tread.hipL, crawl.hipL), k);
      hipR = THREE.MathUtils.lerp(hipR, mix(tread.hipR, crawl.hipR), k);
      kneeL = THREE.MathUtils.lerp(kneeL, mix(tread.kneeL, crawl.kneeL), k);
      kneeR = THREE.MathUtils.lerp(kneeR, mix(tread.kneeR, crawl.kneeR), k);
      shL = THREE.MathUtils.lerp(shL, toward(tread.sh, aL.sh), k);
      shR = THREE.MathUtils.lerp(shR, toward(tread.sh, aR.sh), k);
      elbowL = THREE.MathUtils.lerp(elbow, mix(tread.elbow, aL.elbow), k);
      elbowR = THREE.MathUtils.lerp(elbow, mix(tread.elbow, aR.elbow), k);
      lean = THREE.MathUtils.lerp(lean, tread.lean * (1 - g), k);
      // Flat in the water, hips just under the surface (so the head, tipped up, stays out of it).
      swimPitch = SWIM_PITCH * g * k;
      bob = THREE.MathUtils.lerp(bob, mix(0.03 * Math.sin(t * 2), SWIM_FLOAT - 0.95 - SWIM_HIPS), k);
      armOutL = mix(tread.out, aL.out) * k; armOutR = mix(tread.out, aR.out) * k;
    } else s.swimGo = 0;

    // Exhausted: knees bent all the time, bent forward over them, breathing hard (the back heaving), short slow
    // steps, the head heavy and loose.
    s.tired = damp(s.tired, exhausted && !onBike && !sitting && !script ? 1 : 0, 3, dt);
    const tk = s.tired * (1 - air), tt = performance.now() / 1000, breath = Math.sin(tt * Math.PI * 2 * 0.95);
    if (tk > 0.001) {
      const still = 1 - mv, bend = 0.36 + 0.14 * still;
      hipL -= bend * tk; hipR -= bend * tk; kneeL += 2 * bend * tk; kneeR += 2 * bend * tk;
      bob += (-0.92 * (1 - Math.cos(bend)) + 0.014 * breath) * tk;
      lean = THREE.MathUtils.lerp(lean, 0.62 + 0.3 * still + 0.06 * breath, tk);
    }

    const deathAge = state.deathStartedAt === null ? 0 : (performance.now() - state.deathStartedAt) / 1000;
    const fall = dead ? Math.min(1, deathAge / 1.15) : 0;
    const collapse = fall * fall * (3 - 2 * fall);
    if (dead) {
      hipL = -0.35 * collapse;
      hipR = 0.2 * collapse;
      kneeL = 0.65 * collapse;
      kneeR = 0.9 * collapse;
      shL = -2.2 * Math.sin(fall * Math.PI) - 0.7 * collapse;
      shR = -1.7 * Math.sin(fall * Math.PI) - 1.1 * collapse;
      elbow = -0.8 * collapse;
      lean = 0;
      bob = 0;
    }

    let riderOffset = 0;
    let sitHands = 0;
    let straddle = 0;
    let legSwing = 0;
    let plantSwing = 0;
    if (usingBike && !incapacitated) {
      const mount = bike.action === "mount";
      const dismount = bike.action === "dismount";
      const progress = bike.action ? Math.min(1, (state.simulationTime - bike.actionAt) / (bike.action === "pickup" ? SCOOTER_PICKUP_SECONDS : SCOOTER_MOUNT_SECONDS)) : 1;
      const seated = mount ? progress * progress * (3 - 2 * progress) : dismount ? 1 - progress : bike.riding ? 1 : 0;
      const ease = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
      const right = new THREE.Vector3(Math.cos(bike.yaw), 0, -Math.sin(bike.yaw));
      const ahead = new THREE.Vector3(Math.sin(bike.yaw), 0, Math.cos(bike.yaw));
      const actionKey = `${bike.action}:${bike.actionAt}`;
      if (s.actionKey !== actionKey) { s.actionKey = actionKey; s.actionYaw = state.rotY; }
      // Walking up to the bike takes real steps: the legs swing while the feet travel (`stride` 0..1).
      let stride = 0;
      if (bike.action === "pickup") {
        // One flow: step in and squat, grab, drive up through the legs with the torso close, then stand tall.
        const side = bike.actionSide;
        const liftT = ease((progress - 0.3) / 0.5);
        // Start right by the lying bike, then step in as it rises so the torso stays close to it.
        const stance = bike.pos.clone().addScaledVector(right, side * (1.0 - 0.42 * liftT)).addScaledVector(ahead, 0.05);
        const walkK = Math.min(1, progress / 0.22);
        p.lerpVectors(bike.actionOrigin, stance, ease(walkK));
        if (progress > 0.22) p.copy(stance);
        p.y = groundAt(state, p.x, p.z);
        // Squat once there (not while still walking up).
        const bend = progress < 0.3 ? ease((progress - 0.1) / 0.2) : 1 - liftT;
        hipL = hipR = -1.3 * bend; kneeL = kneeR = 1.9 * bend;
        lean = 0.75 * bend + 0.22 * Math.sin(Math.PI * liftT); bob = 0; riderOffset = -0.44 * bend;
        const endYaw = Math.atan2(-side * right.x, -side * right.z);
        state.rotY = walkK < 1 ? stepYaw(walkK, s.actionYaw, bike.actionOrigin, stance, endYaw) : endYaw;
        stride = walkK < 1 ? Math.sin(Math.PI * walkK) * Math.min(1, bike.actionOrigin.distanceTo(stance) / 0.4) * (1 - bend) : 0;
      } else {
        // Mount and dismount share one path; dismount plays it backward (on whichever side has room: bike.actionSide).
        const k = mount ? progress : dismount ? 1 - progress : 1;
        const side = bike.actionSide;
        // Overlapping phases make approach, leg lift, swing and sit one continuous motion.
        const sit = ease((k - 0.6) / 0.4);
        // Thighs straddle the seat with undersides on its top; torso leans far enough for straight-ish arms to reach the grips.
        hipL = hipR = -1.45 * sit; kneeL = kneeR = 1.92 * sit;
        const rideLean = 0.6 - 0.45 * s.reverseBlend;
        shL = shR = -1.05; elbow = -0.55; bob = 0;
        riderOffset = 0; straddle = sit;
        const lift = ease((k - 0.15) / 0.2) * (1 - ease((k - 0.7) / 0.25));
        const turn = ease((k - 0.3) / 0.5);
        // Lean forward as the leg rises (counterbalance), blending into the riding lean.
        lean = (mount || dismount) ? Math.max(0.35 * lift, rideLean * sit) : rideLean;
        const seatPosition = bike.pos.clone().addScaledVector(ahead, -0.27);
        if (mount || dismount) {
          const outLift = lift * (1 - turn), overLift = lift * turn;
          // Abduction raises the leg sideways with a soft knee; the sweep adds hip flexion so the foot clears the seat.
          const farHip = -0.45 * outLift - 1.9 * overLift;
          const farKnee = 0.95 * outLift + 0.45 * overLift;
          if (side > 0) { hipR += farHip; kneeR += farKnee; } else { hipL += farHip; kneeL += farKnee; }
          legSwing = side * (1.5 * outLift + 1.7 * overLift);
          // Planted leg: the foot stays where it stood while the hips slide across, so the thigh angles outward.
          const planted = Math.atan2(0.42 * turn, 0.9) * (1 - sit);
          plantSwing = side > 0 ? planted : -planted;
          const from = mount ? bike.actionOrigin : seatPosition.clone().addScaledVector(right, -0.75);
          const beside = seatPosition.clone().addScaledVector(right, side * 0.42);
          const walkK = Math.min(1, k / 0.3);
          const approach = ease(walkK);
          p.lerpVectors(from, beside, approach);
          p.lerp(seatPosition, turn);
          const faceYaw = Math.atan2(-side * right.x, -side * right.z);
          const d = Math.atan2(Math.sin(bike.yaw - faceYaw), Math.cos(bike.yaw - faceYaw));
          state.rotY = mount && walkK < 1 ? stepYaw(walkK, s.actionYaw, from, beside, faceYaw) : faceYaw + d * turn;
          stride = walkK < 1 ? Math.sin(Math.PI * walkK) * Math.min(1, from.distanceTo(beside) / 0.3) : 0;
        }
        else if (bike.riding) { p.copy(seatPosition); state.rotY = bike.yaw; }
      }
      if (stride > 0) {
        s.phase += dt * 10 * stride;
        const swing = Math.sin(s.phase) * 0.55 * stride, lift = 0.6 * stride;
        hipL -= swing; hipR += swing;
        kneeL += lift * Math.max(0, Math.cos(s.phase)); kneeR += lift * Math.max(0, -Math.cos(s.phase));
      }
    }
    if (state.bench) {
      const seat = BENCH_SEATS[state.bench.seat];
      if (seat) {
        const age = state.simulationTime - state.bench.startedAt;
        const t = Math.min(1, age / (state.bench.phase === "stand" ? BENCH_STAND_SECONDS : BENCH_SIT_SECONDS));
        const pose = benchPose(seat, state.bench.phase, t, state.bench.origin, state.bench.originYaw);
        p.x = pose.x; p.z = pose.z; state.rotY = pose.yaw;
        p.y = groundAt(state, p.x, p.z);
        const j = benchJoints(pose.seated);
        hipL = hipR = j.hip; kneeL = kneeR = j.knee;
        lean = j.lean; riderOffset = j.riderOffset;
        shL = shR = j.shoulder; elbow = j.elbow;
        sitHands = j.hands;
      }
    }
    if (script) {
      // Seated on a chair: thighs level on the seat, shins down; while shuffling in, only the lower legs step.
      const seated = script.sit;
      hipL = THREE.MathUtils.lerp(hipL, -1.57, seated); hipR = THREE.MathUtils.lerp(hipR, -1.57, seated);
      const shuffle = script.shuffle * Math.sin(state.simulationTime * 9) * 0.32;
      kneeL = THREE.MathUtils.lerp(kneeL, 1.57, seated) + shuffle; kneeR = THREE.MathUtils.lerp(kneeR, 1.57, seated) - shuffle;
      riderOffset = (CHAIR.seatTop + 0.077 - 0.95) * seated;
      lean = Math.max(lean * (1 - seated), script.lean); bob *= 1 - seated;
      if (seated > 0) { shL = shR = THREE.MathUtils.lerp(shL, -0.5, seated); elbow = THREE.MathUtils.lerp(elbow, -0.6, seated); }
    }
    let footFix = false;
    if (root.current) {
      // (Hidden while looking into the kitchen cupboard close up: the camera is where the body is.)
      // (In a car the body always shows, sitting in its seat behind the glass.)
      root.current.visible = !incapacitated && state.uiLock !== "cupboard" && state.uiLock !== "kartWatch";
      root.current.userData["pointFeet"] = false;
      root.current.position.copy(p);
      root.current.position.y += collapse * 0.12;
      // Feet on the floor: on foot, the lowest point of the shoes (or bare feet) is put on the floor at the end of the
      // frame (footFix, below) — heels and thick soles lift the body by what they add. Where something else places
      // the feet (ladder rungs, the shower's curb, stairs, the gym) the heel alone lifts it, as before. Sitting,
      // lying or riding, a shorter or taller body keeps its hips where the seat puts them.
      const seated = sitting || (script && (script.sit > 0.01 || script.bed)) || state.venueSeat || state.workout;
      const sc = heightScale(state.life.height);
      footFix = !seated && !dead && !incapacitated && !onBike && !state.ladder && script?.y == null && !script?.legs && !state.stairFeet && s.swim < 0.01;
      if (seated || onBike) root.current.position.y += HIPS_Y * (1 - sc);
      else if (footFix) root.current.position.y += s.footLift;
      else if (!footFix && !dead && !incapacitated) root.current.position.y += heelLift(state.life.wearing);
      root.current.rotation.y = state.rotY;
      root.current.rotation.x = collapse * Math.PI / 2 + Math.sin(fall * Math.PI * 2) * 0.12;
      root.current.rotation.z = usingBike && !incapacitated && bike.action !== "pickup" ? bike.lean : collapse * 0.12;
    }
    // A scripted squat (taking a shopping basket off the pile) works the same way.
    const crouchNow = script?.crouch ? script.crouch : !script ? crouch : 0;
    if (crouchNow > 0 && !onBike) {
      const crouch = crouchNow;
      // Down on the haunches: hips low, thighs forward, knees bent, leaning over the hands.
      hipL = THREE.MathUtils.lerp(hipL, -1.3, crouch); hipR = THREE.MathUtils.lerp(hipR, -1.3, crouch);
      kneeL = THREE.MathUtils.lerp(kneeL, 2.0, crouch); kneeR = THREE.MathUtils.lerp(kneeR, 2.0, crouch);
      bob = THREE.MathUtils.lerp(bob, -0.42, crouch); lean = Math.max(lean, 0.55 * crouch);
    }
    // In bed: sat on the edge, the legs up and straight, lying back flat (the whole body turns about the hips: the
    // legs stay level with the mattress as the back goes down).
    const bed = script?.bed;
    if (bed) {
      const sitK = bed.sit * (1 - bed.lie);
      hipL = hipR = -Math.PI / 2 * sitK;
      kneeL = 1.57 * bed.sit * (1 - bed.legL); kneeR = 1.57 * bed.sit * (1 - bed.legR);
      lean = script!.lean * (1 - bed.lie); bob = 0;
      riderOffset = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.95, BED_SIT_HIPS, bed.sit), BED_LIE_HIPS, bed.lie) - 0.95;
      shL = shR = THREE.MathUtils.lerp(shL, 0, bed.sit); elbow = THREE.MathUtils.lerp(elbow, -0.1, bed.sit);
    }
    // Each leg set outright (stepping high over something).
    const legs = script?.legs;
    if (legs) { hipL = legs.hipL; kneeL = legs.kneeL; hipR = legs.hipR; kneeR = legs.kneeR; bob = -(legs.drop ?? 0); }
    // On the stairs' steps: the legs reach each foot where it's planted on its tread (or on its way to the next).
    const sf = !script && s.grounded && !dead ? state.stairFeet : null;
    if (sf) { hipL = sf.hipL; kneeL = sf.kneeL; hipR = sf.hipR; kneeR = sf.kneeR; bob = -sf.drop; }
    if (hips.current) { hips.current.position.y = 0.95 + bob + riderOffset; hips.current.rotation.x = bed ? -Math.PI / 2 * bed.lie : swimPitch; }
    // Leaning in over the counter while reaching for food.
    if (grabbing && !script && !onBike && !lowGrab) lean = Math.max(lean, 0.3 * grabReach(grabT));
    if (torso.current) torso.current.rotation.set(lean, s.reverseBlend * 0.65, 0);
    if (head.current) head.current.rotation.set(-lean * 0.5 - swimPitch * 0.95 + tk * (0.24 + 0.07 * Math.sin(tt * 1.7) - 0.03 * breath), s.reverseBlend * 1.05 + tk * 0.07 * Math.sin(tt * 0.55), tk * 0.1 * Math.sin(tt * 0.8));
    // (A little sway from step to step.)
    if (root.current && tk > 0.001 && !dead) root.current.rotation.z += tk * 0.035 * Math.sin(ph) * mv;
    const splay = bed ? 0.15 : 1;
    const sideL = script || onBike ? 0 : -sideSwing * (0.5 + 0.5 * Math.sin(ph)), sideR = script || onBike ? 0 : -sideSwing * (0.5 - 0.5 * Math.sin(ph));
    // (On the ladder the knees go a little apart: legs.spread.)
    const apart = legs?.spread ?? 0;
    if (sf) {
      // (On the steps each thigh leans out or in just as far as its foot is to the side.)
      thighL.current?.rotation.set(hipL, 0, 0.04 - sf.rollL);
      thighR.current?.rotation.set(hipR, 0, -0.04 - sf.rollR);
    } else {
    thighL.current?.rotation.set(hipL, 0, (0.13 + Math.max(0, -legSwing) + Math.max(0, plantSwing) + 0.32 * straddle) * splay + sideL + apart);
    thighR.current?.rotation.set(hipR, 0, (-0.13 - Math.max(0, legSwing) + Math.min(0, plantSwing) - 0.32 * straddle) * splay + sideR - apart);
    }
    shinL.current?.rotation.set(kneeL, 0, 0);
    shinR.current?.rotation.set(kneeR, 0, 0);
    armL.current?.rotation.set(shL, 0, (0.12 + air * 0.2) * (1 - sitHands) - 0.1 * sitHands + armOutL);
    armR.current?.rotation.set(shR, 0, (-0.12 - air * 0.2) * (1 - sitHands) + 0.1 * sitHands - armOutR);
    foreL.current?.rotation.set(elbowL ?? elbow, 0, 0);
    foreR.current?.rotation.set(elbowR ?? elbow, 0, 0);
    // Carrying food: the hand stays at the waist (the forearm bends to keep it there) while the upper arm swings
    // as usual and the other arm moves freely.
    const onFoot = !onBike && !dead && !incapacitated && !sitting && !script;
    if (onFoot) {
      // Full packs ride at the waist; an empty one (or a number sign) just hangs from a relaxed arm.
      const heavy = (h: typeof state.hands.left) => !!h && h.kind !== "sign" && (h.items?.length ?? 1) > 0;
      const kh = state.life.kitchen.hands;
      if (heavy(state.hands.left) || grab?.hand === "left" || state.groceryBag || kh.left || state.storeHands.left || state.heldTrashL || state.thr.carry.left !== null || !!state.thrBags[1]) { armL.current?.rotation.set(shL, 0, 0.2); foreL.current?.rotation.set(carryElbow(shL), 0, 0); }
      // A thing from the inventory (or an emptied bottle) is carried the same way in the right hand.
      if (heavy(state.hands.right) || grab?.hand === "right" || state.heldSlot !== null || state.heldTrash || state.groceryBasket || kh.right || state.storeHands.right || state.thr.carry.right !== null || !!state.thrBags[0]) { armR.current?.rotation.set(shR, 0, -0.2); foreR.current?.rotation.set(carryElbow(shR), 0, 0); }
      // The phone out: held up in front of the chest, the screen toward the face.
      if (state.phone.open && !state.hands.right && root.current) {
        root.current.updateMatrixWorld(true);
        const at = root.current.localToWorld(new THREE.Vector3(-0.08, 1.22, 0.34));
        reachArm(armR.current, foreR.current, at, POLES.low(-1), 1);
      }
      // Handing something to another player (or taking it from them): the right hand out to where the two hands
      // meet, halfway between the two bodies at waist-chest height, held a moment, and back.
      const ho = state.handOver;
      if (ho && root.current) {
        const ht = state.simulationTime - ho.start, other = state.others.find((o) => o.id === ho.peer);
        const ox = other ? other.x : p.x + Math.sin(state.rotY) * 1.2, oz = other ? other.z : p.z + Math.cos(state.rotY) * 1.2;
        const k = ht < 0.45 ? THREE.MathUtils.smoothstep(ht / 0.45, 0, 1) : ht < HANDOVER.total - 0.45 ? 1 : THREE.MathUtils.smoothstep((HANDOVER.total - ht) / 0.45, 0, 1);
        // (Turning to face them, if not already.)
        if (other && !state.firstPerson) { const want = Math.atan2(ox - p.x, oz - p.z), off = Math.atan2(Math.sin(want - state.rotY), Math.cos(want - state.rotY)); state.rotY += off * Math.min(1, dt * 6); }
        if (k > 0) {
          root.current.updateMatrixWorld(true);
          // (Each one's own right hand, a little to that side of the middle so the two hands meet, not overlap.)
          const mx = (p.x + ox) / 2, mz = (p.z + oz) / 2, dx = ox - p.x, dz = oz - p.z, d = Math.hypot(dx, dz) || 1;
          const at = new THREE.Vector3(mx - (dx / d) * 0.06 - (dz / d) * 0.05, p.y + 1.05, mz - (dz / d) * 0.06 + (dx / d) * 0.05);
          reachArm(armR.current, foreR.current, at, POLES.low(-1), k);
        }
      }
      // Setting a thing down on the ground, or picking one up: the right hand goes down to it.
      if (invLow && inv?.target) {
        root.current?.updateMatrixWorld(true);
        // A bag of groceries is set down (and picked up) with the left hand, and so is an empty going into (or out of)
        // the left hand; everything else with the right.
        const bag = inv.item === "groceryBag" || !!inv.left;
        const at = new THREE.Vector3(inv.target.x, inv.topY !== undefined ? inv.topY + 0.06 : groundAt(state, inv.target.x, inv.target.z) + (bag ? 0.38 : 0.2), inv.target.z);
        if (bag) reachArm(armL.current, foreL.current, at, POLES.low(1), dropReach(invT));
        else reachArm(armR.current, foreR.current, at, POLES.low(-1), dropReach(invT));
      }
      if (dropping && root.current) {
        // Each hand sets its food down on the ground beside the feet.
        root.current.updateMatrixWorld(true);
        const fx = Math.sin(state.rotY), fz = Math.cos(state.rotY), lx = Math.cos(state.rotY), lz = -Math.sin(state.rotY), floor = groundAt(state, p.x, p.z);
        for (const side of [1, -1] as const) {
          const held = side === 1 ? state.hands.left : state.hands.right;
          if (!held) continue;
          const at = new THREE.Vector3(p.x + fx * 0.36 + lx * side * 0.24, floor + PACK_SIZE[held.kind].grip, p.z + fz * 0.36 + lz * side * 0.24);
          if (side === 1) reachArm(armL.current, foreL.current, at, POLES.low(1), dropReach(dropT));
          else reachArm(armR.current, foreR.current, at, POLES.low(-1), dropReach(dropT));
        }
      }
      // Passing something from the right hand to the left: both hands meet in front of the chest, and part again.
      if (inv?.kind === "pass" && root.current) {
        root.current.updateMatrixWorld(true);
        const k = Math.sin(Math.PI * Math.min(1, invT / PASS_TIME));
        reachArm(armR.current, foreR.current, root.current.localToWorld(new THREE.Vector3(-0.02, 1.05, 0.32)), POLES.low(-1), k);
        reachArm(armL.current, foreL.current, root.current.localToWorld(new THREE.Vector3(0.02, 1.05, 0.32)), POLES.low(1), k);
      }
      const carryL = heavy(state.hands.left) || grab?.hand === "left" || !!state.groceryBag || !!kh.left || !!state.storeHands.left || !!state.heldTrashL || state.thr.carry.left !== null || !!state.thrBags[1] || (invLow && (inv?.item === "groceryBag" || !!inv?.left));
      const carryR = heavy(state.hands.right) || grab?.hand === "right" || state.heldSlot !== null || !!state.heldTrash || !!state.groceryBasket || !!kh.right || !!state.storeHands.right || state.thr.carry.right !== null || !!state.thrBags[0] || state.phone.open || (invLow && inv?.item !== "groceryBag" && !inv?.left);
      if (tk > 0.01 && !dropping && root.current) tiredArms(carryL, carryR, tk, dt);
      else s.plant = null;
    } else s.plant = null;
    if (usingBike && !incapacitated && root.current && torso.current) {
      const pickup = bike.action === "pickup";
      root.current.updateMatrixWorld(true);
      const gripWorld = (side: number) => {
        const grip = new THREE.Vector3(side * 0.34, 1.1, 0.46);
        if (pickup) {
          // Facing the bike, the hand toward its front takes the handlebar and the other the seat:
          // on the bike's left side the left hand holds the handle, on its right side the right hand.
          const frontHand = bike.actionSide;
          grip.set(0.22 * bike.actionSide, side === frontHand ? 1.08 : 0.82, side === frontHand ? 0.46 : -0.3);
        } else if (side === 1) {
          // Left hand follows a lifted arc to the pillion seat; right hand stays on its grip.
          grip.lerp(new THREE.Vector3(0.2, 0.85, -0.5), s.reverseBlend);
          grip.y += Math.sin(s.reverseBlend * Math.PI) * 0.18;
        }
        return grip.applyEuler(new THREE.Euler(-(bike.pitch ?? 0), bike.yaw, bike.lean, "YXZ")).add(bike.pos).add(new THREE.Vector3(0, leanLift(bike.lean), 0));
      };
      // After the bike settles upright, the arms let go and ease back down to rest.
      const pickupProgress = pickup ? Math.min(1, (state.simulationTime - bike.actionAt) / SCOOTER_PICKUP_SECONDS) : 0;
      const hold = pickup ? 1 - Math.max(0, Math.min(1, (pickupProgress - 0.88) / 0.12)) ** 2 : 1;
      const reach = (upper: THREE.Group | null, lower: THREE.Group | null, side: number) => {
        if (!upper || !lower) return;
        const parent = upper.parent;
        if (!parent) return;
        const restUpper = upper.quaternion.clone(), restLower = lower.quaternion.clone();
        const target = parent.worldToLocal(gripWorld(side));
        const delta = target.clone().sub(upper.position);
        const distance = Math.min(0.579, Math.max(0.08, delta.length()));
        const forward = delta.normalize();
        // Pickup bends the elbows out and back like a hard pull; riding keeps them low.
        const pole = pickup ? new THREE.Vector3(side * 0.6, 0.1, -0.5) : new THREE.Vector3(side * 0.4, -0.3, -0.3);
        pole.addScaledVector(forward, -pole.dot(forward)).normalize();
        const along = (0.3 * 0.3 - 0.28 * 0.28 + distance * distance) / (2 * distance);
        const height = Math.sqrt(Math.max(0, 0.3 * 0.3 - along * along));
        const elbowPoint = upper.position.clone().addScaledVector(forward, along).addScaledVector(pole, height);
        upper.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), elbowPoint.clone().sub(upper.position).normalize());
        const foreDirection = target.sub(elbowPoint).normalize().applyQuaternion(upper.quaternion.clone().invert());
        lower.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), foreDirection);
        if (hold < 1) { upper.quaternion.slerpQuaternions(restUpper, upper.quaternion.clone(), hold); lower.quaternion.slerpQuaternions(restLower, lower.quaternion.clone(), hold); }
      };
      reach(armL.current, foreL.current, 1); reach(armR.current, foreR.current, -1);
    }
    // Getting on, riding and getting off: the whole body placed on the bike by where its feet and hands go (rigIK,
    // vehicles/bikeMount.ts) — beside the seat facing the bike, a step up onto the peg, the straight leg swung over the
    // tail while the body turns to face forward, then the seat. Off is the same backward, on the right.
    if (usingBike && !incapacitated && bike.action !== "pickup" && root.current) {
      // (On a slope the body stays upright while it gets on or off — only where it goes follows the tilted bike —
      // and takes the bike's tilt as it settles onto the seat; seated it leans with the bike.)
      const tAct = state.simulationTime - bike.actionAt;
      const uSeat = bike.action === "mount" ? (tAct < MOUNT_WALK ? 0 : (tAct - MOUNT_WALK) / MOUNT_MOVE) : bike.action === "dismount" ? 1 - tAct / DISMOUNT_SECONDS : 1;
      const kSeat = Math.max(0, Math.min(1, (uSeat - 0.78) / 0.22)), kTilt = kSeat * kSeat * (3 - 2 * kSeat);
      const tilted = bikeFrame(bikeWorld(bike.pos, bike.yaw, bike.lean, IK_M1, bike.pitch ?? 0), IK_M4);
      const frame = bikeFrame(bikeWorld(bike.pos, bike.yaw, bike.lean, IK_M1, (bike.pitch ?? 0) * kTilt), IK_M2);
      const R = bikeSeats(state.life.bike), hipX = color.toLowerCase() === "#f5b3cc" ? 0.05 : 0.065;
      const steer = state.avatar.scooter[1]?.rotation.y ?? bike.steering;
      const seated = riderSeated(R, steer, s.reverseBlend), t = state.simulationTime - bike.actionAt;
      let pose = seated;
      if (bike.action === "mount") {
        const side = bike.actionSide;
        if (t < MOUNT_WALK) {
          // (The walk up from where E was pressed: in the bike's frame, from there to beside the seat.)
          const inv = IK_M3.copy(frame).invert(), o = bike.actionOrigin.clone().applyMatrix4(inv);
          const from = standing(o.x, o.z, s.actionYaw - bike.yaw);
          pose = walkUp(from, mountPose(R, seated, R.feet, grips(R, steer), 0, side, hipX), t / MOUNT_WALK);
        } else pose = mountPose(R, seated, R.feet, grips(R, steer), (t - MOUNT_WALK) / MOUNT_MOVE, side, hipX);
      } else if (bike.action === "dismount") pose = mountPose(R, seated, R.feet, grips(R, steer), 1 - t / DISMOUNT_SECONDS, bike.actionSide, hipX);
      // The right foot and the side stand (vehicles/kickstand.ts): once seated getting on it kicks the stand up,
      // getting off it kicks it down first; stopped, it goes down to the ground beside the bike (which leans onto it).
      {
        const st = standOf(state.life.bike), toFig = (v: THREE.Vector3) => new THREE.Vector3(v.z, v.y, -v.x);
        let w = 0, k = 1;
        if (bike.action === "mount" && uSeat > 0.8) ({ w, k } = kick((uSeat - 0.8) / 0.2));
        else if (bike.action === "dismount" && uSeat > 0.8) ({ w, k } = kick((1 - uSeat) / 0.2, true));
        const ankR = pose.ank?.[1];
        if (w > 0 && ankR) ankR.lerp(toFig(standFoot(st, k)).add(new THREE.Vector3(-0.06, 0.075, 0.02)), w);
        // (The foot goes down on the side with room: the right unless something's close there — bike.footSide.)
        const fs = bike.footSide ?? 1, ankF = fs < 0 ? pose.ank?.[0] : ankR;
        const fd = !bike.action && fs !== 0 ? bike.footDown ?? 0 : 0;
        if (fd > 0.001 && ankF) {
          // Down ahead of the seat and out to the side (beside the footboard / in front of the peg), so the leg comes
          // forward off the seat's front edge and clears the cushion instead of dropping through its side.
          const e = fd * fd * (3 - 2 * fd), sc = root.current.scale.y || 1;
          const fz = 0.38 * fs, fx = Math.max(R.seat[0] + 0.26, R.feet[0] + 0.04), ground = groundY(-fz, bike.lean);
          const foot = new THREE.Vector3(fx, ground + 0.075 * sc, fz);
          // (Flat on the ground with the hips staying on the seat: the bike is leaned over onto that side as far as
          // the straightened leg needs — up to FOOT_LEAN_MAX —, and Scooter eases it there through bike.footLean.
          // Only past that (a very short rider on a tall bike) do the hips edge over toward the foot.)
          const joint = pose.hip.clone().add(new THREE.Vector3(0, 0, hipX * sc * fs)), reach = 0.92 * sc * 0.985;
          const footAt = (l: number) => new THREE.Vector3(fx, groundY(-fz, l * fs) + 0.075 * sc, fz);
          let need = FOOT_LEAN;
          while (need < FOOT_LEAN_MAX && joint.distanceTo(footAt(need)) > reach) need += 0.01;
          bike.footLean = Math.min(FOOT_LEAN_MAX, need);
          const atMax = footAt(FOOT_LEAN_MAX), short = joint.distanceTo(atMax) - reach;
          if (short > 0) {
            const slide = atMax.clone().sub(joint).setX(0).normalize().multiplyScalar(Math.min(short * 1.15, 0.12) * e);
            pose = { ...pose, hip: pose.hip.clone().add(slide) };
          }
          ankF.lerp(foot, e);
          // (Stopped with the foot down the torso stays upright side to side — bent against the bike's lean — still
          // leaning forward to the handlebars.)
          pose = { ...pose, side: -bike.lean * e };
        }
      }
      if (kTilt < 1) {
        // Upright, but the hips where they'd be on the tilted bike.
        const at = pose.hip.clone().applyMatrix4(tilted).sub(pose.hip.clone().applyMatrix4(frame));
        frame.premultiply(IK_M3.makeTranslation(at.x, at.y, at.z));
      }
      poseRig(rig, frame, pose);
      // (Where the body stands, for the camera and everyone else: under its hips.)
      if (bike.action) {
        const hw = pose.hip.clone().applyMatrix4(frame);
        p.x = hw.x; p.z = hw.z;
        state.rotY = bike.yaw + (pose.yaw ?? 0);
      }
    }
    // Behind someone on their bike (rooms, vehicles/Pillion.tsx): the same move onto the back seat, hands on the
    // rider's shoulders as they're drawn here; carried by the bike.
    const pl = state.pillion, under = pl ? state.remoteBikes.get(pl.peer) : undefined;
    if (pl && under && !incapacitated && root.current) {
      under.obj.updateWorldMatrix(true, false);
      const frame = bikeFrame(under.obj.matrixWorld, IK_M2);
      const R = bikeSeats(under.model), hipX = color.toLowerCase() === "#f5b3cc" ? 0.05 : 0.065;
      const shoulders: [THREE.Vector3, THREE.Vector3] | null = under.rider.armL.current && under.rider.armR.current
        ? [partAt(under.rider.armL.current, frame), partAt(under.rider.armR.current, frame)] : null;
      const seated = passengerSeated(R, shoulders), t = state.simulationTime - pl.at;
      let pose = seated;
      if (pl.phase === "on") {
        if (t < MOUNT_WALK) {
          const o = pl.origin.clone().applyMatrix4(IK_M3.copy(frame).invert());
          const bikeYaw = PL_E.setFromQuaternion(under.obj.getWorldQuaternion(PL_Q), "YXZ").y;
          pose = walkUp(standing(o.x, o.z, pl.yaw - bikeYaw), mountPose(R, seated, R.pfeet, seated.hand![0] && seated.hand![1] ? [seated.hand![0]!, seated.hand![1]!] : grips(R, 0), 0, pl.side, hipX), t / MOUNT_WALK);
        } else pose = mountPose(R, seated, R.pfeet, [seated.hand![0]!, seated.hand![1]!], (t - MOUNT_WALK) / PILLION_MOVE, pl.side, hipX);
      } else if (pl.phase === "off") pose = mountPose(R, seated, R.pfeet, [seated.hand![0]!, seated.hand![1]!], 1 - t / PILLION_MOVE, -1, hipX);
      poseRig(rig, frame, pose);
      const hw = pose.hip.clone().applyMatrix4(frame), fw = new THREE.Vector3(1, 0, 0).transformDirection(frame);
      p.x = hw.x; p.z = hw.z;
      state.rotY = Math.atan2(fw.x, fw.z) + (pose.yaw ?? 0);
    }
    // In a car: walking up behind the door, getting in, sitting (hands on the wheel at the driver's seat), getting
    // out — vehicles/Car.tsx works out the pose in the car's frame (carMoves.ts), placed here by its feet and hands.
    if (inAutoNow && auto?.pose && auto.view && !incapacitated && root.current) {
      auto.view.frame.updateWorldMatrix(true, false);
      const frame = IK_M2.copy(auto.view.frame.matrixWorld);
      poseRig(rig, frame, auto.pose);
      const hw = auto.pose.hip.clone().applyMatrix4(frame);
      p.x = hw.x; p.z = hw.z;
      state.rotY = auto.yaw + (auto.pose.yaw ?? 0);
    }
    if (script && root.current) {
      root.current.updateMatrixWorld(true);
      if (script.left) reachArm(armL.current, foreL.current, script.left.at, POLES[script.left.pole](1), script.left.blend);
      if (script.right) reachArm(armR.current, foreR.current, script.right.at, POLES[script.right.pole](-1), script.right.blend);
    }
    // Reaching for food (to pick it up, or to set it down on a table or beside the bench), standing or seated:
    // up until the hand gets there, then back, in one movement.
    const putting = state.put, putT = putting ? state.simulationTime - putting.at : Infinity;
    const reachFor = grabbing && grab ? { hand: grab.hand, at: grab.target, k: grabReach(grabT) } : putting && putT < GRAB_TIME ? { hand: putting.hand, at: putting.target, k: grabReach(putT) } : null;
    if (reachFor && !onBike && !dead && !incapacitated && root.current) {
      root.current.updateMatrixWorld(true);
      if (reachFor.hand === "left") reachArm(armL.current, foreL.current, reachFor.at, POLES.low(1), reachFor.k);
      else reachArm(armR.current, foreR.current, reachFor.at, POLES.low(-1), reachFor.k);
    }
    // Eating and drinking (at a table or on a bench): the right hand brings the food up to the mouth for each bite;
    // a drink is lifted once and sipped with the head tipped back.
    // (Eating or drinking a thing from the inventory works the same way, over its own time.)
    const invUse = inv && (inv.kind === "eat" || inv.kind === "drink") ? { at: inv.at, drink: inv.kind === "drink", T: USE_SECONDS, bottle: inv.kind === "drink" ? String(inv.item) : undefined, left: inv.fromHand === "left" } : null;
    const mealEat = state.meal ? { at: state.meal.at, drink: false, T: state.meal.T, bites: state.meal.bites } : null;
    const eat = state.eating ? { at: state.eating.at, drink: state.eating.drink, T: EAT_SECONDS, bites: biteCount(state.eating.item), cup: true } : mealEat ?? invUse;
    if (eat && !dead && !incapacitated && root.current && head.current) {
      const t = state.simulationTime - eat.at, T = eat.T;
      let up = 0, tip = 0;
      if (eat.drink) { up = Math.min(smoothstep(t / 0.6), 1 - smoothstep((t - (T - 0.6)) / 0.6)); tip = up * Math.min(1, Math.max(0, (t - 0.5) / 0.5)); }
      else { const bite = T / ((eat as { bites?: number }).bites ?? 3), u = (t % bite) / bite; up = u < 0.35 ? smoothstep(u / 0.35) : u < 0.6 ? 1 : 1 - smoothstep((u - 0.6) / 0.4); }
      head.current.rotation.x -= 0.32 * tip;
      root.current.updateMatrixWorld(true);
      // (Eating a home meal with a fork or spoon the hand stops in front of the mouth: the utensil's tip goes in.)
      const mouth = head.current.localToWorld(new THREE.Vector3(0, -0.07, 0.16 + 0.04 * tip + (state.meal && eat === mealEat ? 0.17 : 0)));
      // A restaurant drink (a cup with a lid and straw, a glass…): the hand round the cup's middle, not at its top —
      // tipped up, the cup reaches forward and down from the lips (Food's EatenFood puts it there).
      if (eat.drink && (eat as { cup?: boolean }).cup) {
        const h = 0.15 * FOOD_SCALE, th = 1.15 * tip, fx = Math.sin(state.rotY), fz = Math.cos(state.rotY), k = 0.5;
        mouth.add(new THREE.Vector3(fx * h * Math.sin(th) * k, -h * (Math.cos(th) * k + (1 - tip) * 0.1), fz * h * Math.sin(th) * k));
      }
      // A bottle or can out of the inventory or bought: the same, round its middle (InventoryWorld tips it there).
      const bottle = (eat as { bottle?: string }).bottle;
      if (eat.drink && bottle) {
        const h = drinkHeight(bottle), th = 1.15 * tip, fx = Math.sin(state.rotY), fz = Math.cos(state.rotY), k = 0.5;
        mouth.add(new THREE.Vector3(fx * h * Math.sin(th) * k, -h * (Math.cos(th) * k + (1 - tip) * 0.1), fz * h * Math.sin(th) * k));
      }
      if ((eat as { left?: boolean }).left) reachArm(armL.current, foreL.current, mouth, POLES.low(1), up);
      else reachArm(armR.current, foreR.current, mouth, POLES.low(-1), up);
      // A home meal: the knife stays down by the plate in the left hand.
      const kl = state.meal?.left;
      if (kl && state.meal) reachArm(armL.current, foreL.current, new THREE.Vector3(kl[0], kl[1], kl[2]), POLES.low(1), Math.min(1, t / 0.6));
    }
    // Working out at the gym: the exercise's pose, every joint (see gym.ts).
    const wk = state.workout ? stageAt(serverNow() - state.workout.start) : null;
    if (wk && !dead && !incapacitated) applyJoints(rig, poseAt(wk.stage, wk.t));
    // Shoes on the floor: the lowest point under either foot (soleContacts, in each shin's frame) is put exactly on the
    // floor (the body starts each frame at the last frame's lift, so hands posed toward things in the world are off by
    // only this frame's small change); in the air it keeps the last lift it had on the ground.
    // (The feet are first laid flat on the floor — feet.ts — so it's the level soles that are measured.)
    // On sloping ground (hillsides, a kerb's edge under one foot) each sole lies along the ground's slope.
    const tiltNow = footFix && s.grounded && root.current ? groundTilt(state, p, root.current.rotation.y) : null;
    if (tiltNow) s.tilt.slerp(tiltNow, 1 - Math.exp(-10 * dt)); else s.tilt.slerp(TILT_ID, 1 - Math.exp(-10 * dt));
    const onSlope = tiltNow !== null || Math.abs(s.tilt.w) < 0.99995;
    const slopeTilt = footFix && s.grounded && onSlope ? s.tilt : null;
    const hillside = onSlope && Math.max(Math.abs(p.x), Math.abs(p.z)) > WORLD_HALF;
    levelFeet(rig, slopeTilt);
    if (footFix && root.current && shinL.current && shinR.current) {
      if (s.grounded) {
        root.current.updateMatrixWorld(true);
        // Each foot's lowest sole point, and the ground right under it (not the ground under the body's middle: on a
        // hillside the foot uphill would be in the ground and the one downhill in the air).
        const feet = [shinL.current, shinR.current].map((shin) => {
          const ankle = ankleOf(shin);
          let low = Infinity, lx = p.x, lz = p.z;
          if (ankle) for (const [y, z] of soleContacts(state.life.wearing)) { SOLE_V.set(0, y + 0.46, z).applyMatrix4(ankle.matrixWorld); if (SOLE_V.y < low) { low = SOLE_V.y; lx = SOLE_V.x; lz = SOLE_V.z; } }
          const g = Number.isFinite(low) ? groundAt(state, lx, lz) : p.y;
          return { shin, low, g, e: g - low };
        });
        const [fL, fR] = feet as [typeof feet[0], typeof feet[0]];
        if (Number.isFinite(fL.low) && Number.isFinite(fR.low)) {
          const ry = root.current.position.y;
          // The foot carrying the body: the lower one as posed (both, standing). Of the feet on the ground, the body
          // comes down until the one on the lower ground stands on it (its leg straight); the other's knee bends.
          // (A foot leaving the ground counts less and less as it lifts — not dropped all at once: going uphill the
          // body used to jump up a stride's rise the frame the foot behind let go.)
          const lowest = Math.min(fL.low, fR.low);
          // (On a hillside over more of the swing — 18 cm of lift — so the hand-over is one long rise.)
          const ramp = hillside ? 0.18 : 0.08;
          const weigh = (f: typeof fL) => f.e + 0.45 * Math.min(1, Math.max(0, (f.low - lowest - 0.02) / ramp));
          let lift = Math.min(weigh(fL), weigh(fR));
          // (Never more than a knee can take up: past that the body rises instead.)
          lift = Math.max(lift, Math.max(fL.e, fR.e) - KNEE_TAKE);
          // On a hillside out of town the body's height eases to that and never moves against the ground under it
          // faster than SLOPE_BOB m/s (in town, with its kerbs, and on landing it snaps as before); the legs reach the
          // rest (below).
          // (A critically damped spring, ~a step long: each step's change of foot becomes one smooth rise — not a
          // quick hop up and a settle down; a foot left under it meanwhile is reached by the legs below.)
          if (hillside && !wasAir) {
            // (On a hillside the body's height doesn't come from the feet at all — their sole points flip between heel
            // and toe and the foot carrying the body changes every step, which made quick hops. It follows the ground
            // right under the body's middle, which rises steadily as you climb, lowered by half the height between the
            // two feet's ground (eased slowly) at the soles' usual height under the body (eased slowly too), plus one
            // gentle rise in the middle of every step — all through a critically damped spring in the world, so the
            // torso moves up in one smooth, continuous movement. The legs reach their own ground with the knees below.)
            const half = Math.abs(fL.g - fR.g) / 2;
            s.hillD += (Math.min(KNEE_TAKE * 0.8, half) - s.hillD) * (1 - Math.exp(-1.2 * dt));
            const rel = Math.min(fL.low, fR.low) - ry; // the soles under the root, this frame
            if (s.hillY === null) { s.hillY = ry; s.hillV = 0; s.hillRel = rel; s.hillT = null; s.hillTV = 0; }
            s.hillRel += (rel - s.hillRel) * (1 - Math.exp(-1.5 * dt));
            const stepRise = HILL_STEP_RISE * s.moveBlend * Math.cos(2 * s.phase);
            const target = p.y - s.hillD - s.hillRel + stepRise;
            // (The spring also follows how fast the target is rising — the climb's own speed — so the body keeps up
            // with the slope instead of trailing behind and sinking into it.)
            if (s.hillT !== null && dt > 0) s.hillTV += ((target - s.hillT) / dt - s.hillTV) * (1 - Math.exp(-8 * dt));
            s.hillT = target;
            const w = HILL_SPRING;
            s.hillV += (w * w * (target - s.hillY) + 2 * w * (s.hillTV - s.hillV)) * dt;
            s.hillY += s.hillV * dt;
            lift = s.hillY - ry;
          } else { s.hillV = 0; s.hillD = 0; s.hillY = null; }
          let y = ry + lift;
          // Running: between steps both feet are off the ground for a moment (gait below). From the push-off of the
          // foot behind until the other lands, the body flies: from where it left the ground to where the landing
          // foot will put it, in a small arc, never letting either foot through the floor.
          // (Not on a hillside: there the landing foot's ground is far above or below the take-off — the arc made
          // the body jump — and the eased height above already carries it smoothly.)
          if (gait.k > 0.01 && !hillside) {
            if (gait.flight < 0) s.runTO = y;
            else {
              const fin = gait.inLeft ? fL : fR, yIn = ry + fin.e, f = gait.flight;
              const fly = s.runTO + (yIn - s.runTO) * f + RUN_HOP * Math.sin(Math.PI * f);
              y += Math.max(0, fly - y) * gait.k;
            }
          } else s.runTO = y;
          // Hard little rises underfoot (a kerb, a rock, a bay's wheel stop): the ground's height jumps in one frame,
          // so the body eases up and down to it instead (a stiff, critically damped spring in the world, following the
          // ground's steady rise and fall at once) — the feet below reach their ground by bending (raiseFoot below).
          const nowS = performance.now() / 1000, fresh = nowS - s.stepAt < 0.2; s.stepAt = nowS;
          if (!hillside && s.grounded && !wasAir) {
            if (s.stepY === null || !fresh || Math.abs(y - s.stepY) > 0.45) { s.stepY = y; s.stepV = 0; s.stepTV = 0; }
            else if (dt > 0) {
              const rawV = Math.max(-6, Math.min(6, (y - (s.stepPrev ?? y)) / dt));
              s.stepTV += (rawV - s.stepTV) * (1 - Math.exp(-4 * dt));
              const w = STEP_SPRING;
              s.stepV += (w * w * (y - s.stepY) + 2 * w * (s.stepTV - s.stepV)) * dt;
              s.stepY += s.stepV * dt;
            }
            s.stepPrev = y; y = s.stepY;
          } else { s.stepY = null; s.stepPrev = null; }
          root.current.position.y = y; s.footLift = y - p.y;
          // A foot that would now be in the ground (the one uphill, or a swinging one over a rise) is lifted onto it:
          // hip and knee bend together (two-bone, in the leg's own plane), the sole laid along the slope again.
          const sc = root.current.scale.y || 1;
          if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") { const w = window as unknown as { __climb?: number[][]; __groundAt?: unknown }; w.__groundAt = (x: number, z: number) => groundAt(state, x, z); w.__climb?.push([+p.x.toFixed(2), +p.y.toFixed(3), +y.toFixed(3), +(y - ry).toFixed(3), +s.slow.toFixed(2), +(s.phase % (2 * Math.PI)).toFixed(2), +(fL.g - ry).toFixed(3), +(fR.g - ry).toFixed(3), +(fL.low - ry).toFixed(3), +(fR.low - ry).toFixed(3), +s.hillD.toFixed(3)]); }
          if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __feet?: unknown }).__feet = { eL: fL.e, eR: fR.e, lowL: fL.low, lowR: fR.low, gL: fL.g, gR: fR.g, lift, py: p.y, ry };
          const lowNow = Math.min(fL.low, fR.low), flying = gait.k > 0.01 && gait.flight >= 0;
          for (const f of feet) {
            const pen = f.e - (y - ry);
            if (pen > 0.004) { raiseFoot(f.shin, Math.min(KNEE_TAKE, pen) / sc); levelFeet(rig, slopeTilt, f.shin); }
            // (On a hillside a foot on the ground left over it — the body held back from dropping at once — stretches
            // its leg down to the ground, as far as the leg reaches.)
            else if (hillside && !flying && pen < -0.004 && f.low < lowNow + 0.03) { raiseFoot(f.shin, Math.max(-0.2, pen) / sc); levelFeet(rig, slopeTilt, f.shin); }
          }
        }
        state.bodyLift = root.current.position.y - p.y;
        if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __gait?: number[][] }).__gait?.push([+(root.current.position.y - p.y + (hips.current?.position.y ?? 0)).toFixed(3), +gait.flight.toFixed(2), +gait.k.toFixed(2)]);
      }
    }

  };
  // (A mistake in a frame must never freeze the character for good — or, since nothing after it would run, the whole
  // game: it's reported on screen (frameError) and the next frame tries again.)
  useFrame((st, raw) => { try { playerFrame(st, raw); } catch (e) { frameError("player", e); } });

  return <><CharacterBody rig={rig} color={color} /><Outfit rig={rig} worn={() => withHelmet(withUniform(withHeight(withHair(state.life.wearing, state.hairPreview ?? state.life.hair), state.life.height), state.shift?.uniform ? uniformKind(state) : null), strappedIn(state) ? state.life.kart.own?.color ?? 9 : null)} ragdoll={() => state.avatar.ragdoll} /><HoodMove state={state} rig={rig} /><BagRig rig={rig} look={() => myBagLook(state)} hidden={() => !!state.accident || state.health <= 0} /></>;
}
