/**
 * Models made in Blender (blender/*.py → public/models/<name>.glb, meshopt-compressed with WebP textures).
 * They're all fetched while the loading sign is up (preloadModels, started as soon as this module loads), so by
 * the time the world shows every one of them is ready and `useModel` hands out a copy at once.
 *
 * Copies share their geometry and materials with the loaded original; every mesh casts and receives shadows
 * (the shadow passes' own checks still decide what really casts). Named nodes are kept, so code can find the
 * parts it moves (`part(obj, "lid")`).
 */
import { useMemo, useSyncExternalStore } from "react";
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { simplifierReady } from "./mergeModel";

/** Every model the game uses (file names in public/models, without .glb). */
export const MODELS = ["street", "city", "park", "apt", "storefront", "lot", "roads", "garage", "lift", "stairs", "roof", "aptkit", "rkit", "vkit", "lifekit", "kitkit", "ware", "gearkit", "foodpack", "dishes", "doors", "fixtures", "bed", "counter", "oven", "table", "chair", "couch", "tvTable", "tv", "desk", "closet", "trash", "lamp", "venues", "restaurant", "items", "streetprops", "bus", "truck", "trailer", "scooter", "kitchen", "shop", "stickman", "mall",
  "car_metro", "car_avenue", "car_brisa", "car_dune", "car_haul", "car_regent", "car_summit", "car_trailhawk", "car_vento", "car_apex", "car_buggy", "kart",
  "bike_corsa", "bike_ridge", "bike_vandal", "bike_strada"] as const;
export type ModelName = (typeof MODELS)[number];

type Loaded = { scene: THREE.Group; clips: THREE.AnimationClip[] };
const loaded = new Map<string, Loaded>();
const pending = new Map<string, Promise<Loaded | null>>();
const listeners = new Set<() => void>();
let loader: GLTFLoader | null = null;
let version = 0;

function getLoader() {
  if (!loader) { loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); }
  return loader;
}

/** Identical materials from different files (every car's "trim"…) become one object, so the shapes using them can
 * be merged into one draw (bakeStatic groups by material) — what a material looks like decides it, not which file. */
const sameMats = new Map<string, THREE.Material>();
function matKey(mt: THREE.Material) {
  const s = mt as THREE.MeshPhysicalMaterial, hex = (c?: THREE.Color) => (c ? c.getHexString() : "");
  const tex = [s.map, s.normalMap, s.roughnessMap, s.metalnessMap, s.emissiveMap, s.alphaMap, s.aoMap].map((t) => t?.uuid ?? "").join(",");
  return [mt.name.replace(/\.\d+$/, ""), mt.type, hex(s.color), s.roughness, s.metalness, hex(s.emissive), s.emissiveIntensity, mt.transparent, mt.opacity,
    mt.side, mt.alphaTest, mt.depthWrite, s.flatShading, s.vertexColors, s.transmission, s.clearcoat, tex].join("|");
}
function shareMat(mt: THREE.Material) {
  const k = matKey(mt), have = sameMats.get(k);
  if (have) return have;
  sameMats.set(k, mt); return mt;
}

function prepare(g: GLTF): Loaded {
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.material = Array.isArray(m.material) ? m.material.map(shareMat) : shareMat(m.material);
    m.castShadow = !m.userData["noShadow"]; m.receiveShadow = true;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mt of mats) {
      // Blender's base colour textures are sRGB; give everything the game's usual env reflection strength.
      const s = mt as THREE.MeshStandardMaterial;
      if (s.map) s.map.anisotropy = 4;
      s.userData["shared"] = true;
    }
    m.geometry.userData["shared"] = true;
  });
  return { scene: g.scene, clips: g.animations };
}

export function loadModel(name: string): Promise<Loaded | null> {
  const have = loaded.get(name);
  if (have) return Promise.resolve(have);
  let p = pending.get(name);
  if (!p) {
    const url = `${import.meta.env.BASE_URL}models/${name}.glb`;
    p = getLoader().loadAsync(url).then((g) => {
      const l = prepare(g);
      loaded.set(name, l); version++;
      listeners.forEach((f) => f());
      return l;
    }).catch((e) => { console.warn("model", name, e); pending.delete(name); return null; });
    pending.set(name, p);
  }
  return p;
}

let all: Promise<unknown> | null = null;
/** Starts (once) fetching every model; resolves when all are in (or failed). */
export function preloadModels() { return all ??= Promise.all([...MODELS.map((n) => loadModel(n)), simplifierReady.then(() => { simplifierIn = true; version++; listeners.forEach((f) => f()); })]); }
let simplifierIn = false;
/** How many of the models are in, 0..1 (the loading bar). */
export function modelsProgress() { return loaded.size / MODELS.length; }
export function modelsLoaded() { return simplifierIn && MODELS.every((n) => loaded.has(n)); }
export function modelReady(name: string) { return loaded.has(name); }
export function onModels(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }

