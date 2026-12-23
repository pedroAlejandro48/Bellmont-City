// The go-kart review page's viewer (in the catalog bundle): the club's kart in a chosen colour and number with a
// driver in the matching helmet, seated as in the game, and the helmet on its own figure; drag to turn round.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import type { BodyRig } from "../game/CharacterBody";
import { KART_COLORS, withHelmet } from "../game/helmet";
import { dressKart } from "../game/vehicles/kart";
import { kartSeated } from "../game/vehicles/kart";
import { poseRig } from "../game/vehicles/rigIK";
import { levelFeet } from "../game/feet";
import { makeFigure } from "./figure";

export const kartColors = [...KART_COLORS];
let gltf: Promise<THREE.Group> | null = null;
function loadKart(url: string) {
  if (!gltf) { const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); gltf = l.loadAsync(url).then((g) => g.scene); }
  return gltf;
}
const rigOf = (seg: Record<string, THREE.Group>, root: THREE.Group): BodyRig => {
  const r: Record<string, { current: THREE.Group | null }> = { root: { current: root } };
  for (const k of Object.keys(seg)) r[k] = { current: seg[k]! };
  return r as unknown as BodyRig;
};

type KV = (() => void) & { set?: (color: number, number: number) => void };
/** A live view on `canvas`: the kart (colour index, number) with a seated driver wearing `worn` and the helmet. */
export function viewKart(canvas: HTMLCanvasElement, url: string, color: number, number: number, worn: number[] = [1, 11], driver = true): KV {
  const b = canvas.getBoundingClientRect();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(b.width, b.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#7d828a", 1.5));
  const sun = new THREE.DirectionalLight("#ffffff", 2.4); sun.position.set(2, 4, 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 }); scene.add(sun);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.2, 48), new THREE.MeshStandardMaterial({ color: "#5d6166", roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const camera = new THREE.PerspectiveCamera(35, b.width / b.height, 0.05, 30);
  camera.position.set(2.2, 1.5, 2.4);
  const controls = new OrbitControls(camera, canvas); controls.target.set(0, 0.35, 0); controls.enableDamping = true; controls.minDistance = 0.5; controls.maxDistance = 7; controls.update();
  (globalThis as { __kartCam?: unknown }).__kartCam = { camera, controls };
  const holder = new THREE.Group(); holder.rotation.y = -Math.PI / 2; scene.add(holder);
  let fig: ReturnType<typeof makeFigure> | null = null, kart: THREE.Object3D | null = null, raf = 0, cur = { color, number };
  const build = () => {
    if (fig) { holder.remove(fig.root); fig.dispose(); fig = null; }
    if (kart) dressKart(kart, cur.color, cur.number);
    if (driver) {
      fig = makeFigure(withHelmet(worn, cur.color) as number[]);
      holder.add(fig.root); holder.updateMatrixWorld(true);
      // (The figure frame: the kart's own, x forward — the holder turns it to face the viewer's -z… as the model does.)
      // (Ankle joints as the game's bodies have them — the foot and the shoes' foot parts on them — so the feet can be
      // set on the pedals.)
      for (const sh of [fig.seg.shinL, fig.seg.shinR]) {
        const ankle = new THREE.Group(); ankle.name = "ankle"; ankle.position.y = -0.46;
        for (const o of [...sh.children]) if (o.name === "foot" || o.userData["foot"]) { o.position.y += 0.46; ankle.add(o); }
        sh.add(ankle);
      }
      const rig = rigOf(fig.seg as unknown as Record<string, THREE.Group>, fig.root), dressed = withHelmet(worn, cur.color);
      poseRig(rig, holder.matrixWorld, kartSeated(0, dressed));
      fig.root.updateMatrixWorld(true); levelFeet(rig);
      fig.root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
    }
  };
  void loadKart(url).then((k) => { kart = k.clone(true); kart.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } }); holder.add(kart); build(); });
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const r = canvas.getBoundingClientRect();
    if (Math.abs(r.width - b.width) > 1 || Math.abs(r.height - b.height) > 1) { b.width = r.width; b.height = r.height; renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); }
    controls.update(); renderer.render(scene, camera);
  };
  tick();
  const stop: KV = () => { cancelAnimationFrame(raf); controls.dispose(); fig?.dispose(); renderer.dispose(); };
  stop.set = (c, n) => { cur = { color: c, number: n }; build(); };
  return stop;
}
