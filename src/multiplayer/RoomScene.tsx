import { BagRig, NO_BAGS, type BagLook } from "@/game/BagWorld";
import { readBikes, type ParkedBike } from "@/game/life";
import { withHelmet } from "@/game/helmet";
import { strappedIn } from "@/game/kartState";
import { CarLend } from "./CarLend";
import { HandOver } from "./HandOver";
import { carKnocked, carsWire, hiddenInCar, isCarWire, type CarWire } from "../game/vehicles/Car";
import { applyTrunkOp, isTrunkOp } from "../game/vehicles/Trunk";
import { withHair } from "@/game/hair";
import { withHeight } from "@/game/bodyHeight";
import { withUniform } from "@/game/uniformDress";
import { uniformKind } from "@/game/workShift";
import { useLiveName, useLivePlus } from "@/platform/liveNames";
import { RemoteHood, hoodWire } from "@/game/HoodMove";
import { HornVoice, hornLoud, hornNow } from "@/game/horn";
import { RemoteWarp } from "@/game/RaceWarp";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { BODY_PARTS, CharacterBody, useBodyRig } from "@/game/CharacterBody";
import { RagdollMeshes, RAGDOLL_PART_COUNT } from "@/game/Ragdoll";
import { Outfit } from "@/game/Outfit";
/** Another player's worn clothes from their presence (`wear`: piece numbers, comma-separated). */
const wornCache = new Map<string, number[]>();
function wornOf(v: unknown): number[] {
  if (typeof v !== "string" || !v) return [];
  let w = wornCache.get(v);
  if (!w) { w = v.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 14); if (wornCache.size > 200) wornCache.clear(); wornCache.set(v, w); }
  return w;
}
import { ScooterModel, type ScooterLook } from "@/game/Scooter";
import { knockedByPlayer, type GameState, type OtherBike, type OtherBody } from "@/game/state";
import { RESULTS, raceAt, raceLength, raceNow } from "@/game/kartRace";
import { scooterFootprint } from "@/game/config";
import type { NamedRoom, Peer } from "@/platform/realtime";
import { applyPose, onBikeHere, capturePose, isPoseWire, PoseBuffer, RENDER_DELAY_MS, SEND_HZ, type RemoteRig } from "./pose";
import { spawnBeside, standingFromPose, type Standing } from "./spawn";
import { NameLabel } from "./NameLabel";
import { makeNpcLink } from "./npcLink";
import { makeFoodLink } from "./foodLink";
import { makeTrafficLink } from "./trafficLink";
import { makeDoorLink } from "./doorLink";
import { makeLiftLink } from "./liftLink";
import { FurnitureSync } from "./FurnitureSync";
import { HospitalSync } from "./HospitalSync";
import { GateSync } from "./GateSync";
import { GymSync } from "./GymSync";
import { GrocerySync } from "./GrocerySync";
import { GroceryBagModel, drinkTip, heldWire, tipToMouth, ItemModel, useLooks, type HeldWire, type Thing } from "@/game/InventoryWorld";
import { Basket, type InBasket } from "@/game/Grocery";
import { handWorld } from "@/game/arms";
import { bodyColor, playerOf, type Gender } from "@/platform/account";
import { onWorldReady, worldReady } from "@/game/loading";

/** How long after entering a late-arriving position can still move a player who has not moved yet. */
const SPAWN_FIX_MS = 8000;

const BODY_RADIUS = 0.35;
const bikeQuat = new THREE.Quaternion(), bikeTilt = new THREE.Euler();
const RIDER_RADIUS = 0.6;

/** A crash message one player puts in presence for the player they hit. */
export function readHit(value: unknown): { peer: string; at: number; direction: [number, number]; speed: number } | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>, d = v["direction"];
  if (typeof v["peer"] !== "string" || typeof v["at"] !== "number" || typeof v["speed"] !== "number") return null;
  const [dx, dz] = Array.isArray(d) ? d : [];
  if (typeof dx !== "number" || typeof dz !== "number") return null;
  return { peer: v["peer"], at: v["at"], direction: [dx, dz], speed: v["speed"] };
}

/** Other players in this room (one per open tab), each with its own smoothing buffer. */
export type RemotePlayers = Map<string, { buffer: PoseBuffer; presence: Peer["presence"] | null }>;

export function remotePeers(peers: readonly Peer[]) {
  return peers.filter((p) => p.kind === "viewer" && !p.sameTab);
}

