// Bell Mall floor 2's shopping carts: a line of three by the front windows (mallShop.ts carts). E at one's handle
// with both hands free takes hold of it; it's pushed like Threads' carts (threads.ts steerCart: the back wheels fixed,
// the front casters swivelling, so it turns about its back axle — on the spot, or while going forward or back); E on
// a thing on show lays it in the cart; Q lets go. A cart never goes into the elevator or onto the stairs
// (cartKeepOut). Paid things stay in the cart (bags, suitcases, or small things when the pockets are full) and are
// taken out with E at its handle. Going downstairs, what's not paid for goes back on show.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { cameraRelativeVelocity, type SolidBox } from "./config";
import { CART, cartBox, casterAngle, handleEnds, nudgeCart, pusherAt, slideCart, steerCart } from "./threads";
import { cartCasters, cartModel } from "./threadsModels";
import { cartClear } from "./Threads";
import { cartKeepOut, type MallUpper } from "./mall";
import { isSuitcase, isWearableBag, mallItem, type MallKind } from "./mallShop";
import { MallModel } from "./MallModels";
import { holding } from "./handsHeld";
import { takeCase } from "./bagRuntime";
import { CASE_GRAB } from "./BagWorld";
import { addItem, type ItemKind } from "./inventory";
import { toLocal, toWorld, worldYaw } from "./restaurantRoom";
import { facesAt } from "./Apartments";
import { aimBox, rayBox, type AimBox } from "./aim";
import { toast, type GameState, type WorldReach } from "./state";

const PACE = 1.25 * 1.75;
const ease = (k: number) => { const u = Math.max(0, Math.min(1, k)); return u * u * (3 - 2 * u); };
/** Laying a thing in the cart: the right hand off the handle to it, over the cart, down into it, back. */
const PUT = { reach: 0.55, carry: 0.5, lay: 0.35, back: 0.4 };
const PUT_T = PUT.reach + PUT.carry + PUT.lay + PUT.back;
/** How many places a cart has, and how many each thing takes. */
export const CART_PLACES = 8;
const places = (k: MallKind) => (k === "caseB" ? 4 : k === "caseS" ? 3 : k === "backpack" || k === "purseB" ? 2 : 1);
export const cartRoomFor = (items: readonly { id: string }[], id: string) => items.reduce((a, t) => a + places(mallItem(t.id)!.kind), 0) + places(mallItem(id)!.kind) <= CART_PLACES;

export type MallCart = GameState["mallCarts"][string][number];
export function cartsOf(state: GameState, up: MallUpper): MallCart[] {
  return (state.mallCarts[up.key] ??= up.shop.carts.map((c) => ({ ...c, v: 0, w: 0, items: [] })));
}
/** The cart being pushed (or taken hold of) on this floor, if any. */
export function pushedCart(state: GameState, up: MallUpper | null) {
  const mp = state.mallPush;
  return mp && up && mp.key === up.key ? cartsOf(state, up)[mp.i] ?? null : null;
}

/** A paid thing out of a cart (or a hand, after paying): small things into the inventory, a suitcase rolling by the
 * left hand, a bag in the right hand (else the left). Returns whether it found a place. */
export function takePaid(state: GameState, id: string): boolean {
  const it = mallItem(id)!;
  if (isSuitcase(it.kind)) {
    if (state.life.suitcase || holding(state, "left") !== null) return false;
    takeCase(state, id, []); state.caseT0 = state.simulationTime - CASE_GRAB; return true;
  }
  if (isWearableBag(it.kind)) {
    if (!state.life.carried && holding(state, "right") === null) { state.life.carried = { id, items: [] }; return true; }
    if (holding(state, "left") === null) { state.storeHands.left = { kind: `mall:${id}` as never, paid: true }; return true; }
    return false;
  }
  return addItem(state.life.inventory, `mall:${id}` as ItemKind) >= 0;
}

/**
 * Each frame on floor 2 (before the things' and the counter's E): the carts. Returns true when it used this frame's
 * E (or the body is the cart's).
 */
