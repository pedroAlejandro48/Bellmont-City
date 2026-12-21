import * as THREE from "three";
import { naturalHeight } from "./terrain";

// Mountains' shadows from the sun and the moon. The land's height on a coarse grid round the character (MS_N × MS_N
// cells of MS_CELL m, re-centred every block of cells) is marched toward the light: a cell is in shade where the line
// to the sun (or moon) passes under the land, softly by how far under. Worked out a little each frame (time-boxed),
// into a second buffer, and swapped in whole when done, so the picture never tears. The land's shader darkens its
// sunlight by it (terrain's `mountainShade`), and everything else is lit by how shaded the character's own spot is
// (Sky scales the sun and the moon by `mountainLightAt` at the player).

export const MS_N = 256, MS_CELL = 72;
const SPAN = MS_N * MS_CELL, SNAP = 32 * MS_CELL, MAX_REACH = 7000;

const data = new Uint8Array(MS_N * MS_N).fill(255);
export const mountainTex = new THREE.DataTexture(data, MS_N, MS_N, THREE.RedFormat, THREE.UnsignedByteType);
mountainTex.magFilter = THREE.LinearFilter; mountainTex.minFilter = THREE.LinearFilter;
mountainTex.wrapS = mountainTex.wrapT = THREE.ClampToEdgeWrapping;
mountainTex.needsUpdate = true;
/** (x0, z0, 1 / span, on): where the picture lies in the world. */
export const mountainGrid = new THREE.Vector4(0, 0, 1 / SPAN, 0);
/** How much the sun and moon were scaled for everything (the character's own shade, Sky): the land undoes it. */
export const mountainSelf = { value: 1 };

let seed = NaN;
// Heights: the grid in use and one being filled for a new centre.
let H: Float32Array | null = null, hx0 = 0, hz0 = 0, hMax = 0;
let job: { H: Float32Array; x0: number; z0: number; row: number; max: number; seed: number } | null = null;
// Shade being worked out for a light direction.
let sJob: { out: Uint8Array; row: number; dx: number; dz: number; rise: number; x0: number; z0: number; H: Float32Array; max: number } | null = null;
let lastDir = new THREE.Vector3(0, -1, 0), dirty = true;

function heightAt(G: Float32Array, fx: number, fz: number) {
  // (fx, fz in cells from the grid's corner; clamped bilinear.)
  const i = Math.max(0, Math.min(MS_N - 1.001, fx)), j = Math.max(0, Math.min(MS_N - 1.001, fz));
  const i0 = i | 0, j0 = j | 0, a = i - i0, b = j - j0, k = j0 * MS_N + i0;
  return (G[k]! * (1 - a) + G[k + 1]! * a) * (1 - b) + (G[k + MS_N]! * (1 - a) + G[k + MS_N + 1]! * a) * b;
}

/** How lit (0..1) the land at (x, z) is by the sun or moon now (1 off the grid). */
export function mountainLightAt(x: number, z: number) {
  if (!mountainGrid.w) return 1;
  const fx = (x - mountainGrid.x) / MS_CELL - 0.5, fz = (z - mountainGrid.y) / MS_CELL - 0.5;
  if (fx < 0 || fz < 0 || fx > MS_N - 1 || fz > MS_N - 1) return 1;
  const i0 = Math.min(MS_N - 2, fx | 0), j0 = Math.min(MS_N - 2, fz | 0), a = fx - i0, b = fz - j0, k = j0 * MS_N + i0;
  return ((data[k]! * (1 - a) + data[k + 1]! * a) * (1 - b) + (data[k + MS_N]! * (1 - a) + data[k + MS_N + 1]! * a) * b) / 255;
}

/** Works on the grid for up to `ms` milliseconds: called every frame with where the character is and the direction
 * toward the sun (day) or the moon (night). */
