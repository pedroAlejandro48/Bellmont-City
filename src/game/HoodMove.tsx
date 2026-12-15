// Pulling a hoodie's hood up over the head and back down (E when nothing else wants it), on the player's own body:
// the same move as the catalog's — the hands up in front and over the shoulders to the hood behind the neck, then
// forward with it over the head, then down in front back to the sides; played backward to push it down. The arms
// blend from whatever Player has them doing into fixed poses and back, so it works standing or walking.
import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { BodyRig } from "./CharacterBody";
import { pieceByN, type Piece } from "./clothes";
import { HOOD_DOWN_ANGLE, HOOD_PIVOT, hoodUpModel } from "./clothes3d";
import type { GameState } from "./state";
import { serverNow } from "@/lib/serverTime";
import { hairOf, hoodFits } from "./hair";
/** The raised hood was made for a round 0.14 head: fitted to the real-sized one (a little roomier than the hair). */
const HOOD_FIT = [0.7, 0.82, 0.82] as const;

/**
 * Hair under the hood: the hair stays drawn while the hood comes up and is cut away exactly where the hood is over
 * it — each hair pixel is taken into the hood's own (moving, growing) frame and dropped if it's inside the hood's
 * round shell (a little past its cloth, so nothing pokes through) and not in the face opening. So the hood seems to
 * slide over the hair and cover it as it goes, at its own speed, and a fringe in the opening still shows. The body's
 * hair meshes get their own copies of their materials (the program is shared) with this test added.
 */
const HOOD_CLIP_FRAG = `
uniform mat4 uHoodInv;
uniform float uHoodOn;
varying vec3 vHoodW;
`;
const HOOD_CLIP_TEST = `
if ( uHoodOn > 0.5 ) {
  vec3 hp = ( uHoodInv * vec4( vHoodW, 1.0 ) ).xyz - vec3( 0.0, ${(0.25 - HOOD_PIVOT[1]).toFixed(4)}, ${(-0.012 - HOOD_PIVOT[2]).toFixed(4)} );
  float hr = length( hp );
  float ang = atan( hp.x, hp.z );
  float topY = 0.05 + 0.065 * sqrt( max( 0.0, 1.0 - ( ang / 1.0 ) * ( ang / 1.0 ) ) );
  bool face = abs( ang ) < 1.0 && hp.y < topY;
  // (Within the cap: from the top down to 0.66π, and on down the back where the piece round the neck carries on.)
  bool cap = hp.y > -0.084 || ( hp.z < 0.0 && hp.y > -0.2 );
  if ( hr < 0.215 && cap && !face ) discard;
}
`;
type Clip = { inv: { value: THREE.Matrix4 }; on: { value: number }; mats: Map<THREE.Material, THREE.Material>; own: Set<THREE.Material> };
const makeClip = (): Clip => ({ inv: { value: new THREE.Matrix4() }, on: { value: 0 }, mats: new Map(), own: new Set() });
function clipMat(c: Clip, src: THREE.Material) {
  let m = c.mats.get(src);
  if (m) return m;
  m = src.clone();
  const base = src.onBeforeCompile.bind(src), key = src.customProgramCacheKey.bind(src);
  m.onBeforeCompile = (sh, r) => {
    base(sh, r);
    sh.uniforms["uHoodInv"] = c.inv; sh.uniforms["uHoodOn"] = c.on;
    sh.vertexShader = "varying vec3 vHoodW;\n" + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vHoodW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;");
    sh.fragmentShader = HOOD_CLIP_FRAG + sh.fragmentShader.replace("void main() {", "void main() {\n" + HOOD_CLIP_TEST);
  };
  m.customProgramCacheKey = () => key() + "|hoodclip";
  c.mats.set(src, m); c.own.add(m);
  return m;
}
/** Gives the body's hair the clipped materials (again whenever the haircut is rebuilt) and points the test at the
 * hood as it is now (`on` false: nothing is cut). */
function clipHair(c: Clip, body: THREE.Object3D | null, pivot: THREE.Object3D | null, on: boolean) {
  body?.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || o.name !== "hair") return;
    const mat = m.material as THREE.Material;
    // (A hair mesh shares its material with its own sway copy from hairSway: copy whichever it has now.)
    if (!c.own.has(mat)) m.material = clipMat(c, mat);
  });
  c.on.value = on && pivot ? 1 : 0;
  if (on && pivot) { pivot.updateWorldMatrix(true, false); c.inv.value.copy(pivot.matrixWorld).invert(); }
}
function disposeClip(c: Clip) { for (const m of c.own) m.dispose(); c.mats.clear(); c.own.clear(); }

export const wearsHoodie = (worn: readonly number[]) => worn.some((n) => pieceByN(n)?.kind === "hoodie");
/** Whether E can pull the hood up (or down): a hoodie on, and hair short enough to go under it. */
export const canPullHood = (worn: readonly number[], hair: Parameters<typeof hoodFits>[0]) => wearsHoodie(worn) && hoodFits(hair);
const hoodieOf = (worn: readonly number[]) => worn.map((n) => pieceByN(n)).find((p): p is Piece => p?.kind === "hoodie");

