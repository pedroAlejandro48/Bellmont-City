import { createRef, useEffect, useMemo, useRef, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { cullSubtree, inView } from "./viewCull";
import { BODY_ROOTS } from "./bodyRegistry";
import * as THREE from "three";
import { stick, useStickReady, type StickName } from "./stickParts";

/** The body's own parts (marked as a body's). */
const BODY = { body: true };

function Bone({ len, mat, part }: { len: number; mat: THREE.Material; part: StickName }) {
  return <mesh geometry={stick(part)} material={mat} position={[0, -len / 2, 0]} castShadow receiveShadow userData={BODY} />;
}

import { SHOULDER, TORSO_SHAPE } from "./bodyShape";
export { SHOULDER, TORSO_SHAPE };

export const BODY_PARTS = ["root", "hips", "torso", "head", "thighL", "shinL", "thighR", "shinR", "armL", "foreL", "armR", "foreR"] as const;
export type BodyRig = Record<(typeof BODY_PARTS)[number], RefObject<THREE.Group | null>>;

export function useBodyRig(): BodyRig {
  return useMemo(() => Object.fromEntries(BODY_PARTS.map((part) => [part, createRef<THREE.Group>()])) as BodyRig, []);
}

/** The animated character's meshes; the rig's groups are posed by Player (or by a remote player's pose). */
/** The women's body colour (bodyColor). */
const WOMAN_COLOR = "#f5b3cc";

export function CharacterBody({ rig, color = "#ffffff" }: { rig: BodyRig; color?: string }) {
  useStickReady();
  const lineMat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0 }), [color]);
  const headMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.4 }),
    [color],
  );

  // Women (pink) stand with their legs closer together than men and guests: the hips 5 cm from the middle instead of
  // 6.5, and each leg turned in a little (a fixed parent turn, under whatever the animation sets), so knees and feet
  // come closer without touching.
  const woman = color.toLowerCase() === WOMAN_COLOR;
  const hipX = woman ? 0.05 : 0.065, inward = woman ? 0.05 : 0;
  useEffect(() => { const r = rig.root.current; if (!r) return; BODY_ROOTS.add(r); return () => { BODY_ROOTS.delete(r); }; }, [rig]);
  // Out of the camera's view the whole body (with its clothes and hair) stops: not posed into matrices, not drawn,
  // no shadow, no clothes fitting (Outfit reads root.userData.culled) — until it comes back into view. Runs after
  // everything that places or poses bodies (≤ 0.55), before the clothes (0.6) and the frame being drawn.
  const inner = useRef<THREE.Group>(null), at = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, clock }) => {
    const r = rig.root.current, g = inner.current;
    if (!r || !g) return;
    r.updateWorldMatrix(true, false);
    at.set(0, 1, 0).applyMatrix4(r.matrixWorld);
    r.userData["culled"] = cullSubtree(g, !inView(camera, clock.elapsedTime, at, 1.2));
  }, 0.58);
  return (
    <group ref={rig.root}><group ref={inner}>
      <group ref={rig.hips} position={[0, 0.95, 0]}>
        {([
          [rig.thighL, rig.shinL, hipX],
          [rig.thighR, rig.shinR, -hipX],
        ] as const).map(([thigh, shin, x], i) => (
          <group key={i} position={[x, 0, 0]} rotation-z={x > 0 ? -inward : inward}>
          <group ref={thigh}>
            <Bone len={0.46} mat={lineMat} part="leg" />
            <group ref={shin} position={[0, -0.46, 0]}>
              <Bone len={0.46} mat={lineMat} part="leg" />
              {/* The ankle: a joint of its own, so the foot (and the shoe on it) can stay flat on the floor
                  whichever way the leg leans (levelFeet). */}
              <group name="ankle" position={[0, -0.46, 0]}>
                <mesh name="foot" geometry={stick("foot")} material={lineMat} userData={BODY} position={[0, 0, 0.06]} rotation-x={Math.PI / 2} />
              </group>
            </group>
          </group>
          </group>
        ))}
        <group ref={rig.torso}>
          {/* (A slim trunk: narrower across and much flatter front to back than it is round.) */}
          <mesh material={lineMat} position={[0, 0.28, 0]} scale={[TORSO_SHAPE.sx, 1, TORSO_SHAPE.sz]} castShadow receiveShadow userData={BODY} geometry={stick("torso")} />
          <group position={[0, 0.55, 0]}>
            <mesh geometry={stick("shoulder")} material={lineMat} rotation-z={Math.PI / 2} castShadow receiveShadow userData={BODY} />
            {([
              [rig.armL, rig.foreL, SHOULDER.arm],
              [rig.armR, rig.foreR, -SHOULDER.arm],
            ] as const).map(([arm, fore, x], i) => (
              <group key={i} ref={arm} position={[x, 0, 0]}>
                <Bone len={0.3} mat={lineMat} part="arm" />
                <group ref={fore} position={[0, -0.3, 0]}>
                  <Bone len={0.28} mat={lineMat} part="fore" />
                </group>
              </group>
            ))}
            <mesh geometry={stick("neck")} material={lineMat} position={[0, 0.06, 0]} userData={BODY} />
            <group ref={rig.head} position={[0, 0.25, 0]}>
              <mesh geometry={stick("head")} material={headMat} castShadow receiveShadow userData={BODY} />
            </group>
          </group>
        </group>
      </group>
    </group></group>
  );
}
