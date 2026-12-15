/**
 * The characters' bodies from Blender (blender/body.py → public/models/body.glb): for each gender one skinned mesh
 * (trunk, neck, arms, legs) and rigid parts — the head with its face, both hands, both feet.
 *
 * The skinned mesh runs on the game's own rig (CharacterBody's groups — or the ragdoll's parts): those groups are
 * its bones, so nothing about posing changes. Joints bend like a body's thanks to helper bones made here, as in
 * a production rig: at each hip, knee, shoulder and elbow a helper sits halfway between the two limbs' turns
 * (the skin round the joint follows it, so a bent knee or a raised arm keeps its volume instead of pinching), and a
 * biceps helper swells as the elbow bends.
 */
import * as THREE from "three";
import { modelScene } from "./models";
import { SHOULDER, SHOULDER_F, HIPS } from "./bodyShape";

export type Gender = "m" | "f";
/** The frames the body hangs on — the rig's groups, or offset frames on the ragdoll's parts — at their rest places
 * (see REST). */
export type BodyFrames = {
  root: THREE.Object3D;
  hips: THREE.Object3D; torso: THREE.Object3D; head: THREE.Object3D;
  thighL: THREE.Object3D; shinL: THREE.Object3D; ankleL: THREE.Object3D;
  thighR: THREE.Object3D; shinR: THREE.Object3D; ankleR: THREE.Object3D;
  armL: THREE.Object3D; foreL: THREE.Object3D; armR: THREE.Object3D; foreR: THREE.Object3D;
};

const HIP_X: Record<Gender, number> = { m: HIPS.m.x, f: HIPS.f.x };
const INWARD: Record<Gender, number> = { m: HIPS.m.inward, f: HIPS.f.inward };
const ARM_X: Record<Gender, number> = { m: SHOULDER.arm, f: SHOULDER_F.arm };

const m4 = (x = 0, y = 0, z = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rz)), new THREE.Vector3(1, 1, 1));
/** Each frame's rest place in the body root's space (CharacterBody's layout with every joint unturned). */
export function restOf(g: Gender): Record<string, THREE.Matrix4> {
  const r: Record<string, THREE.Matrix4> = { hips: m4(0, 0.95), torso: m4(0, 0.95), head: m4(0, 1.75) };
  for (const [s, k] of [[1, "L"], [-1, "R"]] as const) {
    const thigh = m4(s * HIP_X[g], 0.95, 0, -s * INWARD[g]);
    const shin = thigh.clone().multiply(m4(0, -0.46)), ankle = shin.clone().multiply(m4(0, -0.46));
    const arm = m4(s * ARM_X[g], 1.5), fore = arm.clone().multiply(m4(0, -0.3));
    Object.assign(r, { ["thigh" + k]: thigh, ["shin" + k]: shin, ["ankle" + k]: ankle, ["arm" + k]: arm, ["fore" + k]: fore });
  }
  return r;
}

/** A helper joint: halfway between its parent frame's turn and its child's, at the joint (in the parent frame). */
type Helper = { name: string; parent: keyof BodyFrames; child: keyof BodyFrames; at: THREE.Vector3; obj: THREE.Object3D; biceps?: boolean | undefined };
const HELPERS: [string, keyof BodyFrames, keyof BodyFrames, boolean?][] = [
  ["hipHL", "hips", "thighL"], ["hipHR", "hips", "thighR"], ["kneeHL", "thighL", "shinL"], ["kneeHR", "thighR", "shinR"],
  ["shoulderHL", "torso", "armL"], ["shoulderHR", "torso", "armR"], ["elbowHL", "armL", "foreL"], ["elbowHR", "armR", "foreR"],
  ["bicepsL", "armL", "foreL", true], ["bicepsR", "armR", "foreR", true],
];

export type Source = { geometry: THREE.BufferGeometry; joints: string[] };
const skinCache = new Map<Gender, Source>();
const rigidCache = new Map<string, THREE.BufferGeometry>();

function floats(src: THREE.BufferGeometry, m: THREE.Matrix4, skin: boolean) {
  const g = new THREE.BufferGeometry();
  const pos = src.getAttribute("position"), nor = src.getAttribute("normal");
  const p = new Float32Array(pos.count * 3), n = new Float32Array(pos.count * 3), v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m); p.set([v.x, v.y, v.z], i * 3);
    if (nor) { v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize(); n.set([v.x, v.y, v.z], i * 3); }
  }
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  if (nor) g.setAttribute("normal", new THREE.BufferAttribute(n, 3)); else g.computeVertexNormals();
  if (skin) {
    const si = src.getAttribute("skinIndex"), sw = src.getAttribute("skinWeight");
    const ia = new Uint16Array(si.count * 4), wa = new Float32Array(sw.count * 4);
    for (let i = 0; i < si.count; i++) for (let k = 0; k < 4; k++) { ia[i * 4 + k] = si.getComponent(i, k); wa[i * 4 + k] = sw.getComponent(i, k); }
    g.setAttribute("skinIndex", new THREE.BufferAttribute(ia, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(wa, 4));
  }
  if (src.index) g.setIndex(Array.from(src.index.array));
  g.userData["shared"] = true;
  return g;
}

