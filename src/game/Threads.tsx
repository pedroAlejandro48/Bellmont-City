// Threads, the clothes store, while playing (threads.ts has the layout and the rules): the racks with five of every
// piece, the shoe walls, pegboards and the hat table; the carts in their lanes by the door; this player's cart —
// taken with E, pushed like a bike at walking pace, both hands on its handle — and the pieces in it; picking a piece
// with E (the nearer hand takes it off its rail or shelf and lays it in the cart, on the pile); the fitting rooms
// (the curtain drawn back, in, the curtain shut, trying things on in front of the mirror, out again); the checkout
// (the clerk takes the pieces out of the cart last-in-first-out into bags, four to a bag, and puts the bags in the
// cart); leaving with the bags in your hands. Other players' carts are drawn where they push them.
import { useThree, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { warmMirrors } from "./mirrorWarm";
import { POLES, handWorld, reachArm } from "./arms";
import { BODY_PARTS, CharacterBody, useBodyRig, type BodyRig } from "./CharacterBody";
import { bodyColor } from "@/platform/account";
import { npcGender } from "./pedestrians";
import { NpcOutfit } from "./Outfit";
import { aimBox, aimRay, rayBox, type AimBox } from "./aim";
import { Outfit } from "./Outfit";
import { BAG_ITEMS, CLOTHES, pieceByN, roomTaken, wear, type Piece } from "./clothes";
import { SIDEWALK_H, cameraRelativeVelocity, circleBoxPush, timeInfo, type City, type SolidBox } from "./config";
import { holding, needFreeHands } from "./handsHeld";
import { InteractionPrompt, SIGN_NAME } from "./InteractionPrompt";
import { record, spend } from "./life";
import { mergeColored } from "./mergeModel";
import { quality } from "./quality";
import { INTERIOR_REACH } from "./Restaurants";
import { nearDoorInside, toLocal, toWorld, worldYaw, type Frame } from "./restaurantRoom";
import { toast, type GameState, type WorldReach } from "./state";
import { BAGGING, CART, COUNTER, SOCK_PAIR_H, SOCK_STACK, EXIT, ITEM, PAY, bagsOf, payAt, COPIES, COPY_GAP, CURTAIN_FREE, FIT_FRONT, PICK, PICK_T, PULL_M, TAKE, cartBox, cartFits, curtainEdge, fitInPose, fitOutPose, handleEnds, nudgeCart, pusherAt, slideCart, stackY, steerCart, threadsLayout, type FitPose, type FittingRoom, type Slot } from "./threads";
import { bagModel, cartModel, foldsInCart, garmentGeometry, garmentMaterial, hangerGeometry, smallModel } from "./threadsModels";
import { venueLayout } from "./venueRoom";

/** Walking pace pushing a cart. */
const CART_PACE = 1.25 * 1.75;
const turnTo = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));
const ease = (k: number) => { const u = Math.max(0, Math.min(1, k)); return u * u * (3 - 2 * u); };
/** The widest a hung piece is shown on a rail (the double rails' bars are RAIL2_BARS × 2 apart). */
const RACK_FIT = 0.62;
const hangs = (p: Piece) => p.slot === "top" || p.slot === "outer" || p.slot === "bottom" || p.slot === "dress";

/** A piece as it's carried or lies in a cart: hanging pieces flat on their hanger (folded if long), the rest as are. */
function pieceObject(p: Piece, inCart: boolean): THREE.Object3D {
  if (!hangs(p)) return smallModel(p);
  const g = new THREE.Group();
  const m = new THREE.Mesh(garmentGeometry(p, inCart && foldsInCart(p)), garmentMaterial(p)); m.castShadow = true; g.add(m);
  const h = new THREE.Mesh(hangerGeometry(), HANGER_MAT); g.add(h);
  return g;
}
const HANGER_MAT = new THREE.MeshStandardMaterial({ color: "#2b2b2f", roughness: 0.5, metalness: 0.3 });

