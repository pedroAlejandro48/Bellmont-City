// The free parking lots (config PARKING_LOTS): asphalt with painted bays, wheel stops, kerbs, a driveway across
// the sidewalk with a ramp down into the road, a blue P sign, and four tall LED light poles. Their real light comes
// from LampLights' pool (lotLightHeads); here the poles' lit heads and their pools of light on the ground.

import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CITY_GROUND_SIZE, LOT, PARKING_LOTS, SIDEWALK_H, curbRamps, rampProfile, type City, type CurbRamp, type ParkingLot } from "./config";
import { cityAsphalt, makeGlow } from "./textures";
import type { GameState } from "./state";

/** Where each lot pole's lamp heads are (for LampLights' real lights): over the bays, facing the aisle. */
export const LOT_HEAD_Y = LOT.pole - 0.35;
export function lotLightHeads(lots: { poles: { x: number; z: number; face: number }[] }[]) {
  return lots.flatMap((l) => l.poles.map((p) => new THREE.Vector3(p.x, LOT_HEAD_Y, p.z + Math.cos(p.face) * 1.1)));
}
export const lotsInCity = (city: City) => PARKING_LOTS.filter((l) => city.blocks.some((b) => Math.abs(b.x - (l.x0 + l.x1) / 2) < 30 && Math.abs(b.z - (l.z0 + l.z1) / 2) < 30));

/** A flat rectangle lying at height y with the city's asphalt mapped in world space (so it matches the streets). */
export function groundRect(x0: number, x1: number, z0: number, z1: number, y: number) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0);
  g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const pos = g.attributes["position"] as THREE.BufferAttribute, uv = g.attributes["uv"] as THREE.BufferAttribute, k = 1 / CITY_GROUND_SIZE;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + CITY_GROUND_SIZE / 2) * k, 1 - (pos.getZ(i) + CITY_GROUND_SIZE / 2) * k);
  return g;
}

/** A driveway's ramp in the sidewalk, from its top down to the road at the kerb line: a smooth surface (rampProfile)
 * across the driveway's width, with the city's asphalt in world space so it carries on into the street. Its two
 * edges are the cut sidewalk's sides (RampedBlocks). */
export function rampGeo(r: CurbRamp) {
  const N = 14, along = r.axis === "z", v: number[] = [], uv: number[] = [], idx: number[] = [], k = 1 / CITY_GROUND_SIZE;
  const [a0, a1] = along ? [r.x0, r.x1] : [r.z0, r.z1];
  for (let i = 0; i <= N; i++) {
    const t = i / N, p = r.foot + (r.top - r.foot) * t, y = SIDEWALK_H * rampProfile(t) + 0.004;
    for (const a of [a0, a1]) {
      const x = along ? a : p, z = along ? p : a;
      v.push(x, y, z); uv.push((x + CITY_GROUND_SIZE / 2) * k, 1 - (z + CITY_GROUND_SIZE / 2) * k);
    }
    if (i < N) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  // (Facing up whichever way the ramp runs.)
  if ((g.attributes["normal"] as THREE.BufferAttribute).getY(0) < 0) { g.setIndex(idx.map((_, i) => idx[i - (i % 3) + (2 - (i % 3))]!)); g.computeVertexNormals(); }
  return g;
}
const rampsOn = (b: { x: number; z: number; w: number; d: number }) => curbRamps().filter((r) => r.x1 > b.x - b.w / 2 && r.x0 < b.x + b.w / 2 && r.z1 > b.z - b.d / 2 && r.z0 < b.z + b.d / 2);
/** Whether a block has a driveway's ramp cut into its sidewalk (drawn by RampedBlocks instead of the plain slab). */
export const rampedBlock = (b: { x: number; z: number; w: number; d: number }) => rampsOn(b).length > 0;
/** Those blocks' sidewalk slabs: the block cut into boxes round each ramp (the ramps' sides are their faces), with the
 * slab's texture laid across the whole block as on the plain ones. */
export function RampedBlocks({ city, map }: { city: City; map: THREE.Texture }) {
  const geo = useMemo(() => {
    const parts: THREE.BufferGeometry[] = [];
    for (const b of city.blocks) {
      const ramps = rampsOn(b);
      if (!ramps.length) continue;
      const bx0 = b.x - b.w / 2, bx1 = b.x + b.w / 2, bz0 = b.z - b.d / 2, bz1 = b.z + b.d / 2;
      const cut = (lo: number, hi: number, vals: number[]) => [...new Set([lo, hi, ...vals.filter((v) => v > lo && v < hi)])].sort((p, q) => p - q);
      const xs = cut(bx0, bx1, ramps.flatMap((r) => [r.x0, r.x1])), zs = cut(bz0, bz1, ramps.flatMap((r) => [r.z0, r.z1]));
      for (let j = 0; j < zs.length - 1; j++) {
        const z0 = zs[j]!, z1 = zs[j + 1]!;
        // (Cells along the row merged into runs between ramps.)
        let run: number | null = null;
        for (let i = 0; i <= xs.length - 1; i++) {
          const x0 = xs[i]!, x1 = xs[i + 1], inRamp = x1 === undefined || ramps.some((r) => (x0 + x1) / 2 > r.x0 && (x0 + x1) / 2 < r.x1 && (z0 + z1) / 2 > r.z0 && (z0 + z1) / 2 < r.z1);
          if (!inRamp && run === null) run = x0;
          if (inRamp && run !== null) {
            const g = new THREE.BoxGeometry(x0 - run, SIDEWALK_H, z1 - z0); g.translate((run + x0) / 2, SIDEWALK_H / 2, (z0 + z1) / 2);
            const pos = g.attributes["position"] as THREE.BufferAttribute, uv = g.attributes["uv"] as THREE.BufferAttribute;
            for (let n = 0; n < pos.count; n++) uv.setXY(n, (pos.getX(n) - bx0) / b.w, 1 - (pos.getZ(n) - bz0) / b.d);
            parts.push(g); run = null;
          }
        }
      }
    }
    const merged = parts.length ? mergeGeometries(parts) : null; parts.forEach((p) => p.dispose());
    return merged;
  }, [city]);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ map, roughness: 0.9 }), [map]);
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} receiveShadow />;
}

