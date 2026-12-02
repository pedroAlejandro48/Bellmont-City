import * as THREE from "three";
import { quality } from "./quality";

/**
 * Room lights that stay in their room. A ceiling light casts shadows (not on Low), so walls, doors and furniture
 * stop it: a living-room light never lights the bedroom through the wall, only through an open door. Its shadows are
 * redrawn by hand (updateRoomShadows), a light at a time, and only while it's on — so a switched-off light costs
 * nothing. castShadow never changes once mounted, so the drawing code never has to be rebuilt.
 */
export function roomShadow(distance: number) {
  if (!quality().shadows) return { userData: { always: true } };
  return {
    castShadow: true,
    userData: { always: true },
    "shadow-mapSize-width": 512,
    "shadow-mapSize-height": 512,
    "shadow-camera-near": 0.05,
    "shadow-camera-far": distance,
    "shadow-bias": -0.004,
    "shadow-normalBias": 0.025,
    "shadow-radius": 3,
    "shadow-autoUpdate": false,
  } as const;
}

/** Each frame one of the lights that are on gets its shadows redrawn (a light just switched on goes first). */
export function updateRoomShadows(lights: (THREE.PointLight | null)[], frame: number) {
  const on = lights.filter((l): l is THREE.PointLight => !!l && l.castShadow && l.intensity > 0);
  let fresh = false;
  for (const l of lights) {
    if (!l) continue;
    const was = l.userData["lit"] === true, lit = l.intensity > 0;
    const moved = !l.position.equals((l.userData["at"] as THREE.Vector3 | undefined) ?? l.position.clone().addScalar(1));
    if (lit && l.castShadow && (!was || moved)) { l.shadow.needsUpdate = true; fresh = true; }
    l.userData["lit"] = lit; l.userData["at"] = l.position.clone();
  }
  if (!fresh && on.length) on[frame % on.length]!.shadow.needsUpdate = true;
}

/** Whether a mesh may block light: not see-through glass, not a glowing lamp or a sign drawn unlit. */
function solid(m: THREE.Material): boolean {
  if (m.transparent || m.opacity < 1 || !m.visible) return false;
  if ((m as THREE.MeshBasicMaterial).isMeshBasicMaterial) return false;
  const e = m as THREE.MeshStandardMaterial;
  if (e.emissive && e.emissiveIntensity > 0.3 && (e.emissive.r + e.emissive.g + e.emissive.b) > 1.2) return false;
  return true;
}

/** Every solid thing under `root` casts and takes shadows (from the sun, the moon and the room lights). */
export function shadowEverything(root: THREE.Object3D) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || o.userData["noShadow"]) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const ok = mats.every(solid);
    mesh.receiveShadow = true;
    if (ok) mesh.castShadow = true;
  });
}
