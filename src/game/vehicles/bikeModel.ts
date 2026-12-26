// The motorcycles sold at Bellmont Motors (the approved vehicle design page's buildBike, in the game): built in the
// same figure frame as the cars — x forward, y up, z to the right, the ground at y 0 — so they're drawn, turned and
// placed like a car. `rider` is where the rider sits, rests the feet and holds the grips (figure frame), and the
// passenger's seat and pegs, for when they're ridden.

import * as THREE from "three";
import { addLampGlows, glowMaterial, headGlowOpacity } from "./lampGlow";
import { bakeStatic } from "../bake";
import { cloneModel, modelReady, plainGeometry } from "../models";
import { paintOf, vehicleMats } from "./carModel";
import { SCOOTER_SEATS, type BikeSeats } from "./bikeMount";
import { VEE_POINTS, veeGlow } from "./veeGlow";
import { bikeDrop, lowerBike } from "./bikeLower";

export type BikeRider = { seat: [number, number]; pass: [number, number]; feet: [number, number, number]; pfeet: [number, number, number]; grip: [number, number, number]; lean: number; plean: number };
export type BuiltBike = { group: THREE.Group; wheels: { spin: THREE.Group; front: boolean }[]; steer: THREE.Group | null; tail: THREE.MeshStandardMaterial; head: THREE.MeshStandardMaterial; rider: BikeRider; length: number; width: number; height: number };

type P = { rz: number; fz: number; r: number; rw: number; tw: number; sp: number; hy: number; hz: number; tank: number[]; seat: number[]; bar: number[]; eng: number[]; head: string };
const PARAMS: Record<string, P> = {
  corsa: { rz: -0.66, fz: 0.68, r: 0.31, rw: 0.31, tw: 0.05, sp: 0, hy: 0.98, hz: 0.5, tank: [0.15, 0.12, 0.26, 0.9, 0.18], seat: [0.15, 0.05, 0.34, 0.9, -0.24], bar: [0.33, 1.12, 0.42], eng: [0.26, 0.3, 0.34, 0.47, 0.08], head: "round" },
  ridge: { rz: -0.74, fz: 0.8, r: 0.34, rw: 0.37, tw: 0.06, sp: 18, hy: 1.17, hz: 0.58, tank: [0.19, 0.15, 0.3, 1.07, 0.17], seat: [0.16, 0.06, 0.42, 1.04, -0.3], bar: [0.4, 1.3, 0.48], eng: [0.3, 0.34, 0.4, 0.56, 0.08], head: "beak" },
  vandal: { rz: -0.7, fz: 0.72, r: 0.31, rw: 0.31, tw: 0.065, sp: 20, hy: 0.96, hz: 0.53, tank: [0.15, 0.11, 0.36, 0.92, 0.12], seat: [0.14, 0.045, 0.28, 0.88, -0.3], bar: [0.3, 0.9, 0.52], eng: [0.3, 0.32, 0.38, 0.52, 0.1], head: "cafe" },
  strada: { rz: -0.7, fz: 0.72, r: 0.31, rw: 0.31, tw: 0.075, sp: 0, hy: 0.98, hz: 0.5, tank: [0.17, 0.12, 0.3, 0.96, 0.1], seat: [0.13, 0.04, 0.26, 0.98, -0.34], bar: [0.32, 0.93, 0.46], eng: [0.26, 0.3, 0.36, 0.5, 0.12], head: "fair" },
};
const LEAN: Record<string, number> = { scooter: 0.04, corsa: 0.2, ridge: 0.1, vandal: 0.45, strada: 0.72 };

