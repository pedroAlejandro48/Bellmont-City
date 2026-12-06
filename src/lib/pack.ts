// The apps' game files ("pack"): the Android and Windows apps download every file of the game — code, the clothes,
// hair, buildings, pictures, sounds, words — once, keep them on the device (Cache Storage, answered by public/sw.js)
// and run the game from them (/pack/<id>/index.html), so it loads from the device instead of the internet. Only
// what the world is (saves, rooms, friends…) comes from the internet.
// /pack.json says which pack is the current one (scripts/build-pack.mjs builds it from the `pack` branch, which only
// moves when a new version of the apps' files is released). When it changes, the app shows an unskippable
// "Downloading additional files" screen (PackGate) and fetches only the files that changed.
import { appKind, backgroundPage } from "@/lib/appKind";

export type PackFile = [path: string, size: number, sha256: string, type: string];
export type PackManifest = { id: string; total: number; files: PackFile[] };
const CACHE = "bellmont-pack", KEY = "bellmont-pack", FILES = "bellmont-pack-files";

/** The pack this page is running from (null: the website). */
export const runningPack = (): string | null => typeof document === "undefined" ? null : document.querySelector('meta[name="bellmont-pack"]')?.getAttribute("content") ?? null;
/** Whether this page should run from a pack: the apps (not the Windows app's hidden listener), with a service worker. */
export const packWanted = () => !!appKind() && !backgroundPage() && typeof caches !== "undefined" && "serviceWorker" in navigator;

export async function fetchPackManifest(): Promise<PackManifest | null> {
  try {
    const r = await fetch(`/pack.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) return null;
    const m = (await r.json()) as PackManifest;
    return typeof m.id === "string" && /^[0-9a-f]{6,40}$/.test(m.id) && Array.isArray(m.files) ? m : null;
  } catch { return null; }
}

/** The pack kept on this device, completely downloaded (null: none). */
export function installedPack(): string | null { try { return localStorage.getItem(KEY); } catch { return null; } }

async function sha256(buf: ArrayBuffer) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", buf));
  return Array.from(h, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Downloads pack `m` onto the device: files already kept (in it, or unchanged since the last pack) are reused, the
 * rest fetched and checked against their sha-256. `progress(done, total)` in bytes. Throws if a file can't be had.
 */
export async function downloadPack(m: PackManifest, progress: (done: number, total: number) => void): Promise<void> {
  const cache = await caches.open(CACHE);
  let old: { id: string; files: PackFile[] } | null = null;
  try { old = JSON.parse(localStorage.getItem(FILES) ?? "null"); } catch { /* */ }
  const before = new Map((old?.files ?? []).map((f) => [f[0], f[2]]));
  let done = 0;
  const total = m.files.reduce((s, f) => s + f[1], 0);
  progress(0, total);
  const queue = [...m.files];
  const one = async ([path, size, sha, type]: PackFile) => {
    const key = `/pack/${m.id}/${path}`;
    if (await cache.match(key)) { done += size; progress(done, total); return; }
    if (old && old.id !== m.id && before.get(path) === sha) {
      const kept = await cache.match(`/pack/${old.id}/${path}`);
      if (kept) { await cache.put(key, new Response(await kept.arrayBuffer(), { headers: { "Content-Type": type } })); done += size; progress(done, total); return; }
    }
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetch(`${key}?v=${sha.slice(0, 8)}`, { cache: attempt ? "reload" : "default" });
        if (!r.ok) throw new Error(`${path}: ${r.status}`);
        const buf = await r.arrayBuffer();
        if ((await sha256(buf)) !== sha) throw new Error(`${path}: not the right file`);
        await cache.put(key, new Response(buf, { headers: { "Content-Type": type } }));
        done += size; progress(done, total);
        return;
      } catch (e) { if (attempt >= 2) throw e; await new Promise((res) => setTimeout(res, 800 * (attempt + 1))); }
    }
  };
  await Promise.all(Array.from({ length: 4 }, async () => { for (let f = queue.shift(); f; f = queue.shift()) await one(f); }));
  // Only now does the device count it as there; the older one's files go.
  try { localStorage.setItem(KEY, m.id); localStorage.setItem(FILES, JSON.stringify({ id: m.id, files: m.files })); } catch { /* */ }
  for (const req of await cache.keys()) { const p = new URL(req.url).pathname; if (!p.startsWith(`/pack/${m.id}/`)) await cache.delete(req); }
  // (For the service worker: an app opening the website goes straight to this one.)
  await cache.put("/pack-installed", new Response(m.id, { headers: { "Content-Type": "text/plain" } }));
}

/** Opens the game from the kept pack (once the service worker is answering this page, so it's from the device). */
export async function openPack(id: string) {
  try {
    if (!navigator.serviceWorker.controller) {
      await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) await new Promise((res) => { navigator.serviceWorker.addEventListener("controllerchange", res, { once: true }); setTimeout(res, 3000); });
    }
  } catch { /* */ }
  if (!navigator.serviceWorker.controller) return; // (no service worker: the website it stays)
  location.replace(`/pack/${id}/index.html${location.search}${location.hash}`);
}

/** A browser's copy for playing offline: the current pack downloaded in the background (nothing shown; retried on
 *  the next visit if it fails). */
export async function keepPackForOffline() {
  if (typeof caches === "undefined" || !navigator.onLine) return;
  try {
    const m = await fetchPackManifest();
    if (m && installedPack() !== m.id) await downloadPack(m, () => {});
  } catch { /* next visit */ }
}
