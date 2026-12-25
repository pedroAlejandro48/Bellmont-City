import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { wallLike } from "./roomLight";
import { shapeGone, shapeOnce } from "./gpuOnly";

/**
 * Baking: a static object made of many parts (each its own mesh, so its own draw call every frame and in every
 * shadow pass) becomes ONE mesh per material — the parts' shapes fused into a single geometry in the object's
 * own frame, drawn with the very same material object, so it looks exactly the same (textures, glow, colour
 * changes made to the material all still apply) but costs one draw instead of dozens.
 *
 * Only for parts that never move relative to the object: whatever moves (doors, chairs, wheels, lids…) is left
 * out with `skip` (its whole subtree stays as it is), and so is anything that isn't a plain mesh (instanced,
 * skinned, sprites, lines, mirrors), hidden, mirrored, or drawn with several materials (a single material
 * ignores a geometry's groups, so boxes and cylinders, which have them, are fine).
 */
export type BakeOptions = {
  /** Subtrees to leave alone (moving parts). */
  skip?: ((o: THREE.Object3D) => boolean) | undefined;
  /** Take the baked parts out of the tree for good (for a template that's only ever cloned); otherwise they're hidden and `undo` brings them back. */
  remove?: boolean;
};

/** A mesh's own flags (brake light, no shadow…), without the notes the shadow passes keep on every mesh
 * (wallKey, wallLike: per mesh, and worked out again for the baked one). */
function flags(u: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(u).sort()) if (k !== "wallKey" && k !== "wallLike" && k !== "baked" && k !== "bakedWall" && k !== "name") out[k] = u[k]; // (name: glTF parts carry their Blender name — not a flag)
  return JSON.stringify(out);
}

const plainBeforeRender = THREE.Object3D.prototype.onBeforeRender;
const tmp = new THREE.Matrix4();

export function bakeStatic(root: THREE.Object3D, options: BakeOptions = {}): () => void {
  root.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const groups = new Map<string, THREE.Mesh[]>();
  const walk = (o: THREE.Object3D) => {
    if ((o !== root && !o.visible) || o.userData["noBake"] || (o !== root && options.skip?.(o))) return;
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh, g = m.geometry;
      const ok = !(m as THREE.InstancedMesh).isInstancedMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material)
        && m.onBeforeRender === plainBeforeRender && !m.morphTargetInfluences && g.getAttribute("position")
        && !Object.keys(g.morphAttributes).length && m.children.length === 0 && !shapeGone(g)
        // (Only plain shapes: a part carrying its own extra data per vertex — colours, coverage — is left as it is.)
        && Object.keys(g.attributes).every((n) => n === "position" || n === "normal" || n === "uv");
      if (ok) {
        tmp.multiplyMatrices(inverse, m.matrixWorld);
        if (tmp.determinant() > 0) {
          const attrs = ["normal", "uv"].filter((a) => g.getAttribute(a)).join(",");
          // (Walls and slabs are kept apart from the rest: on Low only they cast shadows, so a room's light stays in it.)
          const key = [wallLike(m) ? "wall" : "", (m.material as THREE.Material).uuid, m.castShadow, m.receiveShadow, m.renderOrder, m.frustumCulled, attrs, flags(m.userData)].join("|");
          (groups.get(key) ?? groups.set(key, []).get(key)!).push(m);
          return;
        }
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);

  const added: THREE.Mesh[] = [], hidden: THREE.Mesh[] = [];
  for (const parts of groups.values()) {
    if (parts.length < 2) continue;
    const geos: THREE.BufferGeometry[] = [];
    let ok = true;
    for (const m of parts) {
      const src = m.geometry, g = new THREE.BufferGeometry();
      for (const a of ["position", "normal", "uv"]) {
        const at = src.getAttribute(a) as THREE.BufferAttribute | undefined;
        if (!at) continue;
        // (Blender models' compressed attributes — normalized integers — become plain floats, which can take a transform.)
        if (at.normalized || !(at.array instanceof Float32Array) || (at as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
          const out = new Float32Array(at.count * at.itemSize);
          for (let i = 0; i < at.count; i++) for (let k = 0; k < at.itemSize; k++) out[i * at.itemSize + k] = at.getComponent(i, k);
          g.setAttribute(a, new THREE.BufferAttribute(out, at.itemSize));
        } else g.setAttribute(a, at.clone());
      }
      if (src.index) g.setIndex(new THREE.BufferAttribute(Uint32Array.from(src.index.array as ArrayLike<number>), 1));
      else { const n = src.getAttribute("position").count, idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i; g.setIndex(new THREE.BufferAttribute(idx, 1)); }
      // (A part drawing only some of its triangles keeps only those.)
      const { start, count } = src.drawRange;
      if (start > 0 || Number.isFinite(count)) { const i = g.index!; g.setIndex(new THREE.BufferAttribute((i.array as Uint32Array).slice(start, start + Math.min(count, i.count - start)), 1)); }
      g.applyMatrix4(tmp.multiplyMatrices(inverse, m.matrixWorld));
      geos.push(g);
    }
    let merged: THREE.BufferGeometry | null = null;
    try { merged = mergeGeometries(geos); } catch { ok = false; }
    geos.forEach((g) => g.dispose());
    if (!ok || !merged) continue;
    merged.computeBoundingSphere(); merged.computeBoundingBox();
    // (A template is copied later, so it keeps its numbers; one baked in place only needs them on the graphics card.)
    if (!options.remove) shapeOnce(merged);
    const first = parts[0]!, mesh = new THREE.Mesh(merged, first.material);
    mesh.name = "baked"; mesh.castShadow = first.castShadow; mesh.receiveShadow = first.receiveShadow;
    mesh.renderOrder = first.renderOrder; mesh.frustumCulled = first.frustumCulled; mesh.userData = { ...JSON.parse(flags(first.userData)), baked: true, bakedWall: wallLike(first) };
    root.add(mesh); added.push(mesh);
    for (const m of parts) {
      if (options.remove) m.removeFromParent(); else { m.visible = false; hidden.push(m); }
    }
  }
  if (import.meta.env["VITE_TRAFFIC_AUDIT"]) ((window as unknown as { __bakeLog?: unknown[] }).__bakeLog ??= []).push([root.uuid.slice(0, 4), groups.size, added.length, hidden.length]);
  return () => {
    if (import.meta.env["VITE_TRAFFIC_AUDIT"]) ((window as unknown as { __bakeLog?: unknown[] }).__bakeLog ??= []).push(["undo", root.uuid.slice(0, 4)]);
    for (const m of added) { m.removeFromParent(); m.geometry.dispose(); }
    for (const m of hidden) m.visible = true;
  };
}
