// Phone browsers only turn a tap into a "click" for the first finger on the screen: while one finger holds the
// joystick, a second finger tapping the phone, the inventory, a shop list, the room's gear or people list did
// nothing. This makes such a tap (a finger that isn't the first, put down and lifted quickly without moving) click
// whatever button it was on — unless that button is marked data-no-multitap (the game's Exit). If the browser does
// send its own click for it, that one is used and no second click is made.
const TAPPABLE = "button, a[href], [role=button], [role=tab], [role=menuitem], [role=option], [role=switch], label, input[type=checkbox], input[type=radio], summary, [data-tap]";

export function multiTouchTaps() {
  const downs = new Map<number, { x: number; y: number; t: number }>();
  let pending: { el: HTMLElement; native: boolean } | null = null;
  document.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" && !e.isPrimary) downs.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
  }, true);
  document.addEventListener("pointercancel", (e) => { downs.delete(e.pointerId); }, true);
  document.addEventListener("pointerup", (e) => {
    const d = downs.get(e.pointerId);
    downs.delete(e.pointerId);
    if (import.meta.env["VITE_TRAFFIC_AUDIT"] === "1" && d) (window as unknown as { __tap?: unknown }).__tap = { ms: performance.now() - d.t, moved: Math.hypot(e.clientX - d.x, e.clientY - d.y) };
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14 || performance.now() - d.t > 1500) return;
    const el = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>(TAPPABLE);
    if (!el || el.closest("[data-no-multitap]") || (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
    const mine = { el, native: false };
    pending = mine;
    window.setTimeout(() => { if (pending === mine) pending = null; if (!mine.native) el.click(); }, 60);
  }, true);
  // (The browser's own click for that tap, if it sends one: then nothing more is needed.)
  document.addEventListener("click", (e) => { if (pending && e.isTrusted && e.target instanceof Node && pending.el.contains(e.target)) pending.native = true; }, true);
}
