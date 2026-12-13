import { forwardRef, type JSX } from "react";
import type * as THREE from "three";
import { useModel } from "./models";

/** A Blender model (models.ts) placed like any group: <Model name="bed" position={...} />. */
export const Model = forwardRef<THREE.Object3D, { name: string } & Omit<JSX.IntrinsicElements["group"], "ref">>(function Model({ name, ...rest }, ref) {
  const obj = useModel(name);
  if (!obj) return null;
  return <primitive ref={ref} object={obj} {...rest} />;
});
