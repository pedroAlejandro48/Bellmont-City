import * as THREE from "three";

/**
 * Point lights cut off at a wall. A light without shadows shines through every wall; a "cut" keeps one to one side
 * of a vertical plane — a doorway's — so a room seen through an open door (or the elevator seen through its open
 * doors) can be lit for real without its light leaking into the room you're in.
 *
 * Every lit material (lambert, phong, standard, physical, toon) gets, once and for all, two small uniform arrays
 * shared by reference (UniformsUtils.clone passes typed arrays through), so setting a cut never rebuilds a shader:
 * per cut, the light's world position (w = 1 when in use) and the plane (world: n·p + d ≥ 0 is kept). In the shader
 * each point light finds its cut by its position (no reliance on the order three sorts lights in).
 */
export const LIGHT_CUTS = 6;
const POS = new Float32Array(LIGHT_CUTS * 4), PLANE = new Float32Array(LIGHT_CUTS * 4);

let patched = false;
export function patchLightCuts() {
  if (patched) return;
  patched = true;
  const C = THREE.ShaderChunk as Record<string, string>;
  C["lights_pars_begin"] += `
#if NUM_POINT_LIGHTS > 0
uniform vec4 lightCutPos[ ${LIGHT_CUTS} ];
uniform vec4 lightCutPlane[ ${LIGHT_CUTS} ];
float lightCut( const in vec3 lightView, const in vec3 pView ) {
	for ( int k = 0; k < ${LIGHT_CUTS}; k ++ ) {
		if ( lightCutPos[ k ].w < 0.5 ) continue;
		vec3 lv = ( viewMatrix * vec4( lightCutPos[ k ].xyz, 1.0 ) ).xyz;
		if ( distance( lv, lightView ) > 0.03 ) continue;
		vec3 nv = mat3( viewMatrix ) * lightCutPlane[ k ].xyz;
		float d = lightCutPlane[ k ].w - dot( nv, viewMatrix[ 3 ].xyz );
		return step( 0.0, dot( nv, pView ) + d );
	}
	return 1.0;
}
#endif
`;
  const call = "getPointLightInfo( pointLight, geometryPosition, directLight );";
  if (!C["lights_fragment_begin"]!.includes(call)) return;
  C["lights_fragment_begin"] = C["lights_fragment_begin"]!.replace(call, `${call}\n\t\tdirectLight.color *= lightCut( pointLight.position, geometryPosition );`);
  for (const id of ["lambert", "phong", "standard", "physical", "toon"]) {
    const s = THREE.ShaderLib[id as keyof typeof THREE.ShaderLib] as { uniforms: Record<string, THREE.IUniform> } | undefined;
    if (!s) continue;
    s.uniforms["lightCutPos"] = { value: POS };
    s.uniforms["lightCutPlane"] = { value: PLANE };
  }
}

/** Set cut `k`: the light at world `light` keeps to where (nx, nz)·(p − o) ≥ 0; null clears it. */
export function setLightCut(k: number, light: THREE.Vector3 | null, cut?: { x: number; z: number; nx: number; nz: number }) {
  if (!light || !cut) { POS[k * 4 + 3] = 0; return; }
  const l = Math.hypot(cut.nx, cut.nz) || 1, nx = cut.nx / l, nz = cut.nz / l;
  POS[k * 4] = light.x; POS[k * 4 + 1] = light.y; POS[k * 4 + 2] = light.z; POS[k * 4 + 3] = 1;
  PLANE[k * 4] = nx; PLANE[k * 4 + 1] = 0; PLANE[k * 4 + 2] = nz; PLANE[k * 4 + 3] = -(nx * cut.x + nz * cut.z);
}
