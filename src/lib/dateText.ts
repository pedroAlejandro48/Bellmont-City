// A day in words, in the game's language ("November 23, 2026"), with no time.
import { currentLang } from "@/i18n";

export const dateText = (ms: number) => { try { return new Intl.DateTimeFormat(currentLang(), { month: "long", day: "numeric", year: "numeric" }).format(ms); } catch { return new Date(ms).toDateString(); } };
