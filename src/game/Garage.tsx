import { useMemo, useReducer, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { Baked } from "./Baked";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CITY_GROUND_SIZE, SIDEWALK_H } from "./config";
import { BUMPER_H, CORE, GARAGE, GATE, GATE_Y, P_CEIL, P_DOOR_H, P_X1, garageAt, garages, gateAngle, pDoorway, pHole, pPlan, pStairWalls, rampY, stepGate, wantsGate, type Garage, type GateKind } from "./garage";
import { toLocal, toWorld } from "./restaurantRoom";
import { floorY } from "./apartments";
import { Panel, SKIN } from "./Restaurants";
import { LIFT_DOOR } from "./venueRoom";
import { cityAsphalt, makeBlankWall, makeNoise } from "./textures";
import { LAMP, lightFixture } from "./roomLight";
import { partMaterial, useModelParts } from "./models";
import { ModelPart } from "./Model";
import { PStairsModel } from "./Stairs";
import { parkingStairsTexture, stairsTexture } from "./Signs";
import type { GameState } from "./state";

const { G, CEIL, laneX0, laneX1, divX0, divX1, divH, wallT, tunnel, portal, hallZ0, laneEnd, gateZ, armY, wellZ } = GARAGE;
const D = 14.5, TOP = floorY(2), ROOF = tunnel + 0.12;
/** The lanes' surface at local z: the ramp (from the road at the kerb down), the hall. */
export function laneY(_g: Garage, z: number) {
  return z <= hallZ0 ? G : rampY(z);
}
/** The left lane wall's face, just in front of the lobby's outside panel on that side (no shared plane). */
const LEFT_FACE = laneX0 + 0.05;

/** Pushes the city's world-space asphalt UVs (as the streets', Lots groundRect) for a point in a garage's frame. */
function worldUv(f: Garage["frame"], x: number, z: number, out: number[]) {
  const [wx, wz] = toWorld(f, x, z), k = 1 / CITY_GROUND_SIZE;
  out.push((wx + CITY_GROUND_SIZE / 2) * k, 1 - (wz + CITY_GROUND_SIZE / 2) * k);
}

/** The city's ground plane with the garages' ramps cut out of it (UVs as the plain plane's). */
export function cityGroundGeo() {
  const S = CITY_GROUND_SIZE / 2, shape = new THREE.Shape();
  shape.moveTo(-S, -S); shape.lineTo(S, -S); shape.lineTo(S, S); shape.lineTo(-S, S); shape.closePath();
  for (const g of garages()) for (const r of [g.stripW, g.stairHoleW]) {
    const h = new THREE.Path();
    // (The plane is turned flat: its y is the world's −z.)
    h.moveTo(r.x0, -r.z1); h.lineTo(r.x0, -r.z0); h.lineTo(r.x1, -r.z0); h.lineTo(r.x1, -r.z1); h.closePath();
    shape.holes.push(h);
  }
  const geo = new THREE.ShapeGeometry(shape);
  const pos = geo.attributes["position"] as THREE.BufferAttribute, uv = geo.attributes["uv"] as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + S) / CITY_GROUND_SIZE, (pos.getY(i) + S) / CITY_GROUND_SIZE);
  return geo;
}

let PLATE: THREE.CanvasTexture | null = null;
/** P's number plate (as the stairwell's floor plates). */
function plateP() {
  if (PLATE) return PLATE;
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fbf8f1"; g.fillRect(0, 0, 128, 128);
  g.strokeStyle = "#b9b2a4"; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122);
  g.fillStyle = "#2b2d33"; g.font = "800 76px Manrope, Arial, sans-serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("P", 64, 70);
  PLATE = new THREE.CanvasTexture(c); PLATE.colorSpace = THREE.SRGBColorSpace;
  return PLATE;
}

/** The ceiling over the stairs down to P (the building's full frame): round the lobby's hole over the upper flight. */
function pCeil() {
  const h = pHole(), p = pPlan(), x0 = CORE.x0, z0 = CORE.z1, z1 = p.xe + 0.15;
  return [{ x0, x1: P_X1, z0, z1: h.z0 }, { x0, x1: h.x0, z0: h.z0, z1: h.z1 }, { x0, x1: P_X1, z0: h.z1, z1 }];
}

