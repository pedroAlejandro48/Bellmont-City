// Bellmont Motors in the world: its lot (asphalt, painted bays, the driveway and its ramp, four tall LED poles, the
// pylon sign), one of every model on display with a price card, and the sale — asked for at the desk (ShopPanel's
// dealer panel sets state.dealerAsk), paid (in full or the first of the 30-day payments), the car waiting on the
// spot by the driveway, and the salesperson handing the key over the desk (the key drawn moving between the hands,
// the buyer's right hand taking it and putting it in the pocket: the inventory).

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import { DEALER, SIDEWALK_H, floorHeight, timeInfo, type City } from "../config";
import { Instances, LotPole, groundRect, makeLotMats, rampGeo } from "../Lots";
import { toWorld, worldYaw } from "../restaurantRoom";
import { venueService } from "../venueRoom";
import { buyBike, buyCar, carKeyOf } from "../life";
import { TRAILER_PRICE, towsTrailer } from "./trailer";
import { addItem } from "../inventory";
import { toast, type GameState } from "../state";
import { carHulls, carSpec, trafficCar } from "./carModel";
import { bikeModel } from "./bikeModel";
import { ModelPart } from "../Model";
import { Baked } from "../Baked";
import { farShape, mergeColored } from "../mergeModel";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FOR_SALE, HAND, dealerShow, financePlan, forSale, handOver } from "./dealer";

const CAR_GROUPS = (0x0008 << 16) | (0xffff & ~0x0004);
const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
const near = (city: City) => city.blocks.some((b) => Math.abs(b.x - DEALER.office.x) < 30 && Math.abs(b.z - DEALER.office.z) < 30);
const cars = FOR_SALE.filter((v) => v.kind === "car"), bikes = FOR_SALE.filter((v) => v.kind === "bike");

/** A display's price card: the name, the class, the price and the 30-day payment. */
function cardTexture(v: (typeof FOR_SALE)[number]) {
  const c = document.createElement("canvas"); c.width = 320; c.height = 200;
  const g = c.getContext("2d")!, plan = financePlan(v.price);
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 320, 200);
  g.fillStyle = "#c8102e"; g.fillRect(0, 0, 320, 14);
  g.fillStyle = "#1f2a44"; g.textAlign = "center";
  g.font = "800 40px Arial, sans-serif"; g.fillText(v.name, 160, 62);
  g.font = "500 22px Arial, sans-serif"; g.fillStyle = "#5a6270"; g.fillText(v.cls, 160, 92);
  g.font = "900 46px Arial, sans-serif"; g.fillStyle = "#c8102e"; g.fillText(money(v.price), 160, 146);
  g.font = "600 21px Arial, sans-serif"; g.fillStyle = "#1f2a44"; g.fillText(`or ${money(plan.each)} / 30 days`, 160, 182);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function pylonTexture() {
  const c = document.createElement("canvas"); c.width = 512; c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c8102e"; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = "#ffffff"; g.lineWidth = 8; g.strokeRect(14, 14, 484, 228);
  g.fillStyle = "#ffffff"; g.textAlign = "center"; g.textBaseline = "middle";
  g.font = "900 78px Arial Black, Arial, sans-serif"; g.fillText("BELLMONT", 256, 100);
  g.font = "800 58px Arial, sans-serif"; g.fillText("MOTORS", 256, 176);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

export function Dealer({ city, state }: { city: City; state: GameState }) {
  const shown = useMemo(() => near(city), [city]);
  // (The lot is built once, behind the loading sign, and stays mounted — only hidden while it's out of the
  // neighbourhood: building and baking it when it first came near froze the game for a moment mid-play.)
  useDealerSale(state);
  return <>
    <DisplaySolids state={state} />
    <group visible={shown}><DealerLot state={state} /></group>
    <HandedKey state={state} />
  </>;
}

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
const at = (x: number, y: number, z: number, sx: number, sz: number) => m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, 0, 0)), new THREE.Vector3(sx, 1, sz)).clone();

const FAR_LOT = 55;
type LotModel = { v: (typeof cars)[number] | (typeof bikes)[number]; spot: { x: number; z: number; yaw: number }; group: THREE.Group; front: number };
const lotCache: { models?: LotModel[]; cards?: THREE.MeshStandardMaterial[]; far?: { geometry: THREE.BufferGeometry | null; mid: THREE.Vector3; mat: THREE.MeshStandardMaterial } } = {};

