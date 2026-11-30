// Moves for the catalog viewer: pulling a hoodie's hood up over the head (and back down), and putting glasses on
// with one hand (and taking them off). Arms reach with a two-bone solve in the shoulder line's frame.
import * as THREE from "three";
import { HOOD_DOWN_ANGLE, HOOD_PIVOT, hoodUpModel } from "../game/clothes3d";
import type { Piece } from "../game/clothes";
import { GLASSES_ON, glassesModel, type Glasses } from "../game/glasses";
import type { Figure } from "./figure";

const UPPER = 0.3, LOWER = 0.31, DOWN = new THREE.Vector3(0, -1, 0);
/** The clock (a test page may drive it through globalThis.__now). */
const now = () => ((globalThis as { __now?: number }).__now ?? performance.now()) / 1000;
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const seg01 = (t: number, a: number, b: number) => ease((t - a) / (b - a));

type Arm = { arm: THREE.Group; fore: THREE.Group; side: 1 | -1; restA: THREE.Quaternion; restF: THREE.Quaternion };
function armsOf(f: Figure): { L: Arm; R: Arm; sh: THREE.Object3D } {
  const mk = (s: "L" | "R"): Arm => ({ arm: f.seg[`arm${s}`], fore: f.seg[`fore${s}`], side: s === "L" ? 1 : -1, restA: f.seg[`arm${s}`].quaternion.clone(), restF: f.seg[`fore${s}`].quaternion.clone() });
  return { L: mk("L"), R: mk("R"), sh: f.seg.armL.parent! };
}
/** Puts the hand (the forearm's end) on `target` (shoulder-line frame), blended with the arm's rest pose by w. */
function reach(a: Arm, target: THREE.Vector3, w: number, pole?: THREE.Vector3) {
  const p0 = a.arm.position, v = target.clone().sub(p0), d = Math.min(UPPER + LOWER - 0.002, Math.max(0.06, v.length())), dir = v.normalize();
  const cosA = (UPPER * UPPER + d * d - LOWER * LOWER) / (2 * UPPER * d), A = Math.acos(Math.max(-1, Math.min(1, cosA)));
  const pl = (pole ?? new THREE.Vector3(a.side * 0.5, -0.6, 0.6)).clone().normalize();
  let n = new THREE.Vector3().crossVectors(dir, pl);
  if (n.lengthSq() < 1e-6) n = new THREE.Vector3(1, 0, 0); else n.normalize();
  let u = dir.clone().applyAxisAngle(n, A);
  // The elbow never points back or straight out to the side: seen from above it stays within 45° of straight ahead
  // (out to its own side only). If the bend would put it elsewhere, the bend's plane is turned about the
  // shoulder–hand line until it's back inside that range.
  const okElbow = (e: THREE.Vector3) => { const h = Math.hypot(e.x, e.z); return h < 0.04 || (e.z >= 0 && e.x * a.side >= -0.15 * h && e.z >= Math.abs(e.x) * 0.98); };
  if (!okElbow(u)) {
    let best = u, bestScore = -Infinity;
    for (let i = 0; i < 72; i++) {
      const cand = dir.clone().applyAxisAngle(n, A).applyAxisAngle(dir, (i / 72) * Math.PI * 2);
      const h = Math.hypot(cand.x, cand.z), score = (okElbow(cand) ? 10 : 0) + cand.z / Math.max(0.05, h) - cand.y * 0.3;
      if (score > bestScore) { bestScore = score; best = cand; }
    }
    u = best;
  }
  const elbow = p0.clone().addScaledVector(u, UPPER);
  const qa = new THREE.Quaternion().setFromUnitVectors(DOWN, u);
  const wDir = target.clone().sub(elbow).normalize().applyQuaternion(qa.clone().invert());
  const qf = new THREE.Quaternion().setFromUnitVectors(DOWN, wDir);
  a.arm.quaternion.copy(a.restA).slerp(qa, w);
  a.fore.quaternion.copy(a.restF).slerp(qf, w);
}
/** Where the hand is at rest (shoulder-line frame). */
function restHand(a: Arm) {
  const q = a.restA, p = new THREE.Vector3(0, -LOWER, 0).applyQuaternion(a.restF).add(new THREE.Vector3(0, -UPPER, 0)).applyQuaternion(q);
  return p.add(a.arm.position);
}
const lerp3 = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);

