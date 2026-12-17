// Small pictures of a haircut on a plain head (the starter outfit's choices). Drawn in the background one at a time
// (hairThumbsAsync: each picture its own little task, so taps and scrolling never wait for them), with one off-screen
// renderer kept while they're wanted (releaseHairThumbs lets it go), and remembered on the device for this version
// of the game, so the next time they're there at once.
import * as THREE from "three";
import { buildHair } from "./hair3d";

declare const __BUILD__: string;
const VERSION = typeof __BUILD__ === "undefined" ? "dev" : __BUILD__;
const SKIN = { male: "#a6cdf2", female: "#f5b3cc" } as const;
const cache = new Map<string, string>();
const LONG = ["long", "curls", "braids", "boxBraids", "locs", "sideBraid", "halfUp", "sideShave", "ponytail", "waves", "shag"];
const key = (s: string, color: number, gender: string, size: number) => `${s}|${color}|${gender}|${size}`;
const storeKey = (k: string) => `bellmont-hairthumb:${VERSION}:${k}`;
// Older builds' pictures are thrown away (each update used to add a new set, filling the device's storage until
// nothing else — saves included — could be written).
try {
  const old: string[] = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith("bellmont-hairthumb:") && !k.startsWith(`bellmont-hairthumb:${VERSION}:`)) old.push(k); }
  old.forEach((k) => localStorage.removeItem(k));
} catch { /* no storage */ }

/** A picture already made (this session or kept on the device), or undefined. */
export function hairThumb(style: string, color: number, gender: "male" | "female", size = 160): string | undefined {
  const k = key(style, color, gender, size);
  let url = cache.get(k);
  if (!url) { try { url = localStorage.getItem(storeKey(k)) ?? undefined; } catch { /* */ } if (url) cache.set(k, url); }
  return url;
}

type Stage = { renderer: THREE.WebGLRenderer; scene: THREE.Scene; cam: THREE.PerspectiveCamera; skin: { male: THREE.MeshStandardMaterial; female: THREE.MeshStandardMaterial }; head: THREE.Mesh; neck: THREE.Mesh; size: number };
let stage: Stage | null = null;
function getStage(size: number): Stage {
  if (stage && stage.size === size) return stage;
  releaseHairThumbs();
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1); renderer.setSize(size, size, false); renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffffff", "#8f8a94", 1.6));
  const keyL = new THREE.DirectionalLight("#ffffff", 2.2); keyL.position.set(1.2, 2.5, 2.2); scene.add(keyL);
  const rim = new THREE.DirectionalLight("#ffeef4", 1); rim.position.set(-2, 1.5, -2); scene.add(rim);
  const skin = { male: new THREE.MeshStandardMaterial({ color: SKIN.male, roughness: 0.7 }), female: new THREE.MeshStandardMaterial({ color: SKIN.female, roughness: 0.7 }) };
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 40, 28), skin.male);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 24), skin.male); neck.position.y = -0.2;
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#e9e6ee", roughness: 0.9 }));
  body.scale.set(1, 0.5, 0.62); body.position.y = -0.34;
  scene.add(head, neck, body);
  stage = { renderer, scene, cam: new THREE.PerspectiveCamera(30, 1, 0.05, 10), skin, head, neck, size };
  return stage;
}
/** Lets the off-screen renderer go (the pictures stay remembered). */
export function releaseHairThumbs() {
  if (!stage) return;
  stage.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.geometry.userData["shared"]) m.geometry.dispose(); });
  stage.skin.male.dispose(); stage.skin.female.dispose();
  stage.renderer.dispose(); stage.renderer.forceContextLoss();
  stage = null;
}
function draw(style: string, color: number, gender: "male" | "female", size: number): string {
  const st = getStage(size);
  st.head.material = st.skin[gender]; st.neck.material = st.skin[gender];
  const hair = buildHair({ style, color }, false), g = new THREE.Group();
  g.add(...hair); st.scene.add(g);
  // Long styles show more of their length.
  const long = LONG.includes(style), a = 0.62, d = long ? 1.4 : 0.98, ty = long ? -0.09 : 0.03;
  st.cam.position.set(Math.sin(a) * d, ty + 0.14, Math.cos(a) * d); st.cam.lookAt(0, ty, 0);
  st.renderer.render(st.scene, st.cam);
  const url = st.renderer.domElement.toDataURL("image/png");
  st.scene.remove(g);
  const k = key(style, color, gender, size);
  cache.set(k, url);
  try { localStorage.setItem(storeKey(k), url); } catch { /* full: kept for this session only */ }
  return url;
}

const later = (f: () => void) => { if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(f, { timeout: 120 }); else setTimeout(f, 16); };
/**
 * Makes the pictures in the background, in the order given (`jobs`: style and colour), one per idle moment, calling
 * `onEach` as each one is ready. Returns a function that stops it.
 */
export function hairThumbsAsync(jobs: { style: string; color: number }[], gender: "male" | "female", size: number, onEach: (style: string, color: number, url: string) => void): () => void {
  let stopped = false, i = 0;
  const step = () => {
    if (stopped) return;
    while (i < jobs.length) {
      const j = jobs[i++]!, had = hairThumb(j.style, j.color, gender, size);
      if (had) { onEach(j.style, j.color, had); continue; }
      onEach(j.style, j.color, draw(j.style, j.color, gender, size));
      break;
    }
    if (i < jobs.length) later(step);
  };
  later(step);
  return () => { stopped = true; };
}
