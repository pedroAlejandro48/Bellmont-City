// The catalog viewer's bundle (built on its own: vite.viewer.config.ts): pictures of a character wearing each piece,
// and a viewer you can turn by dragging.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CLOTHES, type Piece } from "../game/clothes";
import { GLASSES, glassesByN } from "../game/glasses";
import { glassesAction, hoodAction } from "./actions";
import { makeFigure } from "./figure";

/** What a piece is shown with: on its own, except a tie (on a white shirt) and a belt (on jeans). */
export function outfitFor(n: number): number[] {
  const p = CLOTHES.find((c) => c.n === n)!;
  if (p.kind === "tie") return [51, n];
  if (p.kind === "belt") return [p.section === "women" ? 147 : 21, n];
  return [n];
}

function stage(w: number, h: number, canvas?: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, ...(canvas ? { canvas } : {}) });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(w, h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#8a8f98", 1.6));
  const sun = new THREE.DirectionalLight("#ffffff", 2.2); sun.position.set(1.5, 3, 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.camera.left = sun.shadow.camera.bottom = -1.2; sun.shadow.camera.right = sun.shadow.camera.top = 1.2; scene.add(sun);
  const fill = new THREE.DirectionalLight("#ffffff", 0.7); fill.position.set(-2, 1.5, -1.5); scene.add(fill);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(0.7, 40), new THREE.ShadowMaterial({ opacity: 0.18 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const camera = new THREE.PerspectiveCamera(30, w / h, 0.05, 20);
  return { renderer, scene, camera };
}
/** Frames the figure: the whole body, or a closer look at what the piece covers. */
function frame(p: Piece | null, camera: THREE.PerspectiveCamera, angle = 0.35, close = false) {
  if (!p) { camera.position.set(Math.sin(angle) * 3.7, 1.03, Math.cos(angle) * 3.7); camera.lookAt(0, 0.95, 0); return 0.95; }
  const upper = p.slot === "top" || p.slot === "outer" && p.shape.length !== "knee" || p.slot === "dress" && p.shape.length !== "maxi";
  const focus = close ? [1.3, 1.9] : p.slot === "hat" ? [1.75, 0.9] : p.slot === "shoes" || p.slot === "socks" ? [0.4, 1.7] : p.slot === "tie" ? [1.35, 1.2]
    : p.slot === "belt" ? [0.95, 1.4] : upper ? [1.22, 2.3] : p.slot === "bottom" || p.slot === "dress" ? [0.72, 2.7] : [0.95, 3.7];
  const ov = (globalThis as { __frame?: [number, number, number] }).__frame;
  const [y, dist] = (ov ?? focus) as [number, number];
  camera.position.set(Math.sin(angle) * dist, y + (ov ? ov[2] : 0.08), Math.cos(angle) * dist); camera.lookAt(0, y, 0);
  return y;
}

let shared: ReturnType<typeof stage> | null = null;
/** A picture (data URL) of a character wearing piece n, seen from `angle`. */
export function picture(n: number | number[], w = 300, h = 400, angle = 0.35, close = false, color?: string): string {
  shared ??= stage(w, h);
  const { renderer, scene, camera } = shared;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  // (A list is a whole look: those pieces together, the whole body in view.)
  const p = Array.isArray(n) ? null : CLOTHES.find((c) => c.n === n)!, fig = makeFigure(Array.isArray(n) ? n : outfitFor(n), color);
  scene.add(fig.root); frame(p, camera, angle, close);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");
  scene.remove(fig.root); fig.dispose();
  return url;
}
/** What the viewer's E does: pull a hoodie's hood up and down, or put glasses on and take them off. */
export type Action = { hood: true } | { glasses: number };
type Viewer = (() => void) & { press?: () => void; label?: () => string };
/** A live viewer on `canvas`: drag to turn round the character, pinch or wheel to come closer; with an action, E
 * (or the returned press) plays it. */
export function view(canvas: HTMLCanvasElement, n: number | number[], color?: string, action?: Action): Viewer {
  const r = canvas.getBoundingClientRect(), { renderer, scene, camera } = stage(r.width, r.height, canvas);
  // (A list is a whole look: those pieces together, the whole body in view.)
  const p = Array.isArray(n) ? null : CLOTHES.find((c) => c.n === n)!, fig = makeFigure(Array.isArray(n) ? n : outfitFor(n), color);
  scene.add(fig.root);
  let y = frame(p, camera);
  const act = action && "hood" in action ? hoodAction(fig, CLOTHES.find((c) => (Array.isArray(n) ? n : [n]).includes(c.n) && c.kind === "hoodie")!)
    : action ? glassesAction(fig, glassesByN(action.glasses)!) : null;
  if (action && "glasses" in action) { camera.position.set(0.45, 1.68, 1.95); y = 1.5; camera.lookAt(0, y, 0); }
  const controls = new OrbitControls(camera, canvas); controls.target.set(0, y, 0); controls.enableDamping = true; controls.minDistance = 0.4; controls.maxDistance = 5; controls.enablePan = false; controls.update();
  (globalThis as { __viewCtl?: unknown }).__viewCtl = { camera, controls };
  let raf = 0;
  const tick = () => { raf = requestAnimationFrame(tick); const b = canvas.getBoundingClientRect(); if (Math.abs(b.width - r.width) > 1 || Math.abs(b.height - r.height) > 1) { r.width = b.width; r.height = b.height; renderer.setSize(b.width, b.height, false); camera.aspect = b.width / b.height; camera.updateProjectionMatrix(); } act?.update(); controls.update(); renderer.render(scene, camera); };
  tick();
  const stop: Viewer = () => { cancelAnimationFrame(raf); controls.dispose(); act?.dispose(); fig.dispose(); renderer.dispose(); };
  if (act) { stop.press = () => act.press(); stop.label = () => act.label(); }
  return stop;
}
/** A picture of a character wearing glasses g (close on the head). */
export function glassesPicture(gn: number, w = 300, h = 400, color?: string): string {
  shared ??= stage(w, h);
  const { renderer, scene, camera } = shared;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const fig = makeFigure([1], color), act = glassesAction(fig, glassesByN(gn)!, true);
  scene.add(fig.root); camera.position.set(0.14, 1.79, 0.78); camera.lookAt(0, 1.74, 0);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");
  scene.remove(fig.root); act.dispose(); fig.dispose();
  return url;
}
export const glasses = GLASSES.map((g) => ({ n: g.n, name: g.name, price: g.price }));
export const pieces = CLOTHES.map((p) => ({ n: p.n, name: p.name, section: p.section, kind: p.kind, price: p.price }));
export { viewKart, kartColors } from "./kartReview";
export { pictures as mallPictures, viewMall, CASE_EXT } from "./mallReview";
