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
import { SHOULDER, TORSO_SHAPE } from "./CharacterBody";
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
export type Dressed = { parts: Partial<Record<SegKey, THREE.Object3D[]>>; skirts: Skirt[] };
type Skirt = { mesh: THREE.Mesh; base: Float32Array; rings: number; segs: number; top: number; len: number };

export function buildOutfit(worn: readonly number[]): Dressed {
  const by = wornBySlot(worn);
  const parts: Dressed["parts"] = {};
  const put = (k: SegKey, o: THREE.Object3D) => { (parts[k] ??= []).push(o); };
  // What follows the trunk's own shape (squeezed like the body's capsule, TORSO_SHAPE): tops' bodies, the waist, the
  // belt, buttons, prints, lapels, the tie. (Shoulders, collars and necks stay round, like the body's.)
  const shaped: THREE.Object3D[] = [], putS = (o: THREE.Object3D) => { shaped.push(o); };
  const skirts: Skirt[] = [];
  const top = by.dress ?? by.top, outer = by.outer, bottom = by.dress ? null : by.bottom;

  // ---- upper body: a top (or a dress's bodice), then the outerwear over it ----
  const torsoLayer = (p: Piece, grow: number, opts: { sleeve: "none" | "short" | "long"; down: number; open?: boolean; suit?: boolean; hood?: boolean; neck?: string | undefined; cuffUp?: number }) => {
    const m = clothMat(p, [3, 2]);
    const r = R.torso + 0.016 + grow;
    // The body of it follows the torso: straight down the trunk, rounding in over the top of the chest and the back
    // to the neck (a lathe round the body's own axis), open at the front for an open jacket or coat.
    const gapAt = opts.suit ? suitGap : openGap, gap = opts.open ? gapAt(0.2) : 0;
    putS(mesh(opts.open ? openShell(r, opts.down, grow, opts.suit) : shell(r, opts.down, grow, 0), m));
    // Over the shoulders: the shoulder line's own capsule a little bigger — one across for a closed top, one over each
    // shoulder for an open one (open at the front of the neck), close to the body so the shoulders stay square.
    const sr = SHOULDER.r + 0.014 + grow * 0.5;
    if (!opts.open) put("torso", mesh(capsule(sr, SHOULDER.len), m, [0, 0.55, 0], [0, 0, Math.PI / 2], [1, 1, 0.9]));
    else {
      for (const sd of [-1, 1]) put("torso", mesh(capsule(sr, 0.06), m, [sd * (SHOULDER.len / 2 - 0.015), 0.55, -0.008], [0, 0, Math.PI / 2], [1, 1, 0.86]));
      // (And straight across the back between them, over the top to the front of the neck's base, so the back runs
      // straight up to the collar instead of dipping in a V between the two shoulders.)
      put("torso", mesh(backYoke(sr), m, [0, 0.55, -0.008], [0, 0, Math.PI / 2], [1, 1, 0.86]));
    }
    // Sleeves: from the shoulder (a ball over the joint) down the arm; long ones over the elbow to the wrist.
    if (opts.sleeve !== "none") for (const s of ["L", "R"] as const) {
      put(`arm${s}`, mesh(sphere(R.arm + 0.022 + grow), m));
      if (opts.sleeve === "short") put(`arm${s}`, cuff(0.082 + grow, 0.078 + grow, 0, 0.14, m));
      else {
        // Down the upper arm and over the elbow; the forearm's sleeve is an open tube that stops at the wrist, so the
        // hand (the forearm's rounded end) stays out.
        put(`arm${s}`, limb(R.arm + 0.014 + grow, 0, SEG.arm, m));
        put(`fore${s}`, mesh(sphere(R.fore + 0.016 + grow), m));
        put(`fore${s}`, cuff(R.fore + 0.016 + grow, R.fore + 0.014 + grow, 0, SEG.fore - 0.07 - (opts.cuffUp ?? 0), m));
      }
    }
    // The neck.
    const n = opts.neck;
    if (opts.hood) put("torso", mesh(sphere(0.15, true), m, [0, 0.63, -0.1], [-1.9, 0, 0], [1, 1.1, 0.9]));
    else if (n === "turtle") put("torso", mesh(tube(0.08, 0.085, 0.1), m, [0, 0.64, 0]));
    else if (n === "collar" || n === "lapel") {
      const cm = clothMat(p, [1, 1]);
      if (!opts.open) put("torso", mesh(shirtCollar(), cm));
      else if (opts.suit) put("torso", mesh(suitCollar(), cm));
      if (n === "lapel") for (const sd of [-1, 1]) putS(lapel(r, grow, sd, clothMat(p, [1, 1], shade(p.color, -0.12)), !!opts.suit));
    }
    if (n === "zip" || opts.open === false) {/* (closed) */}
    return r;
  };
  let chestR = R.torso;
  if (top) {
    const s = top.shape, sleeve = top.slot === "dress" ? (s.sleeve ?? "none") : (s.sleeve ?? "short");
    chestR = torsoLayer(top, 0, { sleeve, down: s.crop ? 0.3 : top.slot === "dress" ? 0.06 : 0.0, neck: s.neck });
    // Buttons down a shirt's placket; a print on a graphic tee's chest.
    // (A tie covers a dress shirt's buttons.)
    if ((top.kind === "dressShirt" && !by.tie) || top.kind === "polo") for (let i = 0; i < (top.kind === "polo" ? 2 : 5); i++) putS(mesh(sphere(0.008), solid(shade(top.color, -0.3)), [0, 0.52 - i * 0.09, chestR + 0.004]));
    if (top.shape.print) putS(printPlane(top, chestR));
  }
  if (outer) {
    const s = outer.shape;
    const down = s.length === "knee" || s.length === "thigh" ? -0.02 : outer.shape.crop ? 0.25 : -0.04;
    // (Jackets, coats, suit jackets and cardigans hang open, so what's under them shows; hoodies stay closed unless
    // made open.)
    const open = !!s.open || outer.kind === "cardigan" || outer.kind === "jacket" || outer.kind === "coat" || outer.kind === "suitJacket";
    // A suit jacket (and any lapelled jacket) is cut like one: buttoned at the waist, the V of its lapels up to the
    // neck, a little cutaway below the button, down over the seat, and the shirt's cuff showing past its sleeves.
    const suit = outer.kind === "suitJacket" || s.neck === "lapel";
    const r = torsoLayer(outer, 0.018, { sleeve: "long", down: suit ? -0.12 : down, open, suit, hood: s.neck === "hood", neck: s.neck === "hood" ? undefined : s.neck, ...(suit ? { cuffUp: 0.035 } : {}) });
    if (suit) putS(mesh(sphere(0.011), solid(shade(outer.color, -0.45), 0.3), [-Math.sin(suitGap(0.2) / 2) * (r + 0.004) - 0.012, 0.19, Math.cos(suitGap(0.2) / 2) * (r + 0.004)]));
    if (!open && s.neck === "zip") putS(mesh(box(0.008, 0.6, 0.006), solid("#c9ccd2", 0.3, 0.7), [0, 0.26, r + 0.004]));
    // Down past the hips: a coat's skirt (thigh or knee long) moves with the legs.
    if (s.length === "thigh" || s.length === "knee") skirts.push(makeSkirt(outer, r + 0.01, s.length === "knee" ? 0.62 : 0.32, 0.06, "straight", put));
  }

  // ---- lower body ----
  if (bottom) {
    const s = bottom.shape, m = clothMat(bottom, [2, 3]);
    if (bottom.kind === "skirt") {
      // (A maxi ends just above the feet; a midi below the knee.)
      const len = s.length === "maxi" ? 0.76 : s.length === "midi" ? 0.58 : 0.26;
      skirts.push(makeSkirt(bottom, R.torso + 0.02, len, 0.06, s.fit ?? "a-line", put));
    } else {
      // The waist and seat: one straight piece round the bottom of the trunk (its own shape) down to the crotch, as
      // wide as the two legs together, so the waist runs straight down into the trouser legs.
      // (Just inside a top's hem, so a shirt hangs over the waistband instead of fighting it.)
      putS(mesh(G("seat", () => new THREE.CylinderGeometry(R.torso + 0.011, R.torso + 0.011, 0.16, 24)), m, [0, 0.01, 0]));
      putS(mesh(G("seatBase", () => new THREE.CircleGeometry(R.torso + 0.011, 24)), m, [0, -0.07, 0], [Math.PI / 2, 0, 0]));
      const wide = s.fit === "wide" ? 0.03 : s.fit === "cargo" ? 0.014 : s.fit === "skinny" ? -0.006 : 0.006;
      const shortLen = s.length === "mini" ? 0.14 : s.length === "above" ? 0.26 : null;
      for (const L of ["L", "R"] as const) {
        if (shortLen !== null) {
          put(`thigh${L}`, cuff(R.thigh + 0.013 + wide * 0.5, R.thigh + 0.016 + wide, 0, shortLen, m));
        } else {
          put(`thigh${L}`, limb(R.thigh + 0.013 + wide * 0.6, 0, SEG.thigh, m));
          const flare = s.fit === "flared" ? 0.05 : s.fit === "wide" ? 0.02 : 0;
          put(`shin${L}`, mesh(sphere(R.shin + 0.016 + wide * 0.6), m));
          put(`shin${L}`, cuff(R.shin + 0.014 + wide * 0.6, R.shin + 0.016 + wide * 0.6 + flare, 0, SEG.shin - 0.02, m));
          if (s.fit === "jogger") put(`shin${L}`, mesh(tube(R.shin + 0.018, R.shin + 0.018, 0.04), solid(shade(bottom.color, -0.2), 0.8), [0, -SEG.shin + 0.05, 0]));
          if (bottom.kind === "dressPants") put(`shin${L}`, mesh(box(0.004, SEG.shin - 0.06, 0.004), solid(shade(bottom.color, -0.25)), [0, -SEG.shin / 2, R.shin + 0.02]));
        }
        if (s.fit === "cargo") put(`thigh${L}`, mesh(box(0.07, 0.1, 0.03), m, [L === "L" ? 0.075 : -0.075, -0.2, 0], [0, L === "L" ? Math.PI / 2 : -Math.PI / 2, 0]));
      }
    }
  }
  if (by.dress) {
    const s = by.dress.shape;
    skirts.push(makeSkirt(by.dress, chestR + 0.01, s.length === "maxi" ? 0.84 : 0.34, 0.14, s.fit ?? "a-line", put));
  }

  // ---- socks, shoes, belt, hat ----
  if (by.socks) {
    const sk = by.socks, m = clothMat(sk, [2, 2]), h = sk.shape.height === "ankle" ? 0.07 : sk.shape.height === "crew" ? 0.17 : sk.shape.height === "knee" ? 0.38 : 0.44;
    for (const L of ["L", "R"] as const) {
      put(`shin${L}`, cuff(R.shin + 0.006, R.shin + 0.008, SEG.shin - h, SEG.shin + 0.01, m));
      put(`shin${L}`, mesh(capsule(0.074, 0.1), m, [0, -SEG.shin, 0.06], [Math.PI / 2, 0, 0]));
      if (sk.shape.height === "thigh") put(`thigh${L}`, cuff(R.thigh + 0.006, R.thigh + 0.006, SEG.thigh - 0.18, SEG.thigh + 0.02, m));
    }
  }
  if (by.shoes) for (const L of ["L", "R"] as const) for (const o of shoe(by.shoes)) put(`shin${L}`, o);
  if (by.belt && bottom && bottom.kind !== "skirt") {
    const b = by.belt;
    putS(mesh(ring(R.torso + 0.024, 0.012), clothMat(b, [8, 1]), [0, 0.07, 0], [Math.PI / 2, 0, 0], [1, 1, 2]));
    putS(mesh(box(0.05, 0.04, 0.012), solid(b.color2 ?? "#c9ccd2", 0.3, 0.8), [0, 0.07, R.torso + 0.036]));
  }
  if (by.hat) for (const o of hat(by.hat)) put("head", o);
  // A tie: knotted at the collar, down the shirt's front (over the shirt, under a jacket).
  if (by.tie) { const t = tie(by.tie); putS(t.blade); put("torso", t.knot); }
  if (shaped.length) { const g = new THREE.Group(); g.scale.set(TORSO_SHAPE.sx, 1, TORSO_SHAPE.sz); for (const o of shaped) g.add(o); put("torso", g); }
  return { parts, skirts };
}

