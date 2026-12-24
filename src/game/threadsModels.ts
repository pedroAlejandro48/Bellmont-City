// Threads' things in 3D: each piece as it hangs (real size, on its hanger) — the same model in the hand and laid in
// the cart (a long one folded in half there) — shoes, hats, socks and belts as they sit on shelves and pegs, the
// cart, and the shopping bag.
import * as THREE from "three";
import { pieceByN, type Piece } from "./clothes";
import { glassesByN, glassesModel } from "./glasses";
import { clothMaterial, displayFootwear, displayHat } from "./clothes3d";

/** A garment's outline, flat, hanging from its hanger's hook at (0, 0): its front faces +z. Sizes in metres. */
function outline(p: Piece): { shapes: THREE.Shape[]; len: number; width: number } {
  const s = new THREE.Shape();
  const top = -0.1, k = p.kind, sh = p.shape;
  const tops = (half: number, len: number, sleeve: "none" | "short" | "long") => {
    const y1 = top - len;
    if (sleeve === "none") { s.moveTo(-0.08, top); s.lineTo(-half + 0.04, top - 0.01); s.quadraticCurveTo(-half - 0.01, top - 0.12, -half, top - 0.22); s.lineTo(-half, y1); s.lineTo(half, y1); s.lineTo(half, top - 0.22); s.quadraticCurveTo(half + 0.01, top - 0.12, half - 0.04, top - 0.01); s.lineTo(0.08, top); s.quadraticCurveTo(0, top - 0.08, -0.08, top); return; }
    const sl = sleeve === "short" ? [[-half - 0.15, top - 0.18], [-half - 0.08, top - 0.27], [-half, top - 0.2]] : [[-half - 0.07, top - 0.08], [-half - 0.1, top - 0.6], [-half - 0.01, top - 0.62]];
    s.moveTo(-0.08, top); s.lineTo(-half + 0.02, top - 0.02);
    for (const [x, y] of sl) s.lineTo(x!, y!);
    s.lineTo(-half, y1); s.lineTo(half, y1);
    for (const [x, y] of [...sl].reverse()) s.lineTo(-x!, y!);
    s.lineTo(half - 0.02, top - 0.02); s.lineTo(0.08, top); s.quadraticCurveTo(0, top - 0.07, -0.08, top);
  };
  const legs = (half: number, len: number, wide: number) => {
    const y0 = -0.05, y1 = y0 - len, crotch = y0 - Math.min(0.28, len * 0.6);
    s.moveTo(-half, y0); s.lineTo(half, y0); s.lineTo(half + wide, y1); s.lineTo(0.03 + wide * 0.2, y1); s.lineTo(0, crotch); s.lineTo(-0.03 - wide * 0.2, y1); s.lineTo(-half - wide, y1); s.closePath();
  };
  const skirt = (half: number, len: number, flare: number, y0 = -0.05) => { s.moveTo(-half, y0); s.lineTo(half, y0); s.lineTo(half + flare, y0 - len); s.quadraticCurveTo(0, y0 - len - 0.02, -half - flare, y0 - len); s.closePath(); };
  let len = 0.7, width = 0.5;
  switch (k) {
    case "tshirt": case "polo": case "blouse": case "tank": case "sweater": case "dressShirt": {
      len = sh.crop ? 0.42 : 0.66; const sl = k === "sweater" || k === "dressShirt" ? "long" : (sh.sleeve ?? "short");
      tops(0.23, len, sl); width = sl === "short" ? 0.76 : 0.5; break;
    }
    case "hoodie": case "cardigan": case "jacket": case "suitJacket": len = sh.crop ? 0.46 : sh.length === "thigh" ? 0.82 : 0.7; tops(0.26, len, "long"); width = 0.56; break;
    case "coat": len = 1.02; tops(0.26, len, "long"); width = 0.56; break;
    case "shorts": len = sh.length === "mini" ? 0.32 : 0.46; legs(0.19, len, sh.fit === "wide" ? 0.05 : 0.02); width = 0.46; break;
    case "pants": case "dressPants": len = 1.0; legs(0.19, len, sh.fit === "wide" ? 0.05 : sh.fit === "flared" ? 0.09 : sh.fit === "skinny" ? -0.02 : 0.01); width = 0.5; break;
    case "skirt": len = sh.length === "maxi" ? 0.8 : sh.length === "midi" ? 0.62 : 0.4; skirt(0.18, len, sh.fit === "pencil" ? 0.02 : sh.fit === "flared" ? 0.08 : 0.05); width = 0.46; break;
    case "dress": {
      const body = 0.4; len = sh.length === "maxi" ? 1.25 : 0.88;
      // Bodice (with its sleeves), then the skirt from the waist.
      tops(0.2, body, sh.sleeve ?? "none");
      const sk = new THREE.Shape(); const y0 = top - body + 0.02, flare = sh.fit === "pencil" ? 0.03 : sh.fit === "flared" ? 0.1 : 0.06;
      sk.moveTo(-0.2, y0); sk.lineTo(0.2, y0); sk.lineTo(0.2 + flare, y0 - (len - body)); sk.quadraticCurveTo(0, y0 - (len - body) - 0.02, -0.2 - flare, y0 - (len - body)); sk.closePath();
      return { shapes: [s, sk], len, width: 0.56 };
    }
    default: break;
  }
  return { shapes: [s], len, width };
}

