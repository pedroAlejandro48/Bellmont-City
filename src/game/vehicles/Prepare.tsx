// Getting a new vehicle ready without freezing the game. A vehicle bought mid-game (or any vehicle model that turns
// up after the world is loaded) brings materials whose drawing code hasn't been built yet — 30-odd programs for a new
// car — and the first frame that drew it built them all on the spot: a freeze of several seconds. Now the vehicle is
// kept out of every view (its meshes on a held-back layer) while its programs are built in the background (the
// browser's parallel compiling where it has it, else one material a frame), and in its place stands a see-through
// copy of it (50%) under a "Getting your … ready" sign with a progress bar. When every program is in, the vehicle
// appears with a little pop and a ring of light spreading out on the ground, and the sign says it's ready and fades.
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { farShape, mergeColored } from "../mergeModel";
import { worldReady } from "../loading";

/** Materials being prepared here: the general shader warmer (GameCanvas) leaves them alone. */
export const preparing = new WeakSet<THREE.Material>();
const HOLD = 1 << 29;
/** The see-through copy and the ring share one kind of material (vertex colours, see-through), built at loading (PrepWarm). */
const ghostMat = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false });
const GHOST = ghostMat();

/** Mounted once with the cars: a mesh that draws nothing, so the see-through material's code is built while loading. */
export function PrepWarm() {
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(9), 3));
    return g;
  }, []);
  return <mesh geometry={geo} material={GHOST} position={[0, -2000, 0]} frustumCulled={false} />;
}

type Phase = { step: "start" | "build" | "reveal" | "done"; k: number; at: number; mats: THREE.Material[]; objs: THREE.Object3D[]; masks: Map<THREE.Object3D, number>; next: number; label: number };
const REVEAL = 1.1;

/** Draw the sign: the vehicle's name, a bar filled to `k` (0..1), or "ready" in green. */
function paintSign(cv: HTMLCanvasElement, name: string, k: number, ready: boolean) {
  const x = cv.getContext("2d")!, W = cv.width, H = cv.height;
  x.clearRect(0, 0, W, H);
  x.fillStyle = "rgba(14,18,28,0.82)"; x.beginPath(); x.roundRect(4, 4, W - 8, H - 8, 26); x.fill();
  x.strokeStyle = ready ? "rgba(110,231,140,0.9)" : "rgba(255,206,84,0.8)"; x.lineWidth = 3; x.stroke();
  x.fillStyle = "#ffffff"; x.textAlign = "center"; x.textBaseline = "middle";
  x.font = "600 30px system-ui, sans-serif";
  x.fillText(ready ? `Your ${name} is ready!` : `Getting your ${name} ready…`, W / 2, 50, W - 40);
  const bx = 40, by = 92, bw = W - 80, bh = 22;
  x.fillStyle = "rgba(255,255,255,0.16)"; x.beginPath(); x.roundRect(bx, by, bw, bh, 11); x.fill();
  const g = x.createLinearGradient(bx, 0, bx + bw, 0);
  if (ready) { g.addColorStop(0, "#4ade80"); g.addColorStop(1, "#86efac"); } else { g.addColorStop(0, "#f59e0b"); g.addColorStop(1, "#fde047"); }
  x.fillStyle = g; x.beginPath(); x.roundRect(bx, by, Math.max(bh, bw * k), bh, 11); x.fill();
  x.font = "500 20px system-ui, sans-serif"; x.fillStyle = "rgba(255,255,255,0.85)";
  x.fillText(`${Math.round(k * 100)}%`, W / 2, by + bh / 2 + 1);
}

/**
 * Put next to the vehicle's model, in the same frame: `root` is the model (kept out of view until it's ready),
 * `top` the height of its roof, `name` what to call it. Does nothing (the model shows at once) for vehicles that
 * were there while the world was loading — the loading screen built their code.
 */
