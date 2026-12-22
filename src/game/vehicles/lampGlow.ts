// Glows round a vehicle's lamps: a soft white halo round each headlight (and roof lamp) while the lights are on, a
// red one round each brake light while braking. Found from the lamp meshes themselves (their vertices clustered
// into lamps), so they work on any model — code-built or Blender, cars, bikes, buses and trucks.

import * as THREE from "three";

function glowTexture(r: number, g: number, b: number) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 64;
  const x = cv.getContext("2d")!, gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, `rgba(${r},${g},${b},.9)`); gr.addColorStop(0.25, `rgba(${r},${g},${b},.45)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`);
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}
let white: THREE.Texture | null = null, red: THREE.Texture | null = null;
/** A glow sprite material: white (headlights) or red (brake lights); opacity 0 = off. */
export function glowMaterial(kind: "white" | "red") {
  const map = kind === "white" ? (white ??= glowTexture(255, 250, 235)) : (red ??= glowTexture(255, 0, 0));
  return new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false, blending: kind === "white" ? THREE.AdditiveBlending : THREE.NormalBlending });
}

const v = new THREE.Vector3(), inv = new THREE.Matrix4();
/**
 * Puts a glow sprite (`mat`, `size` metres) on every lamp of `root`: the meshes `isLamp` picks, their vertices
 * grouped into lamps `join` metres apart. Each sprite sits on its lamp's parent (so it turns with a steered fork)
 * a little out from the vehicle's middle. Returns the sprites (userData.lampGlow).
 */
export function addLampGlows(root: THREE.Object3D, isLamp: (m: THREE.Mesh) => boolean, mat: THREE.SpriteMaterial, size: number | ((p: THREE.Vector3) => number), join = 0.22, out = 0.05) {
  root.updateMatrixWorld(true);
  const rootInv = inv.copy(root.matrixWorld).invert().clone();
  const clusters: { sum: THREE.Vector3; n: number; owner: THREE.Object3D; min: THREE.Vector3; max: THREE.Vector3 }[] = [];
  const box = new THREE.Box3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !isLamp(m)) return;
    const pos = m.geometry.getAttribute("position");
    if (!pos) return;
    // Each lamp is a piece of its own: vertices joined by triangles (or standing on the same spot) are one lamp,
    // so lamps close together (a roof bar's) never melt into one glow between them.
    const parent = new Int32Array(pos.count).map((_, i) => i);
    const find = (i: number): number => { while (parent[i] !== i) { parent[i] = parent[parent[i]!]!; i = parent[i]!; } return i; };
    const join2 = (a: number, b: number) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
    const idx = m.geometry.getIndex();
    const tris = idx ? idx.count : pos.count;
    for (let t = 0; t + 2 < tris; t += 3) {
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      join2(i0, i1); join2(i1, i2);
    }
    const spot = new Map<string, number>();
    for (let i = 0; i < pos.count; i++) {
      const k = `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
      const j = spot.get(k); if (j === undefined) spot.set(k, i); else join2(i, j);
    }
    const byRoot = new Map<number, (typeof clusters)[number]>();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).applyMatrix4(rootInv);
      const r = find(i);
      let c = byRoot.get(r);
      if (!c) { c = { sum: new THREE.Vector3(), n: 0, owner: m.parent ?? root, min: v.clone(), max: v.clone() }; byRoot.set(r, c); clusters.push(c); }
      c.sum.add(v); c.n++; c.min.min(v); c.max.max(v);
    }
  });
  // Pieces of one lamp (a lens and its rim, pieces touching) or very close together count as one.
  const near = (a: (typeof clusters)[number], b: (typeof clusters)[number]) => {
    if (a.owner !== b.owner) return false;
    const gap = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x, a.min.y - b.max.y, b.min.y - a.max.y, a.min.z - b.max.z, b.min.z - a.max.z);
    return gap < 0.03 || a.sum.clone().divideScalar(a.n).distanceTo(b.sum.clone().divideScalar(b.n)) < join * 0.5;
  };
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < clusters.length && !merged; i++) for (let j = i + 1; j < clusters.length && !merged; j++) {
      const a = clusters[i]!, b = clusters[j]!;
      if (!near(a, b)) continue;
      a.sum.add(b.sum); a.n += b.n; a.min.min(b.min); a.max.max(b.max); clusters.splice(j, 1); merged = true;
    }
  }
  if (!clusters.length) return [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; if (b) box.union(b.clone().applyMatrix4(m.matrixWorld).applyMatrix4(rootInv)); } });
  const mid = box.getCenter(new THREE.Vector3());
  const sprites: THREE.Sprite[] = [];
  for (const c of clusters) {
    const p = c.sum.divideScalar(c.n), d = new THREE.Vector3(p.x - mid.x, 0, p.z - mid.z);
    if (d.lengthSq() > 1e-6) p.addScaledVector(d.normalize(), out);
    const s = new THREE.Sprite(mat); s.scale.setScalar(typeof size === "number" ? size : size(p)); s.userData["lampGlow"] = true; s.renderOrder = 2;
    // (Into the lamp's own parent's frame.)
    p.applyMatrix4(root.matrixWorld); c.owner.updateMatrixWorld(true); p.applyMatrix4(new THREE.Matrix4().copy(c.owner.matrixWorld).invert());
    s.position.copy(p); c.owner.add(s); sprites.push(s);
  }
  return sprites;
}

/** How strong a headlight's glow is with the lights on, by how dark it is (0 = off). */
export const headGlowOpacity = (on: boolean, dark: number) => (on ? 0.8 + dark * 0.2 : 0);
