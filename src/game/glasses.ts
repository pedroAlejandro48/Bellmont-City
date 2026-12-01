// Glasses: 20 pairs (frame style, frame colour, lens tint and how see-through the lenses are) and their 3D model,
// sized for the character's head (a 0.14 m sphere). The model is centred on the bridge, lenses facing +z, temples
// running back along −z to the ears.
import * as THREE from "three";

export type GlassStyle = "round" | "oval" | "square" | "rect" | "wayfarer" | "aviator" | "cateye" | "hexagon" | "rimless" | "shield";
export type Glasses = { n: number; name: string; style: GlassStyle; frame: string; metal: boolean; lens: string; opacity: number; size?: number; price: number };

export const GLASSES: readonly Glasses[] = [
  { n: 272, name: "Black round glasses", style: "round", frame: "#1a1a1c", metal: false, lens: "#ffffff", opacity: 0.12, price: 40 },
  { n: 273, name: "Tortoise round glasses", style: "round", frame: "#6b3f1f", metal: false, lens: "#ffffff", opacity: 0.12, price: 45 },
  { n: 274, name: "Gold round sunglasses", style: "round", frame: "#c9a24a", metal: true, lens: "#2f4a2c", opacity: 0.78, price: 55 },
  { n: 275, name: "Black wayfarer sunglasses", style: "wayfarer", frame: "#141416", metal: false, lens: "#1c1d20", opacity: 0.88, price: 50 },
  { n: 276, name: "Tortoise wayfarers", style: "wayfarer", frame: "#5a3416", metal: false, lens: "#ffffff", opacity: 0.12, price: 45 },
  { n: 277, name: "Gold aviators", style: "aviator", frame: "#d4ad57", metal: true, lens: "#5a3a1e", opacity: 0.75, price: 65 },
  { n: 278, name: "Silver mirrored aviators", style: "aviator", frame: "#c8ccd2", metal: true, lens: "#2d6fd0", opacity: 0.82, price: 70 },
  { n: 279, name: "Black cat-eye glasses", style: "cateye", frame: "#151517", metal: false, lens: "#ffffff", opacity: 0.12, price: 45 },
  { n: 280, name: "Red cat-eye sunglasses", style: "cateye", frame: "#b3202a", metal: false, lens: "#141416", opacity: 0.85, price: 55 },
  { n: 281, name: "White cat-eye sunglasses", style: "cateye", frame: "#f4f2ee", metal: false, lens: "#e38aa8", opacity: 0.5, price: 55 },
  { n: 282, name: "Black square glasses", style: "square", frame: "#18181a", metal: false, lens: "#ffffff", opacity: 0.12, price: 40 },
  { n: 283, name: "Clear square glasses", style: "square", frame: "#dfe6ea", metal: false, lens: "#ffffff", opacity: 0.1, price: 40 },
  { n: 284, name: "Navy rectangle glasses", style: "rect", frame: "#1f2c4c", metal: false, lens: "#ffffff", opacity: 0.12, price: 40 },
  { n: 285, name: "Rimless glasses", style: "rimless", frame: "#c8ccd2", metal: true, lens: "#ffffff", opacity: 0.14, price: 60 },
  { n: 286, name: "Gold oval glasses", style: "oval", frame: "#c9a24a", metal: true, lens: "#ffffff", opacity: 0.12, price: 50 },
  { n: 287, name: "Rose gold oval sunglasses", style: "oval", frame: "#d7a08c", metal: true, lens: "#c76d7e", opacity: 0.55, price: 60 },
  { n: 288, name: "Yellow-tint hexagon glasses", style: "hexagon", frame: "#c9a24a", metal: true, lens: "#f2c94c", opacity: 0.42, price: 55 },
  { n: 289, name: "Black hexagon sunglasses", style: "hexagon", frame: "#151517", metal: true, lens: "#1a1b1e", opacity: 0.86, price: 55 },
  { n: 290, name: "Orange sport shades", style: "shield", frame: "#141416", metal: false, lens: "#ff7a1a", opacity: 0.8, price: 65 },
  { n: 291, name: "Oversized black sunglasses", style: "square", frame: "#141416", metal: false, lens: "#3a2a20", opacity: 0.82, size: 1.28, price: 60 },
];
export const glassesByN = (n: number) => GLASSES.find((g) => g.n === n);

/** Half the head's width where the glasses' arms run (the head is a 0.14 m sphere). */
const HEAD_HALF = 0.142;
/** Where glasses sit on the head (head frame): the bridge just in front of the eyes. */
export const GLASSES_ON: [number, number, number] = [0, 0.015, 0.146];