function DealerLot({ state }: { state: GameState }) {
  const mats = useMemo(() => makeLotMats(), []);
  const pylon = useMemo(() => new THREE.MeshStandardMaterial({ map: pylonTexture(), roughness: 0.5, emissive: "#ffffff", emissiveMap: null, emissiveIntensity: 0 }), []);
  const built = useMemo(() => {
    const y = SIDEWALK_H + 0.006, lines: THREE.Matrix4[] = [];
    // Bay lines either side of every display (cars 5.2 m long bays, bikes 2.2 m).
    for (const [list, half, len] of [[DEALER.cars.slice(0, 10), 1.575, 5.4], [DEALER.bikes, 0.95, 2.4]] as const)
      for (const s of list) for (const k of [-1, 1]) lines.push(at(s.x + k * half, y + 0.003, s.z, 0.1, len));
    return {
      paved: DEALER.paved.map((r) => groundRect(r.x0, r.x1, r.z0, r.z1, y)),
      drive: groundRect(DEALER.drive.x0, DEALER.drive.x1, DEALER.drive.z0, DEALER.drive.z1, y),
      ramp: rampGeo(DEALER.ramp), lines,
    };
  }, []);
  const unit = useMemo(() => new THREE.BoxGeometry(1, 0.008, 1), []);
  // (Built once and kept: driving past the lot mounts it again and again, and rebuilding every model and its far
  // copy each time stalled the game for most of a second.)
  const models = useMemo(() => (lotCache.models ??= [
    ...cars.map((v, i) => ({ v, spot: DEALER.cars[i]!, group: lightsOff(trafficCar(v.id, v.color, false).group), front: carSpec(v.id).L / 2 + 0.55 })),
    ...bikes.map((v, i) => ({ v, spot: DEALER.bikes[i]!, group: lightsOff(bikeModel(v.id, v.color).group), front: 1.35 })),
  ]), []);
  const cards = useMemo(() => (lotCache.cards ??= models.map((m) => new THREE.MeshStandardMaterial({ map: cardTexture(m.v), roughness: 0.6 }))), [models]);
  // From afar the display vehicles are one thinned vertex-coloured mesh (like far traffic): the full Blender
  // models are only drawn within FAR_LOT of the lot's middle.
  const far = useMemo(() => lotCache.far ??= (() => {
    const parts: THREE.BufferGeometry[] = [], m4 = new THREE.Matrix4();
    for (const m of models) {
      const g = mergeColored(m.group); if (!g) continue;
      const thin = farShape(g); thin.applyMatrix4(m4.makeRotationY(m.spot.yaw - Math.PI / 2).setPosition(m.spot.x, SIDEWALK_H, m.spot.z)); parts.push(thin);
    }
    const geometry = parts.length ? mergeGeometries(parts) : null; parts.forEach((p) => p.dispose());
    const all = [...DEALER.cars, ...DEALER.bikes], mid = new THREE.Vector3(all.reduce((a, p) => a + p.x, 0) / all.length, 0, all.reduce((a, p) => a + p.z, 0) / all.length);
    return { geometry, mid, mat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.25 }) };
  })(), [models]);
  const nearRef = useRef<THREE.Group>(null), farRef = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    const close = camera.position.distanceTo(far.mid) < FAR_LOT || !far.geometry;
    if (nearRef.current) nearRef.current.visible = close;
    if (farRef.current) farRef.current.visible = !close;
  });
  useFrame(() => { const d = state.darkness; mats.led.emissiveIntensity = d * 5; mats.glow.opacity = d * 0.85; pylon.emissiveIntensity = d * 0.5; pylon.emissiveMap = pylon.map; });
  const sx = DEALER.drive.x1 + 1.2, sz = DEALER.drive.z0 - 0.6;
  return <group name="perf:dealer">
    {built.paved.map((g, i) => <mesh key={i} geometry={g} material={mats.asphalt} receiveShadow />)}
    <mesh geometry={built.drive} material={mats.ramp} receiveShadow />
    <mesh geometry={built.ramp} material={mats.ramp} receiveShadow />
    <Instances geo={unit} mat={mats.paint} list={built.lines} />
    {DEALER.poles.map((p, i) => <LotPole key={i} x={p.x} z={p.z} face={p.face} mats={mats} />)}
    {far.geometry && <mesh ref={farRef} geometry={far.geometry} material={far.mat} castShadow receiveShadow visible={false} />}
    <group ref={nearRef}><Baked deps={[models, cards]}>{models.map((m, i) => {
      const fx = Math.sin(m.spot.yaw), fz = Math.cos(m.spot.yaw);
      return <group key={m.v.id}>
        <group position={[m.spot.x, SIDEWALK_H, m.spot.z]} rotation-y={m.spot.yaw - Math.PI / 2}><primitive object={m.group} /></group>
        {/* (The card on a little stand in front of the nose, facing the aisle.) */}
        <group position={[m.spot.x + fx * m.front, SIDEWALK_H, m.spot.z + fz * m.front]} rotation-y={m.spot.yaw}>
          <ModelPart file="lifekit" node="priceStand" mats={{ pole: mats.pole, edge: mats.edge, card: cards[i]! }} />
        </group>
      </group>;
    })}</Baked></group>
    {/* The pylon by the driveway: BELLMONT MOTORS on both faces, read from either way along the street. */}
    <group position={[sx, SIDEWALK_H, sz]}>
      <ModelPart file="lifekit" node="pylon" mats={{ pole: mats.pole, edge: mats.edge, pylon }} />
    </group>
  </group>;
}

