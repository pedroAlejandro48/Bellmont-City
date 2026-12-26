import { z } from "zod";

export const usernameSchema = z.string().trim().toLowerCase().min(3).max(24)
  .regex(/^[a-z0-9_]+$/, "Use 3–24 letters, numbers, or underscores.");

/** A username can be changed once every this many days (firestore.rules holds the same number). Choosing one with a new
 * account isn't a change: the first change starts the wait. */
export const USERNAME_DAYS = 14;
/** Said wherever a username is chosen or changed. */
export const USERNAME_RULE = "You can only change your username once every 14 days.";
/** Why it can't be changed now, or null if it can (`renamedAt`: when it was last changed; both in server ms). */
export function usernameWait(renamedAt: number | null | undefined, now: number): string | null {
  const left = renamedAt ? renamedAt + USERNAME_DAYS * 864e5 - now : 0;
  if (left <= 0) return null;
  const days = Math.min(USERNAME_DAYS, Math.ceil(left / 864e5));
  return days > 1 ? `You can't change your username for the next ${days} days.` : "You can't change your username for the next 24 hours.";
}
