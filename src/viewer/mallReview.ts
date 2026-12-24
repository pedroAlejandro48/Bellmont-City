// Bell Mall's review page (in the catalog bundle): every new thing from mall.glb as a picture, and a live view of the
// chosen one — on its own, or worn by a character (backpack on the back, purse on the right shoulder, watch on the
// left wrist, suitcase rolled at the side with its handle out). Drag to turn round.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { makeFigure } from "./figure";
import { fitBackpack, fitPurse, caseExtension, CASE } from "../game/bagFit";
import { reachArm } from "../game/arms";
const PACK_TOP = [0.54, 0.54, 0.54, 0.54, 0.5], PACK_H = [0.42, 0.42, 0.42, 0.42, 0.42 * 0.82];
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { CLOTHES } from "../game/clothes";
const look = (sec: string) => ["top", "bottom", "shoes"].map((sl) => CLOTHES.find((c) => c.section === sec && c.slot === sl)!.n);

let gltf: Promise<THREE.Object3D> | null = null;
export function loadMall(url: string) {
  if (!gltf) { const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); gltf = l.loadAsync(url).then((g) => g.scene); }
  return gltf;
}
const part = (root: THREE.Object3D, name: string) => {
  const o = root.getObjectByName(name);
  if (!o) throw new Error("no " + name);
  const c = o.clone(true); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1);
  c.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  return c;
};
/** How far a suitcase's handle comes out (small, big). */
export const CASE_EXT = { S: 0.42, B: 0.5 };

