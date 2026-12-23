// Tyre dust off the roads: every car and bike driven off the paved roads (yours and other players') leaves a light brown
// trail of puffs from each tyre that is on the dirt (only those), laid every DUST_STEP of the way it went (DustTrails), so there are no gaps, bigger the faster it goes. Each stays where it was made (it doesn't drift away), swelling a little, and fades out over
// DUST_LIFE seconds. A fixed pool of sprites (always mounted, so nothing is ever built mid-game).

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { GameState } from "../state";
import { floorHeight } from "../config";
import { paved } from "./carDrive";
import { carSpec } from "./carModel";

export const DUST_EVERY = 0.05, DUST_LIFE = 1.8;
/** Puffs laid this far apart along the way (m), at least; a bigger puff further apart (a third of its size). */
export const DUST_STEP = 0.35;
/** How long a puff takes to fade in (s). */
export const DUST_IN = 0.18;
const POOL = 420;
const GREY = new THREE.Color("#a9a9a6"), BROWN = new THREE.Color("#c7a77a");

type Puff = { sprite: THREE.Sprite; mat: THREE.SpriteMaterial; born: number; size: number };
const queue: { x: number; y: number; z: number; dirt: boolean; size: number; age: number }[] = [];
/** Leaves a puff of dust at (x, y, z) — y the ground's height — brown on dirt, grey on the road. */
export function puffDust(x: number, y: number, z: number, dirt: boolean, size = 1.3, age = 0) { if (queue.length < 200) queue.push({ x, y, z, dirt, size, age }); }

let tex: THREE.Texture | null = null;
function dustTexture() {
  if (tex) return tex;
  const cv = document.createElement("canvas"); cv.width = cv.height = 64;
  const x = cv.getContext("2d")!;
  // A soft, slightly lumpy cloud.
  for (const [cx, cy, r] of [[32, 34, 26], [22, 30, 16], [42, 28, 17], [30, 22, 15], [38, 40, 15]] as const) {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, "rgba(255,255,255,0.55)"); g.addColorStop(0.6, "rgba(255,255,255,0.22)"); g.addColorStop(1, "rgba(255,255,255,0)");
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  }
  tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function Dust() {
  const puffs = useMemo<Puff[]>(() => Array.from({ length: POOL }, () => {
    const mat = new THREE.SpriteMaterial({ map: dustTexture(), transparent: true, depthWrite: false, opacity: 0, fog: true });
    const sprite = new THREE.Sprite(mat); sprite.visible = false; sprite.renderOrder = 3;
    return { sprite, mat, born: -1e9, size: 1 };
  }), []);
  const next = useMemo(() => ({ i: 0 }), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    while (queue.length) {
      const q = queue.shift()!, p = puffs[next.i]!; next.i = (next.i + 1) % POOL;
      p.born = t - q.age; p.size = q.size * (0.85 + Math.random() * 0.3);
      p.sprite.position.set(q.x + (Math.random() - 0.5) * 0.2, q.y + q.size * 0.32, q.z + (Math.random() - 0.5) * 0.2);
      p.mat.color.copy(q.dirt ? BROWN : GREY); p.mat.rotation = Math.random() * Math.PI * 2;
      p.sprite.visible = true;
    }
    for (const p of puffs) {
      if (!p.sprite.visible) continue;
      const age = t - p.born;
      if (age >= DUST_LIFE) { p.sprite.visible = false; p.mat.opacity = 0; continue; }
      const k = age / DUST_LIFE;
      // (Thick at once, thinning out as it swells.)
      // (A quick fade in — DUST_IN s, short enough to see it form behind the tyre — then thinning out as it swells.)
      const fin = Math.min(1, age / DUST_IN);
      p.mat.opacity = 0.62 * (1 - k) ** 1.4 * fin * fin * (3 - 2 * fin);
      p.sprite.scale.setScalar(p.size * (0.7 + 0.3 * fin + k * 0.8));
    }
  });
  return <>{puffs.map((p, i) => <primitive key={i} object={p.sprite} />)}</>;
}