export function Threads({ state, city }: { state: GameState; city: City }) {
  const b = useMemo(() => city.buildings.find((x) => x.venue === "clothing"), [city]);
  const layout = useMemo(() => (b ? venueLayout(b) : null), [b]);
  const T = useMemo(() => (layout ? threadsLayout(layout.bounds, layout.windowSide) : null), [layout]);
  const prompt = useRef({ visible: false, x: 0, y: 0, z: 0, label: "E" as string | undefined, box: null as AimBox | null });
  /** Each loose piece's (shoes, socks, hats, belts, ties, glasses) whole shape in the store's frame, from its model. */
  const slotBoxes = useMemo(() => new Map<Slot, THREE.Box3>(), []);
  const own = useRef(false), cartG = useRef<THREE.Group>(null), inCart = useRef<THREE.Group>(null), inHand = useRef<THREE.Group>(null), all = useRef<THREE.Group>(null);
  const curtains = useRef<(THREE.Group | null)[]>([]), peerCarts = useRef<(THREE.Group | null)[]>([]), bagsHeld = useRef<(THREE.Group | null)[]>([]);
  const shown = useRef({ cart: "", hand: "" }), peerShown = useRef<string[]>([]);
  // (The clerk: a man or a woman, blue or pink, picked at random per world.)
  const clerkColor = useMemo(() => bodyColor(npcGender(state.worldSeed, 4242)), [state.worldSeed]);
  const clerk = useBodyRig(), payItem = useRef<THREE.Group>(null), payBag = useRef<THREE.Group>(null);
  const [near, setNear] = useState(false), [fitRoom, setFitRoom] = useState<number | null>(null);
  // Fitting rooms close enough to see into: their mirrors are live (any curtain), the rest just glass.
  const [mirrors, setMirrors] = useState(""), nearSince = useRef(-1), thenCheckout = useRef(false);
  const camera = useThree((t) => t.camera), gl = useThree((t) => t.gl), scene = useThree((t) => t.scene);
  const curtainK = useRef<number[]>([]), hideCurtain = useRef<number | null>(null), layFrom = useRef<[number, number, number]>([0, 0, 0]);
  const v = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() }), []);
  const models = useMemo(() => ({ cart: cartModel(), line: Array.from({ length: 4 }, () => cartModel()), carried: [new THREE.Group(), new THREE.Group()], peers: Array.from({ length: 4 }, () => cartModel()), held: [bagModel(), bagModel()], counter: [0, 1].map(() => bagModel()), payBag: bagModel() }), []);

  useEffect(() => () => { state.thr.cart = null; }, [state]);

  // ---- the displays: every hanging piece (five copies, one instanced draw each), the hangers, and the shelves,
  // pegs and hat table merged into one mesh ----
  const displays = useMemo(() => {
    if (!T || !layout) return null;
    const f = layout.frame, group = new THREE.Group();
    group.position.set(f.ox, SIDEWALK_H, f.oz); group.rotation.y = f.rot;
    const hangSlots = T.slots.filter((s) => s.kind === "hang");
    const hangers = new THREE.InstancedMesh(hangerGeometry(), HANGER_MAT, hangSlots.length * COPIES);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
    let hi = 0;
    for (const s of hangSlots) {
      const p = pieceByN(s.n)!, inst = new THREE.InstancedMesh(garmentGeometry(p), garmentMaterial(p), COPIES);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), s.yaw);
      const wide = garmentGeometry(p).userData["width"] as number, fit = new THREE.Vector3(Math.min(1, RACK_FIT / wide), 1, 1);
      const dir = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
      for (let k = 0; k < COPIES; k++) {
        pos.set(s.x, s.y, s.z).addScaledVector(dir, (k - (COPIES - 1) / 2) * COPY_GAP);
        // (No hung piece is wider than RACK_FIT, so the two rows on a double rail never cut into each other.)
        m4.compose(pos, q, fit); inst.setMatrixAt(k, m4); m4.compose(pos, q, one); hangers.setMatrixAt(hi++, m4);
      }
      inst.castShadow = true; group.add(inst);
    }
    group.add(hangers);
    // Shoes, socks, belts and hats: built as their models, then baked into one mesh (vertex colours).
    const loose = new THREE.Group();
    // (Glasses keep their see-through lenses: drawn as they are, not baked.)
    for (const s of T.slots.filter((x) => x.kind === "glasses")) { const o = smallModel(pieceByN(s.n)!); o.position.set(s.x, s.y, s.z); o.rotation.y = s.yaw; o.updateMatrixWorld(true); slotBoxes.set(s, new THREE.Box3().setFromObject(o)); group.add(o); }
    for (const s of T.slots.filter((x) => x.kind !== "hang" && x.kind !== "glasses")) {
      const pc = pieceByN(s.n)!, o = s.kind === "socks" ? sockStack(pc) : smallModel(pc);
      // (Baking keeps a material's colour, not its pattern picture: a patterned part takes the piece's own colour.)
      o.traverse((m) => { const mesh = m as THREE.Mesh, mat = mesh.material as THREE.MeshStandardMaterial | undefined; if (mesh.isMesh && mat?.map) mesh.material = new THREE.MeshStandardMaterial({ color: pc.color }); });
      o.position.set(s.x, s.y, s.z); o.rotation.y = s.yaw;
      // (Its whole shape, in the store's frame: what the first-person dot must be on.)
      o.updateMatrixWorld(true); slotBoxes.set(s, new THREE.Box3().setFromObject(o));
      loose.add(o);
    }
    const merged = mergeColored(loose);
    if (merged) { const mm = new THREE.Mesh(merged, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })); mm.castShadow = true; group.add(mm); }
    return group;
  }, [T, layout]);
  useEffect(() => () => { displays?.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); }); }, [displays]);

  // Q, before the inventory's and the food's: let go of the cart you're pushing (it stands where it is).
  useFrame(() => {
    const thr = state.thr;
    if (state.dropQueued && thr.cart?.held && !thr.take && !thr.regrip && !thr.pick && !thr.fit && !thr.pay && !thr.exit && !thr.checkout && state.interior?.key === layout?.key) { state.dropQueued = false; state.kitchenQ = false; thr.letGo = true; }
  }, -0.95);

  useFrame((_, raw) => {
    if (!layout || !T) return;
    const f = layout.frame, now = state.simulationTime, thr = state.thr, p = state.pos, dt = Math.min(0.1, raw);
    const dNear = Math.hypot(p.x - f.ox, p.z - f.oz) < INTERIOR_REACH * quality().detail + 15;
    if (dNear !== near) setNear(dNear);
    // (Near the store, the fitting-room mirrors' shaders are built ahead, so opening a curtain doesn't freeze.)
    if (!dNear) nearSince.current = -1; else if (nearSince.current < 0) nearSince.current = now;
    if (dNear && now - nearSince.current > 2.5 && T.rooms.length) { const r0 = T.rooms[0]!, [mx, mz] = toWorld(f, r0.x, r0.mirrorZ); warmMirrors(gl, scene, camera, v.c.set(mx, SIDEWALK_H + 1.15, mz), "store"); }
    // (…and again once the view is close to a fitting room, with what's in sight then.)
    if (dNear && T.rooms.length) { const [cx, cz] = toLocal(f, camera.position.x, camera.position.z); const r1 = T.rooms.find((r) => Math.hypot(cx - r.x, cz - (r.curtainZ + 0.4)) < 6); if (r1) { const [mx, mz] = toWorld(f, r1.x, r1.mirrorZ); warmMirrors(gl, scene, camera, v.c.set(mx, SIDEWALK_H + 1.15, mz), "room"); } }
    prompt.current.visible = false; prompt.current.box = null;
    const inside = state.interior?.key === layout.key && state.interior.phase === "inside";
    const W = (x: number, z: number) => toWorld(f, x, z), Y = (y: number) => SIDEWALK_H + y;
    const wbox = (x: number, z: number, yaw: number): SolidBox => { const [bx, bz] = W(x, z); return { x: bx, z: bz, hx: cartBox.hx, hz: cartBox.hz, yaw: worldYaw(f, yaw) }; };
    // ---- out of the store: the cart goes back to the line, the bags into your hands, unpaid pieces stay ----
    if (!inside) {
      if (thr.cart || thr.carry.left !== null || thr.carry.right !== null) {
        if (thr.cart?.bags.length) { state.thrBags = thr.cart.bags.slice(0, 2); toast(state, "Your new clothes", "info", "Wear them from your closet at home."); }
        thr.cart = null; thr.take = null; thr.regrip = null; thr.pick = null; thr.lay = null; thr.fit = null; thr.pay = null; thr.exit = null; thr.checkout = false; thr.carry = { left: null, right: null };
      }
      thr.letGo = false;
      state.thrBoxes = dNear ? T.line.slice(0, T.line.length).map((c) => wbox(c.x, c.z, 0)) : [];
      if (own.current) { state.foodScript = null; own.current = false; }
      return;
    }
    const cart = thr.cart;
    // The parked carts are solid: the line (less the one taken) and a cart let go of.
    const parked = T.line.length - (cart ? 1 : 0);
    state.thrBoxes = T.line.slice(0, parked).map((c) => wbox(c.x, c.z, 0));
    if (cart && !cart.held && !thr.take && !thr.regrip) state.thrBoxes.push(wbox(cart.x, cart.z, cart.yaw));
    // ---- what the panels asked for ----
    const ask = thr.ask; thr.ask = null;
    if (ask) {
      if (ask.remove !== undefined && cart) { const n = cart.items[ask.remove]; cart.items.splice(ask.remove, 1); if (n !== undefined && thr.fit) state.life.wearing = state.life.wearing.filter((x) => x !== n || thr.fit!.saved.includes(x)); }
      if (ask.drop) {
        // (Put back: a piece from your hands — or one of them you have on — goes back on its rack.)
        const worn = thr.fit?.worn?.[ask.drop], n = worn ?? thr.carry[ask.drop];
        if (worn !== undefined) delete thr.fit!.worn![ask.drop]; else thr.carry[ask.drop] = null;
        if (n !== null && n !== undefined && thr.fit) state.life.wearing = state.life.wearing.filter((x) => x !== n || thr.fit!.saved.includes(x));
      }
      if (ask.tryOn !== undefined && thr.fit?.phase === "inside") {
        // A piece held in a hand leaves the hand while it's on, and comes back to it when it's off.
        const fit = thr.fit, worn = (fit.worn ??= {});
        for (const side of ["left", "right"] as const) if (thr.carry[side] === ask.tryOn && !state.life.wearing.includes(ask.tryOn)) { worn[side] = ask.tryOn; thr.carry[side] = null; break; }
        state.life.wearing = wear(state.life.wearing, ask.tryOn);
        for (const side of ["left", "right"] as const) { const n = worn[side]; if (n !== undefined && !state.life.wearing.includes(n)) { thr.carry[side] = n; delete worn[side]; } }
      }
      if (ask.leaveFit && thr.fit?.phase === "inside") {
        state.life.wearing = [...thr.fit.saved];
        for (const side of ["left", "right"] as const) { const n = thr.fit.worn?.[side]; if (n !== undefined) thr.carry[side] = n; }
        thr.fit.worn = {};
        thr.fit.phase = "out"; thr.fit.t0 = now; state.uiLock = null;
      }
      // Paying for what's in your hands (no cart): the pieces go into a shopping bag the clerk hands you.
      const held = (["right", "left"] as const).filter((sd) => thr.carry[sd] !== null);
      if (ask.pay && !thr.pay && !(cart && cart.items.length) && held.length) {
        const ns = held.map((sd) => thr.carry[sd]!), total = ns.reduce((a, n) => a + (pieceByN(n)?.price ?? 0), 0), day = timeInfo(state.elapsed).day;
        const r = spend(state.life, state.cash, total, day, "Threads");
        if (!r.ok) toast(state, "Not enough money", "warn", `These cost $${total.toFixed(2)}.`);
        else {
          state.cash = r.cash; record(state.life, day, `Threads (${ns.length})`, 0);
          state.life.wardrobe.push(...ns);
          thr.carry = { left: null, right: null }; thr.checkout = false;
          const bags = [...state.thrBags];
          for (const b of bagsOf(ns)) { const i = bags[0] ? (bags[1] ? -1 : 1) : 0; if (i >= 0) bags[i] = b; else bags[0] = [...bags[0]!, ...b]; }
          state.thrBags = bags;
          toast(state, `Paid $${total.toFixed(2)}`, "money", "Your new clothes are in the bag. Wear them from your closet at home.");
        }
      }
      if (ask.pay && cart && !thr.pay && cart.items.length) {
        const total = cart.items.reduce((a, n) => a + (pieceByN(n)?.price ?? 0), 0), day = timeInfo(state.elapsed).day;
        const r = spend(state.life, state.cash, total, day, "Threads");
        if (!r.ok) toast(state, "Not enough money", "warn", `These cost $${total.toFixed(2)}.`);
        else {
          // Paid: the pieces are yours (kept even if the game closes mid-bagging); the cart is rolled up beside you
          // and each piece handed over, last in first.
          state.cash = r.cash; record(state.life, day, `Threads (${cart.items.length})`, 0);
          const order = [...cart.items].reverse(), C = T.cartSpot;
          state.life.wardrobe.push(...order);
          const park = Math.max(0.5, Math.hypot(C.x - cart.x, C.z - cart.z) / CART_PACE + Math.abs(Math.atan2(Math.sin(C.yaw - cart.yaw), Math.cos(C.yaw - cart.yaw))) * 0.4);
          thr.pay = { t0: now, order, bags: bagsOf(order), cartFrom: [cart.x, cart.z, cart.yaw], park }; thr.checkout = false; cart.held = true;
        }
      }
    }
    const [lx, lz] = toLocal(f, p.x, p.z), yawL = state.rotY - f.rot;
    const sees = (tx: number, tz: number, cone = 1.0) => { const dx = tx - lx, dz = tz - lz, d = Math.hypot(dx, dz); return d < 0.25 || (Math.sin(yawL) * dx + Math.cos(yawL) * dz) / d >= Math.cos(cone); };
    let body: [number, number, number] | null = null, walk = 0, left: WorldReach | null = null, right: WorldReach | null = null, lean = 0.12;
    const ends = cart ? handleEnds(cart) : null;
    const handle = (i: 0 | 1, blend = 1): WorldReach => { const [x, z] = W(ends![i][0], ends![i][1]); return { at: new THREE.Vector3(x, Y(CART.handleY), z), blend, pole: "low" }; };
    const free = (side: "left" | "right") => holding(state, side) === null;

    if (thr.fit) {
      // ---- a fitting room: in (the cart backed off its front first), inside, out ----
      const fit = thr.fit, room = T.rooms[fit.room]!, t = now - fit.t0;
      let pose: FitPose | null = null;
      if (fit.phase === "back" && cart && fit.back) {
        const k = Math.min(1, t / Math.max(0.01, fit.back.d / 0.7));
        cart.x = fit.back.from[0] + (fit.back.to[0] - fit.back.from[0]) * ease(k); cart.z = fit.back.from[1] + (fit.back.to[1] - fit.back.from[1]) * ease(k);
        const [px, pz] = pusherAt(cart); body = [px, pz, cart.yaw]; walk = -0.7; left = handle(0); right = handle(1);
        if (k >= 1) { fit.phase = "in"; fit.t0 = now; fit.path = fitPath(cart, room); cart.held = false; }
      } else if (fit.phase === "in") {
        if (cart) cart.held = false;
        pose = fitInPose(room, fit.path, t);
        if (pose.done) { fit.phase = "inside"; fit.t0 = now; fit.spin = 0; state.uiLock = "fitting"; }
      } else if (fit.phase === "inside") {
        body = [room.stand[0], room.stand[1], Math.PI + fit.spin]; lean = 0;
        // The view from just outside the curtain (yours is left out of your own view), the whole body in it beside
        // the panel: wider on an upright screen.
        const upright = window.innerWidth < window.innerHeight, shift = upright ? 0.3 : 0.24;
        const [cx, cz] = W(room.x + 0.3, room.curtainZ + 1.05), [ax, az] = W(room.x + shift, room.stand[1] - 0.1);
        state.camLock = { pos: [cx, Y(1.45), cz], at: [ax, Y(0.9), az], snap: false, fov: upright ? 88 : 66, by: "fit" };
      } else {
        if (state.camLock?.by === "fit") state.camLock = null;
        pose = fitOutPose(room, Math.PI + fit.spin, t);
        if (pose.done) { state.life.wearing = fit.saved; thr.fit = null; }
      }
      if (pose) {
        body = [pose.x, pose.z, pose.yaw]; walk = pose.walk; lean = 0;
        if (pose.hand && pose.reach > 0) {
          const [ex, ez] = W(curtainEdge(room, pose.curtain), room.curtainZ);
          const r: WorldReach = { at: new THREE.Vector3(ex, Y(1.3), ez), blend: pose.reach, pole: "low" };
          if (pose.hand === "left") left = r; else right = r;
        }
        curtainK.current[fit.room] = pose.curtain;
      }
      drawFit(thr.fit);
    } else if (thr.take && cart) {
      // ---- taking the last cart off the line: to its handle, hands on, walking backward until it's clear ----
      const t = now - thr.take.t0, end = T.line[T.line.length - 1]!, from = thr.take.from, H = pusherAt({ x: end.x, z: end.z, yaw: 0 });
      const d = Math.hypot(H[0] - from[0], H[1] - from[1]), Wt = d > 0.05 ? Math.max(0.3, d / 1.1) : 0, head = d > 0.05 ? Math.atan2(H[0] - from[0], H[1] - from[1]) : from[2];
      if (t < Wt) { const k = t / Wt; body = [from[0] + (H[0] - from[0]) * k, from[1] + (H[1] - from[1]) * k, head]; walk = 1.1; }
      else if (t < Wt + 0.35) body = [H[0], H[1], head + (turnTo(head, 0) - head) * ease((t - Wt) / 0.35)];
      else if (t < Wt + 0.35 + TAKE.grab) { body = [H[0], H[1], 0]; const k = ease((t - Wt - 0.35) / TAKE.grab); left = handle(0, k); right = handle(1, k); }
      else {
        const k = Math.min(1, (t - Wt - 0.35 - TAKE.grab) / TAKE.pull);
        cart.x = end.x; cart.z = end.z - PULL_M * ease(k); cart.yaw = 0;
        const [px, pz] = pusherAt(cart); body = [px, pz, 0]; walk = k < 1 ? -0.75 : 0; left = handle(0); right = handle(1);
        if (k >= 1) { thr.take = null; cart.held = true; }
      }
      drawFit(null);
    } else if (thr.regrip && cart) {
      // ---- back to the cart let go of: to its handle, hands on ----
      const t = now - thr.regrip.t0, from = thr.regrip.from, H = pusherAt(cart);
      const d = Math.hypot(H[0] - from[0], H[1] - from[1]), Wt = d > 0.05 ? Math.max(0.3, d / 1.1) : 0, head = d > 0.05 ? Math.atan2(H[0] - from[0], H[1] - from[1]) : from[2];
      if (t < Wt) { const k = t / Wt; body = [from[0] + (H[0] - from[0]) * k, from[1] + (H[1] - from[1]) * k, head]; walk = 1.1; }
      else if (t < Wt + 0.35) body = [H[0], H[1], head + (turnTo(head, cart.yaw) - head) * ease((t - Wt) / 0.35)];
      else { const k = Math.min(1, (t - Wt - 0.35) / TAKE.grab); body = [H[0], H[1], cart.yaw]; left = handle(0, ease(k)); right = handle(1, ease(k)); if (k >= 1) { thr.regrip = null; cart.held = true; cart.v = 0; if (thenCheckout.current) { thenCheckout.current = false; thr.checkout = true; } } }
      drawFit(null);
    } else if (thr.pay && cart) {
      // ---- paying: roll the cart up, step to the counter, hand each piece over (the clerk folds and bags it), take
      // each bag and put it in the cart, hands back on the handle ----
      const py = thr.pay, at = payAt(now - py.t0, py.park, py.order.length, py.bags.length), C = T.cartSpot, S = T.service;
      const V = (x: number, y: number, z: number) => { const [a, b] = W(x, z); return new THREE.Vector3(a, Y(y), b); };
      const P = pusherAt(C), hand = V(...T.handoff), drop = V(C.x + 0.18, CART.top + 0.22, C.z + 0.05);
      const pile = (k: number) => V(C.x + 0.22, stackY(Math.max(0, k)) + 0.07, C.z + 0.05);
      const R = (to: THREE.Vector3, blend: number): WorldReach => ({ at: to, blend, pole: "low" });
      if (at.part === "park") {
        const k = ease(at.u / py.park), [fx0, fz0, fy0] = py.cartFrom;
        cart.x = fx0 + (C.x - fx0) * k; cart.z = fz0 + (C.z - fz0) * k; cart.yaw = fy0 + (turnTo(fy0, C.yaw) - fy0) * k;
        const [px, pz] = pusherAt(cart); body = [px, pz, cart.yaw]; walk = at.u < py.park * 0.95 ? CART_PACE * 0.8 : 0; left = handle(0); right = handle(1);
      } else {
        cart.x = C.x; cart.z = C.z; cart.yaw = C.yaw;
        const n = py.order.length, nb = py.bags.length;
        const taken = at.part === "item" ? at.k + (at.u >= ITEM.take ? 1 : 0) : at.part === "step" ? 0 : n;
        cart.items = py.order.slice(taken).reverse();
        cart.bags = py.bags.slice(0, at.part === "bag" ? at.k + (at.u >= BAGGING.into ? 1 : 0) : at.part === "regrip" || at.part === "done" ? nb : 0);
        lean = 0.05;
        if (at.part === "step") { const k = ease(at.u / PAY.step); body = [P[0] + (S.x - P[0]) * k, P[1] + (S.z - P[1]) * k, 0]; walk = 1; left = handle(0, 1 - k); right = handle(1, 1 - k); }
        else if (at.part === "item") {
          const u = at.u, top = n - at.k - 1;
          // (The cart is on the right: facing the counter, the body turns a little toward it to take each piece.)
          if (u < ITEM.take) { const k = ease(u / ITEM.take); body = [S.x, S.z, -0.5 * k]; right = R(pile(top), k); }
          else if (u < ITEM.give) { const k = ease((u - ITEM.take) / (ITEM.give - ITEM.take)); body = [S.x, S.z, -0.5 * (1 - k)]; right = R(pile(top).lerp(hand, k), 1); }
          else if (u < ITEM.has + 0.05) { body = [S.x, S.z, 0]; right = R(hand, 1); }
          else { body = [S.x, S.z, 0]; right = R(hand, 1 - ease((u - ITEM.has - 0.05) / 0.4)); }
        } else if (at.part === "bag") {
          const u = at.u;
          body = [S.x, S.z, u > BAGGING.hand && u < BAGGING.into + 0.2 ? -0.55 * ease((u - BAGGING.hand) / (BAGGING.into - BAGGING.hand)) * (u < BAGGING.into ? 1 : 1 - ease((u - BAGGING.into) / 0.2)) : 0];
          if (u < BAGGING.lift - 0.15) right = null;
          else if (u < BAGGING.hand) right = R(hand, ease((u - BAGGING.lift + 0.15) / 0.3));
          else if (u < BAGGING.into) right = R(hand.clone().lerp(drop, ease((u - BAGGING.hand) / (BAGGING.into - BAGGING.hand))), 1);
          else right = R(drop, 1 - ease((u - BAGGING.into) / (BAGGING.back - BAGGING.into)));
        } else if (at.part === "regrip") { const k = ease(at.u / PAY.regrip); body = [S.x + (P[0] - S.x) * k, S.z + (P[1] - S.z) * k, 0]; walk = k < 1 ? -0.8 : 0; left = handle(0, k); right = handle(1, k); }
        else {
          cart.items = []; cart.bags = py.bags; cart.held = true; thr.pay = null;
          body = [P[0], P[1], C.yaw]; left = handle(0); right = handle(1);
          toast(state, "Thank you for shopping at Threads", "money", `Pieces: ${n} · Bags: ${nb}`);
        }
      }
      drawFit(null);
    } else if (thr.exit && cart) {
      // ---- leaving with the cart: to it, pushed back into the line, the bags out of it, to the door, out ----
      const ex = thr.exit, t = now - ex.t0;
      let acc = 0, leg = ex.legs[ex.legs.length - 1]!, u = 1;
      for (const L of ex.legs) { if (t < acc + L.d) { leg = L; u = (t - acc) / L.d; break; } acc += L.d; }
      const done = t >= ex.legs.reduce((a, L) => a + L.d, 0);
      const lerp3 = (k: number): [number, number, number] => [leg.from[0] + (leg.to[0] - leg.from[0]) * k, leg.from[1] + (leg.to[1] - leg.from[1]) * k, leg.from[2] + (turnTo(leg.from[2], leg.to[2]) - leg.from[2]) * k];
      const dist = Math.hypot(leg.to[0] - leg.from[0], leg.to[1] - leg.from[1]), speed = dist / leg.d;
      if (done) {
        // In the line: the cart's put back; out through the door with the bags (the door's own walk takes over).
        if (cart.bags.length) state.thrBags = cart.bags.slice(0, 2);
        thr.cart = null; thr.exit = null; thr.carry = { left: null, right: null };
        state.rotY = worldYaw(f, 0); state.interactQueued = true;
        body = null;
      } else if (leg.kind === "walk") {
        const [x, z] = lerp3(u), head = dist > 0.05 ? Math.atan2(leg.to[0] - leg.from[0], leg.to[1] - leg.from[1]) : leg.to[2];
        body = [x, z, u > 0.9 ? head + (turnTo(head, leg.to[2]) - head) * ease((u - 0.9) / 0.1) : head]; walk = speed;
        lean = 0;
      } else if (leg.kind === "grab") { body = [...leg.to]; left = handle(0, ease(u)); right = handle(1, ease(u)); }
      else if (leg.kind === "push" || leg.kind === "nest") {
        const [x, z, yaw] = lerp3(leg.kind === "nest" ? ease(u) : u); cart.x = x; cart.z = z; cart.yaw = yaw; cart.held = true;
        const [px, pz] = pusherAt(cart); body = [px, pz, yaw]; walk = speed; left = handle(0); right = handle(1);
      } else {
        // The bags: both hands into the cart and up with one each.
        const [px, pz] = pusherAt(cart), inCartAt = (dx: number) => { const [a, b] = W(cart.x + dx, cart.z - 0.2); return new THREE.Vector3(a, Y(CART.floor + 0.35), b); };
        body = [px, pz, cart.yaw]; lean = 0.25;
        const k = u < 0.5 ? ease(u / 0.5) : 1 - ease((u - 0.5) / 0.5);
        left = { at: inCartAt(0.17), blend: k, pole: "low" }; right = { at: inCartAt(-0.17), blend: k, pole: "low" };
        if (u >= 0.5 && cart.bags.length) { state.thrBags = cart.bags.slice(0, 2); cart.bags = []; }
      }
      drawFit(null);
    } else if (thr.pick) {
      // ---- picking a piece: the near hand takes it, then lays it in the cart (pushing) or keeps it (on foot) ----
      const pk = thr.pick, t = now - pk.t0, slot = T.slots[pk.slot]!, n = pk.n;
      const grip = gripOf(slot), [gx, gz] = W(grip[0], grip[2]), gw = new THREE.Vector3(gx, Y(grip[1]), gz);
      let r: WorldReach;
      if (pk.foot) {
        body = [...pk.foot]; lean = 0;
        if (t >= PICK.reach && thr.carry[pk.hand] === null && !pk.laid) { thr.carry[pk.hand] = n; pk.laid = true; }
        r = { at: gw, blend: t < PICK.reach ? ease(t / PICK.reach) : 1 - ease((t - PICK.reach) / 0.45), pole: "low" };
        if (t >= PICK.reach + 0.45) thr.pick = null;
      } else if (cart) {
        const [cx, cz] = W(cart.x, cart.z), above = new THREE.Vector3(cx, Y(CART.top + 0.35), cz), pile = new THREE.Vector3(cx, Y(stackY(cart.items.length) + 0.05), cz);
        const start = (pk.hand === "left" ? handle(0) : handle(1)).at;
        let at: THREE.Vector3;
        if (t < PICK.reach) at = v.a.lerpVectors(start, gw, ease(t / PICK.reach));
        else if (t < PICK.reach + PICK.carry) at = v.a.lerpVectors(gw, above, ease((t - PICK.reach) / PICK.carry));
        else if (t < PICK.reach + PICK.carry + PICK.lay) at = v.a.lerpVectors(above, pile, ease((t - PICK.reach - PICK.carry) / PICK.lay));
        else at = v.a.lerpVectors(pile, start, ease((t - PICK.reach - PICK.carry - PICK.lay) / PICK.back));
        r = { at: at.clone(), blend: 1, pole: "low" };
        const [px, pz] = pusherAt(cart); body = [px, pz, cart.yaw];
        left = handle(0); right = handle(1);
        if (t >= PICK.reach + PICK.carry + PICK.lay && !pk.laid) { cart.items.push(n); pk.laid = true; }
        if (t >= PICK_T) thr.pick = null;
      } else { thr.pick = null; r = { at: gw, blend: 0, pole: "low" }; }
      if (pk.hand === "left") left = r; else right = r;
      drawFit(null);
    } else if (thr.lay && cart) {
      // ---- laying a carried piece in the standing cart ----
      const ly = thr.lay, t = now - ly.t0, [cx, cz] = W(ly.at[0], ly.at[2]);
      body = [...layFrom.current];
      const above = new THREE.Vector3(cx, Y(CART.top + 0.3), cz), pile = new THREE.Vector3(cx, Y(stackY(cart.items.length) + 0.05), cz);
      const at = t < 0.5 ? above : t < 0.85 ? v.a.lerpVectors(above, pile, ease((t - 0.5) / 0.35)).clone() : pile;
      const r: WorldReach = { at, blend: t < 0.5 ? ease(t / 0.5) : t < 0.85 ? 1 : 1 - ease((t - 0.85) / 0.4), pole: "low" };
      if (ly.hand === "left") left = r; else right = r;
      if (t >= 0.85 && thr.carry[ly.hand] !== null) { cart.items.push(thr.carry[ly.hand]!); thr.carry[ly.hand] = null; }
      if (t >= 1.25) thr.lay = null;
      drawFit(null);
    } else if (cart?.held) {
      // ---- pushing: steered like walking (the way the stick or keys point, from the camera), turning wide ----
      if (thr.letGo) { thr.letGo = false; cart.held = false; cart.v = 0; }
      else {
        const k = state.keys, stick = state.uiLock ? null : state.stick, push = stick ? Math.min(1, Math.hypot(stick.x, stick.y)) : 0;
        const fwd = k.has("KeyW") || k.has("ArrowUp"), back = k.has("KeyS") || k.has("ArrowDown"), lft = k.has("KeyA") || k.has("ArrowLeft"), rgt = k.has("KeyD") || k.has("ArrowRight");
        const keyed = fwd || back || lft || rgt, useStick = !keyed && push > 0.12;
        const dir = keyed ? Number(fwd) - Number(back) : useStick ? stick!.y : 0, side = keyed ? Number(rgt) - Number(lft) : useStick ? stick!.x : 0;
        const pace = keyed ? CART_PACE : CART_PACE * Math.min(1, 0.3 + push * 0.8);
        let want: { yaw: number; speed: number } | null = null;
        if (!state.uiLock && (dir || side)) { const [vx, vz] = cameraRelativeVelocity(state.camYaw, dir, side, 1); want = { yaw: Math.atan2(vx, vz) - f.rot, speed: pace }; }
        const ok = (c: { x: number; z: number; yaw: number }) => cartClear(c, layout.solids, layout.bounds, state.thrBoxes, f);
        const next = steerCart(cart, want, dt);
        let moved = slideCart(cart, next, ok);
        // (Blocked and barely moving although steered: swing it round and edge it the way asked instead of sitting
        // stuck. Only when blocked — a cart just setting off is slow too, and must be left to speed up.)
        if (want && !ok(next) && Math.hypot(moved.x - cart.x, moved.z - cart.z) < 0.3 * want.speed * dt) moved = nudgeCart(moved, want, dt, ok) ?? moved;
        Object.assign(cart, moved);
        const [px, pz] = pusherAt(cart); body = [px, pz, cart.yaw]; walk = cart.v; left = handle(0); right = handle(1);
        // ---- E: out of the door (the cart goes back first), a piece within reach, a fitting room, the checkout ----
        const [bx, bz] = body, fx = Math.sin(cart.yaw), fz = Math.cos(cart.yaw);
        if (state.interactQueued && nearDoorInside(bx, bz)) { state.interactQueued = false; startExit(true); }
        const chosenI = state.thrPickN !== null ? T.slots.findIndex((s) => s.n === state.thrPickN) : -1;
        if (state.thrPickN !== null) { state.thrPickN = null; if (chosenI >= 0) state.interactQueued = true; }
        const wall = chosenI < 0 && !state.firstPerson ? nearestWall(bx, bz, fx, fz, 1.5) : null;
        const pick = chosenI >= 0 ? { i: chosenI, d: 0 } : nearestSlot(bx, bz, fx, fz, 1.15);
        const frx = cart.x + fx * CART.len / 2, frz = cart.z + fz * CART.len / 2;
        const room = T.rooms.find((r) => (Math.hypot(frx - r.x, frz - (r.curtainZ + 0.3)) < 0.9 || Math.hypot(bx - r.x, bz - (r.curtainZ + FIT_FRONT)) < 1.0) && !state.thrPeers.some((q) => q.fit === r.i));
        const atTill = cart.items.length > 0 && (nearTill(bx, bz, 2.2) || nearTill(frx, frz, 1.2));
        if (wall && !pick && chosenI < 0) {
          const [x, z] = W(wall.mid[0], wall.mid[2]);
          Object.assign(prompt.current, { visible: true, x, y: Y(wall.mid[1] - 0.35), z, label: "E" });
          if (state.interactQueued) { state.interactQueued = false; state.thrPicker = { wall: wall.wall, ns: wall.ns }; state.uiLock = "thrPicker"; state.keys.clear(); }
        } else if (atTill && chosenI < 0) {
          const [x, z] = W(T.counter.x, T.counter.z);
          Object.assign(prompt.current, { visible: true, x, y: Y(1.0), z, label: "E", box: tillBoxes() });
          if (state.interactQueued) { state.interactQueued = false; thr.checkout = true; }
        } else if (room && chosenI < 0) {
          const [x, z] = W(room.x, room.curtainZ);
          Object.assign(prompt.current, { visible: true, x, y: Y(1.1), z, label: "E", box: roomBox(room) });
          if (state.interactQueued) { state.interactQueued = false; startFit(room, true); }
        } else if (pick) {
          const s = T.slots[pick.i]!, g = gripOf(s), [x, z] = W(g[0], g[2]), pc = pieceByN(s.n)!;
          Object.assign(prompt.current, { visible: true, x, y: Y(g[1] + (s.kind === "hang" ? -0.3 : 0.08)), z, label: `E  ${SIGN_NAME}${pc.name}`, box: slotBox(s) });
          if (state.interactQueued) {
            state.interactQueued = false;
            if (!cartFits(cart.items, s.n)) toast(state, "Your cart is full", "warn", "Eight pieces a cart (four pairs of socks count as one).");
            else { const rx = Math.cos(cart.yaw), rz = -Math.sin(cart.yaw), sd = (g[0] - bx) * rx + (g[2] - bz) * rz; thr.pick = { n: s.n, slot: pick.i, hand: sd >= 0 ? "left" : "right", t0: now }; }
          }
        }
      }
      drawFit(null);
    } else {
      // ---- on foot: take a cart off the line, go back to yours, lay a carried piece in it, take a piece off a
      // rack into a free hand, go into a fitting room ----
      const fx = Math.sin(yawL), fz = Math.cos(yawL);
      const end = T.line[T.line.length - (cart ? 2 : 1)];
      const hEnd = end ? [end.x, end.z - CART.len / 2 - CART.handleBack] as const : null;
      let cartNear = false, cartSpot: [number, number] | null = null;
      if (cart) {
        // How far you are from the standing cart's box, and the nearest point of its basket.
        const rx = Math.cos(cart.yaw), rz = -Math.sin(cart.yaw), cf = Math.sin(cart.yaw), cz = Math.cos(cart.yaw), dx = lx - cart.x, dz = lz - cart.z;
        const ax = dx * rx + dz * rz, az = dx * cf + dz * cz, out = Math.hypot(Math.max(0, Math.abs(ax) - cartBox.hx), Math.max(0, Math.abs(az) - cartBox.hz));
        const px = Math.max(-0.2, Math.min(0.2, ax)), pz = Math.max(-0.3, Math.min(0.3, az));
        cartSpot = [cart.x + rx * px + cf * pz, cart.z + rz * px + cz * pz];
        cartNear = out < 0.7 && sees(cart.x, cart.z, 1.2);
      }
      const carrying = thr.carry.left !== null || thr.carry.right !== null;
      if (cart && state.interactQueued && nearDoorInside(lx, lz)) { state.interactQueued = false; startExit(false); }
      const freeHand: "left" | "right" | null = free("right") ? "right" : free("left") ? "left" : null;
      const chosenI = state.thrPickN !== null ? T.slots.findIndex((s) => s.n === state.thrPickN) : -1;
      if (state.thrPickN !== null) { state.thrPickN = null; if (chosenI >= 0 && freeHand) state.interactQueued = true; }
      const wall = chosenI < 0 && !state.firstPerson && freeHand ? nearestWall(lx, lz, fx, fz, 1.3) : null;
      const pick = freeHand ? (chosenI >= 0 ? { i: chosenI, d: 0 } : nearestSlot(lx, lz, fx, fz, 1.0)) : null;
      const room = chosenI >= 0 ? undefined : T.rooms.find((r) => Math.hypot(lx - r.x, lz - (r.curtainZ + FIT_FRONT)) < 1.1 && sees(r.x, r.curtainZ) && !state.thrPeers.some((q) => q.fit === r.i));
      if (wall && !pick) {
        const [x, z] = W(wall.mid[0], wall.mid[2]);
        Object.assign(prompt.current, { visible: true, x, y: Y(wall.mid[1] - 0.35), z, label: "E" });
        if (state.interactQueued) { state.interactQueued = false; state.thrPicker = { wall: wall.wall, ns: wall.ns }; state.uiLock = "thrPicker"; state.keys.clear(); }
      } else if (carrying && !(cart && cart.items.length) && chosenI < 0 && nearTill(lx, lz, 2.2)) {
        // At the till with pieces in your hands (no cart): E (on the counter or the clerk) opens the checkout.
        const [x, z] = W(T.counter.x, T.counter.z);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.0), z, label: "E", box: tillBoxes() });
        if (state.interactQueued) { state.interactQueued = false; thr.checkout = true; state.keys.clear(); }
      } else if (cart && cart.items.length > 0 && chosenI < 0 && !carrying && nearTill(lx, lz, 2.2) && Math.hypot(cart.x - T.service.x, cart.z - T.service.z) < 4.5) {
        // At the till with your cart standing near: E (on the counter or the clerk) takes the cart's handle again and
        // opens the checkout.
        const [x, z] = W(T.counter.x, T.counter.z);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.0), z, label: "E", box: tillBoxes() });
        if (state.interactQueued) { state.interactQueued = false; if (needFreeHands(state, "taking the cart")) { thr.regrip = { t0: now, from: [lx, lz, yawL] }; thenCheckout.current = true; } }
      } else if (cart && cartNear && chosenI < 0) {
        const [x, z] = W(cart.x, cart.z);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.15), z, label: "E", box: lbox(cart.x, cart.z, cartBox.hx * 2, 1.0, cartBox.hz * 2, cart.yaw) });
        if (state.interactQueued) {
          state.interactQueued = false;
          const hand = thr.carry.right !== null ? "right" : thr.carry.left !== null ? "left" : null;
          if (hand) {
            if (!cartFits(cart.items, thr.carry[hand]!)) toast(state, "Your cart is full", "warn", "Eight pieces a cart (four pairs of socks count as one).");
            else { thr.lay = { hand, t0: now, at: [cartSpot![0], 0, cartSpot![1]] }; layFrom.current = [lx, lz, yawL]; }
          } else if (needFreeHands(state, "taking the cart")) thr.regrip = { t0: now, from: [lx, lz, yawL] };
        }
      } else if (chosenI < 0 && !cart && hEnd && Math.hypot(lx - hEnd[0], lz - hEnd[1]) < 1.3 && sees(hEnd[0], hEnd[1])) {
        const [x, z] = W(hEnd[0], hEnd[1]);
        const ln = T.fixtures.find((q) => q.type === "cartLane");
        Object.assign(prompt.current, { visible: true, x, y: Y(1.15), z, label: "E", box: ln ? lbox(ln.x, ln.z, ln.w, 1.0, ln.d) : null });
        if (state.interactQueued) {
          state.interactQueued = false;
          if (needFreeHands(state, "taking a cart")) { const e = T.line[T.line.length - 1]!; thr.cart = { x: e.x, z: e.z, yaw: 0, v: 0, items: [], bags: [], held: false }; thr.take = { t0: now, from: [lx, lz, yawL] }; }
        }
      } else if (room) {
        const [x, z] = W(room.x, room.curtainZ);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.1), z, label: "E", box: roomBox(room) });
        if (state.interactQueued) { state.interactQueued = false; startFit(room, false); }
      } else if (pick && freeHand) {
        const s = T.slots[pick.i]!, g = gripOf(s), [x, z] = W(g[0], g[2]), pc = pieceByN(s.n)!;
        Object.assign(prompt.current, { visible: true, x, y: Y(g[1] + (s.kind === "hang" ? -0.3 : 0.08)), z, label: `E  ${SIGN_NAME}${pc.name}`, box: slotBox(s) });
        if (state.interactQueued) {
          state.interactQueued = false;
          // (The hand on the piece's side if it's free.)
          const sd = (g[0] - lx) * Math.cos(yawL) + (g[2] - lz) * -Math.sin(yawL), near = sd >= 0 ? "left" : "right";
          thr.pick = { n: s.n, slot: pick.i, hand: free(near) ? near : freeHand, t0: now, foot: [lx, lz, yawL] };
        }
      }
      void carrying;
      drawFit(null);
    }
    if (body) {
      const [wx, wz] = W(body[0], body[1]);
      state.foodScript = { x: wx, z: wz, yaw: worldYaw(f, body[2]), walk, sit: 0, shuffle: 0, lean, left, right }; own.current = true;
    } else if (own.current) { state.foodScript = null; own.current = false; }

    /** Leaving with a cart (pushing it or not): to it, back into the line, the bags out of it, to the door. */
    function startExit(pushing: boolean) {
      if (!cart) return;
      type Leg = NonNullable<GameState["thr"]["exit"]>["legs"][number];
      const legs: Leg[] = [], P = pusherAt(cart), E = T!.line[T!.line.length - 1]!, A: [number, number, number] = [E.x, E.z - 1.3, 0], D: [number, number, number] = [0, -1.0, 0];
      if (!pushing) {
        legs.push({ kind: "walk", d: Math.max(0.3, Math.hypot(P[0] - lx, P[1] - lz) / CART_PACE), from: [lx, lz, yawL], to: [P[0], P[1], cart.yaw] });
        legs.push({ kind: "grab", d: 0.4, from: [P[0], P[1], cart.yaw], to: [P[0], P[1], cart.yaw] });
      }
      const turn = Math.abs(Math.atan2(Math.sin(cart.yaw), Math.cos(cart.yaw)));
      legs.push({ kind: "push", d: Math.max(0.5, Math.hypot(A[0] - cart.x, A[1] - cart.z) / CART_PACE + turn * 0.35), from: [cart.x, cart.z, cart.yaw], to: A });
      legs.push({ kind: "nest", d: 1.3 / EXIT.nest, from: A, to: [E.x, E.z, 0] });
      if (cart.bags.length) legs.push({ kind: "bags", d: EXIT.bags, from: [E.x, E.z, 0], to: [E.x, E.z, 0] });
      const PE = pusherAt({ x: E.x, z: E.z, yaw: 0 });
      legs.push({ kind: "walk", d: Math.max(0.3, Math.hypot(D[0] - PE[0], D[1] - PE[1]) / CART_PACE), from: [PE[0], PE[1], 0], to: D });
      thr.exit = { t0: now, legs }; thr.checkout = false;
    }
    /** Into a fitting room: pushing, the cart is backed off the spot in front of it if it's on it, then left there. */
    function startFit(room: FittingRoom, pushing: boolean) {
      const base = { room: room.i, t0: now, saved: [...state.life.wearing], spin: 0 };
      if (!pushing || !cart) { thr.fit = { ...base, phase: "in", path: [[lx, lz], [room.x, room.curtainZ + FIT_FRONT]] }; return; }
      const F: [number, number] = [room.x, room.curtainZ + FIT_FRONT], fx = Math.sin(cart.yaw), fz = Math.cos(cart.yaw);
      const onF = (c: { x: number; z: number; yaw: number }) => { const dx = F[0] - c.x, dz = F[1] - c.z, ax = dx * Math.cos(c.yaw) - dz * Math.sin(c.yaw), az = dx * fx + dz * fz; return Math.abs(ax) < cartBox.hx + 0.4 && Math.abs(az) < cartBox.hz + 0.4; };
      let d = 0;
      while (d < 2 && onF({ x: cart.x - fx * d, z: cart.z - fz * d, yaw: cart.yaw })) d += 0.05;
      const to: [number, number] = [cart.x - fx * d, cart.z - fz * d];
      if (d > 0 && !cartClear({ x: to[0], z: to[1], yaw: cart.yaw }, layout!.solids, layout!.bounds, state.thrBoxes, f)) d = 0;
      thr.fit = d > 0 ? { ...base, phase: "back", path: [], back: { from: [cart.x, cart.z], to, d } } : { ...base, phase: "in", path: fitPath(cart, room) };
    }
  }, -0.648);

  /** The nearest piece within `reach` of (x, z) and not behind (facing fx, fz). */
  /** Which wall a piece is on, if it's on one of the walls picked from a list in third person (shoes, glasses). */
  function wallOf(s: Slot) { return s.kind === "glasses" ? "glasses" : s.kind === "socks" ? "socks" : s.kind === "shelf" ? `shoes:${pieceByN(s.n)!.section}` : null; }
  /** The wall within reach ahead (third person): its key, middle and pieces. */
  function nearestWall(x: number, z: number, fx: number, fz: number, reach: number) {
    let best: { wall: string; d: number } | null = null;
    T!.slots.forEach((s) => {
      const w = wallOf(s); if (!w) return;
      const g = gripOf(s), dx = g[0] - x, dz = g[2] - z, d = Math.hypot(dx, dz), ahead = (dx * fx + dz * fz) / (d || 1);
      if (d < reach && ahead > -0.2 && (!best || d < best.d)) best = { wall: w, d };
    });
    if (!best) return null;
    const on = T!.slots.filter((s) => wallOf(s) === best!.wall), mid = on.reduce<[number, number, number]>((a, s) => [a[0] + s.x / on.length, Math.max(a[1], s.y), a[2] + s.z / on.length], [0, 0, 0]);
    return { wall: (best as { wall: string }).wall, mid, ns: on.map((s) => s.n) };
  }
  function nearestSlot(x: number, z: number, fx: number, fz: number, reach: number) {
    // First person: the piece the dot is on (within a couple of steps).
    if (state.firstPerson && layout) {
      let hit: { i: number; d: number } | null = null, near = Infinity;
      T!.slots.forEach((s, i) => {
        const g = gripOf(s); if (Math.hypot(g[0] - x, g[2] - z) > 2) return;
        const t = rayBox(slotBox(s));
        if (t !== null && t < near) { near = t; hit = { i, d: t }; }
      });
      return hit as { i: number; d: number } | null;
    }
    let best: { i: number; d: number } | null = null;
    T!.slots.forEach((s, i) => {
      // (In third person a wall's pieces are chosen from its list instead: one E for the whole wall.)
      if (!state.firstPerson && wallOf(s)) return;
      const g = gripOf(s), dx = g[0] - x, dz = g[2] - z, d = Math.hypot(dx, dz), ahead = (dx * fx + dz * fz) / (d || 1);
      if (d < reach && ahead > -0.35 && (!best || d < best.d)) best = { i, d };
    });
    return best as { i: number; d: number } | null;
  }
  /** A box in the store's frame (footprint middle, width, height, depth, turn; from the floor) in the world. */
  function lbox(cx: number, cz: number, w: number, h: number, d: number, rot = 0, y0 = 0): AimBox {
    const [x, z] = toWorld(layout!.frame, cx, cz); return aimBox(x, SIDEWALK_H + y0, z, w, h, d, worldYaw(layout!.frame, rot));
  }
  /** Within `reach` of the counter's customer side (anywhere along it, not one spot). */
  function nearTill(x: number, z: number, reach: number) {
    const c = T!.counter, front = c.z - c.d / 2;
    return z < front + 0.05 && z > front - reach && Math.abs(x - c.x) < c.w / 2 + 0.6;
  }
  /** What the dot can be on to pay: the counter (everything on it) and the clerk behind it. */
  function tillBoxes(): AimBox[] {
    const c = T!.counter, st = T!.staff;
    return [lbox(c.x, c.z, c.w, COUNTER.top + 0.45, c.d), lbox(st.x, st.z, 0.6, 1.85, 0.5)];
  }
  /** A fitting room's front (its curtain, floor to rod). */
  function roomBox(r: { x: number; w: number; curtainZ: number }): AimBox { return lbox(r.x, r.curtainZ - 0.1, r.w, 2.2, 0.3); }
  /** A piece's whole shape: a loose one's from its model; a hanging one, the garments on its hanger (all copies). */
  function slotBox(s: Slot): AimBox {
    const b = slotBoxes.get(s);
    if (b) { const c = b.getCenter(new THREE.Vector3()), z = b.getSize(new THREE.Vector3()); return lbox(c.x, c.z, z.x, z.y, z.z, 0, b.min.y); }
    return lbox(s.x, s.z, RACK_FIT, 0.78, (COPIES - 1) * COPY_GAP + 0.1, s.yaw, s.y - 0.8);
  }
  /** Where a hand takes a piece: a hanging one by its front copy's hanger hook; the rest where they sit. */
  function gripOf(s: Slot): [number, number, number] {
    if (s.kind === "socks") return [s.x, s.y + SOCK_STACK * SOCK_PAIR_H, s.z];
    if (s.kind !== "hang") return [s.x, s.y + 0.08, s.z];
    const k = (COPIES - 1) / 2;
    return [s.x + Math.sin(s.yaw) * k * COPY_GAP, s.y - 0.04, s.z + Math.cos(s.yaw) * k * COPY_GAP];
  }
  /** The fitting rooms' curtains: a free one half drawn, someone else's shut; the mirror shows only while you're in. */
  function drawFit(fit: GameState["thr"]["fit"]) {
    if (!T || !layout) return;
    { const [cx, cz] = toLocal(layout.frame, camera.position.x, camera.position.z), m = T.rooms.filter((r) => Math.hypot(cx - r.x, cz - (r.curtainZ + 0.4)) < 3.2).map((r) => r.i).join(","); if (m !== mirrors) setMirrors(m); }
    T.rooms.forEach((_, i) => { if (fit && fit.room === i && fit.phase !== "back") return; curtainK.current[i] = state.thrPeers.some((q) => q.fit === i) ? 0 : CURTAIN_FREE; });
    const want = fit && fit.phase !== "back" ? fit.room : null;
    if (want !== fitRoom) setFitRoom(want);
    hideCurtain.current = fit?.phase === "inside" ? fit.room : null;
  }

  // ---- drawing (after the bodies are posed): the cart, what's in it and in the hand, curtains, the clerk, bags ----
  useFrame(() => {
    if (!layout || !T) return;
    const f = layout.frame, thr = state.thr, cart = thr.cart, now = state.simulationTime;
    const mine = state.avatar.body, fi = (p: string) => BODY_PARTS.indexOf(p as (typeof BODY_PARTS)[number]);
    // This player's cart.
    const g = cartG.current;
    if (g) {
      g.visible = !!cart;
      if (cart) { const [x, z] = toWorld(f, cart.x, cart.z); g.position.set(x, SIDEWALK_H, z); g.rotation.y = worldYaw(f, cart.yaw); }
    }
    // Its pieces (the ones the clerk hasn't taken yet), and its bags.
    const items = cart ? cart.items : [];
    const key = `${items.join(",")}|${cart?.bags.length ?? 0}`;
    if (inCart.current && key !== shown.current.cart) {
      shown.current.cart = key;
      inCart.current.clear();
      items.forEach((n, k) => { const o = pieceObject(pieceByN(n)!, true); if (hangs(pieceByN(n)!)) { o.rotation.x = -Math.PI / 2; o.position.set(0, stackY(k), -(garmentGeometry(pieceByN(n)!, foldsInCart(pieceByN(n)!)).userData["len"] as number) / 2); } else o.position.set(0, stackY(k), 0); inCart.current!.add(o); });
      cart?.bags.forEach((_, k) => { const bg = bagModel(); bg.position.set(k ? 0.17 : -0.17, CART.floor + 0.02, 0); inCart.current!.add(bg); });
    }
    // The piece in the picking hand (hanging from it until it's laid down).
    const h = inHand.current, pick = thr.pick;
    if (h) {
      const t = pick ? now - pick.t0 : 0, carrying = !!pick && !pick.foot && t > PICK.reach && t < PICK.reach + PICK.carry + PICK.lay;
      h.visible = carrying;
      if (pick && carrying) {
        const hk = String(pick.n);
        if (hk !== shown.current.hand) { shown.current.hand = hk; h.clear(); h.add(pieceObject(pieceByN(pick.n)!, false)); }
        const fore = mine[fi(pick.hand === "left" ? "foreL" : "foreR")];
        if (fore) { fore.updateWorldMatrix(true, false); handWorld(fore, h.position); }
        const lay = ease((t - PICK.reach - PICK.carry) / PICK.lay);
        h.rotation.set(-lay * Math.PI / 2, worldYaw(f, cart?.yaw ?? 0), 0, "YXZ");
      }
    }
    // The cart line: all but the one out.
    const out = cart ? 1 : 0;
    models.line.forEach((m, k) => { m.visible = k < T.line.length - out; });
    // Pieces carried in the hands (on foot), hanging from them.
    (["left", "right"] as const).forEach((side, i) => {
      const g2 = models.carried[i]!, n = thr.carry[side];
      g2.visible = n !== null && !state.accident;
      if (n === null) return;
      if (g2.userData["n"] !== n) { g2.clear(); g2.add(pieceObject(pieceByN(n)!, false)); g2.userData["n"] = n; }
      const fore = mine[fi(side === "left" ? "foreL" : "foreR")];
      if (fore) { fore.updateWorldMatrix(true, false); handWorld(fore, g2.position); }
      g2.rotation.set(0, state.rotY + Math.PI / 2, 0);
    });
    // Curtains (yours left out of your own view while you're in: the camera is outside it).
    curtains.current.forEach((c, i) => { if (!c) return; c.visible = hideCurtain.current !== i; const k = curtainK.current[i] ?? 0; c.children.forEach((s, j, a) => { const u = j / (a.length - 1); s.position.x = -0.66 + u * 1.32 * (1 - 0.82 * k); s.rotation.y = (j % 2 ? 0.35 : -0.35) * (0.3 + k); }); });
    // The clerk behind the counter: takes each piece handed over, folds it on the counter, puts it in its bag; then
    // lifts each bag to the counter's edge for the customer. The piece and the bag travel between the hands.
    const root = clerk.root.current, pItem = payItem.current, pBag = payBag.current;
    if (pItem) pItem.visible = false;
    if (pBag) pBag.visible = false;
    models.counter.forEach((bg) => { bg.visible = false; });
    if (root) {
      const [sx, sz] = toWorld(f, T.staff.x, T.staff.z), fy = worldYaw(f, 0);
      root.position.set(sx, SIDEWALK_H, sz); root.rotation.y = worldYaw(f, T.staff.yaw);
      for (const part of ["armL", "armR", "foreL", "foreR"] as const) clerk[part].current?.rotation.set(0, 0, part.endsWith("L") ? 0.08 : -0.08);
      const py = thr.pay;
      if (py && cart) {
        root.updateMatrixWorld(true);
        const at = payAt(now - py.t0, py.park, py.order.length, py.bags.length);
        const V = (x: number, y: number, z: number) => { const [a, b] = toWorld(f, x, z); return new THREE.Vector3(a, SIDEWALK_H + y, b); };
        const hand = V(...T.handoff), fold = V(...T.fold), bagAt = (b: number) => V(...T.bagSpots[Math.min(b, T.bagSpots.length - 1)]!);
        const firstOf = (b: number) => py.bags.slice(0, b).reduce((a, x) => a + x.length, 0);
        const bagOf = (k: number) => { let c = 0; for (let b = 0; b < py.bags.length; b++) { c += py.bags[b]!.length; if (k < c) return b; } return py.bags.length - 1; };
        const placed = at.part === "item" ? at.k + (at.u >= ITEM.into ? 1 : 0) : at.part === "park" || at.part === "step" ? 0 : py.order.length;
        // The bags standing on the counter: once something's in them, until they're lifted.
        py.bags.forEach((_, b) => {
          const bg = models.counter[b]; if (!bg) return;
          const lifted = at.part === "regrip" || at.part === "done" || (at.part === "bag" && at.k >= b);
          bg.visible = placed > firstOf(b) && !lifted;
          bg.position.copy(bagAt(b)); bg.rotation.y = fy;
        });
        const reachR = (to: THREE.Vector3, k: number) => reachArm(clerk.armR.current, clerk.foreR.current, to, POLES.low(-1), k);
        const reachL = (to: THREE.Vector3, k: number) => reachArm(clerk.armL.current, clerk.foreL.current, to, POLES.low(1), k);
        const clerkHandAt = (out: THREE.Vector3) => { clerk.foreR.current?.updateWorldMatrix(true, false); if (clerk.foreR.current) handWorld(clerk.foreR.current, out); return out; };
        const across = new THREE.Vector3(Math.cos(fy), 0, -Math.sin(fy)), along = new THREE.Vector3(Math.sin(fy), 0, Math.cos(fy));
        if (at.part === "item") {
          const u = at.u, n = py.order[at.k]!, pc = pieceByN(n)!, b = bagOf(at.k), above = (q: THREE.Vector3, y: number) => q.clone().add(new THREE.Vector3(0, y, 0));
          if (u >= ITEM.give - 0.3 && u < ITEM.has) reachR(hand, ease((u - ITEM.give + 0.3) / 0.3));
          else if (u >= ITEM.has && u < ITEM.fold) reachR(hand.clone().lerp(above(fold, 0.12), ease((u - ITEM.has) / (ITEM.fold - ITEM.has))), 1);
          else if (u >= ITEM.fold && u < ITEM.folded) {
            // Folding: both hands over the piece, bringing its sides in, then its length up.
            const k = (u - ITEM.fold) / (ITEM.folded - ITEM.fold), spread = 0.2 * (1 - ease(k)) + 0.05, lift = 0.05 + 0.04 * Math.sin(k * Math.PI * 2);
            reachR(above(fold, lift).addScaledVector(across, -spread), 1); reachL(above(fold, lift).addScaledVector(across, spread), 1);
          } else if (u >= ITEM.folded && u < ITEM.into) reachR(above(fold, 0.08).lerp(above(bagAt(b), 0.32), ease((u - ITEM.folded) / (ITEM.into - ITEM.folded))), 1);
          else if (u >= ITEM.into && u < ITEM.into + 0.1) reachR(above(bagAt(b), 0.32), 1 - (u - ITEM.into) / 0.1);
          // The piece itself.
          if (pItem && u >= ITEM.take && u < ITEM.into - 0.06) {
            pItem.visible = true;
            if (pItem.userData["n"] !== n) { pItem.clear(); pItem.add(pieceObject(pc, true)); pItem.userData["n"] = n; }
            const len = hangs(pc) ? (garmentGeometry(pc, foldsInCart(pc)).userData["len"] as number) : 0;
            pItem.scale.set(1, 1, 1);
            if (u < ITEM.has) {
              const fore = mine[fi("foreR")]; if (fore) { fore.updateWorldMatrix(true, false); handWorld(fore, pItem.position); }
              pItem.rotation.set(0, state.rotY + Math.PI / 2, 0);
            } else if (u < ITEM.fold) { clerkHandAt(pItem.position); pItem.rotation.set(0, fy + Math.PI / 2, 0); }
            else {
              // Lying on the counter, folded in from the sides and up from the hem; then in the clerk's hand.
              const k = u < ITEM.folded ? ease((u - ITEM.fold) / (ITEM.folded - ITEM.fold)) : 1;
              pItem.rotation.set(hangs(pc) ? -Math.PI / 2 : 0, fy, 0, "YXZ");
              if (hangs(pc)) pItem.scale.set(1 - 0.5 * k, 1 - 0.62 * k, 1 + k);
              if (u < ITEM.folded) pItem.position.copy(fold).addScaledVector(along, -len * (1 - 0.62 * k) / 2);
              else { clerkHandAt(pItem.position); pItem.position.y -= 0.03; }
            }
          }
        } else if (at.part === "bag") {
          const u = at.u, b = at.k, top = hand.clone().add(new THREE.Vector3(0, 0.05, 0));
          if (u < BAGGING.lift) reachR(bagAt(b).add(new THREE.Vector3(0, 0.42, 0)).lerp(top, ease(u / BAGGING.lift)), ease(Math.min(1, u / 0.15)));
          else if (u < BAGGING.hand + 0.1) reachR(top, 1);
          else if (u < BAGGING.hand + 0.4) reachR(top, 1 - ease((u - BAGGING.hand - 0.1) / 0.3));
          if (pBag && u < BAGGING.into) {
            pBag.visible = true; pBag.rotation.y = fy;
            if (u < BAGGING.hand) { clerkHandAt(pBag.position); }
            else { const fore = mine[fi("foreR")]; if (fore) { fore.updateWorldMatrix(true, false); handWorld(fore, pBag.position); } }
            pBag.position.y -= 0.42;
          }
        }
      }
    }
    // Others' carts.
    state.thrPeers.forEach((q, i) => {
      const pc = peerCarts.current[i];
      if (!pc) return;
      pc.visible = !!q.cart;
      if (!q.cart) return;
      pc.position.set(q.cart[0], SIDEWALK_H, q.cart[1]); pc.rotation.y = q.cart[2];
      const k = q.items.join(",");
      const content = pc.children[1] as THREE.Group | undefined;
      if (content && peerShown.current[i] !== k) { peerShown.current[i] = k; content.clear(); q.items.forEach((n, j) => { const p = pieceByN(n); if (!p) return; const o = pieceObject(p, true); if (hangs(p)) { o.rotation.x = -Math.PI / 2; o.position.set(0, stackY(j), -(garmentGeometry(p, foldsInCart(p)).userData["len"] as number) / 2); } else o.position.set(0, stackY(j), 0); content.add(o); }); }
    });
    for (let i = state.thrPeers.length; i < peerCarts.current.length; i++) { const pc = peerCarts.current[i]; if (pc) pc.visible = false; }
    // Shopping bags carried out of the store: one in each hand.
    bagsHeld.current.forEach((bg, i) => {
      if (!bg) return;
      const has = !!state.thrBags[i];
      bg.visible = has && !state.accident;
      if (!has) return;
      const fore = mine[fi(i === 0 ? "foreR" : "foreL")];
      if (fore) { fore.updateWorldMatrix(true, false); handWorld(fore, bg.position); bg.position.y -= 0.42; bg.rotation.y = state.rotY; }
    });
  }, 0.5);

  if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1" && layout && T) (window as unknown as { __thr?: unknown }).__thr = { key: layout.key, w: (x: number, z: number) => toWorld(layout.frame, x, z), T, ws: layout.windowSide, frame: layout.frame, slotBox, hit: (b: AimBox) => rayBox(b), ray: aimRay, piece: pieceByN };
  if (!layout || !T) return null;
  const f = layout.frame;
  return <group ref={all}>
    {near && displays && <primitive object={displays} />}
    {near && <group position={[f.ox, SIDEWALK_H, f.oz]} rotation-y={f.rot}>
      {T.rooms.map((r, i) => <group key={i} ref={(gg) => { curtains.current[i] = gg; }} position={[r.x, 1.15, r.curtainZ]}>
        {Array.from({ length: 9 }, (_, j) => <mesh key={j} material={CURTAIN_MAT}><planeGeometry args={[0.2, 2.0]} /></mesh>)}
      </group>)}
      {(["men", "women"] as const).map((sec) => <SectionSign key={sec} word={sec === "men" ? "MEN" : "WOMEN"} x={(sec === "men" ? -1 : 1) * 7.2} z={layout.bounds.minZ + 0.03} />)}
      {T.line.map((c, k) => <primitive key={`line${k}`} object={models.line[k]!} position={[c.x, 0, c.z]} />)}
      {/* Every fitting room's mirror is a real one whenever you're in the store (curtains open or shut); yours in full. */}
      {near && T.rooms.filter((r) => r.i === fitRoom || mirrors.split(",").includes(String(r.i))).map((r) => <FitMirror key={r.i} x={r.x} z={r.mirrorZ} full={fitRoom === r.i} />)}
    </group>}
    <group ref={cartG} visible={false}><primitive object={models.cart} /><group ref={inCart} /></group>
    <group ref={inHand} visible={false} />
    {models.carried.map((m, i) => <primitive key={`carried${i}`} object={m} />)}
    {near && <group><CharacterBody rig={clerk} color={clerkColor} /><NpcOutfit rig={clerk} color={clerkColor} id={4242} /></group>}
    <group ref={payItem} visible={false} />
    <group ref={payBag} visible={false}><primitive object={models.payBag} /></group>
    {models.counter.map((bg, i) => <primitive key={`cb${i}`} object={bg} />)}
    {models.peers.map((m, i) => <group key={i} ref={(gg) => { peerCarts.current[i] = gg; }} visible={false}><primitive object={m} /><group /></group>)}
    {models.held.map((m, i) => <group key={i} ref={(gg) => { bagsHeld.current[i] = gg; }} visible={false}><primitive object={m} /></group>)}
    <InteractionPrompt state={state} sample={() => ({ ...prompt.current, time: state.simulationTime })} />
  </group>;
}
/** What the clerk wears: a polo (black if there is one), dark trousers, plain sneakers. */
const CLERK_WORN: number[] = [
  CLOTHES.find((p) => p.kind === "polo" && /black/i.test(p.name)) ?? CLOTHES.find((p) => p.kind === "polo"),
  CLOTHES.find((p) => p.kind === "pants" && p.section === "men" && /black|charcoal|navy/i.test(p.name)) ?? CLOTHES.find((p) => p.kind === "pants"),
  CLOTHES.find((p) => p.kind === "sneakers" && p.section === "men" && /white/i.test(p.name)) ?? CLOTHES.find((p) => p.kind === "sneakers"),
].flatMap((p) => (p ? [p.n] : []));
const CURTAIN_MAT = new THREE.MeshStandardMaterial({ color: "#d6455d", roughness: 0.9, side: THREE.DoubleSide });