export function skinSource(g: Gender): Source | null {
  const have = skinCache.get(g);
  if (have) return have;
  const scene = modelScene("body");
  if (!scene) return null;
  scene.updateMatrixWorld(true);
  let mesh: THREE.SkinnedMesh | null = null;
  scene.traverse((o) => { if (!mesh && (o as THREE.SkinnedMesh).isSkinnedMesh && o.name.startsWith(`body_${g}`)) mesh = o as THREE.SkinnedMesh; });
  if (!mesh) return null;
  const sm = mesh as THREE.SkinnedMesh;
  // (Compressed skinned meshes keep their positions' scale and offset in the inverse bind matrices: any joint's
  // rest place times its inverse bind matrix gives the vertices' true rest places.)
  const m = sm.skeleton.bones[0]!.matrixWorld.clone().multiply(sm.skeleton.boneInverses[0]!);
  // (Both bodies' joints share names, which the loader makes unique with "_1"…)
  const src = { geometry: floats(sm.geometry, m, true), joints: sm.skeleton.bones.map((b) => b.name.replace(/_\d+$/, "")) };
  skinCache.set(g, src);
  return src;
}

/** A rigid part's geometry in its own frame (head, handL/R, footL/R). */
export function bodyPart(name: string, g: Gender): THREE.BufferGeometry | null {
  const key = `${name}_${g}`, have = rigidCache.get(key);
  if (have) return have;
  const scene = modelScene("body");
  if (!scene) return null;
  scene.updateMatrixWorld(true);
  let mesh: THREE.Mesh | null = null;
  scene.traverse((o) => { if (!mesh && (o as THREE.Mesh).isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh && o.name.startsWith(key)) mesh = o as THREE.Mesh; });
  if (!mesh) return null;
  const geo = floats((mesh as THREE.Mesh).geometry, (mesh as THREE.Mesh).matrixWorld, false);
  geo.computeBoundingSphere();
  rigidCache.set(key, geo);
  return geo;
}

export const bodyReady = () => !!modelScene("body");

const qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), ID = new THREE.Quaternion();
/** obj's turn relative to `stop` (the product of the local turns between them). */
function turnUnder(obj: THREE.Object3D, stop: THREE.Object3D, out: THREE.Quaternion) {
  out.identity();
  for (let o: THREE.Object3D | null = obj; o && o !== stop; o = o.parent) out.premultiply(o.quaternion);
  return out;
}

/** A body on a rig: the skinned mesh (added under `frames.root`) and the rigid parts (under their frames). Call
 * update() each frame after the rig is posed. */
