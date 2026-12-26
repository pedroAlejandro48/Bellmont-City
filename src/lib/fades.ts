/**
 * Quick fades outside the game: every page, tab, list, box and message that comes up fades in, and fades out when it
 * goes, instead of changing in one frame. Nothing has to ask for it: this watches the page itself.
 *
 * - What's added (its outermost element) fades in. Something with an animation of its own keeps that one.
 * - What React takes away is put back for a moment on a layer over the page, exactly where it was and dressed as it
 *   was, and fades out there; it can't be tapped. The page under it is already the new one.
 * - A see-through swap crosses over; when something solid is replaced by something solid in the same place, only the
 *   old one fades, over the new one, so what's behind never shines through.
 *
 * While playing (theme.ts isPlaying) nothing here runs. `data-no-fade` on an element leaves it out.
 */
import { isPlaying } from "@/lib/theme";

export const FADE_IN = 180, FADE_OUT = 160;
/** More than this at once is a list filling up: no ghosts for the rest. */
const MOST = 14;

type Box = { x: number; y: number; w: number; h: number };
type Gone = { el: HTMLElement; box: Box; clip: Box; scale: number; w: number; h: number; chain: HTMLElement[]; scrolls: [Element, number, number][]; solid: boolean };

let gone: Gone[] = [];
let layer: HTMLElement | null = null;
/** Where everything was before the first thing of this change went (each one going moves what's after it). */
let before: Map<Element, DOMRect> | null = null;
function placesBefore() {
  if (before) return before;
  before = new Map();
  for (const el of document.body.querySelectorAll("*:not(svg *)")) before.set(el, el.getBoundingClientRect());
  queueMicrotask(() => { before = null; });
  return before;
}

const boxOf = (r: DOMRect): Box => ({ x: r.left, y: r.top, w: r.width, h: r.height });
export function overlap(a: Box, b: Box): Box {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
  return { x, y, w: Math.max(0, Math.min(a.x + a.w, b.x + b.w) - x), h: Math.max(0, Math.min(a.y + a.h, b.y + b.h) - y) };
}
/** Whether `a` covers (nearly) all of `b`. */
export function covers(a: Box, b: Box) { const o = overlap(a, b); return o.w * o.h >= 0.92 * b.w * b.h; }

const skipped = (el: Element) => !(el instanceof HTMLElement) || !!el.closest("[data-no-fade], .fade-layer") || /^(SCRIPT|STYLE|LINK|META|IFRAME|OPTION|BR)$/.test(el.tagName);
/** Nothing shows through it: a picture behind it, or a background that isn't see-through. */
function isSolid(cs: CSSStyleDeclaration) {
  if (cs.backgroundImage !== "none") return true;
  const m = /rgba?\(([^)]+)\)/.exec(cs.backgroundColor);
  if (!m) return !!cs.backgroundColor && cs.backgroundColor !== "transparent" && !/\/\s*0?\.?\d+%?\s*\)/.test(cs.backgroundColor);
  const a = m[1]!.split(/[,/]\s*/)[3];
  return a === undefined || parseFloat(a) > 0.95;
}

/** Just before something is taken off the page: what it looked like and where. */
function note(el: HTMLElement) {
  if (gone.length >= MOST || document.hidden || el.querySelector("canvas, iframe, video")) return;
  const places = placesBefore(), at = (e: Element) => places.get(e) ?? e.getBoundingClientRect();
  const r = at(el);
  if (r.width < 2 || r.height < 2) return;
  const cs = getComputedStyle(el);
  if (cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.05) return;
  // What of it could be seen: inside the screen and every scrolling box round it.
  let clip = overlap(boxOf(r), { x: 0, y: 0, w: window.innerWidth, h: window.innerHeight });
  const chain: HTMLElement[] = [];
  let fixed = cs.position === "fixed";
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const ps = getComputedStyle(p);
    if (parseFloat(ps.opacity) < 0.05) return;
    if (!fixed && (ps.overflowX !== "visible" || ps.overflowY !== "visible")) clip = overlap(clip, boxOf(at(p)));
    if (ps.position === "fixed") fixed = true;
    // (Its surroundings' names come along, so the same styles find it; they draw nothing themselves.)
    const c = p.cloneNode(false) as HTMLElement;
    c.removeAttribute("id"); c.classList.add("fade-host");
    c.style.setProperty("display", "contents", "important");
    chain.push(c);
  }
  if (clip.w < 2 || clip.h < 2) return;
  const scrolls: [Element, number, number][] = [];
  for (const s of [el, ...el.querySelectorAll("*")]) if (s.scrollTop || s.scrollLeft) scrolls.push([s, s.scrollTop, s.scrollLeft]);
  // (Shrunk with its page, lib/fitTitle.ts, or not; its exact size, as a rounded one could wrap its words.)
  const k = r.width / (el.offsetWidth || r.width), scale = Math.abs(k - 1) < 0.02 ? 1 : k;
  gone.push({ el, box: boxOf(r), clip, scale, w: r.width / scale + 0.02, h: r.height / scale, chain, scrolls, solid: isSolid(cs) });
}