const geoCache = new Map<string, THREE.BufferGeometry>();
/** A piece's hanging model's geometry (and, for the cart, folded in half when longer than the cart). */
export function garmentGeometry(p: Piece, folded = false): THREE.BufferGeometry {
  const key = `${p.n}|${folded}`;
  let g = geoCache.get(key);
  if (g) return g;
  const o = outline(p);
  g = new THREE.ExtrudeGeometry(o.shapes, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1, curveSegments: 6 });
  g.translate(0, 0, -0.007);
  if (folded) {
    // Folded at half its length: the lower half turned up behind the upper one.
    const fold = -0.1 - o.len / 2, pos = g.attributes["position"] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); if (y < fold) { pos.setY(i, 2 * fold - y); pos.setZ(i, -pos.getZ(i) - 0.03); } }
    g.computeVertexNormals();
  }
  g.userData["shared"] = true; g.userData["len"] = folded ? o.len / 2 : o.len; g.userData["width"] = o.width;
  geoCache.set(key, g);
  return g;
}
function mergeGeos(gs: THREE.BufferGeometry[]) {
  const out = new THREE.BufferGeometry(), cat = (name: string, size: number) => { const arr: number[] = []; for (const g of gs) { const a = g.getAttribute(name) as THREE.BufferAttribute; for (let i = 0; i < a.count * size; i++) arr.push(a.array[i]!); } return new THREE.Float32BufferAttribute(arr, size); };
  out.setAttribute("position", cat("position", 3)); out.setAttribute("normal", cat("normal", 3)); out.setAttribute("uv", cat("uv", 2));
  return out;
}
/** Whether a piece is folded in the cart (longer than it is). */
export const foldsInCart = (p: Piece) => (garmentGeometry(p).userData["len"] as number) > 0.9;

/** A piece's material on its flat model (the pattern tiles every ~14 cm, whatever its size). */
export const garmentMaterial = (p: Piece) => clothMaterial(p, [7, 7]);

/** The wire hanger (hook at the origin): one geometry for every garment. */
let hangerGeo: THREE.BufferGeometry | null = null;
export function hangerGeometry() {
  if (hangerGeo) return hangerGeo;
  const parts: THREE.BufferGeometry[] = [];
  const hook = new THREE.TorusGeometry(0.025, 0.003, 4, 10, Math.PI * 1.3); hook.rotateZ(-0.3); hook.translate(0, -0.02, 0); parts.push(hook);
  const stem = new THREE.CylinderGeometry(0.003, 0.003, 0.05, 4); stem.translate(0, -0.065, 0); parts.push(stem);
  for (const s of [-1, 1]) { const arm = new THREE.CylinderGeometry(0.004, 0.004, 0.25, 4); arm.rotateZ(s * 1.1); arm.translate(s * 0.105, -0.135, 0); parts.push(arm); }
  const bar = new THREE.CylinderGeometry(0.004, 0.004, 0.42, 4); bar.rotateZ(Math.PI / 2); bar.translate(0, -0.18, 0); parts.push(bar);
  hangerGeo = mergeGeos(parts.map((g) => g.toNonIndexed()));
  hangerGeo.computeVertexNormals();
  return hangerGeo;
}

