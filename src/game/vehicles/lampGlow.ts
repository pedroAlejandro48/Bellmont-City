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
  const clusters: { sum: THREE.Vector3; n: number; owner: THREE.Object3D }[] = [];
  const box = new THREE.Box3();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !isLamp(m)) return;
    const pos = m.geometry.getAttribute("position");
    if (!pos) return;
    const step = Math.max(1, Math.floor(pos.count / 400));
    for (let i = 0; i < pos.count; i += step) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).applyMatrix4(rootInv);
      let c = clusters.find((k) => k.owner === m.parent && k.sum.clone().divideScalar(k.n).distanceTo(v) < join);
      if (!c) { c = { sum: new THREE.Vector3(), n: 0, owner: m.parent ?? root }; clusters.push(c); }
      c.sum.add(v); c.n++;
    }
  });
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
export const headGlowOpacity = (on: boolean, dark: number) => (on ? 0.45 + dark * 0.5 : 0);
