// The Go Karts Club's moving parts: the race run (kartRuntime.stepKartRace), the NPC karts and their helmeted
// drivers, the club's karts parked in the parking (gone while a race is on), the starter up on the platform with
// the gun, the cabins' panels opening at their windows, and your own kart kept in the parking.
import { LocalWarp } from "./RaceWarp";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { GameState } from "./state";
import { KART_PRICES, CABINS, CABIN_WALL, CLUB_KARTS, KART_CLUB, PLATFORM, fromClub, parkingBay, pointAt } from "./karting";
import { timeInfo } from "./config";
import { shiftAt } from "./staffShift";
import { DESK_DELAY, kartGreeting } from "./deskGreet";
import { walkPose } from "./vehicles/motoRider";
import { standing } from "./vehicles/bikeMount";
import { kartPlace, type RaceKart } from "./kartRace";
import { atCabin, carYaw, joinInvite, stepKartRace, trackWorld } from "./kartRuntime";
import { setRaceBooker } from "@/lib/raceInvite";
import { kartClubOpen } from "./kartState";
import { buildCar, carSpec, type BuiltCar } from "./vehicles/carModel";
import { kartModel } from "./vehicles/kartBuild";
import { kartSeated } from "./vehicles/kart";
import { poseRig } from "./vehicles/rigIK";
import { CharacterBody, useBodyRig } from "./CharacterBody";
import { NpcOutfit } from "./Outfit";
import { bodyColor } from "@/platform/account";

/** A kart's model, built once per look and kept (parked karts, NPC karts). */
const built = new Map<string, BuiltCar[]>();
function takeKart(model: string) { const list = built.get(model) ?? []; return list.pop() ?? buildCar(carSpec(model)); }
function giveKart(model: string, b: BuiltCar) { const list = built.get(model) ?? []; list.push(b); built.set(model, list); }

export function KartRace({ state }: { state: GameState }) {
  const shownPanel = useRef<string | null>(null);
  const [racers, setRacers] = useState<string>("");
  // Join on a race invitation in a chat books it here when it's this room's race (lib/raceInvite.ts).
  useEffect(() => {
    setRaceBooker({ room: () => state.roomCode, book: (inv) => joinInvite(state, inv), price: () => (state.life.kart.member >= timeInfo(state.elapsed).day ? 0 : KART_PRICES.race) });
    return () => setRaceBooker(null);
  }, [state]);
  useFrame((_, raw) => {
    // (In steps of at most 1/20 s, so on a slow device the race keeps real time instead of slowing down.)
    const total = Math.min(raw, 0.25), steps = Math.max(1, Math.ceil(total / 0.05));
    for (let i = 0; i < steps; i++) stepKartRace(state, total / steps);
    // The cabins: stepping up to a window, its worker says hello (a speech bubble over them) and the panel comes up
    // DESK_DELAY s later, once, until you step away.
    const at = atCabin(state), now = performance.now() / 1000;
    if (at && shownPanel.current !== at && state.inAuto === null && kartClubOpen(state)) {
      shownPanel.current = at;
      const c = CABINS[at], [x, z] = fromClub(c.staff.u, c.staff.v);
      state.deskGreet = { key: `kart:${at}`, venue: "dealer", lines: kartGreeting(at, timeInfo(state.elapsed).hours), at: now, x, y: KART_CLUB.base + 2.28, z, opened: false };
    }
    const g = state.deskGreet;
    if (g?.key.startsWith("kart:") && !g.opened && now - g.at >= DESK_DELAY) { g.opened = true; if (at && g.key === `kart:${at}`) state.kartPanel = at; }
    if (!at) { shownPanel.current = null; if (state.kartPanel) state.kartPanel = null; if (g?.key.startsWith("kart:")) state.deskGreet = null; }
    // Your kart is kept in the parking (a save whose kart went missing gets it back in its bay).
    const own = state.life.kart.own;
    if (own && !state.life.cars.some((c) => c.model.startsWith("kart") && !c.race && !c.from)) {
      const b = parkingBay(own.bay), [x, z] = fromClub(b.u, b.v);
      state.life.cars.push({ model: kartModel(own.color, own.num), x, y: KART_CLUB.base, z, yaw: Math.PI, locked: false, park: true });
    }
    const keys = state.kartRace ? state.kartRace.karts.filter((k) => k.npc).map((k) => `${k.key}|${k.color}|${k.num}`).join(",") : "";
    if (keys !== racers) setRacers(keys);
  }, -0.972);
  const race = state.kartRace;
  return <><LocalWarp state={state} />
    <ParkedKarts state={state} />
    {racers.split(",").filter(Boolean).map((k) => { const [key, c, n] = k.split("|"); return <NpcKart key={k} state={state} id={key!} model={kartModel(Number(c), Number(n))} />; })}
    <Starter state={state} />
    {race ? null : null}
  </>;
}

