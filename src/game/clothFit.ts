/**
 * Clothes built on the body's own shape. clothes3d makes each layer (a top's body, sleeves, trouser legs, socks…)
 * round the rig's segments as before, for its drawing and its cut; here every layer marked `fit` is laid onto the
 * Blender body (bodyMesh.ts) instead: each point goes to the body's surface (a smoothed copy of it, so cloth bridges
 * hollows instead of sinking into them) and stands off it as far as it stood off the old simple body (its thickness,
 * looseness and flare are kept), then is kept just outside the real surface. It's then skinned with the body's own
 * bones and weights (taken from the nearest points of the body), so it bends exactly as the body does and nothing
 * shows through at the joints.
 */
import * as THREE from "three";
import { restOf, skinSource, type BodyMesh, type Gender } from "./bodyMesh";
import { SHOULDER, SHOULDER_F, TORSO_SHAPE } from "./bodyShape";
import type { Dressed, SegKey } from "./clothes3d";

type Body = {
  n: number; pos: Float32Array; sm: Float32Array; smN: Float32Array; nrm: Float32Array;
  idx: Uint16Array; w: Float32Array; dom: Int16Array; joints: string[]; index: ArrayLike<number>;
  grids: Map<string, Grid>; radials: Map<string, Radial>;
};
type Grid = { cell: number; map: Map<number, number[]> };
const bodies = new Map<Gender, Body>();

const key3 = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);

function bodyOf(g: Gender): Body | null {
  const have = bodies.get(g);
  if (have) return have;
  const src = skinSource(g);
  if (!src) return null;
  const geo = src.geometry, P = geo.getAttribute("position") as THREE.BufferAttribute, n = P.count;
  const pos = new Float32Array(P.array as ArrayLike<number>);
  const nrm = new Float32Array((geo.getAttribute("normal") as THREE.BufferAttribute).array as ArrayLike<number>);
  const si = geo.getAttribute("skinIndex") as THREE.BufferAttribute, sw = geo.getAttribute("skinWeight") as THREE.BufferAttribute;
  const idx = new Uint16Array(n * 4), w = new Float32Array(n * 4), dom = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let best = -1, bw = -1;
    for (let k = 0; k < 4; k++) { idx[i * 4 + k] = si.getComponent(i, k); w[i * 4 + k] = sw.getComponent(i, k); if (w[i * 4 + k]! > bw) { bw = w[i * 4 + k]!; best = idx[i * 4 + k]!; } }
    dom[i] = best;
  }
  // A smoothed copy (Taubin: hollows filled in a little, nothing shrunk) to lay the cloth on.
  const nb: number[][] = Array.from({ length: n }, () => []);
  const ix = geo.index ? (geo.index.array as ArrayLike<number>) : Array.from({ length: n }, (_, i) => i);
  for (let t = 0; t < ix.length; t += 3) for (let k = 0; k < 3; k++) { const a = ix[t + k]!, b = ix[t + ((k + 1) % 3)]!; nb[a]!.push(b); nb[b]!.push(a); }
  let sm = new Float32Array(pos);
  for (let it = 0; it < 12; it++) for (const f of [0.5, -0.52]) {
    const out = new Float32Array(sm);
    for (let i = 0; i < n; i++) {
      const l = nb[i]!; if (!l.length) continue;
      let x = 0, y = 0, z = 0; for (const j of l) { x += sm[j * 3]!; y += sm[j * 3 + 1]!; z += sm[j * 3 + 2]!; }
      out[i * 3] = sm[i * 3]! + f * (x / l.length - sm[i * 3]!); out[i * 3 + 1] = sm[i * 3 + 1]! + f * (y / l.length - sm[i * 3 + 1]!); out[i * 3 + 2] = sm[i * 3 + 2]! + f * (z / l.length - sm[i * 3 + 2]!);
    }
    sm = out;
  }
  const tmp = new THREE.BufferGeometry(); tmp.setAttribute("position", new THREE.BufferAttribute(sm, 3)); if (geo.index) tmp.setIndex(Array.from(ix)); tmp.computeVertexNormals();
  const smN = new Float32Array((tmp.getAttribute("normal") as THREE.BufferAttribute).array as ArrayLike<number>); tmp.dispose();
  const b: Body = { n, pos, sm, smN, nrm, idx, w, dom, joints: src.joints, index: ix, grids: new Map(), radials: new Map() };
  bodies.set(g, b);
  return b;
}

