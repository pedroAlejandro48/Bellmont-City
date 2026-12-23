// The kart as one of the game's cars (Car.tsx drives it like any other): its spec — keyless, one seat, no doors, no
// boot, no mirrors, 90 mph, quick brakes, drifts — and its model built from public/models/kart.glb in the colour and
// number its model id carries ("kart:<colour index>:<number>", so other players draw it the same).

import * as THREE from "three";
import type { BuiltCar, CarSeat, CarSpec, CarWheel } from "./carModel";
import { cloneModel } from "../models";
import { bakeStatic } from "../bake";
import { KART, KART_HIP, KART_WHEEL, dressKart, kartAnkles } from "./kart";
import { KART_COLORS } from "../helmet";
import { glowMaterial } from "./lampGlow";

/** The kart's driving and size (the figure frame's numbers are kart.ts KART's). */
export const KART_SPEC: CarSpec = {
  id: "kart", name: "Go-kart", cls: "Club kart", color: KART_COLORS[0]!, price: 1500, mph: 90, z60: 4.2, hp: 38, acc: 9,
  L: KART.L, W: KART.W, wb: KART.wb, r: KART.rr, sill: 0.06, nose: 0.25, hood: 0.3, belt: 0.45, roof: 0.75, deck: 0.3, tail: 0.25,
  wsB: 0.6, rf: 0.5, rr: -0.5, rgB: -0.9, df: 0.4, dm: 0, dr: -0.4, drift: 1, brake: 30, grip: 1, kart: 1,
};
/** A kart's model id for its colour (index in KART_COLORS) and number. */
export const kartModel = (color: number, num: number) => `kart:${color}:${num}`;
export const isKartModel = (id: string | null | undefined) => !!id && (id === "kart" || id.startsWith("kart:"));
/** The colour index and number a kart model id carries. */
export function kartLook(id: string): { color: number; num: number } {
  const [, c, n] = id.split(":");
  const color = Math.max(0, Math.min(KART_COLORS.length - 1, Number(c) || 0)), num = Math.max(0, Math.min(99, Math.round(Number(n) || 0)));
  return { color, num };
}
export const kartSpec = (id: string): CarSpec => ({ ...KART_SPEC, id, color: KART_COLORS[kartLook(id).color]! });

/** The one seat: hips on the seat base, feet on the pedals (`worn`: the driver's, for where the soles rest). */
export function kartSeat(worn: readonly number[] = []): CarSeat {
  return { x: KART_HIP.x + 0.02, z: 0, side: -1, back: false, hip: KART_HIP.clone(), ank: kartAnkles(worn), flo: 0.08, sT: KART_HIP.y - 0.05 };
}

/** Builds the kart's model as a BuiltCar (the code-built stand-in until kart.glb has loaded: a plain box). */
export function buildKart(spec: CarSpec): BuiltCar {
  const g = new THREE.Group(), look = kartLook(spec.id);
  const head = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 });
  const tail = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 });
  const rev = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6 });
  const glow = new THREE.SpriteMaterial({ transparent: true, opacity: 0 }), headGlow = glowMaterial("white");
  const wheels: CarWheel[] = [];
  const turnHolder = new THREE.Group(); turnHolder.position.copy(KART_WHEEL.center); g.add(turnHolder);
  const turn = new THREE.Group(); turnHolder.add(turn);
  const needle = new THREE.Group(), items = new THREE.Group(); g.add(items);
  const src = cloneModel("kart");
  for (const [tag, front, side, x, z] of [["FL", true, -1, KART.wb / 2, -KART.zf], ["FR", true, 1, KART.wb / 2, KART.zf], ["RL", false, -1, -KART.wb / 2, -KART.zr], ["RR", false, 1, -KART.wb / 2, KART.zr]] as const) {
    const steer = new THREE.Group(), spin = new THREE.Group(), r = front ? KART.rf : KART.rr;
    steer.name = "wheelSteer"; spin.name = "wheelSpin";
    steer.position.set(x, r, z); steer.add(spin); g.add(steer);
    wheels.push({ steer, spin, front, side, x, z });
    if (!src) { const t = new THREE.Mesh(new THREE.CylinderGeometry(r, r, front ? 0.12 : 0.19, 16), head); t.rotation.x = Math.PI / 2; spin.add(t); }
    void tag;
  }
  if (src) {
    src.updateMatrixWorld(true);
    const moving = (x: THREE.Object3D) => /^(wheel..(Spin|Steer)|steeringWheel)$/.test(x.name);
    const roots: THREE.Object3D[] = [src];
    src.traverse((x) => { if (x !== src && moving(x)) roots.push(x); });
    for (const r of roots) bakeStatic(r, { skip: moving, remove: true });
    g.updateMatrixWorld(true); src.updateMatrixWorld(true);
    const into = (from: THREE.Object3D, to: THREE.Object3D) => { for (const k of [...from.children]) if (!/^wheel..Spin$/.test(k.name)) to.attach(k); };
    for (const w of wheels) {
      const tag = (w.front ? "F" : "R") + (w.side < 0 ? "L" : "R");
      const st = src.getObjectByName(`wheel${tag}Steer`), sp = src.getObjectByName(`wheel${tag}Spin`);
      if (sp) into(sp, w.spin);
      if (st) into(st, w.steer);
    }
    const sw = src.getObjectByName("steeringWheel");
    if (sw) into(sw, turn);
    for (const k of [...src.children]) if (!moving(k)) g.attach(k);
  } else {
    const box = new THREE.Mesh(new THREE.BoxGeometry(KART.L, 0.2, KART.W), new THREE.MeshStandardMaterial({ color: KART_COLORS[look.color]! }));
    box.position.y = 0.2; g.add(box);
  }
  dressKart(g, look.color, look.num);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const seats = [kartSeat()];
  return {
    spec, group: g, doors: [], wheels, wheelTurn: turn, seats, head, tail, rev, glow, headGlow, wheelCenter: KART_WHEEL.center.clone(),
    box: { hx: KART.L / 2, hy: 0.4, hz: KART.W / 2, cx: 0, cy: 0.4 },
    trunk: { kind: "lid", hatch: false, x0: 0, x1: 0, hw: 0, floor: 0, rim: 0, hinge: [0, 0], edge: [0, 0], open: 0 }, lid: null, items,
    mirrors: { mat: new THREE.MeshBasicMaterial(), glass: [] }, needle,
    dispose() { head.dispose(); tail.dispose(); rev.dispose(); glow.dispose(); headGlow.dispose(); },
  };
}
