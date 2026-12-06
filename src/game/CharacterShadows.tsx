import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { groundAt, type GameState } from "./state";
import { quality } from "./quality";
import { wallBetween } from "./InteractionPrompt";
import { BODY_ROOTS } from "./bodyRegistry";

/** Light slots: the player gets up to all of them, everyone else the strongest OTHER_LIGHTS. */
const MAX_LIGHTS = 4, OTHER_LIGHTS = 2;
/** At most this many bodies get shadows (the player and the nearest others to the camera), within REACH_CHARS m. */
const MAX_CHARS = 18, REACH_CHARS = 32;
/** How dark a shadow is when its light is all the light there is (the rest is the sky's fill and other lights). */
const DARKEST = 0.78;
/** Light that's always there besides the lamps and the sun (bounce, the environment's reflections). */
const AMBIENT_EXTRA = 0.25;
/** A shadow fades out this far (m) from the feet, so a long one from a lamp far off thins away instead of crossing the room. */
const REACH = 3.2;
/** Instances a shape can hold per light slot (enough for MAX_CHARS bodies' parts of that shape). */
const CAP = 160;

const VERT = /* glsl */ `
attribute vec4 aLight; attribute vec4 aPar;
varying float vA;
void main() {
  vec4 w = modelMatrix * instanceMatrix * vec4( position, 1.0 );
  float plane = aPar.x;
  vec3 p;
  if ( aLight.w > 0.5 ) {
    // A lamp: along the line from it through the point down to the floor.
    float dy = max( aLight.y - w.y, 0.06 );
    p = aLight.xyz + ( w.xyz - aLight.xyz ) * ( ( aLight.y - plane ) / dy );
  } else {
    // The sun or the moon: along its direction (aLight.xyz points toward it).
    vec3 d = normalize( aLight.xyz );
    p = w.xyz - d * ( ( w.y - plane ) / max( d.y, 0.08 ) );
  }
  p.y = plane;
  vA = aPar.w * ( 1.0 - smoothstep( ${REACH.toFixed(2)} * 0.4, ${REACH.toFixed(2)}, distance( p.xz, aPar.yz ) ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`;
const FRAG = /* glsl */ `
varying float vA;
void main() { gl_FragColor = vec4( 0.0, 0.0, 0.0, vA ); }`;

type Src = THREE.PointLight | THREE.DirectionalLight;
type Part = { mesh: THREE.Mesh; key: string };
type Batch = { mesh: THREE.InstancedMesh; light: THREE.InstancedBufferAttribute; par: THREE.InstancedBufferAttribute; n: number };

/** A body part's shape, the same for every character (one batch draws that part of everyone). */
const shapeKey = (g: THREE.BufferGeometry) => `${g.type}:${JSON.stringify((g as unknown as { parameters?: unknown }).parameters ?? g.uuid)}`;
const partsOf = new WeakMap<THREE.Object3D, Part[]>();
function parts(root: THREE.Object3D): Part[] {
  let p = partsOf.get(root);
  if (p && p.length) return p;
  p = [];
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.userData["body"]) p!.push({ mesh: m, key: shapeKey(m.geometry) }); });
  partsOf.set(root, p);
  return p;
}
const seen = (o: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false; return true; };

/**
 * Shadows of every character on screen — the player, other players, people in the street, staff, customers — one
 * for each light that reaches them and doesn't already draw their shadow itself (plain lamps, street lamps, restaurant
 * lights, lamps of rooms without shadow room on this device; on Low every light, whose lamps and sun only shadow
 * walls): the body flattened onto the floor away from that light, as dark as its share of all the light on them — the
 * farther the lamp, the fainter. Every body's same part is one instanced draw per light slot, so the cost hardly grows
 * with the number of people. Each slot's shadow is drawn once however its parts overlap (stencil), and two lights'
 * shadows darken each other where they cross.
 */
