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
import { SIDEWALK_H, stickDrive, timeInfo, type City } from "./config";
import { needFreeHands } from "./handsHeld";
import { InteractionPrompt, SIGN_NAME } from "./InteractionPrompt";
import { record, spend } from "./life";
import { mergeColored } from "./mergeModel";
import { quality } from "./quality";
import { INTERIOR_REACH } from "./Restaurants";
import { toLocal, toWorld, worldYaw } from "./restaurantRoom";
import { toast, type GameState, type WorldReach } from "./state";
import { BAG_PER, CART, COPIES, COPY_GAP, FIT, PICK, PICK_T, cartBox, cartFits, handleEnds, pusherAt, stackY, stepCart, threadsLayout, type Slot } from "./threads";
import { bagModel, cartModel, foldsInCart, garmentGeometry, garmentMaterial, hangerGeometry, smallModel } from "./threadsModels";
import { venueLayout } from "./venueRoom";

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
  const curtainK = useRef<number[]>([]);
  const v = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3() }), []);
  const models = useMemo(() => ({ cart: cartModel(), peers: Array.from({ length: 4 }, () => cartModel()), held: [bagModel(), bagModel()], counter: [0, 1].map((i) => { const bg = bagModel(); bg.position.x = i * 0.4 - 0.2; return bg; }) }), []);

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
    // The carts waiting in their lanes.
    const cart0 = cartModel();
    for (const lane of T.lanes) for (const c of lane) { const k = cart0.clone(); k.position.set(c.x, 0, c.z); k.rotation.y = Math.PI; group.add(k); }
    return group;
  }, [T, layout]);
  useEffect(() => () => { displays?.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); }); }, [displays]);

  useFrame((_, raw) => {
    if (!layout || !T) return;
    const f = layout.frame, now = state.simulationTime, thr = state.thr, p = state.pos, dt = Math.min(0.1, raw);
    const dNear = Math.hypot(p.x - f.ox, p.z - f.oz) < INTERIOR_REACH * quality().detail + 15;
    if (dNear !== near) setNear(dNear);
    prompt.current.visible = false;
    const inside = state.interior?.key === layout.key && state.interior.phase === "inside";
    const W = (x: number, z: number) => toWorld(f, x, z), Y = (y: number) => SIDEWALK_H + y;
    // ---- out of the store: the cart goes back to its lane, the bags into your hands ----
    if (!inside) {
      if (thr.cart) {
        if (thr.cart.bags.length) { state.thrBags = thr.cart.bags.slice(0, 2); toast(state, "Your new clothes", "info", "Wear them from your closet at home."); }
        thr.cart = null; thr.pick = null; thr.fit = null; thr.pay = null; thr.checkout = false;
      }
      if (own.current) { state.foodScript = null; own.current = false; }
      return;
    }
    const cart = thr.cart;
    // ---- what the panels asked for ----
    const ask = thr.ask; thr.ask = null;
    if (ask && cart) {
      if (ask.remove !== undefined) { const n = cart.items[ask.remove]; cart.items.splice(ask.remove, 1); if (n !== undefined && thr.fit) state.life.wearing = state.life.wearing.filter((x) => x !== n || thr.fit!.saved.includes(x)); }
      if (ask.tryOn !== undefined && thr.fit?.phase === "inside") state.life.wearing = wear(state.life.wearing, ask.tryOn);
      if (ask.leaveFit && thr.fit?.phase === "inside") { thr.fit.phase = "out"; thr.fit.t0 = now; state.uiLock = null; }
      if (ask.pay && !thr.pay && cart.items.length) {
        const total = cart.items.reduce((a, n) => a + (pieceByN(n)?.price ?? 0), 0), day = timeInfo(state.elapsed).day;
        const r = spend(state.life, state.cash, total, day, "Threads");
        if (!r.ok) toast(state, "Not enough money", "warn", `These cost $${total.toFixed(2)}.`);
        else { state.cash = r.cash; record(state.life, day, `Threads (${cart.items.length})`, 0); thr.pay = { t0: now, order: [...cart.items].reverse() }; thr.checkout = false; }
      }
    }
    if (!cart) {
      // ---- no cart yet: the front cart of either lane, by the door ----
      let best: { x: number; z: number } | null = null, bd = 1.3;
      const [lx, lz] = toLocal(f, p.x, p.z);
      for (const lane of T.lanes) { const c = lane[0]!, d = Math.hypot(lx - c.x, lz - (c.z + 0.6)); if (d < bd) { bd = d; best = c; } }
      if (best) {
        const [x, z] = W(best.x, best.z + 0.4);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.25), z, label: "E" });
        if (state.interactQueued) {
          state.interactQueued = false;
          if (needFreeHands(state, "taking a cart")) thr.cart = { x: best.x, z: best.z - 0.9, yaw: Math.PI, v: 0, items: [], bags: [] };
        }
      }
      if (own.current) { state.foodScript = null; own.current = false; }
      drawFit(now, null);
      return;
    }

    // ---- with a cart ----
    let walk = 0;
    const [px, pz] = pusherAt(cart);
    const ends = handleEnds(cart);
    const handle = (i: 0 | 1): WorldReach => { const [x, z] = W(ends[i][0], ends[i][1]); return { at: new THREE.Vector3(x, Y(CART.handleY), z), blend: 1, pole: "low" }; };
    let left: WorldReach | null = handle(0), right: WorldReach | null = handle(1);
    let body: [number, number, number] = [px, pz, cart.yaw];

    if (thr.fit) {
      // ---- in a fitting room ----
      const room = T.rooms[thr.fit.room]!, t = now - thr.fit.t0, ph = thr.fit.phase;
      const stand = room.stand, face = Math.PI, path = fitPath(cart, room);
      if (ph === "in") {
        const k = ease((t - FIT.open) / FIT.walk), [x, z, yaw] = alongPath(path, k);
        body = [x, z, k < 0.92 ? yaw : face];
        walk = t > FIT.open && t < FIT.open + FIT.walk ? 1.1 : 0;
        if (t > FIT.open + FIT.walk + FIT.close) { thr.fit.phase = "inside"; thr.fit.t0 = now; state.uiLock = "fitting"; }
      } else if (ph === "inside") body = [stand[0], stand[1], face];
      else {
        const k = ease((t - FIT.open) / FIT.walk), [x, z, yaw] = alongPath([...path].reverse(), k);
        body = [x, z, k < 0.92 ? yaw : cart.yaw];
        walk = t > FIT.open && t < FIT.open + FIT.walk ? 1.1 : 0;
        if (t > FIT.open + FIT.walk + FIT.close) { state.life.wearing = thr.fit.saved; thr.fit = null; state.camLock = state.camLock?.by === "fit" ? null : state.camLock; }
      }
      left = right = null;
      if (thr.fit && (thr.fit.phase === "inside" || (thr.fit.phase === "in" && t > FIT.open + FIT.walk))) {
        // The view from by the curtain over the shoulder at the mirror: the back and the reflection.
        const [cx, cz] = W(room.x + 0.5, room.curtainZ - 0.06), [ax, az] = W(room.x + 0.22, room.mirrorZ);
        state.camLock = { pos: [cx, Y(2.05), cz], at: [ax, Y(0.95), az], snap: false, fov: 78, by: "fit" };
      }
      drawFit(now, thr.fit);
    } else if (thr.pay) {
      // ---- the clerk bagging: the cart stands still ----
      const k = Math.floor((now - thr.pay.t0) / BAG_PER);
      if (k >= thr.pay.order.length) {
        const order = thr.pay.order, bags: number[][] = [];
        for (const n of order) { let bag = bags[bags.length - 1]; if (!bag || roomTaken([...bag, n]) > BAG_ITEMS) bags.push((bag = [])); bag.push(n); }
        cart.bags = bags; cart.items = []; state.life.wardrobe.push(...order); thr.pay = null;
        toast(state, "Thank you for shopping at Threads", "money", `Pieces: ${order.length} · Bags: ${bags.length}`);
      }
      drawFit(now, null);
    } else if (thr.pick) {
      // ---- picking a piece: the near hand takes it, lays it in the cart ----
      const t = now - thr.pick.t0, slot = T.slots[thr.pick.slot]!, n = thr.pick.n;
      const grip = gripOf(slot), [gx, gz] = W(grip[0], grip[2]), gw = new THREE.Vector3(gx, Y(grip[1]), gz);
      const [cx, cz] = W(cart.x, cart.z), above = new THREE.Vector3(cx, Y(CART.top + 0.35), cz), pile = new THREE.Vector3(cx, Y(stackY(cart.items.length) + 0.05), cz);
      const start = (thr.pick.hand === "left" ? handle(0) : handle(1)).at;
      let at: THREE.Vector3;
      if (t < PICK.reach) at = v.a.lerpVectors(start, gw, ease(t / PICK.reach));
      else if (t < PICK.reach + PICK.carry) at = v.a.lerpVectors(gw, above, ease((t - PICK.reach) / PICK.carry));
      else if (t < PICK.reach + PICK.carry + PICK.lay) at = v.a.lerpVectors(above, pile, ease((t - PICK.reach - PICK.carry) / PICK.lay));
      else at = v.a.lerpVectors(pile, start, ease((t - PICK.reach - PICK.carry - PICK.lay) / PICK.back));
      const r: WorldReach = { at: at.clone(), blend: 1, pole: "low" };
      if (thr.pick.hand === "left") left = r; else right = r;
      if (t >= PICK.reach + PICK.carry + PICK.lay && !thr.pick.laid) { cart.items.push(n); thr.pick.laid = true; }
      if (t >= PICK_T) thr.pick = null;
      drawFit(now, null);
    } else {
      // ---- pushing: forward/back like walking, steering only while it rolls ----
      const k = state.keys, stick = state.uiLock ? null : stickDrive(state.stick);
      const fwd = k.has("KeyW") || k.has("ArrowUp"), back = k.has("KeyS") || k.has("ArrowDown"), lft = k.has("KeyA") || k.has("ArrowLeft"), rgt = k.has("KeyD") || k.has("ArrowRight");
      const throttle = fwd || back ? Number(fwd) - Number(back) : stick ? (stick.reverse ? -stick.throttle : stick.throttle) : 0;
      const steer = lft || rgt ? Number(rgt) - Number(lft) : stick ? -stick.steer : 0;
      const next = stepCart(cart, state.uiLock ? 0 : throttle, steer, dt);
      if (cartClear(next, layout.solids, layout.bounds, state)) Object.assign(cart, next); else cart.v = 0;
      [body[0], body[1]] = pusherAt(cart); body[2] = cart.yaw;
      walk = cart.v;
      // ---- E: a piece within reach, a fitting room, the checkout ----
      const [bx, bz] = body, fx = Math.sin(cart.yaw), fz = Math.cos(cart.yaw);
      let pick: { i: number; d: number } | null = null;
      T.slots.forEach((s, i) => {
        const g = gripOf(s), dx = g[0] - bx, dz = g[2] - bz, d = Math.hypot(dx, dz), ahead = (dx * fx + dz * fz) / (d || 1);
        if (d < 1.15 && ahead > -0.35 && (!pick || d < pick.d)) pick = { i, d };
      });
      // (The cart goes first: a fitting room is near when the cart's front is at its curtain or you are; the till
      // when you or the cart stand by the counter.)
      const frx = cart.x + fx * CART.len / 2, frz = cart.z + fz * CART.len / 2;
      const room = T.rooms.find((r) => (Math.hypot(frx - r.x, frz - (r.curtainZ + 0.3)) < 0.9 || Math.hypot(bx - r.x, bz - (r.curtainZ + 0.7)) < 1.0) && !state.thrPeers.some((q) => q.fit === r.i));
      const atTill = Math.min(Math.hypot(bx - T.service.x, bz - T.service.z), Math.hypot(cart.x - T.service.x, cart.z - T.service.z)) < 1.2 && cart.items.length > 0;
      if (atTill) {
        const [x, z] = W(T.counter.x, T.counter.z);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.4), z, label: "E" });
        if (state.interactQueued) { state.interactQueued = false; thr.checkout = true; }
      } else if (room) {
        const [x, z] = W(room.x, room.curtainZ);
        Object.assign(prompt.current, { visible: true, x, y: Y(1.6), z, label: "E" });
        if (state.interactQueued) { state.interactQueued = false; thr.fit = { room: room.i, phase: "in", t0: now, saved: [...state.life.wearing], from: [bx, bz, cart.yaw] }; }
      } else if (pick) {
        const s = T.slots[(pick as { i: number }).i]!, g = gripOf(s), [x, z] = W(g[0], g[2]), pc = pieceByN(s.n)!;
        Object.assign(prompt.current, { visible: true, x, y: Y(g[1] + 0.3), z, label: `E  ${SIGN_NAME}${pc.name}` });
        if (state.interactQueued) {
          state.interactQueued = false;
          if (!cartFits(cart.items, s.n)) toast(state, "Your cart is full", "warn", "Eight pieces a cart (four pairs of socks count as one).");
          else {
            const rx = Math.cos(cart.yaw), rz = -Math.sin(cart.yaw), side = (g[0] - bx) * rx + (g[2] - bz) * rz;
            thr.pick = { n: s.n, slot: (pick as { i: number }).i, hand: side >= 0 ? "left" : "right", t0: now };
          }
        }
      }
      drawFit(now, null);
    }
    const [wx, wz] = W(body[0], body[1]);
    state.foodScript = { x: wx, z: wz, yaw: worldYaw(f, body[2]), walk, sit: 0, shuffle: 0, lean: thr.fit ? 0 : 0.12, left, right }; own.current = true;
  }, -0.648);

  /** Where a hand takes a piece: a hanging one by its front copy's hanger hook; the rest where they sit. */
  function gripOf(s: Slot): [number, number, number] {
    if (s.kind !== "hang") return [s.x, s.y + 0.08, s.z];
    const k = (COPIES - 1) / 2;
    return [s.x + Math.sin(s.yaw) * k * COPY_GAP, s.y - 0.04, s.z + Math.cos(s.yaw) * k * COPY_GAP];
  }
  /** The fitting rooms' curtains: drawn back while someone goes in or out, shut while they're inside. */
  function drawFit(now: number, fit: GameState["thr"]["fit"]) {
    if (!T) return;
    T.rooms.forEach((r, i) => {
      let open = 1;
      if (fit && fit.room === i) { const t = now - fit.t0; open = fit.phase === "inside" ? 0 : t < FIT.open ? ease(t / FIT.open) : t < FIT.open + FIT.walk ? 1 : 1 - ease((t - FIT.open - FIT.walk) / FIT.close); }
      else if (state.thrPeers.some((q) => q.fit === i)) open = 0;
      curtainK.current[i] = open;
    });
    if (fit && (fit.phase === "inside") !== (fitRoom === fit.room)) setFitRoom(fit.phase === "inside" ? fit.room : null);
    if (!fit && fitRoom !== null) setFitRoom(null);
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
      const t = pick ? now - pick.t0 : 0, carrying = !!pick && t > PICK.reach && t < PICK.reach + PICK.carry + PICK.lay;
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
    // Curtains.
    curtains.current.forEach((c, i) => { if (!c) return; const k = curtainK.current[i] ?? 0; c.children.forEach((s, j, a) => { const u = j / (a.length - 1); s.position.x = -0.66 + u * 1.32 * (1 - 0.82 * k); s.rotation.y = (j % 2 ? 0.35 : -0.35) * (0.3 + k); }); });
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
      {fitRoom !== null && <FitMirror x={T.rooms[fitRoom]!.x} z={T.rooms[fitRoom]!.mirrorZ} />}
    </group>}
    <group ref={cartG} visible={false}><primitive object={models.cart} /><group ref={inCart} /></group>
    <group ref={inHand} visible={false} />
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

