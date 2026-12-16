import * as THREE from "three";

/**
 * What the camera can see this frame — so work for things out of view (characters' posing, clothes fitting, matrix
 * updates, drawing and shadows) can stop until they come back into view. The frustum is worked out once a frame
 * (the first time anyone asks that frame) from the camera as it was drawn last; MARGIN metres of slack round every
 * test cover the camera turning before this frame is drawn and shadows falling into view from just outside it.
 */
const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), sphere = new THREE.Sphere(), camAt = new THREE.Vector3();
let stamp = NaN;
const frustum2 = new THREE.Frustum();
let extra: THREE.Camera | null = null, extraOn = false;
/** A second view that also counts as seeing (the car's rear-view mirror camera while it's drawn), or null. */
export function alsoView(cam: THREE.Camera | null) { extra = cam; }
/** Always counted as seen this close to the camera (behind you, your own shadow, a mirror's view). */
export const ALWAYS_NEAR = 7;
export const MARGIN = 3;

function refresh(camera: THREE.Camera, time: number) {
  if (time === stamp) return;
  stamp = time;
  pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  frustum.setFromProjectionMatrix(pv);
  camAt.setFromMatrixPosition(camera.matrixWorld);
  extraOn = !!extra;
  if (extra) frustum2.setFromProjectionMatrix(pv.multiplyMatrices(extra.projectionMatrix, extra.matrixWorldInverse));
}

/** Is a sphere at p (radius r, plus the margin) in view, or close to the camera? `time` = the frame's clock time. */
export function inView(camera: THREE.Camera, time: number, p: THREE.Vector3, r = 1) {
  refresh(camera, time);
  if (p.distanceToSquared(camAt) < ALWAYS_NEAR * ALWAYS_NEAR) return true;
  sphere.center.copy(p); sphere.radius = r + MARGIN;
  return frustum.intersectsSphere(sphere) || (extraOn && frustum2.intersectsSphere(sphere));
}

const keep = THREE.Object3D.prototype.updateMatrixWorld;
function frozen(this: THREE.Object3D) { /* out of view: no matrix work below here */ }
/**
 * Stop (or restart) a subtree out of view: not drawn, no shadow, and the scene's matrix update skips it entirely
 * (three still walks hidden objects' matrices otherwise). Returns whether it's now culled.
 */
export function cullSubtree(o: THREE.Object3D, culled: boolean) {
  if (!!o.userData["culled"] === culled) return culled;
  o.userData["culled"] = culled;
  o.visible = !culled;
  if (culled) o.updateMatrixWorld = frozen;
  else { delete (o as { updateMatrixWorld?: unknown }).updateMatrixWorld; keep.call(o, true); }
  return culled;
}
