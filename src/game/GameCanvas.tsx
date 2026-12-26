import { setPlaying } from "@/lib/theme";
import { hairTex, type HairTexKind } from "./hairTex";
import { RaceFade } from "./RaceWarp";
import { KartStand } from "./KartStand";
import { KartClub, KartClubPhysics } from "./KartClub";
import { ClubPeople, KartRace } from "./KartRace";
import { KartPanel } from "@/components/KartPanel";
import { KartHud } from "@/components/KartHud";
import { CircuitWorld, CircuitRace, CircuitStand, CircuitPhysics } from "./Circuit";
import { CircuitPanel } from "@/components/CircuitPanel";
import { CircuitHud } from "@/components/CircuitHud";
import { LapChrono } from "@/components/LapChrono";
import { RIDGEWAY_SITE, VALLEY_SITE, type CircuitSite } from "./circuit";
import { DirtRoad } from "./DirtRoad";
import { KART_CLUB } from "./karting";
import { screenMirror, stepMirrors } from "./screenMirror";
import { installLightKeeper, keepLightCounts } from "./lightKeeper";
import { MoonTalk } from "@/components/MoonTalk";
import { StarterOutfit, starterNeeded } from "@/components/StarterOutfit";
import { uiBusy } from "@/lib/uiBusy";
import { patchLightCuts } from "./lightCut";
import { skipHiddenMatrices } from "./viewCull";
import { patchInstanceCulling } from "./instanceCull";
import { WallPicker } from "@/components/WallPicker";
import { AimDot, AimTracker } from "./AimTracker";
import { eAllowed } from "./aim";
import { Mall, MallShells } from "./Mall";
import { Stairs } from "./Stairs";
import { Hospital } from "./Hospital";
import { Gym } from "./Gym";
import { ThreadsPanels } from "@/components/ThreadsPanels";
import { MallCheckout } from "@/components/MallCheckout";
import { MallGround } from "./BagWorld";
import { Threads } from "./Threads";
import { VenueSeats } from "./VenueSeats";
import { useGameFullscreen } from "@/lib/gameFullscreen";
import { useBack } from "@/lib/useBack";
import { touchMode } from "./touchMode";
import * as THREE from "three";
import { createRoot, events, extend, unmountComponentAtNode, useThree, type ReconcilerRoot } from "@react-three/fiber";
import { flushSync } from "react-dom";
import { memo, startTransition, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { roomShadowsFailed, wallShadowPass } from "./roomLight";
import { GameSettingsMenu } from "@/components/QualityPicker";
import { primeHorn } from "./horn";
import { buildAhead } from "./buildAhead";
import { forgetAll, letGo } from "./gpuOnly";
import { setDrawable, allCompiled, cityGrown, loadLog, loadProgress, nearPartsLoaded, setCompiled, setCityGrown, tracksReady, setCompileSteps, setFinishing, onWorldReady, partLoaded, resetLoading, setWorldReady, worldReady, setModelsProgress } from "./loading";
import { modelsLoaded, modelsProgress } from "./models";
import { Physics } from "@react-three/rapier";
import { Ragdoll } from "./Ragdoll";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { DEATH_SCREEN_SECONDS, farCity, floorHeight, formatClock, generateCity, lampsAround, timeInfo, wholeCity } from "./config";
import { RotateCcw } from "lucide-react";
/** When the Restore and Continue buttons come in after dying. */
const DEATH_CHOICE_MS = 1600;
void DEATH_SCREEN_SECONDS;
import { City, LampLights } from "./City";
import { ParkLights } from "./ParkLights";
import { TrafficSignals } from "./TrafficSignals";
import { Pedestrians } from "./Pedestrians";
import { Player } from "./Player";
import { SkyAndLights } from "./Sky";
import { Traffic } from "./Traffic";
import { uiCaptured, type GameState } from "./state";
import { CameraRig } from "./CameraRig";
import { WorldRoads } from "./WorldRoads";
import { Terrain, TerrainPhysics } from "./Terrain";
import { setTerrainSeed } from "./terrain";
import { PITCH, MPH_TO_MPS } from "./config";
import { HandOverCards } from "@/components/HandOverCards";
import { DeskStorage } from "./DeskStorage";
import { OwnBikes } from "./vehicles/OwnBikes";
import { Scooter } from "./Scooter";
import { Pillion } from "./vehicles/Pillion";
import { Cars } from "./vehicles/Car";
import { CarHud } from "./CarHud";
import { BenchInteraction } from "./BenchInteraction";
import { RestaurantInteraction } from "./RestaurantInteraction";
import { Dealer } from "./vehicles/Dealer";
import { Food } from "./Food";
import { OrderMenu } from "@/components/OrderMenu";
import { PhysicsGround, RestaurantWalls } from "./PhysicsGround";
import type { GameExtras } from "./CloudGame";
import { lookSupport } from "./mouseLook";
import { DrinkPill, TouchControls } from "./TouchControls";
import { frameError, frameErrors, guardFrames, onFrameError } from "./frameError";
import { DeliveryBag } from "./DeliveryBag";
import { RestaurantShift } from "./WorkShift";
import { ShiftTimer, WorkDesk } from "@/components/WorkDesk";
import { ScanPanel } from "@/components/ScanPanel";
import { LifeWorld } from "./LifeWorld";
import { Billboards } from "./Billboards";
import { RoofAccess } from "./Roof";
import { ShopPanel } from "@/components/ShopPanel";
import { InventoryButton } from "@/components/Inventory";
import { InventoryWorld } from "./InventoryWorld";
import { Grocery } from "./Grocery";
import { Apartments } from "./Apartments";
import { AptPanels } from "@/components/AptPanels";
import { TrunkPanel } from "@/components/TrunkPanel";
import { pressInventorySlot, queueDrop } from "./invRuntime";
import { LevelBadge, Phone, Toasts } from "@/components/Phone";
import { MiniMap } from "@/components/MiniMap";
import { autoLowerQuality, qualityChosen, quality, readQuality, softwareRendering, startQuality, qualitySettings, type QualitySettings } from "./quality";
import { useFrame } from "@react-three/fiber";

// (Lights cut off at doorways: set up before any lit material is built.)
patchLightCuts();
const HAIR_KINDS: HairTexKind[] = ["stubble", "short", "combed", "slick", "straight", "wavy", "coil", "curl", "braid", "wrap"];
skipHiddenMatrices();
patchInstanceCulling();

const BLOCKED = new Set(["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

/** Test builds only: exposes the scene so browser checks can inspect it. */
function SceneHook() {
  const scene = useThree((t) => t.scene), camera = useThree((t) => t.camera), gl = useThree((t) => t.gl);
  useEffect(() => {
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] !== "1") return;
    Object.assign(window, { __scene: scene, __camera: camera, __gl: gl, __THREE: THREE, __screenMirror: screenMirror, __stepMirrors: stepMirrors });
    // ?norender: run the game without drawing it, so logic checks see a realistic frame rate.
    // (window.__draw(): one real frame of it, for a picture.)
    const draw = gl.render.bind(gl);
    Object.assign(window, { __draw: (c: THREE.Camera) => { keepLightCounts(scene, c); draw(scene, c); return gl.domElement.toDataURL("image/jpeg", 0.85); } });
    if (new URLSearchParams(location.search).has("norender")) gl.render = (s, c) => { if ((s as THREE.Scene).isScene) keepLightCounts(s as THREE.Scene, c); };
  }, [scene, camera, gl]);
  return null;
}

/**
 * Draws the city each frame, except while the player is inside their home (a full-screen view of its own): the
 * city keeps living (traffic, people, the clock) but costs nothing to draw. Taking over drawing (priority 1) also
 * means three draws exactly once per frame, after every other update.
 */
/**
 * While the starter outfit is open over the loading city, the city runs (and draws) at ~15 frames a second instead of
 * every frame: it goes on loading behind, but leaves the device's time to the panel, so it stays smooth.
 */
function StarterThrottle({ state }: { state: GameState }) {
  const setFrameloop = useThree((t) => t.setFrameloop), advance = useThree((t) => t.advance);
  useEffect(() => {
    let slow = false, timer = 0;
    const check = window.setInterval(() => {
      const want = state.uiLock === "starter";
      if (want === slow) return;
      slow = want;
      if (want) {
        setFrameloop("never");
        // (Each frame waits at least twice as long as the last one took, so on a slow device the panel still gets
        // two thirds of the time.)
        const tick = () => { const t = performance.now(); advance(t); timer = window.setTimeout(tick, Math.max(66, 2 * (performance.now() - t))); };
        tick();
      } else { window.clearTimeout(timer); setFrameloop("always"); }
    }, 150);
    return () => { window.clearInterval(check); window.clearTimeout(timer); if (slow) setFrameloop("always"); };
  }, [state, setFrameloop, advance]);
  return null;
}

function RenderGate({ state }: { state: GameState }) {
  useFrame((s) => { if (!state.home) s.gl.render(s.scene, s.camera); }, 1);
  return null;
}

/**
 * Keeps slow devices playable in any browser: after the first seconds (loading, first drawing), if the game runs
 * under 30 frames a second on Medium or High and nobody picked the device speed here, it switches to Low on the
 * spot (lower resolution, no shadows) and remembers Low for next time, when the rest of Low applies too.
 */
function PerformanceGuard() {
  const gl = useThree((t) => t.gl), scene = useThree((t) => t.scene), setDpr = useThree((t) => t.setDpr);
  const m = useRef({ start: performance.now(), frames: 0, from: 0, done: readQuality() === "low" || qualityChosen() });
  useFrame(() => {
    const r = m.current, now = performance.now();
    if (r.done) return;
    // (Only counted once the game is playable: the loading frames are slow on purpose.)
    if (!worldReady()) r.start = now;
    if (now - r.start < 8000 || document.hidden) { r.from = now; r.frames = 0; return; }
    r.frames++;
    if (now - r.from < 5000) return;
    const fps = (r.frames * 1000) / (now - r.from);
    r.frames = 0; r.from = now;
    if (fps >= 30) return;
    r.done = true;
    // (Only the resolution drops: Low keeps the same lights and shadows.)
    setDpr(0.65);
    autoLowerQuality();
    window.dispatchEvent(new CustomEvent("bellmont-notice", { detail: "lowered" }));
  });
  return null;
}

/**
 * Prepares (compiles) everything the browser will need to draw, up front, so nothing stalls mid-game: once the
 * world has loaded, the drawing code of everything in it is built in the background (buildAhead.ts), and only then
 * is the first frame drawn. Without this, the first dusk, the
 * first restaurant visit or the first close-up of a car would each freeze the game while that code is built.
 */
/** Whether any drawing code failed to build (three fills in `diagnostics` once a program is first used). */
const shaderFailed = (gl: THREE.WebGLRenderer) => !!gl.info.programs?.some((pr) => (pr as unknown as { diagnostics?: { runnable: boolean } }).diagnostics?.runnable === false);

/** Drawing code failed with room-light shadows on: the same game is drawn again without them, behind the loading sign
 * (like a device speed change). It used to reload the page, which dropped the player back on the home page. */
function rebuildWithoutRoomShadows() {
  window.setTimeout(() => window.dispatchEvent(new Event("bellmont-quality-change")), 0);
}

function Precompile() {
  const gl = useThree((t) => t.gl), scene = useThree((t) => t.scene), camera = useThree((t) => t.camera);
  // (Once, when the whole city is there: every light is counted by then — lightKeeper.ts — so nothing is built twice.)
  const hair = useRef(0), build = useRef<(() => boolean) | null>(null), done = useRef(false);
  useFrame(() => {
    if (done.current || !nearPartsLoaded() || !cityGrown() || !modelsLoaded()) return;
    if (uiBusy()) return;
    // (Hair pictures are painted once per kind of hair, the first time someone with it shows up — up to half a
    // second each on a phone, mid-game. They're all painted here, behind the loading sign, one a frame.)
    if (hair.current < HAIR_KINDS.length) { hairTex(HAIR_KINDS[hair.current++]!); return; }
    if (!build.current) { loadLog("build"); build.current = buildAhead(gl, scene as THREE.Scene, camera, (k) => setCompileSteps(3 * k)); return; }
    if (!build.current()) return;
    done.current = true; loadLog("built");
    // A lit material that didn't build means nothing solid would be drawn: if room lights cast shadows here, this
    // device can't take them — start again without (remembered on the device).
    if (shaderFailed(gl) && roomShadowsFailed()) { rebuildWithoutRoomShadows(); return; }
    setCompiled();
  });
  return null;
}

/**
 * Drawing code for things that come in while playing (streamed blocks, restaurants and venues, NPC outfits, cars…)
 * is built in the background before they're drawn: a few times a second it looks for materials that have never been
 * drawn, keeps their meshes off the view (a spare layer) while the browser builds their code on its own threads
 * (KHR_parallel_shader_compile) once (every lighting uses the same code: lightKeeper.ts), then lets them
 * show. Before, the first frame that saw one built its code there and then — seconds frozen on a slow device.
 */
const HOLD_LAYER = 1 << 30;
/** Mirrors' views (screenMirror) are drawn into the screen's corner and copied just before each frame is drawn. */
function MirrorStep() {
  // (Installed with the scene's first render: every draw and compile keeps the light counts — lightKeeper.ts.)
  const gl = useThree((t) => t.gl);
  useMemo(() => installLightKeeper(gl), [gl]);
  useFrame(({ gl, scene, camera }) => stepMirrors(gl, scene, camera), 0.95);
  return null;
}

function ShaderWarmer() {
  const gl = useThree((t) => t.gl), scene = useThree((t) => t.scene), camera = useThree((t) => t.camera);
  const seen = useRef(new WeakSet<THREE.Material>()), n = useRef(0);
  const pending = useRef<{ objs: { o: THREE.Object3D; mask: number }[]; mats: THREE.Material[]; until: number } | null>(null);
  const parallel = useMemo(() => !!gl.extensions.get("KHR_parallel_shader_compile"), [gl]);
  useFrame(() => {
    if (!allCompiled()) return;
    const props = gl.properties as unknown as { get(m: THREE.Material): { currentProgram?: { isReady(): boolean } } };
    const p = pending.current;
    if (p) {
      const done = performance.now() > p.until || (parallel && p.mats.every((m) => { const pr = props.get(m).currentProgram; return !pr || !!pr.isReady(); }));
      if (!done) return;
      for (const { o, mask } of p.objs) if (o.layers.mask === HOLD_LAYER) o.layers.mask = mask;
      pending.current = null;
    }
    if (++n.current % 12) return;
    const objs: THREE.Object3D[] = [], mats = new Set<THREE.Material>();
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m || !((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite)) return;
      const list = Array.isArray(m) ? m : [m];
      let fresh = false;
      for (const x of list) {
        if (seen.current.has(x)) continue;
        seen.current.add(x);
        if (!props.get(x).currentProgram) { fresh = true; mats.add(x); }
      }
      if (fresh) objs.push(o);
    });
    if (!objs.length) return;
    // (Only meshes on the usual layer are held back; one already on other layers is left as it is.)
    const held = objs.filter((o) => o.layers.mask === 1).map((o) => ({ o, mask: o.layers.mask }));
    for (const h of held) h.o.layers.mask = HOLD_LAYER;
    const subset = { traverse: (cb: (o: THREE.Object3D) => void) => objs.forEach(cb), traverseVisible: () => {} } as unknown as THREE.Object3D;
    // (One build serves every lighting: the light counts never change — lightKeeper.ts.)
    try { gl.compile(subset, camera, scene); } catch { /* a material that can't build: drawn (and reported) as before */ }
    pending.current = { objs: held, mats: [...mats], until: performance.now() + (parallel ? 30000 : 300) };
  });
  return null;
}