/** One lens outline (the right lens, centred on its own middle; +x toward the temple). */
function lensShape(style: GlassStyle, k: number, ky: number): THREE.Shape {
  const w = 0.03 * k, h = 0.022 * ky, s = new THREE.Shape();
  const poly = (pts: [number, number][]) => { s.moveTo(pts[0]![0], pts[0]![1]); for (const [x, y] of pts.slice(1)) s.lineTo(x, y); s.closePath(); };
  const rounded = (rw: number, rh: number, r: number) => {
    s.moveTo(-rw + r, -rh); s.lineTo(rw - r, -rh); s.quadraticCurveTo(rw, -rh, rw, -rh + r); s.lineTo(rw, rh - r); s.quadraticCurveTo(rw, rh, rw - r, rh);
    s.lineTo(-rw + r, rh); s.quadraticCurveTo(-rw, rh, -rw, rh - r); s.lineTo(-rw, -rh + r); s.quadraticCurveTo(-rw, -rh, -rw + r, -rh);
  };
  switch (style) {
    case "round": s.absellipse(0, 0, 0.026 * ky, 0.026 * ky, 0, Math.PI * 2, false, 0); break;
    case "oval": s.absellipse(0, 0, w, h * 0.85, 0, Math.PI * 2, false, 0); break;
    case "square": rounded(w, h * 1.05, 0.008 * ky); break;
    case "rect": case "rimless": rounded(w, h * 0.72, 0.006 * ky); break;
    case "wayfarer": s.moveTo(-w, h); s.lineTo(w * 1.08, h * 1.05); s.quadraticCurveTo(w, -h * 0.9, w * 0.4, -h); s.lineTo(-w * 0.55, -h); s.quadraticCurveTo(-w * 0.95, -h * 0.4, -w, h); break;
    case "aviator": s.moveTo(-w * 0.9, h * 0.9); s.lineTo(w, h * 0.95); s.quadraticCurveTo(w * 1.1, -h * 0.5, w * 0.2, -h * 1.25); s.quadraticCurveTo(-w * 0.8, -h * 1.1, -w * 0.95, -h * 0.1); s.quadraticCurveTo(-w * 1.0, h * 0.6, -w * 0.9, h * 0.9); break;
    case "cateye": s.moveTo(-w * 0.95, h * 0.55); s.quadraticCurveTo(0, h * 1.05, w * 1.2, h * 1.35); s.quadraticCurveTo(w * 1.05, -h * 0.6, w * 0.2, -h); s.quadraticCurveTo(-w * 0.9, -h * 0.95, -w * 0.95, h * 0.55); break;
    case "hexagon": poly([[-w * 0.95, 0], [-w * 0.5, h], [w * 0.5, h], [w * 0.95, 0], [w * 0.5, -h], [-w * 0.5, -h]]); break;
    case "shield": rounded(w * 1.15, h * 0.85, 0.012); break;
  }
  return s;
}
/** The same outline grown `d` outward from its middle (the rim's outer edge). */
function grown(shape: THREE.Shape, d: number) {
  const pts = shape.getPoints(48), out = new THREE.Shape();
  pts.forEach((p, i) => { const l = Math.hypot(p.x, p.y) || 1, q = new THREE.Vector2(p.x * (1 + d / l), p.y * (1 + d / l)); if (i) out.lineTo(q.x, q.y); else out.moveTo(q.x, q.y); });
  return out;
}