const UPPER = 0.3, LOWER = 0.31, DOWN = new THREE.Vector3(0, -1, 0);
/** The arm's rotations putting the hand at `target` (shoulder-line frame), the elbow bent toward `pole`. */
function solve(armPos: THREE.Vector3, target: THREE.Vector3, pole: THREE.Vector3) {
  const v = target.clone().sub(armPos), d = Math.min(UPPER + LOWER - 0.002, Math.max(0.06, v.length())), dir = v.normalize();
  const A = Math.acos(Math.max(-1, Math.min(1, (UPPER * UPPER + d * d - LOWER * LOWER) / (2 * UPPER * d))));
  let n = new THREE.Vector3().crossVectors(dir, pole.clone().normalize());
  if (n.lengthSq() < 1e-6) n = new THREE.Vector3(1, 0, 0); else n.normalize();
  const u = dir.clone().applyAxisAngle(n, A), elbow = armPos.clone().addScaledVector(u, UPPER);
  const a = new THREE.Quaternion().setFromUnitVectors(DOWN, u);
  const f = new THREE.Quaternion().setFromUnitVectors(DOWN, target.clone().sub(elbow).normalize().applyQuaternion(a.clone().invert()));
  return { a, f };
}
type Pose = { a: THREE.Quaternion; f: THREE.Quaternion };
const T = [0.8, 0.9, 0.8], TOTAL = T[0]! + T[1]! + T[2]!, START = -3.3;
/** Where the raised hood is `t` seconds into pulling it up (TOTAL − t pushing it down): its angle and how far out. */
export function hoodShow(t: number): { a: number; k: number } {
  const st = t < T[0]! ? 0 : t < T[0]! + T[1]! ? 1 : 2, t0 = st === 0 ? 0 : st === 1 ? T[0]! : T[0]! + T[1]!, k = smoother((t - t0) / T[st]!);
  return st === 0 ? { a: START, k: 0 } : st === 1 ? { a: START * (1 - ease(k)), k } : { a: 0, k: 1 };
}
export const HOOD_TOTAL = TOTAL;
/** The hood as it's shared in a room (presence `hood`): "u"/"d" and the server time the pull started. */
export const hoodWire = (s: GameState) => (s.hoodMove ? `${s.hoodMove.up ? "u" : "d"}${s.hoodMove.at}` : s.hoodUp ? "u0" : "d0");

/** Another player's hood: up or down as their wire says, swinging over (their arms come with their pose). */
export function RemoteHood({ rig, worn, wire }: { rig: BodyRig; worn: () => readonly number[]; wire: () => string | undefined }) {
  const built = useRef<{ n: number; pivot: THREE.Group } | null>(null), clip = useRef(makeClip());
  const drop = () => { const b = built.current; if (b) { b.pivot.parent?.remove(b.pivot); b.pivot.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); } built.current = null; };
  useEffect(() => () => { drop(); disposeClip(clip.current); }, []);
  useFrame(() => {
    const sh = rig.armL.current?.parent, list = worn(), hoodie = hoodieOf(list);
    if (!sh || !hoodie) { if (built.current) drop(); clip.current.on.value = 0; return; }
    if (!built.current || built.current.n !== hoodie.n) { drop(); const { group } = hoodUpModel(hoodie), pivot = new THREE.Group(); pivot.position.set(...HOOD_PIVOT); pivot.add(group); sh.add(pivot); built.current = { n: hoodie.n, pivot }; }
    const w = wire() ?? "d0", up = w[0] === "u", at = Number(w.slice(1)) || 0;
    const el = at ? Math.min(TOTAL, Math.max(0, (serverNow() - at) / 1000)) : TOTAL, sh2 = hoodShow(up ? el : TOTAL - el);
    const p = built.current.pivot; p.rotation.x = sh2.a; p.visible = sh2.k > 0.001; { const f = 0.55 + 0.45 * Math.min(1, sh2.k * 1.8); p.scale.set(f * HOOD_FIT[0], f * HOOD_FIT[1], f * HOOD_FIT[2]); }
    // (Long or big hair can't go under a hood, so their hood stays down — the wire never says up for them.)
    rig.torso.current?.traverse((o) => { if (o.name === "hoodDown") o.visible = sh2.k < 0.3; });
    clipHair(clip.current, rig.torso.current, p, p.visible && hoodFits(hairOf(list)));
  }, 0.65);
  return null;
}