/** The back half of the shoulder line's cylinder (axis along local y, turned across by the caller), from just in
 * front of the top round the back to underneath: an open top's yoke between its two shoulder caps. */
function backYoke(r: number) {
  return G(`yoke${r}`, () => new THREE.CylinderGeometry(r, r, SHOULDER.len - 0.03, 20, 1, true, Math.PI * 0.42, Math.PI * 1.08));
}
/** A shirt collar: one piece round the neck — the band standing up round it (meeting at the front), turned down over
 * itself all the way round and lying on the shoulders at the back, its two points coming down and out at the front. */
function shirtCollar() {
  // (Low on the neck: the band only 4 cm tall, so most of the neck still shows above it.)
  return collarGeo("shirtCollar", [[0.077, 0.58], [0.078, 0.622], [0.083, 0.629], [0.098, 0.597]], 0.34, 1);
}
/** A suit jacket's collar: the same height as a shirt's, just outside it (so it covers the shirt's at the back and
 * sides), its ends meeting the tops of the lapels at the front. */
function suitCollar() {
  return collarGeo("suitCollar", [[0.087, 0.572], [0.089, 0.628], [0.096, 0.637], [0.114, 0.592]], Math.PI * 0.62, 0.25);
}
/** A collar round the neck from rows [radius, height] (the band's foot, its top, the fold, the turned edge), open by
 * `gap` at the front; `points` brings the turned edge down into points at the front. */
