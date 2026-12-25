// The clothes as 3D, worn on a character (see clothes.ts for the pieces). Every garment is made of slightly bigger
// copies of the body's own shapes on the same bones — a sleeve is a capsule round the arm's capsule, a trouser leg
// one round the thigh's — so whatever angle a joint bends to (walking, sitting, a ragdoll's tumble), the pieces
// overlap at it the same way the body's do and never open a gap. Skirts, dresses and long coats are one flared tube
// from the waist that reshapes every frame to stay outside both legs.
//
// Two places to dress: the character rig (each limb's group starts at its top joint and runs down −y; the torso's
// starts at the hips and runs up) and the ragdoll (each part's group sits at the part's middle). `SEG` gives every
// segment's length, so the same garment goes on either.
import * as THREE from "three";
import { onForget, pictureOnce } from "./gpuOnly";
import { SHOULDER, TORSO_SHAPE } from "./bodyShape";
import { ARM_SEG, sleeveEndOf, LEG_MAP, LEG_SEG, SLEEVE_MAP, TIE_BAND, TORSO_MAP, neckStripY, outerHemOf, outerGap, paintOutfit, paintSkirt, shade as shadeHex } from "./clothPaint";
import { GLASSES_ON, glassesByN, glassesModel } from "./glasses";
import { HAIR_BASE, hairOf } from "./hair";
import { harnessModel, helmetModel, helmetOf } from "./helmet";
import { buildHair } from "./hair3d";
import { uniformOf } from "./uniformDress";
import { pieceByN, wornBySlot, type Pattern, type Piece } from "./clothes";

/** The rig's segments: limbs (length, the body's own radius), the torso, the head, the hips. */
const SEG = { arm: 0.3, fore: 0.28, thigh: 0.46, shin: 0.46 };
const R = { torso: 0.16, arm: 0.06, fore: 0.055, thigh: 0.075, shin: 0.075 };
export type SegKey = "torso" | "hips" | "head" | "armL" | "foreL" | "armR" | "foreR" | "thighL" | "shinL" | "thighR" | "shinR";

// ---------- materials ----------
const texCache = new Map<string, THREE.CanvasTexture>();
/** A repeating tile of the pattern over the colour (drawn once per pattern and colours). */
function patternTexture(p: Pattern, c: string, c2: string) {
  const key = `${p}|${c}|${c2}`;
  let t = texCache.get(key);
  if (t) return t;
  const S = 64, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const g = cv.getContext("2d")!, dark = shade(c, -0.18), light = shade(c, 0.18);
  g.fillStyle = c; g.fillRect(0, 0, S, S);
  const line = (x0: number, y0: number, x1: number, y1: number, col: string, w: number) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  switch (p) {
    case "stripes": g.fillStyle = c2; for (let y = 0; y < S; y += 16) g.fillRect(0, y + 8, S, 8); break;
    case "pinstripe": for (let x = 4; x < S; x += 10) line(x, 0, x, S, c2, 1.2); break;
    case "check": g.fillStyle = c2; g.globalAlpha = 0.45; for (let i = 0; i < S; i += 16) { g.fillRect(i, 0, 8, S); g.fillRect(0, i, S, 8); } g.globalAlpha = 1; break;
    case "plaid": g.fillStyle = c2; g.globalAlpha = 0.55; for (let i = 0; i < S; i += 32) { g.fillRect(i + 8, 0, 10, S); g.fillRect(0, i + 8, S, 10); } g.globalAlpha = 1; for (let i = 0; i < S; i += 32) { line(i + 26, 0, i + 26, S, light, 1.5); line(0, i + 26, S, i + 26, light, 1.5); } break;
    case "denim": for (let i = -S; i < S * 2; i += 4) line(i, S, i + S, 0, c2, 1.2); for (let i = 0; i < 90; i++) { g.fillStyle = Math.random() < 0.5 ? light : dark; g.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5); } break;
    case "knit": case "cable": for (let y = 0; y < S; y += 8) for (let x = 0; x < S; x += 8) { line(x, y, x + 4, y + 6, dark, 1.4); line(x + 8, y, x + 4, y + 6, dark, 1.4); } if (p === "cable") for (let x = 8; x < S; x += 24) for (let y = 0; y < S; y += 12) { line(x, y, x + 8, y + 12, light, 2.5); line(x + 8, y, x, y + 12, dark, 2.5); } break;
    case "rib": case "corduroy": for (let x = 0; x < S; x += p === "rib" ? 5 : 4) line(x, 0, x, S, dark, p === "rib" ? 1.6 : 2); break;
    case "floral": for (let k = 0; k < 6; k++) { const x = (k * 23) % S + 6, y = (k * 37) % S + 6; g.fillStyle = c2; for (let a = 0; a < 5; a++) { g.beginPath(); g.arc(x + Math.cos(a * 1.257) * 4, y + Math.sin(a * 1.257) * 4, 3.2, 0, 7); g.fill(); } g.fillStyle = "#f2c94c"; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); } break;
    case "dots": g.fillStyle = c2; for (let y = 4; y < S; y += 16) for (let x = (y / 16) % 2 ? 12 : 4; x < S; x += 16) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); } break;
    case "camo": for (let k = 0; k < 9; k++) { g.fillStyle = k % 2 ? c2 : dark; g.beginPath(); g.ellipse((k * 29) % S, (k * 41) % S, 10, 6, k, 0, 7); g.fill(); } break;
    case "heather": case "linen": case "suede": for (let i = 0; i < 260; i++) { g.fillStyle = [c2, dark, light][i % 3]!; g.globalAlpha = p === "suede" ? 0.25 : 0.5; g.fillRect(Math.random() * S, Math.random() * S, p === "linen" ? 3 : 1.5, 1.2); } g.globalAlpha = 1; if (p === "linen") for (let i = 0; i < S; i += 4) line(0, i, S, i, dark, 0.4); break;
    case "quilted": for (let y = 0; y < S; y += 16) { const gr = g.createLinearGradient(0, y, 0, y + 16); gr.addColorStop(0, light); gr.addColorStop(0.5, c); gr.addColorStop(1, dark); g.fillStyle = gr; g.fillRect(0, y, S, 16); } break;
    case "sequin": for (let y = 0; y < S; y += 6) for (let x = (y / 6) % 2 ? 3 : 0; x < S; x += 6) { g.fillStyle = Math.random() < 0.35 ? light : c2; g.beginPath(); g.arc(x, y, 2.6, 0, 7); g.fill(); } break;
    case "colorblock": g.fillStyle = c2; g.fillRect(0, S * 0.62, S, S * 0.38); break;
    default: break;
  }
  t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}
const shade = (hex: string, k: number) => { const c = new THREE.Color(hex); return `#${(k < 0 ? c.multiplyScalar(1 + k) : c.lerp(new THREE.Color("#ffffff"), k)).getHexString()}`; };
const matCache = new Map<string, THREE.MeshStandardMaterial>();
/** A piece's cloth: its pattern tiled `rep` times round and along; leather and satin shine, the rest are matte. */
function clothMat(p: Piece, rep: [number, number] = [2, 2], plain?: string) {
  const key = `${p.n}|${rep}|${plain ?? ""}`;
  let m = matCache.get(key);
  if (m) return m;
  const shiny = p.pattern === "leather" ? 0.32 : p.pattern === "satin" ? 0.25 : p.pattern === "sequin" ? 0.3 : 0.86;
  if (plain) m = new THREE.MeshStandardMaterial({ color: plain, roughness: shiny, side: THREE.DoubleSide });
  else {
    const map = patternTexture(p.pattern, p.color, p.color2 ?? shade(p.color, -0.25)).clone();
    map.needsUpdate = true; map.repeat.set(rep[0], rep[1]);
    m = new THREE.MeshStandardMaterial({ map, roughness: shiny, metalness: p.pattern === "sequin" ? 0.4 : 0, side: THREE.DoubleSide });
  }
  matCache.set(key, m);
  return m;
}
const solid = (c: string, rough = 0.6, metal = 0) => { const k = `s|${c}|${rough}|${metal}`; let m = matCache.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }); matCache.set(k, m); } return m; };