/** Streams this player's pose to the room and draws everyone else's. */
export function RoomScene({ state, channel, remotes, joinedAt, creator }: { state: GameState; channel: NamedRoom; remotes: RemotePlayers; joinedAt: number; creator: string }) {
  // One avatar per other tab, with the account it is signed in as (for its username label).
  const listed = (peers: readonly Peer[]) => remotePeers(peers).map((p) => `${p.peer} ${p.by ?? ""}`);
  const [ids, setIds] = useState<string[]>(() => listed(channel.peers()));
  useEffect(() => channel.onPeers(({ peers }) => {
    const next = listed(peers);
    setIds((old) => (old.length === next.length && old.every((id, i) => id === next[i]) ? old : next));
  }), [channel]);

  // The room's NPCs are shared: one player runs them, everyone sees the same ones.
  useEffect(() => {
    state.npcLink = makeNpcLink(channel);
    // And so are the restaurants: the orders, the staff and the food.
    state.foodLink = makeFoodLink(channel);
    // So are the traffic and the restaurant doors.
    state.trafficLink = makeTrafficLink(channel);
    state.doorLink = makeDoorLink(channel);
    state.liftLink = makeLiftLink(channel, { apts: () => state.roomKept?.apts ?? [], homes: () => state.roomKept?.homes ?? [] });
    return () => { state.npcLink = null; state.foodLink = null; state.trafficLink = null; state.doorLink = null; state.liftLink = null; };
  }, [state, channel]);
  const lastSent = useRef({ at: 0, body: "" });
  const lastHeld = useRef({ at: 0, body: "" });
  const lastHood = useRef("");
  const lastHorn = useRef("");
  const lastWarp = useRef(0);
  const lastKbook = useRef(""), lastKrun = useRef({ at: 0, body: "" });
  const lastWear = useRef("");
  const lastBk = useRef("");
  const lastObk = useRef("");
  const lastPillion = useRef<{ peer: string | null; off: number | null }>({ peer: null, off: null });
  const lastCars = useRef<{ at: number; body: string; hid: boolean; inside: boolean }>({ at: 0, body: "", hid: false, inside: false });
  const lastTrunkOps = useRef("");
  const lastCarHit = useRef(new Map<string, number>());
  const lastHitAt = useRef(Date.now());
  // Until this player first moves, someone found standing on their spawn point (whose position arrived late) and who
  // was here first makes them step to that person's left, as if they had spawned there.
  const spawnCheck = useRef<{ x: number; z: number; until: number } | null>(null);
  // Whether this game is open in front (else the browser pauses it, and someone else runs the shared world).
  useEffect(() => {
    const say = () => { void channel.presence({ awake: document.visibilityState === "visible" }).catch(() => {}); };
    say();
    document.addEventListener("visibilitychange", say);
    window.addEventListener("pagehide", say);
    return () => { document.removeEventListener("visibilitychange", say); window.removeEventListener("pagehide", say); };
  }, [channel]);
  // Others only see this player (body, name, the online list) once the game has loaded here and is playable.
  useEffect(() => {
    const say = () => { if (worldReady()) void channel.presence({ ready: true }).catch(() => {}); };
    say();
    return onWorldReady(say);
  }, [channel]);
  useEffect(() => {
    spawnCheck.current = { x: state.pos.x, z: state.pos.z, until: Date.now() + SPAWN_FIX_MS };
    // While arriving, others do not bump into this player, so nobody is shoved off the spawn point.
    void channel.presence({ arriving: true }).catch(() => {});
  }, [state, channel]);
  useFrame(() => {
    const now = Date.now();
    // Send at SEND_HZ, and only when something moved (an idle player costs nothing).
    if (now - lastSent.current.at >= 1000 / SEND_HZ) {
      // (The car's height as it is now, after this frame's step: the one the body stands on.)
      const ride = state.carRide, carNow = ride ? { b: ride.b, y: state.carYOf?.(ride.b) ?? ride.y } : null;
      const behind = state.pillion ? state.remoteBikes.get(state.pillion.peer) : undefined;
      // (In one's own car — getting in, sitting, getting out — the body goes out relative to the car's frame, like a
      // bike's passenger: others put it in that car as they draw it, so body and car move as one.)
      const auto = state.inAuto !== null ? state.cars[state.inAuto] : undefined;
      // (Standing in a pickup's bed, the same: relative to that truck — own "car:i", someone's "rcar:peer|i", traffic "tcar:i".)
      const bk = state.bedKey, bedRef = (() => {
        if (!bk) return null;
        if (bk.startsWith("own")) { const f = state.cars[Number(bk.slice(3))]?.view?.frame; return f ? { peer: `car:${bk.slice(3)}`, obj: f } : null; }
        if (bk.startsWith("r")) { const f = state.remoteCarFrames.get(bk.slice(1)); return f ? { peer: `rcar:${bk.slice(1)}`, obj: f } : null; }
        if (bk.startsWith("t")) { const f = state.trafficModels[Number(bk.slice(1))]; return f ? { peer: `tcar:${bk.slice(1)}`, obj: f } : null; }
        return null;
      })();
      const ref = auto?.view && (auto.seat !== null || auto.act !== null) ? { peer: `car:${state.inAuto}`, obj: auto.view.frame } : bedRef ?? (behind && state.pillion ? { peer: state.pillion.peer, obj: behind.obj } : null);
      const pose = capturePose(state.avatar, state.scooter, now, carNow, ref);
      if (pose) {
        const body = JSON.stringify([pose.b, pose.bv, pose.r, pose.s, pose.sf, pose.lk, pose.pm]);
        if (body !== lastSent.current.body) {
          lastSent.current = { at: now, body };
          void channel.presence({ pose }).catch(() => {});
        }
      }
    }
    // What's in this player's hands (for the others to draw), when it changes.
    if (now - lastHeld.current.at > 150) {
      const w = JSON.stringify(heldWire(state));
      if (w !== lastHeld.current.body) { lastHeld.current = { at: now, body: w }; void channel.presence({ held: w }).catch(() => {}); }
      else lastHeld.current.at = now;
      // What this player is wearing (clothes' piece numbers), when it changes.
      const wear = withHelmet(withUniform(withHeight(withHair(state.life.wearing, state.hairPreview ?? state.life.hair), state.life.height), state.shift?.uniform ? uniformKind(state) : null), strappedIn(state) ? state.life.kart.own?.color ?? 9 : null).join(",");
      if (wear !== lastWear.current) { lastWear.current = wear; void channel.presence({ wear }).catch(() => {}); }
      // Which motorcycle they own and its paint (others draw their bike as it).
      const bk = `${state.life.bike}|${state.life.bikePaint ?? ""}|${state.life.bikeId}`;
      if (bk !== lastBk.current) { lastBk.current = bk; void channel.presence({ bk }).catch(() => {}); }
      // Their parked motorcycles (the ones not in use), where they stand.
      const obk = state.life.bikes.length ? JSON.stringify(state.life.bikes.map((b) => ({ ...b, x: Math.round(b.x * 100) / 100, y: Math.round(b.y * 100) / 100, z: Math.round(b.z * 100) / 100, yaw: Math.round(b.yaw * 1000) / 1000 }))) : "";
      if (obk !== lastObk.current) { lastObk.current = obk; void channel.presence({ obk }).catch(() => {}); }
      // The hood: up or down, and when a pull started (others play the same swing).
      const hood = hoodWire(state);
      if (hood !== lastHood.current) { lastHood.current = hood; void channel.presence({ hood }).catch(() => {}); }
      // Going into a kart race, or moved off the track as one starts: when they're moved (server ms), so others flash
      // them out where they were and in where they're put.
      const warp = Math.max(state.raceWarp?.at ?? 0, state.warpFlash?.T ?? 0);
      if (warp && warp !== lastWarp.current) { lastWarp.current = warp; void channel.presence({ warp }).catch(() => {}); }
    }
    // Go Karts Club bookings (race ids, rented or not) when they change, and how far along a race this player is
    // (~4×/s while racing, at once when they finish), so the others count spots, see rented tracks and the standings.
    const kbook = JSON.stringify(state.life.kart.booked.map((b) => (b.rent ? (b.code ? [b.id, 1, b.code] : [b.id, 1]) : [b.id])));
    if (kbook !== lastKbook.current) { lastKbook.current = kbook; void channel.presence({ kbook }).catch(() => {}); }
    {
      const run = state.kartRace, mk = run?.me ? run.karts.find((k) => k.key === run.me) : null;
      const krun = run && mk && !run.closed ? JSON.stringify([run.id, Math.round(mk.dist * 10) / 10, mk.finished !== null ? Math.round((mk.finished - run.go) * 1000) : null]) : "";
      if (krun !== lastKrun.current.body && (now - lastKrun.current.at > 250 || krun === "" || (mk?.finished ?? null) !== null)) {
        lastKrun.current = { at: now, body: krun }; void channel.presence({ krun }).catch(() => {});
      }
    }
    // The horn: sounding or not (sent as soon as it changes, so others hear it with you).
    const horn = hornNow(state) ?? "";
    if (horn !== lastHorn.current) { lastHorn.current = horn; void channel.presence({ horn }).catch(() => {}); }
    // This player's cars (where, doors, wheels, lights) ~10×/s while they change, and whether they sit hidden in one.
    if (now - lastCars.current.at > 100) {
      const w = JSON.stringify(carsWire(state)), hid = hiddenInCar(state), inside = state.inAuto !== null;
      if (w !== lastCars.current.body || hid !== lastCars.current.hid || inside !== lastCars.current.inside) {
        lastCars.current = { at: now, body: w, hid, inside };
        void channel.presence({ cars: w, carHid: hid, inCar: inside }).catch(() => {});
      } else lastCars.current.at = now;
    }
    // Things put in / taken out of others' boots: requests kept in presence 8 s, applied once by the boot's owner.
    const tnow = Date.now();
    if (state.trunkOps.some((o) => tnow - o.at > 8000)) state.trunkOps = state.trunkOps.filter((o) => tnow - o.at <= 8000);
    const tops = state.trunkOps.length ? JSON.stringify(state.trunkOps) : "";
    if (tops !== lastTrunkOps.current) { lastTrunkOps.current = tops; void channel.presence({ trunkOps: tops }).catch(() => {}); }
    // Riding behind someone (whose bike), and, riding with someone behind, when this rider asked them to get off.
    const pillion = state.pillion?.peer ?? null, pillionOff = state.pillionOffAt;
    if (pillion !== lastPillion.current.peer || pillionOff !== lastPillion.current.off) {
      lastPillion.current = { peer: pillion, off: pillionOff };
      void channel.presence({ pillion, pillionOff }).catch(() => {});
    }
    // Take in new poses, drop players who left, and hand their bodies to the local collision.
    const present = new Set<string>();
    const others: OtherBody[] = [];
    const bikes: OtherBike[] = [];
    const cars = new Map<string, CarWire[]>();
    const ownBikes = new Map<string, ParkedBike[]>();
    const me0 = channel.peers().find((p) => p.sameTab)?.peer;
    state.myUid = channel.peers().find((p) => p.sameTab)?.by ?? null;
    let passenger: string | null = null;
    for (const peer of remotePeers(channel.peers())) {
      present.add(peer.peer);
      let remote = remotes.get(peer.peer);
      if (!remote) remotes.set(peer.peer, (remote = { buffer: new PoseBuffer(), presence: null }));
      if (peer.presence !== remote.presence) {
        remote.presence = peer.presence;
        if (isPoseWire(peer.presence["pose"])) remote.buffer.push(peer.presence["pose"], now);
      }
      const at = remote.buffer.sample(now);
      // (Whoever rides behind this player, and whoever this player rides behind, are part of the same bike: no bumping.)
      const ridesWithMe = me0 !== undefined && peer.presence["pillion"] === me0;
      if (ridesWithMe) passenger = peer.peer;
      // (Their cars, drawn and solid here; someone in a car isn't a body to bump into.)
      const carsRaw = peer.presence["cars"];
      let carRows: unknown = null; try { carRows = typeof carsRaw === "string" ? JSON.parse(carsRaw) : null; } catch { carRows = null; }
      if (isCarWire(carRows) && carRows.length) cars.set(peer.peer, carRows);
      // (Which bike each player brought, so a room bike needs that bike's key.)
      const bkRaw = peer.presence["bk"];
      if (peer.by && typeof bkRaw === "string") state.bikeIds.set(peer.by, bkRaw.split("|")[2] ?? "");
      const obkRaw = peer.presence["obk"];
      if (typeof obkRaw === "string" && obkRaw) { try { const list = readBikes(JSON.parse(obkRaw)); if (list.length) ownBikes.set(peer.peer, list); } catch { /* ignore */ } }
      const topsRaw = peer.presence["trunkOps"];
      if (me0 && typeof topsRaw === "string" && topsRaw) {
        try { const list = JSON.parse(topsRaw) as unknown; if (Array.isArray(list)) for (const o of list) if (isTrunkOp(o) && o.to === me0) applyTrunkOp(state, o); } catch { /* ignore */ }
      }
      if (at && at.b.bv === 1 && peer.presence["inCar"] !== true && peer.presence["arriving"] !== true && !ridesWithMe && state.pillion?.peer !== peer.peer) {
        const ax = at.a.b[0]!, az = at.a.b[2]!, bx = at.b.b[0]!, bz = at.b.b[2]!;
        others.push({ x: ax + (bx - ax) * at.t, z: az + (bz - az) * at.t, r: at.b.sf & 1 ? RIDER_RADIUS : BODY_RADIUS, id: peer.peer });
      }
      if (at && (at.b.sf & 4) && !(at.b.sf & 1)) {
        const [x, , z, qx, qy, qz, qw] = at.b.s;
        if (x !== undefined && z !== undefined && qx !== undefined && qy !== undefined && qz !== undefined && qw !== undefined) {
          const { y: yaw, z: lean } = bikeTilt.setFromQuaternion(bikeQuat.set(qx, qy, qz, qw), "YXZ");
          const fallen = Math.abs(lean) > 1;
          const held = peer.presence["bike"];
          if (typeof held === "string") bikes.push({ id: held, box: scooterFootprint(x, z, yaw, fallen, lean < 0 ? 1 : -1), fallen });
        }
      }
    }
    for (const id of remotes.keys()) if (!present.has(id)) remotes.delete(id);
    readKartPeers(state, channel.peers().filter((p) => !p.sameTab && present.has(p.peer)));

    // Crashing into another player at speed knocks them down too: tell them; and hear when it happens to us.
    for (const impact of state.impacts) {
      if (impact.kind === "player") void channel.presence({ hit: { peer: impact.id, at: now, direction: impact.direction, speed: impact.speed } }).catch(() => {});
      // (A car crash into another player's car: the knock their car takes, worked out here.)
      if (impact.kind === "car") void channel.presence({ carHit: { peer: impact.id, i: impact.i, at: now, vx: impact.vx, vz: impact.vz, spin: impact.spin, mph: impact.mph } }).catch(() => {});
    }
    state.impacts = state.impacts.filter((impact) => impact.kind !== "player" && impact.kind !== "car");
    const me = channel.peers().find((p) => p.sameTab)?.peer;
    for (const peer of remotePeers(channel.peers())) {
      const hit = readHit(peer.presence["hit"]);
      if (!hit || hit.peer !== me || hit.at <= lastHitAt.current) continue;
      lastHitAt.current = hit.at;
      knockedByPlayer(state, hit.direction, hit.speed, Math.floor(Math.random() * 1e8));
    }
    for (const peer of remotePeers(channel.peers())) {
      const c = peer.presence["carHit"] as { peer?: unknown; i?: unknown; at?: unknown; vx?: unknown; vz?: unknown; spin?: unknown; mph?: unknown } | undefined;
      if (!c || c.peer !== me || typeof c.at !== "number" || typeof c.i !== "number" || typeof c.vx !== "number" || typeof c.vz !== "number") continue;
      const k = `${peer.peer}`;
      const seen = lastCarHit.current.get(k);
      if (seen !== undefined ? seen >= c.at : Math.abs(now - c.at) > 3000) { lastCarHit.current.set(k, Math.max(seen ?? 0, c.at)); continue; }
      lastCarHit.current.set(k, c.at);
      carKnocked(state, c.i, c.vx, c.vz, typeof c.spin === "number" ? c.spin : 0, typeof c.mph === "number" ? c.mph : 0);
    }
    state.others = others;
    state.otherBikes = bikes;
    state.remoteCars = cars;
    state.remoteOwnBikes = ownBikes;
    state.myPassenger = passenger;
    state.myPeer = me0 ?? null;
    if (!passenger) state.pillionOffAt = null;

    const check = spawnCheck.current;
    if (check) {
      const p = state.pos;
      // Others draw this player a moment in the past, so stay "arriving" until they have seen the final spot.
      const settle = () => { spawnCheck.current = null; window.setTimeout(() => { void channel.presence({ arriving: null }).catch(() => {}); }, RENDER_DELAY_MS * 5); };
      // Only the player's own input counts as moving: bumps from the person standing here do not.
      if (now > check.until || state.keys.size > 0 || state.scooter.riding || state.scooter.action || state.bench) settle();
      else {
        const earlier = remotePeers(channel.peers()).flatMap((peer): Standing[] => {
          const pose = peer.presence["pose"], at = isPoseWire(pose) ? standingFromPose(pose) : null;
          const since = peer.presence["joinedAt"];
          return at && typeof since === "number" && since < joinedAt ? [at] : [];
        });
        const to = spawnBeside({ x: check.x, z: check.z }, earlier);
        if (to.x !== check.x || to.z !== check.z) {
          const dx = to.x - p.x, dz = to.z - p.z;
          p.x = to.x; p.z = to.z;
          if (!state.scooter.fallen && !state.scooter.action) { state.scooter.pos.x += dx; state.scooter.pos.z += dz; }
          settle();
        }
      }
    }
  });
  useEffect(() => () => { state.others = []; state.otherBikes = []; state.myPeer = null; state.myPassenger = null; state.pillion = null; state.remoteBikes.clear(); state.remoteCars = new Map(); state.remoteOwnBikes = new Map(); state.myUid = null; }, [state]);

  return <><FurnitureSync state={state} channel={channel} /><HospitalSync state={state} channel={channel} /><GateSync state={state} channel={channel} /><GymSync state={state} channel={channel} /><HandOver state={state} channel={channel} /><CarLend state={state} channel={channel} /><GrocerySync state={state} channel={channel} />{ids.map((entry) => {
    const [id = "", uid = ""] = entry.split(" ");
    return <RemoteAvatar key={entry} id={id} uid={uid} creator={uid !== "" && uid === creator} remotes={remotes} state={state} />;
  })}</>;
}