function collarGeo(key: string, rows: [number, number][], gap: number, points: number) {
  return G(key, () => {
    const S = 40, n = rows.length, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= S; j++) {
      const a = gap / 2 + (j / S) * (Math.PI * 2 - gap), d = Math.min(a, Math.PI * 2 - a), sd = a < Math.PI ? 1 : -1;
      // f: 1 at the front edge, 0 from ~50° round (the points).
      const f = Math.max(0, Math.min(1, 1 - (d - gap / 2) / 0.85)), ff = f * f * points;
      rows.forEach(([r, y], i) => {
        const last = i === n - 1, rr = last ? r + 0.012 * ff : r, yy = last ? y - 0.065 * ff : y, b = last ? a + sd * 0.42 * ff : a;
        pos.push(Math.sin(b) * rr, yy, Math.cos(b) * rr); uv.push(j / S, i / (n - 1));
      });
    }
    for (let j = 0; j < S; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  });
}
/** The profile of a top's body (radius by height, from the hem `y0` up to the neck). */
function shellProfile(r: number, y0: number, grow: number): [number, number][] {
  // (Full width up to the shoulder line, then turning in sharply to the neck, so the back runs straight up to the
  // collar instead of doming up in a point between the shoulders.)
  return [[r + 0.004, y0], [r + 0.002, (y0 + 0.4) / 2], [r, 0.4], [r, 0.48], [r * 0.97, 0.53], [r * 0.88, 0.57], [r * 0.7, 0.6], [r * 0.5, 0.615], [0.08 + grow * 0.6, 0.625]];
}
/** How wide an open jacket's front opening is at height y (radians round the body): narrow where it buttons, widening
 * up the chest into a V that's open right to the neck. */
