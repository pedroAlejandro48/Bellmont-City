// Bellmont Motors' panel shows each vehicle as a picture of its 3D model (the same model as on the lot, lights off),
// seen from the front three-quarters. One off-screen renderer draws them while the panel is open; pictures stay for
// the session (one per model).
import * as THREE from "three";
import { trafficCar } from "./carModel";
import { bikeModel } from "./bikeModel";
import { lightsOff } from "./Dealer";

type Stage = { renderer: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera };
let stage: Stage | null = null;
const cache = new Map<string, string>();
const W = 640, H = 360;

function getStage(): Stage {
  if (stage) return stage;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#7d7a80", 1.7));
  const key = new THREE.DirectionalLight("#ffffff", 2.4); key.position.set(4, 6, 5); scene.add(key);
  const rim = new THREE.DirectionalLight("#eef3ff", 1.1); rim.position.set(-5, 3, -4); scene.add(rim);
  const cam = new THREE.PerspectiveCamera(26, W / H, 0.1, 100);
  stage = { renderer, scene, cam };
  return stage;
}

/** Lets the off-screen renderer go (pictures already made stay). */
export function releaseVehiclePictures() {
  if (!stage) return;
  stage.renderer.dispose(); stage.renderer.forceContextLoss();
  stage = null;
}

/** The picture (a data URL) of a model sold at the dealership: its id, kind and showroom colour. */
export function vehiclePicture(id: string, kind: "car" | "bike", color: string): string {
  const k = `${id}|${color}`;
  const had = cache.get(k);
  if (had) return had;
  const st = getStage();
  // (The models face +x.)
  const group = lightsOff(kind === "car" ? trafficCar(id, color, false).group : bikeModel(id, color).group);
  const holder = new THREE.Group(); holder.add(group); st.scene.add(holder);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(holder), mid = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
  const r = 0.5 * Math.hypot(size.x, size.y, size.z);
  const dir = new THREE.Vector3(0.78, 0.3, 0.62).normalize();
  const fit = r / Math.sin(THREE.MathUtils.degToRad(st.cam.fov / 2)) * 0.8;
  st.cam.position.copy(mid).addScaledVector(dir, fit);
  st.cam.lookAt(mid.x, mid.y - size.y * 0.05, mid.z);
  st.renderer.setClearColor(0x000000, 0);
  st.renderer.render(st.scene, st.cam);
  const url = st.renderer.domElement.toDataURL("image/png");
  st.scene.remove(holder);
  cache.set(k, url);
  return url;
}