/**
 * The game starts with what's needed to play straight away — the sky, the streets and buildings round you, you, the
 * camera — and brings in the rest a few frames apart (`at`: frames after the start), so the first picture comes up
 * fast and no single frame does everything. (Started inside somewhere: all of it at once, as it's needed there.)
 */
function Later({ at, now = false, children }: { at: number; now?: boolean; children: React.ReactNode }) {
  const [on, setOn] = useState(now);
  const n = useRef(0), t0 = useRef(performance.now());
  useEffect(() => { if (on) partLoaded(at); }, [on, at]);
  if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") ((window as unknown as { __later?: Record<string, number> }).__later ??= {})[`m${at}`] ??= Math.round(t0.current);
  // (On a slow device a frame takes long: then a little time — 0.12 s a frame — is enough too.)
  useFrame(() => {
    if (on) return;
    // (Someone tapping through a panel over the loading game: the next part waits for a pause.)
    if (uiBusy()) { t0.current += 16; return; }
    // (The Blender models are fetched from the start; parts wait for them — up to 20 s — so nothing is built twice.)
    if (!now && !modelsLoaded() && performance.now() - t0.current < 20000) return;
    if (++n.current >= at || performance.now() - t0.current >= at * 120) {
      setOn(true);
      if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") ((window as unknown as { __later?: Record<string, number> }).__later ??= {})[at] = Math.round(performance.now());
    }
  });
  return on ? <>{children}</> : null;
}