const openGap = (y: number) => { const k = Math.max(0, Math.min(1, (y - 0.24) / 0.36)); return Math.PI * (0.2 + 0.55 * k * k); };
/** A suit jacket's front: buttoned (nearly closed) at the waist button (y 0.2), its lapels opening in a straight V
 * to the neck, and a slight cutaway below the button down to the hem. */
const suitGap = (y: number) => y < 0.2 ? Math.PI * (0.05 + (0.2 - y) * 0.45) : Math.PI * (0.05 + Math.min(1, (y - 0.2) / 0.4) * 0.6);
/** An open jacket's body: like shell, but the front opening follows openGap, so it's a V from the neck down. */
function openShell(r: number, y0: number, grow: number, suit = false) {
  const gapOf = suit ? suitGap : openGap;
  return G(`oshell${r}|${y0}|${grow}|${suit}`, () => {
    // (Extra rings up the chest so the V's edges are straight.)
    const prof = shellProfile(r, y0, grow), rings: [number, number][] = [];
    for (let i = 0; i < prof.length - 1; i++) { const [ra, ya] = prof[i]!, [rb, yb] = prof[i + 1]!, n = ya >= 0.1 ? 4 : 2; for (let k = 0; k < n; k++) rings.push([ra + (rb - ra) * (k / n), ya + (yb - ya) * (k / n)]); }
    rings.push(prof[prof.length - 1]!);
    const S = 28, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    rings.forEach(([rr, y], i) => { const g = gapOf(y); for (let j = 0; j <= S; j++) { const a = g / 2 + (j / S) * (Math.PI * 2 - g); pos.push(Math.sin(a) * rr, y, Math.cos(a) * rr); uv.push(j / S, i / (rings.length - 1)); } });
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
  });
}
/** Where a top's surface is at height y (its profile's radius), for things laid on it. */
function surfaceAt(r: number, grow: number, y: number) {
  const prof = shellProfile(r, -0.2, grow);
  for (let i = 0; i < prof.length - 1; i++) { const [ra, ya] = prof[i]!, [rb, yb] = prof[i + 1]!; if (y <= yb) return ra + (rb - ra) * ((y - ya) / (yb - ya)); }
  return prof[prof.length - 1]![0];
}
/** A lapel: a flat strip lying along one edge of the V (side sd), turned out over the jacket's front — on a suit it
 * runs from the button to the collarbone, wide and pointed out at the top. */
function lapel(r: number, grow: number, sd: number, m: THREE.Material, suit: boolean) {
  const gapOf = suit ? suitGap : openGap, y0 = suit ? 0.2 : 0.27, y1 = suit ? 0.58 : 0.57;
  const edge = (y: number) => { const a = gapOf(y) / 2, rr = surfaceAt(r, grow, y) + 0.003; return new THREE.Vector3(sd * Math.sin(a) * rr, y, Math.cos(a) * rr); };
  // (A strip of quads along the edge: its inner side on the edge, its outer side turned out over the front, widening
  // toward the top.)
  const N = 10, pos: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const y = y0 + (y1 - y0) * (i / N), e = edge(y), w = (suit ? 0.02 : 0.018) + (suit ? 0.045 : 0.03) * Math.sin(Math.min(1, (i / N) * 1.15) * Math.PI * 0.5);
    const a = gapOf(y) / 2 + w / Math.max(0.05, surfaceAt(r, grow, y)), rr = surfaceAt(r, grow, y) + 0.006;
    pos.push(e.x, e.y, e.z + 0.002, sd * Math.sin(a) * rr, y, Math.cos(a) * rr);
  }
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  const o = new THREE.Mesh(g, m); o.castShadow = true; return o;
}
/** A tie: the knot at the collar and the blade down the middle of the shirt's front to the waist, pointed at the
 * tip, lying on the shirt (its surface plus a few millimetres). */
