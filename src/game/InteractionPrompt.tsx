import { Billboard, Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useRef } from "react";
import * as THREE from "three";
import { SCOOTER_PROMPT_FADE_SECONDS } from "./config";
import { aimCount, aimedAt, type AimBox } from "./aim";
import type { GameState } from "./state";
import { toLocal, type Box } from "./restaurantRoom";

/**
 * Whether a sign is behind a wall, a floor or a ceiling from where the camera is (signs are drawn over the picture,
 * so nothing hides them by itself): inside a building, a sign more than a storey below or above the floor you're on,
 * or one the camera's line to it crosses a wall of your room for (all the way through the wall before reaching it —
 * a sign on a wall or a door is in the wall's box, so it still shows).
 */
/** Whether one of the room-you're-in's walls stands between two points (world x/z): the line enters one and comes out
 * of its far side before reaching b. False outdoors or in a room without walls. */
export function wallBetween(state: GameState, ax0: number, az0: number, bx0: number, bz0: number): boolean {
  const inter = state.interior;
  const inside = !!state.level || (!!inter && inter.phase === "inside");
  if (!inside || !inter) return false;
  const room = state.rooms.get(inter.key) as ({ frame: Parameters<typeof toLocal>[0]; walls?: Box[]; roof?: boolean } | undefined);
  if (!room || room.roof || !room.walls) return false;
  const [ax, az] = toLocal(room.frame, ax0, az0), [bx, bz] = toLocal(room.frame, bx0, bz0), dx = bx - ax, dz = bz - az;
  for (const w of room.walls) {
    let t0 = 0, t1 = 1;
    const slab = (o: number, d: number, lo: number, hi: number) => {
      if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) t0 = 2; return; }
      let a = (lo - o) / d, b = (hi - o) / d; if (a > b) [a, b] = [b, a];
      t0 = Math.max(t0, a); t1 = Math.min(t1, b);
    };
    slab(ax, dx, w.x - w.hx, w.x + w.hx); slab(az, dz, w.z - w.hz, w.z + w.hz);
    if (t0 < t1 && t0 > 0.001 && t1 < 1 && (bx < w.x - w.hx || bx > w.x + w.hx || bz < w.z - w.hz || bz > w.z + w.hz)) return true;
  }
  return false;
}

export function signHidden(state: GameState, cam: THREE.Vector3, x: number, y: number, z: number): boolean {
  const inter = state.interior;
  const inside = !!state.level || (!!inter && inter.phase === "inside");
  if (!inside) return false;
  const room = inter ? state.rooms.get(inter.key) as ({ frame: Parameters<typeof toLocal>[0]; walls?: Box[]; roof?: boolean } | undefined) : undefined;
  if (room?.roof) return false;
  const base = state.level ? state.level.y : 0;
  const top = state.level ? 2.9 : 5.2;
  if (y < base - 0.3 || y > base + top) return true;
  const walls = room?.walls;
  if (!room || !walls) return false;
  const [bx, bz] = toLocal(room.frame, x, z);
  // (A wall between: the line enters it and comes out of its far side before the sign — a sign on that far face,
  // however close to it, is in the next room. Checked from the camera and from the character, so only the signs
  // of the room you're in show.)
  const through = (px: number, pz: number) => {
    const [ax, az] = toLocal(room.frame, px, pz), dx = bx - ax, dz = bz - az;
    for (const w of walls) {
      let t0 = 0, t1 = 1;
      const slab = (o: number, d: number, lo: number, hi: number) => {
        if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) t0 = 2; return; }
        let a = (lo - o) / d, b = (hi - o) / d; if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
      };
      slab(ax, dx, w.x - w.hx, w.x + w.hx); slab(az, dz, w.z - w.hz, w.z + w.hz);
      if (t0 < t1 && t0 > 0.001 && t1 < 1 && (bx < w.x - w.hx || bx > w.x + w.hx || bz < w.z - w.hz || bz > w.z + w.hz)) return true;
    }
    return false;
  };
  return through(cam.x, cam.z) || through(state.pos.x, state.pos.z);
}