/** A fresh copy of a loaded model (shared geometry/materials), or null while it's still coming. */
export function cloneModel(name: string): THREE.Object3D | null {
  const l = loaded.get(name);
  return l ? l.scene.clone(true) : null;
}
/** The loaded file itself (shared: never change it). */
export function modelScene(name: string): THREE.Group | null { return loaded.get(name)?.scene ?? null; }
export function modelClips(name: string) { return loaded.get(name)?.clips ?? []; }

/** React: a copy of the model for this component, made once it's loaded. */
export function useModel(name: string): THREE.Object3D | null {
  const v = useSyncExternalStore(onModels, () => version);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => cloneModel(name), [name, loaded.has(name) ? 1 : v]);
}

/** The named part of a model copy (Blender object name; "." in names becomes "_" in glTF). */
export function part(root: THREE.Object3D, name: string): THREE.Object3D | null {
  return root.getObjectByName(name) ?? null;
}

// Start fetching right away: the models download while the page and the city are being built.
if (typeof window !== "undefined") void preloadModels();

/** A plain float copy of a geometry's position/normal/uv (meshopt stores them as normalized integers, which
 * can't take a transform). */
function floatCopy(src: THREE.BufferGeometry) {
  const g = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"]) {
    const a = src.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!a) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  if (src.index) g.setIndex(Array.from(src.index.array));
  return g;
}

const floats = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry>();
/** A model's geometry as plain floats (cached per source): for parts code moves into its own groups, merges or bakes. */
export function plainGeometry(src: THREE.BufferGeometry): THREE.BufferGeometry {
  let g = floats.get(src);
  if (!g) { g = floatCopy(src); g.computeBoundingSphere(); g.computeBoundingBox(); g.userData["shared"] = true; floats.set(src, g); }
  return g;
}

export type ModelPart = { geometry: THREE.BufferGeometry; material: THREE.Material; name: string };
const partsCache = new Map<string, ModelPart[]>();
/**
 * A loaded model — or one named part of a group file (`node`) — as one geometry per material, every transform
 * below it baked in (in the part's own frame) — for InstancedMesh scenery (trees, benches, lamp posts…): one draw
 * per material for every copy in the city. `name` is the Blender material's name, so code can swap its own
 * (animated) material in for one part.
 */
export function modelParts(file: string, node?: string): ModelPart[] | null {
  const key = node ? `${file}#${node}` : file;
  const have = partsCache.get(key);
  if (have) return have;
  const l = loaded.get(file);
  if (!l) return null;
  l.scene.updateMatrixWorld(true);
  const root = node ? l.scene.getObjectByName(node) : l.scene;
  if (!root) { console.warn("no part", key); return null; }
  const inv = root.matrixWorld.clone().invert();
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    const g = floatCopy(m.geometry).applyMatrix4(inv.clone().multiply(m.matrixWorld));
    if (!g.getAttribute("uv")) g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
    const list = by.get(m.material) ?? [];
    list.push(g.index ? g.toNonIndexed() : g);
    by.set(m.material, list);
  });
  const out = [...by].map(([material, gs]) => ({ geometry: mergeGeometries(gs) ?? gs[0]!, material, name: material.name }));
  for (const p of out) { p.geometry.computeBoundingSphere(); p.geometry.userData["shared"] = true; }
  partsCache.set(key, out);
  return out;
}
const welded = new Map<string, ModelPart[]>();
/** modelParts with shared corners stored once (half the size), for shapes stacked by the hundred. */
export function weldedParts(file: string, node: string): ModelPart[] | null {
  const key = `${file}#${node}`, have = welded.get(key); if (have) return have;
  const parts = modelParts(file, node); if (!parts) return null;
  const out = parts.map((p) => ({ ...p, geometry: mergeVertices(p.geometry, 1e-5) }));
  welded.set(key, out);
  return out;
}
/** All of a part's shapes as one geometry (whatever their materials), or only those of one material. */
export function partGeometry(file: string, node: string, material?: string): THREE.BufferGeometry | null {
  const parts = modelParts(file, node);
  if (!parts) return null;
  const key = `${file}#${node}@${material ?? "*"}`;
  const have = geoCache.get(key);
  if (have) return have;
  const pick = parts.filter((p) => !material || p.name === material);
  if (!pick.length) return null;
  const g = pick.length === 1 ? pick[0]!.geometry : mergeGeometries(pick.map((p) => p.geometry))!;
  g.userData["shared"] = true;
  geoCache.set(key, g);
  return g;
}
const geoCache = new Map<string, THREE.BufferGeometry>();
/** A part's Blender material by name (shared: clone it before changing anything). */
export function partMaterial(file: string, node: string, material: string): THREE.Material | null {
  return modelParts(file, node)?.find((p) => p.name === material)?.material ?? null;
}

/** React: modelParts, once the file is in. */
export function useModelParts(file: string, node?: string) {
  const v = useSyncExternalStore(onModels, () => version);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => modelParts(file, node), [file, node, loaded.has(file) ? 1 : v]);
}
/** React: partGeometry, once the file is in. */
export function usePartGeometry(file: string, node: string, material?: string) {
  const v = useSyncExternalStore(onModels, () => version);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => partGeometry(file, node, material), [file, node, material, loaded.has(file) ? 1 : v]);
}
