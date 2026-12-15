import { forwardRef, type JSX } from "react";
import type * as THREE from "three";
import { useModel, useModelParts } from "./models";

/** A Blender model (models.ts) placed like any group: <Model name="bed" position={...} />. */
export const Model = forwardRef<THREE.Object3D, { name: string } & Omit<JSX.IntrinsicElements["group"], "ref">>(function Model({ name, ...rest }, ref) {
  const obj = useModel(name);
  if (!obj) return null;
  return <primitive ref={ref} object={obj} {...rest} />;
});

/** One named part of a group file (doors.glb's "aptDoor"…), drawn as one mesh per material in its own frame.
 * `mats` swaps the game's own materials in by Blender material name (lit lenses, a place's frame colour…). */
export function ModelPart({ file, node, mats, shadow = true, order, ...rest }: { file: string; node: string; mats?: Record<string, THREE.Material | undefined>; shadow?: boolean; order?: number } & Omit<JSX.IntrinsicElements["group"], "ref">) {
  const parts = useModelParts(file, node);
  if (!parts) return null;
  return <group {...rest}>{parts.map((p, i) => <mesh key={i} geometry={p.geometry} material={mats?.[p.name] ?? p.material} castShadow={shadow} receiveShadow renderOrder={order ?? 0} />)}</group>;
}
