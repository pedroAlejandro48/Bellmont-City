import { aimBox, type AimBox } from "./aim";
// Up to the roof of an apartment building and down again (see roof.ts): E at the ladder on the top floor climbs it
// (the camera behind and under the climber, following up the ladder, back to its place before the top), E at the
// hatch on the roof climbs down (turned round first; the camera above, following down through the hatch). The roof
// is a place to walk about: walk into the hatch and you fall through it (hurt, down, up again); walk off the edge
// and you fall all the way down.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { APT_FLOORS, aptKey, floorKey, floorY } from "./apartments";
import { facesAt } from "./Apartments";
import type { Building, City } from "./config";
import { handsBusy, needFreeHands } from "./handsHeld";
import { InteractionPrompt } from "./InteractionPrompt";
import { toLocal, toWorld, worldYaw, type Room } from "./restaurantRoom";
import { BULK_H, CLIMB, climbPose, outZ, inHatch, onRoof, ROOF_FLOOR, roofPlan, roofY, type RoofPlan } from "./roof";
import { fallHurt, FALL_STOREY } from "./roofFall";
import type { GameState, Script } from "./state";
import { lightFixture, roofLamp } from "./roomLight";
import { quality } from "./quality";
import { venueLayout } from "./venueRoom";

/** Getting to the ladder (and turned to it) before the climb itself. */
const APPROACH = 0.9;
/** The camera's own view lets go this long before the climb ends (it eases back behind in that time). */
const CAM_BACK = 1.3;
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };

export function RoofAccess({ state, city }: { state: GameState; city: City }) {
  const byKey = useMemo(() => new Map(city.buildings.filter((b) => b.venue === "apartments").map((b) => [aptKey(b), b])), [city]);
  const plans = useRef(new Map<string, { plan: RoofPlan; room: Room & { roof: true; walls: [] } }>());
  const prompt = useRef<{ visible: boolean; x: number; y: number; z: number; label?: string; box?: AimBox | null }>({ visible: false, x: 0, y: 0, z: 0 });
  const from = useRef<{ x: number; z: number; yaw: number } | null>(null);
  const own = useRef(false);
  /** Falling through the hatch: the camera follows behind and above, down through the hatch after the body. */
  const fallCam = useRef<{ building: string; fx: number; fz: number; t0: number; yaw: number; pitch: number } | null>(null);
  const of = (b: Building) => {
    const k = aptKey(b);
    let p = plans.current.get(k);
    if (!p) {
      const plan = roofPlan(b), L = venueLayout(b), e = plan.edge, M = 3;
      // The roof as a room: its little room's walls; room to walk right off its edge.
      const room = { ...L, key: floorKey(b, ROOF_FLOOR), items: [], doors: { left: 0, right: 0 }, solids: plan.solids, walls: [] as [], roof: true as const, bulk: plan.bulk, bulkH: BULK_H, bounds: { minX: e.minX - M, maxX: e.maxX + M, minZ: e.minZ - M, maxZ: e.maxZ + M } };
      p = { plan, room };
      plans.current.set(k, p);
    }
    if (!state.rooms.has(p.room.key)) state.rooms.set(p.room.key, p.room);
    return p;
  };

  useFrame((_, raw) => {
    const dt = Math.max(1e-3, Math.min(raw, 0.1)), now = state.simulationTime, pr = prompt.current;
    pr.visible = false; state.ladderPrompt = false;
    const lvl = state.level, b = lvl ? byKey.get(lvl.building) : undefined;
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __roof?: unknown }).__roof = (k: string) => { const bb = byKey.get(k); if (!bb) return null; const v = of(bb); return { plan: v.plan, frame: v.room.frame, y: roofY() }; };
    let script: Script | null = null;
    const L = state.ladder;
    if (L) {
      const bb = byKey.get(L.building);
      if (!bb) { state.ladder = null; return; }
      const { plan, room } = of(bb), f = room.frame, base = floorY(APT_FLOORS), t = now - L.t0, tc = t - APPROACH;
      const W = (x: number, z: number) => toWorld(f, x, z);
      const yawW = worldYaw(f, plan.yaw);
      const dur = L.dir === "up" ? CLIMB.up : CLIMB.down;
      const pose = climbPose(L.dir, Math.max(0, Math.min(dur, tc)));
      const [cx, cz] = W(plan.ladX, outZ(plan, pose.z));
      if (tc < 0) {
        // Up to the ladder (or the hatch's edge), turning to face the wall (with one's back to the hatch).
        const s0 = from.current ?? { x: state.pos.x, z: state.pos.z, yaw: state.rotY };
        const k = smooth(t / APPROACH), turn = Math.atan2(Math.sin(yawW - s0.yaw), Math.cos(yawW - s0.yaw));
        const x = s0.x + (cx - s0.x) * k, z = s0.z + (cz - s0.z) * k, prev = state.foodScript;
        const speed = prev ? Math.hypot(x - prev.x, z - prev.z) / dt : 0;
        script = { x, z, yaw: s0.yaw + turn * smooth(t / (APPROACH * 0.8)), walk: Math.min(1.2, speed + Math.abs(turn) * 0.4 * Math.sin(Math.PI * k)), sit: 0, shuffle: 0, lean: 0, left: null, right: null, y: base + pose.y };
      } else {
        const hand = (h: typeof pose.hands.left) => {
          if (!h) return null;
          const [hx, hz] = W(plan.ladX + plan.n * h.at[0], outZ(plan, h.at[2]));
          return { at: new THREE.Vector3(hx, base + h.at[1], hz), blend: h.blend, pole: "low" as const };
        };
        script = { x: cx, z: cz, yaw: yawW, walk: 0, sit: 0, shuffle: 0, lean: pose.lean, left: hand(pose.hands.left), right: hand(pose.hands.right), legs: pose.legs, y: base + pose.y };
        // Up through the hatch: from the top-out on, it's the roof you're on.
        if (L.dir === "up" && tc >= CLIMB.topOut && state.level?.floor !== ROOF_FLOOR) {
          state.level = { building: L.building, floor: ROOF_FLOOR, y: roofY() };
          if (state.interior) state.interior.key = room.key;
        }
      }
      // The camera: behind and under the climber going up, above going down; following; back in its place before
      // the end.
      // (Only a camera already behind the climber is held there: in first person the view stays free, from his eyes.)
      if (state.firstPerson) { if (state.camLock?.by === "ladder") state.camLock = null; }
      else if (tc < dur - CAM_BACK) {
        const y = pose.y;
        const cam = L.dir === "up"
          ? { pos: [plan.ladX + 0.3, Math.max(0.5, y + 0.1), outZ(plan, 0.84)] as const, at: [plan.ladX, y + 1.55, outZ(plan, 0.3)] as const }
          : { pos: [plan.ladX + 0.2, Math.min(y + 2.3, 3.5 + 2.1), outZ(plan, 0.78)] as const, at: [plan.ladX, y + 1.05, outZ(plan, 0.25)] as const };
        const [px, pz] = W(cam.pos[0], cam.pos[2]), [ax, az] = W(cam.at[0], cam.at[2]);
        state.camLock = { pos: [px, base + cam.pos[1], pz], at: [ax, base + cam.at[1], az], by: "ladder" };
      } else if (state.camLock?.by === "ladder") {
        state.camLock = null;
        state.camYaw = yawW + Math.PI; state.camPitch = 0.28;
      }
      if (tc >= dur) {
        // There: standing (on the roof, or the top floor).
        state.pos.set(cx, base + pose.y, cz); state.rotY = yawW;
        state.ladder = null; from.current = null; script = null;
        if (state.camLock?.by === "ladder") state.camLock = null;
      }
      state.interactQueued = false;
    }
    // This drives the body while climbing; then it's the player's again.
    if (script) { state.foodScript = script; own.current = true; }
    else if (own.current) { state.foodScript = null; own.current = false; }
    {
      // The little room's ceiling lamp, a real light (the light pool's): its walls' shadows let it out only
      // through the doorway, a lit door shape on the roof at night.
      const lb = L ? byKey.get(L.building) : lvl && (lvl.floor === ROOF_FLOOR || lvl.floor === APT_FLOORS) ? b : undefined;
      roofLamp.key = null;
      if (lb) {
        const { plan, room } = of(lb), K = plan.bulk, [x, z] = toWorld(room.frame, (K.x0 + K.x1) / 2, (K.z0 + K.z1) / 2);
        // Only a real light while you're in the little room (or climbing): from outside, its light through walls
        // and along their bottoms showed on the roof; there the doorway's glow is drawn instead (RoofTop).
        const [lx, lz] = toLocal(room.frame, state.pos.x, state.pos.z);
        const inside = !!L || (lvl?.floor === ROOF_FLOOR && lx > K.x0 && lx < K.x1 && lz > K.z0 && lz < K.z1);
        if (inside) {
          roofLamp.key = aptKey(lb);
          lightFixture({ id: `${aptKey(lb)}:roof`, x, y: roofY() + BULK_H - 0.3, z, power: quality().shadows ? 5.5 : 1.6, distance: quality().shadows ? 14 : 4.5, decay: 1.1, color: "#fff1dc" });
        }
      }
    }
    // ---------- the camera after a fall down the hatch ----------
    const fc = fallCam.current;
    if (fc) {
      const fb = byKey.get(fc.building), acc = state.accident, pelvis = state.avatar.ragdoll[0];
      if (!fb || !acc || acc.phase !== "down" || !pelvis || now - fc.t0 > 3.2) {
        // Back to the usual camera (it eases back from here), behind the way he was going.
        fallCam.current = null;
        if (state.camLock?.by === "fall") { state.camLock = null; state.camYaw = fc.yaw; state.camPitch = fc.pitch; }
      } else {
        const { plan, room } = of(fb), base = floorY(APT_FLOORS), roof = roofY(), H = plan.hatch;
        const px = pelvis.position.x, py = pelvis.position.y, pz = pelvis.position.z;
        // Above the hatch, looking down at him as he falls; once he's down, straight down through the hatch
        // after him (then back to its place).
        // (A little off the middle, so it never looks exactly straight down.)
        const [cx, cz] = toWorld(room.frame, (H.x0 + H.x1) / 2 + 0.18, (H.z0 + H.z1) / 2);
        const down = py < base + 1.0 || now - fc.t0 > 1.4;
        const cy = down ? base + 2.25 : roof + 2.3;
        state.camLock = { pos: [cx, cy, cz], at: [px, py, pz], by: "fall" };
      }
    }
    if (L || !lvl || !b || state.accident || state.health <= 0 || state.script || state.seat) return;

    const { plan, room } = of(b), f = room.frame;
    const [lx, lz] = toLocal(f, state.pos.x, state.pos.z), yaw = state.rotY - f.rot;
    const show = (x: number, y: number, z: number, label: string, box?: AimBox) => { const [wx, wz] = toWorld(f, x, z); Object.assign(pr, { visible: true, x: wx, y: lvl.y + y, z: wz, label, box: box ?? null }); state.ladderPrompt = true; };
    const start = (dir: "up" | "down") => {
      if (!needFreeHands(state, "climbing the ladder")) return;
      from.current = { x: state.pos.x, z: state.pos.z, yaw: state.rotY };
      state.ladder = { dir, t0: now, building: lvl.building };
      state.keys.clear();
      if (dir === "down") {
        // Going down: it's the top floor you're going to (seen down the hatch all the way).
        state.level = { building: lvl.building, floor: APT_FLOORS, y: floorY(APT_FLOORS) };
        if (state.interior) state.interior.key = floorKey(b, APT_FLOORS);
      }
    };
    if (lvl.floor === APT_FLOORS) {
      // In front of the ladder, facing it.
      if (Math.hypot(lx - plan.ladX, lz - outZ(plan, 0.62)) < 0.8 && facesAt(yaw, lx, lz, plan.ladX, plan.wallZ, 0.9)) {
        { const [bx, bz] = toWorld(f, plan.ladX, (plan.wallZ + outZ(plan, 0.22)) / 2); show(plan.ladX, 1.2, outZ(plan, 0.1), handsBusy(state) ? "HANDS FULL" : "E  CLIMB UP", aimBox(bx, lvl.y, bz, 0.6, 3.0, Math.abs(outZ(plan, 0.22) - plan.wallZ), f.rot)); }
        if (state.interactQueued) { state.interactQueued = false; start("up"); }
      }
      return;
    }
    if (lvl.floor !== ROOF_FLOOR) return;
    // On the roof: walked into the hatch — down through it; walked off the edge — down to the street.
    if (inHatch(plan, lx, lz)) {
      const top = state.pos.y;
      state.level = { building: lvl.building, floor: APT_FLOORS, y: floorY(APT_FLOORS) };
      if (state.interior) state.interior.key = floorKey(b, APT_FLOORS);
      state.foodScript = null;
      const fx = Math.sin(state.rotY), fz = Math.cos(state.rotY);
      fallCam.current = { building: lvl.building, fx, fz, t0: now, yaw: state.camYaw, pitch: state.camPitch };
      // (Starting right where the camera is now, behind him.)
      // The roof's slab round the hatch (and the ceiling under it) is solid to the falling body.
      const H = plan.hatch, y0 = floorY(APT_FLOORS) + 2.8, y1 = roofY(), M = 1.6, hy = (y1 - y0) / 2, yc = (y0 + y1) / 2;
      const rects = [[H.x0 - M, H.x1 + M, H.z0 - M, H.z0], [H.x0 - M, H.x1 + M, H.z1, H.z1 + M], [H.x0 - M, H.x0, H.z0, H.z1], [H.x1, H.x1 + M, H.z0, H.z1]];
      const slabs = rects.map(([a, c, d, e]) => { const [wx, wz] = toWorld(f, (a! + c!) / 2, (d! + e!) / 2); return { x: wx, y: yc, z: wz, hx: (c! - a!) / 2, hy, hz: (e! - d!) / 2, rot: f.rot }; });
      fallHurt(state, FALL_STOREY, top, slabs);
      return;
    }
    if (!onRoof(plan, lx, lz)) { state.level = null; state.interior = null; return; }
    // At the hatch's edge, facing it: down.
    if (Math.hypot(lx - plan.ladX, lz - outZ(plan, -0.35)) < 0.75 && facesAt(yaw, lx, lz, plan.ladX, outZ(plan, 0.45), 0.9)) {
      show(plan.ladX, 0.3, outZ(plan, 0.1), handsBusy(state) ? "HANDS FULL" : "E  CLIMB DOWN");
      if (state.interactQueued) { state.interactQueued = false; start("down"); }
    }
  }, -0.67);

  return <>
    <InteractionPrompt state={state} sample={() => ({ ...prompt.current, time: state.simulationTime })} />
  </>;
}