export function VehiclePrep({ root, name, top }: { root: THREE.Object3D; name: string; top: number }) {
  const gl = useThree((t) => t.gl), scene = useThree((t) => t.scene), camera = useThree((t) => t.camera);
  const need = useMemo(() => worldReady(), [root]); // eslint-disable-line react-hooks/exhaustive-deps
  const ph = useRef<Phase>({ step: need ? "start" : "done", k: 0, at: 0, mats: [], objs: [], masks: new Map(), next: 0, label: -1 });
  const parallel = useMemo(() => !!gl.extensions.get("KHR_parallel_shader_compile"), [gl]);
  // The see-through copy: the model baked into one vertex-coloured shape, thinned.
  const ghost = useMemo(() => {
    if (!need) return null;
    const g = mergeColored(root); if (!g) return null;
    const box = new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute);
    return { geo: farShape(g, 0.006, 0.12), mat: ghostMat(), box };
  }, [root, need]);
  const ring = useMemo(() => {
    if (!need) return null;
    const geo = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
    const n = geo.getAttribute("position").count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = 1; c[i * 3 + 1] = 0.93; c[i * 3 + 2] = 0.7; }
    geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
    const mat = ghostMat(); mat.opacity = 0;
    return { geo, mat };
  }, [need]);
  const sign = useMemo(() => {
    if (!need) return null;
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 140;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    // (Like the cars' lamp glows: a picture, see-through, not tone-mapped — code that's built already.)
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    return { cv, tex, mat };
  }, [need]);
  const ghostRef = useRef<THREE.Mesh>(null), ringRef = useRef<THREE.Mesh>(null), signRef = useRef<THREE.Sprite>(null);
  useEffect(() => () => { ghost?.geo.dispose(); ghost?.mat.dispose(); ring?.geo.dispose(); ring?.mat.dispose(); sign?.tex.dispose(); sign?.mat.dispose(); }, [ghost, ring, sign]);
  // Held back from the moment it's mounted — before any frame could draw it (or the general warmer build it all at once).
  useLayoutEffect(() => {
    const p = ph.current;
    if (p.step !== "start") return;
    const mats = new Set<THREE.Material>();
    p.objs = [];
    root.traverse((o) => {
      p.masks.set(o, o.layers.mask); o.layers.mask = HOLD;
      const m = (o as THREE.Mesh).material;
      if (m) { p.objs.push(o); for (const x of Array.isArray(m) ? m : [m]) { mats.add(x); preparing.add(x); } }
    });
    p.mats = [...mats]; p.step = "build"; p.at = -1; p.next = 0;
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") ((window as unknown as { __prep?: unknown[] }).__prep ??= []).push({ name, mats: p.mats.length, objs: p.objs.length, at: Math.round(performance.now()) });
  }, [root]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { const p = ph.current; for (const [o, m] of p.masks) o.layers.mask = m; for (const m of p.mats) preparing.delete(m); }, []);

  useFrame(({ clock }) => {
    const p = ph.current, t = clock.elapsedTime;
    if (p.step === "done") return;
    type Prog = { isReady(): boolean; getUniforms(): unknown };
    const props = gl.properties as unknown as { get(m: THREE.Material): { currentProgram?: Prog } };
    const one = (objs: THREE.Object3D[]) => {
      const subset = { traverse: (cb: (o: THREE.Object3D) => void) => objs.forEach(cb), traverseVisible: () => {} } as unknown as THREE.Object3D;
      try { gl.compile(subset, camera, scene); } catch { /* drawn and reported as before */ }
    };
    if (p.step === "build" && p.at < 0) {
      p.at = t;
      // (With parallel building every program is started at once and finishes in the background.)
      if (parallel) one(p.objs);
    }
    if (p.step === "build") {
      let done: number;
      if (!parallel) {
        // One object after another, each program finished there and then (getUniforms waits for it), stopping for
        // this frame after one that was new — so no frame waits for more than one program.
        const start = performance.now();
        while (p.next < p.objs.length && performance.now() - start < 6) {
          const o = p.objs[p.next++]!, before = gl.info.programs?.length ?? 0;
          one([o]);
          const m = (o as THREE.Mesh).material;
          for (const x of Array.isArray(m) ? m : [m]) { try { props.get(x).currentProgram?.getUniforms(); } catch { /* as above */ } }
          if ((gl.info.programs?.length ?? 0) !== before) break;
        }
        done = p.objs.length ? p.next / p.objs.length : 1;
      } else {
        const ready = p.mats.filter((m) => { const pr = props.get(m).currentProgram; return !pr || pr.isReady(); }).length;
        done = p.mats.length ? ready / p.mats.length : 1;
        if (done >= 1) for (const m of p.mats) { try { props.get(m).currentProgram?.getUniforms(); } catch { /* as above */ } }
      }
      p.k += (Math.max(done, Math.min(0.15, (t - p.at) * 0.3)) - p.k) * 0.25;
      // (Never longer than 25 s: then it's drawn whatever happens.)
      if ((done >= 1 && p.k > 0.97) || t - p.at > 25) {
        for (const [o, m] of p.masks) o.layers.mask = m;
        for (const m of p.mats) preparing.delete(m);
        p.masks.clear(); p.k = 1; p.step = "reveal"; p.at = t;
      }
    }
    // The sign over it: redrawn as the bar fills.
    const s = signRef.current;
    if (sign && s) {
      const lk = p.step === "build" ? Math.floor(p.k * 100) : 101;
      if (lk !== p.label) { p.label = lk; paintSign(sign.cv, name, Math.min(1, p.k), lk === 101); sign.tex.needsUpdate = true; }
      s.position.set(0, top + 0.75 + Math.sin(t * 2.2) * 0.04, 0);
      s.scale.set(2.6, 2.6 * 140 / 512, 1);
    }
    const gm = ghostRef.current, rm = ringRef.current;
    if (p.step === "build") {
      if (ghost && gm) { gm.visible = true; ghost.mat.opacity = 0.42 + 0.08 * Math.sin(t * 3); }
      return;
    }
    // Ready: the vehicle pops up to full size (a little past, then back), the copy swells and fades, a ring of light
    // spreads out on the ground, and the sign fades a moment later.
    const u = Math.min(1, (t - p.at) / REVEAL);
    const pop = u < 0.55 ? 0.9 + 0.16 * Math.sin((u / 0.55) * Math.PI / 2) : 1.06 - 0.06 * ((u - 0.55) / 0.45) ** 0.7;
    root.scale.setScalar(u >= 1 ? 1 : pop);
    if (ghost && gm) { gm.scale.setScalar(1 + u * 0.12); ghost.mat.opacity = 0.5 * (1 - u) ** 2; gm.visible = u < 1; }
    if (ring && rm && ghost) {
      const size = Math.max(ghost.box.max.x - ghost.box.min.x, ghost.box.max.z - ghost.box.min.z);
      rm.visible = u < 1; rm.scale.setScalar(size * (0.35 + u * 0.9)); ring.mat.opacity = 0.85 * (1 - u) * Math.min(1, u * 6);
      rm.position.set((ghost.box.min.x + ghost.box.max.x) / 2, ghost.box.min.y + 0.03, (ghost.box.min.z + ghost.box.max.z) / 2);
    }
    if (sign && s) { const f = Math.min(1, Math.max(0, (t - p.at - 1.2) / 0.8)); sign.mat.opacity = 1 - f; s.visible = f < 1; s.position.y += f * 0.4; }
    if (u >= 1 && (!sign || !s?.visible)) { p.step = "done"; root.scale.setScalar(1); }
  });
  if (!need) return null;
  return <>
    {ghost && <mesh ref={ghostRef} geometry={ghost.geo} material={ghost.mat} renderOrder={2} />}
    {ring && <mesh ref={ringRef} geometry={ring.geo} material={ring.mat} visible={false} renderOrder={3} />}
    {sign && <sprite ref={signRef} material={sign.mat} renderOrder={4} />}
  </>;
}
