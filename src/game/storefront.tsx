// Shop and restaurant ground floors from Blender's storefront kit (storefront.glb): the wall finishes are Blender
// pictures laid at real size (2 m a repeat) over walls with the real openings cut out, and the trims round them —
// casings, sills, the plinth, a cornice band — are the kit's pieces stretched along the wall. Every wall is given in
// its own frame: x along it (a0..a1), y up, +z out of it, its face at z = 0.

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ModelPart } from "./Model";
import { modelParts, partMaterial, useModelParts } from "./models";
import type { Hole } from "./Restaurants";

/** Whether the kit has loaded (until then the old painted walls show). */
export function useStorefrontKit() { return useModelParts("storefront", "sfBar") !== null; }
export const kitReady = () => modelParts("storefront", "sfBar") !== null;

/** One of the kit's wall finishes (sf_cafe, sf_pizza, sf_fine, sf_burger, sf_stucco, sf_plinth, sf_sill). */
export const wallFinish = (name: string) => partMaterial("storefront", "sfWalls", name);
/** A city building's wall finish for its look (the upper floors' Blender wall), for plain side and back walls. */
export const cityWall = (variant: number) => partMaterial("city", `bld${variant % 4}0_floor`, `wall${variant % 4}`);

/** A wall face from a0 to a1, 0..h up, with rectangular holes cut out; UVs at half a repeat a metre. */
export function facadeGeometry(a0: number, a1: number, h: number, holes: Hole[]) {
  const hs = holes.filter((o) => o.a1 > a0 && o.a0 < a1);
  const xs = [...new Set([a0, a1, ...hs.flatMap((o) => [o.a0, o.a1]).filter((x) => x > a0 && x < a1)])].sort((p, q) => p - q);
  const ys = [...new Set([0, h, ...hs.flatMap((o) => [o.y0, o.y1]).filter((y) => y > 0 && y < h)])].sort((p, q) => p - q);
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const x0 = xs[i]!, x1 = xs[i + 1]!, y0 = ys[j]!, y1 = ys[j + 1]!, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (hs.some((o) => cx > o.a0 && cx < o.a1 && cy > o.y0 && cy < o.y1)) continue;
    const b = pos.length / 3;
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) { pos.push(x, y, 0); uv.push(x / 2, y / 2); }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function Facade({ a0, a1, h, holes = [], material, z = 0 }: { a0: number; a1: number; h: number; holes?: Hole[]; material: THREE.Material; z?: number }) {
  const geo = useMemo(() => facadeGeometry(a0, a1, h, holes), [a0, a1, h, holes]);
  useEffect(() => () => geo.dispose(), [geo]);
  return <mesh geometry={geo} material={material} position-z={z} castShadow receiveShadow />;
}

/**
 * The trims of one storefront wall: a casing round every opening in `frame`'s colour (doors from the ground),
 * a stone sill under each window, the plinth along the bottom (broken at doors), and (`band`) a cornice band.
 */
export function Trims({ a0, a1, holes, frame, band, z = 0 }: { a0: number; a1: number; holes: Hole[]; frame: THREE.Material; band?: number; z?: number }) {
  const C = 0.12, mats = { frame };
  const doors = holes.filter((o) => o.y0 <= 0.01).sort((p, q) => p.a0 - q.a0);
  const runs: [number, number][] = [];
  let at = a0;
  for (const d of doors) { if (d.a0 - C > at) runs.push([at, d.a0 - C]); at = Math.max(at, d.a1 + C); }
  if (at < a1) runs.push([at, a1]);
  return <group position-z={z}>
    {holes.map((o, i) => {
      const w = o.a1 - o.a0, mid = (o.a0 + o.a1) / 2, door = o.y0 <= 0.01, h = o.y1 - o.y0;
      return <group key={i}>
        <ModelPart file="storefront" node="sfCasing" mats={mats} position={[mid, o.y1 + C / 2, 0]} scale={[w + 2 * C, 1, 1]} />
        {!door && <ModelPart file="storefront" node="sfCasing" mats={mats} position={[mid, o.y0 - C / 2, 0]} scale={[w + 2 * C, 1, 1]} />}
        {[o.a0 - C / 2, o.a1 + C / 2].map((x) => <ModelPart key={x} file="storefront" node="sfCasing" mats={mats} position={[x, o.y0 + h / 2, 0]} rotation-z={Math.PI / 2} scale={[h, 1, 1]} />)}
        {!door && <ModelPart file="storefront" node="sfSill" position={[mid, o.y0 - C, 0]} scale={[w + 2 * C + 0.08, 1, 1]} />}
      </group>;
    })}
    {runs.map(([p, q]) => <ModelPart key={p} file="storefront" node="sfPlinth" position={[(p + q) / 2, 0, 0]} scale={[q - p, 1, 1]} />)}
    {band !== undefined && <ModelPart file="storefront" node="sfBand" position={[(a0 + a1) / 2, band, 0]} scale={[a1 - a0, 1, 1]} />}
  </group>;
}
