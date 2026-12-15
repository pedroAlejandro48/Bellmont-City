// The gym's workout while playing (see gym.ts): the player put straight onto each machine in turn — the bench, the
// dumbbells, the pull-up bar, the treadmill — 3 s each, the view held on them, then back in front of the desk (a
// free spot by it) with the session's reward. Up to three work out together, each on their own slot's machines.
// Also draws what moves with whoever's working out here, this player or others in the room: the barbells (in their
// racks, or in the hands on the benches), the rack's dumbbells (a pair taken off by each one curling, held in their
// hands), the treadmills' belts running; the mirror on the wall without windows (a real reflection whenever the gym's inside is drawn);
// and the treadmills' decks as floor you can step up onto.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { serverNow } from "@/lib/serverTime";
import { RENDER_DELAY_MS } from "@/multiplayer/pose";
import { handWorld } from "./arms";
import { BODY_PARTS, type BodyRig } from "./CharacterBody";
import { SIDEWALK_H, timeInfo, type City } from "./config";
import { BELT_Y, BENCH, CURL_OUT, CURL_SPOTS, RACK_BELLS, SLOT_PAIR, bellScale, WORKOUT_MS, deckHeight, fixtureAt, freeSlot, freeSpotNear, stageAt, stations, type Stage, type Station } from "./gym";
import { gainSkill, gainXp } from "./life";
import { quality } from "./quality";
import { INTERIOR_REACH } from "./Restaurants";
import { toLocal, toWorld, worldYaw } from "./restaurantRoom";
import { toast, type GameState } from "./state";
import { venueLayout, type Fixture } from "./venueRoom";
import { ModelPart } from "./Model";
import { useModelParts } from "./models";

/** Starts a workout here now, in a free slot (the panel closes). False if all three are taken. */
export function startWorkout(state: GameState, key: string) {
  const slot = freeSlot(state.gymPeers.filter((p) => p.key === key), serverNow());
  if (slot === null) return false;
  state.workout = { key, start: serverNow(), slot, tie: Math.random() };
  state.shop = null;
  return true;
}
/** Whether a workout can start in this gym now: fewer than three on the first exercise. */
export function gymFree(state: GameState, key: string) {
  return freeSlot(state.gymPeers.filter((p) => p.key === key), serverNow()) !== null;
}

type Doer = { stage: Stage; t: number; slot: number; fore: [THREE.Object3D | null, THREE.Object3D | null] };