function tie(p: Piece): { blade: THREE.Object3D; knot: THREE.Object3D } {
  const m = clothMat(p, [1, 4]), r = R.torso + 0.016, N = 12, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const top = 0.575, tip = 0.17;
  for (let i = 0; i <= N; i++) {
    const k = i / N, y = top + (tip - top) * k, w = 0.016 + 0.024 * k, z = surfaceAt(r, 0, y) + 0.005;
    pos.push(-w, y, z, w, y, z); uv.push(0, k, 1, k);
  }
  const last = (N + 1) * 2; pos.push(0, tip - 0.035, surfaceAt(r, 0, tip) + 0.005); uv.push(0.5, 1.1);
  for (let i = 0; i < N; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  idx.push(last - 2, last - 1, last);
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const blade = new THREE.Mesh(g, m); blade.castShadow = true;
  // The knot at the collar's height, between its two points (in the neck's own round space, not the trunk's).
  const knot = mesh(G("tieKnot2", () => new THREE.CylinderGeometry(0.03, 0.019, 0.055, 12)), m, [0, 0.6, 0.086], [0.3, 0, 0], [1, 1, 0.7]);
  return { blade, knot };
}

/** A top's body: a lathe round the torso's axis from the hem (y0) up — straight down the trunk, then rounding in over
 * the chest and back to the neck — open by `gap` (radians) at the front. */
function shell(r: number, y0: number, grow: number, gap: number) {
  return G(`shell${r}|${y0}|${grow}|${gap}`, () => {
    const pts = shellProfile(r, y0, grow).map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 28, gap / 2, Math.PI * 2 - gap);
  });
}

/** A printed graphic on the chest (its own small picture on a plane just off the shirt). */
function printPlane(p: Piece, r: number) {
  const cv = document.createElement("canvas"); cv.width = cv.height = 64;
  const g = cv.getContext("2d")!, c2 = p.color2 ?? "#ffffff";
  g.fillStyle = c2; g.strokeStyle = c2;
  if (p.shape.print === "sun") { g.beginPath(); g.arc(32, 28, 14, 0, 7); g.fill(); g.fillRect(8, 46, 48, 4); }
  else if (p.shape.print === "city") { g.fillRect(8, 40, 48, 14); [[10, 22], [20, 14], [30, 26], [40, 18], [48, 28]].forEach(([x, h]) => g.fillRect(x!, 40 - h!, 8, h!)); }
  else if (p.shape.print === "butterfly") { g.beginPath(); g.ellipse(22, 28, 12, 16, -0.4, 0, 7); g.ellipse(42, 28, 12, 16, 0.4, 0, 7); g.fill(); }
  else { g.font = "bold 30px Arial"; g.textAlign = "center"; g.fillText(p.shape.print ?? "", 32, 44); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  const o = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9 }));
  o.position.set(0, 0.33, r + 0.004);
  return o;
}

/**
 * A skirt (or a dress's, a coat's): a flared tube from the waist (hips frame) down `len`, its rings reshaped every
 * frame (fitSkirt) to stay outside both legs, whatever they do.
 */
function makeSkirt(p: Piece, rTop: number, len: number, top: number, fit: string, put: (k: SegKey, o: THREE.Object3D) => void): Skirt {
  const rings = 10, segs = 28;
  // (Hanging nearly straight: only a slight widening to the hem.)
  const flare = fit === "pencil" || fit === "straight" ? 0.015 : fit === "flared" ? 0.07 : fit === "pleated" ? 0.05 : 0.035;
  const g = new THREE.CylinderGeometry(rTop, rTop + flare, len, segs, rings, true);
  g.translate(0, top - len / 2, 0);
  const m = new THREE.Mesh(g, clothMat(p, [3, 2])); m.castShadow = true; m.receiveShadow = true;
  if (fit === "pleated") { const pos = g.attributes["position"] as THREE.BufferAttribute; for (let i = 0; i < pos.count; i++) { const a = Math.atan2(pos.getZ(i), pos.getX(i)), k = 1 + 0.035 * Math.sign(Math.sin(a * 12)); pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k); } }
  put("hips", m);
  // (A waistband over the top edge.)
  put("hips", mesh(tube(rTop + 0.004, rTop + 0.004, 0.05), clothMat(p, [3, 1]), [0, top - 0.02, 0]));
  return { mesh: m, base: Float32Array.from((g.attributes["position"] as THREE.BufferAttribute).array as Float32Array), rings, segs, top, len };
}

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), inv = new THREE.Matrix4();
/**
 * Reshapes a skirt for where the legs are now: each ring (at its height below the waist) is pushed out wherever a
 * leg — the thigh, then the shin — passes nearer its edge than the leg's own thickness, so no leg ever pokes through.
 * hips/thighs/shins are the objects the skirt and the legs hang from (rig groups, or the ragdoll's parts).
 */
