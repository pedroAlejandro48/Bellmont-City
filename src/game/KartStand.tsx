// The Go Karts Club's grandstand while playing: every seat sat on with E (its big steps are plain ground, walked up:
// karting.ts standHeight, Player's STAND_STEP_UP) (walk to the spot in front of it, turn, sit; E, Space or walking
// stands up again), as the venues' seats do.
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { floorHeight } from "./config";
import { aimBox, rayBox, type AimBox } from "./aim";
import { InteractionPrompt } from "./InteractionPrompt";
import { CHAIR, toLocal, type Frame } from "./restaurantRoom";
import { KART_CLUB, STAND, fromClub, standSeats } from "./karting";
import type { GameState, Script, WorldReach } from "./state";

const B = KART_CLUB.base;
const SIT = 0.9, WALK = 1.3;
const smooth = (t: number) => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c); };
type Seat = { x: number; z: number; ax: number; az: number; y: number };
type Sitting = { seat: Seat; phase: "walk" | "down" | "seated" | "up"; t0: number; from: [number, number, number]; walk: number };
/** Seats face the track (−v): world yaw π. */
const YAW = Math.PI;

export function KartStand({ state }: { state: GameState }) {
  const seats = useMemo<Seat[]>(() => standSeats().map((s) => { const [x, z] = fromClub(s.u, s.v), [ax, az] = fromClub(s.u, s.av); return { x, z, ax, az, y: B + s.y }; }), []);
  const sit = useRef<Sitting | null>(null), own = useRef(false);
  const prompt = useRef({ visible: false, x: 0, y: 0, z: 0, time: 0, label: undefined as string | undefined, box: null as AimBox | null });

  useFrame((_, raw) => {
    const dt = Math.min(raw, 0.1), p = state.pos, now = state.simulationTime;
    // ── The seats ──
    const pr = prompt.current;
    pr.visible = false; pr.time = now;
    let script: Script | null = null;
    const s = sit.current;
    if (s) {
      if (state.health <= 0 || state.accident) { sit.current = null; state.venueSeat = null; }
      else {
        const { x: sx, z: sz, ax, az } = s.seat, t = now - s.t0, y = s.seat.y;
        const fx = Math.sin(YAW), fz = Math.cos(YAW), lxx = Math.cos(YAW), lzz = -Math.sin(YAW);
        const knees = (k: number): { left: WorldReach | null; right: WorldReach | null } => {
          if (k <= 0.02) return { left: null, right: null };
          const knee = (side: 1 | -1): WorldReach => ({ at: new THREE.Vector3(sx + fx * 0.42 + lxx * side * 0.12, y + CHAIR.seatTop + 0.16, sz + fz * 0.42 + lzz * side * 0.12), blend: smooth(k), pole: "out" });
          return { left: knee(1), right: knee(-1) };
        };
        const base = { sit: 0, shuffle: 0, lean: 0, left: null, right: null } as const;
        if (s.phase === "walk") {
          const k = Math.min(1, t / s.walk), e = smooth(k);
          const x = s.from[0] + (ax - s.from[0]) * e, z = s.from[1] + (az - s.from[1]) * e;
          const go = Math.atan2(ax - s.from[0], az - s.from[1]), turnK = smooth((k - 0.55) / 0.45);
          const dy = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
          const head = s.walk > 0.15 ? s.from[2] + dy(s.from[2], go) * smooth(k / 0.3) : s.from[2];
          script = { ...base, x, z, yaw: head + dy(head, YAW) * turnK, walk: k < 1 ? Math.min(1.2, WALK * (1 - turnK * 0.7)) : 0 };
          if (k >= 1) { s.phase = "down"; s.t0 = now; }
        } else if (s.phase === "down" || s.phase === "up") {
          const k = s.phase === "down" ? smooth(t / SIT) : 1 - smooth(t / SIT);
          script = { ...base, x: ax + (sx - ax) * k, z: az + (sz - az) * k, yaw: YAW, walk: 0, lean: 0.25 * Math.sin(Math.PI * k), sit: k, ...knees(k) };
          if (t >= SIT) {
            if (s.phase === "down") { s.phase = "seated"; s.t0 = now; }
            else { p.x = ax; p.z = az; state.rotY = YAW; sit.current = null; state.venueSeat = null; script = null; }
          }
        } else {
          script = { ...base, x: sx, z: sz, yaw: YAW, walk: 0, lean: 0.06, sit: 1, ...knees(1) };
          const push = ["KeyW", "KeyS", "KeyA", "KeyD", "ArrowUp", "ArrowDown"].some((k) => state.keys.has(k)) || (state.stick && Math.hypot(state.stick.x, state.stick.y) > 0.4);
          if (state.interactQueued || state.standQueued || state.jumpQueued || push) {
            state.interactQueued = false; state.standQueued = false; state.jumpQueued = false;
            s.phase = "up"; s.t0 = now;
          }
        }
      }
      state.interactQueued = false;
    } else if (state.inAuto === null && !state.interior && !state.foodScript && !state.script && !state.shop && !state.bench && !state.seat && !state.venueSeat && !state.accident && state.health > 0
      && Math.abs(p.z - (KART_CLUB.cz + STAND.v0 + 3.5)) < 5 && Math.abs(p.x - (KART_CLUB.cx + (STAND.u0 + STAND.u1) / 2)) < 5) {
      // The seat in front of you on your row (its front spot within reach, roughly facing it), or the one the dot's on.
      let best: Seat | null = null, bestD = state.firstPerson ? Infinity : 1.1;
      const boxOf = (st: Seat) => aimBox(st.x, st.y, st.z, 0.6, 0.95, 0.55, YAW);
      for (const st of seats) {
        if (Math.abs(st.y - p.y) > 0.3) continue;
        const taken = state.others.some((o) => Math.hypot(o.x - st.x, o.z - st.z) < 0.4);
        if (state.firstPerson) { if (Math.hypot(p.x - st.ax, p.z - st.az) > 1.8 || taken) continue; const t = rayBox(boxOf(st)); if (t === null || t >= bestD) continue; best = st; bestD = t; continue; }
        const d = Math.hypot(p.x - st.ax, p.z - st.az);
        if (d > bestD || taken) continue;
        const toward = Math.atan2(st.x - p.x, st.z - p.z), off = Math.abs(Math.atan2(Math.sin(toward - state.rotY), Math.cos(toward - state.rotY)));
        if (off > 1.2) continue;
        best = st; bestD = d;
      }
      if (best) {
        Object.assign(pr, { visible: true, x: best.x, y: best.y + 0.55, z: best.z, label: "E  SIT", box: boxOf(best) });
        if (state.interactQueued) {
          state.interactQueued = false;
          sit.current = { seat: best, phase: "walk", t0: now, from: [p.x, p.z, state.rotY], walk: Math.max(0.12, Math.hypot(best.ax - p.x, best.az - p.z) / WALK) };
          state.venueSeat = { key: "kart", x: best.x, z: best.z, ax: best.ax, az: best.az };
          state.keys.clear();
        }
      }
    }
    if (script) { state.foodScript = script; own.current = true; }
    else if (own.current) { state.foodScript = null; own.current = false; }
  }, -0.84);
  return <InteractionPrompt state={state} sample={() => prompt.current} />;
}