export function Gym({ state, city }: { state: GameState; city: City }) {
  const b = useMemo(() => city.buildings.find((x) => x.venue === "gym"), [city]);
  const layout = useMemo(() => (b ? venueLayout(b) : null), [b]);
  const st = useMemo(() => (layout ? stations(layout) : null), [layout]);
  const fixtures = useMemo(() => ({
    rack: layout?.fixtures.find((f) => f.type === "dumbbells") ?? null,
    mirror: layout?.fixtures.find((f) => f.type === "mirror" && f.tag === "gym") ?? null,
    mills: layout?.fixtures.filter((f) => f.type === "treadmill") ?? [],
  }), [layout]);
  const bars = useRef<(THREE.Group | null)[]>([]), bells = useRef<(THREE.Group | null)[]>([]), rackBells = useRef<(THREE.Group | null)[]>([]);
  const slats = useRef<(THREE.Group | null)[]>([]), all = useRef<THREE.Group>(null);
  const belt = useRef([0, 0, 0]), own = useRef(false), stepping = useRef(false);
  const stageRef = useRef<{ stage: Stage; t: number; index: number; slot: number } | null>(null);
  const [mirrorOn, setMirrorOn] = useState(false);
  const v = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), x: new THREE.Vector3(1, 0, 0) }), []);

  useEffect(() => () => { state.gymGround = null; state.gymBodies = []; }, [state]);

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1);
    if (!layout || !st) return;
    const f = layout.frame, key = layout.key, now = serverNow();
    const near = Math.hypot(state.pos.x - f.ox, state.pos.z - f.oz) < 45;
    const isIn = state.interior?.key === key && state.interior.phase === "inside";
    // The mirror is there whenever the gym's inside is drawn (also seen through its windows from the street).
    const drawn = isIn || Math.hypot(state.pos.x - f.ox, state.pos.z - f.oz) < INTERIOR_REACH * quality().detail;
    if (drawn !== mirrorOn) setMirrorOn(drawn);

    // ---- the treadmills' decks are floor (a step up onto them, and down) ----
    state.gymGround = near ? (x: number, z: number) => {
      const [rx, rz] = toLocal(f, x, z);
      let h = 0;
      for (const m of fixtures.mills) {
        const c = Math.cos(m.rot), s = Math.sin(m.rot), dx = rx - m.x, dz = rz - m.z;
        h = Math.max(h, deckHeight(dx * c - dz * s, dx * s + dz * c));
      }
      return h > 0 ? SIDEWALK_H + h : null;
    } : null;

    // Walking up onto a deck (or down off it): over its edge's slope the legs take one step — the leading one up
    // first, then the other after it.
    const hh = isIn && !state.workout && state.gymGround ? (state.gymGround(state.pos.x, state.pos.z) ?? SIDEWALK_H) - SIDEWALK_H : 0;
    const moving = state.bodyVel ? Math.hypot(state.bodyVel.x, state.bodyVel.z) > 0.2 : false;
    if (hh > 0.002 && hh < BELT_Y - 0.002 && moving) {
      const u = hh / BELT_Y, a = Math.min(1, u * 2), c = Math.max(0, u * 2 - 1);
      state.stairFeet = { hipL: -0.8 * Math.sin(Math.PI * a), kneeL: 1.25 * Math.sin(Math.PI * a), rollL: 0, hipR: -0.8 * Math.sin(Math.PI * c), kneeR: 1.25 * Math.sin(Math.PI * c), rollR: 0, drop: 0 };
      stepping.current = true;
    } else if (stepping.current) { state.stairFeet = null; stepping.current = false; }

    // ---- this player's workout ----
    const w = state.workout?.key === key ? state.workout : null;
    const others = state.gymPeers.filter((p) => p.key === key);
    if (w && now - w.start < 3000) {
      // Two who started at the same moment in the same slot: the later one (or the lower draw) takes another.
      const clash = others.find((o) => o.slot === w.slot && Math.abs(now - o.start) < 3000 + 1 && (o.start < w.start || (o.start === w.start && o.tie < w.tie)));
      if (clash) {
        const slot = freeSlot(others, now);
        if (slot === null) { state.workout = null; release(); toast(state, "The gym's full", "warn", "Wait until someone moves on from the bench."); return; }
        w.slot = slot;
      }
    }
    const stage = w ? stageAt(now - w.start) : null;
    if (w && (state.health <= 0 || state.accident)) { state.workout = null; release(); }
    else if (w && stage) {
      const s = st[stage.stage][w.slot]!, [x, z] = toWorld(f, s.x, s.z), yaw = worldYaw(f, s.yaw);
      state.foodScript = { x, z, yaw, walk: 0, sit: 0, shuffle: 0, lean: 0, left: null, right: null }; own.current = true;
      state.stick = null; state.jumpQueued = false; state.keys.clear();
      // The view held on the machine (snapped: it changes with the machine, in a blink).
      const cam = view(stage.stage, s), [cx, cz] = toWorld(f, cam.pos[0], cam.pos[2]), [ax, az] = toWorld(f, cam.at[0], cam.at[2]);
      state.camLock = { pos: [cx, SIDEWALK_H + cam.pos[1], cz], at: [ax, SIDEWALK_H + cam.at[1], az], snap: true, by: "gym" };
    } else if (w && now - w.start >= WORKOUT_MS) finish();
    else if (own.current) release();

    // ---- everyone working out here: solid where they are, and their gear ----
    const bodies: GameState["gymBodies"] = [];
    for (const p of others) {
      const at = stageAt(now - p.start);
      if (at) { const s = st[at.stage][p.slot]; if (s) { const [x, z] = toWorld(f, s.x, s.z); bodies.push({ x, z, r: 0.32 }); } }
    }
    state.gymBodies = bodies;
    stageRef.current = stage && state.workout ? { ...stage, slot: state.workout.slot } : null;
  }, -0.64);

  // The gear, after the bodies are posed this frame (Player runs at 0): held things stay right in the hands.
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1);
    if (!layout || !st) return;
    const f = layout.frame, key = layout.key, now = serverNow();
    const near = Math.hypot(state.pos.x - f.ox, state.pos.z - f.oz) < 45;
    const doers: Doer[] = [];
    const mine = state.avatar.body, fi = (p: string) => BODY_PARTS.indexOf(p as (typeof BODY_PARTS)[number]);
    const me = stageRef.current;
    if (me && state.workout) doers.push({ ...me, fore: [mine[fi("foreL")] ?? null, mine[fi("foreR")] ?? null] });
    for (const p of state.gymPeers) {
      if (p.key !== key) continue;
      // (Their body is drawn a little in the past: the gear follows the same moment.)
      const shown = stageAt(now - p.start - RENDER_DELAY_MS), rig = state.remoteRigs.get(p.id) as BodyRig | undefined;
      if (shown && rig) doers.push({ ...shown, slot: p.slot, fore: [rig.foreL.current, rig.foreR.current] });
    }
    for (const d of doers) d.fore.forEach((o) => o?.updateWorldMatrix(true, false));
    if (all.current) all.current.visible = near;
    if (!near) return;
    // The barbells: in the hands of whoever's on that bench, else in its rack.
    st.bench.forEach((bs, k) => {
      const g = bars.current[k];
      if (!g) return;
      const d = doers.find((x) => x.stage === "bench" && x.slot === k);
      if (d && d.fore[0] && d.fore[1]) {
        handWorld(d.fore[0], v.a); handWorld(d.fore[1], v.b);
        g.position.addVectors(v.a, v.b).multiplyScalar(0.5);
        g.quaternion.setFromUnitVectors(v.x, v.a.sub(v.b).normalize());
      } else {
        const [rx, rz] = fixtureAt(bs.fixture, 0, BENCH.rackZ), [x, z] = toWorld(f, rx, rz);
        g.position.set(x, SIDEWALK_H + BENCH.rackY + 0.035, z); g.rotation.set(0, worldYaw(f, bs.fixture.rot), 0);
      }
    });
    // Dumbbells: the pair each one curling took off the rack is in their hands (the rack's spots left empty).
    const taken = new Set<number>();
    let n = 0;
    for (const d of doers) {
      if (d.stage !== "curls") continue;
      const pair = SLOT_PAIR[d.slot] ?? 2, r = RACK_BELLS.find((x) => x.pair === pair)?.r ?? 0.052;
      taken.add(pair);
      for (const fore of d.fore) {
        const m = bells.current[n];
        if (!m || !fore) continue;
        m.visible = true; handWorld(fore, m.position); fore.getWorldQuaternion(m.quaternion); m.scale.set(...bellScale(r)); n++;
      }
    }
    for (let i = n; i < bells.current.length; i++) { const m = bells.current[i]; if (m) m.visible = false; }
    RACK_BELLS.forEach((rb, i) => { const g = rackBells.current[i]; if (g) g.visible = !taken.has(rb.pair); });
    // The treadmills' belts run while someone's on them.
    fixtures.mills.forEach((_, k) => {
      if (doers.some((d) => d.stage === "treadmill" && d.slot === k)) belt.current[k] = (belt.current[k]! + dt * 3.4) % SLAT_GAP;
      slats.current[k]?.children.forEach((c, i) => { c.position.z = DECK_Z0 + ((i * SLAT_GAP + belt.current[k]!) % BELT_L); });
    });
  }, 0.5);

  /** Lets go of the player (and the view) without finishing. */
  function release() {
    if (own.current) { state.foodScript = null; own.current = false; }
    if (state.camLock?.by === "gym") { state.camLock = null; state.camSnapBack = true; }
  }
  /** The workout's over: back in front of the desk (somewhere nobody's standing), the reward and the toast. */
  function finish() {
    if (!layout) return;
    const f = layout.frame, sv = layout.service;
    const people = [...state.others, ...state.staffBodies, ...state.gymBodies].map((p) => { const [x, z] = toLocal(f, p.x, p.z); return { x, z, r: p.r }; });
    const [lx, lz] = freeSpotNear(sv.x, sv.z, people, layout.solids, layout.bounds), [x, z] = toWorld(f, lx, lz);
    release();
    state.workout = null;
    state.pos.set(x, SIDEWALK_H, z); state.rotY = worldYaw(f, sv.yaw);
    // (The view straight back behind the player.)
    state.camOrbit = 0; state.camYaw = state.rotY + Math.PI; state.camPitch = 0.22;
    const life = state.life;
    life.workoutDay = timeInfo(state.elapsed).day; gainSkill(life, "fitness", 60);
    const up = gainXp(life, 20); if (up) toast(state, `Level ${up}!`, "level");
    // (A workout costs 20% energy, 8% hunger and 12% thirst.)
    state.hunger = Math.max(0, state.hunger - 8); state.thirst = Math.max(0, state.thirst - 12); state.energy = Math.max(0, state.energy - 20);
    toast(state, "Great workout!", "info", "+60 fitness · +20 XP.");
  }

  if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1" && layout) (window as unknown as { __gym?: unknown }).__gym = { key: layout.key, service: toWorld(layout.frame, layout.service.x, layout.service.z), w: (x: number, z: number) => toWorld(layout.frame, x, z), ws: layout.windowSide };
  if (!layout || !st) return null;
  const f = layout.frame;
  const place = (fx: Fixture) => { const [x, z] = toWorld(f, fx.x, fx.z); return { position: [x, SIDEWALK_H, z] as [number, number, number], rotation: [0, worldYaw(f, fx.rot), 0] as [number, number, number] }; };
  return <group ref={all}>
    {st.bench.map((_, k) => <group key={k} ref={(g) => { bars.current[k] = g; }}><Barbell /></group>)}
    {Array.from({ length: 6 }, (_, i) => <group key={i} ref={(g) => { bells.current[i] = g; }} visible={false}><Dumbbell /></group>)}
    {fixtures.rack && <group {...place(fixtures.rack)}>
      {/* The rack's dumbbells, lying across the shelves (handles front to back). */}
      {RACK_BELLS.map((rb, i) => <group key={i} ref={(g) => { rackBells.current[i] = g; }} position={[rb.x, rb.y + rb.r, 0]} rotation-y={Math.PI / 2} scale={bellScale(rb.r)}><Dumbbell /></group>)}
    </group>}
    {fixtures.mills.map((m, k) => <group key={k} {...place(m)}>
      <group ref={(g) => { slats.current[k] = g; }}>{Array.from({ length: SLATS }, (_, i) => <mesh key={i} position={[0, BELT_Y + 0.003, 0]} rotation-x={-Math.PI / 2} material={gearMats().slat}><planeGeometry args={[0.6, 0.03]} /></mesh>)}</group>
    </group>)}
    {fixtures.mirror && mirrorOn && <GymMirror at={place(fixtures.mirror)} w={fixtures.mirror.w} />}
  </group>;
}

