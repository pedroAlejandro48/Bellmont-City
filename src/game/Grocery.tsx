import { greetDesk } from "./LifeWorld";
import { NpcOutfit } from "./Outfit";
import { ModelPart } from "./Model";
import { useModelParts } from "./models";
import { aimBox, rayBox, type AimBox } from "./aim";
import { npcGender } from "./pedestrians";
import { SIGN_NAME } from "./InteractionPrompt";
import { facesAt } from "./Apartments";
import { handFree, handsFullMessage, holding as heldIn } from "./handsHeld";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { POLES, handWorld, reachArm } from "./arms";
import { CharacterBody, useBodyRig, type BodyRig } from "./CharacterBody";
import { GAME_MINUTE, SIDEWALK_H, VENUE_HOURS, businessHours, clockHour, timeInfo, type City } from "./config";
import { commutePath, commutePose, shiftAt, shiftWindow } from "./staffShift";
import { OPENER_PASS } from "./doors";
import {
  BASKET_MAX, GRAB_BAG, GROCERY_PRICE, HOLD_OUT, baggingTime, beltOffset, clerkHandAt, handCheckoutLength, handPay, handSegs, type Seg, checkoutLength, checkoutSpots, clerkAt, landingSpot, payPlan, pickItem, pileSpot, planAt, returnBasket,
  sources, takeBasket, walkSeg, walkRoute, setGroceryObstacles, plan as makePlan, type GPose, type Plan, type Source,
} from "./groceryRun";
import { InteractionPrompt } from "./InteractionPrompt";
import { ITEMS, addItem, freeSlots, itemInfo, type ItemKind } from "./inventory";
import { isCandy } from "./pantry";
import { GroceryBagModel, ItemModel, useLooks, type Looks } from "./InventoryWorld";
import { goalEvent } from "./lifeRuntime";
import { spend } from "./life";
import { DOOR_H, LEAF, ENTER, LEAVE, enterLead, enterPose, leaveLead, leavePose, nearDoorInside, toLocal, toWorld, worldYaw, type Reach } from "./restaurantRoom";
import { toast, type GameState, type Script } from "./state";
import { venueLayout, type VenueLayout } from "./venueRoom";
import { bodyColor } from "@/platform/account";
import { serverNow } from "@/lib/serverTime";
import { pathWalk, type PathWalk } from "./workShift";
import { beginShift, finishShift, restoreCamera } from "./WorkShift";
import { heightScale } from "./bodyHeight";

export type InBasket = { kind: ItemKind; x: number; y: number; z: number; rot: number };
/** Who's being served: this player, the shopper (their id), or another player in the room (`peer:` id); when the
 * basket went down (and, for this player's, the same in server time, for the others). */
type Checkout = { who: "player" | number | `peer:${string}`; t0: number; items: InBasket[]; srv?: number; /** Things paid for from the hands (no basket): laid on the belt, handed back one by one; `t0` when that starts. */ hand?: boolean };
const coLength = (c: Pick<Checkout, "hand" | "items">) => (c.hand ? handCheckoutLength(c.items.length) : checkoutLength(c.items.length));
/** Outside the store's door, where a shopper walks up to it. */
const SHOP_DOOR: [number, number] = [0.55, 2.3];
/** A little random sequence from a seed (the same everywhere). */
function seeded(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const money = (n: number) => `$${n.toFixed(2)}`;

/** The red plastic shopping basket (origin at the middle of its handles, where it's held; floor 0.24 below). */
export function Basket({ looks, items }: { looks: Looks & { basket: THREE.Material }; items: InBasket[] }) {
  if (useModelParts("gearkit", "basket")) return <group>
    <ModelPart file="gearkit" node="basket" mats={{ basket: looks.basket }} />
    <group position={[0, -0.26, 0]}>{items.map((it, i) => <group key={i} position={[it.x, 0.02 + it.y, it.z]} rotation-y={it.rot}><ItemModel kind={it.kind} looks={looks} /></group>)}</group>
  </group>;
  return <group>
    <group position={[0, -0.26, 0]}>
      <mesh position={[0, 0.01, 0]} material={looks.basket} castShadow>{<boxGeometry args={[0.42, 0.02, 0.28]} />}</mesh>
      {[-1, 1].map((s) => <mesh key={s} position={[s * 0.21, 0.09, 0]} material={looks.basket}><boxGeometry args={[0.015, 0.17, 0.28]} /></mesh>)}
      {[-1, 1].map((s) => <mesh key={s} position={[0, 0.09, s * 0.14]} material={looks.basket}><boxGeometry args={[0.42, 0.17, 0.015]} /></mesh>)}
      {items.map((it, i) => <group key={i} position={[it.x, 0.02 + it.y, it.z]} rotation-y={it.rot}><ItemModel kind={it.kind} looks={looks} /></group>)}
    </group>
    {/* The two handles, up together where the hand holds them. */}
    {[-1, 1].map((s) => <mesh key={s} position={[0, -0.12, s * 0.02]} rotation-x={s * 0.25} material={looks.basket}><torusGeometry args={[0.13, 0.009, 6, 16, Math.PI]} /></mesh>)}
  </group>;
}

/** Poses someone walking in (a shopper) from a move's pose: legs stepping with the motion, a squat, reaching hands. */
function poseBody(rig: BodyRig, pose: GPose & { sit?: number }, world: (x: number, z: number) => [number, number], yawOf: (y: number) => number, look: { phase: number; last: [number, number] | null; v?: number }, dt: number) {
  const root = rig.root.current, hips = rig.hips.current;
  if (!root || !hips) return;
  const [wx, wz] = world(pose.x, pose.z);
  // (Speed eased over a few frames: a raw per-frame measure jitters with frame timing and shook the legs.)
  const raw = look.last ? Math.min(3, Math.hypot(wx - look.last[0], wz - look.last[1]) / Math.max(dt, 1e-3)) : 0;
  look.last = [wx, wz];
  const speed = (look.v = (look.v ?? raw) + (raw - (look.v ?? raw)) * Math.min(1, dt * 10));
  look.phase += dt * Math.min(speed, 2) * 4.2;
  const mv = Math.min(1, speed / 0.8), sw = Math.sin(look.phase), cr = pose.crouch;
  root.position.set(wx, SIDEWALK_H, wz); root.rotation.y = yawOf(pose.yaw);
  hips.position.y = 0.95 - 0.42 * cr - Math.abs(Math.cos(look.phase)) * 0.03 * mv;
  rig.thighL.current?.rotation.set(sw * 0.5 * mv - 1.3 * cr, 0, 0.12); rig.thighR.current?.rotation.set(-sw * 0.5 * mv - 1.3 * cr, 0, -0.12);
  rig.shinL.current?.rotation.set((0.1 + Math.max(0, -sw) * 0.7) * mv + 2.0 * cr, 0, 0); rig.shinR.current?.rotation.set((0.1 + Math.max(0, sw) * 0.7) * mv + 2.0 * cr, 0, 0);
  rig.torso.current?.rotation.set(Math.max(pose.lean, 0.55 * cr), 0, 0);
  rig.head.current?.rotation.set(-pose.lean * 0.4, 0, 0);
  rig.armL.current?.rotation.set(-sw * 0.4 * mv, 0, 0.12); rig.armR.current?.rotation.set(sw * 0.4 * mv, 0, -0.12);
  rig.foreL.current?.rotation.set(-0.2, 0, 0); rig.foreR.current?.rotation.set(-0.2, 0, 0);
  root.updateMatrixWorld(true);
  const reach = (r: Reach | null, side: 1 | -1) => {
    if (!r) return;
    const [ax, az] = world(r.at[0], r.at[2]);
    const at = new THREE.Vector3(ax, SIDEWALK_H + r.at[1], az);
    if (side === 1) reachArm(rig.armL.current, rig.foreL.current, at, POLES[r.pole](1), r.blend);
    else reachArm(rig.armR.current, rig.foreR.current, at, POLES[r.pole](-1), r.blend);
  };
  reach(pose.left, 1); reach(pose.right, -1);
}

type Shopper = {
  id: number; color: string; stage: "approach" | "enter" | "take" | "pick" | "queue" | "pay" | "return" | "leave" | "away";
  /** Which part of the visit (counting up), where they were when it began. */
  k: number; plan: Plan | null; t0: number; prev: number; at: [number, number, number]; pose: GPose; basket: InBasket[] | null; bag: ItemKind[] | null; wants: Source[]; holding: ItemKind | null;
  side: 1 | -1; look: { phase: number; last: [number, number] | null };
  /** Working the till: a shopper of this player's own (not the room's), when they joined the line and their place
   *  in it, and the bag held out to them. */
  extra?: boolean; waitT?: number; qAt?: number | undefined; qIdx?: number | undefined; handed?: boolean;
};
/** A smooth curve through points (Catmull-Rom, the same pace through every key), for the worker's arm. */
type V3 = [number, number, number];
function curve(pts: V3[], u: number): V3 {
  const n = pts.length - 1, f = Math.min(n - 1e-6, Math.max(0, u * n)), i = Math.floor(f), t = f - i;
  const p0 = pts[Math.max(0, i - 1)]!, p1 = pts[i]!, p2 = pts[i + 1]!, p3 = pts[Math.min(n, i + 2)]!;
  const c = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t * t + (-a + 3 * b - 3 * cc + d) * t * t * t);
  return [c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1]), c(p0[2], p1[2], p2[2], p3[2])];
}
const ease = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c); };
/** The worker's arm: each thing from the basket over the scanner into the bag (s); the bag taken and held out. */
const MOVE = 1.35, HAND_GRAB = 0.5, HAND_OUT = 0.7, HAND_BACK = 0.6;

/**
 * The grocery in play: E at the pile by the door takes a basket (nothing can be picked without one); E at a crate (or the water shelf) picks
 * one into it; E at the register pays — the basket goes on the belt, the clerk bags everything and hands the bag
 * over while the player takes the empty basket back; E at the door puts the basket back on the pile on the way out.
 * Now and then a shopper comes in and does the same.
 */
/** The clerk (a man, in the shop's outfit pool). */


