// The go-kart helmet: a full-face racing helmet in the kart's colour, worn only while racing (or trying it in the
// catalog). It rides in the worn list as HELMET_BASE + the colour's index in KART_COLORS, so other players' copies of
// you wear it too; it takes the place of any hat, the haircut and glasses (all inside it).
//
// Built round the head's sphere (radius 0.14, its middle at the head group's origin, the face toward +z): a glossy
// shell 0.185 out with the eye port cut from it, a smoked visor over the port on two pivot plates, a soft black liner
// seen through the visor, a rubber rim round the neck opening, a chin vent, a stripe over the top and a small spoiler.

import * as THREE from "three";

/** The kart (and helmet) colours, in order: their index is what's saved and sent. */
export const KART_COLORS = [
  "#1e9be0", "#e23b2e", "#f2c418", "#22a55b", "#ef7d1a", "#8b4bd6", "#ec4f9a", "#101214", "#f4f4f0", "#1f3f9a", "#7fd3e8", "#9aa3ab",
] as const;
export const HELMET_BASE = 7000;
export function helmetOf(worn: readonly number[]): number | null {
  for (const n of worn) if (n >= HELMET_BASE && n < HELMET_BASE + KART_COLORS.length) return n - HELMET_BASE;
  return null;
}
const cache = new Map<string, readonly number[]>();
/** The worn list with the helmet in colour `i` added (the same array back each time for the same inputs). */
export function withHelmet(worn: readonly number[], i: number | null | undefined): readonly number[] {
  if (i === null || i === undefined || i < 0) return worn;
  const key = `${worn.join(",")}|${i}`;
  let w = cache.get(key);
  if (!w) { w = [...worn.filter((n) => helmetOf([n]) === null), HELMET_BASE + (i % KART_COLORS.length)]; cache.set(key, w); if (cache.size > 64) cache.delete(cache.keys().next().value!); }
  return w;
}

const R = 0.185, C = new THREE.Vector3(0, 0.004, -0.006);
/** The eye port: across the front ±PORT_W radians, from TOP_T to BOT_T down from the top (sphere angles). */
const PORT_W = 0.92, TOP_T = 1.17, BOT_T = 1.83, RIM_T = 2.56;
const geos = new Map<string, THREE.BufferGeometry>();
const G = (k: string, f: () => THREE.BufferGeometry) => { let g = geos.get(k); if (!g) { g = f(); g.userData["shared"] = true; geos.set(k, g); } return g; };
const mats = new Map<string, THREE.Material>();
const M = (k: string, f: () => THREE.Material) => { let m = mats.get(k); if (!m) { m = f(); mats.set(k, m); } return m; };

function shellParts(): THREE.BufferGeometry[] {
  const front = Math.PI / 2; // (three's sphere: phi π/2 is +z)
  return [
    G("hTop", () => new THREE.SphereGeometry(R, 40, 12, 0, Math.PI * 2, 0, TOP_T)),
    G("hBand", () => new THREE.SphereGeometry(R, 32, 6, front + PORT_W, Math.PI * 2 - 2 * PORT_W, TOP_T, BOT_T - TOP_T)),
    G("hLow", () => new THREE.SphereGeometry(R, 40, 10, 0, Math.PI * 2, BOT_T, RIM_T - BOT_T)),
  ];
}

