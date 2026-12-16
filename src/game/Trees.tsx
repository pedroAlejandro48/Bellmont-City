import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { SNOW_LINE, SNOW_START } from "./terrain";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { rng, floorHeight, type Building, type Prop } from "./config";
import { makeNoise } from "./textures";
import { isDetailNear, useSolidBlock } from "./nearPhysics";
import type { GameState } from "./state";
import { partMaterial, usePartGeometry } from "./models";

function segment(a: THREE.Vector3, b: THREE.Vector3, radius: number, sides = 9) {
  const g = new THREE.CylinderGeometry(radius * 0.65, radius, a.distanceTo(b), sides, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return g;
}
/**
 * A tree's shapes. `far`: the same tree for a distance (where fog softens it anyway) in a fraction of the
 * triangles: three rounded clusters of leaves on a plain trunk. Near: seven clusters on forked branches.
 */
/** A sidewalk tree's bed: a ring kerb (inner and outer radius, height above the sidewalk). */
export const BED_IN = 0.6, BED_OUT = 0.72, BED_H = 0.15;
function treeGeometry(seed: number, far = false) {
  const r = rng(seed), wood: THREE.BufferGeometry[] = [], leaves: THREE.BufferGeometry[] = [], stones: THREE.BufferGeometry[] = [];
  if (far) {
    wood.push(segment(new THREE.Vector3(), new THREE.Vector3(0, 4.6, 0), 0.36, 5));
    for (let i = 0; i < 3; i++) {
      const angle = i * Math.PI * 2 / 3 + r() * 0.6, canopy = new THREE.IcosahedronGeometry(1, 0);
      canopy.scale(2.3, 1.7, 2.3); canopy.translate(Math.cos(angle) * 1.3, 5.2 + r() * 0.6, Math.sin(angle) * 1.3); leaves.push(canopy);
    }
    const merge = (g: THREE.BufferGeometry[]) => { const result = mergeGeometries(g); g.forEach((v) => v.dispose()); return result; };
    return { wood: merge(wood), leaves: merge(leaves), stones: null };
  }
  wood.push(segment(new THREE.Vector3(), new THREE.Vector3(0, 4.3, 0), 0.38, 7));
  for (let i = 0; i < 7; i++) {
    const angle = i * Math.PI * 2 / 7 + r() * 0.55;
    const reach = 1.5 + r() * 1.1, height = 4.3 + r() * 1.3;
    const end = new THREE.Vector3(Math.cos(angle) * reach, height, Math.sin(angle) * reach);
    const fork = end.clone().multiplyScalar(0.75); fork.y = 3.7 + r() * 0.5;
    wood.push(segment(new THREE.Vector3(0, 2.7 + r(), 0), fork, 0.15, 5), segment(fork, end, 0.085, 4));
    const canopy = new THREE.IcosahedronGeometry(1, 1);
    const attr = canopy.getAttribute("position");
    for (let j = 0; j < attr.count; j++) {
      const x = attr.getX(j), y = attr.getY(j), z = attr.getZ(j);
      const wobble = 1 + 0.13 * Math.sin(x * 8 + seed) * Math.cos(z * 7) + 0.1 * Math.sin(y * 11 + seed);
      attr.setXYZ(j, x * wobble, y * wobble, z * wobble);
    }
    canopy.scale(1.45 + r() * 0.55, 1.2 + r() * 0.5, 1.5 + r() * 0.4);
    canopy.translate(end.x, end.y + 0.45, end.z); canopy.computeVertexNormals(); leaves.push(canopy);
  }
  // The bed's edge: a small round kerb on top of the sidewalk, as tall as the sidewalk (BED_IN..BED_OUT across, a
  // rounded top), the soil inside it.
  const rim = [[BED_IN, 0], [BED_OUT, 0], [BED_OUT, BED_H - 0.02], [BED_OUT - 0.015, BED_H], [BED_IN + 0.015, BED_H], [BED_IN, BED_H - 0.02], [BED_IN, 0]].map(([x, y]) => new THREE.Vector2(x, y));
  stones.push(new THREE.LatheGeometry(rim, 40));
  const merge = (g: THREE.BufferGeometry[]) => { const result = mergeGeometries(g); g.forEach((v) => v.dispose()); return result; };
  return { wood: merge(wood), leaves: merge(leaves), stones: merge(stones) };
}
/** Room for every tree in the city (~5,200) in the far batch. */
const FAR_TREES = 8192;
function TreeBatch({ trees, variant, materials, far = false }: { trees: Prop[]; variant: number; materials: THREE.Material[]; far?: boolean }) {
  const refs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const code = useMemo(() => treeGeometry(variant * 173 + 22, far), [variant, far]);
  // (The trunk, branches and leaves are street.glb's Blender trees once it's in; the bed's kerb stays as made here.)
  const node = far ? "treeFar" : `tree${variant}`;
  const bark = usePartGeometry("street", node, "bark"), leaf = usePartGeometry("street", node, "leaves");
  const geos = useMemo(() => (bark && leaf ? { wood: bark, leaves: leaf, stones: code.stones } : code), [bark, leaf, code]);
  const beds = useMemo(() => (far ? [] : trees.filter((t) => t.sidewalk)), [trees, far]);
  const stoneRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    trees.forEach((t, i) => {
      if (i >= (far ? FAR_TREES : 256)) return;
      o.position.set(t.x, floorHeight(t.x, t.z), t.z); o.rotation.set(0, t.rot, 0); o.scale.setScalar(t.s); o.updateMatrix();
      refs.current[0]?.setMatrixAt(i, o.matrix);
      o.scale.set(t.s * (0.96 + (Math.sin(t.x + t.z) + 1) * 0.04), t.s, t.s); o.updateMatrix();
      refs.current[1]?.setMatrixAt(i, o.matrix);
    });
    refs.current.forEach((m) => { if (m) { m.count = Math.min(trees.length, far ? FAR_TREES : 256); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); } });
    beds.forEach((t, i) => { o.position.set(t.x, 0.15, t.z); o.rotation.set(0, t.rot, 0); o.scale.setScalar(t.s); o.updateMatrix(); stoneRef.current?.setMatrixAt(i, o.matrix); });
    if (stoneRef.current) { stoneRef.current.count = beds.length; stoneRef.current.instanceMatrix.needsUpdate = true; stoneRef.current.computeBoundingSphere(); }
  }, [trees, beds, far, geos]);
  // Far trees cast no shadow (the sun's shadows only reach ~50 m round the character anyway).
  return <group>{[geos.wood, geos.leaves].map((geo, i) => geo && <instancedMesh key={`${i}${geo.uuid}`} ref={(m) => { refs.current[i] = m; }} args={[geo, materials[i], far ? FAR_TREES : 256]} castShadow={!far} receiveShadow={!far} />)}
    {geos.stones && <instancedMesh ref={stoneRef} args={[geos.stones, materials[2], 256]} receiveShadow />}
  </group>;
}
/**
 * The streamed neighbourhood's trees: those within a block of the character in full (seven leaf clusters, stone
 * beds, shadows), the rest as simple far trees, swapped over as the character moves from block to block.
 */
