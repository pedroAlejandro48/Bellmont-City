// The salon's hair catalog (built on its own: vite.hair.config.ts → hair.js): pictures of the game's character with
// each haircut, and a viewer that turns freely in every direction (a trackball: all the way round, over the top and
// under the chin).
import * as THREE from "three";
import { TrackballControls } from "three/examples/jsm/controls/TrackballControls.js";
import { HAIR_COLORS, HAIR_STYLES, hairCode } from "../game/hair";
import { makeFigure } from "./figure";

const BODY = { male: "#a6cdf2", female: "#f5b3cc" } as const;
/** What the model wears under the haircut: a plain tee for him, a plain top for her. */
const TOP = { male: 1, female: 107 } as const;
const HEAD_Y = 1.75;

function stage(w: number, h: number, canvas?: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, ...(canvas ? { canvas } : {}) });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(w, h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#9a8f98", 1.7));
  const key = new THREE.DirectionalLight("#ffffff", 2.3); key.position.set(1.4, 3, 2.4); scene.add(key);
  const rim = new THREE.DirectionalLight("#ffe8f0", 1.1); rim.position.set(-2, 2, -2.2); scene.add(rim);
  const under = new THREE.DirectionalLight("#ffffff", 0.5); under.position.set(0, -2, 1); scene.add(under);
  const camera = new THREE.PerspectiveCamera(30, w / h, 0.02, 20);
  return { renderer, scene, camera };
}
function figureFor(style: string, color: number) {
  const s = HAIR_STYLES.find((h) => h.id === style)!, code = hairCode({ style, color });
  return makeFigure(code === null ? [TOP[s.gender]] : [TOP[s.gender], code], BODY[s.gender]);
}
/** Long styles are framed a little lower, so the hair's length is in the picture. */
const longOf = (style: string) => ["long", "curls", "braids", "ponytail", "waves", "bob"].includes(style);

let shared: ReturnType<typeof stage> | null = null;
/** A picture (data URL) of the character wearing a haircut, from `angle` round the head. */
export function picture(style: string, color: number, w = 300, h = 360, angle = 0.55, lift = 0.12, dist = 0): string {
  shared ??= stage(w, h);
  const { renderer, scene, camera } = shared;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  const fig = figureFor(style, color);
  scene.add(fig.root);
  const y = longOf(style) ? HEAD_Y - 0.12 : HEAD_Y - 0.03, d = dist || (longOf(style) ? 1.45 : 1.2);
  camera.position.set(Math.sin(angle) * d, y + lift, Math.cos(angle) * d); camera.lookAt(0, y, 0);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");
  scene.remove(fig.root); fig.dispose();
  return url;
}
type Viewer = (() => void) & { setColor: (c: number) => void; reset: () => void };
/** A live viewer on `canvas`: drag to turn the character any way at all (round, over the top, underneath), pinch or
 * wheel to come closer. */
export function view(canvas: HTMLCanvasElement, style: string, color: number): Viewer {
  const r = canvas.getBoundingClientRect(), { renderer, scene, camera } = stage(r.width, r.height, canvas);
  let fig = figureFor(style, color);
  scene.add(fig.root);
  const target = new THREE.Vector3(0, longOf(style) ? HEAD_Y - 0.1 : HEAD_Y, 0);
  const dist = longOf(style) ? 1.85 : 1.5;
  const home = () => { camera.position.set(Math.sin(0.5) * dist, target.y + 0.15, Math.cos(0.5) * dist); camera.up.set(0, 1, 0); camera.lookAt(target); };
  home();
  const controls = new TrackballControls(camera, canvas);
  controls.target.copy(target); controls.rotateSpeed = 3.2; controls.zoomSpeed = 1.1; controls.noPan = true;
  controls.minDistance = 0.45; controls.maxDistance = 4.5; controls.staticMoving = false; controls.dynamicDampingFactor = 0.14;
  controls.handleResize();
  let raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const b = canvas.getBoundingClientRect();
    if (Math.abs(b.width - r.width) > 1 || Math.abs(b.height - r.height) > 1) { r.width = b.width; r.height = b.height; renderer.setSize(b.width, b.height, false); camera.aspect = b.width / b.height; camera.updateProjectionMatrix(); controls.handleResize(); }
    controls.update(); renderer.render(scene, camera);
  };
  tick();
  const stop = (() => { cancelAnimationFrame(raf); controls.dispose(); scene.remove(fig.root); fig.dispose(); renderer.dispose(); }) as Viewer;
  stop.setColor = (c: number) => { scene.remove(fig.root); fig.dispose(); fig = figureFor(style, c); scene.add(fig.root); };
  stop.reset = () => { controls.reset(); controls.target.copy(target); home(); controls.update(); };
  return stop;
}
export const styles = HAIR_STYLES.map((s) => ({ id: s.id, name: s.name, gender: s.gender, price: s.price }));
export const colors = HAIR_COLORS.map((c) => ({ name: c.name, hex: c.hex }));