/** Each display's price card on its stand, as a footprint (the card's width across, a little depth): solid to people
 * on foot and to the physics, like the vehicles. */
let STANDS: { x: number; z: number; hx: number; hz: number; yaw: number }[] | null = null;
function priceStands() {
  return STANDS ??= [
    ...cars.map((v, i) => [DEALER.cars[i]!, carSpec(v.id).L / 2 + 0.55] as const),
    ...bikes.map((_, i) => [DEALER.bikes[i]!, 1.35] as const),
  ].map(([s, front]) => ({ x: s.x + Math.sin(s.yaw) * front, z: s.z + Math.cos(s.yaw) * front, hx: 0.33, hz: 0.16, yaw: s.yaw }));
}

/** The displays are solid: their footprints for people on foot and traffic, and their real shapes for cars and
 * ragdolls (the same hulls as a car of that model). */
function DisplaySolids({ state }: { state: GameState }) {
  const { world, rapier } = useRapier();
  useEffect(() => {
    const bodies = [
      ...cars.map((v, i) => {
        const s = DEALER.cars[i]!, body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(s.x, SIDEWALK_H, s.z).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, s.yaw - Math.PI / 2, 0))));
        for (const h of carHulls(carSpec(v.id))) { const d = rapier.ColliderDesc.convexHull(h); if (d) world.createCollider(d.setCollisionGroups(CAR_GROUPS), body); }
        return body;
      }),
      ...DEALER.bikes.map((s) => { const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(s.x, SIDEWALK_H + 0.5, s.z)); world.createCollider(rapier.ColliderDesc.cuboid(0.22, 0.5, 1.0), body); return body; }),
      // The price cards on their stands.
      (() => { const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(DEALER.drive.x1 + 1.2, SIDEWALK_H + 2.5, DEALER.drive.z0 - 0.6)); world.createCollider(rapier.ColliderDesc.cuboid(0.15, 2.5, 0.15), body); return body; })(),
      ...priceStands().map((b) => { const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(b.x, SIDEWALK_H + 0.55, b.z).setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, b.yaw, 0)))); world.createCollider(rapier.ColliderDesc.cuboid(b.hx, 0.55, b.hz), body); return body; }),
    ];
    return () => { for (const b of bodies) try { if (b.isValid()) world.removeRigidBody(b); } catch { /* the world is gone */ } };
  }, [world, rapier]);
  useFrame(() => {
    // (Added after Cars rebuilt the list for this frame.)
    cars.forEach((v, i) => { const s = DEALER.cars[i]!, c = carSpec(v.id); state.carBoxes.push({ x: s.x, z: s.z, hx: c.W / 2, hz: c.L / 2 + 0.03, yaw: s.yaw }); });
    for (const s of DEALER.bikes) state.carBoxes.push({ x: s.x, z: s.z, hx: 0.25, hz: 1.0, yaw: s.yaw });
    for (const b of priceStands()) state.carBoxes.push(b);
  }, -0.97);
  return null;
}