/**
 * Says when the world round the character is ready to play: every staged part is up, the drawing code for what's on
 * screen has been built (so the first steps don't stall), and a few frames in a row came out smoothly. Until then
 * the loading sign covers the game.
 */
function ReadyWatch({ state }: { state: GameState }) {
  const gl = useThree((t) => t.gl), scene = useThree((t) => t.scene), camera = useThree((t) => t.camera);
  const build = useRef<(() => boolean) | null>(null);
  const r = useRef({ start: performance.now(), phase: 0, from: 0, smooth: 0, last: performance.now(), prog: 0, progAt: performance.now() });
  useFrame((_, dt) => {
    const m = r.current, now = performance.now(), gap = now - m.last;
    m.last = now;
    if (m.phase === 3 || worldReady()) return;
    // While the character's look is being chosen the city is slowed on purpose: that time doesn't count towards
    // any limit and its frames say nothing, so the sign is still up after the panel if the world isn't ready.
    if (state.uiLock === "starter") { m.start += gap; m.from += gap; m.progAt += gap; m.smooth = 0; return; }
    // (Never stuck behind the sign: it lifts if nothing has moved on for 100 s, or after 10 minutes whatever happens.
    // A slow device that's still getting on with it keeps the sign up until it's done — lifting it early, at a fixed
    // 40 s, let the game start while the drawing code was still being built: frozen for seconds right after loading.)
    const prog = loadProgress();
    if (prog > m.prog + 0.002) { m.prog = prog; m.progAt = now; }
    if (now - m.progAt > 100000 || now - m.start > 600000) { m.phase = 3; setWorldReady(); return; }
    if (m.phase === 0) {
      setModelsProgress(modelsProgress());
      if (!nearPartsLoaded() || !allCompiled() || !cityGrown() || !modelsLoaded() || !(tracksReady() || now - m.start > 20000)) return;
      m.phase = 1;
      // (Whatever came in since; then the city is drawn for the first time.)
      build.current = buildAhead(gl, scene as THREE.Scene, camera, () => {}, true);
      return;
    }
    if (m.phase === 1) {
      if (!build.current!()) return;
      build.current = null; m.phase = 2; m.from = performance.now(); setFinishing(0.4); setDrawable(); loadLog("draw");
      return;
    }
    if (m.phase !== 2) return;
    m.smooth = dt < 1 / 22 ? m.smooth + 1 : 0;
    setFinishing(0.4 + 0.6 * Math.max(m.smooth / 10, (now - m.from) / 3000));
    if (m.smooth >= 10 || now - m.from > 3000) {
      // (The same check as Precompile's, now that everything round you has been drawn.)
      if (shaderFailed(gl) && roomShadowsFailed()) { rebuildWithoutRoomShadows(); return; }
      m.phase = 3; setWorldReady();
    }
  });
  return null;
}

/** The loading sign over the blurred, darkened city, until the world round you is ready. */
function LoadingCover({ first }: { first: boolean }) {
  const ready = useSyncExternalStore(onWorldReady, worldReady);
  const [gone, setGone] = useState(ready);
  useEffect(() => { if (!ready) return; const id = window.setTimeout(() => setGone(true), 450); return () => window.clearTimeout(id); }, [ready]);
  // (The bar eases toward how far the loading is and never goes back.)
  const bar = useRef<HTMLDivElement>(null), pct = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (gone) return;
    let id = 0, shown = 0;
    const tick = () => {
      const want = loadProgress();
      shown = Math.max(shown, shown + (want - shown) * 0.12);
      if (want >= 1) shown = Math.max(shown, Math.min(1, shown + 0.05));
      if (bar.current) bar.current.style.transform = `scaleX(${shown})`;
      if (pct.current) pct.current.textContent = `${Math.round(shown * 100)}%`;
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [gone]);
  if (gone) return null;
  return <div className={`world-loading ${first ? "first " : ""}${ready ? "done" : ""}`} role="status" aria-live="polite">
    {/* (Nothing is drawn until the city is ready: the home pages' backdrop meanwhile.) */}
    <div className="auth-bg world-loading-back" aria-hidden />
    <div className="world-loading-box">
      <div className="world-loading-head"><span className="world-loading-spin" aria-hidden /><span>Loading…</span><span ref={pct} className="world-loading-pct">0%</span></div>
      <div className="world-loading-track" role="progressbar" aria-label="Loading"><div ref={bar} className="world-loading-bar" /></div>
    </div>
  </div>;
}

// HUD ticks never reconcile the physics/scene tree. Only a streamed cell does.
// (One canvas for the whole game: a device speed change rebuilds everything inside it — `speed` re-keys SceneParts —
// but never the canvas. Swapping the canvas left the old one on the page, still drawing its whole world under the
// new one: the game ran at a fraction of its speed until it was left and opened again.)
// (What <Canvas> did for us: every three.js class usable as a JSX element.)
extend(THREE as unknown as Parameters<typeof extend>[0]);
/** The game's one canvas and 3D root (see GameScene). */
let shared3d: { canvas: HTMLCanvasElement; root: ReconcilerRoot<HTMLCanvasElement>; div: HTMLDivElement; ro: ResizeObserver; ready: boolean; store?: { getState(): { setSize(w: number, h: number, t?: number, l?: number): void; setDpr(d: number | [number, number]): void; gl: THREE.WebGLRenderer } } | undefined; wake?: (() => void) | undefined; events?: (d: HTMLDivElement) => void } | null = null;