/** Which body points a layer on this segment may lie on (its own limb; the trunk for what's on the trunk). */
const FAMILY: Record<SegKey, { bones: string[]; side: number }> = {
  torso: { bones: ["hips", "torso", "head"], side: 0 }, hips: { bones: ["hips", "torso"], side: 0 }, head: { bones: ["head"], side: 0 },
  armL: { bones: ["armL", "foreL"], side: 1 }, foreL: { bones: ["foreL", "armL"], side: 1 },
  armR: { bones: ["armR", "foreR"], side: -1 }, foreR: { bones: ["foreR", "armR"], side: -1 },
  thighL: { bones: ["thighL", "shinL", "hips"], side: 1 }, shinL: { bones: ["shinL", "thighL", "ankleL"], side: 1 },
  thighR: { bones: ["thighR", "shinR", "hips"], side: -1 }, shinR: { bones: ["shinR", "thighR", "ankleR"], side: -1 },
};
const SHOULDERS = { bones: ["torso", "hips", "armL", "armR"], side: 0 };

function gridOf(b: Body, name: string, fam: { bones: string[]; side: number }) {
  let gr = b.grids.get(name);
  if (gr) return gr;
  const ok = new Set(fam.bones.map((x) => b.joints.indexOf(x)).filter((i) => i >= 0));
  const cell = 0.04, map = new Map<number, number[]>();
  for (let i = 0; i < b.n; i++) {
    if (!ok.has(b.dom[i]!)) continue;
    const x = b.pos[i * 3]!, y = b.pos[i * 3 + 1]!, z = b.pos[i * 3 + 2]!;
    if (fam.side && x * fam.side < -0.015) continue;
    const k = key3(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell));
    let l = map.get(k); if (!l) map.set(k, (l = [])); l.push(i);
  }
  gr = { cell, map }; b.grids.set(name, gr);
  return gr;
}

const K = 6, near = new Int32Array(K), nearD = new Float64Array(K);
/** The K body points nearest (x, y, z) among the grid's. */
function nearest(b: Body, gr: Grid, x: number, y: number, z: number) {
  nearD.fill(Infinity); near.fill(-1);
  const cx = Math.floor(x / gr.cell), cy = Math.floor(y / gr.cell), cz = Math.floor(z / gr.cell);
  for (let r = 1; r <= 6; r++) {
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) for (let k = -r; k <= r; k++) {
      if (r > 1 && Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) < r) continue;
      const l = gr.map.get(key3(cx + i, cy + j, cz + k)); if (!l) continue;
      for (const v of l) {
        const dx = b.pos[v * 3]! - x, dy = b.pos[v * 3 + 1]! - y, dz = b.pos[v * 3 + 2]! - z, d = dx * dx + dy * dy + dz * dz;
        if (d >= nearD[K - 1]!) continue;
        let p = K - 1; while (p > 0 && nearD[p - 1]! > d) { nearD[p] = nearD[p - 1]!; near[p] = near[p - 1]!; p--; }
        nearD[p] = d; near[p] = v;
      }
    }
    if (near[K - 1]! >= 0 && nearD[K - 1]! < (r * gr.cell) ** 2) break;
  }
}

// ---- radial maps: how far the body's surface is from a part's axis, in every direction ----
/** A part's map: from its axis (y, between `bot` and `top`; beyond them from the end point, round a cap) out to the
 * body's surface, per (u, angle). u is the height along the axis, carried on round the caps by arc length. */
type Radial = { top: number; bot: number; rc: number; u0: number; du: number; nu: number; na: number; r: Float32Array; axisX: boolean };
const NA = 64;

/** (u, angle, centre, direction) of a point in a part's frame. */
function polar(R: Radial, x: number, y: number, z: number, out: { u: number; a: number; cx: number; cy: number; cz: number; d: number }) {
  // (The shoulder line's map runs along x: swap x and y so it's the same sum.)
  let ax = x, ay = y, az = z;
  if (R.axisX) { ax = y; ay = x; }
  const rh = Math.hypot(ax, az);
  let u: number, cy: number;
  if (ay > R.top) { cy = R.top; u = R.top + Math.atan2(ay - R.top, rh) * R.rc; }
  else if (ay < R.bot) { cy = R.bot; u = R.bot - Math.atan2(R.bot - ay, rh) * R.rc; }
  else { cy = ay; u = ay; }
  out.u = u; out.a = Math.atan2(az, ax); out.d = Math.hypot(ax, ay - cy, az);
  if (R.axisX) { out.cx = cy; out.cy = 0; } else { out.cx = 0; out.cy = cy; }
  out.cz = 0;
}
const pol = { u: 0, a: 0, cx: 0, cy: 0, cz: 0, d: 0 };