/** How thick a pair of socks lies (stacks step by this). */
export const SOCK_THICK = 0.02;

/** A piece that isn't hung (shoes, a hat, socks, a belt) as its own model, at the origin, for a shelf or the cart. */
export function smallModel(p: Piece): THREE.Object3D {
  if (p.slot === "shoes") return displayFootwear(p);
  if (p.slot === "hat") return displayHat(p);
  if (p.slot === "glasses") { const g = glassesByN(p.n); return g ? glassesModel(g) : new THREE.Group(); }
  const g = new THREE.Group(), m = clothMaterial(p, [2, 2]);
  if (p.slot === "tie") {
    // A tie hanging over its bar: the narrow end up over the bar and down behind, the blade hanging in front.
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.5, 0.006), m); blade.position.set(0, -0.26, 0.006); g.add(blade);
    // (The blade ends in a pointed tip: a triangle under its bottom edge, as wide as the blade.)
    const tri = new THREE.Shape(); tri.moveTo(-0.0375, 0); tri.lineTo(0.0375, 0); tri.lineTo(0, -0.05); tri.closePath();
    const tipGeo = new THREE.ExtrudeGeometry(tri, { depth: 0.006, bevelEnabled: false }); tipGeo.translate(0, 0, -0.003);
    const tip = new THREE.Mesh(tipGeo, m); tip.position.set(0, -0.51, 0.006); g.add(tip);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.32, 0.005), m); back.position.set(0, -0.16, -0.006); g.add(back);
    return g;
  }
  if (p.slot === "socks") {
    // A pair lying flat, one sock on the other, folded the shop's way: the leg (folded over once if it's long) and
    // the foot turned out to the side, the toe rounded; a paper band round the leg. Its bottom on y 0, SOCK_THICK tall.
    const sh = new THREE.Shape(), L = 0.11, W = 0.075, F = 0.15, T = 0.07;
    sh.moveTo(-L, -W / 2); sh.lineTo(0, -W / 2); sh.lineTo(0, -T / 2 - 0.035);
    sh.lineTo(F - T / 2, -T / 2 - 0.035); sh.absarc(F - T / 2, -0.035, T / 2, -Math.PI / 2, Math.PI / 2, false);
    sh.lineTo(-0.0, T / 2 - 0.035); sh.lineTo(-0.0, W / 2); sh.lineTo(-L, W / 2); sh.closePath();
    const geo = new THREE.ExtrudeGeometry(sh, { depth: SOCK_THICK - 0.006, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1, curveSegments: 8 });
    geo.rotateX(-Math.PI / 2); geo.translate(-0.02, 0.003, 0);
    const pair = new THREE.Mesh(geo, m); g.add(pair);
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.035, SOCK_THICK + 0.002, W + 0.008), new THREE.MeshStandardMaterial({ color: "#f4efe6" })); band.position.set(-0.08, SOCK_THICK / 2, 0); g.add(band);
  } else {
    // A belt, coiled on its hook, the buckle in front.
    const coil = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.017, 6, 20), m); coil.scale.set(1, 1, 0.3); coil.position.y = -0.09; g.add(coil);
    const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.012), new THREE.MeshStandardMaterial({ color: p.color2 ?? "#c9ccd2", metalness: 0.8, roughness: 0.3 })); buckle.position.set(0, -0.01, 0.02); g.add(buckle);
  }
  return g;
}

