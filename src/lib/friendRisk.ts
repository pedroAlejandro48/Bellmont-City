// Asked before every new friend (sending a request or accepting one): be careful with strangers online. Resolves to
// whether to go on. "Don't show again" ticked: never asked again on this device, whichever button closed it.
import { onBack } from "./backGuard";

export const FRIEND_RISK = "Be careful when interacting with strangers online, as you may encounter offensive content or unwanted behavior. Never share personal information with someone you don't know.";
const HIDE = "bellmont-friend-risk-hidden"; // "Don't show again" was ticked on this device

export function confirmFriend(name: string): Promise<boolean> {
  try { if (localStorage.getItem(HIDE)) return Promise.resolve(true); } catch { /* no storage: ask */ }
  return new Promise((resolve) => {
    const el = (tag: string, cls: string, text = "") => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
    const box = el("div", "install-help friend-risk"), card = el("div", "install-card sheet"), who = el("p", "friend-risk-name", name), row = el("div", "report-row");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Add this friend?");
    who.setAttribute("data-no-translate", "");
    const no = el("button", "pill grey", "Cancel") as HTMLButtonElement, yes = el("button", "pill ok", "Add friend") as HTMLButtonElement;
    no.type = yes.type = "button";
    const again = el("label", "friend-risk-again"), tick = document.createElement("input");
    tick.type = "checkbox";
    again.append(tick, el("span", "", "Don't show again"));
    row.append(no, yes);
    card.append(el("b", "", "Add this friend?"), who, el("p", "friend-risk-text", FRIEND_RISK), again, row);
    box.append(card);
    const before = document.activeElement;
    const key = (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); done(false); } };
    const off = onBack(() => done(false));
    let over = false;
    function done(go: boolean) {
      if (over) return;
      over = true; off();
      if (tick.checked) try { localStorage.setItem(HIDE, "1"); } catch { /* asked again next time */ }
      window.removeEventListener("keydown", key, true); box.remove();
      if (before instanceof HTMLElement) before.focus({ preventScroll: true });
      resolve(go);
    }
    no.onclick = () => done(false); yes.onclick = () => done(true);
    box.onclick = (e) => { if (e.target === box) done(false); };
    window.addEventListener("keydown", key, true);
    document.body.append(box);
    no.focus({ preventScroll: true });
  });
}