function sampleR(R: Radial, u: number, a: number) {
  let fu = (u - R.u0) / R.du; fu = Math.max(0, Math.min(R.nu - 1.001, fu));
  let fa = ((a / (2 * Math.PI)) * R.na) % R.na; if (fa < 0) fa += R.na;
  const iu = Math.floor(fu), ia = Math.floor(fa), tu = fu - iu, ta = fa - ia, ia2 = (ia + 1) % R.na;
  const g = (i: number, j: number) => R.r[i * R.na + j]!;
  return (g(iu, ia) * (1 - ta) + g(iu, ia2) * ta) * (1 - tu) + (g(iu + 1, ia) * (1 - ta) + g(iu + 1, ia2) * ta) * tu;
}

/** Builds a part's map from the body's triangles (sampled every few mm) whose points belong to it. */
function buildRadial(b: Body, inv: THREE.Matrix4, opt: { top: number; bot: number; rc: number; u0: number; u1: number; axisX?: boolean; keep: (i: number, x: number, y: number, z: number) => boolean; maxD: number; drape?: [number, number]; slope?: number }): Radial {
  const du = 0.008, nu = Math.ceil((opt.u1 - opt.u0) / du) + 1;
  const R: Radial = { top: opt.top, bot: opt.bot, rc: opt.rc, u0: opt.u0, du, nu, na: NA, r: new Float32Array(nu * NA).fill(-1), axisX: !!opt.axisX };
  const p = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  const loc = new Float32Array(b.n * 3), ok = new Uint8Array(b.n);
  for (let i = 0; i < b.n; i++) {
    p.set(b.pos[i * 3]!, b.pos[i * 3 + 1]!, b.pos[i * 3 + 2]!).applyMatrix4(inv);
    loc[i * 3] = p.x; loc[i * 3 + 1] = p.y; loc[i * 3 + 2] = p.z;
    ok[i] = opt.keep(i, p.x, p.y, p.z) ? 1 : 0;
  }
  const put = (x: number, y: number, z: number) => {
    polar(R, x, y, z, pol);
    if (pol.d > opt.maxD) return;
    const iu = Math.round((pol.u - R.u0) / du); if (iu < 0 || iu >= nu) return;
    let ia = Math.round((pol.a / (2 * Math.PI)) * NA) % NA; if (ia < 0) ia += NA;
    const k = iu * NA + ia; if (pol.d > R.r[k]!) R.r[k] = pol.d;
  };
  const ix = b.index;
  for (let t = 0; t < ix.length; t += 3) {
    const i0 = ix[t]!, i1 = ix[t + 1]!, i2 = ix[t + 2]!;
    if (!ok[i0] && !ok[i1] && !ok[i2]) continue;
    A.fromArray(loc, i0 * 3); B.fromArray(loc, i1 * 3); C.fromArray(loc, i2 * 3);
    const L = Math.max(A.distanceTo(B), B.distanceTo(C), C.distanceTo(A)), n = Math.max(1, Math.ceil(L / 0.004));
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) {
      const s = i / n, q = j / n, w = 1 - s - q;
      put(A.x * w + B.x * s + C.x * q, A.y * w + B.y * s + C.y * q, A.z * w + B.z * s + C.z * q);
    }
  }
  // Fill the gaps from their neighbours, then round off (never below what's there).
  const r = R.r;
  for (let pass = 0; pass < 200; pass++) {
    let empty = 0; const out = new Float32Array(r);
    for (let i = 0; i < nu; i++) for (let j = 0; j < NA; j++) {
      if (r[i * NA + j]! >= 0) continue;
      let s = 0, c = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ii = i + di!; if (ii < 0 || ii >= nu) continue; const v2 = r[ii * NA + ((j + dj! + NA) % NA)]!; if (v2 >= 0) { s += v2; c++; } }
      if (c) out[i * NA + j] = s / c; else empty++;
    }
    r.set(out); if (!empty) break;
  }
  for (let i = 0; i < r.length; i++) if (r[i]! < 0) r[i] = 0.05;
  const raw = new Float32Array(r);
  // (A max over each cell's neighbours, then two blurs: smooth, and still over every bump of the body.)
  const dil = new Float32Array(r);
  for (let i = 0; i < nu; i++) for (let j = 0; j < NA; j++) {
    let m = 0; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const ii = i + di; if (ii < 0 || ii >= nu) continue; m = Math.max(m, raw[ii * NA + ((j + dj + NA) % NA)]!); }
    dil[i * NA + j] = m;
  }
  r.set(dil);
  for (let it = 0; it < 3; it++) {
    const out = new Float32Array(r);
    for (let i = 0; i < nu; i++) for (let j = 0; j < NA; j++) {
      let s = 0, c = 0; for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const ii = i + di; if (ii < 0 || ii >= nu) continue; const w2 = di || dj ? 1 : 2; s += r[ii * NA + ((j + dj + NA) % NA)]! * w2; c += w2; }
      out[i * NA + j] = Math.max(s / c, raw[i * NA + j]!);
    }
    r.set(out);
  }
  // Cloth hangs: below the chest it doesn't follow the body back in under the bust, the shoulder blades, the belly.
  if (opt.drape) {
    const [lo, hi] = opt.drape, slope = (opt.slope ?? 0.45) * du;
    for (let i = Math.min(nu - 2, Math.round((hi - R.u0) / du)); i >= Math.max(0, Math.round((lo - R.u0) / du)); i--)
      for (let j = 0; j < NA; j++) r[i * NA + j] = Math.max(r[i * NA + j]!, r[(i + 1) * NA + j]! - slope);
  }
  return R;
}