const NO_TREES: Prop[] = [];
export function Trees({ trees, horizon = NO_TREES, state, buildings = [] }: { trees: Prop[]; horizon?: Prop[]; state: GameState; buildings?: readonly Building[] }) {
  const block = useSolidBlock(state);
  const nearTrees = useMemo(() => trees.filter((t) => isDetailNear(block, t.x, t.z)), [trees, block]);
  // (Beyond the streamed blocks, the rest of the city's trees — `horizon` — in the same light 3-blob model.)
  const farTrees = useMemo(() => [...trees.filter((t) => !isDetailNear(block, t.x, t.z)), ...horizon], [trees, horizon, block]);
  // Blender's bark and leaf-cluster materials (copies: the clipping below is the trees' own), the leaves cut out
  // where the picture is see-through and lit from both sides; the code-made ones until street.glb is in.
  const glb = usePartGeometry("street", "tree0", "leaves");
  const materials = useMemo(() => {
    const bark = partMaterial("street", "tree0", "bark") as THREE.MeshStandardMaterial | null, leaf = partMaterial("street", "tree0", "leaves") as THREE.MeshStandardMaterial | null;
    const leaves = leaf ? leaf.clone() : new THREE.MeshStandardMaterial({ map: makeNoise("#417b42", "#a0b65a", 1), roughness: 0.95 });
    if (leaf) { leaves.transparent = false; leaves.alphaTest = 0.5; leaves.depthWrite = true; leaves.side = THREE.DoubleSide; leaves.alphaToCoverage = false; }
    // Snow on the leaves up the mountains: whiter the higher the tree stands, mostly on their upper faces.
    leaves.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying float vSnowY; varying float vSnowUp;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 sw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n sw = instanceMatrix * sw;\n#endif\n sw = modelMatrix * sw; vSnowY = sw.y; vSnowUp = clamp(transformed.y / 9.0, 0.0, 1.0); }");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vSnowY; varying float vSnowUp;")
        .replace("#include <map_fragment>", `#include <map_fragment>\n{ float sn = smoothstep(${(SNOW_LINE - SNOW_START).toFixed(1)}, ${(SNOW_LINE + 40).toFixed(1)}, vSnowY + vSnowUp * 25.0); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.97), sn * (0.55 + 0.45 * vSnowUp)); }`);
    };
    leaves.customProgramCacheKey = () => "leaves-snow";
    return [
      bark ? bark.clone() : new THREE.MeshStandardMaterial({ map: makeNoise("#574b3a", "#272a20", 1), roughness: 1 }),
      leaves,
      new THREE.MeshStandardMaterial({ map: makeNoise("#b9b6ad", "#8d8a83", 1), roughness: 0.92 }),
    ];
  }, [glb]);
  // Inside a building, no part of a tree is ever inside it (the branches reaching over the sidewalk stop at its
  // walls): its footprint as four planes clipping only what's inside all four. Always four (moved far away when
  // not inside anything), so the trees' shaders never change.
  const gl = useThree((t) => t.gl);
  const clip = useMemo(() => [0, 1, 2, 3].map(() => new THREE.Plane(new THREE.Vector3(1, 0, 0), 1e6)), []);
  useEffect(() => { gl.localClippingEnabled = true; materials.forEach((m) => { m.clippingPlanes = clip; m.clipIntersection = true; m.clipShadows = true; m.needsUpdate = true; }); }, [gl, materials, clip]);
  const byKey = useMemo(() => new Map(buildings.map((b) => [`${b.x}:${b.z}`, b])), [buildings]);
  useFrame(() => {
    const key = state.interior ? state.interior.key.split("#")[0]! : state.level?.building, b = key ? byKey.get(key) : undefined;
    // (Up on a roof it's outdoors.)
    const roof = (state.level?.floor ?? 0) > 15;
    if (b && !roof) {
      const e = 0.02;
      clip[0]!.set(new THREE.Vector3(1, 0, 0), -(b.x + b.w / 2 + e)); clip[1]!.set(new THREE.Vector3(-1, 0, 0), b.x - b.w / 2 - e);
      clip[2]!.set(new THREE.Vector3(0, 0, 1), -(b.z + b.d / 2 + e)); clip[3]!.set(new THREE.Vector3(0, 0, -1), b.z - b.d / 2 - e);
    } else for (const pl of clip) pl.set(new THREE.Vector3(1, 0, 0), 1e6);
  });
  const groups = useMemo(() => { const list = Array.from({ length: 12 }, () => [] as Prop[]); nearTrees.forEach((t) => { const i = Math.abs(Math.floor(t.x * 73 + t.z * 31)) % 12; list[i]?.push(t); }); return list; }, [nearTrees]);
  const soil = useRef<THREE.InstancedMesh>(null);
  const beds = useMemo(() => trees.filter((t) => t.sidewalk), [trees]);
  const dirt = useMemo(() => makeNoise("#34372b", "#867b60", 1), []);
  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    beds.forEach((t, i) => { o.position.set(t.x, 0.15 + BED_H - 0.035, t.z); o.rotation.set(-Math.PI / 2, 0, t.rot); o.scale.setScalar(t.s); o.updateMatrix(); soil.current?.setMatrixAt(i, o.matrix); });
    if (soil.current) { soil.current.count = beds.length; soil.current.instanceMatrix.needsUpdate = true; soil.current.computeBoundingSphere(); }
  }, [beds]);
  return <>
    {groups.map((group, i) => <TreeBatch key={i} trees={group} variant={i} materials={materials} />)}
    <TreeBatch trees={farTrees} variant={0} materials={materials} far />
    <instancedMesh ref={soil} args={[undefined, undefined, 1024]} receiveShadow><circleGeometry args={[BED_IN + 0.005, 24]} /><meshStandardMaterial map={dirt} roughness={1} /></instancedMesh>
  </>;
}