export function Grocery({ state, city }: { state: GameState; city: City }) {
  const b = useMemo(() => city.buildings.find((x) => x.venue === "grocery"), [city]);
  const layout = useMemo(() => (b ? venueLayout(b) : null), [b]);
  if (!layout) return null;
  return <GroceryStore state={state} layout={layout} />;
}

function GroceryStore({ state, layout }: { state: GameState; layout: VenueLayout }) {
  const looks0 = useLooks();
  const looks = useMemo(() => Object.assign(looks0, { basket: new THREE.MeshStandardMaterial({ color: "#d62f3a", roughness: 0.55 }) }), [looks0]);
  const f = layout.frame;
  const world = (x: number, z: number) => toWorld(f, x, z);
  /** First person: the crate or shelf section the dot is on (within a couple of steps). */
  const aimedSrc = (lx: number, lz: number) => {
    let best: (typeof srcs)[number] | undefined, near = Infinity;
    for (const sr of srcs) {
      if (Math.hypot(lx - sr.stand[0], lz - sr.stand[1]) > 2) continue;
      const t = rayBox(srcBox(sr));
      if (t !== null && t < near) { near = t; best = sr; }
    }
    return best;
  };
  /** A crate or shelf section's whole shape (world). */
  const srcBox = (sr: { box: [number, number, number, number, number, number] }) => { const [x, z] = world(sr.box[0], sr.box[1]); return aimBox(x, SIDEWALK_H, z, sr.box[2], sr.box[3], sr.box[4], worldYaw(f, sr.box[5])); };
  const lbox = (cx: number, cz: number, w: number, h: number, d: number, rot = 0) => { const [x, z] = world(cx, cz); return aimBox(x, SIDEWALK_H, z, w, h, d, worldYaw(f, rot)); };
  const yawOf = (y: number) => worldYaw(f, y);
  /** The checkout counter's whole shape. */
  const tillBox = () => { const c = layout.fixtures.find((x) => x.type === "checkout"); return c ? lbox(c.x, c.z, c.w, 1.0, c.d, c.rot) : null; };
  const pile = useMemo(() => layout.fixtures.find((x) => x.type === "baskets")!, [layout]);
  const srcs = useMemo(() => sources(layout), [layout]);
  // Everyone's walks here go round the shelves, crates and counter.
  useMemo(() => setGroceryObstacles(layout.solids, layout.bounds), [layout]);
  const spots = useMemo(() => checkoutSpots(layout), [layout]);
  // (A man or a woman, blue or pink, picked at random per world.)
  const clerkColor = useMemo(() => bodyColor(npcGender(state.worldSeed, 9001)), [state.worldSeed]);
  const clerk = useBodyRig();
  const clerkOn = useRef(true), clerkLook = useRef({ phase: 0, last: null as [number, number] | null });
  const commute = useRef<{ key: string; path: ReturnType<typeof commutePath>; doorDone: boolean }>({ key: "", path: { pts: [], door: 0 }, doorDone: false });

  // ---- the player's own run ----
  const run = useRef<{ plan: Plan | null; kind: string; t0: number; prev: number; src: Source | null; holding: ItemKind | null; exitAfter: boolean; hand?: "left" | "right"; given?: ItemKind[] | undefined; released?: boolean; back?: number; handItems?: { kind: ItemKind; side: "left" | "right" }[]; recv?: ("left" | "right" | null)[]; stowed?: number }>({ plan: null, kind: "", t0: 0, prev: -1, src: null, holding: null, exitAfter: false });
  const items = useRef<InBasket[]>([]);
  const falling = useRef<{ kind: ItemKind; from: THREE.Vector3; spot: InBasket; t0: number } | null>(null);
  const checkout = useRef<Checkout | null>(null);
  const shopper = useRef<Shopper | null>(null);
  const nextShopper = useRef(20 + Math.random() * 25);
  // Working the till: this player's line of shoppers, when the next comes in, the arm's moves, the clerk stepping aside.
  const extras = useRef<Shopper[]>([]);
  const workSpawn = useRef(0.5);
  const arm = useRef<{ seen: number; q: number[]; done: number[]; cur: { i: number; t0: number } | null; hand: { t0: number; given: boolean } | null }>({ seen: 0, q: [], done: [], cur: null, hand: null });
  const clerkMove = useRef<{ aside: boolean; walk: PathWalk | null; t0: number; x: number; z: number; yaw: number; doors: { t: number; leaf: "left" | "right" }[] }>({ aside: false, walk: null, doors: [], t0: 0, x: layout.staff.x, z: layout.staff.z, yaw: layout.staff.yaw });
  const workerItem = useRef<THREE.Group>(null);
  // (In a room: the host's last word on the shopper heard here; what this host last sent.)
  const heard = useRef(""), sentKey = useRef(""), sentT0 = useRef(0), sentAt = useRef(0);
  const sentSnap = useRef<{ basket: InBasket[] | null; bag: ItemKind[] | null; holding: ItemKind | null } | null>(null);
  const peerBasket = useRef<THREE.Group>(null);
  const [, rerender] = useState(0);
  const ownScript = useRef(false), served = useRef(false);
  const bump = () => rerender((k) => k + 1);

  const basketG = useRef<THREE.Group>(null), heldItemG = useRef<THREE.Group>(null), fallG = useRef<THREE.Group>(null);
  const counterBag = useRef<THREE.Group>(null), clerkItem = useRef<THREE.Group>(null);
  const shopperRig = useBodyRig();
  const shopperBasket = useRef<THREE.Group>(null), shopperBag = useRef<THREE.Group>(null), shopperItem = useRef<THREE.Group>(null);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const promptRef = useRef<{ visible: boolean; x: number; y: number; z: number; label?: string | undefined; box?: AimBox | null }>({ visible: false, x: 0, y: 0, z: 0 });

  const local = () => toLocal(f, state.pos.x, state.pos.z);
  const inside = () => state.interior?.phase === "inside" && state.interior.key === layout.key;
  const start = (p: Plan, kind: string, extra: Partial<typeof run.current> = {}) => {
    run.current = { plan: p, kind, t0: state.simulationTime, prev: -1, src: null, holding: null, exitAfter: false, ...extra };
    state.keys.clear();
  };
  const fromHere = (): [[number, number], number] => [local(), state.rotY - f.rot];
  const at3 = (r: [number, number, number]) => { const [x, z] = world(r[0], r[2]); return new THREE.Vector3(x, SIDEWALK_H + r[1], z); };
  /** Working the till: place `i` in the line (0 is next), along the counter toward the door. */
  const lineSpot = (i: number): [number, number] => [layout.service.x - 0.05, layout.service.z + 1.0 + i * 0.85];
  /** Where thing `i` of a checkout sits in the basket on the belt (room frame). */
  const beltItem = (c: Checkout, i: number): V3 => { const it = c.items[i]!; const cos = Math.cos(layout.service.yaw), sin = Math.sin(layout.service.yaw); return [spots.basket[0] + it.x * cos + it.z * sin, spots.basket[1] + 0.03 + it.y, spots.basket[2] - it.x * sin + it.z * cos]; };
  const handAt = useRef(0);
  /** The worker's right hand now (room frame), and how much it leads the arm: each thing taken from the basket, passed
   *  over the scanner and put in the bag in one smooth movement; then the bag taken by its handles and held out. */
  const workReach = (now: number): { at: V3; blend: number } | null => {
    const A = arm.current, c = checkout.current, rest: V3 = [layout.staff.x - 0.45, 1.0, layout.staff.z + 0.05];
    const mouth: V3 = [spots.bag[0], spots.bag[1] + 0.32, spots.bag[2]], scanner: V3 = [spots.basket[0] + 0.1, spots.basket[1] + 0.14, (spots.basket[2] + spots.bag[2]) / 2];
    if (A.cur && c && c.items[A.cur.i]) {
      const k = Math.min(1, (now - A.cur.t0) / MOVE), it = beltItem(c, A.cur.i);
      const pts: V3[] = [rest, [it[0], it[1] + 0.2, it[2]], [it[0], it[1] + 0.05, it[2]], [it[0] + 0.03, it[1] + 0.22, it[2]], scanner, [mouth[0], mouth[1] + 0.08, mouth[2]], mouth, rest];
      return { at: curve(pts, ease(k)), blend: Math.min(1, A.done.length || A.cur.i !== (state.groceryScan?.bagged[0] ?? -1) ? 1 : k * 5, A.q.length ? 1 : (1 - k) * 5) };
    }
    if (A.hand) {
      const t = now - A.hand.t0, T = HAND_GRAB + HAND_OUT, handles: V3 = [spots.bag[0], spots.bag[1] + 0.44, spots.bag[2]], meet: V3 = [spots.meet[0], spots.meet[1] + 0.32, spots.meet[2]];
      if (t < T) return { at: curve([rest, [handles[0], handles[1] + 0.12, handles[2]], handles, [(handles[0] + meet[0]) / 2, meet[1] + 0.08, (handles[2] + meet[2]) / 2], meet], ease(t / T)), blend: Math.min(1, t * 5) };
      if (!A.hand.given) return { at: meet, blend: 1 };
      const k = Math.min(1, (t - T - 0.05) / HAND_BACK);
      return { at: curve([meet, [(meet[0] + rest[0]) / 2, 1.05, (meet[2] + rest[2]) / 2], rest], ease(k)), blend: 1 - ease(k) };
    }
    return null;
  };

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1), now = state.simulationTime, me = run.current;
    const there = inside();
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __groceryRun?: unknown }).__groceryRun = { srcs, layout, run: run.current, pile: pileSpot(pile) };
    // Out of the store with a basket somehow (no way out but the door, which takes it back): it's gone.
    if (!there && state.groceryBasket && !me.plan && state.interior?.key !== layout.key) { state.groceryBasket = null; items.current = []; bump(); }
    // Out of the store with things not paid for in the hands: they stay in the store.
    if (!there && state.interior?.key !== layout.key && !me.plan) for (const side of ["left", "right"] as const) { const h = state.storeHands[side]; if (h && !h.paid && !h.kind.startsWith("mall:")) state.storeHands[side] = null; }

    // ---- working the till (a player at the register instead of the clerk) ----
    const link0 = state.groceryLink;
    const myShift = state.shift && state.shift.place === "grocery" && state.shift.key === layout.key ? state.shift : null;
    const peerWork = !myShift && link0 ? link0.worker(layout.key) : null;
    const staffed = !!myShift || !!peerWork;
    const cfx = layout.fixtures.find((x) => x.type === "checkout")!, svc0 = layout.service;
    /** Where the worker stands (a little nearer the counter than the clerk, to reach across it). */
    const WS = { x: layout.staff.x - 0.15, z: layout.staff.z, yaw: layout.staff.yaw };
    const frontEnd = cfx.z + cfx.w / 2;
    if (state.shiftStart && there && !state.shift && Math.hypot(local()[0] - svc0.x, local()[1] - svc0.z) < 0.75) {
      state.shiftStart = false;
      const r = beginShift(state, "grocery", layout.key);
      if (r) {
        // Round the counter's front end and behind it to the register (one smooth walk; no uniform here).
        const [hx, hz] = local(), hy = state.rotY - f.rot;
        r.phase = "walkIn"; r.t0 = now;
        r.walk = pathWalk([[hx, hz], [svc0.x + 0.1, frontEnd + 0.5], [cfx.x + cfx.d / 2 + 0.3, frontEnd + 0.45], [WS.x, frontEnd - 0.4], [WS.x, WS.z]], hy, WS.yaw);
        state.shift = r; extras.current = []; workSpawn.current = 0.5; state.deskGreet = null;
      }
    }

    // ---- this player's move this frame ----
    let script: Script | null = null;
    // (Paying while another player works the till: the basket goes down and the hands wait until they hold the bag out.)
    if (peerWork && me.kind === "pay" && me.plan) {
      if (peerWork.who === state.myPeer && peerWork.hand > 0) me.released = true;
      const fz = me.plan.total - (0.75 + HOLD_OUT + GRAB_BAG) + 0.05; if (!me.released && now - me.t0 > fz) me.t0 = now - fz;
    }
    if (me.plan) {
      const t = now - me.t0, r = planAt(me.plan, t, me.prev);
      me.prev = t;
      for (const ev of r.events) {
        if (ev === "basket") { state.groceryBasket = []; items.current = []; bump(); }
        if (ev === "take" && me.src && me.kind === "handPick" && me.hand) { state.storeHands[me.hand] = { kind: me.src.kind, paid: false, src: srcs.indexOf(me.src) }; continue; }
        if (ev === "put:left" || ev === "put:right") { state.storeHands[ev === "put:left" ? "left" : "right"] = null; continue; }
        if (ev === "down" && me.kind === "handPay") {
          // On the belt, each on its own side; the clerk hands them back one by one once we're at the register.
          const its = (["left", "right"] as const).flatMap((sd) => { const h = state.storeHands[sd]; if (!h || h.paid) return []; state.storeHands[sd] = null; return [{ kind: h.kind, side: sd }]; });
          me.handItems = its; me.recv = its.map(() => null); me.stowed = 0;
          const t0 = me.t0 + (me.back ?? 0);
          checkout.current = { who: "player", t0, items: its.map((x) => ({ kind: x.kind, ...beltOffset(x.side === "left" ? 1 : -1), rot: 0 })), srv: serverNow() + (t0 - now) * 1000, hand: true };
          bump();
        }
        if (ev.startsWith("take:") && me.kind === "handPay" && me.handItems) {
          // In the hand it came from (or the other, if that's full now; or, both full, the bag).
          const i = Number(ev.slice(5)), it = me.handItems[i];
          if (it) {
            const other = it.side === "left" ? "right" : "left";
            const sd = !state.storeHands[it.side] && handFree(state, it.side) ? it.side : !state.storeHands[other] && handFree(state, other) ? other : null;
            if (sd) state.storeHands[sd] = { kind: it.kind, paid: true }; else state.groceryBag = [...(state.groceryBag ?? []), it.kind];
            me.recv![i] = sd;
          }
        }
        if (ev.startsWith("stow:") && me.kind === "handPay" && me.handItems) {
          // Then away: fruit, drinks and candy into the inventory (no room: it stays in the hand); cans and kitchenware
          // into a bag.
          const i = Number(ev.slice(5)), it = me.handItems[i], sd = me.recv?.[i] ?? null;
          if (it && sd && state.storeHands[sd]?.kind === it.kind) {
            const use = itemInfo(it.kind).use;
            if (use === "eat" || use === "drink") { if (addItem(state.life.inventory, it.kind) >= 0) { state.storeHands[sd] = null; me.stowed = (me.stowed ?? 0) + 1; } }
            else { state.storeHands[sd] = null; state.groceryBag = [...(state.groceryBag ?? []), it.kind]; }
          }
          
        }
        if (ev === "take" && me.src) me.holding = me.src.kind;
        if (ev === "drop" && me.holding) {
          const fore = state.avatar.body[9];
          const from = fore ? handWorld(fore, new THREE.Vector3()) : state.pos.clone();
          const spot = { kind: me.holding, ...landingSpot(items.current, Math.random), rot: Math.random() * Math.PI * 2 };
          falling.current = { kind: me.holding, from, spot, t0: now };
          me.holding = null;
        }
        if (ev === "basketDown" && me.kind === "pay") { checkout.current = { who: "player", t0: now, items: [...items.current], srv: serverNow() }; }
        if (ev === "bag" && me.kind === "pay") {
          // Candy goes straight into the inventory (there was room for it when it was picked); the rest in the bag.
          const rest: ItemKind[] = [];
          for (const it of items.current) { if (isCandy(it.kind) && addItem(state.life.inventory, it.kind) > 0) continue; rest.push(it.kind); }
          if (rest.length) state.groceryBag = [...(state.groceryBag ?? []), ...rest];
          const sweets = items.current.length - rest.length;
          
        }
        if (ev === "basketUp" && me.kind === "pay") { items.current = []; state.groceryBasket = []; bump(); }
        if (ev === "basketDown" && me.kind === "return") { state.groceryBasket = null; items.current = []; bump(); }
      }
      const p = r.pose, [wx, wz] = world(p.x, p.z);
      const reach = (h: Reach | null) => (h ? { at: at3(h.at), blend: h.blend, pole: h.pole } : null);
      script = { x: wx, z: wz, yaw: yawOf(p.yaw), walk: 0, sit: 0, shuffle: 0, lean: p.lean, left: reach(p.left), right: reach(p.right), crouch: p.crouch };
      if (r.done) {
        const wasReturn = me.kind === "return", wasToDoor = me.kind === "toDoor";
        me.plan = null; script = null;
        state.pos.x = wx; state.pos.z = wz; state.rotY = yawOf(p.yaw);
        // Basket back on the pile: walk on to the door (one smooth walk), and out through it.
        if (wasReturn) start(makePlan([walkSeg([p.x, p.z], p.yaw, [0, -0.9], 0, { basket: false, bag: !!state.groceryBag })]), "toDoor");
        if (wasToDoor) state.interactQueued = true;
        // Just paid, still at the till: the register's panel waits until they step away and back.
        if (me.kind === "pay") served.current = true;
      }
    }
    // Working: walking in behind the counter, standing at the register (the arm scanning and bagging), walking out.
    if (myShift) {
      const t = now - myShift.t0, sc = heightScale(state.life.height);
      const S = (x: number, z: number, yaw: number, right: Script["right"] = null, lean = 0): Script => { const [wx, wz] = world(x, z); return { x: wx, z: wz, yaw: yawOf(yaw), walk: 0, sit: 0, shuffle: 0, lean, left: null, right, crouch: 0 }; };
      if (myShift.phase === "walkIn" || myShift.phase === "walkOut") {
        const w = myShift.walk!, a = w.at(Math.min(t, w.T));
        script = S(a.x, a.z, a.yaw);
        if (t >= w.T) {
          if (myShift.phase === "walkIn") { myShift.phase = "working"; myShift.t0 = now; myShift.walk = null; }
          else { finishShift(state, myShift); state.shift = null; script = null; state.pos.x = world(a.x, a.z)[0]; state.pos.z = world(a.x, a.z)[1]; state.rotY = yawOf(a.yaw); }
        }
      } else {
        const r = workReach(now);
        script = S(WS.x, WS.z, WS.yaw, r ? { at: at3(r.at), blend: r.blend, pole: "out" } : null, r ? 0.22 * r.blend : 0);
        // First person, looking over the counter at the belt and whoever's paying.
        const [ex, ez] = world(WS.x - 0.24, WS.z), [lx2, lz2] = world(svc0.x + 0.2, svc0.z + 0.2);
        state.camLock = { pos: [ex, SIDEWALK_H + 1.63 * sc, ez], at: [lx2, SIDEWALK_H + 1.3, lz2], fov: 74, by: "work" };
        const over = (state.elapsed >= myShift.to && !checkout.current && !arm.current.hand) || myShift.endNow;
        if (over) {
          // (Ended mid-checkout: the customer gets their bag all the same.)
          const c0 = checkout.current;
          if (c0 && typeof c0.who === "number") { const who = [shopper.current, ...extras.current].find((q) => q?.id === c0.who); if (who) who.handed = true; }
          state.groceryScan = null; checkout.current = null; arm.current = { seen: 0, q: [], done: [], cur: null, hand: null };
          restoreCamera(state, myShift);
          myShift.walk = pathWalk([[WS.x, WS.z], [WS.x, frontEnd - 0.4], [cfx.x + cfx.d / 2 + 0.3, frontEnd + 0.45], [svc0.x - 0.6, frontEnd + 0.7]], WS.yaw, -Math.PI / 2);
          myShift.phase = "walkOut"; myShift.t0 = now;
        }
      }
    }
    // The walk legs follow how far the scripted body moved.
    if (script) {
      const prev = state.foodScript;
      script.walk = prev ? Math.hypot(script.x - prev.x, script.z - prev.z) / Math.max(dt, 1e-3) : 0;
    }
    // This store's move drives the body; once it ends, the body is the player's again.
    if (script) { state.foodScript = script; ownScript.current = true; }
    else if (ownScript.current) { state.foodScript = null; ownScript.current = false; }

    // ---- E in the store ----
    const p = promptRef.current; p.visible = false; p.label = undefined; p.box = null;
    if (there && !me.plan && !state.accident && state.health > 0) {
      const [lx, lz] = local(), yaw = state.rotY - f.rot;
      // No basket yet: E at the pile by the door takes one (nothing can be picked without one).
      if (!state.groceryBasket) {
        const ps = pileSpot(pile), unpaid = (["left", "right"] as const).filter((sd) => state.storeHands[sd] && !state.storeHands[sd]!.paid);
        const svc = layout.service, atTill = Math.hypot(lx - svc.x, lz - svc.z) < 0.75;
        if (Math.hypot(lx - ps.stand[0], lz - ps.stand[1]) < 1.3 && facesAt(yaw, lx, lz, pile.x, pile.z)) {
          const [x, z] = world(pile.x, pile.z); Object.assign(p, { visible: true, x, y: SIDEWALK_H + 0.75, z, label: "E  TAKE A BASKET", box: lbox(pile.x, pile.z, pile.w, 0.62, pile.d, pile.rot) });
          if (state.interactQueued) {
            state.interactQueued = false;
            // Things taken by hand go back where they came from first (one walk), then the basket; the player picks
            // them again into it.
            const segs: Seg[] = [];
            let at: [number, number] = [lx, lz], ay = yaw;
            for (const sd of unpaid) {
              const src = srcs[state.storeHands[sd]!.src ?? -1];
              if (!src) { state.storeHands[sd] = null; continue; }
              const part = handSegs(at, ay, src, sd, !!state.groceryBag, true);
              for (const sg of part) if (sg.end === "put") sg.end = `put:${sd}`;
              segs.push(...part); at = src.stand; ay = src.yaw;
            }
            // The basket goes in the right hand: it has to be free (once the store's things are back).
            const rightBusy = !!state.storeHands.right?.paid || (heldIn(state, "right") !== null && !(state.storeHands.right && !state.storeHands.right.paid));
            if (rightBusy) { const m = handsFullMessage("right"); toast(state, m.title, "warn", m.body); }
            else start(makePlan([...segs, ...takeBasket(at, ay, pile, !!state.groceryBag).segs]), "take");
          }
        } else if (atTill && unpaid.length) {
          // At the till with things in the hands: E, the checkout tab (what's in them, prices, the total; pay there).
          [p.x, p.z] = world(spots.meet[0], spots.meet[2]); p.y = SIDEWALK_H + 1.0; p.visible = true; p.label = "E"; p.box = tillBox();
          if (state.interactQueued) { state.interactQueued = false; state.shop = "grocery"; state.keys.clear(); }
        } else {
          const src = state.firstPerson ? aimedSrc(lx, lz) : srcs.find((sr) => Math.hypot(lx - sr.stand[0], lz - sr.stand[1]) < 1.25 && facesAt(yaw, lx, lz, sr.take[0], sr.take[2]));
          // A free hand takes one (no basket): the right first, then the left. Both full: nothing more.
          const hand = !state.storeHands.right && handFree(state, "right") ? "right" : !state.storeHands.left && handFree(state, "left") ? "left" : null;
          // (Both hands full, no basket: nothing more until a hand's free.)
          if (src && !hand) { const [x, z] = world(src.take[0], src.take[2]); Object.assign(p, { visible: true, x, y: SIDEWALK_H + src.take[1] + 0.12, z, label: "YOUR HANDS ARE FULL", box: srcBox(src) }); if (state.interactQueued) state.interactQueued = false; }
          if (src && hand) {
            const [x, z] = world(src.take[0], src.take[2]); Object.assign(p, { visible: true, x, y: SIDEWALK_H + src.take[1] + 0.12, z, label: `E  ${SIGN_NAME}${itemInfo(src.kind).name}`, box: srcBox(src) });
            if (state.interactQueued) { state.interactQueued = false; start(makePlan(handSegs([lx, lz], yaw, src, hand, !!state.groceryBag)), "handPick", { src, hand }); }
          }
        }
        // From the checkout tab: one taken out (it's put back), or paying for what's in the hands.
        const ask = state.groceryAsk;
        if (ask && unpaid.length) {
          state.groceryAsk = null;
          if ("remove" in ask) { const sd = unpaid[ask.remove]; if (sd) state.storeHands[sd] = null; }
          else if (atTill) {
            const total = unpaid.reduce((a, sd) => a + (GROCERY_PRICE[state.storeHands[sd]!.kind] ?? 1), 0), n = unpaid.length;
            if (!clerkOn.current) toast(state, "The store is closed", "warn", `Fresh Market is open from ${clockHour(VENUE_HOURS.grocery!.opens)} to ${clockHour(VENUE_HOURS.grocery!.closes)}.`);
            else if (checkout.current) toast(state, "Wait a moment", "info", "The cashier is serving someone.");
            else if (peerWork) toast(state, "Take a basket", "info", "The cashier scans baskets: take one by the door.");
            else {
              const day = timeInfo(state.elapsed).day, paid = spend(state.life, state.cash, total, day, "Fresh Market");
              if (!paid.ok) toast(state, "Not enough money", "warn", `That comes to ${money(total)}.`);
              else { state.cash = paid.cash; goalEvent(state, "groceries"); const hp = handPay([lx, lz], yaw, layout, unpaid, !!state.groceryBag); start(hp.plan, "handPay", { back: hp.back }); }
            }
          }
        }
      } else {
        const n = items.current.length, svc = layout.service, atTill = Math.hypot(lx - svc.x, lz - svc.z) < 0.75;
        const src = state.firstPerson ? aimedSrc(lx, lz) : srcs.map((s) => ({ s, d: Math.hypot(lx - s.stand[0], lz - s.stand[1]) })).filter((x) => x.d < 1.25 && facesAt(yaw, lx, lz, x.s.take[0], x.s.take[2])).sort((a, c) => a.d - c.d)[0]?.s;
        const total = items.current.reduce((a, it) => a + (GROCERY_PRICE[it.kind] ?? 1), 0);
        let action: (() => void) | null = null;
        if (nearDoorInside(lx, lz)) {
          [p.x, p.z] = world(0, 0); p.y = SIDEWALK_H + 1.05; p.visible = true; p.label = n ? "E  LEAVE (PUT ITEMS BACK)" : "E  LEAVE"; p.box = lbox(0, 0, 2 * LEAF, DOOR_H, 0.35);
          action = () => { items.current = []; state.groceryBasket = []; start(returnBasket([lx, lz], yaw, pile, !!state.groceryBag), "return"); };
        } else if (atTill && n > 0) {
          [p.x, p.z] = world(spots.basket[0], spots.basket[2]); p.y = SIDEWALK_H + 1.0; p.visible = true; p.label = "E"; p.box = tillBox();
          // E: the checkout tab (what's in the basket, prices, the total): take things out, then pay from there.
          action = () => { state.shop = "grocery"; state.keys.clear(); };
        }
        // From the checkout tab.
        const ask = state.groceryAsk;
        if (ask) {
          state.groceryAsk = null;
          if ("remove" in ask) { if (ask.remove >= 0 && ask.remove < items.current.length) { items.current = items.current.filter((_, i) => i !== ask.remove); state.groceryBasket = items.current.map((i) => i.kind); bump(); } }
          else if (atTill && n > 0) payNow();
        }
        function payNow() {
          {
            if (!clerkOn.current) { toast(state, "The store is closed", "warn", `Fresh Market is open from ${clockHour(VENUE_HOURS.grocery!.opens)} to ${clockHour(VENUE_HOURS.grocery!.closes)}.`); return; }
            if (checkout.current) { toast(state, "Wait a moment", "info", "The cashier is serving someone."); return; }
            // The bag is handed over into the left hand (or more go in the bag already held there).
            if (!state.groceryBag && !handFree(state, "left")) { const m = handsFullMessage("left"); toast(state, m.title, "warn", m.body); return; }
            const day = timeInfo(state.elapsed).day, paid = spend(state.life, state.cash, total, day, "Fresh Market");
            if (!paid.ok) { toast(state, "Not enough money", "warn", `Your groceries come to ${money(total)}.`); return; }
            state.cash = paid.cash; goalEvent(state, "groceries");
            start(withWalk(payPlan([svc.x, svc.z], svc.yaw, layout, peerWork ? 0 : n), [lx, lz], yaw, [svc.x, svc.z], svc.yaw), "pay");
          }
        }
        if (action) { /* (the door, or the till) */ } else if (src && n < BASKET_MAX && isCandy(src.kind) && items.current.filter((i) => isCandy(i.kind)).length >= freeSlots(state.life.inventory)) {
          // Candy goes into the inventory once paid for: no more than there's room for.
          const [x, z] = world(src.take[0], src.take[2]); Object.assign(p, { visible: true, x, y: SIDEWALK_H + src.take[1] + 0.12, z, label: "NO ROOM IN YOUR INVENTORY" });
        } else if (src && n < BASKET_MAX) {
          const [x, z] = world(src.take[0], src.take[2]);
          Object.assign(p, { visible: true, x, y: SIDEWALK_H + src.take[1] + 0.12, z, label: `E  ${SIGN_NAME}${itemInfo(src.kind).name}`, box: srcBox(src) });
          // (The left hand takes it off the shelf: it must be free, or carrying the grocery bag.)
          action = () => { if (heldIn(state, "left") && !state.groceryBag) { const m = handsFullMessage("left"); toast(state, m.title, "warn", m.body); return; } start(pickItem([lx, lz], yaw, src, !!state.groceryBag), "pick", { src }); };
        } else if (src && n >= BASKET_MAX) { const [x, z] = world(src.take[0], src.take[2]); Object.assign(p, { visible: true, x, y: SIDEWALK_H + src.take[1] + 0.12, z, label: "BASKET FULL" }); }
        if (state.interactQueued && action) { state.interactQueued = false; action(); }
      }
      // At the counter, on the customer's side, with nothing to pay for (a basket or not): the register's panel (the
      // clerk job), once until stepping away.
      const svc = layout.service, d = Math.hypot(lx - svc.x, lz - svc.z), n = (state.groceryBasket ? items.current.length : 0) + (["left", "right"] as const).filter((sd) => state.storeHands[sd] && !state.storeHands[sd]!.paid).length;
      // (Its desk: Work here / Start shift — WorkDesk.tsx. The clerk greets; no panel opens.)
      if (d < 0.7 && n === 0 && !state.shift && !run.current.plan) state.workDesk = "grocery";
      if (d < 0.7 && n === 0 && !served.current && !state.shop && !run.current.plan && !staffed) { served.current = true; if (state.interior) { greetDesk(state, state.interior.key, "grocery", layout.frame, layout.staff, 0); if (state.deskGreet) state.deskGreet.opened = true; } }
      if (d > 1.3) served.current = false;
    }
    if (there && me.plan && state.interactQueued) state.interactQueued = false;

    // ---- a falling thing lands in the basket ----
    const fall = falling.current, fg = fallG.current, bg = basketG.current;
    if (fall && fg && bg) {
      const k = Math.min(1, (now - fall.t0) / 0.24);
      bg.updateMatrixWorld(true);
      const to = new THREE.Vector3(fall.spot.x, -0.24 + fall.spot.y, fall.spot.z).applyMatrix4(bg.matrixWorld);
      fg.visible = true; fg.position.lerpVectors(fall.from, to, k); fg.position.y += Math.sin(Math.PI * k) * 0.04 * (1 - k);
      if (k >= 1) { items.current = [...items.current, fall.spot]; state.groceryBasket = items.current.map((i) => i.kind); falling.current = null; fg.visible = false; bump(); }
    } else if (fg) fg.visible = false;

    // ---- the player's basket: in the right hand, or on the belt while paying ----
    const co = checkout.current;
    if (bg) {
      const onBelt = co?.who === "player" && me.kind === "pay" && me.plan !== null && now - me.t0 < me.plan.total - 0.75;
      bg.visible = !!state.groceryBasket && !state.home;
      // (What's in it, for the others in a room to see the same basket.)
      state.basketShown = state.groceryBasket && !onBelt ? visibleItems("player", items.current) : null;
      if (onBelt) { bg.position.copy(at3([spots.basket[0], spots.basket[1] + 0.27, spots.basket[2]])); bg.rotation.set(0, yawOf(layout.service.yaw), 0); }
      else {
        const fore = state.avatar.body[11];
        if (fore) { fore.updateWorldMatrix(true, false); handWorld(fore, bg.position); bg.rotation.set(0, state.rotY + Math.PI / 2, 0); }
      }
    }
    // The thing in the left hand on its way to the basket.
    const hi = heldItemG.current;
    if (hi) {
      const fore = state.avatar.body[9];
      hi.visible = !!me.holding && !!fore;
      if (hi.visible && fore) { fore.updateWorldMatrix(true, false); handWorld(fore, hi.position); hi.position.y -= 0.03; hi.children.forEach((c) => { c.visible = c.userData["kind"] === me.holding; }); }
    }

    // ---- a shopper now and then (only while someone is about) ----
    // In a room the host runs the shopper and sends each new part of their visit; everyone plays the same moves
    // from the same start (planFor), so all see the same shopper doing the same thing.
    const link = state.groceryLink, host = !link || link.isHost();
    const wall = performance.now() / 1000, srvNow = serverNow();
    const toSrv = (t: number) => Math.round(srvNow - (now - t) * 1000), fromSrv = (t: number) => now - (srvNow - t) / 1000;
    const planFor = (stage: Shopper["stage"], at: [number, number, number], wants: Source[], n = 0): Plan | null => {
      const here: [number, number] = [at[0], at[1]], yaw = at[2], svc = layout.service;
      if (stage === "approach") return makePlan([walkSeg(here, yaw, SHOP_DOOR, Math.PI, { basket: false, bag: false })]);
      if (stage === "take") return takeBasket(here, yaw, pile, false);
      if (stage === "pick") return wants[0] ? pickItem(here, yaw, wants[0], false) : null;
      if (stage === "queue") return makePlan(walkRoute(here, yaw, [svc.x - 0.2, svc.z - 1.1], svc.yaw, { basket: true, bag: false }));
      if (stage === "pay") return withWalk(payPlan([svc.x, svc.z], svc.yaw, layout, n), here, yaw, [svc.x, svc.z], svc.yaw);
      if (stage === "return") return returnBasket(here, yaw, pile, true);
      return null;
    };
    const doorFor = (stage: Shopper["stage"], t0: number) => {
      if (stage !== "enter" && stage !== "leave") return;
      const leaf = stage === "enter" ? "right" : "left", lead = stage === "enter" ? enterLead(SHOP_DOOR) : leaveLead([0, -1.25]);
      state.extraDoorUses = [...state.extraDoorUses.filter((u) => wall - u.start < 30), { key: layout.key, leaf, mode: "open", start: wall - (now - t0), lead, pass: lead + OPENER_PASS[leaf] }];
    };
    let sh = shopper.current;
    let changed = false;
    if (!host) {
      const w = link!.latest(), tag = w ? `${w.from}:${w.n}` : "";
      if (w && tag !== heard.current) {
        heard.current = tag;
        const s = w.sh;
        if (!s) { if (sh && sh.stage !== "leave") { shopper.current = null; sh = null; bump(); } }
        else if (sh && sh.id === s.id && sh.k === s.k) sh.t0 = fromSrv(s.t0);
        else {
          const t0 = fromSrv(s.t0), stage = s.stage as Shopper["stage"], wants = s.wants.flatMap((i) => (srcs[i] ? [srcs[i]!] : []));
          const look = sh?.id === s.id ? sh.look : { phase: 0, last: null };
          sh = shopper.current = { id: s.id, color: bodyColor(s.fem ? "female" : "male"), stage, k: s.k, plan: planFor(stage, s.at, wants, s.basket?.length ?? 0), t0, prev: -1, at: s.at, pose: { x: s.at[0], z: s.at[1], yaw: s.at[2], crouch: 0, lean: 0, left: null, right: null }, basket: s.basket ? s.basket.map((i) => ({ ...i, kind: i.kind as ItemKind })) : stage === "pick" || stage === "queue" || stage === "pay" || stage === "return" ? [] : null, bag: s.bag as ItemKind[] | null, wants, holding: s.holding as ItemKind | null, side: s.at[0] > 0 ? 1 : -1, look };
          doorFor(stage, t0);
          bump();
        }
      }
    }
    const someoneNear = Math.hypot(state.pos.x - f.ox, state.pos.z - f.oz) < 60 || (!!link && state.others.some((o) => Math.hypot(o.x - f.ox, o.z - f.oz) < 60));
    if (host && !sh && someoneNear && clerkOn.current && !staffed) {
      nextShopper.current -= dt;
      if (nextShopper.current <= 0) {
        nextShopper.current = 50 + Math.random() * 60;
        const side = Math.random() < 0.5 ? 1 : -1, picks = [...srcs].sort(() => Math.random() - 0.5).slice(0, 2 + Math.floor(Math.random() * 3));
        const at: [number, number, number] = [side * 9, 2.6, -side * Math.PI / 2];
        sh = shopper.current = { id: Math.floor(Math.random() * 1e6), color: bodyColor(Math.random() < 0.5 ? "female" : "male"), stage: "approach", k: 0, plan: planFor("approach", at, picks), t0: now, prev: -1, at, pose: { x: at[0], z: at[1], yaw: 0, crouch: 0, lean: 0, left: null, right: null }, basket: null, bag: null, wants: picks, holding: null, side, look: { phase: 0, last: null } };
        changed = true;
        bump();
      }
    }
    // Anyone being served at the register (here, or another player in the room).
    const busy = !!checkout.current || ((me.kind === "pay" || me.kind === "handPay") && !!me.plan);
    // Working the till: everyone waiting stands in one line along the counter, first come first served.
    const lineOrder = myShift ? [...(host && shopper.current ? [shopper.current] : []), ...extras.current].filter((q) => q.stage === "queue").sort((a, b) => (a.qAt ?? 0) - (b.qAt ?? 0)) : [];
    // (Someone already on their way to pay counts too: their checkout only starts once their basket is down, and the
    // next in line used to set off at the same time — its basket never got a checkout, and it stood frozen.)
    const paying = [...(shopper.current ? [shopper.current] : []), ...extras.current].some((q) => q.stage === "pay");
    const tillFree = !busy && !paying && !state.groceryScan && !arm.current.hand;
    /** One shopper's frame; false once they're out of the store (gone). */
    const stepShopper = (sh: Shopper, rig: BodyRig | null): boolean => {
      const t = now - sh.t0, mine = !!sh.extra || host;
      const next = (stage: Shopper["stage"]) => {
        const at: [number, number, number] = [sh.pose.x, sh.pose.z, sh.pose.yaw]; sh.stage = stage; sh.k += 1; sh.at = at; sh.t0 = now; sh.prev = -1;
        // (Paying a player at the till: the basket goes down and they wait, however long the scanning takes.)
        sh.plan = planFor(stage, at, sh.wants, myShift ? 0 : sh.basket?.length ?? 0);
        if (stage === "queue") { sh.qAt = now; sh.qIdx = undefined; }
        if (!sh.extra) changed = true;
      };
      if (sh.stage === "enter") {
        const total = ENTER.done + enterLead(SHOP_DOOR);
        const pose = enterPose(Math.min(t, total), SHOP_DOOR, Math.PI);
        sh.pose = { x: pose.x, z: pose.z, yaw: pose.yaw, crouch: 0, lean: pose.lean, left: pose.left, right: pose.right };
        if (mine && t >= total) next("take");
      } else if (sh.stage === "leave") {
        const from: [number, number] = [0, -1.25], total = LEAVE.done + leaveLead(from);
        const pose = leavePose(Math.min(t, total), from, 0);
        sh.pose = { x: pose.x, z: pose.z, yaw: pose.yaw, crouch: 0, lean: pose.lean, left: sh.bag ? sh.pose.left : pose.left, right: pose.right };
        if (t >= total) {
          // Out on the sidewalk: one of the street's people again, off home to an apartment building (never gone).
          // (The host's people are everyone's.)
          if (host) {
            const [wx, wz] = toWorld(layout.frame, sh.pose.x, sh.pose.z);
            state.npcAdopt.push({ x: wx, z: wz, yaw: worldYaw(layout.frame, sh.pose.yaw), female: sh.color === bodyColor("female"), holder: "", home: true });
            if (!sh.extra) changed = true;
          }
          return false;
        }
      } else if (sh.stage === "queue") {
        // The walk to a step back from the register (working it: to their place in the line, stepping up as it
        // moves), then waiting there until it's free.
        const idx = myShift ? lineOrder.indexOf(sh) : -1;
        if (myShift && idx >= 0 && sh.qIdx !== idx) {
          sh.qIdx = idx;
          const [qx, qz] = lineSpot(idx);
          sh.plan = makePlan(walkRoute([sh.pose.x, sh.pose.z], sh.pose.yaw, [qx, qz], Math.PI, { basket: true, bag: false })); sh.t0 = now; sh.prev = -1;
        }
        if (sh.plan) {
          const r = planAt(sh.plan, now - sh.t0, sh.prev); sh.prev = now - sh.t0; sh.pose = r.pose;
          if (r.done) sh.plan = null;
        } else if (myShift ? mine && idx === 0 && myShift.phase === "working" && tillFree : host && !busy && !peerWork) {
          next("pay");
        }
      } else if (sh.plan) {
        // Someone in the way (this player inside, or another in the room): wait for them to pass rather than walk
        // through them.
        if (mine) {
          const ahead = planAt(sh.plan, t + 0.35).pose;
          const people = [...(there && !me.plan && !myShift ? [local()] : []), ...state.others.map((o) => toLocal(f, o.x, o.z))];
          // (Once waiting they keep waiting until the way has been clear a moment — stopping and going every other
          // frame made them crawl with shaking legs.)
          const blocked = people.some(([px, pz]) => { const dNow = Math.hypot(sh.pose.x - px, sh.pose.z - pz), dAhead = Math.hypot(ahead.x - px, ahead.z - pz); return dAhead < (sh.waitT ? 0.9 : 0.75) && dAhead < dNow - 0.01; });
          sh.waitT = blocked ? 0.35 : Math.max(0, (sh.waitT ?? 0) - dt);
          if (sh.waitT > 0) sh.t0 += dt;
        }
        // Paying the player at the till: once the basket is down they wait (hands resting) until the bag is held out.
        if (myShift && sh.stage === "pay" && !sh.handed) { const fz = sh.plan.total - (0.75 + HOLD_OUT + GRAB_BAG) + 0.05; if (now - sh.t0 > fz) sh.t0 = now - fz; }
        const r = planAt(sh.plan, now - sh.t0, sh.prev);
        sh.prev = now - sh.t0; sh.pose = r.pose;
        for (const ev of r.events) {
          if (ev === "basket") sh.basket = [];
          if (ev === "take") sh.holding = sh.wants[0]?.kind ?? null;
          // (Where it lands follows from who they are and how many are in already: the same for everyone.)
          if (ev === "drop" && sh.holding && sh.basket) { const rnd = seeded(sh.id * 31 + sh.basket.length); sh.basket.push({ kind: sh.holding, ...landingSpot(sh.basket, rnd), rot: rnd() * 6 }); sh.holding = null; bump(); }
          if (ev === "basketDown" && sh.stage === "pay" && !checkout.current) checkout.current = { who: sh.id, t0: now, items: [...(sh.basket ?? [])] };
          if (ev === "bag" && sh.stage === "pay") sh.bag = (sh.basket ?? []).map((i) => i.kind);
          if (ev === "basketUp" && sh.stage === "pay") { sh.basket = []; bump(); }
          if (ev === "basketDown" && sh.stage === "return") { sh.basket = null; bump(); }
        }
        if (r.done && mine) {
          if (sh.stage === "approach") {
            // At the door: it opens for them (everyone sees it swing) and in they go.
            next("enter"); doorFor("enter", now);
          } else if (sh.stage === "take" || sh.stage === "pick") {
            if (sh.stage === "pick") sh.wants.shift();
            next(sh.wants[0] ? "pick" : "queue");
          } else if (sh.stage === "pay") next("return");
          else if (sh.stage === "return") { next("leave"); doorFor("leave", now); }
        }
      }
      // The bag rides in the left hand once they have it.
      if (sh.bag && sh.stage !== "pay") sh.pose = { ...sh.pose, left: { at: [0, 0, 0], blend: 0, pole: "out" } };
      if (rig) { poseBody(rig, sh.pose, world, yawOf, sh.look, dt); if (sh.bag && sh.stage !== "pay") rigBag(rig); }
      return true;
    };
    if (sh && !stepShopper(sh, shopperRig)) { shopper.current = null; sh = null; bump(); }
    if (extras.current.length) { const n0 = extras.current.length; extras.current = extras.current.filter((x) => stepShopper(x, null)); if (extras.current.length !== n0) bump(); }
    // Working the till: more come in now and then (up to three at once — never more; another soon after one is done,
    // and now and then a quiet ten seconds).
    if (myShift && myShift.phase === "working") {
      const active = [...(host && shopper.current ? [shopper.current] : []), ...extras.current].filter((q) => q.stage !== "return" && q.stage !== "leave" && q.stage !== "away").length;
      workSpawn.current -= dt;
      if (active >= 3) workSpawn.current = Math.min(workSpawn.current, 1.5 + Math.random() * 1.5);
      else if (workSpawn.current <= 0) {
        const r = Math.random();
        workSpawn.current = r < 0.15 ? 9 + Math.random() : r < 0.4 ? 1.5 + Math.random() * 1.5 : 4 + Math.random() * 4;
        const side = Math.random() < 0.5 ? 1 : -1, picks = [...srcs].sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 3));
        const at: [number, number, number] = [side * 9, 2.6, -side * Math.PI / 2], fem = Math.random() < 0.5;
        extras.current = [...extras.current, { id: Math.floor(Math.random() * 1e6), color: bodyColor(fem ? "female" : "male"), stage: "approach", k: 0, plan: planFor("approach", at, picks), t0: now, prev: -1, at, pose: { x: at[0], z: at[1], yaw: 0, crouch: 0, lean: 0, left: null, right: null }, basket: null, bag: null, wants: picks, holding: null, side, look: { phase: 0, last: null }, extra: true }];
        bump();
      }
    }
    // The host tells the room: each new part of the visit at once; the start pushed back (waiting for someone to
    // pass) now and then.
    if (link && host) {
      const cur = shopper.current, ws = cur ? { id: cur.id, fem: cur.color === bodyColor("female"), stage: cur.stage, k: cur.k, t0: toSrv(cur.t0), at: cur.at, wants: cur.wants.map((w) => srcs.findIndex((q) => q.kind === w.kind && q.fixture === w.fixture && q.stand[0] === w.stand[0] && q.stand[1] === w.stand[1])), basket: cur.basket, bag: cur.bag, holding: cur.holding } : null;
      const key = ws ? `${ws.id}:${ws.k}` : "none", moved = ws && Math.abs(ws.t0 - sentT0.current) > 60;
      if (changed || key !== sentKey.current || (moved && wall - sentAt.current > 0.3) || wall - sentAt.current > 5) {
        // (Its things as they were when this part began: the moves add the rest.)
        if (changed || key !== sentKey.current) sentSnap.current = ws ? { basket: ws.basket ? ws.basket.map((i) => ({ ...i })) : null, bag: ws.bag ? [...ws.bag] : null, holding: ws.holding } : null;
        if (ws && sentSnap.current) Object.assign(ws, sentSnap.current);
        link.publish(ws); sentKey.current = key; sentT0.current = ws?.t0 ?? 0; sentAt.current = wall;
      }
    }
    const shopperNow = shopper.current;
    // The shopper's basket, bag and the thing in hand follow their hands.
    placeAtHand(shopperBasket.current, shopperRig.foreR.current, !!shopperNow?.basket && !(checkout.current?.who === shopperNow?.id && shopperNow?.stage === "pay" && shopperNow.plan !== null && now - shopperNow.t0 < shopperNow.plan.total - 0.75), shopperNow ? yawOf(shopperNow.pose.yaw) + Math.PI / 2 : 0);
    if (shopperNow?.basket && checkout.current?.who === shopperNow.id && shopperBasket.current && shopperNow.stage === "pay" && shopperNow.plan && now - shopperNow.t0 < shopperNow.plan.total - 0.75) {
      shopperBasket.current.visible = true; shopperBasket.current.position.copy(at3([spots.basket[0], spots.basket[1] + 0.27, spots.basket[2]])); shopperBasket.current.rotation.set(0, yawOf(layout.service.yaw), 0);
    }
    placeAtHand(shopperBag.current, shopperRig.foreL.current, !!shopperNow?.bag, shopperNow ? yawOf(shopperNow.pose.yaw) : 0);
    placeAtHand(shopperItem.current, shopperRig.foreL.current, !!shopperNow?.holding, 0);
    if (shopperItem.current && shopperNow?.holding) shopperItem.current.children.forEach((c) => { c.visible = c.userData["kind"] === shopperNow.holding; });

    // The shopper and the clerk are solid to the player (walking into them leans on them).
    if (there) {
      const extra: { x: number; z: number; r: number }[] = [];
      const shNow = shopper.current;
      for (const q of [shNow, ...extras.current]) if (q && q.stage !== "approach" && q.stage !== "away") { const [wx, wz] = world(q.pose.x, q.pose.z); extra.push({ x: wx, z: wz, r: 0.3 }); }
      if (clerk.root.current?.visible) { const cr = clerk.root.current.position; extra.push({ x: cr.x, z: cr.z, r: 0.3 }); }
      state.staffBodies = [...state.staffBodies, ...extra];
    }
    // ---- the clerk: idle at the register, or bagging ----
    const s = layout.staff, root = clerk.root.current;
    // The clerk's day: walking in before opening, at the till while open, walking out after closing, gone at night.
    const shift = shiftAt(businessHours({ kind: layout.kind, venue: layout.venue }), timeInfo(state.elapsed).hours, GAME_MINUTE);
    clerkOn.current = shift.phase === "working";
    if (root && clerk.hips.current && shift.phase !== "working") {
      const arriving = shift.phase === "arriving";
      if (shift.phase === "off") root.visible = false;
      else {
        const pk = `${shift.phase}`;
        if (commute.current.key !== pk) commute.current = { key: pk, path: commutePath(layout, [s.x, s.z], 0, arriving), doorDone: false };
        const cp = commutePose(commute.current.path, 0, shift.t, arriving, s.yaw, shiftWindow(arriving, GAME_MINUTE));
        root.visible = cp.visible;
        poseBody(clerk, { x: cp.x, z: cp.z, yaw: cp.yaw, crouch: 0, lean: 0.04, left: null, right: null }, world, yawOf, clerkLook.current, dt);
        // The door swings open for them as they get there.
        if (!commute.current.doorDone && shift.t > cp.doorTime - 0.9) {
          commute.current.doorDone = true;
          const wall = performance.now() / 1000, leaf = arriving ? "right" : "left";
          state.extraDoorUses = [...state.extraDoorUses.filter((u) => wall - u.start < 30), { key: layout.key, leaf, mode: "open", start: wall, lead: 0.8, pass: 0.8 + OPENER_PASS[leaf] }];
        }
      }
    }
    const cm = clerkMove.current;
    if (shift.phase !== "working") { cm.aside = false; cm.walk = null; cm.x = s.x; cm.z = s.z; cm.yaw = s.yaw; }
    // A player working the till: the clerk steps out from behind the register to the counter's far end (and back after).
    if (root && clerk.hips.current && shift.phase === "working" && (cm.aside !== staffed || cm.walk || cm.aside)) {
      root.visible = true;
      const aside: [number, number] = [s.x - 0.05, cfx.z - cfx.w / 2 - 0.6];
      if (cm.aside !== staffed) {
        cm.aside = staffed; cm.t0 = now; cm.doors = [];
        if (staffed) cm.walk = pathWalk([[cm.x, cm.z], [s.x, s.z - 0.45], aside], cm.yaw, s.yaw);
        else {
          // The player's shift is over (time up or ended): the clerk walks out of the store by the left leaf and
          // straight back in by the right one to the register — one continuous walk, the door opening each way.
          const out = commutePath(layout, [s.x, s.z], 0, false).pts, back = commutePath(layout, [s.x, s.z], 0, true).pts;
          const turn: [number, number] = [0, 3.4];
          const pts: [number, number][] = [[cm.x, cm.z], [s.x, s.z - 0.45], ...out.slice(1, -1), turn, ...back.slice(2)];
          cm.walk = pathWalk(pts, cm.yaw, s.yaw);
          // When the walk passes the doorway (going out, then coming in).
          let was = false;
          for (let t = 0; t <= cm.walk.T; t += 0.05) {
            const a = cm.walk.at(t), at = Math.abs(a.x) < 1.4 && a.z > -1.3 && a.z < 0.6;
            if (at && !was) cm.doors.push({ t: t - 0.9, leaf: cm.doors.length ? "right" : "left" });
            was = at;
          }
        }
      }
      for (const d of cm.doors.splice(0).filter((d) => { if (now - cm.t0 < d.t) return true; const wall = performance.now() / 1000; state.extraDoorUses = [...state.extraDoorUses.filter((u) => wall - u.start < 30), { key: layout.key, leaf: d.leaf, mode: "open", start: wall, lead: 0.8, pass: 0.8 + OPENER_PASS[d.leaf] }]; return false; })) cm.doors.push(d);
      if (cm.walk) {
        const a = cm.walk.at(Math.min(now - cm.t0, cm.walk.T)); cm.x = a.x; cm.z = a.z; cm.yaw = a.yaw;
        if (now - cm.t0 >= cm.walk.T) cm.walk = null;
      }
      poseBody(clerk, { x: cm.x, z: cm.z, yaw: cm.yaw, crouch: 0, lean: 0.04, left: null, right: null }, world, yawOf, clerkLook.current, dt);
    } else if (root && clerk.hips.current && shift.phase === "working") {
      root.visible = true;
      const [cx, cz] = world(s.x, s.z);
      root.position.set(cx, SIDEWALK_H, cz); root.rotation.y = yawOf(s.yaw);
      clerk.hips.current.position.y = 0.95 + Math.sin(now * 1.6) * 0.005;
      clerk.armL.current?.rotation.set(-0.3, 0, 0.12); clerk.foreL.current?.rotation.set(-0.9, 0, 0);
      clerk.armR.current?.rotation.set(-0.3, 0, -0.12); clerk.foreR.current?.rotation.set(-0.9, 0, 0);
      clerk.head.current?.rotation.set(0.1, Math.sin(now * 0.3) * 0.25, 0);
      root.updateMatrixWorld(true);
    }
    // ---- the checkout, shared in a room: this player's sent; another's served here too (one at a time) ----
    if (link) {
      const c0 = checkout.current;
      link.myCheckout(c0?.who === "player" ? { t0: c0.srv ?? toSrv(c0.t0), items: c0.items, ...(c0.hand ? { hand: true } : {}) } : null);
      if (!c0) for (const rc of link.checkouts()) {
        const t0 = fromSrv(rc.t0);
        if ((myShift && !rc.hand) || now - t0 < coLength({ hand: !!rc.hand, items: rc.items as InBasket[] }) - 0.1) { checkout.current = { who: `peer:${rc.id}`, t0, items: rc.items.map((i) => ({ ...i, kind: i.kind as ItemKind })), ...(rc.hand ? { hand: true } : {}) }; bump(); break; }
      }
    }
    const c = checkout.current;
    // Another player's basket on the belt till they take it back (their own hand shows it again after).
    const pb = peerBasket.current;
    if (pb) {
      pb.visible = !!c && !c.hand && typeof c.who === "string" && c.who.startsWith("peer:") && (staffed || now - c.t0 < baggingTime(c.items.length) + GRAB_BAG + HOLD_OUT + 0.75);
      if (pb.visible) { pb.position.copy(at3([spots.basket[0], spots.basket[1] + 0.27, spots.basket[2]])); pb.rotation.set(0, yawOf(layout.service.yaw), 0); }
    }
    let bagged = 0, bagInHand = false, holding: number | null = null, gone: number[] | null = null;
    if (myShift) {
      // This player scans: the panel (ScanPanel) says which went in the bag; the arm moves each one there in turn.
      if (c && !state.groceryScan && !arm.current.hand && myShift.phase === "working") { state.groceryScan = { items: c.items.map((i) => i.kind), bagged: [], done: false }; arm.current = { seen: 0, q: [], done: [], cur: null, hand: null }; }
      // (A player customer who left meanwhile: nobody to serve.)
      if (c && typeof c.who === "string" && c.who.startsWith("peer:") && !link0?.checkouts().some((x) => `peer:${x.id}` === c.who)) { checkout.current = null; state.groceryScan = null; arm.current = { seen: 0, q: [], done: [], cur: null, hand: null }; bump(); }
      const A = arm.current, sc2 = state.groceryScan;
      if (sc2) while (A.seen < sc2.bagged.length) A.q.push(sc2.bagged[A.seen++]!);
      if (A.cur && now - A.cur.t0 >= MOVE) { A.done.push(A.cur.i); A.cur = null; }
      if (!A.cur && A.q.length) A.cur = { i: A.q.shift()!, t0: now };
      const cc = checkout.current;
      if (cc && sc2 && sc2.done && !A.cur && !A.q.length && !A.hand && A.done.length === cc.items.length) {
        // Done: the bag goes over (the customer's hand comes up for it as the arm brings it).
        A.hand = { t0: now, given: false };
        if (typeof cc.who === "number") { const who = [shopper.current, ...extras.current].find((q) => q?.id === cc.who); if (who) who.handed = true; }
        else handAt.current = serverNow();
      }
      if (A.hand) {
        const ht = now - A.hand.t0;
        if (!A.hand.given && ht >= HAND_GRAB + HAND_OUT + 0.05) { A.hand.given = true; checkout.current = null; state.groceryScan = null; bump(); }
        if (ht >= HAND_GRAB + HAND_OUT + 0.05 + HAND_BACK) { arm.current = { seen: 0, q: [], done: [], cur: null, hand: null }; handAt.current = 0; }
      }
      const B = arm.current, ck = B.cur ? (now - B.cur.t0) / MOVE : 0;
      bagged = B.done.length;
      holding = B.cur && ck >= 0.22 && ck < 0.8 ? B.cur.i : null;
      gone = [...B.done, ...(B.cur && ck >= 0.22 ? [B.cur.i] : [])];
      bagInHand = !!B.hand && !B.hand.given && now - B.hand.t0 >= 0.55 * (HAND_GRAB + HAND_OUT);
      const c1 = checkout.current;
      link0?.setWork({ key: layout.key, who: c1 ? (typeof c1.who === "number" ? `npc:${c1.who}` : c1.who === "player" ? "" : c1.who.slice(5)) : "", gone: [...gone], hand: handAt.current });
    } else link0?.setWork(null);
    if (c && !myShift && peerWork) {
      // Another player scans: what they've taken out shows gone; it ends when the customer has their bag.
      const whoId = c.who === "player" ? state.myPeer : typeof c.who === "string" ? c.who.slice(5) : null;
      gone = whoId && peerWork.who === whoId ? peerWork.gone : [];
      bagged = gone.length;
      const over = c.who === "player" ? !((me.kind === "pay") && me.plan) : typeof c.who === "string" ? !link0?.checkouts().some((x) => `peer:${x.id}` === c.who) : true;
      if (over) { checkout.current = null; bump(); }
    } else if (c && !myShift) {
      const t = now - c.t0, n = c.items.length;
      const basketAt = (i: number): [number, number, number] => { const it = c.items[i]!; const cos = Math.cos(layout.service.yaw), sin = Math.sin(layout.service.yaw); return [spots.basket[0] + it.x * cos + it.z * sin, spots.basket[1] + 0.03 + it.y, spots.basket[2] - it.x * sin + it.z * cos]; };
      // (Paid from the hands: each thing straight from the belt into the customer's hand, no bag.)
      const cl = c.hand ? (() => { const h = clerkHandAt(t, n, (i) => ((c.items[i]?.x ?? 0) > 0 ? 1 : -1), layout); return { reach: h.reach, holding: h.holding as number | "bag" | null, bagged: h.taken }; })() : clerkAt(t, n, basketAt, layout);
      bagged = cl.bagged; bagInHand = cl.holding === "bag"; holding = typeof cl.holding === "number" ? cl.holding : null;
      if (cl.reach && root) { clerk.head.current?.rotation.set(0.35, 0, 0); reachArm(clerk.armR.current, clerk.foreR.current, at3(cl.reach.at), POLES[cl.reach.pole](-1), cl.reach.blend); }
      if (t > coLength(c)) { checkout.current = null; bump(); }
    }
    const handFore = myShift ? state.avatar.body[11] ?? null : clerk.foreR.current;
    // Things leave the basket as the clerk takes them; the bag on the counter fills; it goes over with the clerk's hand.
    const cb = counterBag.current;
    if (cb) {
      cb.visible = staffed ? !!c && !bagInHand : !!c && !c.hand && !bagInHand && !(c && now - c.t0 > checkoutLength(c.items.length) - 0.6);
      cb.position.copy(at3([spots.bag[0], spots.bag[1] + 0.4, spots.bag[2]])); cb.rotation.set(0, yawOf(layout.service.yaw), 0);
      cb.userData["n"] = bagged;
    }
    if (bagInHand && handFore && cb) { cb.visible = true; handFore.updateWorldMatrix(true, false); handWorld(handFore, cb.position); cb.userData["n"] = c?.items.length ?? bagged; }
    const ci = clerkItem.current;
    if (ci) {
      ci.visible = holding !== null && !!c && !!handFore;
      if (ci.visible && c && handFore) { handFore.updateWorldMatrix(true, false); handWorld(handFore, ci.position); ci.children.forEach((g) => { g.visible = g.userData["kind"] === c.items[holding!]?.kind; }); }
    }
    if (c && c.items.length !== (c as Checkout & { shown?: number }).shown) { (c as Checkout & { shown?: number }).shown = c.items.length; }
    // (Redrawn as each thing leaves the basket, so they go one by one.)
    const cv = checkoutView.current;
    const goneKey = gone ? gone.join(",") : null;
    if (cv.who !== (c?.who ?? null) || cv.bagged !== bagged || cv.holding !== holding || (cv.gone?.join(",") ?? null) !== goneKey) { checkoutView.current = { who: c?.who ?? null, bagged, holding, gone: gone ? [...gone] : null }; bump(); }
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") Object.assign(window, { __grocery: { checkout: c ? { who: c.who, t: now - c.t0, n: c.items.length } : null, view: checkoutView.current, kick: () => { nextShopper.current = 0; }, shopper: shopper.current ? { id: shopper.current.id, k: shopper.current.k, plan: !!shopper.current.plan, wants: shopper.current.wants.length, x: +shopper.current.pose.x.toFixed(2), z: +shopper.current.pose.z.toFixed(2), stage: shopper.current.stage, basket: shopper.current.basket?.length ?? null, bag: shopper.current.bag?.length ?? null } : null, nextShopper: nextShopper.current } });
  }, -0.65);

  const checkoutView = useRef<{ who: Checkout["who"] | null; bagged: number; holding: number | null; gone: number[] | null }>({ who: null, bagged: 0, holding: null, gone: null });
  const kinds = Object.keys(GROCERY_PRICE) as ItemKind[];
  const sh = shopper.current, co = checkout.current;
  const view = checkoutView.current;
  // What still shows in each basket while it's on the belt: only what the clerk hasn't taken yet.
  const visibleItems = (who: Checkout["who"], list: InBasket[]) => (view.who === who ? list.filter((_, i) => (view.gone ? !view.gone.includes(i) : i >= view.bagged && i !== view.holding)) : list);
  const beltWorld = (it: InBasket): [number, number, number] => { const cos = Math.cos(layout.service.yaw), sin = Math.sin(layout.service.yaw), [x, z] = world(spots.basket[0] + it.x * cos + it.z * sin, spots.basket[2] - it.x * sin + it.z * cos); return [x, SIDEWALK_H + spots.basket[1] + 0.03, z]; };
  const pileCount = 6 - (state.groceryBasket ? 1 : 0) - (sh?.basket ? 1 : 0) - extras.current.filter((x) => x.basket).length;
  const pileTop = pileSpot(pile);
  const placeShopper = (q: Shopper, rig: BodyRig, g: ShopperGroups, dt: number) => {
    poseBody(rig, q.pose, world, yawOf, q.look, dt);
    if (q.bag && q.stage !== "pay") rigBag(rig);
    const now = state.simulationTime, onBelt = checkout.current?.who === q.id && q.stage === "pay" && q.plan !== null && now - q.t0 < q.plan.total - 0.75;
    placeAtHand(g.basket, rig.foreR.current, !!q.basket && !onBelt, yawOf(q.pose.yaw) + Math.PI / 2);
    if (onBelt && g.basket && q.basket) { g.basket.visible = true; g.basket.position.copy(at3([spots.basket[0], spots.basket[1] + 0.27, spots.basket[2]])); g.basket.rotation.set(0, yawOf(layout.service.yaw), 0); }
    placeAtHand(g.bag, rig.foreL.current, !!q.bag, yawOf(q.pose.yaw));
    placeAtHand(g.item, rig.foreL.current, !!q.holding, 0);
    if (g.item && q.holding) g.item.children.forEach((c) => { c.visible = c.userData["kind"] === q.holding; });
  };
  return <group>
    {/* The pile of baskets by the door (one fewer for each in use). */}
    {Array.from({ length: Math.max(0, pileCount) }, (_, k) => { const [x, z] = world(pile.x, pile.z); return <group key={k} position={[x, SIDEWALK_H + 0.27 + k * 0.07, z]} rotation-y={yawOf(0) + Math.PI / 2}><Basket looks={looks} items={[]} /></group>; })}
    <group ref={basketG} visible={false}><Basket looks={looks} items={visibleItems("player", items.current)} /></group>
    <group ref={heldItemG} visible={false}>{kinds.map((k) => <group key={k} userData={{ kind: k }} visible={false}><ItemModel kind={k} looks={looks} /></group>)}</group>
    <group ref={fallG} visible={false}>{falling.current && <ItemModel kind={falling.current.kind} looks={looks} />}</group>
    <group ref={counterBag} visible={false}><GroceryBagModel items={view.bagged} looks={looks} /></group>
    <group ref={clerkItem} visible={false}>{kinds.map((k) => <group key={k} userData={{ kind: k }} visible={false}><ItemModel kind={k} looks={looks} /></group>)}</group>
    {/* Things paid for from the hands, on the belt till the clerk hands each back. */}
    {co?.hand && co.items.map((it, i) => (view.who === co.who && (i < view.bagged || i === view.holding) ? null : <group key={`belt${i}`} position={beltWorld(it)} rotation-y={yawOf(layout.service.yaw)}><ItemModel kind={it.kind} looks={looks} /></group>))}
    <group ref={peerBasket} visible={false}>{co && typeof co.who === "string" && co.who.startsWith("peer:") && <Basket looks={looks} items={visibleItems(co.who, co.items)} />}</group>
    <CharacterBody rig={clerk} color={clerkColor} /><NpcOutfit rig={clerk} color={clerkColor} id={41} />
    {sh && <>
      <CharacterBody rig={shopperRig} color={sh.color} /><NpcOutfit key={sh.id} rig={shopperRig} color={sh.color} id={sh.id} />
      <group ref={shopperBasket} visible={false}><Basket looks={looks} items={sh.basket ? visibleItems(sh.id, sh.basket) : []} /></group>
      <group ref={shopperBag} visible={false}><GroceryBagModel items={sh.bag?.length ?? 0} looks={looks} /></group>
      <group ref={shopperItem} visible={false}>{kinds.map((k) => <group key={k} userData={{ kind: k }} visible={false}><ItemModel kind={k} looks={looks} /></group>)}</group>
    </>}
    {extras.current.map((x) => <ExtraShopper key={x.id} sh={x} looks={looks} kinds={kinds} items={x.basket ? visibleItems(x.id, x.basket) : []} place={placeShopper} />)}
    <InteractionPrompt state={state} sample={() => ({ ...promptRef.current, time: state.simulationTime })} />
    {void pileTop}
  </group>;
}