// ---------- shapes ----------
const geo = new Map<string, THREE.BufferGeometry>();
const G = <T extends THREE.BufferGeometry>(k: string, f: () => T): T => { let g = geo.get(k); if (!g) { g = f(); g.userData["shared"] = true; geo.set(k, g); } return g as T; };
const capsule = (r: number, len: number) => G(`cap${r}|${len}`, () => new THREE.CapsuleGeometry(r, Math.max(0.005, len), 6, 14));
const tube = (rt: number, rb: number, h: number, theta = Math.PI * 2, start = 0) => G(`tube${rt}|${rb}|${h}|${theta}|${start}`, () => new THREE.CylinderGeometry(rt, rb, h, 20, 1, true, start, theta));
const ring = (r: number, t: number, arc = Math.PI * 2) => G(`ring${r}|${t}|${arc}`, () => new THREE.TorusGeometry(r, t, 6, 24, arc));
const box = (w: number, h: number, d: number) => G(`box${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d));
const sphere = (r: number, top = false) => G(`sph${r}|${top}`, () => new THREE.SphereGeometry(r, 18, 12, 0, Math.PI * 2, 0, top ? Math.PI / 2 : Math.PI));

function mesh(g: THREE.BufferGeometry, m: THREE.Material, pos: [number, number, number] = [0, 0, 0], rot: [number, number, number] = [0, 0, 0], scale?: [number, number, number]) {
  const o = new THREE.Mesh(g, m); o.position.set(...pos); o.rotation.set(...rot); if (scale) o.scale.set(...scale); o.castShadow = true; o.receiveShadow = true; return o;
}
/** A limb's cover: a capsule round the bone from `from` to `to` down it (rig frame: the top joint at 0, −y down). */
function limb(r: number, from: number, to: number, m: THREE.Material) {
  const len = to - from;
  return mesh(capsule(r, Math.max(0.005, len - r * 0.4)), m, [0, -(from + to) / 2, 0]);
}
/** A sleeve or a trouser leg that ends partway down (an open tube with the hem's edge showing). */
function cuff(rTop: number, rEnd: number, from: number, to: number, m: THREE.Material) {
  return mesh(tube(rTop, rEnd, to - from), m, [0, -(from + to) / 2, 0]);
}

/** A garment's pieces per segment, in the rig's frames. Plus the deformed skirt (hips frame), if any. */
export type Dressed = { parts: Partial<Record<SegKey, THREE.Object3D[]>>; skirts: Skirt[]; dispose: () => void };
export type Skirt = { mesh: THREE.Mesh; base: Float32Array; rings: number; segs: number; top: number; len: number; tube?: Float32Array; coat?: boolean };

// ---------- the drawn layer's meshes and their UVs ----------
/** Bakes `m` into a copy of `g` and gives every vertex its place on a drawing (non-indexed, so a triangle crossing
 * the back's seam is mended: its u values are kept on one side, the texture repeating round). */
function mapped(g: THREE.BufferGeometry, uvAt: (x: number, y: number, z: number) => [number, number], m?: THREE.Matrix4) {
  const out = (g.index ? g.toNonIndexed() : g.clone());
  if (m) out.applyMatrix4(m);
  const pos = out.attributes["position"] as THREE.BufferAttribute, uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) { const [u, v] = uvAt(pos.getX(i), pos.getY(i), pos.getZ(i)); uv[i * 2] = u; uv[i * 2 + 1] = v; }
  for (let t = 0; t < pos.count; t += 3) {
    const us = [uv[t * 2]!, uv[t * 2 + 2]!, uv[t * 2 + 4]!];
    if (Math.max(...us) - Math.min(...us) > 0.5) for (let k = 0; k < 3; k++) if (us[k]! < 0.5) uv[(t + k) * 2] = us[k]! + 1;
  }
  out.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  out.computeVertexNormals();
  return out;
}
/** An outer piece worn open at the front. */
const isOpenFront = (p: Piece) => outerGap(p) > 0 || p.kind === "cardigan";
/** The geometry without the triangles whose middle falls on a see-through part of the drawing. */
function dropSeeThrough(g: THREE.BufferGeometry, img: ImageData) {
  const W = img.width, H = img.height, px = img.data;
  const uv = g.attributes["uv"] as THREE.BufferAttribute, keep: number[] = [];
  // (A triangle stays only if every corner, its middle and the cloth a little round them are all painted: a
  // triangle reaching into an opening would stand out inside it as a jagged scrap.)
  const opaque = (u: number, v: number) => {
    u = ((u % 1) + 1) % 1;
    const x = Math.min(W - 1, Math.max(0, Math.floor(u * W))), y = Math.min(H - 1, Math.max(0, Math.floor((1 - v) * H)));
    return px[(y * W + x) * 4 + 3]! >= 128;
  };
  const M = 10 / 1024, MV = 10 / 1024;
  for (let t = 0; t < uv.count; t += 3) {
    const us = [uv.getX(t), uv.getX(t + 1), uv.getX(t + 2)], vs = [uv.getY(t), uv.getY(t + 1), uv.getY(t + 2)];
    const pts: [number, number][] = [[(us[0]! + us[1]! + us[2]!) / 3, (vs[0]! + vs[1]! + vs[2]!) / 3]];
    for (let k = 0; k < 3; k++) pts.push([us[k]!, vs[k]!]);
    let ok = true;
    for (const [u, v] of pts) { if (!opaque(u, v) || !opaque(u + M, v) || !opaque(u - M, v) || !opaque(u, v + MV) || !opaque(u, v - MV)) { ok = false; break; } }
    if (ok) keep.push(t);
  }
  const pos = g.attributes["position"] as THREE.BufferAttribute, P: number[] = [], U: number[] = [];
  for (const t of keep) for (let k = 0; k < 3; k++) { P.push(pos.getX(t + k), pos.getY(t + k), pos.getZ(t + k)); U.push(uv.getX(t + k), uv.getY(t + k)); }
  const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); out.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); out.computeVertexNormals();
  g.dispose(); return out;
}
/** The same geometry without the triangles whose middle `drop` picks. */
function dropTris(g: THREE.BufferGeometry, drop: (x: number, y: number, z: number) => boolean) {
  const pos = g.attributes["position"] as THREE.BufferAttribute, uv = g.attributes["uv"] as THREE.BufferAttribute, P: number[] = [], U: number[] = [];
  for (let t = 0; t < pos.count; t += 3) {
    const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3, cy = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3, cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
    if (drop(cx, cy, cz)) continue;
    for (let k = 0; k < 3; k++) { P.push(pos.getX(t + k), pos.getY(t + k), pos.getZ(t + k)); U.push(uv.getX(t + k), uv.getY(t + k)); }
  }
  const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); out.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); out.computeVertexNormals();
  g.dispose(); return out;
}
const around = (x: number, z: number) => 0.5 + Math.atan2(x, z) / (Math.PI * 2);
const clampV = (v: number) => Math.max(0.001, Math.min(0.999, v));
const torsoV = (y: number) => clampV((y - TORSO_MAP.y0) / (TORSO_MAP.y1 - TORSO_MAP.y0));
const torsoUV = (x: number, y: number, z: number): [number, number] => [around(x, z), torsoV(y)];
/** A limb's place: round it (mirrored on the right, so its outer side is the drawing's outer side) and down it. */
const limbUV = (map: { d0: number; d1: number }, dOff: number, right: boolean) => (x: number, y: number, z: number): [number, number] => {
  const u = around(x, z), d = dOff - y;
  return [right ? 1 - u : u, clampV(1 - (d - map.d0) / (map.d1 - map.d0))];
};
const mtx = (pos: [number, number, number], rot: [number, number, number] = [0, 0, 0], scale: [number, number, number] = [1, 1, 1]) =>
  new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale));

/** The trunk's layer: straight down the trunk, then turning in over the shoulders to the neck (the profile below). */
/** How much wider a loose top is at its hem: just enough to lie over the tops of the trousers' or shorts' legs (the
 * trunk is squeezed to 0.9 across: their outer edges reach ~0.165 m out, a plain shirt's hem 0.162). */
const HEM_FLARE = 0.01;
const tuckedIn = (p: { kind: string }) => p.kind === "dressShirt" || p.kind === "blouse";
function torsoShell(r: number, grow: number, y0: number, flare = 0) {
  const pts = shellProfile(r, y0, grow, flare).map(([x, y]) => new THREE.Vector2(x, y));
  return G(`shell${r}|${grow}|${y0}|${flare}`, () => mapped(new THREE.LatheGeometry(pts, 40), torsoUV));
}
/** The band round the neck (collars, turtlenecks, the hood's rim) on its own strip of the drawing. */
function neckTube(grow: number) {
  return G(`neck${grow}`, () => mapped(new THREE.CylinderGeometry(0.079 + grow * 0.3, 0.081 + grow * 0.3, 0.085, 32, 1, true), (x, y, z): [number, number] => [around(x, z), clampV((neckStripY(y) - TORSO_MAP.y0) / (TORSO_MAP.y1 - TORSO_MAP.y0))], mtx([0, 0.6225, 0])));
}
function layerMat(cv: HTMLCanvasElement, rough: number) {
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map: pictureOnce(t), roughness: rough, metalness: 0, alphaTest: 0.5, side: THREE.DoubleSide });
}
const asMesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; return o; };

/** `skin`: the body's own material — a smooth layer of it lies just under the clothes on the trunk, so whatever
 * shows through an opening (an open jacket, a V-neck) is an even chest, not the body's joints and creases. */
/**
 * The drawings and materials of one outfit, shared by everyone wearing exactly it (NPCs share a pool of looks):
 * painted once, kept while anyone wears it. `low` ones (NPCs) are drawn at half resolution.
 */
type PaintSet = { painted: ReturnType<typeof paintOutfit>; mats: Map<string, THREE.MeshStandardMaterial>; refs: number; /** Over the shoulders, without what falls on a see-through part of this drawing. */ caps?: THREE.BufferGeometry };
const paintSets = new Map<string, PaintSet>();
/** Outfits nobody wears right now, oldest first (dropped past IDLE_KEEP). */
const idleSets: string[] = [], IDLE_KEEP = 24;
onForget(() => { paintSets.clear(); idleSets.length = 0; });
/** NPC clothes are kept small (each NPC has their own outfit): this much of the full drawing's size. */
const NPC_RES = 0.375;
function halve(cv: HTMLCanvasElement) { const c = document.createElement("canvas"); c.width = Math.round(cv.width * NPC_RES); c.height = Math.round(cv.height * NPC_RES); c.getContext("2d")!.drawImage(cv, 0, 0, c.width, c.height); return c; }

export function buildOutfit(worn: readonly number[], skin?: THREE.Material, opts: { low?: boolean } = {}): Dressed {
  const by = wornBySlot(worn);
  const parts: Dressed["parts"] = {};
  const put = (k: SegKey, o: THREE.Object3D) => { (parts[k] ??= []).push(o); };
  // What follows the trunk's own shape (squeezed like the body's capsule, TORSO_SHAPE).
  const shaped: THREE.Object3D[] = [], putS = (o: THREE.Object3D) => { shaped.push(o); };
  const skirts: Skirt[] = [], owned: { dispose(): void }[] = [];
  const top = by.dress ?? by.top, outer = by.outer, bottom = by.dress ? null : by.bottom;
  const setKey = `${worn.filter((n) => n < HAIR_BASE).sort((a, b) => a - b).join(",")}|${opts.low ? "low" : "full"}`;
  let set = paintSets.get(setKey);
  if (!set) {
    const painted = paintOutfit({ top: by.top, outer, bottom: by.bottom, dress: by.dress, socks: by.socks, belt: by.belt, tie: by.tie });
    if (opts.low) { painted.torso = halve(painted.torso); if (painted.sleeve) painted.sleeve = halve(painted.sleeve); if (painted.leg) painted.leg = halve(painted.leg); if (painted.sock) painted.sock = halve(painted.sock); }
    set = { painted, mats: new Map(), refs: 0 }; paintSets.set(setKey, set);
  }
  set.refs++;
  { const i = idleSets.indexOf(setKey); if (i >= 0) idleSets.splice(i, 1); }
  const painted = set.painted, theSet = set;
  const sharedMat = (name: string, make: () => HTMLCanvasElement, rough: number) => {
    let m = theSet.mats.get(name);
    if (!m) { let cv = make(); if (opts.low && name.startsWith("skirt")) cv = halve(cv); m = layerMat(cv, rough); theSet.mats.set(name, m); }
    return m;
  };
  const grow = outer ? 0.018 : 0;

  // ---- the trunk (and the seat), the neck band, over the shoulders ----
  if (top || outer || bottom || by.tie || by.belt) {
    const mat = sharedMat("torso", () => painted.torso, painted.roughTop);
    const r = R.torso + 0.016 + grow;
    // (It goes only as far down as something worn reaches: trousers stop just above the crotch, where the legs
    // take over, so they part front and back like real trousers.)
    // (A tie alone: the layer reaches below its point, 0.1, so the tip is always there.)
    // (A dress's bodice, or a top over a skirt, reaches 6 cm under the skirt's top: when a leg pushes the skirt out,
    // what shows in the gap between them is the cloth, never the body.)
    const lows = [top ? (top.slot === "dress" ? -0.06 : -0.04) : 1, outer ? outerHemOf(outer) - 0.015 : 1, bottom && bottom.kind !== "skirt" ? -0.035 : 1, bottom?.kind === "skirt" ? -0.06 : 1, by.belt ? 0.04 : 1, by.tie ? 0.085 : 1];
    const y0 = Math.min(...lows);
    // (A top worn loose over trousers or shorts flares at its hem, over the tops of the legs: HEM_FLARE.)
    const loose = !!bottom && bottom.kind !== "skirt" && ((!!top && top.slot !== "dress" && !tuckedIn(top) && !top.shape.crop) || (!!outer && outerHemOf(outer) < 0.05));
    const flare = loose ? HEM_FLARE : 0;
    const shell = torsoShell(r, grow, y0, flare); putS(asMesh(shell, mat));
    // (The skin under it stops at a skirt's or dress's top — below that it's inside the skirt, and seen in the gap
    // between the two when a leg pushes the skirt out.)
    const skirted = !!by.dress || bottom?.kind === "skirt", skinY0 = skirted ? Math.max(y0, by.dress ? 0.035 : 0.045) : y0;
    if (skin && (top || outer)) { const under = torsoShell(r - 0.004, grow, skinY0, flare); putS(asMesh(under, skin)); }
    if (painted.neck) { const n = neckTube(grow); put("torso", asMesh(n, mat)); }
    // A tie off a dress shirt: its band round the neck, pressed on the neck itself (the neck is 0.07 round), in its
    // own cloth, running into the knot.
    if (by.tie && top?.kind !== "dressShirt") {
      const g = new THREE.CylinderGeometry(0.0712, 0.0712, TIE_BAND[1] - TIE_BAND[0], 32, 1, true), m = solid(by.tie.color, 0.6);
      owned.push(g); const band = asMesh(g, m); band.position.y = (TIE_BAND[0] + TIE_BAND[1]) / 2; put("torso", band);
    }
    // A skirt or a dress: a flat platform right under the trunk's layer, in its colour, closing the bottom of the
    // trunk so nothing shows up under it.
    const over = bottom?.kind === "skirt" ? bottom : top?.slot === "dress" ? top : null;
    if (over) {
      const g = new THREE.CircleGeometry(r + 0.002, 36), m = solid(over.color, 0.8);
      g.rotateX(Math.PI / 2); g.translate(0, y0 + 0.002, 0); owned.push(g);
      const plat = asMesh(g, m); plat.material = m; putS(plat);
    }
    // Trousers: their seat closed underneath at the crotch (between the legs, where the shell stops).
    if (bottom && bottom.kind !== "skirt") { const g = G(`seat${r}|${flare}|${y0}`, () => mapped(new THREE.CircleGeometry(r + 0.002 + flare, 36), torsoUV, mtx([0, y0 + 0.004, 0], [Math.PI / 2, 0, 0]))); putS(asMesh(g, mat)); }
    // With nothing worn over the waist, the waistband's top edge is closed in to the body, so you never see down
    // inside trousers or a skirt.
    if (bottom && !top && !outer) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(R.torso - 0.006, r + 0.004, 40, 1), solid(shadeHex(bottom.color, -0.12), 0.85));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.094; ring.castShadow = true; owned.push(ring.geometry); putS(ring);
    }
    const bareShoulders = !outer && !!top && (top.shape.sleeve ?? (top.slot === "dress" ? "none" : "short")) === "none";
    if ((top || outer) && !bareShoulders) {
      const sr = SHOULDER.r + 0.014 + grow * 0.5;
      // (Exactly the bits that would show through a see-through part of the drawing — a V-neck, a scoop, an open
      // front — are left out, so nothing of it shows inside the opening; everywhere else it covers the shoulders.)
      const g = theSet.caps ??= dropSeeThrough(mapped(new THREE.CapsuleGeometry(sr, SHOULDER.len, 12, 40, 12), torsoUV, mtx([0, 0.55, 0], [0, 0, Math.PI / 2], [1, 1, 0.9])),
        painted.torso.getContext("2d")!.getImageData(0, 0, painted.torso.width, painted.torso.height));
      put("torso", asMesh(g, mat));
    }
  }
  // ---- sleeves: a ball over the shoulder, down the upper arm, over the elbow to the wrist ----
  if (painted.sleeve) {
    const sleeveCv = painted.sleeve;
    const mat = sharedMat("sleeve", () => sleeveCv, painted.roughTop);
    for (const s of ["L", "R"] as const) {
      const right = s === "R", up = limbUV(SLEEVE_MAP, 0, right), fo = limbUV(SLEEVE_MAP, ARM_SEG, right);
      const ga = [
        G(`armBall${s}${grow}`, () => mapped(new THREE.SphereGeometry(R.arm + 0.022 + grow, 20, 14), up)),
        // (Its rounded ends centred on the shoulder and the elbow, so a bent elbow stays round instead of poking out.)
        G(`armTube${s}${grow}`, () => mapped(new THREE.CapsuleGeometry(R.arm + 0.014 + grow, ARM_SEG, 6, 18), up, mtx([0, -ARM_SEG / 2, 0]))),
      ], gf = [
        G(`foreBall${s}${grow}`, () => mapped(new THREE.SphereGeometry(R.fore + 0.016 + grow, 20, 14), fo)),
        G(`foreTube${s}${grow}`, () => mapped(new THREE.CylinderGeometry(R.fore + 0.016 + grow, R.fore + 0.014 + grow, SEG.fore - 0.07, 20, 4, true), fo, mtx([0, -(SEG.fore - 0.07) / 2, 0]))),
      ];
      for (const g of ga) put(`arm${s}`, asMesh(g, mat));
      for (const g of gf) put(`fore${s}`, asMesh(g, mat));
      // The sleeve's end closed in to the arm (the cloth's turned-back hem, a shade darker), so the sleeve is never
      // an open tube showing the gap round the arm.
      const se = sleeveEndOf(by.top, outer);
      if (se) {
        const onFore = se.end > ARM_SEG, d = onFore ? se.end - ARM_SEG : se.end;
        const rIn = (onFore ? R.fore : R.arm) - 0.004, rOut = onFore ? R.fore + 0.016 + grow + 0.002 : R.arm + 0.014 + grow + 0.002;
        const g = new THREE.RingGeometry(rIn, rOut, 24, 1); g.rotateX(Math.PI / 2); g.translate(0, -d, 0); owned.push(g);
        const ring = asMesh(g, solid(shadeHex(se.color, -0.35), 0.9)); ring.userData["sleeveEnd"] = true;
        put(onFore ? `fore${s}` : `arm${s}`, ring);
      }
    }
  }
  // ---- legs: down the thigh, over the knee, down the shin ----
  if (painted.leg) {
    const legCv = painted.leg;
    const mat = sharedMat("leg", () => legCv, painted.roughLegs);
    const s0 = bottom && bottom.kind !== "skirt" ? bottom.shape : null;
    const wide = !s0 ? -0.007 : s0.fit === "wide" ? 0.03 : s0.fit === "cargo" ? 0.014 : s0.fit === "skinny" ? -0.006 : 0.006;
    const flare = s0?.fit === "flared" ? 0.05 : s0?.fit === "wide" ? 0.02 : 0;
    const rt = R.thigh + 0.013 + wide * 0.6, rs = R.shin + 0.014 + wide * 0.6;
    for (const s of ["L", "R"] as const) {
      const right = s === "R", th = limbUV(LEG_MAP, 0, right), sh = limbUV(LEG_MAP, LEG_SEG, right);
      // The thigh: fuller at the top (up into the seat, where the trunk's layer stops), narrowing to the knee.
      const rTop = bottom && bottom.kind !== "skirt" ? Math.max(rt + 0.008, 0.098) : rt;
      const gt = [
        G(`hip${s}${rTop}`, () => mapped(new THREE.SphereGeometry(rTop, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), th, mtx([0, 0, 0], [0, 0, 0], [1, 0.75, 1]))),
        G(`thigh${s}${rTop}|${rt}`, () => mapped(new THREE.CylinderGeometry(rTop, rt, LEG_SEG, 20, 6, true), th, mtx([0, -LEG_SEG / 2, 0]))),
      ];
      const gs = [
        G(`knee${s}${rs}`, () => mapped(new THREE.SphereGeometry(rs + 0.002, 20, 14), sh)),
        G(`shin${s}${rs}|${flare}`, () => mapped(new THREE.CylinderGeometry(rs, rs + 0.002 + flare, SEG.shin - 0.02, 20, 6, true), sh, mtx([0, -(SEG.shin - 0.02) / 2, 0]))),
      ];
      for (const g of gt) put(`thigh${s}`, asMesh(g, mat));
      for (const g of gs) put(`shin${s}`, asMesh(g, mat));
    }
  }
  // ---- under a skirt or a dress: a slip over the top of each thigh ----
  // (A darker shade of the cloth, skin-tight, the top 18 cm: wherever a leg swinging forward or back opens a slit at
  // the waist, what shows through it is cloth, never the leg.)
  const skirtPiece = by.dress ?? (bottom?.kind === "skirt" ? bottom : null);
  if (skirtPiece) {
    const m = solid(shadeHex(skirtPiece.color, -0.22), 0.85);
    // (As far down the leg as the cloth reaches, 6 cm short of its hem — over the knee onto the shin for long ones —
    // so a leg pressing into the cloth anywhere shows only cloth, and the cloth can lie smooth over it.)
    const sl = skirtPiece.shape.length, len = by.dress ? (sl === "maxi" ? 0.87 : 0.37) : sl === "maxi" ? 0.78 : sl === "midi" ? 0.6 : 0.28;
    const reach = len - (by.dress ? 0.03 : 0.04) - 0.06, thighL = Math.min(0.46, Math.max(0.12, reach)), shinL = Math.max(0, reach - 0.46);
    for (const s of ["L", "R"] as const) {
      const g1 = new THREE.CylinderGeometry(0.0775, 0.0775, thighL, 20, 1, true); g1.translate(0, -thighL / 2, 0);
      const g2 = new THREE.SphereGeometry(0.0775, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      owned.push(g1, g2);
      put(`thigh${s}`, asMesh(g1, m)); put(`thigh${s}`, asMesh(g2, m));
      if (thighL >= 0.46) { const gk = new THREE.SphereGeometry(0.0775, 20, 12); gk.translate(0, -0.46, 0); owned.push(gk); put(`thigh${s}`, asMesh(gk, m)); }
      if (shinL > 0.01) { const g3 = new THREE.CylinderGeometry(0.0775, 0.0775, shinL, 20, 1, true); g3.translate(0, -shinL / 2, 0); owned.push(g3); put(`shin${s}`, asMesh(g3, m)); }
    }
  }
  // ---- skirts, a dress's skirt, a long coat's tail ----
  if (bottom?.kind === "skirt") {
    const s = bottom.shape, len = s.length === "maxi" ? 0.76 : s.length === "midi" ? 0.58 : 0.26;
    // (Like a coat's tail: it starts as the trunk's own layer, same size and shape, right over the waistband drawn
    // on it, so the band and the skirt are one piece; it only rounds out lower down.)
    skirts.push(makeSkirt(bottom, R.torso + 0.016 + 0.004, len + 0.02, 0.04, s.fit ?? "a-line", put, false, owned, { sx: TORSO_SHAPE.sx, sz0: TORSO_SHAPE.sz, sz1: 0.76 }, sharedMat));
  }
  if (by.dress) { const s = by.dress.shape; skirts.push(makeSkirt(by.dress, R.torso + 0.016 + 0.004, (s.length === "maxi" ? 0.84 : 0.34) + 0.03, 0.03, s.fit ?? "a-line", put, false, owned, { sx: TORSO_SHAPE.sx, sz0: TORSO_SHAPE.sz, sz1: 0.76 }, sharedMat)); }
  // A long coat's tail: the trunk's own layer carried on down from its hem — same size and shape where they meet,
  // the drawing continuing — so it reads as one piece; it only rounds out lower down to make room for the legs.
  if (outer && (outer.shape.length === "thigh" || outer.shape.length === "knee")) {
    // (It starts COAT_TUCK up inside the coat's body, a little narrower, and comes out through it at a shallow angle
    // as it widens over the hips and legs: no ledge where the body ends, front, sides or back.)
    const r = R.torso + 0.016 + grow, hem = outerHemOf(outer) - 0.015;
    skirts.push(makeSkirt(outer, r - 0.004, (outer.shape.length === "knee" ? 0.6 : 0.3) + COAT_TUCK, hem + 0.012 + COAT_TUCK, "straight", put, true, owned, { sx: TORSO_SHAPE.sx, sz0: TORSO_SHAPE.sz, sz1: 0.75 }, sharedMat));
  }
  // A hood lying down on the back.
  if (outer?.kind === "hoodie") for (const o of hoodDown(outer, R.torso + 0.016 + grow, grow)) put("torso", o);

  // ---- socks over the feet, shoes, hat ----
  // Socks: drawn on the skin itself — the shin (and thigh, for thigh-highs) and the foot, each only a hair over the
  // body's own shape (and the foot tipped with it in heels), so they're paint, not a layer, under any shoes.
  if (painted.sock && by.socks) {
    const sockCv = painted.sock;
    const mat = sharedMat("sock", () => sockCv, 0.85);
    const footMat = solid(by.socks.color, 0.85), th = footPitchOf(by.shoes), skin = 0.075 + 0.0015;
    const high = by.socks.shape.height === "thigh";
    for (const s of ["L", "R"] as const) {
      const right = s === "R", sh = limbUV(LEG_MAP, LEG_SEG, right), tg = limbUV(LEG_MAP, 0, right);
      const gs = G(`sockShin${s}`, () => mapped(new THREE.CylinderGeometry(skin, skin, -ANKLE_Y + 0.004, 20, 4, true), sh, mtx([0, ANKLE_Y / 2 - 0.002, 0])));
      put(`shin${s}`, asMesh(gs, mat));
      // (The ankle's round end, so no skin shows between the leg and the foot.)
      put(`shin${s}`, mesh(G("ankleCup", () => new THREE.SphereGeometry(0.0767, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), footMat, [0, ANKLE_Y, 0]));
      if (high) {
        const gt = G(`sockThigh${s}`, () => mapped(new THREE.CylinderGeometry(skin, skin, LEG_SEG, 20, 4, true), tg, mtx([0, -LEG_SEG / 2, 0]))); put(`thigh${s}`, asMesh(gt, mat));
        // (The knee: a ball of sock round the joint, so a bent knee never opens skin between the thigh's tube
        // and the shin's.)
        put(`shin${s}`, mesh(G("sockKnee", () => new THREE.SphereGeometry(skin + 0.0005, 20, 14)), footMat, [0, 0, 0]));
      }
      const foot = mesh(capsule(0.0715, 0.1), footMat, [0, -SEG.shin - 0.06 * Math.sin(th), 0.06 * Math.cos(th)], [Math.PI / 2 + th, 0, 0]);
      foot.userData["foot"] = true; put(`shin${s}`, foot);
    }
  }
  if (by.shoes) for (const L of ["L", "R"] as const) for (const o of shoe(by.shoes)) put(`shin${L}`, o);
  // (A restaurant uniform brings its own cap or chef's hat — Food.tsx dressUp — instead of the piece's hat.)
  const uniHat = uniformOf(worn) !== null;
  // A racing helmet (helmet.ts) takes the place of the hat, the haircut and glasses: they're all inside it.
  const helmet = helmetOf(worn);
  // (The kart's seatbelt goes with it: a helmet is only ever worn strapped into a kart in a race.)
  if (helmet !== null) { put("head", helmetModel(helmet)); for (const o of harnessModel()) putS(o); }
  else if (by.hat && !uniHat) for (const o of hat(by.hat)) put("head", o);
  // The haircut (hair.ts: a number in the worn list): under a hat only what shows below its band.
  const hairCut = hairOf(worn);
  if (hairCut && helmet === null) for (const o of buildHair(hairCut, !!by.hat || uniHat)) put("head", o);
  // Glasses on the face (their own model: frames, tinted lenses, arms).
  const gd = helmet === null && by.glasses && glassesByN(by.glasses.n);
  if (gd) { const g = glassesModel(gd); g.position.set(...GLASSES_ON); g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) owned.push(m.geometry, m.material as THREE.Material); }); put("head", g); }
  if (shaped.length) { const g = new THREE.Group(); g.scale.set(TORSO_SHAPE.sx, 1, TORSO_SHAPE.sz); for (const o of shaped) g.add(o); put("torso", g); }
  void top;
  let gone = false;
  return { parts, skirts, dispose: () => {
    for (const o of owned) o.dispose();
    if (gone) return; gone = true;
    // (Kept a while after nobody wears it, so someone coming back into view — or near again — isn't repainted.)
    if (--theSet.refs <= 0) {
      idleSets.push(setKey);
      while (idleSets.length > IDLE_KEEP) { const k = idleSets.shift()!, old = paintSets.get(k); if (old && old.refs <= 0) { for (const m of old.mats.values()) { m.map?.dispose(); m.dispose(); } old.caps?.dispose(); paintSets.delete(k); } }
    }
  } };
}

/**
 * A hood lying down on the back, the way one falls when it's pushed off the head: its rim a soft roll round the base of
 * the neck from one side to the other; from that rim its inside (the lining) slopes out and down to the crown's fold;
 * from the fold the hood's back lies on the upper back, close to it, narrowing to a rounded point between the
 * shoulder blades, with the seam that joins its two halves down the middle. Built on the trunk's own squeezed surface.
 */
function hoodDown(p: Piece, r: number, grow: number): THREE.Object3D[] {
  const NT = 28, NS = 16, sx = TORSO_SHAPE.sx, sz = TORSO_SHAPE.sz;
  const backZ = (x: number, y: number) => { const R = surfaceRadius(r, grow, y), k = Math.min(0.97, Math.abs(x) / (R * sx)); return -sz * R * Math.sqrt(1 - k * k); };
  // The crown's fold (the top edge of what lies on the back) and how the hood narrows below it.
  const FOLD_Y = 0.585, LEN = 0.25, W = 0.112;
  const width = (s: number) => W * Math.pow(Math.cos(Math.min(1, s) * Math.PI * 0.5), 0.7) + 0.004;
  const lift = (t: number, s: number) => (0.006 + 0.05 * Math.pow(1 - s, 1.8)) * Math.pow(Math.max(0, 1 - t * t), 0.35) + 0.004;
  const back = (t: number, s: number, inset = 0): [number, number, number] => {
    const y = FOLD_Y - LEN * s, x = t * width(s);
    return [x, y, backZ(x, y) - lift(t, s) + inset];
  };
  // The rim round the neck: an ellipse a little out from the neck, from the side of the neck round the back.
  const rim = (t: number): [number, number, number] => { const a = t * Math.PI * 0.56; return [Math.sin(a) * 0.105, 0.628 - 0.012 * t * t, -Math.cos(a) * 0.088]; };
  const surface = (f: (i: number, j: number) => [number, number, number], ni: number, nj: number, uvK = 2) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nj; j++) for (let i = 0; i <= ni; i++) { pos.push(...f(i, j)); uv.push((i / ni) * uvK, (j / nj) * uvK); }
    for (let j = 0; j < nj; j++) for (let i = 0; i < ni; i++) { const a = j * (ni + 1) + i, b2 = a + ni + 1; idx.push(a, b2, a + 1, b2, b2 + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  };
  const tOf = (i: number) => -1 + (2 * i) / NT;
  // The hood's back lying on the body, from the fold down to its point.
  const outerG = surface((i, j) => back(tOf(i), j / NS), NT, NS);
  // The lining: from the rim out and down to the fold, a hollow you look into from above and behind.
  // (Rim → down into the hood's hollow, close to the back → up the inside of the crown to the fold.)
  const liningG = surface((i, j) => {
    const t = tOf(i), u = j / 12, R = rim(t), F = back(t * 0.96, 0, 0.004);
    const deep = 1 - Math.abs(t) * 0.6, bx = t * width(0.3) * 0.9, by = FOLD_Y - 0.07 * deep, B: [number, number, number] = [bx, by, backZ(bx, by) - 0.006];
    const q = (A: [number, number, number], C: [number, number, number], k: number): [number, number, number] => [A[0] + (C[0] - A[0]) * k, A[1] + (C[1] - A[1]) * k, A[2] + (C[2] - A[2]) * k];
    return u < 0.5 ? q(R, B, Math.sin((u / 0.5) * Math.PI * 0.5)) : q(B, F, 1 - Math.cos(((u - 0.5) / 0.5) * Math.PI * 0.5));
  }, NT, 12, 1);
  // The fold itself: a soft rounded lip along the crown's top edge, and the roll of the rim round the neck.
  const curve = (f: (t: number) => [number, number, number]) => new THREE.CatmullRomCurve3(Array.from({ length: 21 }, (_, k) => new THREE.Vector3(...f(-1 + k / 10))));
  const foldG = new THREE.TubeGeometry(curve((t) => back(t * 0.95, 0)), 40, 0.009, 6);
  const rimG = new THREE.TubeGeometry(curve(rim), 40, 0.008, 6);
  const seamG = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, k) => { const [x, y, z] = back(0, 0.02 + (k / 11) * 0.95); return new THREE.Vector3(x, y, z - 0.0015); })), 20, 0.0022, 4);
  const cloth = p.pattern === "colorblock" ? new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.85, side: THREE.DoubleSide }) : clothMat(p, [2, 2]);
  const dark = new THREE.MeshStandardMaterial({ color: shadeHex(p.color, -0.45), roughness: 0.95, side: THREE.DoubleSide }), seamM = solid(shadeHex(p.color, -0.25), 0.9);
  const out = [new THREE.Mesh(outerG, cloth), new THREE.Mesh(liningG, dark), new THREE.Mesh(foldG, cloth), new THREE.Mesh(rimG, cloth), new THREE.Mesh(seamG, seamM)];
  for (const o of out) { o.castShadow = true; o.receiveShadow = true; o.name = "hoodDown"; }
  return out;
}
/**
 * A hood pulled up over the head, as a group whose origin is its pivot at the back of the neck (shoulder-line frame:
 * the head's middle is 0.25 above the shoulder line). Turning it about x from HOOD_DOWN_ANGLE to 0 swings it from
 * lying on the back up and over the head. `rims` are the points either side of the face opening a hand holds.
 */
export const HOOD_PIVOT: [number, number, number] = [0, 0.06, -0.075];
export const HOOD_DOWN_ANGLE = -2.55;
export function hoodUpModel(p: Piece): { group: THREE.Group; rims: [THREE.Vector3, THREE.Vector3] } {
  const g = new THREE.Group(), c = new THREE.Vector3(0, 0.25 - HOOD_PIVOT[1], -0.012 - HOOD_PIVOT[2]);
  const open = 1.0, th = 0.66 * Math.PI, R = 0.168;
  const cloth = p.pattern === "colorblock" ? new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.85, side: THREE.FrontSide }) : clothMat(p, [2, 2]);
  const lining = new THREE.MeshStandardMaterial({ color: shadeHex(p.color, -0.45), roughness: 0.95, side: THREE.BackSide });
  // The face opening: its sides run round the head as before (within `open` of straight ahead), and across the top
  // it's a round arch over the forehead instead of coming to a point.
  const FTOP = 0.05, ARCH = 0.065;
  const topAt = (ang: number) => FTOP + ARCH * Math.sqrt(Math.max(0, 1 - (ang / open) ** 2));
  const inFace = (x: number, y: number, z: number) => { const ang = Math.atan2(x, z); return Math.abs(ang) < open && y < topAt(ang); };
  const cap = (r: number) => {
    const g = new THREE.SphereGeometry(r, 96, 56, 0, Math.PI * 2, 0, th).toNonIndexed(), pos = g.attributes["position"] as THREE.BufferAttribute, P: number[] = [];
    for (let t = 0; t < pos.count; t += 3) {
      const cx = (pos.getX(t) + pos.getX(t + 1) + pos.getX(t + 2)) / 3, cy = (pos.getY(t) + pos.getY(t + 1) + pos.getY(t + 2)) / 3, cz = (pos.getZ(t) + pos.getZ(t + 1) + pos.getZ(t + 2)) / 3;
      if (inFace(cx, cy, cz)) continue;
      for (let k = 0; k < 3; k++) P.push(pos.getX(t + k), pos.getY(t + k), pos.getZ(t + k));
    }
    const out = new THREE.BufferGeometry(); out.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    const uv: number[] = []; for (let i = 0; i < P.length; i += 3) uv.push(Math.atan2(P[i]!, P[i + 2]!) / Math.PI + 1, P[i + 1]! / r + 1);
    out.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); out.computeVertexNormals(); g.dispose(); return out;
  };
  const outer = new THREE.Mesh(cap(R), cloth), inner = new THREE.Mesh(cap(R - 0.006), lining);
  outer.position.copy(c); inner.position.copy(c);
  // Down from the hood round the neck and on into the hoodie: a long piece, open at the front the same, that rounds
  // in at its bottom (no hard edge) — when the hood is up its lower part is hidden inside the hoodie's body; while
  // it swings it reads as the hood coming out of the hoodie.
  const lowR = R * Math.sin(th), lowY = c.y + R * Math.cos(th);
  const prof = (inset: number) => {
    const pts: THREE.Vector2[] = [], N = 14, drop = 0.24;
    for (let i = 0; i <= N; i++) {
      const k = i / N, y = lowY - drop * k;
      // Narrowing to the neck, then rounding in to a closed end.
      const r = (lowR + (0.1 - lowR) * Math.min(1, k * 2.2)) * (k < 0.7 ? 1 : Math.cos(((k - 0.7) / 0.3) * Math.PI * 0.5) ** 0.6) - inset;
      pts.push(new THREE.Vector2(Math.max(0.002, r), y));
    }
    return pts;
  };
  const drape = new THREE.Mesh(new THREE.LatheGeometry(prof(0), 40, open, Math.PI * 2 - 2 * open), cloth);
  const drapeIn = new THREE.Mesh(new THREE.LatheGeometry(prof(0.006), 40, open, Math.PI * 2 - 2 * open), lining);
  drape.position.set(c.x, 0, c.z); drapeIn.position.copy(drape.position);
  // The rolled edge round the face opening.
  // (On the sphere: up one side along its edge, round over the forehead, down the other side.)
  const at = (ang: number, y: number) => { const rr = Math.sqrt(Math.max(0, R * R - y * y)); return new THREE.Vector3(Math.sin(ang) * rr, y, Math.cos(ang) * rr).add(c); };
  const yLow = R * Math.cos(th), edgePts: THREE.Vector3[] = [];
  // (Below the head it carries on down the front edges of the piece round the neck, into the hoodie.)
  const neckEdge = (ang: number) => prof(0).filter((_, i, a) => i > 0 && i < a.length * 0.72).map((v) => new THREE.Vector3(Math.sin(ang) * v.x + c.x, v.y, Math.cos(ang) * v.x + c.z));
  edgePts.push(...neckEdge(-open).reverse());
  for (let i = 0; i <= 14; i++) edgePts.push(at(-open, yLow + (FTOP - yLow) * (i / 14)));
  for (let i = 1; i < 24; i++) { const ang = -open + 2 * open * (i / 24); edgePts.push(at(ang, topAt(ang))); }
  for (let i = 0; i <= 14; i++) edgePts.push(at(open, FTOP + (yLow - FTOP) * (i / 14)));
  edgePts.push(...neckEdge(open));
  const edge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edgePts, false, "catmullrom", 0.1), 200, 0.007, 6), cloth);
  for (const o of [outer, inner, drape, drapeIn, edge]) { o.castShadow = true; o.receiveShadow = true; g.add(o); }
  const rim = (sd: number) => at(sd * open, -0.03);
  return { group: g, rims: [rim(1), rim(-1)] };
}

/** The trunk layer's radius at height y (before it's squeezed). */
function surfaceRadius(r: number, grow: number, y: number) {
  const prof = shellProfile(r, -0.2, grow);
  for (let i = 0; i < prof.length - 1; i++) { const [ra, ya] = prof[i]!, [rb, yb] = prof[i + 1]!; if (y <= yb) return ra + (rb - ra) * ((y - ya) / (yb - ya)); }
  return prof[prof.length - 1]![0];
}

/** The profile of a top's body (radius by height, from the hem `y0` up to the neck). */
function shellProfile(r: number, y0: number, grow: number, flare = 0): [number, number][] {
  // (Full width up to the shoulder line, then turning in sharply to the neck, so the back runs straight up to the
  // collar instead of doming up in a point between the shoulders. `flare`: a top hanging loose over trousers or
  // shorts widens toward its hem, out past the tops of the legs, so their sides never show beside it.)
  const hemPts: [number, number][] = flare > 0 ? [[r + 0.004 + flare, y0], [r + 0.003 + flare * 0.6, y0 + 0.04], [r + 0.002 + flare * 0.15, y0 + 0.09]] : [[r + 0.004, y0]];
  return [...hemPts, [r + 0.002, Math.max((y0 + 0.4) / 2, y0 + 0.2)], [r, 0.4], [r, 0.48], [r * 0.97, 0.53], [r * 0.88, 0.57], [r * 0.7, 0.6], [r * 0.5, 0.615], [0.08 + grow * 0.6, 0.625]];
}

/**
 * A skirt (or a dress's, a coat's): a flared tube from the waist (hips frame) down `len`, its rings reshaped every
 * frame (fitSkirt) to stay outside both legs, whatever they do.
 */
function makeSkirt(p: Piece, rTop: number, len: number, top: number, fit: string, put: (k: SegKey, o: THREE.Object3D) => void, coat: boolean, owned: { dispose(): void }[], shape: { sx: number; sz0: number; sz1: number } | undefined, matOf: (name: string, make: () => HTMLCanvasElement, rough: number) => THREE.MeshStandardMaterial): Skirt {
  // (Rings close together, so the cloth between two of them can't cut through a leg that's pushing both out.)
  const rings = 22, segs = 36;
  // (Hanging nearly straight: only a slight widening to the hem.)
  const flare = fit === "pencil" || fit === "straight" ? 0.008 : fit === "flared" ? 0.045 : fit === "pleated" ? 0.03 : 0.02;
  const g = new THREE.CylinderGeometry(rTop, rTop + flare, len, segs, rings, true);
  g.translate(0, top - len / 2, 0);
  // Its place on its drawing: round it (front in the middle) and down from the waist.
  const pos0 = g.attributes["position"] as THREE.BufferAttribute, uv = g.attributes["uv"] as THREE.BufferAttribute;
  for (let i = 0; i < pos0.count; i++) { const k = i % (segs + 1); uv.setXY(i, k / segs + 0.5, 1 - (top - pos0.getY(i)) / len); }
  // (Shaped like the trunk where it starts, and its flare eased in, so it leaves the waist without a step.)
  if (shape) for (let i = 0; i < pos0.count; i++) {
    const k = (top - pos0.getY(i)) / len, e = k * k, lin = rTop + flare * k, eased = rTop + flare * e, f = eased / lin;
    pos0.setX(i, pos0.getX(i) * shape.sx * f); pos0.setZ(i, pos0.getZ(i) * (shape.sz0 + (shape.sz1 - shape.sz0) * e) * f);
  }
  const mat = matOf(`skirt${p.n}|${len}`, () => paintSkirt(p, len, 2 * Math.PI * rTop, coat), roughOfPiece(p));
  const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true;
  if (fit === "pleated") { const pos = g.attributes["position"] as THREE.BufferAttribute; for (let i = 0; i < pos.count; i++) { const a = Math.atan2(pos.getZ(i), pos.getX(i)), k = 1 + 0.035 * Math.tanh(Math.sin(a * 12 + 0.26) * 3) * Math.min(1, Math.max(0, (top - pos.getY(i)) / 0.1)); pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k); } }
  put("hips", m);
  return { mesh: m, base: Float32Array.from((g.attributes["position"] as THREE.BufferAttribute).array as Float32Array), rings, segs, top, len, ...(coat ? { coat } : {}) };
}
const roughOfPiece = (p: Piece) => p.pattern === "leather" ? 0.35 : p.pattern === "satin" ? 0.3 : p.pattern === "sequin" ? 0.35 : 0.85;

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3(), inv = new THREE.Matrix4(), torsoM = new THREE.Matrix4(), tmpM = new THREE.Matrix4();
type Cap = { a: THREE.Vector3; b: THREE.Vector3; r: number };
/**
 * A skirt as a tube that follows the legs (sitting, a big step): its middle runs from the waist along the middle of
 * the thighs to the knees and down the middle of the shins (smoothed round the bends), each ring standing across
 * that line, carried along it without twisting — the front of the skirt turns into the top of the lap — and each of
 * its points pushed out past every leg and foot (rays from the ring's middle) and bridged to its neighbours. So the
 * cloth lies over the lap, bends round the knees and goes down the shins instead of standing out like a tent.
 */
function legTube(sk: Skirt, base: Float32Array, caps: Cap[], out: Float32Array) {
  // A line down each leg — from the waist's middle to that hip, along the thigh to the knee, down the shin to the
  // ankle and on — every centimetre, smoothed (±18 cm) so the rings don't cross on the inside of a bend, with frames
  // carried along it without twist (X across, Z the front). The skirt's left half follows the left leg's line and its
  // right half the right's (blended across the front and back), so with the legs together it's one tube along both,
  // and with one leg swung up over a bike's seat it wraps each leg and spans between them at the front and back
  // like real cloth, instead of a sheet stretched down the middle with a leg through it.
  const A = new THREE.Vector3(0, sk.top, 0);
  type Line = { line: THREE.Vector3[]; arc: number[]; frames: { x: THREE.Vector3; z: THREE.Vector3 }[]; aK: number; aF: number; aB: number };
  const build = (hip: THREE.Vector3, knee: THREE.Vector3, ankle: THREE.Vector3): Line => {
    const G = ankle.clone().addScaledVector(ankle.clone().sub(knee).normalize(), 1.2);
    const raw: THREE.Vector3[] = [], poly = [A, hip, knee, ankle, G];
    for (let i = 0; i < poly.length - 1; i++) {
      const p = poly[i]!, q = poly[i + 1]!, n = Math.max(1, Math.ceil(p.distanceTo(q) / 0.01));
      for (let k = 0; k < n; k++) raw.push(p.clone().lerp(q, k / n));
    }
    raw.push(G.clone());
    const W = 18, line: THREE.Vector3[] = [];
    for (let i = 0; i < raw.length; i++) {
      const c = new THREE.Vector3();
      for (let k = -W; k <= W; k++) c.add(raw[Math.max(0, Math.min(raw.length - 1, i + k))]!);
      c.multiplyScalar(1 / (2 * W + 1));
      line.push(raw[i]!.clone().lerp(c, Math.min(1, i / W)));
    }
    const arc = [0];
    for (let i = 1; i < line.length; i++) arc.push(arc[i - 1]! + line[i]!.distanceTo(line[i - 1]!));
    const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1), T = new THREE.Vector3(0, -1, 0), q = new THREE.Quaternion(), t2 = new THREE.Vector3();
    const frames: Line["frames"] = [];
    for (let i = 0; i < line.length; i++) {
      t2.copy(line[Math.min(line.length - 1, i + 1)]!).sub(line[Math.max(0, i - 1)]!);
      if (t2.lengthSq() > 1e-10) { t2.normalize(); q.setFromUnitVectors(T, t2); X.applyQuaternion(q); Z.applyQuaternion(q); T.copy(t2); }
      frames.push({ x: X.clone(), z: Z.clone() });
    }
    const aB = A.distanceTo(hip), aK = aB + hip.distanceTo(knee), aF = aK + knee.distanceTo(ankle);
    return { line, arc, frames, aB, aK, aF };
  };
  // (caps: thighL, shinL, thighR, shinR, then the feet L, R.)
  const L = build(caps[0]!.a, caps[0]!.b, caps[1]!.b), Rl = build(caps[2]!.a, caps[2]!.b, caps[3]!.b);
  const at = (ln: Line, s: number, C: THREE.Vector3) => {
    let i = 1;
    while (i < ln.arc.length - 1 && ln.arc[i]! < s) i++;
    const f = Math.min(1, Math.max(0, (s - ln.arc[i - 1]!) / Math.max(1e-6, ln.arc[i]! - ln.arc[i - 1]!)));
    C.copy(ln.line[i - 1]!).lerp(ln.line[i]!, f);
    return ln.frames[i]!;
  };
  // Each leg's balls, with their place along that leg's line: a ring only goes round the balls near its own place
  // (with the knees bent hard the shins and feet fold back near the thighs, and used to balloon the skirt round them).
  const balls: { c: THREE.Vector3; r: number; s: number }[] = [];
  caps.forEach((c, ci) => {
    const ln = ci === 0 || ci === 1 || ci === 4 ? L : Rl, part = ci < 4 ? ci % 2 : 2;
    const s0 = part === 0 ? ln.aB : part === 1 ? ln.aK : ln.aF, s1 = part === 0 ? ln.aK : part === 1 ? ln.aF : ln.aF + 0.25;
    for (let k = 0; k <= 10; k++) balls.push({ c: c.a.clone().lerp(c.b, k / 10), r: c.r + (c.r === FOOT ? 0.015 : 0.02), s: s0 + (s1 - s0) * (k / 10) });
  });
  const row = sk.segs + 1, n = sk.segs, floorY = Math.min(caps[1]!.b.y, caps[3]!.b.y) - 0.06;
  const CL = new THREE.Vector3(), CR = new THREE.Vector3(), C = new THREE.Vector3(), u = new THREE.Vector3(), oc = new THREE.Vector3(), fx = new THREE.Vector3(), fz = new THREE.Vector3();
  for (let j = 0; j <= sk.rings; j++) {
    const i0 = j * row, s = sk.top - base[i0 * 3 + 1]!, fade = Math.min(1, Math.max(0, s / 0.08));
    const frL = at(L, s, CL), frR = at(Rl, s, CR);
    const rad: number[] = [], dirs: THREE.Vector3[] = [], mids: THREE.Vector3[] = [];
    for (let k = 0; k < n; k++) {
      const bx = base[(i0 + k) * 3]!, bz = base[(i0 + k) * 3 + 2]!, r0 = Math.hypot(bx, bz) || 1e-4;
      // (+x is the left leg's side; the front and back blend between the two.)
      const wl = Math.min(1, Math.max(0, 0.5 + (bx / r0) * 0.9)), w = wl * wl * (3 - 2 * wl);
      C.copy(CR).lerp(CL, w);
      fx.copy(frR.x).lerp(frL.x, w).normalize(); fz.copy(frR.z).lerp(frL.z, w).normalize();
      u.set(0, 0, 0).addScaledVector(fx, bx / r0).addScaledVector(fz, bz / r0).normalize();
      let e = 0;
      for (const b of balls) {
        if (Math.abs(b.s - s) > 0.12) continue;
        oc.copy(b.c).sub(C);
        const bb = oc.dot(u), d = bb * bb - (oc.lengthSq() - b.r * b.r);
        if (d > 0) e = Math.max(e, bb + Math.sqrt(d));
      }
      rad.push(r0 + (Math.max(r0, e) - r0) * fade); dirs.push(u.clone()); mids.push(C.clone());
    }
    for (let it = 0; it < 2; it++) { const r2 = rad.slice(); for (let k = 0; k < n; k++) rad[k] = Math.max(r2[k]!, (r2[(k + n - 1) % n]! + r2[k]! * 2 + r2[(k + 1) % n]!) / 4); }
    for (let k = 0; k <= n; k++) {
      const kk = k % n, d = dirs[kk]!, r = rad[kk]!, m = mids[kk]!;
      out[(i0 + k) * 3] = m.x + d.x * r; out[(i0 + k) * 3 + 1] = Math.max(floorY, m.y + d.y * r); out[(i0 + k) * 3 + 2] = m.z + d.z * r;
    }
  }
}
/**
 * Reshapes a skirt for where the legs are now: each ring (at its height below the waist) is pushed out wherever a
 * leg — the thigh, then the shin — passes nearer its edge than the leg's own thickness, so no leg ever pokes through.
 * hips/thighs/shins are the objects the skirt and the legs hang from (rig groups, or the ragdoll's parts).
 */
export function fitSkirt(sk: Skirt, hips: THREE.Object3D, legs: { thigh: THREE.Object3D; shin: THREE.Object3D; ragdoll?: boolean }[], torso?: { obj: THREE.Object3D; dy: number }) {
  hips.updateWorldMatrix(true, false);
  inv.copy(hips.matrixWorld).invert();
  // The torso's frame in the hips' (bending over, turning): the skirt's top follows it, so it always meets the
  // bodice or top it hangs from — no gap opens at the waist.
  let bend: THREE.Matrix4 | null = null;
  if (torso) { torso.obj.updateWorldMatrix(true, false); bend = torsoM.copy(inv).multiply(torso.obj.matrixWorld).multiply(tmpM.makeTranslation(0, torso.dy, 0)); }
  // Each leg as capsules in the hips' frame: thigh (hip → knee), shin (knee → ankle) and the foot (heel → toe), each
  // with its thickness — like the bed sheet over a body, the cloth always goes round them, never through.
  // (The higher knee: sitting, riding, or a leg swung up over a bike's seat — a running stride's knee stays below
  // where the tube starts.)
  let kneeUp = -Infinity;
  const caps: { a: THREE.Vector3; b: THREE.Vector3; r: number }[] = [], feet: { a: THREE.Vector3; b: THREE.Vector3 }[] = [];
  for (const l of legs) {
    l.thigh.updateWorldMatrix(true, false); l.shin.updateWorldMatrix(true, false);
    const at = (o: THREE.Object3D, x: number, y: number, z: number) => o.localToWorld(tmpA.set(x, y, z)).applyMatrix4(inv).clone();
    const hip = l.ragdoll ? at(l.thigh, 0, 0.23, 0) : at(l.thigh, 0, 0, 0), knee = l.ragdoll ? at(l.thigh, 0, -0.23, 0) : at(l.shin, 0, 0, 0), ankle = l.ragdoll ? at(l.shin, 0, -0.23, 0) : at(l.shin, 0, -0.46, 0);
    caps.push({ a: hip, b: knee, r: l.ragdoll ? 0.075 : LEG }, { a: knee, b: ankle, r: l.ragdoll ? 0.075 : LEG });
    kneeUp = Math.max(kneeUp, knee.y);
    if (!l.ragdoll) feet.push({ a: at(l.shin, 0, -0.46, -0.06), b: at(l.shin, 0, -0.46, 0.17) });
  }
  // (A coat's tail goes round whatever is worn on the legs too — trousers, the slip under a dress — not just the legs.)
  if (sk.coat) for (const c of caps) c.r += COAT_PAD;
  const pos = sk.mesh.geometry.attributes["position"] as THREE.BufferAttribute, base = sk.base, row = sk.segs + 1;
  // Ring by ring, top to bottom: the cloth is stretched round everything it has to go round at that height — its own
  // shape, the legs' slices there, and (it hangs) the ring above it — like a sheet pulled taut round them: the
  // smallest outline holding all of them (a convex hull). So the sides drape from a pushed-out front or back as one
  // piece and move with it, instead of hanging straight and still while only the part over a leg moves.
  let lowFoot = Infinity;
  for (const f of feet) lowFoot = Math.min(lowFoot, f.a.y, f.b.y);
  // (A foot off the ground — kicked up behind in a stride — is wrapped like a leg, so it never pokes out under the
  // hem; one on the ground is ridden over instead, below.)
  const wrap = caps.slice();
  for (const f of feet) if (Math.min(f.a.y, f.b.y) > lowFoot + 0.04) wrap.push({ a: f.a, b: f.b, r: FOOT - 0.01 });
  let above: [number, number][] = [];
  for (let j = 0; j <= sk.rings; j++) {
    const i0 = j * row, by = base[i0 * 3 + 1]!;
    // (Right under its top edge it keeps its own shape, so it meets what it hangs from without a step; the legs'
    // push comes in over the first 8 cm — any slower and a sitting lap lets the thighs through.)
    const fade = Math.min(1, Math.max(0, (sk.top - by) / 0.08));
    const pts: [number, number][] = [];
    for (let k = 0; k < sk.segs; k++) pts.push([base[(i0 + k) * 3]!, base[(i0 + k) * 3 + 2]!]);
    const own = pts.length;
    for (const c of wrap) {
      // The capsule's slice at this height: the stretch of its axis within its radius of the height, each point a
      // circle (smaller the further it is from the height) — a leg swung back or forward, cut on a slant, is as long
      // through the slice as it really is.
      const R = c.r + 0.018, ay = c.a.y, vy = c.b.y - ay;
      let t0 = 0, t1 = 1;
      if (Math.abs(vy) < 1e-4) { if (Math.abs(ay - by) >= R) continue; }
      else { const u0 = (by - R - ay) / vy, u1 = (by + R - ay) / vy; t0 = Math.max(0, Math.min(u0, u1)); t1 = Math.min(1, Math.max(u0, u1)); if (t0 > t1) continue; }
      for (let k = 0; k <= 4; k++) {
        tmpB.lerpVectors(c.a, c.b, t0 + (t1 - t0) * (k / 4));
        const dyy = tmpB.y - by, rr2 = R * R - dyy * dyy;
        if (rr2 <= 0) continue;
        const rr = Math.sqrt(rr2);
        for (let q = 0; q < 10; q++) { const an = (q / 10) * Math.PI * 2; pts.push([tmpB.x + Math.cos(an) * rr, tmpB.z + Math.sin(an) * rr]); }
      }
    }
    for (const q of above) pts.push(q);
    const hull = pts.length > own ? convexHull(pts) : null;
    for (let k = 0; k <= sk.segs; k++) {
      const i = i0 + k, bx = base[i * 3]!, bz = base[i * 3 + 2]!;
      const r0 = Math.hypot(bx, bz) || 1e-4, dx = bx / r0, dz = bz / r0;
      const r = hull ? r0 + (Math.max(r0, rayToHull(hull, dx, dz)) - r0) * fade : r0;
      let y = by;
      // The feet: the hem never spreads out under a foot — where the cloth would be on a foot, it rides up over it
      // (to just above the foot's top), as a long skirt does over a shoe.
      for (const f of feet) {
        const top = Math.max(f.a.y, f.b.y) + FOOT + 0.012;
        // (Only a foot on the ground — the lower one, or both standing: one lifted in a stride, kicked up behind
        // or swung forward, is a leg the hull already goes round, not a shoe the hem rests on.)
        if (y >= top || Math.min(f.a.y, f.b.y) > lowFoot + 0.04) continue;
        const vx = f.b.x - f.a.x, vz = f.b.z - f.a.z, L2 = vx * vx + vz * vz || 1e-6;
        const px = dx * r, pz = dz * r, kk = Math.max(0, Math.min(1, ((px - f.a.x) * vx + (pz - f.a.z) * vz) / L2));
        const qx = f.a.x + vx * kk, qz = f.a.z + vz * kk;
        if (Math.hypot(px - qx, pz - qz) < FOOT + 0.015) y = Math.max(y, top);
      }
      pos.setXYZ(i, dx * r, y, dz * r);
    }
    // (What this ring was stretched round, as fitted, is what the next one down hangs from.)
    above = [];
    for (let k = 0; k < sk.segs; k++) above.push([pos.getX(i0 + k), pos.getZ(i0 + k)]);
  }
  // With a knee up near the waist (sitting, a big step) the skirt turns into a tube following the legs (legTube),
  // eased in as the knees come up so nothing jumps.
  // (The ragdoll — fallen, tumbling, getting up — always wears it as that tube: it goes the way the legs go, keeps
  // its length along them and never fans out between them.)
  const tw = legs[0]?.ragdoll ? 1 : Number.isFinite(kneeUp) ? Math.min(1, Math.max(0, (kneeUp - (sk.top - 0.28)) / 0.16)) : 0;
  if (tw > 0 && caps.length >= 4) {
    const tube = sk.tube ?? (sk.tube = new Float32Array(base.length));
    legTube(sk, base, caps.concat(feet.map((f) => ({ a: f.a, b: f.b, r: FOOT }))), tube);
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, pos.getX(i) + (tube[i * 3]! - pos.getX(i)) * tw, pos.getY(i) + (tube[i * 3 + 1]! - pos.getY(i)) * tw, pos.getZ(i) + (tube[i * 3 + 2]! - pos.getZ(i)) * tw);
  }
  // (The top rings follow the torso: fully at the top edge, none 12 cm down.)
  if (bend) for (let j = 0; j <= sk.rings; j++) {
    const i0 = j * row, w = Math.min(1, Math.max(0, 1 - (sk.top - base[i0 * 3 + 1]!) / 0.12));
    if (w > 0) for (let k = 0; k <= sk.segs; k++) {
      const i = i0 + k;
      tmpA.set(pos.getX(i), pos.getY(i), pos.getZ(i)); tmpB.copy(tmpA).applyMatrix4(bend);
      tmpA.lerp(tmpB, w); pos.setXYZ(i, tmpA.x, tmpA.y, tmpA.z);
    }
  }
  // The trunk under it (and the top's hem, the skin layer) leans and twists with the torso — running, bending —
  // while the skirt below its top hangs from the hips: below the top edge, each ring is also stretched round the
  // trunk's slice at its height, so the back of the waist never pokes out through it.
  // (Near the top, where the legs' push above is faded in, the tops of the thighs swung back or forward are
  // counted here too, at each ring's real height.)
  {
    const tp: [number, number, number][] = [];
    if (bend) for (let ly = -0.08; ly <= sk.top + 0.001; ly += 0.01) for (let q = 0; q < 24; q++) {
      const an = (q / 24) * Math.PI * 2;
      tmpA.set(Math.cos(an) * TRUNK_R * TORSO_SHAPE.sx, ly, Math.sin(an) * TRUNK_R * TORSO_SHAPE.sz).applyMatrix4(bend);
      tp.push([tmpA.x, tmpA.y, tmpA.z]);
    }
    for (let j = 1; j <= sk.rings; j++) {
      const i0 = j * row;
      // (Only the waist's rings: lower down the cloth hangs from the hips, or — seated — lies along the legs.)
      if (sk.top - base[i0 * 3 + 1]! >= 0.14) break;
      let my = 0;
      for (let k = 0; k < sk.segs; k++) my += pos.getY(i0 + k);
      my /= sk.segs;
      const pts: [number, number][] = [];
      // (Everything up to halfway to the next ring either way, so nothing slips between two rings.)
      const gap = (sk.len / sk.rings) * 0.75;
      for (const q of tp) if (Math.abs(q[1] - my) < gap) pts.push([q[0], q[2]]);
      if (tw < 1) for (const c of caps) {
        const R = c.r + 0.012, ay = c.a.y, vy = c.b.y - ay;
        let t0 = 0, t1 = 1;
        if (Math.abs(vy) < 1e-4) { if (Math.abs(ay - my) >= R) continue; }
        else { const u0 = (my - R - ay) / vy, u1 = (my + R - ay) / vy; t0 = Math.max(0, Math.min(u0, u1)); t1 = Math.min(1, Math.max(u0, u1)); if (t0 > t1) continue; }
        for (let k = 0; k <= 4; k++) {
          tmpB.lerpVectors(c.a, c.b, t0 + (t1 - t0) * (k / 4));
          const dyy = tmpB.y - my, rr2 = R * R - dyy * dyy;
          if (rr2 <= 0) continue;
          const rr = Math.sqrt(rr2);
          for (let q = 0; q < 10; q++) { const an = (q / 10) * Math.PI * 2; pts.push([tmpB.x + Math.cos(an) * rr, tmpB.z + Math.sin(an) * rr]); }
        }
      }
      if (!pts.length) continue;
      let cx = 0, cz = 0;
      for (let k = 0; k < sk.segs; k++) { const x = pos.getX(i0 + k), z = pos.getZ(i0 + k); pts.push([x, z]); cx += x; cz += z; }
      cx /= sk.segs; cz /= sk.segs;
      const hull = convexHull(pts).map(([x, z]) => [x - cx, z - cz] as [number, number]);
      for (let k = 0; k <= sk.segs; k++) {
        const i = i0 + k, x = pos.getX(i) - cx, z = pos.getZ(i) - cz, r0 = Math.hypot(x, z) || 1e-4;
        const r = Math.max(r0, rayToHull(hull, x / r0, z / r0));
        pos.setXYZ(i, cx + (x / r0) * r, pos.getY(i), cz + (z / r0) * r);
      }
    }
  }
  // Last, whatever the pose (running, sitting, getting on a bike, lying, getting up, half way between): no part of the
  // cloth is ever inside a leg or a foot off the ground. Each point, and the middle of every edge between two points
  // (round a ring, down the cloth, and across each triangle), is pushed out of every capsule — a little more than
  // its thickness; an edge cutting a leg moves both its ends out (only the top edge, at the waist, stays put, so its
  // neighbour moves twice as far). A few rounds, so pushes that meet settle.
  {
    const lifted = feet.filter((f) => tw > 0 || Math.min(f.a.y, f.b.y) > lowFoot + 0.04).map((f) => ({ a: f.a, b: f.b, r: FOOT }));
    const all = caps.concat(lifted), extra = legs[0]?.ragdoll ? 0.018 : tw > 0 ? 0.03 : 0.016, P = pos.array as Float32Array, segs = sk.segs;
    const outOf = (x: number, y: number, z: number, o: number[]) => {
      // The push taking (x, y, z) clear of every capsule (o = [dx, dy, dz]); false if already clear.
      let hit = false; o[0] = o[1] = o[2] = 0;
      for (const c of all) {
        const R = c.r + extra, vx = c.b.x - c.a.x, vy = c.b.y - c.a.y, vz = c.b.z - c.a.z, L2 = vx * vx + vy * vy + vz * vz || 1e-9;
        const px = x + o[0]! - c.a.x, py = y + o[1]! - c.a.y, pz = z + o[2]! - c.a.z, t = Math.max(0, Math.min(1, (px * vx + py * vy + pz * vz) / L2));
        const dx = px - vx * t, dy = py - vy * t, dz = pz - vz * t, d = Math.hypot(dx, dy, dz);
        if (d >= R) continue;
        hit = true;
        if (d < 1e-5) o[1]! += R; else { const k = (R - d) / d; o[0]! += dx * k; o[1]! += dy * k; o[2]! += dz * k; }
      }
      return hit;
    };
    const o = [0, 0, 0];
    const move = (i: number, x: number, y: number, z: number) => { if (i >= row) { P[i * 3] = P[i * 3]! + x; P[i * 3 + 1] = P[i * 3 + 1]! + y; P[i * 3 + 2] = P[i * 3 + 2]! + z; } };
    for (let round = 0; round < 4; round++) {
      let any = false;
      for (let i = row; i < pos.count; i++) if (i % row !== segs && outOf(P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!, o)) { any = true; move(i, o[0]!, o[1]!, o[2]!); }
      for (let j = 0; j <= sk.rings; j++) for (let k = 0; k < segs; k++) {
        const i = j * row + k, nb = [i + 1, j < sk.rings ? i + row : -1, j < sk.rings ? i + row + 1 : -1, j < sk.rings ? i + row : -1];
        // (Edges: round the ring, down, and the triangle's diagonal from the next point round down to this one's below.)
        for (let e = 0; e < 3; e++) {
          const a = e === 2 ? i + 1 : i, b2 = e === 0 ? nb[0]! : e === 1 ? nb[1]! : nb[3]!;
          if (b2 < 0) continue;
          const ia = a % row === segs ? a - segs : a, ib = b2 % row === segs ? b2 - segs : b2;
          if (!outOf((P[ia * 3]! + P[ib * 3]!) / 2, (P[ia * 3 + 1]! + P[ib * 3 + 1]!) / 2, (P[ia * 3 + 2]! + P[ib * 3 + 2]!) / 2, o)) continue;
          any = true;
          const fa = ia >= row ? (ib >= row ? 1 : 2) : 0, fb = ib >= row ? (ia >= row ? 1 : 2) : 0;
          move(ia, o[0]! * fa, o[1]! * fa, o[2]! * fa); move(ib, o[0]! * fb, o[1]! * fb, o[2]! * fb);
        }
      }
      // (The seam's two copies of each point stay one.)
      for (let j = 1; j <= sk.rings; j++) { const i0 = j * row; P[(i0 + segs) * 3] = P[i0 * 3]!; P[(i0 + segs) * 3 + 1] = P[i0 * 3 + 1]!; P[(i0 + segs) * 3 + 2] = P[i0 * 3 + 2]!; }
      if (!any) break;
    }
  }
  // Then smoothed: the pushes leave single points and edges sticking out in sharp spikes (worst where the cloth wraps a
  // bent leg — seated on the bike, squatting by it). A few rounds of averaging each point with its neighbours round
  // its ring and up/down the cloth (the waist ring stays) round them off into one soft surface; after each round
  // points are only kept clear of the legs' middles (the legs under a skirt are dressed in its cloth, so the cloth
  // sinking a little into one shows cloth, never skin).
  {
    const P = pos.array as Float32Array, segs = sk.segs, rings = sk.rings, tmp = new Float32Array(P.length);
    const lifted = feet.filter((f) => tw > 0 || Math.min(f.a.y, f.b.y) > lowFoot + 0.04).map((f) => ({ a: f.a, b: f.b, r: FOOT }));
    const all = caps.concat(lifted);
    const rounds = tw > 0 || legs[0]?.ragdoll ? 6 : 2;
    // (The trunk too: the averaging pulls the cloth in, and near the waist it must stay outside the top's hem — the
    // top leans with the torso, the cloth hangs from the hips.)
    const bInv = bend ? tmpM.copy(bend).invert() : null, tv = new THREE.Vector3();
    for (let it = 0; it < rounds; it++) {
      tmp.set(P);
      for (let j = 1; j <= rings; j++) for (let k = 0; k < segs; k++) {
        const i = j * row + k, l = j * row + (k + segs - 1) % segs, r = j * row + (k + 1) % segs, u = i - row, d = j < rings ? i + row : -1;
        for (let c = 0; c < 3; c++) {
          const nb = (tmp[l * 3 + c]! + tmp[r * 3 + c]! + tmp[u * 3 + c]! + (d >= 0 ? tmp[d * 3 + c]! : tmp[i * 3 + c]!)) / 4;
          P[i * 3 + c] = tmp[i * 3 + c]! + (nb - tmp[i * 3 + c]!) * 0.5;
        }
      }
      for (let i = row; i < pos.count; i++) {
        if (i % row === segs) continue;
        let x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
        for (const c of all) {
          const R = c.r + 0.004, vx = c.b.x - c.a.x, vy = c.b.y - c.a.y, vz = c.b.z - c.a.z, L2 = vx * vx + vy * vy + vz * vz || 1e-9;
          const t = Math.max(0, Math.min(1, ((x - c.a.x) * vx + (y - c.a.y) * vy + (z - c.a.z) * vz) / L2));
          const dx = x - c.a.x - vx * t, dy = y - c.a.y - vy * t, dz = z - c.a.z - vz * t, dd = Math.hypot(dx, dy, dz);
          if (dd < R && dd > 1e-5) { const kk = R / dd; x = c.a.x + vx * t + dx * kk; y = c.a.y + vy * t + dy * kk; z = c.a.z + vz * t + dz * kk; }
        }
        if (bInv && bend) {
          tv.set(x, y, z).applyMatrix4(bInv);
          if (tv.y > -0.09 && tv.y < sk.top + 0.01) {
            const ex = tv.x / (TRUNK_R * TORSO_SHAPE.sx), ez = tv.z / (TRUNK_R * TORSO_SHAPE.sz), e = Math.hypot(ex, ez);
            if (e < 1 && e > 1e-5) { tv.x /= e; tv.z /= e; tv.applyMatrix4(bend); x = tv.x; y = tv.y; z = tv.z; }
          }
        }
        P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z;
      }
      for (let j = 1; j <= rings; j++) { const i0 = j * row; P[(i0 + segs) * 3] = P[i0 * 3]!; P[(i0 + segs) * 3 + 1] = P[i0 * 3 + 1]!; P[(i0 + segs) * 3 + 2] = P[i0 * 3 + 2]!; }
    }
  }
  // A coat's tail never steps out under its top: each column is let out along a straight line from the top edge to
  // the widest place it has to reach lower down (the outline round everything below, seen from the waist), so it
  // widens smoothly downward like a real coat's skirt instead of jumping out right under the hem. (Last, after the
  // pushes and the smoothing, which used to make the step again at the sides over the hips; it only ever lets cloth out.)
  if (sk.coat && tw === 0 && !legs[0]?.ragdoll) {
    const P = pos.array as Float32Array, rr: number[] = new Array(sk.rings + 1), dd: number[] = new Array(sk.rings + 1);
    for (let k = 0; k < sk.segs; k++) {
      const bx = base[k * 3]!, bz = base[k * 3 + 2]!, r0b = Math.hypot(bx, bz) || 1e-4, ux = bx / r0b, uz = bz / r0b;
      for (let j = 0; j <= sk.rings; j++) { const i = j * row + k; rr[j] = P[i * 3]! * ux + P[i * 3 + 2]! * uz; dd[j] = sk.top - base[i * 3 + 1]!; }
      const r0 = rr[0]!;
      for (let j = 1; j <= sk.rings; j++) {
        let want = rr[j]!;
        for (let q = j + 1; q <= sk.rings; q++) if (dd[q]! > 1e-4) want = Math.max(want, r0 + (rr[q]! - r0) * (dd[j]! / dd[q]!));
        const i = j * row + k, add = want - rr[j]!;
        if (add > 0) { P[i * 3] = P[i * 3]! + ux * add; P[i * 3 + 2] = P[i * 3 + 2]! + uz * add; if (k === 0) { const e = j * row + sk.segs; P[e * 3] = P[i * 3]!; P[e * 3 + 2] = P[i * 3 + 2]!; } }
      }
    }
  }
  pos.needsUpdate = true;
  sk.mesh.geometry.computeVertexNormals();
  sk.mesh.geometry.computeBoundingSphere();
}
/** The smallest convex outline round a set of points (counter-clockwise; monotone chain). */
function convexHull(p: [number, number][]): [number, number][] {
  const pts = p.slice().sort((u, v) => u[0] - v[0] || u[1] - v[1]);
  const cross = (o: [number, number], a: [number, number], b: [number, number]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [], upper: [number, number][] = [];
  for (const q of pts) { while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop(); lower.push(q); }
  for (let i = pts.length - 1; i >= 0; i--) { const q = pts[i]!; while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}
/** How far from the middle the ray along (dx, dz) leaves a convex outline that holds the middle. */
function rayToHull(h: [number, number][], dx: number, dz: number): number {
  let best = Infinity;
  for (let i = 0; i < h.length; i++) {
    const [px, pz] = h[i]!, [qx, qz] = h[(i + 1) % h.length]!, ex = qx - px, ez = qz - pz;
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-9) continue;
    const t = (px * ez - pz * ex) / den, u = (px * dz - pz * dx) / den;
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t;
  }
  return best === Infinity ? 0 : best;
}
/** A bare leg's and a foot's thickness (the skirt only bulges out where one actually pushes it). */
const LEG = 0.082, FOOT = 0.085;
/** How far past the legs a coat's tail keeps (trouser legs and a dress's slip are on them). */
const COAT_PAD = 0.024;
/** How far up inside the coat's body its tail starts. */
const COAT_TUCK = 0.2;
/**
 * A long coat over a skirt or a dress: once both are fitted for the frame, every point of the coat's tail is kept
 * outside the skirt at the same height and the same angle round (both are 36 columns round, starting at the same
 * place), measured from the middle of that ring of the skirt — so the dress is always under the coat, never through it.
 */
export function layerSkirts(outer: Skirt, inner: Skirt, gap = 0.012) {
  const po = outer.mesh.geometry.attributes["position"] as THREE.BufferAttribute, pi = inner.mesh.geometry.attributes["position"] as THREE.BufferAttribute;
  const ro = outer.segs + 1, ri = inner.segs + 1;
  if (outer.segs !== inner.segs) return;
  const cx: number[] = [], cy: number[] = [], cz: number[] = [];
  for (let j = 0; j <= inner.rings; j++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < inner.segs; k++) { const i = j * ri + k; x += pi.getX(i); y += pi.getY(i); z += pi.getZ(i); }
    cx.push(x / inner.segs); cy.push(y / inner.segs); cz.push(z / inner.segs);
  }
  for (let j = 1; j <= outer.rings; j++) {
    // (The skirt's ring nearest this ring's height on the body, by where both started.)
    const by = outer.base[j * ro * 3 + 1]!, f = (inner.top - by) / inner.len;
    if (f > 1) continue;
    const jj = Math.max(0, Math.round(f * inner.rings)), c = [cx[jj]!, cy[jj]!, cz[jj]!];
    for (let k = 0; k <= outer.segs; k++) {
      const io = j * ro + k, ii = jj * ri + (k % inner.segs);
      const dx = po.getX(io) - c[0]!, dz = po.getZ(io) - c[2]!, d = Math.hypot(dx, dz);
      const need = Math.hypot(pi.getX(ii) - c[0]!, pi.getZ(ii) - c[2]!) + gap;
      if (d > 1e-5 && d < need) { po.setX(io, c[0]! + dx / d * need); po.setZ(io, c[2]! + dz / d * need); }
    }
  }
  // Above where the coat's tail starts the coat's own body covers the skirt: keep the skirt inside the tail's top
  // ring there (a flared skirt's top used to show through the coat's hem at the hips).
  let ox = 0, oz = 0;
  for (let k = 0; k < outer.segs; k++) { ox += po.getX(k); oz += po.getZ(k); }
  ox /= outer.segs; oz /= outer.segs;
  for (let j = 0; j <= inner.rings; j++) {
    const by = inner.base[j * ri * 3 + 1]!;
    if (by < outer.top - 0.005) break;
    for (let k = 0; k <= inner.segs; k++) {
      const ii = j * ri + k, io = k % outer.segs;
      const dx = pi.getX(ii) - ox, dz = pi.getZ(ii) - oz, d = Math.hypot(dx, dz);
      const lim = Math.hypot(po.getX(io) - ox, po.getZ(io) - oz) - gap * 0.6;
      if (d > lim && d > 1e-5 && lim > 0) { pi.setX(ii, ox + dx / d * lim); pi.setZ(ii, oz + dz / d * lim); }
    }
  }
  pi.needsUpdate = true;
  po.needsUpdate = true;
}
/** The trunk's widest layer under a skirt (the top's shell, the skin under it), a hair out. */
const TRUNK_R = R.torso + 0.016 + 0.01;


// ---------- heels ----------
/**
 * How high a shoe's heel is (m) and its look: women's heels and most of their boots stand on slim heels; men's boots
 * and dress shoes on low square ones. A heel lifts the whole body that much and tips the foot toe-down (footPitchOf).
 */
export function heelOf(p: Piece | undefined): { h: number; square: boolean } {
  if (!p) return { h: 0, square: false };
  if (p.kind === "heels") return { h: p.shape.height === "high" ? 0.085 : p.shape.height === "mid" ? 0.05 : 0, square: p.shape.height === "mid" && p.name.includes("block") };
  if (p.kind === "dressShoes") return { h: 0.025, square: true };
  if (p.kind !== "boots") return { h: 0, square: false };
  if (p.section === "men") return { h: /cowboy/.test(p.name) ? 0.045 : 0.032, square: true };
  if (/sheepskin|rain/i.test(p.name)) return { h: 0, square: false };
  if (/cowgirl/.test(p.name)) return { h: 0.05, square: false };
  if (/knee-high|heeled/.test(p.name)) return { h: 0.075, square: false };
  if (/Chelsea/.test(p.name)) return { h: 0.035, square: true };
  return { h: 0.055, square: false };
}
/** Where the shin's round end sits (its bottom cap's centre, shin frame): shoes and socks close round it. */
const ANKLE_Y = -0.441;
/** A heeled shoe's foot: its capsule's radius (its depth under the foot's line) and half its length. */
const footShape = (p: Piece) => p.kind === "boots" ? { rr: 0.082, hl: 0.065 } : p.kind === "dressShoes" ? { rr: 0.0747, hl: 0.065 } : p.kind === "sneakers" ? { rr: 0.0736, hl: 0.065 } : { rr: 0.0713, hl: 0.06 };
/**
 * How far a shoe tips the foot toe-down: exactly enough that the lowest point of its toe stands on the same floor as
 * its heel (h below where a flat shoe's sole stands). The foot turns about the ankle; the toe's lowest point is its
 * front end's round bottom, (0.06 + half its length) along the foot and its radius below.
 */
export function footPitchOf(p: Piece | undefined) {
  const h = heelOf(p).h;
  if (!p || h <= 0) return 0;
  const { rr, hl } = footShape(p);
  return Math.asin(Math.max(0, Math.min(0.95, (h + 0.066 - rr) / (0.06 + hl))));
}
/** The worn shoes' foot tip (for the body's own feet in them). */
export const footPitch = (worn: readonly number[]) => footPitchOf(wornBySlot(worn).shoes);
/** The worn shoes' heel (what Player lifts the body by). */
export const heelLift = (worn: readonly number[]) => heelOf(wornBySlot(worn).shoes).h;

// ---------- shoes and hats (on the shin's end; on the head) ----------
/** What of a shoe is the foot's (turned with the ankle so the sole stays flat on the floor) rather than the leg's
 * (a boot's shaft, a high top, the round collar at the ankle, a sandal's ankle strap). */
const onFoot = (o: THREE.Object3D) => !o.userData["upright"] && (o.position.y <= -SEG.shin + 0.03 || o.position.z > 0.085);
function shoe(p: Piece): THREE.Object3D[] {
  const out = shoeAt(p);
  for (const o of out) if (o.userData["foot"] === undefined) o.userData["foot"] = onFoot(o);
  return out;
}
function shoeAt(p: Piece): THREE.Object3D[] {
  const parts = shoeParts(p), { h, square } = heelOf(p);
  if (h <= 0) return parts;
  // Tipped toe-down about the ankle, the toe's lowest point on the floor (the body is lifted h); a heel under the back
  // from that same floor up into the shoe.
  const th = footPitchOf(p), y = -SEG.shin, pitched = new THREE.Group();
  pitched.position.set(0, y, 0); pitched.rotation.x = th;
  const upright: THREE.Object3D[] = [];
  // (A boot's shaft stays with the shin: only what's at the foot tips.)
  for (const o of parts) { if (!onFoot(o)) { upright.push(o); continue; } o.position.y -= y; pitched.add(o); }
  // The heel stands under the back of the foot: its bottom on the floor, its top inside the shoe's heel (the back
  // end's round bottom), narrower than the shoe there and rounded into it at the top, so nothing sticks out.
  const { rr, hl } = footShape(p), c = Math.cos(th), sn = Math.sin(th), floor = -0.066 - h;
  // (Under the back of the heel: a little behind the round back end's middle, where the foot's own heel is.)
  const back = p.kind === "heels" ? 0.002 : 0.016, zl = 0.06 - hl - back, depth = Math.sqrt(Math.max(0, rr * rr - back * back)) * 0.92;
  const backZ = -depth * sn + zl * c, topY = -depth * c - zl * sn + 0.022, hh = topY - floor;
  const block = square || /block|boot|cowgirl|Chelsea/i.test(p.name) || p.kind === "boots";
  const rTop = square ? 0.05 : block ? 0.033 : 0.024, rBot = square ? 0.046 : block ? 0.028 : 0.008;
  const heelColor = square || p.kind === "boots" ? shade(p.color, -0.35) : shade(p.color, -0.06);
  const hm = solid(heelColor, p.pattern === "leather" || p.pattern === "satin" ? 0.4 : 0.6);
  const heelG = G(`heel${rTop}|${rBot}|${hh.toFixed(3)}`, () => new THREE.CylinderGeometry(rTop, rBot, hh, 24, 1));
  const sx = square ? 1.25 : 1, heel = mesh(heelG, hm, [0, y + floor + hh / 2, backZ], [0, 0, 0], [sx, 1, 1]);
  // (A rounded top where it meets the shoe, the same width, hidden inside the shoe but softening the join.)
  const join = mesh(G(`heelJoin${rTop}`, () => new THREE.SphereGeometry(rTop, 20, 10)), hm, [0, y + topY, backZ], [0, 0, 0], [sx, 0.6, 1]);
  for (const o of [pitched, heel, join]) o.userData["foot"] = true;
  for (const o of upright) o.userData["foot"] = false;
  return [pitched, heel, join, ...upright];
}
function shoeParts(p: Piece): THREE.Object3D[] {
  // (Shoe uppers are their plain colour, no pattern texture: a 64 px pattern on a shoe added nothing, and on some phones
  // the textured upper drew black — white retro court sneakers came out black.)
  const m = clothMat(p, [1, 1], p.color), y = -SEG.shin, out: THREE.Object3D[] = [];
  const soleC = /Retro court/.test(p.name) ? "#c9c9c6" : p.kind === "dressShoes" || p.kind === "heels" ? "#1a1a1d" : /cow(boy|girl)/.test(p.name) ? "#5a3a20" : p.kind === "boots" ? "#2a2420" : p.kind === "sandals" ? (p.name.includes("platform") ? p.color2 ?? "#c9a26a" : "#6a4a2e") : "#f1f0ec";
  const foot = (r: number, len: number, sx = 1, sy = 1) => mesh(capsule(r, len), m, [0, y, 0.06], [Math.PI / 2, 0, 0], [sx, 1, sy]);
  // The sole: the foot's own shape (a flattened capsule just under and round it), never a slab or a platform.
  // (It sits at the very bottom of the shoe and a little narrower, so only its edge shows under it.)
  const sole = (thick: number, wide = 1.04, mat: THREE.Material = solid(soleC, 0.75)) =>
    mesh(capsule(0.074, 0.11), mat, [0, y - 0.072 + thick * 0.5, 0.06], [Math.PI / 2, 0, 0], [wide * 0.88, 1, Math.max(0.12, thick / 0.148)]);
  switch (p.kind) {
    case "sneakers":
      out.push(foot(0.08, 0.13, 1.05, 0.92), sole(/Chunky|platform/i.test(p.name) ? 0.04 : 0.026, 1.08));
      out.push(mesh(box(0.05, 0.006, 0.1), solid(p.color2 ?? "#f4f4f2", 0.8), [0, y + 0.065, 0.1], [-0.35, 0, 0]));
      if (p.shape.height === "high") out.push(mesh(tube(0.085, 0.088, 0.1), m, [0, y + 0.07, 0]));
      break;
    case "boots": {
      const shaft = p.shape.height === "high" ? 0.36 : 0.16;
      out.push(foot(0.082, 0.13));
      out.push(mesh(tube(0.088, 0.09, shaft), m, [0, y + shaft / 2, 0]));
      if (/cow(boy|girl)/.test(p.name)) {
        // Western boots: a pointed toe, a scalloped top and stitched patterns up the shaft.
        const st = solid(p.color2 ?? "#c9a26a", 0.6);
        for (const sd of [-1, 1]) out.push(mesh(ring(0.035, 0.004, Math.PI * 1.4), st, [sd * 0.09, y + 0.2, 0], [0, sd * Math.PI / 2, 0]));
        for (const sd of [-1, 1]) out.push(mesh(box(0.05, 0.05, 0.012), m, [sd * 0.05, y + shaft + 0.01, 0.05], [0, 0, 0]));
      }
      if (p.name.includes("sheepskin")) out.push(mesh(tube(0.095, 0.095, 0.03), solid(p.color2 ?? "#efe6d2", 0.95), [0, y + shaft, 0]));
      break;
    }
    case "sandals": {
      // A thin footbed under the foot, and straps that go right round it: two across the foot, one round the ankle.
      out.push(sole(p.name.includes("platform") ? 0.03 : 0.016, 1.06));
      const strap = (r: number, k: number) => G(`strap${r}|${k}`, () => new THREE.TorusGeometry(r, k, 8, 40));
      // (Round the foot's long axis: the torus lies across it, squeezed to the foot's flat underside.)
      for (const z of [0.03, 0.11]) out.push(mesh(strap(0.074, 0.009), m, [0, y - 0.004, z], [0, 0, 0], [1.04, 0.95, 1]));
      out.push(mesh(strap(0.08, 0.008), m, [0, y + 0.045, 0.0], [Math.PI / 2, 0, 0], [1, 1, 1]));
      break;
    }
    case "flipflops": case "crocs":
      out.push(foot(0.08, 0.13), sole(0.02));
      break;
    case "dressShoes":
      out.push(foot(0.077, 0.13, 1.0, 0.97));
      break;
    case "heels": {
      // (No separate sole: a heeled shoe's thin sole is just its own underside.)
      out.push(foot(0.075, 0.12, 0.97, 0.95));
      break;
    }
  }
  // Round the back and sides of the ankle (the shin's round end), so no skin pokes through where the leg meets the
  // shoe. It stays with the leg, not tipped with the foot.
  if (p.kind === "sneakers" || p.kind === "dressShoes" || p.kind === "heels") {
    // (A low collar up from it gives the shoe a clean, level top edge.)
    const cup = mesh(G("shoeCup", () => new THREE.SphereGeometry(0.0785, 24, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), m, [0, ANKLE_Y, 0]);
    const collar = mesh(G("shoeCollar", () => new THREE.CylinderGeometry(0.0785, 0.0785, 0.02, 24, 1, true)), m, [0, ANKLE_Y + 0.01, 0]);
    cup.userData["upright"] = true; collar.userData["upright"] = true; out.push(cup, collar);
  }
  return out;
}
/** A cowboy hat's brim: an oval ring (wider across than front to back) that stays level at the front and back and
 * curls up on both sides in a smooth curve, rising faster toward its edge; a few millimetres thick, its rim closed. */
function cowboyBrim(): THREE.BufferGeometry {
  const A = 64, R = 12, r0 = 0.15, t = 0.007, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  // Across the brim at each angle it's an arc: flat out of the crown, then curling up — at the sides a U, nearly
  // upright at the edge (CURL rad), so the sides fold up instead of reaching out; front and back stay level and dip
  // a touch. (The arc's length is the brim's width there.)
  const CURL = 1.5;
  const at = (a: number, k: number, top: boolean): [number, number, number] => {
    const side = Math.pow(Math.abs(Math.sin(a)), 1.6), L = 0.11 + 0.025 * side, th = 0.02 + CURL * side, Rc = L / th, phi = th * k;
    const off = top ? t / 2 : -t / 2;
    const rho = r0 + Rc * Math.sin(phi) - Math.sin(phi) * off;
    const lift = Rc * (1 - Math.cos(phi)) + Math.cos(phi) * off - 0.012 * (1 - side) * k * k;
    return [Math.sin(a) * rho, lift, Math.cos(a) * rho * 0.92];
  };
  const grid = (top: boolean) => { const base = pos.length / 3; for (let i = 0; i <= A; i++) for (let j = 0; j <= R; j++) { pos.push(...at((i / A) * Math.PI * 2, j / R, top)); uv.push(i / A * 4, j / R); } return base; };
  const T0 = grid(true), B0 = grid(false), row = R + 1;
  for (let i = 0; i < A; i++) for (let j = 0; j < R; j++) {
    const a = i * row + j, b = (i + 1) * row + j;
    idx.push(T0 + a, T0 + a + 1, T0 + b, T0 + b, T0 + a + 1, T0 + b + 1);
    idx.push(B0 + a, B0 + b, B0 + a + 1, B0 + b, B0 + b + 1, B0 + a + 1);
  }
  // The rim (outer edge) and the inside edge, closing the two faces.
  for (let i = 0; i < A; i++) for (const j of [0, R]) {
    const a = i * row + j, b = (i + 1) * row + j, flip = j === 0;
    if (flip) idx.push(T0 + a, B0 + a, T0 + b, T0 + b, B0 + a, B0 + b); else idx.push(T0 + a, T0 + b, B0 + a, T0 + b, B0 + b, B0 + a);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}

function hat(p: Piece): THREE.Object3D[] {
  const m = clothMat(p, [2, 1]), m2 = p.color2 ? solid(p.color2, 0.7) : solid(shade(p.color, -0.2), 0.7);
  switch (p.shape.style) {
    case "cap": case "snapback": case "trucker":
      return [mesh(sphere(0.15, true), m, [0, 0.03, 0], [0, 0, 0], [1, 0.75, 1]), mesh(G("brim", () => new THREE.CylinderGeometry(0.1, 0.1, 0.012, 20, 1, false, -Math.PI / 2, Math.PI)), p.shape.style === "snapback" ? m2 : m, [0, 0.03, 0.12], [0.1, 0, 0], [1, 1, 1.1]), mesh(sphere(0.014), m2, [0, 0.145, 0])]
        .concat(p.shape.style === "trucker" ? [mesh(sphere(0.152, true), solid(p.color2 ?? "#2d6fb5", 0.8), [0, 0.031, -0.004], [0, Math.PI, 0], [1, 0.74, 0.5])] : []);
    // A beanie hugs the head (a sphere of 0.14 round the head's middle): a cap of that sphere 9 mm out, from the top
    // of the head down to where it sits, and the folded cuff round its bottom following the head's curve.
    case "beanie": return [mesh(G("beanieCap", () => new THREE.SphereGeometry(0.149, 24, 14, 0, Math.PI * 2, 0, Math.acos(0.03 / 0.149))), m),
      mesh(tube(0.129, 0.155, 0.06), m, [0, 0.06, 0])];
    case "bucket": {
      // Sitting a little higher on the head and tipped back (the brim's front up a little).
      const g = new THREE.Group(); g.position.set(0, 0.035, -0.01); g.rotation.x = -0.16;
      g.add(mesh(G("bucketTop", () => new THREE.CylinderGeometry(0.12, 0.155, 0.12, 20)), m, [0, 0.08, 0]), mesh(G("bucketBrim", () => new THREE.CylinderGeometry(0.16, 0.23, 0.05, 24, 1, true)), m, [0, 0.0, 0]));
      return [g];
    }
    case "fedora": return [mesh(G("fedoraTop", () => new THREE.CylinderGeometry(0.12, 0.15, 0.15, 20)), m, [0, 0.11, 0]), mesh(tube(0.152, 0.152, 0.03), m2, [0, 0.05, 0]),
      mesh(G("brim0.25", () => new THREE.CylinderGeometry(0.25, 0.25, 0.012, 28)), m, [0, 0.035, 0])];
    case "cowboy": return [mesh(G("cowboyTop", () => new THREE.CylinderGeometry(0.115, 0.152, 0.16, 24)), m, [0, 0.115, 0], [0, 0, 0], [1, 1, 1.12]),
      // (A crease along the top of the crown.)
      mesh(G("cowboyDent", () => new THREE.CylinderGeometry(0.02, 0.02, 0.17, 10)), m2, [0, 0.196, 0], [Math.PI / 2, 0, 0], [1, 1, 0.9]),
      mesh(tube(0.153, 0.153, 0.03), m2, [0, 0.05, 0], [0, 0, 0], [1, 1, 1.12]),
      mesh(G("cowboyBrim", cowboyBrim), m, [0, 0.03, 0])];
    // (Crown, band and brim all meet at the crown's base: the brim lies flat there, so nothing shows between them.)
    case "sun": return [mesh(sphere(0.15, true), m, [0, 0.03, 0], [0, 0, 0], [1, 0.8, 1]), mesh(tube(0.153, 0.153, 0.03), m2, [0, 0.047, 0]), mesh(G("sunBrim", () => new THREE.CylinderGeometry(0.36, 0.36, 0.01, 32)), m, [0, 0.03, 0])];
    case "beret": return [mesh(sphere(0.17), m, [0.02, 0.09, -0.01], [0, 0, 0.18], [1, 0.38, 1])];
    // (The band is a solid ring with an inside face too, so its far half shows from outside — an open tube's
    // inside faces away and vanishes, as on the store's table.)
    case "visor": return [mesh(G("visorBand", () => new THREE.LatheGeometry([new THREE.Vector2(0.158, -0.025), new THREE.Vector2(0.158, 0.025), new THREE.Vector2(0.151, 0.025), new THREE.Vector2(0.151, -0.025), new THREE.Vector2(0.158, -0.025)].reverse(), 32)), m, [0, 0.05, 0]), mesh(G("visorBrim", () => new THREE.CylinderGeometry(0.11, 0.11, 0.012, 20, 1, false, -Math.PI / 2, Math.PI)), m2, [0, 0.03, 0.13], [0.12, 0, 0])];
    default: return [];
  }
}

/** The ragdoll's parts by index (see Ragdoll PARTS) and how each segment's rig frame sits in its part's middle. */
export const RAGDOLL_SEG: Record<SegKey, { part: number; dy: number }> = {
  // (What's worn at the hips hangs from the torso's part, 0.28 below its middle — the hip joints' height: the hips'
  // own physics body can end up turned right over in a fall (its sideways capsule looks the same either way), which
  // stood a skirt on its head.)
  hips: { part: 1, dy: -0.28 }, torso: { part: 1, dy: -0.28 }, head: { part: 2, dy: 0 },
  thighL: { part: 3, dy: 0.23 }, shinL: { part: 4, dy: 0.23 }, thighR: { part: 5, dy: 0.23 }, shinR: { part: 6, dy: 0.23 },
  armL: { part: 7, dy: 0.15 }, foreL: { part: 8, dy: 0.14 }, armR: { part: 9, dy: 0.15 }, foreR: { part: 10, dy: 0.14 },
};
export const piece = pieceByN;
/** A piece's cloth (pattern tiled `rep` times over its UVs). */
export const clothMaterial = (p: Piece, rep: [number, number]) => clothMat(p, rep);
/** A pair of shoes standing on the origin (side by side, toes to +z), as on a shelf or in a cart. */
export function displayFootwear(p: Piece): THREE.Group {
  const g = new THREE.Group(), lift = SEG.shin + 0.0825 + heelOf(p).h;
  for (const s of [-1, 1]) { const one = new THREE.Group(); for (const o of shoe(p)) one.add(o); one.position.set(s * 0.075, lift, 0); g.add(one); }
  return g;
}
/** A hat sitting on the origin (as on the table, or in a cart). */
export function displayHat(p: Piece): THREE.Group { const g = new THREE.Group(); for (const o of hat(p)) g.add(o); return g; }

// ---------- where the feet meet the floor ----------
const contactCache = new Map<string, readonly (readonly [number, number])[]>();
/**
 * The bottom of the worn shoes (or the bare foot) as points in a shin's frame ([y, z]; the shin's end is at
 * −SEG.shin): back, middle and toe of the sole, or a heel's bottom and the toe. Player puts the lowest of them on the
 * floor every frame, so shoes always stand on it — heels and thick soles lift the body by what they add.
 */
export function soleContacts(worn: readonly number[]): readonly (readonly [number, number])[] {
  const p = wornBySlot(worn).shoes, key = p ? String(p.n) : "-";
  let c = contactCache.get(key);
  if (c) return c;
  const y = -SEG.shin;
  if (!p) c = [0.01, 0.06, 0.11].map((z) => [y - 0.07, z] as const);
  else {
    const { h } = heelOf(p), { rr, hl } = footShape(p);
    if (h > 0) c = [[y - 0.066 - h, 0.06 - hl], [y - 0.066 - h, 0.06 + hl]];
    else { const d = Math.max(rr, 0.072); c = [0.06 - hl, 0.06, 0.06 + hl].map((z) => [y - d, z] as const); }
  }
  contactCache.set(key, c);
  return c;
}