function stage(canvas?: HTMLCanvasElement, w = 300, h = 300) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, ...(canvas ? { canvas } : {}) });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(w, h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.5;
  scene.add(new THREE.HemisphereLight("#ffffff", "#8a8f98", 1.2));
  const sun = new THREE.DirectionalLight("#ffffff", 2.3); sun.position.set(1.5, 3, 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.01; Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 2.2, bottom: -1 }); scene.add(sun);
  const fill = new THREE.DirectionalLight("#ffffff", 0.8); fill.position.set(-2, 1.5, -1.5); scene.add(fill);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48), new THREE.ShadowMaterial({ opacity: 0.2 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const camera = new THREE.PerspectiveCamera(30, w / h, 0.01, 30);
  return { renderer, scene, camera };
}
type Shown = { obj: THREE.Object3D; target: THREE.Vector3; dist: number; dispose?: () => void };

/** The thing on its own, lifted so it stands on the floor (clocks hang upright, watches round their cushion). */
function alone(root: THREE.Object3D, name: string): Shown {
  const g = new THREE.Group();
  if (name.startsWith("watch")) { const w = part(root, name); w.rotation.set(0, -Math.PI / 2, -Math.PI / 2, "ZYX"); g.add(w); }
  else if (name.startsWith("clock_")) {
    g.add(part(root, name));
    const t = new Date(), H = t.getHours() % 12 + t.getMinutes() / 60, Mn = t.getMinutes() + t.getSeconds() / 60, S = t.getSeconds();
    for (const [n, a] of [["clockHour", H / 12], ["clockMinute", Mn / 60], ["clockSecond", S / 60]] as const) { const h = part(root, n); h.rotation.z = -a * Math.PI * 2; g.add(h); }
    g.position.y = 0.25;
  } else if (name === "laptop") { g.add(part(root, "laptop")); const lid = part(root, "laptopLid"); lid.position.set(0, 0.016, -0.11); lid.rotation.x = -1.85; g.add(lid); }
  else if (name.startsWith("case")) { g.add(part(root, name)); const h = part(root, name + "Handle"); g.add(h); }
  else if (name.startsWith("purse")) { g.add(part(root, name)); g.add(part(root, name + "Strap")); }
    else g.add(part(root, name));
  g.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g);
  if (!name.startsWith("clock_")) g.position.y -= box.min.y;
  const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const r = Math.max(size.x, size.y, size.z);
  return { obj: g, target: new THREE.Vector3(c.x, (name.startsWith("clock_") ? c.y : size.y / 2), c.z), dist: r * 2.6 + 0.08 };
}
/** Worn: a character with the thing where the game puts it. */
function worn(root: THREE.Object3D, name: string, women: boolean, handleOut: boolean): Shown {
  const fig = makeFigure(look(women ? "women" : "men"), women ? "#f5b3cc" : "#7da7e0", true), g = new THREE.Group();
  g.add(fig.root);
  let target = new THREE.Vector3(0, 1.05, 0), dist = 3.4;
  const matOf = (n: string) => { let m: THREE.Material | null = null; root.getObjectByName(n)?.traverse((o) => { if (!m && (o as THREE.Mesh).isMesh) m = (o as THREE.Mesh).material as THREE.Material; }); return m ?? new THREE.MeshStandardMaterial({ color: "#333" }); };
  const strapMesh = (geo: THREE.BufferGeometry, m: THREE.Material) => { const s = new THREE.Mesh(geo, m); s.castShadow = true; s.receiveShadow = true; return s; };
  fig.root.updateMatrixWorld(true);
  const arms = [fig.seg.armL, fig.seg.armR, fig.seg.head];
  // (The sleeves' tops: clothes on the upper arms, not the arms themselves.)
  const skin = (fig.seg.torso.children.find((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh | undefined)?.material;
  const sleeves: THREE.Object3D[] = [];
  for (const a of [fig.seg.armL, fig.seg.armR]) a.traverse((o) => { if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material !== skin && !isUnder(o, fig.seg.foreL) && !isUnder(o, fig.seg.foreR)) sleeves.push(o); });
  (globalThis as { __fig?: unknown }).__fig = fig;
  if (name.startsWith("backpack")) {
    const i = Number(name.slice(8)) - 1, top = PACK_TOP[i]!, bottom = top - PACK_H[i]!;
    const fit = fitBackpack(fig.seg.torso, arms, top, bottom, sleeves);
    const b = part(root, name); b.position.z = fit.dz; fig.seg.torso.add(b);
    for (const s of fit.straps) fig.seg.torso.add(strapMesh(s, matOf(name + "Straps")));
    target.set(0, 1.25, 0); dist = 2.2;
  } else if (name.startsWith("purse")) {
    // (Flat against the right side under the arm, the strap over the right shoulder; the arm hangs over it.)
    const size = name[5] === "S" ? "S" : "B";
    // (The arm first goes out over the bag, then the strap is laid, over the sleeve as it now hangs.)
    fig.seg.armR.rotation.z = -fitPurse(fig.seg.torso, arms, size).arm; fig.root.updateMatrixWorld(true);
    const fit = fitPurse(fig.seg.torso, arms, size, sleeves);
    const p = part(root, name); p.position.copy(fit.pos); fig.seg.torso.add(p);
    fig.seg.torso.add(strapMesh(fit.strap, matOf(name + "Strap")));
    // (The upper arm out over the bag, the forearm hanging straight down from the elbow.)
    fig.seg.armR.rotation.z = -fit.arm; fig.seg.foreR.rotation.z = fit.arm; target.set(-0.1, 1.15, 0); dist = 2.0;
  } else if (name.startsWith("watch")) {
    const w = part(root, name); w.position.set(0, -0.215, 0); fig.seg.foreL.add(w); fig.seg.foreL.rotation.x = -1.2; fig.seg.armL.rotation.x = -0.3;
    target.set(0.2, 1.15, 0.2); dist = 0.9;
  } else if (name.startsWith("case")) {
    // (Upright beside the left leg, the handle out to where the left hand reaches with the elbow a little bent; the
    // hand locked on its grip.)
    const size = name[4] === "S" ? "S" : "B", c = new THREE.Group(), body = part(root, name), h = part(root, name + "Handle");
    const sh = fig.seg.armL.getWorldPosition(new THREE.Vector3());
    const ext = handleOut ? caseExtension(size, sh.y) : 0;
    h.position.y = ext;
    c.add(body, h); c.position.set(CASE.side - CASE.inset, 0, 0); c.rotation.set(0, Math.PI / 2, 0); g.add(c);
    if (handleOut) {
      g.updateMatrixWorld(true);
      const grip = c.localToWorld(new THREE.Vector3(0, CASE[size].grip + ext + 0.035, 0.03));
      reachArm(fig.seg.armL, fig.seg.foreL, grip, new THREE.Vector3(0.1, 0, -1), 1);
    }
    target.set(0.15, 0.8, 0); dist = 2.8;
  } else if (name.startsWith("headset")) { const h = part(root, name); h.position.set(0, 0.02, 0); fig.seg.head.add(h); target.set(0, 1.75, 0); dist = 1.0; }
  else { const p = part(root, name); p.position.set(0.25, 0.2, 0.25); g.add(p); }
  return { obj: g, target, dist, dispose: () => fig.dispose() };
}

const isUnder = (o: THREE.Object3D, p: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (q === p) return true; return false; };
let shot: ReturnType<typeof stage> | null = null;
/** Pictures of the things (data URLs), in the list's order. */
export async function pictures(url: string, names: string[], size = 220): Promise<string[]> {
  const root = await loadMall(url);
  shot ??= stage(undefined, size, size);
  const { renderer, scene, camera } = shot;
  const out: string[] = [];
  for (const n of names) {
    const s = alone(root, n); scene.add(s.obj);
    const a = n.startsWith("clock_") ? 0.0 : n.startsWith("case") ? 2.6 : n.startsWith("backpack") ? 2.7 : n.startsWith("watch") ? -0.25 : 0.6;
    const el = n.startsWith("clock_") ? 0.05 : n.startsWith("watch") ? 0.15 : 0.3;
    camera.position.set(s.target.x + Math.sin(a) * s.dist, s.target.y + el * s.dist, s.target.z + Math.cos(a) * s.dist); camera.lookAt(s.target);
    renderer.render(scene, camera); out.push(renderer.domElement.toDataURL("image/png"));
    scene.remove(s.obj); s.dispose?.();
  }
  return out;
}
type MV = (() => void) & { show?: (name: string, mode: "alone" | "worn", women?: boolean, handleOut?: boolean) => void };
/** A live view on `canvas` of one thing. */
export function viewMall(canvas: HTMLCanvasElement, url: string): MV {
  const b = canvas.getBoundingClientRect();
  const { renderer, scene, camera } = stage(canvas, b.width, b.height);
  camera.aspect = b.width / b.height; camera.updateProjectionMatrix();
  const controls = new OrbitControls(camera, canvas); controls.enableDamping = true;
  (globalThis as { __mallCam?: unknown }).__mallCam = { camera, controls };
  let cur: Shown | null = null, raf = 0;
  const tick = () => {
    raf = requestAnimationFrame(tick);
    const r = canvas.getBoundingClientRect();
    if (Math.abs(r.width - b.width) > 1 || Math.abs(r.height - b.height) > 1) { b.width = r.width; b.height = r.height; renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height; camera.updateProjectionMatrix(); }
    controls.update(); renderer.render(scene, camera);
  };
  tick();
  const stop: MV = () => { cancelAnimationFrame(raf); controls.dispose(); cur?.dispose?.(); renderer.dispose(); };
  stop.show = (name, mode, women = false, handleOut = true) => {
    void loadMall(url).then((root) => {
      if (cur) { scene.remove(cur.obj); cur.dispose?.(); }
      cur = mode === "worn" ? worn(root, name, women, handleOut) : alone(root, name);
      scene.add(cur.obj);
      const a = name.startsWith("clock_") ? 0 : mode === "worn" && name.startsWith("backpack") ? 2.6 : 0.7;
      camera.position.set(cur.target.x + Math.sin(a) * cur.dist, cur.target.y + 0.3 * cur.dist, cur.target.z + Math.cos(a) * cur.dist);
      controls.target.copy(cur.target); controls.minDistance = cur.dist * 0.25; controls.maxDistance = cur.dist * 3; controls.update();
    });
  };
  return stop;
}
