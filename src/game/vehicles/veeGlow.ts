// The Strada RR's headlight glow: light round the V itself, V-shaped from wherever it's seen (a round sprite looked
// stuck on in front of it). Every pixel of a box round the lamp works out how near its line of sight passes to the
// V's own line, and is lit by that; its depth is the V's, so the bike hides it exactly where it hides the V.

import * as THREE from "three";

const REACH = 0.26, N = 13; // how far the light spreads (m), points along the V

const VERT = `varying vec3 vLocal; varying vec3 vEye;
void main() { vLocal = position; vEye = (inverse(modelViewMatrix) * vec4(0., 0., 0., 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const FRAG = `uniform vec3 uPts[${N}]; uniform float uOn; uniform mat4 uMVP;
varying vec3 vLocal; varying vec3 vEye;
void main() {
  vec3 rd = normalize(vLocal - vEye); float best = 1e9; vec3 at = uPts[0];
  for (int i = 0; i < ${N - 1}; i++) {
    // The nearest the line of sight comes to this piece of the V.
    vec3 a = uPts[i], u = uPts[i + 1] - a, w = a - vEye;
    float uu = dot(u, u), ur = dot(u, rd), uw = dot(u, w), rw = dot(rd, w);
    float s = clamp((ur * rw - uw) / max(uu - ur * ur, 1e-7), 0., 1.);
    vec3 p = a + u * s, q = p - vEye; float d = length(q - rd * dot(q, rd));
    if (d < best) { best = d; at = p; }
  }
  float k = clamp(1. - best / ${REACH.toFixed(2)}, 0., 1.);
  // (A soft halo, brightest along the V; farther away the bright part widens a little, so it still shows.)
  float w = 0.026 + 0.004 * length(at - vEye);
  float glow = (0.4 * k * k * k + 0.5 * exp(-best * best / (w * w))) * smoothstep(0., 0.15, k) * uOn;
  if (glow < 0.004) discard;
  // (A little nearer than the V, so the nose right beside it is lit too.)
  vec4 c = uMVP * vec4(at + normalize(vEye - at) * 0.14, 1.);
  gl_FragDepth = clamp(c.z / c.w * 0.5 + 0.5, 0., 1.);
  gl_FragColor = vec4(vec3(1., 0.98, 0.93) * glow, glow);
}`;

/** The glow along `line` (points in the bike's own frame); its material's opacity turns it on, like the other lamps'. */
export function veeGlow(line: THREE.Vector3[]) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms: { uPts: { value: line }, uOn: { value: 0 }, uMVP: { value: new THREE.Matrix4() } },
    transparent: true, opacity: 0, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending, toneMapped: false, fog: false,
  });
  const box = new THREE.Box3().setFromPoints(line).expandByScalar(REACH), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const m = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z).translate(mid.x, mid.y, mid.z), mat);
  m.name = "veeGlow"; m.castShadow = m.receiveShadow = false; m.renderOrder = 2;
  m.userData["lampGlow"] = true; m.userData["noShadow"] = true; m.userData["noBake"] = true;
  m.onBeforeRender = (_r, _s, cam) => {
    mat.uniforms["uOn"]!.value = mat.opacity; // (Worked out here: three sets modelViewMatrix only after this runs.)
    (mat.uniforms["uMVP"]!.value as THREE.Matrix4).multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(m.matrixWorld);
    mat.uniformsNeedUpdate = true;
  };
  return { mesh: m, mat };
}
export const VEE_POINTS = N;