/** The club's karts in their bays: drawn and solid (state.carBoxes) unless a race is on. */
function ParkedKarts({ state }: { state: GameState }) {
  const g = useRef<THREE.Group>(null);
  const karts = useMemo(() => CLUB_KARTS.map((c) => ({ ...c, b: takeKart(kartModel(c.color, c.number)) })), []);
  useEffect(() => () => { for (const k of karts) giveKart(kartModel(k.color, k.number), k.b); }, [karts]);
  useFrame(() => {
    const racing = !!state.kartRace && state.kartRace.phase !== "done";
    if (g.current) g.current.visible = !racing;
    if (racing) return;
    for (const k of karts) { const p = parkingBay(k.bay), [x, z] = fromClub(p.u, p.v); state.carBoxes.push({ x, z, hx: 0.71, hz: 1.0, yaw: Math.PI }); }
  }, -0.97);
  return <group ref={g}>
    {karts.map((k) => { const p = parkingBay(k.bay), [x, z] = fromClub(p.u, p.v); return <group key={k.bay} position={[x, KART_CLUB.base, z]} rotation={[0, Math.PI - Math.PI / 2, 0]}><primitive object={k.b.group} /></group>; })}
  </group>;
}

/** An NPC's kart in the race, with its driver (helmet in the kart's colour, posed in the seat with the wheel). */
const NpcKart = memo(function NpcKart({ state, id, model }: { state: GameState; id: string; model: string }) {
  const outer = useRef<THREE.Group>(null), holder = useRef<THREE.Group>(null);
  const b = useMemo(() => takeKart(model), [model]);
  useEffect(() => () => giveKart(model, b), [model, b]);
  const rig = useBodyRig();
  const n = Number(id.replace("npc", "")) || 0;
  const person = useMemo(() => ({ color: bodyColor(n % 3 === 1 ? "female" : "male"), id: 30000 + n }), [n]);
  const look = useRef({ spin: 0, steer: 0, yaw: NaN });
  useFrame((_, raw) => {
    const run = state.kartRace, k = run?.karts.find((x) => x.key === id), o = outer.current;
    if (!o) return;
    o.visible = !!k && !k.out && run!.phase !== "done";
    if (!k || !o.visible) return;
    const pl = kartPlace(k), w = trackWorld(pl.u, pl.v, pl.h), p = pointAt(k.s);
    // (Facing along the track, turned by how fast it moves across it.)
    const yaw = carYaw(p.tu, p.tv) - Math.atan2(k.vl, Math.max(2, k.v)) * 0.8 + k.kick * 0.3;
    const L = look.current, dt = Math.min(raw, 0.05);
    const rate = Number.isNaN(L.yaw) || dt <= 0 ? 0 : Math.atan2(Math.sin(yaw - L.yaw), Math.cos(yaw - L.yaw)) / dt;
    L.yaw = yaw; L.spin += (k.v * dt) / 0.14;
    L.steer += (Math.max(-0.5, Math.min(0.5, (rate * 1.1) / Math.max(3, k.v))) - L.steer) * Math.min(1, dt * 8);
    o.position.copy(w); o.rotation.y = yaw;
    for (const wh of b.wheels) { wh.spin.rotation.z = -L.spin; wh.steer.rotation.y = wh.front ? L.steer : 0; }
    b.wheelTurn.rotation.x = -L.steer * 2.2;
    const h = holder.current;
    if (h) { h.updateWorldMatrix(true, false); poseRig(rig, h.matrixWorld, kartSeated(L.steer * 2.2)); }
  }, 0.5);
  return <group ref={outer} visible={false}><group rotation={[0, -Math.PI / 2, 0]}>
    <primitive object={b.group} />
    <group ref={holder}>
      <CharacterBody rig={rig} color={person.color} />
      <NpcOutfit rig={rig} color={person.color} id={person.id} helmet={kartLookColor(model)} />
    </group>
  </group></group>;
});
const kartLookColor = (model: string) => Number(model.split(":")[1] ?? 0);

/** The starter up on the platform by the start line: there from the grid until the race is over, the gun up for
 * the countdown and fired at GO. */
