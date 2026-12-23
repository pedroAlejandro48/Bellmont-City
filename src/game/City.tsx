import { useFrame } from "@react-three/fiber";
import { quality } from "./quality";
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { isDetailNear, useSolidBlock } from "./nearPhysics";
import { NearBuildings, isNearBuilding } from "./NearBuildings";
import { blockCenter, openGroundFloor } from "./config";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BLOCK, CITY_GROUND_SIZE, SIGNAL_POLE, SIGNAL_POLES, PARK_LAMPS, PARK_LAMP_HEIGHT, SIDEWALK_H, type Building, type Prop, WORLD_HALF, cityRoadDashes, BUILDING_ENTRANCE, FACADE_STYLES, buildingLayout, type City as CityT, blockIndex } from "./config";
import { buildingGeo, cityAsphalt, makeFacade, makeGlow, makeNoise, makeGroundFloor, makeBlankWall, makeBackDoor } from "./textures";
import type { GameState } from "./state";
import { Trees } from "./Trees";
import { Park } from "./Park";
import { Restaurants } from "./Restaurants";
import { Lots, RampedBlocks, lotLightHeads, rampedBlock } from "./Lots";
import { Garages, cityGroundGeo } from "./Garage";
import { DEALER, PARKING_LOTS } from "./config";
import { partMaterial, useModelParts, usePartGeometry } from "./models";

/** One instanced mesh of a Blender part, placed by the given matrices. */
function InstancedPart({ geometry, material, matrices }: { geometry: THREE.BufferGeometry; material: THREE.Material; matrices: THREE.Matrix4[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useInstances(ref, matrices);
  return <instancedMesh ref={ref} args={[geometry, material, 64]} receiveShadow />;
}
function useInstances(ref: React.RefObject<THREE.InstancedMesh | null>, mats: THREE.Matrix4[], again?: unknown) {
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    mats.forEach((mat, i) => m.setMatrixAt(i, mat));
    m.instanceMatrix.needsUpdate = true;
    m.count = mats.length;
    m.computeBoundingSphere();
  }, [ref, mats, again]);
}

const tmp = new THREE.Object3D();
/** How many blocks round the character's the street lamps are the full Blender models (farther: FAR_POST etc.). */
const LAMP_DETAIL = 2;
/** A far street lamp: a six-sided post (6 m, base at the ground) with its arm out along +z, and its head. */
const FAR_POST = (() => {
  const post = new THREE.CylinderGeometry(0.08, 0.11, 6, 6, 1, true).translate(0, 3, 0);
  const arm = new THREE.BoxGeometry(0.07, 0.07, 1.4).translate(0, 5.9, 0.7);
  const g = mergeGeometries([post.toNonIndexed(), arm.toNonIndexed()])!; g.userData["shared"] = true; return g;
})();
const FAR_HOOD = (() => { const g = new THREE.BoxGeometry(0.3, 0.12, 0.62).translate(0, 0.04, 0); g.userData["shared"] = true; return g; })();
const FAR_LENS = (() => { const g = new THREE.PlaneGeometry(0.24, 0.5).rotateX(Math.PI / 2).translate(0, -0.025, 0); g.userData["shared"] = true; return g; })();
function mat4(x: number, y: number, z: number, ry = 0, sx = 1, sy = 1, sz = 1) {
  tmp.position.set(x, y, z);
  tmp.rotation.set(0, ry, 0);
  tmp.scale.set(sx, sy, sz);
  tmp.updateMatrix();
  return tmp.matrix.clone();
}

/** The rest of the city beyond the streamed neighbourhood: buildings, lamps and trees, so it can be seen from afar. */
export type FarScenery = { buildings: Building[]; lamps: Prop[]; trees: Prop[] };

