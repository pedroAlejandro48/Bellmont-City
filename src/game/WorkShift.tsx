// Working a shift at a restaurant's register (the scene side; WorkDesk.tsx is the buttons and the timer).
// Start shift at the counter: a white flash over you puts the uniform on half way, you walk round the counter's open
// end to the register (one smooth curve) while the cashier goes into the kitchen, and the view is held first person,
// looking out over the counter. Customers then come; each one's order is typed in on the menu (Food.tsx). When the
// time is up (once the customer at the register has been served) the view goes back as it was, you walk back out,
// the flash takes the uniform off, and the pay (the time worked inside the shift, plus tips) goes into the bank.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { SIDEWALK_H, generateCity, timeInfo } from "./config";
import { atCounter, placesOf, type Places } from "./food";
import { roomLayout, toLocal, toWorld, worldYaw, type RoomLayout } from "./restaurantRoom";
import { heightScale } from "./bodyHeight";
import { WORKPLACE, shiftNow, shiftPay, type WorkPlace } from "./work";
import { FLASH, pathWalk, type ShiftRun } from "./workShift";
import { gainSkill, gainXp, record } from "./life";
import { checkGoals } from "./lifeRuntime";
import { toast, type GameState } from "./state";

type Place = { key: string; kind: Exclude<WorkPlace, "grocery">; room: RoomLayout; places: Places };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Starts a shift run for a job at `place` (the scene that owns the place calls it when Start shift is pressed). */
export function beginShift(state: GameState, place: WorkPlace, key: string): ShiftRun | null {
  const job = state.life.work.find((j) => j.place === place && j.hired && j.read);
  const s = job ? shiftNow(job, state.elapsed) : null;
  if (!job || !s) return null;
  job.inFor = s.from; // (Clocked in: no more late messages for this shift.)
  return {
    place, key, from: s.from, to: s.to, clockIn: state.elapsed, phase: "flashIn", t0: state.simulationTime, uniform: false, tips: 0, orders: 0, endNow: false,
    cam: { distance: state.camDistance, first: state.firstPerson, yaw: state.camYaw, pitch: state.camPitch, orbit: state.camOrbit }, walk: null,
  };
}
/** Puts the camera back as it was before the shift. */
export function restoreCamera(state: GameState, run: ShiftRun) {
  if (state.camLock?.by === "work") state.camLock = null;
  state.camDistance = run.cam.distance; state.firstPerson = run.cam.first; state.camYaw = run.cam.yaw; state.camPitch = run.cam.pitch; state.camOrbit = run.cam.orbit;
}
/** The shift is over: the pay for the time worked inside it (late or extra time earns nothing) and the tips, into
 *  the bank. */
export function finishShift(state: GameState, run: ShiftRun) {
  const w = WORKPLACE[run.place], life = state.life, day = timeInfo(state.elapsed).day;
  const pay = shiftPay(run.place, run.from, run.to, run.clockIn, state.elapsed), tips = Math.round(run.tips * 100) / 100;
  life.bank = Math.round((life.bank + pay + tips) * 100) / 100;
  if (pay > 0) record(life, day, `Shift at ${w.name}`, pay);
  if (tips > 0) record(life, day, `Tips at ${w.name}`, tips);
  life.earned += pay + tips; life.jobsDone += 1;
  const up = gainXp(life, 40 + Math.round(pay / 10));
  gainSkill(life, "work", 25);
  const late = run.clockIn > run.from + 30 ? " You were late: that time isn't paid." : "";
  toast(state, `Shift done: $${(pay + tips).toFixed(2)}`, "money", (tips > 0 ? `$${pay.toFixed(2)} pay + $${tips.toFixed(2)} tips went into your bank.` : `$${pay.toFixed(2)} pay went into your bank.`) + late);
  if (up) toast(state, `Level ${up}!`, "level");
  checkGoals(state);
}