const GameScene = memo(function GameScene({ state, x, z, Extra, speed, canvas }: { state: GameState; x: number; z: number; Extra?: GameExtras["Scene"]; speed: number; canvas: React.RefObject<HTMLCanvasElement | null> }) {
  const q = useMemo(() => { void speed; return startQuality(); }, [speed]);
  // The canvas and its 3D root are made here by hand (R3F's createRoot) rather than with <Canvas>: <Canvas> kept
  // being mounted again by React while the game ran — a new canvas each time, some with a whole new renderer and
  // scene, the old ones left on the page — each one freezing the game for seconds and leaving the character to a
  // copy of the scene that wasn't the one on screen.
  const host = useRef<HTMLDivElement>(null), root = useRef<ReconcilerRoot<HTMLCanvasElement> | null>(null);
  const [live, setLive] = useState(() => shared3d ? 1 : 0);
  useLayoutEffect(() => {
    const div = host.current!;
    // React sometimes mounts this scene afresh while the game runs without ever taking the last one down (its box
    // stays on the page, its clean-up never runs). The 3D world made last time is then carried over into the new
    // box — never a second canvas and renderer (each one froze the game for many seconds and drew a copy of the
    // world, the first one staying on screen with a character that no longer moved).
    let mine = shared3d;
    if (mine) {
      const old = mine.div;
      div.appendChild(mine.canvas); mine.div = div; mine.ro.disconnect(); mine.ro.observe(div);
      mine.events?.(div);
      if (old !== div && old.isConnected) old.style.display = "none";
    } else {
      const c = document.createElement("canvas");
      c.style.display = "block"; c.style.width = "100%"; c.style.height = "100%";
      div.appendChild(c);
      const r = createRoot(c);
      const size = (d: HTMLDivElement) => ({ width: d.clientWidth || window.innerWidth, height: d.clientHeight || window.innerHeight, top: 0, left: 0 });
      // (R3F's root hands its store back from render(), kept in `store`: the canvas follows its box — a phone turned
      // sideways or back — through it.)
      const ro = new ResizeObserver(() => { const z = size(mine!.div); mine!.store?.getState().setSize(z.width, z.height, 0, 0); });
      mine = shared3d = { canvas: c, root: r, div, ro, ready: false };
      ro.observe(div);
      const m = mine;
      void r.configure({ shadows: q.shadows, dpr: q.dpr, gl: { antialias: q.antialias, powerPreference: "high-performance" }, camera: { fov: 60, near: 0.1, far: q.far }, events, size: size(div),
        onCreated: (st) => { m.events = (d) => { st.events.disconnect?.(); st.events.connect?.(d); }; st.events.connect?.(m.div); } }).then(() => { m.ready = true; m.wake?.(); });
    }
    const m = mine;
    canvas.current = m.canvas; root.current = m.root;
    m.wake = () => setLive((n) => n + 1);
    if (m.ready) setLive((n) => n + 1);
    return () => {
      // (A real unmount — leaving the game, or a new canvas for a change of smoothing.)
      if (shared3d !== m || m.div !== div) return;
      shared3d = null; m.wake = undefined; m.ro.disconnect(); m.root.unmount();
      if (canvas.current === m.canvas) canvas.current = null; root.current = null; m.canvas.remove();
    };
  }, []);
  // (Device speed changed mid-game: the same canvas, the new pixel ratio and shadows.)
  useLayoutEffect(() => {
    const r = root.current; if (!r || !live) return;
    const st = shared3d?.root === r ? shared3d.store?.getState() : undefined;
    st?.setDpr(q.dpr); if (st) st.gl.shadowMap.enabled = q.shadows;
  }, [q, live]);
  useLayoutEffect(() => {
    if (!live) return;
    const st = root.current?.render(<>
      <FrameGuard />
      {/* (Anything inside that suspends stops here, inside the 3D root.) */}
      <Suspense fallback={null}>
        <SceneParts key={speed} q={q} state={state} x={x} z={z} Extra={Extra} />
      </Suspense>
    </>) as unknown as NonNullable<NonNullable<typeof shared3d>["store"]> | undefined;
    const m = shared3d;
    if (st && m && m.root === root.current && m.store !== st) {
      m.store = st;
      // (The box may have changed size before there was a store to tell.)
      const w = m.div.clientWidth || window.innerWidth, h = m.div.clientHeight || window.innerHeight, cur = st.getState() as unknown as { size: { width: number; height: number } };
      if (cur.size.width !== w || cur.size.height !== h) st.getState().setSize(w, h, 0, 0);
    }
  });
  return <div ref={host} style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }} />;
});

/** A mistake while playing (a frame that threw, or any uncaught error) shows here, small, so a screenshot of it
 * tells what went wrong; ✕ hides it. */
function ErrorNotice() {
  const list = useSyncExternalStore(onFrameError, frameErrors);
  const [n, setN] = useState(0), [, bump] = useState(0);
  useEffect(() => onFrameError(() => bump((v) => v + 1)), []);
  useEffect(() => {
    const err = (e: ErrorEvent) => frameError("page", e.error ?? e.message);
    const rej = (e: PromiseRejectionEvent) => { const r = e.reason as unknown; if (r instanceof Error && /fetch|network|load/i.test(r.message)) return; frameError("promise", r); };
    window.addEventListener("error", err); window.addEventListener("unhandledrejection", rej);
    return () => { window.removeEventListener("error", err); window.removeEventListener("unhandledrejection", rej); };
  }, []);
  const shown = list.slice(n);
  if (!shown.length) return null;
  return <div className="error-notice pointer-events-auto fixed left-1/2 top-14 z-50 w-[min(92vw,34rem)] -translate-x-1/2 rounded-lg bg-red-900/90 p-2 text-xs text-white shadow-lg">
    <div className="flex items-start gap-2">
      <div className="flex-1">
        <div className="font-semibold">A part of the game hit an error and was skipped. Please send a screenshot of this:</div>
        {shown.map((e, i) => <div key={i} data-no-translate className="mt-1 break-all font-mono opacity-90">{e.where}: {e.text}</div>)}
      </div>
      <button type="button" className="px-1 text-base leading-none" onClick={() => setN(list.length)}>✕</button>
    </div>
  </div>;
}

/** Mounted before everything else in the canvas: from then on a useFrame callback that throws is skipped for that
 * frame instead of stopping the whole frame (frameError.ts). */
function FrameGuard() {
  // (During render, not in an effect: useFrame reads `subscribe` when its component renders, which for everything
  // after this comes later in the same pass.)
  guardFrames(useThree((t) => t.internal) as unknown as Parameters<typeof guardFrames>[0]);
  return null;
}

/** Walls, slabs and door leaves always cast shadows (on Low only they do) — checked over the whole scene every 45 frames. */
function ObjectShadowGuard() {
  const n = useRef(0);
  const freed = useRef(0);
  useFrame((t) => { if (n.current++ % 45 === 0) wallShadowPass(t.scene); const now = performance.now(); if (now - freed.current > 2000) { freed.current = now; letGo(t.gl); } });
  // (The graphics card was reset — a driver update, waking from sleep: what was only kept there is made again.)
  const gl = useThree((t) => t.gl);
  useEffect(() => {
    const c = gl.domElement, again = () => window.setTimeout(() => window.dispatchEvent(new Event("bellmont-quality-change")), 0);
    c.addEventListener("webglcontextrestored", again);
    return () => c.removeEventListener("webglcontextrestored", again);
  }, [gl]);
  return null;
}

