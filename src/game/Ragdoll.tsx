import { BODY_ROOTS } from "./bodyRegistry";
import { TORSO_SHAPE } from "./CharacterBody";
import { useCharacterColor } from "./characterColor";
import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { skinMaterial, stick, useStickReady } from "./stickParts";
import { circleBoxPush, floorHeight, GET_UP_SECONDS, KNOCKDOWN_SECONDS, rng, type SolidBox } from "./config";
import { FOURS_END, getUpPose, STAND_FORWARD, type Joint } from "./getUpPose";

// Segment endpoints per ragdoll part for the stand-up animation (null = point part).
const SEGMENTS: ([Joint, Joint] | null)[] = [null, null, null, ["hipL", "kneeL"], ["kneeL", "footL"], ["hipR", "kneeR"], ["kneeR", "footR"], ["shL", "elL"], ["elL", "handL"], ["shR", "elR"], ["elR", "handR"]];
const UP = new THREE.Vector3(0, 1, 0);
const chainV = new THREE.Vector3(), chainW = new THREE.Vector3();
const headRel = new THREE.Quaternion(), headQ = new THREE.Quaternion(), headP = new THREE.Vector3();
const hipQ = new THREE.Quaternion(), hipQ2 = new THREE.Quaternion(), hipInv = new THREE.Quaternion(), hipV = new THREE.Vector3(), hipC = new THREE.Vector3(), hipA = new THREE.Vector3();
import type { Accident, GameState } from "./state";
import { toLocal, toWorld, type Box, type Room } from "./restaurantRoom";
import { roomItems, roomProps } from "./props";
import { groundAt } from "./state";
import { garageGround } from "./garage";

/** The room the player is in (furniture, counters, walls; tables and chairs where they are now) as solid blocks,
 * leaving out anything they stand in (the chair they sit on). */
function roomBlocks(state: GameState) {
  const room = state.interior?.phase === "inside" ? state.rooms.get(state.interior.key) : undefined;
  if (!room) return [];
  const f = room.frame, base = state.level ? state.level.y : groundAt(state, state.pos.x, state.pos.z);
  const [px, pz] = toLocal(f, state.pos.x, state.pos.z);
  return [...roomProps(room), ...roomItems(room)].filter((b) => b.h > 0.04 && !(Math.abs(px - b.x) < b.hx + 0.2 && Math.abs(pz - b.z) < b.hz + 0.2)).map((b) => {
    const [x, z] = toWorld(f, b.x, b.z);
    return { x, y: base + b.h / 2, z, hx: b.hx, hy: b.h / 2, hz: b.hz, rot: f.rot };
  });
}

// Body centers and anatomical joint anchors match the animated character.
/** How far the head may nod forward / tip back (rad) and turn to the side, relative to the torso. */
const HEAD_FWD = 0.3, HEAD_BACK = 0.15, HEAD_TURN = 0.45;
const hipEuler = new THREE.Euler();
const PARTS = [
  { p: [0, 0.95, 0], len: 0.26, mass: 12, sideways: true },
  { p: [0, 1.23, 0], len: 0.56, mass: 24 },
  { p: [0, 1.75, 0], len: 0, mass: 5 },
  // (Legs 9 cm either side of the middle — close to the body's own 6.5, and clear of each other: two 7.5 cm
  // capsules — so the hips aren't wider than the body, nor a skirt over them.)
  { p: [0.09, 0.72, 0], len: 0.46, mass: 8 },
  { p: [0.09, 0.26, 0], len: 0.46, mass: 4 },
  { p: [-0.09, 0.72, 0], len: 0.46, mass: 8 },
  { p: [-0.09, 0.26, 0], len: 0.46, mass: 4 },
  { p: [0.2, 1.35, 0], len: 0.3, mass: 3 },
  { p: [0.2, 1.06, 0], len: 0.28, mass: 2 },
  { p: [-0.2, 1.35, 0], len: 0.3, mass: 3 },
  { p: [-0.2, 1.06, 0], len: 0.28, mass: 2 },
] as const;
const LINKS: [number, number, [number, number, number]][] = [
  [0, 1, [0, 0.95, 0]], [1, 2, [0, 1.59, 0]],
  [0, 3, [0.09, 0.95, 0]], [3, 4, [0.09, 0.49, 0]],
  [0, 5, [-0.09, 0.95, 0]], [5, 6, [-0.09, 0.49, 0]],
  [1, 7, [0.2, 1.5, 0]], [7, 8, [0.2, 1.2, 0]],
  [1, 9, [-0.2, 1.5, 0]], [9, 10, [-0.2, 1.2, 0]],
];

