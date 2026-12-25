import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BUILDING_ENTRANCE, SIDEWALK_H, blockIndex, buildingLayout, openGroundFloor, type Building } from "./config";
import { onForget, shapeOnce, smallNormals } from "./gpuOnly";
import { useModelParts, weldedParts } from "./models";
import type { GameState } from "./state";

/**
 * The ordinary buildings near the character as Blender models (city.glb): each building is its look's shop floor,
 * as many 3 m floors as it has, and its roof top, stacked in Blender's 13 m reference frame and scaled to its real
 * sides; every building near is merged into one mesh per material (rebuilt when the character changes block).
 * Lit windows differ per floor and building: each floor's panes move by whole cells of the lit-window map.
 * Farther buildings stay the plain boxes City draws with the same look's Blender-painted pictures.
 */
const REF = 13, FLOOR = 3;
export const isNearBuilding = (b: Building) => b.venue !== "apartments";

function hash(x: number) { let h = Math.imul(Math.floor(x * 7919) ^ 0x9e3779b9, 2654435761); h ^= h >>> 15; return (h >>> 0) / 4294967296; }

type Part = { geometry: THREE.BufferGeometry; key: string; mat: THREE.Material };
/** One block's buildings, merged per material (built once, kept while near). */
type BlockBuild = { key: string; parts: Part[]; buildings: string[] };
const buildingKey = (b: Building) => `${b.x}:${b.z}`;
/** Built blocks, by block and buildings (so another world's block is never reused). */
const CACHE = new Map<string, BlockBuild>();
onForget(() => CACHE.clear());
/** Blocks kept beyond those wanted (driving back and forth doesn't rebuild them). */
const SPARE = 12;
/** The glowing windows' material copies, shared by every block. */
const MATS = new Map<string, THREE.Material>();
const matFor = (key: string, base: THREE.Material) => {
  let m = MATS.get(key);
  if (!m) {
    if (key.startsWith("glass") || key.startsWith("shopglass")) {
      const c = (base as THREE.MeshStandardMaterial).clone();
      if (key === "shopglass_off") c.emissive.set("#000000");
      m = c;
    } else m = base;
    MATS.set(key, m);
  }
  return m;
};

function buildBlock(buildings: Building[]): Part[] {
  const by = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const m = new THREE.Matrix4(), rot = new THREE.Matrix4(), sc = new THREE.Matrix4();
  const add = (node: string, world: THREE.Matrix4, glassShift: [number, number] | null, lit: boolean) => {
    for (const p of weldedParts("city", node) ?? []) {
      const g = p.geometry.clone().applyMatrix4(world);
      const glass = p.name.startsWith("glass");
      if (glass && glassShift) {
        const uv = g.getAttribute("uv") as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + glassShift[0], uv.getY(i) + glassShift[1]);
      }
      const key = p.name === "shopglass" && !lit ? "shopglass_off" : p.name;
      let e = by.get(key);
      if (!e) { e = { mat: p.material, geos: [] }; by.set(key, e); }
      e.geos.push(g);
    }
  };
  for (const b of buildings) {
    const L = buildingLayout(b), sx = (L.swap ? b.d : b.w) / REF, sz = (L.swap ? b.w : b.d) / REF;
    const style = L.style, v = b.variant;
    rot.makeRotationY(L.rot); sc.makeScale(sx, 1, sz);
    const at = (y: number) => new THREE.Matrix4().makeTranslation(b.x, SIDEWALK_H + y, b.z).multiply(rot).multiply(sc);
    const open = openGroundFloor(b);
    // (The door is on the world-x or world-z street face; in the turned frame that's local +x unless swapped.)
    const doorLocal = (L.door === "x") !== L.swap ? "x" : "z";
    if (!open) add(`bld${v}_ground_${doorLocal}`, at(0), null, L.groundLit);
    // (Bell Mall draws its own upstairs walls with real windows: Mall.tsx MallShell. Only its roof is the kit's.)
    const floors = b.venue === "clothing" ? 0 : Math.round((b.h - BUILDING_ENTRANCE.floorHeight) / FLOOR);
    const seed = hash(b.x * 3.1 + b.z * 1.7);
    for (let k = 0; k < floors; k++) {
      const cu = Math.floor(seed * 8 + k * 3) % 8, cv = Math.floor(seed * 64 + k * 5) % 8;
      add(`bld${v}${style}_floor`, at(BUILDING_ENTRANCE.floorHeight + k * FLOOR), [cu / 8, cv / 8], true);
    }
    add(`bld${v}${style}_top`, at(b.h), null, true);
    if (!open && L.backDoor) {
      const w = b.w, d = b.d;
      if (L.backDoor === "x") m.makeTranslation(b.x - L.sx * (w / 2), SIDEWALK_H, b.z + L.sz * d * 0.25).multiply(new THREE.Matrix4().makeRotationY(-L.sx * Math.PI / 2));
      else m.makeTranslation(b.x + L.sx * w * 0.25, SIDEWALK_H, b.z - L.sz * (d / 2)).multiply(new THREE.Matrix4().makeRotationY(L.sz === 1 ? Math.PI : 0));
      add("backDoor", m.clone(), null, true);
    }
  }
  const out: Part[] = [];
  for (const [key, { mat, geos }] of by) {
    const g = mergeGeometries(geos);
    geos.forEach((x) => x.dispose());
    if (g) { g.computeBoundingSphere(); g.computeBoundingBox(); out.push({ geometry: shapeOnce(smallNormals(g)), key, mat: matFor(key, mat) }); }
  }
  return out;
}

