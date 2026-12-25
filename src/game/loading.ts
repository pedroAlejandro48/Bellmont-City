/**
 * The world's loading: the game shows a "Loading…" sign over a blurred, darkened view of the city until everything
 * within a block of the character is there (every staged part mounted, the drawing code for the current light built,
 * a few smooth frames), and only then can it be played. The rest of the city (the wider streamed area, the far
 * skyline) comes in after, a little at a time, inside out.
 */
type Listener = () => void;

/** The staged parts (GameCanvas `Later`'s `at`) that make up the near world. */
export const NEAR_PARTS = [3, 5, 8, 10, 14, 18] as const;

const done = new Set<number>();
let ready = false, compiled = false, drawable = false, compileSteps = 0, finishing = 0, grown = 0, models = 0;
const listeners = new Set<Listener>();

/** The tyre tracks kept for this world are read and drawn round you (part of the ground when the sign lifts). */
let tracks = false;
export const tracksReady = () => tracks;
export const setTracksReady = () => { tracks = true; };
export function resetLoading() { tracks = false; done.clear(); ready = false; compiled = false; drawable = false; compileSteps = 0; finishing = 0; grown = 0; listeners.forEach((l) => l()); }
export function partLoaded(at: number) { done.add(at); }
/** How many of the Blender models (models.ts) are in, 0..1. */
export function setModelsProgress(k: number) { models = Math.max(models, Math.min(1, k)); }
export function nearPartsLoaded() { return NEAR_PARTS.every((p) => done.has(p)); }
/** How much of the city is built behind the sign, 0..1: the streamed blocks ring by ring, then the rest of the
 * city (far buildings, lamps, trees). Play starts only at 1, so the whole city is there from the first step. */
export function setCityGrown(k: number) { grown = Math.max(grown, Math.min(1, k)); }
export function cityGrown() { return grown >= 1; }
/** Every lighting's drawing code has been built (GameCanvas Precompile), behind the loading sign. */
export function setCompiled() { compiled = true; }
/** Everything is built: the city may be drawn (before, a frame would build what it needs on the spot, the page frozen). */
export function setDrawable() { drawable = true; }
export function canDraw() { return drawable || ready || warming; }
/** (buildAhead drawing things for the first time, a few at a time, out of sight.) */
let warming = false;
export function setWarming(on: boolean) { warming = on; }
/** How many of the three lightings have been built so far. */
export function setCompileSteps(n: number) { compileSteps = n; }
/** The last stretch (the view built, smooth frames counted), 0..1. */
export function setFinishing(k: number) { finishing = Math.max(finishing, Math.min(1, k)); }
/** How far the loading is, 0..1, for the loading bar: the staged parts (half), the three lightings' drawing code,
 * then the last checks. */
export function loadProgress() {
  if (ready) return 1;
  const parts = NEAR_PARTS.filter((p) => done.has(p)).length / NEAR_PARTS.length;
  return Math.min(0.99, 0.32 * parts + 0.08 * models + 0.1 * grown + 0.35 * (compiled ? 1 : compileSteps / 3) + 0.15 * finishing);
}
export function allCompiled() { return compiled; }
export function worldReady() { return ready; }
export function setWorldReady() {
  if (ready) return;
  ready = true;
  if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") (window as unknown as { __worldReady?: number }).__worldReady = Math.round(performance.now());
  listeners.forEach((l) => l());
}
export function onWorldReady(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; }

/** Test builds: what happened when, while loading (window.__loadLog). */
export function loadLog(what: string) {
  if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1") ((window as unknown as { __loadLog?: [string, number][] }).__loadLog ??= []).push([what, Math.round(performance.now())]);
}
