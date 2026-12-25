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
/**
 * Spot lights (headlights…) into the apartment floor you're on, only through its windows: for a surface inside that
 * floor, the line to the light must leave the floor through a window opening of the room the surface is in, so the
 * light falls in the window's shape, at the angle it really comes from (from the street below: up onto the ceiling).
 * WIN_FRAME: (ox, oz, cos, sin) of the floor's frame, WIN_B: (minX, maxX, minZ, maxZ), WIN_H: (on, floor y, ceiling,
 * window side), WIN_R: (hallway's end z, bedroom wall x, bathroom x0, x1), WIN_R2: (bathroom z0), WIN_F: front windows
 * (a0, a1, y0, y1), WIN_S: the window side's.
 */
export const WIN_FRAME = new Float32Array(4), WIN_B = new Float32Array(4), WIN_H = new Float32Array(4), WIN_R = new Float32Array(4), WIN_R2 = new Float32Array(4);
export const WIN_F = new Float32Array(16), WIN_S = new Float32Array(8);
WIN_R2[3] = 1;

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
#if NUM_SPOT_LIGHTS > 0 || NUM_DIR_LIGHTS > 0 || NUM_HEMI_LIGHTS > 0
uniform vec4 winFrame; uniform vec4 winB; uniform vec4 winH; uniform vec4 winR; uniform vec4 winR2;
uniform vec4 winF[ 4 ]; uniform vec4 winS[ 2 ];
vec3 winLocal( const in vec3 pv ) {
	vec3 w = transpose( mat3( viewMatrix ) ) * ( pv - viewMatrix[ 3 ].xyz );
	vec2 d = w.xz - winFrame.xy;
	return vec3( d.x * winFrame.z - d.y * winFrame.w, w.y - winH.y, d.x * winFrame.w + d.y * winFrame.z );
}
float winZone( const in vec3 q ) {
	if ( q.z < winR.x ) return 0.0;
	if ( q.x >= winR.z && q.x <= winR.w && q.z >= winR2.x ) return 2.0;
	return q.x < winR.y ? 1.0 : 3.0;
}
float winIn( const in vec4 w, const in float a, const in float y ) {
	float e = min( min( a - w.x, w.y - a ), min( y - w.z, w.w - y ) );
	return smoothstep( 0.0, 0.04, e );
}
bool winInside( const in vec3 p ) {
	return !( abs( p.x ) > winB.y + 0.03 || p.z < winB.z - 0.03 || p.z > winB.w + 0.03 || p.y < -0.25 || p.y > winH.z + 0.25 );
}
float winPass( const in vec3 lightView, const in vec3 pView ) {
	if ( winH.x < 0.5 ) return 1.0;
	vec3 p = winLocal( pView );
	if ( !winInside( p ) ) return 1.0;
	vec3 l = winLocal( lightView );
	vec3 d = l - p;
	// Where the line leaves the floor's box: the first outside wall it crosses.
	float t = 1e9; int face = -1;
	if ( d.z > 1e-5 ) { float k = ( winB.w - p.z ) / d.z; if ( k < t ) { t = k; face = 0; } }
	if ( d.z < -1e-5 ) { float k = ( winB.z - p.z ) / d.z; if ( k < t ) { t = k; face = 2; } }
	if ( d.x > 1e-5 ) { float k = ( winB.y - p.x ) / d.x; if ( k < t ) { t = k; face = winH.w > 0.0 ? 1 : 3; } }
	if ( d.x < -1e-5 ) { float k = ( winB.x - p.x ) / d.x; if ( k < t ) { t = k; face = winH.w < 0.0 ? 1 : 3; } }
	if ( face < 0 || t >= 1.0 ) return 1.0;
	vec3 e = p + d * max( t, 0.0 );
	if ( e.y < 0.0 || e.y > winH.z ) return 0.0;
	// (Only the room the surface is in: its own windows.)
	vec3 ein = e - vec3( face == 1 ? sign( winH.w ) * 0.05 : 0.0, 0.0, face == 0 ? 0.05 : 0.0 );
	if ( winZone( ein ) != winZone( p ) ) return 0.0;
	float k = 0.0;
	if ( face == 0 ) { for ( int i = 0; i < 4; i ++ ) k = max( k, winIn( winF[ i ], e.x, e.y ) ); }
	else if ( face == 1 ) { for ( int i = 0; i < 2; i ++ ) k = max( k, winIn( winS[ i ], e.z, e.y ) ); }
	return k;
}
// The sun or moon (no shadows: Low) into the room you're in only through its windows; and the sky's fill, which
// Sky turns down while you're inside, kept at its outdoor strength for everything outside that room.
float winSun( const in vec3 dirView, const in vec3 pView ) {
	if ( winH.x < 0.5 || winR2.y < 0.5 ) return 1.0;
	return winPass( pView + dirView * 400.0, pView );
}
float winSky( const in vec3 pView ) {
	if ( winH.x < 0.5 ) return 1.0;
	return winInside( winLocal( pView ) ) ? 1.0 : winR2.w;
}
#endif
`;
  const spot = "getSpotLightInfo( spotLight, geometryPosition, directLight );";
  if (C["lights_fragment_begin"]!.includes(spot)) C["lights_fragment_begin"] = C["lights_fragment_begin"]!.replace(spot, `${spot}\n\t\tdirectLight.color *= winPass( spotLight.position, geometryPosition );`);
  const dir = "getDirectionalLightInfo( directionalLight, directLight );";
  if (C["lights_fragment_begin"]!.includes(dir)) C["lights_fragment_begin"] = C["lights_fragment_begin"]!.replace(dir, `${dir}\n\t\tdirectLight.color *= winSun( directionalLight.direction, geometryPosition );`);
  const hemi = "irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal );";
  if (C["lights_fragment_begin"]!.includes(hemi)) C["lights_fragment_begin"] = C["lights_fragment_begin"]!.replace(hemi, "irradiance += getHemisphereLightIrradiance( hemisphereLights[ i ], geometryNormal ) * winSky( geometryPosition );");
  const call = "getPointLightInfo( pointLight, geometryPosition, directLight );";
  if (!C["lights_fragment_begin"]!.includes(call)) return;
  C["lights_fragment_begin"] = C["lights_fragment_begin"]!.replace(call, `${call}\n\t\tdirectLight.color *= lightCut( pointLight.position, geometryPosition );`);
  // A point or spot light that doesn't reach this spot (out of its range, outside its cone, switched off or parked)
  // skips its cut, window, shadow and lighting work: they would all be multiplied by its zero colour. Each lit pixel
  // goes through every light of the scene (twenty and more at night on High), so that was most of its cost.
  C["lights_fragment_begin"] = skipUnlit(skipUnlit(C["lights_fragment_begin"]!, call), spot);
  C["lights_pars_begin"] += "\n#if NUM_POINT_LIGHTS > 0 || NUM_SPOT_LIGHTS > 0\nuniform int lightsMax;\n#endif\n";
  C["lights_fragment_begin"] = shortLoop(shortLoop(C["lights_fragment_begin"]!, "POINT", "pointLight"), "SPOT", "spotLight");
  for (const id of ["lambert", "phong", "standard", "physical", "toon"]) {
    const s = THREE.ShaderLib[id as keyof typeof THREE.ShaderLib] as { uniforms: Record<string, THREE.IUniform> } | undefined;
    if (!s) continue;
    s.uniforms["lightsMax"] = { value: 1000 };
    s.uniforms["lightCutPos"] = { value: POS };
    s.uniforms["lightCutPlane"] = { value: PLANE };
    s.uniforms["winFrame"] = { value: WIN_FRAME }; s.uniforms["winB"] = { value: WIN_B }; s.uniforms["winH"] = { value: WIN_H };
    s.uniforms["winR"] = { value: WIN_R }; s.uniforms["winR2"] = { value: WIN_R2 }; s.uniforms["winF"] = { value: WIN_F }; s.uniforms["winS"] = { value: WIN_S };
  }
}

const DIRECT = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
/** Wraps one light loop's body after `info` (the call filling directLight) up to its RE_Direct in `if ( directLight.visible )`. */
function skipUnlit(chunk: string, info: string): string {
  const a = chunk.indexOf(info), b = a < 0 ? -1 : chunk.indexOf(DIRECT, a);
  if (a < 0 || b < 0) return chunk;
  const at = a + info.length, end = b + DIRECT.length;
  return `${chunk.slice(0, at)}\n\t\tif ( directLight.visible ) {${chunk.slice(at, end)}\n\t\t}${chunk.slice(end)}`;
}

/**
 * three writes a lit shader's light loop out in full, once per light: with some thirty lights each shader was thirty
 * copies of the whole lighting sum, which Windows' shader compiler takes many seconds over (each, and there are a
 * hundred). Only the lights with shadows need that (each reads its own shadow picture); the rest go through one real
 * loop. Its end comes from a uniform, so no compiler writes it out again.
 */
export function shortLoop(chunk: string, KIND: string, name: string): string {
  const from = `for ( int i = 0; i < NUM_${KIND}_LIGHTS; i ++ ) {`, a = chunk.indexOf(from), end = "#pragma unroll_loop_end", b = a < 0 ? -1 : chunk.indexOf(end, a);
  if (a < 0 || b < 0) return chunk;
  const body = chunk.slice(a + from.length, chunk.lastIndexOf("}", b));
  // (Without the parts for lights with shadows or a picture.)
  const plain = body.replace(/\t*#if[\s\S]*?#endif\n/g, "").replace(/\t*#undef.*\n/g, "").replaceAll("[ i ]", "[ j ]");
  return `${chunk.slice(0, a)}for ( int i = 0; i < NUM_${KIND}_LIGHT_SHADOWS; i ++ ) {${body}}\n\t${end}
	int ${name}End = min( lightsMax, NUM_${KIND}_LIGHTS );
	for ( int j = NUM_${KIND}_LIGHT_SHADOWS; j < ${name}End; j ++ ) {${plain}}
${chunk.slice(b + end.length)}`;
}

/** Set cut `k`: the light at world `light` keeps to where (nx, nz)·(p − o) ≥ 0; null clears it. */
export function setLightCut(k: number, light: THREE.Vector3 | null, cut?: { x: number; z: number; nx: number; nz: number }) {
  if (!light || !cut) { POS[k * 4 + 3] = 0; return; }
  const l = Math.hypot(cut.nx, cut.nz) || 1, nx = cut.nx / l, nz = cut.nz / l;
  POS[k * 4] = light.x; POS[k * 4 + 1] = light.y; POS[k * 4 + 2] = light.z; POS[k * 4 + 3] = 1;
  PLANE[k * 4] = nx; PLANE[k * 4 + 1] = 0; PLANE[k * 4 + 2] = nz; PLANE[k * 4 + 3] = -(nx * cut.x + nz * cut.z);
}

/** The apartment floor the spot lights reach only through the windows of (null: none). */
export function setWindowFloor(f: null | {
  frame: { ox: number; oz: number; c: number; s: number }; bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  y: number; ceiling: number; ws: number; hallEnd: number; divX: number; bath: { x0: number; x1: number; z0: number };
  front: { a0: number; a1: number; y0: number }[]; side: { a0: number; a1: number; y0: number }[]; top: number;
}) {
  if (!f) { WIN_H[0] = 0; return; }
  const sun = WIN_R2[1]!, sky = WIN_R2[3]!;
  WIN_FRAME.set([f.frame.ox, f.frame.oz, f.frame.c, f.frame.s]);
  WIN_B.set([f.bounds.minX, f.bounds.maxX, f.bounds.minZ, f.bounds.maxZ]);
  WIN_H.set([1, f.y, f.ceiling, f.ws]);
  WIN_R.set([f.hallEnd, f.divX, f.bath.x0, f.bath.x1]); WIN_R2[0] = f.bath.z0; WIN_R2[1] = sun; WIN_R2[3] = sky;
  WIN_F.fill(0); WIN_S.fill(0);
  f.front.slice(0, 4).forEach((w, i) => WIN_F.set([w.a0, w.a1, w.y0, f.top], i * 4));
  f.side.slice(0, 2).forEach((w, i) => WIN_S.set([w.a0, w.a1, w.y0, f.top], i * 4));
}

/** Whether a room box is set (an apartment floor, or the venue/restaurant you're inside). */
export function windowBoxOn() { return WIN_H[0]! > 0.5; }
/**
 * Sky's part: `sun` = the sun and moon reach the room's inside only through its windows (Low: no shadows to stop
 * them); `outside` = how much stronger the sky's fill is for everything outside the room than inside it.
 */
export function setWindowSky(sun: boolean, outside: number) { WIN_R2[1] = sun ? 1 : 0; WIN_R2[3] = outside; }