// ---- how far a point stood off the old simple body (capsules), in its segment's frame ----
function segDist(px: number, py: number, pz: number, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = dx * dx + dy * dy + dz * dz;
  const t = l > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy + (pz - az) * dz) / l)) : 0;
  const qx = ax + dx * t - px, qy = ay + dy * t - py, qz = az + dz * t - pz;
  return Math.sqrt(qx * qx + qy * qy + qz * qz);
}
function oldDist(seg: SegKey, female: boolean, x: number, y: number, z: number) {
  switch (seg) {
    case "torso": case "hips": {
      const S = female ? SHOULDER_F : SHOULDER;
      // (Straight on down below its old rounded bottom: clothes there hung straight, so that's how far they stood off.)
      const trunk = segDist(x / TORSO_SHAPE.sx, y, z / TORSO_SHAPE.sz, 0, -1, 0, 0, 0.425, 0) - 0.16;
      const line = segDist(x, y, z, -S.len / 2, 0.55, 0, S.len / 2, 0.55, 0) - S.r;
      const neck = segDist(x, y, z, 0, 0.5, 0, 0, 0.68, 0) - 0.07;
      return Math.min(trunk, line, neck);
    }
    case "armL": case "armR": return segDist(x, y, z, 0, 0, 0, 0, -0.3, 0) - 0.06;
    case "foreL": case "foreR": return segDist(x, y, z, 0, 0, 0, 0, -0.28, 0) - 0.055;
    default: return segDist(x, y, z, 0, 0, 0, 0, -0.46, 0) - 0.075;
  }
}

const v = new THREE.Vector3(), w3 = new THREE.Vector3();
const MAX_OFF = 0.09, CAP_Y = 0.53, HANG_EASE = 0.008;

/** Which radial map a layer on this segment is laid on, and where its frame sits in its segment's frame. */
function radialFor(b: Body, g: Gender, seg: SegKey, shoulders: boolean, hang = false): { R: Radial; off: number } {
  // (A hanging trouser leg or sleeve below the knee or elbow lies on its whole limb's map, so it carries straight on
  // down from the thigh or upper arm instead of starting again round the calf.)
  if (hang && (seg.startsWith("shin") || seg.startsWith("fore"))) {
    const up = (seg.startsWith("shin") ? "thigh" : "arm") + seg.slice(-1);
    return { R: radialFor(b, g, up as SegKey, false, true).R, off: seg.startsWith("shin") ? -0.46 : -0.3 };
  }
  const name = shoulders ? "shoulders" : seg === "hips" ? "torso" : seg;
  const key = hang && name !== "torso" && name !== "shoulders" ? name + "|hang" : name;
  const have = b.radials.get(key);
  if (have) return { R: have, off: shoulders ? -CAP_Y : 0 };
  const rest = restOf(g), J = (n: string) => b.joints.indexOf(n);
  const of = (...n: string[]) => new Set(n.map(J));
  const side = name.endsWith("L") ? 1 : name.endsWith("R") ? -1 : 0, k = side > 0 ? "L" : "R";
  const xw = (i: number) => b.pos[i * 3]!;
  let R: Radial;
  if (name === "torso") {
    const set = of("hips", "torso"), head = J("head");
    R = buildRadial(b, rest["torso"]!.clone().invert(), { top: 0.45, bot: -0.02, rc: 0.12, u0: -0.22, u1: 0.65, maxD: 0.4, drape: [-0.02, 0.42],
      keep: (i, _x, y) => set.has(b.dom[i]!) || (b.dom[i] === head && y < 0.64) });
  } else if (name === "shoulders") {
    const set = of("torso"), inv = rest["torso"]!.clone().premultiply(new THREE.Matrix4().makeTranslation(0, 0, 0)).multiply(new THREE.Matrix4().makeTranslation(0, CAP_Y, 0)).invert();
    R = buildRadial(b, inv, { top: 0.11, bot: -0.11, rc: 0.07, u0: -0.24, u1: 0.24, axisX: true, maxD: 0.13, keep: (i, _x, y) => set.has(b.dom[i]!) && y > -0.1 });
  } else {
    const limb = name.slice(0, -1);
    const bones = limb === "arm" ? ["arm", "fore"] : limb === "fore" ? ["fore", "arm"] : limb === "thigh" ? ["thigh", "shin", "ankle"] : ["shin", "thigh", "ankle"];
    const own = J(limb + k), set = of(...bones.map((x) => x + k));
    // (Its own bone's points all round — over the shoulder or hip for the upper limb —; the next bone's only past
    // the joint, so nothing from the other side of a joint bulges a sleeve or a trouser leg.)
    const P = { arm: [0.06, -0.42, 0.08, 0.11, -0.22], fore: [0.055, -0.34, 0.03, 0.11, -0.22], thigh: [0.08, -0.52, 0.1, 0.17, -0.38], shin: [0.07, -0.52, 0.03, 0.13, -0.38] }[limb]!;
    const upper = limb === "arm" || limb === "thigh";
    // (Trousers and sleeves hang: below the calf or the biceps they come down nearly straight, not hugging it.)
    const u0 = hang ? (limb === "thigh" ? -0.98 : -0.62) : P[1]!;
    R = buildRadial(b, rest[name]!.clone().invert(), { top: limb === "arm" ? 0 : 10, bot: -10, rc: P[0]!, u0, u1: P[2]!, maxD: P[3]!,
      ...(hang ? { drape: [u0, limb === "thigh" ? -0.12 : -0.08] as [number, number], slope: limb === "arm" || limb === "fore" ? 0.3 : 0.12 } : {}),
      keep: (i, _x, y) => xw(i) * side > -0.01 && (b.dom[i] === own ? upper || y < 0.02 : set.has(b.dom[i]!) && y < P[4]!) });
  }
  b.radials.set(key, R);
  return { R, off: shoulders ? -CAP_Y : 0 };
}