function Starter({ state }: { state: GameState }) {
  const g = useRef<THREE.Group>(null), holder = useRef<THREE.Group>(null);
  const rig = useBodyRig();
  const flash = useRef<THREE.Mesh>(null);
  const [x, z] = fromClub(PLATFORM.u, PLATFORM.v);
  // (Facing the track.)
  const yaw = carYaw(0, -1);
  useFrame(() => {
    const run = state.kartRace, on = !!run && run.phase !== "done";
    if (g.current) g.current.visible = on;
    if (!on || !holder.current) return;
    const c = run!.t - 5, up = Math.max(0, Math.min(1, c / 0.6)) * (run!.t < 5 + 3.6 + 1.2 ? 1 : Math.max(0, 1 - (run!.t - 9.8) / 0.8));
    holder.current.updateWorldMatrix(true, false);
    poseRig(rig, holder.current.matrixWorld, {
      hip: new THREE.Vector3(0, 0.95, 0), ank: [new THREE.Vector3(0.03, 0.07, -0.1), new THREE.Vector3(0.03, 0.07, 0.1)],
      hand: [null, new THREE.Vector3(0.05 + 0.15 * up, 1.0 + 0.95 * up, 0.25 + 0.05 * up)],
    });
    if (flash.current) flash.current.visible = run!.t > 8.6 && run!.t < 8.85;
  }, 0.5);
  return <group ref={g} visible={false} position={[x, KART_CLUB.base + PLATFORM.h, z]} rotation={[0, yaw, 0]}>
    <group rotation={[0, -Math.PI / 2, 0]}>
      <group ref={holder}>
        <CharacterBody rig={rig} color={bodyColor("male")} />
        <NpcOutfit rig={rig} color={bodyColor("male")} id={4242} />
      </group>
      {/* The gun's muzzle flash at GO, over the raised hand. */}
      <mesh ref={flash} position={[0.24, 2.05, 0.3]} visible={false}><sphereGeometry args={[0.09, 10, 8]} /><meshBasicMaterial color="#ffd27a" toneMapped={false} /></mesh>
    </group>
  </group>;
}
export type { RaceKart };

// ─── People at the club ──────────────────────────────────────────────────────────────────────────────────────────
type P2 = [number, number];
const ENTRANCE_OUT: P2 = [0, 47], ENTRANCE_IN: P2 = [0, 38.5];
/** Visitors' walk round the club's open ground (club frame), clear of the track, the cabins and the parking. */
const LOOP: P2[] = [[2.5, 39.2], [2.5, 27.6], [-36, 27.6], [-36, 31.6], [-10, 31.6], [-10, 39.2]];
const segLen = (pts: P2[]) => pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]));
/** Where along a path `d` metres in: the segment it's on and how far along it. */
function along(pts: P2[], d: number) {
  const ls = segLen(pts);
  for (let i = 0; i < ls.length; i++) { if (d <= ls[i]! || i === ls.length - 1) return { a: pts[i]!, b: pts[i + 1]!, d: Math.min(d, ls[i]!) }; d -= ls[i]!; }
  return { a: pts[0]!, b: pts[1]!, d: 0 };
}
const V3 = (p: P2) => new THREE.Vector3(p[0], 0, p[1]);
const WALK = 1.25;
const gameMinute = () => 2400 / 24 / 60;

/** A cabin's back door: a leaf hinged on its south jamb, swinging in while its worker is within a couple of steps of
 * it (going in or out), shut otherwise. */
function CabinDoor({ kind, at }: { kind: keyof typeof CABINS; at: { u: number; v: number } }) {
  const c = CABINS[kind], leaf = useRef<THREE.Group>(null), open = useRef(0);
  useFrame((_, dt) => {
    const want = Math.hypot(at.u - c.door.u, at.v - c.door.v) < 1.7 ? 1 : 0;
    open.current += (want - open.current) * Math.min(1, dt * 4);
    if (leaf.current) leaf.current.rotation.y = -open.current * 1.45;
  });
  return <group position={[c.door.u - CABIN_WALL / 2, 0, c.door.v - 0.475]}>
    <group ref={leaf}>
      <mesh position={[0, 1.05, 0.475]} castShadow><boxGeometry args={[0.05, 2.08, 0.93]} /><meshStandardMaterial color="#5b4636" roughness={0.7} /></mesh>
      <mesh position={[0.05, 1.02, 0.82]}><boxGeometry args={[0.05, 0.04, 0.14]} /><meshStandardMaterial color="#c9c9c9" metalness={0.8} roughness={0.3} /></mesh>
    </group>
  </group>;
}