export class BodyMesh {
  readonly mesh: THREE.SkinnedMesh;
  readonly parts: THREE.Mesh[] = [];
  private helpers: Helper[] = [];
  private rest: Record<string, THREE.Matrix4>;
  constructor(readonly gender: Gender, readonly frames: BodyFrames, material: THREE.Material, src: Source, holder: THREE.Object3D = frames.root) {
    this.rest = restOf(gender);
    const rest = this.rest;
    const bones: THREE.Object3D[] = [], inverses: THREE.Matrix4[] = [];
    for (const [name, parent, child, biceps] of HELPERS) {
      const P = rest[parent]!, C = rest[child]!;
      const at = biceps ? new THREE.Vector3(0, -0.15, 0.03) : new THREE.Vector3().setFromMatrixPosition(P.clone().invert().multiply(C));
      const obj = new THREE.Object3D(); obj.name = name; obj.position.copy(at);
      frames[parent].add(obj);
      this.helpers.push({ name, parent, child, at, obj, biceps });
      const relRest = new THREE.Quaternion().setFromRotationMatrix(P.clone().invert().multiply(C));
      rest[name] = P.clone().multiply(new THREE.Matrix4().compose(at, biceps ? ID.clone() : ID.clone().slerp(relRest, 0.5), new THREE.Vector3(1, 1, 1)));
    }
    for (const j of src.joints) {
      const h = this.helpers.find((x) => x.name === j);
      bones.push(h ? h.obj : (frames as Record<string, THREE.Object3D>)[j] ?? frames.root);
      inverses.push((rest[j] ?? new THREE.Matrix4()).clone().invert());
    }
    const mesh = new THREE.SkinnedMesh(src.geometry, material);
    mesh.name = "body"; mesh.userData["body"] = true;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.bind(new THREE.Skeleton(bones as THREE.Bone[], inverses), new THREE.Matrix4());
    // (Bounds big enough for any pose, so the body is never culled while on screen.)
    mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35);
    mesh.frustumCulled = true;
    this.mesh = mesh;
    holder.add(mesh);
    const rigid = (name: string, parent: THREE.Object3D, frameName?: string) => {
      const geo = bodyPart(name, gender);
      if (!geo) return;
      const m = new THREE.Mesh(geo, material); m.name = frameName ?? "bodyPart"; m.userData["body"] = true; m.castShadow = true; m.receiveShadow = true;
      parent.add(m); this.parts.push(m);
    };
    rigid("head", frames.head);
    rigid("handL", frames.foreL); rigid("handR", frames.foreR);
    rigid("footL", frames.ankleL, "foot"); rigid("footR", frames.ankleR, "foot");
  }
  private bare: THREE.BufferGeometry | null = null;
  /** In closed shoes or socks the body's own feet are left out (the shoes are drawn foot-shaped themselves, and the
   * real foot, a different shape, would poke through them). */
  setShod(shod: boolean) {
    this.bare ??= this.mesh.geometry;
    const g = shod ? shodGeometry(this.gender, this.bare) : this.bare;
    if (this.mesh.geometry !== g) this.mesh.geometry = g;
  }
  /** The helpers follow the rig (after it's posed, before drawing). */
  update() {
    const f = this.frames as Record<string, THREE.Object3D>;
    for (const h of this.helpers) {
      const P = f[h.parent]!, C = f[h.child]!;
      turnUnder(P, this.frames.root, qA).invert();
      turnUnder(C, this.frames.root, qB);
      qA.multiply(qB); // the child's turn in the parent's frame
      if (h.biceps) {
        // The elbow's bend (how far the forearm has turned from straight) swells the biceps.
        const bend = 2 * Math.acos(Math.min(1, Math.abs(qA.w)));
        const k = THREE.MathUtils.smoothstep(bend, 0.25, 2.2);
        h.obj.scale.setScalar(1 + 0.2 * k);
        h.obj.position.set(h.at.x, h.at.y, h.at.z + 0.008 * k);
      } else {
        // (Relative to the child's rest turn in the parent — the women's legs are turned in a little at rest.)
        h.obj.quaternion.copy(ID).slerp(qA, 0.5);
      }
    }
  }
  dispose() {
    for (const h of this.helpers) h.obj.removeFromParent();
    this.mesh.removeFromParent(); this.mesh.skeleton.dispose();
    for (const p of this.parts) p.removeFromParent();
  }
}

const shodCache = new Map<Gender, THREE.BufferGeometry>(), FOOT_TOP = 0.075;
/** The body without its feet: every triangle wholly on an ankle below the FOOT_TOP dropped (inside any shoe) (the same vertices,
 * so it skins exactly the same). */
function shodGeometry(g: Gender, bare: THREE.BufferGeometry) {
  const have = shodCache.get(g);
  if (have) return have;
  const src = skinSource(g)!, P = bare.getAttribute("position"), SI = bare.getAttribute("skinIndex"), SW = bare.getAttribute("skinWeight");
  const ankles = ["ankleL", "ankleR"].map((n) => src.joints.indexOf(n));
  const foot = (i: number) => {
    let best = -1, bw = -1; for (let k = 0; k < 4; k++) { const w = SW.getComponent(i, k); if (w > bw) { bw = w; best = SI.getComponent(i, k); } }
    return ankles.includes(best) && P.getY(i) < FOOT_TOP;
  };
  const ix = bare.index!.array as ArrayLike<number>, keep: number[] = [];
  for (let t = 0; t < ix.length; t += 3) if (!(foot(ix[t]!) && foot(ix[t + 1]!) && foot(ix[t + 2]!))) keep.push(ix[t]!, ix[t + 1]!, ix[t + 2]!);
  const out = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(bare.attributes)) out.setAttribute(k, a);
  out.setIndex(keep); out.boundingSphere = bare.boundingSphere?.clone() ?? null;
  shodCache.set(g, out);
  return out;
}

/** The body on a rig (or on the ragdoll's parts: `holder` is the part the skinned mesh hangs under, so it shows
 * and hides with them). */
export function makeBody(gender: Gender, frames: BodyFrames, material: THREE.Material, holder?: THREE.Object3D): BodyMesh | null {
  const src = skinSource(gender);
  return src ? new BodyMesh(gender, frames, material, src, holder) : null;
}
