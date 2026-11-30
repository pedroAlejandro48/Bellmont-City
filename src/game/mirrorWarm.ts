// Mirrors (three's Reflector) froze the game for about a second the first time one showed: the mirror draws the
// scene into its own picture, and drawing into a picture (no tone mapping, linear colour) needs a different version
// of every material's shader than drawing to the screen — all built at once, on the spot — plus the mirror's own
// shader. warmMirrors builds those ahead (in the background where the browser can: compileAsync), once per scene,
// so the first look into a mirror is smooth.
import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";

const keep: unknown[] = [];
const warmed = new WeakMap<THREE.Scene, Set<string>>();
/** `stage` names the moment (e.g. "store", "room"): each is warmed once per scene. */
export function warmMirrors(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, at: THREE.Vector3, stage = ""): void {
  let done0 = warmed.get(scene);
  if (!done0) warmed.set(scene, (done0 = new Set()));
  if (done0.has(stage)) return;
  done0.add(stage);
  // A tiny mirror (its own shader, both versions) at the place, kept in the scene for the compile only.
  const r = new Reflector(new THREE.PlaneGeometry(0.01, 0.01), { textureWidth: 16, textureHeight: 16 });
  r.position.copy(at); r.onBeforeRender = () => {}; scene.add(r);
  const prev = gl.getRenderTarget();
  // (Its material is kept, never disposed: disposing it would release the mirror shader it just built, and the
  // first real mirror would build it again.)
  const done = () => { scene.remove(r); r.getRenderTarget().dispose(); r.geometry.dispose(); keep.push(r.material); };
  try {
    const screen = gl.compileAsync(scene, camera);
    gl.setRenderTarget(r.getRenderTarget());
    const pic = gl.compileAsync(scene, camera);
    gl.setRenderTarget(prev);
    void Promise.all([screen, pic]).catch(() => {}).finally(done);
  } catch { gl.setRenderTarget(prev); done(); }
}
