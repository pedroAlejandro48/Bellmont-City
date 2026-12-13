import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BUILDING_ENTRANCE, SIDEWALK_H, buildingLayout, openGroundFloor, type Building } from "./config";
import { modelParts, useModelParts } from "./models";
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

export function NearBuildings({ buildings, state }: { buildings: Building[]; state: GameState }) {
  const ready = useModelParts("city", "backDoor") !== null;
  const built = useMemo(() => {
    if (!ready) return null;
    const by = new Map<string, { mat: THREE.Material; geos: THREE.BufferGeometry[] }>();
    const m = new THREE.Matrix4(), rot = new THREE.Matrix4(), sc = new THREE.Matrix4();
    const add = (node: string, world: THREE.Matrix4, glassShift: [number, number] | null, lit: boolean) => {
      for (const p of modelParts("city", node) ?? []) {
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
      if (!isNearBuilding(b)) continue;
      const L = buildingLayout(b), sx = (L.swap ? b.d : b.w) / REF, sz = (L.swap ? b.w : b.d) / REF;
      const style = L.style, v = b.variant;
      rot.makeRotationY(L.rot); sc.makeScale(sx, 1, sz);
      const at = (y: number) => new THREE.Matrix4().makeTranslation(b.x, SIDEWALK_H + y, b.z).multiply(rot).multiply(sc);
      const open = openGroundFloor(b);
      // (The door is on the world-x or world-z street face; in the turned frame that's local +x unless swapped.)
      const doorLocal = (L.door === "x") !== L.swap ? "x" : "z";
      if (!open) add(`bld${v}_ground_${doorLocal}`, at(0), null, L.groundLit);
      const floors = Math.round((b.h - BUILDING_ENTRANCE.floorHeight) / FLOOR);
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
    const out: { geometry: THREE.BufferGeometry; key: string; mat: THREE.Material }[] = [];
    for (const [key, { mat, geos }] of by) {
      const g = mergeGeometries(geos);
      geos.forEach((x) => x.dispose());
      if (g) { g.computeBoundingSphere(); out.push({ geometry: g, key, mat }); }
    }
    return out;
  }, [buildings, ready]);
  useEffect(() => () => built?.forEach((p) => p.geometry.dispose()), [built]);
  // Materials: the windows and the shop glass glow at night (copies — the loaded ones are shared).
  const mats = useMemo(() => {
    const map = new Map<string, THREE.Material>();
    for (const p of built ?? []) {
      if (map.has(p.key)) continue;
      if (p.key.startsWith("glass") || p.key.startsWith("shopglass")) {
        const c = (p.mat as THREE.MeshStandardMaterial).clone();
        if (p.key === "shopglass_off") c.emissive.set("#000000");
        map.set(p.key, c);
      } else map.set(p.key, p.mat);
    }
    return map;
  }, [built]);
  useFrame(() => {
    const d = state.darkness;
    for (const [k, mt] of mats) if (k.startsWith("glass")) (mt as THREE.MeshStandardMaterial).emissiveIntensity = d * 1.3;
      else if (k === "shopglass") (mt as THREE.MeshStandardMaterial).emissiveIntensity = d * 1.1;
  });
  if (!built) return null;
  return <group name="perf:nearbuildings">{built.map((p) => <mesh key={p.key + p.geometry.uuid} geometry={p.geometry} material={mats.get(p.key) ?? p.mat} castShadow receiveShadow />)}</group>;
}