/** The mirror's reflection (it draws the scene again — only on frames it's actually on screen; smaller on Low). */
function GymMirror({ at, w }: { at: { position: [number, number, number]; rotation: [number, number, number] }; w: number }) {
  const reflector = useMemo(() => {
    const lo = quality().detail < 1, h = 2;
    return new Reflector(new THREE.PlaneGeometry(w, h), { textureWidth: lo ? 512 : 1024, textureHeight: Math.round((lo ? 512 : 1024) * h / w), color: 0xd8dfe3, clipBias: 0.003 });
  }, [w]);
  useEffect(() => () => { reflector.getRenderTarget().dispose(); reflector.dispose(); }, [reflector]);
  return <group position={at.position} rotation={at.rotation}><primitive object={reflector} position={[0, 1.4, 0.045]} /></group>;
}

/** The treadmill's belt marks: where the deck starts (its frame), its running length, and how many. */
const DECK_Z0 = -0.56, BELT_L = 1.42, SLATS = 7, SLAT_GAP = BELT_L / SLATS;

/** Where the camera's held for each machine (room frame, height above the floor), looking at the body. */
function view(stage: Stage, s: Station) {
  const fx = s.fixture;
  const local = (lx: number, lz: number) => fixtureAt(fx, lx, lz);
  // (From whichever side of the machine faces the middle of the room.)
  const side = (lx: number, lz: number) => { const [ax, az] = local(lx, lz), [bx, bz] = local(-lx, lz); return Math.hypot(ax, az + 6) < Math.hypot(bx, bz + 6) ? 1 : -1; };
  const at = (lx: number, ly: number, lz: number, tx: number, ty: number, tz: number) => {
    const [px, pz] = local(lx, lz), [qx, qz] = local(tx, tz);
    return { pos: [px, ly, pz] as [number, number, number], at: [qx, ty, qz] as [number, number, number] };
  };
  if (stage === "bench") { const k = side(1.1, 0.4); return at(k * 1.1, 1.9, 1.2, 0, 0.6, -0.1); }
  if (stage === "curls") {
    // From behind, toward the mirror past the rack: the body and its reflection both in the view.
    // (Off to the room's side of the spot, so the body doesn't hide its own reflection.)
    const x = CURL_SPOTS[s.slot] ?? 0, k = side(1, CURL_OUT);
    return at(x + k * 1.3, 1.85, CURL_OUT + 2.2, x - k * 0.35, 1.15, -0.2);
  }
  if (stage === "pullup") { const k = side(1.6, 2.6); return at(k * 1.6, 1.7, 2.6, 0, 1.55, 0); }
  const k = side(1.4, -2.9);
  return at(k * 1.4, 1.7, -2.9, 0, 1.15, 0.2);
}