/** The walk from behind the cart into a fitting room: a step out to the cart's side nearer the room, along it to
 * just in front of the curtain, in to the mirror. */
function fitPath(c: { x: number; z: number; yaw: number }, r: { x: number; curtainZ: number; stand: [number, number] }): [number, number][] {
  const [px, pz] = pusherAt(c), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw), side = (r.x - c.x) * rx >= 0 ? 1 : -1, o = cartBox.hx + 0.38;
  return [[px, pz], [px + rx * side * o, pz + rz * side * o], [c.x + rx * side * o, c.z + rz * side * o], [r.x, r.curtainZ + 0.35], [r.stand[0], r.stand[1]]];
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
 * other people. */
function cartClear(c: { x: number; z: number; yaw: number }, solids: readonly { x: number; z: number; hx: number; hz: number }[], b: { minX: number; maxX: number; minZ: number; maxZ: number }, state: GameState) {
  const cs = Math.cos(c.yaw), sn = Math.sin(c.yaw);
  // The cart's four corners and the pusher's spot.
  const pts: [number, number, number][] = [];
  for (const a of [-1, 1]) for (const d of [-1, 1]) pts.push([c.x + a * cartBox.hx * cs + d * cartBox.hz * sn, c.z - a * cartBox.hx * sn + d * cartBox.hz * cs, 0.02]);
  pts.push([c.x + sn * cartBox.hz * 0, c.z, 0.02]);
  const [px, pz] = pusherAt(c); pts.push([px, pz, 0.28]);
  for (const [x, z, r] of pts) {
    if (x < b.minX + r || x > b.maxX - r || z < b.minZ + r || z > b.maxZ - r) return false;
    for (const s of solids) if (Math.abs(x - s.x) < s.hx + r && Math.abs(z - s.z) < s.hz + r) return false;
  }
  void state;
  return true;
}
export const THREADS_CLOTHES = CLOTHES;
