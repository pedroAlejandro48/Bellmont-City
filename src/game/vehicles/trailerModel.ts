// Drawing a pickup's car trailer: blender/trailer.py's model (public/models/trailer.glb) with its ramp and wheels
// free to move, its brake lights sharing the truck's tail-light material (so they light with the truck's), and the
// truck's part of the hitch (receiver, drawbar, ball) put on the truck itself. Until the file has loaded, a plain deck
// and ramp stand in.

import * as THREE from "three";
import { cloneModel, plainGeometry } from "../models";
import { bakeStatic } from "../bake";
import type { BuiltCar } from "./carModel";
import { foldAngle, hitchOf, rampAngle, RAMP_FOLD, TRAILER, type TrailerState } from "./trailer";

export type BuiltTrailer = {
  /** In the world: placed on the axle and turned to the trailer's heading. */
  outer: THREE.Group;
  ramp: THREE.Object3D | null;
  wheels: THREE.Object3D[];
  place: (t: TrailerState) => void;
  dispose: () => void;
};

export function buildTrailer(truck: BuiltCar): BuiltTrailer {
  const outer = new THREE.Group(), turn = new THREE.Group(), tilt = new THREE.Group();
  turn.rotation.y = -Math.PI / 2; outer.add(turn); turn.add(tilt);
  const src = cloneModel("trailer");
  let ramp: THREE.Object3D | null = null, ramp2: THREE.Object3D | null = null, hitch: THREE.Object3D | null = null;
  const wheels: THREE.Object3D[] = [];
  const own: THREE.Material[] = [], geos: THREE.BufferGeometry[] = [];
  if (src) {
    src.updateMatrixWorld(true);
    hitch = src.getObjectByName("trailerHitch") ?? null;
    ramp = src.getObjectByName("trailerRamp") ?? null;
    ramp2 = src.getObjectByName("trailerRamp2") ?? null;
    for (const n of ["trailerWheelL", "trailerWheelR"]) { const w = src.getObjectByName(n); if (w) wheels.push(w); }
    // (The parts that move keep their own nodes; the rest of it becomes one mesh per material.)
    const moving = new Set<THREE.Object3D>([hitch, ramp, ramp2, ...wheels].filter((x): x is THREE.Object3D => !!x));
    for (const r of [src, ...moving]) bakeStatic(r, { skip: (x) => x !== r && moving.has(x), remove: true });
    src.traverse((x) => {
      const m = x as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry = plainGeometry(m.geometry);
      if ((m.material as THREE.Material).name.replace(/\.\d+$/, "") === "trailerTail") { m.material = truck.tail; m.userData["brakeLight"] = true; }
      m.castShadow = true; m.receiveShadow = true;
    });
    tilt.add(src);
  } else {
    // (A stand-in until the model has loaded: the deck, the ramp, two wheels.)
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.6, metalness: 0.3 }); own.push(mat);
    const deck = new THREE.BoxGeometry(TRAILER.DF - TRAILER.DR, 0.07, TRAILER.DW * 2); geos.push(deck);
    const dm = new THREE.Mesh(deck, mat); dm.position.set((TRAILER.DF + TRAILER.DR) / 2, TRAILER.DECK - 0.035, 0); tilt.add(dm);
    const rg = new THREE.BoxGeometry(TRAILER.RAMP / 2 - 0.01, 0.05, TRAILER.RAMP_W); rg.translate(-TRAILER.RAMP / 4, -0.025, 0); geos.push(rg);
    ramp = new THREE.Group(); ramp.position.set(TRAILER.DR, TRAILER.DECK, 0); ramp.add(new THREE.Mesh(rg, mat)); tilt.add(ramp);
    ramp2 = new THREE.Group(); ramp2.position.set(-TRAILER.RAMP / 2, RAMP_FOLD, 0);
    const m2 = new THREE.Mesh(rg, mat); m2.position.y = -RAMP_FOLD; ramp2.add(m2); ramp.add(ramp2);
    const wg = new THREE.CylinderGeometry(TRAILER.WR, TRAILER.WR, 0.2, 20); wg.rotateX(Math.PI / 2); geos.push(wg);
    const tyre = new THREE.MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.9 }); own.push(tyre);
    for (const s of [-1, 1]) { const w = new THREE.Group(); w.position.set(0, TRAILER.WR, s * TRAILER.WZ); w.add(new THREE.Mesh(wg, tyre)); tilt.add(w); wheels.push(w); }
  }
  // The brake lights' glow (the truck's own glow sprite material: it shows exactly when the truck's does).
  for (const s of [-1, 1]) {
    const sp = new THREE.Sprite(truck.glow); sp.position.set(TRAILER.DR - 0.12, TRAILER.DECK - 0.16, s * (TRAILER.DW - 0.18)); sp.scale.setScalar(0.42); tilt.add(sp);
  }
  // The ball on the truck, under the back of its bed.
  if (hitch) {
    hitch.removeFromParent();
    const h = hitchOf(truck.spec); hitch.position.set(h.x, h.y, 0);
    truck.group.add(hitch);
  }
  return {
    outer, ramp, wheels,
    place: (t) => {
      outer.position.set(t.x, t.y, t.z); outer.rotation.y = t.yaw;
      tilt.rotation.set(t.roll, 0, t.pitch, "XYZ");
      if (ramp) ramp.rotation.set(0, 0, rampAngle(t.ramp));
      if (ramp2) ramp2.rotation.set(0, 0, foldAngle(t.ramp));
      for (const w of wheels) w.rotation.z = -t.spin;
      outer.updateMatrixWorld(true);
    },
    dispose: () => { hitch?.removeFromParent(); for (const m of own) m.dispose(); for (const g of geos) g.dispose(); },
  };
}