export function City({ city, far: allFar, lamps: lampsNear = [], state }: { city: CityT; far: FarScenery; lamps?: Prop[]; state: GameState }) {
  // Only what the fog lets anyone see is drawn: by day it hides everything past ~320 m, at night (lit windows and
  // lamps showing far off) it reaches much further. The far city is filtered to that reach round the character's
  // block, refreshed as they cross blocks or as dusk and dawn change the reach (in 100 m steps).
  const block = useSolidBlock(state);
  const fogReach = () => Math.ceil((Math.min(quality().fogFar, 320 + state.darkness * 780) + 60) / 100) * 100;
  const [reach, setReach] = useState(fogReach);
  useFrame(() => { const r = fogReach(); if (r !== reach) setReach(r); });
  const far = useMemo(() => {
    const cx = blockCenter(block[0]), cz = blockCenter(block[1]), inReach = (x: number, z: number) => Math.max(Math.abs(x - cx), Math.abs(z - cz)) < reach;
    return { buildings: allFar.buildings.filter((b) => inReach(b.x, b.z)), lamps: allFar.lamps.filter((l) => inReach(l.x, l.z)), trees: allFar.trees.filter((t) => inReach(t.x, t.z)) };
  }, [allFar, block, reach]);
  // Far away, a restaurant is just a building with a lit ground floor (its own storefront is only drawn nearby).
  const farBuildings = useMemo(() => far.buildings.map(({ restaurant: _r, venue: _v, ...b }): Building => b), [far]);
  // The buildings' looks are city.glb's (Blender): near ones its models (NearBuildings), the rest boxes with its
  // painted pictures of the same faces; the code-painted ones only until the file is in.
  const cityGlb = useModelParts("city", "backDoor") !== null;
  const blender = (node: string) => { const m = partMaterial("city", node, node) as THREE.MeshStandardMaterial | null; return m ? m.clone() : null; };
  const facadeMats = useMemo(
    () =>
      Array.from({ length: 4 * FACADE_STYLES }, (_, i) => {
        const b = cityGlb ? blender(`far${i % 4}${Math.floor(i / 4)}`) : null;
        if (b) { b.emissive.set("#ffffff"); b.emissiveIntensity = 0; return b; }
        const { map, emissiveMap } = makeFacade(i % 4, Math.floor(i / 4));
        return new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0, roughness: 0.85 });
      }),
    [cityGlb],
  );
  const blankMats = useMemo(() => [0, 1, 2, 3].map((v) => (cityGlb && blender(`blank${v}`)) || new THREE.MeshStandardMaterial({ map: makeBlankWall(v), roughness: 0.9 })), [cityGlb]);
  const roofMat = useMemo(() => (cityGlb && blender("farroof")) || new THREE.MeshStandardMaterial({ color: "#4a4a4c", roughness: 1 }), [cityGlb]);
  // Near the character (its block and the eight round it) buildings are the Blender models.
  // (Within DETAIL_BLOCKS of the character's block; NearBuildings builds them a block at a time and says which are
  // up — the rest stay boxes meanwhile, so nothing is ever missing.)
  const nearList = useMemo(() => (cityGlb ? city.buildings.filter((b) => isNearBuilding(b) && isDetailNear(block, b.x, b.z)) : []), [city, block, cityGlb]);
  const [nearUp, setNearUp] = useState<Set<string>>(() => new Set());
  const onNearUp = useCallback((keys: Set<string>) => setNearUp(keys), []);
  const nearSet = useMemo(() => new Set(nearList.filter((b) => nearUp.has(`${b.x}:${b.z}`))), [nearList, nearUp]);
  // Box groups: +X, -X, +Y, -Y, +Z, -Z. Instances are rotated so local +X/+Z face the streets; interior sides stay windowless.
  const facadeSets = useMemo(() => facadeMats.map((street, i) => { const blank = blankMats[i % 4] ?? street; return [street, blank, roofMat, roofMat, street, blank]; }), [facadeMats, blankMats, roofMat]);
  const asphalt = useMemo(() => cityAsphalt(), []);
  const groundGeo = useMemo(() => cityGroundGeo(), []);
  const concrete = useMemo(() => makeNoise("#a8a49c", "#5a5650", 20, "#8c887f"), []);
  const grass = useMemo(() => makeNoise("#4f7a3a", "#2e4d22", 12), []);
  const glowTex = useMemo(() => makeGlow(), []);
  const groundMats = useMemo(() => [0, 1, 2, 3].flatMap((v) => [true, false].flatMap((door) => [false, true].map((lit) => {
    const b = cityGlb ? blender(`farground${v}${door ? 1 : 0}`) : null;
    if (b) { if (!lit) { b.emissiveMap = null; b.emissive.set("#000000"); } b.emissiveIntensity = 0; return b; }
    const { map, emissiveMap } = makeGroundFloor(v, door); return new THREE.MeshStandardMaterial({ map, emissiveMap: lit ? emissiveMap : null, emissive: new THREE.Color(lit ? "#ffd48a" : "#000000"), emissiveIntensity: 0, roughness: 0.55, metalness: 0.1 }); }))), [cityGlb]);
  const backDoorMat = useMemo(() => new THREE.MeshStandardMaterial({ map: makeBackDoor(), roughness: 0.8 }), []);
  const groundRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const backDoorRef = useRef<THREE.InstancedMesh>(null);
  const blockRef = useRef<THREE.InstancedMesh>(null);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const { groundMatrices, backDoors } = useMemo(() => {
    const groundMatrices: THREE.Matrix4[][] = groundMats.map(() => []);
    const backDoors: THREE.Matrix4[] = [];
    const fh = BUILDING_ENTRANCE.floorHeight, y = SIDEWALK_H + fh / 2;
    const nearCount = city.buildings.length;
    [...city.buildings, ...farBuildings].forEach((b, index) => {
      const L = buildingLayout(b);
      // Restaurants draw their own ground floor, inside and out; the Blender buildings near have theirs.
      if (openGroundFloor(b) || nearSet.has(b)) return;
      // Back doors are only drawn nearby (too small to see from afar).
      const near = index < nearCount;
      if (near && L.backDoor === "x") backDoors.push(mat4(b.x - L.sx * (b.w / 2 + 0.025), SIDEWALK_H + 1.05, b.z + L.sz * b.d * 0.25, -L.sx * Math.PI / 2, 1.1, 2.1, 1));
      else if (near && L.backDoor === "z") backDoors.push(mat4(b.x + L.sx * b.w * 0.25, SIDEWALK_H + 1.05, b.z - L.sz * (b.d / 2 + 0.025), L.sz === 1 ? Math.PI : 0, 1.1, 2.1, 1));
      const xFace = mat4(b.x + L.sx * (b.w / 2 + 0.025), y, b.z, L.sx * Math.PI / 2, b.d, fh, 1);
      const zFace = mat4(b.x, y, b.z + L.sz * (b.d / 2 + 0.025), L.sz === 1 ? 0 : Math.PI, b.w, fh, 1);
      const lit = L.groundLit ? 1 : 0;
      groundMatrices[b.variant * 4 + (L.door === "x" ? 0 : 2) + lit]?.push(xFace);
      groundMatrices[b.variant * 4 + (L.door === "z" ? 0 : 2) + lit]?.push(zFace);
    });
    return { groundMatrices, backDoors };
  }, [city, farBuildings, groundMats, nearSet]);
  useLayoutEffect(() => {
    groundMatrices.forEach((mats, i) => { const mesh = groundRefs.current[i]; if (!mesh) return; mats.forEach((m, j) => mesh.setMatrixAt(j, m)); mesh.count = mats.length; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); });
  }, [groundMatrices]);
  useInstances(backDoorRef, backDoors);
  // Blocks beside a main road are narrower than BLOCK; their lawns keep the same pavement margin.
  const blockMatrices = useMemo(() => city.blocks.filter((b) => !rampedBlock(b) && !b.club).map((b) => mat4(b.x, b.x === 0 && b.z === 0 ? SIDEWALK_H / 2 - 0.016 : SIDEWALK_H / 2, b.z, 0, b.w / BLOCK, 1, b.d / BLOCK)), [city]);
  const grassMatrices = useMemo(() => city.blocks.filter((b) => b.park).map((b) => mat4(b.x, b.x === 0 && b.z === 0 ? SIDEWALK_H - 0.0075 : SIDEWALK_H + 0.01, b.z, 0, (b.w - 7) / 33, 1, (b.d - 7) / 33)), [city]);
  const blockParts = useModelParts("park", "sidewalkBlock"), lawnParts = useModelParts("park", "lawn");
  // The ramped blocks' UVs run 0..1 over the block: the Blender paving picture is 2 m, so it repeats 20 times.
  const paveMap = useMemo(() => {
    const m = blockParts?.find((p) => p.name === "paving")?.material as THREE.MeshStandardMaterial | undefined;
    if (!m?.map) return null;
    const t = m.map.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(BLOCK / 2, BLOCK / 2); t.needsUpdate = true; return t;
  }, [blockParts]);
  useInstances(blockRef, blockMatrices, blockParts);
  useInstances(grassRef, grassMatrices, lawnParts);
  const lampHeadMat = useMemo(
    // Light sources are not hidden by the night haze, so lamps show all the way to the horizon.
    () => new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: "#ffcf80", emissiveIntensity: 0, fog: false }),
    [],
  );
  const glowMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0,
        fog: false,
      }),
    [glowTex],
  );

  const buildings = useMemo(() => facadeMats.map((_, i) => [...city.buildings, ...farBuildings].filter((b) => b.venue !== "apartments" && !nearSet.has(b) && b.variant === i % 4 && buildingLayout(b).style === Math.floor(i / 4)).map((b) => {
    const L = buildingLayout(b);
    // Above a restaurant the building starts at its first floor: the restaurant itself is open inside.
    const base = openGroundFloor(b) ? BUILDING_ENTRANCE.floorHeight : 0, h = b.h - base;
    return mat4(b.x, SIDEWALK_H + base + h / 2, b.z, L.rot, (L.swap ? b.d : b.w) / 13, h / 24, (L.swap ? b.w : b.d) / 13);
  })), [city, farBuildings, facadeMats, nearSet]);
  const facadeGeo = useMemo(() => buildingGeo(13, 24, 13), []);
  const unitPlane = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const facadeRefs = useRef<(THREE.InstancedMesh | null)[]>([]);
  const roofRef = useRef<THREE.InstancedMesh>(null);
  const roofs = useMemo(() => [...city.buildings, ...farBuildings].filter((b) => b.venue !== "apartments" && !nearSet.has(b)).map((b) => mat4(b.x, SIDEWALK_H + b.h + 0.25, b.z, 0, b.w + 0.4, 0.5, b.d + 0.4)), [city, farBuildings, nearSet]);
  useLayoutEffect(() => {
    buildings.forEach((matrices, variant) => { const mesh = facadeRefs.current[variant]; if (!mesh) return; matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix)); mesh.count = matrices.length; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); });
  }, [buildings]);
  useInstances(roofRef, roofs);

  // instanced props
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const armRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);
  const glowRef = useRef<THREE.InstancedMesh>(null);
  const hoodRef = useRef<THREE.InstancedMesh>(null);
  const postRef = useRef<THREE.InstancedMesh>(null), farLensRef = useRef<THREE.InstancedMesh>(null), farHoodRef = useRef<THREE.InstancedMesh>(null);
  const lampGeo = {
    pole: usePartGeometry("street", "streetPole"), arm: usePartGeometry("street", "streetArm"),
    lens: usePartGeometry("street", "streetHead", "lamp"), hood: usePartGeometry("street", "streetHead", "housing"),
  };
  const ironMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#2b2f33", metalness: 0.6, roughness: 0.4 }), []);
  const hoodMat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#151719", roughness: 0.6, fog: false }), []);
  const laneDashRef = useRef<THREE.InstancedMesh>(null);
  const solidLineRef = useRef<THREE.InstancedMesh>(null);
  const dashRef = useRef<THREE.InstancedMesh>(null);

  // Every lamp (near ones whole; the rest of the city's only their heads), and their pools of light — laid out when
  // the city changes. Which are drawn in full detail (round the character's block) is a cheaper pass of its own.
  const lampSets = useMemo(() => {
    const seen = new Set<string>(), uniq = (list: Prop[]) => list.filter((l) => { const k = `${l.x}:${l.z}`; if (seen.has(k)) return false; seen.add(k); return true; });
    const whole = uniq([...city.lamps, ...lampsNear]);
    const lamps = [...whole, ...uniq(far.lamps)];
    // Each lamp's pool of light on the ground, drawn for every lamp in the city, near or far.
    const glows = lamps.map((l) => {
      tmp.position.set(l.x + Math.sin(l.rot) * 1.35, 0.02 + (l.y ?? 0), l.z + Math.cos(l.rot) * 1.35);
      tmp.rotation.set(-Math.PI / 2, 0, 0);
      tmp.scale.set(14, 14, 1);
      tmp.updateMatrix();
      return tmp.matrix.clone();
    });
    return { whole, lamps, glows };
  }, [city, far, lampsNear]);
  const m = useMemo(() => {
    // Whole lamps (posts, arms, heads) out to 10 blocks (lampsNear) and in the streamed area; past that only the lit
    // heads and pools, as far as the city is drawn.
    const { whole, lamps, glows } = lampSets;
    // (The Blender lamps — hundreds of triangles each, the post casting a shadow — only within LAMP_DETAIL blocks;
    // the thousands farther off are a few-sided post and arm, a plain head: the same shape from there, ~1/20 the work.)
    const isNear = (l: Prop) => Math.abs(blockIndex(l.x) - block[0]) <= LAMP_DETAIL && Math.abs(blockIndex(l.z) - block[1]) <= LAMP_DETAIL;
    const near = whole.filter(isNear), farWhole = whole.filter((l) => !isNear(l)), nearSetL = new Set(near);
    const poles = near.map((l) => mat4(l.x, 3 + (l.y ?? 0), l.z));
    const out = (l: { rot: number }): [number, number] => [Math.sin(l.rot), Math.cos(l.rot)];
    const arms = near.map((l) => {
      const [ox, oz] = out(l);
      return mat4(l.x + ox * 0.7, 5.9 + (l.y ?? 0), l.z + oz * 0.7, l.rot);
    });
    const posts = farWhole.map((l) => mat4(l.x, l.y ?? 0, l.z, l.rot));
    const headOf = (l: Prop) => { const [ox, oz] = out(l); return mat4(l.x + ox * 1.35, 5.75 + (l.y ?? 0), l.z + oz * 1.35, l.rot); };
    const heads = lamps.filter((l) => nearSetL.has(l)).map(headOf);
    const farHeads = lamps.filter((l) => !nearSetL.has(l)).map(headOf);
    return { poles, arms, heads, farHeads, posts, glows };
  }, [lampSets, block]);
  const marks = useMemo(() => {
    // dashed centre lines
    const markings = cityRoadDashes(state.pos.x, state.pos.z);
    const laneDashes = markings.filter((d) => d.divider).map((d) => mat4(d.x, 0.025, d.z, d.rot));
    const dashes = markings.filter((d) => !d.divider && !d.solid).map((d) => mat4(d.x, 0.02, d.z, d.rot));
    const solids = markings.filter((d) => d.solid).map((d) => mat4(d.x, 0.02, d.z, d.rot));
    return { dashes, laneDashes, solids };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [city, far, lampsNear]);

  useInstances(poleRef, m.poles, lampGeo.pole);
  useInstances(armRef, m.arms, lampGeo.arm);
  useInstances(headRef, m.heads, lampGeo.lens);
  useInstances(hoodRef, m.heads, lampGeo.hood);
  useInstances(postRef, m.posts);
  useInstances(farLensRef, m.farHeads);
  useInstances(farHoodRef, m.farHeads);
  useInstances(glowRef, m.glows);
  const paint = useRoadPaint();
  useInstances(dashRef, marks.dashes, paint.dashY);
  useInstances(laneDashRef, marks.laneDashes, paint.dashW);
  useInstances(solidLineRef, marks.solids, paint.solidY);

  useFrame(() => {
    const d = state.darkness;
    for (const f of facadeMats) f.emissiveIntensity = d * 1.3;
    lampHeadMat.emissiveIntensity = d * 4;
    glowMat.opacity = d * 0.5;
    // By day the pools of light are invisible: not drawn at all.
    if (glowRef.current) glowRef.current.visible = d > 0.02;
    for (const g of groundMats) g.emissiveIntensity = d * 1.1;
  });

  return (
    <group>
      {/* ground / streets */}
      {/* (The garages' ramps are holes in it.) */}
      <mesh position={[0, 0, 0]} rotation-x={-Math.PI / 2} receiveShadow geometry={groundGeo}>
        <meshStandardMaterial map={asphalt} roughness={0.95} />
      </mesh>
      {/* Road paint: roads.glb's worn painted pieces (code boxes until it has loaded). */}
      {paint.dashY ? <instancedMesh key={paint.dashY.geometry.uuid} ref={dashRef} args={[paint.dashY.geometry, paint.dashY.material, 2048]} receiveShadow /> :
      <instancedMesh ref={dashRef} args={[undefined, undefined, 2048]} receiveShadow>
        <boxGeometry args={[2.5, 0.02, 0.18]} />
        <meshStandardMaterial color="#e8c547" roughness={0.8} />
      </instancedMesh>}

      {/* Double solid yellow centre lines of the main roads, laid end to end in 6 m pieces. */}
      {paint.solidY ? <instancedMesh key={paint.solidY.geometry.uuid} ref={solidLineRef} args={[paint.solidY.geometry, paint.solidY.material, 2048]} receiveShadow />
        : <instancedMesh ref={solidLineRef} args={[undefined, undefined, 2048]} receiveShadow><boxGeometry args={[6.04, 0.02, 0.12]} /><meshStandardMaterial color="#e8c547" roughness={0.8} /></instancedMesh>}
      {paint.dashW ? <instancedMesh key={paint.dashW.geometry.uuid} ref={laneDashRef} args={[paint.dashW.geometry, paint.dashW.material, 2048]} receiveShadow />
        : <instancedMesh ref={laneDashRef} args={[undefined, undefined, 2048]} receiveShadow><boxGeometry args={[2.5, 0.02, 0.12]} /><meshStandardMaterial color="#d8dcd7" roughness={0.8} /></instancedMesh>}
      {/* blocks */}
      {/* The sidewalk blocks and park lawns are park.glb's (Blender: paving slabs and a granite kerb; grass), one
          instanced mesh per material; the code-built box and texture only until it has loaded. */}
      {blockParts ? blockParts.map((p, i) => <InstancedPart key={p.material.uuid + i} geometry={p.geometry} material={p.material} matrices={blockMatrices} />)
        : <instancedMesh ref={blockRef} args={[undefined, undefined, 64]} receiveShadow><boxGeometry args={[BLOCK, SIDEWALK_H, BLOCK]} /><meshStandardMaterial map={concrete} roughness={0.9} /></instancedMesh>}
      {/* (Blocks with a driveway's ramp cut into their sidewalk.) */}
      <RampedBlocks city={city} map={paveMap ?? concrete} />
      {lawnParts ? lawnParts.map((p, i) => <InstancedPart key={p.material.uuid + i} geometry={p.geometry} material={p.material} matrices={grassMatrices} />)
        : <instancedMesh ref={grassRef} args={[undefined, undefined, 64]} receiveShadow><boxGeometry args={[33, 0.015, 33]} /><meshStandardMaterial map={grass} roughness={1} /></instancedMesh>}

      {/* Instanced downtown facades keep streamed blocks affordable. */}
      {buildings.map((_, i) => <instancedMesh key={`${i}${facadeSets[i]?.[0]?.uuid}`} ref={(mesh) => { facadeRefs.current[i] = mesh; }} args={[facadeGeo, facadeSets[i], 1024]} castShadow receiveShadow />)}
      <instancedMesh key={roofMat.uuid} ref={roofRef} args={[undefined, roofMat, 2048]} castShadow><boxGeometry args={[1, 1, 1]} /></instancedMesh>
      <NearBuildings buildings={nearList} state={state} onReady={onNearUp} />
      {groundMats.map((mat, i) => <instancedMesh key={`g${i}${mat.uuid}`} ref={(mesh) => { groundRefs.current[i] = mesh; }} args={[unitPlane, mat, 1024]} receiveShadow />)}
      <instancedMesh ref={backDoorRef} args={[unitPlane, backDoorMat, 128]} receiveShadow />
      <group name="perf:restaurants"><Restaurants city={city} state={state} /></group>
      <Lots city={city} state={state} />
      <Garages state={state} />
      <group name="perf:trees"><Trees trees={city.trees} horizon={far.trees} state={state} buildings={city.buildings} /></group>
      {city.blocks.some((b) => b.x === 0 && b.z === 0) && <group name="perf:parkprops"><Park /></group>}

      {/* street lights */}
      {/* (Blender models: street.glb's streetPole / streetArm / streetHead; the head's lens keeps the lit material.) */}
      {lampGeo.pole && <instancedMesh key={lampGeo.pole.uuid} ref={poleRef} args={[lampGeo.pole, ironMat, 4096]} castShadow />}
      {lampGeo.arm && <instancedMesh key={lampGeo.arm.uuid} ref={armRef} args={[lampGeo.arm, ironMat, 4096]} />}
      {lampGeo.lens && <instancedMesh key={lampGeo.lens.uuid} ref={headRef} args={[lampGeo.lens, lampHeadMat, 4096]} />}
      {lampGeo.hood && <instancedMesh key={lampGeo.hood.uuid} ref={hoodRef} args={[lampGeo.hood, hoodMat, 4096]} />}
      <instancedMesh ref={postRef} args={[FAR_POST, ironMat, 4096]} />
      <instancedMesh ref={farLensRef} args={[FAR_LENS, lampHeadMat, 4096]} />
      <instancedMesh ref={farHoodRef} args={[FAR_HOOD, hoodMat, 4096]} />
      <instancedMesh ref={glowRef} args={[undefined, undefined, 4096]} material={glowMat}>
        <planeGeometry args={[1, 1]} />
      </instancedMesh>
    </group>
  );
}

