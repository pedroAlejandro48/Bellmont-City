import { NpcOutfit } from "./Outfit";
import { useBuildings } from "./stableBuildings";
import { ATMS } from "./places";
import { useFrame } from "@react-three/fiber";
import { quality } from "./quality";
import { memo, useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { BENCH_SEATS, BENCH_SEAT_TOP, BIN, PARK_BINS, BENCH_SIT_SECONDS, BENCH_STAND_SECONDS, HALF, PARK_LAMPS, SIGNAL_POLES, THROW_DISTANCE, benchJoints, benchPose, blockIndex, timeInfo, circleBoxPush, floorHeight, rng, scooterFootprint, type City, DEALER, PARKING_LOTS } from "./config";
import { bodyColor } from "@/platform/account";
import { CharacterBody, useBodyRig } from "./CharacterBody";
import { RagdollBody, type RagdollSubject } from "./Ragdoll";
import type { Accident, GameState, NpcBody } from "./state";
import { solidBikes } from "./state";
import { EAT_SECONDS, PACK_SIZE, isDrinkName, type FoodPack, type FoodRequest } from "./food";
import { POLES, carryElbow, reachArm } from "./arms";
import { aptKey } from "./apartments";
import { LOBBY_IN } from "./liftRiders";
import { toWorld } from "./restaurantRoom";
import { venueLayout } from "./venueRoom";
import { ringPoint, ringRoute } from "./pedestrians";
import { fenceBoxes } from "./garage";
import { CROSS_SPEED, NPC_APPEAR_DISTANCE, boxObstacles, cornerPoint, detour, parkVisit, NPC_MAX, NPC_RADIUS, WALK_SPEED, npcTarget, legEnd, legFromPosition, type NpcLink, type NpcSnapshot, mayCross, nextLeg, npcGender, spawnBlock, spawnOnRing, steer, type Leg, type Obstacle } from "./pedestrians";

/** Further than this from the player, someone is moved to walk somewhere nearer. */
const NPC_RANGE = 170;
/** How quickly a standing person gives way when leaned into (m/s): a slow shove. */
const SHOVE = 0.8;
/** People further than this (m, on either axis) from the character aren't drawn (they still walk about). */
const NPC_DRAW_REACH = 85;

type ParkVisit = {
  corner: number; seat: number; stage: "in" | "bench" | "out";
  /** Where still to walk, in order. */
  points: [number, number][];
  /** When to get up. */
  until: number;
  bench: { phase: "sit" | "seated" | "stand"; startedAt: number; origin: { x: number; z: number }; originYaw: number } | null;
};

/** A hand reaching out (to set something down, pick it up, or drop it in a bin), then back; and the request it makes. */
type Act = { at: number; side: 1 | -1; x: number; y: number; z: number; req: FoodRequest; sent: boolean };
/**
 * Food to go, bought by someone who was a restaurant customer: carried to a free park bench, eaten there (set down
 * beside them, food first, then drinks), the empties taken back up and dropped in a bin on the way round the park.
 */
type Meal = { stage: "go" | "bench" | "bin" | "toss"; at: number; eat: { pack: number; item: string; at: number } | null; act: Act | null; bin: number };
const ACT_TIME = 1.0, ACT_CONTACT = 0.45;
const smoothT = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
const actBlend = (t: number) => (t < ACT_CONTACT ? smoothT(t / ACT_CONTACT) : 1 - smoothT((t - ACT_CONTACT - 0.1) / 0.4));

type Npc = {
  body: NpcBody; pos: THREE.Vector3; yaw: number; color: string;
  leg: Leg; crossing: boolean;
  mode: "walk" | "stand" | "wait"; until: number;
  speed: number; phase: number;
  accident: Accident | null;
  random: () => number;
  /** Out and about (the rest are kept aside until the hour brings more people out). */
  active: boolean;
  /** The corner of a vehicle or bike being walked round, if one is in the way. */
  around: [number, number] | null;
  /** Each person's own spot at a corner or kerb (a little off the exact point), so nobody aims for the same one. */
  offset: [number, number];
  /** Which way they last stepped round something (kept, so they don't dither). */
  side: 1 | -1;
  /** A visit to a park bench: walking in along the path, sitting, or walking back out to the sidewalk corner. */
  park: ParkVisit | null;
  /** How far down onto a bench they are (0 standing .. 1 sat), for the pose. */
  seated: number;
  /** In a room as a guest of the host: the seed of the knock-down already shown, and when a hit was last reported. */
  shownHit: number; hitSentAt: number;
  meal: Meal | null;
  /** A hand reaching for something this frame (shared with the other players for the pose). */
  reach: { side: 1 | -1; blend: number; x: number; y: number; z: number } | null;
  /** Where they live (an apartment building's key): where they go home to, and come out of again. */
  home: string;
  /** On their way home: along the block's sidewalk to the lobby's door. */
  goHome: { b: string; points: [number, number][] } | null;
  /** Off home from wherever they are (the next apartment building they get to). */
  wantsHome: boolean;
  /** Asked to come out of their building (on their way down). */
  pendingOut: boolean;
};

const turn = (from: number, to: number, t: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * Math.min(1, t);

/** Where nobody is: further than this from any player. */
const outOfSight = (x: number, z: number, players: readonly { x: number; z: number }[]) => players.every((p) => Math.hypot(x - p.x, z - p.z) >= NPC_APPEAR_DISTANCE);

/** Puts someone on a sidewalk near block (fi, fj), at least a block from every player in `away`. False if no spot. */
/** Off the bench and out of the park (giving the seat back), e.g. when moved elsewhere or knocked down. */
function leavePark(npc: Npc, seats: Map<number, string>) {
  if (npc.park && seats.get(npc.park.seat) === `npc:${npc.body.id}`) seats.delete(npc.park.seat);
  npc.park = null; npc.seated = 0;
}

function place(npc: Npc, fi: number, fj: number, away: readonly { x: number; z: number }[], seats: Map<number, string>) {
  leavePark(npc, seats);
  for (let attempt = 0; attempt < 30; attempt++) {
    const [i, j] = spawnBlock(fi, fj, npc.random);
    const at = spawnOnRing(i, j, npc.random);
    if (!outOfSight(at.x, at.z, away)) continue;
    npc.pos.set(at.x, floorHeight(at.x, at.z), at.z);
    npc.leg = at.leg; npc.crossing = false;
    const [tx, tz] = legEnd(at.leg);
    npc.yaw = Math.atan2(tx - at.x, tz - at.z);
    return true;
  }
  return false;
}
/** Kept aside: nowhere near anything, and ignored by everyone. */
function putAway(npc: Npc, seats: Map<number, string>) {
  leavePark(npc, seats);
  npc.active = false; npc.accident = null; npc.speed = 0;
  Object.assign(npc.body, { x: 1e6, z: 1e6, down: true, moving: false, hit: null });
}

/**
 * People walking the city's sidewalks (or standing about), more of them on the blocks by the avenues. They
 * cross small streets anywhere at the corners (and can be hit there), and avenues only on the zebra crossings
 * once the traffic has a red light. They are solid like players, step around whatever is in their way, can be
 * shoved slowly, and when a vehicle hits them they fall (ragdoll), get up and carry on. They never die.
 */
export function Pedestrians({ state, city }: { state: GameState; city: City }) {
  /** The apartment buildings: the block each stands on, and its street door (outside it, on the sidewalk). */
  const aptBuildings = useBuildings(city, (b) => b.venue === "apartments");
  const apts = useMemo(() => aptBuildings.map((b) => {
    const L = venueLayout(b), door = toWorld(L.frame, LOBBY_IN[0], LOBBY_IN[1]) as [number, number], i = blockIndex(b.x), j = blockIndex(b.z);
    return { key: aptKey(b), i, j, door, ring: ringPoint(i, j, door) };
  }), [aptBuildings]);
  const npcs = useMemo<Npc[]>(() => {
    const list: Npc[] = [];
    const fi = blockIndex(state.pos.x), fj = blockIndex(state.pos.z);
    const target = Math.round(npcTarget(timeInfo(state.elapsed).hours) * quality().npcShare);
    for (let id = 0; id < NPC_MAX; id++) {
      const random = rng(state.worldSeed ^ (id * 7919 + 13));
      const npc: Npc = {
        body: { id, x: 0, z: 0, down: false, moving: false, hit: null }, pos: new THREE.Vector3(), yaw: 0,
        color: bodyColor(npcGender(state.worldSeed, id)), leg: { kind: "ring", i: 0, j: 0, from: 0, to: 1 }, crossing: false,
        mode: random() < 0.75 ? "walk" : "stand", until: 2 + random() * 20, speed: 0, phase: random() * 6, accident: null, random, shownHit: -1, hitSentAt: -Infinity, active: true, around: null, side: 1, park: null, seated: 0, meal: null, reach: null, home: "", goHome: null, wantsHome: false, pendingOut: false, offset: (() => { const a = random() * Math.PI * 2, d = 0.25 + random() * 0.55; return [Math.cos(a) * d, Math.sin(a) * d] as [number, number]; })(),
      };
      // At the start everyone the hour calls for is already about (anywhere); the rest are kept aside.
      place(npc, fi, fj, [], state.seatOccupants);
      if (id >= target) putAway(npc, state.seatOccupants);
      // Everyone lives somewhere (one of the apartment buildings): home is where they go and come out of.
      npc.home = apts.length ? apts[Math.abs(id * 7 + state.worldSeed) % apts.length]!.key : "";
      list.push(npc);
    }
    return list;
  }, [state]);
  // Test builds: the NPCs' full state for browser checks.
  useEffect(() => { if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __npcs?: Npc[] }).__npcs = npcs; }, [npcs]);
  useEffect(() => {
    state.npcs = npcs.map((n) => n.body);
    return () => { state.npcs = []; };
  }, [state, npcs]);

  // Fixed things to walk around: sidewalk trees, lamp posts, signal poles, the park's lamps.
  const fixed = useMemo<Obstacle[]>(() => [
    ...city.trees.filter((t) => t.sidewalk).map((t) => ({ x: t.x, z: t.z, r: 0.3 })),
    ...city.lamps.map((l) => ({ x: l.x, z: l.z, r: 0.15 })),
    ...SIGNAL_POLES.map((s) => ({ x: s.x, z: s.z, r: 0.15 })),
    ...PARKING_LOTS.flatMap((lot) => lot.poles.map((p) => ({ x: p.x, z: p.z, r: 0.32 }))),
    ...PARKING_LOTS.map((lot) => ({ x: lot.sign.x, z: lot.sign.z, r: 0.12 })),
    { x: DEALER.drive.x1 + 1.2, z: DEALER.drive.z0 - 0.6, r: 0.24 },
    ...PARK_LAMPS.map((l) => ({ x: l.x, z: l.z, r: 0.12 })),
    ...ATMS.map((a) => ({ x: a.x, z: a.z, r: 0.5 })),
  ], [city]);

  /** A reach under way: the hand out and back, the request made as it gets there. */
  function runAct(npc: Npc, now: number) {
    const act = npc.meal?.act;
    if (!act) return;
    const t = now - act.at;
    if (!act.sent && t >= ACT_CONTACT) { act.sent = true; state.foodHandle?.(`ped:${npc.body.id}`, act.req); }
    npc.reach = { side: act.side, blend: actBlend(t), x: act.x, y: act.y, z: act.z };
    if (t >= ACT_TIME) { npc.meal!.act = null; npc.reach = null; }
  }
  /** Sat on a bench with food: set it down alongside, eat it all (food first), take the empties back up, get up. */
  function mealOnBench(npc: Npc, seat: (typeof BENCH_SEATS)[number], visit: ParkVisit, now: number) {
    const meal = npc.meal!, me = `ped:${npc.body.id}`, packs: FoodPack[] = state.foodView?.().packs ?? [];
    meal.stage = "bench";
    visit.until = Math.max(visit.until, now + 3);
    if (meal.act) { runAct(npc, now); return; }
    if (now < meal.at) return;
    const held = packs.filter((q) => q.holder === me && q.where === "held"), aside = packs.filter((q) => q.holder === me && q.where === "aside");
    const top = floorHeight(seat.x, seat.z) + BENCH_SEAT_TOP, lx = Math.cos(seat.yaw), lz = -Math.sin(seat.yaw);
    const r = (v: number) => Math.round(v * 100) / 100;
    const full = held.find((q) => q.kind !== "sign" && q.kind !== "tray" && q.items.length > 0);
    if (meal.eat) {
      if (now - meal.eat.at >= EAT_SECONDS) { state.foodHandle?.(me, { type: "ate", pack: meal.eat.pack, item: meal.eat.item }); meal.eat = null; meal.at = now + 0.5; }
      return;
    }
    if (full) {
      // Down on the seat beside them, on the side of the hand it was in.
      const side = full.hand === "left" ? 1 : -1, x = seat.x + lx * side * 0.42, z = seat.z + lz * side * 0.42;
      meal.act = { at: now, side, x, y: top + PACK_SIZE[full.kind].grip, z, req: { type: "set", pack: full.id, where: "aside", x: r(x), y: r(top), z: r(z), yaw: r(seat.yaw) }, sent: false };
      return;
    }
    const withFood = aside.find((q) => q.items.some((n) => !isDrinkName(n))) ?? aside.find((q) => q.items.length);
    if (withFood) {
      const item = withFood.items.find((n) => !isDrinkName(n)) ?? withFood.items[0]!;
      meal.eat = { pack: withFood.id, item, at: now };
      state.foodHandle?.(me, { type: "eat", pack: withFood.id, item });
      return;
    }
    const used = new Set(held.map((q) => q.hand)), hand = (["right", "left"] as const).find((h) => !used.has(h)), back = aside[0];
    if (back && hand) {
      // The empties back up, one in each hand.
      meal.act = { at: now, side: hand === "left" ? 1 : -1, x: back.gx, y: back.gy + PACK_SIZE[back.kind].grip, z: back.gz, req: { type: "pickup", pack: back.id, hand }, sent: false };
      return;
    }
    // All eaten: up, and off round the park to a bin.
    meal.stage = "bin"; visit.until = now;
  }

  const popTimer = useRef(0);
  /** The apartment building on the block someone's walking round (if any), and the nearest one to a point. */
  const aptOn = (m: Npc) => (m.leg.kind === "ring" ? apts.find((a) => a.i === (m.leg as { i: number }).i && a.j === (m.leg as { j: number }).j) : undefined);
  const nearestApt = (x: number, z: number) => apts.reduce<(typeof apts)[number] | undefined>((best, a) => (!best || Math.hypot(a.door[0] - x, a.door[1] - z) < Math.hypot(best.door[0] - x, best.door[1] - z) ? a : best), undefined);
  /** Off home: round the block's sidewalk to its apartment building's door (the building takes them from there). */
  function startHome(m: Npc, a: (typeof apts)[number]) {
    m.goHome = { b: a.key, points: [...ringRoute(a.i, a.j, [m.pos.x, m.pos.z], a.ring), a.door] };
    m.mode = "walk"; m.wantsHome = false; m.home = a.key;
  }
  const role = useRef<"solo" | "host" | "guest">("solo");
  const lastSnapshot = useRef<{ snapshot: NpcSnapshot; at: number } | null>(null);
  const publishTimer = useRef(0);
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05), now = state.simulationTime, p = state.pos;
    const playerOnFoot = !state.scooter.riding && !state.interior && !state.accident;
    const link = state.npcLink;
    const nextRole = !link ? "solo" : link.isHost() ? "host" : "guest";
    if (nextRole === "host" && role.current === "guest") {
      // Taking over running the NPCs: carry on from where they were seen, each toward the corner ahead.
      for (const npc of npcs) { npc.leg = legFromPosition(npc.pos.x, npc.pos.z, npc.yaw); npc.crossing = false; }
    }
    role.current = nextRole;
    if (link && nextRole === "guest") { followHost(link, now, dt); return; }
    // Everyone in the room counts: NPCs are kept near (and spawned around) all the players.
    const players = [{ x: p.x, z: p.z }, ...state.others];
    const anchor = players[Math.floor(Math.random() * players.length)] ?? p;
    const fi = blockIndex(anchor.x), fj = blockIndex(anchor.z);
    if (link) for (const hit of link.takeHits()) { const n = npcs[hit.id]; if (n && n.active && !n.accident) n.body.hit = { direction: hit.direction, speed: hit.speed }; }
    // Busier by day, quieter at night: people come out of their apartment buildings (out of the very door, if
    // anyone's near it) or go home (walking in at the door, if they're on its block; else out of sight). Nobody
    // just appears or vanishes where they can be seen.
    const target = Math.round(npcTarget(timeInfo(state.elapsed).hours) * quality().npcShare);
    const bridge = state.liftBridge;
    if (bridge) for (const o of bridge.takeOut()) {
      const n = npcs[o.id];
      if (!n) continue;
      leavePark(n, state.seatOccupants);
      n.pendingOut = false; n.goHome = null; n.wantsHome = false;
      n.pos.set(o.x, floorHeight(o.x, o.z), o.z); n.yaw = o.yaw;
      n.leg = legFromPosition(o.x, o.z, o.yaw); n.crossing = false; n.around = null;
      n.active = true; n.mode = "walk"; n.until = now + 20 + n.random() * 40; n.speed = WALK_SPEED * 0.6; n.accident = null; n.body.down = false;
    }
    popTimer.current -= dt;
    if (popTimer.current <= 0) {
      popTimer.current = 1.2;
      const out = npcs.filter((n) => n.active || n.pendingOut).length;
      if (out < target) {
        const doorNear = (key: string) => { const a = apts.find((x) => x.key === key); return !!a && players.some((o) => Math.hypot(a.door[0] - o.x, a.door[1] - o.z) < 110); };
        // (Nobody comes out through a building: only players use the elevators. They appear out of sight.)
        const home = false && bridge ? npcs.find((m) => !m.active && !m.pendingOut && m.home && doorNear(m.home)) : undefined;
        if (home && bridge) { home.pendingOut = true; bridge.release(home.body.id, home.home); }
        else {
          const n = npcs.find((m) => !m.active && !m.pendingOut);
          if (n && place(n, Math.max(-HALF, Math.min(HALF, fi)), Math.max(-HALF, Math.min(HALF, fj)), players, state.seatOccupants)) { n.active = true; n.mode = "walk"; n.body.down = false; }
        }
      } else if (out > target) {
        const free = (m: Npc) => m.active && !m.accident && !m.meal && !m.park && !m.goHome;
        // (Nobody goes home through a building: they go out of sight.)
        const onApt = false ? npcs.find((m) => free(m) && m.leg.kind === "ring" && aptOn(m)) : undefined;
        if (onApt) startHome(onApt, aptOn(onApt)!);
        else {
          const n = npcs.find((m) => free(m) && outOfSight(m.pos.x, m.pos.z, players));
          if (n) { n.home = nearestApt(n.pos.x, n.pos.z)?.key ?? n.home; bridge?.arrive(n.body.id, n.home, true); putAway(n, state.seatOccupants); }
        }
      }
    }
    // Customers who bought food to go walk out of the restaurant as one of the street's people, food in hand.
    for (const d of state.npcAdopt.splice(0)) {
      const free = (m: Npc) => !m.meal && !m.accident && !m.park;
      const female = (m: Npc) => (npcGender(state.worldSeed, m.body.id) === "female") === d.female;
      const n = npcs.find((m) => !m.active && !m.pendingOut && female(m)) ?? npcs.find((m) => m.active && free(m) && female(m) && outOfSight(m.pos.x, m.pos.z, players))
        ?? npcs.find((m) => !m.active && !m.pendingOut) ?? npcs.find((m) => m.active && free(m) && outOfSight(m.pos.x, m.pos.z, players));
      if (!n) continue;
      leavePark(n, state.seatOccupants);
      n.pos.set(d.x, floorHeight(d.x, d.z), d.z); n.yaw = d.yaw;
      n.leg = legFromPosition(d.x, d.z, d.yaw); n.crossing = false; n.around = null;
      n.active = true; n.mode = "walk"; n.until = now + 600; n.speed = WALK_SPEED * 0.6; n.accident = null; n.body.down = false;
      if (d.home) { n.meal = null; n.wantsHome = true; n.until = now + 600; continue; }
      n.meal = { stage: "go", at: now, eat: null, act: null, bin: -1 };
      state.foodTransfer?.(d.holder, `ped:${n.body.id}`);
    }
    state.pedHolders = new Set(npcs.filter((n) => n.active && n.meal).map((n) => `ped:${n.body.id}`));
    const foodNow = state.foodView?.().packs ?? [];
    const bike = state.scooter;
    const bikeBox = scooterFootprint(bike.pos.x, bike.pos.z, bike.yaw, bike.fallen, bike.fallSide);
    // Built once a frame for everyone (not once per person): the bikes, vehicles and players they keep clear of.
    const frameBikes = solidBikes(state);
    const frameBikeBoxes = [bikeBox, ...frameBikes.map((o) => o.box)];
    // (Players' cars, ours and others', are walked round like any vehicle.)
    const frameBoxes = [...frameBikeBoxes, ...state.vehicles.map((v) => v.box), ...state.carBoxes, ...fenceBoxes()];
    const framePeople = [...(playerOnFoot ? [{ x: p.x, z: p.z, r: 0.35 }] : []), ...state.others];
    for (const npc of npcs) {
      const b = npc.body;
      if (!npc.active) continue;
      // Hit by a vehicle: down they go.
      if (b.hit && !npc.accident) {
        if (npc.park) { leavePark(npc, state.seatOccupants); npc.leg = legFromPosition(npc.pos.x, npc.pos.z, npc.yaw); }
        if (npc.meal) {
          // Whatever was in their hands falls to the ground (anyone's to pick up); the meal is over.
          const held = foodNow.filter((q) => q.holder === `ped:${b.id}` && q.where === "held");
          if (held.length) state.foodHandle?.(`ped:${b.id}`, { type: "drop", packs: held.map((q, k) => ({ id: q.id, x: Math.round((npc.pos.x + (k ? 0.3 : -0.3)) * 100) / 100, z: Math.round(npc.pos.z * 100) / 100, yaw: npc.yaw })) });
          npc.meal = null; npc.reach = null;
        }
        npc.accident = { phase: "down", startedAt: now, riseStartedAt: null, vehicleId: null, direction: b.hit.direction, launchSpeed: b.hit.speed !== undefined ? Math.min(14, b.hit.speed * 0.85) : THROW_DISTANCE * 1.75, seed: Math.floor(npc.random() * 1e8) };
        npc.mode = "walk"; npc.speed = 0;
      }
      b.hit = null;
      if (npc.accident) { b.x = npc.pos.x; b.z = npc.pos.z; b.down = true; b.moving = false; continue; }
      b.down = false;
      // Too far away: someone else, somewhere nearer.
      if (!npc.meal && !npc.goHome && players.every((o) => Math.hypot(npc.pos.x - o.x, npc.pos.z - o.z) > NPC_RANGE)) place(npc, Math.max(-HALF, Math.min(HALF, fi)), Math.max(-HALF, Math.min(HALF, fj)), players, state.seatOccupants);

      const visit = npc.park;
      if (visit?.stage === "bench" && visit.bench) {
        // On the bench: sit down, sit a while, stand up (the same movement as a player's), then walk back out.
        const seat = BENCH_SEATS[visit.seat]!, sitting = visit.bench;
        // Getting up takes a little longer than a player's tap of E, so it reads as getting up (and is seen over the network).
        const t = Math.min(1, (now - sitting.startedAt) / (sitting.phase === "stand" ? BENCH_STAND_SECONDS * 2.4 : BENCH_SIT_SECONDS * 1.6));
        const pose = benchPose(seat, sitting.phase, t, sitting.origin, sitting.originYaw);
        npc.pos.set(pose.x, floorHeight(pose.x, pose.z), pose.z); npc.yaw = pose.yaw; npc.seated = pose.seated; npc.speed = 0;
        if (sitting.phase === "sit" && t >= 1) sitting.phase = "seated";
        npc.reach = null;
        if (sitting.phase === "seated" && (npc.meal?.stage === "go" || npc.meal?.stage === "bench")) mealOnBench(npc, seat, visit, now);
        // (Getting up starts here and is played from the next frame: `t` above was the sitting's, long since 1 —
        // checking it now ended the getting up the moment it began, so they popped up off the bench.)
        if (sitting.phase === "seated" && now > visit.until) { sitting.phase = "stand"; sitting.startedAt = now; }
        else if (sitting.phase === "stand" && t >= 1) {
          if (state.seatOccupants.get(visit.seat) === `npc:${b.id}`) state.seatOccupants.delete(visit.seat);
          const route = parkVisit(visit.corner);
          visit.stage = "out"; visit.bench = null; npc.seated = 0;
          visit.points = [route.beside, route.entry, cornerPoint(0, 0, visit.corner)];
        }
        b.x = npc.pos.x; b.z = npc.pos.z; b.moving = false;
        continue;
      }
      npc.reach = null;
      if (npc.meal && !visit) {
        const meal = npc.meal, held = foodNow.filter((q) => q.holder === `ped:${b.id}` && q.where === "held");
        if (meal.stage === "bin" && !held.length) npc.meal = null;
        else if (meal.stage === "bin") {
          // With the empties: into the first bin passed (one on each side of the park).
          const bin = PARK_BINS.findIndex((q) => Math.hypot(q.x - npc.pos.x, q.z - npc.pos.z) < 1.5);
          if (bin >= 0) { meal.stage = "toss"; meal.bin = bin; meal.at = now; meal.act = null; }
          else if (Math.hypot(npc.pos.x, npc.pos.z) > 45) npc.meal = null;
        }
        if (npc.meal?.stage === "toss") {
          // Facing the bin, each hand in turn reaches out over it and lets go.
          const bin = PARK_BINS[meal.bin]!, over = { x: bin.x, y: floorHeight(bin.x, bin.z) + BIN.h + 0.14, z: bin.z };
          npc.speed = 0; npc.mode = "stand";
          npc.yaw = turn(npc.yaw, Math.atan2(bin.x - npc.pos.x, bin.z - npc.pos.z), 6 * dt);
          if (!meal.act && held.length && now - meal.at > 0.4) {
            const q = held[0]!;
            meal.act = { at: now, side: q.hand === "left" ? 1 : -1, ...over, req: { type: "trash", pack: q.id, x: over.x, y: over.y - 0.1, z: over.z }, sent: false };
          }
          runAct(npc, now);
          if (!meal.act && !held.length) { npc.meal = null; npc.mode = "walk"; }
          b.x = npc.pos.x; b.z = npc.pos.z; b.moving = false;
          continue;
        }
      }
      // Now and then switch between walking and standing (never in the middle of a road, nor on the way to a bench).
      if (npc.meal || npc.goHome || npc.wantsHome) npc.mode = "walk";
      else if (now > npc.until && !npc.crossing && !visit) {
        npc.mode = npc.mode === "walk" && npc.random() < 0.45 ? "stand" : "walk";
        npc.until = now + (npc.mode === "walk" ? 6 + npc.random() * 40 : 3 + npc.random() * 18);
      }
      const mine = (q: [number, number]): [number, number] => [q[0] + npc.offset[0], q[1] + npc.offset[1]];
      // Someone else already standing at a spot: close by it counts as there (rather than pressing into them).
      const taken = (q: [number, number]) => npcs.some((o) => o !== npc && o.active && !o.accident && Math.hypot(o.pos.x - q[0], o.pos.z - q[1]) < 1);
      let target = mine(legEnd(npc.leg));
      if (visit) {
        // Walking the park path, in to a bench or back out.
        npc.mode = "walk";
        let next = visit.points[0];
        if (next && Math.hypot(next[0] - npc.pos.x, next[1] - npc.pos.z) < (visit.points.length === 1 && visit.stage === "in" ? 0.3 : 0.6)) { visit.points.shift(); next = visit.points[0]; }
        if (!next && visit.stage === "in") {
          // At the bench: take the seat if it is still free (or the other one on this bench), else head back.
          const route = parkVisit(visit.corner);
          const free = [visit.seat, ...route.seats.map((q) => q.id)].find((id) => !state.seatOccupants.has(id));
          if (free !== undefined && Math.hypot(route.front(BENCH_SEATS[free]!)[0] - npc.pos.x, route.front(BENCH_SEATS[free]!)[1] - npc.pos.z) < 1.2) {
            state.seatOccupants.set(free, `npc:${b.id}`);
            visit.seat = free; visit.stage = "bench";
            visit.bench = { phase: "sit", startedAt: now, origin: { x: npc.pos.x, z: npc.pos.z }, originYaw: npc.yaw };
            continue;
          }
          visit.stage = "out"; visit.points = [route.beside, route.entry, cornerPoint(0, 0, visit.corner)];
          next = visit.points[0];
        }
        if (!next) {
          // Back on the sidewalk: on round the park.
          npc.park = null;
          npc.leg = { kind: "ring", i: 0, j: 0, from: visit.corner, to: (visit.corner + (npc.random() < 0.5 ? 1 : 3)) % 4 };
          target = mine(legEnd(npc.leg));
        } else target = next;
      } else if (npc.leg.kind === "cross" && !npc.crossing) {
        // At the kerb: go once it is safe to start (avenues: on red for the traffic, with time to get over).
        const kerb = mine(npc.leg.from);
        const atKerb = Math.hypot(kerb[0] - npc.pos.x, kerb[1] - npc.pos.z) < (taken(kerb) ? 1.6 : 0.8);
        if (atKerb && mayCross(npc.leg, state.elapsed)) npc.crossing = true;
        else if (atKerb) { npc.mode = "wait"; target = kerb; }
        else target = kerb;
      }
      if (npc.mode === "wait" && (npc.crossing || npc.leg.kind !== "cross")) npc.mode = "walk";
      // Reached the end of this stretch: choose the next.
      if (!npc.park && !npc.goHome && Math.hypot(target[0] - npc.pos.x, target[1] - npc.pos.z) < (taken(target) ? 1.6 : 0.45) && (npc.leg.kind === "ring" || npc.crossing)) {
        // At a corner of the park's sidewalk: often, down the path to its bench (if a seat is free).
        // With food to eat: always, if that corner's bench has a seat free (else on round to the next corner).
        if (npc.leg.kind === "ring" && npc.leg.i === 0 && npc.leg.j === 0 && npc.meal?.stage !== "bin" && (npc.meal?.stage === "go" || npc.random() < 0.45)) {
          const route = parkVisit(npc.leg.to);
          const seat = route.seats.find((q) => !state.seatOccupants.has(q.id));
          if (seat) {
            npc.park = { corner: npc.leg.to, seat: seat.id, stage: "in", points: [route.entry, route.beside, route.front(seat)], until: now + 15 + npc.random() * 75, bench: null };
            continue;
          }
        }
        if (npc.leg.kind === "ring" && npc.meal?.stage === "bin" && npc.leg.i === 0 && npc.leg.j === 0) {
          // Empties in hand: on round the park (the same way) to the next bin.
          const { from, to } = npc.leg;
          npc.leg = { kind: "ring", i: 0, j: 0, from: to, to: (to + (to - from === 1 || to - from === -3 ? 1 : 3)) % 4 };
        } else if (npc.leg.kind === "ring" && npc.wantsHome) {
          // Off home: on the block of an apartment building, to its door; else the way toward the nearest one.
          const here = aptOn(npc);
          if (here) { npc.wantsHome = false; }
          const goal = nearestApt(npc.pos.x, npc.pos.z), { i, j, to, from } = npc.leg;
          let best = nextLeg(i, j, to, from, npc.random), bestD = Infinity;
          for (let k = 0; k < 8 && goal; k++) {
            const leg = k === 0 ? best : nextLeg(i, j, to, from, npc.random);
            const [bi, bj] = leg.kind === "cross" ? leg.toBlock : [i, j], d = Math.abs(bi - goal.i) + Math.abs(bj - goal.j) + (leg.kind === "ring" ? 0.5 : 0);
            if (d < bestD) { bestD = d; best = leg; }
          }
          npc.leg = best;
        } else if (npc.leg.kind === "ring") npc.leg = nextLeg(npc.leg.i, npc.leg.j, npc.leg.to, npc.leg.from, npc.random, npc.meal?.stage === "go");
        else {
          const [i, j] = npc.leg.toBlock, from = npc.leg.toCorner;
          npc.leg = { kind: "ring", i, j, from, to: (from + (npc.random() < 0.5 ? 1 : 3)) % 4 };
        }
        npc.crossing = false;
        target = mine(npc.leg.kind === "cross" ? npc.leg.from : legEnd(npc.leg));
      }

      // Going home: round the sidewalk and to the lobby's door; there, in they go (the building takes over).
      if (npc.goHome) {
        const gh = npc.goHome;
        let nx = gh.points[0];
        if (nx && Math.hypot(nx[0] - npc.pos.x, nx[1] - npc.pos.z) < (gh.points.length === 1 ? 0.35 : 0.7)) { gh.points.shift(); nx = gh.points[0]; }
        if (!nx) { npc.home = gh.b; npc.goHome = null; bridge?.arrive(b.id, gh.b); putAway(npc, state.seatOccupants); continue; }
        target = nx; npc.mode = "walk";
      }
      // Things in the way: fixed props nearby, the bike, other people (players and NPCs) and vehicles.
      const near: Obstacle[] = [];
      const x = npc.pos.x, z = npc.pos.z;
      for (const o of fixed) if (Math.abs(o.x - x) < 3 && Math.abs(o.z - z) < 3) near.push(o);
      // Bikes (ours, standing or ridden, and everyone else's) and vehicles: kept clear along their whole length.
      if (Math.abs(bike.pos.x - x) < 5 && Math.abs(bike.pos.z - z) < 5) near.push(...boxObstacles(bikeBox));
      for (const ob of frameBikes) if (Math.abs(ob.box.x - x) < 5 && Math.abs(ob.box.z - z) < 5) near.push(...boxObstacles(ob.box));
      const people = framePeople;
      // (Anyone further than a few metres can't be in the way this frame.)
      for (const o of people) if (Math.abs(o.x - x) < 4 && Math.abs(o.z - z) < 4) near.push({ x: o.x, z: o.z, r: o.r });
      for (const other of npcs) if (other !== npc && other.active && !other.accident && Math.abs(other.pos.x - x) < 3 && Math.abs(other.pos.z - z) < 3) near.push({ x: other.pos.x, z: other.pos.z, r: NPC_RADIUS });
      for (const v of state.vehicles) if (Math.abs(v.box.x - x) < 10 && Math.abs(v.box.z - z) < 10) near.push(...boxObstacles(v.box));
      for (const cb of state.carBoxes) if (Math.abs(cb.x - x) < 10 && Math.abs(cb.z - z) < 10) near.push(...boxObstacles(cb));
      for (const fb of fenceBoxes()) if (Math.abs(fb.x - x) < 6 && Math.abs(fb.z - z) < 6) near.push(...boxObstacles(fb));

      const walking = npc.mode === "walk";
      const pace = walking ? (npc.crossing && npc.leg.kind === "cross" && npc.leg.avenue ? CROSS_SPEED : WALK_SPEED) : 0;
      npc.speed += (pace - npc.speed) * (1 - Math.exp(-5 * dt));
      if (npc.speed > 0.02) {
        // A vehicle or bike standing in the way, however long: head for its nearer end and round it.
        const boxes = frameBoxes.filter((bx) => Math.abs(bx.x - x) < 20 && Math.abs(bx.z - z) < 20);
        npc.around = detour(x, z, target, boxes, npc.around);
        const [dx, dz, side] = steer(x, z, npc.around ?? target, near, npc.side);
        npc.side = side;
        npc.pos.x += dx * npc.speed * dt; npc.pos.z += dz * npc.speed * dt;
        npc.yaw = turn(npc.yaw, Math.atan2(dx, dz), 10 * dt);
      } else if (npc.mode === "wait" && npc.leg.kind === "cross") {
        // Waiting at the kerb, facing across.
        npc.yaw = turn(npc.yaw, Math.atan2(npc.leg.to[0] - x, npc.leg.to[1] - z), 4 * dt);
      }

      // The same solid bodies as players: props, vehicles and bikes push them out; leaning into one moves it slowly.
      for (const o of near) {
        if (o.r > 0.9 || people.some((q) => q.x === o.x && q.z === o.z)) continue;
        const ddx = npc.pos.x - o.x, ddz = npc.pos.z - o.z, d = Math.hypot(ddx, ddz), min = NPC_RADIUS + o.r;
        if (d < min && d > 1e-5) { npc.pos.x = o.x + ddx / d * min; npc.pos.z = o.z + ddz / d * min; }
      }
      for (const v of state.vehicles) { const [vx, vz] = circleBoxPush(npc.pos.x, npc.pos.z, NPC_RADIUS, v.box); npc.pos.x += vx; npc.pos.z += vz; }
      for (const cb of state.carBoxes) { const [vx, vz] = circleBoxPush(npc.pos.x, npc.pos.z, NPC_RADIUS, cb); npc.pos.x += vx; npc.pos.z += vz; }
      // (The garages' sidewalk fences: walked round, never through.)
      for (const fb of fenceBoxes()) if (Math.abs(fb.x - npc.pos.x) < 3 && Math.abs(fb.z - npc.pos.z) < 3) { const [fx, fz] = circleBoxPush(npc.pos.x, npc.pos.z, NPC_RADIUS, fb); npc.pos.x += fx; npc.pos.z += fz; }
      for (const box of frameBikeBoxes) { const [bx, bz] = circleBoxPush(npc.pos.x, npc.pos.z, NPC_RADIUS, box); npc.pos.x += bx; npc.pos.z += bz; }
      for (const q of people) {
        // Players are solid to them (each keeps out of NPCs); someone leaned into gives way slowly.
        const ddx = npc.pos.x - q.x, ddz = npc.pos.z - q.z, d = Math.hypot(ddx, ddz), min = NPC_RADIUS + q.r + 0.01;
        if (d < min && d > 1e-5) { const step = Math.min(min - d, SHOVE * dt); npc.pos.x += ddx / d * step; npc.pos.z += ddz / d * step; }
      }
      npc.pos.y = floorHeight(npc.pos.x, npc.pos.z);
      npc.phase += dt * npc.speed * 4.2;
      b.x = npc.pos.x; b.z = npc.pos.z; b.moving = npc.speed > 0.2;
    }
    // Hosting a room: tell everyone where the NPCs are, ten times a second.
    publishTimer.current -= dt;
    if (link && publishTimer.current <= 0) {
      publishTimer.current = 0.1;
      link.publish({ list: npcs.map((n) => {
        const a = n.accident, r = (v: number) => Math.round(v * 100) / 100;
        return [n.body.id, r(n.pos.x), r(n.pos.z), r(n.yaw), r(n.speed), n.mode === "walk" ? 0 : n.mode === "stand" ? 1 : 2, a ? r(now - a.startedAt) : -1, a ? r(a.direction[0]) : 0, a ? r(a.direction[1]) : 0, a ? a.seed : 0, n.active ? 1 : 0, r(n.seated), n.park?.stage === "bench" ? n.park.seat : -1, n.reach ? n.reach.side : 0, n.reach ? r(n.reach.blend) : 0, r(n.reach?.x ?? 0), r(n.reach?.y ?? 0), r(n.reach?.z ?? 0)];
      }) });
    }
  });

  /** As a guest in a room: show the host's NPCs (smoothly), knock them down when the host does, report our hits. */
  function followHost(link: NpcLink, now: number, dt: number) {
    const snapshot = link.latest();
    if (snapshot && snapshot !== lastSnapshot.current?.snapshot) lastSnapshot.current = { snapshot, at: now };
    const seen = lastSnapshot.current;
    for (const npc of npcs) {
      const b = npc.body;
      if (b.hit) {
        // Our traffic hit them: the host decides (and we see it in the next snapshot).
        if (now - npc.hitSentAt > 1.5) { link.sendHit(b.id, b.hit.direction, b.hit.speed); npc.hitSentAt = now; }
        b.hit = null;
      }
      const row = seen?.snapshot.list.find((r) => r[0] === b.id);
      // Kept aside by the host: kept aside here too.
      if (row && row[10] === 0) { if (npc.active) putAway(npc, state.seatOccupants); continue; }
      if (row && !npc.active) { npc.active = true; npc.body.down = false; npc.pos.set(row[1] ?? 0, 0, row[2] ?? 0); }
      if (!npc.active) continue;
      if (row) {
        const [, x = 0, z = 0, yaw = 0, speed = 0, mode = 0, downFor = -1, dx = 0, dz = 0, seed = 0] = row;
        if (downFor >= 0 && !npc.accident && seed !== npc.shownHit) {
          npc.shownHit = seed;
          npc.pos.set(x, floorHeight(x, z), z); npc.yaw = yaw;
          npc.accident = { phase: "down", startedAt: now - downFor - (now - seen!.at), riseStartedAt: null, vehicleId: null, direction: [dx, dz], launchSpeed: THROW_DISTANCE * 1.75, seed };
        }
        if (!npc.accident) {
          // Where the host has them now, allowing for the snapshot's age.
          const age = Math.min(0.5, now - seen!.at);
          const tx = x + Math.sin(yaw) * speed * age, tz = z + Math.cos(yaw) * speed * age;
          const far = Math.hypot(tx - npc.pos.x, tz - npc.pos.z) > 6;
          const k = far ? 1 : 1 - Math.exp(-8 * dt);
          npc.pos.x += (tx - npc.pos.x) * k; npc.pos.z += (tz - npc.pos.z) * k;
          npc.pos.y = floorHeight(npc.pos.x, npc.pos.z);
          npc.yaw = far ? yaw : turn(npc.yaw, yaw, 10 * dt);
          npc.speed = speed; npc.mode = mode === 0 ? "walk" : mode === 1 ? "stand" : "wait";
          // Sitting on a bench (the seat is kept from this player too).
          // Eased, so sitting down and getting up stay smooth between the host's updates.
          npc.seated += ((row[11] ?? 0) - npc.seated) * (1 - Math.exp(-14 * dt));
          const seat = row[12] ?? -1, mine = `npc:${b.id}`;
          for (const [id, who] of state.seatOccupants) if (who === mine && id !== seat) state.seatOccupants.delete(id);
          if (seat >= 0 && !state.seatOccupants.has(seat)) state.seatOccupants.set(seat, mine);
          npc.phase += dt * speed * 4.2;
          const side = row[13] ?? 0;
          npc.reach = side ? { side: side > 0 ? 1 : -1, blend: row[14] ?? 0, x: row[15] ?? 0, y: row[16] ?? 0, z: row[17] ?? 0 } : null;
        }
      }
      b.x = npc.pos.x; b.z = npc.pos.z; b.down = npc.accident !== null; b.moving = !npc.accident && npc.speed > 0.2;
    }
  }

  return <>{npcs.map((npc) => <NpcView key={npc.body.id} npc={npc} state={state} />)}</>;
}

