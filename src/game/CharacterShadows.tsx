import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { groundAt, type GameState } from "./state";
import { quality } from "./quality";
import { wallBetween } from "./InteractionPrompt";

/** At most this many lights each lay a shadow of the character (the strongest at the character). */
const MAX_LIGHTS = 4;
/** How dark a shadow is when its light is all the light there is (the rest is the sky's fill and other lights). */
const DARKEST = 0.78;
/** Light that's always there besides the lamps and the sun (bounce, the environment's reflections). */
const AMBIENT_EXTRA = 0.25;
/** A shadow fades out this far (m) from the feet, so a long one from a lamp far off thins away instead of crossing the room. */
const REACH = 3.2;

const VERT = /* glsl */ `
uniform vec4 uLight; uniform float uPlane; uniform vec2 uFoot; uniform float uReach;
varying float vFade;
void main() {
  vec4 w = modelMatrix * vec4( position, 1.0 );
  vec3 p;
  if ( uLight.w > 0.5 ) {
    // A lamp: along the line from it through the point down to the floor.
    float dy = max( uLight.y - w.y, 0.06 );
    p = uLight.xyz + ( w.xyz - uLight.xyz ) * ( ( uLight.y - uPlane ) / dy );
  } else {
    // The sun or the moon: along its direction (uLight.xyz points toward it).
    vec3 d = normalize( uLight.xyz );
    p = w.xyz - d * ( ( w.y - uPlane ) / max( d.y, 0.08 ) );
  }
  p.y = uPlane;
  vFade = 1.0 - smoothstep( uReach * 0.4, uReach, distance( p.xz, uFoot ) );
  gl_Position = projectionMatrix * viewMatrix * vec4( p, 1.0 );
}`;
const FRAG = /* glsl */ `
uniform float uDark; varying float vFade;
void main() { gl_FragColor = vec4( 0.0, 0.0, 0.0, uDark * vFade ); }`;

type Src = THREE.PointLight | THREE.DirectionalLight;

/**
 * A shadow of the character for every light that reaches him and doesn't already draw his shadow itself (plain
 * lamps, street lamps, lamps of rooms without shadow room on this device, and on Low every light — Low's lamps and
 * sun only shadow walls): his body flattened onto the floor away from the light, as dark as that light's share of
 * all the light on him — the farther the lamp, the fainter. Each is drawn once however its parts overlap (stencil),
 * and two lights' shadows darken each other where they cross.
 */