/** One layer (its geometry in its segment's frame, `local` putting it there) laid on the body, in the body's rest
 * space, with skin weights. */
function fitGeometry(b: Body, g: Gender, seg: SegKey, geo: THREE.BufferGeometry, local: THREE.Matrix4, shoulders: boolean, hang: boolean) {
  const rest = restOf(g)[seg === "hips" ? "torso" : seg]!;
  const out = geo.clone();
  const P = out.getAttribute("position") as THREE.BufferAttribute, n = P.count;
  const fam = shoulders ? SHOULDERS : FAMILY[seg], gr = gridOf(b, shoulders ? "shoulders" : seg, fam);
  const female = g === "f";
  const { R, off } = radialFor(b, g, seg, shoulders, hang);
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  const acc = new Map<number, number>();
  // (A hanging leg or sleeve keeps only its own shaping — a fuller top, a flare — over an even ease, so the thigh's
  // and the shin's pieces, cut to different sizes for the old body, meet at the knee without a step.)
  const ods = new Float32Array(n);
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(local); ods[i] = Math.min(MAX_OFF, oldDist(seg, female, v.x, v.y, v.z)); }
  const mid = hang || shoulders ? Float32Array.from(ods).sort()[n >> 1]! : 0;
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(local);
    // (The shoulder layer's round ends are pressed in: past the shoulder the sleeve's top takes over, and an end
    // standing out there shows as a flap.)
    const capEnd = (female ? SHOULDER_F : SHOULDER).arm - 0.05;
    if (shoulders && Math.abs(v.x) > capEnd) v.x = Math.sign(v.x) * (capEnd + (Math.abs(v.x) - capEnd) * 0.15);
    const od = hang || shoulders ? HANG_EASE + ods[i]! - mid : ods[i]!;
    // Out from the part's axis along the same direction, to the body's surface there, then as far again as it
    // stood off the old body (inside it: in proportion).
    polar(R, v.x, v.y + off, v.z, pol);
    // (A trouser leg's top over the hip joint: sized from the thigh's top, not from the groin and seat around it.)
    // (Over the hip joint a trouser leg's top is sized from the thigh's top section, not the groin and seat round
    // it; over the shoulder a sleeve's round top follows the shoulder but never stands further out than the arm's
    // top section does — more, and it shows as a flap.)
    const thigh = seg.startsWith("thigh"), arm = seg.startsWith("arm");
    let Rb = sampleR(R, thigh ? Math.min(pol.u, 0) : pol.u, pol.a);
    if (arm && pol.u > 0) Rb = Math.min(Rb, sampleR(R, 0, pol.a)) - 0.7 * pol.u;
    const d = pol.d, r = od >= 0 ? Rb + od + 0.002 : (d * Rb) / Math.max(1e-4, d - od);
    const cx = pol.cx, cy = pol.cy - off, cz = pol.cz;
    // (The weights come from the body right under it, the same for every layer lying there, so layers move
    // together and never cross.)
    const ex = (v.x - cx) / Math.max(d, 1e-6), ey = (v.y - cy) / Math.max(d, 1e-6), ez = (v.z - cz) / Math.max(d, 1e-6);
    w3.set(cx + ex * Rb, cy + ey * Rb, cz + ez * Rb).applyMatrix4(rest);
    if (d > 1e-6) v.set(cx + ex * r, cy + ey * r, cz + ez * r);
    v.applyMatrix4(rest);
    P.setXYZ(i, v.x, v.y, v.z);
    nearest(b, gr, w3.x, w3.y, w3.z);
    acc.clear();
    for (let k = 0; k < K; k++) {
      const j = near[k]!; if (j < 0) continue;
      const wk = 1 / (nearD[k]! + 1e-5);
      for (let q = 0; q < 4; q++) { const bw = b.w[j * 4 + q]!; if (bw > 0) acc.set(b.idx[j * 4 + q]!, (acc.get(b.idx[j * 4 + q]!) ?? 0) + bw * wk); }
    }
    const top = [...acc.entries()].sort((a2, c) => c[1] - a2[1]).slice(0, 4), sum = top.reduce((a2, c) => a2 + c[1], 0) || 1;
    for (let q = 0; q < 4; q++) { si[i * 4 + q] = top[q]?.[0] ?? 0; sw[i * 4 + q] = (top[q]?.[1] ?? 0) / sum; }
  }
  out.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
  out.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  out.deleteAttribute("normal"); out.computeVertexNormals();
  out.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35);
  return out;
}

