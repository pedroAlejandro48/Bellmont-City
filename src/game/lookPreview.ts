// The starter panel's picture of the character as they'll look: the game's body (makeFigure with `stance`) in the
// chosen clothes, haircut and height, drawn by one off-screen renderer kept while the panel is open. The camera never
// moves, so heights compare (a 2 m frame, feet on the floor line).
import * as THREE from "three";
import { makeFigure } from "../viewer/figure";

type Stage = { renderer: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; w: number; h: number };
let stage: Stage | null = null;
const cache = new Map<string, string>();

function getStage(w: number, h: number): Stage {
  if (stage && stage.w === w && stage.h === h) return stage;
  releaseLookPreview();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#8f8a94", 1.5));
  const key = new THREE.DirectionalLight("#ffffff", 2.1); key.position.set(1.4, 2.6, 2.4); scene.add(key);
  const rim = new THREE.DirectionalLight("#ffeef4", 0.9); rim.position.set(-2, 1.8, -2); scene.add(rim);
  // A soft round shadow on the floor under the feet.
  const cv = document.createElement("canvas"); cv.width = cv.height = 64;
  const g = cv.getContext("2d")!, gr = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, "rgba(0,0,0,0.45)"); gr.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const blot = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false }));
  blot.rotation.x = -Math.PI / 2; blot.position.y = 0.002; scene.add(blot);
  const cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 20);
  cam.position.set(1.5, 1.15, 4.6); cam.lookAt(0, 0.98, 0);
  stage = { renderer, scene, cam, w, h };
  return stage;
}

/** Lets the off-screen renderer go (pictures already made stay for this session). */
export function releaseLookPreview() {
  if (!stage) return;
  stage.renderer.dispose(); stage.renderer.forceContextLoss();
  stage = null;
}

/** The picture (a data URL) of a body in `worn` (clothes, the haircut's and the height's numbers), `color` skin. */
export function drawLook(worn: readonly number[], color: string, w = 240, h = 400): string {
  const k = `${worn.join(",")}|${color}|${w}x${h}`;
  const had = cache.get(k);
  if (had) return had;
  const st = getStage(w, h);
  const fig = makeFigure(worn, color, true);
  fig.root.rotation.y = 0.35;
  st.scene.add(fig.root);
  st.renderer.render(st.scene, st.cam);
  const url = st.renderer.domElement.toDataURL("image/png");
  st.scene.remove(fig.root);
  fig.dispose();
  cache.set(k, url);
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
  return url;
}