/** The hood: E pulls it up over the head with both hands, E again pushes it back down. */
export function hoodAction(f: Figure, hoodie: Piece) {
  const { L, R, sh } = armsOf(f), { group, rims } = hoodUpModel(hoodie);
  const pivot = new THREE.Group(); pivot.position.set(...HOOD_PIVOT); pivot.add(group); sh.add(pivot);
  const downParts: THREE.Object3D[] = []; f.root.traverse((o) => { if (o.name === "hoodDown") downParts.push(o); });
  let up = false, start = -1, angle = HOOD_DOWN_ANGLE;
  const show = (a: number) => { angle = a; pivot.rotation.x = a; pivot.visible = a > HOOD_DOWN_ANGLE + 0.001; for (const o of downParts) o.visible = !pivot.visible; };
  show(HOOD_DOWN_ANGLE);
  const rimAt = (i: 0 | 1, a: number) => rims[i].clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), a).add(pivot.position);
  const T = { reach: 0.55, pull: 0.95, back: 0.55 };
  const total = T.reach + T.pull + T.back;
  const restL = restHand(L), restR = restHand(R);
  return {
    press() { if (start >= 0) return; start = now(); },
    label: () => (start >= 0 ? "…" : up ? "Pull the hood down" : "Pull the hood up"),
    update() {
      if (start < 0) return;
      const t = now() - start, from = up ? 0 : HOOD_DOWN_ANGLE, to = up ? HOOD_DOWN_ANGLE : 0;
      // Hands up to the hood's edges, it swings over (they hold it), then the hands come back down.
      const k = seg01(t, T.reach, T.reach + T.pull), a = from + (to - from) * k;
      if (t < T.reach + T.pull) show(up ? a : Math.max(a, HOOD_DOWN_ANGLE + 0.002));
      const w = t < T.reach ? seg01(t, 0, T.reach) : t < T.reach + T.pull ? 1 : 1 - seg01(t, T.reach + T.pull, total);
      for (const [arm, i, rest] of [[L, 0, restL], [R, 1, restR]] as const) {
        const grip = rimAt(i, t < T.reach ? from : a);
        const tgt = t < T.reach ? lerp3(rest, grip, seg01(t, 0, T.reach)) : t < T.reach + T.pull ? grip : lerp3(rimAt(i, to), rest, seg01(t, T.reach + T.pull, total));
        reach(arm, tgt, Math.max(w, t < T.reach + T.pull ? 1 : w), new THREE.Vector3(arm.side * 0.55, 0.1, 0.8));
      }
      if (t >= total) { up = !up; start = -1; show(up ? 0 : HOOD_DOWN_ANGLE); reach(L, restL, 0); reach(R, restR, 0); }
    },
    dispose() { sh.remove(pivot); },
  };
}

/** Glasses: E brings them up in the right hand and sets them on the face; E again takes them off (gone from the hand
 * once it's back down). */
export function glassesAction(f: Figure, g: Glasses, startOn = false) {
  const { R, sh } = armsOf(f), model = glassesModel(g);
  sh.add(model);
  const head = f.seg.head.position, onFace = new THREE.Vector3(head.x + GLASSES_ON[0], head.y + GLASSES_ON[1], head.z + GLASSES_ON[2]);
  // (The right hand holds the right side of the frame, by the hinge.)
  const grip = new THREE.Vector3(-0.145, -0.012, -0.01);
  const rest = restHand(R), inFront = onFace.clone().add(new THREE.Vector3(-0.02, -0.03, 0.24)), low = new THREE.Vector3(-0.07, -0.26, 0.24);
  let on = startOn, start = -1;
  const place = (p: THREE.Vector3, tilt = 0) => { model.position.copy(p); model.rotation.set(tilt, 0, 0); };
  if (on) place(onFace); else model.visible = false;
  // The path the glasses take from the resting hand to the face (0..1 along it).
  const path = (k: number) => k < 0.35 ? lerp3(rest.clone().sub(grip), low, ease(k / 0.35)) : k < 0.75 ? lerp3(low, inFront, ease((k - 0.35) / 0.4)) : lerp3(inFront, onFace, ease((k - 0.75) / 0.25));
  const T = { carry: 1.5, back: 0.75 }, total = T.carry + T.back;
  // (The elbow stays down and a little out, the hand coming up in front.)
  const POLE = new THREE.Vector3(-0.3, -0.8, 0.6);
  return {
    press() { if (start >= 0) return; start = now(); },
    label: () => (start >= 0 ? "…" : on ? "Take the glasses off" : "Put the glasses on"),
    update() {
      if (start < 0) return;
      const t = now() - start;
      if (!on) {
        // Put on: they appear in the hand, go up to the face, the hand lets go and goes back down.
        model.visible = true;
        const k = Math.min(1, t / T.carry), p = path(k);
        if (t < T.carry) { place(p, (1 - k) * -0.9); reach(R, p.clone().add(grip), 1, POLE); }
        else { place(onFace); reach(R, lerp3(onFace.clone().add(grip), rest, seg01(t, T.carry, total)), 1 - seg01(t, T.carry + T.back * 0.6, total), POLE); }
        if (t >= total) { on = true; start = -1; reach(R, rest, 0); }
      } else {
        // Take off: the hand comes up to them, takes them down, and they're gone from it at the bottom.
        if (t < T.back) { reach(R, lerp3(rest, onFace.clone().add(grip), seg01(t, 0, T.back)), seg01(t, 0, T.back * 0.4), POLE); }
        else { const k = 1 - Math.min(1, (t - T.back) / T.carry), p = path(k); place(p, (1 - k) * -0.9); reach(R, p.clone().add(grip), 1, POLE); }
        if (t >= total) { on = false; start = -1; model.visible = false; reach(R, rest, 0); }
      }
    },
    dispose() { sh.remove(model); },
  };
}