export type Fitted = { meshes: THREE.SkinnedMesh[]; dispose(): void };

/**
 * Takes every `fit` layer out of `dressed` and puts it on `body` instead: laid on the body's shape and skinned with
 * its skeleton (added beside the body's own mesh). Returns them, to remove and dispose with the outfit.
 */
export function fitOutfit(dressed: Dressed, body: BodyMesh): Fitted {
  const b = bodyOf(body.gender), meshes: THREE.SkinnedMesh[] = [];
  if (!b) return { meshes, dispose() {} };
  const holder = body.mesh.parent;
  let capMat: THREE.Material | null = null, capN = 0;
  for (const sk of dressed.skirts) fitSkirtBase(b, body.gender, sk);
  for (const [seg, objs] of Object.entries(dressed.parts) as [SegKey, THREE.Object3D[]][]) {
    for (const top of objs) {
      top.updateMatrixWorld(true);
      const found: THREE.Mesh[] = [];
      top.traverse((o) => { if ((o as THREE.Mesh).isMesh && o.userData["fit"]) found.push(o as THREE.Mesh); });
      for (const m of found) {
        // (Its place in the segment's frame: `top` isn't attached yet, so its world matrix is just that.)
        // (Whether there's a top with a shoulder layer to line.)
        if (m.userData["shoulders"] && m.geometry.getAttribute("position").count > capN) { capMat = m.material as THREE.Material; capN = m.geometry.getAttribute("position").count; }
        const geo = fitGeometry(b, body.gender, seg, m.geometry, m.matrixWorld, !!m.userData["shoulders"], !!m.userData["hang"]);
        const sk = new THREE.SkinnedMesh(geo, m.material);
        sk.userData["skin"] = !!m.userData["skin"];
        sk.userData["top"] = seg === "torso" || seg.startsWith("arm") || !!m.userData["shoulders"];
        sk.name = "outfit"; sk.castShadow = m.castShadow; sk.receiveShadow = m.receiveShadow; sk.frustumCulled = false;
        sk.bind(body.mesh.skeleton, new THREE.Matrix4());
        holder?.add(sk); meshes.push(sk);
        m.removeFromParent();
        if (m === top) objs.splice(objs.indexOf(top), 1, new THREE.Group());
      }
    }
  }
  if (capMat) { const sk = liner(body.gender, meshes.filter((m) => m.userData["top"])); if (sk) { sk.bind(body.mesh.skeleton, new THREE.Matrix4()); holder?.add(sk); meshes.push(sk); } }
  return { meshes, dispose() { for (const m of meshes) { m.removeFromParent(); m.geometry.dispose(); } } };
}

const alphaOf = new WeakMap<object, { w: number; h: number; a: Uint8ClampedArray } | null>();
/** Whether a material's painted picture is see-through at (u, v) — a neck opening, an open front —, or null when it
 * has no picture to read. */