export function stepMountainShadow(px: number, pz: number, dir: THREE.Vector3, worldSeed: number, ms = 1.5) {
  const t0 = performance.now();
  const cx = Math.round(px / SNAP) * SNAP, cz = Math.round(pz / SNAP) * SNAP;
  const x0 = cx - SPAN / 2, z0 = cz - SPAN / 2;
  if (worldSeed !== seed) { seed = worldSeed; H = null; job = null; sJob = null; mountainGrid.w = 0; dirty = true; }
  // A new centre: fill its heights (the old shade stays meanwhile).
  if ((!H || x0 !== hx0 || z0 !== hz0) && (!job || job.x0 !== x0 || job.z0 !== z0)) job = { H: new Float32Array(MS_N * MS_N), x0, z0, row: 0, max: 0, seed };
  while (job && performance.now() - t0 < ms) {
    const j = job.row, z = job.z0 + (j + 0.5) * MS_CELL;
    for (let i = 0; i < MS_N; i++) { const h = Math.max(-10, naturalHeight(job.x0 + (i + 0.5) * MS_CELL, z)); job.H[j * MS_N + i] = h; if (h > job.max) job.max = h; }
    if (++job.row >= MS_N) { H = job.H; hx0 = job.x0; hz0 = job.z0; hMax = job.max; job = null; dirty = true; sJob = null; }
  }
  if (!H) return;
  // The light moved enough (or new heights): start again for the new direction.
  if (dirty || dir.angleTo(lastDir) > 0.006) {
    if (!sJob || dirty || dir.angleTo(lastDir) > 0.02) {
      lastDir.copy(dir); dirty = false;
      const hl = Math.hypot(dir.x, dir.z) || 1e-6, ly = Math.max(0.03, dir.y);
      sJob = { out: new Uint8Array(MS_N * MS_N), row: 0, dx: dir.x / hl, dz: dir.z / hl, rise: ly / hl, x0: hx0, z0: hz0, H, max: hMax };
    }
  }
  while (sJob && performance.now() - t0 < ms) {
    const s = sJob, G = s.H, j = s.row, step = 1.25, stepM = step * MS_CELL;
    for (let i = 0; i < MS_N; i++) {
      const h0 = G[j * MS_N + i]! + 6;
      let lit = 1, fx = i, fz = j;
      for (let k = 1; ; k++) {
        fx += s.dx * step; fz += s.dz * step;
        if (fx < 0 || fz < 0 || fx > MS_N - 1 || fz > MS_N - 1) break;
        const d = k * stepM; if (d > MAX_REACH) break;
        const ray = h0 + s.rise * d;
        if (ray > s.max) break;
        // (Soft: fully dark 20 m + 1.5% of the distance under the land, a gradient up to there.)
        const under = (ray - heightAt(G, fx, fz)) / (20 + 0.015 * d);
        if (under < lit) { lit = under; if (lit <= 0) { lit = 0; break; } }
      }
      s.out[j * MS_N + i] = Math.round(Math.max(0, lit) * 255);
    }
    if (++s.row >= MS_N) {
      data.set(s.out); mountainTex.needsUpdate = true;
      mountainGrid.set(s.x0, s.z0, 1 / SPAN, 1);
      sJob = null;
    }
  }
}

/** Makes a lit material's sunlight and moonlight (its directional lights) follow the mountains' shade at each pixel.
 * Call inside onBeforeCompile with the world position's expression available in the fragment shader as `wp` (a vec3
 * varying name). */
export function mountainShade(sh: { uniforms: Record<string, THREE.IUniform>; fragmentShader: string }, wp: string) {
  sh.uniforms["uMtn"] = { value: mountainTex };
  sh.uniforms["uMtnGrid"] = { value: mountainGrid };
  sh.uniforms["uMtnSelf"] = mountainSelf;
  const begin = THREE.ShaderChunk.lights_fragment_begin.replace(
    "getDirectionalLightInfo( directionalLight, directLight );",
    "getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= mtnK;",
  );
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform sampler2D uMtn;\nuniform vec4 uMtnGrid;\nuniform float uMtnSelf;")
    .replace("#include <lights_fragment_begin>", `float mtnK = uMtnGrid.w > 0.5 ? texture2D(uMtn, (${wp}.xz - uMtnGrid.xy) * uMtnGrid.z).r : 1.0;\nmtnK = mtnK * mtnK * (3.0 - 2.0 * mtnK) / uMtnSelf;\n${begin}`);
}

/** The same for any plain lit material (the country roads): its world position is passed to the fragment shader. */
export function shadeByMountains<M extends THREE.Material>(m: M, key: string): M {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vMtnW;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMtnW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vMtnW;");
    mountainShade(sh, "vMtnW");
  };
  m.customProgramCacheKey = () => `mtn-${key}`;
  return m;
}