/** A section's name on the back wall, over its fitting rooms: white letters on the store's red, a thin white rim. */
function SectionSign({ word, x, z }: { word: string; x: number; z: number }) {
  const mat = useMemo(() => {
    const c = document.createElement("canvas"); c.width = 1024; c.height = 256; const g = c.getContext("2d")!;
    g.fillStyle = "#d6455d"; g.fillRect(0, 0, 1024, 256); g.strokeStyle = "#fff7f0"; g.lineWidth = 10; g.strokeRect(14, 14, 996, 228);
    g.fillStyle = "#fff7f0"; g.font = "bold 150px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(word.split("").join(" "), 512, 136);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return new THREE.MeshBasicMaterial({ map: t, toneMapped: false });
  }, [word]);
  return <group position={[x, 2.75, z]}>
    <mesh position={[0, 0, 0.012]} material={mat}><planeGeometry args={[2.4, 0.6]} /></mesh>
    <mesh material={SIGN_BACK}><boxGeometry args={[2.46, 0.66, 0.02]} /></mesh>
  </group>;
}
const SIGN_BACK = new THREE.MeshStandardMaterial({ color: "#2b2b2e", roughness: 0.6 });

/** A stack of the same socks: SOCK_STACK pairs, each on the one below. */
function sockStack(p: Piece): THREE.Group {
  const g = new THREE.Group();
  for (let k = 0; k < SOCK_STACK; k++) { const o = smallModel(p); o.position.y = k * SOCK_PAIR_H; g.add(o); }
  return g;
}