/** Where the rider and passenger go on a bike (figure frame). */
export function bikeRider(id: string): BikeRider {
  if (!PARAMS[id]) return { seat: [-0.05, 0.81], pass: [-0.47, 0.82], feet: [0.22, 0.45, 0.16], pfeet: [-0.2, 0.52, 0.25], grip: [0.46, 1.1, 0.36], lean: 0.04, plean: 0.18 };
  const P = PARAMS[id]!, [, sy, sz, syy, szz] = P.seat as [number, number, number, number, number], bar = P.bar, s = id === "strada", l = LEAN[id]!;
  // (Every point let down with the bike's shape — bikeLower.ts.)
  const d = (x: number, y: number) => y - bikeDrop(id, y, x);
  const seat: [number, number] = [s ? -0.27 : szz + sz * 0.35, s ? 1.0 : syy + sy], pass: [number, number] = [s ? -0.64 : szz - sz * 0.75, s ? 1.04 : syy + sy + 0.01];
  const feet: [number, number, number] = [s ? -0.12 : -0.02, s ? 0.5 : 0.42, 0.17], pfeet: [number, number, number] = [s ? -0.4 : id === "ridge" ? -0.33 : -0.4, s ? 0.6 : 0.5, 0.23];
  const grip: [number, number, number] = [bar[2]!, bar[1]!, bar[0]! * 0.85];
  seat[1] = d(seat[0], seat[1]); pass[1] = d(pass[0], pass[1]); feet[1] = d(feet[0], feet[1]); pfeet[1] = d(pfeet[0], pfeet[1]); grip[1] = d(grip[0], grip[1]);
  return { seat, pass, feet, pfeet, grip, lean: l, plean: l * 0.6 + 0.15 };
}

const geoCache = new Map<string, BuiltBike>();
/** A bike model (a fresh copy sharing geometry and materials with every other of the same id and colour). */
export function bikeModel(id: string, color: string): BuiltBike {
  const key = `${id}:${color}`;
  let t = geoCache.get(key);
  if (t && !t.group.userData["blender"] && modelReady(`bike_${id}`)) t = undefined;
  if (!t) {
    t = buildBike(id, color);
    // Everything but the wheels and the steered front fused into one mesh per material (clones share it).
    bakeStatic(t.group, { skip: (o) => !!o.userData["wheel"] || !!o.userData["steer"], remove: true });
    geoCache.set(key, t);
  }
  const group = t.group.clone(true);
  const wheels: BuiltBike["wheels"] = [];
  group.traverse((o) => { if (o.userData["wheel"]) wheels.push({ spin: o as THREE.Group, front: o.userData["wheel"] === "front" }); });
  let steer: THREE.Group | null = null; group.traverse((o) => { if (o.userData["steer"]) steer = o as THREE.Group; });
  return { ...t, group, wheels, steer };
}