export function fitSkirt(sk: Skirt, hips: THREE.Object3D, legs: { thigh: THREE.Object3D; shin: THREE.Object3D; ragdoll?: boolean }[]) {
  hips.updateWorldMatrix(true, false);
  inv.copy(hips.matrixWorld).invert();
  // Each leg as two segments (hip → knee → ankle) in the hips' frame.
  const segs: [THREE.Vector3, THREE.Vector3][] = [];
  for (const l of legs) {
    l.thigh.updateWorldMatrix(true, false); l.shin.updateWorldMatrix(true, false);
    const half = (o: THREE.Object3D, y: number) => o.localToWorld(tmpA.set(0, y, 0)).applyMatrix4(inv).clone();
    const hip = l.ragdoll ? half(l.thigh, 0.23) : half(l.thigh, 0), knee = l.ragdoll ? half(l.thigh, -0.23) : half(l.shin, 0), ankle = l.ragdoll ? half(l.shin, -0.23) : half(l.shin, -0.46);
    segs.push([hip, knee], [knee, ankle]);
  }
  const pos = sk.mesh.geometry.attributes["position"] as THREE.BufferAttribute, base = sk.base;
  const LEG = 0.1;
  for (let i = 0; i < pos.count; i++) {
    const bx = base[i * 3]!, by = base[i * 3 + 1]!, bz = base[i * 3 + 2]!;
    const r0 = Math.hypot(bx, bz) || 1e-4, dx = bx / r0, dz = bz / r0;
    let r = r0;
    for (const [a, b] of segs) {
      // Where this segment crosses the ring's height (if it does), pushed out along the ring's direction.
      const lo = Math.min(a.y, b.y) - 0.04, hi = Math.max(a.y, b.y) + 0.04;
      if (by < lo || by > hi) continue;
      const k = Math.abs(b.y - a.y) < 1e-4 ? 0 : Math.max(0, Math.min(1, (by - a.y) / (b.y - a.y)));
      tmpB.lerpVectors(a, b, k);
      const along = tmpB.x * dx + tmpB.z * dz, side = Math.abs(tmpB.x * -dz + tmpB.z * dx);
      if (side < LEG + 0.04) r = Math.max(r, along + Math.sqrt(Math.max(0, (LEG + 0.04) ** 2 - side * side)) + 0.01);
    }
    pos.setXYZ(i, dx * r, by, dz * r);
  }
  pos.needsUpdate = true;
  sk.mesh.geometry.computeVertexNormals();
  sk.mesh.geometry.computeBoundingSphere();
}

// ---------- heels ----------
/**
 * How high a shoe's heel is (m) and its look: women's heels and most of their boots stand on slim heels; men's boots
 * and dress shoes on low square ones. A heel lifts the whole body that much and tips the foot toe-down (heelPitch).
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
export const heelPitch = (h: number) => Math.asin(Math.min(0.9, h / 0.2));
/** The worn shoes' heel (what Player lifts the body by). */
export const heelLift = (worn: readonly number[]) => heelOf(wornBySlot(worn).shoes).h;

