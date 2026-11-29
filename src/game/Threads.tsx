// Threads, the clothes store, while playing (threads.ts has the layout and the rules): the racks with five of every
// piece, the shoe walls, pegboards and the hat table; the carts in their lanes by the door; this player's cart —
// taken with E, pushed like a bike at walking pace, both hands on its handle — and the pieces in it; picking a piece
// with E (the nearer hand takes it off its rail or shelf and lays it in the cart, on the pile); the fitting rooms
// (the curtain drawn back, in, the curtain shut, trying things on in front of the mirror, out again); the checkout
// (the clerk takes the pieces out of the cart last-in-first-out into bags, four to a bag, and puts the bags in the
// cart); leaving with the bags in your hands. Other players' carts are drawn where they push them.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { POLES, handWorld, reachArm } from "./arms";
import { BODY_PARTS, CharacterBody, useBodyRig, type BodyRig } from "./CharacterBody";
import { BAG_ITEMS, CLOTHES, pieceByN, roomTaken, wear, type Piece } from "./clothes";
import { SIDEWALK_H, cameraRelativeVelocity, circleBoxPush, timeInfo, type City, type SolidBox } from "./config";
import { holding, needFreeHands } from "./handsHeld";
import { InteractionPrompt, SIGN_NAME } from "./InteractionPrompt";
import { record, spend } from "./life";
import { mergeColored } from "./mergeModel";
import { quality } from "./quality";
import { INTERIOR_REACH } from "./Restaurants";
import { toLocal, toWorld, worldYaw, type Frame } from "./restaurantRoom";
import { toast, type GameState, type WorldReach } from "./state";
import { BAG_PER, CART, COPIES, COPY_GAP, CURTAIN_FREE, FIT_FRONT, PICK, PICK_T, PULL_M, TAKE, cartBox, cartFits, curtainEdge, fitInPose, fitOutPose, handleEnds, nudgeCart, pusherAt, slideCart, stackY, steerCart, threadsLayout, type FitPose, type FittingRoom, type Slot } from "./threads";
import { bagModel, cartModel, foldsInCart, garmentGeometry, garmentMaterial, hangerGeometry, smallModel } from "./threadsModels";
import { venueLayout } from "./venueRoom";