function loftGeo(st: number[][], n = 28, e = 2.4) {
  const pos: number[] = [], idx: number[] = [], ring = (k: number) => k * n;
  for (const [z, t, b, hw] of st as [number, number, number, number][]) {
    const my = (t + b) / 2, hh = (t - b) / 2;
    for (let j = 0; j < n; j++) { const a = j / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pos.push(Math.sign(c) * Math.pow(Math.abs(c), 2 / e) * hw, my + Math.sign(s) * Math.pow(Math.abs(s), 2 / e) * hh, z); }
  }
  for (let k = 0; k < st.length - 1; k++) for (let j = 0; j < n; j++) { const a = ring(k) + j, b2 = ring(k) + (j + 1) % n, c = ring(k + 1) + j, d = ring(k + 1) + (j + 1) % n; idx.push(a, c, b2, b2, c, d); }
  for (const [k, flip] of [[0, 0], [st.length - 1, 1]] as const) {
    const ci = pos.length / 3, [z, t, b] = st[k] as [number, number, number]; pos.push(0, (t + b) / 2, z);
    for (let j = 0; j < n; j++) { const a = ring(k) + j, b2 = ring(k) + (j + 1) % n; if (flip) idx.push(ci, a, b2); else idx.push(ci, b2, a); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

// The Strada RR's nose (z, top, bottom, half width) and its one headlight: a wide, low V wrapped round it
// (blender/vehicles.py has the same: nose_z, vee).
const NOSE = [[0.8, 0.82, 0.7, 0.03], [0.78, 0.87, 0.64, 0.1], [0.72, 0.93, 0.59, 0.165], [0.63, 0.98, 0.56, 0.2], [0.53, 1.0, 0.57, 0.21], [0.44, 0.99, 0.63, 0.19], [0.41, 0.96, 0.68, 0.14]];
/** How far forward the nose's surface is at (x, y). */
function noseZ(x: number, y: number) {
  const inside = (z: number) => {
    for (let i = 0; i < NOSE.length - 1; i++) {
      const a = NOSE[i]!, b = NOSE[i + 1]!;
      if (z > a[0]! || z < b[0]!) continue;
      const k = (a[0]! - z) / (a[0]! - b[0]!), at = (n: number) => a[n]! + (b[n]! - a[n]!) * k, t = at(1), u = at(2);
      return Math.abs(x / at(3)) ** 2.4 + Math.abs((y - (t + u) / 2) / ((t - u) / 2)) ** 2.4 <= 1;
    }
    return false;
  };
  let lo = 0.5, hi = 0.8;
  if (inside(hi)) return hi;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (inside(m)) lo = m; else hi = m; }
  return lo;
}
/** The V's half width, and its middle line's height `a` (0..1) of the way out along a wing. */
const VEE_HALF = 0.118, veeY = (a: number) => 0.742 + 0.092 * a;
/** The V: `grow` wider all round, `out` metres off the nose (its back sunk into it). */
function veeGeo(grow: number, out: number) {
  const N = 32, H = 4, e = 0.004, pos: number[] = [], idx: number[] = [], n = new THREE.Vector3();
  for (const back of [0, 1]) for (let i = 0; i <= N; i++) {
    const u = i / N * 2 - 1, a = Math.abs(u), x = u * (VEE_HALF + grow * 0.8);
    const mid = veeY(a), half = 0.028 * (1 - a) + 0.006 * a + grow * (1 - 0.35 * a);
    for (let j = 0; j <= H; j++) {
      const y = mid + (j / H * 2 - 1) * half, d = back ? -0.012 : out;
      n.set(-(noseZ(x + e, y) - noseZ(x - e, y)) / (2 * e), -(noseZ(x, y + e) - noseZ(x, y - e)) / (2 * e), 1).normalize();
      pos.push(x + n.x * d, y + n.y * d, noseZ(x, y) + n.z * d);
    }
  }
  const at = (b: number, i: number, j: number) => b * (N + 1) * (H + 1) + i * (H + 1) + j;
  const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, a, c, d);
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < H; j++) quad(at(0, i, j), at(0, i + 1, j), at(0, i + 1, j + 1), at(0, i, j + 1));
    quad(at(0, i, 0), at(1, i, 0), at(1, i + 1, 0), at(0, i + 1, 0)); quad(at(0, i, H), at(0, i + 1, H), at(1, i + 1, H), at(1, i, H));
  }
  for (let j = 0; j < H; j++) { quad(at(0, 0, j), at(0, 0, j + 1), at(1, 0, j + 1), at(1, 0, j)); quad(at(0, N, j), at(1, N, j), at(1, N, j + 1), at(0, N, j + 1)); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function buildBike(id: string, color: string): BuiltBike {
  const M = vehicleMats(), p = paintOf(color), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const head = new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xfff1c8, emissiveIntensity: 0.35, roughness: 0.2 });
  // (The Strada RR's V is plain light grey while off, white once lit.)
  if (id === "strada") { head.color.setHex(0xb4b8bd); head.emissive.setHex(0xfffaf0); head.emissiveIntensity = 0; head.userData["greyOff"] = true; }
  const tail = new THREE.MeshStandardMaterial({ color: 0x5a2220, emissive: 0xff1505, emissiveIntensity: 0.04, roughness: 0.55 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd4a53a, roughness: 0.3, metalness: 0.7 });
  // (Built along +z like the design page, then turned so +z points along the figure frame's +x.)
  const g = new THREE.Group(), inner = new THREE.Group(); inner.rotation.y = Math.PI / 2; g.add(inner);
  const fork = new THREE.Group(); inner.add(fork); fork.userData["steer"] = true;
  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, par: THREE.Object3D = inner) => {
    const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; par.add(o); return o;
  };
  const rod = (a: THREE.Vector3, c: THREE.Vector3, r: number, m: THREE.Material, par: THREE.Object3D = inner) => {
    const d = c.clone().sub(a), o = mesh(new THREE.CylinderGeometry(r, r, d.length(), 12), m, 0, 0, 0, par);
    o.position.copy(a).add(c).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); return o;
  };
  const ball = (sx: number, sy: number, sz: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, par: THREE.Object3D = inner) => { const o = mesh(new THREE.SphereGeometry(1, 28, 18), m, x, y, z, par); o.scale.set(sx, sy, sz); o.rotation.x = rx; return o; };
  const bx = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, par: THREE.Object3D = inner) => { const o = mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, par); o.rotation.x = rx; return o; };
  const loft = (st: number[][], m: THREE.Material, n = 28, e = 2.4) => mesh(loftGeo(st, n, e), m);
  const wheel = (z: number, r: number, tw: number, spokes: number, front: boolean) => {
    const h = new THREE.Group(); h.position.set(0, r, z); inner.add(h); h.userData["wheel"] = front ? "front" : "rear";
    const t = mesh(new THREE.TorusGeometry(r - tw, tw, 14, 36), M.tire, 0, 0, 0, h); t.rotation.y = Math.PI / 2;
    const rim = mesh(new THREE.TorusGeometry(r - tw * 2, 0.018, 8, 36), M.rim, 0, 0, 0, h); rim.rotation.y = Math.PI / 2;
    const hub = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 16), M.rim, 0, 0, 0, h); hub.rotation.z = Math.PI / 2;
    const rr = r - tw * 2;
    if (spokes) for (let k = 0; k < spokes; k++) { const an = k * Math.PI * 2 / spokes, sp = mesh(new THREE.CylinderGeometry(0.006, 0.006, rr, 5), M.rim, 0, 0, 0, h); sp.position.set(0, Math.cos(an) * rr / 2, Math.sin(an) * rr / 2); sp.rotation.x = an; }
    else for (let k = 0; k < 5; k++) { const an = k * Math.PI * 2 / 5, sp = mesh(new THREE.BoxGeometry(0.03, rr, 0.035), M.rim, 0, 0, 0, h); sp.position.set(0, Math.cos(an) * rr / 2, Math.sin(an) * rr / 2); sp.rotation.x = an; }
    const d = mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, 0.008, 24), M.chrome, 0.07, 0, 0, h); d.rotation.z = Math.PI / 2;
    return h;
  };
  const P = PARAMS[id] ?? PARAMS["corsa"]!;
  wheel(P.rz, P.r, P.tw * (id === "strada" ? 1.35 : 1), P.sp, false); wheel(P.fz, P.rw, P.tw, P.sp, true);
  for (const x of [-0.085, 0.085]) rod(V(x, P.rw, P.fz), V(x, P.hy, P.hz), 0.03, id === "vandal" ? M.chrome : id === "strada" ? gold : M.dark, fork);
  bx(0.24, 0.04, 0.08, M.rim, 0, P.hy, P.hz, 0, fork);
  // frame and swingarm
  const piv = V(0, 0.46, -0.12);
  for (const x of [-0.11, 0.11]) rod(V(x, P.r, P.rz), V(x, piv.y, piv.z), 0.03, M.dark);
  rod(V(0, P.hy - 0.04, P.hz - 0.04), V(0, P.tank[3]! - 0.08, -0.22), 0.035, M.dark); rod(V(0, P.hy - 0.12, P.hz - 0.02), V(0, 0.36, 0.08), 0.035, M.dark); rod(V(0, 0.36, 0.08), piv, 0.035, M.dark);
  rod(V(0, P.seat[3]! - 0.05, -0.25), V(0, P.seat[3]! - 0.05, -0.62), 0.025, M.dark);
  for (const x of [-0.09, 0.09]) rod(V(x, P.seat[3]! - 0.05, -0.55), V(x, P.r + 0.12, P.rz + 0.05), 0.03, id === "vandal" ? M.chrome : M.dark); // shocks
  // engine
  const [ew, eh, ed, ey, ez] = P.eng as [number, number, number, number, number];
  bx(ew, eh, ed, M.dark, 0, ey, ez); for (let i = 0; i < 4; i++) bx(ew + 0.04, 0.018, ed * 0.8, id === "vandal" ? M.chrome : M.trim, 0, ey + 0.04 + i * 0.06, ez + 0.02);
  const cyl = mesh(new THREE.CylinderGeometry(0.08, 0.08, ew + 0.06, 16), M.chrome, 0, ey - eh * 0.35, ez + ed * 0.25); cyl.rotation.z = Math.PI / 2;
  // tank, seat
  const [tx, ty, tz, tyy, tzz] = P.tank as [number, number, number, number, number]; if (id !== "strada") ball(tx, ty, tz, p, 0, tyy, tzz);
  const [sx, sy, sz, syy, szz] = P.seat as [number, number, number, number, number]; if (id !== "strada") ball(sx, sy, sz, M.seat, 0, syy, szz);
  // bars (turn with the fork)
  const [bw, by, bz] = P.bar as [number, number, number];
  rod(V(-bw, by, bz), V(bw, by, bz), 0.02, M.chrome, fork); for (const s of [-1, 1]) rod(V(s * bw * 0.75, by, bz), V(s * bw, by, bz), 0.032, M.tire, fork);
  if (by > P.hy) for (const s of [-1, 1]) rod(V(s * 0.085, P.hy, P.hz), V(s * 0.1, by, bz), 0.018, M.chrome, fork);
  for (const s of [-1, 1]) { rod(V(s * bw * 0.7, by + 0.03, bz), V(s * bw * 0.8, by + 0.2, bz - 0.02), 0.008, M.chrome, fork); ball(0.06, 0.04, 0.015, M.trim, s * bw * 0.82, by + 0.22, bz - 0.02, 0, fork); }
  // exhaust
  const ex = id === "strada" ? null : id === "ridge" ? [V(0.16, 0.42, 0.1), V(0.18, 0.7, -0.58)] : id === "vandal" ? [V(0.16, 0.36, 0.15), V(0.17, 0.42, -0.78)] : [V(0.15, 0.34, 0.12), V(0.16, 0.4, -0.6)];
  if (ex) { rod(ex[0]!, ex[1]!, 0.045, M.chrome); rod(ex[1]!.clone().add(V(0, -0.02, 0.18)), ex[1]!.clone().add(V(0, 0.03, -0.12)), 0.06, id === "ridge" ? M.dark : M.chrome); }
  // tail
  if (id !== "strada") bx(0.12, 0.04, 0.02, tail, 0, P.seat[3]! + 0.02, -0.78);
  if (id !== "strada") { // (the superbike has no mudguards)
    const fender = mesh(new THREE.TorusGeometry(P.rw + 0.03, 0.04, 6, 16, Math.PI * 0.55), id === "ridge" ? p : M.dark, 0, P.rw, P.fz, fork);
    fender.name = "fender"; fender.rotation.y = Math.PI / 2; fender.rotation.x = -Math.PI * 0.05; fender.scale.x = 0.9;
    const rf2 = mesh(new THREE.TorusGeometry(P.r + 0.035, 0.045, 6, 18, Math.PI * 0.62), id === "ridge" ? p : M.dark, 0, P.r, P.rz); rf2.name = "rearfender"; rf2.rotation.y = Math.PI / 2; rf2.rotation.x = -0.12; rf2.scale.x = 1.1;
    bx(0.12, 0.16, 0.015, M.tire, 0, P.r * 0.55, P.rz - P.r - 0.05);
  }
  if (P.head === "round" || P.head === "cafe") {
    ball(0.11, 0.11, 0.09, id === "vandal" ? M.chrome : M.dark, 0, P.hy - 0.06, P.hz + 0.12, 0, fork);
    const hl = mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 20), head, 0, P.hy - 0.06, P.hz + 0.205, fork); hl.rotation.x = Math.PI / 2;
  }
  if (id === "vandal") bx(0.2, 0.1, 0.32, p, 0, P.seat[3]! + 0.04, -0.56);
  if (id === "corsa") { bx(0.18, 0.06, 0.36, p, 0, P.seat[3]! - 0.01, -0.6); bx(0.08, 0.16, 0.26, p, 0.13, 0.66, -0.18); }
  if (id === "ridge") {
    bx(0.24, 0.24, 0.16, p, 0, P.hy + 0.02, P.hz + 0.08, -0.35); bx(0.15, 0.07, 0.02, head, 0, P.hy, P.hz + 0.17, -0.35); bx(0.32, 0.34, 0.015, M.glass, 0, P.hy + 0.3, P.hz + 0.04, -0.5);
    bx(0.22, 0.06, 0.4, p, 0, P.rw * 2 + 0.05, P.fz - 0.02, -0.2); for (const s of [-1, 1]) bx(0.13, 0.28, 0.3, M.dark, s * 0.27, P.seat[3]! - 0.3, -0.66);
    bx(0.36, 0.04, 0.3, M.dark, 0, P.seat[3]!, -0.62); bx(0.34, 0.07, 0.5, M.dark, 0, 0.38, 0.06);
  }
  if (id === "strada") {
    loft(NOSE, p); // nose cowl
    mesh(veeGeo(0, 0.008), head); // the headlight
    loft([[0.38, 0.97, 0.8, 0.13], [0.31, 1.05, 0.76, 0.185], [0.17, 1.1, 0.74, 0.2], [0.02, 1.08, 0.76, 0.19], [-0.08, 1.02, 0.8, 0.155], [-0.13, 0.98, 0.85, 0.1]], p); // tank
    loft([[0.5, 0.66, 0.5, 0.15], [0.45, 0.79, 0.4, 0.205], [0.32, 0.82, 0.35, 0.215], [0.16, 0.8, 0.35, 0.21], [0.04, 0.74, 0.41, 0.19], [-0.03, 0.66, 0.49, 0.12]], p); // side fairings
    loft([[0.3, 0.36, 0.3, 0.06], [0.24, 0.37, 0.22, 0.13], [0.08, 0.38, 0.19, 0.14], [-0.08, 0.4, 0.23, 0.12], [-0.14, 0.42, 0.3, 0.05]], M.trim); // belly pan
    loft([[-0.08, 0.99, 0.9, 0.08], [-0.14, 0.995, 0.9, 0.12], [-0.36, 1.0, 0.9, 0.125], [-0.46, 1.03, 0.92, 0.1], [-0.5, 1.04, 0.95, 0.05]], M.seat); // rider's seat
    loft([[-0.38, 0.99, 0.8, 0.06], [-0.46, 1.01, 0.74, 0.12], [-0.62, 1.03, 0.74, 0.115], [-0.8, 1.07, 0.86, 0.085], [-0.93, 1.09, 0.98, 0.045], [-0.97, 1.08, 1.03, 0.01]], p); // tail
    loft([[-0.2, 0.84, 0.6, 0.08], [-0.28, 0.86, 0.52, 0.11], [-0.46, 0.82, 0.56, 0.115], [-0.58, 0.8, 0.66, 0.09], [-0.64, 0.8, 0.74, 0.04]], M.trim); // undertray
    for (const s of [-1, 1]) { rod(V(s * 0.1, 0.66, -0.22), V(s * 0.17, 0.58, -0.4), 0.018, M.dark); rod(V(s * 0.17, 0.58, -0.4), V(s * 0.24, 0.58, -0.4), 0.014, M.rim); }
    loft([[-0.52, 1.02, 0.99, 0.04], [-0.56, 1.035, 1.0, 0.08], [-0.74, 1.065, 1.03, 0.075], [-0.78, 1.065, 1.04, 0.03]], M.seat); // passenger pad
    loft([[0.6, 1.0, 0.985, 0.17], [0.52, 1.06, 1.045, 0.16], [0.44, 1.12, 1.105, 0.13], [0.4, 1.14, 1.125, 0.08]], M.glass, 20, 2.2); // screen
    for (const s of [-1, 1]) {
      rod(V(s * 0.18, 0.99, 0.5), V(s * 0.27, 1.04, 0.48), 0.008, M.trim); ball(0.05, 0.028, 0.012, M.trim, s * 0.29, 1.04, 0.48);
    }
    const tl = bx(0.11, 0.04, 0.025, tail, 0, 1.055, -0.962); tl.rotation.x = -0.5;
    loft([[-0.02, 0.9, 0.6, 0.1], [-0.08, 0.92, 0.54, 0.13], [-0.24, 0.9, 0.56, 0.13], [-0.36, 0.86, 0.62, 0.11], [-0.42, 0.84, 0.7, 0.06]], p); // side panel
    rod(V(0.1, 0.3, 0.12), V(0.13, 0.36, -0.22), 0.04, M.chrome); rod(V(0.13, 0.36, -0.22), V(0.15, 0.42, -0.5), 0.07, M.dark); bx(0.005, 0.12, 0.14, M.chrome, 0.22, 0.42, -0.5); // exhaust
  }
  // The front (fork, bars, lamp, front wheel and mudguard) turns as one about an upright axis through the steering
  // head: moved into a pivot there.
  const front = inner.children.find((o) => o.userData["wheel"] === "front");
  if (front) fork.add(front);
  fork.position.set(0, 0, P.hz);
  for (const o of fork.children) o.position.z -= P.hz;
  lowerBike(g, inner, id);
  g.userData["blender"] = blenderBike(id, g, fork, inner, { paint: p, headlight: head, taillight: tail, glass: M.glass });
  // (Bikes cast shadows, glass aside.)
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; o.castShadow = !m.transparent; o.receiveShadow = true; } });
  const box3 = new THREE.Box3().setFromObject(g);
  const size = box3.getSize(new THREE.Vector3());
  return { group: g, wheels: [], steer: null, tail, head, rider: bikeRider(id), length: size.x, width: size.z, height: size.y };
}

