// Reporting players, and what comes of it. A report goes to the game's server (push-worker), which emails the creator a
// copy of the chat between the two players; they can restrict the account for a while (restricted/<uid>, followed here: the
// game shows only a notice until then) or remove it for good (then no new account can be made with its email, or on a
// device it was used on: devices are known by an id kept in the browser).
import { doc, onSnapshot } from "firebase/firestore";
import { firestore } from "./firebase";
import { callServer } from "./push";
import { serverNow } from "@/lib/serverTime";

const DEVICE_KEY = "bellmont-device", ID = /^[a-z0-9-]{16,64}$/;
/** This device's id, made the first time (kept in a cookie too, in case one of the two is cleared). */
export function deviceId(): string {
  let id = "";
  try { id = localStorage.getItem(DEVICE_KEY) ?? ""; } catch { /* */ }
  if (!ID.test(id)) id = /(?:^|; )bellmont-device=([a-z0-9-]+)/.exec(document.cookie)?.[1] ?? "";
  if (!ID.test(id)) id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
  try { localStorage.setItem(DEVICE_KEY, id); } catch { /* */ }
  document.cookie = `bellmont-device=${id}; max-age=34560000; path=/; SameSite=Lax`;
  return id;
}
/** Tells the server this account is used on this device (once). "banned": no new account can be made here. */
export async function noteDevice(uid: string, now = false): Promise<"ok" | "banned" | "failed"> {
  const key = `bellmont-device-noted:${uid}`, id = deviceId();
  try { if (!now && localStorage.getItem(key) === id) return "ok"; } catch { /* */ }
  const r = await callServer("/device", { id });
  if (r?.["banned"]) return "banned";
  if (!r?.["ok"]) return "failed";
  try { localStorage.setItem(key, id); } catch { /* */ }
  return "ok";
}
/** The same player can be reported again by the same one after this long (the server's rule: see takeReport). */
export const REPORT_AGAIN_MS = 24 * 3600e3;
/** Reports a player: "sent", "already" (reported by you in the last 24 hours), or "failed"; `at`: when it was sent. */
export async function reportPlayer(uid: string): Promise<{ state: "sent" | "already" | "failed"; at: number }> {
  const r = await callServer("/report", { uid });
  const at = r?.["at"];
  return { state: r?.["ok"] ? "sent" : r?.["already"] ? "already" : "failed", at: typeof at === "number" ? at : serverNow() };
}
/** Deletes every message this player sent (the account is being deleted). */
export const eraseChats = async () => (await callServer("/erase", {}))?.["ok"] === true;

export type Restriction = { until: number; gone: boolean };
/** Follows whether this account is restricted (null: it isn't), and lets go by itself when the time is up. */
export function watchRestriction(uid: string, on: (r: Restriction | null) => void) {
  let timer = 0;
  const stop = onSnapshot(doc(firestore, "restricted", uid), (s) => {
    window.clearTimeout(timer);
    const v = s.data(), until = Number(v?.["until"] ?? 0), gone = v?.["gone"] === 1;
    const look = () => {
      const left = until - serverNow();
      on(left > 0 ? { until, gone } : null);
      if (left > 0) timer = window.setTimeout(look, Math.min(left + 1000, 3600e3));
    };
    look();
  }, () => {});
  return () => { window.clearTimeout(timer); stop(); };
}
