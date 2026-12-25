// Everything the graphics card needs for the city — the drawing code (shaders) of every material and the pictures of
// what's in view — is made here behind the loading sign, before anything is drawn, a few milliseconds a frame: the
// browser builds the code on its own threads and is only asked whether it's done, never made to wait. (Drawing first
// built each one on the spot, with the page frozen: on Windows, where every shader goes through Direct3D's slow
// compiler, that was minutes at 1–3 %, the browser calling the page unresponsive.)
import * as THREE from "three";
import { setWarming } from "./loading";

type Program = { isReady(): boolean; getUniforms(): unknown };
const SLICE = 10;
/** The layer things are drawn on for the first time (in a corner, unseen). */
const WARM = 29;
/** What has been built and drawn already (a second round, for whatever came in since, is only that). */
let known = new Set<string>();

/** Which version of its material's code an object needs (the same key: the same code, built once). */
function codeKey(o: THREE.Object3D, m: THREE.Material): string {
  const x = o as THREE.InstancedMesh & THREE.SkinnedMesh, g = x.geometry as THREE.BufferGeometry | undefined;
  return [m.uuid, o.type, x.isInstancedMesh ? (x.instanceColor ? 2 : 1) : 0, x.isSkinnedMesh ? 1 : 0, o.receiveShadow ? 1 : 0,
    g ? Object.keys(g.attributes).sort().join() + Object.keys(g.morphAttributes).length : ""].join("|");
}

/** Builds it all; `step` is called once a frame until it says true (`progress` 0..1 meanwhile). */
export function buildAhead(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, progress: (k: number) => void, again = false): () => boolean {
  if (!again) known = new Set();
  // (R3F asks for the "soft" shadows three no longer has: three swaps them for these at the first draw — and until then
  // builds everything for another kind, so all of it was built twice.)
  if (gl.shadowMap.type === THREE.PCFSoftShadowMap) gl.shadowMap.type = THREE.PCFShadowMap;
  const keys = known, objs: THREE.Object3D[] = [], pics = new Set<THREE.Texture>();
  const mats = (o: THREE.Object3D) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; return m ? (Array.isArray(m) ? m : [m]) : []; };
  scene.traverse((o) => {
    let fresh = false;
    for (const m of mats(o)) { const k = codeKey(o, m); if (!keys.has(k)) { keys.add(k); fresh = true; } }
    if (fresh) objs.push(o);
  });
  scene.traverseVisible((o) => {
    for (const m of mats(o)) for (const v of Object.values(m)) {
      const t = v as (THREE.Texture & { isFramebufferTexture?: boolean }) | null;
      if (t && t.isTexture && !t.isRenderTargetTexture && !t.isFramebufferTexture && !(t as THREE.VideoTexture).isVideoTexture && t.image) pics.add(t);
    }
  });
  const parallel = !!gl.extensions.get("KHR_parallel_shader_compile");
  const textures = [...pics], total = Math.max(1, objs.length);
  const used = new WeakSet<Program>();
  // The first draw of each thing: the graphics driver finishes its code only then. A few at a time, each lot waited
  // for (without holding the page up) before the next, more at once while it's quick.
  const gl2 = gl.getContext() as WebGL2RenderingContext, cam = camera.clone() as THREE.PerspectiveCamera;
  cam.layers.set(WARM); cam.userData = {};
  let drawn = 0, lot = 6, fence: WebGLSync | null = null, sent = 0;
  const drawSome = () => {
    if (fence) {
      const st = gl2.clientWaitSync(fence, 0, 0), took = performance.now() - sent;
      if (st === gl2.TIMEOUT_EXPIRED && took < 20000) return;
      gl2.deleteSync(fence); fence = null;
      lot = took < 60 ? Math.min(48, lot * 2) : took > 250 ? Math.max(2, lot >> 1) : lot;
    }
    if (drawn >= objs.length) return;
    const some = objs.slice(drawn, drawn += lot).map((o) => ({ o, mask: o.layers.mask, cull: o.frustumCulled }));
    scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(WARM); });
    for (const { o } of some) { o.layers.enable(WARM); o.frustumCulled = false; }
    const vp = gl.getViewport(new THREE.Vector4());
    camera.updateMatrixWorld(); cam.matrixWorld.copy(camera.matrixWorld); cam.matrixAutoUpdate = false; camera.matrixWorld.decompose(cam.position, cam.quaternion, cam.scale); cam.updateMatrix();
    gl.setViewport(0, 0, 16, 16);
    setWarming(true);
    try { gl.render(scene, cam); } catch { /* drawn (and reported) as usual */ }
    setWarming(false);
    gl.setViewport(vp);
    for (const x of some) { x.o.layers.mask = x.mask; x.o.frustumCulled = x.cull; }
    fence = gl2.fenceSync(gl2.SYNC_GPU_COMMANDS_COMPLETE, 0); gl2.flush(); sent = performance.now();
  };
  let at = 0, pic = 0, count = 0, best = 0, moved = performance.now();
  return () => {
    const until = performance.now() + SLICE;
    // 1. The code is handed to the browser.
    while (at < objs.length && performance.now() < until) {
      const some = objs.slice(at, at += 24);
      const part = { traverse: (cb: (o: THREE.Object3D) => void) => some.forEach(cb), traverseVisible: () => {} } as unknown as THREE.Object3D;
      try { gl.compile(part, camera, scene); } catch { /* one that can't build: drawn (and reported) as usual */ }
    }
    // 2. The pictures go to the graphics card.
    while (pic < textures.length && performance.now() < until) { try { gl.initTexture(textures[pic]!); } catch { /* drawn as usual */ } pic++; }
    // 3. Each one that's done is made ready to use. (A browser that can't say whether it's done: one a frame.)
    const programs = (gl.info.programs ?? []) as unknown as Program[];
    let waiting = 0, one = false;
    for (const p of programs) {
      if (used.has(p)) continue;
      if (performance.now() >= until || one || !p.isReady()) { waiting++; continue; }
      p.getUniforms(); used.add(p); count++;
      if (!parallel) one = true;
    }
    const built = at >= objs.length && pic >= textures.length && waiting === 0;
    if (built) drawSome();
    const k = 0.15 * (at / total) + 0.1 * (textures.length ? pic / textures.length : 1) + 0.3 * (drawn / total) + 0.45 * (at < objs.length ? 0 : count / Math.max(1, count + waiting));
    if (k > best) { best = k; moved = performance.now(); progress(k); }
    // (Never stuck: nothing more done for a minute and a half, and it goes on without the rest.)
    return (built && drawn >= objs.length && !fence) || performance.now() - moved > 90000;
  };
}