const LOT_HEADS = lotLightHeads([...PARKING_LOTS, DEALER]), LOT_HEAD_SET = new Set(LOT_HEADS);
/** How many real lamp lights there are (a fixed number, so turning them on and off never rebuilds shaders). */
/**
 * Real point lights on the lamps (street lamps and the park's lamp posts) nearest the player, so their light
 * falls on the ground, walls and people around them. Every other lamp still glows and lights its patch of
 * ground (City draws those), wherever it is.
 */
export function LampLights({ city, state }: { city: CityT; state: GameState }) {
  /** How many real lights follow the nearest lamps (by device speed). */
  const LAMP_LIGHTS = useMemo(() => quality().lampLights, []);
  const lights = useRef<(THREE.PointLight | null)[]>([]);
  const timer = useRef(0);
  const heads = useMemo(
    () => [
      ...city.lamps.map((l) => new THREE.Vector3(l.x + Math.sin(l.rot) * 1.35, 5.5 + (l.y ?? 0), l.z + Math.cos(l.rot) * 1.35)),
      ...PARK_LAMPS.map((l) => new THREE.Vector3(l.x, SIDEWALK_H + PARK_LAMP_HEIGHT - 0.35, l.z)),
      ...SIGNAL_POLES.map((s) => new THREE.Vector3(s.tipX - s.rx * 0.4, SIGNAL_POLE.height - 0.5, s.tipZ - s.rz * 0.4)),
      ...LOT_HEADS,
    ],
    [city],
  );
  // The parking lots' LED heads light cool white, the street lamps warm.
  const warm = useMemo(() => new THREE.Color("#ffc27a"), []), cool = useMemo(() => new THREE.Color("#e4ecff"), []);
  useFrame((_, dt) => {
    timer.current -= dt;
    if (timer.current <= 0) {
      timer.current = 0.3;
      const p = state.pos;
      const sorted = heads
        .map((h) => [h, h.distanceToSquared(p)] as const)
        .sort((a, b) => a[1] - b[1])
        .slice(0, LAMP_LIGHTS);
      sorted.forEach(([h], i) => { const l = lights.current[i]; if (!l) return; l.position.copy(h); l.color.copy(LOT_HEAD_SET.has(h) ? cool : warm); });
    }
    // By day they are switched off altogether (a light at zero still costs every lit pixel its sums).
    // (Up on an apartment floor they'd shine through its walls — they cast no shadows — so they're off there; their
    // glow and the lit ground outside still show.)
    const up = !!state.level && state.level.floor >= 2;
    for (const l of lights.current) if (l) { l.intensity = up ? 0 : state.darkness * 28; l.visible = state.darkness > 0.03; }
  });
  return (
    <>
      {Array.from({ length: LAMP_LIGHTS }).map((_, i) => (
        <pointLight
          key={i}
          ref={(el) => {
            lights.current[i] = el;
          }}
          color="#ffc27a"
          distance={60}
          decay={1}
          intensity={0}
        />
      ))}
    </>
  );
}

/** roads.glb's painted pieces (worn paint: see-through where it's worn away), once loaded. */
export function useRoadPaint() {
  const dy = useModelParts("roads", "dashY"), sy = useModelParts("roads", "solidY"), dw = useModelParts("roads", "dashW"), pw = useModelParts("roads", "paintW");
  return useMemo(() => {
    const one = (p: ReturnType<typeof useModelParts>) => {
      const q = p?.[0]; if (!q) return null;
      const m = (q.material as THREE.MeshStandardMaterial).clone(); m.transparent = false; m.alphaTest = 0.5; m.depthWrite = true;
      return { geometry: q.geometry, material: m };
    };
    return { dashY: one(dy), solidY: one(sy), dashW: one(dw), paintW: one(pw) };
  }, [dy, sy, dw, pw]);
}