/** How far (blocks) street lamps are drawn whole. */
const LAMP_BLOCKS = 10;
function SceneParts({ q, state, x, z, Extra }: { q: QualitySettings; state: GameState; x: number; z: number; Extra?: GameExtras["Scene"] | undefined }) {
  // (The canvas keeps its first camera: the new view distance goes on it.)
  const camera = useThree((t) => t.camera), scene = useThree((t) => t.scene), gl = useThree((t) => t.gl);
  useEffect(() => { if ((camera as THREE.PerspectiveCamera).isPerspectiveCamera && camera.far !== q.far) { camera.far = q.far; camera.updateProjectionMatrix(); } }, [camera, q]);
  // Rebuilt for another device speed: everything the old parts had on the graphics card (drawing code, textures,
  // buffers — shared ones too) is let go first, so only the new setting's are built (behind the loading sign) and
  // nothing of the old one is kept. Three uploads/compiles whatever is used again on its next draw.
  useLayoutEffect(() => () => {
    const mats = new Set<THREE.Material>(), geos = new Set<THREE.BufferGeometry>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) geos.add(m.geometry);
      if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) mats.add(x);
    });
    for (const m of mats) {
      for (const v of Object.values(m)) { const t = v as THREE.Texture | null; if (t && t.isTexture && !(t as THREE.Texture & { isRenderTargetTexture?: boolean }).isRenderTargetTexture && !(t as THREE.VideoTexture).isVideoTexture) t.dispose(); }
      m.dispose();
    }
    for (const g of geos) g.dispose();
    forgetAll();
    gl.renderLists.dispose();
  }, [scene, gl]);
  // Inside out: first only the blocks next to the character's (one block round); once those are up, a ring further
  // every 0.3 s up to the full streamed area, then the rest of the city (far buildings, lamps, trees) — all behind
  // the loading sign, so the whole city is there when play starts (ReadyWatch waits for cityGrown).
  const ready = useSyncExternalStore(onWorldReady, worldReady);
  const [reach, setReach] = useState(1);
  const [farOn, setFarOn] = useState(false);
  const [nearUp, setNearUp] = useState(false);
  useFrame(() => { if (!nearUp && nearPartsLoaded()) setNearUp(true); });
  useEffect(() => {
    if (!nearUp && !ready) return undefined;
    const gap = ready ? 1200 : 300;
    if (reach < q.streamBlocks) { const id = window.setTimeout(() => startTransition(() => setReach((r) => r + 1)), gap); return () => window.clearTimeout(id); }
    if (!farOn) { const id = window.setTimeout(() => startTransition(() => setFarOn(true)), gap); return () => window.clearTimeout(id); }
    return undefined;
  }, [ready, nearUp, reach, farOn, q]);
  useEffect(() => { setCityGrown(farOn ? 1 : 0.8 * (reach - 1) / Math.max(1, q.streamBlocks - 1)); }, [reach, farOn, q]);
  // (The land outside the city comes from the world's seed too: set before anything asks for a height.)
  setTerrainSeed(state.worldSeed);
  const city = useMemo(() => generateCity(state.worldSeed, x, z, Math.min(reach, q.streamBlocks)), [state.worldSeed, x, z, q, reach]);
  useEffect(() => { loadLog(`reach${reach}${farOn ? "+far" : ""}`); }, [reach, farOn]);
  // Everything else in the city, drawn (lit at night) out to the horizon.
  // (On low, none: less to build, hold in memory and draw.)
  const whole = useMemo(() => (q.farCity && farOn ? wholeCity(state.worldSeed) : { buildings: [], lamps: [], trees: [] }), [state.worldSeed, q, farOn]);
  const far = useMemo(() => farCity(whole, x, z), [whole, x, z]);
  // Street lamps (the city's and the country roads') are drawn whole — post, arm, head, pool of light — out to
  // LAMP_BLOCKS blocks on every device (out of the camera's view they're skipped, instanceCull).
  const allLamps = useMemo(() => (farOn ? wholeCity(state.worldSeed).lamps : []), [state.worldSeed, farOn]);
  const lamps = useMemo(() => lampsAround(state.worldSeed, x, z, LAMP_BLOCKS, allLamps), [state.worldSeed, x, z, allLamps]);
  // (Started indoors — a restaurant, a shop, an apartment floor — nothing's held back.)
  const indoors = useMemo(() => !!state.interior || !!state.level, [state]);
  return <>
    <PerformanceGuard />
    <ObjectShadowGuard />
    <Precompile />
    <ShaderWarmer />
    <MirrorStep />
    <ReadyWatch state={state} />
    <AimTracker />
    <RenderGate state={state} /><StarterThrottle state={state} />
    {/* Each part of the scene in its own named group (no effect on the picture), so performance checks can
        measure what each costs. */}
    <group name="perf:sky"><SkyAndLights state={state} /></group>
    <SceneHook />
    <group name="perf:roads"><WorldRoads x={x} z={z} seed={state.worldSeed} /></group>
    <Terrain state={state} />
    <group name="perf:city"><City city={city} far={far} lamps={lamps} state={state} /></group>
    <Later at={8} now={indoors}>
      <group name="perf:lamplights"><LampLights city={city} state={state} /></group>
      <group name="perf:park"><ParkLights state={state} /></group>
      <group name="perf:billboards"><Billboards state={state} /></group>
      <KartNear state={state}><group name="perf:karts"><KartClub state={state} /><ClubPeople state={state} /><KartStand state={state} /></group></KartNear>
      <group name="perf:kartrace"><KartRace state={state} /></group>
      <CircuitNear state={state} reach={450} site={RIDGEWAY_SITE}><group name="perf:circuit"><CircuitWorld state={state} site={RIDGEWAY_SITE} /><CircuitStand state={state} site={RIDGEWAY_SITE} /></group></CircuitNear>
      <CircuitNear state={state} reach={450} site={VALLEY_SITE}><group name="perf:valleystop"><CircuitWorld state={state} site={VALLEY_SITE} /><CircuitStand state={state} site={VALLEY_SITE} /></group></CircuitNear>
      <group name="perf:dirtroad"><DirtRoad state={state} /></group>
      <group name="perf:circuitrace"><CircuitRace state={state} /></group>
    </Later>
    <Suspense fallback={null}>
      <Physics gravity={[0, -9.81, 0]} timeStep={1 / 60} interpolate>
        <PhysicsGround city={city} x={x} z={z} state={state} /><RestaurantWalls city={city} state={state} /><TerrainPhysics state={state} /><KartPhysicsNear state={state} /><CircuitPhysicsNear state={state} site={RIDGEWAY_SITE} /><CircuitPhysicsNear state={state} site={VALLEY_SITE} />
        <Later at={3} now={indoors}><group name="perf:signals"><TrafficSignals state={state} /></group></Later>
        <Later at={14} now={indoors}><group name="perf:npcs"><Pedestrians state={state} city={city} /></group></Later>
        <RestaurantInteraction state={state} city={city} />
        <BenchInteraction state={state} />
        <Pillion state={state} />
        <Cars state={state} />
        <Later at={5} now={indoors}><group name="perf:traffic"><Traffic state={state} /></group></Later>
        <group name="perf:player"><Scooter state={state} /><OwnBikes state={state} /><Player state={state} city={city} /><Ragdoll state={state} /></group>
        <CameraRig state={state} />
        {Extra && <group name="perf:room"><Extra state={state} /></group>}
        <Later at={10} now={indoors}><group name="perf:food"><Food state={state} /><RestaurantShift state={state} /></group></Later>
        <group name="perf:inventory"><InventoryWorld state={state} /><MallGround state={state} /><DeskStorage state={state} /></group>
        <Later at={18} now={indoors}><group name="perf:life"><LifeWorld state={state} /><DeliveryBag state={state} /><VenueSeats state={state} /><Hospital state={state} city={city} /><Gym state={state} city={city} /><Threads state={state} city={city} /><Grocery state={state} city={city} /><Apartments state={state} city={city} /><Stairs state={state} city={city} /><Mall state={state} city={city} /><MallShells state={state} city={city} /><RoofAccess state={state} city={city} /><Dealer state={state} city={city} /></group></Later>
      </Physics>
    </Suspense>
  </>;
}