/** Where the bought car waits: the spot by the driveway, or the next one along if something's standing on it. */
function freeSpot(state: GameState) {
  const s = DEALER.spawn;
  for (const dx of [0, 6.5, 13]) {
    const x = s.x + dx, z = s.z;
    if (!state.carBoxes.some((b) => Math.hypot(b.x - x, b.z - z) < 3.4)) return { x, z, yaw: s.yaw };
  }
  return { x: s.x, z: s.z, yaw: s.yaw };
}
/** Where a bought motorcycle waits: along the driveway's spot, clear of cars and of your other bikes. */
function bikeSpot(state: GameState, more: { x: number; z: number }[] = []) {
  const s = DEALER.spawn, taken = [...state.life.bikes, ...more, ...(state.scooter.id === "own" ? [state.scooter.pos] : [])];
  for (const dx of [0, 1.6, 3.2, 4.8, 6.4, 8, 9.6, 11.2, 12.8]) {
    const x = s.x + dx, z = s.z;
    if (!state.carBoxes.some((b) => Math.hypot(b.x - x, b.z - z) < 2.6) && !taken.some((b) => Math.hypot(b.x - x, b.z - z) < 1.4)) return { x, z, yaw: s.yaw };
  }
  return { x: s.x, z: s.z, yaw: s.yaw };
}
const newId = () => Math.random().toString(36).slice(2, 10);

function useDealerSale(state: GameState) {
  const own = useRef(false);
  useFrame(() => {
    const inter = state.interior, room = inter?.phase === "inside" ? state.rooms.get(inter.key) : undefined;
    const ask = state.dealerAsk;
    if (ask) {
      state.dealerAsk = null;
      const v = forSale(ask.id);
      if (v && v.kind === "bike" && room?.venue === "dealer" && !state.dealerDeal) {
        // A motorcycle: it becomes the bike you use, its key goes in your inventory and it waits by the driveway; the
        // bike you had stays parked where it is (in a room, where you have no bike of your own out, by the driveway too).
        const day = timeInfo(state.elapsed).day, plan = ask.finance ? financePlan(v.price) : null, bike = state.scooter;
        const mine = bike.id === "own" && !bike.riding && !bike.action, spot = bikeSpot(state);
        const old = mine ? { x: bike.pos.x, y: bike.pos.y, z: bike.pos.z, yaw: bike.yaw, ...(bike.fallen ? { fallen: true, side: bike.fallSide } : {}) } : { x: spot.x, y: floorHeight(spot.x, spot.z), z: spot.z, yaw: spot.yaw };
        const next = mine ? bikeSpot(state, [old]) : spot;
        const r = buyBike(state.life, state.cash, day, { id: v.id, name: v.name, price: v.price }, plan, newId(), old);
        if (r.result === "owed") toast(state, "Finish paying for your motorcycle first", "warn", "Its payments are in the Bills app.");
        else if (r.result === "full") toast(state, "No room for the key", "warn", "Make space in your inventory first.");
        else if (r.result === "money") toast(state, "Not enough money", "warn", plan ? `The first payment is ${money(plan.each)}.` : `You need ${money(v.price)} in cash and in the bank.`);
        else {
          state.cash = r.cash; state.shop = null;
          if (mine) {
            bike.pos.set(next.x, floorHeight(next.x, next.z), next.z); bike.yaw = next.yaw; bike.fallen = false; bike.fallenAt = null; bike.speed = 0; bike.engine = false;
            delete bike.susp; delete bike.pitch; bike.roll = 0;
            state.waypoint = { x: next.x, z: next.z, label: v.name };
          }
          toast(state, `Enjoy your ${v.name}!`, "money", mine ? "Its key is in your inventory. It's waiting by the driveway." : "Its key is in your inventory. Your other bikes stay yours.");
        }
      }
      if (v && v.kind === "car" && room?.venue === "dealer" && !state.dealerDeal) {
        const trailer = !!ask.trailer && towsTrailer(v.id), price = v.price + (trailer ? TRAILER_PRICE : 0);
        const spot = freeSpot(state), day = timeInfo(state.elapsed).day, plan = ask.finance ? financePlan(price) : null;
        const r = buyCar(state.life, state.cash, day, { model: v.id, name: trailer ? `${v.name} + trailer` : v.name, price, trailer, ...spot }, plan, newId());
        if (r.result === "full") toast(state, "No room for the key", "warn", "Make space in your inventory first.");
        else if (r.result === "money") toast(state, "Not enough money", "warn", plan ? `The first payment is ${money(plan.each)}.` : `You need ${money(price)} in cash and in the bank.`);
        else {
          state.cash = r.cash; state.shop = null;
          state.dealerDeal = { t0: state.simulationTime, room: room.key, car: state.life.cars.length - 1, keyGiven: false };
        }
      }
    }
    const deal = state.dealerDeal;
    if (!deal) { dealerShow.t = -1; if (own.current) { own.current = false; state.foodScript = null; } return; }
    const t = state.simulationTime - deal.t0, here = room?.key === deal.room ? room : undefined;
    const give = () => {
      if (deal.keyGiven) return;
      deal.keyGiven = true;
      const car = state.life.cars[deal.car], v = car ? forSale(car.model) : null;
      if (car) addItem(state.life.inventory, carKeyOf(car));
      if (car) state.waypoint = { x: car.x, z: car.z, label: v?.name ?? "Your car" };
      toast(state, "Enjoy your new car!", "money", "The key is in your inventory. Your car is waiting by the driveway.");
    };
    if (!here || t > HAND.done + 0.15) { give(); state.dealerDeal = null; dealerShow.t = -1; if (own.current) { own.current = false; state.foodScript = null; } return; }
    dealerShow.t = t; dealerShow.room = here.key;
    const svc = venueService(here), h = handOver(t, svc.z - 0.9, svc);
    const [wx, wz] = toWorld(here.frame, svc.x, svc.z);
    let right: { at: THREE.Vector3; blend: number; pole: "low" } | null = null;
    if (h.buyer > 0 && h.key) { const [kx, kz] = toWorld(here.frame, h.key[0], h.key[2]); right = { at: new THREE.Vector3(kx, SIDEWALK_H + h.key[1], kz), blend: h.buyer, pole: "low" }; }
    state.foodScript = { x: wx, z: wz, yaw: worldYaw(here.frame, svc.yaw), walk: 0, sit: 0, shuffle: 0, lean: 0, left: null, right };
    own.current = true;
    if (t >= HAND.pocket) give();
  }, -0.65);
}

