import { useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { quality } from "./quality";
import { SIDEWALK_H, blockIndex, generateCity } from "./config";
import type { GameState } from "./state";
import { garageAt, garages, GARAGE } from "./garage";
import { toWorld } from "./restaurantRoom";

const BOX = 36, HEIGHT = 18;
/** How many garages' open cuts it rains into (below the street). */
const CUTS = 3;
/** How many nearby buildings the rain knows to stay out of. */
const ROOFS = 40;

/**
 * Rain around the camera: a fixed set of streaks, each falling and wrapping inside a box that follows the camera.
 * All the movement happens on the graphics card (one draw, no work per drop on the CPU). Streaks fade with how hard
 * it rains, lean with a little wind and are hidden when it's dry.
 */
export function Rain({ state }: { state: GameState }) {
  const camera = useThree((t) => t.camera);
  const count = Math.round(2400 * Math.min(1, quality().detail + 0.2));
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry(), pos = new Float32Array(count * 6), seed = new Float32Array(count * 2 * 4);
    for (let i = 0; i < count; i++) {
      const x = Math.random() * BOX, y = Math.random() * HEIGHT, z = Math.random() * BOX, speed = 0.8 + Math.random() * 0.4;
      for (let e = 0; e < 2; e++) { pos.set([0, e, 0], i * 6 + e * 3); seed.set([x, y, z, speed], i * 8 + e * 4); }
    }
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    return g;
  }, [count]);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 }, center: { value: new THREE.Vector3() }, amount: { value: 0 }, light: { value: 1 }, roofs: { value: Array.from({ length: ROOFS }, () => new THREE.Vector4(0, 0, -1, -1)) }, cuts: { value: Array.from({ length: CUTS }, () => new THREE.Vector4(0, 0, -1, -1)) }, covered: { value: Array.from({ length: CUTS * 3 }, () => new THREE.Vector4(0, 0, -1, -1)) }, under: { value: 0 }, tops: { value: new Array(ROOFS).fill(0) } },
    vertexShader: /* glsl */`
      attribute vec4 seed; uniform float time; uniform vec3 center; uniform float amount; uniform vec4 roofs[${ROOFS}]; uniform float tops[${ROOFS}]; uniform vec4 cuts[${CUTS}]; uniform vec4 covered[${CUTS * 3}]; uniform float under;
      varying float vA;
      void main() {
        float fall = mod(seed.y - time * 18.0 * seed.w, ${HEIGHT.toFixed(1)});
        // Each drop lives in a box that follows the camera, wrapped so the rain never runs out at its edge.
        vec3 p = vec3(mod(seed.x - center.x + time * 1.5, ${BOX.toFixed(1)}), fall, mod(seed.z - center.z, ${BOX.toFixed(1)}));
        p.xz -= ${(BOX / 2).toFixed(1)};
        p += vec3(center.x, center.y - 6.0, center.z);
        p += position.y * vec3(0.08, 0.95, 0.0);
        // Only some of the drops when it's light rain.
        vA = step(fract(seed.x * 13.7 + seed.z * 7.1), amount) * (0.35 + 0.65 * position.y);
        // No rain inside buildings (under their roofs): only outside, seen through the windows.
        for (int i = 0; i < ${ROOFS}; i++) {
          vec4 r = roofs[i];
          if (p.x > r.x && p.x < r.z && p.z > r.y && p.z < r.w && p.y < tops[i]) vA = 0.0;
        }
        // Nor under the street (a garage's hall and ramp), except over the open cut down to a garage's portal:
        // it rains into that, and you see it from down there.
        if (p.y < -0.05) {
          bool open = false;
          for (int i = 0; i < ${CUTS}; i++) { vec4 c = cuts[i]; if (p.x > c.x && p.x < c.z && p.z > c.y && p.z < c.w) open = true; }
          if (!open) vA = 0.0;
        }
        // From inside a garage (under its roof: the lobby's floor, the street over the hall), none over its roofed
        // parts at any height — its ceiling is only drawn from inside, so they'd show through it.
        if (under > 0.5) for (int i = 0; i < ${CUTS * 3}; i++) { vec4 c = covered[i]; if (p.x > c.x && p.x < c.z && p.z > c.y && p.z < c.w) vA = 0.0; }
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float light; varying float vA;
      void main() { if (vA < 0.01) discard; gl_FragColor = vec4(vec3(0.82, 0.86, 0.95) * light, 0.55 * vA); }`,
  }), []);
  const lines = useRef<THREE.LineSegments>(null);
  // The buildings round the camera (the 3 × 3 blocks it's in): their footprints and roofs, refreshed by block.
  const roofsAt = useRef("");
  useFrame((_, dt) => {
    const bi = blockIndex(camera.position.x), bj = blockIndex(camera.position.z), key = `${bi},${bj}`;
    if (key !== roofsAt.current) {
      roofsAt.current = key;
      const list = generateCity(state.worldSeed, camera.position.x, camera.position.z, 1).buildings
        .sort((a, b) => Math.hypot(a.x - camera.position.x, a.z - camera.position.z) - Math.hypot(b.x - camera.position.x, b.z - camera.position.z)).slice(0, ROOFS);
      const roofs = mat.uniforms["roofs"]!.value as THREE.Vector4[], tops = mat.uniforms["tops"]!.value as number[];
      for (let i = 0; i < ROOFS; i++) {
        const b = list[i];
        if (b) { roofs[i]!.set(b.x - b.w / 2 - 0.05, b.z - b.d / 2 - 0.05, b.x + b.w / 2 + 0.05, b.z + b.d / 2 + 0.05); tops[i] = SIDEWALK_H + b.h + 0.6; }
        else { roofs[i]!.set(0, 0, -1, -1); tops[i] = 0; }
      }
    }
    // The garages' open cuts nearest the camera (the sidewalk between the kerb and the portal, over both lanes).
    const cuts = mat.uniforms["cuts"]!.value as THREE.Vector4[], cov = mat.uniforms["covered"]!.value as THREE.Vector4[];
    const near = garages().map((g) => ({ g, d: Math.hypot(g.frame.ox - camera.position.x, g.frame.oz - camera.position.z) })).sort((a, b) => a.d - b.d).slice(0, CUTS);
    for (let i = 0; i < CUTS; i++) {
      const g = near[i]?.g;
      if (!g) { cuts[i]!.set(0, 0, -1, -1); for (let k = 0; k < 3; k++) cov[i * 3 + k]!.set(0, 0, -1, -1); continue; }
      const pts = [toWorld(g.frame, GARAGE.laneX0, 0), toWorld(g.frame, GARAGE.laneX1, 0), toWorld(g.frame, GARAGE.laneX0, g.kerb), toWorld(g.frame, GARAGE.laneX1, g.kerb)];
      cuts[i]!.set(Math.min(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[1])));
      // Its roofed parts: the strip inside the building (to the face), the tunnel and the hall.
      const sp = [toWorld(g.frame, GARAGE.laneX0 - 0.4, -0.05), toWorld(g.frame, GARAGE.laneX1 + 0.4, -0.05), toWorld(g.frame, GARAGE.laneX0 - 0.4, GARAGE.wellZ), toWorld(g.frame, GARAGE.laneX1 + 0.4, GARAGE.wellZ)];
      const rects = [{ x0: Math.min(...sp.map((q) => q[0])), z0: Math.min(...sp.map((q) => q[1])), x1: Math.max(...sp.map((q) => q[0])), z1: Math.max(...sp.map((q) => q[1])) }, g.tunnelW, g.hallW];
      rects.forEach((r, k) => (cov[i * 3 + k]!).set(r.x0 - 0.3, r.z0 - 0.3, r.x1 + 0.3, r.z1 + 0.3));
    }
    // (Only while the camera is under that roof: in the hall, or on the ramp past the portal.)
    const cw = camera.position.y < 0.5 ? garageAt(camera.position.x, camera.position.z, camera.position.y) : null;
    mat.uniforms["under"]!.value = cw && (cw.part === "hall" || cw.lz < 0.3) ? 1 : 0;
    const r = state.weather.rain, l = lines.current;
    if (!l) return;
    l.visible = r > 0.01 && !state.home;
    if (!l.visible) return;
    mat.uniforms["time"]!.value += Math.min(dt, 0.1);
    (mat.uniforms["center"]!.value as THREE.Vector3).copy(camera.position);
    mat.uniforms["amount"]!.value = r;
    mat.uniforms["light"]!.value = 1 - state.darkness * 0.55;
  });
  return <lineSegments ref={lines} geometry={geo} material={mat} frustumCulled={false} visible={false} />;
}