/** The helmet for colour `i` (a group to put on the head). */
export function helmetModel(i: number): THREE.Group {
  const color = KART_COLORS[((i % KART_COLORS.length) + KART_COLORS.length) % KART_COLORS.length]!;
  const g = new THREE.Group(); g.position.copy(C); g.name = "helmet";
  const paint = M("paint" + color, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08 }));
  const black = M("black", () => new THREE.MeshStandardMaterial({ color: "#121315", roughness: 0.75 }));
  const liner = M("liner", () => new THREE.MeshStandardMaterial({ color: "#0b0b0c", roughness: 0.95, side: THREE.BackSide }));
  const visor = M("visor", () => new THREE.MeshPhysicalMaterial({ color: "#2a2f36", roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }));
  const stripe = M("stripe" + color, () => new THREE.MeshStandardMaterial({ color: color === "#f4f4f0" ? "#1b1c1f" : "#f4f4f0", roughness: 0.35 }));
  for (const geo of shellParts()) g.add(new THREE.Mesh(geo, paint));
  // The inside: soft and dark (seen through the visor and the neck opening).
  g.add(new THREE.Mesh(G("hLiner", () => new THREE.SphereGeometry(R - 0.012, 32, 16, 0, Math.PI * 2, 0, RIM_T)), liner));
  // The port's edge (a black gasket round the opening).
  const edge = (k: string, f: () => THREE.BufferGeometry) => g.add(new THREE.Mesh(G(k, f), black));
  edge("hPortTop", () => new THREE.SphereGeometry(R + 0.002, 24, 1, Math.PI / 2 - PORT_W, 2 * PORT_W, TOP_T - 0.03, 0.03));
  edge("hPortBot", () => new THREE.SphereGeometry(R + 0.002, 24, 1, Math.PI / 2 - PORT_W, 2 * PORT_W, BOT_T, 0.03));
  // The visor: a wider, slightly larger piece of sphere over the port, on pivot plates by the ears.
  const v = new THREE.Mesh(G("hVisor", () => new THREE.SphereGeometry(R + 0.008, 32, 8, Math.PI / 2 - PORT_W - 0.1, 2 * PORT_W + 0.2, TOP_T - 0.035, BOT_T - TOP_T + 0.06)), visor);
  v.renderOrder = 2; g.add(v);
  for (const s of [-1, 1]) {
    const p = new THREE.Mesh(G("hPivot", () => new THREE.CylinderGeometry(0.026, 0.026, 0.012, 20)), black);
    p.rotation.z = Math.PI / 2; p.position.set(s * (R + 0.004), -0.005, 0.035); g.add(p);
  }
  // The neck opening's rubber rim, the chin vent, a stripe over the top, the spoiler at the back.
  const rimY = R * Math.cos(RIM_T), rimR = R * Math.sin(RIM_T);
  const rim = new THREE.Mesh(G("hRim", () => new THREE.TorusGeometry(rimR, 0.011, 8, 40)), black);
  rim.rotation.x = Math.PI / 2; rim.position.y = rimY; g.add(rim);
  const vent = new THREE.Mesh(G("hVent", () => new THREE.BoxGeometry(0.07, 0.03, 0.02)), black);
  vent.position.set(0, -0.105, 0.15); vent.rotation.x = -0.6; g.add(vent);
  const st = new THREE.Mesh(G("hStripe", () => new THREE.SphereGeometry(R + 0.0015, 6, 24, -0.06, 0.12, 0.05, TOP_T - 0.12)), stripe);
  st.rotation.y = Math.PI / 2; g.add(st);
  const st2 = st.clone(); st2.rotation.y = -Math.PI / 2; g.add(st2);
  const sp = new THREE.Mesh(G("hSpoiler", () => new THREE.BoxGeometry(0.12, 0.016, 0.05)), black);
  sp.position.set(0, 0.07, -0.18); sp.rotation.x = 0.5; g.add(sp);
  g.traverse((o) => { if ((o as THREE.Mesh).isMesh) { o.castShadow = true; o.userData["helmet"] = true; } });
  return g;
}

