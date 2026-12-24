// Worn bags laid on whatever the character wears: backpacks on the back with their straps over both shoulders, purses
// flat against the right side of the torso under the arm with their strap over the right shoulder. Every strap is a
// flat band built over the outside of the torso as it's dressed now (rays from outside onto the body and the clothes
// on it, arms left out), so it always lies on the outer layer, whatever that is; built again when the outfit changes.
import * as THREE from "three";

/** Bag sizes as modelled in mall.glb (m): purses' width runs front to back, depth across. */
export const PURSE = {
  S: { w: 0.22, h: 0.15, d: 0.055, drop: 0.4, top: 0.27 },
  B: { w: 0.38, h: 0.29, d: 0.09, drop: 0.24, top: 0.27 },
};
/** The backpack's back panel (its face toward the body) in the model's frame, and the classic's height. */
export const PACK_BACK = -0.0995;
/** Where a backpack strap turns from straight down the chest toward the side (torso frame height). */
export const PACK_TURN = 0.36;
/** Purse straps land on the shoulder from this height (torso frame) up. */
const SHOULDER_TOP = 0.585;
/** Suitcases (mall.glb, origin on the floor under the back wheels' axle): the grip's height with the handle in, how far
 * it can come out, and where it hangs from the left hand (the case stands upright beside the left leg). */
export const CASE = {
  S: { grip: 0.0375 + 0.56 + 0.035, maxExt: 0.5 },
  B: { grip: 0.04375 + 0.74 + 0.035, maxExt: 0.6 },
  /** The grip's place beside the body (root frame: x left, z forward). */
  side: 0.27,
  /** The model's handle is 3 cm in from its back: the case's origin sits that much outward of the grip. */
  inset: 0.03,
  /** Hand to shoulder (m, height) with the elbow a little bent. */
  reach: 0.55,
};
/** How far a suitcase's handle comes out for a carrier whose shoulder is `shoulderY` above their feet. */
export function caseExtension(size: "S" | "B", shoulderY: number) {
  const c = CASE[size];
  return Math.min(c.maxExt, Math.max(0.05, shoulderY - CASE.reach - c.grip));
}

const ray = new THREE.Raycaster();
/** The meshes a strap lies on: everything under the torso except what is skipped (the arms and the head, with the
 * hair and hats on it) and anything marked noStrap. */
function surfaces(torso: THREE.Object3D, arms: THREE.Object3D[]) {
  const out: THREE.Mesh[] = [];
  const walk = (o: THREE.Object3D) => {
    if (arms.includes(o) || o.userData["noStrap"]) return;
    if ((o as THREE.Mesh).isMesh && o.visible !== false) out.push(o as THREE.Mesh);
    for (const c of o.children) walk(c);
  };
  walk(torso);
  return out;
}
/** A ray onto the body (from o along d; `over`: onto the sleeves too, for the part over the shoulder; `fb`: where to
 * go if it meets nothing), or a fixed point. */