const RemoteAvatar = memo(function RemoteAvatar({ id, uid, creator, remotes, state }: { id: string; uid: string; creator: boolean; remotes: RemotePlayers; state: GameState }) {
  const [profile, setProfile] = useState<{ username: string | null; name: string | null; gender: Gender | null }>({ username: null, name: null, gender: null });
  useEffect(() => {
    let live = true, retry: number | undefined;
    // Keep trying until the profile loads, so nobody is left without a name label after a network hiccup.
    const load = (delay: number) => {
      if (!uid) return;
      void playerOf(uid).then((p) => {
        if (!live) return;
        if (p.username) setProfile(p); else retry = window.setTimeout(() => load(Math.min(delay * 2, 15000)), delay);
      }).catch(() => { if (live) retry = window.setTimeout(() => load(Math.min(delay * 2, 15000)), delay); });
    };
    load(1000);
    return () => { live = false; window.clearTimeout(retry); };
  }, [uid]);
  // (The name label follows their name live: a rename shows at once.)
  const name = useLiveName(uid, profile.name ?? profile.username ?? "") || null, color = bodyColor(profile.gender), plus = useLivePlus(uid);
  useEffect(() => { if (name) state.peerNames.set(id, name); }, [state, id, name]);
  const body = useBodyRig();
  // Food this player holds is drawn in their hands.
  useEffect(() => { state.remoteRigs.set(id, body); return () => { if (state.remoteRigs.get(id) === body) state.remoteRigs.delete(id); state.remoteBikes.delete(id); }; }, [state, id, body]);
  const rig = useRef<RemoteRig>({ body: [], ragdoll: Array(RAGDOLL_PART_COUNT).fill(null), scooter: null, front: null });
  const look = useMemo<ScooterLook>(() => ({ darkness: 0, scooter: { riding: false, steering: 0, braking: false } }), []);
  const ragdollMat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.72 }), [color]);
  const group = useRef<THREE.Group>(null);
  const lastAt = useRef<ReturnType<NonNullable<ReturnType<typeof remotes.get>>["buffer"]["sample"]>>(null);
  // Their horn, heard here quieter the further away they are.
  const horn = useMemo(() => new HornVoice(), []);
  useEffect(() => () => horn.stop(), [horn]);
  const hornAt = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const h = remotes.get(id)?.presence?.["horn"], kind = h === "car" || h === "bike" ? h : null, root = rig.current.body[0];
    if (!kind || !root || !group.current?.visible) { horn.set(null); return; }
    root.getWorldPosition(hornAt);
    horn.set(kind, hornLoud(hornAt.distanceTo(camera.position)));
  });

  useFrame(() => {
    const remote = remotes.get(id);
    lastAt.current = null;
    const at = remote?.buffer.sample(Date.now());
    // (Seen in their car too: the body always shows, sitting in it.)
    if (group.current) group.current.visible = !!at;
    if (!at) return;
    rig.current.body = BODY_PARTS.map((part) => body[part].current);
    applyPose(rig.current, at.a, at.b, at.t);
    lastAt.current = at;
    // This player's bike, for anyone who wants to ride behind them.
    const bikeObj = rig.current.scooter;
    if (bikeObj && remote) {
      let passenger: string | null = null;
      for (const [pid, r] of remotes) if (r.presence?.["pillion"] === id) passenger = pid;
      if (state.pillion?.peer === id) passenger = "me";
      const dt = (at.b.ts - at.a.ts) / 1000, sp = dt > 0 ? Math.hypot(at.b.s[0]! - at.a.s[0]!, at.b.s[2]! - at.a.s[2]!) / dt : 0;
      const off = remote.presence?.["pillionOff"];
      state.remoteBikes.set(id, { obj: bikeObj, model: look.life?.bike ?? "scooter", riding: (at.b.sf & 5) === 5, rider: body, passenger, down: at.b.bv === 0, speed: sp, askOff: typeof off === "number" ? off : null });
    }    // In an elevator car: standing in this player's own copy of it (the same height above its floor as they sent),
    // so everyone in it moves together with it here, however late their poses arrive.
    const root = rig.current.body[0];
    if (root && at.b.lk !== undefined && at.b.ly !== undefined) {
      const here = state.carYOf?.(at.b.lk) ?? null;
      if (here !== null) {
        const sentCar = at.a.lk === at.b.lk && at.a.ly !== undefined ? THREE.MathUtils.lerp(at.a.ly, at.b.ly, at.t) : at.b.ly;
        root.position.y += here - sentCar;
      }
    }
    look.darkness = state.darkness;
    const bk = remote?.presence?.["bk"], [bkId, bkPaint] = typeof bk === "string" ? bk.split("|") : ["scooter", ""];
    look.life = { bike: bkId || "scooter", bikePaint: bkPaint || null };
    look.scooter.speed = state.remoteBikes.get(id)?.speed ?? 0;
    look.scooter.riding = (at.b.sf & 1) === 1;
    look.scooter.braking = (at.b.sf & 2) === 2;
    look.scooter.steering = THREE.MathUtils.lerp(at.a.s[7] ?? 0, at.b.s[7] ?? 0, at.t); // The model steers its own front wheel from this.
  });

  // Riding on someone's bike or in a car (or its bed): placed on it as it's drawn here — after every vehicle has
  // moved this frame, so the body never lags behind it (a frame late it slid back as the car sped up).
  useFrame(() => {
    const at = lastAt.current;
    if (!at || !group.current?.visible) return;
    const root0 = rig.current.body[0];
    if (root0 && at.b.pb) {
      const me = state.myPeer, pb = at.b.pb;
      const rc = pb.startsWith("rcar:") ? pb.slice(5) : null, rcBar = rc ? rc.lastIndexOf("|") : -1;
      const under = pb.startsWith("car:") ? state.remoteCarFrames.get(`${id}|${pb.slice(4)}`)
        : rc ? (rc.slice(0, rcBar) === me ? state.cars[Number(rc.slice(rcBar + 1))]?.view?.frame : state.remoteCarFrames.get(rc))
        : pb.startsWith("tcar:") ? state.trafficModels[Number(pb.slice(5))] ?? undefined
        : pb === me ? state.avatar.scooter[0] : state.remoteBikes.get(pb)?.obj;
      if (under) onBikeHere(root0, at.a, at.b, at.t, under);
    }
  }, 0.55);

  return <>
  <RemoteWarp group={group} root={() => body.root.current} wire={() => { const w = remotes.get(id)?.presence?.["warp"]; return typeof w === "number" ? w : undefined; }} />
  <group ref={group} visible={false}>
    <CharacterBody rig={body} color={color} />
    {name && <NameLabel name={name} crown={creator} plus={plus} follow={() => body.root.current} />}
    <RemoteHeld id={id} remotes={remotes} body={body} />
    <BagRig rig={body} look={() => remoteBagLook(remotes.get(id)?.presence?.["held"])} />
    <RagdollMeshes mat={ragdollMat} groupRef={(i, el) => { rig.current.ragdoll[i] = el; }} />
    <Outfit rig={body} worn={() => wornOf(remotes.get(id)?.presence?.["wear"])} ragdoll={() => rig.current.ragdoll} />
    <RemoteHood rig={body} worn={() => wornOf(remotes.get(id)?.presence?.["wear"])} wire={() => { const h = remotes.get(id)?.presence?.["hood"]; return typeof h === "string" ? h : undefined; }} />
    <group ref={(el) => { rig.current.scooter = el; }}>
      <ScooterModel state={look} headlight={false} frontRef={(el) => { rig.current.front = el; }} />
    </group>
  </group>
  </>;
});

