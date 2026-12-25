import { WATER_Y } from "./terrain";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { touchMode } from "./touchMode";
import { useRapier } from "@react-three/rapier";
import * as THREE from "three";
import type { GameState } from "./state";
import { groundAt, lookCaptured, uiCaptured } from "./state";
import { floorHeight, recenterOrbit, cameraRecenterReady, SIDEWALK_H } from "./config";
import { CEILING, toLocal } from "./restaurantRoom";

/** Closest third-person distance (closer than that is first person), and furthest. */
const MIN_DISTANCE = 1.15, MAX_DISTANCE = 9;
/** First person: how far down the view can look (from the chest down). */
const FP_DOWN = 1.4;
import { bindMouseLook } from "./mouseLook";
import { seatedCar } from "./vehicles/Car";
/** How much further back the camera sits behind a car than behind a person (m). */
const CAR_BACK = 3.4;

export function CameraRig({ state }: { state: GameState }) {
  const { camera, gl } = useThree();
  const { world, rapier } = useRapier();
  const distance = useRef(6);
  const smoothLook = useRef({ yaw: state.camYaw, pitch: state.camPitch });
  const camY = useRef<{ y: number | null; v: number; tv: number; last: number | null }>({ y: null, v: 0, tv: 0, last: null });
  const forwardSince = useRef<number | null>(null);
  /** Going through a restaurant door: which side of its wall the camera has come through to (it stays there). */
  const doorSide = useRef<{ key: string; side: "in" | "out" } | null>(null);
  const vectors = useMemo(() => ({ target: new THREE.Vector3(), direction: new THREE.Vector3(), up: new THREE.Vector3(), sphere: new rapier.Ball(0.22) }), [rapier]);
  useEffect(() => {
    const element = gl.domElement;
    /** Fingers on the view, for pinching to zoom (two at once), and the pinch's spread when it last zoomed. */
    const touches = new Map<number, { x: number; y: number }>();
    let pinch: { spread: number; out: number } | null = null;
    const unbind = bindMouseLook(element, (x, y) => {
      // In a fitting room a finger or the mouse turns the body round in front of the mirror (the view stays).
      const fit = state.thr.fit;
      if (!pinch && fit?.phase === "inside") { fit.spin -= x * 0.008; return; }
      // At the salon's desk a drag turns the character round to see the haircut from every side.
      if (!pinch && state.shop === "salon") { state.rotY += x * 0.008; return; }
      if (pinch || lookCaptured(state)) return;
      state.lastMouseLookAt = performance.now();
      state.camYaw -= x * 0.006;
      state.camOrbit = state.camYaw - state.rotY - Math.PI;
      state.camPitch += y * 0.006;
      // First person: looking down only as far as the chest down, and up to the sky.
      if (state.firstPerson) state.camPitch = Math.max(-1.25, Math.min(FP_DOWN, state.camPitch));
    }, () => state.firstPerson && !uiCaptured(state), (count) => {
      // Fingers turning the view: while any is down the camera doesn't swing behind; it may two seconds after.
      if (count === 0 && state.touchLook.fingers > 0) state.touchLook.releasedAt = performance.now();
      state.touchLook.fingers = count;
    });
    /**
     * Zooming by `factor` (> 1 further out): right in, it becomes first person, looking out from just in front of
     * the face; out of first person when `leave` (a clear move outward). `lock`: ask for pointer lock going in.
     */
    const zoom = (factor: number, leave: boolean, lock: boolean) => {
      if (state.firstPerson) {
        if (leave) { state.firstPerson = false; state.camDistance = 1.6; if (element.ownerDocument.pointerLockElement === element) element.ownerDocument.exitPointerLock(); }
        return;
      }
      state.camDistance = Math.min(MAX_DISTANCE, state.camDistance * factor);
      if (state.camDistance < MIN_DISTANCE) {
        state.firstPerson = true; state.camDistance = MIN_DISTANCE; state.camPitch = Math.max(-1.25, Math.min(FP_DOWN, -0.05));
        // Lock the pointer so turning never runs out at the edge of the screen (browsers may insist on a click first).
        if (lock && !touchMode()) { try { void Promise.resolve(element.requestPointerLock()).catch(() => {}); } catch { /* a click will lock it */ } }
      }
    };
    // The wheel (or two fingers on a touchpad) brings the camera closer (up) or further (down).
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      zoom(Math.exp(delta * 0.0016), delta > 4, true);
    };
    // Two fingers on a touchscreen: spreading them zooms in, pinching them together zooms out.
    const spreadOf = () => { const [a, b] = [...touches.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
    const touchDown = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) pinch = { spread: spreadOf(), out: 1 };
    };
    const touchMove = (e: PointerEvent) => {
      const t = touches.get(e.pointerId);
      if (!t) return;
      t.x = e.clientX; t.y = e.clientY;
      if (!pinch || touches.size !== 2) return;
      const spread = spreadOf();
      if (spread < 10 || pinch.spread < 10) { pinch.spread = spread; return; }
      const factor = pinch.spread / spread;
      // In first person, a clear pinch together (not a wobble) steps back out.
      pinch.out *= factor;
      zoom(factor, pinch.out > 1.2, false);
      pinch.spread = spread;
      if (pinch.out > 1.2 || pinch.out < 0.8) pinch.out = 1;
    };
    const touchUp = (e: PointerEvent) => {
      if (!touches.delete(e.pointerId)) return;
      if (touches.size < 2) pinch = null;
    };
    element.addEventListener("pointerdown", touchDown);
    element.ownerDocument.addEventListener("pointermove", touchMove);
    element.ownerDocument.addEventListener("pointerup", touchUp);
    element.ownerDocument.addEventListener("pointercancel", touchUp);
    element.addEventListener("wheel", wheel, { passive: false });
    const context = (e: Event) => e.preventDefault();
    element.addEventListener("contextmenu", context);
    return () => {
      unbind();
      element.removeEventListener("contextmenu", context);
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("pointerdown", touchDown);
      element.ownerDocument.removeEventListener("pointermove", touchMove);
      element.ownerDocument.removeEventListener("pointerup", touchUp);
      element.ownerDocument.removeEventListener("pointercancel", touchUp);
    };
  }, [gl, state]);
  /**
   * First person: the camera just in front of the face, following the head as it moves (walking, sitting, riding,
   * going through doors), looking where the mouse points. On foot the body turns with the view; otherwise the
   * view can turn about as far as a head can.
   */
  const fpVec = useMemo(() => ({ head: new THREE.Vector3(), look: new THREE.Vector3() }), []);
  /** Where the held view looks (eased toward it). */
  const lockLook = useRef(new THREE.Vector3());
  /** Let go of a held view: eased from where it was back to following (seconds since, and that view). */
  const unlock = useRef<{ t: number; pos: THREE.Vector3; look: THREE.Vector3 } | null>(null), wasLocked = useRef(false);
  /** Dead outdoors (off a roof onto the street, say): which way the camera looks at the body from. */
  const deathView = useRef<number | null>(null);
  const hidHead = useRef<THREE.Object3D | null>(null);
  /** The nose-up angle of the car or bike you're in (eased), so the view tips with it up and down hills. */
  const vehPitch = useRef(0);
  const firstPerson = (dt: number) => {
    const head = state.avatar.body[3];
    if (!head) return false;
    const onFoot = !state.script && !state.ladder && !state.bench && !state.scooter.riding && !state.scooter.action && state.inAuto === null && !state.accident && state.health > 0;
    const forward = state.rotY;
    let lookYaw = state.camYaw + Math.PI;
    const onBike = state.scooter.riding || state.scooter.action === "mount" || !!seatedCar(state);
    if (onFoot) state.rotY = forward + Math.atan2(Math.sin(lookYaw - forward), Math.cos(lookYaw - forward)) * (1 - Math.exp(-14 * dt));
    else if (onBike) {
      // Riding: the view turns with the bike, facing the way it goes. A look aside (mouse, or a finger on the
      // screen) is kept while looking, then eases back to the front.
      const now = performance.now(), tl = state.touchLook;
      const looking = now - state.lastMouseLookAt < 2000 || tl.fingers > 0 || now - tl.releasedAt < 2000;
      let off = Math.atan2(Math.sin(state.camOrbit), Math.cos(state.camOrbit));
      if (!looking) off *= Math.exp(-3 * dt);
      off = Math.max(-1.55, Math.min(1.55, off));
      state.camYaw = forward + Math.PI + off; lookYaw = state.camYaw + Math.PI;
    } else {
      const off = Math.atan2(Math.sin(lookYaw - forward), Math.cos(lookYaw - forward)), max = 1.55;
      if (Math.abs(off) > max) { lookYaw = forward + Math.sign(off) * max; state.camYaw = lookYaw - Math.PI; }
    }
    state.camOrbit = state.camYaw - state.rotY - Math.PI;
    state.camPitch = Math.max(-1.25, Math.min(FP_DOWN, state.camPitch));
    const pitch = state.camPitch - (onBike ? vehPitch.current : 0);
    head.updateWorldMatrix(true, false);
    head.getWorldPosition(fpVec.head);
    // Just in front of the eyes, whichever way the head faces. (Seated in a car, right at the eyes — the head itself
    // hidden from this view — so the roof's edge, the middle mirror and both side mirrors are where a driver sees them.)
    const body = state.rotY, inCar = !!seatedCar(state), ahead = inCar ? 0.07 : 0.2;
    if (inCar) { head.visible = false; hidHead.current = head; }
    camera.position.set(fpVec.head.x + Math.sin(body) * ahead, fpVec.head.y + 0.03, fpVec.head.z + Math.cos(body) * ahead);
    fpVec.look.set(Math.sin(lookYaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(lookYaw) * Math.cos(pitch)).add(camera.position);
    camera.up.set(0, 1, 0); camera.lookAt(fpVec.look);
    return true;
  };
  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.05);
    {
      // Driving or riding up or down a slope: the view follows the vehicle's own tilt (nose up, the view looks up).
      const c = seatedCar(state), b = state.scooter, on = !!c || ((b.riding || b.action === "mount") && !b.fallen);
      const want = c ? c.susp.p : on ? b.pitch ?? 0 : 0;
      vehPitch.current += (want - vehPitch.current) * (1 - Math.exp(-6 * dt));
    }
    // A panel that needs the mouse is open: free the pointer (the view holds still until it closes).
    const captured = uiCaptured(state);
    if (captured && document.pointerLockElement === gl.domElement) document.exitPointerLock();
    gl.domElement.style.cursor = state.firstPerson && !captured ? "none" : "";
    // Field of view: wider on upright screens (third person up to 76° on a phone; first person 100°, seated 110°) and in first person — 90° (110° across on a wide screen, so a computer gains as much as an
    // upright phone); eased between the two.
    const cam = camera as THREE.PerspectiveCamera;
    if (cam.isPerspectiveCamera) {
      // (Seated in a car, first person: 120° across on a wide screen, so both side mirrors and the middle one are in
      // view; on an upright screen just a little wider than on foot, 102° up and down.)
      const inCarSeat = state.inAuto !== null && state.cars[state.inAuto]?.seat != null;
      const across = (h: number) => 2 * Math.atan(Math.tan((h * Math.PI) / 360) / cam.aspect) * 180 / Math.PI;
      const want = state.firstPerson ? (inCarSeat ? (cam.aspect <= 1 ? 110 : Math.max(70, Math.min(150, across(120)))) : cam.aspect <= 1 ? 100 : Math.max(60, Math.min(90, across(110)))) : 60 + 16 * Math.max(0, Math.min(1, (1 - cam.aspect) / 0.5));
      if (Math.abs(cam.fov - want) > 0.05) { cam.fov += (want - cam.fov) * (1 - Math.exp(-8 * dt)); if (Math.abs(cam.fov - want) < 0.1) cam.fov = want; cam.updateProjectionMatrix(); }
    }
    // Dead outdoors: the camera turns to the body where it lies (the ragdoll), from up and to one side where nothing
    // is in the way, so the fall's end shows with the "you died" sign.
    const pelvis = state.avatar.ragdoll[0];
    if (state.health > 0 || !pelvis?.visible || state.interior) deathView.current = null;
    else if (!state.camLock) {
      const at = pelvis.position;
      if (deathView.current === null) {
        // The clearest side: of eight, the one a ray from the body to the camera's spot gets furthest along.
        let best = 0, bestClear = -1;
        for (let i = 0; i < 8; i++) {
          const a = state.camYaw + (i * Math.PI) / 4, dir = { x: Math.sin(a) * 0.8, y: 0.6, z: Math.cos(a) * 0.8 };
          const hit = world.castRay(new rapier.Ray({ x: at.x, y: at.y + 0.4, z: at.z }, dir), 4.5, true, undefined, undefined, undefined, undefined, (c) => c.parent()?.userData !== "ragdoll");
          const clear = hit ? hit.timeOfImpact : 4.5;
          if (clear > bestClear + 0.05) { bestClear = clear; best = a; }
        }
        deathView.current = best;
      }
      const a = deathView.current, k = 1 - Math.exp(-3 * dt);
      camera.position.lerp(vectors.target.set(at.x + Math.sin(a) * 3.2, at.y + 2.8, at.z + Math.cos(a) * 3.2), k);
      lockLook.current.lerp(vectors.up.set(at.x, at.y + 0.9, at.z), k); // (Aimed a little above: the body shows below the sign.)
      camera.up.set(0, 1, 0); camera.lookAt(lockLook.current);
      return;
    }
    // Held on one view (the shower while showering): eased there, looking at it.
    if (state.camLock) {
      const L = state.camLock, k = L.snap ? 1 : 1 - Math.exp(-4 * dt);
      if (L.fov && cam.isPerspectiveCamera && Math.abs(cam.fov - L.fov) > 0.05) { cam.fov = L.fov; cam.updateProjectionMatrix(); }
      camera.position.lerp(vectors.target.set(L.pos[0], L.pos[1], L.pos[2]), k);
      lockLook.current.lerp(vectors.up.set(L.at[0], L.at[1], L.at[2]), k);
      camera.up.set(0, 1, 0); camera.lookAt(lockLook.current);
      wasLocked.current = true; unlock.current = null;
      return;
    }
    if (wasLocked.current) { wasLocked.current = false; unlock.current = state.camSnapBack ? null : { t: 0, pos: camera.position.clone(), look: lockLook.current.clone() }; }
    state.camSnapBack = false;
    lockLook.current.copy(camera.position).add(camera.getWorldDirection(vectors.direction));
    if (hidHead.current) { hidHead.current.visible = true; hidHead.current = null; }
    if (state.firstPerson && firstPerson(dt)) return;
    // (Driving or sitting in a car: the camera goes round behind it like on the bike, further back.)
    const car = seatedCar(state);
    const riding = state.scooter.riding || state.scooter.action === "mount" || !!car;
    const forward = state.movingForward || (riding && (car ? car.speed : state.scooter.speed) > 0 && (state.keys.has("KeyW") || state.keys.has("ArrowUp") || state.stick !== null));
    const now = performance.now();
    if (!forward || state.accident) forwardSince.current = null;
    else if (forwardSince.current === null) forwardSince.current = now;
    if (riding) state.camYaw = state.rotY + Math.PI + state.camOrbit;
    state.camOrbit = state.camYaw - state.rotY - Math.PI;
    // On a touchscreen, pushing the joystick's top half brings the camera round behind straight away, unless a
    // finger is turning the view (then two seconds after it lets go).
    const tl = state.touchLook;
    const recenter = state.stick
      ? forwardSince.current !== null && now - forwardSince.current > 150 && tl.fingers === 0 && now - tl.releasedAt > 2000
      : cameraRecenterReady(forwardSince.current, state.lastMouseLookAt, now);
    if (riding) {
      const looking = now - state.lastMouseLookAt < 2000 || tl.fingers > 0 || now - tl.releasedAt < 2000;
      if (!looking) {
        state.camOrbit = Math.atan2(Math.sin(state.camOrbit), Math.cos(state.camOrbit)) * Math.exp(-3 * dt);
        const wrappedPitch = Math.asin(Math.sin(state.camPitch));
        state.camPitch = wrappedPitch + (0.22 - wrappedPitch) * (1 - Math.exp(-3 * dt));
      }
    } else if (state.stick && recenter) {
      // The joystick: the camera eases round behind gently, as much as the push is forward, so a diagonal push
      // makes a smooth curve rather than the view spinning after the character.
      const st = state.stick, ahead = Math.max(0, st.y) / (Math.hypot(st.x, st.y) || 1);
      state.camOrbit = Math.atan2(Math.sin(state.camOrbit), Math.cos(state.camOrbit)) * Math.exp(-1.3 * ahead * ahead * dt);
    } else state.camOrbit = recenterOrbit(state.camOrbit, recenter, dt);
    if (recenter) {
      const wrappedPitch = Math.asin(Math.sin(state.camPitch));
      state.camPitch = wrappedPitch + (0.22 - wrappedPitch) * (1 - Math.exp(-3 * dt));
    }
    // Going through a restaurant door, the view eases round behind the character and follows close behind it.
    const inter = state.interior, passing = inter !== null && inter.phase !== "inside";
    if (passing) {
      // The short way round to behind the character.
      state.camOrbit = Math.atan2(Math.sin(state.camOrbit), Math.cos(state.camOrbit)) * Math.exp(-3 * dt);
      state.camPitch += (0.16 - state.camPitch) * (1 - Math.exp(-3 * dt));
    }
    state.camYaw = state.rotY + Math.PI + state.camOrbit;
    const { target, direction, up, sphere } = vectors;
    target.copy(state.pos); target.y += state.bench ? 1.65 : 1.3;
    if (car) { target.set(car.pos.x, car.susp.h + 1.0, car.pos.z); }
    // The height it follows is eased: a kerb, a rock, a wheel stop or a hillside's uneven ground lifts the character in
    // a frame, and the whole view used to jump with it. A critically damped spring follows the steady rise and fall at
    // once (an elevator, a ramp, a fall — its speed fed forward, smoothed) and only smooths out the sudden steps.
    {
      const cy = camY.current, ty = target.y;
      if (cy.y === null || car || dt <= 0 || Math.abs(ty - cy.y) > 1.5) { cy.y = ty; cy.v = 0; cy.tv = 0; }
      else {
        const raw = Math.max(-30, Math.min(30, (ty - (cy.last ?? ty)) / dt));
        cy.tv += (raw - cy.tv) * (1 - Math.exp(-5 * dt));
        const w = 10;
        cy.v += (w * w * (ty - cy.y) + 2 * w * (cy.tv - cy.v)) * dt;
        cy.y += cy.v * dt;
      }
      cy.last = ty; target.y = cy.y;
    }
    const blend = 1 - Math.exp(-18 * dt);
    smoothLook.current.yaw += Math.atan2(Math.sin(state.camYaw - smoothLook.current.yaw), Math.cos(state.camYaw - smoothLook.current.yaw)) * blend;
    smoothLook.current.pitch += (state.camPitch - smoothLook.current.pitch) * blend;
    const yaw = smoothLook.current.yaw, pitch = smoothLook.current.pitch - (riding ? vehPitch.current : 0);
    direction.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    // Sweep a sphere, not a ray: the camera's near plane also stays clear.
    const hit = world.castShape(target, { x: 0, y: 0, z: 0, w: 1 }, direction, sphere, 0, state.camDistance + (car ? CAR_BACK : 0), true,
      undefined, undefined, undefined, undefined,
      (collider) => !(collider.shape.type === rapier.ShapeType.Cuboid && collider.halfExtents().x <= 0.25 && collider.halfExtents().z <= 0.25 && collider.halfExtents().y >= 2) && !(state.bench && collider.shape.type === rapier.ShapeType.Cuboid && Math.abs(collider.halfExtents().x - 1.3) < 0.01 && Math.abs(collider.halfExtents().z - 0.4) < 0.01) && collider.parent()?.userData !== "ragdoll" && collider.parent()?.userData !== "mesh-fence" && !(state.interior && state.interior.phase !== "inside" && collider.parent()?.userData === "restaurant") && !((state.scooter.riding || state.scooter.action === "mount") && collider.parent()?.userData === "scooter") && !(state.inAuto !== null && collider.parent()?.userData === "car"));
    let allowed = hit ? Math.max(0.08, hit.time_of_impact - 0.08) : state.camDistance + (car ? CAR_BACK : 0);
    const room0 = inter ? state.rooms.get(inter.key) : undefined;
    // (Up on a roof it's outdoors: no walls or ceiling to keep the camera in.)
    const room = room0 && !(room0 as { roof?: boolean }).roof ? room0 : undefined;
    if (!inter || !room) doorSide.current = null;
    else {
      const f = room.frame;
      // Close behind while going through the doorway (it eases in, not a jump); coming out, close enough to be
      // outside, clear of the door swinging shut, once the character has stopped on the sidewalk.
      const close = inter.phase === "leaving" ? 1.45 : 1.7;
      if (passing && distance.current > close) distance.current += (close - distance.current) * (1 - Math.exp(-4 * dt));
      if (passing) allowed = Math.min(allowed, Math.max(close, distance.current));
      // Once the camera has followed the character through the doorway it stays on that side of the wall: inside
      // going in (and while inside), outside coming out. Until then it keeps off the shop front.
      const [cx, cz] = toLocal(f, target.x + direction.x * distance.current, target.z + direction.z * distance.current);
      const [tx, tz] = toLocal(f, target.x, target.z);
      const b = room.bounds;
      if (inter.phase === "leaving") {
        if (cz > 0.35) doorSide.current = { key: inter.key, side: "out" };
        else if (doorSide.current?.side === "out") doorSide.current = null;
      } else if (inter.phase === "inside" || (cz < -0.35 && tz < -0.2 && cx > b.minX && cx < b.maxX)) doorSide.current = { key: inter.key, side: "in" };
      const side = doorSide.current?.key === inter.key ? doorSide.current.side : null;
      const keepIn = side === "in" && (inter.phase !== "leaving" || tz < -0.4);
      const keepOut = side === "out" || (!keepIn && tz > 0.25 && inter.phase !== "leaving");
      if (keepIn || keepOut) {
        // The view direction in the room's frame.
        const [ex, ez] = toLocal(f, target.x + direction.x, target.z + direction.z);
        const dx = ex - tx, dz = ez - tz, dy = direction.y;
        const m = 0.25;
        let reach = Infinity;
        const wall = (from: number, d: number, lo: number, hi: number) => { if (d > 1e-6) reach = Math.min(reach, (hi - from) / d); else if (d < -1e-6) reach = Math.min(reach, (lo - from) / d); };
        if (keepIn) {
          wall(tx, dx, b.minX + m, b.maxX - m); wall(tz, dz, b.minZ + m, b.maxZ - m);
          // (Up in an apartment building: that floor's own floor and ceiling.)
          const base = state.level ? state.level.y : SIDEWALK_H, top = state.level ? 2.8 : CEILING;
          wall(target.y, dy, base + 0.2, base + top - m);
        } else if (dz < -1e-6) reach = Math.min(reach, (0.3 - tz) / dz);
        // Walls inside the room (an apartment floor's): the camera stops in front of the first one in the way.
        const walls0 = (room as { walls?: { x: number; z: number; hx: number; hz: number }[] }).walls;
        // (A shut elevator is part of the wall: its doorway too, from either side.)
        const shut = state.liftShut, walls = shut ? [...(walls0 ?? []), { x: shut.x, z: shut.z, hx: shut.hx, hz: 0.04 }] : walls0;
        if (keepIn && walls) for (const w of walls) {
          let t0 = 0, t1 = Infinity;
          const slab = (o: number, d: number, lo: number, hi: number) => {
            if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) t1 = -1; return; }
            let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a];
            t0 = Math.max(t0, a); t1 = Math.min(t1, c);
          };
          slab(tx, dx, w.x - w.hx - 0.12, w.x + w.hx + 0.12); slab(tz, dz, w.z - w.hz - 0.12, w.z + w.hz + 0.12);
          if (t1 >= t0 && t0 > 0) reach = Math.min(reach, t0);
        }
        allowed = Math.min(allowed, Math.max(0.08, reach));
      }
    }
    // On a roof: inside its little room, the camera stays in it (under its ceiling); outside, it stops in front of
    // the little room's walls.
    const roofRoom = room0 as (typeof room0 & { roof?: boolean; bulk?: { x0: number; x1: number; z0: number; z1: number }; bulkH?: number }) | undefined;
    if (roofRoom?.roof && roofRoom.bulk && state.level) {
      const f = roofRoom.frame, K = roofRoom.bulk, m = 0.3;
      const [tx, tz] = toLocal(f, target.x, target.z), [ex, ez] = toLocal(f, target.x + direction.x, target.z + direction.z);
      const dx = ex - tx, dz = ez - tz, dy = direction.y;
      let reach = Infinity;
      const inside = tx > K.x0 && tx < K.x1 && tz > K.z0 && tz < K.z1;
      if (inside) {
        const wall = (from: number, d: number, lo: number, hi: number) => { if (d > 1e-6) reach = Math.min(reach, (hi - from) / d); else if (d < -1e-6) reach = Math.min(reach, (lo - from) / d); };
        wall(tx, dx, K.x0 + m, K.x1 - m); wall(tz, dz, K.z0 + m, K.z1 - m); wall(target.y, dy, state.level.y + 0.2, state.level.y + (roofRoom.bulkH ?? 2.4) - m);
      } else {
        let t0 = 0, t1 = Infinity;
        const slab = (o: number, d: number, lo: number, hi: number) => {
          if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) t1 = -1; return; }
          let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a];
          t0 = Math.max(t0, a); t1 = Math.min(t1, c);
        };
        slab(tx, dx, K.x0 - 0.15, K.x1 + 0.15); slab(tz, dz, K.z0 - 0.15, K.z1 + 0.15); slab(target.y, dy, -1e9, state.level.y + (roofRoom.bulkH ?? 2.4) + 0.3);
        if (t1 >= t0 && t0 > 0) reach = t0;
      }
      allowed = Math.min(allowed, Math.max(0.08, reach));
    }
    // Riding an elevator: close behind, inside the car.
    // (In an elevator car the shaft's walls keep the camera in it, like any wall.)
    distance.current = allowed < distance.current ? allowed : distance.current + (allowed - distance.current) * (1 - Math.exp(-5 * dt));
    camera.position.copy(target).addScaledVector(direction, distance.current);
    // Analytic floor safety also covers freshly streamed colliders before their first physics step.
    camera.position.y = Math.max(camera.position.y, groundAt(state, camera.position.x, camera.position.z) + 0.23);
    // Swimming: the camera stays above the river's surface (looking down through it), never under it.
    if (state.swimming) camera.position.y = Math.max(camera.position.y, WATER_Y + 0.35);
    // Up in an apartment building, the camera stays under the floor's ceiling.
    if (state.level && !room0?.hasOwnProperty("roof")) camera.position.y = Math.min(camera.position.y, state.level.y + 2.6);
    // Continuous up vector permits full vertical loops without a pole flip.
    up.set(-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch));
    camera.up.copy(up); camera.lookAt(target);
    // Just let go of a held view: from it back to here, smoothly.
    const ul = unlock.current;
    if (ul) {
      ul.t += dt; const k = Math.min(1, ul.t / 1.1), e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(ul.pos, camera.position, e);
      camera.up.set(0, 1, 0).lerp(up, e).normalize(); camera.lookAt(lockLook.current.lerpVectors(ul.look, target, e));
      if (k >= 1) unlock.current = null;
    }
    // Test builds: a fixed camera for checking scenery up close (window.__camAt = [x, y, z, lookX, lookY, lookZ]).
    const fixed = import.meta.env["VITE_TRAFFIC_AUDIT"] === "1" ? (window as unknown as { __camAt?: number[] }).__camAt : undefined;
    if (fixed && fixed.length === 6) { camera.position.set(fixed[0]!, fixed[1]!, fixed[2]!); camera.up.set(0, 1, 0); camera.lookAt(fixed[3]!, fixed[4]!, fixed[5]!); }
    // (And one that keeps with the character: window.__camFollow = [angle from its facing, distance, height, look height].)
    const follow = import.meta.env["VITE_TRAFFIC_AUDIT"] === "1" ? (window as unknown as { __camFollow?: number[] }).__camFollow : undefined;
    if (follow && follow.length === 4) { const y = state.rotY + follow[0]!, P = state.pos; camera.position.set(P.x + Math.sin(y) * follow[1]!, P.y + follow[2]!, P.z + Math.cos(y) * follow[1]!); camera.up.set(0, 1, 0); camera.lookAt(P.x, P.y + follow[3]!, P.z); }
  }, 0);
  return null;
}