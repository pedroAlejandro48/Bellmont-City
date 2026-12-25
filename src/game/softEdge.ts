// Pavement that fades into the ground beside it instead of being cut off by a straight line: every paved place
// (the country roads, the city's outer edge, the racing circuits' tracks and lots, both ends of the dirt road) has a
// strip along its edge drawn with the pavement's own material, whose `aEdge` goes from 0 (against the pavement: solid)
// to 1 (gone). The pavement's own grain decides where it thins out first, so it breaks up like worn asphalt with
// dirt blown over it, not like a blurred line.
import * as THREE from "three";

/** How far the fade reaches past the pavement (m), more or less: fadeWidth wanders along the edge. */
export const FADE = 1.7;
export const fadeWidth = (along: number, salt = 0) => FADE * (1 + 0.28 * Math.sin(along * 0.31 + salt) + 0.2 * Math.sin(along * 0.83 + salt * 2.3));

/** A copy of a pavement's material for its fading strip. */
export function softEdge(m: THREE.MeshStandardMaterial, key: string): THREE.MeshStandardMaterial {
  const c = m.clone(), before = m.onBeforeCompile, prevKey = m.customProgramCacheKey();
  c.transparent = true; c.depthWrite = false;
  return fadeByEdge(c, `${key}|${prevKey}`, before);
}
/** Makes a material fade out by the geometry's `aEdge` (on top of what `before` does to its shader). */
export function fadeByEdge<M extends THREE.MeshStandardMaterial>(m: M, key: string, before: THREE.Material["onBeforeCompile"] = m.onBeforeCompile): M {
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aEdge;\nvarying float vEdge;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvEdge = aEdge;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vEdge;")
      .replace("#include <map_fragment>", `#include <map_fragment>
#ifdef USE_MAP
  float edgeGrain = clamp((sampledDiffuseColor.r + sampledDiffuseColor.g + sampledDiffuseColor.b) * 1.6, 0.0, 1.0);
#else
  float edgeGrain = 0.5;
#endif
  float edgeIn = 1.0 - clamp(vEdge, 0.0, 1.0);
  diffuseColor.a *= smoothstep(0.0, 0.85, edgeIn + (edgeGrain - 0.5) * 0.7 * edgeIn * (1.0 - edgeIn) * 4.0);`);
  };
  m.customProgramCacheKey = () => `soft-${key}`;
  return m;
}
/** A strip's geometry from rows of [inner, outer] points (x, y, z) in order along the edge, facing up whichever way
 * they run; a null row breaks it. `uv` gives the pavement's own texture coordinates, so the picture carries on. */
export function edgeGeometry(rows: ([readonly [number, number, number], readonly [number, number, number]] | null)[], uv: (x: number, z: number) => readonly [number, number]) {
  const pos: number[] = [], uvs: number[] = [], edge: number[] = [], idx: number[] = [], C = 4;
  let prev = -1;
  for (const r of rows) {
    if (!r) { prev = -1; continue; }
    const base = pos.length / 3;
    for (let j = 0; j < C; j++) {
      const f = j / (C - 1), x = r[0][0] + (r[1][0] - r[0][0]) * f, y = r[0][1] + (r[1][1] - r[0][1]) * f, z = r[0][2] + (r[1][2] - r[0][2]) * f;
      pos.push(x, y, z); uvs.push(...uv(x, z)); edge.push(f);
    }
    if (prev >= 0) for (let j = 0; j < C - 1; j++) for (const t of [[prev + j, prev + j + 1, base + j], [prev + j + 1, base + j + 1, base + j]] as const) {
      const [a, b, c] = t, ax = pos[a * 3]!, az = pos[a * 3 + 2]!;
      const up = (pos[b * 3 + 2]! - az) * (pos[c * 3]! - ax) - (pos[b * 3]! - ax) * (pos[c * 3 + 2]! - az);
      if (up >= 0) idx.push(a, b, c); else idx.push(a, c, b);
    }
    prev = base;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setAttribute("aEdge", new THREE.Float32BufferAttribute(edge, 1));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