/** Whoever a ragdoll belongs to: the player, or an NPC. */
export type RagdollSubject = {
  accident: () => Accident | null;
  /** Where they are (followed while down, set when back on their feet). */
  pos: THREE.Vector3;
  yaw: () => number;
  time: () => number;
  /** False keeps them down (the player, dead). */
  canRise: () => boolean;
  /** Back on their feet, facing `yaw`. */
  stoodUp: (accident: Accident, yaw: number) => void;
  /** Vehicles' footprints: the body never ends up inside or under one (the one that hit them included). */
  vehicles?: () => readonly SolidBox[];
  /** Up in a building: the floor under them (world height) — a slab for the body to land on — and the room's walls
   * (world boxes) that keep it in. */
  floorY?: () => number | null;
  walls?: () => readonly SolidBox[];
  /** The room's furniture and walls as solid blocks (world; turned `rot` about up) the body falls against. */
  props?: () => readonly { x: number; y: number; z: number; hx: number; hy: number; hz: number; rot: number }[];
};

/** The ragdoll's parts' radii (m), for keeping them clear of vehicles. */
const RADIUS = PARTS.map((_, i) => (i === 0 ? 0.13 : i === 1 ? 0.17 : i === 2 ? 0.14 : i >= 7 ? 0.07 : 0.08));
/** Pushes a point (and its radius) out of every box it is inside; returns the push, or null if it was clear. */
function outOfBoxes(x: number, z: number, r: number, boxes: readonly SolidBox[]): [number, number] | null {
  let dx = 0, dz = 0;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const box of boxes) { const [px, pz] = circleBoxPush(x + dx, z + dz, r, box); if (px || pz) { dx += px; dz += pz; moved = true; } }
    if (!moved) break;
  }
  return dx || dz ? [dx, dz] : null;
}

/** The walls of the room the player is in up in a building (world boxes; its outside walls too). */
function roomWalls(state: GameState): SolidBox[] {
  const room = state.level && state.interior ? state.rooms.get(state.interior.key) as (Room & { walls?: Box[] }) | undefined : undefined;
  if (!room) return [];
  const f = room.frame, b = room.bounds, across = Math.abs(Math.sin(f.rot)) > 0.5;
  const toW = (w: Box): SolidBox => { const [x, z] = toWorld(f, w.x, w.z); return { x, z, hx: across ? w.hz : w.hx, hz: across ? w.hx : w.hz, yaw: 0 }; };
  const T = 1;
  const outer: Box[] = [
    { x: b.minX - T / 2, z: (b.minZ + b.maxZ) / 2, hx: T / 2, hz: (b.maxZ - b.minZ) / 2 + T }, { x: b.maxX + T / 2, z: (b.minZ + b.maxZ) / 2, hx: T / 2, hz: (b.maxZ - b.minZ) / 2 + T },
    { x: (b.minX + b.maxX) / 2, z: b.minZ - T / 2, hx: (b.maxX - b.minX) / 2 + T, hz: T / 2 }, { x: (b.minX + b.maxX) / 2, z: b.maxZ + T / 2, hx: (b.maxX - b.minX) / 2 + T, hz: T / 2 },
  ];
  return [...(room.walls ?? []), ...((room as { roof?: boolean }).roof ? [] : outer)].map(toW);
}

/** The player's ragdoll. */
export function Ragdoll({ state }: { state: GameState }) {
  const color = useCharacterColor(state);
  const subject = useMemo<RagdollSubject>(() => ({
    accident: () => state.accident,
    pos: state.pos,
    yaw: () => state.rotY,
    time: () => state.simulationTime,
    canRise: () => state.health > 0,
    vehicles: () => state.vehicles.map((v) => v.box),
    floorY: () => (state.level ? state.level.y : null),
    walls: () => roomWalls(state),
    props: () => roomBlocks(state),
    stoodUp: (accident, yaw) => {
      state.rotY = yaw;
      state.incidents.forEach((incident) => { if (incident.vehicleId === accident.vehicleId) incident.stoodUpAt = state.simulationTime; });
      state.accident = null; state.keys.clear(); state.jumpQueued = false;
    },
  }), [state]);
  const onMeshes = useMemo(() => (meshes: THREE.Group[]) => { state.avatar.ragdoll = meshes; }, [state]);
  return <RagdollBody subject={subject} color={color} onMeshes={onMeshes} />;
}