/** Leaves dust behind every car and bike moving faster than DUST_SPEED off the paved roads. Each one's way is worked
 * out from how it moved since last frame, so others' cars and bikes in a room count as well as your own. */
const DUST_SPEED = 2.5;
type Track = { x: number; z: number; at: number; run: number[] };
export function DustTrails({ state }: { state: GameState }) {
  const tracks = useMemo(() => new Map<string, Track>(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime, seen = new Set<string>();
    /** One vehicle: its middle (x, y, z), its wheels `along` its way (±) and `wid` apart (0 for a bike). Each wheel
     * makes its own dust, only while it's on the dirt itself — two wheels off the road, two trails. */
    const one = (key: string, x: number, y: number, z: number, along: number, wid: number) => {
      seen.add(key);
      const wheels = wid > 0 ? 4 : 2;
      const tr = tracks.get(key);
      if (!tr) { tracks.set(key, { x, z, at: t, run: new Array(wheels).fill(0) }); return; }
      const dt = t - tr.at, dx = x - tr.x, dz = z - tr.z;
      tr.x = x; tr.z = z; tr.at = t;
      if (dt <= 0 || dt > 0.5) return;
      const v = Math.hypot(dx, dz) / dt;
      if (v < DUST_SPEED || v > 80) { tr.run.fill(0); return; }
      const g = floorHeight(x, z);
      if (y - g > 0.8) { tr.run.fill(0); return; } // (in the air)
      const fx = dx / (v * dt), fz = dz / (v * dt), size = Math.min(2.4, 0.7 + v * 0.07) * (wid > 0 ? 1 : 0.8);
      const d = v * dt, step = Math.max(DUST_STEP, size * 0.33);
      for (let w = 0; w < wheels; w++) {
        const sd = wid > 0 ? (w % 2 ? 1 : -1) * wid / 2 : 0;
        const wa = (wid > 0 ? (w < 2 ? 1 : -1) : (w === 0 ? 1 : -1)) * along;
        const wx = x + fx * wa + fz * sd, wz = z + fz * wa - fx * sd;
        if (paved(wx, wz, state.worldSeed)) { tr.run[w] = 0; continue; }
        // (Puffs laid every `step` along the way this wheel moved this frame, each as old as when the tyre passed
        // there, so the trail is one continuous cloud whatever the speed.)
        tr.run[w] = (tr.run[w] ?? 0) + d;
        for (let n = 0; tr.run[w]! >= step && n < 12; n++) {
          tr.run[w]! -= step;
          const back = tr.run[w]!, bx = wx - fx * back, bz = wz - fz * back;
          puffDust(bx, floorHeight(bx, bz), bz, true, size, back / v);
        }
        tr.run[w] = Math.min(tr.run[w]!, step);
      }
    };
    // (Karts leave no trail: only grey puffs while drifting, from Car.tsx.)
    state.cars.forEach((c, i) => { const sp = carSpec(c.model); if (!sp.kart) one(`c${i}`, c.pos.x, c.pos.y, c.pos.z, sp.L * 0.33, sp.W * 0.8); });
    const b = state.scooter;
    if (b.id !== null && !b.fallen) one("b", b.pos.x, b.pos.y, b.pos.z, 0.65, 0);
    for (const [peer, list] of state.remoteCars) list.forEach((w, i) => { if (!w[0]) return; const sp = carSpec(w[0]); if (sp.kart) return; one(`r${peer}|${i}`, w[1], -1e9, w[3], sp.L * 0.33, sp.W * 0.8); });
    for (const [peer, rb] of state.remoteBikes) if (!rb.down) { const p = rb.obj.getWorldPosition(V); one(`rb${peer}`, p.x, p.y, p.z, 0.65, 0); }
    for (const k of tracks.keys()) if (!seen.has(k)) tracks.delete(k);
  });
  return null;
}
const V = new THREE.Vector3();
