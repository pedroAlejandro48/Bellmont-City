// Small pictures of a haircut on a plain head (the starter outfit's choices): drawn once each with a little
// off-screen renderer that's let go as soon as the pictures are made.
import * as THREE from "three";
import { buildHair } from "./hair3d";

const SKIN = { male: "#a6cdf2", female: "#f5b3cc" } as const;
const cache = new Map<string, string>();
/** Data URLs (PNG) of each style on a head of that gender's colour, from slightly to the side. */
export function hairThumbs(styles: readonly string[], color: number, gender: "male" | "female", size = 160): Record<string, string> {
  const out: Record<string, string> = {}, todo = styles.filter((s) => !cache.has(`${s}|${color}|${gender}`));
  if (todo.length) {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1); renderer.setSize(size, size, false); renderer.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight("#ffffff", "#8f8a94", 1.6));
    const key = new THREE.DirectionalLight("#ffffff", 2.2); key.position.set(1.2, 2.5, 2.2); scene.add(key);
    const rim = new THREE.DirectionalLight("#ffeef4", 1); rim.position.set(-2, 1.5, -2); scene.add(rim);
    const skin = new THREE.MeshStandardMaterial({ color: SKIN[gender], roughness: 0.7 });
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 40, 28), skin);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.2, 24), skin); neck.position.y = -0.2;
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.24, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#e9e6ee", roughness: 0.9 }));
    body.scale.set(1, 0.5, 0.62); body.position.y = -0.34;
    scene.add(head, neck, body);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.05, 10);
    for (const s of todo) {
      const hair = buildHair({ style: s, color }, false), g = new THREE.Group();
      g.add(...hair); scene.add(g);
      // Long styles show more of their length.
      const long = ["long", "curls", "braids", "boxBraids", "locs", "sideBraid", "halfUp", "sideShave", "ponytail", "waves", "shag"].includes(s);
      const a = 0.62, d = long ? 1.4 : 0.98, ty = long ? -0.09 : 0.03;
      cam.position.set(Math.sin(a) * d, ty + 0.14, Math.cos(a) * d); cam.lookAt(0, ty, 0);
      renderer.render(scene, cam);
      cache.set(`${s}|${color}|${gender}`, renderer.domElement.toDataURL("image/png"));
      scene.remove(g);
    }
    head.geometry.dispose(); neck.geometry.dispose(); body.geometry.dispose(); skin.dispose();
    renderer.dispose(); renderer.forceContextLoss();
  }
  for (const s of styles) out[s] = cache.get(`${s}|${color}|${gender}`)!;
  return out;
}