export function RestaurantShift({ state }: { state: GameState }) {
  const places = useMemo<Place[]>(() => generateCity(state.worldSeed, 0, 0).buildings.filter((b) => b.restaurant).map((b) => {
    const room = roomLayout(b);
    return { key: room.key, kind: room.kind, room, places: placesOf(room) };
  }), [state.worldSeed]);
  const own = useRef(false);

  useFrame(() => {
    const inter = state.interior, here = inter?.phase === "inside" ? places.find((p) => p.key === inter.key) : undefined;
    // At a restaurant's counter (customer side, standing): its desk, for Work here / Start shift.
    const lp = here ? toLocal(here.room.frame, state.pos.x, state.pos.z) : null;
    state.workDesk = here && lp && !state.shift && !state.seat && !state.script && !state.accident && atCounter(here.places, lp[0], lp[1]) ? here.kind : null;
    // (Start shift at Fresh Market's till is taken by Grocery.tsx.)
    if (state.shiftStart && here) {
      state.shiftStart = false;
      if (state.workDesk === here.kind && !state.shift) state.shift = beginShift(state, here.kind, here.key);
    }
    const run = state.shift;
    if (!run || run.place === "grocery") { if (own.current) { own.current = false; state.foodScript = null; } return; }
    const p = places.find((q) => q.key === run.key);
    if (!p) { state.shift = null; return; }
    const f = p.room.frame, P = p.places, t = state.simulationTime - run.t0;
    const { counter, windowSide: ws } = p.room;
    const end = counter.x + ws * (counter.hx + 0.55), front = counter.z + counter.hz + 0.6;
    const hold = (x: number, z: number, yaw: number, walk = 0) => {
      const [wx, wz] = toWorld(f, x, z);
      state.foodScript = { x: wx, z: wz, yaw: worldYaw(f, yaw), walk, sit: 0, shuffle: 0, lean: 0, left: null, right: null };
      own.current = true;
    };
    const here2 = lp ?? toLocal(f, state.pos.x, state.pos.z);
    const yawL = wrap(state.rotY - f.rot);
    // (Ending: the time is up — unless a customer is at the register — or End shift was pressed.)
    const over = (state.elapsed >= run.to && !state.foodUi.work) || run.endNow;
    switch (run.phase) {
      case "flashIn": {
        hold(here2[0], here2[1], yawL);
        if (t >= FLASH / 2) run.uniform = true;
        if (t >= FLASH) {
          run.walk = pathWalk([[here2[0], here2[1]], [end, front], [end, P.cashier.z], [P.cashier.x, P.cashier.z]], yawL, P.cashier.yaw);
          run.phase = "walkIn"; run.t0 = state.simulationTime;
        }
        break;
      }
      case "walkIn": {
        const w = run.walk!, a = w.at(t);
        hold(a.x, a.z, a.yaw, a.speed);
        if (t >= w.T) { run.phase = "working"; run.t0 = state.simulationTime; run.walk = null; }
        break;
      }
      case "working": {
        hold(P.cashier.x, P.cashier.z, P.cashier.yaw);
        // First person, looking out over the counter at whoever's ordering.
        const sc = heightScale(state.life.height), [ex, ez] = toWorld(f, P.cashier.x, P.cashier.z + 0.26), [cx, cz] = toWorld(f, P.customer.x, P.customer.z + 0.4);
        state.camLock = { pos: [ex, SIDEWALK_H + 1.63 * sc, ez], at: [cx, SIDEWALK_H + 1.3, cz], fov: 70, by: "work" };
        if (over) {
          restoreCamera(state, run);
          run.walk = pathWalk([[P.cashier.x, P.cashier.z], [end, P.cashier.z], [end, front], [P.register.x + ws * 0.4, P.customer.z + 0.3]], P.cashier.yaw, Math.PI);
          run.phase = "walkOut"; run.t0 = state.simulationTime;
        }
        break;
      }
      case "walkOut": {
        const w = run.walk!, a = w.at(t);
        hold(a.x, a.z, a.yaw, a.speed);
        if (t >= w.T) { run.phase = "flashOut"; run.t0 = state.simulationTime; run.walk = null; }
        break;
      }
      case "flashOut": {
        hold(here2[0], here2[1], yawL);
        if (t >= FLASH / 2) run.uniform = false;
        if (t >= FLASH) {
          finishShift(state, run);
          state.shift = null; state.foodScript = null; own.current = false;
        }
        break;
      }
    }
  }, -0.74);

  return <ShiftFlash state={state} />;
}

/** The white flash over the character while the uniform goes on or off: a soft glow growing and fading in FLASH s. */
export function ShiftFlash({ state }: { state: GameState }) {
  const sprite = useRef<THREE.Sprite>(null);
  const mat = useMemo(() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d")!, grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.45, "rgba(255,255,255,0.85)"); grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, opacity: 0, toneMapped: false });
  }, []);
  useFrame(() => {
    const s = sprite.current, run = state.shift;
    if (!s) return;
    const on = !!run && (run.phase === "flashIn" || run.phase === "flashOut");
    if (!on) { s.visible = false; return; }
    const k = Math.min(1, (state.simulationTime - run.t0) / FLASH), a = Math.sin(Math.PI * k);
    s.visible = true; mat.opacity = a;
    s.position.set(state.pos.x, state.pos.y + 1.0, state.pos.z);
    s.scale.set(1.5 + a * 0.9, 2.4 + a * 0.6, 1);
  });
  return <sprite ref={sprite} material={mat} visible={false} renderOrder={50} />;
}