/** Walking pace pushing a cart. */
const CART_PACE = 1.25;
const turnTo = (from: number, to: number) => from + Math.atan2(Math.sin(to - from), Math.cos(to - from));
const ease = (k: number) => { const u = Math.max(0, Math.min(1, k)); return u * u * (3 - 2 * u); };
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
  const prompt = useRef({ visible: false, x: 0, y: 0, z: 0, label: "E" as string | undefined });
  const own = useRef(false), cartG = useRef<THREE.Group>(null), inCart = useRef<THREE.Group>(null), inHand = useRef<THREE.Group>(null), all = useRef<THREE.Group>(null);
  const curtains = useRef<(THREE.Group | null)[]>([]), peerCarts = useRef<(THREE.Group | null)[]>([]), bagsHeld = useRef<(THREE.Group | null)[]>([]);
  const shown = useRef({ cart: "", hand: "" }), peerShown = useRef<string[]>([]);
  const clerk = useBodyRig(), clerkHand = useRef<THREE.Group>(null), counterBags = useRef<THREE.Group>(null);
  const [near, setNear] = useState(false), [fitRoom, setFitRoom] = useState<number | null>(null);
  const curtainK = useRef<number[]>([]), hideCurtain = useRef<number | null>(null), layFrom = useRef<[number, number, number]>([0, 0, 0]);
  const v = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() }), []);
  const models = useMemo(() => ({ cart: cartModel(), line: Array.from({ length: 4 }, () => cartModel()), carried: [new THREE.Group(), new THREE.Group()], peers: Array.from({ length: 4 }, () => cartModel()), held: [bagModel(), bagModel()], counter: [0, 1].map((i) => { const bg = bagModel(); bg.position.x = i * 0.4 - 0.2; return bg; }) }), []);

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
      const dir = new THREE.Vector3(Math.sin(s.yaw), 0, Math.cos(s.yaw));
      for (let k = 0; k < COPIES; k++) {
        pos.set(s.x, s.y, s.z).addScaledVector(dir, (k - (COPIES - 1) / 2) * COPY_GAP);
        m4.compose(pos, q, one); inst.setMatrixAt(k, m4); hangers.setMatrixAt(hi++, m4);
      }
      inst.castShadow = true; group.add(inst);
    }
    group.add(hangers);
    // Shoes, socks, belts and hats: built as their models, then baked into one mesh (vertex colours).
    const loose = new THREE.Group();
    for (const s of T.slots.filter((x) => x.kind !== "hang")) {
      const pc = pieceByN(s.n)!, o = smallModel(pc);
      // (Baking keeps a material's colour, not its pattern picture: a patterned part takes the piece's own colour.)
      o.traverse((m) => { const mesh = m as THREE.Mesh, mat = mesh.material as THREE.MeshStandardMaterial | undefined; if (mesh.isMesh && mat?.map) mesh.material = new THREE.MeshStandardMaterial({ color: pc.color }); });
      o.position.set(s.x, s.y, s.z); o.rotation.y = s.yaw;
      if (s.kind === "shelf") o.scale.setScalar(1);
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
    if (state.dropQueued && thr.cart?.held && !thr.take && !thr.regrip && !thr.pick && !thr.fit && !thr.pay && !thr.checkout && state.interior?.key === layout?.key) { state.dropQueued = false; state.kitchenQ = false; thr.letGo = true; }
  }, -0.95);

  useFrame((_, raw) => {
    if (!layout || !T) return;
    const f = layout.frame, now = state.simulationTime, thr = state.thr, p = state.pos, dt = Math.min(0.1, raw);
    const dNear = Math.hypot(p.x - f.ox, p.z - f.oz) < INTERIOR_REACH * quality().detail + 15;
    if (dNear !== near) setNear(dNear);
    prompt.current.visible = false;
    const inside = state.interior?.key === layout.key && state.interior.phase === "inside";
    const W = (x: number, z: number) => toWorld(f, x, z), Y = (y: number) => SIDEWALK_H + y;
    const wbox = (x: number, z: number, yaw: number): SolidBox => { const [bx, bz] = W(x, z); return { x: bx, z: bz, hx: cartBox.hx, hz: cartBox.hz, yaw: worldYaw(f, yaw) }; };
    // ---- out of the store: the cart goes back to the line, the bags into your hands, unpaid pieces stay ----
    if (!inside) {
      if (thr.cart || thr.carry.left !== null || thr.carry.right !== null) {
        if (thr.cart?.bags.length) { state.thrBags = thr.cart.bags.slice(0, 2); toast(state, "Your new clothes", "info", "Wear them from your closet at home."); }
        thr.cart = null; thr.take = null; thr.regrip = null; thr.pick = null; thr.lay = null; thr.fit = null; thr.pay = null; thr.checkout = false; thr.carry = { left: null, right: null };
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
      if (ask.pay && cart && !thr.pay && cart.items.length) {
        const total = cart.items.reduce((a, n) => a + (pieceByN(n)?.price ?? 0), 0), day = timeInfo(state.elapsed).day;
        const r = spend(state.life, state.cash, total, day, "Threads");
        if (!r.ok) toast(state, "Not enough money", "warn", `These cost $${total.toFixed(2)}.`);
        else { state.cash = r.cash; record(state.life, day, `Threads (${cart.items.length})`, 0); thr.pay = { t0: now, order: [...cart.items].reverse() }; thr.checkout = false; }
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
      else { const k = Math.min(1, (t - Wt - 0.35) / TAKE.grab); body = [H[0], H[1], cart.yaw]; left = handle(0, ease(k)); right = handle(1, ease(k)); if (k >= 1) { thr.regrip = null; cart.held = true; cart.v = 0; } }
      drawFit(null);
    } else if (thr.pay && cart) {
      // ---- the clerk bagging: the cart stands still ----
      const k = Math.floor((now - thr.pay.t0) / BAG_PER);
      if (k >= thr.pay.order.length) {
        const order = thr.pay.order, bags: number[][] = [];
        for (const n of order) { let bag = bags[bags.length - 1]; if (!bag || roomTaken([...bag, n]) > BAG_ITEMS) bags.push((bag = [])); bag.push(n); }
        cart.bags = bags; cart.items = []; state.life.wardrobe.push(...order); thr.pay = null;
        toast(state, "Thank you for shopping at Threads", "money", `Pieces: ${order.length} · Bags: ${bags.length}`);
      }
      const [px, pz] = pusherAt(cart); body = [px, pz, cart.yaw]; left = handle(0); right = handle(1);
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
        // ---- E: a piece within reach, a fitting room, the checkout ----
        const [bx, bz] = body, fx = Math.sin(cart.yaw), fz = Math.cos(cart.yaw);
        const pick = nearestSlot(bx, bz, fx, fz, 1.15);
        const frx = cart.x + fx * CART.len / 2, frz = cart.z + fz * CART.len / 2;
        const room = T.rooms.find((r) => (Math.hypot(frx - r.x, frz - (r.curtainZ + 0.3)) < 0.9 || Math.hypot(bx - r.x, bz - (r.curtainZ + FIT_FRONT)) < 1.0) && !state.thrPeers.some((q) => q.fit === r.i));
        const atTill = Math.min(Math.hypot(bx - T.service.x, bz - T.service.z), Math.hypot(cart.x - T.service.x, cart.z - T.service.z)) < 1.2 && cart.items.length > 0;
        if (atTill) {
          const [x, z] = W(T.counter.x, T.counter.z);
          Object.assign(prompt.current, { visible: true, x, y: Y(1.4), z, label: "E" });
          if (state.interactQueued) { state.interactQueued = false; thr.checkout = true; }
        } else if (room) {
          const [x, z] = W(room.x, room.curtainZ);
          Object.assign(prompt.current, { visible: true, x, y: Y(1.6), z, label: "E" });
          if (state.interactQueued) { state.interactQueued = false; startFit(room, true); }
        } else if (pick) {
          const s = T.slots[pick.i]!, g = gripOf(s), [x, z] = W(g[0], g[2]), pc = pieceByN(s.n)!;
          Object.assign(prompt.current, { visible: true, x, y: Y(g[1] + 0.3), z, label: `E  ${SIGN_NAME}${pc.name}` });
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
      const freeHand: "left" | "right" | null = free("right") ? "right" : free("left") ? "left" : null;
      const pick = freeHand ? nearestSlot(lx, lz, fx, fz, 1.0) : null;
      const room = T.rooms.find((r) => Math.hypot(lx - r.x, lz - (r.curtainZ + FIT_FRONT)) < 1.1 && sees(r.x, r.curtainZ) && !state.thrPeers.some((q) => q.fit === r.i));
      if (cart && cartNear) {
        const [x, z] = W(cart.x, cart.z);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.35), z, label: "E" });
        if (state.interactQueued) {
          state.interactQueued = false;
          const hand = thr.carry.right !== null ? "right" : thr.carry.left !== null ? "left" : null;
          if (hand) {
            if (!cartFits(cart.items, thr.carry[hand]!)) toast(state, "Your cart is full", "warn", "Eight pieces a cart (four pairs of socks count as one).");
            else { thr.lay = { hand, t0: now, at: [cartSpot![0], 0, cartSpot![1]] }; layFrom.current = [lx, lz, yawL]; }
          } else if (needFreeHands(state, "taking the cart")) thr.regrip = { t0: now, from: [lx, lz, yawL] };
        }
      } else if (!cart && hEnd && Math.hypot(lx - hEnd[0], lz - hEnd[1]) < 1.3 && sees(hEnd[0], hEnd[1])) {
        const [x, z] = W(hEnd[0], hEnd[1]);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.25), z, label: "E" });
        if (state.interactQueued) {
          state.interactQueued = false;
          if (needFreeHands(state, "taking a cart")) { const e = T.line[T.line.length - 1]!; thr.cart = { x: e.x, z: e.z, yaw: 0, v: 0, items: [], bags: [], held: false }; thr.take = { t0: now, from: [lx, lz, yawL] }; }
        }
      } else if (room) {
        const [x, z] = W(room.x, room.curtainZ);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.6), z, label: "E" });
        if (state.interactQueued) { state.interactQueued = false; startFit(room, false); }
      } else if (pick && freeHand) {
        const s = T.slots[pick.i]!, g = gripOf(s), [x, z] = W(g[0], g[2]), pc = pieceByN(s.n)!;
        Object.assign(prompt.current, { visible: true, x, y: Y(g[1] + 0.3), z, label: `E  ${SIGN_NAME}${pc.name}` });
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
  function nearestSlot(x: number, z: number, fx: number, fz: number, reach: number) {
    let best: { i: number; d: number } | null = null;
    T!.slots.forEach((s, i) => {
      const g = gripOf(s), dx = g[0] - x, dz = g[2] - z, d = Math.hypot(dx, dz), ahead = (dx * fx + dz * fz) / (d || 1);
      if (d < reach && ahead > -0.35 && (!best || d < best.d)) best = { i, d };
    });
    return best as { i: number; d: number } | null;
  }
  /** Where a hand takes a piece: a hanging one by its front copy's hanger hook; the rest where they sit. */
  function gripOf(s: Slot): [number, number, number] {
    if (s.kind !== "hang") return [s.x, s.y + 0.08, s.z];
    const k = (COPIES - 1) / 2;
    return [s.x + Math.sin(s.yaw) * k * COPY_GAP, s.y - 0.04, s.z + Math.cos(s.yaw) * k * COPY_GAP];
  }
  /** The fitting rooms' curtains: a free one half drawn, someone else's shut; the mirror shows only while you're in. */
  function drawFit(fit: GameState["thr"]["fit"]) {
    if (!T) return;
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
    const taking = thr.pay ? Math.min(thr.pay.order.length, Math.floor((now - thr.pay.t0) / BAG_PER) + ((now - thr.pay.t0) % BAG_PER > BAG_PER * 0.3 ? 1 : 0)) : 0;
    const items = cart ? (thr.pay ? thr.pay.order.slice(taking).reverse() : cart.items) : [];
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
    // The clerk: behind the counter, reaching into the cart for each piece and putting it in a bag.
    const root = clerk.root.current;
    if (root) {
      const [sx, sz] = toWorld(f, T.staff.x, T.staff.z);
      root.position.set(sx, SIDEWALK_H, sz); root.rotation.y = worldYaw(f, T.staff.yaw);
      for (const part of ["armL", "armR", "foreL", "foreR"] as const) clerk[part].current?.rotation.set(0, 0, part.endsWith("L") ? 0.1 : -0.1);
      const ch = clerkHand.current;
      if (ch) ch.visible = false;
      if (thr.pay && cart) {
        const t = now - thr.pay.t0, k = Math.floor(t / BAG_PER), u = (t % BAG_PER) / BAG_PER, n = thr.pay.order[k];
        if (n !== undefined) {
          const [cx, cz] = toWorld(f, cart.x, cart.z), [bx, bz] = toWorld(f, T.bagSpot[0], T.bagSpot[2]);
          const from = v.b.set(cx, SIDEWALK_H + stackY(Math.max(0, thr.pay.order.length - k - 1)) + 0.05, cz), to = v.c.set(bx, SIDEWALK_H + T.bagSpot[1] + 0.35, bz);
          const at = u < 0.3 ? from.clone().lerp(v.a.set(sx, SIDEWALK_H + 1.1, sz), 1 - ease(u / 0.3)) : u < 0.75 ? from.clone().lerp(to, ease((u - 0.3) / 0.45)) : to.clone().lerp(v.a.set(sx, SIDEWALK_H + 1.0, sz), ease((u - 0.75) / 0.25));
          root.updateMatrixWorld(true);
          reachArm(clerk.armR.current, clerk.foreR.current, at, POLES.low(-1), 1);
          if (ch && u > 0.3 && u < 0.8) {
            ch.visible = true;
            if (ch.userData["n"] !== n) { ch.clear(); ch.add(pieceObject(pieceByN(n)!, true)); ch.userData["n"] = n; }
            clerk.foreR.current?.updateWorldMatrix(true, false); if (clerk.foreR.current) handWorld(clerk.foreR.current, ch.position);
          }
        }
      }
    }
    // The bags on the counter while bagging.
    const cb = counterBags.current;
    if (cb) {
      const done = thr.pay ? thr.pay.order.slice(0, Math.floor((now - thr.pay.t0) / BAG_PER)) : [];
      const want = thr.pay ? Math.max(1, Math.ceil(roomTaken(done) / BAG_ITEMS)) : 0;
      cb.children.forEach((c, i) => { c.visible = i < want; });
      const [x, z] = toWorld(f, T.bagSpot[0], T.bagSpot[2]); cb.position.set(x, SIDEWALK_H + T.bagSpot[1], z); cb.rotation.y = worldYaw(f, 0);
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

  if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1" && layout && T) (window as unknown as { __thr?: unknown }).__thr = { key: layout.key, w: (x: number, z: number) => toWorld(layout.frame, x, z), T, ws: layout.windowSide, frame: layout.frame };
  if (!layout || !T) return null;
  const f = layout.frame;
  return <group ref={all}>
    {near && displays && <primitive object={displays} />}
    {near && <group position={[f.ox, SIDEWALK_H, f.oz]} rotation-y={f.rot}>
      {T.rooms.map((r, i) => <group key={i} ref={(gg) => { curtains.current[i] = gg; }} position={[r.x, 1.15, r.curtainZ]}>
        {Array.from({ length: 9 }, (_, j) => <mesh key={j} material={CURTAIN_MAT}><planeGeometry args={[0.2, 2.0]} /></mesh>)}
      </group>)}
      {T.line.map((c, k) => <primitive key={`line${k}`} object={models.line[k]!} position={[c.x, 0, c.z]} />)}
      {fitRoom !== null && <FitMirror x={T.rooms[fitRoom]!.x} z={T.rooms[fitRoom]!.mirrorZ} />}
    </group>}
    <group ref={cartG} visible={false}><primitive object={models.cart} /><group ref={inCart} /></group>
    <group ref={inHand} visible={false} />
    {models.carried.map((m, i) => <primitive key={`carried${i}`} object={m} />)}
    {near && <group><CharacterBody rig={clerk} color="#3b3f4a" /></group>}
    <group ref={clerkHand} visible={false} />
    <group ref={counterBags}>{models.counter.map((bg, i) => <primitive key={i} object={bg} />)}</group>
    {models.peers.map((m, i) => <group key={i} ref={(gg) => { peerCarts.current[i] = gg; }} visible={false}><primitive object={m} /><group /></group>)}
    {models.held.map((m, i) => <group key={i} ref={(gg) => { bagsHeld.current[i] = gg; }} visible={false}><primitive object={m} /></group>)}
    <InteractionPrompt sample={() => ({ ...prompt.current, time: state.simulationTime })} />
  </group>;
}
const CURTAIN_MAT = new THREE.MeshStandardMaterial({ color: "#d6455d", roughness: 0.9, side: THREE.DoubleSide });

/** The mirror in the fitting room you're in: a real reflection (only that one, only while you're in it). */
function FitMirror({ x, z }: { x: number; z: number }) {
  const reflector = useMemo(() => { const lo = quality().detail < 1; return new Reflector(new THREE.PlaneGeometry(0.56, 1.76), { textureWidth: lo ? 256 : 512, textureHeight: lo ? 800 : 1600, color: 0xd8dfe3, clipBias: 0.003 }); }, []);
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