/** Someone at the club: posed in the club's frame each frame by `pose` (null: not there). */
function ClubPerson({ state, id, color, pose }: { state: GameState; id: number; color: string; pose: (s: GameState) => import("./vehicles/rigIK").Pose | null }) {
  const holder = useRef<THREE.Group>(null), rig = useBodyRig();
  useFrame(() => {
    const h = holder.current; if (!h) return;
    const p = pose(state);
    h.visible = !!p;
    if (!p) return;
    h.updateWorldMatrix(true, false);
    poseRig(rig, h.matrixWorld, p);
  }, 0.5);
  return <group ref={holder} visible={false}>
    <CharacterBody rig={rig} color={color} />
    <NpcOutfit rig={rig} color={color} id={id} />
  </group>;
}

/**
 * The cabins' workers and the visitors. Workers walk in through the main entrance to their cabin in the 10 game
 * minutes before 7 AM and stand at its window while it's open; after 11 PM they walk out the same way. Visitors walk
 * in through the entrance once it's open (one every few minutes) and stroll round; when it closes there's nobody.
 */
export function ClubPeople({ state }: { state: GameState }) {
  const staff = useMemo(() => (["tickets", "paint"] as const).map((kind, i) => {
    const c = CABINS[kind];
    // (Round the back of the cabin to its back door, in, and over to the window.)
    const path: P2[] = [ENTRANCE_OUT, ENTRANCE_IN, [c.door.u + 1.0, ENTRANCE_IN[1]], [c.door.u + 1.0, c.door.v], [c.door.u - 0.8, c.door.v], [c.staff.u + 0.5, c.door.v - 0.4], [c.staff.u, c.staff.v]];
    const len = segLen(path).reduce((a, b) => a + b, 0), at: { u: number; v: number; here: boolean } = { u: c.staff.u, v: c.staff.v, here: false };
    const pose = (s: GameState) => {
      const sh = shiftAt({ opens: KART_CLUB.opens, closes: KART_CLUB.closes }, timeInfo(s.elapsed).hours, gameMinute());
      at.here = sh.phase !== "off"; at.u = c.staff.u; at.v = c.staff.v;
      if (sh.phase === "off") return null;
      if (sh.phase === "working") return standing(c.staff.u, c.staff.v, Math.PI);
      // (Arriving: from the street to the window; leaving: the same backward. A worker every 1.4 s.)
      let d = Math.max(0, sh.t - i * 1.4) * WALK;
      if (d >= len) { at.here = sh.phase === "arriving"; return at.here ? standing(c.staff.u, c.staff.v, Math.PI) : null; }
      const pts = sh.phase === "arriving" ? path : [...path].reverse();
      const sg = along(pts, d);
      const k = Math.min(1, sg.d / Math.max(1e-3, Math.hypot(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1])));
      at.u = sg.a[0] + (sg.b[0] - sg.a[0]) * k; at.v = sg.a[1] + (sg.b[1] - sg.a[1]) * k;
      return walkPose(V3(sg.a), V3(sg.b), sg.d);
    };
    return { id: 31000 + i, color: bodyColor(i ? "female" : "male"), pose, at, kind };
  }), []);
  const visitors = useMemo(() => Array.from({ length: 7 }, (_, i) => {
    const total = segLen([...LOOP, LOOP[0]!]).reduce((a, b) => a + b, 0), inPath: P2[] = [ENTRANCE_OUT, ENTRANCE_IN, LOOP[0]!];
    const inLen = segLen(inPath).reduce((a, b) => a + b, 0), late = 6 + i * 9;
    const pose = (s: GameState) => {
      const ti = timeInfo(s.elapsed);
      // (Minutes since opening; nobody before their time or after closing.)
      const since = ((ti.hours - KART_CLUB.opens) * 60 + 1440) % 1440, open = ti.hours >= KART_CLUB.opens && ti.hours < KART_CLUB.closes;
      if (!open || since < late) return null;
      const d = (since - late) * gameMinute() * WALK * 0.9;
      if (d < inLen) { const sg = along(inPath, d); return walkPose(V3(sg.a), V3(sg.b), sg.d); }
      const ring = [...LOOP, LOOP[0]!], sg = along(ring, ((d - inLen) % total + total) % total);
      return walkPose(V3(sg.a), V3(sg.b), sg.d);
    };
    return { id: 32000 + i, color: bodyColor(i % 2 ? "female" : "male"), pose };
  }), []);
  return <group position={[KART_CLUB.cx, KART_CLUB.base, KART_CLUB.cz]}>
    {[...staff, ...visitors].map((p) => <ClubPerson key={p.id} state={state} id={p.id} color={p.color} pose={p.pose} />)}
    {staff.map((p) => <CabinDoor key={p.kind} kind={p.kind} at={p.at} />)}
  </group>;
}