/** Where the arms meet the frame: a quarter of the lens's height down from its top. */
function armHeight(style: GlassStyle, k: number, ky: number) {
  const b = new THREE.Box2(); for (const p of lensShape(style, k, ky).getPoints(32)) b.expandByPoint(p);
  return b.max.y - (b.max.y - b.min.y) / 4;
}
/** Where an outline crosses the horizontal line at height y (all the x's), or the vertical line at x (all the y's). */
function crossings(pts: THREE.Vector2[], v: number, axis: "x" | "y"): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!, b = pts[(i + 1) % pts.length]!, pa = axis === "y" ? a.y : a.x, pb = axis === "y" ? b.y : b.x;
    if ((pa - v) * (pb - v) > 0 || pa === pb) continue;
    const t = (v - pa) / (pb - pa); out.push(axis === "y" ? a.x + (b.x - a.x) * t : a.y + (b.y - a.y) * t);
  }
  return out;
}
/** The glasses' model: lenses, rims, bridge and temples. */
export function glassesModel(g: Glasses): THREE.Group {
  // (Glasses span most of the face's width: the head is a big round shape, so lenses are drawn 1.4× life size.)
  // (Wide enough to span the face, but no taller than real glasses are on it.)
  const k = (g.size ?? 1) * 1.6, ky = (g.size ?? 1) * 1.08, group = new THREE.Group();
  const armY = armHeight(g.style, k, ky);
  const frameM = new THREE.MeshStandardMaterial({ color: g.frame, metalness: g.metal ? 0.85 : 0.1, roughness: g.metal ? 0.3 : 0.45, transparent: g.n === 283, opacity: g.n === 283 ? 0.55 : 1 });
  const lensM = new THREE.MeshStandardMaterial({ color: g.lens, transparent: true, opacity: g.opacity, roughness: 0.08, metalness: g.opacity > 0.6 ? 0.4 : 0.1, side: THREE.DoubleSide, depthWrite: false });
  // (Everything joins at the lens's real outline: its inner edge gap/2 from the middle — where the bridge meets it —
  // and its outer edge at the arms' height, where the hinge starts.)
  const outline = lensShape(g.style, k, ky).getPoints(64), box = new THREE.Box2().setFromPoints(outline);
  const gap = 0.036, cx = -box.min.x + gap / 2, rimT = g.style === "rimless" ? 0 : g.metal ? 0.0022 : 0.0045;
  const edgeX = Math.max(...crossings(outline, armY, "y"), box.min.x + 0.004);
  const innerYs = crossings(outline, box.min.x + 0.004, "x"), bridgeY = innerYs.length ? (Math.min(...innerYs) + Math.max(...innerYs)) / 2 + 0.003 : 0.006;
  for (const side of [1, -1]) {
    const lens = lensShape(g.style, k, ky), holder = new THREE.Group();
    holder.position.set(side * cx, 0, 0); holder.scale.x = side;
    // The lens, a little curved (it bows out at its middle), and the rim round it.
    const lg = new THREE.ShapeGeometry(lens, 24), pos = lg.attributes["position"] as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.004 - (pos.getX(i) ** 2 + pos.getY(i) ** 2) * 1.6);
    lg.computeVertexNormals(); holder.add(new THREE.Mesh(lg, lensM));
    if (rimT > 0) {
      const ring = grown(lens, rimT); ring.holes.push(new THREE.Path(lens.getPoints(48)));
      holder.add(new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: g.metal ? 0.002 : 0.004, bevelEnabled: false, curveSegments: 24 }), frameM));
      if (g.style === "wayfarer") { const brow = new THREE.Mesh(new THREE.BoxGeometry(0.066 * k, 0.008, 0.006), frameM); brow.position.set(0.002, 0.021 * ky, 0.002); holder.add(brow); }
    }
    group.add(holder);
    // The hinge: from the lens's outer edge out to the side of the head (its full width), so the temple runs straight
    // back from there to the ear without bending.
    const outerX = cx + edgeX - 0.001, side0 = Math.max(outerX, HEAD_HALF) * side;
    if (Math.abs(side0) > outerX + 0.001) { const hinge = new THREE.Mesh(new THREE.BoxGeometry(Math.abs(side0) - outerX + 0.004, g.metal ? 0.004 : 0.008, g.metal ? 0.003 : 0.006), frameM); hinge.position.set(side * (outerX + Math.abs(side0)) / 2, armY, 0.0); group.add(hinge); }
    const tLen = 0.165, temple = new THREE.Mesh(new THREE.CylinderGeometry(g.metal ? 0.0017 : 0.003, g.metal ? 0.0017 : 0.003, tLen, 8), frameM);
    temple.rotation.x = Math.PI / 2; temple.position.set(side0, armY, -tLen / 2);
    group.add(temple);
    // Nose pad.
    if (g.metal) { const pad = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), new THREE.MeshStandardMaterial({ color: "#eef2f4", transparent: true, opacity: 0.7 })); pad.position.set(side * 0.01, -0.012, -0.006); group.add(pad); }
  }
  // The bridge.
  // (Its ends sink 3 mm into each lens's rim, at the middle of the lens's inner edge.)
  const bridge = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(-gap / 2 - 0.003, bridgeY, 0.002), new THREE.Vector3(0, bridgeY + 0.005, 0.006), new THREE.Vector3(gap / 2 + 0.003, bridgeY, 0.002)]), 8, g.metal ? 0.0018 : 0.003, 6), frameM);
  group.add(bridge);
  if (g.style === "aviator") { const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.0013, 0.0013, gap + 0.03, 6), frameM); bar.rotation.z = Math.PI / 2; bar.position.set(0, 0.022, 0.002); group.add(bar); }
  group.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  return group;
}