let owned = false, scripted = false;
export function stepMallCarts(state: GameState, up: MallUpper, onFloor: boolean, pr: { visible: boolean; x: number; y: number; z: number; box?: AimBox | null }, dt: number): boolean {
  scripted = false;
  const r = stepCarts(state, up, onFloor, pr, dt);
  // (The body was the cart's last frame and isn't any more: let it go.)
  if (owned && !scripted) { state.foodScript = null; owned = false; }
  return r;
}
function stepCarts(state: GameState, up: MallUpper, onFloor: boolean, pr: { visible: boolean; x: number; y: number; z: number; box?: AimBox | null }, dt: number): boolean {
  const carts = cartsOf(state, up), f = up.frame, y0 = up.y, now = state.simulationTime;
  const keepOut = cartKeepOut(up.core);
  const mp = state.mallPush && state.mallPush.key === up.key ? state.mallPush : null;
  const W = (x: number, z: number) => toWorld(f, x, z);
  const wbox = (c: MallCart): SolidBox => { const [x, z] = W(c.x, c.z); return { x, z, hx: cartBox.hx, hz: cartBox.hz, yaw: worldYaw(f, c.yaw) }; };
  state.mallBoxes = onFloor ? carts.filter((_, i) => !mp || i !== mp.i).map(wbox) : [];
  if (!onFloor) {
    // Gone from floor 2: let go of the cart; what wasn't paid for goes back on show.
    if (state.mallPush?.key === up.key) state.mallPush = null;
    for (const c of carts) { c.items = c.items.filter((t) => t.paid); c.v = 0; c.w = 0; }
    return false;
  }
  if (state.accident || state.health <= 0) { state.mallPush = null; return false; }
  if (state.uiLock) {
    // (A panel open while pushing — the checkout: standing still behind the cart, hands on it.)
    if (mp?.phase === "push") { const c = carts[mp.i]!, [px, pz] = pusherAt(c); c.v = 0; c.w = 0; const e = handleEnds(c), H = (k: 0 | 1): WorldReach => { const [x, z] = W(e[k][0], e[k][1]); return { at: new THREE.Vector3(x, y0 + CART.handleY, z), blend: 1, pole: "low" }; }; const [wx, wz] = W(px, pz); state.foodScript = { x: wx, z: wz, yaw: worldYaw(f, c.yaw), walk: 0, sit: 0, shuffle: 0, lean: 0.12, left: H(0), right: H(1) }; owned = true; scripted = true; }
    return !!mp;
  }
  const [lx, lz] = toLocal(f, state.pos.x, state.pos.z), yaw = state.rotY - f.rot;
  const others = (i: number) => carts.filter((_, j) => j !== i).map(wbox);
  const ok = (i: number) => (c: { x: number; z: number; yaw: number }) => cartClear(c, [...up.solids, ...keepOut], up.bounds, others(i), f);
  const handle = (c: MallCart, k: 0 | 1, blend = 1): WorldReach => { const e = handleEnds(c)[k], [x, z] = W(e[0], e[1]); return { at: new THREE.Vector3(x, y0 + CART.handleY, z), blend, pole: "low" }; };
  const script = (x: number, z: number, yw: number, walk: number, left: WorldReach | null, right: WorldReach | null, lean = 0.12) => {
    const [wx, wz] = W(x, z);
    state.foodScript = { x: wx, z: wz, yaw: worldYaw(f, yw), walk, sit: 0, shuffle: 0, lean, left, right };
    owned = true; scripted = true;
  };

  if (mp) {
    const c = carts[mp.i]!, t = now - mp.t0;
    if (mp.phase === "take") {
      // Walk to the handle, turning to the cart, then both hands onto it.
      const [px, pz] = pusherAt(c), d = Math.hypot(px - mp.from[0], pz - mp.from[1]), walkT = Math.max(0.25, d / 1.2), turnT = 0.3, grab = 0.4;
      const k = ease(t / walkT), turn = Math.atan2(Math.sin(c.yaw - mp.from[2]), Math.cos(c.yaw - mp.from[2]));
      const yw = mp.from[2] + turn * ease((t - walkT * 0.5) / (walkT * 0.5 + turnT));
      const g = ease((t - walkT - turnT) / grab);
      script(mp.from[0] + (px - mp.from[0]) * k, mp.from[1] + (pz - mp.from[1]) * k, yw, t < walkT ? d / walkT : 0, handle(c, 0, g), handle(c, 1, g));
      if (t >= walkT + turnT + grab) { mp.phase = "push"; mp.t0 = now; }
      return true;
    }
    if (mp.phase === "put") {
      // The right hand leaves the handle for the thing, carries it over the cart and lays it in.
      const slot = up.shop.slots[mp.slot]!, [px, pz] = pusherAt(c);
      const [gx, gz] = W(slot.x, slot.z), grip = new THREE.Vector3(gx, y0 + slot.y + 0.1, gz);
      const [cx, cz] = W(c.x, c.z), above = new THREE.Vector3(cx, y0 + CART.top + 0.3, cz), into = new THREE.Vector3(cx, y0 + CART.floor + 0.12, cz);
      const start = handle(c, 1).at;
      let at: THREE.Vector3;
      if (t < PUT.reach) at = start.clone().lerp(grip, ease(t / PUT.reach));
      else if (t < PUT.reach + PUT.carry) at = grip.clone().lerp(above, ease((t - PUT.reach) / PUT.carry));
      else if (t < PUT.reach + PUT.carry + PUT.lay) at = above.clone().lerp(into, ease((t - PUT.reach - PUT.carry) / PUT.lay));
      else at = into.clone().lerp(start, ease((t - PUT.reach - PUT.carry - PUT.lay) / PUT.back));
      const holdingIt = t >= PUT.reach && t < PUT.reach + PUT.carry + PUT.lay;
      if (holdingIt) { const [hx, hz] = toLocal(f, at.x, at.z); mp.hand = [hx, at.y - y0 - 0.1, hz]; } else mp.hand = null;
      if (t >= PUT.reach + PUT.carry + PUT.lay && !c.items.some((x) => x.id === slot.id)) c.items.push({ id: slot.id, paid: false });
      script(px, pz, c.yaw, 0, handle(c, 0), { at, blend: 1, pole: "low" }, 0.2);
      if (t >= PUT_T) { mp.phase = "push"; mp.hand = null; }
      return true;
    }
    // ---- pushing: the way the stick or keys point (from the camera) ----
    const k = state.keys, stick = state.stick, push = stick ? Math.min(1, Math.hypot(stick.x, stick.y)) : 0;
    const fwd = k.has("KeyW") || k.has("ArrowUp"), back = k.has("KeyS") || k.has("ArrowDown"), lft = k.has("KeyA") || k.has("ArrowLeft"), rgt = k.has("KeyD") || k.has("ArrowRight");
    const keyed = fwd || back || lft || rgt, useStick = !keyed && push > 0.12;
    const dir = keyed ? Number(fwd) - Number(back) : useStick ? stick!.y : 0, side = keyed ? Number(rgt) - Number(lft) : useStick ? stick!.x : 0;
    let want: { yaw: number; speed: number } | null = null;
    if (dir || side) { const [vx, vz] = cameraRelativeVelocity(state.camYaw, dir, side, 1); want = { yaw: Math.atan2(vx, vz) - f.rot, speed: keyed ? PACE : PACE * Math.min(1, 0.3 + push * 0.8) }; }
    const clear = ok(mp.i), next = steerCart(c, want, dt);
    let moved = slideCart(c, next, clear);
    if (want && !clear(next) && Math.hypot(moved.x - c.x, moved.z - c.z) < 0.3 * want.speed * dt) moved = nudgeCart(moved, want, dt, clear) ?? moved;
    Object.assign(c, moved);
    const [px, pz] = pusherAt(c);
    script(px, pz, c.yaw, c.v, handle(c, 0), handle(c, 1));
    // E: a thing on show within reach of the pusher, facing it (first person: the dot on it) → into the cart.
    if (state.interactQueued) {
      let best: { i: number; d: number } | null = null;
      const fy = c.yaw;
      up.shop.slots.forEach((s, i) => {
        if (c.items.some((x) => x.id === s.id) || carts.some((o) => o.items.some((x) => x.id === s.id))) return;
        const d = Math.hypot(s.x - px, s.z - pz);
        if (d > 2.0) return;
        const it = mallItem(s.id)!, big = isSuitcase(it.kind), [wx, wz] = W(s.x, s.z);
        const box = aimBox(wx, y0 + s.y - (it.kind === "clock" ? 0.18 : 0), wz, big ? 0.5 : 0.3, big ? 0.75 : 0.36, big ? 0.35 : 0.3, f.rot + s.yaw);
        const seen = state.firstPerson ? rayBox(box) !== null : facesAt(fy, px, pz, s.x, s.z, 1.2);
        if (seen && (!best || d < best.d)) best = { i, d };
      });
      if (best) {
        state.interactQueued = false;
        const s = up.shop.slots[(best as { i: number }).i]!;
        if (!cartRoomFor(c.items, s.id)) toast(state, "The cart is full", "warn");
        else { mp.phase = "put"; mp.t0 = now; mp.slot = (best as { i: number }).i; }
      }
    }
    return false;
  }

  // ---- not pushing: E at a cart's handle (facing it) takes hold of it, or takes out a paid thing ----
  let near = -1, nd = 1.3;
  carts.forEach((c, i) => {
    const [px, pz] = pusherAt(c), d = Math.hypot(px - lx, pz - lz);
    const e = handleEnds(c), [hx, hz] = W((e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2);
    const box = aimBox(hx, y0 + CART.handleY - 0.1, hz, CART.wide, 0.25, 0.3, worldYaw(f, c.yaw));
    const seen = state.firstPerson ? rayBox(box) !== null : facesAt(yaw, lx, lz, c.x, c.z, 0.9);
    if (d < nd && seen) { nd = d; near = i; }
  });
  if (near < 0) return false;
  const c = carts[near]!, paid = c.items.find((x) => x.paid);
  const [ux, uz] = pusherAt(c), [hx, hz] = W(ux + Math.sin(c.yaw) * 0.42, uz + Math.cos(c.yaw) * 0.42);
  Object.assign(pr, { visible: true, x: hx, y: y0 + CART.handleY + 0.2, z: hz, box: null });
  if (!state.interactQueued) return true;
  state.interactQueued = false;
  if (paid) { if (takePaid(state, paid.id)) c.items.splice(c.items.indexOf(paid), 1); else toast(state, "Your hands are full", "warn"); return true; }
  if (holding(state, "left") !== null || holding(state, "right") !== null) { toast(state, "Your hands are full", "warn"); return true; }
  state.mallPush = { key: up.key, i: near, t0: now, phase: "take", from: [lx, lz, yaw], slot: -1, hand: null };
  c.v = 0; c.w = 0;
  return true;
}

/** Things not paid for yet in the cart being pushed (with where each is in it). */
export function mallCartUnpaid(state: GameState): { i: number; id: string }[] {
  const mp = state.mallPush, c = mp ? state.mallCarts[mp.key]?.[mp.i] : null;
  return c ? c.items.flatMap((t, i) => (t.paid ? [] : [{ i, id: t.id }])) : [];
}
export function pushedCartItems(state: GameState) { const mp = state.mallPush; return mp ? state.mallCarts[mp.key]?.[mp.i]?.items ?? null : null; }

/** Q while pushing: let go (the cart stands where it is). */
export function letGoMallCart(state: GameState) {
  if (state.mallPush?.phase !== "push") return false;
  state.mallPush = null;
  return true;
}

/** The carts as drawn (in floor 2's room frame, inside MallShopView), with what's in them and the thing in hand. */
export function MallCartsView({ up, state }: { up: MallUpper; state: GameState }) {
  const models = useMemo(() => up.shop.carts.map(() => cartModel()), [up]);
  const groups = useRef<(THREE.Group | null)[]>([]), hand = useRef<THREE.Group>(null);
  const ids = useMemo(() => [...new Set(up.shop.slots.map((s) => s.id))], [up]);
  const inCart = useRef(new Map<string, THREE.Group | null>());
  useFrame(() => {
    const carts = cartsOf(state, up), mp = state.mallPush?.key === up.key ? state.mallPush : null;
    carts.forEach((c, i) => {
      const g = groups.current[i];
      if (g) { g.position.set(c.x, 0, c.z); g.rotation.y = c.yaw; cartCasters(models[i]!, mp && mp.i === i ? casterAngle(c) : 0); }
    });
    // Each thing in a cart: lying in its basket, one after another from the back.
    for (const id of ids) {
      const o = inCart.current.get(id);
      if (!o) continue;
      const ci = carts.findIndex((c) => c.items.some((x) => x.id === id));
      if (ci < 0) { o.visible = false; continue; }
      const c = carts[ci]!, j = c.items.findIndex((x) => x.id === id), it = mallItem(id)!;
      o.visible = true;
      const big = isSuitcase(it.kind);
      const [x, z] = [c.x + Math.sin(c.yaw) * (-0.3 + (j % 3) * 0.3) + Math.cos(c.yaw) * (((j / 3) | 0) - 0.5) * 0.25, c.z + Math.cos(c.yaw) * (-0.3 + (j % 3) * 0.3) - Math.sin(c.yaw) * (((j / 3) | 0) - 0.5) * 0.25];
      o.position.set(x, CART.floor + 0.01 + (big ? 0 : 0.02 * ((j / 3) | 0)), z);
      o.rotation.set(big ? -Math.PI / 2 : 0, c.yaw, 0, "YXZ");
      o.scale.setScalar(big ? 0.7 : 1);
    }
    const h = hand.current;
    if (h) {
      const slot = mp?.phase === "put" && mp.hand ? up.shop.slots[mp.slot] : null;
      h.visible = !!slot;
      if (slot && mp?.hand) h.position.set(...mp.hand);
    }
  });
  return <group>
    {models.map((m, i) => <group key={`c${i}`} ref={(g) => { groups.current[i] = g; }}><primitive object={m} /></group>)}
    {ids.map((id) => <group key={id} ref={(g) => { inCart.current.set(id, g); }} visible={false}><MallModel id={id} /></group>)}
    <group ref={hand} visible={false}><HandThing state={state} up={up} /></group>
  </group>;
}
/** The thing being carried over to the cart. */
function HandThing({ state, up }: { state: GameState; up: MallUpper }) {
  const ids = useMemo(() => [...new Set(up.shop.slots.map((s) => s.id))], [up]);
  const refs = useRef(new Map<string, THREE.Group | null>());
  useFrame(() => {
    const mp = state.mallPush, id = mp?.phase === "put" ? up.shop.slots[mp.slot]?.id : null;
    for (const [k, g] of refs.current) if (g) g.visible = k === id;
  });
  return <>{ids.map((id) => <group key={id} ref={(g) => { refs.current.set(id, g); }} visible={false}><MallModel id={id} /></group>)}</>;
}