/** The mirror in the fitting room you're in: a real reflection (only that one, only while you're in it). */
function FitMirror({ x, z, full }: { x: number; z: number; full: boolean }) {
  const reflector = useMemo(() => { const lo = quality().detail < 1 || !full; return new Reflector(new THREE.PlaneGeometry(0.56, 1.76), { textureWidth: lo ? 256 : 512, textureHeight: lo ? 800 : 1600, color: 0xd8dfe3, clipBias: 0.003 }); }, [full]);
  useEffect(() => () => { reflector.getRenderTarget().dispose(); reflector.dispose(); }, [reflector]);
  return <primitive object={reflector} position={[x, 1.15, z + 0.045]} />;
}

/** The walk from behind the standing cart to the front of a fitting room: a step out to the cart's side nearer the
 * room, along it past its front, then to the spot in front of the curtain. */
function fitPath(c: { x: number; z: number; yaw: number }, r: { x: number; curtainZ: number }): [number, number][] {
  const [px, pz] = pusherAt(c), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw), fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), side = (r.x - c.x) * rx + (r.curtainZ - c.z) * rz >= 0 ? 1 : -1, o = cartBox.hx + 0.4;
  return [[px, pz], [px + rx * side * o, pz + rz * side * o], [c.x + fx * cartBox.hz + rx * side * o, c.z + fz * cartBox.hz + rz * side * o], [r.x, r.curtainZ + FIT_FRONT]];
}
/** A point k (0..1) of the way along a path, by length, and the way it heads there. */
function alongPath(pts: [number, number][], k: number): [number, number, number] {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i]![0], q[1] - pts[i]![1])), total = lens.reduce((a, b) => a + b, 0);
  let d = Math.max(0, Math.min(1, k)) * total;
  for (let i = 0; i < lens.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, L = lens[i]!;
    if (d <= L || i === lens.length - 1) { const u = L ? Math.min(1, d / L) : 1; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, Math.atan2(b[0] - a[0], b[1] - a[1])]; }
    d -= L;
  }
  return [pts[0]![0], pts[0]![1], 0];
}