/** Puts what went back over the page and fades it out. */
function ghost(g: Gone) {
  if (!layer?.isConnected) { layer = document.createElement("div"); layer.className = "fade-layer"; layer.setAttribute("aria-hidden", "true"); layer.inert = true; document.body.append(layer); }
  const { el, box, clip } = g;
  const frame = document.createElement("div");
  // (The frame lies inside the copied surroundings, so the words' font and colour come down to it.)
  frame.style.cssText = `position:fixed!important;margin:0!important;left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;pointer-events:none!important;`
    + `clip-path:inset(${clip.y - box.y}px ${box.x + box.w - clip.x - clip.w}px ${box.y + box.h - clip.y - clip.h}px ${clip.x - box.x}px)`;
  const set = (k: string, v: string) => el.style.setProperty(k, v, "important");
  set("position", "absolute"); set("inset", "auto"); set("left", "0"); set("top", "0"); set("margin", "0"); set("box-sizing", "border-box");
  set("width", `${g.w}px`); set("height", `${g.h}px`); set("max-width", "none"); set("max-height", "none"); set("min-width", "0"); set("min-height", "0");
  set("transform-origin", "0 0"); set("transform", g.scale !== 1 ? `scale(${g.scale})` : "none"); set("translate", "none"); set("animation", "none"); set("transition", "none");
  el.removeAttribute("id");
  let top: HTMLElement = frame;
  frame.append(el);
  for (const c of g.chain) { c.append(top); top = c; }
  layer.append(top);
  for (const [s, y, x] of g.scrolls) { s.scrollTop = y; s.scrollLeft = x; }
  const done = () => top.remove();
  const a = frame.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE_OUT, easing: "ease-out", fill: "forwards" });
  a.onfinish = done; a.oncancel = done;
}

function changed(list: MutationRecord[]) {
  const went = gone.filter((g) => !g.el.isConnected); // (one that's back already was only moved)
  gone = [];
  const moved = new Set<Node>();
  for (const m of list) m.removedNodes.forEach((n) => moved.add(n));
  if (!isPlaying() && !document.hidden) {
    const added = new Set<HTMLElement>();
    for (const m of list) m.addedNodes.forEach((n) => { if (n instanceof HTMLElement && n.isConnected && !moved.has(n) && !skipped(n)) added.add(n); });
    for (const el of added) {
      let p = el.parentElement;
      while (p && !added.has(p)) p = p.parentElement;
      if (p) continue; // (comes in with what it's in)
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      if (cs.animationName !== "none" || r.width < 1 || r.height < 1) continue;
      const box = boxOf(r);
      if (isSolid(cs) && went.some((g) => g.solid && covers(box, g.box) && covers(g.box, box))) continue;
      // (To its own opacity, whatever that is; on the element only while it runs.)
      el.animate([{ opacity: 0 }, {}], { duration: FADE_IN, easing: "ease-out" });
    }
  }
  went.forEach(ghost);
}

export function startFades() {
  if (typeof window === "undefined" || typeof MutationObserver === "undefined" || !("animate" in Element.prototype)) return;
  const removeChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
    // (Never in the way of the page itself: whatever goes wrong here, the thing is still taken off.)
    try { if (!isPlaying() && child.isConnected && document.body.contains(child) && !skipped(child as unknown as Element)) note(child as unknown as HTMLElement); } catch { /* no fade */ }
    return removeChild.call(this, child) as T;
  };
  new MutationObserver((list) => { try { changed(list); } catch { gone = []; } }).observe(document.body, { childList: true, subtree: true });
}