function seeThrough(mat: THREE.Material): ((u: number, v: number) => boolean) | null {
  const map = (mat as THREE.MeshStandardMaterial).map, img = map?.image as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!map || !img || typeof document === "undefined") return null;
  let d = alphaOf.get(img);
  if (d === undefined) {
    d = null;
    try {
      const w = Math.min(256, img.width), h = Math.min(256, img.height), cv = document.createElement("canvas"); cv.width = w; cv.height = h;
      const x = cv.getContext("2d"); if (x) { x.drawImage(img, 0, 0, w, h); const px = x.getImageData(0, 0, w, h).data, a = new Uint8ClampedArray(w * h); for (let i = 0; i < w * h; i++) a[i] = px[i * 4 + 3]!; d = { w, h, a }; }
    } catch { d = null; }
    alphaOf.set(img, d);
  }
  if (!d) return null;
  const D = d, flip = map.flipY, t = new THREE.Vector2();
  map.updateMatrix();
  return (u, v) => {
    t.set(u, v).applyMatrix3(map.matrix); u = t.x - Math.floor(t.x); v = Math.max(0, Math.min(0.9999, t.y));
    const px = Math.min(D.w - 1, Math.floor(u * D.w)), py = Math.min(D.h - 1, Math.floor((flip ? 1 - v : v) * D.h));
    return D.a[py * D.w + px]! < 128;
  };
}

const linerBase = new Map<Gender, THREE.BufferGeometry>();
/** The body's skin round each shoulder, just out from it, dressed in whatever cloth is nearest (its material and
 * that point's picture place): lies under a top's shell, shoulder layer and sleeve tops so where those separate
 * pieces meet over the shoulder only the same cloth shows, never skin. */