/** Whether a cart (and whoever pushes it) can be where `c` puts it: inside the room, clear of the fixtures and of
 * the parked carts (`boxes`, world). */
function cartClear(c: { x: number; z: number; yaw: number }, solids: readonly { x: number; z: number; hx: number; hz: number }[], b: { minX: number; maxX: number; minZ: number; maxZ: number }, boxes: readonly SolidBox[], f: Frame) {
  const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
  // The cart's corners, the middles of its sides, and the pusher's spot.
  const pts: [number, number, number][] = [];
  for (const a of [-1, 0, 1]) for (const d of [-1, 0, 1]) if (a || d) pts.push([c.x + a * cartBox.hx * cs + d * cartBox.hz * sn, c.z - a * cartBox.hx * sn + d * cartBox.hz * cs, 0.03]);
  const [px, pz] = pusherAt(c); pts.push([px, pz, 0.28]);
  for (const [x, z, r] of pts) {
    if (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r) return false;
    for (const s of solids) if (Math.abs(x - s.x) < s.hx + r && Math.abs(z - s.z) < s.hz + r) return false;
    if (boxes.length) { const [wx, wz] = toWorld(f, x, z); for (const bx of boxes) { const [dx, dz] = circleBoxPush(wx, wz, r, bx); if (dx || dz) return false; } }
  }
  return true;
}
export const THREADS_CLOTHES = CLOTHES;