/** A garage's solids for the physics (ragdolls, the camera, cars' walls): walls, the divider, floors, ceilings, the ramp. */
export function GaragePhysics({ g }: { g: Garage }) {
  const f = g.frame;
  // The ramp down in slanted pieces (the sidewalk in front is the block's own slab).
  const cuts: number[] = [];
  for (let k = 0; k <= 16; k++) cuts.push(GARAGE.rampZ0 + (GARAGE.rampZ1 - GARAGE.rampZ0) * k / 16);
  return <RigidBody type="fixed" colliders={false} position={[f.ox, 0, f.oz]} rotation={[0, f.rot, 0]}>
    {g.walls.map((w, i) => <CuboidCollider key={`w${i}`} args={[(w.x1 - w.x0) / 2, (w.y1 - w.y0) / 2, (w.z1 - w.z0) / 2]} position={[(w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2, (w.z0 + w.z1) / 2]} />)}
    {g.pillars.map(([x, z], i) => <CuboidCollider key={`p${i}`} args={[0.22, (CEIL - G) / 2, 0.22]} position={[x, (CEIL + G) / 2, z]} />)}
    {/* The hall's floor and ceiling (thin: the cars' wall test leaves slabs out), the strip's and the tunnel's ceilings. */}
    <CuboidCollider args={[(g.hall.x1 - g.hall.x0) / 2 + 0.3, 0.15, (hallZ0 - GARAGE.hallZ1) / 2 + 0.3]} position={[(g.hall.x0 + g.hall.x1) / 2, G - 0.15, (hallZ0 + GARAGE.hallZ1) / 2]} />
    <CuboidCollider args={[(g.hall.x1 - g.hall.x0) / 2 + 0.3, (-0.02 - CEIL) / 2, (hallZ0 - GARAGE.hallZ1) / 2 + 0.3]} position={[(g.hall.x0 + g.hall.x1) / 2, (CEIL - 0.02) / 2, (hallZ0 + GARAGE.hallZ1) / 2]} />
    <CuboidCollider args={[(laneX1 - laneX0) / 2 + wallT, 0.075, -wellZ / 2]} position={[(laneX0 + laneX1) / 2, tunnel + 0.075, wellZ / 2]} />
    {/* (Under the lobby, over both lanes to the hall; and over the stairs down to P, round the lobby's hole.) */}
    <CuboidCollider args={[(laneX1 - laneX0) / 2 + wallT, (-0.02 - CEIL) / 2, (wellZ - hallZ0) / 2]} position={[(laneX0 + laneX1) / 2, (CEIL - 0.02) / 2, (wellZ + hallZ0) / 2]} />
    {pCeil().map((r, i) => <CuboidCollider key={`pc${i}`} args={[(r.x1 - r.x0) / 2, (-0.02 - P_CEIL) / 2, (r.z1 - r.z0) / 2]} position={[(r.x0 + r.x1) / 2, (P_CEIL - 0.02) / 2, (r.z0 + r.z1) / 2]} />)}
    {/* (The tunnel's level floor from the ramp's foot to the hall.) */}
    <CuboidCollider args={[(laneX1 - laneX0) / 2 + wallT, 0.15, (GARAGE.rampZ1 - hallZ0) / 2 + 0.3]} position={[(laneX0 + laneX1) / 2, G - 0.15, (GARAGE.rampZ1 + hallZ0) / 2]} />
    {cuts.slice(1).map((zb, k) => {
      const za = cuts[k]!;
      if (za - zb < 1e-3) return null;
      const ya = laneY(g, za), yb = laneY(g, zb), len = Math.hypot(za - zb, ya - yb), ang = Math.atan2(ya - yb, za - zb);
      return <CuboidCollider key={`r${k}`} args={[(laneX1 - laneX0) / 2 + wallT, 0.1, len / 2 + 0.02]} position={[(laneX0 + laneX1) / 2, (ya + yb) / 2 - 0.1 * Math.cos(ang), (za + zb) / 2]} rotation={[-ang, 0, 0]} />;
    })}
  </RigidBody>;
}

/** The hall's floor picture: concrete, the bays' white lines and numbers (no arrows). */
function floorTexture(g: Garage) {
  const PX = 40, w = g.hall.x1 - g.hall.x0, d = hallZ0 - GARAGE.hallZ1;
  const c = document.createElement("canvas"); c.width = Math.round(w * PX); c.height = Math.round(d * PX);
  const x = c.getContext("2d")!;
  x.fillStyle = "#7a7c7f"; x.fillRect(0, 0, c.width, c.height);
  // (Mottled concrete.)
  let s = 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${rnd() < 0.5 ? "40,40,44" : "200,200,205"},${0.04 + rnd() * 0.05})`; const r = 4 + rnd() * 30; x.beginPath(); x.arc(rnd() * c.width, rnd() * c.height, r, 0, 7); x.fill(); }
  const U = (lx: number) => (lx - g.hall.x0) * PX, V = (lz: number) => (hallZ0 - lz) * PX;
  // The aisle: a darker band.
  x.fillStyle = "rgba(30,30,34,0.18)"; x.fillRect(0, V(hallZ0 - GARAGE.spotL), c.width, V(GARAGE.hallZ1 + GARAGE.spotL) - V(hallZ0 - GARAGE.spotL));
  x.strokeStyle = "#f2f2ee"; x.lineWidth = 0.1 * PX; x.fillStyle = "#f2f2ee";
  for (const sp of g.spots) {
    const x0 = U(sp.x - GARAGE.spotW / 2), x1 = U(sp.x + GARAGE.spotW / 2), za = V(sp.z + GARAGE.spotL / 2), zb = V(sp.z - GARAGE.spotL / 2);
    x.beginPath(); x.moveTo(x0, za); x.lineTo(x0, zb); x.moveTo(x1, za); x.lineTo(x1, zb); x.stroke();
    // The bay's number, read from the aisle.
    x.save(); x.translate(U(sp.x), V(sp.z + (sp.yaw === 0 ? -1 : 1) * 1.3)); if (sp.yaw === 0) x.rotate(Math.PI);
    x.font = `800 ${0.9 * PX}px Arial, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(sp.n), 0, 0); x.restore();
  }
  // (Row 0 is the hall's front: unflipped it lands at v 0, which the plane turned flat puts at +z, the front.)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false;
  return t;
}
function signTexture(text: string, bg: string, fg = "#ffffff", w = 512, h = 256) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d")!;
  x.fillStyle = bg; x.beginPath(); x.roundRect(4, 4, w - 8, h - 8, 26); x.fill();
  x.fillStyle = fg; x.font = `900 ${h * 0.62}px Arial Black, Arial, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, w / 2, h * 0.54);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function stripes() {
  const c = document.createElement("canvas"); c.width = 256; c.height = 16;
  const x = c.getContext("2d")!;
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? "#f4f4f0" : "#c8261e"; x.fillRect(i * 32, 0, 32, 16); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

type Mats = ReturnType<typeof makeMats>;
function makeMats() {
  const std = (color: string, roughness = 0.85, extra: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  return {
    concrete: std("#a4a19b", 0.92),
    // (The sidewalk's own texture, both faces: the cut's triangular sides between the ramp and the sidewalk's top.)
    sidewalk: new THREE.MeshStandardMaterial({ map: makeNoise("#a8a49c", "#5a5650", 20, "#8c887f"), roughness: 0.9, side: THREE.DoubleSide }), wall: std("#d2cfc8", 0.9), ceiling: std("#d8d6d0", 0.95), dark: std("#3a3b3e", 0.8),
    // (The streets' asphalt, untinted, mapped in world space like theirs: the driveway and ramp match the road.)
    ramp: new THREE.MeshStandardMaterial({ map: cityAsphalt(), roughness: 0.95 }),
    yellow: std("#e7c33a", 0.6), black: std("#1d1d1f", 0.6), steel: std("#9aa0a6", 0.35, { metalness: 0.6 }),
    arm: new THREE.MeshStandardMaterial({ map: stripes(), roughness: 0.5 }),
    led: new THREE.MeshStandardMaterial({ color: "#f4f8ff", emissive: new THREE.Color("#eef4ff"), emissiveIntensity: 2.2, roughness: 0.3 }),
    housing: std("#d6d8da", 0.5, { metalness: 0.3 }),
    blank: new THREE.MeshStandardMaterial({ map: makeBlankWall(2), roughness: 0.9 }),
    sign: new THREE.MeshBasicMaterial({ map: signTexture("P", "#1e5bc6") }),
    stripe: std("#e7c33a", 0.6),
    pit: std("#7a7c7f", 0.85),
  };
}

/** A lane sign with no words: a green arrow down (way in) or a red bar (no entry). */
function laneSign(go: boolean) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 256;
  const x = c.getContext("2d")!;
  x.fillStyle = "#1d1d1f"; x.beginPath(); x.roundRect(6, 6, 244, 244, 30); x.fill();
  x.fillStyle = go ? "#37d15a" : "#e5342b";
  if (go) { x.beginPath(); x.moveTo(98, 40); x.lineTo(158, 40); x.lineTo(158, 130); x.lineTo(205, 130); x.lineTo(128, 218); x.lineTo(51, 130); x.lineTo(98, 130); x.closePath(); x.fill(); }
  else { x.beginPath(); x.arc(128, 128, 92, 0, 7); x.fill(); x.fillStyle = "#ffffff"; x.fillRect(62, 112, 132, 32); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshBasicMaterial({ map: t });
}

/** The divider: solid boxes laid end to end down the lanes' surface (each tilted to its stretch, a little long so
 * they meet), DIV_H over it and a few centimetres into it, merged into one mesh. */
function dividerGeo(g: Garage) {
  const N = 40, z0 = GARAGE.divZ0, z1 = laneEnd, parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < N; i++) {
    const za = z0 + (z1 - z0) * i / N, zb = z0 + (z1 - z0) * (i + 1) / N, ya = laneY(g, za), yb = laneY(g, zb);
    const len = Math.hypot(za - zb, ya - yb) + 0.06, ang = Math.atan2(ya - yb, za - zb), h = divH + 0.08;
    const box = new THREE.BoxGeometry(divX1 - divX0, h, len);
    box.translate(0, h / 2 - 0.08, 0); box.rotateX(-ang); box.translate((divX0 + divX1) / 2, (ya + yb) / 2, (za + zb) / 2);
    parts.push(box);
  }
  const geo = mergeGeometries(parts)!; for (const p of parts) p.dispose();
  return geo;
}

/** The ramp's cut through the sidewalk: its surface from the road at the kerb down to the portal, and the cut's two
 * sides from that surface up to the sidewalk (in the garage's frame; asphalt UVs in world space). */
function cutGeo(f: Garage["frame"], kerb: number) {
  const lane0 = laneX0 - wallT, lane1 = laneX1 + wallT, N = 16, v: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const z = kerb * (1 - i / N), y = rampY(z) + 0.004;
    for (const x of [lane0, lane1]) { v.push(x, y, z); worldUv(f, x, z, uv); }
    if (i < N) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
  }
  const top = new THREE.BufferGeometry();
  top.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); top.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); top.setIndex(idx); top.computeVertexNormals();
  if ((top.attributes["normal"] as THREE.BufferAttribute).getY(0) < 0) { top.setIndex(idx.map((_, i) => idx[i - (i % 3) + (2 - (i % 3))]!)); top.computeVertexNormals(); }
  // The sides: quads from the ramp up to the underside of the sidewalk's slab (y 0), facing into the cut. (The slab's
  // own side faces, RampedBlocks, stand in the same planes from 0 up to SIDEWALK_H: drawn twice there, they flickered.)
  const sv: number[] = [], TOP = 0;
  for (let i = 0; i < N; i++) {
    const za = kerb * (1 - i / N), zb = kerb * (1 - (i + 1) / N), ya = Math.min(TOP, rampY(za)), yb = Math.min(TOP, rampY(zb));
    // Left side (x = lane0) faces +x; right side (x = lane1) faces −x.
    sv.push(lane0, ya, za, lane0, TOP, za, lane0, yb, zb, lane0, yb, zb, lane0, TOP, za, lane0, TOP, zb);
    sv.push(lane1, ya, za, lane1, yb, zb, lane1, TOP, za, lane1, TOP, za, lane1, yb, zb, lane1, TOP, zb);
  }
  const sides = new THREE.BufferGeometry(); sides.setAttribute("position", new THREE.Float32BufferAttribute(sv, 3));
  // (The sidewalk slab's scale: its texture covers a 40 m block.)
  const su: number[] = [];
  for (let i = 0; i < sv.length; i += 3) su.push(sv[i + 2]! / 40, sv[i + 1]! / 40);
  sides.setAttribute("uv", new THREE.Float32BufferAttribute(su, 2)); sides.computeVertexNormals();
  return { top, sides };
}
/** A box with real-size UVs (1 UV = 2 m on every face), so textured concrete keeps its scale on any wall. */
const uvBoxes = new Map<string, THREE.BoxGeometry>();
function uvBox(w: number, h: number, d: number) {
  const key = `${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}`;
  let b = uvBoxes.get(key);
  if (b) return b;
  b = new THREE.BoxGeometry(w, h, d);
  const uv = b.attributes["uv"] as THREE.BufferAttribute, dims: [number, number][] = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f]![0] / 2, uv.getY(i) * dims[f]![1] / 2); }
  b.userData["shared"] = true; uvBoxes.set(key, b);
  return b;
}
/** A garage, drawn in its building's frame. */
function GarageView({ g, mats: base, gate }: { g: Garage; mats: Mats; gate: (key: string) => number }) {
  // (Blender's garage kit: its concrete surfaces, pillars, wheel stops, LED battens, fences and gates once loaded.)
  const kit = useModelParts("garage", "gPillar") !== null;
  const mats = useMemo(() => !kit ? base : {
    ...base,
    wall: partMaterial("garage", "gMats", "gWall") ?? base.wall,
    ceiling: partMaterial("garage", "gMats", "gCeiling") ?? base.ceiling,
    concrete: partMaterial("garage", "gMats", "gConcrete") ?? base.concrete,
  }, [kit, base]);
  const f = g.frame, floor = useMemo(() => floorTexture(g), [g]);
  const floorMat = useMemo(() => new THREE.MeshStandardMaterial({ map: floor, roughness: 0.85 }), [floor]);
  const ramp = useMemo(() => {
    // The ramp's surface from the portal down to the hall's floor, a strip of quads (the asphalt's UVs in world space).
    const N = 60, v: number[] = [], uv: number[] = [], idx: number[] = [];
    const strip = (za: number, zb: number, xa: number, xb: number, n: number) => {
      const s0 = v.length / 3;
      for (let i = 0; i <= n; i++) {
        const z = za + (zb - za) * i / n, y = rampY(z) + 0.004;
        for (const x of [xa, xb]) { v.push(x, y, z); worldUv(f, x, z, uv); }
        if (i < n) { const b = s0 + i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
      }
    };
    strip(0, hallZ0, LEFT_FACE, laneX1, N);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
    if ((geo.attributes["normal"] as THREE.BufferAttribute).getY(0) < 0) { geo.setIndex(idx.map((_, i) => idx[i - (i % 3) + (2 - (i % 3))]!)); geo.computeVertexNormals(); }
    return geo;
  }, [f]);
  // The cut through the sidewalk, the divider down the middle.
  const cut = useMemo(() => cutGeo(f, g.kerb), [f, g.kerb]);
  const divider = useMemo(() => dividerGeo(g), [g]);
  const signs = useMemo(() => ({ go: laneSign(true), no: laneSign(false) }), []);
  const arms = useRef<Record<GateKind, THREE.Group | null>>({ in: null, out: null });
  useFrame(() => {
    for (const k of ["in", "out"] as const) { const a = arms.current[k]; if (a) a.rotation.z = -gateAngle(gate(`${g.key}|${k}`)); }
  });
  const hw = (g.hall.x1 - g.hall.x0) / 2, hx = (g.hall.x0 + g.hall.x1) / 2, hd = (hallZ0 - GARAGE.hallZ1) / 2, hz = (hallZ0 + GARAGE.hallZ1) / 2;
  const box = (key: string, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, m: THREE.Material, cast = true) =>
    <mesh key={key} position={[(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]} material={m} castShadow={cast} receiveShadow geometry={uvBox(x1 - x0, y1 - y0, z1 - z0)} />;
  const lane0 = laneX0 - wallT, lane1 = laneX1 + wallT, outC = (laneX0 + divX0) / 2, inC = (divX1 + laneX1) / 2;
  // The ceiling's long LED lights: over both rows of bays and along both lanes (on the strip's ceiling, then the tunnel's).
  const leds: [number, number, number][] = [];
  for (let x = g.hall.x0 + 2.5; x < g.hall.x1 - 2; x += 5) { leds.push([x, hallZ0 - 3.2, 0]); leds.push([x, GARAGE.hallZ1 + 3.2, 0]); }
  // (Along the lanes each strip lies wholly under one ceiling: the open well's roof, or the low ceiling under the
  // lobby on to the hall — never across the edge between them.)
  for (const [a, b] of [[wellZ + 0.25, -0.45], [hallZ0 + 0.3, wellZ - 0.35]] as const) {
    const n = Math.max(1, Math.round((b - a) / 3.4));
    for (let i = 0; i < n; i++) { const z = a + (b - a) * (i + 0.5) / n; leds.push([outC, z, Math.PI / 2]); leds.push([inC, z, Math.PI / 2]); }
  }
  const ledY = (z: number) => (z > wellZ ? tunnel : CEIL) - 0.04;
  // (Baked: one mesh per material; only the gates' arms move.)
  const still = (o: THREE.Object3D) => o === arms.current.in || o === arms.current.out;
  return <>
  <group position={[f.ox, 0, f.oz]} rotation-y={f.rot}><Baked deps={[g, mats, floorMat, ramp, cut, divider, signs]} skip={still}>
    <mesh geometry={ramp} material={mats.ramp} receiveShadow />
    {/* The cut through the sidewalk: the ramp's top part and its sides. */}
    <mesh geometry={cut.top} material={mats.ramp} receiveShadow />
    <mesh geometry={cut.sides} material={mats.sidewalk} receiveShadow />
    {/* The lane walls: the lobby's side (its face just in front of the lobby's outside panel), the building's outer wall;
        under the block behind only up to the tunnel's ceiling. */}
    {/* (Their ends stop 2 cm short of the well's back wall: the lobby's wall is drawn in that plane.) */}
    {box("lw", lane0 + 0.02, LEFT_FACE, CEIL, tunnel, wellZ + 0.02, 0, mats.wall)}
    {/* (Under the lobby on to the hall, with the doorway from the stairs down to P.) */}
    {box("lw2", lane0 + 0.02, LEFT_FACE, G, CEIL, pDoorway()[1], 0, mats.wall)}
    {box("lw3", lane0 + 0.02, LEFT_FACE, G, CEIL, hallZ0, pDoorway()[0], mats.wall)}
    {box("lw4", lane0 + 0.02, LEFT_FACE, G + P_DOOR_H, CEIL, pDoorway()[0], pDoorway()[1], mats.wall)}
    {box("rw", laneX1, lane1, CEIL, tunnel, wellZ + 0.02, 0, mats.wall)}
    {box("rw2", laneX1, lane1, G, CEIL, hallZ0, 0, mats.wall)}
    {/* The divider, a yellow nose at its front */}
    <mesh geometry={divider} material={mats.concrete} castShadow receiveShadow />
    {box("nose", divX0 - 0.01, divX1 + 0.01, rampY(GARAGE.divZ0) - 0.02, rampY(GARAGE.divZ0) + divH + 0.01, GARAGE.divZ0 - 0.12, GARAGE.divZ0 + 0.01, mats.yellow, false)}
    {/* The building's outside at the garage: its right side, the front over the portal (the lobby draws the rest). */}
    <Panel x={lane1 + SKIN} y={(SIDEWALK_H + TOP) / 2} z={-D / 2} w={D + 2 * SKIN} h={TOP - SIDEWALK_H} ry={Math.PI / 2} material={mats.blank} />
    <Panel x={(laneX0 + 0.03 + lane1 + SKIN) / 2} y={(portal + TOP) / 2} z={SKIN} w={lane1 + SKIN - laneX0 - 0.03} h={TOP - portal} material={mats.blank} />
    {box("lintel", LEFT_FACE, laneX1, portal, tunnel, -0.2, 0, mats.concrete)}
    {/* The well's back wall (the lobby on its other side), its roof, and the tunnel's ceiling under the lobby on. */}
    {box("back", LEFT_FACE, laneX1, CEIL, tunnel, wellZ + 0.02, wellZ + 0.2, mats.wall)}
    {box("roof", lane0 + 0.02, lane1 - 0.01, tunnel, ROOF, wellZ + 0.01, -0.01, mats.ceiling)}
    {box("tunnelCeil", lane0 + 0.02, lane1 - 0.01, CEIL, -0.02, CORE.z1 - 0.05, wellZ + 0.02, mats.ceiling)}
    {box("tunnelCeil2", lane0 + 0.02, lane1 - 0.01, CEIL, -0.02, hallZ0, CORE.z1 - 0.05, mats.ceiling)}
    {/* The stairs down to P: their walls (all but the lane's, drawn above), the shaft's front facing P's landing,
        the ceiling round the lobby's hole. */}
    {pStairWalls().filter((w) => w.x0 < P_X1 - 0.05).map((w, i) => box(`ps${i}`, w.x0, w.x1, w.y0, w.y1, w.z0, w.z1, mats.wall))}
    {box("shF", CORE.x0, CORE.shaftX1 - 0.15, G, -0.02, CORE.z1 - 0.15, CORE.z1, mats.wall)}
    {pCeil().map((r, i) => box(`pc${i}`, r.x0 + 0.002, r.x1, P_CEIL, -0.02, r.z0, r.z1, mats.ceiling))}
    {/* The shaft's back at P, facing the hall: the car's second doorway in it (its doors: the elevators' code). */}
    {box("shB0", CORE.x0 - 0.2, CORE.liftX - LIFT_DOOR / 2, G, CEIL, CORE.z0, CORE.inZ, mats.wall)}
    {box("shB1", CORE.liftX + LIFT_DOOR / 2, CORE.shaftX1 - 0.002, G, CEIL, CORE.z0, CORE.inZ, mats.wall)}
    {box("shB2", CORE.liftX - LIFT_DOOR / 2, CORE.liftX + LIFT_DOOR / 2, G + 2.32, CEIL, CORE.z0, CORE.inZ, mats.wall)}
    {/* (The shaft's bottom at P: the hall's floor carried on through the back doorway and under the whole car, so
        nothing open shows between the landing's doors and the car's — the car's own floor lies 1 cm over it.) */}
    {box("shPit", CORE.x0 + 0.002, CORE.shaftX1 - 0.002, G - 0.2, G, CORE.z0, CORE.z1 - 0.002, mats.pit)}
    {/* Yellow-and-black edges at the portal, a P over it, the lanes' signs (way in on the right, no entry on the left). */}
    {box("edgeL", LEFT_FACE, LEFT_FACE + 0.06, rampY(0) - 0.05, portal, -0.25, -0.02, mats.yellow, false)}
    {box("edgeR", laneX1 - 0.06, laneX1, rampY(0) - 0.05, portal, -0.25, -0.02, mats.yellow, false)}
    <mesh position={[(divX0 + divX1) / 2, portal + 0.55, SKIN + 0.012]} material={mats.sign}><planeGeometry args={[1.4, 0.7]} /></mesh>
    <mesh position={[inC, portal + 0.5, SKIN + 0.012]} material={signs.go}><planeGeometry args={[0.6, 0.6]} /></mesh>
    <mesh position={[outC, portal + 0.5, SKIN + 0.012]} material={signs.no}><planeGeometry args={[0.6, 0.6]} /></mesh>
    {/* The hall: floor, ceiling (a slab under the street), walls, pillars. */}
    <mesh position={[hx, G, hz]} rotation-x={-Math.PI / 2} material={floorMat} receiveShadow><planeGeometry args={[hw * 2, hd * 2]} /></mesh>
    {box("ceil", g.hall.x0 - 0.3, g.hall.x1 + 0.3, CEIL, -0.02, GARAGE.hallZ1 - 0.3, hallZ0, mats.ceiling)}
    {g.walls.filter((w) => w.z1 <= hallZ0 + GARAGE.wall + 1e-6 && w.y0 === G && w.y1 === CEIL).map((w, i) => box(`h${i}`, w.x0, w.x1, w.y0, w.y1, w.z0, w.z1, mats.wall))}
    {/* (Painted bands along the bottom of the hall's front wall.) */}
    {box("bandF", g.hall.x0, CORE.x0 - 0.2, G, G + 0.6, hallZ0 - 0.01, hallZ0 + 0.002 - 0.01, mats.stripe, false)}
    {box("bandF2", lane1, g.hall.x1, G, G + 0.6, hallZ0 - 0.01, hallZ0 + 0.002 - 0.01, mats.stripe, false)}
    {/* (A yellow wheel stop at the end of every bay: a block with a narrower top, so its edges look chamfered.) */}
    {kit ? g.stops.map((r, i) => <ModelPart key={`ws${i}`} file="garage" node="gStop" position={[(r.x0 + r.x1) / 2, G, (r.z0 + r.z1) / 2]} rotation-y={r.x1 - r.x0 < r.z1 - r.z0 ? Math.PI / 2 : 0} />) : g.stops.map((r, i) => <group key={`ws${i}`}>
      {box("ws", r.x0, r.x1, G, G + BUMPER_H - 0.02, r.z0, r.z1, mats.yellow)}
      {box("wt", r.x0 + 0.02, r.x1 - 0.02, G + BUMPER_H - 0.03, G + BUMPER_H, r.z0 + 0.03, r.z1 - 0.03, mats.yellow)}
    </group>)}
    {/* The sidewalk's little fences beside the cut: black posts every ~0.5 m, a top rail and a middle rail. */}
    {g.fences.map((r, i) => {
      const n = Math.max(2, Math.round((r.z1 - r.z0) / 0.5) + 1), y0 = SIDEWALK_H, h = GARAGE.fenceH, x0 = r.x0, x1 = r.x1;
      if (kit) {
        const xc = (x0 + x1) / 2, zc = (r.z0 + r.z1) / 2, len = r.z1 - r.z0;
        return <group key={`fe${i}`}>
          {Array.from({ length: n }, (_, k) => <ModelPart key={k} file="garage" node="gPost" position={[xc, y0, r.z0 + 0.03 + (len - 0.06) * k / (n - 1)]} scale={[1, h, 1]} />)}
          <ModelPart file="garage" node="gRail" position={[xc, y0 + h - 0.035, zc]} scale={[1, 1, len]} />
          <ModelPart file="garage" node="gRail" position={[xc, y0 + h * 0.5, zc]} scale={[1, 1, len - 0.01]} />
        </group>;
      }
      return <group key={`fe${i}`}>
        {Array.from({ length: n }, (_, k) => { const z = r.z0 + 0.03 + (r.z1 - r.z0 - 0.06) * k / (n - 1); return box(`fp${k}`, x0, x1, y0, y0 + h, z - 0.03, z + 0.03, mats.black); })}
        {box("ft", x0 - 0.005, x1 + 0.005, y0 + h - 0.06, y0 + h - 0.01, r.z0, r.z1, mats.black)}
        {box("fm", x0 + 0.01, x1 - 0.01, y0 + h * 0.5 - 0.025, y0 + h * 0.5 + 0.025, r.z0 + 0.005, r.z1 - 0.005, mats.black)}
      </group>;
    })}
    {kit ? g.pillars.map(([x, z], i) => <ModelPart key={`p${i}`} file="garage" node="gPillar" position={[x, G, z]} scale={[1, (CEIL - G) / 4, 1]} />) : g.pillars.map(([x, z], i) => <group key={`p${i}`}>
      {box("c", x - 0.22, x + 0.22, G, CEIL, z - 0.22, z + 0.22, mats.concrete)}
      {box("y", x - 0.225, x + 0.225, G, G + 0.9, z - 0.225, z + 0.225, mats.yellow)}
    </group>)}
    {kit ? leds.map(([x, z, r], i) => <ModelPart key={`l${i}`} file="garage" node="gLed" position={[x, ledY(z), z]} rotation-y={r} shadow={false} />) : leds.map(([x, z, r], i) => <group key={`l${i}`} position={[x, ledY(z), z]} rotation-y={r}>
      <mesh material={mats.housing}><boxGeometry args={[2.4, 0.06, 0.16]} /></mesh>
      <mesh position={[0, -0.031, 0]} rotation-x={Math.PI / 2} material={mats.led}><planeGeometry args={[2.3, 0.1]} /></mesh>
    </group>)}
    {/* The two boom gates just inside the portal: the way in's post on the right (its arm across the right lane), the
        way out's on the left (turned round, its arm across the left lane, its plate facing the way out). */}
    {(["in", "out"] as const).map((k) => {
      const gt = g.gates[k], len = gt.x1 - gt.x0 - 0.35;
      return <group key={k} position={[gt.x, GATE_Y, gateZ]} rotation-y={k === "in" ? 0 : Math.PI}>
        {kit ? <ModelPart file="garage" node="gGatePost" /> : <>
          {box("post", -0.16, 0.16, 0, armY + 0.12, -0.16, 0.16, mats.yellow)}
          {box("cap", -0.17, 0.17, armY + 0.12, armY + 0.18, -0.17, 0.17, mats.black)}
        </>}
        <group ref={(r) => { arms.current[k] = r; }} position={[0, armY, 0.22]}>
          {kit ? <ModelPart file="garage" node="gArm" scale={[len / 5, 1, 1]} />
            : <mesh position={[-len / 2, 0, 0]} material={mats.arm} castShadow><boxGeometry args={[len, 0.09, 0.05]} /></mesh>}
        </group>
        <mesh position={[0, 0.7, kit ? 0.172 : 0.161]} material={mats.sign}><planeGeometry args={[0.28, 0.14]} /></mesh>
      </group>;
    })}
  </Baked>
    <PStairsModel />
    {/* The stairs' signs: green over P's doorway on both sides of the lane's wall, P's plate on the shaft's front at
        its landing, and in the lobby, on the building's wall by the elevator, the blue parking sign over the way down. */}
    {(() => { const [d0, d1] = pDoorway(), dz = (d0 + d1) / 2, p = pPlan(); return <>
      <mesh position={[LEFT_FACE + 0.011, G + P_DOOR_H + 0.3, dz]} rotation-y={Math.PI / 2}><planeGeometry args={[0.54, 0.36]} /><meshBasicMaterial map={stairsTexture()} toneMapped={false} /></mesh>
      <mesh position={[P_X1 - 0.011, G + P_DOOR_H + 0.3, dz]} rotation-y={-Math.PI / 2}><planeGeometry args={[0.54, 0.36]} /><meshBasicMaterial map={stairsTexture()} toneMapped={false} /></mesh>
      <mesh position={[(CORE.x0 + P_X1) / 2 - 0.45, G + 1.65, CORE.z1 + 0.011]}><planeGeometry args={[0.3, 0.3]} /><meshStandardMaterial map={plateP()} emissive="#ffffff" emissiveIntensity={0.25} emissiveMap={plateP()} roughness={0.6} /></mesh>
      <mesh position={[CORE.x0 + 0.011, floorY(1) + 1.75, (p.x0 + p.xa) / 2 + 0.2]} rotation-y={Math.PI / 2}><planeGeometry args={[0.45, 0.3]} /><meshBasicMaterial map={parkingStairsTexture()} toneMapped={false} /></mesh>
    </>; })()}
  </group>
  </>;
}

/**
 * The garages near you (drawn), and their runtime: where you are (state.garage), the boom gates (yours and the room's
 * requests, the arms, cars' stops at them) and their ceiling lights for the light pool.
 */
export function Garages({ state }: { state: GameState }) {
  const mats = useMemo(makeMats, []);
  const gates = useRef(new Map<string, number>());
  const [near] = useNearGarages(state);
  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05), p = state.pos;
    const w = garageAt(p.x, p.z, p.y);
    state.garage = w ? { key: w.g.key, under: w.part === "hall" || p.y < -0.2 } : null;
    // My car's wish (as its driver): the way in for a resident stopped in front of it in the right lane, the way out
    // for anyone stopped behind it in the left lane; kept until the car is through.
    let req: string | null = null;
    for (const run of state.cars) {
      if (run.seat !== 0 || run.pos.y > 1 || run.pos.y < G - 1) continue;
      for (const g of garages()) {
        const [lx, lz] = toLocal(g.frame, run.pos.x, run.pos.z);
        if (lz > gateZ + 9 || lz < gateZ - 9 || lx < laneX0 - 2 || lx > laneX1 + 2) continue;
        const home = state.life.home, resident = home?.kind === "apartment" && home.building === g.key;
        for (const k of ["in", "out"] as const) if (wantsGate(k, lx, lz, run.speed, resident, state.gateReq === `${g.key}|${k}`)) req = `${g.key}|${k}`;
      }
    }
    // My bike the same way (riding it): the way in for a resident stopped in front, the way out for anyone stopped behind.
    const bike = state.scooter;
    if (bike.riding && !bike.fallen && bike.pos.y < 1 && bike.pos.y > G - 1) for (const g of garages()) {
      const [lx, lz] = toLocal(g.frame, bike.pos.x, bike.pos.z);
      if (lz > gateZ + 9 || lz < gateZ - 9 || lx < laneX0 - 2 || lx > laneX1 + 2) continue;
      const home = state.life.home, resident = home?.kind === "apartment" && home.building === g.key;
      for (const k of ["in", "out"] as const) if (wantsGate(k, lx, lz, bike.speed, resident, state.gateReq === `${g.key}|${k}`)) req = `${g.key}|${k}`;
    }
    state.gateReq = req;
    const boxes: GameState["gateBoxes"] = [];
    for (const g of garages()) for (const k of ["in", "out"] as const) {
      const key = `${g.key}|${k}`, open = req === key || state.gatePeers.includes(key);
      const v = stepGate(gates.current.get(key) ?? 0, open, dt);
      gates.current.set(key, v);
      const gt = g.gates[k];
      if (v < 0.5) { const [x, z] = toWorld(g.frame, (gt.x0 + gt.x1) / 2, gateZ + (k === "in" ? 0.22 : -0.22)); boxes.push({ x, z, hx: 0.06, hz: (gt.x1 - gt.x0) / 2, yaw: g.frame.rot + Math.PI / 2 }); }
    }
    state.gateBoxes = boxes;
    // The hall's lights (and the ramp's) for the light pool, while you're in it or on the ramp.
    if (state.garage) {
      const g = garages().find((x) => x.key === state.garage!.key)!;
      // Every light in it on at once, whatever the distance: four broad lights (never more than the light pool's
      // smallest size, so the pool never has to choose and switch them by nearness) — three along the hall's middle,
      // one over the ramp's way down under the lobby. The LED strips themselves are always lit.
      const mx = (g.hall.x0 + g.hall.x1) / 2, mz = (hallZ0 + GARAGE.hallZ1) / 2, step = (g.hall.x1 - g.hall.x0) / 3;
      // (On the stairs down from the lobby: over P's landing, over the half-way landing, and the lane by the doorway.)
      const [d0, d1] = pDoorway(), st = pPlan(), sx = (CORE.x0 + P_X1) / 2;
      const lights: [number, number, number, number, number?][] = w?.part === "stairs"
        ? [[sx, (st.x0 + st.xa) / 2, 8, 1.1, P_CEIL - 0.25], [sx, (st.east[0]!.x + st.xe) / 2, 8, 1.1, P_CEIL - 0.25], [(laneX0 + divX0) / 2, (d0 + d1) / 2, 14, 1.6]]
        : [[mx - step, mz, 17, 2.6], [mx, mz, 17, 2.6], [mx + step, mz, 17, 2.6], [(laneX0 + laneX1) / 2, (wellZ + CORE.z1) / 2 + 1, 18, 2.2]];
      lights.forEach(([lx, lz, distance, k, hy], i) => {
        // (Hung a little under the ceiling, so it's lit too.)
        const [x, z] = toWorld(g.frame, lx, lz), y = hy ?? (lz > wellZ ? tunnel - 0.3 : CEIL - 0.4);
        lightFixture({ id: `${g.key}:${w?.part === "stairs" ? "pst" : "garage"}${i}`, x, y, z, power: LAMP.power * k, distance, decay: LAMP.decay, color: "#eef4ff", room: "garage", must: true });
      });
    }
  });
  const gate = (key: string) => gates.current.get(key) ?? 0;
  if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __garages?: unknown }).__garages = near.map((g) => ({ key: g.key, frame: g.frame, hall: g.hall }));
  return <group name="perf:garages">{near.map((g) => <GarageView key={g.key} g={g} mats={mats} gate={gate} />)}</group>;
}

/** The garages within ~90 m of you (re-checked as you move). */
function useNearGarages(state: GameState): [Garage[], () => void] {
  const ref = useRef<Garage[]>([]);
  const [, force] = useForce();
  useFrame(() => {
    const p = state.pos, list = garages().filter((g) => Math.hypot((g.allW.x0 + g.allW.x1) / 2 - p.x, (g.allW.z0 + g.allW.z1) / 2 - p.z) < 110);
    if (list.length !== ref.current.length || list.some((g, i) => g !== ref.current[i])) { ref.current = list; force(); }
  });
  return [ref.current, force];
}
function useForce(): [number, () => void] { const [n, f] = useReducer((x: number) => x + 1, 0); return [n, f as () => void]; }