function pSignTexture() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 320;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 256, 320);
  g.fillStyle = "#1e5bc6"; g.beginPath(); g.roundRect(10, 10, 236, 236, 22); g.fill();
  g.fillStyle = "#ffffff"; g.font = "900 200px Arial Black, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("P", 128, 136);
  g.fillStyle = "#1e5bc6"; g.font = "800 46px Arial, sans-serif"; g.fillText("FREE", 128, 286);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
const at = (x: number, y: number, z: number, yaw = 0, s = one) => m4.compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), s).clone();

/** The lots' materials (shared with the dealership's lot). */
export function makeLotMats() {
  const asphalt = cityAsphalt();
  return {
    asphalt: new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95, color: "#d9d9d9" }),
    ramp: new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95 }),
    edge: new THREE.MeshStandardMaterial({ color: "#e8ecf2", roughness: 0.6 }),
    paint: new THREE.MeshStandardMaterial({ color: "#eceee9", roughness: 0.7 }),
    stop: new THREE.MeshStandardMaterial({ color: "#d9c043", roughness: 0.8 }),
    kerb: new THREE.MeshStandardMaterial({ color: "#a9a59c", roughness: 0.9 }),
    pole: new THREE.MeshStandardMaterial({ color: "#3a3f45", metalness: 0.7, roughness: 0.35 }),
    head: new THREE.MeshStandardMaterial({ color: "#2c3035", metalness: 0.6, roughness: 0.4 }),
    led: new THREE.MeshStandardMaterial({ color: "#f4f7ff", emissive: "#eaf1ff", emissiveIntensity: 0, fog: false }),
    sign: new THREE.MeshStandardMaterial({ map: pSignTexture(), roughness: 0.5 }),
    glow: new THREE.MeshBasicMaterial({ map: makeGlow(), color: "#cfe0ff", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: false }),
  };
}
export type LotMats = ReturnType<typeof makeLotMats>;