/** What another player holds, in their hands as they move: the thing in each hand, the grocery bag, the store basket. */
/** Another player's Bell Mall things from their `held` wire (no bag move: the bag just changes over). */
const bagLooks = new Map<string, BagLook>();
function remoteBagLook(raw: unknown): BagLook {
  if (typeof raw !== "string") return NO_BAGS;
  const got = bagLooks.get(raw);
  if (got) return got;
  let look = NO_BAGS;
  try { const m = (JSON.parse(raw) as HeldWire).ml; if (m) { const r = m[0] ?? null, open = !!r && r.endsWith("+"); look = { r: open ? r!.slice(0, -1) : r, l: m[1] ?? null, bag: m[2] ?? null, cs: m[3] ?? null, csT: 9, watch: m[4] ?? null, move: null, open }; } } catch { /* */ }
  if (bagLooks.size > 64) bagLooks.clear();
  bagLooks.set(raw, look);
  return look;
}
function RemoteHeld({ id, remotes, body }: { id: string; remotes: RemotePlayers; body: ReturnType<typeof useBodyRig> }) {
  const looks0 = useLooks();
  const looks = useMemo(() => Object.assign({}, looks0, { basket: new THREE.MeshStandardMaterial({ color: "#d62f3a", roughness: 0.55 }) }), [looks0]);
  const [held, setHeld] = useState<HeldWire>({ r: null, l: null, bag: -1, bk: null });
  const raw = useRef(""), drinkStart = useRef<number | null>(null);
  const rG = useRef<THREE.Group>(null), lG = useRef<THREE.Group>(null), bagG = useRef<THREE.Group>(null), bkG = useRef<THREE.Group>(null);
  const tmp = useMemo(() => ({ e: new THREE.Euler(), q: new THREE.Quaternion() }), []);
  useFrame(() => {
    const w = remotes.get(id)?.presence?.["held"];
    if (typeof w === "string" && w !== raw.current) { raw.current = w; try { setHeld(JSON.parse(w) as HeldWire); } catch { /* */ } }
    const root = body.root.current, foreR = body.foreR.current, foreL = body.foreL.current;
    if (!root) return;
    const yaw = tmp.e.setFromQuaternion(root.getWorldQuaternion(tmp.q), "YXZ").y;
    const place = (g: THREE.Group | null, fore: THREE.Object3D | null, kind: string | null, turn = 0) => {
      if (!g || !fore) return;
      fore.updateWorldMatrix(true, false); handWorld(fore, g.position);
      let tipX = 0;
      if (kind === "phone") { tipX = -0.55; turn = Math.PI; g.position.y += 0.05; }
      if (kind === "key") { tipX = Math.PI / 2; g.position.x += Math.sin(yaw) * 0.035; g.position.z += Math.cos(yaw) * 0.035; g.position.y -= 0.01; }
      if (kind === "water" || kind === "bottle" || kind === "orangeJuice" || kind === "appleJuice" || kind === "empty:orangeJuice" || kind === "empty:appleJuice") g.position.y -= 0.07;
      if (kind === "cola" || kind === "lemonSoda" || kind === "energy" || kind === "can") g.position.y -= 0.05;
      g.rotation.set(tipX, yaw + turn, 0, "YXZ");
      g.scale.setScalar(kind === "key" ? 1.7 : 1);
    };
    place(rG.current, foreR, held.r);
    place(lG.current, foreL, held.l);
    // Drinking: tipped back to their face, the opening at the lips (timed from when it started here).
    if (held.dr) { drinkStart.current ??= performance.now() / 1000; } else drinkStart.current = null;
    const head = body.head.current, dg = held.dr === "l" ? lG.current : held.dr === "r" ? rG.current : null, dk = held.dr === "l" ? held.l : held.r;
    if (dg && head && dk && drinkStart.current !== null) tipToMouth(dg, dk, head, yaw, drinkTip(performance.now() / 1000 - drinkStart.current));
    if (bagG.current && foreL) { foreL.updateWorldMatrix(true, false); handWorld(foreL, bagG.current.position); bagG.current.rotation.set(0, yaw, 0); }
    if (bkG.current && foreR) { foreR.updateWorldMatrix(true, false); handWorld(foreR, bkG.current.position); bkG.current.rotation.set(0, yaw + Math.PI / 2, 0); }
  });
  const basketItems = useMemo<InBasket[]>(() => (held.bk ?? []).map(([kind, x, y, z, rot]) => ({ kind: kind as InBasket["kind"], x, y, z, rot })), [held.bk]);
  return <>
    {held.r && !held.bk && <group ref={rG}><ItemModel kind={held.r as Thing} looks={looks} empty={held.r === "bottle"} /></group>}
    {held.l && held.bag < 0 && <group ref={lG}><ItemModel kind={held.l as Thing} looks={looks} empty={held.l === "bottle"} /></group>}
    {held.bag >= 0 && <group ref={bagG}><GroceryBagModel items={held.bag} looks={looks} /></group>}
    {held.bk && <group ref={bkG}><Basket looks={looks} items={basketItems} /></group>}
  </>;
}