/**
 * `buildings`: the ones that should be Blender models (within DETAIL_BLOCKS of the character). They're built a
 * block at a time — the nearest missing block each frame, so crossing into a new block never stalls a frame — and
 * each block is its own meshes, so blocks out of the camera's view aren't drawn. `onReady` gets the buildings
 * whose block is built (City draws the others as plain boxes until then).
 */
export function NearBuildings({ buildings, state, onReady }: { buildings: Building[]; state: GameState; onReady?: (keys: Set<string>) => void }) {
  const ready = useModelParts("city", "backDoor") !== null;
  // The wanted blocks, each with its buildings (only the Blender ones).
  const wanted = useMemo(() => {
    const blocks = new Map<string, Building[]>();
    for (const b of buildings) {
      if (!isNearBuilding(b)) continue;
      const k = `${blockIndex(b.x)},${blockIndex(b.z)}`;
      let l = blocks.get(k); if (!l) { l = []; blocks.set(k, l); } l.push(b);
    }
    return [...blocks].map(([bk, list]) => ({ key: `${bk}|${list.map(buildingKey).sort().join(";")}`, list, x: list[0]!.x, z: list[0]!.z }));
  }, [buildings]);
  const [shown, setShown] = useState<BlockBuild[]>([]);
  const lastReady = useRef("");
  useFrame(() => {
    if (!ready) return;
    const missing = wanted.filter((w) => !CACHE.has(w.key));
    let changed = false;
    if (missing.length) {
      // (The nearest missing block first; one a frame.)
      const p = state.pos;
      missing.sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z));
      const w = missing[0]!;
      CACHE.set(w.key, { key: w.key, parts: buildBlock(w.list), buildings: w.list.map(buildingKey) });
      changed = true;
      // (Shown together once every missing block is built: each change re-lays the whole city's plain buildings in
      // City, so showing them one by one made a run of slow frames every time a new row of blocks came near.)
      if (missing.length > 1) return;
    }
    const now = wanted.map((w) => CACHE.get(w.key)).filter((x): x is BlockBuild => !!x);
    const sig = now.map((b) => b.key).join("/");
    if (changed || sig !== lastReady.current) {
      lastReady.current = sig;
      setShown(now);
      onReady?.(new Set(now.flatMap((b) => b.buildings)));
      // (Old blocks beyond the spares are let go.)
      const keep = new Set(wanted.map((w) => w.key));
      const extra = [...CACHE.keys()].filter((k) => !keep.has(k));
      for (const k of extra.slice(0, Math.max(0, extra.length - SPARE))) { CACHE.get(k)?.parts.forEach((p) => p.geometry.dispose()); CACHE.delete(k); }
    }
  });
  useFrame(() => {
    const d = state.darkness;
    for (const [k, mt] of MATS) if (k.startsWith("glass")) (mt as THREE.MeshStandardMaterial).emissiveIntensity = d * 1.3;
      else if (k === "shopglass") (mt as THREE.MeshStandardMaterial).emissiveIntensity = d * 1.1;
  });
  return <group name="perf:nearbuildings">{shown.map((b) => <group key={b.key}>{b.parts.map((p) => <mesh key={p.key} geometry={p.geometry} material={p.mat} castShadow receiveShadow />)}</group>)}</group>;
}
