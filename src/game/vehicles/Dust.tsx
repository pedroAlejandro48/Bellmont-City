// Tyre dust (drifting): a puff left where a tyre is, every DUST_EVERY seconds while it slides — grey on paved roads,
// light brown on dirt. Each stays where it was made (it doesn't drift away), swelling a little, and fades out over
// DUST_LIFE seconds. A fixed pool of sprites (always mounted, so nothing is ever built mid-game).

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

export const DUST_EVERY = 0.2, DUST_LIFE = 2;
const POOL = 160;
const GREY = new THREE.Color("#a9a9a6"), BROWN = new THREE.Color("#c7a77a");

type Puff = { sprite: THREE.Sprite; mat: THREE.SpriteMaterial; born: number; size: number };
const queue: { x: number; y: number; z: number; dirt: boolean; size: number }[] = [];
/** Leaves a puff of dust at (x, y, z) — y the ground's height — brown on dirt, grey on the road. */
export function puffDust(x: number, y: number, z: number, dirt: boolean, size = 1.3) { if (queue.length < 64) queue.push({ x, y, z, dirt, size }); }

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
      p.born = t; p.size = q.size * (0.85 + Math.random() * 0.3);
      p.sprite.position.set(q.x + (Math.random() - 0.5) * 0.2, q.y + q.size * 0.32, q.z + (Math.random() - 0.5) * 0.2);
      p.mat.color.copy(q.dirt ? BROWN : GREY); p.mat.rotation = Math.random() * Math.PI * 2;
      p.sprite.visible = true;
    }
    for (const p of puffs) {
      if (!p.sprite.visible) continue;
      const age = t - p.born;
      if (age >= DUST_LIFE) { p.sprite.visible = false; p.mat.opacity = 0; continue; }
      const k = age / DUST_LIFE;
      p.mat.opacity = 0.75 * (1 - k) * Math.min(1, age * 8);
      p.sprite.scale.setScalar(p.size * (1 + k * 0.9));
    }
  });
  return <>{puffs.map((p, i) => <primitive key={i} object={p.sprite} />)}</>;
}