// ---------- shoes and hats (on the shin's end; on the head) ----------
function shoe(p: Piece): THREE.Object3D[] {
  const parts = shoeParts(p), { h, square } = heelOf(p);
  if (h <= 0) return parts;
  // Tipped toe-down about the ankle, the toe still on the floor (the body is lifted h); a heel under the back from
  // the floor up to the sole.
  const th = heelPitch(h), y = -SEG.shin, pitched = new THREE.Group();
  pitched.position.set(0, y, 0); pitched.rotation.x = th;
  const upright: THREE.Object3D[] = [];
  // (A boot's shaft stays with the shin: only what's at the foot tips.)
  for (const o of parts) { if (o.position.y > y + 0.03) { upright.push(o); continue; } o.position.y -= y; pitched.add(o); }
  const heelTop = -0.0825 * Math.cos(th) + 0.05 * Math.sin(th), floor = -0.0825 - h, hh = heelTop - floor;
  const hw = square ? 0.075 : 0.026, hd = square ? 0.07 : 0.03;
  const heel = mesh(box(hw, hh, hd), solid(square ? "#2a2420" : shade(p.color, -0.2), 0.45), [0, y + floor + hh / 2, square ? -0.03 : -0.045]);
  return [pitched, heel, ...upright];
}
function shoeParts(p: Piece): THREE.Object3D[] {
  const m = clothMat(p, [1, 1]), y = -SEG.shin, out: THREE.Object3D[] = [];
  const soleC = p.kind === "dressShoes" || p.kind === "heels" ? "#1a1a1d" : p.kind === "crocs" ? shade(p.color, -0.1) : "#f1f0ec";
  const foot = (r: number, len: number, sx = 1, sy = 1) => mesh(capsule(r, len), m, [0, y, 0.06], [Math.PI / 2, 0, 0], [sx, 1, sy]);
  switch (p.kind) {
    case "sneakers":
      out.push(foot(0.08, 0.13, 1.05, 0.92), mesh(box(0.15, 0.03, 0.3), solid(soleC, 0.8), [0, y - 0.06, 0.065]));
      out.push(mesh(box(0.05, 0.006, 0.1), solid(p.color2 ?? "#f4f4f2", 0.8), [0, y + 0.065, 0.1], [-0.35, 0, 0]));
      if (p.shape.height === "high") out.push(mesh(tube(0.085, 0.088, 0.1), m, [0, y + 0.07, 0]));
      if (p.name.includes("platform") || p.name.includes("Chunky")) out.push(mesh(box(0.155, 0.035, 0.31), solid(soleC, 0.8), [0, y - 0.085, 0.065]));
      break;
    case "boots": {
      const shaft = p.shape.height === "high" ? 0.36 : 0.16;
      out.push(foot(0.082, 0.13), mesh(box(0.15, 0.035, 0.3), solid(/cow(boy|girl)/.test(p.name) ? "#5a3a20" : "#2a2420", 0.7), [0, y - 0.065, 0.065]));
      out.push(mesh(tube(0.088, 0.09, shaft), m, [0, y + shaft / 2, 0]));
      if (/cow(boy|girl)/.test(p.name)) {
        // Western boots: a pointed toe, a scalloped top and stitched patterns up the shaft.
        out.push(mesh(G("westernToe", () => new THREE.ConeGeometry(0.07, 0.12, 14)), m, [0, y - 0.01, 0.2], [Math.PI / 2, 0, 0], [1, 1, 0.55]));
        const st = solid(p.color2 ?? "#c9a26a", 0.6);
        for (const sd of [-1, 1]) out.push(mesh(ring(0.035, 0.004, Math.PI * 1.4), st, [sd * 0.09, y + 0.2, 0], [0, sd * Math.PI / 2, 0]));
        for (const sd of [-1, 1]) out.push(mesh(box(0.05, 0.05, 0.012), m, [sd * 0.05, y + shaft + 0.01, 0.05], [0, 0, 0]));
      }
      if (p.name.includes("sheepskin")) out.push(mesh(tube(0.095, 0.095, 0.03), solid(p.color2 ?? "#efe6d2", 0.95), [0, y + shaft, 0]));
      break;
    }
    case "sandals":
      out.push(mesh(box(0.13, 0.025, 0.28), solid(p.name.includes("platform") ? p.color2 ?? "#c9a26a" : "#6a4a2e", 0.8), [0, y - 0.07, 0.065]));
      for (const z of [0.0, 0.11]) out.push(mesh(ring(0.072, 0.012, Math.PI), m, [0, y - 0.03, z], [0, 0, 0], [1, 0.8, 1]));
      out.push(mesh(ring(0.075, 0.01, Math.PI), m, [0, y - 0.02, -0.03], [0, Math.PI / 2, 0], [1, 0.9, 1]));
      break;
    case "flipflops":
      out.push(mesh(box(0.12, 0.02, 0.28), m, [0, y - 0.07, 0.065]));
      for (const s of [-1, 1]) out.push(mesh(box(0.008, 0.008, 0.11), solid(p.color2 ?? shade(p.color, -0.3)), [s * 0.035, y - 0.04, 0.08], [0.5, s * 0.5, 0]));
      break;
    case "crocs":
      out.push(foot(0.092, 0.13, 1.1, 0.95), mesh(box(0.16, 0.03, 0.31), solid(soleC, 0.8), [0, y - 0.07, 0.065]));
      for (let i = 0; i < 6; i++) out.push(mesh(sphere(0.008), solid(shade(p.color, -0.4)), [(i % 3 - 1) * 0.04, y + 0.06, 0.06 + Math.floor(i / 3) * 0.06]));
      out.push(mesh(ring(0.08, 0.008, Math.PI), solid(shade(p.color, -0.15)), [0, y - 0.02, -0.03], [0, Math.PI / 2, 0]));
      break;
    case "dressShoes":
      out.push(foot(0.076, 0.13, 0.95, 0.85), mesh(box(0.13, 0.02, 0.29), solid(soleC, 0.5), [0, y - 0.065, 0.065]));
      break;
    case "heels": {
      out.push(foot(0.072, 0.12, 0.9, 0.8), mesh(box(0.11, 0.015, 0.27), solid(soleC, 0.5), [0, y - 0.065, 0.065]));
      break;
    }
  }
  return out;
}
/** A cowboy hat's brim: an oval ring (wider across than front to back) that stays level at the front and back and
 * curls up on both sides in a smooth curve, rising faster toward its edge; a few millimetres thick, its rim closed. */