const smoother = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * x * (x * (6 * x - 15) + 10));
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function HoodMove({ state, rig }: { state: GameState; rig: BodyRig }) {
  const built = useRef<{ n: number; pivot: THREE.Group; poses: Pose[][]; rims: [THREE.Vector3, THREE.Vector3] } | null>(null), clip = useRef(makeClip());
  const drop = () => { const b = built.current; if (b) { b.pivot.parent?.remove(b.pivot); b.pivot.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); } built.current = null; };
  useEffect(() => () => { drop(); disposeClip(clip.current); }, []);
  useFrame(() => {
    const armL = rig.armL.current, armR = rig.armR.current, foreL = rig.foreL.current, foreR = rig.foreR.current, sh = armL?.parent;
    if (!armL || !armR || !foreL || !foreR || !sh) return;
    const hoodie = hoodieOf(state.life.wearing);
    if (!hoodie) { if (built.current) drop(); state.hoodUp = false; state.hoodMove = null; clip.current.on.value = 0; return; }
    // (Hair that can't go under a hood — a new long cut, say — puts it down.)
    const hair = state.hairPreview ?? state.life.hair;
    if (!hoodFits(hair)) { state.hoodUp = false; state.hoodMove = null; }
    if (!built.current || built.current.n !== hoodie.n) {
      drop();
      const { group, rims } = hoodUpModel(hoodie), pivot = new THREE.Group(); pivot.position.set(...HOOD_PIVOT); pivot.add(group); sh.add(pivot);
      const rimAt = (i: 0 | 1, a: number) => rims[i].clone().applyAxisAngle(new THREE.Vector3(1, 0, 0), a).add(pivot.position);
      const poses = ([armL, armR] as const).map((arm, i) => {
        const s = i === 0 ? 1 : -1, back = rimAt(i as 0 | 1, 0), p = arm.position;
        return [
          null as unknown as Pose,
          solve(p, new THREE.Vector3(s * 0.24, 0.2, 0.0), new THREE.Vector3(s * 0.2, 0.2, 1)),
          solve(p, new THREE.Vector3(s * 0.085, 0.13, -0.075), new THREE.Vector3(s * 0.2, 0.2, 1)),
          solve(p, new THREE.Vector3(s * 0.23, 0.24, -0.04), new THREE.Vector3(s * 0.2, 0.0, 1)),
          solve(p, new THREE.Vector3(s * Math.min(0.13, Math.abs(back.x)), back.y, Math.max(0.02, back.z)), new THREE.Vector3(s * 0.2, -0.4, 1)),
        ];
      });
      built.current = { n: hoodie.n, pivot, poses, rims };
    }
    const b = built.current;
    // The hood lying on the back (part of the outfit) shows while the raised one is down.
    const show = (a: number, k: number) => {
      b.pivot.rotation.x = a; b.pivot.visible = k > 0.001; { const f = 0.55 + 0.45 * Math.min(1, k * 1.8); b.pivot.scale.set(f * HOOD_FIT[0], f * HOOD_FIT[1], f * HOOD_FIT[2]); }
      rig.torso.current?.traverse((o) => { if (o.name === "hoodDown") o.visible = k < 0.3; });
      clipHair(clip.current, rig.torso.current, b.pivot, b.pivot.visible);
    };
    const mv = state.hoodMove;
    if (!mv) { show(state.hoodUp ? 0 : HOOD_DOWN_ANGLE, state.hoodUp ? 1 : 0); return; }
    const raw = Math.min(TOTAL, state.simulationTime - mv.t0), t = mv.up ? raw : TOTAL - raw;
    // Each stage is a smooth curve through its middle pose; pose 0 is wherever Player has the arm this frame.
    const now0 = [{ a: armL.quaternion.clone(), f: foreL.quaternion.clone() }, { a: armR.quaternion.clone(), f: foreR.quaternion.clone() }];
    const curve = (A: Pose, M: Pose, B: Pose, k: number, arm: THREE.Object3D, fore: THREE.Object3D) => {
      arm.quaternion.copy(A.a.clone().slerp(M.a, k).slerp(M.a.clone().slerp(B.a, k), k));
      fore.quaternion.copy(A.f.clone().slerp(M.f, k).slerp(M.f.clone().slerp(B.f, k), k));
    };
    const st = t < T[0]! ? 0 : t < T[0]! + T[1]! ? 1 : 2, t0 = st === 0 ? 0 : st === 1 ? T[0]! : T[0]! + T[1]!, k = smoother((t - t0) / T[st]!);
    ([[armL, foreL], [armR, foreR]] as const).forEach(([arm, fore], i) => {
      const P = b.poses[i]!, rest = now0[i]!;
      if (st === 0) curve(rest, P[1]!, P[2]!, k, arm, fore);
      else if (st === 1) curve(P[2]!, P[3]!, P[4]!, k, arm, fore);
      else curve(P[4]!, { a: P[4]!.a.clone().slerp(rest.a, 0.5), f: rest.f }, rest, k, arm, fore);
    });
    if (st === 0) show(START, 0); else if (st === 1) show(START * (1 - ease(k)), k); else show(0, 1);
    if (raw >= TOTAL) { state.hoodUp = mv.up; state.hoodMove = null; }
  }, 0.65);
  return null;
}