/**
 * A character's ragdoll: while they are knocked down, their body is a set of jointed physics parts thrown by
 * the hit; then it gets up (hands and knees, then standing) and hands back to the character.
 */
export function RagdollBody({ subject, color, onMeshes }: { subject: RagdollSubject; color: string; onMeshes?: (meshes: THREE.Group[]) => void }) {
  const { world, rapier } = useRapier();
  const bodies = useRef<ReturnType<typeof world.createRigidBody>[]>([]);
  const joints = useRef<ReturnType<typeof world.createImpulseJoint>[]>([]);
  const meshes = useRef<(THREE.Group | null)[]>([]);
  const active = useRef<Accident | null>(null);
  const resting = useRef<{ p: THREE.Vector3; q: THREE.Quaternion }[]>([]);
  const standOrigin = useRef(new THREE.Vector3());
  const riseYaw = useRef(0);
  const stillSince = useRef<number | null>(null), nudgedAt = useRef(-Infinity);
  // (Where it began, and how long the pelvis has been under the ground or inside something solid.)
  const startAt = useRef(new THREE.Vector3()), stuckFor = useRef(0);
  const mat = useMemo(() => skinMaterial(color), [color]);
  const rotation = useMemo(() => new THREE.Quaternion(), []);
  const temp = useMemo(() => new THREE.Vector3(), []);

  const slab = useRef<ReturnType<typeof world.createRigidBody> | null>(null), edges = useRef<ReturnType<typeof world.createRigidBody>[]>([]);
  const blocks = useRef<ReturnType<typeof world.createRigidBody>[]>([]);
  // (Where the body actually lies: a garage's ramp or hall under the street counts — by the pelvis's height.)
  const ground = (x: number, z: number, y = bodies.current[0]?.translation().y ?? 0) => subject.floorY?.() ?? garageGround(x, z, y + 0.4) ?? floorHeight(x, z);
  const dispose = () => {
    for (const e of edges.current) { try { if (e.isValid()) world.removeRigidBody(e); } catch { /* Parent world already disposed. */ } }
    edges.current = [];
    for (const e of blocks.current) { try { if (e.isValid()) world.removeRigidBody(e); } catch { /* Parent world already disposed. */ } }
    blocks.current = [];
    if (slab.current) { try { if (slab.current.isValid()) world.removeRigidBody(slab.current); } catch { /* Parent world already disposed. */ } slab.current = null; }
    for (const joint of joints.current) { try { if (joint.isValid()) world.removeImpulseJoint(joint, true); } catch { /* Parent world already disposed. */ } }
    for (const body of bodies.current) { try { if (body.isValid()) world.removeRigidBody(body); } catch { /* Parent world already disposed. */ } }
    joints.current = []; bodies.current = [];
  };
  useEffect(() => () => { dispose(); mat.dispose(); }, [world]);

  useFrame((_, frameDt) => {
    const accident = subject.accident();
    if (!accident) {
      if (active.current) dispose();
      active.current = null;
      meshes.current.forEach((mesh) => { if (mesh) mesh.visible = false; });
      return;
    }
    if (active.current !== accident) {
      dispose(); active.current = accident; stillSince.current = null; nudgedAt.current = -Infinity;
      startAt.current.copy(subject.pos); stuckFor.current = 0;
      const random = rng(accident.seed);
      rotation.setFromAxisAngle(new THREE.Vector3(0, 1, 0), subject.yaw());
      // Up in a building: a floor for the body to land on.
      const fy = subject.floorY?.();
      if (fy !== null && fy !== undefined) {
        slab.current = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(subject.pos.x, fy - 0.1, subject.pos.z));
        world.createCollider(rapier.ColliderDesc.cuboid(10, 0.1, 10).setFriction(1.3), slab.current);
      }
      // The edges of whatever it falls through (a hatch's): solid, so it hits them on the way down.
      for (const sb of accident.slabs ?? []) {
        const q = new THREE.Quaternion().setFromAxisAngle(UP, sb.rot);
        const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(sb.x, sb.y, sb.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }));
        world.createCollider(rapier.ColliderDesc.cuboid(sb.hx, sb.hy, sb.hz).setFriction(1.0).setRestitution(0.05), body);
        edges.current.push(body);
      }
      // The room's furniture and walls: it falls against them, never through.
      for (const sb of subject.props?.() ?? []) {
        const q = new THREE.Quaternion().setFromAxisAngle(UP, sb.rot);
        const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(sb.x, sb.y, sb.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }));
        world.createCollider(rapier.ColliderDesc.cuboid(sb.hx, sb.hy, sb.hz).setFriction(1.0).setRestitution(0.05), body);
        blocks.current.push(body);
      }
      // (A fall: from where it began — already tipping over, all limbs loose, the way it goes in.)
      const startY = accident.fromY ?? subject.pos.y;
      const falling = accident.fromY !== undefined;
      const pre = random(), tumbleAxis = new THREE.Vector3(Math.cos(pre * Math.PI * 2), 0, Math.sin(pre * Math.PI * 2));
      // (Through a narrow hatch: less of a tumble, so it goes in rather than lying across it; it hits the edges.)
      const narrow = !!accident.slabs?.length;
      const tumble = falling ? (narrow ? 1.0 + random() * 1.0 : 2.4 + random() * 1.8) : 0;
      if (falling) rotation.premultiply(new THREE.Quaternion().setFromAxisAngle(tumbleAxis, narrow ? 0.2 + random() * 0.3 : 0.35 + random() * 0.5));
      bodies.current = PARTS.map((part, i) => {
        temp.set(part.p[0], part.p[1], part.p[2]).applyQuaternion(rotation).add(subject.pos); temp.y += startY - subject.pos.y;
        const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic().setTranslation(temp.x, temp.y, temp.z).setRotation(rotation).setLinearDamping(1.1).setAngularDamping(1.8).setAdditionalSolverIterations(8).setCcdEnabled(true));
        body.userData = "ragdoll";
        const radius = i === 0 ? 0.115 : i === 1 ? 0.16 : i >= 7 ? 0.06 : 0.075;
        const shape = i === 2 ? rapier.ColliderDesc.ball(0.14) : rapier.ColliderDesc.capsule(Math.max(0.01, part.len / 2 - radius), radius);
        if ('sideways' in part) shape.setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 });
        world.createCollider(shape.setMass(part.mass).setFriction(1.3).setRestitution(0.08), body);
        const flying = accident.launchSpeed > 0;
        // Limbs fling outward in every direction while the core carries the impact.
        const limb = i >= 3;
        const outward = limb && flying ? new THREE.Vector3(Math.sign(part.p[0]) * (2.2 + random() * 1.4), i >= 7 ? 1.6 + random() * 1.2 : (random() - 0.5) * 1.5, (random() - 0.5) * 2.4).applyQuaternion(rotation) : new THREE.Vector3();
        body.setLinvel({ x: accident.direction[0] * accident.launchSpeed + outward.x, y: (flying ? 3 + random() * 0.6 : 0) + outward.y, z: accident.direction[1] * accident.launchSpeed + outward.z }, true);
        const spin = accident.gentle ? 0.3 : 1;
        body.setAngvel({ x: ((random() - 0.5) * (limb ? 9 : 5) + accident.direction[1] * 2) * spin, y: (random() - 0.5) * 1.2 * spin, z: ((random() - 0.5) * (limb ? 9 : 5) - accident.direction[0] * 2) * spin }, true);
        if (falling) {
          // The whole body turning over as it drops, each limb flopping its own way.
          const v = body.angvel();
          body.setAngvel({ x: v.x + tumbleAxis.x * tumble + (limb ? (random() - 0.5) * 4 : 0), y: v.y, z: v.z + tumbleAxis.z * tumble + (limb ? (random() - 0.5) * 4 : 0) }, true);
          body.setLinvel({ x: accident.direction[0] * 0.5 + (random() - 0.5) * 0.4, y: narrow ? -1.4 : -0.5, z: accident.direction[1] * 0.5 + (random() - 0.5) * 0.4 }, true);
        }
        if (limb) body.setAngularDamping(0.9);
        return body;
      });
      for (const [a, b, anchor] of LINKS) {
        const pa = PARTS[a]; const pb = PARTS[b]; const ba = bodies.current[a]; const bb = bodies.current[b];
        if (!pa || !pb || !ba || !bb) continue;
        const aa = { x: anchor[0] - pa.p[0], y: anchor[1] - pa.p[1], z: 0 };
        const ab = { x: anchor[0] - pb.p[0], y: anchor[1] - pb.p[1], z: 0 };
        // Anatomical hinges prevent knees/elbows bending sideways or backwards.
        // Hips and shoulders are ball sockets so limbs can splay any direction; knees, elbows and spine stay hinged.
        const socket = b === 3 || b === 5 || b === 7 || b === 9;
        let descriptor;
        if (socket) descriptor = rapier.JointData.spherical(aa, ab);
        else {
          descriptor = rapier.JointData.revolute(aa, ab, { x: 1, y: 0, z: 0 });
          descriptor.limitsEnabled = true;
          descriptor.limits = b === 1 ? [-0.25, 0.25] : b === 2 ? [-HEAD_BACK, HEAD_FWD] : b === 4 || b === 6 ? [0, 1.8] : [-1.9, 0];
        }
        const joint = world.createImpulseJoint(descriptor, ba, bb, true);
        joint.setContactsEnabled(false); joints.current.push(joint);
      }
      resting.current = [];
    }
    const now = subject.time();
    // (Never caught on a hatch's edges for long: after a moment they let go of it.)
    if (edges.current.length && now - accident.startedAt > 1.3) { for (const e of edges.current) { try { if (e.isValid()) world.removeRigidBody(e); } catch { /* gone */ } } edges.current = []; }
    const pelvis = bodies.current[0];
    if (!pelvis) return;
    const position = pelvis.translation();
    // Thrown about, no part goes into or under a vehicle: pushed back out of its footprint, moving no further in.
    const boxes = accident.phase === "down" ? subject.vehicles?.() ?? [] : [];
    if (boxes.length) bodies.current.forEach((body, i) => {
      const p = body.translation(), near = boxes.filter((b) => Math.abs(b.x - p.x) < b.hx + b.hz + 1 && Math.abs(b.z - p.z) < b.hx + b.hz + 1);
      if (!near.length || p.y > 2.6) return;
      const out = outOfBoxes(p.x, p.z, RADIUS[i] ?? 0.08, near);
      if (!out) return;
      body.setTranslation({ x: p.x + out[0], y: p.y, z: p.z + out[1] }, true);
      const n = Math.hypot(out[0], out[1]), nx = out[0] / n, nz = out[1] / n, v = body.linvel(), into = v.x * nx + v.z * nz;
      if (into < 0) body.setLinvel({ x: v.x - into * nx, y: v.y, z: v.z - into * nz }, true);
    });
    // Inside a room up in a building, the body stays inside its walls.
    const walls = accident.phase === "down" ? subject.walls?.() ?? [] : [];
    if (walls.length) bodies.current.forEach((body, i) => {
      const p = body.translation(), out = outOfBoxes(p.x, p.z, RADIUS[i] ?? 0.08, walls);
      if (!out) return;
      body.setTranslation({ x: p.x + out[0], y: p.y, z: p.z + out[1] }, true);
      const n = Math.hypot(out[0], out[1]), nx = out[0] / n, nz = out[1] / n, v = body.linvel(), into = v.x * nx + v.z * nz;
      if (into < 0) body.setLinvel({ x: v.x - into * nx, y: v.y, z: v.z - into * nz }, true);
    });
    // The hips are ball joints (Rapier's can't be limited), so each thigh is kept to what a hip can do, measured in
    // the torso's frame: forward up to a little past sitting, out to the side 0.8 rad, across 0.3, back 0.5 — a
    // thigh outside that is turned back in (an angular push toward the nearest allowed direction), so legs never fly
    // up over the body or splay apart (and whatever is worn on them stays sensible).
    const torsoBody = bodies.current[1];
    if (accident.phase === "down" && torsoBody) {
      const tq = torsoBody.rotation(), tQ = hipQ.set(tq.x, tq.y, tq.z, tq.w), inv = hipInv.copy(tQ).invert();
      for (const [i, side] of [[3, 1], [5, -1]] as const) {
        const body = bodies.current[i];
        if (!body) continue;
        const q = body.rotation();
        const v = hipV.set(0, -1, 0).applyQuaternion(hipQ2.set(q.x, q.y, q.z, q.w)).applyQuaternion(inv);
        // (As angles: out to the side from the down/forward plane, and round that plane from straight down.)
        const yz = Math.hypot(v.y, v.z), abd = Math.atan2(v.x * side, yz), flex = Math.atan2(v.z, -v.y);
        const a = Math.max(-0.3, Math.min(0.8, abd)), f = Math.max(-0.5, Math.min(2.2, flex));
        if (a === abd && f === flex) continue;
        const c = hipC.set(side * Math.sin(a), -Math.cos(f) * Math.cos(a), Math.sin(f) * Math.cos(a));
        const ang = v.angleTo(c);
        if (ang < 0.03) continue;
        const axis = hipA.crossVectors(v, c).normalize().applyQuaternion(tQ);
        const tw = torsoBody.angvel(), k = Math.min(14, 6 + ang * 10);
        body.setAngvel({ x: tw.x + axis.x * ang * k, y: tw.y + axis.y * ang * k, z: tw.z + axis.z * ang * k }, true);
      }
    }
    // The neck: Rapier's joints stretch under hard knocks (and the head doesn't touch the torso), so the head could
    // roll right round or sink into the chest. Each frame it is held on the neck — where the joint puts it, at most
    // HEAD_TURN from the torso's own turn (nodding forward a little more than back) — moving with the torso.
    const headBody = bodies.current[2];
    if (accident.phase === "down" && torsoBody && headBody) {
      const tq = torsoBody.rotation(), tQ = hipQ.set(tq.x, tq.y, tq.z, tq.w);
      const hq = headBody.rotation(), hQ = headQ.set(hq.x, hq.y, hq.z, hq.w);
      // (The head's turn in the torso's frame, kept to a nod about the torso's x, within the limits.)
      const rel = headRel.copy(tQ).invert().multiply(hQ);
      const nod = Math.max(-HEAD_BACK, Math.min(HEAD_FWD, 2 * Math.atan2(rel.x, rel.w)));
      const twist = Math.max(-HEAD_TURN, Math.min(HEAD_TURN, 2 * Math.atan2(rel.y, rel.w)));
      rel.setFromEuler(hipEuler.set(nod, twist, 0));
      const want = hQ.copy(tQ).multiply(rel);
      // Where the joint puts the head's middle: the neck on the torso, then up from it as the head is turned.
      const tp = torsoBody.translation();
      const neck = headP.set(0, 1.59 - 1.23, 0).applyQuaternion(tQ).add(hipV.set(tp.x, tp.y, tp.z));
      const at = hipC.set(0, 1.75 - 1.59, 0).applyQuaternion(want).add(neck);
      headBody.setTranslation({ x: at.x, y: at.y, z: at.z }, true);
      headBody.setRotation({ x: want.x, y: want.y, z: want.z, w: want.w }, true);
      const tv = torsoBody.linvel(), ta = torsoBody.angvel();
      headBody.setLinvel(tv, true); headBody.setAngvel(ta, true);
    }
    // Never lost under the world or inside a wall: a hard knock into a building can push the body out through the
    // floor (or leave it inside the building's solid), where nothing can push it back. Below the ground, or with the
    // pelvis inside something fixed, for a moment: the whole body is put back where the accident began (a little back
    // from what was hit), lying on the ground, still.
    if (accident.phase === "down") {
      const gy = ground(position.x, position.z);
      let inside = false;
      if (position.y > gy - 0.3) world.intersectionsWithShape(position, { x: 0, y: 0, z: 0, w: 1 }, new rapier.Ball(0.05), (c) => {
        const owner = c.parent();
        if (!owner || !owner.isFixed() || owner.userData === "ground" || owner.userData === "ragdoll") return true;
        inside = true; return false;
      });
      stuckFor.current = position.y < gy - 0.3 || inside ? stuckFor.current + Math.min(frameDt, 0.1) : 0;
      if (stuckFor.current > 0.25) {
        stuckFor.current = 0;
        const sx = startAt.current.x + accident.direction[0] * 0.5, sz = startAt.current.z + accident.direction[1] * 0.5;
        const sy = ground(sx, sz, startAt.current.y) + 0.3, dx = sx - position.x, dy = sy - position.y, dz = sz - position.z;
        for (const body of bodies.current) { const p = body.translation(); body.setTranslation({ x: p.x + dx, y: p.y + dy, z: p.z + dz }, true); body.setLinvel({ x: 0, y: 0, z: 0 }, true); body.setAngvel({ x: 0, y: 0, z: 0 }, true); }
        position.x = sx; position.y = sy; position.z = sz;
      }
    }
    if (accident.phase === "down") {
      subject.pos.set(position.x, ground(position.x, position.z), position.z);
      // Up only once the body has come to rest lying on the ground: while something (a car still pushing it) moves
      // it, or it lies on top of something (a car's hood or roof), it stays down. At rest up on something outdoors for
      // a while, it slides off the side (a car parked with someone on it doesn't hold them there for ever).
      let moving = 0;
      for (const body of bodies.current) { const v = body.linvel(); moving = Math.max(moving, Math.hypot(v.x, v.y, v.z)); }
      if (moving > 0.35) stillSince.current = null; else if (stillSince.current === null) stillSince.current = now;
      const lying = position.y - ground(position.x, position.z) < 0.4;
      const restFor = stillSince.current === null ? 0 : now - stillSince.current;
      const indoors = subject.floorY?.() !== null && subject.floorY?.() !== undefined;
      if (subject.canRise() && now - accident.startedAt >= KNOCKDOWN_SECONDS && restFor >= 0.7 && (lying || indoors)) {
        accident.phase = "rising"; accident.riseStartedAt = now;
      } else if (!lying && !indoors && restFor > 3.5 && now - nudgedAt.current > 2.5) {
        nudgedAt.current = now; stillSince.current = null;
        const side = (accident.seed & 1) ? 1 : -1, dx = -accident.direction[1] * side, dz = accident.direction[0] * side;
        for (const body of bodies.current) body.setLinvel({ x: dx * 1.8, y: 0.8, z: dz * 1.8 }, true);
      }
    }
    if (accident.phase === "rising" && resting.current.length === 0) {
      // Face the way the head lies, so he pushes up onto hands and knees toward it.
      const head = bodies.current[2]?.translation() ?? position;
      riseYaw.current = Math.atan2(head.x - position.x, head.z - position.z);
      // Getting up somewhere clear of vehicles (with room for the hands-and-knees pose).
      const clear = outOfBoxes(position.x, position.z, 0.55, subject.vehicles?.() ?? []) ?? [0, 0];
      standOrigin.current.set(position.x + clear[0], ground(position.x + clear[0], position.z + clear[1]), position.z + clear[1]);
      resting.current = bodies.current.map((body) => { body.sleep(); const p = body.translation(); const q = body.rotation(); return { p: new THREE.Vector3(p.x, p.y, p.z), q: new THREE.Quaternion(q.x, q.y, q.z, q.w) }; });
    }
    const progress = accident.phase === "rising" ? Math.min(1, (now - (accident.riseStartedAt ?? now)) / GET_UP_SECONDS) : 0;
    const facing = rotation.setFromAxisAngle(UP, riseYaw.current);
    const pose = getUpPose(progress);
    const world3 = (v: readonly number[]) => new THREE.Vector3(v[0], v[1], v[2]).applyQuaternion(facing).add(standOrigin.current);
    const toFours = Math.min(1, progress / FOURS_END); const blend = toFours * toFours * (3 - 2 * toFours);
    bodies.current.forEach((body, i) => {
      const mesh = meshes.current[i];
      if (!mesh) return;
      mesh.visible = true;
      const p = body.translation(); const q = body.rotation();
      mesh.position.set(p.x, p.y, p.z); mesh.quaternion.set(q.x, q.y, q.z, q.w);
      const rest = resting.current[i];
      if (!rest || accident.phase !== "rising") return;
      const seg = SEGMENTS[i];
      let center: THREE.Vector3; let orient: THREE.Quaternion;
      if (i === 0) { center = world3([(pose.hipL[0] + pose.hipR[0]) / 2, (pose.hipL[1] + pose.hipR[1]) / 2, (pose.hipL[2] + pose.hipR[2]) / 2]); orient = facing.clone(); }
      else if (i === 2) { center = world3(pose.head); orient = facing.clone(); }
      else {
        const hip = [(pose.hipL[0] + pose.hipR[0]) / 2, (pose.hipL[1] + pose.hipR[1]) / 2, (pose.hipL[2] + pose.hipR[2]) / 2];
        const a = i === 1 ? world3(hip) : world3(seg ? pose[seg[0]] : pose.neck); const b = i === 1 ? world3(pose.neck) : world3(seg ? pose[seg[1]] : pose.neck);
        center = a.clone().add(b).multiplyScalar(0.5);
        // Each part's +y runs toward its top joint: a limb's from its lower joint up to its upper one, the torso's from
        // the hips up to the neck (it used to be aimed hip-ward, standing the torso on its head while getting up — and
        // the clothes on it, a skirt's waist ending up at the neck). Turned from the way they face, so the front of
        // the clothes stays in front.
        const dir = i === 1 ? b.clone().sub(a) : a.clone().sub(b);
        orient = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()).multiply(facing);
      }
      mesh.position.lerpVectors(rest.p, center, blend);
      mesh.quaternion.copy(rest.q).slerp(orient, blend);
    });
    // Each part moved on its own from where it lay to the pose, so half way the joints came apart (thighs off the
    // hips, a skirt stretched between them). Getting up, every limb now hangs from its joint on the part before it —
    // the hips and shoulders on the torso, knees and elbows on the part above — turned as blended: one body.
    if (accident.phase === "rising" && resting.current.length) {
      const m = meshes.current, torso = m[1];
      const at = (from: THREE.Object3D, x: number, y: number, z: number) => chainV.set(x, y, z).applyQuaternion(from.quaternion).add(from.position);
      const hang = (part: THREE.Object3D | null | undefined, joint: THREE.Vector3, half: number) => { if (part) part.position.copy(joint).add(chainW.set(0, -half, 0).applyQuaternion(part.quaternion)); };
      if (torso) {
        for (const [th, sh, x] of [[3, 4, 0.09], [5, 6, -0.09]] as const) {
          const thigh = m[th], shin = m[sh];
          hang(thigh, at(torso, x, -0.28, 0).clone(), 0.23);
          if (thigh) hang(shin, at(thigh, 0, -0.23, 0).clone(), 0.23);
        }
        for (const [ar, fo, x] of [[7, 8, 0.2], [9, 10, -0.2]] as const) {
          const arm = m[ar], fore = m[fo];
          hang(arm, at(torso, x, 0.27, 0).clone(), 0.15);
          if (arm) hang(fore, at(arm, 0, -0.15, 0).clone(), 0.14);
        }
        const head = m[2];
        if (head) head.position.copy(at(torso, 0, 0.36, 0)).add(chainW.set(0, 0.16, 0).applyQuaternion(head.quaternion));
      }
    }
    if (progress >= 1) {
      subject.pos.copy(standOrigin.current).add(new THREE.Vector3(0, 0, STAND_FORWARD).applyQuaternion(facing));
      subject.stoodUp(accident, riseYaw.current);
    }
  });
  useEffect(() => {
    onMeshes?.(meshes.current.filter((m): m is THREE.Group => m !== null));
    return () => onMeshes?.([]);
  }, [onMeshes]);
  return <RagdollMeshes mat={mat} groupRef={(i, el) => { meshes.current[i] = el; }} />;
}