function cowboyBrim(): THREE.BufferGeometry {
  const A = 64, R = 12, r0 = 0.15, t = 0.007, pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const at = (a: number, k: number, top: boolean): [number, number, number] => {
    const side = Math.pow(Math.abs(Math.sin(a)), 1.6), rOut = 0.31 - 0.05 * (1 - side), rho = r0 + (rOut - r0) * k;
    const lift = 0.105 * side * Math.pow(k, 1.7) - 0.012 * (1 - side) * k * k;
    // (Tilted with the curl: the thickness stays square to the surface.)
    const slope = 0.105 * side * 1.7 * Math.pow(k, 0.7) / Math.max(0.01, rOut - r0), n = 1 / Math.hypot(1, slope);
    const off = top ? t / 2 : -t / 2, out = -slope * n * off;
    return [Math.sin(a) * (rho + out), lift + n * off, Math.cos(a) * (rho + out) * 0.92];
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
    case "beanie": return [mesh(sphere(0.155, true), m, [0, 0.02, 0], [0, 0, 0], [1, 1.05, 1]), mesh(tube(0.158, 0.158, 0.06), m, [0, 0.035, 0])];
    case "bucket": return [mesh(G("bucketTop", () => new THREE.CylinderGeometry(0.12, 0.155, 0.12, 20)), m, [0, 0.08, 0]), mesh(G("bucketBrim", () => new THREE.CylinderGeometry(0.16, 0.23, 0.05, 24, 1, true)), m, [0, 0.0, 0])];
    case "fedora": return [mesh(G("fedoraTop", () => new THREE.CylinderGeometry(0.12, 0.15, 0.15, 20)), m, [0, 0.11, 0]), mesh(tube(0.152, 0.152, 0.03), m2, [0, 0.05, 0]),
      mesh(G("brim0.25", () => new THREE.CylinderGeometry(0.25, 0.25, 0.012, 28)), m, [0, 0.035, 0])];
    case "cowboy": return [mesh(G("cowboyTop", () => new THREE.CylinderGeometry(0.115, 0.152, 0.16, 24)), m, [0, 0.115, 0], [0, 0, 0], [1, 1, 1.12]),
      // (A crease along the top of the crown.)
      mesh(G("cowboyDent", () => new THREE.CylinderGeometry(0.02, 0.02, 0.17, 10)), m2, [0, 0.196, 0], [Math.PI / 2, 0, 0], [1, 1, 0.9]),
      mesh(tube(0.153, 0.153, 0.03), m2, [0, 0.05, 0], [0, 0, 0], [1, 1, 1.12]),
      mesh(G("cowboyBrim", cowboyBrim), m, [0, 0.03, 0])];
    case "sun": return [mesh(sphere(0.15, true), m, [0, 0.03, 0], [0, 0, 0], [1, 0.8, 1]), mesh(tube(0.152, 0.152, 0.03), m2, [0, 0.06, 0]), mesh(G("sunBrim", () => new THREE.CylinderGeometry(0.36, 0.36, 0.01, 32)), m, [0, 0.03, 0], [0.08, 0, 0])];
    case "beret": return [mesh(sphere(0.17), m, [0.02, 0.09, -0.01], [0, 0, 0.18], [1, 0.38, 1])];
    case "visor": return [mesh(tube(0.152, 0.152, 0.05), m, [0, 0.05, 0]), mesh(G("visorBrim", () => new THREE.CylinderGeometry(0.11, 0.11, 0.012, 20, 1, false, -Math.PI / 2, Math.PI)), m2, [0, 0.03, 0.13], [0.12, 0, 0])];
    default: return [];
  }
}

/** The ragdoll's parts by index (see Ragdoll PARTS) and how each segment's rig frame sits in its part's middle. */
export const RAGDOLL_SEG: Record<SegKey, { part: number; dy: number }> = {
  hips: { part: 0, dy: 0 }, torso: { part: 1, dy: -0.28 }, head: { part: 2, dy: 0 },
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