export function CharacterShadows({ state, root }: { state: GameState; root: React.RefObject<THREE.Group | null> }) {
  const scene = useThree((t) => t.scene), gl = useThree((t) => t.gl);
  const mats = useMemo(() => Array.from({ length: MAX_LIGHTS }, (_, i) => new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    uniforms: { uLight: { value: new THREE.Vector4() }, uPlane: { value: 0 }, uFoot: { value: new THREE.Vector2() }, uReach: { value: REACH }, uDark: { value: 0 } },
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    stencilWrite: true, stencilRef: i + 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
  })), []);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  const group = useRef<THREE.Group>(null);
  const proxies = useRef<{ src: THREE.Mesh; copies: THREE.Mesh[] }[]>([]);
  const lights = useRef<Src[]>([]);
  const hemis = useRef<THREE.HemisphereLight[]>([]);
  const frame = useRef(0);
  const stencilOK = useMemo(() => !!gl.getContextAttributes()?.stencil, [gl]);

  useFrame(() => {
    const g = group.current, r = root.current;
    if (!g || !r || !stencilOK) return;
    // The body's own parts (not the clothes: the body's capsules make his outline closely enough, and cost a few
    // draws a light).
    if (!proxies.current.length) {
      r.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !m.userData["body"]) return;
        const copies = mats.map((mat, i) => {
          const c = new THREE.Mesh(m.geometry, mat);
          c.matrixAutoUpdate = false; c.matrixWorldAutoUpdate = false; c.frustumCulled = false; c.renderOrder = -9 + i; c.userData["noShadow"] = true;
          c.visible = false; g.add(c); return c;
        });
        proxies.current.push({ src: m, copies });
      });
      if (!proxies.current.length) return;
    }
    if (frame.current++ % 60 === 0) {
      const ls: Src[] = [], hs: THREE.HemisphereLight[] = [];
      scene.traverse((o) => {
        if ((o as THREE.PointLight).isPointLight || (o as THREE.DirectionalLight).isDirectionalLight) ls.push(o as Src);
        else if ((o as THREE.HemisphereLight).isHemisphereLight) hs.push(o as THREE.HemisphereLight);
      });
      lights.current = ls; hemis.current = hs;
    }
    const hide = () => { for (const p of proxies.current) for (const c of p.copies) c.visible = false; };
    let shown = true;
    for (let o: THREE.Object3D | null = r; o; o = o.parent) if (!o.visible) { shown = false; break; }
    if (!shown) { hide(); return; } // (the body is hidden while the ragdoll shows)

    const p = state.pos, chest = new THREE.Vector3(p.x, p.y + 1.1, p.z);
    const indoors = !!state.level || (!!state.interior && state.interior.phase === "inside");
    const objects = quality().objectShadows;
    let ambient = AMBIENT_EXTRA;
    for (const h of hemis.current) if (h.visible) ambient += h.intensity;
    const seen = (o: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false; return true; };
    const cands: { L: Src; e: number }[] = [];
    let total = ambient;
    for (const L of lights.current) {
      if (!L.parent || L.intensity <= 0 || !seen(L)) continue;
      if ((L as THREE.DirectionalLight).isDirectionalLight) {
        if (indoors) continue;
        const d = (L as THREE.DirectionalLight).position.clone().sub((L as THREE.DirectionalLight).target.position).normalize();
        if (d.y <= 0.05) continue;
        const e = L.intensity * d.y;
        total += e;
        if (!(L.castShadow && objects)) cands.push({ L, e });
        continue;
      }
      const P = L as THREE.PointLight;
      if (P.position.y < -500) continue;
      const wp = P.getWorldPosition(new THREE.Vector3());
      const dist = wp.distanceTo(chest), D = P.distance || 40;
      if (dist >= D) continue;
      // Lamps of a room light only that room (or past a doorway's cut); the restaurants' and venues' lights only
      // indoors, the street's only outdoors; nothing through a wall.
      const room = P.userData["room"] as string | null | undefined, cut = P.userData["cut"] as { x: number; z: number; nx: number; nz: number } | null | undefined;
      if (room !== undefined && room !== null) {
        if (!indoors) continue;
        if (room !== state.lightRoom && !(cut && cut.nx * (p.x - cut.x) + cut.nz * (p.z - cut.z) >= 0)) continue;
      } else if (P.userData["restaurant"]) { if (!indoors) continue; }
      else if (indoors) continue;
      if (wallBetween(state, wp.x, wp.z, p.x, p.z)) continue;
      const k = Math.max(0, 1 - (dist / D) ** 4);
      const e = P.intensity * k * k / Math.max(dist ** P.decay, 1);
      total += e;
      // (Lights that already draw his shadow — shadowed lamps where bodies cast — need none drawn.)
      if (wp.y < p.y + 1.95) continue;
      if (P.castShadow && objects) continue;
      cands.push({ L, e });
    }
    cands.sort((a, b) => b.e - a.e);
    const floor = groundAt(state, p.x, p.z);
    r.updateMatrixWorld();
    for (let i = 0; i < MAX_LIGHTS; i++) {
      const c = cands[i], u = mats[i]!.uniforms;
      const dark = c ? DARKEST * c.e / total : 0;
      for (const pr of proxies.current) {
        const copy = pr.copies[i]!;
        copy.visible = dark > 0.02 && pr.src.visible;
        if (copy.visible) copy.matrixWorld.copy(pr.src.matrixWorld);
      }
      if (!c || dark <= 0.02) continue;
      if ((c.L as THREE.DirectionalLight).isDirectionalLight) {
        const D = c.L as THREE.DirectionalLight, d = D.position.clone().sub(D.target.position);
        u["uLight"]!.value.set(d.x, d.y, d.z, 0);
      } else { const w = c.L.getWorldPosition(new THREE.Vector3()); u["uLight"]!.value.set(w.x, w.y, w.z, 1); }
      u["uPlane"]!.value = floor + 0.012; u["uFoot"]!.value.set(p.x, p.z); u["uDark"]!.value = dark;
    }
  }, 0.7);
  return <group ref={group} />;
}