export function CharacterShadows({ state, root }: { state: GameState; root: React.RefObject<THREE.Group | null> }) {
  const scene = useThree((t) => t.scene), gl = useThree((t) => t.gl), camera = useThree((t) => t.camera);
  const mats = useMemo(() => Array.from({ length: MAX_LIGHTS }, (_, i) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    stencilWrite: true, stencilRef: i + 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  })), []);
  const group = useRef<THREE.Group>(null);
  const batches = useRef(new Map<string, Batch[]>());
  useEffect(() => () => {
    mats.forEach((m) => m.dispose());
    for (const bs of batches.current.values()) for (const b of bs) { b.mesh.geometry.dispose(); b.mesh.dispose(); }
    batches.current.clear();
  }, [mats]);
  const lights = useRef<Src[]>([]);
  const hemis = useRef<THREE.HemisphereLight[]>([]);
  const frame = useRef(0);
  const stencilOK = useMemo(() => !!gl.getContextAttributes()?.stencil, [gl]);
  const tmp = useMemo(() => ({ v: new THREE.Vector3(), lp: [] as { L: Src; w: THREE.Vector3; dir?: THREE.Vector3 }[] }), []);

  const batchesFor = (key: string, geo: THREE.BufferGeometry): Batch[] => {
    let bs = batches.current.get(key);
    if (bs) return bs;
    bs = mats.map((mat, i) => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = geo.index ? geo.index.clone() : null; g.setAttribute("position", geo.getAttribute("position").clone());
      const light = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4), par = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
      light.setUsage(THREE.DynamicDrawUsage); par.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("aLight", light); g.setAttribute("aPar", par);
      const mesh = new THREE.InstancedMesh(g, mat, CAP);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.matrixAutoUpdate = false; mesh.matrixWorldAutoUpdate = false; mesh.frustumCulled = false;
      mesh.renderOrder = -9 + i; mesh.userData["noShadow"] = true; mesh.count = 0; mesh.visible = false;
      group.current!.add(mesh);
      return { mesh, light, par, n: 0 };
    });
    batches.current.set(key, bs);
    return bs;
  };

  useFrame(() => {
    const g = group.current;
    if (!g || !stencilOK) return;
    if (frame.current++ % 60 === 0) {
      const ls: Src[] = [], hs: THREE.HemisphereLight[] = [];
      scene.traverse((o) => {
        if ((o as THREE.PointLight).isPointLight || (o as THREE.DirectionalLight).isDirectionalLight) ls.push(o as Src);
        else if ((o as THREE.HemisphereLight).isHemisphereLight) hs.push(o as THREE.HemisphereLight);
      });
      lights.current = ls; hemis.current = hs;
    }
    for (const bs of batches.current.values()) for (const b of bs) b.n = 0;

    const p = state.pos;
    const indoors = !!state.level || (!!state.interior && state.interior.phase === "inside");
    const objects = quality().objectShadows;
    let ambient = AMBIENT_EXTRA;
    for (const h of hemis.current) if (h.visible) ambient += h.intensity;
    // The lights that count this frame, with their places.
    const lp = tmp.lp; lp.length = 0;
    for (const L of lights.current) {
      if (!L.parent || L.intensity <= 0 || !seen(L)) continue;
      if ((L as THREE.DirectionalLight).isDirectionalLight) {
        if (indoors) continue;
        const D = L as THREE.DirectionalLight, d = D.position.clone().sub(D.target.position).normalize();
        if (d.y <= 0.05) continue;
        lp.push({ L, w: d, dir: d });
        continue;
      }
      if ((L as THREE.PointLight).position.y < -500) continue;
      const room = L.userData["room"] as string | null | undefined;
      // Lamps of a room only indoors, the restaurants' and venues' only indoors, the street's only outdoors.
      if (room !== undefined && room !== null) { if (!indoors) continue; }
      else if (L.userData["restaurant"]) { if (!indoors) continue; }
      else if (indoors) continue;
      lp.push({ L, w: L.getWorldPosition(new THREE.Vector3()) });
    }

    // Who gets shadows: the player first, then the nearest others in view range (on the player's floor when inside).
    const me = root.current;
    me?.updateMatrixWorld();
    const floorMe = groundAt(state, p.x, p.z);
    const cam = camera.position;
    const others: { r: THREE.Object3D; d: number; w: THREE.Vector3 }[] = [];
    for (const r of BODY_ROOTS) {
      if (r === me || !seen(r)) continue;
      const w = r.getWorldPosition(new THREE.Vector3()), d = w.distanceTo(cam);
      if (d > REACH_CHARS) continue;
      if (indoors && (Math.abs(w.y - floorMe) > 1.4 || wallBetween(state, p.x, p.z, w.x, w.z))) continue;
      if (!indoors && w.y > floorMe + 3) continue;
      others.push({ r, d, w });
    }
    others.sort((a, b) => a.d - b.d);
    const list: { r: THREE.Object3D; x: number; y: number; z: number; floor: number; n: number; fade: number }[] = [];
    if (me && seen(me)) list.push({ r: me, x: p.x, y: floorMe, z: p.z, floor: floorMe, n: MAX_LIGHTS, fade: 1 });
    for (const o of others.slice(0, MAX_CHARS - list.length)) list.push({ r: o.r, x: o.w.x, y: o.w.y, z: o.w.z, floor: o.w.y, n: OTHER_LIGHTS, fade: 1 - THREE.MathUtils.smoothstep(o.d, REACH_CHARS - 8, REACH_CHARS) });

    const cands: { i: number; e: number }[] = [];
    for (const c of list) {
      const chest = tmp.v.set(c.x, c.floor + 1.1, c.z);
      cands.length = 0;
      let total = ambient;
      for (let i = 0; i < lp.length; i++) {
        const { L, w, dir } = lp[i]!;
        if (dir) {
          const e = L.intensity * dir.y;
          total += e;
          if (!(L.castShadow && objects)) cands.push({ i, e });
          continue;
        }
        const P = L as THREE.PointLight, dist = w.distanceTo(chest), D = P.distance || 40;
        if (dist >= D) continue;
        const room = P.userData["room"] as string | null | undefined, cut = P.userData["cut"] as { x: number; z: number; nx: number; nz: number } | null | undefined;
        if (room != null && room !== state.lightRoom && !(cut && cut.nx * (c.x - cut.x) + cut.nz * (c.z - cut.z) >= 0)) continue;
        if (indoors && wallBetween(state, w.x, w.z, c.x, c.z)) continue;
        const k = Math.max(0, 1 - (dist / D) ** 4);
        const e = P.intensity * k * k / Math.max(dist ** P.decay, 1);
        total += e;
        // (Lights that already draw the body's shadow — shadowed lamps where bodies cast — need none drawn.)
        if (w.y < c.floor + 1.95) continue;
        if (P.castShadow && objects) continue;
        cands.push({ i, e });
      }
      if (!cands.length) continue;
      cands.sort((a, b) => b.e - a.e);
      const ps = parts(c.r);
      for (let s = 0; s < Math.min(c.n, cands.length); s++) {
        const cd = cands[s]!, dark = DARKEST * cd.e / total * c.fade;
        if (dark <= 0.02) break;
        const { w, dir } = lp[cd.i]!;
        for (const pt of ps) {
          if (!pt.mesh.visible) continue;
          const b = batchesFor(pt.key, pt.mesh.geometry)[s]!;
          if (b.n >= CAP) continue;
          b.mesh.setMatrixAt(b.n, pt.mesh.matrixWorld);
          if (dir) b.light.setXYZW(b.n, dir.x, dir.y, dir.z, 0); else b.light.setXYZW(b.n, w.x, w.y, w.z, 1);
          b.par.setXYZW(b.n, c.floor + 0.012, c.x, c.z, dark);
          b.n++;
        }
      }
    }
    for (const bs of batches.current.values()) for (const b of bs) {
      b.mesh.count = b.n; b.mesh.visible = b.n > 0;
      if (b.n) { b.mesh.instanceMatrix.needsUpdate = true; b.light.needsUpdate = true; b.par.needsUpdate = true; }
    }
  }, 0.7);
  return <group ref={group} />;
}