/** One NPC: the same body as a player's (posed for walking or standing), and its ragdoll for when it is hit. */
const NpcView = memo(function NpcView({ npc, state }: { npc: Npc; state: GameState }) {
  const rig = useBodyRig();
  const ragParts = useRef<THREE.Group[]>([]);
  const subject = useMemo<RagdollSubject>(() => ({
    accident: () => npc.accident,
    pos: npc.pos,
    yaw: () => npc.yaw,
    time: () => state.simulationTime,
    canRise: () => true,
    // Back up, and on along the way they were going.
    vehicles: () => state.vehicles.map((v) => v.box),
    stoodUp: (_accident, yaw) => { npc.accident = null; npc.yaw = yaw; npc.mode = "walk"; },
  }), [npc, state]);
  // Their hands hold food like anyone's (the food is drawn at the rig's hands).
  useEffect(() => { const k = `ped:${npc.body.id}`; state.remoteRigs.set(k, rig); return () => { if (state.remoteRigs.get(k) === rig) state.remoteRigs.delete(k); }; }, [state, npc, rig]);
  const target = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const root = rig.root.current;
    if (!root) return;
    // Drawn only within NPC_DRAW_REACH of the camera's character (further, fog and size make them specks).
    root.visible = npc.active && !npc.accident && Math.abs(npc.pos.x - state.pos.x) < NPC_DRAW_REACH * quality().detail && Math.abs(npc.pos.z - state.pos.z) < NPC_DRAW_REACH * quality().detail;
    if (npc.accident) return;
    root.position.copy(npc.pos); root.rotation.set(0, npc.yaw, 0);
    // Out of view last frame (CharacterBody's cull): no posing until seen again.
    if (root.userData["culled"]) return;
    // Walking: the same stride as the player's walk; standing: a slight breath.
    const mv = Math.min(1, npc.speed / WALK_SPEED), s = Math.sin(npc.phase), c = Math.cos(npc.phase);
    const legA = 0.5 * mv, kneeA = 0.65 * mv;
    rig.thighL.current?.rotation.set(-s * legA, 0, 0.13);
    rig.thighR.current?.rotation.set(s * legA, 0, -0.13);
    rig.shinL.current?.rotation.set(0.08 + kneeA * Math.max(0, c), 0, 0);
    rig.shinR.current?.rotation.set(0.08 + kneeA * Math.max(0, -c), 0, 0);
    rig.armL.current?.rotation.set(s * 0.4 * mv, 0, 0.12);
    rig.armR.current?.rotation.set(-s * 0.4 * mv, 0, -0.12);
    rig.foreL.current?.rotation.set(-0.15, 0, 0);
    rig.foreR.current?.rotation.set(-0.15, 0, 0);
    const breathe = 0;
    if (rig.hips.current) rig.hips.current.position.y = 0.95 - Math.abs(c) * 0.035 * mv + breathe;
    rig.torso.current?.rotation.set(0.05 * mv, 0, 0);
    if (npc.seated > 0) {
      // On a bench: exactly the player's sitting pose.
      const j = benchJoints(npc.seated);
      rig.thighL.current?.rotation.set(j.hip, 0, 0.13);
      rig.thighR.current?.rotation.set(j.hip, 0, -0.13);
      rig.shinL.current?.rotation.set(j.knee, 0, 0); rig.shinR.current?.rotation.set(j.knee, 0, 0);
      rig.armL.current?.rotation.set(j.shoulder, 0, 0.12 * (1 - j.hands) - 0.1 * j.hands);
      rig.armR.current?.rotation.set(j.shoulder, 0, -0.12 * (1 - j.hands) + 0.1 * j.hands);
      rig.foreL.current?.rotation.set(j.elbow, 0, 0); rig.foreR.current?.rotation.set(j.elbow, 0, 0);
      if (rig.hips.current) rig.hips.current.position.y = 0.95 + j.riderOffset;
      rig.torso.current?.rotation.set(j.lean, 0, 0);
      rig.head.current?.rotation.set(-j.lean * 0.5, 0, 0);
    } else rig.head.current?.rotation.set(0, 0, 0);
    if (!root.visible) return;
    // Food: carried at the waist (arms still swinging a little), eaten bite by bite, set down and picked up.
    const view = state.foodView?.(), me = `ped:${npc.body.id}`;
    if (!view) return;
    for (const p of view.packs) if (p.where === "held" && p.holder === me) {
      const sw = (p.hand === "left" ? s : -s) * 0.15 * mv * (1 - npc.seated);
      if (p.hand === "left") { rig.armL.current?.rotation.set(sw, 0, 0.2); rig.foreL.current?.rotation.set(carryElbow(sw), 0, 0); }
      else { rig.armR.current?.rotation.set(sw, 0, -0.2); rig.foreR.current?.rotation.set(carryElbow(sw), 0, 0); }
    }
    root.updateMatrixWorld(true);
    const eating = view.packs.find((p) => p.holder === me && p.eating);
    if (eating?.eating && rig.head.current) {
      const t = -eating.eating.at + view.age, drink = isDrinkName(eating.eating.item), T = EAT_SECONDS;
      let up = 0;
      if (drink) up = Math.min(smoothT(t / 0.6), 1 - smoothT((t - (T - 0.6)) / 0.6));
      else { const u = (t % (T / 3)) / (T / 3); up = u < 0.35 ? smoothT(u / 0.35) : u < 0.6 ? 1 : 1 - smoothT((u - 0.6) / 0.4); }
      if (drink) rig.head.current.rotation.x -= 0.3 * up;
      root.updateMatrixWorld(true);
      const mouth = rig.head.current.localToWorld(target.set(0, -0.06, 0.16));
      reachArm(rig.armR.current, rig.foreR.current, mouth, POLES.low(-1), up);
    }
    const r = npc.reach;
    if (r && r.blend > 0) {
      target.set(r.x, r.y, r.z);
      if (r.side === 1) reachArm(rig.armL.current, rig.foreL.current, target, POLES.low(1), r.blend);
      else reachArm(rig.armR.current, rig.foreR.current, target, POLES.low(-1), r.blend);
    }
  });
  return <>
    <CharacterBody rig={rig} color={npc.color} />
    <NpcOutfit rig={rig} color={npc.color} id={npc.body.id} ragdoll={() => ragParts.current} />
    <RagdollBody subject={subject} color={npc.color} onMeshes={(m) => { ragParts.current = m; }} />
  </>;
});