let mats: { steel: THREE.Material; plate: THREE.Material; grip: THREE.Material; slat: THREE.Material } | null = null;
function gearMats() {
  return mats ??= {
    steel: new THREE.MeshStandardMaterial({ color: "#c9ccd2", metalness: 0.85, roughness: 0.28 }),
    plate: new THREE.MeshStandardMaterial({ color: "#1d1e22", roughness: 0.55, metalness: 0.2 }),
    grip: new THREE.MeshStandardMaterial({ color: "#3a3c42", roughness: 0.8 }),
    slat: new THREE.MeshStandardMaterial({ color: "#2a2b30", roughness: 0.9 }),
  };
}

/** An Olympic bar with one plate each side (its axis along x, centred). */
function Barbell() {
  const m = gearMats();
  if (useModelParts("gearkit", "barbell")) return <ModelPart file="gearkit" node="barbell" mats={{ steel: m.steel, plate: m.plate }} />;
  return <group>
    <mesh rotation-z={Math.PI / 2} material={m.steel} castShadow><cylinderGeometry args={[0.014, 0.014, 1.3, 10]} /></mesh>
    {[-1, 1].map((s) => <group key={s}>
      <mesh position={[s * 0.81, 0, 0]} rotation-z={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.025, 0.025, 0.36, 12]} /></mesh>
      <mesh position={[s * 0.66, 0, 0]} rotation-z={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.04, 0.04, 0.03, 14]} /></mesh>
      <mesh position={[s * 0.71, 0, 0]} rotation-z={Math.PI / 2} material={m.plate} castShadow><cylinderGeometry args={[0.215, 0.215, 0.05, 28]} /></mesh>
      <mesh position={[s * 0.745, 0, 0]} rotation-z={Math.PI / 2} material={m.steel}><cylinderGeometry args={[0.035, 0.035, 0.02, 12]} /></mesh>
    </group>)}
  </group>;
}
/** A dumbbell as held: the handle across the hand (its forearm's x), a plate either side (radius 0.052 at scale 1). */
function Dumbbell() {
  const m = gearMats();
  if (useModelParts("gearkit", "dumbbell")) return <ModelPart file="gearkit" node="dumbbell" mats={{ steel: m.steel, plate: m.plate, grip: m.grip }} />;
  return <group>
    <mesh rotation-z={Math.PI / 2} material={m.grip}><cylinderGeometry args={[0.016, 0.016, 0.13, 10]} /></mesh>
    {[-1, 1].map((s) => <mesh key={s} position={[s * 0.1, 0, 0]} rotation-z={Math.PI / 2} material={m.plate} castShadow><cylinderGeometry args={[0.052, 0.052, 0.07, 14]} /></mesh>)}
  </group>;
}