/** Others' Go Karts Club bookings and race progress (presence `kbook`, `krun`) into state.kartPeers. A race each one
 * was booked for is remembered (`seen`, rented or not) until it's over, since their booking goes as it starts. */
function readKartPeers(state: GameState, peers: { peer: string; presence: Record<string, unknown> }[]) {
  const live = new Set<string>(), cur = raceNow(state.elapsed);
  for (const peer of peers) {
    live.add(peer.peer);
    const old = state.kartPeers.get(peer.peer);
    const entry = old ?? { name: state.peerNames.get(peer.peer) ?? "Player", booked: [], seen: {}, run: null };
    entry.name = state.peerNames.get(peer.peer) ?? entry.name;
    let booked: { id: string; rent: boolean; code?: string }[] = [];
    try {
      const raw = peer.presence["kbook"], list = typeof raw === "string" && raw ? JSON.parse(raw) as unknown : [];
      if (Array.isArray(list)) booked = list.filter((b): b is [string, number?, string?] => Array.isArray(b) && typeof b[0] === "string" && /^\d+:[0-2]$/.test(b[0])).map((b) => ({ id: b[0], rent: b[1] === 1, ...(b[1] === 1 && typeof b[2] === "string" && /^[A-Z0-9]{4}$/.test(b[2]) ? { code: b[2] } : {}) }));
    } catch { booked = []; }
    entry.booked = booked;
    for (const b of booked) entry.seen[b.id] = b.rent;
    // (Forget races that are over.)
    for (const id of Object.keys(entry.seen)) if (state.elapsed > raceAt(id) + raceLength() + RESULTS + 5 && !(cur && cur.id === id)) delete entry.seen[id];
    let run: { id: string; dist: number; fin: number | null } | null = null;
    try {
      const raw = peer.presence["krun"], r = typeof raw === "string" && raw ? JSON.parse(raw) as unknown : null;
      if (Array.isArray(r) && typeof r[0] === "string" && typeof r[1] === "number") run = { id: r[0], dist: r[1], fin: typeof r[2] === "number" ? r[2] : null };
    } catch { run = null; }
    entry.run = run;
    state.kartPeers.set(peer.peer, entry);
  }
  for (const id of state.kartPeers.keys()) if (!live.has(id)) state.kartPeers.delete(id);
}
