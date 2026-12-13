import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * A model of many parts (each its own mesh, so its own draw call) baked into ONE geometry with each part's colour
 * in its vertices: the same shape, drawn in a single call with one plain material. Used for things seen from a
 * distance, where textures and separate materials make no visible difference.
 */
export function mergeColored(root: THREE.Object3D): THREE.BufferGeometry | null {
  root.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert(), local = new THREE.Matrix4();
  const parts: THREE.BufferGeometry[] = [];
  const colour = new THREE.Color();
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
    const material = (Array.isArray(o.material) ? o.material[0] : o.material) as THREE.MeshStandardMaterial | undefined;
    if (!material || material.visible === false) return;
    const source = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry;
    const position = source.getAttribute("position"), normal = source.getAttribute("normal");
    if (!position) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", position.clone());
    if (normal) g.setAttribute("normal", normal.clone());
    g.applyMatrix4(local.multiplyMatrices(inverse, o.matrixWorld));
    if (!normal) g.computeVertexNormals();
    // The part's colour (lights keep their glow colour so they still read as lights).
    colour.copy(material.color ?? new THREE.Color("#ffffff"));
    if (material.emissive && (material.emissiveIntensity ?? 0) > 0.5 && material.emissive.getHex() !== 0) colour.copy(material.emissive);
    const n = g.getAttribute("position").count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = colour.r; c[i * 3 + 1] = colour.g; c[i * 3 + 2] = colour.b; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    parts.push(g);
    if (source !== o.geometry) source.dispose();
  });
  if (!parts.length) return null;
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return merged;
}

/** Starts loading meshoptimizer's simplifier (a little WebAssembly); farShape uses it once it's in. */
let simplifier: typeof import("meshoptimizer").MeshoptSimplifier | null = null;
export const simplifierReady = import("meshoptimizer").then(async (m) => { await m.MeshoptSimplifier.ready; simplifier = m.MeshoptSimplifier; }).catch(() => undefined);

/**
 * A mergeColored shape thinned for distance: vertices with the same place and colour are joined, then
 * meshoptimizer collapses edges until the shape is within `error` × its size of the original (or `keep` of the
 * triangles are left), and flat normals are worked out again. Seen from past ~60 m it looks the same; a detailed
 * Blender car goes from ~15k triangles to a few hundred. Without the simplifier (not loaded) the shape is as given.
 */
export function farShape(g: THREE.BufferGeometry, error = 0.012, keep = 0.04): THREE.BufferGeometry {
  if (!simplifier) return g;
  const pos = g.getAttribute("position"), col = g.getAttribute("color");
  const n = pos.count, map = new Map<string, number>(), index = new Uint32Array(n);
  const P: number[] = [], C: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), r = col ? col.getX(i) : 1, gg = col ? col.getY(i) : 1, b = col ? col.getZ(i) : 1;
    const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)},${Math.round(r * 255)},${Math.round(gg * 255)},${Math.round(b * 255)}`;
    let v = map.get(k);
    if (v === undefined) { v = P.length / 3; map.set(k, v); P.push(x, y, z); C.push(r, gg, b); }
    index[i] = v;
  }
  const positions = new Float32Array(P), colours = new Float32Array(C);
  const [kept] = simplifier.simplifyWithAttributes(index, positions, 3, colours, 3, [0.4, 0.4, 0.4], null,
    Math.max(36, Math.floor(index.length * keep / 3) * 3), error, ["Prune"]);
  const out = new THREE.BufferGeometry();
  const fp = new Float32Array(kept.length * 3), fc = new Float32Array(kept.length * 3);
  for (let i = 0; i < kept.length; i++) for (let a = 0; a < 3; a++) { fp[i * 3 + a] = positions[kept[i]! * 3 + a]!; fc[i * 3 + a] = colours[kept[i]! * 3 + a]!; }
  out.setAttribute("position", new THREE.BufferAttribute(fp, 3));
  out.setAttribute("color", new THREE.BufferAttribute(fc, 3));
  out.computeVertexNormals();
  out.computeBoundingSphere(); out.computeBoundingBox();
  g.dispose();
  return out;
}