type ShopperGroups = { basket: THREE.Group | null; bag: THREE.Group | null; item: THREE.Group | null };
/** One of the shoppers in line while a player works the till (posed and carrying, from Grocery's frame). */
function ExtraShopper({ sh, looks, kinds, items, place }: { sh: Shopper; looks: Looks & { basket: THREE.Material }; kinds: ItemKind[]; items: InBasket[]; place: (sh: Shopper, rig: BodyRig, g: ShopperGroups, dt: number) => void }) {
  const rig = useBodyRig();
  const basket = useRef<THREE.Group>(null), bag = useRef<THREE.Group>(null), item = useRef<THREE.Group>(null);
  useFrame((_, dt) => place(sh, rig, { basket: basket.current, bag: bag.current, item: item.current }, Math.min(dt, 0.1)), -0.6);
  return <>
    <CharacterBody rig={rig} color={sh.color} /><NpcOutfit rig={rig} color={sh.color} id={sh.id} />
    <group ref={basket} visible={false}><Basket looks={looks} items={items} /></group>
    <group ref={bag} visible={false}><GroceryBagModel items={sh.bag?.length ?? 0} looks={looks} /></group>
    <group ref={item} visible={false}>{kinds.map((k) => <group key={k} userData={{ kind: k }} visible={false}><ItemModel kind={k} looks={looks} /></group>)}</group>
  </>;
}

/** A move that starts with a few steps from where someone is to where the move begins. */
function withWalk(p: Plan, from: [number, number], fromYaw: number, to: [number, number], toYaw: number): Plan {
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 0.05) return p;
  return makePlan([...walkRoute(from, fromYaw, to, toYaw, { basket: true, bag: false }), ...p.segs]);
}

/** Keeps a thing at a hand (or hides it). */
function placeAtHand(g: THREE.Group | null, fore: THREE.Group | null, show: boolean, yaw: number) {
  if (!g) return;
  g.visible = show && !!fore;
  if (!g.visible || !fore) return;
  fore.updateWorldMatrix(true, false);
  handWorld(fore, g.position);
  g.rotation.set(0, yaw, 0);
}
/** A shopper's left arm carrying a bag: hanging, the elbow a little bent. */
function rigBag(rig: BodyRig) {
  rig.armL.current?.rotation.set(-0.15, 0, 0.18);
  rig.foreL.current?.rotation.set(-0.35, 0, 0);
}
