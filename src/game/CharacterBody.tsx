import { createRef, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type RefObject } from "react";
import { useFrame } from "@react-three/fiber";
import { BODY_ROOTS } from "./bodyRegistry";
import { bodyReady, makeBody, type BodyMesh } from "./bodyMesh";
import { onModels } from "./models";
import { ankleOf } from "./feet";
import * as THREE from "three";

/** The body's own parts (marked as a body's). */
const BODY = { body: true };

function Bone({ len, mat, r = 0.075 }: { len: number; mat: THREE.Material; r?: number }) {
  return (
    <>
      <mesh material={mat} position={[0, -len / 2, 0]} castShadow receiveShadow userData={BODY}>
        <capsuleGeometry args={[r, Math.max(0.01, len - r * 0.5), 6, 12]} />
      </mesh>
    </>
  );
}

import { SHOULDER, TORSO_SHAPE, WOMAN_COLOR, shoulderOf, hipsOf } from "./bodyShape";
export { SHOULDER, TORSO_SHAPE };

export const BODY_PARTS = ["root", "hips", "torso", "head", "thighL", "shinL", "thighR", "shinR", "armL", "foreL", "armR", "foreR"] as const;
export type BodyRig = Record<(typeof BODY_PARTS)[number], RefObject<THREE.Group | null>>;

export function useBodyRig(): BodyRig {
  return useMemo(() => Object.fromEntries(BODY_PARTS.map((part) => [part, createRef<THREE.Group>()])) as BodyRig, []);
}

/** The animated character's meshes; the rig's groups are posed by Player (or by a remote player's pose). */
/** The women's body colour (bodyColor). */

export function CharacterBody({ rig, color = "#ffffff" }: { rig: BodyRig; color?: string }) {
  const lineMat = useMemo(() => new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0 }), [color]);
  const headMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color, roughness: 0.4 }),
    [color],
  );

  // Each body hangs its legs from HIPS (bodyShape: from the body models); a woman's legs are also
  // turned in a little (a fixed parent turn, under whatever the animation sets), so knees and feet
  // come closer without touching.
  const woman = color.toLowerCase() === WOMAN_COLOR;
  const { x: hipX, inward } = hipsOf(woman), sh = shoulderOf(woman);
  useEffect(() => { const r = rig.root.current; if (!r) return; BODY_ROOTS.add(r); return () => { BODY_ROOTS.delete(r); }; }, [rig]);
  // The Blender body (bodyMesh.ts) on these groups once its file is in; the old capsules until then.
  const ready = useSyncExternalStore(onModels, bodyReady);
  const body = useRef<BodyMesh | null>(null);
  useLayoutEffect(() => {
    if (!ready) return;
    const g = (k: keyof BodyRig) => rig[k].current;
    const shinL = g("shinL"), shinR = g("shinR"), ankleL = ankleOf(shinL), ankleR = ankleOf(shinR);
    const [root, hips, torso, head, thighL, thighR, armL, foreL, armR, foreR] = (["root", "hips", "torso", "head", "thighL", "thighR", "armL", "foreL", "armR", "foreR"] as const).map(g);
    if (!root || !hips || !torso || !head || !thighL || !thighR || !shinL || !shinR || !ankleL || !ankleR || !armL || !foreL || !armR || !foreR) return;
    const b = makeBody(woman ? "f" : "m", { root, hips, torso, head, thighL, shinL, ankleL, thighR, shinR, ankleR, armL, foreL, armR, foreR }, lineMat);
    body.current = b;
    if (b) root.userData["body"] = b;
    return () => { b?.dispose(); body.current = null; delete root.userData["body"]; };
  }, [ready, rig, lineMat, woman]);
  // (After everything that poses the rig: Player, Outfit's feet, the hood's arms.)
  useFrame(() => body.current?.update(), 0.7);
  return (
    <group ref={rig.root}>
      <group ref={rig.hips} position={[0, 0.95, 0]}>
        {([
          [rig.thighL, rig.shinL, hipX],
          [rig.thighR, rig.shinR, -hipX],
        ] as const).map(([thigh, shin, x], i) => (
          <group key={i} position={[x, 0, 0]} rotation-z={x > 0 ? -inward : inward}>
          <group ref={thigh}>
            {!ready && <Bone len={0.46} mat={lineMat} />}
            <group ref={shin} position={[0, -0.46, 0]}>
              {!ready && <Bone len={0.46} mat={lineMat} />}
              {/* The ankle: a joint of its own, so the foot (and the shoe on it) can stay flat on the floor
                  whichever way the leg leans (levelFeet). */}
              <group name="ankle" position={[0, -0.46, 0]}>
                {!ready && <group name="foot"><mesh material={lineMat} userData={BODY} position={[0, 0, 0.06]} rotation-x={Math.PI / 2}>
                  <capsuleGeometry args={[0.07, 0.1, 6, 12]} />
                </mesh></group>}
              </group>
            </group>
          </group>
          </group>
        ))}
        <group ref={rig.torso}>
          {/* (A slim trunk: narrower across and much flatter front to back than it is round.) */}
          {!ready && <mesh material={lineMat} position={[0, 0.28, 0]} scale={[TORSO_SHAPE.sx, 1, TORSO_SHAPE.sz]} castShadow receiveShadow userData={BODY}>
            <capsuleGeometry args={[0.16, 0.29, 8, 16]} />
          </mesh>}
          <group position={[0, 0.55, 0]}>
            {!ready && <mesh material={lineMat} rotation-z={Math.PI / 2} castShadow receiveShadow userData={BODY}>
              <capsuleGeometry args={[sh.r, sh.len, 6, 12]} />
            </mesh>}
            {([
              [rig.armL, rig.foreL, sh.arm],
              [rig.armR, rig.foreR, -sh.arm],
            ] as const).map(([arm, fore, x], i) => (
              <group key={i} ref={arm} position={[x, 0, 0]}>
                {!ready && <Bone len={0.3} mat={lineMat} r={0.06} />}
                <group ref={fore} position={[0, -0.3, 0]}>
                  {!ready && <Bone len={0.28} mat={lineMat} r={0.055} />}
                </group>
              </group>
            ))}
            {!ready && <mesh material={lineMat} position={[0, 0.06, 0]} userData={BODY}>
              <cylinderGeometry args={[0.07, 0.07, 0.12, 12]} />
            </mesh>}
            <group ref={rig.head} position={[0, 0.25, 0]}>
              {!ready && <mesh material={headMat} castShadow receiveShadow userData={BODY}>
                <sphereGeometry args={[0.14, 24, 18]} />
              </mesh>}
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}