// ─── The seatbelt ─────────────────────────────────────────────────────────────────────────────────────────────────
// Worn with the helmet (only in a kart in a race): a racing harness — two shoulder straps over the shoulders and down
// the chest to a round cam buckle on the belly, a lap belt round the front of the hips into it, adjusters on each
// strap. Built round the trunk as a round capsule (radius below), put in the trunk's shaped group (squeezed by
// TORSO_SHAPE like the body and the clothes) so it lies just over whatever top is worn.
const BELT_R = 0.176 + 0.032, NECK_R = 0.07 + 0.03, SHOULDER_Y = 0.48, TOP_H = 0.15;
/** The outside of the clothes (+ a little) round the trunk's axis at height y, for the straps to lie on. */
const trunkR = (y: number) => (y <= SHOULDER_Y ? BELT_R : NECK_R + (BELT_R - NECK_R) * Math.sqrt(Math.max(0, 1 - ((y - SHOULDER_Y) / TOP_H) ** 2)));
/** A flat strap along `pts` (width along `side`, thickness out of it): a closed box tube. */
function ribbon(pts: THREE.Vector3[], side: (i: number) => THREE.Vector3, w: number, th: number) {
  const pos: number[] = [], idx: number[] = [];
  const t = new THREE.Vector3(), n = new THREE.Vector3();
  pts.forEach((p, i) => {
    t.subVectors(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!).normalize();
    const s = side(i).clone(); s.addScaledVector(t, -s.dot(t)).normalize();
    n.crossVectors(t, s).normalize();
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { const v = p.clone().addScaledVector(s, a * w / 2).addScaledVector(n, b * th / 2); pos.push(v.x, v.y, v.z); }
  });
  for (let i = 0; i + 1 < pts.length; i++) for (let k = 0; k < 4; k++) {
    const a = i * 4 + k, b = i * 4 + (k + 1) % 4, c = a + 4, d = b + 4;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
/** The harness's pieces (shared geometry and materials), to put in the trunk's shaped group. */
export function harnessModel(): THREE.Object3D[] {
  const web = M("belt", () => new THREE.MeshStandardMaterial({ color: "#1b1c1f", roughness: 0.85, side: THREE.DoubleSide }));
  const red = M("beltRed", () => new THREE.MeshStandardMaterial({ color: "#c8261c", roughness: 0.8, side: THREE.DoubleSide }));
  const steel = M("beltSteel", () => new THREE.MeshStandardMaterial({ color: "#c9ccd1", metalness: 0.85, roughness: 0.3 }));
  const out: THREE.Object3D[] = [], mesh = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.userData["helmet"] = true; out.push(o); return o; };
  const BUCKLE_Y = 0.07;
  for (const sx of [-1, 1]) {
    // Up the front from the buckle (close together) to over the shoulder (apart), over it and down the back into the
    // seat's slots.
    mesh(G(`strap${sx}`, () => {
      const pts: THREE.Vector3[] = [];
      const xAt = (y: number) => sx * (0.04 + 0.05 * Math.min(1, Math.max(0, (y - BUCKLE_Y) / (SHOULDER_Y - BUCKLE_Y))));
      for (let y = BUCKLE_Y + 0.02; y < SHOULDER_Y + TOP_H; y += 0.02) { const x = xAt(y), r = trunkR(y); if (r <= Math.abs(x) + 0.004) break; pts.push(new THREE.Vector3(x, y, Math.sqrt(r * r - x * x))); }
      const x = xAt(SHOULDER_Y), yTop = SHOULDER_Y + TOP_H * Math.sqrt(Math.max(0, 1 - ((Math.abs(x) - NECK_R) / (BELT_R - NECK_R)) ** 2));
      pts.push(new THREE.Vector3(x, yTop + 0.004, 0));
      // (Down the back of the shoulder, then straight back into the seat's harness slot behind it.)
      for (let y = SHOULDER_Y + TOP_H; y > SHOULDER_Y - 0.01; y -= 0.015) { const r = trunkR(y); if (r <= Math.abs(x) + 0.004) continue; pts.push(new THREE.Vector3(x, y, -Math.sqrt(r * r - x * x))); }
      pts.push(new THREE.Vector3(x, SHOULDER_Y - 0.04, -BELT_R - 0.07), new THREE.Vector3(x, SHOULDER_Y - 0.06, -BELT_R - 0.14));
      return ribbon(pts, () => new THREE.Vector3(1, 0, 0), 0.05, 0.005);
    }), red);
    // The adjuster on each shoulder strap (on the chest).
    const ya = 0.3, xa = sx * (0.04 + 0.05 * (ya - BUCKLE_Y) / (SHOULDER_Y - BUCKLE_Y));
    const adj = mesh(G("adjuster", () => new THREE.BoxGeometry(0.058, 0.024, 0.008)), steel);
    adj.position.set(xa, ya, Math.sqrt(BELT_R ** 2 - xa * xa) + 0.006);
    adj.rotation.y = Math.atan2(xa, Math.sqrt(BELT_R ** 2 - xa * xa));
  }
  // The lap belt: round the front of the hips from one side to the other, into the buckle.
  mesh(G("lap", () => {
    const pts: THREE.Vector3[] = [];
    for (let a = -1.45; a <= 1.4501; a += 0.07) pts.push(new THREE.Vector3(Math.sin(a) * (BELT_R + 0.006), 0.0 + 0.04 * Math.cos(a), Math.cos(a) * (BELT_R + 0.006)));
    return ribbon(pts, () => new THREE.Vector3(0, 1, 0), 0.055, 0.005);
  }), red);
  // The anti-submarine strap from under the buckle down between the legs.
  mesh(G("crotch", () => ribbon([new THREE.Vector3(0, BUCKLE_Y, BELT_R + 0.008), new THREE.Vector3(0, 0.0, BELT_R + 0.004), new THREE.Vector3(0, -0.07, BELT_R - 0.03)], () => new THREE.Vector3(1, 0, 0), 0.045, 0.005)), red);
  // The round cam-lock buckle.
  const b = mesh(G("buckle", () => new THREE.CylinderGeometry(0.042, 0.044, 0.016, 28)), steel);
  b.position.set(0, BUCKLE_Y, BELT_R + 0.014); b.rotation.x = Math.PI / 2;
  const cam = mesh(G("cam", () => new THREE.BoxGeometry(0.05, 0.012, 0.006)), web);
  cam.position.set(0, BUCKLE_Y, BELT_R + 0.024);
  return out;
}
