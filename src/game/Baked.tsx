import { useLayoutEffect, useRef, type ReactNode } from "react";
import type * as THREE from "three";
import { bakeStatic, type BakeOptions } from "./bake";

/**
 * Static scenery written as many small meshes, drawn as one mesh per material (see bake.ts). Wrap only parts
 * that never move; `deps` re-bakes when what's inside is rebuilt (new materials, a new layout).
 */
export function Baked({ children, deps = [], skip }: { children: ReactNode; deps?: unknown[]; skip?: BakeOptions["skip"] }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const g = ref.current;
    return g ? bakeStatic(g, { skip }) : undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return <group ref={ref}>{children}</group>;
}