/** The key while it's handed over: on the desk, over its front edge, into the buyer's pocket. */
function HandedKey({ state }: { state: GameState }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    const o = g.current; if (!o) return;
    const deal = state.dealerDeal, room = deal ? state.rooms.get(deal.room) : undefined;
    if (!deal || !room || dealerShow.t < 0) { o.visible = false; return; }
    const svc = venueService(room), h = handOver(dealerShow.t, svc.z - 0.9, svc);
    if (!h.key) { o.visible = false; return; }
    const [kx, kz] = toWorld(room.frame, h.key[0], h.key[2]);
    o.visible = true; o.position.set(kx, SIDEWALK_H + h.key[1], kz); o.rotation.set(0, worldYaw(room.frame, 0), 0);
  });
  return <group ref={g} visible={false}>
    <ModelPart file="lifekit" node="fobKey" shadow={false} />
  </group>;
}

/** Display vehicles stand with their lights off: no halos, and every glowing lamp gets an unlit copy of its material. */
const offMats = new Map<THREE.Material, THREE.Material>();
export function lightsOff(g: THREE.Group) {
  const sprites: THREE.Object3D[] = [];
  g.traverse((o) => {
    if ((o as THREE.Sprite).isSprite) { sprites.push(o); return; }
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    if (!mat.emissive || (mat.emissive.r + mat.emissive.g + mat.emissive.b) * (mat.emissiveIntensity ?? 1) < 0.05) return;
    let off = offMats.get(mat);
    if (!off) { const c = mat.clone(); c.emissive.setRGB(0, 0, 0); c.emissiveIntensity = 0; c.color.multiplyScalar(0.6); off = c; offMats.set(mat, c); }
    m.material = off;
  });
  for (const o of sprites) o.removeFromParent();
  return g;
}