/**
 * The bike's shapes from its Blender model (public/models/bike_<id>.glb, blender/vehicles.py, same measurements):
 * the code meshes go and the model's go into the same groups — the steered front (fork) and each spinning wheel —
 * so steering and wheel spin are unchanged. Paint and lamps stay the game's (per colour / per bike).
 */
function blenderBike(id: string, g: THREE.Group, fork: THREE.Group, inner: THREE.Group, swap: Record<string, THREE.Material>) {
  const src = cloneModel(`bike_${id}`);
  if (!src) return false;
  const old: THREE.Object3D[] = [];
  g.traverse((x) => { if ((x as THREE.Mesh).isMesh) old.push(x); });
  for (const x of old) x.removeFromParent();
  // (Its baked side stand goes: the game draws its own, turning about its bolt — vehicles/kickstand.ts.)
  src.getObjectByName("sidestand")?.removeFromParent();
  src.updateMatrixWorld(true);
  g.updateMatrixWorld(true);
  lowerBike(src, inner, id);
  // The frame, the fork and each wheel as one mesh per material (they move as wholes): far fewer draws.
  const moving = (x: THREE.Object3D) => /^(wheelFSpin|wheelRSpin|fork)$/.test(x.name);
  const roots: THREE.Object3D[] = [src];
  src.traverse((x) => { if (x !== src && moving(x)) roots.push(x); });
  for (const r of roots) bakeStatic(r, { skip: moving, remove: true });
  g.updateMatrixWorld(true); src.updateMatrixWorld(true);
  const wheel = (front: boolean) => { let w: THREE.Object3D | null = null; g.traverse((o) => { if (o.userData["wheel"] === (front ? "front" : "rear")) w = o; }); return w as THREE.Object3D | null; };
  const into = (from: THREE.Object3D | undefined, to: THREE.Object3D | null) => { if (from && to) for (const k of [...from.children]) if (!/Spin$/.test(k.name)) to.attach(k); };
  into(src.getObjectByName("wheelFSpin"), wheel(true));
  into(src.getObjectByName("wheelRSpin"), wheel(false));
  into(src.getObjectByName("fork"), fork);
  for (const k of [...src.children]) if (!/Spin$/.test(k.name)) inner.attach(k);
  g.traverse((x) => {
    const m = x as THREE.Mesh;
    if (!m.isMesh) return;
    const name = (m.material as THREE.Material).name.replace(/\.\d+$/, "");
    m.geometry = plainGeometry(m.geometry);
    if (swap[name]) m.material = swap[name]!;
  });
  return true;
}