/** The shopping cart: a wire basket on a frame with four wheels, the red handle at the back (−z), its front +z. */
export function cartModel(): THREE.Group {
  const g = new THREE.Group(), steel = new THREE.MeshStandardMaterial({ color: "#c9ccd2", metalness: 0.85, roughness: 0.3 });
  const red = new THREE.MeshStandardMaterial({ color: "#d6455d", roughness: 0.5 }), black = new THREE.MeshStandardMaterial({ color: "#1d1d20", roughness: 0.6 });
  const L = 1.05, W = 0.75, floor = 0.42, top = 0.86;
  const bar = (len: number, x: number, y: number, z: number, axis: "x" | "y" | "z") => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, len, 5), steel); if (axis === "x") m.rotation.z = Math.PI / 2; if (axis === "z") m.rotation.x = Math.PI / 2; m.position.set(x, y, z); g.add(m); };
  // The basket: floor grid, the four sides' wires, the top rim.
  for (let i = 0; i <= 6; i++) { bar(L, -W / 2 + (i * W) / 6, floor, 0, "z"); }
  for (let i = 0; i <= 8; i++) bar(W, 0, floor, -L / 2 + (i * L) / 8, "x");
  for (const y of [floor + 0.15, floor + 0.3, top]) { bar(L, -W / 2, y, 0, "z"); bar(L, W / 2, y, 0, "z"); bar(W, 0, y, -L / 2, "x"); bar(W, 0, y, L / 2, "x"); }
  for (let i = 0; i <= 8; i++) for (const s of [-1, 1]) bar(top - floor, s * W / 2, (floor + top) / 2, -L / 2 + (i * L) / 8, "y");
  for (let i = 0; i <= 6; i++) for (const s of [-1, 1]) bar(top - floor, -W / 2 + (i * W) / 6, (floor + top) / 2, s * L / 2, "y");
  // The frame, legs and wheels.
  for (const s of [-1, 1]) for (const e of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, floor - 0.08, 6), steel); leg.position.set(s * (W / 2 - 0.05), (floor + 0.08) / 2, e * (L / 2 - 0.08)); g.add(leg);
    // (The back wheels are fixed; the front ones are casters: a fork that swivels about the leg, the wheel trailing
    // behind it — cartCasters turns them.)
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.035, 14), black); wheel.rotation.z = Math.PI / 2;
    if (e < 0) { wheel.position.set(s * (W / 2 - 0.05), 0.05, e * (L / 2 - 0.08)); g.add(wheel); continue; }
    const caster = new THREE.Group(); caster.name = "caster"; caster.position.set(s * (W / 2 - 0.05), 0, e * (L / 2 - 0.08)); g.add(caster);
    wheel.position.set(0, 0.05, -0.035); caster.add(wheel);
    for (const k of [-1, 1]) { const fork = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.07, 0.05), steel); fork.position.set(k * 0.024, 0.065, -0.02); caster.add(fork); }
  }
  // The handle: posts up from the back corners to a red grip across.
  for (const s of [-1, 1]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.2, 6), steel); post.position.set(s * (W / 2 - 0.02), top + 0.07, -L / 2 - 0.05); post.rotation.x = -0.5; g.add(post); }
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, W - 0.02, 12), red); grip.rotation.z = Math.PI / 2; grip.position.set(0, 1.0, -L / 2 - 0.1); g.add(grip);
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.01), red); sign.position.set(0, top - 0.12, L / 2 + 0.01); g.add(sign);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; } });
  return g;
}

/** Swings a cart model's front casters to `angle` (rad, from straight ahead; casterAngle in threads.ts). */
export function cartCasters(g: THREE.Object3D, angle: number) {
  for (const c of g.children) if (c.name === "caster") c.rotation.y = angle;
}

/** A Threads shopping bag (red paper, rope handles), standing on its bottom at the origin. */
export function bagModel(): THREE.Group {
  // (Turned a quarter round from how it was first made: its wide faces now look left and right of whoever holds it;
  // one white loop handle in the middle of its top.)
  const g = new THREE.Group(), bag = new THREE.Group(), red = new THREE.MeshStandardMaterial({ color: "#d6455d", roughness: 0.85 }), white = new THREE.MeshStandardMaterial({ color: "#f6f2ea", roughness: 0.8 });
  bag.rotation.y = Math.PI / 2; g.add(bag);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.14), red); body.position.y = 0.2; bag.add(body);
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.142), white); band.position.y = 0.28; bag.add(band);
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.007, 6, 16, Math.PI), white); h.position.set(0, 0.4, 0); bag.add(h);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return g;
}
export const piece = pieceByN;
