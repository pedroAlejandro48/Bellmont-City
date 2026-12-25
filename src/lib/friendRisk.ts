// Asked before every new friend (sending a request or accepting one): they can write to you, that's at your own risk,
// and you can report and block them. Resolves to whether to go on.
import { onBack } from "./backGuard";

export const FRIEND_RISK = "Friends can send you messages. Only add people you trust: you add them at your own risk, and what they write is up to them. If someone sends you anything violent or inappropriate, you can always report and block them.";

export function confirmFriend(name: string): Promise<boolean> {
  return new Promise((resolve) => {
    const el = (tag: string, cls: string, text = "") => { const e = document.createElement(tag); e.className = cls; e.textContent = text; return e; };
    const box = el("div", "install-help friend-risk"), card = el("div", "install-card sheet"), who = el("p", "friend-risk-name", name), row = el("div", "report-row");
    box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "Add this friend?");
    who.setAttribute("data-no-translate", "");
    const no = el("button", "pill grey", "Cancel") as HTMLButtonElement, yes = el("button", "pill ok", "Add friend") as HTMLButtonElement;
    no.type = yes.type = "button";
    row.append(no, yes);
    card.append(el("b", "", "Add this friend?"), who, el("p", "friend-risk-text", FRIEND_RISK), row);
    box.append(card);
    const before = document.activeElement;
    const key = (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); done(false); } };
    const off = onBack(() => done(false));
    let over = false;
    function done(go: boolean) {
      if (over) return;
      over = true; off(); window.removeEventListener("keydown", key, true); box.remove();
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