/** A bike's seats, pegs, grips and steering pivot for the mount and riding poses (bikeMount). */
export function bikeSeats(id: string | null | undefined): BikeSeats {
  const P = id ? PARAMS[id] : undefined;
  if (!P) return SCOOTER_SEATS;
  const r = bikeRider(id!);
  return { seat: r.seat, pass: r.pass, feet: r.feet, pfeet: r.pfeet, grip: r.grip, pivot: [P.hz, P.rw], lean: r.lean, plean: r.plean };
}

/** Where a bike's wheels touch: rear and front along its length (local +z forward) and their radii. */
export function bikeWheels(id: string | null | undefined): { rz: number; fz: number; rr: number; fr: number } {
  const P = id ? PARAMS[id] : undefined;
  if (!P) return { rz: -0.65, fz: 0.65, rr: 0.275, fr: 0.275 };
  return { rz: P.rz, fz: P.fz, rr: P.r, fr: P.rw };
}

/**
 * A bike with its own lights: its own head and tail materials, a white halo round the headlight and a red one round
 * the tail light (opacity 0 until setBikeLights turns them on).
 */
export type LitBike = BuiltBike & { headGlow: THREE.Material; tailGlow: THREE.SpriteMaterial };
export function litBike(id: string, color: string): LitBike {
  const b = bikeModel(id, color), tail = b.tail.clone(), head = b.head.clone();
  b.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh) return; if (m.material === b.tail) m.material = tail; else if (m.material === b.head) m.material = head; });
  let headGlow: THREE.Material; const tailGlow = glowMaterial("red");
  if (id === "strada") {
    // (Along the V as it stands on the bike: let down with it, turned to face +x.)
    const g = veeGlow(Array.from({ length: VEE_POINTS }, (_, i) => {
      const u = i / (VEE_POINTS - 1) * 2 - 1, x = u * VEE_HALF, y = veeY(Math.abs(u)), z = noseZ(x, y) + 0.008;
      return new THREE.Vector3(z, y - bikeDrop(id, y, z), -x);
    }));
    b.group.add(g.mesh); headGlow = g.mat;
  } else { headGlow = glowMaterial("white"); addLampGlows(b.group, (m) => m.material === head, headGlow as THREE.SpriteMaterial, 0.7, 0.3, 0.06); }
  addLampGlows(b.group, (m) => m.material === tail, tailGlow, 0.6, 0.3, 0.06);
  return { ...b, tail, head, headGlow, tailGlow };
}
/** A bike's lamps: the headlight (and its halo) while the engine runs; the tail light dim red while on, bright red
 * with a red halo while braking — the same as the cars'. */
export function setBikeLights(l: { head: THREE.MeshStandardMaterial; tail: THREE.MeshStandardMaterial; headGlow?: THREE.Material; tailGlow?: THREE.SpriteMaterial }, on: boolean, braking: boolean, dark: number) {
  l.head.emissiveIntensity = on ? 1.4 + dark * 2.5 : l.head.userData["greyOff"] ? 0 : 0.35;
  if (l.headGlow) l.headGlow.opacity = headGlowOpacity(on, dark);
  l.tail.color.setHex(braking ? 0xff0000 : on ? 0x9a1510 : 0x5a2220);
  l.tail.emissive.setHex(0xff1505);
  l.tail.emissiveIntensity = braking ? 2.2 : on ? 0.45 + dark * 0.8 : 0.04;
  if (l.tailGlow) l.tailGlow.opacity = braking ? 0.9 : 0;
}