type Guide = { o: THREE.Vector3; d: THREE.Vector3; over?: boolean; fb?: THREE.Vector3 } | { at: THREE.Vector3 };
/** The outside of the dressed torso along each guide (torso frame), lifted `lift` off it; fixed points as they are. */
function lay(torso: THREE.Object3D, meshes: THREE.Mesh[], guides: Guide[], lift: number, sleeves: THREE.Object3D[] = []) {
  const withSleeves = [...meshes, ...sleeves];
  torso.updateWorldMatrix(true, true);
  const inv = torso.matrixWorld.clone().invert(), pts: THREE.Vector3[] = [], nrm: THREE.Vector3[] = [];
  const q = new THREE.Quaternion(); torso.getWorldQuaternion(q);
  for (const g of guides) {
    if ("at" in g) { pts.push(g.at.clone()); nrm.push(new THREE.Vector3()); continue; }
    const o = g.o.clone().applyMatrix4(torso.matrixWorld), d = g.d.clone().applyQuaternion(q).normalize();
    ray.set(o, d); ray.far = 1;
    const hit = ray.intersectObjects(g.over ? withSleeves : meshes, false)[0];
    let p = hit ? hit.point.applyMatrix4(inv) : (g.fb?.clone() ?? g.o.clone().addScaledVector(g.d, 0.4));
    // (Never under the straight line the strap would take if it met nothing: it hangs over what's in its way.)
    if (hit && g.fb && p.clone().sub(g.fb).dot(g.d) > 0) p = g.fb.clone();
    const n = g.d.clone().negate().normalize();
    pts.push(p.addScaledVector(n, lift)); nrm.push(n);
  }
  // (Fixed points take their neighbours' normals.)
  for (let i = 0; i < nrm.length; i++) if (nrm[i]!.lengthSq() === 0) nrm[i]!.copy(nrm[i > 0 ? i - 1 : i + 1] ?? new THREE.Vector3(0, 0, 1));
  return { pts, nrm };
}
/** Where a ray from o along d (torso frame) first meets the dressed torso (with the sleeves if `over`), or null. */
function surfaceAt(torso: THREE.Object3D, meshes: THREE.Mesh[], o: THREE.Vector3, d: THREE.Vector3) {
  const q = new THREE.Quaternion(); torso.getWorldQuaternion(q);
  ray.set(o.clone().applyMatrix4(torso.matrixWorld), d.clone().applyQuaternion(q).normalize()); ray.far = 1;
  const hit = ray.intersectObjects(meshes, false)[0];
  return hit ? hit.point.applyMatrix4(torso.matrixWorld.clone().invert()) : null;
}
/** A flat band (w wide, t thick) along points, lying on the surface whose outward normals are `nrm`. */
function band(pts: THREE.Vector3[], nrm: THREE.Vector3[], w: number, t: number) {
  // (Smoothed twice and resampled finely, so the band runs in a smooth curve over the shoulder.)
  let P = pts.map((p) => p.clone()), N = nrm.map((n) => n.clone());
  for (let k = 0; k < 2; k++) {
    // (Smoothing never pulls a point in toward the body — over a shoulder that would sink the strap into the clothes:
    // only the part of the move along the surface, or outward, is kept.)
    P = P.map((p, i) => {
      if (i === 0 || i === P.length - 1) return p;
      const move = p.clone().multiplyScalar(-0.5).addScaledVector(P[i - 1]!, 0.25).addScaledVector(P[i + 1]!, 0.25), inward = move.dot(N[i]!);
      return p.clone().add(inward < 0 ? move.addScaledVector(N[i]!, -inward) : move);
    });
    N = N.map((n, i) => i === 0 || i === N.length - 1 ? n : n.clone().add(N[i - 1]!).add(N[i + 1]!).normalize());
  }
  const curve = new THREE.CatmullRomCurve3(P, false, "centripetal");
  const n = Math.max(8, Math.round(curve.getLength() / 0.012));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const nAt = (u: number) => { const f = u * (N.length - 1), i = Math.min(N.length - 2, Math.floor(f)); return N[i]!.clone().lerp(N[i + 1]!, f - i).normalize(); };
  let along = 0, prev = curve.getPoint(0);
  for (let i = 0; i <= n; i++) {
    const u = i / n, p = curve.getPoint(u), tg = curve.getTangent(u);
    along += p.distanceTo(prev); prev = p;
    const out = nAt(u); out.addScaledVector(tg, -out.dot(tg)).normalize();
    const side = new THREE.Vector3().crossVectors(tg, out).normalize();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const v = p.clone().addScaledVector(side, (a * w) / 2).addScaledVector(out, (b * t) / 2);
      pos.push(v.x, v.y, v.z); uv.push((a + 1) / 2, along / w);
    }
    if (i > 0) { const A = (i - 1) * 4, B = i * 4; for (let k = 0; k < 4; k++) { const k1 = (k + 1) % 4; idx.push(A + k, B + k1, A + k1, A + k, B + k, B + k1); } }
  }
  idx.push(0, 1, 2, 0, 2, 3); const L = n * 4; idx.push(L, L + 2, L + 1, L, L + 3, L + 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Guides over a shoulder at x: up the back from yBack, over the top (round the shoulder line), down the front to
 * yFront. */
function overShoulder(x: number, yBack: number, yFront: number): Guide[] {
  const g: Guide[] = [];
  for (let y = yBack; y < 0.46; y += 0.03) g.push({ o: V(x, y, -0.5), d: V(0, 0, 1), over: y > 0.4 });
  g.push(...shoulderArc(x));
  for (let y = 0.46; y > yFront; y -= 0.03) g.push({ o: V(x, y, 0.5), d: V(0, 0, -1), over: y > 0.4 });
  return g;
}

/** Over the top of the shoulder at x, back to front: on the outermost thing there (clothes, a sleeve's top). */
function shoulderArc(x: number): Guide[] {
  const g: Guide[] = [];
  for (let k = 0; k <= 18; k++) {
    const f = (k / 18) * Math.PI, out = V(0, Math.sin(f), -Math.cos(f));
    g.push({ o: V(x, 0.47, 0).addScaledVector(out, 0.5), d: out.clone().negate(), over: true });
  }
  return g;
}

export type PackFit = { dz: number; straps: THREE.BufferGeometry[] };
/** A worn backpack: how far to move it back (dz) so its panel rests on the clothes, and its two straps. `top` and
 * `bottom` are the bag's top and bottom heights in the torso's frame. */
export function fitBackpack(torso: THREE.Object3D, arms: THREE.Object3D[], top: number, bottom: number, sleeves: THREE.Object3D[] = []): PackFit {
  const meshes = surfaces(torso, arms);
  const back = lay(torso, meshes, [{ o: V(0, 0.36, -0.5), d: V(0, 0, 1) }, { o: V(0.07, 0.3, -0.5), d: V(0, 0, 1) }, { o: V(-0.07, 0.3, -0.5), d: V(0, 0, 1) }], 0);
  const zs = Math.min(...back.pts.map((p) => p.z));
  const dz = zs - PACK_BACK - 0.004;
  const straps = [1, -1].map((k) => {
    const x = k * 0.085;
    const g: Guide[] = [{ at: V(k * 0.065, top - 0.03, PACK_BACK + dz - 0.012) }, ...overShoulder(x, top - 0.02, 0.44)];
    // (Down the chest, a round turn at TURN_Y, then one straight diagonal round the side to the bag's bottom corner —
    // drawn flat in "unwrapped" coordinates: u = angle round the body × R, against height.)
    const R = 0.13, u0 = Math.atan2(0.085, 0.1) * R, u1 = 2.2 * R, y1 = bottom + 0.06, yc = PACK_TURN, r = 0.07;
    const dl = Math.hypot(u1 - u0, y1 - yc), du = (u1 - u0) / dl, dy = (y1 - yc) / dl;
    const P0 = [u0, yc + r], P2 = [u0 + du * r, yc + dy * r];
    const path: [number, number][] = [];
    for (let y = 0.42; y > yc + r; y -= 0.025) path.push([u0, y]);
    for (let i = 0; i <= 6; i++) { const t = i / 6, m = 1 - t; path.push([m * m * P0[0]! + 2 * m * t * u0 + t * t * P2[0]!, m * m * P0[1]! + 2 * m * t * yc + t * t * P2[1]!]); }
    const n = Math.ceil((dl - r) / 0.025);
    for (let i = 1; i <= n; i++) { const t = i / n; path.push([P2[0]! + (u1 - P2[0]!) * t, P2[1]! + (y1 - P2[1]!) * t]); }
    for (const [u, y] of path) { const a = u / R, out = V(k * Math.sin(a), 0, Math.cos(a)); g.push({ o: V(0, y, 0).addScaledVector(out, 0.5), d: out.clone().negate() }); }
    g.push({ at: V(k * 0.12, bottom + 0.03, PACK_BACK + dz - 0.012) });
    const l = lay(torso, meshes, g, 0.008, sleeves);
    return band(l.pts, l.nrm, 0.05, 0.01);
  });
  return { dz, straps };
}

/** `arm`: the upper arm swings out that far (rad); the forearm turns back the same so it hangs straight down. */
export type PurseFit = { pos: THREE.Vector3; strap: THREE.BufferGeometry; arm: number };
/** A worn purse (size S or B): where its top's middle goes (torso frame: flat against the right side under the arm),
 * its strap over the right shoulder, and how far out (rad) the right arm must hang to rest over it. */
export function fitPurse(torso: THREE.Object3D, arms: THREE.Object3D[], size: "S" | "B", sleeves: THREE.Object3D[] = []): PurseFit {
  const P = PURSE[size], meshes = surfaces(torso, arms);
  const side = lay(torso, meshes, [0, -0.5, -1].map((f) => ({ o: V(-0.5, P.top - P.h * 0.5 * -f, 0), d: V(1, 0, 0) })), 0);
  const xs = Math.min(...side.pts.map((p) => p.x));
  const pos = V(xs - P.d / 2 - 0.004, P.top, 0);
  // (The strap runs over the top of the shoulder on whatever is there, and from where it leaves it, in one straight
  // line to each end of the bag's top, front and back.)
  // (It lands on the top of the shoulder; from there to each end of the bag it is one straight line — a diagonal
  // seen from the front or back.)
  const zf = P.w / 2 - 0.03, x = -0.11, lift = 0.008;
  const arc = lay(torso, meshes, shoulderArc(x), lift, sleeves);
  const mid = Math.floor(arc.pts.length / 2), pts: THREE.Vector3[] = [], nrm: THREE.Vector3[] = [];
  const leg = (sz: number) => {
    // (The straight run from the bag's end meets the shoulder's curve where it touches it: of the arc's points on this
    // side, the one the line from the bag leans furthest out to — seen from the side a tangent, so no kink…)
    const A = V(pos.x, P.top + 0.004, sz * zf);
    const idx = sz > 0 ? [...Array(arc.pts.length - mid).keys()].map((k) => mid + k) : [...Array(mid + 1).keys()].map((k) => mid - k);
    let j = 0, best = -Infinity;
    idx.forEach((i, k) => { const C = arc.pts[i]!, ang = Math.atan2(sz * (C.z - A.z), C.y - A.y); if (ang > best) { best = ang; j = k; } });
    // (…but never below the top of the shoulder, so the curve over it doesn't show a second, upright piece from the
    // front: the straight run goes right up onto the shoulder.)
    idx.forEach((i, k) => { if (k < j && arc.pts[i]!.y >= SHOULDER_TOP && (k === j - 1 || arc.pts[idx[k + 1]!]!.y < SHOULDER_TOP)) j = k; });
    const C = arc.pts[idx[j]!]!, run: THREE.Vector3[] = [];
    for (let i = 0; i < 10; i++) {
      const L = new THREE.Vector3().lerpVectors(A, C, i / 10);
      // (Where a puffed sleeve or the chest stands out past the line, the strap goes over it — pushed straight out
      // front or back, so from the front it stays one straight line.)
      const S = i > 0 ? surfaceAt(torso, [...meshes, ...sleeves] as THREE.Mesh[], V(L.x, L.y, sz * 0.5), V(0, 0, -sz)) : null;
      if (S && sz * (S.z - L.z) > -lift) L.z = S.z + sz * lift;
      run.push(L);
    }
    const up = idx.slice(0, j + 1).reverse();
    return { pts: [...run, ...up.map((i) => arc.pts[i]!)], nrm: [...run.map(() => arc.nrm[idx[j]!]!.clone()), ...up.map((i) => arc.nrm[i]!)] };
  };
  const back = leg(-1), front = leg(1);
  pts.push(...back.pts, ...front.pts.slice(0, -1).reverse()); nrm.push(...back.nrm, ...front.nrm.slice(0, -1).reverse());
  const l = { pts, nrm };
  return { pos, strap: band(l.pts, l.nrm, size === "S" ? 0.02 : 0.03, 0.006), arm: purseArm(-pos.x + P.d / 2, P.top, P.h) };
}
/** The arm's outward swing (rad) that keeps an arm (a soft bag gives a little: r 0.045) hanging from the shoulder (x 0.18,
 * y 0.55) clear of a bag's outer face at x `outer` from its top `top` down `h`. */
export function purseArm(outer: number, top: number, h: number) {
  const r = 0.045, L = 0.58;
  for (let a = 0; a < 1.2; a += 0.01) {
    const dx = Math.sin(a), dy = -Math.cos(a);
    // (Each outer corner of the bag must be on the body's side of the arm's line, a sleeve's radius away, wherever
    // the arm reaches past it.)
    const clear = [top, top - h].every((y) => {
      const cx = outer - 0.18, cy = y - 0.55, t = cx * dx + cy * dy;
      return t < 0 || t > L || cx * -Math.cos(a) + cy * -Math.sin(a) >= r;
    });
    if (clear) return a;
  }
  return 1.2;
}
