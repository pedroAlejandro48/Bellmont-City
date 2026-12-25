// Every lit material's drawing code is built for a set number of point and spot lights. Lights here come and go all
// the time — street lamps and headlights at night, a restaurant's lights when it's in view (ViewCull hides a whole
// restaurant out of view, lights and all), the bike's headlight — and each new number meant every lit material's
// code built again, on the spot: the freezes mid-game (measured: 2–10 s at dusk, turning toward a restaurant,
// driving into town on a phone-speed device). Now the numbers never change: before anything is drawn or compiled, a
// spare light that reaches nowhere (no colour, a range of 1 mm, a kilometre under the ground) stands in for each
// light that is mounted but not showing, so the counts are always every light there is. A light that's off costs
// next to nothing (lit shaders skip lights that don't reach the pixel: lightCut.ts skipUnlit).
import * as THREE from "three";
import { canDraw } from "./loading";

type Kind = "point" | "spot";
const SPARE = 2;
const registry = new Set<THREE.Light>();
const kindOf = (o: THREE.Object3D): Kind | null => {
  const l = o as THREE.PointLight & THREE.SpotLight;
  if (o.userData["filler"] || l.castShadow) return null;
  if (l.isPointLight) return "point";
  if (l.isSpotLight && !l.map) return "spot";
  return null;
};
const collect = (o: THREE.Object3D) => o.traverse((x) => { if ((x as THREE.Light).isLight && !x.userData["filler"]) registry.add(x as THREE.Light); });

let patched = false;
function patchAdd() {
  if (patched) return;
  patched = true;
  // (Lights mounted later — a car's headlight, a restaurant built as you come near — are known from the moment
  // they're added, so not a single frame is drawn without counting them.)
  const add = THREE.Object3D.prototype.add;
  THREE.Object3D.prototype.add = function (this: THREE.Object3D, ...objects: THREE.Object3D[]) {
    const r = add.apply(this, objects);
    for (const o of objects) if (o && o !== this) collect(o);
    return r;
  } as typeof add;
  // (React Three Fiber puts a child in front of another without add(): it splices it into the parent's children and
  // sends the child an "added" event. Lights mounted that way — a bought car's headlight — went uncounted, and each
  // one rebuilt every lit material's code: the freeze after buying a vehicle.)
  const dispatch = THREE.Object3D.prototype.dispatchEvent;
  THREE.Object3D.prototype.dispatchEvent = function (this: THREE.Object3D, event: { type: string }) {
    if (event.type === "added") collect(this);
    return dispatch.call(this, event as never);
  } as typeof dispatch;
}

type Keeper = { target: Record<Kind, number>; fill: Record<Kind, THREE.Light[]> };
const keepers = new WeakMap<THREE.Scene, Keeper>();
const shows = (o: THREE.Object3D, scene: THREE.Scene, cam: THREE.Camera): boolean | null => {
  if (!o.layers.test(cam.layers)) return false;
  let vis = true, x: THREE.Object3D | null = o;
  for (; x; x = x.parent) { if (!x.visible) vis = false; if (x === scene) return vis; }
  return null; // not in this scene
};
function filler(kind: Kind): THREE.Light {
  const l = kind === "point" ? new THREE.PointLight(0x000000, 0, 0.001, 2) : new THREE.SpotLight(0x000000, 0, 0.001, 0.1, 0, 2);
  l.name = "light-filler"; l.userData["filler"] = true; l.userData["always"] = true;
  l.layers.enableAll(); l.position.set(0, -1e6, 0); l.matrixAutoUpdate = false; l.updateMatrix(); l.updateMatrixWorld(true);
  return l;
}

/** Before a draw or compile of `scene`: spare lights shown for every hidden one, so the counts never change. */
export function keepLightCounts(scene: THREE.Scene, cam: THREE.Camera): void {
  let k = keepers.get(scene);
  if (!k) { k = { target: { point: 0, spot: 0 }, fill: { point: [], spot: [] } }; keepers.set(scene, k); collect(scene); }
  const all = { point: 0, spot: 0 }, on = { point: 0, spot: 0 };
  for (const l of registry) {
    const kind = kindOf(l);
    if (!kind) continue;
    const s = shows(l, scene, cam);
    if (s === null) { if (!l.parent) registry.delete(l); continue; }
    all[kind]++;
    if (s) on[kind]++;
  }
  if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __keep?: unknown }).__keep = { all, on, target: { ...k.target }, scene, cam };
  for (const kind of ["point", "spot"] as Kind[]) {
    if (all[kind] > k.target[kind]) {
      // (Two to spare: a light or two more later — a car bought, someone joining with theirs — costs no rebuild.)
      k.target[kind] = all[kind] + SPARE;
      if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") {
        const id = (o: THREE.Object3D) => { const ch: string[] = []; for (let x: THREE.Object3D | null = o; x && ch.length < 5; x = x.parent) ch.push(x.name || x.type); return ch.join("<"); };
        ((window as unknown as { __lightTargets?: unknown[] }).__lightTargets ??= []).push([Math.round(performance.now()), kind, all[kind], [...registry].filter((l) => kindOf(l) === kind && shows(l, scene, cam) !== null).map(id)]);
      }
    }
    const need = k.target[kind] - on[kind], list = k.fill[kind];
    while (list.length < need) { const f = filler(kind); list.push(f); scene.add(f); }
    list.forEach((f, i) => { f.visible = i < need; });
  }
}

/** Every draw and compile through `gl` keeps the light counts (see above). */
export function installLightKeeper(gl: THREE.WebGLRenderer): void {
  patchAdd();
  const marked = gl as THREE.WebGLRenderer & { __lightKeeper?: boolean };
  if (marked.__lightKeeper) return;
  marked.__lightKeeper = true;
  const render = gl.render.bind(gl), compile = gl.compile.bind(gl);
  gl.render = (scene, camera) => {
    // (Behind the loading sign nothing is drawn until its code is built — loading.ts; places are still worked out.)
    if (!canDraw()) { scene.updateMatrixWorld(); if (!camera.parent) camera.updateMatrixWorld(); return; }
    if ((scene as THREE.Scene).isScene) keepLightCounts(scene as THREE.Scene, camera); render(scene, camera); };
  gl.compile = (scene, camera, target) => {
    const s = (target ?? scene) as THREE.Scene;
    if (s.isScene) keepLightCounts(s, camera);
    return compile(scene, camera, target);
  };
}
