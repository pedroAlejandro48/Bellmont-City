import { useMemo, useRef, type ReactNode } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { cullOutOfView } from "./viewCull";

/** Its contents stop (not drawn, no matrix work) while a sphere round (x, y, z) of radius r is out of the camera's
 * view (viewCull: with its margin, and always kept when the camera is near). The contents keep running. */
export function ViewCull({ x, y = 3, z, r, children }: { x: number; y?: number; z: number; r: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null), at = useMemo(() => new THREE.Vector3(x, y, z), [x, y, z]);
  useFrame(({ camera, clock }) => cullOutOfView(g.current, camera, clock.elapsedTime, at, r), -50);
  return <group ref={g}>{children}</group>;
}