/**
 * What a sign says: only the key (E, Q…). The few signs with words: an apartment door's LOCKED / UNLOCKED, the
 * elevator COMING, and a delivery's PICK UP / DROP OFF. Anything else that's only words (no key) isn't shown.
 */
/** In a label, what follows this mark is a thing's name shown beside the key ("E  ⁣Apple" shows "E Apple"). */
export const SIGN_NAME = "\u2063";
export function signText(label: string | undefined): string | null {
  if (label === undefined) return "E";
  const named = label.indexOf(SIGN_NAME);
  if (named >= 0) { const key = /^([A-Z0-9])/.exec(label.trim())?.[1] ?? "E"; return `${key}${SIGN_NAME}${label.slice(named + 1).trim()}`; }
  const t = label.trim();
  const key = /^([A-Z0-9])(\s+|$)/.exec(t)?.[1] ?? null;
  const kept = /\b(UNLOCKED|LOCKED|LOCK|COMING|PICK UP|DROP OFF)$/.exec(t)?.[1];
  if (kept) return key ? `${key}  ${kept}` : kept;
  return key;
}
/** A key hint (still, not bobbing) ("E" by default; `label` shows a word instead, such as "CLOSED"), always the same size on screen however near or far (first person too). */
/** In first person a sign only shows while the dot is on its thing (`state` given; every E sign passes it): anywhere
 * on the thing's whole shape, `box` (each sign gives its thing's). */
const camPos = new THREE.Vector3();
export function InteractionPrompt({ sample, state }: { sample: () => { visible: boolean; x: number; y: number; z: number; time: number; label?: string | undefined; box?: AimBox | readonly AimBox[] | null | undefined; always?: boolean | undefined }; state?: GameState }) {
  const group = useRef<THREE.Group>(null), label = useRef<HTMLDivElement>(null), alpha = useRef(0);
  useFrame(({ camera }, dt) => {
    const p0 = sample();
    const hidden = p0.visible && !!state && !p0.always && signHidden(state, camera.getWorldPosition(camPos), p0.x, p0.y, p0.z);
    const shown = p0.visible && !hidden ? signText(p0.label) : null;
    const aimed = !state || shown === null || !!p0.always || aimedAt(state, p0.x, p0.y, p0.z, p0.box);
    if (shown !== null) { aimCount.shown++; if (aimed) aimCount.aimed++; }
    const p = { ...p0, visible: p0.visible && shown !== null && aimed, label: shown ?? undefined }, target = Number(p.visible);
    alpha.current += Math.sign(target - alpha.current) * Math.min(Math.abs(target - alpha.current), dt / SCOOTER_PROMPT_FADE_SECONDS);
    if (p.visible) group.current?.position.set(p.x, p.y, p.z);
    const el = label.current;
    if (el) {
      el.style.opacity = String(alpha.current); el.style.visibility = alpha.current ? "visible" : "hidden";
      if (p.visible) {
        if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1" && !el.dataset["src"]) el.dataset["src"] = sample.toString().slice(0, 160);
        const text = p.label ?? "E";
        // (A named sign: the key, then the thing's name in its own span — which the language swap translates.)
        if (el.dataset["raw"] !== text) {
          el.dataset["raw"] = text;
          const at = text.indexOf(SIGN_NAME);
          if (at >= 0) {
            el.textContent = text.slice(0, at);
            const name = document.createElement("span"); name.className = "sign-name"; name.textContent = text.slice(at + 1); el.appendChild(name);
          } else el.textContent = text;
          el.classList.toggle("wide", text.length > 1); el.setAttribute("aria-label", text === "E" ? "Press E to interact" : text.replace(SIGN_NAME, " "));
        }
      }
    }
  });
  return <group ref={group}><Billboard><Html center zIndexRange={[9, 0]}><div ref={label} className="scooter-key" aria-label="Press E to interact">E</div></Html></Billboard></group>;
}