export function Lots({ city, state }: { city: City; state: GameState }) {
  const lots = useMemo(() => lotsInCity(city), [city]);
  const mats = useMemo(() => makeLotMats(), []);
  const built = useMemo(() => lots.map((l) => {
    const y = SIDEWALK_H + 0.006, w = (LOT.outer - LOT.inner) / LOT.spots;
    const lines: THREE.Matrix4[] = [], stops: THREE.Matrix4[] = [];
    const X = (u: number) => (l.qx > 0 ? 1 : -1) * u, Z = (v: number) => (l.qz > 0 ? 1 : -1) * v;
    const cx = l.qx > 0 ? l.x0 - LOT.inner : l.x1 + LOT.inner, cz = l.qz > 0 ? l.z0 - LOT.inner : l.z1 + LOT.inner;
    for (const [v0, v1] of [[LOT.inner, LOT.inner + LOT.row], [LOT.outer - LOT.row, LOT.outer]] as const) {
      for (let k = 0; k <= LOT.spots; k++) {
        const u = LOT.inner + w * k;
        lines.push(at(cx + X(u), y + 0.003, cz + Z((v0 + v1) / 2), 0, new THREE.Vector3(0.1, 1, v1 - v0 - 0.3)));
      }
      // The wheel stop 0.75 m in from the bay's back.
      const back = v0 === LOT.inner ? v0 + 0.75 : v1 - 0.75;
      for (let k = 0; k < LOT.spots; k++) stops.push(at(cx + X(LOT.inner + w * (k + 0.5)), y + 0.06, cz + Z(back), 0, new THREE.Vector3(1.7, 1, 1)));
    }
    // Kerbs along the lot's two sidewalk sides (not across the driveway).
    const kerbs: THREE.Matrix4[] = [];
    const kb = (u0: number, u1: number, v: number, alongU: boolean) => kerbs.push(alongU
      ? at(cx + X((u0 + u1) / 2), SIDEWALK_H + 0.06, cz + Z(v), 0, new THREE.Vector3(u1 - u0, 1, 0.22))
      : at(cx + X(v), SIDEWALK_H + 0.06, cz + Z((u0 + u1) / 2), 0, new THREE.Vector3(0.22, 1, u1 - u0)));
    kb(LOT.inner, LOT.outer + 0.11, LOT.outer + 0.11, true);
    kb(LOT.inner, LOT.aisle0, LOT.outer + 0.11, false);
    kb(LOT.aisle1, LOT.outer, LOT.outer + 0.11, false);
    return {
      l,
      lot: groundRect(l.x0, l.x1, l.z0, l.z1, y),
      drive: groundRect(l.drive.x0, l.drive.x1, l.drive.z0, l.drive.z1, y),
      ramp: rampGeo(l.ramp),
      lines, stops, kerbs,
    };
  }), [lots]);
  const unit = useMemo(() => new THREE.BoxGeometry(1, 0.008, 1), []);
  const stopGeo = useMemo(() => new THREE.BoxGeometry(1, 0.12, 0.22), []);
  const kerbGeo = useMemo(() => new THREE.BoxGeometry(1, 0.12, 1), []);
  useFrame(() => {
    const d = state.darkness;
    mats.led.emissiveIntensity = d * 5;
    mats.glow.opacity = d * 0.85;
  });
  return <group name="perf:lots">
    {built.map((b) => <group key={`${b.l.i},${b.l.j}`}>
      <mesh geometry={b.lot} material={mats.asphalt} receiveShadow />
      <mesh geometry={b.drive} material={mats.ramp} receiveShadow />
      <mesh geometry={b.ramp} material={mats.ramp} receiveShadow />
      <Instances geo={unit} mat={mats.paint} list={b.lines} />
      <Instances geo={stopGeo} mat={mats.stop} list={b.stops} cast />
      <Instances geo={kerbGeo} mat={mats.kerb} list={b.kerbs} />
      {b.l.poles.map((p, i) => <LotPole key={i} x={p.x} z={p.z} face={p.face} mats={mats} />)}
      <group position={[b.l.sign.x, SIDEWALK_H, b.l.sign.z]} rotation={[0, b.l.sign.yaw, 0]}>
        <mesh position={[0, 0.93, 0]} material={mats.pole} castShadow><cylinderGeometry args={[0.04, 0.04, 1.86, 8]} /></mesh>
        {/* (One board, the P on both faces: read from either way along the street.) */}
        <mesh position={[0, 2.25, 0]} material={mats.edge} castShadow><boxGeometry args={[0.62, 0.78, 0.03]} /></mesh>
        {[0, Math.PI].map((r) => <mesh key={r} position={[0, 2.25, r ? -0.0155 : 0.0155]} rotation={[0, r, 0]} material={mats.sign}><planeGeometry args={[0.6, 0.76]} /></mesh>)}
      </group>
    </group>)}
  </group>;
}

export function Instances({ geo, mat, list, cast }: { geo: THREE.BufferGeometry; mat: THREE.Material; list: THREE.Matrix4[]; cast?: boolean }) {
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length));
    list.forEach((x, i) => m.setMatrixAt(i, x)); m.count = list.length; m.castShadow = !!cast; m.receiveShadow = true;
    m.computeBoundingSphere();
    return m;
  }, [geo, mat, list, cast]);
  return <primitive object={mesh} />;
}

/** A tall LED light pole: a tapered mast, a cross arm with two flat LED heads over the bays, a pool of light under each. */
export function LotPole({ x, z, face, mats }: { x: number; z: number; face: number; mats: LotMats }) {
  const H = LOT.pole;
  return <group position={[x, SIDEWALK_H, z]} rotation={[0, face, 0]}>
    <mesh position={[0, 0.25, 0]} material={mats.kerb} castShadow receiveShadow><cylinderGeometry args={[0.28, 0.32, 0.5, 12]} /></mesh>
    <mesh position={[0, H / 2, 0]} material={mats.pole} castShadow><cylinderGeometry args={[0.07, 0.13, H, 10]} /></mesh>
    <mesh position={[0, H - 0.1, 0.55]} material={mats.pole} castShadow><boxGeometry args={[0.08, 0.08, 1.1]} /></mesh>
    {[-0.55, 0.55].map((sx) => <group key={sx} position={[sx, H - 0.2, 1.1]}>
      <mesh position={[-sx / 2, 0.1, 0]} material={mats.pole}><boxGeometry args={[0.55, 0.06, 0.06]} /></mesh>
      <mesh material={mats.head} castShadow><boxGeometry args={[0.5, 0.09, 0.32]} /></mesh>
      <mesh position={[0, -0.05, 0]} material={mats.led}><boxGeometry args={[0.44, 0.012, 0.26]} /></mesh>
    </group>)}
    <mesh position={[0, 0.03, 3.2]} rotation={[-Math.PI / 2, 0, 0]} material={mats.glow} scale={[17, 17, 1]} renderOrder={2}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  </group>;
}
