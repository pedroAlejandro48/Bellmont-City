// Going into a kart race. Here: the screen fades to black (WARP_OUT), you're put in your kart on the grid while it's
// black, it holds a moment (WARP_HOLD) and fades back in on the track (WARP_IN). For everyone else in the room
// (presence `warp` = the server time you're moved): your body flashes white and vanishes where it stood, then
// flashes in again (white in, white out) in the kart on the track.
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { GameState } from "./state";
import { serverNow } from "@/lib/serverTime";

export const WARP_OUT = 0.45, WARP_HOLD = 0.2, WARP_IN = 0.5;
/** How black the screen is `t` s into the move (0..1). */
export function warpBlack(t: number) {
  if (t < 0) return 0;
  if (t < WARP_OUT) return t / WARP_OUT;
  if (t < WARP_OUT + WARP_HOLD) return 1;
  return Math.max(0, 1 - (t - WARP_OUT - WARP_HOLD) / WARP_IN);
}
export const WARP_TOTAL = WARP_OUT + WARP_HOLD + WARP_IN;

/** The full-screen black fade over the game while you're being moved into a race. */
export function RaceFade({ state }: { state: GameState }) {
  const [a, setA] = useState(0);
  useEffect(() => {
    let raf = 0, last = -1;
    const tick = () => {
      const w = state.raceWarp, v = w ? warpBlack(state.simulationTime - w.t0) : 0;
      if (Math.abs(v - last) > 0.004) { last = v; setA(v); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [state]);
  if (a <= 0) return null;
  return <div style={{ position: "fixed", inset: 0, background: "#000", opacity: a, zIndex: 95, pointerEvents: a > 0.5 ? "auto" : "none" }} />;
}

/** A soft white glow sprite material (the shift's uniform flash). */
export function flashMaterial() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!, grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.45, "rgba(255,255,255,0.85)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: false, opacity: 0, toneMapped: false });
}

// Another player's warp, in server ms from T (when they were moved): the flash where they stood over [−300, 0], their
// body hidden from −150 to +500, the flash in the kart over [+350, +650] (their pose from the kart has arrived by then).
const A0 = -300, HIDE0 = -150, HIDE1 = 500, B0 = 350, B1 = 650;
/** Another player's flashes; hides their body (`group`) between them. Runs after RemoteAvatar sets its visibility. */
export function RemoteWarp({ wire, group, root }: { wire: () => number | undefined; group: React.RefObject<THREE.Group | null>; root: () => THREE.Object3D | null }) {
  const sprite = useRef<THREE.Sprite>(null), mat = useMemo(flashMaterial, []);
  const seen = useRef<number | null>(null), old = useMemo(() => new THREE.Vector3(), []), tmp = useMemo(() => new THREE.Vector3(), []);
  const has = useRef(false);
  useFrame(() => {
    const s = sprite.current, T = wire(), now = serverNow();
    if (!s) return;
    s.visible = false;
    if (typeof T !== "number" || now - T > B1) { if (typeof T === "number") seen.current = T; return; }
    if (seen.current !== T) { seen.current = T; has.current = false; }
    const d = now - T, r = root();
    // (Where they stood: kept up to date until the body goes.)
    if (r && d < HIDE0 && group.current?.visible) { r.getWorldPosition(old); has.current = true; }
    if (d >= HIDE0 && d < HIDE1 && group.current) group.current.visible = false;
    let k = -1, at = old;
    if (d >= A0 && d < 0 && has.current) k = (d - A0) / (0 - A0);
    else if (d >= B0 && d < B1 && r) { k = (d - B0) / (B1 - B0); at = r.getWorldPosition(tmp); }
    if (k < 0) return;
    const a = Math.sin(Math.PI * k);
    s.visible = true; mat.opacity = a;
    s.position.set(at.x, at.y + 1.0, at.z);
    s.scale.set(1.5 + a * 0.9, 2.4 + a * 0.6, 1);
  }, 0.6);
  return <sprite ref={sprite} material={mat} visible={false} renderOrder={50} />;
}

/** Your own flash out of one place and into another (state.warpFlash): the same timeline as RemoteWarp — white
 * where you were over [−300, 0] ms, white where you're put over [+350, +650]. */
export function LocalWarp({ state }: { state: GameState }) {
  const sprite = useRef<THREE.Sprite>(null), mat = useMemo(flashMaterial, []);
  useFrame(() => {
    const s = sprite.current, w = state.warpFlash;
    if (!s) return;
    s.visible = false;
    if (!w) return;
    const d = serverNow() - w.T;
    if (d > B1 + 200) { state.warpFlash = null; return; }
    let k = -1, at = w.a;
    if (d >= A0 && d < 0) k = (d - A0) / (0 - A0);
    else if (d >= B0 && d < B1) { k = (d - B0) / (B1 - B0); at = w.b; }
    if (k < 0 || !at) return;
    const a = Math.sin(Math.PI * k);
    s.visible = true; mat.opacity = a;
    s.position.set(at[0], at[1] + 0.8, at[2]);
    s.scale.set(2.2 + a * 1.0, 2.0 + a * 0.6, 1);
  });
  return <sprite ref={sprite} material={mat} visible={false} renderOrder={50} />;
}