export function GameCanvas({ state, onSignOut, onDeath, onReset, onResetWorld, saving, exitLabel = "Save & sign out", extras, restores, onRestore }: { state: GameState; onSignOut: () => void; onDeath: () => void; /** Continue (after dying): a new life (rooms) or back to the home page (your own world). */ onReset: () => void; onResetWorld?: (() => void) | undefined; saving: boolean; exitLabel?: string; extras?: GameExtras | undefined; /** Restores left, and using one. */ restores: number; onRestore: () => void }) {
  const Overlay = extras?.Overlay, Actions = extras?.Actions;
  // (A new game, or the same one restarted after a death: the world loads again behind the sign.)
  useState(() => { resetLoading(); return 0; });
  // A save with its look still to choose: only the character panel shows (over the home pages' backdrop), and the
  // city starts loading once it's confirmed — nothing loads behind it, so the panel stays smooth.
  const [choosing, setChoosing] = useState(() => starterNeeded(state));
  // (The light theme is only for the pages outside the game: from here on everything keeps its dark colours.)
  useLayoutEffect(() => { setPlaying(!choosing); return () => setPlaying(false); }, [choosing]);
  // (After "Wear this" the loading page shows first; the 3D scene, whose first build blocks the page for a while,
  // only mounts two frames later, once that page has been drawn.)
  const [sceneGo, setSceneGo] = useState(() => !choosing);
  // The device speed changed in the ⚙ menu: the same game is drawn again with it (behind the loading sign).
  const [sceneKey, setSceneKey] = useState(0);
  const [coverKey, setCoverKey] = useState(0);
  // A change of smoothing (antialias) needs a new canvas: the old one is taken off the page first (`gen` null for a
  // moment) and only then the new one put in — swapped in one go, the old canvas stayed on the page, still drawing.
  const [gen, setGen] = useState<number | null>(0);
  const aa = useRef(quality().antialias), canvasEl = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    let timer = 0, raf = 0;
    const apply = () => {
      resetLoading(); setSceneKey((k) => k + 1);
      const want = qualitySettings(readQuality()).antialias;
      if (want !== aa.current) {
        aa.current = want;
        // (The old canvas's 3D world is shut down first, on its own: left to React's removal of the canvas, it
        // never was — the old canvas stayed on the page, drawing its world under the new one.)
        const c = canvasEl.current;
        if (c) unmountComponentAtNode(c);
        setGen(null);
      }
    };
    // The loading sign goes up at once; the rebuild (letting go of everything on the graphics card, building the
    // new setting's drawing code) only starts once the sign has been drawn — done in the same go, the page froze
    // for seconds on the old picture before the sign ever showed.
    const f = () => {
      resetLoading();
      // (Committed right now: queued, React's update waited behind the 3D frames, a second or more on slow devices.)
      flushSync(() => setCoverKey((k) => k + 1));
      cancelAnimationFrame(raf); window.clearTimeout(timer);
      raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { timer = window.setTimeout(apply, 60); }); });
    };
    window.addEventListener("bellmont-quality-change", f);
    return () => { window.removeEventListener("bellmont-quality-change", f); cancelAnimationFrame(raf); window.clearTimeout(timer); };
  }, []);
  const lastGen = useRef(0);
  const root = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (gen !== null) return undefined;
    const id = window.setTimeout(() => {
      // (React leaves the old canvas's box on the page; with no canvas rendered now, any still there is that one.)
      for (const c of root.current?.querySelectorAll(":scope > div > div > canvas") ?? []) c.parentElement?.parentElement?.remove();
      setGen(++lastGen.current);
    }, 50);
    return () => window.clearTimeout(id);
  }, [gen]);
  const [focus, setFocus] = useState(() => [Math.round(state.pos.x / PITCH) * PITCH, Math.round(state.pos.z / PITCH) * PITCH]);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const x = Math.round(state.pos.x / PITCH) * PITCH, z = Math.round(state.pos.z / PITCH) * PITCH;
      startTransition(() => setFocus((old) => old[0] === x && old[1] === z ? old : [x, z]));
    }, 250);
    return () => window.clearInterval(timer);
  }, [state]);
  const [hud, setHud] = useState(() => timeInfo(state.elapsed));
  const [health, setHealth] = useState(state.health);
  const [needs, setNeeds] = useState({ hunger: state.hunger, thirst: state.thirst, energy: state.energy });
  const [dead, setDead] = useState(state.health === 0);
  const [choice, setChoice] = useState(false);
  const [sureRestore, setSureRestore] = useState(false);
  // (Dead: only the world and the body show — every bit of the HUD is hidden, the portalled ones by this class too.)
  useEffect(() => { document.body.classList.toggle("game-dead", dead); return () => document.body.classList.remove("game-dead"); }, [dead]);
  // The phone's back button: out of the game to the menu (saved on the way, as Exit does).
  useBack(!dead, onSignOut);
  useGameFullscreen(true);
  const [cash, setCash] = useState(state.cash);
  // First person with the pointer not yet locked: a hint to click (turning is then unlimited).
  const [fpHint, setFpHint] = useState(false);
  /** A notice about speed: drawing without the graphics card (at the start), or switched to Low while playing. */
  const [notice, setNotice] = useState<"software" | "lowered" | null>(() => (softwareRendering() ? "software" : null));
  useEffect(() => {
    const on = (e: Event) => setNotice((e as CustomEvent<"lowered">).detail);
    window.addEventListener("bellmont-notice", on);
    return () => window.removeEventListener("bellmont-notice", on);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), notice === "software" ? 20000 : 7000);
    return () => window.clearTimeout(id);
  }, [notice]);
  const dayBox = useRef<HTMLDivElement>(null), actionsRow = useRef<HTMLDivElement>(null);
  // Phones: keep the day box centred, unless the people count or the buttons would cover it; then it sits in the
  // middle of the space between them (shrunk a little if even that is too narrow).
  useEffect(() => {
    const fit = () => {
      const box = dayBox.current, row = actionsRow.current;
      if (!box || !row || !box.offsetWidth) return;
      box.style.transform = ""; box.style.left = "";
      const width = box.offsetWidth, screen = window.innerWidth;
      const leftEdge = (document.querySelector("[data-hud-left]")?.getBoundingClientRect().right ?? 8) + 8;
      const rightEdge = row.getBoundingClientRect().left - 8;
      const room = rightEdge - leftEdge;
      let x = screen / 2 - width / 2, scale = 1;
      if (x < leftEdge || x + width > rightEdge) {
        scale = Math.min(1, room / width);
        x = leftEdge + (room - width * scale) / 2;
      }
      box.style.left = `${x}px`;
      box.style.transform = scale < 1 ? `scale(${scale})` : "none";
      box.style.transformOrigin = "left center";
    };
    fit();
    const id = window.setInterval(fit, 300);
    window.addEventListener("resize", fit);
    return () => { window.clearInterval(id); window.removeEventListener("resize", fit); };
  }, []);
  // Whole dollars as they are; cents once there are any.
  const cashText = Number.isInteger(cash) ? String(cash) : cash.toFixed(2);
  // Test builds only: lets browser tests drive the character.
  useEffect(() => { if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __game?: GameState }).__game = state; if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __floor?: unknown }).__floor = floorHeight; }, [state]);
  const fade = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The black fade between outside and inside a restaurant, every frame.
    let id = 0;
    const tick = () => { if (fade.current) fade.current.style.opacity = String(state.fade); id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [state]);

  useEffect(() => {
    let resetTimer: number | undefined;
    let deathSeen = false;
    const id = window.setInterval(() => {
      setHealth(state.health);
      setNeeds((old) => (Math.round(old.hunger * 2) === Math.round(state.hunger * 2) && Math.round(old.thirst * 2) === Math.round(state.thirst * 2) && Math.round(old.energy * 2) === Math.round(state.energy * 2) ? old : { hunger: state.hunger, thirst: state.thirst, energy: state.energy }));
      setCash(state.cash);
      setFpHint(state.firstPerson && !document.pointerLockElement && !lookSupport.lockRefused && !touchMode());
      // (Everything about the world goes the moment health reaches 0, before the death itself is under way.)
      if (state.health <= 0) setDead(true);
      if (state.deathStartedAt !== null && !deathSeen) {
        deathSeen = true;
        setDead(true);
        onDeath();
        // (The Restore and Continue buttons come in a moment after YOU DIED.)
        const remaining = Math.max(0, DEATH_CHOICE_MS - (performance.now() - state.deathStartedAt));
        resetTimer = window.setTimeout(() => setChoice(true), remaining);
      }
    }, 50);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(resetTimer);
    };
  }, [state, onDeath, onReset]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      // (Nothing moves until the world round you has loaded.)
      if (!worldReady()) return;
      // (Typing in a text box — the phone's Messages — is just typing.)
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      // The phone: P opens and closes it, Escape closes it; while it's open the character stays put.
      // The phone is slot 1 of the inventory: P (or 1) takes it out and puts it away.
      // The car: P puts it in Park (and out), Enter starts or stops the engine, L locks it with the key in hand.
      // (P no longer opens the phone: 1 does.)
      if (e.code === "KeyP" && !e.repeat) { state.carParkQueued = true; e.preventDefault(); return; }
      if ((e.code === "Enter" || e.code === "NumpadEnter") && !e.repeat && (state.inAuto !== null || state.scooter.riding) && !uiCaptured(state)) { state.carEngineQueued = true; e.preventDefault(); return; }
      if (e.code === "KeyL" && !e.repeat) { state.carLockQueued = true; }
      // (H: the horn, held for as long as the key is.)
      if (e.code === "KeyH" && (state.inAuto !== null || state.scooter.riding) && !uiCaptured(state)) { if (!e.repeat) { primeHorn(); state.hornHeld = true; } e.preventDefault(); return; }
      // (At the wheel: R moves the gear selector up a place, F down.)
      if ((e.code === "KeyR" || e.code === "KeyF") && state.inAuto !== null && state.cars[state.inAuto]?.seat === 0 && !uiCaptured(state)) { state.carGearStep += e.code === "KeyR" ? -1 : 1; e.preventDefault(); return; }
      // Number keys 1–9: the inventory's slots. I or Tab opens the grid.
      const digit = /^Digit([1-9])$/.exec(e.code);
      // (In a car only the phone can be used.)
      if (digit && !e.repeat && state.inAuto !== null && digit[1] !== "1") { e.preventDefault(); return; }
      if (digit && !e.repeat && !state.home && !state.shop && !state.foodUi.open && !state.uiLock) { pressInventorySlot(state, Number(digit[1]) - 1); state.inventoryOpen = false; e.preventDefault(); return; }
      if ((e.code === "KeyI" || e.code === "Tab") && !e.repeat && !state.home) { state.inventoryOpen = !state.inventoryOpen; if (state.inventoryOpen) state.keys.clear(); e.preventDefault(); return; }
      if (e.code === "Escape" && state.inventoryOpen) { state.inventoryOpen = false; return; }
      if (e.code === "Escape" && state.phone.open) { state.phone = { open: false, app: null, atm: false }; return; }
      if (e.code === "Escape" && state.shop) { state.shop = null; return; }
      // (E closes a car's boot whose panel is up.)
      if (e.code === "KeyE" && !e.repeat && state.uiLock === "trunk") { state.interactQueued = true; e.preventDefault(); return; }
      // Q with the phone open: it's in your hand, so it's put down (pressInventorySlot(0) picks the phone back up later).
      if (e.code === "KeyQ" && !e.repeat && state.phone.open && !state.phone.atm && state.health > 0 && !state.accident) { queueDrop(state); e.preventDefault(); return; }
      if (uiCaptured(state) || state.home) return;
      if (BLOCKED.has(e.code)) e.preventDefault();
      if (state.health === 0 || state.accident) return;
      if (e.code === "KeyE" && !e.repeat) { if (eAllowed(state)) state.interactQueued = true; e.preventDefault(); }
      // Q: put down whatever is in the hands.
      if (e.code === "KeyQ" && !e.repeat) { queueDrop(state); e.preventDefault(); }
      if (e.code === "KeyF" && !e.repeat) { state.drinkQueued = true; e.preventDefault(); }
      // Seated at a restaurant table, Space stands up; during a scripted movement nothing else applies.
      // (Pushing a Threads cart is a scripted pose too, but the movement keys steer it.)
      if ((state.thr.cart?.held || state.mallPush?.phase === "push") && /^(Key[WASD]|Arrow(Up|Down|Left|Right))$/.test(e.code)) { state.keys.add(e.code); return; }
      if (state.seat || state.script) { if (e.code === "Space" && !e.repeat) state.standQueued = true; return; }
      if (state.bench) return;
      if (e.code === "Space" && !e.repeat && !state.scooter.riding && !state.scooter.action) state.jumpQueued = true;
      state.keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => { if (e.code === "KeyH") state.hornHeld = false; state.keys.delete(e.code); };
    const blur = () => { state.keys.clear(); state.hornHeld = false; };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    const id = window.setInterval(() => setHud(timeInfo(state.elapsed)), 500);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      window.clearInterval(id);
    };
  }, [state]);

  return (
    <div ref={root} className="fixed inset-0 bg-background">
      {choosing && <div className="auth-bg fixed inset-0 z-50"><StarterOutfit state={state} onDone={() => { resetLoading(); setChoosing(false); requestAnimationFrame(() => requestAnimationFrame(() => setSceneGo(true))); }} /></div>}
      {!choosing && sceneGo && gen !== null && <GameScene key={`scene${gen}`} canvas={canvasEl} speed={sceneKey} state={state} x={focus[0] ?? 0} z={focus[1] ?? 0} Extra={extras?.Scene} />}

      <div className="hud-layer pointer-events-none fixed inset-0 z-10" style={dead ? { visibility: "hidden" } : undefined}>
        {/* Phones: a smaller day box, centred, the same height as the buttons beside it (placed by fitDayBox). */}
        <div ref={dayBox} className="day-phone hud-panel absolute left-1/2 top-4 flex h-8 items-center gap-2 whitespace-nowrap px-2.5 sm:hidden">
          <span className="font-display text-base leading-none tracking-wide">Day {hud.day}</span>
          <span className="text-[10px] leading-none text-muted-foreground">{hud.isDay ? "☀" : "☾"} {formatClock(hud.hours)}</span>
          <div className="shift-timer-slot"><ShiftTimer state={state} /></div>
        </div>
        {/* Wide screens: the day and time centred at the top. */}
        <div className="day-wide hidden flex-col items-center gap-2 pt-5 sm:flex">
          <div className="hud-panel flex items-baseline gap-4 px-6 py-2.5">
            <span className="font-display text-3xl tracking-wide">Day {hud.day}</span>
            <span className="text-sm text-muted-foreground">
              {hud.isDay ? "☀" : "☾"} {formatClock(hud.hours)}
            </span>
          </div>
          <ShiftTimer state={state} />
        </div>
        <WorkDesk state={state} />
        <ScanPanel state={state} />
        <div className="absolute right-4 top-4 flex flex-col items-end gap-1.5">
          <div ref={actionsRow} className="hud-actions relative flex items-center gap-2 sm:gap-3">
            {/* (Saving happens on its own, all the time: nothing to show.) */}
            {Actions ? <Actions /> : <GameSettingsMenu onResetWorld={onResetWorld} />}
            <Button data-no-multitap disabled={dead} onClick={onSignOut} className="pointer-events-auto h-8 px-3 text-xs sm:h-9 sm:px-4 sm:text-sm">
              {exitLabel}
            </Button>
          </div>
          {extras?.exitNote && <span className="text-[11px] font-bold tracking-wide text-white sm:text-sm">{extras.exitNote}</span>}
        </div>
        {Overlay && <Overlay state={state} />}
        <div className="hud-bottom absolute bottom-6 left-1/2 flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-stretch justify-center gap-2">
          <div className="hud-needs hud-panel w-64 min-w-0 space-y-1.5 px-4 py-2.5">
            {([["HEALTH", health, "health"], ["HUNGER", needs.hunger, "hunger"], ["THIRST", needs.thirst, "thirst"], ["ENERGY", needs.energy, "energy"]] as const).map(([label, value, kind]) => (
              <div key={kind}>
                <div className="mb-0.5 flex justify-between text-[10px] font-bold leading-none tracking-wide">
                  <span>{label}</span><span className="tabular-nums">{Math.round(value)}%</span>
                </div>
                <Progress aria-label={label.charAt(0) + label.slice(1).toLowerCase()} value={value} className={`need-meter need-${kind} h-1.5 ${value <= 20 ? "need-low" : ""}`} />
              </div>
            ))}
          </div>
          <div className="hud-square hud-cash hud-panel flex aspect-square shrink-0 flex-col items-center justify-center gap-1 px-1" aria-label={`Cash: $${cashText}`}>
            <span className="hud-cash-icon leading-none" aria-hidden>💵</span>
            <span className={`hud-cash-amount font-bold leading-none tabular-nums ${cashText.length > 6 ? "long" : ""}`}>${cashText}</span>
          </div>
          <LevelBadge state={state} />
          <InventoryButton state={state} />
        </div>
      </div>
      {notice && !dead && <div role="status" className="hud-panel pointer-events-auto fixed left-1/2 top-16 z-30 flex max-w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 items-start gap-3 px-4 py-3 text-sm text-foreground sm:top-24">
        <p className="flex-1 leading-snug">{notice === "software"
          ? <>This browser is drawing the game <b>without your graphics card</b>, which makes it very slow, so it's on <b>Low</b>. To fix it in Chrome or Edge: <b>Settings → System</b>, turn on <b>“Use graphics acceleration when available”</b>, then restart the browser.</>
          : <>The game was running slowly here, so it switched to <b>Device speed: Low</b> for smoother play. You can change it on the home page.</>}</p>
        <button type="button" aria-label="Close" className="text-muted-foreground hover:text-foreground" onClick={() => setNotice(null)}>✕</button>
      </div>}
      {fpHint && !dead && <div className="pointer-events-none fixed left-1/2 top-1/2 z-20 -translate-x-1/2 translate-y-10 rounded-md bg-black/55 px-3 py-1.5 text-xs font-semibold text-white">Press any key or click to look around freely</div>}
      {!dead && <AimDot state={state} />}
      {!dead && <TouchControls state={state} />}
      <ErrorNotice />
      {!dead && <DrinkPill state={state} />}
      {!dead && <CarHud state={state} />}
      <OrderMenu state={state} />
      {!dead && <MiniMap state={state} />}
      {!dead && <Toasts state={state} />}
      <Phone state={state} /><HandOverCards state={state} /><ShopPanel state={state} /><AptPanels state={state} /><TrunkPanel state={state} /><KartPanel state={state} /><KartHud state={state} /><CircuitPanel state={state} /><CircuitHud state={state} />{!dead && <LapChrono state={state} />}<RaceFade state={state} /><ThreadsPanels state={state} /><MallCheckout state={state} /><MoonTalk state={state} /><WallPicker state={state} />
      
      <div ref={fade} className="pointer-events-none fixed inset-0 z-30 bg-black" style={{ opacity: 0 }} aria-hidden />
      <LoadingCover key={`cover${coverKey}`} first={coverKey === 0} />
      {dead && (
        <div role="alert" className="death-screen pointer-events-auto fixed inset-0 z-20 flex items-center justify-center">
          <div className="death-box">
            <h1 className="death-title font-display text-5xl text-destructive sm:text-7xl">YOU DIED</h1>
            {choice && <div className="death-choices">
              {/* Restoring uses one up: it asks first (No grey, Yes yellow side by side). */}
              {sureRestore ? <div className="death-sure">
                <span>Are you sure?</span>
                <span className="sure-row"><button type="button" className="death-no" onClick={() => setSureRestore(false)}>No</button>
                <button type="button" className="death-yes" onClick={() => { setSureRestore(false); onRestore(); }}>Yes</button></span>
              </div> : <button type="button" className="death-restore" disabled={restores <= 0} onClick={() => setSureRestore(true)}><RotateCcw size={20} strokeWidth={2.4} /> <span>Restore</span> <span className="death-count" data-no-translate>{restores}</span></button>}
              {restores <= 0 && <p className="death-out">You're out of restores. The only way to move forward is to continue.</p>}
              <button type="button" className="death-continue" onClick={onReset}>Exit</button>
            </div>}
          </div>
        </div>
      )}
    </div>
  );
}

