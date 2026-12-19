// Mistakes in a frame (an exception thrown by a useFrame callback): R3F stops that frame where it is, so everything
// after it — the character, the drawing — never runs again and the game looks frozen. guardFrames wraps every
// callback so one that throws is skipped for that frame only, and the error is kept (shown by ErrorNotice) so a
// player can send a screenshot of it.

type Listener = () => void;
const errors: { where: string; text: string; at: number }[] = [];
const listeners = new Set<Listener>();
const seen = new Set<string>();

export function frameError(where: string, e: unknown) {
  const err = e instanceof Error ? e : new Error(String(e));
  const line = (err.stack ?? "").split("\n").find((l) => /\d+:\d+/.test(l))?.trim() ?? "";
  const text = `${err.name}: ${err.message}${line ? ` (${line.replace(/^at\s+/, "").replace(/https?:\/\/[^/]+\//, "")})` : ""}`;
  const key = `${where}|${text}`;
  if (seen.has(key)) return;
  seen.add(key);
  console.error(`[${where}]`, err);
  errors.push({ where, text, at: Date.now() });
  if (errors.length > 4) errors.shift();
  for (const l of listeners) l();
}
export const frameErrors = () => errors;
export function onFrameError(l: Listener) { listeners.add(l); return () => { listeners.delete(l); }; }

type Sub = (...a: unknown[]) => void;
type Internal = { subscribe: (ref: { current: Sub }, priority: number, store: unknown) => () => void; guarded?: boolean };
/** Wraps R3F's subscribe so every useFrame callback mounted from now on runs inside try/catch. */
export function guardFrames(internal: Internal) {
  if (internal.guarded) return;
  internal.guarded = true;
  const sub = internal.subscribe;
  internal.subscribe = (ref, priority, store) => {
    let f: Sub | null = null, w: Sub | null = null;
    const proxy = { get current(): Sub {
      if (ref.current !== f) { f = ref.current; const g = f; w = (...a) => { try { g(...a); } catch (e) { frameError(`frame ${priority}`, e); } }; }
      return w!;
    } };
    return sub(proxy as { current: Sub }, priority, store);
  };
}