function liner(g: Gender, cloth: THREE.SkinnedMesh[]): THREE.SkinnedMesh | null {
  let base = linerBase.get(g);
  if (!base) {
    const src = skinSource(g)!.geometry, P = src.getAttribute("position") as THREE.BufferAttribute, N = src.getAttribute("normal") as THREE.BufferAttribute;
    const b = bodyOf(g)!, rest = restOf(g), head = b.joints.indexOf("head"), sh = ["armL", "armR"].map((k) => new THREE.Vector3().setFromMatrixPosition(rest[k]!));
    const ix = src.index!.array as ArrayLike<number>, keep: number[] = [];
    const inside = (i: number) => {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      if (b.dom[i] === head && (y > sh[0]!.y + 0.14 || Math.abs(x) < 0.068)) return false;
      return sh.some((c) => y > c.y - 0.09 && Math.hypot(x - c.x, y - c.y, z - c.z) < 0.22);
    };
    for (let t = 0; t < ix.length; t += 3) if (inside(ix[t]!) && inside(ix[t + 1]!) && inside(ix[t + 2]!)) keep.push(ix[t]!, ix[t + 1]!, ix[t + 2]!);
    const geo = src.clone(); geo.setIndex(keep);
    const out = geo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < out.count; i++) out.setXYZ(i, P.getX(i) + N.getX(i) * 0.0015, P.getY(i) + N.getY(i) * 0.0015, P.getZ(i) + N.getZ(i) * 0.0015);
    base = geo.toNonIndexed(); geo.dispose();
    linerBase.set(g, base);
  }
  // The cloth's points near the shoulders, with their picture places and which layer's material.
  const pts: number[] = [], uvs: number[] = [], mi: number[] = [], mats: THREE.Material[] = [];
  for (const m of cloth) {
    const P = m.geometry.getAttribute("position") as THREE.BufferAttribute, U = m.geometry.getAttribute("uv") as THREE.BufferAttribute | undefined;
    // (Only big layers — the shell, the shoulder layer, sleeves —: not a tie's band or knot.)
    if (!U || Array.isArray(m.material) || P.count < 200 || m.userData["skin"]) continue;
    let k = mats.indexOf(m.material); if (k < 0) { k = mats.length; mats.push(m.material); }
    const see = seeThrough(m.material);
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i); if (y < 1.25 || y > 1.7) continue;
      if (see && see(U.getX(i), U.getY(i))) continue;
      pts.push(P.getX(i), y, P.getZ(i)); uvs.push(U.getX(i), U.getY(i)); mi.push(k);
    }
  }
  if (!mi.length) return null;
  const geo = base.clone(), BP = geo.getAttribute("position") as THREE.BufferAttribute, n = BP.count;
  let nearD2 = 0;
  const uv = new Float32Array(n * 2), nearOf = (x: number, y: number, z: number) => {
    let best = -1, bd = Infinity;
    for (let j = 0; j < mi.length; j++) {
      const dx = pts[j * 3]! - x, dy = pts[j * 3 + 1]! - y, dz = pts[j * 3 + 2]! - z, d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = j; }
    }
    nearD2 = bd;
    return best;
  };
  const tri = new Int16Array(n / 3);
  for (let t = 0; t < n / 3; t++) {
    const cx = (BP.getX(t * 3) + BP.getX(t * 3 + 1) + BP.getX(t * 3 + 2)) / 3, cy = (BP.getY(t * 3) + BP.getY(t * 3 + 1) + BP.getY(t * 3 + 2)) / 3, cz = (BP.getZ(t * 3) + BP.getZ(t * 3 + 1) + BP.getZ(t * 3 + 2)) / 3;
    // (Only under the cloth: where the nearest cloth is far — a V-neck's or an open front's opening — no lining.)
    const c = nearOf(cx, cy, cz), k = nearD2 > 0.035 * 0.035 ? -1 : mi[c]!; tri[t] = k;
    for (let v = t * 3; v < t * 3 + 3; v++) {
      // (Every corner takes the middle's picture place: one opaque spot of the cloth's colour per triangle —
      // interpolating between places could cross the see-through paint and drop the triangle.)
      uv[v * 2] = uvs[c * 2]!; uv[v * 2 + 1] = uvs[c * 2 + 1]!;
    }
  }
  // (Triangles grouped by material, in order.)
  const order = Array.from({ length: n / 3 }, (_, t) => t).filter((t) => tri[t]! >= 0).sort((a, b) => tri[a]! - tri[b]!);
  if (!order.length) { geo.dispose(); return null; }
  const re = (_name: string, size: number, src: ArrayLike<number>) => {
    const out = new Float32Array(order.length * 3 * size);
    order.forEach((t, o) => { for (let k = 0; k < 3 * size; k++) out[o * 3 * size + k] = src[t * 3 * size + k]!; });
    return out;
  };
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(re("p", 3, BP.array as ArrayLike<number>), 3));
  out.setAttribute("normal", new THREE.BufferAttribute(re("n", 3, geo.getAttribute("normal").array as ArrayLike<number>), 3));
  out.setAttribute("uv", new THREE.BufferAttribute(re("u", 2, uv), 2));
  out.setAttribute("skinIndex", new THREE.BufferAttribute(new Uint16Array(re("i", 4, geo.getAttribute("skinIndex").array as ArrayLike<number>)), 4));
  out.setAttribute("skinWeight", new THREE.BufferAttribute(re("w", 4, geo.getAttribute("skinWeight").array as ArrayLike<number>), 4));
  geo.dispose();
  let s0 = 0;
  for (let o = 1; o <= order.length; o++) if (o === order.length || tri[order[o]!] !== tri[order[s0]!]) { out.addGroup(s0 * 3, (o - s0) * 3, tri[order[s0]!]!); s0 = o; }
  out.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35);
  const sk = new THREE.SkinnedMesh(out, mats);
  sk.name = "outfit"; sk.castShadow = true; sk.receiveShadow = true; sk.frustumCulled = false;
  return sk;
}

/**
 * A skirt's (or dress's, or coat tail's) resting shape widened to the body: from its top down, each point stands
 * off the body's trunk at least as far as the skirt stood off the old one, and never comes back in lower down (it
 * hangs from the widest of the hips). fitSkirt then moves it round the legs from this shape each frame.
 */
function fitSkirtBase(b: Body, g: Gender, sk: Dressed["skirts"][number]) {
  const { R } = radialFor(b, g, "hips", false);
  const base = sk.base, row = sk.segs + 1, push = new Float32Array(row);
  for (let j = 0; j <= sk.rings; j++) {
    for (let k = 0; k < row; k++) {
      const i = j * row + k, x = base[i * 3]!, y = base[i * 3 + 1]!, z = base[i * 3 + 2]!, r0 = Math.hypot(x, z);
      if (r0 < 1e-4) continue;
      const a = Math.atan2(z, x), want = sampleR(R, Math.max(R.bot, Math.min(R.top, y)), a) + 0.014;
      push[k] = Math.max(push[k]!, want - r0);
      const s = (r0 + push[k]!) / r0;
      base[i * 3] = x * s; base[i * 3 + 2] = z * s;
    }
  }
  const pos = sk.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
  (pos.array as Float32Array).set(base); pos.needsUpdate = true;
  sk.mesh.geometry.computeVertexNormals();
}

/** The body on a rig (CharacterBody keeps it on the rig's root; the ragdoll on its trunk part). */
export const bodyOn = (o: THREE.Object3D | null | undefined) => (o?.userData["body"] as BodyMesh | undefined) ?? null;