/** The Go Karts Club is drawn only within DRAW_REACH of the character, solid within SOLID_REACH (checked twice a second). */
function useNearClub(state: GameState, reach: number) {
  const [near, setNear] = useState(false), t = useRef(0);
  useFrame((_, dt) => {
    t.current -= dt; if (t.current > 0) return; t.current = 0.5;
    const d = Math.max(Math.abs(state.pos.x - KART_CLUB.cx), Math.abs(state.pos.z - KART_CLUB.cz)) - KART_CLUB.half;
    const n = d < reach; if (n !== near) setNear(n);
  });
  return near;
}
function KartNear({ state, children }: { state: GameState; children: React.ReactNode }) {
  return useNearClub(state, 420) ? <>{children}</> : null;
}
/** The racing circuit: drawn (all of it, every light at once) within `reach` of its pad, solid within 150 m. */
function useNearCircuit(state: GameState, reach: number, site: CircuitSite = RIDGEWAY_SITE) {
  const [near, setNear] = useState(false), t = useRef(0);
  useFrame((_, dt) => {
    t.current -= dt; if (t.current > 0) return; t.current = 0.5;
    const d = Math.max(Math.abs(state.pos.x - site.cx) - site.hu, Math.abs(state.pos.z - site.cz) - site.hv);
    const n = d < reach; if (n !== near) setNear(n);
  });
  return near;
}
function CircuitNear({ state, reach, site, children }: { state: GameState; reach: number; site: CircuitSite; children: React.ReactNode }) {
  return useNearCircuit(state, reach, site) ? <>{children}</> : null;
}
function CircuitPhysicsNear({ state, site }: { state: GameState; site: CircuitSite }) {
  return <CircuitPhysics near={useNearCircuit(state, 150, site)} site={site} />;
}
function KartPhysicsNear({ state }: { state: GameState }) {
  return <KartClubPhysics near={useNearClub(state, 60)} />;
}