/** The ragdoll's part meshes, each group placed at its part's world transform (hidden until shown). */
export function RagdollMeshes({ mat, groupRef }: { mat: THREE.Material; groupRef: (index: number, group: THREE.Group | null) => void }) {
  useStickReady();
  const held = useMemo<(THREE.Group | null)[]>(() => [], []);
  return <>{PARTS.map((part, i) => <group key={i} ref={(el) => { const old = held[i]; if (old && old !== el) BODY_ROOTS.delete(old); held[i] = el; if (el) BODY_ROOTS.add(el); groupRef(i, el); }} visible={false}>
    {/* (The thighs' rounded tops start at the hip joint, as on the body — their parts sit wider apart than the body's
        legs, so a dome reaching higher stuck out at the waist's sides, past a skirt's top.) */}
    <mesh visible={i !== 0} material={mat} castShadow receiveShadow position-y={i === 3 || i === 5 ? -0.05 : 0} rotation-z={'sideways' in part ? Math.PI / 2 : 0} scale={i === 1 ? [TORSO_SHAPE.sx, 1, TORSO_SHAPE.sz] : [1, 1, 1]}
      geometry={stick(i === 2 ? "head" : i === 0 ? "rPelvis" : i === 1 ? "rTorso" : i >= 7 ? (i % 2 ? "rArm" : "rFore") : "rLeg")} />
  </group>)}</>;
}

export const RAGDOLL_PART_COUNT = PARTS.length;
